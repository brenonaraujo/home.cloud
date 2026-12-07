<template>
  <BcMenu id="console-session" ref="menu" class="shrink-0" :label="t('console.nav.sessionMenu')" size="sm" width="md">
    <template #icon>
      <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-xs font-semibold text-brand-200">
        {{ initials }}
      </span>
    </template>
    <template #trigger>
      <span class="block max-w-[6.5rem] truncate lg:max-w-[8.5rem]">{{ sessionLabel }}</span>
    </template>
    <div class="border-b border-line px-3 py-2" role="none">
      <p class="truncate text-sm text-fg">{{ sessionLabel }}</p>
      <p v-if="auth.email && auth.email !== sessionLabel" class="truncate font-mono text-xs text-fg-muted">
        {{ auth.email }}
      </p>
    </div>
    <BcMenuItem to="/account">{{ t('console.nav.account') }}</BcMenuItem>
    <BcMenuItem to="/billing">{{ t('console.nav.billing') }}</BcMenuItem>
    <div class="my-1 border-t border-line" role="none" />
    <BcMenuItem @click="auth.logout()">{{ t('navbar.logout') }}</BcMenuItem>
  </BcMenu>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../../stores/authStore'
import { useConsoleUi } from '../../composables/useConsoleUi'
import { BcMenu, BcMenuItem } from '../bc/index.js'

const { t } = useI18n()
const route = useRoute()
const auth = useAuthStore()
const { initials, sessionLabel } = useConsoleUi()
const menu = ref(null)

// Back and forward change the page without a click on an item.
watch(() => route.fullPath, () => menu.value?.close())
</script>
