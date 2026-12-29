<script setup lang="ts">
import { ref } from 'vue'

const menuOpen = ref(false)

const links = [
  { label: 'Accueil', to: '/', icon: '⌂' },
  { label: 'Jeux', to: '/games', icon: '🎮' },
  { label: 'Série & Film', to: '/series-films', icon: '🎬' },
  { label: 'Wish List', to: '/wish-list', icon: '♡' },
  { label: 'Musique', to: '/musique', icon: '♫' },
  { label: 'Surprise', to: '/surprise', icon: '🎁' },
]
</script>

<template>
  <header class="navbar">
    <RouterLink to="/" class="brand" @click="menuOpen = false">
      <span class="brand-heart">♡</span>
      <span>Love in the Air</span>
    </RouterLink>

    <button
      class="menu-toggle"
      type="button"
      :aria-expanded="menuOpen"
      aria-label="Ouvrir ou fermer le menu"
      @click="menuOpen = !menuOpen"
    >
      {{ menuOpen ? '✕' : '☰' }}
    </button>

    <nav class="nav-links" :class="{ 'is-open': menuOpen }">
      <RouterLink
        v-for="link in links"
        :key="link.to"
        :to="link.to"
        class="nav-link"
        :class="{ 'nav-home': link.to === '/' }"
        @click="menuOpen = false"
      >
        <span class="nav-icon" aria-hidden="true">{{ link.icon }}</span>
        <span>{{ link.label }}</span>
      </RouterLink>
    </nav>
  </header>
</template>

<style scoped>
.navbar {
  position: sticky;
  top: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 16px clamp(16px, 4vw, 48px);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(18px);
  border-bottom: 1px solid var(--border);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  color: var(--text);
  text-decoration: none;
  font-weight: 800;
  font-size: 18px;
}

.brand-heart {
  color: var(--accent-bright);
  font-size: 30px;
  filter: drop-shadow(0 0 8px var(--glow));
}

.nav-links {
  display: flex;
  align-items: center;
  gap: 6px;
}

.nav-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 13px;
  border-radius: 12px;
  color: var(--text-muted);
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background 180ms ease,
    color 180ms ease,
    box-shadow 180ms ease;
}

.nav-link:hover {
  color: var(--text);
  background: var(--surface-soft);
}

.nav-link.router-link-exact-active {
  color: var(--text);
  background: var(--surface-soft);
  box-shadow:
    inset 0 0 0 1px var(--border),
    0 0 18px var(--glow);
}

.nav-link.router-link-exact-active .nav-icon {
  color: var(--accent-bright);
}

.nav-icon {
  font-size: 17px;
}

.menu-toggle {
  display: none;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  border-radius: 10px;
  padding: 8px 12px;
  font-size: 20px;
  cursor: pointer;
}

@media (max-width: 900px) {
  .navbar {
    flex-wrap: wrap;
  }

  .menu-toggle {
    display: block;
  }

  .nav-links {
    display: none;
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
  }

  .nav-links.is-open {
    display: flex;
  }

  .nav-link {
    padding: 13px 15px;
  }
}
</style>
