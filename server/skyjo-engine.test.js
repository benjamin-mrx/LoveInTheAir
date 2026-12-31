import test from 'node:test'
import assert from 'node:assert/strict'
import { applyAction, getFinalScores, makeGame, markPlayerReady } from './skyjo-engine.js'
import { registerRoundResult } from './match-rules.js'

function readyGame(names = ['Alice', 'Bob']) {
  const game = makeGame(names)
  assert.equal(markPlayerReady(game, 0), false)
  assert.equal(markPlayerReady(game, 1), true)
  return game
}

function completeOpening(game, first = 8, second = 3) {
  game.players[0].cards[0].value = first
  game.players[1].cards[0].value = second
  applyAction(game, 0, { type: 'reveal-opening', index: 0 })
  applyAction(game, 1, { type: 'reveal-opening', index: 0 })
}

test('la distribution prépare deux plateaux de 12 cartes et 126 cartes en pioche', () => {
  const game = makeGame(['Alice', 'Bob'])
  assert.equal(game.players.length, 2)
  assert.equal(game.players[0].cards.length, 12)
  assert.equal(game.players[1].cards.length, 12)
  assert.equal(game.deck.length, 126)
  assert.deepEqual(game.discardPile, [])
  assert.equal(game.phase, 'dealing')
})

test('les joueurs doivent terminer la distribution avant la révélation initiale', () => {
  const game = makeGame(['Alice', 'Bob'])
  assert.equal(markPlayerReady(game, 0), false)
  assert.equal(game.phase, 'dealing')
  assert.equal(markPlayerReady(game, 1), true)
  assert.equal(game.phase, 'opening-reveal')
  assert.match(game.openingMessage, /Alice/)
})

test('une égalité conserve les cartes révélées et exige un nouveau tirage', () => {
  const game = readyGame()
  game.players[0].cards[0].value = 7
  game.players[1].cards[0].value = 7
  applyAction(game, 0, { type: 'reveal-opening', index: 0 })
  applyAction(game, 1, { type: 'reveal-opening', index: 0 })
  assert.equal(game.phase, 'opening-reveal')
  assert.equal(game.currentPlayerIndex, 0)
  assert.equal(game.players[0].cards[0].revealed, true)
  assert.equal(game.players[1].cards[0].revealed, true)
  assert.match(game.openingMessage, /même valeur/i)
})

test('la valeur initiale la plus élevée commence et la défausse est créée ensuite', () => {
  const game = readyGame()
  completeOpening(game, 12, 4)
  assert.equal(game.phase, 'draw')
  assert.equal(game.currentPlayerIndex, 0)
  assert.equal(game.discardPile.length, 1)
  assert.equal(game.deck.length, 125)
})

test('pioche et remplacement changent le tour, et les cartes restent côté serveur', () => {
  const game = readyGame()
  completeOpening(game, 10, 2)
  applyAction(game, 0, { type: 'draw-deck' })
  assert.equal(game.phase, 'choose-slot')
  assert.equal(game.pendingSource, 'deck')
  const drawn = game.pendingCard
  applyAction(game, 0, { type: 'select-slot', index: 2 })
  assert.equal(game.phase, 'draw')
  assert.equal(game.currentPlayerIndex, 1)
  assert.equal(game.players[0].cards[2].value, drawn)
  assert.equal(game.players[0].cards[2].revealed, true)
  assert.equal(game.pendingCard, null)
})

test('prendre la défausse, remplacer et écarter une pioche suivent les phases locales', () => {
  const game = readyGame()
  completeOpening(game, 10, 2)
  const firstDiscard = game.discardPile.at(-1)
  applyAction(game, 0, { type: 'take-discard' })
  assert.equal(game.pendingSource, 'discard')
  assert.equal(game.pendingCard, firstDiscard)
  applyAction(game, 0, { type: 'select-slot', index: 2 })
  assert.equal(game.players[0].cards[2].value, firstDiscard)
  assert.equal(game.currentPlayerIndex, 1)
  applyAction(game, 1, { type: 'draw-deck' })
  applyAction(game, 1, { type: 'discard-drawn' })
  assert.equal(game.phase, 'choose-hidden-to-reveal')
  assert.equal(game.pendingCard, null)
  const hiddenIndex = game.players[1].cards.findIndex((card) => card && !card.revealed)
  assert.notEqual(hiddenIndex, -1)
  applyAction(game, 1, { type: 'select-slot', index: hiddenIndex })
  assert.equal(game.players[1].cards[hiddenIndex].revealed, true)
  assert.equal(game.currentPlayerIndex, 0)
})

test('une colonne de trois cartes révélées identiques est retirée', () => {
  const game = readyGame()
  completeOpening(game, 10, 2)
  for (const index of [0, 4, 8]) game.players[0].cards[index] = { value: 6, revealed: true }
  applyAction(game, 0, { type: 'draw-deck' })
  applyAction(game, 0, { type: 'select-slot', index: 1 })
  for (const index of [0, 4, 8]) assert.equal(game.players[0].cards[index], null)
  assert.match(game.notification, /colonne/i)
})

test('la fin de manche laisse un dernier tour à l’adversaire et applique la pénalité de score', () => {
  const game = readyGame()
  completeOpening(game, 10, 2)
  game.players[0].cards.forEach((card, index) => {
    if (index !== 11 && card) card.revealed = true
  })
  game.players[1].cards.forEach((card) => {
    if (card) card.revealed = true
  })
  applyAction(game, 0, { type: 'draw-deck' })
  applyAction(game, 0, { type: 'select-slot', index: 11 })
  assert.equal(game.roundEnder, 0)
  assert.equal(game.remainingTurns, 1)
  assert.equal(game.currentPlayerIndex, 1)
  applyAction(game, 1, { type: 'take-discard' })
  applyAction(game, 1, { type: 'select-slot', index: 0 })
  assert.equal(game.phase, 'finished')

  const scoreGame = makeGame(['Alice', 'Bob'])
  scoreGame.players[0].cards = Array.from({ length: 12 }, (_, index) => ({
    value: index === 0 ? 40 : 0,
    revealed: true,
  }))
  scoreGame.players[1].cards = Array.from({ length: 12 }, () => ({ value: 3, revealed: true }))
  scoreGame.roundEnder = 0
  assert.deepEqual(getFinalScores(scoreGame), [80, 36])
})

test('une action hors tour est refusée', () => {
  const game = readyGame()
  completeOpening(game, 10, 2)
  assert.throws(() => applyAction(game, 1, { type: 'draw-deck' }), /pas ton tour/i)
})

test('les scores négatifs restent signés dans le cumul entre les manches', () => {
  const room = {
    config: { endMode: 'rounds', targetRounds: 5, targetPoints: 100 },
    roundResults: [],
    matchOver: false,
    winner: null,
  }
  registerRoundResult(room, [-4, 10])
  assert.deepEqual(room.roundResults[0].totals, [-4, 10])
  registerRoundResult(room, [2, -3])
  assert.deepEqual(room.roundResults[1].totals, [-2, 7])

  // Protection contre des scores sérialisés sous forme de chaînes.
  const stringRoom = {
    config: { endMode: 'rounds', targetRounds: 5, targetPoints: 100 },
    roundResults: [],
    matchOver: false,
    winner: null,
  }
  registerRoundResult(stringRoom, ['-4', '10'])
  registerRoundResult(stringRoom, ['2', '-3'])
  assert.deepEqual(stringRoom.roundResults[1].totals, [-2, 7])
})

test('la fin par nombre de manches choisit le plus petit score cumulé', () => {
  const room = {
    config: { endMode: 'rounds', targetRounds: 2, targetPoints: 100 },
    roundResults: [],
    matchOver: false,
    winner: null,
  }
  registerRoundResult(room, [10, 20])
  assert.equal(room.matchOver, false)
  assert.deepEqual(room.roundResults[0].totals, [10, 20])
  registerRoundResult(room, [5, 15])
  assert.equal(room.matchOver, true)
  assert.equal(room.winner, 0)
  assert.deepEqual(room.roundResults[1].totals, [15, 35])
})

test('au seuil de points, le premier à atteindre la limite perd', () => {
  const room = {
    config: { endMode: 'points', targetRounds: 5, targetPoints: 30 },
    roundResults: [],
    matchOver: false,
    winner: null,
  }
  const result = registerRoundResult(room, [32, 12])
  assert.equal(result.matchOver, true)
  assert.equal(result.winner, 1)
})

test('si les deux joueurs franchissent le seuil, le plus petit total gagne (égalité possible)', () => {
  const room = {
    config: { endMode: 'points', targetRounds: 5, targetPoints: 30 },
    roundResults: [],
    matchOver: false,
    winner: null,
  }
  registerRoundResult(room, [40, 35])
  assert.equal(room.winner, 1)

  const tiedRoom = {
    config: { endMode: 'points', targetRounds: 5, targetPoints: 30 },
    roundResults: [],
    matchOver: false,
    winner: null,
  }
  registerRoundResult(tiedRoom, [30, 30])
  assert.equal(tiedRoom.matchOver, true)
  assert.equal(tiedRoom.winner, null)
})
