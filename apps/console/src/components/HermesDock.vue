<template>
  <div
    v-if="showDock"
    ref="root"
    class="pointer-events-none fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6"
  >
    <div
      class="hermes-panel absolute bottom-[calc(3.5rem+0.75rem)] right-0 flex h-[min(42rem,calc(100vh-5.5rem))] w-[min(36rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-overlay border border-line bg-surface"
      :class="dock.open ? 'is-open pointer-events-auto' : 'is-hidden'"
      role="dialog"
      aria-modal="false"
      :aria-hidden="dock.open ? 'false' : 'true'"
      :inert="!dock.open"
      :aria-label="t('console.site.dockTitle')"
    >
        <div class="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-fg">{{ t('console.site.dockTitle') }}</p>
            <p class="truncate text-xs text-fg-muted">{{ t('console.site.dockHint') }}</p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <HermesDockSessions :instance="instance" />
            <BcButton ref="closeBtn" variant="ghost" icon-only @click="dock.close()">
              <template #icon><CloseIcon class="h-5 w-5" /></template>
              {{ t('console.site.dockClose') }}
            </BcButton>
          </div>
        </div>

        <iframe
          v-if="tuiSrc"
          :key="dock.nonce"
          class="min-h-0 w-full flex-1 border-0 bg-black"
          :src="tuiSrc"
          :title="t('console.site.dockTitle')"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        />
        <div v-else class="p-4">
          <BcAlert tone="warning">{{ panelError || t('console.site.dockNotReady') }}</BcAlert>
        </div>
    </div>

    <HermesDockFab ref="fab" :open="dock.open" @click="dock.toggle()" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '../stores/authStore'
import { useHermesDockStore } from '../stores/hermesDockStore'
import { useFocusTrap } from '../composables/useFocusTrap.js'
import { canManageHermes } from '../config/console-taxonomy.mjs'
import {
  fetchHermesInstances,
  hermesTuiUrl,
  humanHermesError,
  pickReadyHermesInstance,
  retainLiveInstance
} from '../api/hermesApi.js'
import { BcAlert, BcButton } from './bc/index.js'
import { CloseIcon } from './icons/Icons.js'
import HermesDockFab from './HermesDockFab.vue'
import HermesDockSessions from './HermesDockSessions.vue'

const { t } = useI18n()
const auth = useAuthStore()
const dock = useHermesDockStore()
const instance = ref(null)
const panelError = ref('')
const root = ref(null)
const fab = ref(null)
const closeBtn = ref(null)

// Not a BcDialog: the iframe stays mounted while closed and the page stays usable.
useFocusTrap(root, computed(() => dock.open), {
  modal: false,
  initialFocus: computed(() => closeBtn.value?.$el),
  fallback: computed(() => fab.value?.$el),
  onEscape: () => dock.close()
})

const canChat = computed(() => Boolean(instance.value?.ready && instance.value?.hostname))
const showDock = computed(() => !dock.suppressed && (dock.open || canChat.value))
const tuiSrc = computed(() => {
  const url = hermesTuiUrl(instance.value)
  return url.includes('/hermes/tui') ? url : ''
})

async function load() {
  if (!auth.isAuthenticated || !auth.idToken || !canManageHermes(auth.groups)) {
    instance.value = null
    dock.close()
    return
  }
  try {
    const data = await fetchHermesInstances(auth.idToken)
    const rows = Array.isArray(data.instances) ? data.instances : []
    instance.value = retainLiveInstance(instance.value, pickReadyHermesInstance(rows, auth.email), true)
    if (dock.open && !tuiSrc.value) panelError.value = t('console.site.dockNotReady')
    else panelError.value = ''
  } catch (err) {
    instance.value = retainLiveInstance(instance.value, null, false)
    if (dock.open) panelError.value = humanHermesError(err, t('console.site.dockError'))
  }
}

watch(
  () => [auth.ready, auth.isAuthenticated, auth.idToken, auth.email],
  () => {
    if (auth.ready) load()
  },
  { immediate: true }
)

watch(() => dock.nonce, () => {
  panelError.value = tuiSrc.value ? '' : t('console.site.dockNotReady')
})

watch(showDock, (on) => {
  dock.visible = on
}, { immediate: true })

watch(tuiSrc, (url) => {
  if (url) panelError.value = ''
})

onMounted(load)
</script>

<style scoped>
.hermes-panel {
  box-shadow: 0 24px 64px rgb(0 0 0 / 0.45);
  transform-origin: bottom right;
  transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}
.hermes-panel.is-hidden {
  opacity: 0;
  pointer-events: none;
  transform: translateY(12px) scale(0.94);
}
.hermes-panel.is-open {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .hermes-panel {
    transition: none;
  }
}
</style>
