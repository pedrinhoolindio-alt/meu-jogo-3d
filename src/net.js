// src/net.js
// MULTIPLAYER ONLINE (cooperativo), sem servidor próprio:
//  - Os navegadores se encontram por uma "sala" (código de 5 letras) usando a biblioteca Trystero,
//    que usa redes públicas (Nostr) só para apresentar um ao outro; depois a conversa é direta (WebRTC),
//    criptografada, navegador ↔ navegador.
//  - Quem cria a sala é o LÍDER (host): o jogo "de verdade" (inimigos, naves-mãe, chefes, prazo, rádio)
//    roda no navegador dele e é transmitido aos outros ~15 vezes por segundo.
//  - Cada jogador pilota a própria nave no próprio navegador e manda a posição dela ~20 vezes por segundo.
//  - Tiro de um jogador que acerta um inimigo vira um aviso "acertei o alvo X" para o líder aplicar o dano.
// Para testes locais (mesmo navegador, várias abas): ?nettest=1 usa BroadcastChannel em vez da internet.
import * as THREE from 'three'
import { ui } from './store'

const APP_ID = 'esquadrao-fenix-v1'
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

// Pilotos que podem ser escolhidos e a nave de cada um (chave da tabela SHIPS em assets.js)
export const PILOTS = ['pedro', 'janiele', 'jonas', 'roberta', 'ivone', 'alan']
export const PILOT_SHIP = { pedro: 'player', jonas: 'wing3', ivone: 'wing3', janiele: 'janiele', roberta: 'janiele', alan: 'janiele' }

export const net = {
  online: false, // dentro de uma sala
  isHost: false,
  mirror: false, // true = este navegador só espelha o mundo do líder (convidado em partida)
  inGame: false,
  code: '',
  selfId: '',
  hostId: '',
  me: { char: null, name: '' },
  // Jogadores da sala (inclui o próprio): id → { id, char, name, kills, host }
  players: {},
  // Naves dos outros jogadores: id → { off: Vector2, quat: Quaternion, bank, boost, dead, t }
  ships: {},
  // Último retrato do mundo recebido do líder
  world: null,
  worldT: 0,
  hud: { bn: '', bh: 0 },
  kills: {},
  status: '', // texto de estado da conexão (lobby)
  // fila de eventos que o líder manda junto com o próximo retrato do mundo
  outEvents: [],
  outShots: [],
  credit: null,
}

// Faixas de anúncio do líder ("CHEFE DA FASE", "ENTRADA NA ATMOSFERA"...) vão junto no retrato
ui.onBanner = (b) => {
  if (net.inGame && net.isHost && b) net.outEvents.push(['b', { title: b.title, sub: b.sub, alert: b.alert }])
}

let room = null
let actions = {}
const handlers = {}
export const _handlers = handlers

export function onNet(type, cb) {
  ;(handlers[type] = handlers[type] || []).push(cb)
}
function emit(type, data, from) {
  for (const cb of handlers[type] || []) cb(data, from)
}

function randomCode() {
  let s = ''
  for (let i = 0; i < 5; i++) s += LETTERS[Math.floor(Math.random() * LETTERS.length)]
  return s
}

// ---------------------------------------------------------------------------
// Transporte: Trystero (internet) ou BroadcastChannel (teste local)
// ---------------------------------------------------------------------------
const TYPES = ['hi', 'lobby', 'pick', 'start', 'ship', 'world', 'hit', 'tok', 'flow', 'bye']

async function openTransport(code) {
  const test = new URLSearchParams(location.search).has('nettest')
  if (test) {
    const id = Math.random().toString(36).slice(2, 10)
    const bc = new BroadcastChannel('fenix-' + code)
    const joins = []
    const leaves = []
    const recv = {}
    bc.onmessage = (ev) => {
      const { from, to, type, data } = ev.data
      if (from === id || (to && to !== id)) return
      if (type === '__join') {
        joins.forEach((cb) => cb(from))
        bc.postMessage({ from: id, to: from, type: '__here' })
        return
      }
      if (type === '__here') return joins.forEach((cb) => cb(from))
      if (type === '__leave') return leaves.forEach((cb) => cb(from))
      ;(recv[type] || []).forEach((cb) => cb(data, from))
    }
    setTimeout(() => bc.postMessage({ from: id, type: '__join' }), 50)
    window.addEventListener('beforeunload', () => bc.postMessage({ from: id, type: '__leave' }))
    return {
      selfId: id,
      onPeerJoin: (cb) => joins.push(cb),
      onPeerLeave: (cb) => leaves.push(cb),
      makeAction: (type) => [
        (data, to) => bc.postMessage({ from: id, to: Array.isArray(to) ? to[0] : to, type, data }),
        (cb) => ((recv[type] = recv[type] || []).push(cb)),
      ],
      leave: () => {
        bc.postMessage({ from: id, type: '__leave' })
        bc.close()
      },
    }
  }
  const { joinRoom, selfId } = await import('trystero/nostr')
  const r = joinRoom(
    {
      appId: APP_ID,
      // servidores STUN públicos (descobrem o caminho entre as redes); se a rede bloquear, usa o TURN gratuito
      rtcConfig: {
        iceServers: [
          { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:global.stun.twilio.com:3478'] },
          { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
        ],
      },
    },
    code
  )
  return { selfId, onPeerJoin: r.onPeerJoin, onPeerLeave: r.onPeerLeave, makeAction: r.makeAction, leave: r.leave }
}

export function send(type, data, to) {
  const a = actions[type]
  if (a) a[0](data, to || null)
}

function lobbyState() {
  return { players: net.players, hostId: net.hostId, code: net.code }
}
function publishLobby() {
  ui.set({ netLobby: { ...lobbyState(), at: Date.now() } })
}

// ---------------------------------------------------------------------------
// Entrar / criar / sair
// ---------------------------------------------------------------------------
export async function openRoom({ create, code }) {
  await leaveRoom()
  net.code = (code || randomCode()).toUpperCase()
  net.isHost = !!create
  net.status = create ? 'Sala criada. Mande o link para os amigos!' : 'Procurando o líder da sala…'
  room = await openTransport(net.code)
  net.selfId = room.selfId
  net.online = true
  net.players = {}
  net.ships = {}
  net.kills = {}
  net.hostId = create ? net.selfId : ''
  net.players[net.selfId] = { id: net.selfId, char: null, name: '', kills: 0, host: !!create }
  actions = {}
  for (const t of TYPES) {
    actions[t] = room.makeAction(t)
    actions[t][1]((data, from) => receive(t, data, from))
  }
  room.onPeerJoin((id) => {
    // Apresentação: quem sou eu (o líder também manda o estado da sala)
    send('hi', { char: net.me.char, host: net.isHost }, id)
    if (net.isHost) send('lobby', lobbyState(), id)
  })
  room.onPeerLeave((id) => {
    delete net.ships[id]
    if (net.players[id]) {
      const was = net.players[id]
      delete net.players[id]
      if (net.isHost) send('lobby', lobbyState())
      if (id === net.hostId && !net.isHost) {
        net.status = 'O líder saiu da sala.'
        emit('hostLeft')
      }
      emit('left', was)
    }
    publishLobby()
  })
  publishLobby()
  // URL com o código (para compartilhar e para reabrir)
  try {
    const u = new URL(location.href)
    u.searchParams.set('sala', net.code)
    history.replaceState(null, '', u)
  } catch {
    /* ignora */
  }
  return net.code
}

export async function leaveRoom() {
  if (room) {
    try {
      send('bye', {})
      room.leave()
    } catch {
      /* ignora */
    }
  }
  room = null
  Object.assign(net, { online: false, isHost: false, mirror: false, inGame: false, code: '', hostId: '', players: {}, ships: {}, world: null, status: '' })
  try {
    const u = new URL(location.href)
    u.searchParams.delete('sala')
    history.replaceState(null, '', u)
  } catch {
    /* ignora */
  }
  ui.set({ netLobby: null })
}

export function shareLink() {
  const u = new URL(location.origin + location.pathname)
  u.searchParams.set('sala', net.code)
  if (new URLSearchParams(location.search).has('nettest')) u.searchParams.set('nettest', '1')
  return u.toString()
}

// Escolha de piloto: o líder decide (evita dois jogadores com o mesmo piloto)
export function pickPilot(char) {
  net.me.char = char
  try {
    localStorage.setItem('fenix-pilot', char)
  } catch {
    /* ignora */
  }
  if (net.isHost) applyPick(net.selfId, char)
  else send('pick', { char }, net.hostId || undefined)
  publishLobby()
}
function applyPick(id, char) {
  if (!net.players[id]) net.players[id] = { id, char: null, name: '', kills: 0 }
  const taken = Object.values(net.players).some((p) => p.id !== id && p.char === char)
  if (!taken) net.players[id].char = char
  send('lobby', lobbyState())
  publishLobby()
}

// ---------------------------------------------------------------------------
// Recebimento
// ---------------------------------------------------------------------------
function receive(type, data, from) {
  switch (type) {
    case 'hi':
      if (!net.players[from]) net.players[from] = { id: from, char: null, name: '', kills: 0 }
      if (data.host) {
        net.hostId = from
        net.status = 'Conectado à sala! Escolha o seu piloto.'
      }
      if (net.isHost && data.char) applyPick(from, data.char)
      publishLobby()
      break
    case 'lobby':
      if (net.isHost) break
      net.hostId = data.hostId
      net.players = data.players
      if (!net.players[net.selfId]) net.players[net.selfId] = { id: net.selfId, char: null, name: '', kills: 0 }
      net.status = 'Conectado à sala! Escolha o seu piloto.'
      // Se o piloto que eu queria já foi pego, fico sem piloto até escolher outro
      net.me.char = net.players[net.selfId].char || null
      publishLobby()
      break
    case 'pick':
      if (net.isHost) applyPick(from, data.char)
      break
    case 'ship':
      receiveShip(data, from)
      break
    case 'world':
      if (!net.isHost) {
        net.world = data
        net.worldT = performance.now() / 1000
        emit('world', data)
      }
      break
    case 'bye':
      break
    default:
      emit(type, data, from)
  }
}

const _q = new THREE.Quaternion()
function receiveShip(d, from) {
  let s = net.ships[from]
  if (!s) s = net.ships[from] = { off: new THREE.Vector2(), offT: new THREE.Vector2(), quat: new THREE.Quaternion(), quatT: new THREE.Quaternion(), bank: 0, boost: false, dead: false, t: 0, char: null }
  s.offT.set(d.o[0], d.o[1])
  s.quatT.set(d.q[0], d.q[1], d.q[2], d.q[3])
  s.bank = d.b
  s.boost = d.bo
  s.dead = d.dd
  s.shield = d.sh
  s.char = d.c
  s.t = performance.now()
  if (d.sh2) emit('shots', d.sh2, from)
  _q.identity()
}

// Lista de quem está jogando (para o ranking)
export function ranking() {
  return Object.values(net.players)
    .filter((p) => p.char)
    .map((p) => ({ ...p, kills: net.kills[p.id] || 0 }))
    .sort((a, b) => b.kills - a.kills)
}

export function isMe(id) {
  return id === net.selfId
}

if (import.meta.env.VITE_DEBUG && typeof window !== 'undefined') window.__net = net

// ---------------------------------------------------------------------------
// Registro de objetos 3D espelhados (chefes, Imperador, nave do vilão):
// o líder manda posição/rotação/escala/visibilidade; os convidados copiam.
//  full = false → só a visibilidade (peças presas ao casco, como torres e escudo)
//  extra = { get(), set(v) } → um valor a mais (ex.: o modelo do chefe)
// ---------------------------------------------------------------------------
export const REG = new Map()
export function netReg(key, obj, opts = {}) {
  if (obj) REG.set(key, { obj, full: opts.full !== false, extra: opts.extra || null })
  else REG.delete(key)
}
