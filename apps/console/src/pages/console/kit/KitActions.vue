<template>
  <section>
    <h2 class="text-section-title text-fg">BcButton</h2>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <BcButton variant="primary">Primary</BcButton>
      <BcButton>Secondary</BcButton>
      <BcButton variant="ghost">Ghost</BcButton>
      <BcButton variant="danger">Danger</BcButton>
      <BcButton variant="danger-ghost">Danger ghost</BcButton>
      <BcButton variant="primary" loading>Loading</BcButton>
      <BcButton disabled>Disabled</BcButton>
      <BcButton size="sm">Small</BcButton>
      <BcButton href="https://brenon.cloud" target="_blank">External</BcButton>
      <BcButton to="/services" variant="ghost">Router link</BcButton>
      <BcButton icon-only variant="ghost">
        <template #icon><DotsIcon class="h-5 w-5" /></template>
        Icon only
      </BcButton>
    </div>
  </section>

  <section>
    <h2 class="text-section-title text-fg">BcBadge · BcStatus</h2>
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <BcBadge v-for="tone in tones" :key="tone" :tone="tone">{{ tone }}</BcBadge>
    </div>
    <div class="mt-4 flex flex-wrap items-center gap-6">
      <BcStatus v-for="s in ['starting', 'active', 'stopped', 'error']" :key="s" :status="s" />
    </div>
  </section>
</template>

<script setup>
import { DotsIcon } from '../../../components/icons/Icons.js'
import { BcBadge, BcButton, BcStatus } from '../../../components/bc/index.js'

const tones = ['neutral', 'brand', 'info', 'success', 'warning', 'danger']
</script>
