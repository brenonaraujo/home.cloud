<template>
  <div ref="root" class="relative">
    <label v-if="label" class="sr-only" :for="id">{{ label }}</label>
    <span v-if="$slots.leading" class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-fg-subtle">
      <slot name="leading" />
    </span>
    <input
      v-bind="$attrs"
      :id="id"
      ref="input"
      v-model="query"
      type="search"
      autocomplete="off"
      class="h-11 w-full rounded-control border border-line-strong bg-surface-raised py-2 text-sm text-fg placeholder:text-fg-subtle focus:border-brand-400"
      :class="[$slots.leading ? 'pl-10' : 'pl-3', $slots.trailing ? 'pr-16' : 'pr-3']"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="listId"
      :aria-activedescendant="open && options.length ? optionId(active) : undefined"
      @focus="open = true"
      @input="onInput"
      @keydown.esc.prevent="onEscape"
      @keydown.enter.prevent="choose(options[active])"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
    >
    <span v-if="$slots.trailing" class="pointer-events-none absolute inset-y-0 right-2 flex items-center">
      <slot name="trailing" />
    </span>

    <div
      v-if="open"
      :id="listId"
      ref="list"
      class="absolute left-0 z-50 mt-2 max-h-80 w-full overflow-y-auto rounded-overlay border border-line bg-surface-overlay py-2 shadow-xl sm:w-[max(100%,24rem)]"
      role="listbox"
      :aria-label="listLabel"
    >
      <p v-if="!options.length" class="px-4 py-6 text-sm text-fg-muted" role="presentation">{{ emptyText }}</p>
      <div
        v-for="(option, index) in options"
        :id="optionId(index)"
        :key="option.value"
        role="option"
        :aria-selected="active === index ? 'true' : 'false'"
        class="flex min-h-target w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm"
        :class="active === index ? 'bg-white/10 text-fg' : 'text-fg-muted'"
        @mousemove="onHover($event, index)"
        @mousedown.prevent
        @click="choose(option)"
      >
        <component :is="option.icon" v-if="option.icon" class="h-4 w-4 shrink-0" :class="option.iconClass" />
        <span class="shrink-0 font-medium">{{ option.label }}</span>
        <span v-if="option.hint" class="min-w-0 truncate font-mono text-xs" :class="active === index ? 'text-fg' : 'text-fg-subtle'">{{ option.hint }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  id: { type: String, required: true },
  options: { type: Array, default: () => [] }, // [{ value, label, hint?, icon?, iconClass? }], already filtered
  label: { type: String, default: '' }, // for screen readers; leave empty inside BcField
  listLabel: { type: String, required: true },
  emptyText: { type: String, required: true },
  boundary: { type: Object, default: null } // element whose clicks do not count as outside; the combobox itself by default
})
// dismiss: Esc with no text left, so a surrounding sheet can close. outside: click out of the boundary.
const emit = defineEmits(['select', 'dismiss', 'outside'])
const query = defineModel({ type: String, default: '' })
const open = defineModel('open', { type: Boolean, default: false })

const active = ref(0)
const root = ref(null)
const input = ref(null)
const list = ref(null)
let pointer = null // last mouse position seen on the page
const listId = computed(() => `${props.id}-list`)
const optionId = (index) => `${props.id}-opt-${index}`

watch(open, (on) => { if (!on) active.value = 0 })

function onInput() {
  open.value = true
  active.value = 0
  if (list.value) list.value.scrollTop = 0
}

function choose(option) {
  if (!option) return
  open.value = false
  emit('select', option)
}

// APG combobox: Esc closes the list first; a second Esc clears the text.
function onEscape() {
  if (open.value) {
    open.value = false
    if (!query.value.trim()) emit('dismiss')
  } else if (query.value) query.value = ''
  else emit('dismiss')
}

function move(delta) {
  const total = props.options.length
  if (!total) return
  if (open.value) goTo((active.value + delta + total) % total)
  else open.value = true
}

// Not scrollIntoView: it also scrolls the ancestors, and the shell cannot be scrolled back.
function goTo(index) {
  active.value = index
  const option = list.value?.children[index]
  if (!option) return
  const lowest = option.offsetTop + option.offsetHeight - list.value.clientHeight
  list.value.scrollTop = Math.min(option.offsetTop, Math.max(list.value.scrollTop, lowest))
}

// When the list scrolls under a still mouse, the browser may fire mouse events at the same position.
function onHover({ clientX, clientY }, index) {
  if (pointer?.clientX !== clientX || pointer?.clientY !== clientY) active.value = index
}

// Bubbles here after onHover, which still compares with the previous position.
const onDocMove = ({ clientX, clientY }) => { pointer = { clientX, clientY } }

// The clicked element may already be gone (v-if); the event path still has the boundary.
function onDocClick(event) {
  if (event.composedPath().includes(props.boundary || root.value)) return
  open.value = false
  emit('outside')
}

onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('mousemove', onDocMove)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('mousemove', onDocMove)
})

defineExpose({ focus: () => input.value?.focus() })
</script>
