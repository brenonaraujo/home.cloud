<template>
  <BcMenu
    id="console-language"
    ref="menu"
    variant="ghost"
    size="sm"
    width="sm"
    placement="top-below-lg"
    :label="t('console.nav.language', { lang: current.name })"
    :menu-label="t('console.nav.languageMenu')"
  >
    <template #icon><span aria-hidden="true">{{ current.flag }}</span></template>
    <template #trigger="{ open }">
      <span class="flex items-center gap-2">
        {{ current.name }}
        <ChevronRightIcon class="h-4 w-4 transition-transform duration-fast" :class="open ? '-rotate-90' : 'rotate-90'" />
      </span>
    </template>
    <BcMenuItem
      v-for="language in LANGUAGES"
      :key="language.code"
      :checked="locale === language.code"
      @click="select(language.code)"
    >
      <template #icon><span aria-hidden="true">{{ language.flag }}</span></template>
      {{ language.name }}
    </BcMenuItem>
  </BcMenu>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BcMenu, BcMenuItem } from '../bc/index.js'
import { ChevronRightIcon } from '../icons/Icons.js'

const LANGUAGES = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'pt', name: 'Português', flag: '🇧🇷' }
]

const { t, locale } = useI18n()
const menu = ref(null)

const current = computed(() => LANGUAGES.find((lang) => lang.code === locale.value) || LANGUAGES[0])

function select(code) {
  locale.value = code
  try {
    localStorage.setItem('preferred-language', code)
  } catch {
    /* private mode: the choice still applies to this tab */
  }
  menu.value.close({ restoreFocus: true })
}
</script>
