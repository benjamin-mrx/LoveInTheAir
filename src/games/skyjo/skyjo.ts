export type SkyjoCard = {
  value: number
  revealed: boolean
}

export type SkyjoPlayer = {
  name: string
  cards: (SkyjoCard | null)[]
}

export type SkyjoPhase =
  'dealing' | 'opening-reveal' | 'draw' | 'choose-slot' | 'choose-hidden-to-reveal' | 'finished'

export type SkyjoGame = {
  players: SkyjoPlayer[]
  deck: number[]
  discardPile: number[]
  currentPlayerIndex: number
  phase: SkyjoPhase
  pendingCard: number | null
  pendingSource: 'deck' | 'discard' | null
  openingFirstValue: number | null
  openingMessage: string
  notification: string
  roundEnder: number | null
  remainingTurns: number
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items]

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const temp = result[i]!
    result[i] = result[j]!
    result[j] = temp
  }

  return result
}

export function createSkyjoGame(names: string[]): SkyjoGame {
  const cards: number[] = []

  // 150 cards in the standard deck.
  for (let i = 0; i < 5; i++) cards.push(-2)
  for (let i = 0; i < 10; i++) cards.push(-1)
  for (let i = 0; i < 15; i++) cards.push(0)

  for (let value = 1; value <= 12; value++) {
    for (let i = 0; i < 10; i++) cards.push(value)
  }

  const deck = shuffle(cards)

  const players: SkyjoPlayer[] = names.map((name) => ({
    name,
    cards: deck.splice(0, 12).map((value) => ({
      value,
      revealed: false,
    })),
  }))

  return {
    players,
    deck,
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
  }
}

export function startOpeningReveal(game: SkyjoGame): void {
  if (game.phase === 'dealing') {
    game.phase = 'opening-reveal'
    game.currentPlayerIndex = 0
    game.openingMessage = `${game.players[0]!.name}, révèle une première carte.`
  }
}

export function revealOpeningCard(game: SkyjoGame, index: number): void {
  if (game.phase !== 'opening-reveal') return

  const player = game.players[game.currentPlayerIndex]!
  const card = player.cards[index]

  if (!card || card.revealed) return

  card.revealed = true

  // Player 1 reveals a card first.
  if (game.currentPlayerIndex === 0) {
    game.openingFirstValue = card.value
    game.currentPlayerIndex = 1
    game.openingMessage = `${game.players[1]!.name}, révèle une carte à ton tour.`
    return
  }

  // Player 2 has now revealed a card: compare the two values.
  const firstValue = game.openingFirstValue!

  if (card.value === firstValue) {
    game.openingMessage = 'Carte de même valeur, veuillez révéler une nouvelle carte.'
    game.openingFirstValue = null
    game.currentPlayerIndex = 0
    return
  }

  const firstPlayerStarts = firstValue > card.value

  game.currentPlayerIndex = firstPlayerStarts ? 0 : 1
  game.openingFirstValue = null
  game.openingMessage = ''
  game.phase = 'draw'

  game.notification = `${game.players[game.currentPlayerIndex]!.name} commence la partie !`

  game.discardPile.push(game.deck.pop()!)
}

export function drawFromDeck(game: SkyjoGame): void {
  if (game.phase !== 'draw') return

  recycleDeck(game)

  if (game.deck.length === 0) return

  game.pendingCard = game.deck.pop()!
  game.pendingSource = 'deck'
  game.phase = 'choose-slot'
}

export function takeDiscard(game: SkyjoGame): void {
  if (game.phase !== 'draw' || game.discardPile.length === 0) return

  game.pendingCard = game.discardPile.pop()!
  game.pendingSource = 'discard'
  game.phase = 'choose-slot'
}

export function discardDrawnCard(game: SkyjoGame): void {
  if (game.phase !== 'choose-slot' || game.pendingSource !== 'deck' || game.pendingCard === null) {
    return
  }

  game.discardPile.push(game.pendingCard)
  game.pendingCard = null
  game.pendingSource = null
  game.phase = 'choose-hidden-to-reveal'
}

export function selectCard(game: SkyjoGame, index: number): void {
  if (game.phase === 'finished') return

  const player = game.players[game.currentPlayerIndex]!
  const card = player.cards[index]

  if (!card) return

  if (game.phase === 'choose-hidden-to-reveal') {
    if (card.revealed) return

    card.revealed = true
    finishTurn(game)
    return
  }

  if (game.phase !== 'choose-slot' || game.pendingCard === null) {
    return
  }

  const oldValue = card.value
  const newValue = game.pendingCard

  game.discardPile.push(oldValue)

  player.cards[index] = {
    value: newValue,
    revealed: true,
  }

  game.pendingCard = null
  game.pendingSource = null

  removeMatchingColumns(game, player)
  finishTurn(game)
}

function removeMatchingColumns(game: SkyjoGame, player: SkyjoPlayer): void {
  for (let column = 0; column < 4; column++) {
    const indices = [column, column + 4, column + 8]
    const cards = indices.map((index) => player.cards[index]!)

    if (
      cards.every((card) => card !== null && card.revealed) &&
      cards.every((card) => card!.value === cards[0]!.value)
    ) {
      for (const index of indices) {
        player.cards[index] = null
      }

      game.notification = `${player.name} a enlevé une colonne !`
    }
  }
}

function finishTurn(game: SkyjoGame): void {
  const current = game.currentPlayerIndex

  if (game.roundEnder !== null) {
    game.remainingTurns--

    if (game.remainingTurns <= 0) {
      game.phase = 'finished'
      return
    }
  } else if (revealAllCards(game.players[current]!)) {
    game.roundEnder = current
    game.remainingTurns = game.players.length - 1

    if (game.remainingTurns <= 0) {
      game.phase = 'finished'
      return
    }

    game.notification = `${game.players[current]!.name} a terminé ses cartes !`
  }

  game.currentPlayerIndex = (current + 1) % game.players.length
  game.phase = 'draw'
}

function revealAllCards(player: SkyjoPlayer): boolean {
  return player.cards.every((card) => card === null || card.revealed)
}

function recycleDeck(game: SkyjoGame): void {
  if (game.deck.length > 0 || game.discardPile.length <= 1) return

  const top = game.discardPile.pop()!
  game.deck = shuffle(game.discardPile)
  game.discardPile = [top]
}

export function getVisibleScore(player: SkyjoPlayer): number {
  return player.cards.reduce((sum, card) => sum + (card?.revealed ? card.value : 0), 0)
}

export function getFinalScores(game: SkyjoGame): number[] {
  const scores = game.players.map((player) =>
    player.cards.reduce((sum, card) => sum + (card?.value ?? 0), 0),
  )

  if (game.roundEnder !== null) {
    const ender = game.roundEnder
    const lowestOpponentScore = Math.min(...scores.filter((_, index) => index !== ender))

    if (scores[ender]! >= lowestOpponentScore) {
      scores[ender] = scores[ender]! * 2
    }
  }

  return scores
}
