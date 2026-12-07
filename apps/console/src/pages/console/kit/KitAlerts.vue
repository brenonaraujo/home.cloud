<template>
  <section>
    <h2 class="text-section-title text-fg">BcAlert</h2>
    <div class="mt-4 flex flex-col gap-3">
      <BcAlert tone="info" title="Info" :live="false">Something worth knowing.</BcAlert>
      <BcAlert tone="success" title="Success" :live="false">Saved.</BcAlert>
      <BcAlert tone="warning" title="Warning" :live="false">
        Check this before continuing.
        <template #actions><BcButton size="sm">Retry</BcButton></template>
      </BcAlert>
      <BcAlert tone="danger" :live="false">Could not save right now.</BcAlert>
    </div>
  </section>
</template>

<script setup>
import { BcAlert, BcButton } from '../../../components/bc/index.js'
</script>
