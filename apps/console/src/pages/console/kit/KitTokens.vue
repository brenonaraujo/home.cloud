<template>
  <section>
    <h2 class="text-section-title text-fg">Colour tokens</h2>
    <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      <div v-for="swatch in swatches" :key="swatch.name" class="rounded-card border border-line p-3">
        <div class="h-10 rounded-control border border-line" :class="swatch.cls" />
        <p class="mt-2 font-mono text-xs text-fg-muted">{{ swatch.name }}</p>
      </div>
    </div>
    <div class="mt-4 rounded-card border border-line bg-surface-raised p-4 text-sm">
      <p class="text-fg">fg — primary text</p>
      <p class="text-fg-muted">fg-muted — secondary text (6.99:1 on raised)</p>
      <p class="text-fg-subtle">fg-subtle — hints, hosts (5.73:1 on raised)</p>
      <p class="text-eyebrow-label mt-2">eyebrow — 12px uppercase</p>
    </div>
  </section>
</template>

<script setup>
const swatches = [
  { name: 'surface', cls: 'bg-surface' },
  { name: 'surface-raised', cls: 'bg-surface-raised' },
  { name: 'surface-overlay', cls: 'bg-surface-overlay' },
  { name: 'line-strong', cls: 'bg-line-strong' },
  { name: 'brand-300', cls: 'bg-brand-300' },
  { name: 'brand-500', cls: 'bg-brand-500' },
  { name: 'info-500', cls: 'bg-info-500' },
  { name: 'success-500', cls: 'bg-success-500' },
  { name: 'warning-500', cls: 'bg-warning-500' },
  { name: 'danger-500', cls: 'bg-danger-500' },
  { name: 'category-cyan', cls: 'bg-category-cyan' },
  { name: 'category-purple', cls: 'bg-category-purple' },
  { name: 'fg-muted', cls: 'bg-fg-muted' },
  { name: 'fg-subtle', cls: 'bg-fg-subtle' }
]
</script>
