import { nextTick, onBeforeUnmount, watch } from 'vue'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])'
].join(',')

const isRendered = (el) => el.isConnected && el.getClientRects().length > 0

export function focusableIn(root) {
  if (!root) return []
  return Array.from(root.querySelectorAll(FOCUSABLE)).filter(
    (el) => isRendered(el) && !el.closest('[inert]') && el.getAttribute('aria-hidden') !== 'true'
  )
}

// Open traps, oldest first. Only the newest one answers to the keyboard.
const traps = []

// Safari does not focus a button on click, so the opener is also taken from the click.
let clicked = null
function rememberClick(event) {
  clicked = event.target.closest?.(FOCUSABLE) || null
  setTimeout(() => { clicked = null })
}
if (typeof document !== 'undefined') document.addEventListener('click', rememberClick, true)

function holdsFocus(trap) {
  const here = document.activeElement
  return !here || here === document.body || Boolean(trap.container.value?.contains(here))
}

// A non-modal trap leaves the keyboard alone once the pointer moved focus to the page.
// A widget inside the trap may handle the key first; one behind a modal may not.
function trapFor(event) {
  const trap = traps[traps.length - 1]
  if (!trap || !(trap.modal || holdsFocus(trap))) return null
  const handled = event.defaultPrevented && (!trap.modal || event.composedPath().includes(trap.container.value))
  return handled ? null : trap
}

// Roving items (tabindex -1) can sit past the last Tab stop, so position counts too.
function isAtEdge(here, edge, backwards) {
  const beyond = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
  return !edge || here === edge || Boolean(edge.compareDocumentPosition(here) & beyond)
}

function onTab(event) {
  const trap = event.key === 'Tab' ? trapFor(event) : null
  const root = trap?.container.value
  if (!root) return
  const items = focusableIn(root)
  if (event.shiftKey) items.reverse()
  const here = document.activeElement
  if (root.contains(here) && !isAtEdge(here, items[items.length - 1], event.shiftKey)) return
  event.preventDefault()
  items[0]?.focus()
}

// Bubble phase: a menu inside the trap closes first and stops the event.
// Chrome may hand us keys typed on a focused iframe; Esc there belongs to its content.
function onEscapeKey(event) {
  const trap = event.key === 'Escape' ? trapFor(event) : null
  if (!trap?.onEscape || event.target.tagName === 'IFRAME') return
  event.preventDefault()
  event.stopPropagation()
  trap.onEscape()
}

function enter(trap) {
  if (!traps.length) {
    document.addEventListener('keydown', onTab, true)
    document.addEventListener('keydown', onEscapeKey)
  }
  traps.push(trap)
}

function leave(trap) {
  const index = traps.indexOf(trap)
  if (index < 0) return
  traps.splice(index, 1)
  if (traps.length) return
  document.removeEventListener('keydown', onTab, true)
  document.removeEventListener('keydown', onEscapeKey)
}

/**
 * Asked by page shortcuts before they move focus. A modal with `onYield` closes
 * without taking focus back; any other modal keeps it, and the answer is false.
 */
export async function claimFocus() {
  const modals = traps.filter((trap) => trap.modal)
  if (modals.some((trap) => !trap.onYield)) return false
  for (const trap of modals) {
    trap.yielded = true
    trap.onYield()
  }
  await nextTick()
  return true
}

/**
 * Keeps Tab inside `container` while `active` is true, closes on Escape and
 * hands focus back to whatever opened it (WCAG 2.1.2 / 2.4.3), or to
 * `fallback` when the opener is gone. `modal: false` still holds the keyboard
 * but lets the pointer take focus to the page behind.
 */
export function useFocusTrap(container, active, { onEscape, onYield, initialFocus, fallback, modal = true } = {}) {
  const trap = { container, onEscape, onYield, modal, yielded: false }
  let opener = null

  async function open() {
    opener = clicked || document.activeElement
    trap.yielded = false
    enter(trap)
    await nextTick()
    const target = initialFocus?.value || focusableIn(container.value)[0] || container.value
    target?.focus?.()
  }

  async function close() {
    const ours = !trap.yielded && (modal || holdsFocus(trap))
    const returnTo = opener
    opener = null
    leave(trap)
    // The page behind may be inert until the next render.
    await nextTick()
    if (!ours || active.value) return
    if (returnTo && returnTo !== document.body && isRendered(returnTo)) returnTo.focus()
    else fallback?.value?.focus()
  }

  watch(active, (on, was) => {
    if (on) open()
    else if (was) close()
  }, { immediate: true })

  onBeforeUnmount(() => leave(trap))
}
