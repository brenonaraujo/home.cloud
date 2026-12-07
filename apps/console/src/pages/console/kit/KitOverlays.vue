<template>
  <section>
    <h2 class="text-section-title text-fg">BcMenu · BcTabs · BcDialog</h2>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <BcMenu id="kit-menu" label="More actions">
        <BcMenuItem>First</BcMenuItem>
        <BcMenuItem href="https://brenon.cloud" target="_blank">External</BcMenuItem>
        <BcMenuItem danger>Delete</BcMenuItem>
      </BcMenu>
      <BcMenu id="kit-session" label="Session menu" size="sm" width="md" align="left">
        <template #icon><UserIcon class="h-4 w-4" /></template>
        <template #trigger>Ada Example</template>
        <div class="border-b border-line px-3 py-2" role="none">
          <p class="truncate text-sm text-fg">Ada Example</p>
          <p class="truncate font-mono text-xs text-fg-muted">ada@example.test</p>
        </div>
        <BcMenuItem>Item</BcMenuItem>
        <div class="my-1 border-t border-line" role="none" />
        <BcMenuItem>Last item</BcMenuItem>
      </BcMenu>
      <BcMenu id="kit-choice" :label="`Size: ${size}`" menu-label="Choose a size" variant="ghost" size="sm" width="sm" placement="top-below-lg">
        <BcMenuItem v-for="name in ['Small', 'Large']" :key="name" :checked="size === name" @click="size = name">{{ name }}</BcMenuItem>
      </BcMenu>
      <BcButton @click="$emit('update:open', true)">Open dialog</BcButton>
    </div>
    <BcTabs id="kit-tabs" v-model="tab" class="mt-6" label="Kit tabs" :tabs="[{ id: 'one', label: 'One' }, { id: 'two', label: 'Two' }, { id: 'three', label: 'Three' }]">
      <template #one><p class="text-sm text-fg-muted">Arrow keys move between tabs.</p></template>
      <template #two><p class="text-sm text-fg-muted">Second panel.</p></template>
      <template #three><p class="text-sm text-fg-muted">Third panel.</p></template>
    </BcTabs>
    <BcDialog id="kit-dialog" :open="open" title="BcDialog" @close="$emit('update:open', false)">
      Focus is trapped here; Esc closes and focus returns to the trigger.
      <template #actions>
        <BcButton @click="$emit('update:open', false)">Cancel</BcButton>
        <BcButton variant="danger" @click="$emit('update:open', false)">Confirm</BcButton>
      </template>
    </BcDialog>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { UserIcon } from '../../../components/icons/Icons.js'
import { BcButton, BcDialog, BcMenu, BcMenuItem, BcTabs } from '../../../components/bc/index.js'

defineProps({
  open: { type: Boolean, default: false }
})
defineEmits(['update:open'])

const tab = ref('one')
const size = ref('Small')
</script>
