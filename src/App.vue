<script setup lang="ts">
import { ref, watch } from 'vue'
import AccessGate from './components/AccessGate.vue'
import AppNavbar from './components/AppNavbar.vue'

type Theme = 'light' | 'dark'

const theme = ref<Theme>(localStorage.getItem('love-theme') === 'dark' ? 'dark' : 'light')

watch(
  theme,
  (value) => {
    document.documentElement.dataset.theme = value
    localStorage.setItem('love-theme', value)
  },
  { immediate: true },
)

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
}
</script>

<template>
  <AccessGate>
    <AppNavbar />
    <RouterView />
  </AccessGate>

  <button
    class="button-primary theme-toggle"
    type="button"
    @click="toggleTheme"
    :aria-label="theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'"
  >
    {{ theme === 'dark' ? '☀️ Thème clair' : '🌙 Thème sombre' }}
  </button>
</template>
