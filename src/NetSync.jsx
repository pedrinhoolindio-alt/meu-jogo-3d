// src/NetSync.jsx
// Sincronização do modo online, a cada quadro:
//  - TODOS: mandam a própria nave (~20×/s) e desenham as naves dos outros jogadores (com o nome em cima)
//  - LÍDER: manda o "retrato do mundo" (~15×/s): trilho, inimigos, naves-mãe, chefes, alvos, placar e eventos
//  - CONVIDADOS: aplicam o retrato (trilho, chefes, alvos, placar), testam os próprios tiros contra os alvos
//    e avisam o líder ("acertei o alvo X")
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { net, send, onNet, REG, PILOT_SHIP, _handlers } from './net'
import { game, damp, segmentSphere, ENEMY_TYPES, MOTHERSHIP_TYPES } from './gameState'
import { Ship } from './models'
import { CAST } from './characters'
import { sfx } from './audio'
import { say } from './radio'
import { ui } from './store'
import { LASER_COLORS } from './Lasers'

const r2 = (v) => Math.round(v * 100) / 100
const r3 = (v) => Math.round(v * 1000) / 1000
const tmp = new THREE.Vector3()
const tmp2 = new THREE.Vector3()
const qA = new THREE.Quaternion()

// ---------------------------------------------------------------------------
// Ganchos instalados no jogo (uma vez por montagem do mundo): o líder registra explosões,
// tiros inimigos e itens para repassar; todos registram os próprios tiros (para os outros verem)
// ---------------------------------------------------------------------------
function installHooks() {
  const fx = game.fx
  if (fx.explode && !fx.explode.__net) {
    const orig = fx.explode
    fx.explode = (pos, opts = {}) => {
      if (net.isHost && net.inGame) net.outEvents.push(['x', r2(pos.x), r2(pos.y), r2(pos.z), opts.size || 1, opts.palette || 'fire'])
      return orig(pos, opts)
    }
    fx.explode.__net = true
    fx.explode.__orig = orig
  }
  if (fx.shockwave && !fx.shockwave.__net) {
    const orig = fx.shockwave
    fx.shockwave = (pos, size = 1) => {
      if (net.isHost && net.inGame) net.outEvents.push(['w', r2(pos.x), r2(pos.y), r2(pos.z), size])
      return orig(pos, size)
    }
    fx.shockwave.__net = true
    fx.shockwave.__orig = orig
  }
  if (game.fireEnemyLaser && !game.fireEnemyLaser.__net) {
    const orig = game.fireEnemyLaser
    game.fireEnemyLaser = (from, dir, speed, kind = 'bolt') => {
      if (net.isHost && net.inGame) {
        // Escolhe um jogador vivo para ser o alvo (não só o líder): se for outro, mira na nave dele
        const ids = Object.keys(net.ships).filter((id) => net.ships[id] && !net.ships[id].dead)
        const pick = Math.floor(Math.random() * (ids.length + 1))
        if (pick < ids.length) {
          const s = net.ships[ids[pick]]
          // ponto previsto = nave do outro jogador + velocidade do trilho × tempo de voo do tiro
          tmp.set(game.rail.x + s.off.x, game.rail.y + s.off.y, game.rail.z)
          tmp.addScaledVector(game.railVel, from.distanceTo(tmp) / Math.max(1, speed))
          dir = new THREE.Vector3().subVectors(tmp, from)
        }
        const d = tmp.copy(dir).normalize()
        net.outEvents.push(['f', r2(from.x), r2(from.y), r2(from.z), r3(d.x), r3(d.y), r3(d.z), speed, kind])
      }
      return orig(from, dir, speed, kind)
    }
    game.fireEnemyLaser.__net = true
    game.fireEnemyLaser.__orig = orig
  }
  if (game.spawnPickup && !game.spawnPickup.__net) {
    const orig = game.spawnPickup
    game.spawnPickup = (type, pos) => {
      if (net.isHost && net.inGame) net.outEvents.push(['p', type, r2(pos.x), r2(pos.y), r2(pos.z)])
      return orig(type, pos)
    }
    game.spawnPickup.__net = true
    game.spawnPickup.__orig = orig
  }
  if (game.firePlayerLaser && !game.firePlayerLaser.__net) {
    const orig = game.firePlayerLaser
    game.firePlayerLaser = (from, dir, opts = {}) => {
      const owner = opts.owner || 'player'
      if (net.inGame && owner === 'player' && net.outShots.length < 24) {
        const d = tmp.copy(dir).normalize()
        net.outShots.push([r2(from.x), r2(from.y), r2(from.z), r3(d.x), r3(d.y), r3(d.z)])
      }
      return orig(from, dir, opts)
    }
    game.firePlayerLaser.__net = true
  }
}

// Eventos do líder aplicados nos convidados (sem repassar de novo)
function applyEvents(list) {
  for (const ev of list || []) {
    const k = ev[0]
    if (k === 'x') {
      const f = game.fx.explode.__orig || game.fx.explode
      f(tmp.set(ev[1], ev[2], ev[3]), { size: ev[4], palette: ev[5] })
      if (ev[4] >= 1) sfx.explosion(ev[4] >= 2)
    } else if (k === 'w') {
      const f = game.fx.shockwave.__orig || game.fx.shockwave
      f(tmp.set(ev[1], ev[2], ev[3]), ev[4])
    } else if (k === 'f') {
      const f = game.fireEnemyLaser && (game.fireEnemyLaser.__orig || game.fireEnemyLaser)
      if (f) f(tmp.set(ev[1], ev[2], ev[3]), tmp2.set(ev[4], ev[5], ev[6]), ev[7], ev[8])
    } else if (k === 'p') {
      const f = game.spawnPickup && (game.spawnPickup.__orig || game.spawnPickup)
      if (f) f(ev[1], tmp.set(ev[2], ev[3], ev[4]))
    } else if (k === 'r') {
      say(ev[1], ev[2], { priority: ev[3] })
    } else if (k === 'b') {
      ui.set({ banner: { ...ev[1], id: Date.now() + Math.random() } })
    }
  }
}

// ---------------------------------------------------------------------------
// Retrato do mundo (líder)
// ---------------------------------------------------------------------------
const targetIds = new WeakMap()
let nextTargetId = 1
function buildWorld() {
  const W = {
    r: [r2(game.rail.x), r2(game.rail.y), r2(game.rail.z)],
    rv: r2(game.railVel.z),
    st: game.stage,
    mt: r2(game.missionTime || 0),
    sc: game.score,
    ms: game.mstats ? [game.mstats.kills, game.mstats.tokens, game.mstats.orbitKills] : null,
    bp: game.bossPhase ? 1 : 0,
    bd: game.bossDefeated ? 1 : 0,
    ed: game.emperorDefeated ? 1 : 0,
    en: [],
    mo: [],
    tg: [],
    rg: [],
    bar: hostBar(),
    ba: game.boss && game.boss.active ? [r2(game.boss.pos.x), r2(game.boss.pos.y), r2(game.boss.pos.z)] : 0,
    k: net.kills,
    ev: net.outEvents.splice(0),
  }
  for (const e of game.enemies || []) {
    if (!e.active) continue
    const c = e.charge > 0
    W.en.push([e.idx, e.type, r2(e.pos.x), r2(e.pos.y), r2(e.pos.z), r3(e.dir.x), r3(e.dir.y), r3(e.dir.z), r2(e.vel.x), r2(e.vel.y), r2(e.vel.z), r2(e.hp), e.state, r2(e.t), c ? r2(e.charge) : 0, c ? r2(e.lock.x) : 0, c ? r2(e.lock.y) : 0, c ? r2(e.lock.z) : 0])
  }
  ;(game.motherships || []).forEach((m, i) => {
    if (!m.active) return
    let bits = 0
    ;(m.turrets || []).forEach((t, k) => t.alive && (bits |= 1 << k))
    W.mo.push([i, m.type, m.state, r2(m.pos.x), r2(m.pos.y), r2(m.pos.z), r3(m.quat.x), r3(m.quat.y), r3(m.quat.z), r3(m.quat.w), r2(m.t), bits, m.reactor && m.reactor.alive ? 1 : 0, r2(m.vel.x), r2(m.vel.y), r2(m.vel.z)])
  })
  // Alvos que não são caças (torres, reatores, chefes, mãos do Imperador)
  net.hostTargets = net.hostTargets || new Map()
  net.hostTargets.clear()
  const list = []
  for (const m of game.motherships || []) if (m.active && m.state === 'fight') for (const t of m.targets || []) if (t.alive) list.push(t)
  const b = game.boss
  if (b && b.active && b.state === 'fight') for (const t of b.targets) if (t.alive) list.push(t)
  const em = game.emperor
  if (em && em.active && em.state === 'fight') for (const t of em.targets) if (t.alive) list.push(t)
  for (const t of list) {
    let id = targetIds.get(t)
    if (!id) targetIds.set(t, (id = nextTargetId++))
    net.hostTargets.set(id, t)
    const v = t.vel || game.railVel
    W.tg.push([id, r2(t.pos.x), r2(t.pos.y), r2(t.pos.z), r2(v.x), r2(v.y), r2(v.z), r2(t.r || 2), t.kind || 'boss'])
  }
  // Objetos 3D espelhados (chefe, Imperador, nave do vilão)
  for (const [key, e] of REG) {
    const o = e.obj
    if (!o) continue
    if (!e.full) {
      W.rg.push([key, o.visible ? 1 : 0])
      continue
    }
    const row = [key, o.visible ? 1 : 0]
    if (o.visible) {
      row.push(r2(o.position.x), r2(o.position.y), r2(o.position.z), r3(o.quaternion.x), r3(o.quaternion.y), r3(o.quaternion.z), r3(o.quaternion.w), r3(o.scale.x), r3(o.scale.y), r3(o.scale.z))
      if (e.extra) row.push(e.extra.get())
    }
    W.rg.push(row)
  }
  return W
}

// Barra do chefe/nave-mãe (mesma regra do HUD), calculada no líder e enviada pronta
function hostBar() {
  const em = game.emperor
  if (em && em.active) return [em.hands.some((h) => h.alive) ? 'IMPERADOR EDUARDO CAVALCANTE · DESTRUA AS MÃOS' : 'IMPERADOR EDUARDO CAVALCANTE · ATAQUE O ROSTO', r3(em.hp())]
  const b = game.boss
  if (b && b.active) return [b.name, r3(b.hp())]
  let best = Infinity
  let out = 0
  for (const ms of game.motherships || []) {
    if (!ms.active || !ms.reactor) continue
    const d = ms.pos.distanceToSquared(game.shipPos)
    if (d < best) {
      best = d
      const T = MOTHERSHIP_TYPES[ms.type]
      const max = T.turrets * T.turretHp + T.reactorHp
      const hp = ms.turrets.reduce((s2, t) => s2 + Math.max(0, t.hp), 0) + Math.max(0, ms.reactor.hp)
      out = [T.name.toUpperCase() + (ms.turrets.some((t) => t.alive) ? ' · DESTRUA AS TORRES' : ' · REATOR EXPOSTO'), r3(hp / max)]
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Convidado: aplica o retrato
// ---------------------------------------------------------------------------
const proxyMap = new Map()
function applyWorldOnce(W) {
  // Valores de jogo (HUD, meta, prazo)
  game.score = W.sc
  game.missionTime = W.mt
  if (game.mstats && W.ms) {
    game.mstats.kills = W.ms[0]
    game.mstats.tokens = W.ms[1]
    game.mstats.orbitKills = W.ms[2]
  }
  game.bossPhase = !!W.bp
  game.bossDefeated = !!W.bd
  game.emperorDefeated = !!W.ed
  net.kills = W.k || {}
  net.hud.bar = W.bar || null
  if (game.boss) {
    game.boss.active = !!W.ba
    if (W.ba) game.boss.pos.set(W.ba[0], W.ba[1], W.ba[2])
  }
  // Alvos-procuração: o tiro do convidado acerta aqui e o líder aplica o dano
  const seen = new Set()
  for (const t of W.tg) {
    let p = proxyMap.get(t[0])
    if (!p) {
      const id = t[0]
      p = {
        id,
        pos: new THREE.Vector3(),
        snap: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        r: 2,
        kind: 'boss',
        alive: true,
        hit(d) {
          game.fx.sparks(p.pos, 'orange', 6)
          sfx.hitEnemy()
          send('hit', { id, d })
        },
      }
      proxyMap.set(id, p)
      p.pos.set(t[1], t[2], t[3])
    }
    p.snap.set(t[1], t[2], t[3])
    p.vel.set(t[4], t[5], t[6])
    p.r = t[7]
    p.kind = t[8]
    p.alive = true
    seen.add(t[0])
  }
  for (const [id, p] of proxyMap) if (!seen.has(id)) proxyMap.delete(id), (p.alive = false)
  net.proxies = [...proxyMap.values()]
  applyEvents(W.ev)
}

function applyRegistry(dt) {
  const W = net.world
  if (!W) return
  for (const row of W.rg) {
    const e = REG.get(row[0])
    if (!e || !e.obj) continue
    const o = e.obj
    o.visible = !!row[1]
    if (!e.full || !row[1] || row.length < 12) continue
    tmp.set(row[2], row[3], row[4])
    if (o.position.distanceToSquared(tmp) > 2500) o.position.copy(tmp)
    else o.position.lerp(tmp, damp(12, dt))
    o.quaternion.slerp(qA.set(row[5], row[6], row[7], row[8]), damp(12, dt))
    o.scale.set(row[9], row[10], row[11])
    if (e.extra && row.length > 12) e.extra.set(row[12])
  }
}

// Tiros do convidado contra caças e alvos-procuração (o líder confirma o dano)
function guestLaserHits() {
  const targets = []
  for (const e of game.enemies || []) if (e.active) targets.push(e.target)
  for (const p of net.proxies || []) if (p.alive) targets.push(p)
  for (const l of game.playerLasers || []) {
    if (!l.active || l.ghost) continue
    for (const t of targets) {
      if (t === l.lastHit) continue
      const r = t.kind === 'enemy' ? ENEMY_TYPES[t.ref.type].radius : t.r
      if (segmentSphere(l.prev, l.pos, t.pos, r)) {
        if (l.pierce > 0) {
          l.pierce--
          l.lastHit = t
        } else l.active = false
        t.hit(l.dmg, l.owner)
        if (!l.active) break
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Nave de outro jogador
// ---------------------------------------------------------------------------
function RemoteShip({ id }) {
  const g = useRef()
  const bank = useRef()
  const s = net.ships[id]
  const [char, setChar] = useState(s ? s.char : null)
  useFrame((_, delta) => {
    const sh = net.ships[id]
    if (!sh || !g.current) return
    if (sh.char !== char) setChar(sh.char)
    const dt = Math.min(delta, 0.1)
    sh.off.lerp(sh.offT, damp(12, dt))
    sh.quat.slerp(sh.quatT, damp(12, dt))
    g.current.visible = !sh.dead && game.stage !== 'entry'
    g.current.position.set(game.rail.x + sh.off.x, game.rail.y + sh.off.y, game.rail.z)
    g.current.quaternion.copy(sh.quat)
    bank.current.rotation.z = THREE.MathUtils.lerp(bank.current.rotation.z, sh.bank, damp(10, dt))
  })
  const P = CAST[char] || { name: '?', color: '#fff' }
  return (
    <group ref={g}>
      <group ref={bank}>{char && <Ship kind={PILOT_SHIP[char] || 'janiele'} scale={0.55} flipped />}</group>
      <Html position={[0, 2.6, 0]} center distanceFactor={9} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
        <div className="net-tag" style={{ '--c': P.color }}>
          {P.name}
        </div>
      </Html>
    </group>
  )
}

export default function NetSync() {
  const st = useRef({ worldT: 0, shipT: 0, lastWorld: -1 })
  const [ids, setIds] = useState([])

  // Convidado: aplica o retrato assim que chega; líder: recebe acertos e cápsulas dos convidados
  useEffect(() => {
    const unsub = []
    const onWorld = (W) => applyWorldOnce(W)
    const onHit = (d, from) => {
      if (!net.isHost) return
      let t = null
      if (typeof d.id === 'string' && d.id[0] === 'e') {
        const e = game.enemies[Number(d.id.slice(1))]
        if (e && e.active) t = e.target
      } else t = net.hostTargets && net.hostTargets.get(d.id)
      if (!t || t.alive === false) return
      net.credit = from
      t.hit(Math.min(Number(d.d) || 1, 30), 'player')
      net.credit = null
    }
    const onShots = (shots) => {
      // Tiros dos outros jogadores: só visuais (verdes), não causam dano neste navegador
      if (!game.firePlayerLaser) return
      for (const s of shots) game.firePlayerLaser(tmp.set(s[0], s[1], s[2]), tmp2.set(s[3], s[4], s[5]), { owner: 'ghost', dmg: 0, color: LASER_COLORS.ghost })
    }
    const onTok = () => {
      if (!net.isHost || !game.mstats) return
      game.mstats.tokens++
      game.score += 150
      game.events.push({ type: 'token' })
    }
    onNet('world', onWorld)
    onNet('hit', onHit)
    onNet('shots', onShots)
    onNet('tok', onTok)
    unsub.push(['world', onWorld], ['hit', onHit], ['shots', onShots], ['tok', onTok])
    return () => {
      // remove os ouvintes desta montagem (o mundo é remontado a cada missão)
      for (const [type, cb] of unsub) {
        const arr = netHandlers(type)
        const k = arr.indexOf(cb)
        if (k >= 0) arr.splice(k, 1)
      }
    }
  }, [])

  useFrame((_, delta) => {
    if (!net.inGame) return
    installHooks()
    const now = performance.now() / 1000
    const s = st.current
    const dt = Math.min(delta, 0.1)

    // Lista de naves remotas para desenhar
    const cur = Object.keys(net.ships).filter((id) => id !== net.selfId)
    if (cur.join() !== ids.join()) setIds(cur)

    // ---- Minha nave → todos (20×/s) ----
    if (now - s.shipT > 0.05) {
      s.shipT = now
      const so = game.shipObj
      const q = so ? so.quaternion : qA.identity()
      send('ship', {
        o: [r2(game.offset.x), r2(game.offset.y)],
        q: [r3(q.x), r3(q.y), r3(q.z), r3(q.w)],
        b: r2(game.bankObj ? game.bankObj.rotation.z : 0),
        bo: !!game.boosting,
        dd: game.phase === 'dying',
        sh: Math.round(game.shield),
        c: net.me.char,
        sh2: net.outShots.length ? net.outShots.splice(0) : undefined,
      })
    }

    if (net.isHost) {
      // ---- Retrato do mundo → convidados (15×/s) ----
      if (now - s.worldT > 0.066) {
        s.worldT = now
        send('world', buildWorld())
      }
      return
    }

    // ---- Convidado ----
    const W = net.world
    if (!W) return
    // Trilho do líder (a esquadrilha anda junta). Na cinemática de entrada, cada um roda a própria.
    if (game.stage !== 'entry' && W.st !== 'entry') {
      const age = Math.min(0.3, now - net.worldT)
      tmp.set(W.r[0], W.r[1], W.r[2] + W.rv * age)
      if (game.rail.distanceToSquared(tmp) > 400) game.rail.copy(tmp)
      else game.rail.lerp(tmp, damp(10, dt))
      game.railVel.set(0, 0, W.rv)
    }
    // Alvos-procuração andam com a própria velocidade entre um retrato e outro
    const age = Math.min(0.3, now - net.worldT)
    for (const p of net.proxies || []) p.pos.lerp(tmp.copy(p.snap).addScaledVector(p.vel, age), damp(12, dt))
    applyRegistry(dt)
    guestLaserHits()
  })

  return (
    <>
      {ids.map((id) => (
        <RemoteShip key={id} id={id} />
      ))}
    </>
  )
}

// acesso à lista de ouvintes (para remover na desmontagem)
function netHandlers(type) {
  return (_handlers[type] = _handlers[type] || [])
}
