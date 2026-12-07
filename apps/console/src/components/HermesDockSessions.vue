<template>
  <BcButton
    v-if="allowed"
    :href="dashboardHref"
    target="_blank"
    rel="noopener noreferrer"
    variant="ghost"
    size="sm"
    @click.prevent="openDashboard"
  >
    {{ t('console.site.dockOpenDashboard') }}
  </BcButton>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  canUseHermesSessions,
  hermesDashboardUrl,
  openNativeSurface
} from '../api/hermesSessions.js'
import { BcButton } from './bc/index.js'

const props = defineProps({
  instance: { type: Object, default: null }
})

const { t } = useI18n()
const allowed = computed(() => canUseHermesSessions(props.instance))
const dashboardHref = computed(() => hermesDashboardUrl(props.instance))

function openDashboard() {
  openNativeSurface(dashboardHref.value)
}
</script>
