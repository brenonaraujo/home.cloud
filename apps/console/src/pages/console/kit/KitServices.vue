<template>
  <section>
    <h2 class="text-section-title text-fg">BcServiceCard · BcServiceRow</h2>
    <div class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <BcServiceCard v-for="app in services" :key="app.id" :app="app" />
    </div>
    <BcPanel class="mt-4" flush title="Rows in a flush panel" heading-tag="h3">
      <ul>
        <BcServiceRow v-for="app in services" :key="app.id" :app="app" />
      </ul>
    </BcPanel>
  </section>
</template>

<script setup>
import { BcPanel, BcServiceCard, BcServiceRow } from '../../../components/bc/index.js'
import { CONSOLE_SERVICES } from '../../../config/console-registry.js'

// One semantic tint and the two category tints.
const services = CONSOLE_SERVICES.filter((app) => ['draw', 'n8n', 'minio'].includes(app.id))
</script>
