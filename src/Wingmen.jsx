// src/Wingmen.jsx
// ESQUADRÃO COMPLETO: todos os pilotos voam junto com você — Janiele, Jonas, Roberta, Ivone e Alan.
// Cada um tem a própria "cabeça" (IA): escolhe um inimigo, voa até ele pelo cenário, atira e procura outro.
// Ninguém fica grudado na sua nave: eles circulam livres numa área grande ao redor da esquadrilha.
// Só ficam em formação (em V) na entrada da atmosfera e entre as missões.
//
// Física (tudo RELATIVO ao trilho, que anda sozinho para frente):
//   rel     = posição em relação ao trilho (o "quadrado" onde a esquadrilha voa)
//   relVel  = velocidade nesse referencial
//   mundo   = trilho + rel ;  velocidade no mundo = railVel + relVel  (usada para apontar o nariz)
//   steering: velocidade desejada = direção até o ponto-alvo × velocidade de cruzeiro
//             relVel += (desejada − relVel) × agilidade × dt   (curvas suaves, com "peso")
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { game, damp, rand, BOUNDS } from './gameState'
import { Ship } from './models'
import Ribbon from './Ribbon'
import { sfx } from './audio'
import { CAST } from './characters'
import { PILOT_SHIP } from './net'

const { lerp, clamp } = THREE.MathUtils

// Pilotos que voam com você (cada um com um "jeito" de voar)
//  speed = velocidade de cruzeiro · agility = rapidez nas curvas · aggr = quão perto chega do alvo
const ALLIES = [
  { id: 'janiele', speed: 34, agility: 2.2, aggr: 30, slot: [-10, 1.5, -2] },
  { id: 'jonas', speed: 38, agility: 2.6, aggr: 22, slot: [10, 1.5, -2] },
  { id: 'roberta', speed: 30, agility: 1.8, aggr: 40, slot: [-20, 3, 4] },
  { id: 'ivone', speed: 33, agility: 2.0, aggr: 32, slot: [20, 3, 4] },
  { id: 'alan', speed: 36, agility: 2.4, aggr: 26, slot: [0, 6, 8] },
]
// Área onde os alas podem voar (relativa ao trilho). Bem maior que o quadrado do jogador.
const AREA = { x: 70, yMin: -28, yMax: 34, zMin: -150, zMax: 14 }

const goal = new THREE.Vector3()
const want = new THREE.Vector3()
const tmp = new THREE.Vector3()
const vWorld = new THREE.Vector3()
const fwd = new THREE.Vector3()
const origin = new THREE.Vector3()
const dir = new THREE.Vector3()
const aim = new THREE.Vector3()
const mat = new THREE.Matrix4()
const qTarget = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)
const ZERO = new THREE.Vector3()

export default function Wingmen() {
  const refs = useRef([])
  const banks = useRef([])
  const data = useMemo(
    () =>
      ALLIES.map((a, i) => ({
        ...a,
        rel: new THREE.Vector3(...a.slot),
        relVel: new THREE.Vector3(),
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        target: null, // inimigo que está caçando
        retarget: rand(0.5, 2),
        patrol: new THREE.Vector3(rand(-50, 50), rand(-15, 25), rand(-110, -30)),
        flyby: rand(6, 14) + i * 3, // de tempos em tempos passa rasante perto de você (para você ver o ala)
        fireT: rand(1, 2),
        bank: 0,
        lastSide: 0,
        seed: i * 1.7,
      })),
    []
  )

  game.allies = data // (o radar e testes podem ler onde estão os alas)

  useFrame((state, delta) => {
    if (game.phase === 'paused' || game.phase === 'hangar' || game.phase === 'photo') return
    const raw = Math.min(Math.max(delta, 0.0001), 0.05)
    const dt = raw * game.timeScale
    const t = state.clock.elapsedTime
    const fighting = game.phase === 'playing' && game.stage !== 'entry'
    const taken = new Set()

    data.forEach((w, i) => {
      const g = refs.current[i]
      if (!g) return

      if (!fighting) {
        // ---- Formação em V ao redor do líder (entrada da atmosfera e entre missões) ----
        goal.set(w.slot[0] + game.offset.x, w.slot[1] + game.offset.y + Math.sin(t * 0.9 + w.seed) * 0.6, w.slot[2])
        w.rel.lerp(goal, game.phase === 'playing' ? damp(2, dt) : 1)
        w.relVel.set(0, 0, 0)
        w.target = null
      } else {
        // ---- 1) Escolher alvo: o inimigo ativo mais perto DESTE ala que nenhum outro ala esteja caçando ----
        w.retarget -= dt
        if (w.target && (!w.target.active || w.target.hp <= 0)) w.target = null
        if (!w.target || w.retarget <= 0) {
          w.retarget = rand(3, 6)
          let best = null
          let bd = Infinity
          w.pos.copy(game.rail).add(w.rel)
          for (const e of game.enemies) {
            if (!e.active || taken.has(e)) continue
            // só persegue o que está dentro da área de voo
            tmp.subVectors(e.pos, game.rail)
            if (tmp.z < AREA.zMin - 60 || tmp.z > AREA.zMax || Math.abs(tmp.x) > AREA.x + 30) continue
            const d = e.pos.distanceToSquared(w.pos)
            if (d < bd) {
              bd = d
              best = e
            }
          }
          w.target = best
        }
        if (w.target) taken.add(w.target)

        // ---- 2) Ponto para onde voar ----
        w.flyby -= dt
        if (w.flyby < -4) w.flyby = rand(12, 20) // a passagem dura ~4 s
        if (w.flyby < 0) {
          // Passagem rasante: cruza ao lado da sua nave, um pouco acima, e segue para frente
          const sd = i % 2 ? 1 : -1
          goal.set(game.offset.x + sd * 14, game.offset.y + 5, -10 + w.flyby * 6)
        } else if (w.target) {
          // Persegue chegando "por trás/do lado" do alvo, a uma distância de tiro (aggr)
          tmp.subVectors(w.target.pos, game.rail)
          const side = Math.sin(t * 0.3 + w.seed) > 0 ? 1 : -1
          goal.set(tmp.x + side * w.aggr * 0.4, tmp.y + 4, Math.min(tmp.z + w.aggr, -15))
        } else {
          // Sem inimigos: patrulha pontos aleatórios ao redor da esquadrilha
          if (w.rel.distanceToSquared(w.patrol) < 100) w.patrol.set(rand(-55, 55), rand(-15, 28), rand(-110, -30))
          goal.copy(w.patrol)
        }
        // Não tapar a sua visão: se estiver no "corredor" na frente da sua nave, desvia para o lado/cima
        tmp.set(w.rel.x - game.offset.x, w.rel.y - game.offset.y, w.rel.z)
        if (w.flyby >= 0 && tmp.z < 5 && tmp.z > -70 && Math.abs(tmp.x) < 12 && Math.abs(tmp.y) < 8) {
          goal.x += (tmp.x >= 0 ? 1 : -1) * 25
          goal.y += 10
        }
        // Mantém distância dos outros alas (separação)
        for (let k = 0; k < data.length; k++) {
          if (k === i) continue
          tmp.subVectors(w.rel, data[k].rel)
          const d2 = tmp.lengthSq()
          if (d2 < 64 && d2 > 0.01) goal.addScaledVector(tmp.normalize(), 12)
        }
        // Limites da área
        goal.x = clamp(goal.x, -AREA.x, AREA.x)
        goal.y = clamp(goal.y, AREA.yMin, AREA.yMax)
        goal.z = clamp(goal.z, AREA.zMin, AREA.zMax)

        // ---- 3) Steering: velocidade desejada e curva suave ----
        want.subVectors(goal, w.rel)
        const dist = want.length()
        // desacelera perto do ponto (chegada suave)
        const sp = w.speed * Math.min(1, dist / 25) * (game.wingJam > 0 ? 0.3 : 1)
        if (dist > 0.01) want.multiplyScalar(sp / dist)
        w.relVel.lerp(want, clamp(w.agility * dt, 0, 1))
        w.rel.addScaledVector(w.relVel, dt)
      }

      // ---- 4) Mundo e orientação: nariz na direção da velocidade no mundo ----
      w.pos.copy(game.rail).add(w.rel)
      vWorld.copy(game.railVel).add(w.relVel)
      if (vWorld.lengthSq() < 1) vWorld.set(0, 0, -1)
      // Matrix4.lookAt deixa o eixo −Z apontando para o alvo (o nariz da nave "flipped" é −Z)
      mat.lookAt(ZERO, vWorld, UP)
      qTarget.setFromRotationMatrix(mat)
      w.quat.slerp(qTarget, damp(5, dt))
      // Inclinação nas curvas: proporcional à velocidade lateral (relVel.x) — curva para a direita = asa direita baixa
      w.bank = lerp(w.bank, clamp(-w.relVel.x * 0.035, -1, 1) + Math.sin(t * 0.7 + w.seed) * 0.06, damp(3, dt))
      g.position.copy(w.pos)
      g.quaternion.copy(w.quat)
      banks.current[i].rotation.z = w.bank

      // ---- 5) Tiro: quando o alvo está na frente do nariz e perto ----
      if (!fighting || game.wingJam > 0) return
      w.fireT -= dt
      if (w.fireT > 0 || !w.target) return
      fwd.set(0, 0, -1).applyQuaternion(w.quat)
      tmp.subVectors(w.target.pos, w.pos)
      const d = tmp.length()
      if (d > 220 || fwd.dot(tmp.divideScalar(d || 1)) < 0.86) {
        w.fireT = 0.25
        return
      }
      // Mira com previsão: alvo + velocidade · tempo de voo do laser
      aim.copy(w.target.pos)
      if (w.target.vel) aim.addScaledVector(w.target.vel, d / 190)
      for (const sx of [-1, 1]) {
        origin.set(sx * 1.6, 0, -1.5).applyQuaternion(w.quat).add(w.pos)
        dir.subVectors(aim, origin).normalize()
        dir.x += rand(-0.015, 0.015)
        dir.y += rand(-0.015, 0.015)
        game.firePlayerLaser(origin, dir, { owner: 'wing', dmg: 0.6 })
      }
      // Som só dos alas perto da câmera (senão vira barulho)
      if (w.pos.distanceToSquared(game.shipPos) < 90 * 90) sfx.wingLaser()
      w.fireT = rand(0.7, 1.4)
    })
  })

  // Variável sem uso direto: BOUNDS fica importado para referência dos limites do jogador
  void BOUNDS

  return (
    <>
      {ALLIES.map((a, i) => {
        const c = CAST[a.id]
        return (
          <group key={a.id} ref={(el) => (refs.current[i] = el)}>
            <group ref={(el) => (banks.current[i] = el)}>
              <Ship kind={PILOT_SHIP[a.id]} scale={0.5} flipped />
              <Ribbon offset={[-1.8, -0.1, 0.8]} width={0.06} color={c.color} />
              <Ribbon offset={[1.8, -0.1, 0.8]} width={0.06} color={c.color} />
            </group>
            {/* Nome do piloto em cima da nave */}
            <Html position={[0, 2.6, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
              <div className="net-tag" style={{ '--c': c.color }}>
                {c.name}
              </div>
            </Html>
          </group>
        )
      })}
    </>
  )
}
