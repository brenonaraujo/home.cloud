<template>
  <section class="grid gap-6 lg:grid-cols-2">
    <BcPanel title="BcPanel" subtitle="Header, subtitle and an action slot.">
      <template #action><BcButton size="sm">Action</BcButton></template>
      <BcDescriptionList :items="dl" />
    </BcPanel>
    <BcPanel flush title="BcPanel flush (lists)">
      <ul>
        <li v-for="n in 3" :key="n" class="border-b border-line px-4 py-3 text-sm text-fg last:border-0">Row {{ n }}</li>
      </ul>
    </BcPanel>
    <BcPanel tone="danger" title="Danger zone" subtitle="Destructive actions live here.">
      <div><BcButton variant="danger" @click="$emit('delete')">Delete…</BcButton></div>
    </BcPanel>
    <BcEmptyState :icon="InboxIcon" title="BcEmptyState" body="Nothing here yet.">
      <template #actions><BcButton size="sm">Do something</BcButton></template>
    </BcEmptyState>
  </section>
</template>

<script setup>
import { InboxIcon } from '../../../components/icons/Icons.js'
import { BcButton, BcDescriptionList, BcEmptyState, BcPanel } from '../../../components/bc/index.js'

defineEmits(['delete'])

const dl = [
  { label: 'Host', value: 'draw.brenon.cloud', mono: true },
  { label: 'Plan', value: 'Basic' }
]
</script>
