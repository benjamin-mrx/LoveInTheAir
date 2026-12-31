import { createServer } from 'node:http'
import { randomInt } from 'node:crypto'
import { Server } from 'socket.io'
import { applyAction, getFinalScores, makeGame, markPlayerReady } from './skyjo-engine.js'
import { registerRoundResult, totalsForResults } from './match-rules.js'

const PORT = Number(process.env.PORT || 3000)
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

const httpServer = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ status: 'ok', rooms: rooms.size }))
    return
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('Not found')
})

const io = new Server(httpServer, {
  cors: { origin: CLIENT_ORIGIN, methods: ['GET', 'POST'] },
})
const rooms = new Map()
const socketRooms = new Map()
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const defaultConfig = () => ({ endMode: 'rounds', targetRounds: 5, targetPoints: 100 })

function generateRoomCode() {
  let code
  do {
    let suffix = ''
    for (let i = 0; i < 6; i++) suffix += CODE_CHARS[randomInt(CODE_CHARS.length)]
    code = `SKY-${suffix}`
  } while (rooms.has(code))
  return code
}

function cleanName(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 24) : ''
}

function cleanCode(value) {
  return typeof value === 'string' ? value.trim().toUpperCase().replace(/\s+/g, '') : ''
}

function totalsFor(room) {
  return totalsForResults(room.roundResults)
}

function publicCard(card, revealAll) {
  if (card === null) return null
  return {
    // Une carte cachée ne révèle jamais sa valeur à l'autre client via le réseau.
    value: revealAll || card.revealed ? card.value : null,
    revealed: card.revealed,
  }
}

function publicGame(room, socketId) {
  if (!room.game) return null
  const viewer = room.players.findIndex((player) => player.socketId === socketId)
  if (viewer < 0) return null
  const game = room.game
  const isFinished = game.phase === 'finished'
  const totals = totalsFor(room)

  return {
    players: game.players.map((player) => ({
      name: player.name,
      cards: player.cards.map((card) => publicCard(card, isFinished)),
    })),
    currentPlayerIndex: game.currentPlayerIndex,
    phase: game.phase,
    openingMessage: game.openingMessage,
    discardTop: game.discardPile.length ? game.discardPile[game.discardPile.length - 1] : null,
    deckCount: game.deck.length,
    pendingCard: viewer === game.currentPlayerIndex ? game.pendingCard : null,
    pendingSource: viewer === game.currentPlayerIndex ? game.pendingSource : null,
    notification: game.notification,
    roundEnder: game.roundEnder,
    finalScores: isFinished ? getFinalScores(game) : null,
    myPlayerIndex: viewer,
    roundNumber: isFinished ? room.roundResults.length : room.roundResults.length + 1,
    totals,
    roundResults: room.roundResults.map((result) => ({
      round: result.round,
      scores: [...result.scores],
      totals: [...result.totals],
    })),
    config: { ...room.config },
    matchOver: room.matchOver,
    winner: room.winner,
  }
}

function sendGame(room) {
  if (!room.game) return
  for (const player of room.players) {
    io.to(player.socketId).emit('game:state', publicGame(room, player.socketId))
  }
}

function sendRoomState(code) {
  const room = rooms.get(code)
  if (!room) return
  io.to(code).emit('room:state', {
    code,
    status: room.status,
    players: room.players.map((player) => ({ name: player.name })),
    config: { ...room.config },
    matchOver: room.matchOver,
  })
  sendGame(room)
}

function emitRoomMessage(room, message) {
  io.to(room.code).emit('room:message', message)
}

function removePlayer(socket) {
  const code = socketRooms.get(socket.id)
  if (!code) return
  socketRooms.delete(socket.id)
  const room = rooms.get(code)
  if (!room) return

  room.players = room.players.filter((player) => player.socketId !== socket.id)
  socket.leave(code)
  if (room.players.length === 0) {
    rooms.delete(code)
    console.log(`Salle ${code} supprimée (vide)`)
    return
  }

  room.status = 'waiting'
  room.game = null
  room.roundResults = []
  room.matchOver = false
  room.winner = null
  sendRoomState(code)
  emitRoomMessage(room, 'Un joueur a quitté la salle. La partie a été réinitialisée.')
}

function startRound(room) {
  room.game = makeGame(room.players.map((player) => player.name))
  room.status = 'playing'
  sendRoomState(room.code)
}

function finishRound(room) {
  registerRoundResult(room, getFinalScores(room.game))
}

function getRoomForSocket(socket) {
  const code = socketRooms.get(socket.id)
  return code ? rooms.get(code) : null
}

function ack(callback, data) {
  if (typeof callback === 'function') callback(data)
}

io.on('connection', (socket) => {
  console.log(`Connexion : ${socket.id}`)

  socket.on('room:create', (payload, callback) => {
    const name = cleanName(payload?.name)
    if (!name) return ack(callback, { ok: false, error: 'Choisis un pseudo.' })
    removePlayer(socket)

    const code = generateRoomCode()
    const room = {
      code,
      players: [{ socketId: socket.id, name }],
      status: 'waiting',
      config: defaultConfig(),
      game: null,
      roundResults: [],
      matchOver: false,
      winner: null,
    }
    rooms.set(code, room)
    socketRooms.set(socket.id, code)
    socket.join(code)
    ack(callback, { ok: true, code })
    sendRoomState(code)
    console.log(`${name} a créé ${code}`)
  })

  socket.on('room:join', (payload, callback) => {
    const name = cleanName(payload?.name)
    const code = cleanCode(payload?.code)
    if (!name) return ack(callback, { ok: false, error: 'Choisis un pseudo.' })
    if (!/^SKY-[A-Z2-9]{6}$/.test(code)) {
      return ack(callback, { ok: false, error: 'Le format du code est invalide.' })
    }
    const room = rooms.get(code)
    if (!room) return ack(callback, { ok: false, error: 'Salle introuvable. Vérifie le code.' })
    if (room.players.some((player) => player.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      return ack(callback, { ok: false, error: 'Choisissez deux pseudos différents.' })
    }
    if (room.players.length >= 2 || room.status !== 'waiting') {
      return ack(callback, { ok: false, error: 'Cette salle est déjà complète ou en cours.' })
    }
    removePlayer(socket)

    room.players.push({ socketId: socket.id, name })
    room.status = 'ready'
    socketRooms.set(socket.id, code)
    socket.join(code)
    ack(callback, { ok: true, code })
    sendRoomState(code)
    emitRoomMessage(room, 'Les deux joueurs sont connectés !')
  })

  socket.on('room:config', (payload, callback) => {
    const room = getRoomForSocket(socket)
    if (!room || room.players.length !== 2 || room.game) {
      return ack(callback, { ok: false, error: 'Configuration indisponible.' })
    }

    const endMode = payload?.endMode
    const targetRounds = Number(payload?.targetRounds)
    const targetPoints = Number(payload?.targetPoints)
    if (
      !['rounds', 'points'].includes(endMode) ||
      !Number.isInteger(targetRounds) || targetRounds < 1 || targetRounds > 99 ||
      !Number.isInteger(targetPoints) || targetPoints < 1 || targetPoints > 9999
    ) {
      return ack(callback, { ok: false, error: 'Paramètres de partie invalides.' })
    }

    room.config = { endMode, targetRounds, targetPoints }
    sendRoomState(room.code)
    ack(callback, { ok: true })
  })

  socket.on('game:start', (callback) => {
    const room = getRoomForSocket(socket)
    if (!room || room.players.length !== 2 || !['ready', 'playing'].includes(room.status)) {
      return ack(callback, { ok: false, error: 'Deux joueurs doivent être présents.' })
    }
    if (room.game && room.game.phase !== 'finished' && !room.matchOver) {
      return ack(callback, { ok: false, error: 'La manche est déjà en cours.' })
    }

    if (room.matchOver) room.roundResults = []
    room.matchOver = false
    room.winner = null
    startRound(room)
    ack(callback, { ok: true })
  })

  socket.on('game:ready', (callback) => {
    const room = getRoomForSocket(socket)
    if (!room?.game) return ack(callback, { ok: false, error: 'Aucune manche à initialiser.' })
    const playerIndex = room.players.findIndex((player) => player.socketId === socket.id)
    try {
      markPlayerReady(room.game, playerIndex)
      sendGame(room)
      ack(callback, { ok: true, phase: room.game.phase })
    } catch (error) {
      ack(callback, { ok: false, error: error instanceof Error ? error.message : 'Action impossible.' })
    }
  })

  socket.on('game:action', (action, callback) => {
    const room = getRoomForSocket(socket)
    if (!room?.game || room.matchOver) {
      return ack(callback, { ok: false, error: 'Aucune partie active.' })
    }
    const playerIndex = room.players.findIndex((player) => player.socketId === socket.id)
    const previousPhase = room.game.phase
    try {
      applyAction(room.game, playerIndex, action)
      if (previousPhase !== 'finished' && room.game.phase === 'finished') finishRound(room)
      sendGame(room)
      ack(callback, { ok: true })
    } catch (error) {
      ack(callback, {
        ok: false,
        error: error instanceof Error ? error.message : 'Action impossible.',
      })
    }
  })

  socket.on('room:leave', () => removePlayer(socket))
  socket.on('disconnect', () => {
    removePlayer(socket)
    console.log(`Déconnexion : ${socket.id}`)
  })
})

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`Serveur Skyjo démarré sur le port ${PORT} (origine : ${CLIENT_ORIGIN.join(', ')})`)
})
