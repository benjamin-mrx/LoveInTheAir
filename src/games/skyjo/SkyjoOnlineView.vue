<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { io, type Socket } from 'socket.io-client'
import SkyjoOnlineGame from './SkyjoOnlineGame.vue'

type OnlineAction = 'create' | 'join'

interface RoomState {
  code: string
  status: 'waiting' | 'ready' | 'playing'
  players: { name: string }[]
}

interface ServerResponse {
  ok: boolean
  code?: string
  error?: string
}

const playerName = ref('')
const roomCode = ref('')
const activeAction = ref<OnlineAction>('create')
const notification = ref('')
const roomState = ref<RoomState | null>(null)
const busy = ref(false)

let socket: Socket | null = null

const normalizedCode = computed(() => roomCode.value.trim().toUpperCase().replace(/\s+/g, ''))

const isInRoom = computed(() => roomState.value !== null)
const isRoomReady = computed(
  () => roomState.value?.status === 'ready' || roomState.value?.status === 'playing',
)

function chooseAction(action: OnlineAction) {
  if (isInRoom.value || busy.value) return

  activeAction.value = action
  notification.value = ''
}

function connectToServer(): Promise<Socket> {
  if (socket?.connected) {
    return Promise.resolve(socket)
  }

  if (socket) {
    socket.disconnect()
    socket = null
  }

  const serverUrl = import.meta.env.VITE_SKYJO_SERVER_URL

  if (!serverUrl) {
    return Promise.reject(new Error('VITE_SKYJO_SERVER_URL est absent du fichier .env.'))
  }

  return new Promise((resolve, reject) => {
    const connection = io(serverUrl, {
      autoConnect: false,
      reconnection: false,
      timeout: 8000,
    })

    socket = connection

    connection.on('room:state', (state: RoomState) => {
      roomState.value = state
      notification.value = ''
    })

    connection.on('room:message', (message: string) => {
      notification.value = message
    })

    connection.once('connect', () => {
      resolve(connection)
    })

    connection.once('connect_error', () => {
      connection.disconnect()

      if (socket === connection) {
        socket = null
      }

      reject(new Error('Connexion impossible. Vérifie que le serveur fonctionne sur le port 3000.'))
    })

    connection.connect()
  })
}

function emitRoomAction(
  connection: Socket,
  event: 'room:create' | 'room:join',
  payload: { name: string; code?: string },
): Promise<ServerResponse> {
  return new Promise((resolve, reject) => {
    connection
      .timeout(8000)
      .emit(event, payload, (error: Error | null, response: ServerResponse) => {
        if (error) {
          reject(new Error('Le serveur ne répond pas. Réessaie.'))
          return
        }

        resolve(response)
      })
  })
}

async function submitRoomAction() {
  notification.value = ''

  const name = playerName.value.trim()

  if (!name) {
    notification.value = 'Choisis d’abord un pseudo.'
    return
  }

  if (activeAction.value === 'join' && normalizedCode.value.length < 4) {
    notification.value = 'Saisis un code de salle valide.'
    return
  }

  busy.value = true

  try {
    const connection = await connectToServer()

    const response = await emitRoomAction(
      connection,
      activeAction.value === 'create' ? 'room:create' : 'room:join',
      {
        name,
        ...(activeAction.value === 'join' ? { code: normalizedCode.value } : {}),
      },
    )

    if (!response.ok) {
      notification.value = response.error || 'Une erreur est survenue.'
      return
    }

    if (response.code) {
      roomCode.value = response.code
    }
  } catch (error) {
    notification.value =
      error instanceof Error ? error.message : 'Impossible de contacter le serveur.'
  } finally {
    busy.value = false
  }
}

async function copyRoomCode() {
  if (!roomState.value?.code) return

  try {
    await navigator.clipboard.writeText(roomState.value.code)
    notification.value = 'Code copié ! Envoie-le à ton/ta copain/copine ♡'
  } catch {
    notification.value = `Ton code : ${roomState.value.code}`
  }
}

function leaveRoom() {
  socket?.emit('room:leave')
  socket?.disconnect()
  socket = null

  roomState.value = null
  roomCode.value = ''
  notification.value = 'Tu as quitté la salle.'
}

onBeforeUnmount(() => {
  socket?.disconnect()
  socket = null
})
</script>

<template>
  <main
    class="online-page"
    :class="{ 'has-room': isInRoom, 'game-active': roomState?.status === 'playing' }"
  >
    <section class="online-panel" :class="{ 'panel-playing': roomState?.status === 'playing' }">
      <RouterLink to="/games/skyjo" class="back-link">← Choix du mode</RouterLink>

      <header class="page-header">
        <p class="eyebrow">SKYJO · MULTIJOUEUR</p>
        <h1>Jouer en ligne</h1>
        <p class="intro">Crée une salle privée ou rejoins celle de ta moitié avec un code.</p>
      </header>

      <label class="field">
        <span>Ton pseudo</span>
        <input
          v-model="playerName"
          type="text"
          maxlength="24"
          autocomplete="nickname"
          placeholder="Ex. Alex"
          @keydown.enter="submitRoomAction"
        />
      </label>

      <div class="action-tabs" role="group" aria-label="Action de salle">
        <button
          type="button"
          class="tab-button"
          :class="{ selected: activeAction === 'create' }"
          :aria-pressed="activeAction === 'create'"
          @click="chooseAction('create')"
        >
          <span aria-hidden="true">＋</span> Créer une salle
        </button>
        <button
          type="button"
          class="tab-button"
          :class="{ selected: activeAction === 'join' }"
          :aria-pressed="activeAction === 'join'"
          @click="chooseAction('join')"
        >
          <span aria-hidden="true">↗</span> Rejoindre
        </button>
      </div>

      <form v-if="!isInRoom" class="room-form" @submit.prevent="submitRoomAction">
        <template v-if="activeAction === 'create'">
          <div class="info-card">
            <span class="info-icon" aria-hidden="true">🔐</span>
            <div>
              <h2>Ta salle privée</h2>
              <p>
                Un code sera généré pour inviter une seule personne. Vous jouerez chacun depuis
                votre appareil.
              </p>
            </div>
          </div>
          <button class="primary-button" type="submit" :disabled="busy">
            {{ busy ? 'Connexion au serveur…' : 'Créer une salle' }}
          </button>
        </template>

        <template v-else>
          <label class="field">
            <span>Code de la salle</span>
            <input
              v-model="roomCode"
              type="text"
              maxlength="12"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="Ex. SKY-7K2P"
              @input="roomCode = roomCode.toUpperCase()"
            />
          </label>
          <button class="primary-button" type="submit" :disabled="busy">
            {{ busy ? 'Connexion au serveur…' : 'Rejoindre la salle →' }}
          </button>
        </template>

        <p v-if="notification" class="notice" role="status">
          {{ notification }}
        </p>
      </form>

      <section
        v-if="isInRoom && roomState"
        class="room-waiting"
        :class="{ 'room-playing': roomState.status === 'playing' }"
      >
        <div v-if="roomState.status !== 'playing'" class="room-lobby-details">
          <p class="eyebrow">SKYJO · SALLE PRIVÉE</p>

          <h2 v-if="!isRoomReady">En attente d’un joueur…</h2>
          <h2 v-else>La salle est complète !</h2>

          <p class="room-description">
            {{
              isRoomReady
                ? 'Vous êtes tous les deux connectés !'
                : 'Envoie ce code à ton partenaire.'
            }}
          </p>

          <div class="room-code-box">
            <span class="room-code-label">CODE DE LA SALLE : </span>
            <strong class="room-code">{{ roomState.code }}</strong>

            <button type="button" class="primary-button" @click="copyRoomCode">
              Copier le code
            </button>
          </div>

          <div class="room-players">
            <h3>Joueurs connectés ({{ roomState.players.length }}/2)</h3>

            <div
              v-for="(player, index) in roomState.players"
              :key="`${index}-${player.name}`"
              class="room-player"
            >
              <span class="player-dot"></span>
              <span>{{ player.name }}</span>
              <span class="player-connected">Connecté</span>
            </div>

            <div v-if="!isRoomReady" class="room-player waiting-player">
              <span class="player-dot waiting-dot"></span>
              <span>En attente de l’autre joueur…</span>
            </div>
          </div>
        </div>

        <SkyjoOnlineGame
          v-if="isRoomReady && roomState"
          :socket="socket"
          :room-state="roomState"
          @notify="notification = $event"
        />

        <p v-if="notification && roomState.status !== 'playing'" class="notice" role="status">
          {{ notification }}
        </p>

        <button
          v-if="roomState.status !== 'playing'"
          type="button"
          class="leave-button"
          @click="leaveRoom"
        >
          Quitter la salle
        </button>
      </section>

      <p v-if="roomState?.status !== 'playing'" class="privacy-note">
        <span aria-hidden="true"></span> Création d'une partie privée (1v1).
      </p>
    </section>
  </main>
</template>

<style scoped>
.online-page {
  min-height: 75vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 36px 18px 64px;
}

.online-panel {
  width: min(1000px, 100%);
  margin: auto;
  padding: clamp(22px, 5vw, 36px);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 24px;
  box-shadow: 0 12px 36px var(--glow);
  box-sizing: border-box;
}

.back-link {
  display: inline-block;
  margin-bottom: 28px;
  color: var(--text-muted);
  font-size: 14px;
  text-decoration: none;
}

.back-link:hover {
  color: var(--accent);
}

.page-header {
  margin-bottom: 28px;
  text-align: center;
}
.eyebrow {
  color: var(--accent);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.2em;
}
.page-header h1 {
  margin: 10px 0;
  font-size: clamp(27px, 6vw, 36px);
}
.page-header h1 span {
  color: var(--accent-pink, var(--accent));
}
.intro {
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.7;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;
}
.field > span {
  color: var(--text);
  font-size: 13px;
  font-weight: 750;
}
.field input {
  width: 100%;
  min-height: 46px;
  padding: 12px 14px;
  box-sizing: border-box;
  color: var(--text);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 12px;
  font: inherit;
  outline: none;
}
.field input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--glow);
}

.action-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 22px 0 18px;
}
.tab-button {
  min-height: 44px;
  padding: 10px;
  color: var(--text-muted);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 12px;
  font: inherit;
  font-size: 13px;
  font-weight: 750;
  cursor: pointer;
}
.tab-button.selected {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--surface);
}

.room-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.info-card {
  display: flex;
  align-items: flex-start;
  gap: 13px;
  padding: 16px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 14px;
}
.info-icon {
  font-size: 24px;
}
.info-card h2 {
  margin: 0 0 6px;
  font-size: 15px;
}
.info-card p {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.6;
}
.primary-button {
  width: 100%;
  min-height: 48px;
  padding: 12px 18px;
  color: white;
  background: var(--accent);
  border: 1px solid transparent;
  border-radius: 12px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
  transition:
    transform 160ms ease,
    opacity 160ms ease;
}
.primary-button:hover {
  transform: translateY(-1px);
}
.notice {
  margin: 0;
  padding: 12px 14px;
  color: var(--text);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.6;
}
.privacy-note {
  margin: 24px 0 0;
  color: var(--text-muted);
  font-size: 12px;
  text-align: center;
}
.privacy-note span {
  color: var(--accent-pink, var(--accent));
}

@media (max-width: 420px) {
  .online-panel {
    padding: 22px 18px;
  }
  .action-tabs {
    grid-template-columns: 1fr;
  }
}

/* Affichage de la salle d'attente */
.online-page.has-room {
  align-items: flex-start;
  min-height: 0;
  padding-top: 36px;
}

.room-waiting {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 28px;
  padding-top: 24px;
  border-top: 1px solid var(--border);
}

.room-waiting > .eyebrow {
  margin: 0;
}

.room-waiting h2 {
  margin: 0;
  font-size: clamp(20px, 5vw, 26px);
  text-align: center;
}

.room-description {
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.6;
  text-align: center;
}

.room-code-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 22px 16px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 16px;
}

.room-code-label {
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.room-code {
  color: var(--accent);
  font-size: clamp(24px, 6vw, 32px);
  font-weight: 900;
  letter-spacing: 0.08em;
  overflow-wrap: anywhere;
}

.room-players {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.room-players h3 {
  margin: 0 0 4px;
  font-size: 15px;
}

.room-player {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  color: var(--text);
  background: var(--surface-soft);
  border: 1px solid var(--border);
  border-radius: 12px;
  font-size: 14px;
}

.player-dot {
  flex: 0 0 9px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #35bd78;
}

.player-connected {
  margin-left: auto;
  color: #35bd78;
  font-size: 12px;
  white-space: nowrap;
}

.waiting-dot {
  background: var(--text-muted);
  opacity: 0.5;
}

.waiting-player {
  color: var(--text-muted);
}

.room-waiting .notice {
  margin-top: 0;
}

.leave-button {
  width: 100%;
  min-height: 46px;
  padding: 12px 18px;
  color: var(--text-muted);
  background: transparent;
  border: 1px solid var(--border);
  border-radius: 12px;
  font: inherit;
  font-size: 14px;
  font-weight: 750;
  cursor: pointer;
  transition:
    color 160ms ease,
    background 160ms ease,
    border-color 160ms ease;
}

.leave-button:hover {
  color: #e05260;
  background: rgb(224 82 96 / 8%);
  border-color: #e05260;
}

.leave-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

/* Once the match starts, let the Skyjo board occupy the page without the room-creation UI. */
.room-waiting.room-playing {
  width: min(1200px, 100%);
  max-width: none;
  margin: 0 auto;
  padding: 0;
  background: transparent;
  border: 0;
  box-shadow: none;
}

.room-playing .room-lobby-details {
  display: none;
}

.online-page.game-active {
  min-height: 100vh;
  width: 100%;
  align-items: stretch;
  justify-content: stretch;
  padding: 0;
}

.online-panel.panel-playing {
  width: 100%;
  max-width: none;
  min-height: 100vh;
  margin: 0;
  padding: 0;
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}
</style>
