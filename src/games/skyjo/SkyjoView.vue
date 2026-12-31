<script setup lang="ts">
import { RouterLink } from 'vue-router'

const modes = [
  {
    title: 'En ligne',
    description: 'Affrontez-vous à distance, chacun depuis son appareil.',
    icon: '🌐',
    available: true,
    to: '/games/skyjo/online',
  },
  {
    title: 'En local',
    description: 'Jouez à deux sur le même appareil, chacun son tour.',
    icon: '👥',
    available: true,
    to: '/games/skyjo/local',
  },
  {
    title: 'Contre une IA',
    description: 'Entraîne-toi contre SkyJoker et choisis son niveau de difficulté.',
    icon: '🤖',
    available: true,
    to: '/games/skyjo/ai',
  },
]
</script>

<template>
  <main class="skyjo-menu-page">
    <section class="mode-menu">
      <RouterLink to="/games" class="back-link"> ← Retour aux jeux </RouterLink>

      <header class="menu-header">
        <p class="eyebrow">LoveInTheAir</p>
        <h1 class="hero-title">Skyjo</h1>
        <p class="intro">Comment souhaitez-vous jouer ? Choisissez votre mode de jeu.</p>
      </header>

      <div class="mode-list">
        <template v-for="mode in modes" :key="mode.title">
          <RouterLink v-if="mode.available" :to="mode.to" class="mode-card">
            <span class="mode-icon" aria-hidden="true">
              {{ mode.icon }}
            </span>

            <span class="mode-text">
              <span class="mode-title">{{ mode.title }}</span>
              <span class="mode-description">
                {{ mode.description }}
              </span>
            </span>

            <span class="mode-action"> Choisir <span aria-hidden="true">→</span> </span>
          </RouterLink>

          <article v-else class="mode-card mode-disabled" aria-disabled="true">
            <span class="mode-icon" aria-hidden="true">
              {{ mode.icon }}
            </span>

            <span class="mode-text">
              <span class="mode-title">{{ mode.title }}</span>
              <span class="mode-description">
                {{ mode.description }}
              </span>
            </span>

            <span class="unavailable-label"> Non disponible actuellement </span>
          </article>
        </template>
      </div>

      <p class="menu-footer">Le plus important, c'est de jouer ensemble. ♡</p>
    </section>
  </main>
</template>

<style scoped>
.skyjo-menu-page {
  min-height: 75vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 20px;
}

.mode-menu {
  width: min(680px, 100%);
  margin: auto;
}

.back-link {
  display: inline-block;
  margin-bottom: 30px;
  color: var(--text-muted);
  font-size: 14px;
  text-decoration: none;
  transition: color 180ms ease;
}

.back-link:hover {
  color: var(--accent);
}

.menu-header {
  text-align: center;
  margin-bottom: 32px;
}

.eyebrow {
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.2em;
}

.hero-title {
  margin: 10px 0;
}

.intro {
  color: var(--text-muted);
  line-height: 1.7;
}

.mode-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.mode-card {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  min-width: 0;
  padding: 22px;
  color: var(--text);
  text-align: left;
  text-decoration: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 20px;
  box-shadow: 0 8px 26px var(--glow);
  transition:
    transform 180ms ease,
    border-color 180ms ease,
    box-shadow 180ms ease;
  box-sizing: border-box;
}

a.mode-card:hover {
  transform: translateY(-3px);
  border-color: var(--accent);
  box-shadow: 0 12px 30px var(--glow);
}

a.mode-card:focus-visible {
  outline: 3px solid var(--accent-bright);
  outline-offset: 4px;
}

.mode-icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  font-size: 27px;
  background: var(--surface-soft);
  border-radius: 16px;
}

.mode-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.mode-title {
  font-size: 18px;
  font-weight: 800;
}

.mode-description {
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.6;
}

.mode-action {
  flex-shrink: 0;
  color: var(--accent);
  font-size: 13px;
  font-weight: 800;
}

.mode-disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.unavailable-label {
  flex-shrink: 0;
  max-width: 145px;
  padding: 7px 10px;
  color: var(--text-muted);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 11px;
  line-height: 1.4;
  text-align: center;
}

.menu-footer {
  margin-top: 30px;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}

@media (max-width: 560px) {
  .skyjo-menu-page {
    min-height: 70vh;
    padding: 32px 16px;
  }

  .mode-card {
    flex-wrap: wrap;
    gap: 12px;
    padding: 17px;
  }

  .mode-icon {
    width: 46px;
    height: 46px;
    font-size: 23px;
  }

  .mode-text {
    flex-basis: calc(100% - 65px);
  }

  .mode-action,
  .unavailable-label {
    margin-left: 58px;
  }

  .unavailable-label {
    max-width: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mode-card,
  .back-link {
    transition: none;
  }
}
</style>
