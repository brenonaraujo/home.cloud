<template>
  <EntryScreen :message="t('auth.completing')" />
</template>

<script setup>
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import EntryScreen from '../components/EntryScreen.vue'
import { useAuthStore } from '../stores/authStore'
import { PATHS } from '../config/console-paths.mjs'

const { t } = useI18n()
const router = useRouter()
const auth = useAuthStore()

onMounted(async () => {
  try {
    const to = await auth.completeLogin()
    router.replace(to)
  } catch {
    // Sem sessão o guard barra "/", e navegação barrada não troca a URL.
    if (auth.isAuthenticated) router.replace(PATHS.overview)
    else router.options.history.replace(PATHS.overview)
  }
})
</script>
