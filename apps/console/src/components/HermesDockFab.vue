<template>
  <button
    type="button"
    class="hermes-fab pointer-events-auto"
    :class="{ 'is-open': open }"
    :aria-label="open ? t('console.site.dockClose') : t('console.site.startChat')"
    :aria-expanded="open ? 'true' : 'false'"
  >
    <span class="hermes-fab__glow" aria-hidden="true" />
    <span class="hermes-fab__face">
      <svg v-if="!open" viewBox="0 0 32 32" class="h-6 w-6" fill="none" aria-hidden="true">
        <path
          d="M16 5l2.1 6.6L25 14l-6.9 2.4L16 23l-2.1-6.6L7 14l6.9-2.4L16 5Z"
          fill="currentColor"
        />
        <path
          d="M24.5 20.5l.9 2.8 2.8.9-2.8.9-.9 2.8-.9-2.8-2.8-.9 2.8-.9.9-2.8Z"
          fill="currentColor"
        />
      </svg>
      <svg v-else viewBox="0 0 16 16" class="h-4 w-4" fill="none" aria-hidden="true">
        <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </span>
  </button>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

// Not a BcButton: see "Exceções" in docs/design-kit.md.
defineProps({
  open: { type: Boolean, required: true }
})

const { t } = useI18n()
</script>

<style scoped>
.hermes-fab {
  position: relative;
  display: flex;
  height: 3.5rem;
  width: 3.5rem;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: theme('colors.brand.500');
  color: rgb(var(--bc-fg-inverse));
  border: 0;
  cursor: pointer;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.35), 0 0 0 1px theme('colors.brand.500 / 35%');
  transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 280ms ease;
}
.hermes-fab:hover {
  transform: translateY(-2px) scale(1.04);
  box-shadow: 0 12px 28px rgb(0 0 0 / 0.4), 0 0 0 1px theme('colors.brand.500 / 50%');
}
.hermes-fab:active {
  transform: scale(0.96);
}
.hermes-fab.is-open {
  transform: rotate(90deg);
  box-shadow: 0 6px 16px rgb(0 0 0 / 0.3);
}
.hermes-fab__face {
  position: relative;
  z-index: 1;
  display: flex;
}
.hermes-fab__glow {
  position: absolute;
  inset: -6px;
  border-radius: inherit;
  background: theme('colors.brand.500 / 28%');
  filter: blur(8px);
  animation: hermes-pulse 2.8s ease-in-out infinite;
}
@media (max-width: 639px) {
  .hermes-fab {
    height: 3rem;
    width: 3rem;
  }
}

@keyframes hermes-pulse {
  0%, 100% { opacity: 0.35; transform: scale(1); }
  50% { opacity: 0.8; transform: scale(1.08); }
}
@media (prefers-reduced-motion: reduce) {
  .hermes-fab,
  .hermes-fab__glow {
    animation: none;
    transition: none;
  }
}
</style>
