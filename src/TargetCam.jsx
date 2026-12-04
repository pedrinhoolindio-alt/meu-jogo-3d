// src/TargetCam.jsx
// VISÃO DO INIMIGO: uma janelinha no canto da tela mostra o que o piloto do caça do Caos mais próximo
// está vendo de DENTRO DA CABINE dele — a nossa esquadrilha vindo de frente, na mira dele.
// A lente dá zoom conforme a distância (de longe, aproxima como uma luneta). Tecla R liga/desliga.
//
// Como funciona: depois que a imagem principal é desenhada (prioridade 1 = pós-processamento),
// esta rotina (prioridade 2) desenha a MESMA cena de novo, com outra câmera, só dentro de um
// retângulo da tela (scissor/viewport).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from './gameState'
import { HD_TYPES } from './Enemies'
import { ENEMY_TYPES } from './gameState'

const CALLSIGNS = ['K-07', 'R-13', 'V-21', 'X-04', 'Z-66', 'M-90', 'D-12', 'S-31', 'T-48', 'B-05']
const head = new THREE.Vector3()
const eye = new THREE.Vector3()
const up = new THREE.Vector3()
const toE = new THREE.Vector3()
const q = new THREE.Quaternion()

function enemyScore(e) {
  // Só caças com piloto, ativos, à frente da esquadrilha e a até 260 unidades
  if (!e.active || !e.obj || !HD_TYPES[e.type]) return Infinity
  toE.subVectors(e.pos, game.shipPos)
  if (toE.z > 5) return Infinity // já passou para trás
  const d = toE.length()
  return d > 260 ? Infinity : d
}

export default function TargetCam() {
  const cam = useMemo(() => new THREE.PerspectiveCamera(34, 1.6, 0.05, 4000), [])
  const st = useRef({ cur: null, hold: 0, label: '', box: '' })
  const dom = useRef(null)

  useEffect(() => {
    const el = document.createElement('div')
    el.className = 'pip-frame'
    // Moldura da cabine inimiga (colunas do vidro, painel e retícula de mira vermelha) desenhada em SVG por cima
    el.innerHTML =
      '<svg class="pip-cockpit" viewBox="0 0 100 62" preserveAspectRatio="none">' +
      '<path d="M0 0 L22 0 L8 62 L0 62 Z" fill="#0b0b0d"/><path d="M100 0 L78 0 L92 62 L100 62 Z" fill="#0b0b0d"/>' +
      '<path d="M0 0 L100 0 L100 5 Q50 11 0 5 Z" fill="#111114"/>' +
      '<path d="M0 62 L0 52 Q50 44 100 52 L100 62 Z" fill="#141418"/>' +
      '<rect x="40" y="54" width="20" height="5" fill="#2a0806" stroke="#ff3a2a" stroke-width="0.3"/>' +
      '<circle cx="50" cy="31" r="7" fill="none" stroke="#ff3a2a" stroke-width="0.35"/>' +
      '<path d="M50 20 V26 M50 36 V42 M39 31 H45 M55 31 H61" stroke="#ff3a2a" stroke-width="0.35"/>' +
      '</svg>' +
      '<div class="pip-label"></div><div class="pip-sub"></div><div class="pip-corner tl"></div><div class="pip-corner tr"></div><div class="pip-corner bl"></div><div class="pip-corner br"></div>'
    el.style.display = 'none'
    document.body.appendChild(el)
    dom.current = el
    const onKey = (ev) => {
      if (ev.code === 'KeyR' && !ev.repeat) game.pipOff = !game.pipOff
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      el.remove()
    }
  }, [])

  useFrame(({ gl, scene, size }, delta) => {
    const s = st.current
    const el = dom.current
    const playing = game.phase === 'playing' && game.stage !== 'entry' && !game.pipOff && !game.cineActive
    // ---- Escolhe o alvo (mantém o mesmo por pelo menos 2,5 s para a imagem não ficar pulando) ----
    s.hold -= delta
    let cur = s.cur
    if (cur && enemyScore(cur) === Infinity) cur = null
    if (playing && (!cur || s.hold <= 0)) {
      const assisted = game.assist && game.assist.ref
      let best = assisted && enemyScore(assisted) < Infinity ? assisted : null
      if (!best) {
        let bd = Infinity
        for (const e of game.enemies) {
          const d = enemyScore(e)
          if (d < bd) {
            bd = d
            best = e
          }
        }
      }
      if (best && best !== cur) {
        cur = best
        s.hold = 2.5
        cur.callsign = cur.callsign || CALLSIGNS[Math.floor(Math.random() * CALLSIGNS.length)]
      }
    }
    s.cur = playing ? cur : null
    if (!s.cur) {
      if (el && el.style.display !== 'none') el.style.display = 'none'
      return
    }
    const e = s.cur
    const g = e.obj
    const T = ENEMY_TYPES[e.type]

    // ---- Tamanho e lugar da janela (abaixo do radar; no celular, menor) ----
    const W = Math.round(Math.min(250, size.width * 0.34))
    const H = Math.round(W * 0.62)
    const x = size.width - W - 16
    const top = size.width < 700 ? 150 : 262
    const box = `${x},${top},${W},${H}`
    if (el) {
      if (el.style.display === 'none') el.style.display = 'block'
      if (s.box !== box) {
        s.box = box
        Object.assign(el.style, { left: x + 'px', top: top + 'px', width: W + 'px', height: H + 'px' })
      }
      const label = `VISÃO DO INIMIGO · ${T.name.toUpperCase()}`
      const sub = `PILOTO ${e.callsign} MIRANDO VOCÊ · ${Math.round(e.pos.distanceTo(game.shipPos))} m`
      if (s.label !== label + sub) {
        s.label = label + sub
        el.querySelector('.pip-label').textContent = label
        el.querySelector('.pip-sub').textContent = sub
      }
    }

    // ---- Câmera DENTRO da cabine do inimigo, olhando para a nossa esquadrilha ----
    // Olho = um pouco à frente e acima do centro do caça (espaço local, nariz = +Z) → mundo (matrixWorld)
    g.updateMatrixWorld()
    const R = T.scale * 6 // ~ meio comprimento da nave
    eye.set(0, R * 0.22, R * 0.9).applyMatrix4(g.matrixWorld)
    g.getWorldQuaternion(q)
    cam.position.copy(eye)
    cam.up.copy(up.set(0, 1, 0).applyQuaternion(q)) // acompanha a inclinação do caça nas curvas
    // Olha para a sua nave (com um tremidinho de cabine)
    head.copy(game.shipPos)
    head.x += Math.sin(performance.now() * 0.013) * 0.15
    cam.lookAt(head)
    // Zoom de luneta: campo de visão que enquadra ~35 unidades na distância da sua nave
    //   fov = 2·atan(meia-largura / distância), limitado entre 8° e 55°
    const dist = eye.distanceTo(game.shipPos)
    const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(10 / Math.max(dist, 1))), 8, 55)
    if (Math.abs(cam.aspect - W / H) > 0.001 || Math.abs(cam.fov - fov) > 0.05) {
      cam.aspect = W / H
      cam.fov = fov
      cam.updateProjectionMatrix()
    }

    // ---- Desenha só dentro do retângulo ----
    const yb = size.height - top - H // a origem do viewport é o canto INFERIOR esquerdo
    const prevAuto = gl.autoClear
    gl.autoClear = false
    gl.setScissorTest(true)
    gl.setScissor(x, yb, W, H)
    gl.setViewport(x, yb, W, H)
    gl.clear(true, true, false)
    // O próprio caça some nesta câmera (senão a câmera veria o casco por dentro)
    const vis = g.visible
    g.visible = false
    gl.render(scene, cam)
    g.visible = vis
    gl.setScissorTest(false)
    gl.setViewport(0, 0, size.width, size.height)
    gl.autoClear = prevAuto
  }, 2)

  return null
}
