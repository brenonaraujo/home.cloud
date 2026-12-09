<template>
  <router-view v-if="route.matched.length" />
  <EntryScreen v-else gate />
</template>

<script setup>
import { useRoute } from 'vue-router'
import EntryScreen from './components/EntryScreen.vue'

const route = useRoute()
</script>
