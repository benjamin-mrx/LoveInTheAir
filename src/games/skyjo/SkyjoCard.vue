<script setup lang="ts">
import type { SkyjoCard } from './skyjo'

defineProps<{
  card: SkyjoCard | null
  disabled?: boolean
}>()

const emit = defineEmits<{
  select: []
}>()

function cardColor(value: number): string {
  if (value <= -1) return '#173b77'
  if (value === 0) return '#63c8ed'
  if (value <= 4) return '#7dcf72'
  if (value <= 8) return '#f4d94f'
  return '#e94f50'
}
</script>

<template>
  <button
    v-if="card"
    class="skyjo-card"
    :class="{
      hidden: !card.revealed,
      disabled,
    }"
    :style="card.revealed ? { '--card-color': cardColor(card.value) } : {}"
    :disabled="disabled"
    type="button"
    :aria-label="card.revealed ? `Carte ${card.value}` : 'Carte cachée'"
    @click="emit('select')"
  >
    <template v-if="card.revealed">
      <span class="card-value">{{ card.value }}</span>
    </template>
    <template v-else>
      <span class="card-back-mark">♡</span>
    </template>
  </button>

  <div v-else class="skyjo-card empty" aria-hidden="true" />
</template>

<style scoped>
.skyjo-card {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 0.72;
  min-width: 0;
  padding: 0;
  color: white;
  background: var(--card-color);
  border: 2px solid rgba(255, 255, 255, 0.9);
  border-radius: 9px;
  box-shadow: 0 3px 7px rgba(0, 0, 0, 0.15);
  cursor: pointer;
  transition:
    transform 160ms ease,
    box-shadow 160ms ease;
}

.skyjo-card:not(:disabled):hover {
  transform: translateY(-3px);
  box-shadow: 0 6px 12px rgba(0, 0, 0, 0.2);
}

.skyjo-card:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

.card-value {
  font-size: clamp(16px, 2.2vw, 29px);
  font-weight: 850;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.hidden {
  color: white;
  background: repeating-linear-gradient(45deg, #302347, #302347 6px, #49345f 6px, #49345f 12px);
  border-color: #b7a3d3;
}

.card-back-mark {
  font-size: clamp(16px, 2vw, 24px);
}

.empty {
  visibility: hidden;
  pointer-events: none;
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}

.disabled {
  cursor: default;
}

@media (prefers-reduced-motion: reduce) {
  .skyjo-card {
    transition: none;
  }
}
</style>
