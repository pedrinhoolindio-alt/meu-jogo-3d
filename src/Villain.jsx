// src/Villain.jsx
// NAVE DO IMPERADOR EDUARDO CAVALCANTE
// No meio do combate, a nave negra do Imperador sai do hiperespaço à frente da esquadrilha,
// projeta um HOLOGRAMA gigante com a imagem dele, fala no rádio (provocações e poderes),
// dispara algumas rajadas e vai embora — e volta muitas vezes durante a missão.
// As FRASES dele aparecem na própria nave (legenda abaixo do holograma), e não no rádio.
// Não pode ser destruída, mas se o jogador acertar 12 tiros ela foge antes da hora (+1.000 pontos).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { net, netReg } from './net'
import * as THREE from 'three'
import { game, frameDt, rand, damp, segmentSphere, addScore } from './gameState'
import { Ship, M } from './models'
import { photoUrl } from './assets'
import { sfx } from './audio'
import { sayLine } from './radio'

const HIT_RADIUS = 4.2
const HITS_TO_FLEE = 12
const UP = new THREE.Vector3(0, 1, 0)
const tmp = new THREE.Vector3()
const muzzle = new THREE.Vector3()
const look = new THREE.Matrix4()
const qLook = new THREE.Quaternion()
const FLIP = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI)

// Holograma: a foto do Imperador em tons de vermelho, com linhas de varredura, borda brilhante e "chiado"
const holoVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const holoFragment = /* glsl */ `
  uniform sampler2D map;
  uniform float time;
  uniform float opacity;
  varying vec2 vUv;
  void main() {
    // Interferência: desloca faixas horizontais de vez em quando
    float band = step(0.985, fract(sin(floor(vUv.y * 40.0) * 12.9 + floor(time * 8.0)) * 43758.5));
    vec2 uv = vUv + vec2(band * 0.03, 0.0);
    vec3 c = texture2D(map, uv).rgb;
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    // Mistura a cor original (60%) com um tom vermelho holográfico (40%)
    vec3 holo = mix(c, vec3(1.6, 0.25, 0.2) * (0.35 + lum * 1.4), 0.4);
    // Linhas de varredura que rolam para cima
    float scan = 0.75 + 0.25 * sin((vUv.y + time * 0.15) * 260.0);
    // Borda: escurece o centro do contorno e acende a moldura
    vec2 d = min(vUv, 1.0 - vUv);
    float edge = smoothstep(0.0, 0.04, min(d.x, d.y));
    float frame = 1.0 - smoothstep(0.0, 0.015, min(d.x, d.y));
    vec3 col = holo * scan + vec3(2.2, 0.3, 0.3) * frame;
    float flicker = 0.9 + 0.1 * sin(time * 37.0);
    gl_FragColor = vec4(col * flicker, opacity * (0.88 * edge + frame));
  }
`

export default function Villain() {
  const group = useRef()
  const ship = useRef()
  const holo = useRef()
  const beam = useRef()
  // Legenda com a frase do Imperador: faixa compacta FIXA no alto da tela (não cobre a área de combate)
  const caption = useRef(null)
  useEffect(() => {
    const el = document.createElement('div')
    el.className = 'villain-caption'
    el.style.display = 'none'
    el.innerHTML = '<div class="vc-name">LORDE EDUARDO CAVALCANTE</div><div class="vc-text"></div>'
    document.body.appendChild(el)
    caption.current = el
    return () => el.remove()
  }, [])
  // Frase sendo mostrada agora: texto, tempo na tela e duração
  const cap = useMemo(() => ({ text: '', t: 0, dur: 0, el: null }), [])

  const v = useMemo(
    () => ({
      state: 'hidden', // hidden | arrive | hold | leave
      t: 0,
      hold: 6,
      rel: new THREE.Vector3(), // posição relativa ao trilho
      target: new THREE.Vector3(),
      pos: new THREE.Vector3(),
      hits: 0,
      fireT: 1.5,
      onArrive: null,
      busy: false,
    }),
    []
  )

  const texture = useMemo(() => {
    const t = new THREE.TextureLoader().load(photoUrl('eduardoPilot') || photoUrl('eduardo'))
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  const uniforms = useMemo(() => ({ map: { value: texture }, time: { value: 0 }, opacity: { value: 0 } }), [texture])

  useEffect(() => {
    game.villainShip = v
    // Chamado pelo Director: a nave aparece; quando chega, roda onArrive (fala/poder)
    game.villainAppear = (onArrive, hold = 6) => {
      if (v.busy) return false
      v.busy = true
      v.state = 'arrive'
      v.t = 0
      v.hold = hold
      v.hits = 0
      v.fireT = 1.5
      v.onArrive = onArrive
      // Surge lá no fundo, de um lado, e vem até a frente da esquadrilha (um pouco acima)
      const side = Math.random() < 0.5 ? -1 : 1
      v.rel.set(side * 60, 30, -600)
      v.target.set(side * rand(48, 58), rand(22, 27), -120) // canto de cima, fora da linha de tiro
      game.fx.shockwave(tmp.copy(v.rel).add(game.rail), 6)
      sfx.bomb()
      return true
    }
    return () => {
      game.villainAppear = () => false
    }
  }, [v])

  // Escurece o casco (nave negra com detalhes vermelhos): materiais próprios desta nave
  useEffect(() => {
    ship.current?.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.userData.darkened) {
        o.material = o.material.clone()
        if (o.material.color) o.material.color.multiplyScalar(0.22)
        if (o.material.emissive) {
          o.material.emissive.set('#ff1020')
          o.material.emissiveIntensity = 0.25
        }
        o.userData.darkened = true
      }
    })
  })

  // ---------------- Legendas (frases do Imperador) ----------------
  // Onde mostrar: no rosto gigante (chefe final) ou na nave dele. Se a nave não estiver na tela,
  // ela é chamada para aparecer e a frase entra quando ela chega.
  function updateCaptions(raw) {
    const q = game.villainQueue || []
    const em = game.emperor
    const onEmperor = em && em.active && em.state !== 'dying'
    const canTalk = game.phase === 'playing' && game.stage !== 'entry'
    if (!cap.text && q.length && canTalk) {
      if (onEmperor || v.state === 'hold') {
        cap.text = q.shift()
        cap.t = 0
        // Duração proporcional ao tamanho da frase (3 a 7,5 s)
        cap.dur = Math.min(5.5, Math.max(2.8, cap.text.length * 0.05))
        cap.el = caption.current
        if (cap.el) {
          cap.el.querySelector('.vc-name').textContent = onEmperor ? 'IMPERADOR EDUARDO CAVALCANTE' : 'LORDE EDUARDO CAVALCANTE'
          cap.el.style.display = 'block'
        }
        sfx.radio?.()
      } else if (v.state === 'hidden' && !v.busy && !onEmperor) {
        game.villainAppear(null, 4)
      }
    }
    if (cap.text) {
      cap.t += raw
      // Efeito "máquina de escrever": revela ~45 letras por segundo
      const n = Math.min(cap.text.length, Math.floor(cap.t * 45))
      const body = cap.el?.querySelector('.vc-text')
      if (body) body.textContent = cap.text.slice(0, n)
      if (cap.t > cap.dur || !canTalk) {
        if (cap.el) cap.el.style.display = 'none'
        cap.text = ''
        cap.el = null
      }
    }
  }

  useEffect(() => {
    netReg('villain', group.current)
    return () => netReg('villain', null)
  }, [])

  useFrame((state, delta) => {
    const g = group.current
    const dt = frameDt(delta)
    uniforms.time.value = state.clock.elapsedTime
    updateCaptions(Math.min(delta, 0.05))
    if (net.mirror) return // convidado: a nave do vilão é copiada do líder (as falas chegam pelo rádio)
    if (v.state === 'hidden' || game.phase !== 'playing') {
      if (v.state === 'hidden' || game.phase === 'gameover' || game.phase === 'victory') g.visible = false
      if (v.state !== 'hidden' && (game.phase === 'debrief' || game.phase === 'briefing' || game.phase === 'title')) {
        v.state = 'hidden'
        v.busy = false
      }
      return
    }
    if (!dt) return
    // Na cinemática de entrada na atmosfera ele some (e volta depois)
    if (game.stage === 'entry') {
      v.state = 'hidden'
      v.busy = false
      g.visible = false
      return
    }
    g.visible = true
    v.t += dt

    // ---------------- Movimento (relativo ao trilho) ----------------
    if (v.state === 'arrive') {
      // Chega rápido do fundo e desacelera: lerp com damp
      v.rel.lerp(v.target, damp(2.2, dt))
      if (v.rel.distanceTo(v.target) < 3) {
        v.state = 'hold'
        v.t = 0
        if (v.onArrive) v.onArrive()
      }
    } else if (v.state === 'hold') {
      // Flutua em "oito" à frente da esquadrilha
      v.rel.set(
        v.target.x + Math.sin(v.t * 0.9) * 5,
        v.target.y + Math.sin(v.t * 1.4) * 1.5,
        v.target.z + Math.sin(v.t * 0.6) * 6
      )
      // Rajadas contra o jogador
      v.fireT -= dt
      if (v.fireT <= 0) {
        v.fireT = rand(1.1, 1.6)
        for (const s of [-1, 1]) {
          muzzle.copy(v.pos).add(tmp.set(s * 2, -0.5, 3))
          tmp.copy(game.shipPos).addScaledVector(game.shipVel, 0.6).sub(muzzle)
          tmp.x += rand(-1.5, 1.5)
          game.fireEnemyLaser(muzzle, tmp, 90, 'bolt')
        }
      }
      // Só vai embora depois de terminar de falar
      if (v.t > v.hold && !cap.text && !(game.villainQueue || []).length) {
        v.state = 'leave'
        v.t = 0
      }
    } else if (v.state === 'leave') {
      // Sai subindo e acelerando para o fundo (salto para o hiperespaço)
      v.rel.y += 25 * dt * (1 + v.t * 3)
      v.rel.z -= 120 * dt * (1 + v.t * 4)
      if (v.t > 1.6) {
        v.state = 'hidden'
        v.busy = false
        game.fx.shockwave(v.pos, 4)
        g.visible = false
        return
      }
    }
    v.pos.addVectors(game.rail, v.rel)

    // ---------------- Tiros do jogador: não destroem, mas fazem ele fugir ----------------
    if (v.state === 'hold') {
      for (const l of game.playerLasers) {
        if (!l.active || l.ghost) continue
        if (segmentSphere(l.prev, l.pos, v.pos, HIT_RADIUS)) {
          l.active = false
          v.hits++
          game.fx.sparks(l.pos, 'orange', 6)
          sfx.hitEnemy()
          if (l.owner === 'player') game.stats.hits++
          if (v.hits === 4) sayLine('villainShipHit', { priority: 2, cooldown: 20 })
          if (v.hits >= HITS_TO_FLEE) {
            v.state = 'leave'
            v.t = 0
            addScore(1000, 'player')
            game.fx.explode(v.pos, { size: 1.6 })
            sayLine('villainFlee', { priority: 3 })
            sayLine('teamVillainFlee', { priority: 2 })
          }
        }
      }
    }

    // ---------------- Visual ----------------
    g.position.copy(v.pos)
    // A nave encara a esquadrilha (+Z do modelo apontando para o jogador)
    look.lookAt(v.pos, game.shipPos, UP)
    qLook.setFromRotationMatrix(look).multiply(FLIP)
    ship.current.quaternion.slerp(qLook, damp(4, dt))
    // Entrada/saída pelo hiperespaço: estica no eixo do movimento
    const warp = v.state === 'arrive' ? Math.max(0, 1 - v.t * 1.5) : v.state === 'leave' ? Math.min(1, v.t * 1.2) : 0
    ship.current.scale.set(1 - warp * 0.5, 1 - warp * 0.5, 1 + warp * 5)

    // Holograma com a imagem do Imperador: acima da nave, sempre de frente para a câmera
    const show = v.state === 'hold' ? Math.min(1, v.t * 2.5) : v.state === 'leave' ? Math.max(0, 1 - v.t * 3) : 0
    uniforms.opacity.value = show
    holo.current.visible = show > 0.01
    holo.current.quaternion.copy(state.camera.quaternion)
    holo.current.scale.set(1, 0.2 + show * 0.8, 1) // "abre" de cima para baixo
    // Feixe de projeção da nave até o holograma
    beam.current.visible = show > 0.01
    beam.current.material.opacity = 0.18 * show
  })

  return (
    <group ref={group} visible={false}>
      <group ref={ship}>
        <Ship kind="villain" scale={1.4} flameMat={M.enemyFlame} glowColor="#ff3040" />
        <pointLight color="#ff2030" intensity={30} distance={25} decay={1.5} position={[0, 2, 0]} />
      </group>
      {/* Feixe do projetor (cone translúcido vermelho) */}
      <mesh ref={beam} position={[0, 1.4, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[4.5, 2.4, 24, 1, true]} />
        <meshBasicMaterial color={[2, 0.2, 0.2]} transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {/* Holograma (5:6, como a foto) */}
      <mesh ref={holo} position={[0, 10.4, 0]} renderOrder={10}>
        <planeGeometry args={[13, 15.6]} />
        <shaderMaterial vertexShader={holoVertex} fragmentShader={holoFragment} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
    </group>
  )
}
