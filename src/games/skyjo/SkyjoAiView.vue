<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import SkyjoCard from './SkyjoCard.vue'
import {
  createSkyjoGame,
  startOpeningReveal,
  revealOpeningCard,
  drawFromDeck,
  takeDiscard,
  discardDrawnCard,
  selectCard,
  getVisibleScore,
  getFinalScores,
  type SkyjoGame,
  type SkyjoPlayer,
} from './skyjo'

const player1Name = ref('')
const aiDifficulty = ref<'beginner' | 'medium' | 'hardcore'>('medium')
const game = ref<SkyjoGame | null>(null)

type MatchMode = 'rounds' | 'points'
type RoundResult = { round: number; scores: number[]; totals: number[] }

const matchMode = ref<MatchMode>('rounds')
const targetRounds = ref(5)
const targetPoints = ref(100)
const roundResults = ref<RoundResult[]>([])
const playerNames = ref<string[]>([])

const isDealing = ref(false)
const isAiThinking = ref(false)
const dealtCards = ref(0)
const showStartForm = ref(true)
const showEndCards = ref(false)
const notification = ref('')
const turnPopup = ref('')
let turnPopupTimer: ReturnType<typeof setTimeout> | undefined
let animationTimer: ReturnType<typeof setTimeout> | undefined
let notificationTimer: ReturnType<typeof setTimeout> | undefined
let recordedGame: SkyjoGame | null = null
let aiTimer: ReturnType<typeof setTimeout> | undefined

const currentPlayer = computed(() => {
  if (!game.value) return null
  return game.value.players[game.value.currentPlayerIndex]!
})

const isAiTurn = computed(() =>
  Boolean(game.value && !showStartForm.value && game.value.currentPlayerIndex === 1),
)

const finalScores = computed(() => {
  if (!game.value || game.value.phase !== 'finished') return []
  return getFinalScores(game.value)
})

const cumulativeScores = computed(() => {
  const totals: [number, number] = [0, 0]
  for (const result of roundResults.value) {
    totals[0] += result.scores[0] ?? 0
    totals[1] += result.scores[1] ?? 0
  }
  return totals
})

// In fixed-round mode, show the full match length. In score-limit mode,
// show completed rounds plus the current one because the total is unknown.
const roundIndicatorCount = computed(() =>
  matchMode.value === 'rounds'
    ? Math.max(1, targetRounds.value)
    : Math.max(1, roundResults.value.length + (game.value?.phase === 'finished' ? 0 : 1)),
)

const roundIndicatorCurrent = computed(() =>
  gameOver.value || game.value?.phase === 'finished' ? -1 : roundResults.value.length,
)

watch(
  () => game.value?.currentPlayerIndex,
  (nextIndex, previousIndex) => {
    if (nextIndex === undefined || nextIndex === previousIndex || isDealing.value) return
    const name = game.value?.players[nextIndex]?.name
    if (!name || game.value?.phase === 'finished') return

    turnPopup.value = `Au tour de ${name} !`
    if (turnPopupTimer) clearTimeout(turnPopupTimer)
    turnPopupTimer = setTimeout(() => {
      turnPopup.value = ''
    }, 1800)
  },
)

// Run the AI whenever its turn or its current action phase changes.
watch(
  () => [game.value?.currentPlayerIndex, game.value?.phase, isDealing.value] as const,
  ([playerIndex, phase, dealing]) => {
    if (aiTimer) clearTimeout(aiTimer)
    isAiThinking.value = false
    if (playerIndex !== 1 || dealing || !phase || phase === 'finished' || showStartForm.value)
      return

    isAiThinking.value = true
    aiTimer = setTimeout(
      () => {
        isAiThinking.value = false
        playAiAction()
      },
      aiDifficulty.value === 'hardcore' ? 850 : 600,
    )
  },
)

const roundWinner = computed(() => {
  if (!game.value || game.value.phase !== 'finished') return ''
  const scores = finalScores.value
  if (scores[0] === scores[1]) return 'Égalité sur cette manche !'
  const index = scores[0]! < scores[1]! ? 0 : 1
  return `${game.value.players[index]!.name} gagne la manche !`
})

const gameOver = computed(() => {
  if (roundResults.value.length === 0) return false
  if (matchMode.value === 'rounds') return roundResults.value.length >= targetRounds.value
  return cumulativeScores.value.some((score) => score >= targetPoints.value)
})

const matchWinner = computed(() => {
  if (!gameOver.value || playerNames.value.length < 2) return ''
  const [score1, score2] = cumulativeScores.value
  if (matchMode.value === 'points') {
    const player1Reached = score1! >= targetPoints.value
    const player2Reached = score2! >= targetPoints.value
    if (player1Reached && !player2Reached) return playerNames.value[1]!
    if (player2Reached && !player1Reached) return playerNames.value[0]!
  }
  if (score1 === score2) return 'Égalité'
  return score1! < score2! ? playerNames.value[0]! : playerNames.value[1]!
})

const victoryReason = computed(() => {
  if (matchMode.value === 'rounds') {
    return `MANCHE ${roundResults.value.length}/${targetRounds.value}`
  }

  const [score1, score2] = cumulativeScores.value
  const player1Reached = (score1 ?? 0) >= targetPoints.value
  const player2Reached = (score2 ?? 0) >= targetPoints.value

  if (player1Reached && !player2Reached) {
    return `${playerNames.value[0]} a atteint ou dépassé ${targetPoints.value} points.`
  }
  if (player2Reached && !player1Reached) {
    return `${playerNames.value[1]} a atteint ou dépassé ${targetPoints.value} points.`
  }
  return `La limite de ${targetPoints.value} points a été atteinte.`
})

const phaseMessage = computed(() => {
  if (!game.value) return ''
  if (isAiTurn.value) return isAiThinking.value ? 'SkyJoker réfléchit…' : 'Au tour de SkyJoker.'

  if (game.value.phase === 'opening-reveal') {
    return game.value.openingMessage
  }

  if (game.value.phase === 'draw') {
    return `${currentPlayer.value!.name}, à ton tour ! Choisis une pile.`
  }

  if (game.value.phase === 'choose-slot') {
    return `${currentPlayer.value!.name}, choisis une carte à remplacer.`
  }

  if (game.value.phase === 'choose-hidden-to-reveal') {
    return `${currentPlayer.value!.name}, révèle une de tes cartes cachées.`
  }

  if (game.value.phase === 'finished') {
    return 'La manche est terminée !'
  }

  return 'Préparation de la partie…'
})

function startGame() {
  const name1 = player1Name.value.trim()

  if (!name1) {
    notification.value = 'Veuillez saisir votre nom.'
    return
  }
  if (name1.toLocaleLowerCase() === 'skyjoker') {
    notification.value = 'Choisissez un autre nom : SkyJoker est réservé à l’IA.'
    return
  }
  if (
    matchMode.value === 'rounds' &&
    (!Number.isInteger(targetRounds.value) || targetRounds.value < 1)
  ) {
    notification.value = 'Choisissez au moins une manche.'
    return
  }
  if (
    matchMode.value === 'points' &&
    (!Number.isInteger(targetPoints.value) || targetPoints.value < 1)
  ) {
    notification.value = 'Le score limite doit être supérieur à zéro.'
    return
  }

  playerNames.value = [name1, 'SkyJoker']
  roundResults.value = []
  showStartForm.value = false
  startRound()
}

function startRound() {
  showEndCards.value = false
  if (aiTimer) clearTimeout(aiTimer)
  isAiThinking.value = false
  recordedGame = null
  if (animationTimer) clearTimeout(animationTimer)
  if (notificationTimer) clearTimeout(notificationTimer)
  if (turnPopupTimer) clearTimeout(turnPopupTimer)
  if (aiTimer) clearTimeout(aiTimer)

  isAiThinking.value = false
  turnPopup.value = ''
  notification.value = ''
  dealtCards.value = 0
  isDealing.value = true
  game.value = createSkyjoGame(playerNames.value)

  let count = 0
  const dealNextCard = () => {
    count++
    dealtCards.value = count
    if (count < 24) {
      animationTimer = setTimeout(dealNextCard, 65)
    } else {
      animationTimer = setTimeout(() => {
        isDealing.value = false
        if (game.value) {
          startOpeningReveal(game.value)
          turnPopup.value = `À ${playerNames.value[0]} de commencer !`
          if (turnPopupTimer) clearTimeout(turnPopupTimer)
          turnPopupTimer = setTimeout(() => {
            turnPopup.value = ''
          }, 1800)
        }
      }, 350)
    }
  }
  animationTimer = setTimeout(dealNextCard, 100)
}

function startNextRound() {
  if (gameOver.value) return
  startRound()
}

function randomIndex(indices: number[]) {
  return indices[Math.floor(Math.random() * indices.length)] ?? 0
}

function playableIndices(playerIndex: number, revealedOnly = false) {
  const cards = game.value?.players[playerIndex]?.cards ?? []
  return cards.flatMap((card, index) => (card && (!revealedOnly || card.revealed) ? [index] : []))
}

function playAiAction() {
  const currentGame = game.value
  if (!currentGame || currentGame.phase === 'finished' || currentGame.currentPlayerIndex !== 1)
    return

  const ai = currentGame.players[1]!
  const revealedIndices = playableIndices(1, true)
  const hiddenIndices = ai.cards.flatMap((card, index) => (card && !card.revealed ? [index] : []))
  const highestKnownIndex = revealedIndices.reduce<number | null>((bestIndex, index) => {
    if (bestIndex === null) return index
    return (ai.cards[index]?.value ?? -Infinity) > (ai.cards[bestIndex]?.value ?? -Infinity)
      ? index
      : bestIndex
  }, null)
  const highestKnownValue =
    highestKnownIndex === null ? -Infinity : (ai.cards[highestKnownIndex]?.value ?? -Infinity)

  if (currentGame.phase === 'opening-reveal') {
    const hidden = ai.cards.flatMap((card, index) => (card && !card.revealed ? [index] : []))
    if (hidden.length) revealOpeningCard(currentGame, randomIndex(hidden))
    if (currentGame.notification) {
      notify(currentGame.notification)
      currentGame.notification = ''
    }
    return
  }

  if (currentGame.phase === 'draw') {
    const discardValue = currentGame.discardPile[currentGame.discardPile.length - 1]
    let takeVisibleDiscard = false

    if (aiDifficulty.value === 'beginner') {
      takeVisibleDiscard = Math.random() < 0.35
    } else if (discardValue !== undefined) {
      takeVisibleDiscard =
        aiDifficulty.value === 'hardcore'
          ? discardValue <= Math.max(2, highestKnownValue)
          : discardValue <= 3 || highestKnownValue - discardValue >= 5
    }

    if (takeVisibleDiscard && currentGame.discardPile.length) {
      takeDiscard(currentGame)
    } else if (currentGame.deck.length) {
      drawFromDeck(currentGame)
    } else if (currentGame.discardPile.length) {
      takeDiscard(currentGame)
    }
    return
  }

  if (currentGame.phase === 'choose-slot') {
    const pendingValue = currentGame.pendingCard
    if (pendingValue === null || pendingValue === undefined) return

    if (currentGame.pendingSource === 'deck' && aiDifficulty.value !== 'beginner') {
      // A low drawn card is worth keeping; otherwise discard it and reveal another hidden card.
      const shouldKeep =
        aiDifficulty.value === 'hardcore'
          ? pendingValue <= Math.max(4, highestKnownValue)
          : pendingValue <= highestKnownValue || pendingValue <= 2
      if (!shouldKeep) {
        discardDrawnCard(currentGame)
        return
      }
    } else if (
      currentGame.pendingSource === 'deck' &&
      aiDifficulty.value === 'beginner' &&
      Math.random() < 0.3
    ) {
      discardDrawnCard(currentGame)
      return
    }

    let slotIndex = 0
    if (aiDifficulty.value === 'beginner') {
      slotIndex = randomIndex(playableIndices(1))
    } else if (aiDifficulty.value === 'medium') {
      slotIndex =
        highestKnownIndex ?? randomIndex(hiddenIndices.length ? hiddenIndices : playableIndices(1))
    } else {
      // Hardcore uses only information the AI could legitimately know.
      // Prefer replacing its highest revealed card, or a hidden card when the draw is very low.
      if (highestKnownIndex !== null && highestKnownValue >= (pendingValue ?? 0)) {
        slotIndex = highestKnownIndex
      } else if (hiddenIndices.length && pendingValue <= 4) {
        slotIndex = randomIndex(hiddenIndices)
      } else if (highestKnownIndex !== null) {
        slotIndex = highestKnownIndex
      } else if (hiddenIndices.length) {
        slotIndex = randomIndex(hiddenIndices)
      } else {
        slotIndex = randomIndex(playableIndices(1))
      }
    }

    selectCard(currentGame, slotIndex)
    afterAction()
    return
  }

  if (currentGame.phase === 'choose-hidden-to-reveal') {
    const candidates = hiddenIndices.length ? hiddenIndices : playableIndices(1)
    const index =
      aiDifficulty.value === 'hardcore' && candidates.length
        ? randomIndex(candidates)
        : randomIndex(candidates)
    selectCard(currentGame, index)
    afterAction()
  }
}

function recordRoundResult() {
  if (!game.value || game.value.phase !== 'finished' || recordedGame === game.value) return
  recordedGame = game.value

  const scores = getFinalScores(game.value)
  const totals = [...cumulativeScores.value]
  totals[0] = (totals[0] ?? 0) + (scores[0] ?? 0)
  totals[1] = (totals[1] ?? 0) + (scores[1] ?? 0)
  roundResults.value.push({ round: roundResults.value.length + 1, scores: [...scores], totals })
}

function chartPoints(playerIndex: number) {
  const width = 600
  const height = 220
  const left = 38
  const right = 18
  const top = 18
  const bottom = 32
  const maxScore = Math.max(10, ...roundResults.value.flatMap((result) => result.totals), 0)
  const count = Math.max(2, roundResults.value.length)
  return roundResults.value
    .map((result, index) => {
      const x = left + (index / (count - 1)) * (width - left - right)
      const y =
        height - bottom - ((result.totals[playerIndex] ?? 0) / maxScore) * (height - top - bottom)
      return `${x},${y}`
    })
    .join(' ')
}

function chartY(value: number) {
  const height = 220
  const top = 18
  const bottom = 32
  const maxScore = Math.max(10, ...roundResults.value.flatMap((result) => result.totals), 0)
  return height - bottom - (value / maxScore) * (height - top - bottom)
}

function revealCard(playerIndex: number, cardIndex: number) {
  if (playerIndex === 1) return
  if (!game.value || game.value.phase !== 'opening-reveal') return
  if (game.value.currentPlayerIndex !== playerIndex) return

  revealOpeningCard(game.value, cardIndex)

  if (game.value.notification) {
    notify(game.value.notification)
    game.value.notification = ''
  }
}

function selectPlayerCard(playerIndex: number, cardIndex: number) {
  if (playerIndex === 1 || isAiTurn.value) return
  if (!game.value) return
  if (game.value.currentPlayerIndex !== playerIndex) return

  if (game.value.phase === 'opening-reveal') {
    revealCard(playerIndex, cardIndex)
    return
  }

  if (game.value.phase === 'choose-slot') {
    selectCard(game.value, cardIndex)
    afterAction()
    return
  }

  if (game.value.phase === 'choose-hidden-to-reveal') {
    selectCard(game.value, cardIndex)
    afterAction()
  }
}

function drawCard() {
  if (isAiTurn.value) return
  if (!game.value) return

  // The draw pile is only clickable when choosing how to draw.
  if (game.value.phase === 'draw') {
    drawFromDeck(game.value)
  }
}

function handleDiscardClick() {
  if (isAiTurn.value) return
  if (!game.value) return

  if (game.value.phase === 'draw') {
    // At the start of a turn, take the visible discard card.
    takeDiscard(game.value)
    return
  }

  if (game.value.phase === 'choose-slot' && game.value.pendingSource === 'deck') {
    // Discard the card drawn from the deck, then reveal a hidden card.
    discardDrawnCard(game.value)
  }
}

function afterAction() {
  if (!game.value) return

  if (game.value.notification) {
    notify(game.value.notification)
    game.value.notification = ''
  }

  if (game.value.phase === 'finished') {
    recordRoundResult()
    notify(gameOver.value ? 'La partie est terminée !' : 'La manche est terminée !')
  }
}

function notify(message: string) {
  notification.value = message

  if (notificationTimer) clearTimeout(notificationTimer)

  notificationTimer = setTimeout(() => {
    notification.value = ''
  }, 3500)
}

function restartGame() {
  showEndCards.value = false
  if (animationTimer) clearTimeout(animationTimer)
  if (notificationTimer) clearTimeout(notificationTimer)
  if (turnPopupTimer) clearTimeout(turnPopupTimer)
  if (aiTimer) clearTimeout(aiTimer)

  isAiThinking.value = false
  turnPopup.value = ''
  game.value = null
  notification.value = ''
  dealtCards.value = 0
  isDealing.value = false
  roundResults.value = []
  playerNames.value = []
  showStartForm.value = true
}

function canSelectCard(playerIndex: number, card: SkyjoPlayer['cards'][number]) {
  if (playerIndex === 1 || isAiTurn.value) return false
  if (!game.value || !card) return false
  if (game.value.currentPlayerIndex !== playerIndex) return false

  if (game.value.phase === 'opening-reveal') {
    return !card.revealed
  }

  if (game.value.phase === 'choose-slot') {
    return true
  }

  if (game.value.phase === 'choose-hidden-to-reveal') {
    return !card.revealed
  }

  return false
}

function visibleCardCount(player: SkyjoPlayer) {
  return player.cards.filter((card) => card?.revealed).length
}

onBeforeUnmount(() => {
  if (animationTimer) clearTimeout(animationTimer)
  if (notificationTimer) clearTimeout(notificationTimer)
  if (turnPopupTimer) clearTimeout(turnPopupTimer)
  if (aiTimer) clearTimeout(aiTimer)
})
</script>

<template>
  <main class="local-page">
    <div class="top-bar">
      <RouterLink to="/games/skyjo" class="back-link"> ← Choix du mode </RouterLink>

      <span v-if="showStartForm" class="top-label">SKYJO · VS IA</span>
    </div>

    <div v-if="game && !showStartForm" class="round-tracker" aria-label="Progression des manches">
      <span class="round-tracker-label">
        {{
          matchMode === 'rounds'
            ? `Manches : ${roundResults.length}/${targetRounds}`
            : `Manches jouées : ${roundResults.length}`
        }}
      </span>
      <div class="round-dots">
        <span
          v-for="roundIndex in roundIndicatorCount"
          :key="roundIndex"
          class="round-dot"
          :class="{
            played: roundIndex - 1 < roundResults.length,
            current: roundIndex - 1 === roundIndicatorCurrent,
          }"
          :aria-label="
            roundIndex - 1 < roundResults.length
              ? `Manche ${roundIndex} jouée`
              : roundIndex - 1 === roundIndicatorCurrent
                ? `Manche ${roundIndex} en cours`
                : `Manche ${roundIndex} restante`
          "
        />
      </div>
    </div>

    <Transition name="turn-popup">
      <div v-if="turnPopup && game && !showStartForm" class="turn-popup" role="status">
        <span class="turn-dot" />{{ turnPopup }}
      </div>
    </Transition>

    <Transition name="toast">
      <div v-if="notification" class="notification" role="status">
        {{ notification }}
      </div>
    </Transition>

    <section v-if="showStartForm" class="setup-panel">
      <p class="eyebrow">NOTRE UNIVERS</p>
      <h1 class="hero-title">Une partie de Skyjo ♡</h1>
      <p class="setup-description">
        Affronte SkyJoker et choisis sa difficulté ainsi que les conditions de victoire.
      </p>

      <form class="player-form" @submit.prevent="startGame">
        <label class="field">
          <span>Nom du joueur</span>
          <input
            v-model="player1Name"
            placeholder="Ton nom"
            maxlength="24"
            required
            autocomplete="off"
          />
        </label>

        <label class="field">
          <span>Difficulté de l’IA</span>
          <select v-model="aiDifficulty" class="difficulty-select">
            <option value="beginner">Débutante — fait de mauvais choix</option>
            <option value="medium">Moyenne — joue normalement avec quelques erreurs</option>
            <option value="hardcore">HARDCORE — stratégie optimisée</option>
          </select>
        </label>

        <p v-if="notification" class="form-error" role="alert">
          {{ notification }}
        </p>

        <fieldset class="match-settings">
          <legend>Condition de fin de partie</legend>
          <label class="mode-option">
            <input v-model="matchMode" type="radio" value="rounds" />
            <span>Nombre de manches</span>
          </label>
          <label class="field setting-field" v-if="matchMode === 'rounds'">
            <span>Manches à jouer</span>
            <input v-model.number="targetRounds" type="number" min="1" max="99" required />
          </label>
          <label class="mode-option">
            <input v-model="matchMode" type="radio" value="points" />
            <span>Score limite (le premier qui l'atteint perd)</span>
          </label>
          <label class="field setting-field" v-if="matchMode === 'points'">
            <span>Score limite</span>
            <input v-model.number="targetPoints" type="number" min="1" max="9999" required />
          </label>
        </fieldset>

        <button class="primary-button" type="submit">Distribuer les cartes ♠</button>
      </form>
    </section>

    <section v-else-if="game" class="game-area">
      <header class="game-heading">
        <h1>Skyjo <span aria-hidden="true">♡</span></h1>
        <p>{{ phaseMessage }}</p>
      </header>

      <template v-for="(player, playerIndex) in game.players" :key="player.name">
        <!-- The table's central area goes between the two players. -->
        <section v-if="playerIndex === 1 && game.phase !== 'finished'" class="center-area">
          <div class="pile-zone">
            <div class="pile">
              <p class="pile-label">Pioche</p>

              <button
                class="deck-card"
                :class="{
                  'pending-pile': game.phase === 'choose-slot' && game.pendingSource === 'deck',
                }"
                type="button"
                :disabled="isAiTurn || game.phase !== 'draw' || game.deck.length === 0"
                :aria-label="`Piocher une carte, ${game.deck.length} restantes`"
                @click="drawCard"
              >
                <template v-if="game.phase === 'choose-slot' && game.pendingSource === 'deck'">
                  <span
                    class="pending-value"
                    :style="{
                      background:
                        game.pendingCard! <= -1
                          ? '#173b77'
                          : game.pendingCard === 0
                            ? '#63c8ed'
                            : game.pendingCard! <= 4
                              ? '#7dcf72'
                              : game.pendingCard! <= 8
                                ? '#f4d94f'
                                : '#e94f50',
                    }"
                  >
                    {{ game.pendingCard }}
                  </span>
                </template>
                <span v-else class="deck-heart">♡</span>
              </button>

              <p class="pile-count">{{ game.deck.length }} cartes</p>
            </div>

            <div class="pile">
              <p class="pile-label">Défausse</p>

              <button
                v-if="game.discardPile.length"
                class="discard-button"
                type="button"
                :disabled="
                  isAiTurn ||
                  !(
                    game.phase === 'draw' ||
                    (game.phase === 'choose-slot' && game.pendingSource === 'deck')
                  )
                "
                aria-label="Utiliser la carte de défausse"
                @click="handleDiscardClick"
              >
                <span
                  class="discard-value"
                  :style="{
                    background: (() => {
                      const value = game.discardPile[game.discardPile.length - 1]!
                      return value <= -1
                        ? '#173b77'
                        : value === 0
                          ? '#63c8ed'
                          : value <= 4
                            ? '#7dcf72'
                            : value <= 8
                              ? '#f4d94f'
                              : '#e94f50'
                    })(),
                  }"
                >
                  {{
                    game.phase === 'choose-slot' && game.pendingSource === 'deck'
                      ? game.discardPile[game.discardPile.length - 1]
                      : game.discardPile[game.discardPile.length - 1]
                  }}
                </span>
              </button>

              <div v-else class="empty-pile">
                <span>—</span>
              </div>

              <p class="pile-count">{{ game.discardPile.length }} carte(s)</p>
            </div>
          </div>

          <div v-if="game.phase === 'draw'" class="action-hint">
            Choisis une carte dans la pioche ou la défausse.
          </div>

          <div v-else-if="game.phase === 'choose-slot'" class="action-hint">
            <template v-if="game.pendingSource === 'deck'">
              Carte tirée : {{ game.pendingCard }}. Clique sur une de tes cartes pour la remplacer,
              ou sur la défausse pour l'écarter.
            </template>
            <template v-else>
              Carte récupérée : {{ game.pendingCard }}. Clique sur une de tes cartes pour la
              remplacer.
            </template>
          </div>

          <div v-else-if="game.phase === 'choose-hidden-to-reveal'" class="action-hint">
            Carte défaussée. Clique sur une carte cachée pour la révéler.
          </div>
        </section>

        <section
          class="player-area"
          :class="{
            'player-active': game.currentPlayerIndex === playerIndex,
            'player-bottom': playerIndex === 1,
          }"
        >
          <div class="player-profile">
            <div class="avatar" aria-hidden="true">♟</div>

            <div class="player-details">
              <h2>{{ player.name }}</h2>
              <p>
                {{ visibleCardCount(player) }}/12 cartes révélées
                <span v-if="game.phase === 'finished'">
                  · {{ finalScores[playerIndex] }} points
                </span>
                <span v-else> · {{ getVisibleScore(player) }} points visibles </span>
              </p>
            </div>

            <span
              v-if="game.currentPlayerIndex === playerIndex && game.phase !== 'finished'"
              class="active-badge"
            >
              À jouer
            </span>
          </div>

          <div class="cards-grid">
            <div
              v-for="(card, cardIndex) in player.cards"
              :key="cardIndex"
              class="card-cell"
              :class="{
                'card-dealt': dealtCards > playerIndex * 12 + cardIndex,
              }"
              :style="{
                animationDelay: `${(playerIndex * 12 + cardIndex) * 55}ms`,
              }"
            >
              <SkyjoCard
                :card="card"
                :disabled="!canSelectCard(playerIndex, card)"
                @select="selectPlayerCard(playerIndex, cardIndex)"
              />
            </div>
          </div>
        </section>
      </template>

      <div v-if="game.phase === 'finished'" class="result-overlay">
        <section class="result-panel">
          <template v-if="gameOver">
            <div class="fireworks" aria-hidden="true">
              <span
                v-for="spark in 18"
                :key="spark"
                :style="{
                  left: `${(spark * 5) % 95}%`,
                  top: `${(spark % 3) * 13}px`,
                  fontSize: `${12 + (spark % 3) * 8}px`,
                  animationDelay: `${spark * 65}ms`,
                }"
                >✦</span
              >
            </div>
            <p class="eyebrow">FIN DE LA PARTIE</p>
            <h2 class="match-victory">
              {{ matchWinner === 'Égalité' ? 'ÉGALITÉ !' : `${matchWinner} A GAGNÉ LA PARTIE` }}
            </h2>
            <p class="victory-reason">{{ victoryReason }}</p>
            <p class="victory-subtitle">
              {{ playerNames[0] }} : {{ cumulativeScores[0] }} points
              <span aria-hidden="true"> vs </span>
              {{ playerNames[1] }} : {{ cumulativeScores[1] }} points
            </p>
            <p class="victory-rounds">
              Score {{ cumulativeScores[0] }} vs {{ cumulativeScores[1] }} · après
              {{ roundResults.length }} manche(s)
            </p>
            <div class="score-list">
              <p v-for="(name, index) in playerNames" :key="name">
                <strong>{{ name }}</strong><span
                  >{{ cumulativeScores[index] }} points au total</span
                >
              </p>
            </div>
            <div v-if="roundResults.length" class="score-chart">
              <h3>Évolution des scores cumulés</h3>
              <div class="chart-legend">
                <span><i class="legend-dot player-one" />{{ playerNames[0] }}</span>
                <span><i class="legend-dot player-two" />{{ playerNames[1] }}</span>
              </div>
              <svg
                viewBox="0 0 600 220"
                role="img"
                aria-label="Graphique de l'évolution des scores cumulés au fil des manches"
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
                <g v-for="(result, index) in roundResults" :key="result.round">
                  <circle
                    :cx="38 + (index / Math.max(1, roundResults.length - 1)) * 544"
                    :cy="chartY(result.totals[0] ?? 0)"
                    r="4"
                    class="chart-point player-one-point"
                  />
                  <circle
                    :cx="38 + (index / Math.max(1, roundResults.length - 1)) * 544"
                    :cy="chartY(result.totals[1] ?? 0)"
                    r="4"
                    class="chart-point player-two-point"
                  />
                  <text
                    :x="38 + (index / Math.max(1, roundResults.length - 1)) * 544"
                    y="207"
                    text-anchor="middle"
                    class="chart-label"
                  >
                    M{{ result.round }}
                  </text>
                </g>
              </svg>
            </div>
            <button class="primary-button" type="button" @click="restartGame">
              Nouvelle partie
            </button>
          </template>
          <template v-else>
            <p class="eyebrow">MANCHE {{ roundResults.length }} TERMINÉE</p>
            <h2>{{ roundWinner }}</h2>
            <div class="score-comparison">
              <p>
                <span>Score de la manche</span>
                <strong
                  >{{ playerNames[0] }} <b>{{ finalScores[0] }}</b> – <b>{{ finalScores[1] }}</b>
                  {{ playerNames[1] }}</strong
                >
              </p>
              <p>
                <span>Score total actuel</span>
                <strong
                  >{{ playerNames[0] }} <b>{{ cumulativeScores[0] }}</b> –
                  <b>{{ cumulativeScores[1] }}</b> {{ playerNames[1] }}</strong
                >
              </p>
            </div>
            <div class="round-score-grid">
              <article
                v-for="(player, index) in game.players"
                :key="player.name"
                class="round-score-card"
              >
                <span class="round-player-name">{{ player.name }}</span>
                <strong class="round-points">{{ finalScores[index] }}</strong>
                <span class="score-caption">points cette manche</span>
                <span class="cumulative-score">Cumul : {{ cumulativeScores[index] }} pts</span>
              </article>
            </div>
            <div v-if="roundResults.length" class="score-chart">
              <h3>Évolution des scores cumulés</h3>
              <div class="chart-legend">
                <span><i class="legend-dot player-one" />{{ playerNames[0] }}</span>
                <span><i class="legend-dot player-two" />{{ playerNames[1] }}</span>
              </div>
              <svg
                viewBox="0 0 600 220"
                role="img"
                aria-label="Graphique de l'évolution des scores cumulés au fil des manches"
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
                <g v-for="(result, index) in roundResults" :key="result.round">
                  <circle
                    :cx="38 + (index / Math.max(1, roundResults.length - 1)) * 544"
                    :cy="chartY(result.totals[0] ?? 0)"
                    r="4"
                    class="chart-point player-one-point"
                  />
                  <circle
                    :cx="38 + (index / Math.max(1, roundResults.length - 1)) * 544"
                    :cy="chartY(result.totals[1] ?? 0)"
                    r="4"
                    class="chart-point player-two-point"
                  />
                  <text
                    :x="38 + (index / Math.max(1, roundResults.length - 1)) * 544"
                    y="207"
                    text-anchor="middle"
                    class="chart-label"
                  >
                    M{{ result.round }}
                  </text>
                </g>
              </svg>
            </div>
            <button class="primary-button next-round-button" type="button" @click="startNextRound">
              Commencer une nouvelle manche
            </button>
          </template>

          <button
            class="secondary-button end-cards-toggle"
            type="button"
            :aria-expanded="showEndCards"
            @click="showEndCards = !showEndCards"
          >
            {{ showEndCards ? 'Masquer les cartes' : 'Voir l’état des cartes' }}
          </button>

          <section
            v-if="showEndCards"
            class="end-cards-panel"
            aria-label="État des cartes en fin de manche"
          >
            <h3>État des cartes à la fin de la manche</h3>
            <div
              v-for="(player, playerIndex) in game.players"
              :key="player.name"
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
                    :card="
                      card != null && typeof card.value === 'number'
                        ? { ...card, value: card.value, revealed: true }
                        : null
                    "
                    :disabled="true"
                  />
                </div>
              </div>
            </div>
          </section>
        </section>
      </div>

      <button
        v-if="game.phase !== 'finished'"
        class="restart-link"
        type="button"
        @click="restartGame"
      >
        Abandonner et recommencer
      </button>
    </section>
  </main>
</template>

<style scoped>
.local-page {
  width: min(1200px, 100%);
  margin: 0 auto;
  padding: 18px 24px 48px;
  box-sizing: border-box;
}

.round-tracker {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  margin: 8px 0 2px;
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
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 7px;
}

.round-dot {
  display: block;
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

.back-link,
.end-cards-toggle {
  margin-top: 12px;
}

.end-cards-panel {
  margin-top: 22px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface-soft);
  text-align: left;
}

.end-cards-panel h3 {
  margin: 0 0 20px;
  text-align: center;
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

.end-card-cell :deep(button),
.end-card-cell :deep(.skyjo-card) {
  width: 100%;
}

@media (max-width: 520px) {
  .end-cards-panel {
    padding: 12px;
  }

  .end-card-grid {
    gap: 5px;
  }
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

.score-comparison b {
  color: var(--accent);
  font-size: 18px;
}

.round-score-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 22px 0;
}
.round-score-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 18px 10px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 16px;
}
.round-player-name {
  font-weight: 800;
  overflow-wrap: anywhere;
}
.round-points {
  color: var(--accent);
  font-size: 38px;
  line-height: 1.1;
}
.score-caption,
.cumulative-score {
  color: var(--text-muted);
  font-size: 11px;
}
.cumulative-score {
  margin-top: 6px;
  font-weight: 750;
}
.score-chart {
  margin: 24px 0;
  padding: 16px 10px 8px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 16px;
}
.score-chart h3 {
  margin: 0 0 12px;
  font-size: 14px;
}
.score-chart svg {
  display: block;
  width: 100%;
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
  stroke: var(--accent-pink, #e879b9);
}
.chart-point {
  stroke: var(--surface);
  stroke-width: 2;
}
.player-one-point {
  fill: var(--accent);
}
.player-two-point {
  fill: var(--accent-pink, #e879b9);
}
.chart-label {
  fill: var(--text-muted);
  font-size: 10px;
}
.chart-legend {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 18px;
  margin-bottom: 8px;
  color: var(--text-muted);
  font-size: 11px;
}
.chart-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.legend-dot {
  width: 9px;
  height: 9px;
  display: inline-block;
  border-radius: 50%;
}
.legend-dot.player-one {
  background: var(--accent);
}
.legend-dot.player-two {
  background: var(--accent-pink, #e879b9);
}
.next-round-button {
  width: 100%;
  margin-top: 8px;
}
.match-victory {
  position: relative;
  z-index: 1;
  margin: 16px 0;
  font-size: clamp(24px, 5vw, 38px);
  line-height: 1.15;
}
.victory-reason {
  position: relative;
  z-index: 1;
  margin: 4px 0 10px;
  color: var(--text-muted);
  font-size: 13px;
  font-weight: 600;
}
.victory-subtitle {
  position: relative;
  z-index: 1;
  color: var(--text);
  font-weight: 800;
  line-height: 1.8;
}
.victory-rounds {
  color: var(--text-muted);
  font-size: 13px;
}
.fireworks {
  position: relative;
  height: 76px;
  margin: -10px 0 8px;
  pointer-events: none;
}
.fireworks span {
  position: absolute;
  color: #e8ad48;
  opacity: 0;
  animation: firework-burst 1.5s ease-out infinite;
}
.fireworks span:nth-child(3n) {
  color: #e879b9;
}
.fireworks span:nth-child(3n + 1) {
  color: #7dcf72;
}
@keyframes firework-burst {
  0% {
    opacity: 0;
    transform: translateY(28px) scale(0.2) rotate(0deg);
  }
  25% {
    opacity: 1;
  }
  70% {
    opacity: 1;
    transform: translateY(-18px) scale(1.15) rotate(90deg);
  }
  100% {
    opacity: 0;
    transform: translateY(-34px) scale(0.4) rotate(160deg);
  }
}

.restart-link {
  color: var(--text-muted);
  font-size: 13px;
  text-decoration: none;
}

.back-link:hover,
.restart-link:hover {
  color: var(--accent);
}

.turn-indicator {
  position: fixed;
  top: 14px;
  left: 50%;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: max-content;
  max-width: min(620px, calc(100vw - 150px));
  padding: 11px 20px;
  transform: translateX(-50%);
  border: 1px solid var(--accent);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 6px 24px var(--glow);
  text-align: center;
  font-size: 13px;
  font-weight: 800;
  box-sizing: border-box;
}

.turn-dot {
  width: 9px;
  height: 9px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 10px var(--glow);
}

.turn-popup {
  position: fixed;
  top: 62px;
  left: 50%;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 14px 22px;
  transform: translateX(-50%);
  border: 1px solid var(--accent);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  box-shadow:
    0 12px 36px rgb(0 0 0 / 25%),
    0 0 18px var(--glow);
  text-align: center;
  font-size: 15px;
  font-weight: 850;
}

.turn-popup-enter-active,
.turn-popup-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}

.turn-popup-enter-from,
.turn-popup-leave-to {
  opacity: 0;
  transform: translate(-50%, -10px) scale(0.96);
}

.top-label {
  color: var(--text-muted);
  font-size: 11px;
  letter-spacing: 0.12em;
}

.setup-panel {
  width: min(480px, 100%);
  margin: 9vh auto 0;
  padding: 36px;
  text-align: center;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 24px;
  box-shadow: 0 10px 40px var(--glow);
  box-sizing: border-box;
}

.eyebrow {
  color: var(--accent);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.2em;
}

.setup-description,
.game-heading p {
  color: var(--text-muted);
  line-height: 1.7;
}

.player-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 28px;
  text-align: left;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--text);
  font-size: 13px;
  font-weight: 700;
}

.field input,
.field select {
  width: 100%;
  padding: 13px 14px;
  color: var(--text);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 12px;
  font: inherit;
  font-weight: 400;
  box-sizing: border-box;
}

.field input:focus {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.primary-button,
.secondary-button {
  min-height: 44px;
  padding: 12px 18px;
  border: 1px solid transparent;
  border-radius: 12px;
  font: inherit;
  font-size: 13px;
  font-weight: 750;
  cursor: pointer;
  transition:
    transform 160ms ease,
    opacity 160ms ease,
    border-color 160ms ease;
}

.primary-button {
  color: white;
  background: var(--accent);
}

.secondary-button {
  color: var(--text);
  background: var(--surface);
  border-color: var(--border);
}

.primary-button:not(:disabled):hover,
.secondary-button:not(:disabled):hover {
  transform: translateY(-2px);
}

.primary-button:disabled,
.secondary-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.form-error {
  margin: 0;
  color: #e94f50;
  font-size: 13px;
}

.match-settings {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 8px 0 0;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
}

.match-settings legend {
  padding: 0 6px;
  color: var(--text);
  font-size: 13px;
  font-weight: 800;
}
.mode-option {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
  cursor: pointer;
}
.mode-option input {
  margin-top: 3px;
  accent-color: var(--accent);
}
.setting-field {
  margin-left: 24px;
}
.setting-field input {
  max-width: 150px;
}

.game-heading {
  margin: 24px 0 28px;
  text-align: center;
}

.game-heading h1 {
  margin-bottom: 8px;
}

.game-heading h1 span {
  color: var(--accent-pink);
}

.game-heading p {
  margin: 0;
  font-size: 14px;
}

.player-area {
  padding: 18px;
  margin-bottom: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 20px;
  transition: border-color 180ms ease;
}

.player-active {
  border-color: var(--accent);
  box-shadow: 0 0 20px var(--glow);
}

.player-profile {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  color: var(--accent);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 50%;
  font-size: 21px;
}

.player-details {
  flex: 1;
  min-width: 0;
}

.player-details h2 {
  margin: 0;
  font-size: 16px;
  overflow-wrap: anywhere;
}

.player-details p {
  margin: 5px 0 0;
  color: var(--text-muted);
  font-size: 11px;
}

.active-badge {
  flex-shrink: 0;
  padding: 6px 10px;
  color: var(--accent);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
}

.cards-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(6px, 1.4vw, 14px);
}

.card-cell {
  min-width: 0;
  opacity: 0;
  transform: translateY(-10px) scale(0.94);
}

.card-cell.card-dealt {
  animation: deal-card 350ms ease forwards;
}

.player-bottom .card-cell.card-dealt {
  animation-name: deal-card-bottom;
}

.center-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  margin: 28px 0;
  padding: 24px 16px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 22px;
}

.pile-zone {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 34px;
}

.pile {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 90px;
  gap: 8px;
}

.pile-label {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 750;
}

.deck-card,
.empty-pile {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  aspect-ratio: 0.72;
  color: white;
  background: repeating-linear-gradient(45deg, #302347, #302347 6px, #49345f 6px, #49345f 12px);
  border: 2px solid #b7a3d3;
  border-radius: 9px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.15);
  font-size: 28px;
}

.deck-card {
  cursor: pointer;
  transition: transform 160ms ease;
}

.deck-card:not(:disabled):hover {
  transform: translateY(-4px);
}

.deck-card:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.empty-pile {
  color: var(--text-muted);
  background: transparent;
  border: 2px dashed var(--border);
  box-shadow: none;
}

.discard-card {
  width: 72px;
}

.pile-count {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
}

/* Central table and directly clickable piles */
.center-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  margin: 22px 0;
  padding: 22px 16px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 22px;
}

.pile-zone {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 36px;
}

.pile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 90px;
}

.pile-label {
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 750;
}

.deck-card,
.discard-button,
.empty-pile {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  aspect-ratio: 0.72;
  padding: 0;
  border: 2px solid #b7a3d3;
  border-radius: 9px;
  box-sizing: border-box;
}

.deck-card {
  color: white;
  background: repeating-linear-gradient(45deg, #302347, #302347 6px, #49345f 6px, #49345f 12px);
  font-size: 28px;
  cursor: pointer;
}

.deck-card:not(:disabled):hover,
.discard-button:not(:disabled):hover {
  transform: translateY(-3px);
}

.deck-card:disabled,
.discard-button:disabled {
  opacity: 0.7;
  cursor: default;
}

.deck-card,
.discard-button {
  transition: transform 160ms ease;
}

.pending-value,
.discard-value {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: white;
  border: 2px solid white;
  border-radius: 6px;
  font-size: 26px;
  font-weight: 850;
  box-sizing: border-box;
}

.pending-value {
  animation: reveal-card 220ms ease-out;
}

.discard-button {
  padding: 0;
  background: transparent;
  cursor: pointer;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.15);
}

.empty-pile {
  color: var(--text-muted);
  background: transparent;
  border: 2px dashed var(--border);
  font-size: 24px;
}

.pile-count {
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
}

.action-hint {
  max-width: 500px;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
  text-align: center;
}

@keyframes reveal-card {
  from {
    opacity: 0.4;
    transform: scale(0.85);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (max-width: 600px) {
  .result-overlay {
    padding: 12px;
  }
  .result-panel {
    max-height: calc(100vh - 24px);
    padding: 22px 16px;
    border-radius: 18px;
  }
  .center-area {
    margin: 16px 0;
    padding: 18px 10px;
  }

  .pile-zone {
    gap: 24px;
  }

  .deck-card,
  .discard-button,
  .empty-pile {
    width: 62px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .deck-card,
  .discard-button {
    transition: none;
  }

  .pending-value {
    animation: none;
  }
}

.notification {
  position: fixed;
  top: 76px;
  left: 50%;
  z-index: 50;
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 14px 20px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--accent);
  border-radius: 14px;
  box-shadow: 0 8px 28px var(--glow);
  text-align: center;
  font-size: 13px;
  font-weight: 750;
  transform: translateX(-50%);
  box-sizing: border-box;
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 180ms ease,
    margin-top 180ms ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  margin-top: -8px;
}

.result-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgb(0 0 0 / 62%);
  box-sizing: border-box;
}

.result-panel {
  position: relative;
  width: min(760px, 100%);
  max-height: calc(100vh - 48px);
  margin: 0;
  padding: clamp(24px, 4vw, 40px);
  overflow-y: auto;
  text-align: center;
  background: var(--surface);
  border: 1px solid var(--accent);
  border-radius: 24px;
  box-shadow:
    0 18px 70px rgb(0 0 0 / 45%),
    0 8px 30px var(--glow);
  box-sizing: border-box;
}

.result-panel .eyebrow {
  font-size: 13px;
  letter-spacing: 0.12em;
}
.result-panel h2 {
  font-size: clamp(28px, 4vw, 42px);
}
.result-panel .round-points {
  font-size: clamp(40px, 5vw, 52px);
}
.result-panel .score-chart {
  margin: 28px 0;
}

.result-panel h2 {
  margin: 12px 0 24px;
}

.score-list {
  margin-bottom: 24px;
}

.score-list p {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
}

.score-list span {
  color: var(--text-muted);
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

.score-comparison b {
  color: var(--accent);
  font-size: 18px;
}

.round-score-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 22px 0;
}
.round-score-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 18px 10px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 16px;
}
.round-player-name {
  font-weight: 800;
  overflow-wrap: anywhere;
}
.round-points {
  color: var(--accent);
  font-size: 38px;
  line-height: 1.1;
}
.score-caption,
.cumulative-score {
  color: var(--text-muted);
  font-size: 11px;
}
.cumulative-score {
  margin-top: 6px;
  font-weight: 750;
}
.score-chart {
  margin: 24px 0;
  padding: 16px 10px 8px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 16px;
}
.score-chart h3 {
  margin: 0 0 12px;
  font-size: 14px;
}
.score-chart svg {
  display: block;
  width: 100%;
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
  stroke: var(--accent-pink, #e879b9);
}
.chart-point {
  stroke: var(--surface);
  stroke-width: 2;
}
.player-one-point {
  fill: var(--accent);
}
.player-two-point {
  fill: var(--accent-pink, #e879b9);
}
.chart-label {
  fill: var(--text-muted);
  font-size: 10px;
}
.chart-legend {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 18px;
  margin-bottom: 8px;
  color: var(--text-muted);
  font-size: 11px;
}
.chart-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.legend-dot {
  width: 9px;
  height: 9px;
  display: inline-block;
  border-radius: 50%;
}
.legend-dot.player-one {
  background: var(--accent);
}
.legend-dot.player-two {
  background: var(--accent-pink, #e879b9);
}
.next-round-button {
  width: 100%;
  margin-top: 8px;
}
.match-victory {
  position: relative;
  z-index: 1;
  margin: 16px 0;
  font-size: clamp(24px, 5vw, 38px);
  line-height: 1.15;
}
.victory-subtitle {
  position: relative;
  z-index: 1;
  color: var(--text);
  font-weight: 800;
  line-height: 1.8;
}
.victory-rounds {
  color: var(--text-muted);
  font-size: 13px;
}
.fireworks {
  position: relative;
  height: 76px;
  margin: -10px 0 8px;
  pointer-events: none;
}
.fireworks span {
  position: absolute;
  color: #e8ad48;
  opacity: 0;
  animation: firework-burst 1.5s ease-out infinite;
}
.fireworks span:nth-child(3n) {
  color: #e879b9;
}
.fireworks span:nth-child(3n + 1) {
  color: #7dcf72;
}
@keyframes firework-burst {
  0% {
    opacity: 0;
    transform: translateY(28px) scale(0.2) rotate(0deg);
  }
  25% {
    opacity: 1;
  }
  70% {
    opacity: 1;
    transform: translateY(-18px) scale(1.15) rotate(90deg);
  }
  100% {
    opacity: 0;
    transform: translateY(-34px) scale(0.4) rotate(160deg);
  }
}

.restart-link {
  display: block;
  margin: 24px auto 0;
  padding: 8px;
  background: transparent;
  border: 0;
  cursor: pointer;
}

@keyframes deal-card {
  from {
    opacity: 0;
    transform: translateY(-22px) scale(0.85);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes deal-card-bottom {
  from {
    opacity: 0;
    transform: translateY(22px) scale(0.85);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (max-width: 600px) {
  .local-page {
    padding: 10px 10px 32px;
  }

  .top-bar {
    gap: 8px;
  }

  .round-tracker {
    margin: 5px 0 0;
    gap: 5px;
  }
  .round-dots {
    gap: 6px;
  }
  .round-dot {
    width: 8px;
    height: 8px;
  }
  .round-dot.current {
    width: 10px;
    height: 10px;
  }
  .turn-popup {
    top: 46px;
    padding: 10px 15px;
    font-size: 13px;
  }
  .score-comparison p {
    align-items: flex-start;
    flex-direction: column;
  }

  .setup-panel {
    margin-top: 5vh;
    padding: 26px 20px;
  }

  .player-area {
    padding: 12px;
    border-radius: 15px;
  }

  .cards-grid {
    gap: 5px;
  }

  .center-area {
    padding: 20px 10px;
  }

  .pile-zone {
    gap: 22px;
  }

  .deck-card,
  .empty-pile {
    width: 62px;
  }

  .discard-card {
    width: 62px;
  }

  .action-buttons {
    flex-direction: column;
  }

  .action-buttons button {
    width: 100%;
  }

  .notification {
    top: 66px;
    font-size: 12px;
  }
}

/* Responsive game table: card dimensions follow the available viewport height. */
.game-area {
  min-width: 0;
}

.cards-grid {
  grid-template-columns: repeat(4, minmax(0, clamp(36px, 5.3svh, 70px)));
  justify-content: center;
  gap: clamp(4px, 0.8vh, 9px);
}

.card-cell {
  min-width: 0;
}

.cards-grid :deep(.skyjo-card) {
  width: 100%;
  aspect-ratio: 0.72;
  border-width: 1.5px;
  border-radius: clamp(5px, 0.8vh, 9px);
}

.cards-grid :deep(.card-value) {
  font-size: clamp(15px, 2.1svh, 24px);
}

.cards-grid :deep(.card-back-mark) {
  font-size: clamp(15px, 2svh, 22px);
}

.center-area .pile {
  width: clamp(36px, 5.3svh, 70px);
}

.center-area .deck-card,
.center-area .discard-button,
.center-area .empty-pile {
  width: clamp(36px, 5.3svh, 70px);
  aspect-ratio: 0.72;
}

.center-area .pending-value,
.center-area .discard-value {
  font-size: clamp(17px, 2.3svh, 27px);
}

.center-area .pile-zone {
  gap: clamp(18px, 3vw, 36px);
}

/* Tighten vertical spacing on shorter screens so both boards and the piles fit. */
@media (max-height: 850px) {
  .local-page {
    padding: 8px 16px 12px;
  }

  .top-bar {
    padding: 6px 0;
  }

  .game-heading {
    margin: 8px 0 10px;
  }

  .game-heading h1 {
    margin: 0 0 3px;
    font-size: clamp(20px, 3vh, 30px);
  }

  .game-heading p {
    font-size: 12px;
  }

  .player-area {
    padding: 8px 12px;
    margin-bottom: 8px;
    border-radius: 12px;
  }

  .player-profile {
    gap: 8px;
    margin-bottom: 7px;
  }

  .avatar {
    width: 28px;
    height: 28px;
    font-size: 16px;
  }

  .player-details h2 {
    font-size: 13px;
  }

  .player-details p {
    margin-top: 2px;
    font-size: 10px;
  }

  .active-badge {
    padding: 4px 7px;
    font-size: 9px;
  }

  .center-area {
    gap: 7px;
    margin: 8px 0;
    padding: 8px;
    border-radius: 14px;
  }

  .pile-zone {
    gap: clamp(18px, 3vw, 32px);
  }

  .pile-label,
  .pile-count {
    font-size: 10px;
  }

  .action-hint {
    font-size: 11px;
    line-height: 1.25;
  }
}

@media (max-width: 600px) {
  .local-page {
    padding: 8px 8px 12px;
  }

  .cards-grid {
    grid-template-columns: repeat(4, minmax(0, clamp(34px, 9vw, 52px)));
    gap: 4px;
  }

  .cards-grid :deep(.card-value) {
    font-size: clamp(15px, 4vw, 20px);
  }

  .center-area .pile {
    width: clamp(34px, 9vw, 52px);
  }

  .center-area .deck-card,
  .center-area .discard-button,
  .center-area .empty-pile {
    width: clamp(34px, 9vw, 52px);
  }

  .center-area .pending-value,
  .center-area .discard-value {
    font-size: clamp(16px, 4vw, 21px);
  }

  .center-area .pile-zone {
    gap: clamp(18px, 7vw, 28px);
  }
}

/* Landscape phones have very little vertical space. */
@media (max-height: 600px) and (orientation: landscape) {
  .local-page {
    padding: 4px 10px 8px;
  }

  .top-bar {
    padding: 3px 0;
  }

  .round-tracker {
    margin: 2px 0 0;
    gap: 3px;
  }
  .round-tracker-label {
    font-size: 8px;
  }
  .round-dots {
    gap: 4px;
  }
  .round-dot {
    width: 7px;
    height: 7px;
  }
  .round-dot.current {
    width: 9px;
    height: 9px;
  }
  .turn-popup {
    top: 28px;
    padding: 7px 12px;
    font-size: 12px;
  }

  .game-heading {
    margin: 3px 0 5px;
  }

  .game-heading p {
    display: none;
  }

  .cards-grid {
    grid-template-columns: repeat(4, minmax(0, clamp(30px, 5.5svh, 42px)));
    gap: 3px;
  }

  .player-area {
    padding: 5px 8px;
    margin-bottom: 4px;
  }

  .player-profile {
    margin-bottom: 4px;
  }

  .center-area {
    margin: 4px 0;
    padding: 5px;
    gap: 4px;
  }

  .center-area .pile,
  .center-area .deck-card,
  .center-area .discard-button,
  .center-area .empty-pile {
    width: clamp(30px, 5.5svh, 42px);
  }

  .pile-label,
  .pile-count {
  }
}

@media (prefers-reduced-motion: reduce) {
  .card-cell.card-dealt {
    animation: none;
    opacity: 1;
    transform: none;
  }

  .toast-enter-active,
  .toast-leave-active {
    transition: none;
  }

  .primary-button,
  .secondary-button,
  .deck-card {
    transition: none;
  }
}
</style>
