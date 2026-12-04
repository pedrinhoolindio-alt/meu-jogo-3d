// src/Player.jsx
// Nave do jogador no estilo ON-RAILS (Star Fox): a esquadrilha avança sozinha pelo trilho e o
// jogador move a nave num quadrado em volta dele (mouse, WASD/setas ou joystick). A câmera vai atrás.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game, CONFIG, BOUNDS, damp, bestTarget } from './gameState'
import { M, Ship } from './models'
import Cockpit from './Cockpit'
import Ribbon from './Ribbon'
import { net, PILOT_SHIP } from './net'
import { sfx, setEngine } from './audio'
import { arriveSurface, finishEntry } from './flow'
import { updateCine } from './cine'

const { lerp, clamp, smoothstep } = THREE.MathUtils

// Vetores/quaternions reutilizados (criar objetos dentro do useFrame gera lixo para o GC a cada frame)
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const WORLD_UP = new THREE.Vector3(0, 1, 0)
const qTmp = new THREE.Quaternion()
const qTmp2 = new THREE.Quaternion()
const fwd = new THREE.Vector3()
const up = new THREE.Vector3()
const right = new THREE.Vector3()
const tmp = new THREE.Vector3()
const tmp2 = new THREE.Vector3()
const desired = new THREE.Vector3()
const lookM = new THREE.Matrix4()
const qEuler = new THREE.Euler()
const aimDir = new THREE.Vector3()
const AIM_Z = 110 // distância à frente (no eixo do trilho) onde fica o plano da mira
const camRel = new THREE.Vector3(0, 3.1, 12.5) // câmera relativa ao trilho (on-rails)
const Z = new THREE.Vector3(0, 0, 1)
const qRoll = new THREE.Quaternion()
// Visões da câmera (tecla T / botão VISÃO): perseguição, de dentro da nave e distante
const COCKPIT_EYE = new THREE.Vector3(0, 0.62, -0.9) // olhos do piloto, no espaço da nave
const FAR_OFFSET = new THREE.Vector3(0, 6.5, 27)
let lastEngine = -1
let wasOrbit = false

// Curva "ease in-out": começa e termina devagar (usada no giro evasivo)
const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2)


// Bainha de plasma da reentrada: casca com brilho na borda (efeito Fresnel)
const plasmaVertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`
const plasmaFragment = /* glsl */ `
  uniform float intensity;
  uniform float time;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4);
    float flicker = 0.85 + 0.15 * sin(time * 40.0 + vN.x * 9.0);
    vec3 col = mix(vec3(4.0, 1.3, 0.3), vec3(4.0, 3.4, 2.6), rim);
    gl_FragColor = vec4(col * rim * intensity * flicker, rim * intensity);
  }
`

export default function Player() {
  const ship = useRef()
  const bank = useRef() // grupo interno: inclinação visual nas curvas + giro de 360° no barrel roll
  const crosshair = useRef()
  const crossMats = useRef([])
  const flames = useRef([])
  const plasma = useRef()
  const cockpit = useRef()
  const turn = useRef({ x: 0, y: 0 }) // comando de curva suavizado (-1..1)

  const plasmaUniforms = useMemo(() => ({ intensity: { value: 0 }, time: { value: 0 } }), [])
  const green = useMemo(() => new THREE.Color('#4cff7a'), [])
  const red = useMemo(() => new THREE.Color('#ff4a3a'), [])

  useFrame((state, delta) => {
    game.camera = state.camera
    if (game.phase === 'paused') return
    const s = ship.current
    game.shipObj = s // (online: a orientação da nave é enviada aos outros jogadores)
    game.bankObj = bank.current
    const cam = state.camera
    // Câmera 360° (hangar e modo foto): a OrbitControls controla a câmera; a nave fica parada
    if (game.phase === 'hangar' || game.phase === 'photo') {
      wasOrbit = true
      return
    }
    // Voltando do 360°: a câmera "voa" suavemente de onde estava até a posição de perseguição
    if (wasOrbit) {
      wasOrbit = false
      camRel.subVectors(cam.position, game.rail)
      cam.up.copy(Y)
    }
    // Trava o delta: evita "teleporte" ao voltar de outra aba.
    // O mínimo de 0.0001 evita dividir por zero no 1º frame (delta = 0 → velocidade NaN → nave some)
    const raw = Math.min(Math.max(delta, 0.0001), 0.05)
    const dt = raw * game.timeScale
    const k = game.keys
    // Nova missão: volta a nave para o centro da arena, nivelada, apontando para −Z
    if (game.resetShip) {
      game.resetShip = false
      game.rail.set(0, 0, 0)
      game.offset.set(0, 0)
      game.target.set(0, 0)
      s.position.set(0, 0, 0)
      s.quaternion.identity()
      turn.current.x = turn.current.y = 0
      camRel.copy(CONFIG.cameraOffset)
    }
    const playing = game.phase === 'playing'
    const entering = playing && game.stage === 'entry'

    if (game.phase === 'title' || game.phase === 'lobby') {
      // Na tela de título a nave só "flutua" sobre a Terra
      const t = state.clock.elapsedTime
      s.position.set(Math.sin(t * 0.5) * 1.2, Math.sin(t * 0.8) * 0.5 - 0.5, 0)
      s.quaternion.identity()
      bank.current.rotation.set(Math.sin(t * 0.8) * 0.05, 0, Math.sin(t * 0.5) * -0.15)
      game.boosting = false
      game.speed = 0
    } else if (game.phase === 'briefing' || game.phase === 'debrief') {
      // Congelado entre missões
    } else {
      // ======================= 1) COMANDOS =======================
      // ON-RAILS (estilo Star Fox): a esquadrilha avança sozinha pelo "trilho" (game.rail) e o
      // jogador só move a nave dentro de um quadrado imaginário em volta dele (BOUNDS).
      if (playing && !entering) {
        const kx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0)
        const ky = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0)
        // Poder "Teorema de Salsa" do Imperador: esquerda e direita ficam invertidas
        const inv = game.invertX > 0 ? -1 : 1
        const sx = (kx + (game.stickX || 0)) * inv
        const sy = ky + (game.stickY || 0)
        if (game.mouseActive) {
          // Mouse: a posição na tela (-1..1) vira direto a posição desejada no quadrado
          game.target.set(game.mouse.x * BOUNDS.x * inv, game.mouse.y * BOUNDS.y)
        }
        // Teclado / joystick: empurram o alvo a 22 unidades por segundo
        game.target.x = clamp(game.target.x + sx * 22 * dt, -BOUNDS.x, BOUNDS.x)
        game.target.y = clamp(game.target.y + sy * 22 * dt, -BOUNDS.y, BOUNDS.y)
      }
      // A nave persegue o alvo com lerp (damp): quanto maior o 6, mais "nervosa"
      const ox = game.offset.x
      const oy = game.offset.y
      game.offset.x = lerp(ox, game.target.x, damp(6, dt))
      game.offset.y = lerp(oy, game.target.y, damp(6, dt))
      // Velocidade lateral/vertical da nave dentro do quadrado (usada para inclinar)
      const vx = (game.offset.x - ox) / dt
      const vy = (game.offset.y - oy) / dt
      turn.current.x = lerp(turn.current.x, clamp(vx / 14, -1, 1), damp(8, dt))
      turn.current.y = lerp(turn.current.y, clamp(vy / 10, -1, 1), damp(8, dt))
      game.outOfBounds = false
      game.lowAltitude = false

      // ---------------- Turbo (Shift / Touch) ----------------
      // Poder "Não tão fazendo nada": turbo travado enquanto durar
      const wantBoost = playing && !entering && !(game.boostLock > 0) && (k.ShiftLeft || k.ShiftRight || game.touchBoost) && game.boost > 0.05
      game.boosting = wantBoost
      game.boost = clamp(game.boost + (wantBoost ? -CONFIG.boostDrain : CONFIG.boostRegen) * dt, 0, 1)

      // ---------------- Giro evasivo (Q/E) ----------------
      if (game.rollCooldown > 0) game.rollCooldown -= dt
      if (playing && !entering && game.rollRequest && game.rollTimer <= 0 && game.rollCooldown <= 0) {
        game.rollTimer = CONFIG.rollDuration
        game.rollDir = game.rollRequest
        game.rollCooldown = CONFIG.rollDuration + CONFIG.rollCooldown
        sfx.roll()
      }
      game.rollRequest = 0

      // ---------------- Escudo se recupera sozinho (3 s sem levar dano) ----------------
      if (playing) {
        game.hurtT = (game.hurtT || 0) + dt
        if (game.hurtT > 3 && game.shield > 0) game.shield = Math.min(CONFIG.maxShield, game.shield + CONFIG.shieldRegen * dt)
        // Escudo baixo: a nave solta fumaça (e fogo abaixo de 20%) pelo motor
        if (game.shield < 40 && game.view !== 'cockpit') {
          game.smokeT = (game.smokeT || 0) - dt
          if (game.smokeT <= 0) {
            game.smokeT = 0.045
            game.fx.smoke(tmp.copy(game.shipPos).add(tmp2.set((Math.random() - 0.5) * 0.8, 0, 1.2)), 0.7, game.shield < 20)
          }
        }
      }

      // ======================= 2) TRILHO =======================
      // O trilho anda para −Z: trilho.z −= velocidade · dt  (turbo = mais rápido)
      const entryBoost = entering && game.entryT < 3.6 ? 130 : 0
      const flying = playing || (net.inGame && game.phase === 'dying') // online: a esquadrilha não para se você cair
      const targetSpeed = flying ? entryBoost || (game.boosting ? CONFIG.boostSpeed : CONFIG.flySpeed) : 0
      game.speed = lerp(game.speed, targetSpeed, damp(entering ? 1.2 : 2.5, dt))
      game.railVel.set(0, 0, -game.speed)
      // Online (convidado): o trilho vem do líder (NetSync); só na cinemática de entrada cada um anda sozinho
      if (!net.mirror || entering) game.rail.addScaledVector(game.railVel, dt)

      // ======================= 3) ROTAÇÃO =======================
      // Arfagem e guinada leves na direção do movimento (a mira continua à frente)
      const q = s.quaternion
      if (!entering) {
        // O nariz aponta para a mira (guinada = atan2(−dx, −dz), arfagem = atan2(dy, distância horizontal))
        const dx = game.aim.x - s.position.x
        const dy = game.aim.y - s.position.y
        const dz = game.aim.z - s.position.z
        const yaw = clamp(Math.atan2(-dx, -dz), -0.6, 0.6)
        const pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.45, 0.45)
        qEuler.set(pitch + turn.current.y * 0.08, yaw - turn.current.x * 0.06, 0, 'YXZ')
        qTmp.setFromEuler(qEuler)
        q.slerp(qTmp, damp(8, dt))
      } else {
        // ======================= CINEMÁTICA DE ENTRADA NA ATMOSFERA =======================
        game.entryT += raw
        const t = game.entryT
        if (t < 3.6) {
          // Mergulha: nariz para baixo e o trilho desce rumo ao planeta
          qEuler.set(-0.55 * smoothstep(t, 0, 1.2), 0, 0, 'YXZ')
          qTmp.setFromEuler(qEuler)
          q.slerp(qTmp, damp(3, raw))
          game.rail.y -= 70 * smoothstep(t, 0.4, 1.4) * raw
          game.offset.lerp(tmp2.set(0, 0, 0), damp(2, raw))
          game.shake = Math.max(game.shake, smoothstep(t, 1.2, 3.2) * 0.9)
          if (Math.random() < 0.6) game.fx.sparks(tmp.copy(s.position).addScaledVector(fwd.set(0, 0, 1).applyQuaternion(q), 3), 'orange', 1)
        } else if (!game.arrived) {
          // No auge do clarão: troca o cenário para a superfície (o fade esconde o corte)
          game.arrived = true
          arriveSurface()
          game.rail.set(0, game.ground + CONFIG.railAltitude, CONFIG.surfaceStartZ)
          game.offset.set(0, 0)
          game.target.set(0, 0)
          q.setFromAxisAngle(X, -0.12)
          camRel.copy(CONFIG.cameraOffset)
        }
        if (t >= CONFIG.entryDuration) {
          game.arrived = false
          finishEntry()
        }
      }

      // ======================= 4) POSIÇÃO =======================
      // nave = trilho + deslocamento dentro do quadrado (+ deslize lateral do giro evasivo)
      if (game.rollTimer > 0) game.offset.x = clamp(game.offset.x + game.rollDir * 9 * dt, -BOUNDS.x, BOUNDS.x)
      s.position.set(game.rail.x + game.offset.x, game.rail.y + game.offset.y, game.rail.z)
      fwd.set(0, 0, -1).applyQuaternion(q)
      game.shipVel.copy(game.railVel)

      // ======================= 5) INCLINAÇÃO VISUAL =======================
      // Inclina as asas para dentro da curva (roll) ao mover para os lados
      const rt = damp(6, dt)
      const b = bank.current
      b.rotation.x = lerp(b.rotation.x, turn.current.y * 0.12, rt)
      // + inclinação nas curvas da rota sobre Fortaleza (game.railTurn = rad/s; positivo = virando à esquerda)
      const routeBank = game.stage === 'surface' ? clamp((game.railTurn || 0) * 2.2, -0.5, 0.5) : 0
      let roll = lerp(b.userData.roll || 0, -turn.current.x * 0.7 + routeBank, rt)
      b.userData.roll = roll
      if (game.rollTimer > 0) {
        game.rollTimer -= dt
        const p = 1 - Math.max(0, game.rollTimer) / CONFIG.rollDuration
        roll += -game.rollDir * Math.PI * 2 * easeInOut(p)
      }
      b.rotation.z = roll
    }

    // Velocidade relativa (efeitos de turbo, rastros de velocidade)
    game.worldMul = lerp(game.worldMul, game.boosting ? 1.8 : 1, damp(3, raw))

    // Pisca enquanto está invulnerável; some quando é destruída
    const dead = game.phase === 'dying' || game.phase === 'gameover'
    const blink = playing && !entering && game.invuln > 0 && Math.floor(state.clock.elapsedTime * 20) % 2 === 0
    s.visible = !dead && !blink

    // Publica para os outros sistemas
    game.shipPos.copy(s.position)
    game.shipQuat.copy(s.quaternion)
    game.shipQuatInv.copy(s.quaternion).invert()
    game.shipFwd.set(0, 0, -1).applyQuaternion(s.quaternion)
    game.shipUp.set(0, 1, 0).applyQuaternion(s.quaternion)

    // ======================= 5) MIRA LIVRE =======================
    // A mira não fica presa ao nariz: dá para atirar em naves no canto da tela.
    //  - Mouse: a mira vai exatamente onde está o ponteiro. Raio da câmera pelo ponteiro:
    //      dir = desprojetar(mouse) − câmera ;  ponto = câmera + dir · t, com t tal que z = trilho.z − 110
    //  - Teclado / joystick: a mira acompanha a nave, ampliada (deslocamento × 3,5)
    if (game.mouseActive) {
      aimDir.set(game.mouse.x, game.mouse.y, 0.5).unproject(cam).sub(cam.position).normalize()
      const t = aimDir.z < -0.05 ? (game.rail.z - AIM_Z - cam.position.z) / aimDir.z : 120
      game.aim.copy(cam.position).addScaledVector(aimDir, t)
    } else {
      game.aim.set(game.offset.x * 3.5, game.offset.y * 3, -AIM_Z).add(game.rail)
    }
    crosshair.current.position.copy(game.aim)
    // Direção nave → mira (o nariz e os canhões apontam para ela)
    aimDir.subVectors(game.aim, game.shipPos).normalize()
    // Mira automática: inimigo num cone de ~13° em volta da mira recebe o tiro com "lead" (previsão):
    //   ponto = alvo + velocidade_do_alvo · (distância / velocidade_do_laser)
    game.assist = null
    if (playing && !entering) {
      const t = bestTarget(game.shipPos, aimDir, Math.cos(CONFIG.assistAngle), CONFIG.assistRange)
      if (t) {
        game.assist = t
        const time = t.pos.distanceTo(game.shipPos) / CONFIG.laserSpeed
        game.aim.copy(t.pos)
        if (t.vel) game.aim.addScaledVector(t.vel, time)
      }
    }
    crosshair.current.quaternion.copy(cam.quaternion) // billboard: sempre de frente para a câmera
    crosshair.current.visible = playing && !entering
    crosshair.current.scale.setScalar(1.6 * (1 + game.hitMarker * 0.35))
    for (const m of crossMats.current) if (m) m.color.copy(game.assist ? red : green)

    // ======================= 6) CÂMERA =======================
    const back = game.lookBack && playing
    // Dentro da nave só durante o voo (no menu e entre missões fica a visão de fora)
    const inside = game.view === 'cockpit' && !back && game.phase !== 'title' && !dead
    // Tremor de tela: deslocamento aleatório proporcional a shake² (cai rápido)
    game.shake = Math.max(0, game.shake - raw * 1.6)
    const sh = game.shake * game.shake * (inside ? 0.25 : 0.6)
    if (inside) {
      // ---- Visão de DENTRO da nave ----
      // Câmera presa aos olhos do piloto: posição = nave + rotação · olhos.
      // Rotação = a da nave + parte da inclinação das curvas e o giro completo do barrel roll
      const b = bank.current
      const barrel = b.rotation.z - (b.userData.roll || 0)
      qRoll.setFromAxisAngle(Z, (b.userData.roll || 0) * 0.35 + barrel)
      cam.quaternion.copy(s.quaternion).multiply(qRoll)
      tmp.copy(COCKPIT_EYE).applyQuaternion(s.quaternion).add(s.position)
      cam.position.set(tmp.x + (Math.random() - 0.5) * sh, tmp.y + (Math.random() - 0.5) * sh, tmp.z + (Math.random() - 0.5) * sh)
      cam.up.set(0, 1, 0).applyQuaternion(cam.quaternion)
      camRel.subVectors(tmp, game.rail) // ao voltar para fora, a câmera sai suavemente daqui
    } else {
      // Câmera em coordenadas RELATIVAS ao trilho (assim ela não fica para trás com a velocidade):
      // segue só uma parte do deslocamento da nave no quadrado → a nave "passeia" pela tela
      const o = game.offset
      const cinema = game.view === 'cinema' && !entering
      if (back) tmp.set(o.x, o.y + 3.4, -15)
      else if (game.view === 'far') tmp.set(o.x * 0.35, o.y * 0.35 + 7, 27)
      else if (cinema) {
        // ---- Visão CINEMA: câmera colada na nave, girando devagar entre a traseira e a lateral ----
        // ângulo em radianos em volta da nave (0 = atrás); raio de ~5 unidades → dá para ver o piloto
        const t = state.clock.elapsedTime
        const co = game.cineOverride // (depuração: fixa ângulo/raio/altura)
        const ang = co ? co[0] : Math.sin(t * 0.16) * 1.25
        const rad = co ? co[1] : 3.9 + Math.sin(t * 0.11) * 0.6
        const hgt = co ? co[2] : 1.05 + Math.sin(t * 0.23) * 0.35
        tmp.set(o.x + Math.sin(ang) * rad, o.y + hgt, Math.cos(ang) * rad)
      }
      else tmp.set(o.x * 0.55, o.y * 0.55 + CONFIG.cameraOffset.y, CONFIG.cameraOffset.z)
      if (entering && game.entryT < 3.6) tmp.y += 4 * smoothstep(game.entryT, 0, 1.5) // sobe para ver o mergulho
      // lerp = atraso que dá "peso" ao movimento
      camRel.lerp(tmp, damp(back ? 8 : cinema ? 3 : 5, raw))
      cam.position.set(
        game.rail.x + camRel.x + (Math.random() - 0.5) * sh,
        game.rail.y + camRel.y + (Math.random() - 0.5) * sh,
        game.rail.z + camRel.z + (Math.random() - 0.5) * sh
      )
      cam.up.set(0, 1, 0)
      if (back) tmp.copy(s.position).add(tmp2.set(0, 0, 40))
      else if (cinema) tmp.copy(s.position).add(tmp2.set(0, 0.2, -0.6))
      else tmp.set(o.x * 0.85, o.y * 0.85, game.view === 'far' ? -60 : -30).add(game.rail)
      if (entering && game.entryT < 3.6) tmp.y -= 18 * smoothstep(game.entryT, 0, 1.5)
      cam.lookAt(tmp)
    }
    // Cabine: acompanha a câmera; a nave por fora some (a câmera está dentro dela)
    const ck = cockpit.current
    ck.visible = inside
    if (inside) {
      ck.position.copy(cam.position)
      ck.quaternion.copy(cam.quaternion)
    }
    bank.current.visible = !inside

    // ---- Câmera cinematográfica dos chefes (cine.js) assume a câmera enquanto a cena dura ----
    const cinePlaying = updateCine(cam, raw, s.position)
    if (cinePlaying) {
      ck.visible = false
      bank.current.visible = true
      crosshair.current.visible = false
      camRel.subVectors(cam.position, game.rail) // ao acabar, a câmera volta suavemente para trás da nave
    }

    // Campo de visão abre no turbo (sensação de velocidade)
    const targetFov = game.boosting || (entering && game.entryT < 3.6) ? 84 : inside ? 76 : 70
    if (!cinePlaying && Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = lerp(cam.fov, targetFov, damp(4, raw))
      cam.updateProjectionMatrix()
    }

    // Bainha de plasma da reentrada
    const pi = entering ? smoothstep(game.entryT, 0.6, 2.6) * (1 - smoothstep(game.entryT, 3.4, 4.2)) : 0
    plasmaUniforms.intensity.value = pi
    plasmaUniforms.time.value = state.clock.elapsedTime
    plasma.current.visible = pi > 0.01

    // ---------------- Motores ----------------
    // Som do motor: só atualiza quando o estado muda (ligado / turbo)
    const engState = (playing ? 1 : 0) + (game.boosting ? 2 : 0)
    if (engState !== lastEngine) {
      lastEngine = engState
      setEngine(playing, game.boosting)
    }
    // Chamas tremulam; no turbo ficam bem mais longas (unidades do modelo)
    M.flame.opacity = game.boosting ? 0.8 : 0.55
    const len = (game.boosting ? 3.8 : 1.4) * (0.85 + Math.random() * 0.3)
    for (const f of flames.current) if (f) f.scale.y = len
  })

  return (
    <>
      <group ref={ship}>
        <group ref={bank}>
          {/* Nave HD (modelo 3D gerado da arte do Pedro); nariz para −Z */}
          <Ship kind={(net.online && PILOT_SHIP[net.me.char]) || "player"} scale={0.55} flipped flames={flames} />
          {/* Rastros de vapor nas pontas das asas */}
          <Ribbon offset={[-2.1, -0.1, 0.9]} width={0.07} />
          <Ribbon offset={[2.1, -0.1, 0.9]} width={0.07} />
        </group>
        {/* Bainha de plasma (só aparece na entrada da atmosfera) */}
        <mesh ref={plasma} position={[0, 0, -0.5]} scale={[3.6, 2.4, 7]} visible={false}>
          <sphereGeometry args={[1, 32, 16]} />
          <shaderMaterial
            vertexShader={plasmaVertex}
            fragmentShader={plasmaFragment}
            uniforms={plasmaUniforms}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      <Cockpit ref={cockpit} />

      {/* ===== MIRA ===== (verde = livre, vermelha = alvo travado pela mira automática) */}
      <group ref={crosshair}>
        <mesh renderOrder={999}>
          <ringGeometry args={[0.9, 1.05, 32]} />
          <meshBasicMaterial ref={(m) => (crossMats.current[0] = m)} color="#4cff7a" transparent opacity={0.85} depthTest={false} toneMapped={false} fog={false} />
        </mesh>
        <mesh renderOrder={999}>
          <ringGeometry args={[0.12, 0.2, 16]} />
          <meshBasicMaterial ref={(m) => (crossMats.current[1] = m)} color="#4cff7a" transparent opacity={0.85} depthTest={false} toneMapped={false} fog={false} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} renderOrder={999} rotation={[0, 0, (i * Math.PI) / 2]} position={[Math.cos((i * Math.PI) / 2) * 1.35, Math.sin((i * Math.PI) / 2) * 1.35, 0]}>
            <planeGeometry args={[0.45, 0.08]} />
            <meshBasicMaterial ref={(m) => (crossMats.current[2 + i] = m)} color="#4cff7a" transparent opacity={0.85} depthTest={false} toneMapped={false} fog={false} />
          </mesh>
        ))}
      </group>
    </>
  )
}
