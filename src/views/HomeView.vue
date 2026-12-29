<template>
  <main class="home">
    <section class="hero">
      <p class="eyebrow">NOTRE PETIT UNIVERS</p>

      <h1 class="hero-title">Love in the Air ♡</h1>

      <p class="subtitle">
        Des jeux, des souvenirs, des séries... Bred tout pour profiter de chaque instant à deux même
        à distance.
      </p>

      <RouterLink to="/games" class="button-primary discover"> Découvrir nos jeux ♡ </RouterLink>

      <div class="sparkles" aria-hidden="true">✦　✧　·　✧　✦</div>
    </section>

    <section class="categories">
      <h2>Notre univers, à nous deux</h2>

      <div class="category-grid">
        <RouterLink to="/jeux" class="game-card category-card">
          <span class="category-icon">🎮</span>
          <h3>Jeux</h3>
          <p>Défis, quiz et fous rires.</p>
          <span class="card-link">Découvrir →</span>
        </RouterLink>

        <RouterLink to="/series-films" class="game-card category-card">
          <span class="category-icon">🎬</span>
          <h3>Série & Film</h3>
          <p>Des histoires à deviner et à partager.</p>
          <span class="card-link">Découvrir →</span>
        </RouterLink>

        <RouterLink to="/wish-list" class="game-card category-card">
          <span class="category-icon">♡</span>
          <h3>Wish List</h3>
          <p>Toutes les choses qu'on veut vivre ensemble.</p>
          <span class="card-link">Découvrir →</span>
        </RouterLink>

        <RouterLink to="/musique" class="game-card category-card">
          <span class="category-icon">♫</span>
          <h3>Musique</h3>
          <p>Nos chansons et nos souvenirs.</p>
          <span class="card-link">Découvrir →</span>
        </RouterLink>

        <RouterLink to="/surprise" class="game-card category-card">
          <span class="category-icon">🎁</span>
          <h3>Surprise</h3>
          <p>Quelques secrets à découvrir...</p>
          <span class="card-link">Découvrir →</span>
        </RouterLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
.home {
  width: min(1120px, 100%);
  margin: 0 auto;
  padding: 32px 24px 100px;
}

.hero {
  position: relative;
  overflow: hidden;
  text-align: center;
  padding: clamp(55px, 10vw, 110px) 20px 70px;
  border-radius: 28px;
  background: radial-gradient(ellipse at 50% 20%, var(--glow), transparent 65%), var(--surface);
  border: 1px solid var(--border);
}

.eyebrow {
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.24em;
}

.hero-title {
  margin: 20px 0;
}

.subtitle {
  max-width: 520px;
  margin: 0 auto 28px;
  color: var(--text-muted);
  font-size: 17px;
  line-height: 1.8;
}

.discover {
  display: inline-block;
  text-decoration: none;
}

.sparkles {
  margin-top: 40px;
  color: var(--accent-bright);
  letter-spacing: 8px;
  text-shadow: 0 0 16px var(--glow);
}

.categories {
  padding-top: 50px;
}

.categories h2 {
  margin-bottom: 24px;
  color: var(--text);
  font-size: clamp(22px, 4vw, 30px);
}

.category-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.category-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: 210px;
  color: var(--text);
  text-decoration: none;
}

.category-icon {
  font-size: 30px;
  color: var(--accent-bright);
}

.category-card h3 {
  margin: 18px 0 8px;
}

.category-card p {
  margin: 0 0 18px;
  color: var(--text-muted);
  line-height: 1.6;
}

.card-link {
  margin-top: auto;
  color: var(--accent);
  font-weight: 700;
}

@media (max-width: 700px) {
  .home {
    padding: 18px 14px 100px;
  }

  .category-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  .category-card {
    padding: 18px;
  }
}

@media (max-width: 400px) {
  .category-grid {
    grid-template-columns: 1fr;
  }
}
</style>
