// src/TargetCam.jsx
// CÂMERA DE ALVO (estilo Ace Combat / Star Fox): uma janelinha no canto da tela mostra, bem de perto,
// a cabine do caça inimigo mais próximo à sua frente — dá para ver o PILOTO do Caos (capacete preto,
// viseira vermelha acesa, respirador). Tecla R liga/desliga.
//
// Como funciona: depois que a imagem principal é desenhada (prioridade 1 = pós-processamento),
// esta rotina (prioridade 2) desenha a MESMA cena de novo, com outra câmera, só dentro de um
// retângulo da tela (scissor/viewport).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from './gameState'
import { PILOTED, pilotHead } from './Enemies'

const CALLSIGNS = ['K-07', 'R-13', 'V-21', 'X-04', 'Z-66', 'M-90', 'D-12', 'S-31', 'T-48', 'B-05']
const head = new THREE.Vector3()
const eye = new THREE.Vector3()
const up = new THREE.Vector3()
const toE = new THREE.Vector3()
const q = new THREE.Quaternion()

function enemyScore(e) {
  // Só caças com piloto, ativos, à frente da esquadrilha e a até 260 unidades
  if (!e.active || !e.obj || !PILOTED[e.type]) return Infinity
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
    el.innerHTML = '<div class="pip-label"></div><div class="pip-sub"></div><div class="pip-corner tl"></div><div class="pip-corner tr"></div><div class="pip-corner bl"></div><div class="pip-corner br"></div>'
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
    const playing = game.phase === 'playing' && game.stage !== 'entry' && !game.pipOff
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
    const P = PILOTED[e.type]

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
      const label = `ALVO · ${P.name}`
      const sub = `PILOTO DO CAOS ${e.callsign} · ${Math.round(e.pos.distanceTo(game.shipPos))} m`
      if (s.label !== label + sub) {
        s.label = label + sub
        el.children[0].textContent = label
        el.children[1].textContent = sub
      }
    }

    // ---- Câmera: na frente e um pouco ao lado/acima da cabine, olhando para o rosto do piloto ----
    // Pontos no espaço local do inimigo (nariz = +Z) → mundo com matrixWorld (inclui a inclinação da curva)
    g.updateMatrixWorld()
    pilotHead(e.type, head)
    eye.copy(head).add(up.set(0.5, 0.1, 1.75).multiplyScalar(P.s))
    head.applyMatrix4(g.matrixWorld)
    eye.applyMatrix4(g.matrixWorld)
    g.getWorldQuaternion(q)
    cam.position.copy(eye)
    cam.up.copy(up.set(0, 1, 0).applyQuaternion(q))
    cam.lookAt(head)
    if (Math.abs(cam.aspect - W / H) > 0.001) {
      cam.aspect = W / H
      cam.updateProjectionMatrix()
    }
    // Detalhes da cabine sempre visíveis nesta câmera (o nível de detalhe os esconde de longe)
    g.traverse((o) => o.userData.fenixDetail && (o.visible = true))

    // ---- Desenha só dentro do retângulo ----
    const yb = size.height - top - H // a origem do viewport é o canto INFERIOR esquerdo
    const prevAuto = gl.autoClear
    gl.autoClear = false
    gl.setScissorTest(true)
    gl.setScissor(x, yb, W, H)
    gl.setViewport(x, yb, W, H)
    gl.clear(true, true, false)
    gl.render(scene, cam)
    gl.setScissorTest(false)
    gl.setViewport(0, 0, size.width, size.height)
    gl.autoClear = prevAuto
  }, 2)

  return null
}
