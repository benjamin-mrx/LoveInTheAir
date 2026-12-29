<script setup lang="ts">
import { RouterLink } from 'vue-router'

type Game = {
  title: string
  description: string
  image: string
  path: string
  available: boolean
  players: string
}

const games: Game[] = [
  {
    title: 'UNO',
    description:
      'Associe les couleurs, joue tes cartes au bon moment et sois le premier à vider ta main.',
    image: '/images/games/Uno.png',
    path: '/games/uno',
    available: false,
    players: '2 joueurs',
  },
  {
    title: 'Skyjo',
    description:
      'Révèle et échange tes cartes pour terminer la partie avec le moins de points possible.',
    image: '/images/games/skyjo.png',
    path: '/games/skyjo',
    available: true,
    players: '2 joueurs',
  },
]
</script>

<template>
  <main class="games-page">
    <header class="games-header">
      <p class="eyebrow">NOTRE UNIVERS</p>
      <h1 class="hero-title">Nos jeux 🎮</h1>
      <p class="games-intro">
        Des classiques, un peu de compétition et surtout de bons moments à partager ensemble. ♡
      </p>
    </header>

    <section class="games-grid" aria-label="Liste des jeux">
      <template v-for="game in games" :key="game.title">
        <RouterLink v-if="game.available" :to="game.path" class="game-card">
          <div class="game-image-wrapper">
            <img
              :src="game.image"
              :alt="`Photo du jeu ${game.title}`"
              class="game-image"
              loading="lazy"
            />
            <span class="game-status available"> Jouer </span>
          </div>

          <div class="game-content">
            <h2>{{ game.title }}</h2>
            <p class="game-description">
              {{ game.description }}
            </p>
            <p class="game-players">
              <span aria-hidden="true">♟</span>
              {{ game.players }}
            </p>
            <span class="game-link"> Découvrir le jeu <span aria-hidden="true">→</span> </span>
          </div>
        </RouterLink>

        <article v-else class="game-card game-card-disabled">
          <div class="game-image-wrapper">
            <img
              :src="game.image"
              :alt="`Photo du jeu ${game.title}`"
              class="game-image"
              loading="lazy"
            />
            <span class="game-status coming-soon"> Bientôt disponible </span>
          </div>

          <div class="game-content">
            <h2>{{ game.title }}</h2>
            <p class="game-description">
              {{ game.description }}
            </p>
            <p class="game-players">
              <span aria-hidden="true">♟</span>
              {{ game.players }}
            </p>
            <span class="game-link muted-link"> En préparation ♡ </span>
          </div>
        </article>
      </template>
    </section>

    <footer class="games-footer">
      <span aria-hidden="true">♡</span>
      <p>D'autres jeux viendront agrandir notre collection.</p>
    </footer>
  </main>
</template>

<style scoped>
.games-page {
  width: min(1200px, 100%);
  margin: 0 auto;
  padding: 64px 24px 48px;
}

.games-header {
  text-align: center;
  margin-bottom: 48px;
}

.eyebrow {
  color: var(--accent);
  letter-spacing: 0.2em;
  font-size: 12px;
  font-weight: 800;
}

.hero-title {
  margin: 12px 0;
}

.games-intro {
  max-width: 620px;
  margin: 0 auto;
  color: var(--text-muted);
  line-height: 1.8;
}

.games-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
}

.game-card {
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  color: var(--text);
  text-decoration: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 22px;
  box-shadow: 0 8px 30px var(--glow);
  transition:
    transform 180ms ease,
    border-color 180ms ease,
    box-shadow 180ms ease;
}

a.game-card:hover {
  transform: translateY(-5px);
  border-color: var(--accent);
  box-shadow: 0 14px 36px var(--glow);
}

a.game-card:focus-visible {
  outline: 3px solid var(--accent-bright);
  outline-offset: 4px;
}

.game-card-disabled {
  opacity: 0.82;
}

.game-image-wrapper {
  position: relative;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--surface-soft);
}

.game-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 250ms ease;
}

a.game-card:hover .game-image {
  transform: scale(1.04);
}

.game-status {
  position: absolute;
  left: 14px;
  bottom: 14px;
  padding: 7px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 750;
  backdrop-filter: blur(8px);
}

.available {
  color: white;
  background: var(--accent);
}

.coming-soon {
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
}

.game-content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  flex: 1;
  padding: 22px;
}

.game-content h2 {
  margin: 0 0 10px;
  font-size: 23px;
}

.game-description {
  flex: 1;
  margin: 0;
  color: var(--text-muted);
  line-height: 1.7;
  font-size: 14px;
}

.game-players {
  margin: 18px 0;
  color: var(--text-muted);
  font-size: 12px;
}

.game-link {
  color: var(--accent);
  font-weight: 750;
  font-size: 14px;
}

.muted-link {
  color: var(--text-muted);
}

.games-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 48px;
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface-soft);
  color: var(--text-muted);
  text-align: center;
}

.games-footer p {
  margin: 0;
}

.games-footer span {
  color: var(--accent-pink);
}

@media (max-width: 850px) {
  .games-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .games-page {
    padding: 40px 16px;
  }

  .games-grid {
    grid-template-columns: 1fr;
    gap: 20px;
  }

  .games-header {
    margin-bottom: 32px;
  }

  .game-content {
    padding: 20px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .game-card,
  .game-image {
    transition: none;
  }
}
</style>
