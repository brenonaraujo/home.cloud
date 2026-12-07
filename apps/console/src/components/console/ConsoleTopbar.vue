<template>
  <header class="relative z-30 flex h-14 min-w-0 shrink-0 items-center gap-2 border-b border-line bg-surface/90 px-4 backdrop-blur sm:gap-4">
    <BcButton class="lg:hidden" variant="ghost" icon-only @click="$emit('toggle-sidebar')">
      <template #icon><MenuIcon class="h-5 w-5" /></template>
      {{ t('console.nav.menu') }}
    </BcButton>

    <div class="min-w-0 flex-1">
      <ConsoleSearch />
    </div>

    <BcButton class="hidden shrink-0 lg:inline-flex" size="sm" :href="SITE_HOME">
      <template #icon><ArrowLeftIcon class="h-4 w-4" /></template>
      {{ t('console.nav.backToSite') }}
    </BcButton>

    <div class="hidden items-center gap-2 lg:flex">
      <router-link
        to="/billing"
        class="inline-flex min-h-target items-center rounded-control"
        :aria-label="t('console.nav.planLink', { plan: planLabel })"
      >
        <BcBadge :tone="isPaid ? 'brand' : 'neutral'">{{ planLabel }}</BcBadge>
      </router-link>
    </div>

    <div class="hidden lg:block">
      <LanguageSelector />
    </div>

    <BcButton
      to="/notifications"
      class="relative"
      variant="ghost"
      icon-only
      :aria-label="noteCount ? t('console.nav.notificationsUnread', { n: noteCount }) : t('console.nav.notifications')"
    >
      <template #icon>
        <BellIcon class="h-5 w-5" />
        <span
          v-if="noteCount"
          class="absolute right-0.5 top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-brand-500 px-1 text-xs font-semibold text-fg-inverse"
          aria-hidden="true"
        >
          {{ noteCount }}
        </span>
      </template>
    </BcButton>

    <ConsoleSessionMenu />
  </header>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { SITE_HOME } from '../../config/console-paths.mjs'
import { useAuthStore } from '../../stores/authStore'
import { useConsoleStore } from '../../stores/consoleStore'
import { useHermesInstanceStore } from '../../stores/hermesInstanceStore'
import { buildNotifications } from '../../config/console-overview.mjs'
import { unreadNotifications } from '../../config/console-prefs.mjs'
import { usePlan } from '../../composables/usePlan.js'
import LanguageSelector from '../ui/LanguageSelector.vue'
import { BcBadge, BcButton } from '../bc/index.js'
import ConsoleSearch from './ConsoleSearch.vue'
import ConsoleSessionMenu from './ConsoleSessionMenu.vue'
import { ArrowLeftIcon, BellIcon, MenuIcon } from '../icons/Icons.js'

defineEmits(['toggle-sidebar'])

const { t } = useI18n()
const auth = useAuthStore()
const catalog = useConsoleStore()
const hermesInstance = useHermesInstanceStore()
const { label: planLabel, isPaid } = usePlan()

const noteCount = computed(() => unreadNotifications(
  buildNotifications({ catalogOffline: Boolean(catalog.error), groups: auth.groups, hermesInstance: hermesInstance.hasInstance }),
  catalog.readNotificationIds
).length)
</script>
