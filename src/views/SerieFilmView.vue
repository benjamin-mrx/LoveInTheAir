<template>
  <main class="category-page">
    <p class="eyebrow">NOTRE UNIVERS</p>
    <h1 class="hero-title">Serie et Film</h1>
    <p>Liste des séries et film qu'on veut regarder avec des liens pour y regarder.</p>
    <p class="coming-soon">Des nouveautés arrivent bientôt ♡</p>
  </main>
</template>

<style scoped>
.category-page {
  width: min(1000px, 100%);
  margin: 0 auto;
  padding: 80px 24px;
  text-align: center;
}

.category-page > p:not(.eyebrow) {
  color: var(--text-muted);
  line-height: 1.8;
}

.eyebrow {
  color: var(--accent);
  letter-spacing: 0.2em;
  font-size: 12px;
  font-weight: 800;
}

.coming-soon {
  margin-top: 50px;
  padding: 30px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface);
  box-shadow: 0 8px 30px var(--glow);
}
</style>
