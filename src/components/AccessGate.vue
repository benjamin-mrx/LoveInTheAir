<script setup lang="ts">
import { ref } from 'vue'

const selectedDate = ref('')
const hasError = ref(false)

const isUnlocked = ref(sessionStorage.getItem('love-access') === 'granted')

function checkDate() {
  if (selectedDate.value === '2026-05-30') {
    sessionStorage.setItem('love-access', 'granted')
    isUnlocked.value = true
    hasError.value = false
  } else {
    hasError.value = true
  }
}
</script>

<template>
  <slot v-if="isUnlocked" />

  <main v-else class="access-screen">
    <section class="access-card">
      <div class="heart">♡</div>

      <p class="eyebrow">LOVE IN THE AIR</p>

      <h1>Un petit secret entre nous...</h1>

      <p class="question">Quelle est la date où l'on s'est mis ensemble ?</p>

      <form @submit.prevent="checkDate">
        <label for="couple-date">Notre date spéciale</label>

        <input
          id="couple-date"
          v-model="selectedDate"
          type="date"
          required
          @input="hasError = false"
        />

        <button class="button-primary" type="submit">Entrer dans notre univers ♡</button>
      </form>

      <Transition name="alert">
        <div v-if="hasError" class="intruder-alert" role="alert">
          <span class="alert-icon">⚠</span>
          <p>ALERTE : INTRUS DETECTE</p>
        </div>
      </Transition>
    </section>
  </main>
</template>

<style scoped>
.access-screen {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: radial-gradient(ellipse at 50% 35%, var(--glow), transparent 65%), var(--bg);
}

.access-card {
  width: min(100%, 480px);
  padding: 40px 30px;
  text-align: center;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 28px;
  box-shadow: 0 12px 50px var(--glow);
}

.heart {
  color: var(--accent-bright);
  font-size: 56px;
  line-height: 1.2;
}

.eyebrow {
  color: var(--accent);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.25em;
}

h1 {
  color: var(--text);
  font-size: clamp(24px, 5vw, 32px);
}

.question {
  color: var(--text-muted);
  line-height: 1.6;
  margin: 24px 0;
}

form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  text-align: left;
}

label {
  color: var(--text);
  font-weight: 600;
}

input[type='date'] {
  width: 100%;
  min-height: 48px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
}

.button-primary {
  margin-top: 6px;
  background: var(--accent);
  color: #211735;
  border: 0;
  border-radius: 14px;
  padding: 14px 18px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 0 20px var(--glow);
  transition: transform 200ms ease;
}

.button-primary:hover {
  transform: translateY(-2px);
}

.intruder-alert {
  margin-top: 28px;
  padding: 20px 12px;
  border: 2px solid #ff3030;
  border-radius: 14px;
  background: rgb(255 0 0 / 10%);
  color: #ff3030;
  font-weight: 900;
  font-size: clamp(18px, 4vw, 25px);
  overflow-wrap: anywhere;
  animation: alert-pulse 700ms ease-in-out infinite alternate;
}

.intruder-alert p {
  margin: 8px 0 0;
}

.alert-icon {
  font-size: 36px;
}

.alert-enter-active,
.alert-leave-active {
  transition:
    opacity 200ms ease,
    transform 200ms ease;
}

.alert-enter-from,
.alert-leave-to {
  opacity: 0;
  transform: scale(0.9);
}

@keyframes alert-pulse {
  from {
    box-shadow: 0 0 5px rgb(255 48 48 / 15%);
  }
  to {
    box-shadow: 0 0 25px rgb(255 48 48 / 45%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .intruder-alert {
    animation: none;
  }
}
</style>
