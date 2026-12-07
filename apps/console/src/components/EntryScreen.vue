<template>
  <BcSplash :message="text" :error="auth.loginFailed">
    <BcButton v-if="auth.loginFailed" variant="primary" @click="retry">{{ t('auth.retry') }}</BcButton>
  </BcSplash>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BcButton from './bc/BcButton.vue'
import BcSplash from './bc/BcSplash.vue'
import { useAuthStore } from '../stores/authStore'

const props = defineProps({
  message: { type: String, default: '' },
  returnTo: { type: String, default: '' }
})

const { t } = useI18n()
const auth = useAuthStore()
const retried = ref(false)

const text = computed(() => {
  if (auth.leaving) return t('auth.signingOut')
  if (auth.loginFailed) return auth.error === 'interrupted' ? t('auth.notCompleted') : t('auth.identityError')
  return (!retried.value && props.message) || t('auth.signingIn')
})

function retry() {
  retried.value = true
  auth.retryLogin(props.returnTo).catch(() => {})
}
</script>
