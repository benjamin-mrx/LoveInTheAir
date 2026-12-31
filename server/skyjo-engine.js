import { randomInt } from 'node:crypto'

/**
 * Règles serveur de Skyjo calquées sur src/games/skyjo/skyjo.ts.
 * L'état côté serveur est la source de vérité : les clients ne transmettent que
 * des intentions d'action, jamais des cartes, scores ou phases calculés.
 */
export const CARD_COUNT = 12
export const PLAYER_COUNT = 2

export function shuffle(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function createDeck() {
  const cards = []
  for (let i = 0; i < 5; i++) cards.push(-2)
  for (let i = 0; i < 10; i++) cards.push(-1)
  for (let i = 0; i < 15; i++) cards.push(0)
  for (let value = 1; value <= 12; value++) {
    for (let i = 0; i < 10; i++) cards.push(value)
  }
  return shuffle(cards)
}

export function makeGame(names) {
  const deck = createDeck()
  return {
    players: names.map((name) => ({
      name,
      cards: deck.splice(0, CARD_COUNT).map((value) => ({ value, revealed: false })),
    })),
    deck,
    // Comme en local, la défausse n'est créée qu'une fois le tirage initial résolu.
    discardPile: [],
    currentPlayerIndex: 0,
    phase: 'dealing',
    pendingCard: null,
    pendingSource: null,
    openingFirstValue: null,
    openingMessage: '',
    notification: '',
    roundEnder: null,
    remainingTurns: 0,
    readyPlayers: new Set(),
  }
}

export function markPlayerReady(game, playerIndex) {
  if (game.phase !== 'dealing') return false
  if (!Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= PLAYER_COUNT) {
    throw new Error('Joueur invalide.')
  }
  game.readyPlayers.add(playerIndex)
  if (game.readyPlayers.size < PLAYER_COUNT) return false

  game.phase = 'opening-reveal'
  game.currentPlayerIndex = 0
  game.openingMessage = `${game.players[0].name}, révèle une première carte.`
  game.notification = ''
  return true
}

export function getFinalScores(game) {
  const scores = game.players.map((player) =>
    player.cards.reduce((sum, card) => sum + (card?.value ?? 0), 0),
  )

  // Règle locale : si le joueur qui termine n'a pas strictement le plus petit
  // score, son score de manche est doublé.
  if (game.roundEnder !== null) {
    const ender = game.roundEnder
    const opponents = scores.filter((_, index) => index !== ender)
    if (scores[ender] >= Math.min(...opponents)) scores[ender] *= 2
  }
  return scores
}

function allRevealed(player) {
  return player.cards.every((card) => card === null || card.revealed)
}

function recycleDeck(game) {
  if (game.deck.length > 0 || game.discardPile.length <= 1) return
  const top = game.discardPile.pop()
  game.deck = shuffle(game.discardPile)
  game.discardPile = [top]
}

function removeMatchingColumns(game, player) {
  for (let column = 0; column < 4; column++) {
    const indices = [column, column + 4, column + 8]
    const cards = indices.map((index) => player.cards[index])
    if (
      cards.every((card) => card !== null && card !== undefined && card.revealed) &&
      cards.every((card) => card.value === cards[0].value)
    ) {
      for (const index of indices) player.cards[index] = null
      game.notification = `${player.name} a enlevé une colonne !`
    }
  }
}

function finishTurn(game) {
  const current = game.currentPlayerIndex

  if (game.roundEnder !== null) {
    game.remainingTurns--
    if (game.remainingTurns <= 0) {
      game.phase = 'finished'
      game.pendingCard = null
      game.pendingSource = null
      return
    }
  } else if (allRevealed(game.players[current])) {
    game.roundEnder = current
    game.remainingTurns = game.players.length - 1
    if (game.remainingTurns <= 0) {
      game.phase = 'finished'
      game.pendingCard = null
      game.pendingSource = null
      return
    }
    game.notification = `${game.players[current].name} a terminé ses cartes !`
  }

  game.currentPlayerIndex = (current + 1) % game.players.length
  game.phase = 'draw'
  game.pendingCard = null
  game.pendingSource = null
}

function revealOpeningCard(game, playerIndex, index) {
  if (playerIndex !== game.currentPlayerIndex) {
    throw new Error(`C'est au tour de ${game.players[game.currentPlayerIndex].name} de révéler une carte.`)
  }
  if (!Number.isInteger(index) || index < 0 || index >= CARD_COUNT) {
    throw new Error('Choisis une carte de ta grille.')
  }
  const card = game.players[playerIndex].cards[index]
  if (!card || card.revealed) throw new Error('Choisis une carte encore cachée.')

  card.revealed = true

  if (playerIndex === 0) {
    game.openingFirstValue = card.value
    game.currentPlayerIndex = 1
    game.openingMessage = `${game.players[1].name}, révèle une carte à ton tour.`
    game.notification = ''
    return
  }

  const firstValue = game.openingFirstValue
  if (firstValue === null) throw new Error('Révèle d’abord une carte pour le premier joueur.')

  if (card.value === firstValue) {
    // Fidèle au mode local : les cartes déjà révélées restent visibles.
    // Chaque joueur doit donc choisir une autre carte pour le prochain essai.
    game.openingFirstValue = null
    game.currentPlayerIndex = 0
    game.openingMessage = 'Carte de même valeur, veuillez révéler une nouvelle carte.'
    game.notification = game.openingMessage
    return
  }

  // Même comparaison que revealOpeningCard() dans skyjo.ts : la valeur la plus
  // élevée commence. Le joueur 1 (index 0) commence si sa valeur est supérieure.
  game.currentPlayerIndex = firstValue > card.value ? 0 : 1
  game.openingFirstValue = null
  game.openingMessage = ''
  game.phase = 'draw'
  game.notification = `${game.players[game.currentPlayerIndex].name} commence la partie !`
  const firstDiscard = game.deck.pop()
  if (firstDiscard === undefined) throw new Error('La pioche est vide.')
  game.discardPile.push(firstDiscard)
}

export function applyAction(game, playerIndex, action) {
  if (!game) throw new Error('Partie introuvable.')
  if (!Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= game.players.length) {
    throw new Error('Joueur introuvable dans cette salle.')
  }
  if (!action || typeof action.type !== 'string') throw new Error('Action de jeu invalide.')

  if (game.phase === 'dealing') throw new Error('La distribution n’est pas terminée.')

  if (game.phase === 'opening-reveal') {
    if (action.type !== 'reveal-opening') throw new Error('Révèle une carte de ta grille.')
    revealOpeningCard(game, playerIndex, action.index)
    return
  }

  if (game.phase === 'finished') throw new Error('La manche est terminée.')
  if (playerIndex !== game.currentPlayerIndex) throw new Error('Ce n’est pas ton tour.')

  if (action.type === 'draw-deck' && game.phase === 'draw') {
    recycleDeck(game)
    if (game.deck.length === 0) throw new Error('La pioche est vide.')
    game.pendingCard = game.deck.pop()
    game.pendingSource = 'deck'
    game.phase = 'choose-slot'
    game.notification = `${game.players[playerIndex].name} a pioché une carte.`
    return
  }

  if (action.type === 'take-discard' && game.phase === 'draw') {
    if (game.discardPile.length === 0) throw new Error('La défausse est vide.')
    game.pendingCard = game.discardPile.pop()
    game.pendingSource = 'discard'
    game.phase = 'choose-slot'
    game.notification = `${game.players[playerIndex].name} a récupéré la défausse.`
    return
  }

  if (
    action.type === 'discard-drawn' &&
    game.phase === 'choose-slot' &&
    game.pendingSource === 'deck' &&
    game.pendingCard !== null
  ) {
    game.discardPile.push(game.pendingCard)
    game.pendingCard = null
    game.pendingSource = null
    game.phase = 'choose-hidden-to-reveal'
    game.notification = 'Carte piochée défaussée. Révèle une carte cachée.'
    return
  }

  if (action.type === 'select-slot' && Number.isInteger(action.index) && action.index >= 0 && action.index < CARD_COUNT) {
    const player = game.players[playerIndex]
    const card = player.cards[action.index]
    if (!card) throw new Error('Emplacement vide.')

    if (game.phase === 'choose-hidden-to-reveal') {
      if (card.revealed) throw new Error('Choisis une carte cachée.')
      card.revealed = true
      game.notification = `${player.name} a révélé une carte.`
      finishTurn(game)
      return
    }

    if (game.phase !== 'choose-slot' || game.pendingCard === null || !game.pendingSource) {
      throw new Error('Action impossible maintenant.')
    }

    game.discardPile.push(card.value)
    player.cards[action.index] = { value: game.pendingCard, revealed: true }
    game.pendingCard = null
    game.pendingSource = null
    removeMatchingColumns(game, player)
    finishTurn(game)
    return
  }

  throw new Error('Action de jeu invalide.')
}
