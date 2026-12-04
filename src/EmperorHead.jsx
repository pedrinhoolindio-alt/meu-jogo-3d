// src/EmperorHead.jsx
// CHEFE FINAL VERDADEIRO (estilo Star Fox): depois que a Fortaleza Korrath cai, o próprio
// Imperador Eduardo Cavalcante aparece GIGANTE no céu de Fortaleza, com duas mãos enormes.
//  Fase 1: as mãos dão "tapas" na rota da esquadrilha e atiram pela palma (ponto fraco: palma vermelha)
//  Fase 2: sem as mãos, o rosto fica vulnerável e ataca com anéis de plasma e enxames
// Tudo em coordenadas RELATIVAS ao trilho (ele "voa junto" à frente da esquadrilha).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { net, netReg } from './net'
import * as THREE from 'three'
import { game, frameDt, rand, damp, segmentSphere, addScore, damagePlayer } from './gameState'
import { photoUrl } from './assets'
import { sfx } from './audio'
import { playCine } from './cine'

const FACE_REL = new THREE.Vector3(0, 16, -100) // centro do rosto em relação ao trilho
const HAND_HP = 30
const FACE_HP = 140
const tmp = new THREE.Vector3()
const dir = new THREE.Vector3()
const prevPos = new THREE.Vector3()

// Rosto: a foto com bordas ovais esfumaçadas (não parece um "quadro"), brilho vermelho na borda
// e um clarão branco quando é atingido
const faceVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const faceFragment = /* glsl */ `
  uniform sampler2D map;
  uniform float time;
  uniform float flash;
  uniform float fade;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(map, vUv).rgb;
    // Oval: distância ao centro com o eixo vertical "achatado"; some suavemente nas bordas
    float d = length((vUv - vec2(0.5, 0.52)) * vec2(2.0, 1.75));
    float alpha = smoothstep(1.0, 0.78, d);
    float rim = smoothstep(0.6, 0.95, d) * alpha;
    vec3 col = c * (1.0 + flash * 1.5) + vec3(1.8, 0.15, 0.1) * rim * (0.7 + 0.3 * sin(time * 3.0));
    gl_FragColor = vec4(col, alpha * fade);
  }
`

// Mão gigante de luva preta (palma voltada para a esquadrilha) com o ponto fraco vermelho
function Hand({ side, groupRef, coreRef, mat }) {
  return (
    <group ref={groupRef}>
      <group scale={[side, 1, 1]}>
        {/* Palma */}
        <mesh material={mat}>
          <boxGeometry args={[7, 8, 2.2]} />
        </mesh>
        {/* Dedos */}
        {[-2.5, -0.85, 0.85, 2.5].map((x, i) => (
          <mesh key={x} material={mat} position={[x, 6.2 + (i === 1 || i === 2 ? 0.6 : 0), 0]}>
            <boxGeometry args={[1.5, i === 1 || i === 2 ? 5.6 : 4.6, 1.8]} />
          </mesh>
        ))}
        {/* Polegar */}
        <mesh material={mat} position={[-4.6, 0.5, 0.3]} rotation={[0, 0, 0.7]}>
          <boxGeometry args={[1.7, 4.4, 1.8]} />
        </mesh>
        {/* Punho / manga da capa */}
        <mesh material={mat} position={[0, -6, -0.4]}>
          <cylinderGeometry args={[3.6, 4.6, 4.5, 14]} />
        </mesh>
      </group>
      {/* Ponto fraco: núcleo vermelho na palma */}
      <mesh ref={coreRef} position={[0, 0, 1.4]}>
        <sphereGeometry args={[1.8, 20, 14]} />
        <meshBasicMaterial color={[4, 0.4, 0.3]} toneMapped={false} />
      </mesh>
    </group>
  )
}

export default function EmperorHead() {
  const group = useRef()
  const face = useRef()
  const glow = useRef()
  const shield = useRef()
  const handRefs = [useRef(), useRef()]
  const coreRefs = [useRef(), useRef()]

  const texture = useMemo(() => {
    const t = new THREE.TextureLoader().load(photoUrl('eduardoBig') || photoUrl('eduardo'))
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  const uniforms = useMemo(() => ({ map: { value: texture }, time: { value: 0 }, flash: { value: 0 }, fade: { value: 1 } }), [texture])
  const glove = useMemo(() => new THREE.MeshStandardMaterial({ color: '#0d0d10', metalness: 0.3, roughness: 0.45, emissive: '#200003' }), [])

  const em = useMemo(() => {
    const e = {
      active: false,
      state: 'idle', // enter | fight | dying
      t: 0,
      rel: new THREE.Vector3(),
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      facePos: new THREE.Vector3(),
      faceHp: FACE_HP,
      flash: 0,
      attackT: 3,
      nextHand: 0,
      ringT: 2.5,
      aimT: 1.4,
      swarmT: 8,
      dyingT: 0,
      boomT: 0,
      halfSaid: false,
      hands: [-1, 1].map((side) => ({
        side,
        alive: true,
        hp: HAND_HP,
        rel: new THREE.Vector3(side * 30, 0, -75),
        pos: new THREE.Vector3(),
        state: 'idle', // idle | windup | slap | back
        t: 0,
        fireT: rand(1.5, 3),
      })),
      hp() {
        const sum = Math.max(0, this.faceHp) + this.hands.reduce((n, h) => n + Math.max(0, h.hp), 0)
        return sum / (FACE_HP + HAND_HP * 2)
      },
    }
    // Alvos para mira automática, mísseis e alas
    e.targets = e.hands.map((h) => ({
      pos: h.pos,
      vel: e.vel,
      r: 4,
      kind: 'boss',
      get alive() {
        return h.alive
      },
      hit: (d, o) => hitHand(e, h, d, o),
    }))
    e.targets.push({
      pos: e.facePos,
      vel: e.vel,
      r: 13,
      kind: 'boss',
      get alive() {
        return !e.hands.some((h) => h.alive) && e.faceHp > 0
      },
      hit: (d, o) => hitFace(e, d, o),
    })
    return e
  }, [])

  function hitHand(e, h, dmg, owner) {
    if (!h.alive || e.state !== 'fight') return
    h.hp -= dmg
    if (owner === 'player') game.stats.hits++
    game.fx.sparks(h.pos, 'orange', 6)
    sfx.hitEnemy()
    if (h.hp <= 0) {
      h.alive = false
      game.fx.explode(h.pos, { size: 3 })
      game.fx.shockwave(h.pos, 4)
      sfx.explosion(true)
      game.shake = Math.max(game.shake, 0.9)
      addScore(2000, 'player')
      game.events.push({ type: e.hands.some((x) => x.alive) ? 'emperorHand' : 'emperorExposed' })
    }
  }

  function hitFace(e, dmg, owner) {
    if (e.state !== 'fight') return
    if (e.hands.some((h) => h.alive)) {
      // Enquanto houver mãos, o rosto tem escudo
      game.fx.sparks(e.facePos, 'blue', 4)
      return
    }
    e.faceHp -= dmg
    e.flash = 1
    if (owner === 'player') game.stats.hits++
    sfx.hitEnemy()
    if (!e.halfSaid && e.faceHp < FACE_HP / 2) {
      e.halfSaid = true
      game.events.push({ type: 'emperorHalf' })
    }
    if (e.faceHp <= 0) {
      e.state = 'dying'
      e.dyingT = 0
      addScore(10000, 'player')
      game.timeScale = 0.4
      game.events.push({ type: 'emperorDying' })
      playCine({ kind: 'outro', target: e.pos, size: 30, title: 'IMPERADOR EDUARDO CAVALCANTE', sub: 'DERROTADO!', color: '#ffb02e', dur: 3.6 })
    }
  }

  useEffect(() => {
    game.emperor = em
    game.startEmperor = () => {
      em.active = true
      em.state = 'enter'
      em.t = 0
      em.faceHp = FACE_HP
      em.halfSaid = false
      em.rel.set(0, 60, -700)
      for (const h of em.hands) {
        h.alive = true
        h.hp = HAND_HP
        h.state = 'idle'
        h.rel.set(h.side * 30, 0, -75)
      }
      game.emperorDefeated = false
      game.shake = 1
      sfx.bomb()
      if (!net.mirror) playCine({ kind: 'intro', target: em.pos, size: 30, title: 'IMPERADOR EDUARDO CAVALCANTE', sub: 'CHEFE FINAL', color: '#ff2a55' })
    }
    return () => {
      game.emperor = null
    }
  }, [em])

  // Online: o líder transmite o Imperador; os convidados copiam
  useEffect(() => {
    netReg('emp', group.current, { extra: { get: () => Math.round(uniforms.fade.value * 100) / 100, set: (v) => (uniforms.fade.value = v) } })
    netReg('empF', face.current)
    netReg('empS', shield.current, { full: false })
    handRefs.forEach((r, i) => netReg('empH' + i, r.current))
    return () => ['emp', 'empF', 'empS', 'empH0', 'empH1'].forEach((k) => netReg(k, null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useFrame((state, delta) => {
    const g = group.current
    uniforms.time.value = state.clock.elapsedTime
    if (net.mirror) return // convidado: o NetSync copia
    g.visible = em.active
    const dt = frameDt(delta)
    if (!em.active || !dt) return
    em.t += dt
    em.flash = Math.max(0, em.flash - dt * 4)
    uniforms.flash.value = em.flash
    prevPos.copy(em.pos)

    // ---------------- Corpo (rosto) ----------------
    if (em.state === 'enter') {
      // Surge do fundo, descendo, e para à frente da esquadrilha
      em.rel.lerp(FACE_REL, damp(0.8, dt))
      if (em.t > 6) {
        em.state = 'fight'
        em.t = 0
      }
    } else if (em.state === 'fight') {
      // Balança devagar, como se respirasse: x = sen(0,4t)·8, y = sen(0,7t)·3
      em.rel.set(FACE_REL.x + Math.sin(em.t * 0.4) * 8, FACE_REL.y + Math.sin(em.t * 0.7) * 3, FACE_REL.z)
    } else if (em.state === 'dying') {
      em.dyingT += dt
      if (em.dyingT > 0.6) game.timeScale = 1
      em.rel.y -= dt * 4
      uniforms.fade.value = Math.max(0, 1 - em.dyingT / 4)
      em.boomT -= dt
      if (em.boomT <= 0) {
        em.boomT = 0.1
        game.fx.explode(tmp.set(rand(-24, 24), rand(-24, 24), 2).add(em.pos), { size: rand(2, 3.5) })
        sfx.explosion(false)
        game.shake = Math.max(game.shake, 0.6)
      }
      if (em.dyingT > 4) {
        game.fx.explode(em.pos, { size: 8, palette: 'bomb' })
        game.fx.shockwave(em.pos, 18)
        sfx.bomb()
        game.shake = 1.8
        em.active = false
        game.emperorDefeated = true
        game.events.push({ type: 'emperorDown' })
        return
      }
    }
    em.pos.addVectors(game.rail, em.rel)
    em.facePos.copy(em.pos).add(tmp.set(0, 2, 1))
    em.vel.subVectors(em.pos, prevPos).divideScalar(dt)

    // ---------------- Mãos ----------------
    const playing = game.phase === 'playing'
    em.attackT -= dt
    const fighting = em.state === 'fight'
    for (let i = 0; i < 2; i++) {
      const h = em.hands[i]
      const ref = handRefs[i].current
      if (!h.alive) {
        if (ref) ref.visible = false
        continue
      }
      h.t += dt
      // Posição de repouso: ao lado do rosto, balançando
      const idleX = h.side * 30 + Math.sin(em.t * 0.8 + i) * 3
      const idleY = Math.sin(em.t * 1.1 + i * 2) * 4
      if (h.state === 'idle') {
        h.rel.lerp(tmp.set(idleX, idleY, -75), damp(2, dt))
        // Vez desta mão de atacar
        if (fighting && em.attackT <= 0 && em.nextHand === i) {
          h.state = 'windup'
          h.t = 0
          em.attackT = rand(3, 4.5)
          em.nextHand = em.hands[1 - i].alive ? 1 - i : i
          // Mira na posição atual da nave no quadrado (relativa ao trilho)
          h.target = new THREE.Vector3(game.shipPos.x - game.rail.x, game.shipPos.y - game.rail.y, -3)
        }
        // Tiros pela palma
        h.fireT -= dt
        if (fighting && playing && h.fireT <= 0) {
          h.fireT = rand(2, 3)
          for (let k = -1; k <= 1; k++) {
            dir.copy(game.shipPos).addScaledVector(game.shipVel, 0.8).sub(h.pos)
            dir.x += k * 6
            game.fireEnemyLaser(h.pos, dir, 75, k === 0 ? 'plasma' : 'bolt')
          }
        }
      } else if (h.state === 'windup') {
        // Aviso: a mão recua e a palma brilha forte por 0,9 s
        h.rel.lerp(tmp.set(idleX * 0.8, idleY + 6, -88), damp(3, dt))
        if (h.t > 0.9) {
          h.state = 'slap'
          h.t = 0
          sfx.charge()
        }
      } else if (h.state === 'slap') {
        // O tapa: vai rápido até a rota da esquadrilha
        h.rel.lerp(h.target, damp(5, dt))
        if (playing && h.pos.distanceTo(game.shipPos) < 7.5) damagePlayer(15, 'ram')
        if (h.t > 1.1) {
          h.state = 'back'
          h.t = 0
        }
      } else if (h.state === 'back') {
        h.rel.lerp(tmp.set(idleX, idleY, -75), damp(2.5, dt))
        if (h.t > 1.2) h.state = 'idle'
      }
      h.pos.addVectors(game.rail, h.rel)
      if (ref) {
        ref.visible = true
        ref.position.copy(h.rel).sub(em.rel) // grupo das mãos fica dentro do grupo do rosto
        ref.rotation.z = h.side * (0.25 + Math.sin(em.t + i) * 0.1)
        ref.rotation.x = h.state === 'slap' ? -0.5 : 0
      }
      const core = coreRefs[i].current
      if (core) core.scale.setScalar(h.state === 'windup' ? 1.6 + Math.sin(h.t * 30) * 0.3 : 1 + Math.sin(em.t * 5) * 0.1)
    }

    // ---------------- Ataques do rosto (sem as mãos) ----------------
    const exposed = !em.hands.some((h) => h.alive)
    if (fighting && playing && exposed) {
      em.ringT -= dt
      if (em.ringT <= 0) {
        // Anel de plasma saindo da boca: 14 bolas em círculo (cos, sen) para a frente
        const mouth = tmp.copy(em.facePos).add(dir.set(0, -8, 2))
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + em.t
          game.fireEnemyLaser(mouth, dir.set(Math.cos(a) * 0.4, Math.sin(a) * 0.3, 1), 48, 'plasma')
        }
        em.ringT = 2.8
      }
      em.aimT -= dt
      if (em.aimT <= 0) {
        for (let k = -1; k <= 1; k++) {
          dir.copy(game.shipPos).sub(em.facePos)
          dir.x += k * 5
          game.fireEnemyLaser(em.facePos, dir, 80, 'bolt')
        }
        em.aimT = 1.5
      }
      em.swarmT -= dt
      if (em.swarmT <= 0) {
        for (const sx of [-1, 1]) game.spawnEnemy('swarm', { pos: tmp.copy(em.pos).add(dir.set(sx * 20, -8, 6)) })
        em.swarmT = 9
      }
    }

    // ---------------- Lasers do jogador ----------------
    if (fighting) {
      for (const l of game.playerLasers) {
        if (!l.active || l.ghost) continue
        let hit = false
        for (const h of em.hands) {
          if (h.alive && segmentSphere(l.prev, l.pos, h.pos, 4.5)) {
            l.active = false
            hitHand(em, h, l.dmg, l.owner)
            hit = true
            break
          }
        }
        if (hit) continue
        if (segmentSphere(l.prev, l.pos, em.facePos, 15)) {
          l.active = false
          hitFace(em, l.dmg, l.owner)
        }
      }
    }

    // ---------------- Visual ----------------
    g.position.copy(em.pos)
    face.current.scale.setScalar(1 + Math.sin(em.t * 1.3) * 0.015)
    shield.current.visible = fighting && !exposed
    shield.current.material.opacity = 0.12 + Math.sin(state.clock.elapsedTime * 4) * 0.04
    glow.current.material.opacity = (0.55 + Math.sin(state.clock.elapsedTime * 2) * 0.15) * uniforms.fade.value
  })

  return (
    <group ref={group} visible={false}>
      {/* Brilho vermelho atrás do Imperador */}
      <sprite ref={glow} position={[0, 0, -4]} scale={[120, 120, 1]}>
        <spriteMaterial color={[1.6, 0.1, 0.08]} transparent opacity={0.6} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} map={useGlowTexture()} />
      </sprite>
      {/* Rosto gigante (5:6, como a foto) */}
      <mesh ref={face}>
        <planeGeometry args={[60, 72]} />
        <shaderMaterial vertexShader={faceVertex} fragmentShader={faceFragment} uniforms={uniforms} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {/* Escudo do rosto enquanto houver mãos */}
      <mesh ref={shield} position={[0, 2, 2]}>
        <sphereGeometry args={[24, 32, 20]} />
        <meshBasicMaterial color={[0.6, 1.2, 3]} transparent opacity={0.12} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <Hand side={-1} groupRef={handRefs[0]} coreRef={coreRefs[0]} mat={glove} />
      <Hand side={1} groupRef={handRefs[1]} coreRef={coreRefs[1]} mat={glove} />
      <pointLight position={[0, 0, 20]} color="#ff3030" intensity={120} distance={80} decay={1.5} />
    </group>
  )
}

// Textura de brilho radial (gerada uma vez)
let _glow = null
function useGlowTexture() {
  if (_glow) return _glow
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,255,255,0.35)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  _glow = new THREE.CanvasTexture(c)
  return _glow
}
