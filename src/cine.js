// src/cine.js
// CÂMERA CINEMATOGRÁFICA DOS CHEFES
// Quando um chefe chega (ou é destruído), a câmera sai da sua nave e faz "tomadas de cinema":
// faixas pretas de filme, cortes secos entre ângulos, zoom de teleobjetiva, a câmera girando em volta
// do chefe e o nome dele na tela. Depois volta suavemente para a sua nave.
// Durante a cena você não leva dano. Enter (ou o botão PULAR) encerra a cena.
//
// Tomadas (posição da câmera = alvo + deslocamento; S = tamanho do chefe):
//  ENTRADA (≈6,4 s)
//   1) Sobre o ombro: atrás e à direita da SUA nave, olhando o chefe lá longe com zoom
//      (fov = 2·atan(meia-altura / distância) → o chefe preenche a tela mesmo longe)
//   2) Órbita: a câmera gira ~110° em volta do chefe (ângulo a: x = sen(a)·R, z = cos(a)·R)
//   3) Herói de baixo para cima: câmera abaixo e à frente, olhando para cima (o chefe parece gigante)
//  DERROTA (≈3,6 s): órbita lenta e afastada enquanto o chefe explode em câmera lenta
import * as THREE from 'three'
import { game } from './gameState'

const { lerp, clamp, smoothstep } = THREE.MathUtils

export const cine = {
  active: false,
  kind: 'intro', // 'intro' | 'outro'
  t: 0,
  dur: 6.4,
  target: null, // Vector3 (posição viva do chefe)
  size: 20,
  title: '',
  sub: '',
  color: '#ff3a2a',
  shot: -1,
  seed: 1,
}

const off = new THREE.Vector3()
const look = new THREE.Vector3()
const camPos = new THREE.Vector3()

/**
 * Começa uma cena.
 * @param {{kind:'intro'|'outro', target:THREE.Vector3, size?:number, title?:string, sub?:string, color?:string, dur?:number}} o
 */
export function playCine(o) {
  if (game.cineOff) return // (opção para desligar, ex.: testes)
  Object.assign(cine, {
    active: true,
    kind: o.kind || 'intro',
    t: 0,
    dur: o.dur || (o.kind === 'outro' ? 3.6 : 6.4),
    target: o.target,
    size: o.size || 20,
    title: o.title || '',
    sub: o.sub || '',
    color: o.color || '#ff3a2a',
    shot: -1,
    seed: Math.random() < 0.5 ? -1 : 1, // lado da órbita (varia a cada chefe)
  })
  game.cineActive = true
  overlay().show(cine)
}

export function stopCine() {
  if (!cine.active) return
  cine.active = false
  game.cineActive = false
  overlay().hide()
}

// fov que enquadra um objeto de tamanho S a uma distância d (com folga k)
function fovFor(S, d, k = 1) {
  return clamp(THREE.MathUtils.radToDeg(2 * Math.atan((S * k) / Math.max(d, 1))), 10, 60)
}

/**
 * Atualiza a câmera da cena. Devolve true enquanto a cena está ativa (o Player não mexe na câmera).
 * raw = tempo real do quadro (a cena não desacelera com a câmera lenta do jogo)
 */
export function updateCine(cam, raw, shipPos) {
  if (!cine.active) return false
  if (game.phase === 'playing') cine.t += raw
  const t = cine.t
  if (t >= cine.dur || !cine.target) {
    stopCine()
    return false
  }
  const S = cine.size
  const T = cine.target
  const sd = cine.seed
  let fov = 45
  let shot = 0

  if (cine.kind === 'intro') {
    if (t < 1.6) {
      // 1) Sobre o ombro da sua nave, com zoom no chefe chegando lá no fundo
      shot = 0
      const k = t / 1.6
      camPos.copy(shipPos).add(off.set(sd * (2.6 - k * 0.6), 1.1 + k * 0.3, 5.5 - k * 1.5))
      look.copy(T)
      fov = fovFor(S, camPos.distanceTo(T), 1.1)
    } else if (t < 4.2) {
      // 2) Órbita em volta do chefe (a varia de −55° a +55°, do lado sorteado)
      shot = 1
      const k = smoothstep(t, 1.6, 4.2)
      const a = sd * lerp(-0.95, 0.95, k)
      const R = S * 2.4
      camPos.copy(T).add(off.set(Math.sin(a) * R, S * (0.25 + k * 0.35), Math.cos(a) * R))
      look.copy(T)
      fov = 48
    } else {
      // 3) Herói: de baixo para cima, bem perto, com o nome do chefe na tela
      shot = 2
      const k = (t - 4.2) / (cine.dur - 4.2)
      camPos.copy(T).add(off.set(sd * S * (0.9 - k * 0.3), -S * (0.75 - k * 0.15), S * (1.7 + k * 0.5)))
      look.copy(T).add(off.set(0, S * 0.15, 0))
      fov = 42 - k * 6 // fecha o zoom devagar
    }
  } else {
    // DERROTA: órbita lenta e afastada (a câmera lenta do jogo deixa as explosões dramáticas)
    shot = 0
    const k = t / cine.dur
    const a = sd * (0.5 + k * 0.9)
    const R = S * (2.8 + k * 0.8)
    camPos.copy(T).add(off.set(Math.sin(a) * R, S * (0.5 + k * 0.4), Math.cos(a) * R))
    look.copy(T)
    fov = 46
  }

  // Na cidade: a câmera nunca entra no chão nem nos prédios mais altos
  if (game.stage === 'surface') camPos.y = Math.max(camPos.y, (game.ground || 0) + 60)

  // Tremor leve de câmera na mão
  const sh = 0.04 * S * 0.05 + game.shake * game.shake * 0.4
  const n = performance.now() * 0.001
  camPos.x += Math.sin(n * 7.1) * sh
  camPos.y += Math.sin(n * 5.3 + 1) * sh

  cam.position.copy(camPos)
  cam.up.set(0, 1, 0)
  cam.lookAt(look)
  if (Math.abs(cam.fov - fov) > 0.01) {
    cam.fov = shot !== cine.shot ? fov : lerp(cam.fov, fov, 0.2) // corte seco na troca de tomada
    cam.updateProjectionMatrix()
  }
  if (shot !== cine.shot) {
    cine.shot = shot
    overlay().cut(cine) // mostra o nome na última tomada
  }
  return true
}

// ---------------------------------------------------------------------------
// Faixas de cinema, nome do chefe e botão PULAR (DOM por cima do jogo)
// ---------------------------------------------------------------------------
let _ov = null
function overlay() {
  if (_ov) return _ov
  if (typeof document === 'undefined') return { show() {}, hide() {}, cut() {} }
  const root = document.createElement('div')
  root.className = 'cine'
  root.innerHTML =
    '<div class="cine-bar top"></div><div class="cine-bar bottom"></div>' +
    '<div class="cine-card"><div class="cine-kicker"></div><div class="cine-title"></div><div class="cine-sub"></div></div>' +
    '<button type="button" class="cine-skip">PULAR ▸</button>'
  document.body.appendChild(root)
  const skip = root.querySelector('.cine-skip')
  skip.addEventListener('click', (e) => {
    e.stopPropagation()
    stopCine()
  })
  skip.addEventListener('pointerdown', (e) => e.stopPropagation())
  window.addEventListener('keydown', (e) => {
    if (cine.active && (e.code === 'Enter' || e.code === 'NumpadEnter')) stopCine()
  })
  const card = root.querySelector('.cine-card')
  _ov = {
    show(c) {
      root.style.setProperty('--c', c.color)
      root.querySelector('.cine-kicker').textContent = c.kind === 'outro' ? 'DERROTADO' : '⚠ CHEFE À FRENTE'
      root.querySelector('.cine-title').textContent = c.title
      root.querySelector('.cine-sub').textContent = c.sub
      card.classList.remove('on')
      root.classList.add('on')
      document.body.classList.add('cine-on')
    },
    hide() {
      root.classList.remove('on')
      card.classList.remove('on')
      document.body.classList.remove('cine-on')
    },
    cut(c) {
      // nome entra na última tomada da entrada (ou logo no começo da derrota)
      const last = c.kind === 'outro' ? 0 : 2
      card.classList.toggle('on', c.shot === last)
    },
  }
  return _ov
}
