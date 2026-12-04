// src/Enemies.jsx
// Caças e naves médias da Armada do Caos no estilo ON-RAILS (Star Fox):
// a esquadrilha avança no "trilho" (game.rail) e os inimigos aparecem À FRENTE dela.
// Toda a IA trabalha em coordenadas RELATIVAS ao trilho:  mundo = trilho + rel
// Comportamentos (ENEMY_TYPES.ai):
//  dogfight · entra, fica à frente costurando e atirando, depois passa raspando pela esquadrilha
//  strafe   · cruza a tela de um lado para o outro atirando (Corsário)
//  standoff · fica mais longe, como torre, e atira de tempos em tempos (Ômega, Martelo, Ferrão...)
//  hunt     · para à frente e depois mergulha contra o jogador (Agulha, Enxame)
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { net, send } from './net'
import * as THREE from 'three'
import { game, ENEMY_TYPES, frameDt, rand, damp, segmentSphere, hitsShip, damagePlayer, addScore } from './gameState'
import { EnemyModel } from './models'
// Caças do Caos com o modelo 3D HD (gerado da arte do Pedro)
export const HD_TYPES = { fighter: 1, interceptor: 1, ace: 1, raptor: 1, corsair: 1 }
import { sfx } from './audio'

const MAX = 30
const { lerp, clamp } = THREE.MathUtils
const tmp = new THREE.Vector3()
const tmp2 = new THREE.Vector3()
const aim = new THREE.Vector3()
const toShip = new THREE.Vector3()
const desired = new THREE.Vector3()
const side = new THREE.Vector3()
const prevDir = new THREE.Vector3()
const muzzle = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const CHARGE_TIME = 1.1 // segundos de aviso do Ferrão/Arpão antes do disparo

// Gira o vetor unitário `dir` em direção a `want` no máximo `maxAngle` radianos.
// Ângulo entre eles = acos(dir·want). Se for maior que o permitido, anda só a fração maxAngle/ângulo.
function turnToward(dir, want, maxAngle) {
  const cos = clamp(dir.dot(want), -1, 1)
  const ang = Math.acos(cos)
  if (ang < 1e-4) return
  if (ang <= maxAngle) dir.copy(want)
  else {
    // Perto de 180°, o lerp passaria pelo zero: empurra para um lado antes
    if (cos < -0.98) dir.add(tmp2.set(0.2, 0.1, 0)).normalize()
    dir.lerp(want, maxAngle / ang).normalize()
  }
}

// Ponto previsto da nave do jogador para um projétil com velocidade `speed`:
//   previsto = posição + velocidade · (distância / speed)
function leadPoint(from, speed, out, factor = 1) {
  const t = speed > 0 ? from.distanceTo(game.shipPos) / speed : 0
  return out.copy(game.shipPos).addScaledVector(game.shipVel, t * factor)
}

// Ponto de nascimento à frente da esquadrilha (no fundo da tela): mundo = trilho + (x, y, z negativo)
export function spawnAhead(out) {
  out.set(rand(-40, 40), rand(-14, 18), rand(-340, -290)).add(game.rail)
  if (game.stage === 'surface') out.y = Math.max(out.y, game.ground + (game.cityReady ? 70 : 25)) // com a cidade 3D: acima dos prédios (70 un ≈ 140 m)
  return out
}
export const spawnAround = spawnAhead

// Altura mínima relativa ao trilho (na atmosfera, nunca abaixo de 20 unidades do chão)
const minRelY = () => (game.stage === 'surface' ? game.ground - game.rail.y + 20 : -60)

// Um "slot" do pool: o modelo 3D só é montado para o tipo que está usando o slot agora
function Slot({ index, bind }) {
  const [type, setType] = useState(null)
  const group = useRef()
  const beam = useRef()
  useEffect(() => bind(index, { setType, group, beam, type }), [bind, index, type])
  const T = type && ENEMY_TYPES[type]
  return (
    <>
      <group ref={group} visible={false}>
        {T && <EnemyModel kind={T.model} scale={T.scale} />}
      </group>
      <mesh ref={beam} visible={false}>
        <cylinderGeometry args={[0.05, 0.05, 1, 6]} />
        <meshBasicMaterial color={[4, 0.3, 0.3]} toneMapped={false} transparent opacity={0.85} />
      </mesh>
    </>
  )
}

export default function Enemies() {
  const slots = useRef([])
  const bind = useMemo(
    () => (i, s) => {
      slots.current[i] = s
    },
    []
  )

  const pool = useMemo(
    () =>
      Array.from({ length: MAX }, (_, idx) => {
        const e = {
          idx,
          active: false,
          type: 'fighter',
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(), // velocidade (direção × rapidez) — usada na previsão de tiro
          dir: new THREE.Vector3(0, 0, 1), // direção do nariz (unitária)
          rel: new THREE.Vector3(), // posição relativa ao trilho
          rvel: new THREE.Vector3(), // velocidade relativa ao trilho
          hold: new THREE.Vector3(), // ponto onde o inimigo "estaciona" à frente
          holdT: 5,
          lock: new THREE.Vector3(), // ponto travado pelo Ferrão/Arpão
          hp: 1,
          state: 'attack',
          t: 0,
          stateT: 0,
          fireT: 1,
          charge: 0,
          orbitSide: 1,
          seed: Math.random() * 10,
          bank: 0,
        }
        // Objeto de alvo (mira automática, mísseis, alas, radar) — reaproveitado
        e.target = {
          pos: e.pos,
          vel: e.vel,
          r: 2,
          kind: 'enemy',
          ref: e,
          alive: true,
          // Online (convidado): o dano é aplicado pelo líder; aqui só o efeito do acerto
          hit: (d, o) => {
            if (!net.mirror) return damage(e, d, o)
            if (!e.active) return
            game.fx.sparks(e.pos, 'orange', 6)
            sfx.hitEnemy()
            if (o === 'player') game.stats.hits++
            send('hit', { id: 'e' + e.idx, d })
          },
        }
        return e
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  function spawn(type, opts = {}) {
    const i = pool.findIndex((p) => !p.active)
    if (i < 0) return null
    const e = pool[i]
    const T = ENEMY_TYPES[type]
    e.active = true
    e.type = type
    e.hp = T.hp
    e.t = 0
    e.stateT = 0
    e.bank = 0
    e.charge = 0
    e.seed = Math.random() * 10
    e.orbitSide = Math.random() < 0.5 ? -1 : 1
    e.fireT = rand(1.2, Math.min(T.fireEvery, 4) + 1.2)
    e.target.r = T.radius
    if (opts.pos) e.pos.copy(opts.pos)
    else spawnAhead(e.pos)
    e.rel.subVectors(e.pos, game.rail)
    // Nasce apontando para o jogador (ou na direção pedida, ex.: saindo do hangar da nave-mãe)
    if (opts.dir) e.dir.copy(opts.dir).normalize()
    else e.dir.set(0, 0, 1)
    e.rvel.copy(e.dir).multiplyScalar(T.speed * 0.5)
    e.vel.copy(game.railVel).add(e.rvel)
    // Onde vai "estacionar" à frente da esquadrilha (o jogador fica perto de z = 0 relativo)
    const far = T.ai === 'standoff'
    e.hold.set(rand(-26, 26), rand(-9, 11), far ? -clamp(T.range * 0.85, 100, 170) : rand(-125, -80))
    if (T.ai === 'strafe') e.hold.set(e.orbitSide * 70, rand(-8, 10), rand(-150, -100))
    e.hold.y = Math.max(e.hold.y, minRelY() + 6)
    e.holdT = far ? rand(16, 24) : T.ai === 'hunt' ? rand(0.8, 1.6) : rand(5, 8)
    e.state = 'approach'
    // Monta o modelo certo neste slot (se mudou de tipo)
    const s = slots.current[i]
    if (s && s.type !== type) s.setType(type)
    // Primeira aparição de um tipo novo: a equipe avisa no rádio
    if (!game.seenEnemies[type]) {
      game.seenEnemies[type] = true
      game.events.push({ type: 'newEnemy', enemy: type })
    }
    return e
  }

  function kill(e, owner) {
    const T = ENEMY_TYPES[e.type]
    e.active = false
    const big = T.hp >= 9
    game.fx.explode(e.pos, { size: T.radius > 3.5 ? 2.6 : big ? 2 : 1.2 })
    if (big) game.fx.shockwave(e.pos, 1.5)
    sfx.explosion(big)
    game.kills++
    if (game.mstats) {
      game.mstats.kills++ // conta para a meta da missão (toda a equipe)
      if (game.stage === 'orbit') game.mstats.orbitKills++
    }
    game.events.push({ type: 'kill' })
    // Online (líder): conta o abate para quem deu o tiro final (net.credit = convidado que acertou)
    if (net.online && (owner === 'player' || owner === 'drone')) {
      const who = net.credit || net.selfId
      net.kills[who] = (net.kills[who] || 0) + 1
    }
    if (owner === 'player' || owner === 'drone') addScore(T.score, 'player')
    else if (owner === 'wing') {
      addScore(T.score, 'wing')
      game.events.push({ type: 'wingKill' })
    }
    // Chance de soltar um power-up (naves grandes quase sempre soltam)
    const r = Math.random()
    if (owner !== 'ram' && (big ? r < 0.75 : r < 0.12)) {
      const roll = Math.random()
      const kind = roll < 0.32 ? 'shield' : roll < 0.58 ? 'weapon' : roll < 0.76 ? 'missile' : roll < 0.9 ? 'bomb' : 'drone'
      game.spawnPickup(kind, e.pos)
    }
  }

  function damage(e, dmg, owner) {
    if (!e.active) return
    e.hp -= dmg
    if (owner === 'player') game.stats.hits++
    game.fx.sparks(e.pos, 'orange', 6)
    sfx.hitEnemy()
    if (e.hp <= 0) kill(e, owner)
  }

  // ---------------- Armas ----------------
  function fire(e) {
    const T = ENEMY_TYPES[e.type]
    muzzle.copy(e.pos).addScaledVector(e.dir, T.radius + 0.6)
    side.crossVectors(e.dir, UP).normalize() // direita da nave inimiga
    switch (T.weapon) {
      case 'single':
      case 'twin':
      case 'triple': {
        // Mira no ponto PREVISTO com um erro aleatório (senão seria impossível desviar)
        leadPoint(muzzle, T.boltSpeed, aim, 0.85)
        aim.x += rand(-2.5, 2.5)
        aim.y += rand(-1.5, 1.5)
        aim.z += rand(-2.5, 2.5)
        const n = T.weapon === 'single' ? 1 : T.weapon === 'twin' ? 2 : 3
        for (let k = 0; k < n; k++) {
          const off = n === 1 ? 0 : (k / (n - 1) - 0.5) * 2 * 1.2 // canhões espalhados na asa
          tmp.copy(muzzle).addScaledVector(side, off)
          desired.subVectors(aim, tmp)
          game.fireEnemyLaser(tmp, desired, T.boltSpeed, 'bolt')
        }
        break
      }
      case 'fan3':
      case 'fan5': {
        // Leque: espalha os tiros girando a direção em torno do "cima" da nave inimiga
        const n = T.weapon === 'fan3' ? 3 : 5
        leadPoint(muzzle, T.boltSpeed, aim, 0.7)
        desired.subVectors(aim, muzzle).normalize()
        for (let k = 0; k < n; k++) {
          const a = (k - (n - 1) / 2) * (n === 3 ? 0.12 : 0.09)
          tmp.copy(desired).applyAxisAngle(UP, a)
          game.fireEnemyLaser(muzzle, tmp, T.boltSpeed, n === 3 ? 'plasma' : 'bolt')
        }
        break
      }
      case 'seeker': {
        // Plasma teleguiado: sai pelas laterais e persegue o jogador
        for (const s of [-1, 1]) {
          tmp.copy(e.pos).addScaledVector(side, s * T.radius)
          desired.copy(side).multiplyScalar(s).addScaledVector(e.dir, 0.6)
          game.fireEnemyLaser(tmp, desired, T.boltSpeed, 'seeker')
        }
        break
      }
      case 'charge':
        // Começa a carregar: trava a mira onde a nave vai estar
        e.charge = CHARGE_TIME
        leadPoint(e.pos, T.boltSpeed, e.lock, 0.6)
        sfx.charge()
        break
      case 'launch':
        // Lança duas naves menores pelas laterais
        for (const s of [-1, 1]) {
          tmp.copy(e.pos).addScaledVector(side, s * 5)
          desired.copy(side).multiplyScalar(s).add(e.dir)
          spawn(T.spawns, { pos: tmp, dir: desired })
        }
        game.fx.sparks(e.pos, 'orange', 10)
        break
      default:
    }
  }

  useEffect(() => {
    game.enemies = pool
    game.spawnEnemy = spawn
    game.damageEnemy = damage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool])

  // ---- Espelho (convidado online) ----
  // Linha do retrato: [i, tipo, px,py,pz, dx,dy,dz, vx,vy,vz, hp, estado, t, carga, lx,ly,lz]
  const rowCache = useRef({ at: -1, rows: [] })
  function enemyRows() {
    const c = rowCache.current
    if (c.at !== net.worldT) {
      c.at = net.worldT
      c.rows = new Array(MAX)
      for (const r of (net.world && net.world.en) || []) c.rows[r[0]] = r
    }
    return c.rows
  }
  function applyRow(e, r, s, dt) {
    if (!r) {
      e.active = false
      return
    }
    // Posição = posição do retrato + velocidade × (tempo desde o retrato)  → movimento contínuo
    const age = Math.min(0.3, performance.now() / 1000 - net.worldT)
    tmp.set(r[2] + r[8] * age, r[3] + r[9] * age, r[4] + r[10] * age)
    if (!e.active || e.type !== r[1] || e.pos.distanceToSquared(tmp) > 400) e.pos.copy(tmp)
    else e.pos.lerp(tmp, damp(14, dt))
    if (!e.active || e.type !== r[1]) {
      e.type = r[1]
      e.bank = 0
      if (s.type !== r[1]) s.setType(r[1])
      e.target.r = ENEMY_TYPES[r[1]].radius
    }
    e.active = true
    prevDir.copy(e.dir)
    e.dir.set(r[5], r[6], r[7]).normalize()
    e.vel.set(r[8], r[9], r[10])
    e.hp = r[11]
    e.state = r[12]
    e.t = r[13]
    e.charge = r[14]
    if (r[14] > 0) e.lock.set(r[15], r[16], r[17])
  }

  useFrame((_, delta) => {
    const dt = frameDt(delta)
    if (!dt) return
    const playing = game.phase === 'playing' && game.stage !== 'entry'
    // Intervalo entre tiros: 50% mais calmo no começo, um pouco mais agressivo a cada missão
    const aggression = 1.5 - Math.min(game.missionIndex, 5) * 0.05
    const surface = game.stage === 'surface'
    // Online (convidado): os inimigos são copiados do retrato do mundo enviado pelo líder
    const mirror = net.mirror
    const rows = mirror ? enemyRows() : null

    for (let i = 0; i < MAX; i++) {
      const e = pool[i]
      const s = slots.current[i]
      if (!s) continue
      const g = s.group.current
      const beam = s.beam.current
      if (mirror) applyRow(e, rows[i], s, dt)
      if (!e.active) {
        if (g) g.visible = false
        if (beam) beam.visible = false
        continue
      }
      const T = ENEMY_TYPES[e.type]
      if (!mirror) {
      e.t += dt
      e.stateT += dt
      prevDir.copy(e.dir)
      toShip.subVectors(game.shipPos, e.pos)
      const dist = toShip.length()
      toShip.divideScalar(dist || 1)
      const speed = T.speed
      const rel = e.rel

      // ================ Comportamento (coordenadas relativas ao trilho) ================
      // Cada estado escolhe uma VELOCIDADE DESEJADA (desired) no referencial do trilho;
      // a velocidade real (rvel) se aproxima dela com lerp → curvas suaves, sem trancos.
      desired.set(0, 0, 0)
      if (e.state === 'approach' || e.state === 'hold') {
        // Ponto de espera com "costura": x += sen(t)·amplitude, y += cos(t)·amplitude/2
        const amp = T.ai === 'standoff' ? 14 : 10
        tmp.copy(e.hold)
        if (e.state === 'hold' && T.ai !== 'strafe') {
          tmp.x += Math.sin(e.t * 0.9 + e.seed) * amp
          tmp.y += Math.cos(e.t * 0.7 + e.seed) * amp * 0.45
        }
        // Velocidade proporcional à distância até o ponto (chega desacelerando)
        desired.subVectors(tmp, rel).multiplyScalar(1.6)
        if (desired.length() > speed) desired.setLength(speed)
        if (e.state === 'approach' && rel.distanceTo(e.hold) < 10) {
          e.state = 'hold'
          e.stateT = 0
        }
        if (e.state === 'hold') {
          if (T.ai === 'strafe') {
            // Corsário: cruza a tela para o outro lado
            desired.set(-e.orbitSide * speed * 0.75, 0, 0)
            if (Math.abs(rel.x) > 80 && Math.sign(rel.x) !== e.orbitSide) e.state = 'exit'
          } else if (e.stateT > e.holdT) {
            e.state = T.ai === 'hunt' ? 'dive' : 'exit'
            e.stateT = 0
          }
        }
      } else if (e.state === 'dive') {
        // Agulha/Enxame: mergulha no jogador (posição relativa da nave = shipPos − trilho)
        tmp.subVectors(game.shipPos, game.rail).sub(rel).normalize().multiplyScalar(speed * 1.25)
        desired.copy(tmp)
      } else if (e.state === 'exit') {
        if (T.ai === 'standoff') desired.set(0, speed * 0.4, -speed) // recua para o fundo
        else desired.set(Math.sign(rel.x || 1) * speed * 0.35, speed * 0.15, speed * 1.1) // passa raspando
      }
      if (rel.y < minRelY() + 4) desired.y = Math.max(desired.y, 12)
      e.rvel.lerp(desired, damp(e.state === 'dive' ? 3 : 2.2, dt))
      rel.addScaledVector(e.rvel, dt)
      rel.y = Math.max(rel.y, minRelY())
      // Mundo = trilho + relativo ;  velocidade no mundo = velocidade do trilho + relativa
      e.pos.addVectors(game.rail, rel)
      e.vel.addVectors(game.railVel, e.rvel)

      // Nariz: olha para o jogador enquanto ataca; nas passadas, aponta para onde está indo
      if (e.state === 'exit' || e.state === 'dive') desired.copy(e.rvel).normalize()
      else desired.copy(toShip).addScaledVector(tmp2.copy(e.rvel).divideScalar(speed), 0.5).normalize()
      if (desired.lengthSq() > 0.5) turnToward(e.dir, desired, T.turn * 2 * dt)

      // ================ Tiro ================
      e.fireT -= dt
      if (playing && e.fireT <= 0 && Number.isFinite(T.fireEvery) && e.charge <= 0) {
        // Caças só atiram com o nariz apontado para o jogador (cone de ~22°);
        // naves de "torre" (standoff) atiram de qualquer ângulo dentro do alcance.
        // Só atira de frente para a esquadrilha (à frente dela) e fora das passadas
        const canFire = (e.state === 'approach' || e.state === 'hold') && rel.z < -35 && rel.z > -320 && e.dir.dot(toShip) > 0.8
        if (canFire) {
          fire(e)
          e.fireT = T.fireEvery * aggression * rand(0.8, 1.3)
        }
      }

      // Ferrão/Arpão carregando: linha de mira vermelha até disparar
      if (e.charge > 0) {
        e.charge -= dt
        if (e.charge <= 0) {
          muzzle.copy(e.pos).addScaledVector(e.dir, 2)
          aim.subVectors(e.lock, muzzle)
          if (playing) {
            game.fireEnemyLaser(muzzle, aim, T.boltSpeed, 'heavy')
            sfx.beam()
          }
        }
      }

      // ================ Colisões ================
      for (const l of game.playerLasers) {
        if (!l.active || l.ghost || l.lastHit === e) continue
        if (segmentSphere(l.prev, l.pos, e.pos, T.radius)) {
          // Hiper-laser atravessa até 2 inimigos
          if (l.pierce > 0) {
            l.pierce--
            l.lastHit = e
          } else {
            l.active = false
          }
          damage(e, l.dmg, l.owner)
          if (!e.active) break
        }
      }
      if (e.active && playing && hitsShip(e.pos, T.radius * 0.6)) {
        damagePlayer(15, 'ram')
        kill(e, 'ram')
      }
      // Passou pela esquadrilha ou saiu de cena: recicla
      if (e.active && (rel.z > 50 || rel.z < -650 || Math.abs(rel.x) > 260)) e.active = false
      if (!e.active) {
        if (g) g.visible = false
        if (beam) beam.visible = false
        continue
      }

      } // fim da lógica (só o líder ou o jogo solo executam)
      // Convidado: trombar num inimigo também machuca a própria nave
      else if (playing && hitsShip(e.pos, T.radius * 0.6)) damagePlayer(15, 'ram')

      // ================ Visual ================
      if (!g) continue
      g.visible = true
      e.obj = g // a câmera de alvo usa o grupo para achar a cabine
      // Nave avariada (menos de 60% da vida) solta fumaça; abaixo de 30%, também labaredas
      if (e.hp < T.hp * 0.6 && T.hp > 1.5) {
        e.smokeT = (e.smokeT || 0) - dt
        if (e.smokeT <= 0) {
          e.smokeT = 0.05
          game.fx.smoke(e.pos, T.scale * 1.6, e.hp < T.hp * 0.3)
        }
      }
      g.position.copy(e.pos)
      // lookAt aponta o +Z do grupo (nariz do modelo) para onde a nave vai
      g.lookAt(tmp.copy(e.pos).add(e.dir))
      // Inclinação na curva: quanto o nariz virou para a direita neste frame
      //   (prevDir × dir)·UP > 0 = curva à esquerda
      const turnRate = tmp.crossVectors(prevDir, e.dir).dot(UP) / dt
      e.bank = lerp(e.bank, clamp(-turnRate * 1.4, -1.1, 1.1), damp(4, dt))
      g.rotateZ(e.bank)
      if (e.state === 'dive') g.rotateZ(e.t * 2.5) // Agulhas giram em espiral no mergulho

      // Linha de mira: cilindro fino do inimigo até o ponto travado, piscando cada vez mais rápido
      if (e.charge > 0 && beam) {
        tmp.subVectors(e.lock, e.pos)
        const len = tmp.length()
        beam.visible = Math.sin(e.charge * (40 - e.charge * 25)) > -0.3
        beam.position.copy(e.pos).addScaledVector(tmp, 0.5)
        beam.quaternion.setFromUnitVectors(UP, tmp.normalize())
        beam.scale.set(1, len, 1)
      } else if (beam) {
        beam.visible = false
      }
    }
  })

  return (
    <>
      {Array.from({ length: MAX }, (_, i) => (
        <Slot key={i} index={i} bind={bind} />
      ))}
    </>
  )
}
