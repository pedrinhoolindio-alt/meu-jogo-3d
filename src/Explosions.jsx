// src/Explosions.jsx
// Efeitos de partículas "de cinema":
//  - FOGO: bolas de fogo com textura turbulenta (branco-amarelo quente → laranja → vermelho escuro)
//  - FUMAÇA: nuvens escuras que crescem e sobem devagar depois do fogo
//  - FAÍSCAS: riscos esticados na direção do movimento (motion blur)
//  - DESTROÇOS: pedaços de casco girando, cada um soltando fogo e fumaça
//  - CLARÃO + ONDA DE CHOQUE
// Todas as partículas são "billboards" (sempre de frente para a câmera) desenhadas num único draw call
// por tipo (InstancedBufferGeometry + shader próprio).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game, frameDt, rand } from './gameState'

const RINGS = 10
const MAX_DEBRIS = 70
const col = new THREE.Color()
const dir = new THREE.Vector3()
const tmp = new THREE.Vector3()
const dummy = new THREE.Object3D()

// ---------------------------------------------------------------------------
// Texturas geradas em canvas (fogo turbulento, fumaça fofa e faísca)
// ---------------------------------------------------------------------------
function canvasTex(draw, size = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  draw(g, size)
  // Máscara redonda: garante borda 100% transparente (sem "quadrado" aparecendo)
  g.globalCompositeOperation = 'destination-in'
  const m = g.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size / 2)
  m.addColorStop(0, 'rgba(0,0,0,1)')
  m.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = m
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
function puff(g, S, blobs, alphaMax, color, seed) {
  let a = seed
  const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < blobs; i++) {
    // Bolhas distribuídas mais no centro (raio ~ rnd²) → borda irregular e "fofa"
    const ang = rnd() * Math.PI * 2
    const rr = rnd() * rnd() * S * 0.22
    const x = S / 2 + Math.cos(ang) * rr
    const y = S / 2 + Math.sin(ang) * rr
    const r = S * (0.08 + rnd() * 0.13)
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, `rgba(${color},${alphaMax * (0.5 + rnd() * 0.5)})`)
    grd.addColorStop(1, `rgba(${color},0)`)
    g.fillStyle = grd
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
}
const textures = {}
function getTextures() {
  if (textures.fire) return textures
  textures.fire = canvasTex((g, S) => {
    puff(g, S, 70, 0.35, '255,255,255', 7)
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
    grd.addColorStop(0, 'rgba(255,255,255,0.55)')
    grd.addColorStop(0.35, 'rgba(255,255,255,0.15)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, S, S)
  })
  textures.smoke = canvasTex((g, S) => puff(g, S, 120, 0.22, '255,255,255', 91))
  textures.spark = canvasTex((g, S) => {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.25, 'rgba(255,255,255,0.6)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, S, S)
  }, 64)
  return textures
}

// ---------------------------------------------------------------------------
// Shader de billboard: cada instância tem posição, tamanho, rotação, cor+alfa e (para faíscas)
// velocidade — a faísca é esticada na direção da velocidade projetada na tela.
// ---------------------------------------------------------------------------
const vert = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iColor;
  attribute vec3 iMisc;   // x = tamanho, y = rotação, z = esticamento (faíscas)
  attribute vec3 iVel;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    vec2 p = position.xy;
    float s = iMisc.x;
    if (iMisc.z > 0.0) {
      // Direção da velocidade no espaço da câmera → eixo comprido da faísca
      vec3 vv = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
      float l = length(vv.xy);
      vec2 d = l > 1e-4 ? vv.xy / l : vec2(1.0, 0.0);
      vec2 n = vec2(-d.y, d.x);
      p = d * p.x * (s + l * iMisc.z) + n * p.y * s * 0.35;
    } else {
      float c = cos(iMisc.y), sn = sin(iMisc.y);
      p = vec2(c * p.x - sn * p.y, sn * p.x + c * p.y) * s;
    }
    mv.xy += p;
    gl_Position = projectionMatrix * mv;
  }
`
const frag = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(map, vUv);
    gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
  }
`

// Um "pool" de partículas de um tipo (fogo, fumaça ou faísca)
class Pool {
  constructor(max, map, blending, streak = false) {
    this.max = max
    this.n = 0
    this.p = Array.from({ length: max }, () => ({
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      max: 1,
      delay: 0,
      s0: 1,
      s1: 1,
      rot: 0,
      rv: 0,
      drag: 2,
      rise: 0,
      kind: 0, // 0 fogo · 1 fumaça · 2 faísca colorida
      r: 1,
      g: 1,
      b: 1,
      a: 1,
    }))
    const base = new THREE.PlaneGeometry(1, 1)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = base.index
    geo.setAttribute('position', base.getAttribute('position'))
    geo.setAttribute('uv', base.getAttribute('uv'))
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iPos', this.aPos)
    geo.setAttribute('iColor', this.aCol)
    geo.setAttribute('iMisc', this.aMisc)
    geo.setAttribute('iVel', this.aVel)
    geo.instanceCount = 0
    this.geo = geo
    this.streak = streak
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map } },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      blending,
    })
    this.mesh = new THREE.Mesh(geo, this.mat)
    this.mesh.frustumCulled = false
  }
  add() {
    if (this.n >= this.max) return null
    const q = this.p[this.n++]
    q.delay = 0
    q.rise = 0
    q.rv = 0
    q.rot = Math.random() * Math.PI * 2
    return q
  }
  update(dt, colorFn) {
    let w = 0
    const P = this.aPos.array
    const C = this.aCol.array
    const M = this.aMisc.array
    const V = this.aVel.array
    for (let i = 0; i < this.n; i++) {
      const q = this.p[i]
      if (q.delay > 0) {
        q.delay -= dt
        continue
      }
      q.life -= dt
      if (q.life <= 0) {
        const last = this.p[--this.n]
        this.p[this.n] = q
        this.p[i] = last
        i--
        continue
      }
      // pos += vel·dt ; arrasto exponencial vel *= (1 − drag·dt) ; fumaça sobe (rise)
      q.pos.addScaledVector(q.vel, dt)
      q.vel.multiplyScalar(Math.max(0, 1 - q.drag * dt))
      q.pos.y += q.rise * dt
      q.rot += q.rv * dt
      const k = 1 - q.life / q.max // 0 → 1 ao longo da vida
      colorFn(q, k, col)
      P[w * 3] = q.pos.x
      P[w * 3 + 1] = q.pos.y
      P[w * 3 + 2] = q.pos.z
      C[w * 4] = col.r
      C[w * 4 + 1] = col.g
      C[w * 4 + 2] = col.b
      C[w * 4 + 3] = q.alphaNow
      M[w * 3] = q.s0 + (q.s1 - q.s0) * (1 - (1 - k) * (1 - k)) // cresce rápido e desacelera
      M[w * 3 + 1] = q.rot
      M[w * 3 + 2] = this.streak ? 0.06 : 0
      V[w * 3] = q.vel.x
      V[w * 3 + 1] = q.vel.y
      V[w * 3 + 2] = q.vel.z
      w++
    }
    this.geo.instanceCount = w
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = this.aVel.needsUpdate = true
  }
}

// Rampa de cor do fogo (HDR: valores > 1 brilham com o Bloom)
//   0 → branco-amarelado quente · 0,25 → laranja · 0,6 → vermelho escuro · 1 → quase preto
const FIRE = [
  [0, 6, 5, 3.6],
  [0.18, 5, 2.4, 0.7],
  [0.45, 2.4, 0.7, 0.15],
  [0.75, 0.6, 0.15, 0.05],
  [1, 0.1, 0.05, 0.03],
]
function ramp(stops, k, out) {
  for (let i = 1; i < stops.length; i++) {
    if (k <= stops[i][0]) {
      const a = stops[i - 1]
      const b = stops[i]
      const f = (k - a[0]) / (b[0] - a[0])
      return out.setRGB(a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f)
    }
  }
  const l = stops[stops.length - 1]
  return out.setRGB(l[1], l[2], l[3])
}

const fireColor = (q, k, out) => {
  ramp(FIRE, k, out).multiply(tmpTint.setRGB(q.r, q.g, q.b))
  q.alphaNow = q.a * (k < 0.1 ? k / 0.1 : 1) * (1 - k) // entra rápido e some no fim
}
const tmpTint = new THREE.Color()
const smokeColor = (q, k, out) => {
  out.setRGB(q.r, q.g, q.b)
  // aparece suave (0 → 15% da vida) e some devagar
  q.alphaNow = q.a * Math.min(1, k / 0.15) * (1 - k) * (1 - k * 0.3)
}
const sparkColor = (q, k, out) => {
  out.setRGB(q.r, q.g, q.b)
  q.alphaNow = q.a * (1 - k)
}

const TINTS = {
  fire: [1, 1, 1],
  rock: [1, 0.9, 0.75],
  bomb: [0.55, 0.8, 1.4],
  green: [0.5, 1.6, 0.6],
  blue: [0.5, 0.9, 1.8],
  orange: [1.2, 0.9, 0.6],
  smoke: [1, 1, 1],
}
const SPARK = {
  fire: [5, 3, 1.2],
  rock: [4, 2.6, 1.2],
  bomb: [2, 3.5, 6],
  green: [1, 5, 1.4],
  blue: [1.2, 2.8, 6],
  orange: [6, 3, 0.8],
}

export default function Explosions() {
  const light = useRef()
  const ringRefs = useRef([])
  const debrisMesh = useRef()
  const flash = useRef(0)

  const pools = useMemo(() => {
    const t = getTextures()
    return {
      fire: new Pool(1400, t.fire, THREE.AdditiveBlending),
      smoke: new Pool(900, t.smoke, THREE.NormalBlending),
      spark: new Pool(700, t.spark, THREE.AdditiveBlending, true),
    }
  }, [])
  const debris = useMemo(
    () =>
      Array.from({ length: MAX_DEBRIS }, () => ({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        life: 0,
        max: 1,
        size: 1,
        emit: 0,
      })),
    []
  )
  const rings = useMemo(
    () =>
      Array.from({ length: RINGS }, () => ({
        active: false,
        pos: new THREE.Vector3(),
        t: 0,
        maxT: 0.6,
        size: 1,
        mat: new THREE.MeshBasicMaterial({
          color: new THREE.Color(2.2, 1.4, 0.8),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      })),
    []
  )

  useEffect(() => {
    const { fire, smoke, spark } = pools
    const surface = () => game.stage === 'surface'

    // Bola de fogo
    const addFire = (pos, vel, life, s0, s1, tint, delay = 0, a = 1) => {
      const q = fire.add()
      if (!q) return
      q.pos.copy(pos)
      q.vel.copy(vel)
      q.life = q.max = life
      q.s0 = s0
      q.s1 = s1
      q.drag = 2.6
      q.rv = rand(-1.5, 1.5)
      q.r = tint[0]
      q.g = tint[1]
      q.b = tint[2]
      q.a = a
      q.delay = delay
      q.rise = surface() ? 1.5 : 0
    }
    // Fumaça (mais clara na atmosfera, escura no espaço)
    const addSmoke = (pos, vel, life, s0, s1, delay = 0, a = 0.6, shade) => {
      const q = smoke.add()
      if (!q) return
      const g = shade ?? (surface() ? rand(0.18, 0.3) : rand(0.06, 0.12))
      q.pos.copy(pos)
      q.vel.copy(vel)
      q.life = q.max = life
      q.s0 = s0
      q.s1 = s1
      q.drag = 1.4
      q.rv = rand(-0.4, 0.4)
      q.r = g
      q.g = g * 0.97
      q.b = g * 0.94
      q.a = a
      q.delay = delay
      q.rise = surface() ? rand(1, 3) : rand(0, 0.6)
    }
    const addSpark = (pos, vel, life, size, c) => {
      const q = spark.add()
      if (!q) return
      q.pos.copy(pos)
      q.vel.copy(vel)
      q.life = q.max = life
      q.s0 = q.s1 = size
      q.drag = 1.6
      q.r = c[0]
      q.g = c[1]
      q.b = c[2]
      q.a = 1
    }

    game.fx.explode = (pos, { size = 1, palette = 'fire' } = {}) => {
      const tint = TINTS[palette] || TINTS.fire
      const sc = SPARK[palette] || SPARK.fire
      const S = Math.pow(size, 0.7)
      // 1) Clarão branco instantâneo
      addFire(pos, dir.set(0, 0, 0), 0.16, 4 * S, 7 * S, [1.6, 1.5, 1.4])
      // 2) Bola de fogo: várias "bolhas" que se expandem para fora
      const nf = Math.min(70, Math.round(12 + size * 10))
      for (let i = 0; i < nf; i++) {
        dir.randomDirection().multiplyScalar(rand(2, 10) * S)
        addFire(pos, dir, rand(0.45, 1.1) * (0.8 + size * 0.15), rand(0.8, 1.6) * S, rand(2.2, 4) * S, tint, Math.random() * 0.08 * size)
      }
      // 3) Fumaça: começa quando o fogo está morrendo e fica bem mais tempo
      const ns = Math.min(45, Math.round(6 + size * 7))
      for (let i = 0; i < ns; i++) {
        dir.randomDirection().multiplyScalar(rand(1, 5) * S)
        addSmoke(tmp.copy(pos).addScaledVector(dir, 0.15), dir, rand(1.6, 3) * (0.8 + size * 0.2), rand(1, 1.6) * S, rand(2.6, 4.2) * S, rand(0.15, 0.4), 0.45)
      }
      // 4) Faíscas esticadas
      const nk = Math.min(70, Math.round(14 + size * 10))
      for (let i = 0; i < nk; i++) {
        dir.randomDirection().multiplyScalar(rand(18, 50) * Math.sqrt(size))
        addSpark(pos, dir, rand(0.3, 0.8), rand(0.12, 0.26) * S, sc)
      }
      // 5) Destroços que giram soltando fogo/fumaça
      const nd = Math.min(10, Math.round(2 + size * 2))
      for (let i = 0; i < nd; i++) {
        const d = debris.find((q) => !q.active)
        if (!d) break
        d.active = true
        d.pos.copy(pos)
        d.vel.randomDirection().multiplyScalar(rand(8, 22) * Math.sqrt(size))
        d.rot.set(rand(0, 6), rand(0, 6), rand(0, 6))
        d.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9))
        d.life = d.max = rand(1.2, 2.4)
        d.size = rand(0.15, 0.4) * S
        d.emit = 0
      }
      // Luz do clarão ilumina as naves em volta
      flash.current = Math.min(2.2, flash.current + 0.6 + size * 0.35)
      light.current.position.copy(pos)
      if (size >= 1.5) game.fx.shockwave(pos, size * 0.6)
    }

    // Faíscas de impacto (lasers no casco) — 'smoke' vira um tufo de fumaça (rastro de míssil)
    game.fx.sparks = (pos, palette = 'orange', n = 8) => {
      if (palette === 'smoke') {
        dir.set(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5))
        addSmoke(pos, dir, rand(0.9, 1.4), 0.35, rand(1.4, 2.2), 0, 0.45, surface() ? 0.55 : 0.3)
        addFire(pos, dir, 0.12, 0.35, 0.2, [1, 0.8, 0.6], 0, 0.8)
        return
      }
      const c = SPARK[palette] || SPARK.orange
      for (let i = 0; i < n; i++) {
        dir.randomDirection().multiplyScalar(rand(8, 24))
        addSpark(pos, dir, rand(0.15, 0.4), rand(0.08, 0.16), c)
      }
      addFire(pos, dir.set(0, 0, 0), 0.1, 0.5, 1.1, TINTS[palette] || TINTS.orange, 0, 0.9)
    }
    // Fumaça contínua (naves avariadas); fire=true solta também labaredas
    game.fx.smoke = (pos, size = 0.6, withFire = false) => {
      dir.set(rand(-1, 1), rand(-1, 1), rand(-1, 1))
      addSmoke(pos, dir, rand(1, 1.8), 0.4 * size, rand(1.8, 2.8) * size, 0, 0.5)
      if (withFire) addFire(pos, dir, rand(0.15, 0.25), 0.3 * size, 0.6 * size, TINTS.fire, 0, 0.8)
    }
    game.fx.shockwave = (pos, size = 1) => {
      const r = rings.find((q) => !q.active) || rings[0]
      r.active = true
      r.pos.copy(pos)
      r.t = 0
      r.maxT = 0.5 + size * 0.1
      r.size = size
    }
    game.fx._fire = addFire
    game.fx._smoke = addSmoke
  }, [pools, rings, debris])

  useFrame((state, delta) => {
    const dt = frameDt(delta)
    if (!dt) return
    // No céu claro, fogo "somado" (aditivo) vira branco lavado → na atmosfera usa mistura normal
    const blend = game.stage === 'surface' ? THREE.NormalBlending : THREE.AdditiveBlending
    if (pools.fire.mat.blending !== blend) {
      pools.fire.mat.blending = blend
      pools.fire.mat.needsUpdate = true
    }
    pools.fire.update(dt, fireColor)
    pools.smoke.update(dt, smokeColor)
    pools.spark.update(dt, sparkColor)

    // ---- Destroços ----
    const dm = debrisMesh.current
    let w = 0
    for (const d of debris) {
      if (!d.active) continue
      d.life -= dt
      if (d.life <= 0) {
        d.active = false
        continue
      }
      d.pos.addScaledVector(d.vel, dt)
      d.vel.multiplyScalar(1 - 0.5 * dt)
      d.rot.x += d.spin.x * dt
      d.rot.y += d.spin.y * dt
      d.rot.z += d.spin.z * dt
      // Enquanto "queima" (primeiros 65% da vida), solta fogo e fumaça atrás
      d.emit -= dt
      if (d.emit <= 0 && d.life > d.max * 0.35) {
        d.emit = 0.035
        game.fx._fire(d.pos, dir.set(0, 0, 0), 0.3, d.size * 1.2, d.size * 0.5, TINTS.fire, 0, 0.85)
        game.fx._smoke(d.pos, dir.set(0, 0, 0), 1.1, d.size * 1.2, d.size * 3.5, 0.05, 0.4)
      }
      dummy.position.copy(d.pos)
      dummy.rotation.copy(d.rot)
      dummy.scale.set(d.size, d.size * 0.25, d.size * 1.3)
      dummy.updateMatrix()
      dm.setMatrixAt(w++, dummy.matrix)
    }
    dm.count = w
    dm.instanceMatrix.needsUpdate = true

    // ---- Ondas de choque (anéis que crescem e somem, sempre virados para a câmera) ----
    rings.forEach((r, i) => {
      const ref = ringRefs.current[i]
      if (!r.active) {
        ref.visible = false
        return
      }
      r.t += dt
      const k = r.t / r.maxT
      if (k >= 1) {
        r.active = false
        ref.visible = false
        return
      }
      ref.visible = true
      ref.position.copy(r.pos)
      ref.quaternion.copy(state.camera.quaternion)
      ref.scale.setScalar(1 + k * r.size * 12)
      r.mat.opacity = (1 - k) * (1 - k) * 0.35
    })

    // ---- Clarão ----
    flash.current = Math.max(0, flash.current - dt * 4)
    light.current.intensity = flash.current * 160
  })

  return (
    <>
      {/* Ordem: fumaça (normal) primeiro, fogo e faíscas (aditivos) por cima */}
      <primitive object={pools.smoke.mesh} renderOrder={10} />
      <primitive object={pools.fire.mesh} renderOrder={11} />
      <primitive object={pools.spark.mesh} renderOrder={12} />
      <instancedMesh ref={debrisMesh} args={[null, null, MAX_DEBRIS]} frustumCulled={false} castShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#3a3d42" metalness={0.7} roughness={0.5} />
      </instancedMesh>
      {rings.map((r, i) => (
        <mesh key={i} ref={(el) => (ringRefs.current[i] = el)} material={r.mat} visible={false}>
          <ringGeometry args={[0.94, 1, 64]} />
        </mesh>
      ))}
      <pointLight ref={light} color="#ffb070" intensity={0} distance={110} decay={1.4} />
    </>
  )
}
