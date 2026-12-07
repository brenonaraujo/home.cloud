<template>
  <!-- Dev-only (import.meta.env.DEV): every bc-ui component and state. Copy is
       deliberately literal, this page never ships to members. -->
  <div class="space-y-12">
    <BcPageHeader
      :crumbs="[{ label: 'Design kit' }]"
      eyebrow="bc-ui"
      title="Design kit"
      subtitle="Tokens and components for the Brenon Cloud console. See docs/design-kit.md."
    >
      <template #actions>
        <BcButton variant="primary">Primary</BcButton>
        <BcButton>Secondary</BcButton>
      </template>
    </BcPageHeader>

    <KitTokens />
    <KitActions />
    <KitAlerts />
    <KitPanels @delete="dialog = true" />
    <KitServices />
    <KitFields />
    <KitOverlays v-model:open="dialog" />
    <KitLoading />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { BcButton, BcPageHeader } from '../../components/bc/index.js'
import KitActions from './kit/KitActions.vue'
import KitAlerts from './kit/KitAlerts.vue'
import KitFields from './kit/KitFields.vue'
import KitLoading from './kit/KitLoading.vue'
import KitOverlays from './kit/KitOverlays.vue'
import KitPanels from './kit/KitPanels.vue'
import KitServices from './kit/KitServices.vue'
import KitTokens from './kit/KitTokens.vue'

// Opened from the danger zone and from the overlays section.
const dialog = ref(false)
</script>
