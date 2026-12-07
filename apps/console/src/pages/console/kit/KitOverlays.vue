<template>
  <section>
    <h2 class="text-section-title text-fg">BcMenu · BcTabs · BcDialog</h2>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <BcMenu id="kit-menu" label="More actions">
        <BcMenuItem>First</BcMenuItem>
        <BcMenuItem href="https://brenon.cloud" target="_blank">External</BcMenuItem>
        <BcMenuItem danger>Delete</BcMenuItem>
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
import { BcButton, BcDialog, BcMenu, BcMenuItem, BcTabs } from '../../../components/bc/index.js'

defineProps({
  open: { type: Boolean, default: false }
})
defineEmits(['update:open'])

const tab = ref('one')
</script>
