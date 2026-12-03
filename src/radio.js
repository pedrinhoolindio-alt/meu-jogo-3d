// src/radio.js
// Fila de mensagens de rádio. Mensagens urgentes (prioridade maior) interrompem as outras.
import { net } from './net'
import { ui } from './store'
import { LINES, pick } from './characters'
import { sfx } from './audio'
import { game } from './gameState'

let queue = []
let current = null
let timer = null
const lastSaid = {}

export function say(who, text, { priority = 1, key, cooldown = 0 } = {}) {
  const now = performance.now()
  if (key && cooldown && lastSaid[key] && now - lastSaid[key] < cooldown * 1000) return
  if (key) lastSaid[key] = now
  // Online (líder): a fala também vai para os convidados
  if (net.inGame && net.isHost) net.outEvents.push(['r', who, text, priority])
  // O Imperador não fala pelo rádio: as frases dele aparecem na própria nave (ou no rosto gigante)
  if (who === 'eduardo' && game.villainQueue) {
    const q = game.villainQueue
    if (!q.includes(text)) {
      if (priority >= 3) q.unshift(text) // falas importantes (poderes, chefes) passam na frente
      else q.push(text)
      if (q.length > 2) q.length = 2
    }
    return
  }
  const msg = {
    id: now + Math.random(),
    who,
    text,
    priority,
    duration: Math.min(7, 2.4 + text.length * 0.045), // segundos na tela
  }
  if (!current) return show(msg)
  if (priority > current.priority) return show(msg)
  queue.push(msg)
  queue.sort((a, b) => b.priority - a.priority)
  if (queue.length > 4) queue.length = 4
}

// Fala uma linha de uma categoria do LINES (aleatória ou pelo índice)
export function sayLine(category, opts = {}, index) {
  const list = LINES[category]
  if (!list) return
  const line = index != null ? list[Math.min(index, list.length - 1)] : pick(list)
  say(line.who, line.text, { key: category, ...opts })
}

function show(msg) {
  clearTimeout(timer)
  current = msg
  ui.set({ radio: msg })
  sfx.radio()
  timer = setTimeout(next, msg.duration * 1000)
}

function next() {
  current = null
  const m = queue.shift()
  if (m) show(m)
  else ui.set({ radio: null })
}

export function clearRadio() {
  queue = []
  current = null
  clearTimeout(timer)
  ui.set({ radio: null })
}

// Gancho de depuração (só existe quando o build é feito com VITE_DEBUG=1)
if (import.meta.env.VITE_DEBUG && typeof window !== 'undefined') window.__say = say
