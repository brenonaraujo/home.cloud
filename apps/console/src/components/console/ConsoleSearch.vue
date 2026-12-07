<template>
  <div ref="root" class="relative w-full max-w-xl">
    <!-- Phones: an icon button opens the field as a sheet over the topbar. -->
    <BcButton
      v-if="!sheet"
      ref="trigger"
      variant="ghost"
      icon-only
      class="sm:hidden"
      :aria-label="t('console.search.open')"
      aria-controls="console-search"
      @click="openSheet"
    >
      <template #icon><SearchIcon class="h-5 w-5" /></template>
    </BcButton>

    <div
      :class="sheet
        ? 'fixed inset-x-0 top-0 z-50 flex items-center gap-2 border-b border-line bg-surface px-4 py-2 shadow-xl'
        : 'hidden sm:block'"
    >
      <div class="min-w-0 flex-1">
        <BcCombobox
          id="console-search"
          ref="combobox"
          v-model="query"
          v-model:open="open"
          :options="options"
          :label="t('console.search.placeholder')"
          :placeholder="t('console.search.placeholder')"
          :list-label="searching ? t('console.search.results') : t('console.home.recent')"
          :empty-text="searching ? t('console.search.empty') : t('console.empty')"
          :boundary="root"
          @select="go"
          @dismiss="cancelSheet"
          @outside="sheet = false"
        >
          <template #leading><SearchIcon class="h-4 w-4" /></template>
          <template #trailing>
            <kbd
              class="hidden rounded-control border border-line-strong/60 px-1.5 py-0.5 font-mono text-xs text-fg-subtle lg:inline"
              aria-hidden="true"
            >{{ modifier }}K</kbd>
          </template>
        </BcCombobox>
      </div>
      <BcButton v-if="sheet" variant="ghost" size="sm" class="shrink-0" @click="cancelSheet">
        {{ t('console.search.cancel') }}
      </BcButton>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/authStore'
import { useConsoleStore } from '../../stores/consoleStore'
import { useConsoleUi } from '../../composables/useConsoleUi'
import { claimFocus } from '../../composables/useFocusTrap.js'
import BcButton from '../bc/BcButton.vue'
import BcCombobox from '../bc/BcCombobox.vue'
import { SearchIcon } from '../icons/Icons.js'

const { t, locale } = useI18n()
const router = useRouter()
const auth = useAuthStore()
const catalog = useConsoleStore()
const { searchQuery: query } = storeToRefs(catalog)
const { label, host, iconOf, iconColor } = useConsoleUi()

const open = ref(false)
const sheet = ref(false)
const root = ref(null)
const combobox = ref(null)
const trigger = ref(null)

const modifier = computed(() =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
)

const searching = computed(() => Boolean(query.value.trim()))

const hits = computed(() => {
  if (!searching.value) return catalog.recentApps(auth.groups).slice(0, 6)
  return catalog.searchFor(auth.groups, query.value, locale.value).slice(0, 8)
})

const options = computed(() => hits.value.map((app) => ({
  value: app.id,
  label: label(app.title),
  hint: host(app.url),
  icon: iconOf(app.icon),
  iconClass: iconColor(app.color)
})))

async function openSheet() {
  sheet.value = true
  open.value = true
  await nextTick()
  combobox.value?.focus()
}

async function cancelSheet() {
  if (!sheet.value) return
  sheet.value = false
  open.value = false
  await nextTick()
  trigger.value?.$el.focus()
}

function go({ value }) {
  sheet.value = false
  query.value = ''
  router.push(`/services/${value}`)
}

async function onKey(event) {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return
  event.preventDefault()
  if (!(await claimFocus())) return
  if (window.matchMedia('(max-width: 639px)').matches) return openSheet()
  open.value = true
  combobox.value?.focus()
}

onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>
