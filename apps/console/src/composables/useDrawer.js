import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useFocusTrap } from './useFocusTrap.js'

const DESKTOP = '(min-width: 1024px)' // Tailwind `lg`, where the sidebar is static

/**
 * Sidebar that becomes a modal drawer below `lg`: `hidden` takes it out of the
 * Tab order while closed, and growing to `lg` closes it.
 */
export function useDrawer(container, isOpen, close) {
  const media = window.matchMedia(DESKTOP)
  const desktop = ref(media.matches)
  const modal = computed(() => isOpen() && !desktop.value)
  const hidden = computed(() => !isOpen() && !desktop.value)

  function onChange(event) {
    desktop.value = event.matches
    if (event.matches && isOpen()) close()
  }

  useFocusTrap(container, modal, { onYield: close })
  onMounted(() => media.addEventListener('change', onChange))
  onBeforeUnmount(() => media.removeEventListener('change', onChange))

  return { modal, hidden }
}
