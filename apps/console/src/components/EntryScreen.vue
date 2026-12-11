<template>
  <BcSplash :message="text" :error="unconfigured || auth.loginFailed" :busy="!waiting">
    <BcButton v-if="auth.loginFailed" variant="primary" @click="retry">{{ t('auth.retry') }}</BcButton>
    <BcButton v-else-if="waiting" variant="primary" @click="retry">{{ t('auth.signIn') }}</BcButton>
  </BcSplash>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BcButton from './bc/BcButton.vue'
import BcSplash from './bc/BcSplash.vue'
import { authMode, isLiveOidc } from '../config/auth.js'
import { signOutHeld } from '../config/sign-out-mark.mjs'
import { useAuthStore } from '../stores/authStore'

const props = defineProps({
  message: { type: String, default: '' },
  returnTo: { type: String, default: '' },
  // Rota barrada pelo guard: depois de uma saída sem login novo, espera o clique da pessoa.
  gate: { type: Boolean, default: false }
})

const { t } = useI18n()
const auth = useAuthStore()
const retried = ref(false)
const held = props.gate && isLiveOidc() && signOutHeld()
const waiting = computed(() => held && !retried.value && !auth.leaving && !auth.isAuthenticated)

const unconfigured = authMode() === 'unconfigured'

const text = computed(() => {
  if (unconfigured) return t('auth.unconfigured')
  if (auth.leaving) return t('auth.signingOut')
  if (auth.loginFailed) {
    if (auth.error === 'elsewhere') return t('auth.signedOut')
    return auth.error === 'interrupted' ? t('auth.notCompleted') : t('auth.identityError')
  }
  if (waiting.value) return t('auth.signedOut')
  return (!retried.value && props.message) || t('auth.signingIn')
})

// A rota barrada não muda a URL: o login volta para ela.
const barred = () => (held ? `${location.pathname}${location.search}${location.hash}` : '')

function retry() {
  retried.value = true
  auth.retryLogin(props.returnTo || barred()).catch(() => {})
}
</script>
