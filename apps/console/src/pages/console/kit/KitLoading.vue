<template>
  <section>
    <h2 class="text-section-title text-fg">BcSkeleton</h2>
    <div class="mt-4 grid gap-4 sm:grid-cols-3"><BcSkeleton v-for="n in 3" :key="n" /></div>
  </section>

  <section>
    <h2 class="text-section-title text-fg">BcSplash</h2>
    <!-- Full screen in the app; shortened here so both states fit. -->
    <div class="mt-4 grid gap-4 lg:grid-cols-2">
      <BcSplash class="!min-h-0 rounded-card border border-line py-12" :message="t('auth.signingIn')" />
      <BcSplash class="!min-h-0 rounded-card border border-line py-12" :message="t('auth.identityError')" error>
        <BcButton variant="primary">{{ t('auth.retry') }}</BcButton>
      </BcSplash>
    </div>
  </section>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { BcButton, BcSkeleton, BcSplash } from '../../../components/bc/index.js'

const { t } = useI18n()
</script>
