<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Socket } from 'socket.io-client'
import SkyjoCard from './SkyjoCard.vue'

type EndMode = 'rounds' | 'points'
interface Config {
  endMode: EndMode
  targetRounds: number
  targetPoints: number
}
interface RoomState {
  code: string
  status: 'waiting' | 'ready' | 'playing'
  players: { name: string }[]
  config?: Config
  matchOver?: boolean
}
interface OnlineCard {
  value: number | null
  revealed: boolean
}
interface OnlinePlayer {
  name: string
  cards: (OnlineCard | null)[]
}
interface RoundResult {
  round: number
  scores: number[]
  totals: number[]
}
interface GameState {
  players: OnlinePlayer[]
  currentPlayerIndex: number
  phase:
    'dealing' | 'opening-reveal' | 'draw' | 'choose-slot' | 'choose-hidden-to-reveal' | 'finished'
  openingMessage: string
  discardTop: number | null
  deckCount: number
  pendingCard: number | null
  pendingSource: 'deck' | 'discard' | null
  notification: string
  roundEnder: number | null
  finalScores: number[] | null
  myPlayerIndex: number
  roundNumber: number
  totals: number[]
  roundResults: RoundResult[]
  config: Config
  matchOver: boolean
  winner: number | null
}
interface ServerResponse {
  ok: boolean
  error?: string
}

const props = defineProps<{ socket: Socket | null; roomState: RoomState }>()
const emit = defineEmits<{ notify: [message: string] }>()
const config = ref<Config>({ endMode: 'rounds', targetRounds: 5, targetPoints: 100 })
const game = ref<GameState | null>(null)
const waiting = ref(false)
const showEndCards = ref(false)
const isDealing = ref(false)
const dealtCards = ref(0)
const toastMessage = ref('')
const turnPopup = ref('')
let dealTimer: ReturnType<typeof setTimeout> | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined
let turnTimer: ReturnType<typeof setTimeout> | undefined

if (props.roomState.config) config.value = { ...props.roomState.config }

function send(event: string, payload?: unknown): Promise<ServerResponse> {
  if (!props.socket?.connected) {
    const message = 'Connexion au serveur perdue.'
    emit('notify', message)
    return Promise.resolve({ ok: false, error: message })
  }
  return new Promise((resolve) => {
    const callback = (response: ServerResponse) =>
      resolve(response ?? { ok: false, error: 'Réponse serveur invalide.' })
    if (payload === undefined) props.socket!.emit(event, callback)
    else props.socket!.emit(event, payload, callback)
  })
}

function onGameState(state: GameState | null) {
  if (!state) return
  game.value = state
  config.value = { ...state.config }
}
function onRoomState(state: RoomState) {
  if (state.config) config.value = { ...state.config }
}
function onRoomMessage(message: string) {
  announce(message)
}
props.socket?.on('game:state', onGameState)
props.socket?.on('room:state', onRoomState)
props.socket?.on('room:message', onRoomMessage)

const isMyTurn = computed(
  () => !!game.value && game.value.currentPlayerIndex === game.value.myPlayerIndex,
)
const canConfigure = computed(() => props.roomState.players.length === 2 && !game.value)
const currentPlayerName = computed(() => {
  const g = game.value
  return g?.players[g.currentPlayerIndex]?.name ?? ''
})
const phaseMessage = computed(() => {
  const g = game.value
  if (!g) return 'Choisissez les règles puis lancez la partie.'
  if (g.phase === 'dealing') return 'Distribution des 24 cartes…'
  if (g.phase === 'opening-reveal')
    return g.openingMessage || 'Révélez vos cartes pour déterminer qui commence.'
  if (g.phase === 'draw') return `${currentPlayerName.value}, à ton tour ! Choisis une pile.`
  if (g.phase === 'choose-slot') return `${currentPlayerName.value}, choisis une carte à remplacer.`
  if (g.phase === 'choose-hidden-to-reveal')
    return `${currentPlayerName.value}, révèle une de tes cartes cachées.`
  return 'La manche est terminée !'
})
const roundDots = computed(() => {
  const g = game.value
  if (!g) return config.value.endMode === 'rounds' ? config.value.targetRounds : 5
  return config.value.endMode === 'rounds'
    ? config.value.targetRounds
    : Math.max(1, g.roundResults.length + (g.phase === 'finished' ? 0 : 1))
})
const roundDotCount = computed(() => Math.min(50, Math.max(1, roundDots.value)))
const finalScores = computed(() => game.value?.finalScores ?? [])
const roundWinner = computed(() => {
  const g = game.value
  const scores = finalScores.value
  if (!g || g.phase !== 'finished' || scores.length < 2) return ''
  if (scores[0] === scores[1]) return 'Égalité sur cette manche !'
  const winnerIndex = (scores[0] ?? 0) < (scores[1] ?? 0) ? 0 : 1
  return `${g.players[winnerIndex]?.name ?? 'Le joueur'} gagne la manche !`
})
const matchWinnerName = computed(() => {
  const g = game.value
  if (!g?.matchOver) return ''
  return g.winner === null
    ? 'ÉGALITÉ !'
    : `${g.players[g.winner]?.name ?? 'Un joueur'} A GAGNÉ LA PARTIE`
})
const victoryReason = computed(() => {
  const g = game.value
  if (!g?.matchOver) return ''
  if (g.config.endMode === 'rounds')
    return `MANCHE ${g.roundResults.length}/${g.config.targetRounds}`
  const reached = g.totals.map((score) => score >= g.config.targetPoints)
  if (reached[0] && !reached[1])
    return `${g.players[0]?.name} a atteint ou dépassé ${g.config.targetPoints} points.`
  if (reached[1] && !reached[0])
    return `${g.players[1]?.name} a atteint ou dépassé ${g.config.targetPoints} points.`
  return `La limite de ${g.config.targetPoints} points a été atteinte.`
})

function visibleScore(player: OnlinePlayer) {
  return player.cards.reduce((sum, card) => sum + (card?.revealed ? (card.value ?? 0) : 0), 0)
}
function visibleCount(player: OnlinePlayer) {
  return player.cards.filter((card) => card?.revealed).length
}
function asSkyjoCard(card: OnlineCard | null) {
  // La valeur d'une carte cachée n'est pas transmise par le serveur.
  return card ? { value: card.value ?? 0, revealed: card.revealed } : null
}
function isCardDealt(playerIndex: number, cardIndex: number) {
  if (!isDealing.value) return true
  return playerIndex * 12 + cardIndex < dealtCards.value
}
function canSelectCard(playerIndex: number, card: OnlineCard | null) {
  const g = game.value
  if (!g || !card || playerIndex !== g.myPlayerIndex || isDealing.value) return false
  if (g.phase === 'opening-reveal') return isMyTurn.value && !card.revealed
  if (!isMyTurn.value) return false
  if (g.phase === 'choose-slot') return true
  if (g.phase === 'choose-hidden-to-reveal') return !card.revealed
  return false
}
function selectPlayerCard(playerIndex: number, cardIndex: number) {
  const g = game.value
  if (!g || playerIndex !== g.myPlayerIndex || !isMyTurn.value) return
  const type = g.phase === 'opening-reveal' ? 'reveal-opening' : 'select-slot'
  void action(type, cardIndex)
}
async function saveConfig() {
  const result = await send('room:config', config.value)
  if (!result.ok) announce(result.error || 'Impossible de modifier la configuration.')
}
async function setEndMode(mode: EndMode) {
  config.value.endMode = mode
  await saveConfig()
}
async function startGame() {
  if (waiting.value) return
  waiting.value = true
  showEndCards.value = false
  const result = await send('game:start')
  waiting.value = false
  if (!result.ok) announce(result.error || 'Impossible de lancer la partie.')
}
async function action(type: string, index?: number) {
  const result = await send('game:action', { type, ...(index === undefined ? {} : { index }) })
  if (!result.ok) announce(result.error || 'Action impossible.')
}
function discardClick() {
  const g = game.value
  if (!g || !isMyTurn.value) return
  if (g.phase === 'draw') void action('take-discard')
  else if (g.phase === 'choose-slot' && g.pendingSource === 'deck') void action('discard-drawn')
}
function cardColor(value: number) {
  if (value <= -1) return '#173b77'
  if (value === 0) return '#63c8ed'
  if (value <= 4) return '#7dcf72'
  if (value <= 8) return '#f4d94f'
  return '#e94f50'
}
function announce(message: string) {
  if (!message) return
  toastMessage.value = message
  emit('notify', message)
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastMessage.value = ''
  }, 3500)
}

function chartPoints(playerIndex: number) {
  const results = game.value?.roundResults ?? []
  if (!results.length) return ''
  const width = 600
  const height = 220
  const left = 38
  const right = 18
  const top = 18
  const bottom = 32
  const maxScore = Math.max(10, ...results.flatMap((result) => result.totals), 0)
  const count = Math.max(2, results.length)
  return results
    .map((result, index) => {
      const x = left + (index / (count - 1)) * (width - left - right)
      const y =
        height - bottom - ((result.totals[playerIndex] ?? 0) / maxScore) * (height - top - bottom)
      return `${x},${y}`
    })
    .join(' ')
}
function chartY(value: number) {
  const results = game.value?.roundResults ?? []
  const maxScore = Math.max(10, ...results.flatMap((result) => result.totals), 0)
  return 220 - 32 - (value / maxScore) * (220 - 18 - 32)
}
function roundX(index: number) {
  const results = game.value?.roundResults ?? []
  return 38 + (index / Math.max(1, results.length - 1)) * 544
}

async function playDealAnimation() {
  if (dealTimer) clearTimeout(dealTimer)
  isDealing.value = true
  dealtCards.value = 0
  showEndCards.value = false
  let count = 0
  const tick = () => {
    count += 1
    dealtCards.value = count
    if (count < 24) {
      dealTimer = setTimeout(tick, 45)
      return
    }
    dealTimer = setTimeout(async () => {
      isDealing.value = false
      const result = await send('game:ready')
      if (!result.ok) announce(result.error || 'Impossible de terminer la distribution.')
    }, 180)
  }
  dealTimer = setTimeout(tick, 90)
}

watch(
  () => game.value?.phase,
  (phase, previousPhase) => {
    if (phase === 'dealing' && previousPhase !== 'dealing') void playDealAnimation()
  },
)
watch(
  () => game.value?.notification,
  (message) => {
    if (message) announce(message)
  },
)
watch(
  () => game.value?.currentPlayerIndex,
  (nextIndex, previousIndex) => {
    const g = game.value
    if (
      nextIndex === undefined ||
      nextIndex === previousIndex ||
      !g ||
      g.phase === 'finished' ||
      g.phase === 'dealing' ||
      isDealing.value
    )
      return
    const name = g.players[nextIndex]?.name
    if (!name) return
    turnPopup.value = `Au tour de ${name} !`
    if (turnTimer) clearTimeout(turnTimer)
    turnTimer = setTimeout(() => {
      turnPopup.value = ''
    }, 1800)
  },
)

onBeforeUnmount(() => {
  if (dealTimer) clearTimeout(dealTimer)
  if (toastTimer) clearTimeout(toastTimer)
  if (turnTimer) clearTimeout(turnTimer)
  props.socket?.off('game:state', onGameState)
  props.socket?.off('room:state', onRoomState)
  props.socket?.off('room:message', onRoomMessage)
})
</script>

<template>
  <main class="online-skyjo-page">
    <div class="top-bar">
      <RouterLink to="/games/skyjo/online" class="back-link">← Salle en ligne</RouterLink>
      <span class="top-label">SKYJO · MULTIJOUEUR</span>
      <span v-if="roomState.code" class="online-room-code">Salle {{ roomState.code }}</span>
    </div>

    <section v-if="!game" class="setup-panel online-setup-panel">
      <p class="eyebrow">LoveInTheAir</p>
      <h1 class="hero-title">Configuration de la partie de Skyjo</h1>
      <p class="setup-description">
        La salle est prête. Choisissez les règles puis lancez la partie à deux.
      </p>
      <div class="online-players">
        <span
          v-for="(player, index) in roomState.players"
          :key="`${player.name}-${index}`"
          class="online-player-chip"
        >
          <span class="online-player-dot" />{{ player.name }}
        </span>
      </div>

      <fieldset class="match-settings" :disabled="!canConfigure">
        <legend>Condition de fin de partie</legend>
        <label class="mode-option">
          <input
            type="radio"
            :checked="config.endMode === 'rounds'"
            @change="setEndMode('rounds')"
          />
          <span>Nombre de manches</span>
        </label>
        <label v-if="config.endMode === 'rounds'" class="field setting-field">
          <span>Manches à jouer</span>
          <input
            v-model.number="config.targetRounds"
            type="number"
            min="1"
            max="99"
            required
            @change="saveConfig"
          />
        </label>
        <label class="mode-option">
          <input
            type="radio"
            :checked="config.endMode === 'points'"
            @change="setEndMode('points')"
          />
          <span>Score limite (le premier qui l'atteint perd)</span>
        </label>
        <label v-if="config.endMode === 'points'" class="field setting-field">
          <span>Score limite</span>
          <input
            v-model.number="config.targetPoints"
            type="number"
            min="1"
            max="9999"
            required
            @change="saveConfig"
          />
        </label>
      </fieldset>
      <p v-if="roomState.players.length !== 2" class="form-error">En attente du deuxième joueur…</p>
      <button
        class="primary-button"
        type="button"
        :disabled="roomState.players.length !== 2 || waiting"
        @click="startGame"
      >
        {{ waiting ? 'Lancement…' : 'Distribuer les cartes ♠' }}
      </button>
    </section>

    <template v-else>
      <div class="round-tracker" aria-label="Progression des manches">
        <span class="round-tracker-label">
          {{
            game.config.endMode === 'rounds'
              ? `Manche ${game.roundNumber}/${game.config.targetRounds}`
              : `Manche ${game.roundNumber} · limite ${game.config.targetPoints} points`
          }}
        </span>
        <div class="round-dots">
          <span
            v-for="roundIndex in roundDotCount"
            :key="roundIndex"
            class="round-dot"
            :class="{
              played:
                roundIndex < game.roundNumber ||
                (roundIndex === game.roundNumber && game.phase === 'finished'),
              current: roundIndex === game.roundNumber && game.phase !== 'finished',
            }"
          />
        </div>
      </div>

      <Transition name="toast">
        <div v-if="toastMessage" class="notification" role="status">{{ toastMessage }}</div>
      </Transition>
      <Transition name="turn-popup">
        <div v-if="turnPopup" class="turn-popup" role="status">{{ turnPopup }}</div>
      </Transition>

      <section class="game-area">
        <header class="game-heading">
          <p class="eyebrow">SKYJO · SALLE {{ roomState.code }}</p>
          <h1>Skyjo</h1>
          <p class="phase-message">{{ phaseMessage }}</p>
        </header>
        <div
          class="turn-indicator turn-indicator-sticky"
          :class="{ 'my-turn': isMyTurn && game.phase !== 'finished' }"
        >
          <span class="turn-indicator-dot" />
          {{
            game.phase === 'finished'
              ? game.matchOver
                ? 'Partie terminée'
                : 'Manche terminée'
              : game.phase === 'dealing'
                ? 'Distribution'
                : isMyTurn
                  ? 'C’est ton tour'
                  : `Au tour de ${currentPlayerName}`
          }}
        </div>

        <template
          v-for="(player, playerIndex) in game.players"
          :key="`${player.name}-${playerIndex}`"
        >
          <section
            class="player-area"
            :class="{
              'player-active': game.currentPlayerIndex === playerIndex && game.phase !== 'finished',
              'player-bottom': playerIndex === 1,
            }"
          >
            <div class="player-profile">
              <div class="avatar" aria-hidden="true">{{ playerIndex === 0 ? '♟' : '♙' }}</div>
              <div class="player-details">
                <h2>
                  {{ player.name }} <small v-if="game.myPlayerIndex === playerIndex">(toi)</small>
                </h2>
                <p>
                  {{ visibleCount(player) }}/12 cartes révélées
                  <span v-if="game.phase === 'finished'">
                    · {{ game.finalScores?.[playerIndex] ?? 0 }} points</span
                  >
                  <span v-else> · {{ visibleScore(player) }} points visibles</span>
                  · Total : {{ game.totals[playerIndex] ?? 0 }} pts
                </p>
              </div>
              <span
                v-if="game.currentPlayerIndex === playerIndex && game.phase !== 'finished'"
                class="active-badge"
              >
                {{
                  game.phase === 'opening-reveal'
                    ? 'Révélation'
                    : game.phase === 'dealing'
                      ? 'Distribution'
                      : 'À jouer'
                }}
              </span>
            </div>

            <div class="cards-grid">
              <div
                v-for="(card, cardIndex) in player.cards"
                :key="cardIndex"
                class="card-cell"
                :class="{ 'deal-hidden': !isCardDealt(playerIndex, cardIndex) }"
              >
                <SkyjoCard
                  :card="asSkyjoCard(card)"
                  :disabled="!canSelectCard(playerIndex, card)"
                  @select="selectPlayerCard(playerIndex, cardIndex)"
                />
              </div>
            </div>
          </section>

          <section v-if="playerIndex === 0 && game.phase !== 'finished'" class="center-area">
            <div class="pile-zone">
              <div class="pile">
                <p class="pile-label">Pioche</p>
                <button
                  class="deck-card"
                  type="button"
                  :class="{
                    'pending-pile': game.phase === 'choose-slot' && game.pendingSource === 'deck',
                  }"
                  :disabled="
                    !isMyTurn || game.phase !== 'draw' || game.deckCount === 0 || isDealing
                  "
                  :aria-label="`Piocher une carte, ${game.deckCount} restantes`"
                  @click="action('draw-deck')"
                >
                  <span
                    v-if="game.phase === 'choose-slot' && game.pendingSource === 'deck' && isMyTurn"
                    class="pending-value"
                    :style="{ background: cardColor(game.pendingCard ?? 0) }"
                    >{{ game.pendingCard }}</span
                  >
                  <span v-else class="deck-heart">♡</span>
                </button>
                <p class="pile-count">{{ game.deckCount }} cartes</p>
              </div>
              <div class="pile">
                <p class="pile-label">Défausse</p>
                <button
                  v-if="game.discardTop !== null"
                  class="discard-button"
                  type="button"
                  :disabled="
                    !isMyTurn ||
                    isDealing ||
                    !(
                      game.phase === 'draw' ||
                      (game.phase === 'choose-slot' && game.pendingSource === 'deck')
                    )
                  "
                  aria-label="Utiliser la carte de défausse"
                  @click="discardClick"
                >
                  <span class="discard-value" :style="{ background: cardColor(game.discardTop) }">{{
                    game.discardTop
                  }}</span>
                </button>
                <div v-else class="empty-pile"><span>—</span></div>
                <p class="pile-count">Défausse</p>
              </div>
            </div>
            <div v-if="game.phase === 'draw'" class="action-hint">
              {{
                isMyTurn
                  ? 'Choisis une carte dans la pioche ou la défausse.'
                  : 'En attente du joueur actif…'
              }}
            </div>
            <div v-else-if="game.phase === 'choose-slot' && isMyTurn" class="action-hint">
              <template v-if="game.pendingSource === 'deck'">
                Carte tirée : {{ game.pendingCard }}. Clique sur une carte pour la remplacer, ou sur
                la défausse pour l’écarter.
              </template>
              <template v-else
                >Carte récupérée : {{ game.pendingCard }}. Clique sur une carte de ta grille pour la
                remplacer.</template
              >
            </div>
            <div
              v-else-if="game.phase === 'choose-hidden-to-reveal' && isMyTurn"
              class="action-hint"
            >
              Carte défaussée. Clique sur une carte cachée pour la révéler.
            </div>
            <div v-else-if="game.phase === 'dealing'" class="action-hint">
              Distribution animée des cartes en cours…
            </div>
          </section>
        </template>

        <div v-if="game.phase === 'finished'" class="result-overlay">
          <div v-if="game.matchOver" class="fireworks" aria-hidden="true">
            <span
              v-for="spark in 24"
              :key="spark"
              :style="{
                left: `${(spark * 37) % 95}%`,
                top: `${(spark * 23) % 75}%`,
                animationDelay: `${spark * -65}ms`,
              }"
            />
          </div>
          <section class="result-panel">
            <p class="eyebrow">
              {{
                game.matchOver ? 'FIN DE LA PARTIE' : `MANCHE ${game.roundResults.length} TERMINÉE`
              }}
            </p>
            <h2 class="match-victory">
              {{ game.matchOver ? matchWinnerName : roundWinner }}
            </h2>
            <p v-if="game.matchOver" class="victory-reason">{{ victoryReason }}</p>
            <p class="victory-subtitle">
              {{ game.players[0]?.name }} : {{ game.finalScores?.[0] ?? 0 }} points
              <span aria-hidden="true"> vs </span>
              {{ game.players[1]?.name }} : {{ game.finalScores?.[1] ?? 0 }} points
            </p>
            <div class="score-comparison">
              <p>
                <span>Score de la manche</span
                ><strong
                  >{{ game.players[0]?.name }} <b>{{ game.finalScores?.[0] ?? 0 }}</b> –
                  <b>{{ game.finalScores?.[1] ?? 0 }}</b> {{ game.players[1]?.name }}</strong
                >
              </p>
              <p>
                <span>Score total cumulé</span
                ><strong
                  >{{ game.players[0]?.name }} <b>{{ game.totals[0] ?? 0 }}</b> –
                  <b>{{ game.totals[1] ?? 0 }}</b> {{ game.players[1]?.name }}</strong
                >
              </p>
            </div>
            <div class="round-score-grid">
              <article
                v-for="(player, index) in game.players"
                :key="`${player.name}-${index}`"
                class="round-score-card"
              >
                <span class="round-player-name">{{ player.name }}</span>
                <strong class="round-points">{{ game.finalScores?.[index] ?? 0 }}</strong>
                <span class="score-caption">points cette manche</span>
                <span class="cumulative-score">Cumul : {{ game.totals[index] ?? 0 }} pts</span>
              </article>
            </div>
            <div v-if="game.roundResults.length" class="score-chart">
              <h3>Évolution des scores cumulés</h3>
              <div class="chart-legend">
                <span><i class="legend-dot player-one" />{{ game.players[0]?.name }}</span>
                <span><i class="legend-dot player-two" />{{ game.players[1]?.name }}</span>
              </div>
              <svg
                viewBox="0 0 600 220"
                role="img"
                aria-label="Graphique de l’évolution des scores cumulés au fil des manches"
              >
                <line x1="38" y1="18" x2="38" y2="188" class="chart-axis" />
                <line x1="38" y1="188" x2="582" y2="188" class="chart-axis" />
                <line
                  v-for="tick in 4"
                  :key="tick"
                  x1="38"
                  :y1="18 + tick * 34"
                  x2="582"
                  :y2="18 + tick * 34"
                  class="chart-gridline"
                />
                <polyline :points="chartPoints(0)" class="chart-line player-one-line" />
                <polyline :points="chartPoints(1)" class="chart-line player-two-line" />
                <g v-for="(result, index) in game.roundResults" :key="result.round">
                  <circle
                    :cx="roundX(index)"
                    :cy="chartY(result.totals[0] ?? 0)"
                    r="4"
                    class="chart-point player-one-point"
                  />
                  <circle
                    :cx="roundX(index)"
                    :cy="chartY(result.totals[1] ?? 0)"
                    r="4"
                    class="chart-point player-two-point"
                  />
                  <text :x="roundX(index)" y="207" text-anchor="middle" class="chart-label">
                    M{{ result.round }}
                  </text>
                </g>
              </svg>
            </div>
            <button
              v-if="!game.matchOver"
              class="primary-button next-round-button"
              type="button"
              :disabled="waiting"
              @click="startGame"
            >
              {{ waiting ? 'Préparation…' : 'Commencer une nouvelle manche' }}
            </button>
            <button
              v-else
              class="primary-button"
              type="button"
              :disabled="waiting"
              @click="startGame"
            >
              {{ waiting ? 'Préparation…' : 'Nouvelle partie' }}
            </button>
            <button
              class="secondary-button end-cards-toggle"
              type="button"
              :aria-expanded="showEndCards"
              @click="showEndCards = !showEndCards"
            >
              {{ showEndCards ? 'Masquer les cartes' : 'Voir les cartes de fin de manche' }}
            </button>
            <div v-if="showEndCards" class="end-cards-panel">
              <div
                v-for="(player, playerIndex) in game.players"
                :key="`${player.name}-${playerIndex}`"
                class="end-player-cards"
              >
                <h4>{{ player.name }}</h4>
                <div class="end-card-grid">
                  <div
                    v-for="(card, cardIndex) in player.cards"
                    :key="cardIndex"
                    class="end-card-cell"
                  >
                    <SkyjoCard
                      :card="card ? { value: card.value ?? 0, revealed: true } : null"
                      :disabled="true"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.online-skyjo-page {
  width: min(1200px, 100%);
  margin: 0 auto;
  padding: 18px 24px 48px;
  box-sizing: border-box;
}
.top-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 0;
  background: var(--bg);
  border-bottom: 1px solid var(--border);
}
.back-link {
  color: var(--text-muted);
  text-decoration: none;
  font-size: 13px;
}
.back-link:hover {
  color: var(--accent);
}
.top-label,
.online-room-code {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
}
.eyebrow {
  color: var(--accent);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}
.setup-panel {
  width: min(620px, 100%);
  margin: 40px auto;
  padding: clamp(20px, 5vw, 36px);
  border: 1px solid var(--border);
  border-radius: 24px;
  background: var(--surface);
  box-shadow: 0 12px 36px var(--glow);
  box-sizing: border-box;
  text-align: center;
}
.hero-title {
  margin: 8px 0;
  font-size: clamp(28px, 5vw, 38px);
}
.setup-description {
  color: var(--text-muted);
  line-height: 1.65;
}
.online-players {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 20px 0;
}
.online-player-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-soft);
  font-weight: 750;
}
.online-player-dot,
.turn-indicator-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #64c887;
  box-shadow: 0 0 0 4px rgba(100, 200, 135, 0.12);
}
.match-settings {
  display: grid;
  gap: 12px;
  margin: 24px 0;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 16px;
  text-align: left;
}
.match-settings legend {
  padding: 0 8px;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 800;
}
.mode-option {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 750;
}
.setting-field {
  display: grid;
  gap: 7px;
  padding-left: 28px;
  color: var(--text-muted);
  font-size: 12px;
}
.setting-field select,
.setting-field input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  color: var(--text);
  background: var(--surface-soft);
}
.form-error {
  color: var(--accent-pink, #e94f50);
  font-weight: 750;
}
.primary-button,
.secondary-button {
  border: 0;
  border-radius: 12px;
  padding: 12px 16px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
  transition:
    transform 160ms ease,
    opacity 160ms ease;
}
.primary-button {
  color: white;
  background: var(--accent);
  box-shadow: 0 6px 18px var(--glow);
}
.secondary-button {
  color: var(--text);
  background: var(--surface-soft);
  border: 1px solid var(--border);
}
.primary-button:hover:not(:disabled),
.secondary-button:hover:not(:disabled) {
  transform: translateY(-2px);
}
button:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.setup-panel > .primary-button {
  width: 100%;
}
.round-tracker {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  margin: 8px 0 18px;
}
.round-tracker-label {
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.round-dots {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 7px;
}
.round-dot {
  width: 10px;
  height: 10px;
  border: 1.5px solid var(--text-muted);
  border-radius: 50%;
  background: transparent;
  box-sizing: border-box;
}
.round-dot.played {
  background: var(--accent);
  border-color: var(--accent);
}
.round-dot.current {
  width: 12px;
  height: 12px;
  background: var(--accent);
  border: 2px solid white;
  outline: 1px solid var(--accent);
  outline-offset: 1px;
}
.notification {
  position: sticky;
  top: 64px;
  z-index: 25;
  width: fit-content;
  max-width: min(720px, 100%);
  margin: 10px auto;
  padding: 10px 16px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text);
  background: var(--surface);
  box-shadow: 0 8px 24px var(--glow);
  text-align: center;
  font-size: 13px;
  font-weight: 750;
}
.turn-popup {
  position: fixed;
  top: 15%;
  left: 50%;
  z-index: 35;
  transform: translateX(-50%);
  padding: 13px 22px;
  color: white;
  background: var(--accent);
  border-radius: 999px;
  box-shadow: 0 12px 32px var(--glow);
  font-weight: 850;
  pointer-events: none;
  white-space: nowrap;
}
.toast-enter-active,
.toast-leave-active,
.turn-popup-enter-active,
.turn-popup-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}
.turn-popup-enter-from,
.turn-popup-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}
.game-area {
  position: relative;
}
.game-heading {
  text-align: center;
  margin: 16px 0 22px;
}
.game-heading h1 {
  margin: 4px 0 8px;
  font-size: clamp(28px, 4vw, 38px);
}
.game-heading h1 span {
  color: var(--accent-pink, var(--accent));
}
.phase-message {
  color: var(--text-muted);
  margin: 0 auto 12px;
  line-height: 1.55;
}
.turn-indicator {
  position: sticky;
  top: 66px;
  z-index: 21;
  display: flex;
  width: fit-content;
  margin: 0 auto 14px;
  align-items: center;
  gap: 9px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-soft);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 800;
}
.turn-indicator.my-turn {
  color: var(--text);
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--glow);
}
.turn-indicator-dot {
  background: var(--text-muted);
  box-shadow: none;
}
.turn-indicator.my-turn .turn-indicator-dot {
  background: #64c887;
}
.player-area {
  margin: 18px 0;
  padding: clamp(12px, 2.4vw, 20px);
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface);
  box-shadow: 0 8px 24px var(--glow);
  transition:
    border-color 180ms ease,
    box-shadow 180ms ease;
}
.player-area.player-active {
  border-color: var(--accent);
  box-shadow:
    0 0 0 2px var(--glow),
    0 8px 24px var(--glow);
}
.player-profile {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  min-width: 0;
}
.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 42px;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--surface-soft);
  color: var(--accent);
  font-size: 23px;
}
.player-details {
  min-width: 0;
  flex: 1;
}
.player-details h2 {
  margin: 0 0 4px;
  font-size: clamp(15px, 2vw, 19px);
  overflow-wrap: anywhere;
}
.player-details small {
  color: var(--accent);
  font-size: 11px;
}
.player-details p {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.5;
}
.active-badge {
  flex-shrink: 0;
  padding: 6px 9px;
  color: var(--accent);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 850;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(5px, 1vw, 10px);
  max-width: 600px;
  margin: 0 auto;
}
.card-cell {
  min-width: 0;
  transform: translateY(0) scale(1);
  opacity: 1;
  transition:
    opacity 260ms ease,
    transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.card-cell.deal-hidden {
  opacity: 0;
  transform: translateY(18px) scale(0.8);
}
.card-cell :deep(.skyjo-card),
.end-card-cell :deep(.skyjo-card) {
  width: 100%;
}
.center-area {
  display: grid;
  gap: 14px;
  justify-items: center;
  padding: 16px;
  margin: 16px auto;
  width: min(100%, 680px);
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface-soft);
  box-sizing: border-box;
}
.pile-zone {
  display: flex;
  justify-content: center;
  align-items: flex-start;
  gap: clamp(28px, 8vw, 80px);
}
.pile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  min-width: 92px;
}
.pile-label {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 850;
  text-transform: uppercase;
  letter-spacing: 0.07em;
}
.deck-card,
.discard-button,
.empty-pile {
  width: clamp(62px, 9vw, 86px);
  aspect-ratio: 0.72;
  padding: 0;
  border: 2px solid rgba(255, 255, 255, 0.9);
  border-radius: 9px;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
}
.deck-card {
  color: white;
  background: repeating-linear-gradient(45deg, #302347, #302347 6px, #49345f 6px, #49345f 12px);
  border-color: #b7a3d3;
  cursor: pointer;
  transition: transform 160ms ease;
}
.deck-card:not(:disabled):hover {
  transform: translateY(-4px);
}
.deck-card.pending-pile {
  box-shadow:
    0 0 0 3px var(--accent),
    0 8px 18px var(--glow);
}
.deck-heart {
  font-size: 28px;
}
.pending-value {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: white;
  font-size: clamp(22px, 3vw, 30px);
  font-weight: 850;
  border-radius: 6px;
}
.discard-button {
  overflow: hidden;
  cursor: pointer;
  transition: transform 160ms ease;
}
.discard-button:not(:disabled):hover {
  transform: translateY(-4px);
}
.discard-value {
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  color: white;
  font-size: clamp(22px, 3vw, 30px);
  font-weight: 850;
}
.empty-pile {
  color: var(--text-muted);
  border: 1px dashed var(--border);
  background: transparent;
  box-shadow: none;
}
.pile-count {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
}
.action-hint {
  color: var(--text-muted);
  text-align: center;
  font-size: 12px;
  line-height: 1.6;
  max-width: 520px;
}
.result-overlay {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 12px 0;
  background: rgba(15, 11, 24, 0.32);
  backdrop-filter: blur(3px);
  box-sizing: border-box;
}
.result-panel {
  position: relative;
  z-index: 3;
  pointer-events: auto;
  width: min(760px, 100%);
  max-height: min(82vh, 1050px);
  overflow: auto;
  padding: clamp(18px, 4vw, 30px);
  border: 1px solid var(--border);
  border-radius: 24px;
  background: var(--surface);
  box-shadow: 0 18px 56px var(--glow);
  box-sizing: border-box;
  text-align: center;
}
.result-panel .eyebrow {
  margin-top: 0;
}
.match-victory {
  margin: 10px 0;
  font-size: clamp(20px, 4vw, 32px);
  line-height: 1.25;
}
.victory-reason {
  color: var(--accent);
  font-size: 12px;
  font-weight: 850;
  letter-spacing: 0.06em;
}
.victory-subtitle {
  color: var(--text-muted);
  line-height: 1.6;
}
.score-comparison {
  display: grid;
  gap: 8px;
  margin: 18px 0 22px;
}
.score-comparison p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-soft);
  text-align: left;
}
.score-comparison p > span {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
}
.score-comparison strong {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.round-score-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 18px 0;
}
.round-score-card {
  display: grid;
  justify-items: center;
  gap: 5px;
  padding: 15px 10px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface-soft);
}
.round-player-name {
  font-size: 12px;
  font-weight: 850;
  overflow-wrap: anywhere;
}
.round-points {
  font-size: 34px;
  line-height: 1.1;
  color: var(--accent);
}
.score-caption,
.cumulative-score {
  color: var(--text-muted);
  font-size: 11px;
}
.cumulative-score {
  font-weight: 850;
}
.score-chart {
  margin: 22px 0;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface-soft);
}
.score-chart h3 {
  margin: 0 0 12px;
  font-size: 14px;
}
.chart-legend {
  display: flex;
  justify-content: center;
  gap: 18px;
  flex-wrap: wrap;
  margin-bottom: 8px;
  color: var(--text-muted);
  font-size: 11px;
}
.chart-legend span {
  display: flex;
  align-items: center;
  gap: 7px;
}
.legend-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.legend-dot.player-one,
.player-one-point {
  fill: var(--accent);
  background: var(--accent);
}
.legend-dot.player-two,
.player-two-point {
  fill: var(--accent-pink, #e879ad);
  background: var(--accent-pink, #e879ad);
}
.score-chart svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}
.chart-axis {
  stroke: var(--border);
  stroke-width: 1.5;
}
.chart-gridline {
  stroke: var(--border);
  stroke-width: 1;
  stroke-dasharray: 4 5;
}
.chart-line {
  fill: none;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.player-one-line {
  stroke: var(--accent);
}
.player-two-line {
  stroke: var(--accent-pink, #e879ad);
}
.chart-point {
  stroke: var(--surface);
  stroke-width: 2;
}
.chart-label {
  fill: var(--text-muted);
  font-size: 10px;
}
.next-round-button {
  margin-bottom: 4px;
}
.end-cards-toggle {
  display: block;
  margin: 14px auto 0;
}
.end-cards-panel {
  margin-top: 22px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface-soft);
  text-align: left;
}
.end-player-cards + .end-player-cards {
  margin-top: 24px;
}
.end-player-cards h4 {
  margin: 0 0 10px;
  overflow-wrap: anywhere;
}
.end-card-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.end-card-cell {
  min-width: 0;
}
.fireworks {
  position: absolute;
  z-index: 2;
  inset: -10px 0 auto;
  height: 210px;
  overflow: hidden;
  pointer-events: none;
}
.fireworks span {
  position: absolute;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent-pink, #e879ad);
  box-shadow: 0 0 11px var(--accent-pink, #e879ad);
  animation: firework 1.6s ease-out infinite;
}
.fireworks span:nth-child(3n) {
  background: var(--accent);
  box-shadow: 0 0 12px var(--accent);
}
.fireworks span:nth-child(4n) {
  width: 3px;
  height: 8px;
  border-radius: 2px;
}
@keyframes firework {
  0% {
    opacity: 0;
    transform: translateY(20px) scale(0.2);
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateY(145px) scale(1.2) rotate(140deg);
  }
}
@media (max-width: 600px) {
  .online-skyjo-page {
    padding: 12px 12px 32px;
  }
  .top-label {
    display: none;
  }
  .player-area {
    padding: 10px;
    border-radius: 15px;
  }
  .player-profile {
    gap: 8px;
  }
  .avatar {
    flex-basis: 34px;
    width: 34px;
    height: 34px;
    font-size: 19px;
    border-radius: 11px;
  }
  .player-details p {
    font-size: 10px;
  }
  .active-badge {
    padding: 5px 7px;
    font-size: 9px;
  }
  .center-area {
    padding: 12px 8px;
  }
  .result-panel {
    max-height: none;
    padding: 17px 12px;
  }
  .round-score-grid {
    gap: 8px;
  }
  .round-score-card {
    padding: 12px 6px;
  }
  .round-points {
    font-size: 29px;
  }
  .end-cards-panel {
    padding: 12px;
  }
  .end-card-grid {
    gap: 5px;
  }
}
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
</style>
