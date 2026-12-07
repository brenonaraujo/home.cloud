<template>
  <div ref="root" class="relative inline-block">
    <BcButton
      :ref="setTrigger"
      :variant="variant"
      :size="size"
      :icon-only="iconOnly"
      v-bind="triggerAttrs"
      @click.stop="toggleMenu"
      @keydown="onTriggerKey"
    >
      <template #icon><slot name="icon" /></template>
      <slot name="trigger" :open="open">{{ label }}</slot>
    </BcButton>
    <div
      v-if="open"
      :id="menuId"
      ref="list"
      role="menu"
      :aria-label="menuLabel || label"
      class="absolute z-50 rounded-overlay border border-line bg-surface-overlay py-1 shadow-xl"
      :class="[PLACEMENTS[placement], WIDTHS[width], align === 'left' ? 'left-0' : 'right-0']"
      @keydown="onMenuKey"
      @click="onListClick"
    >
      <slot />
    </div>
  </div>
</template>

<script setup>
import { computed, useSlots } from 'vue'
import { useMenu } from '../../composables/useMenu.js'
import BcButton from './BcButton.vue'

const PLACEMENTS = {
  bottom: 'mt-2',
  'top-below-lg': 'bottom-full mb-2 lg:bottom-auto lg:top-full lg:mb-0 lg:mt-2'
}
const WIDTHS = { auto: 'min-w-[14rem]', sm: 'w-40', md: 'w-60' }

const props = defineProps({
  label: { type: String, required: true }, // names the button, and the menu unless menuLabel is set
  menuLabel: { type: String, default: '' },
  id: { type: String, required: true },
  variant: { type: String, default: 'secondary' },
  size: { type: String, default: 'md' },
  iconOnly: { type: Boolean, default: false },
  align: { type: String, default: 'right' },
  width: { type: String, default: 'auto' }, // auto (grows with the content) | sm | md
  placement: { type: String, default: 'bottom' } // bottom | top-below-lg
})

const slots = useSlots()
const { open, root, trigger, list, closeMenu, toggleMenu, onMenuKey, onTriggerKey } = useMenu({
  itemSelector: '[role^="menuitem"]'
})
const menuId = computed(() => `${props.id}-menu`)
const triggerAttrs = computed(() => ({
  'aria-label': slots.trigger ? props.label : undefined,
  'aria-haspopup': 'menu',
  'aria-expanded': open.value ? 'true' : 'false',
  'aria-controls': menuId.value
}))

function setTrigger(el) {
  trigger.value = el?.$el || el
}

// Headers and dividers carry role="none": clicking them is not a choice.
function onListClick(event) {
  if (!event.target.closest('[role="none"]')) closeMenu()
}

defineExpose({ close: closeMenu })
</script>
