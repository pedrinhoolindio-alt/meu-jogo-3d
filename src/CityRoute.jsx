// src/CityRoute.jsx
// ROTA COM CURVAS SOBRE FORTALEZA, passando por cima das unidades do Sesc, do Senac e da Fecomércio.
//
// O truque: o jogo inteiro (inimigos, alas, tiros, câmera) continua voando "em linha reta" no eixo −Z.
// Quem faz a curva é a CIDADE: a cada quadro, giramos e deslizamos a cidade embaixo da esquadrilha
// para que o ponto da rota em que estamos fique logo abaixo da nave e a direção da rota aponte para a frente.
// Para quem joga, é a nave que vira por cima da cidade (a nave ainda inclina as asas na curva).
//
// Matemática (no plano X/Z, em unidades do jogo; 1 unidade = 2 m):
//   s      = distância percorrida desde o começo da superfície = surfaceStartZ − trilho.z
//   P(s)   = ponto da rota (curva Catmull-Rom fechada, nas coordenadas da cidade)
//   T(s)   = direção da rota nesse ponto (tangente)
//   h      = rumo da rota = atan2(−T.x, −T.z)   (0 = norte/−Z; positivo = virando para a esquerda/oeste)
//   Cidade no mundo:  W = Rot_Y(−h) · (p − P(s)) + trilho   → P(s) cai embaixo da nave e T(s) vira −Z
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { game, CONFIG } from './gameState'
import { ui } from './store'

// Centro do mapa (o mesmo da cidade 3D e do mapa plano)
const LAT0 = -3.7275
const LON0 = -38.5
// lat/lon → unidades do jogo: leste = +X, norte = −Z (metros × 0,5)
//   x = Δlon · cos(lat0) · 111 320 m · 0,5     z = −Δlat · 110 574 m · 0,5
export function toGame(lat, lon) {
  const x = (lon - LON0) * Math.cos((LAT0 * Math.PI) / 180) * 111320 * 0.5
  const z = -(lat - LAT0) * 110574 * 0.5
  return new THREE.Vector3(x, 0, z)
}

// Unidades sobrevoadas (coordenadas do OpenStreetMap)
export const UNITS = [
  { id: 'senacAldeota', name: 'SENAC ALDEOTA', addr: 'Av. Desembargador Moreira, 1301', lat: -3.73751, lon: -38.4986, color: '#ff8a1f' },
  { id: 'fecomercio', name: 'FECOMÉRCIO CEARÁ', addr: 'Rua João Cordeiro, 99', lat: -3.7283, lon: -38.51372, color: '#ffd23f' },
  { id: 'senacCentro', name: 'SENAC CENTRO', addr: 'Av. Tristão Gonçalves, 1245', lat: -3.73286, lon: -38.53463, color: '#ff8a1f' },
  { id: 'sescFortaleza', name: 'SESC FORTALEZA', addr: 'Rua Gen. Clarindo de Queiroz, 1740', lat: -3.72936, lon: -38.53911, color: '#2fa8ff' },
]
const U = Object.fromEntries(UNITS.map((u) => [u.id, toGame(u.lat, u.lon)]))
const p = (x, z) => new THREE.Vector3(x, 0, z)

// Rota fechada (volta ao começo e repete): sul → Senac Aldeota → Fecomércio → Senac Centro → Sesc
// → sobe até o mar → Beira-Mar para o leste até o Mucuripe → desce pelo leste → volta ao começo
const ROUTE = [
  p(0, CONFIG.surfaceStartZ), // começo (onde a esquadrilha chega depois da entrada na atmosfera)
  U.senacAldeota,
  U.fecomercio,
  U.senacCentro,
  U.sescFortaleza,
  p(-2350, -520), // mar, na altura da Praia de Iracema / Ponte dos Ingleses
  p(-700, -620), // Beira-Mar
  p(1500, -420), // Mucuripe
  p(2300, 700),
  p(1500, 2600),
  p(0, 3000), // chega de volta pelo sul, apontando para o norte
]

const curve = new THREE.CatmullRomCurve3(ROUTE, true, 'centripetal')
curve.arcLengthDivisions = 2000
const LENGTH = curve.getLength()
// Distância (s) de cada unidade ao longo da rota: procuramos o ponto da curva mais perto de cada uma
const UNIT_S = UNITS.map((u) => {
  const target = U[u.id]
  let best = 0
  let bd = Infinity
  const v = new THREE.Vector3()
  for (let i = 0; i <= 2000; i++) {
    curve.getPointAt(i / 2000, v)
    const d = v.distanceToSquared(target)
    if (d < bd) {
      bd = d
      best = i / 2000
    }
  }
  return best * LENGTH
})

const P = new THREE.Vector3()
const T = new THREE.Vector3()
const tmp = new THREE.Vector3()
const Y = new THREE.Vector3(0, 1, 0)

export function routeDistance() {
  return CONFIG.surfaceStartZ - game.rail.z
}

// Grupo que carrega a cidade (3D e mapa plano) e os marcadores das unidades, girando com a rota
export default function CityRoute({ children }) {
  const ref = useRef()
  const st = useRef({ prevH: null, announced: new Set(), lap: 0 })

  useFrame((_, delta) => {
    const g = ref.current
    if (!g) return
    const s = routeDistance()
    const u = (((s % LENGTH) + LENGTH) % LENGTH) / LENGTH
    curve.getPointAt(u, P)
    curve.getTangentAt(u, T)
    const h = Math.atan2(-T.x, -T.z)
    // Rotação da cidade: −h em Y. Posição: trilho − Rot·P  (assim o ponto P fica embaixo da nave)
    g.rotation.y = -h
    tmp.copy(P).applyAxisAngle(Y, -h)
    g.position.set(game.rail.x - tmp.x, 0, game.rail.z - tmp.z)
    // Velocidade de curva (rad/s) para a nave inclinar as asas: Δrumo / Δt (com o "pulo" de ±π corrigido)
    const S = st.current
    if (S.prevH !== null && delta > 0) {
      let dh = h - S.prevH
      if (dh > Math.PI) dh -= Math.PI * 2
      if (dh < -Math.PI) dh += Math.PI * 2
      game.railTurn = THREE.MathUtils.lerp(game.railTurn || 0, dh / Math.min(delta, 0.05), 0.1)
    }
    S.prevH = h

    // Aviso na tela ao passar por cima de cada unidade (uma vez por volta)
    if (game.phase !== 'playing' || game.stage !== 'surface') return
    const lap = Math.floor(s / LENGTH)
    if (lap !== S.lap) {
      S.lap = lap
      S.announced.clear()
    }
    const sl = ((s % LENGTH) + LENGTH) % LENGTH
    UNITS.forEach((unit, i) => {
      const d = sl - UNIT_S[i]
      if (d > -60 && d < 120 && !S.announced.has(unit.id)) {
        S.announced.add(unit.id)
        ui.set({ banner: { id: Date.now(), title: 'SOBREVOANDO · ' + unit.name, sub: unit.addr, alert: false } })
      }
    })
  })

  return (
    <group ref={ref}>
      {children}
      {UNITS.map((u) => (
        <UnitBeacon key={u.id} unit={u} pos={U[u.id]} />
      ))}
    </group>
  )
}

// Marcador de cada unidade: coluna de luz, anel pulsando no chão e o nome flutuando
function UnitBeacon({ unit, pos }) {
  const ring = useRef()
  const beam = useRef()
  const tag = useRef()
  const wp = useMemo(() => new THREE.Vector3(), [])
  const color = useMemo(() => new THREE.Color(unit.color), [unit.color])
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime
    // Nome só aparece quando a unidade está a menos de ~5 km (evita poluir a tela)
    if (beam.current && tag.current) {
      beam.current.getWorldPosition(wp)
      const show = wp.distanceTo(camera.position) < 2500
      const disp = show ? 'flex' : 'none'
      if (tag.current.style.display !== disp) tag.current.style.display = disp
    }
    const k = (t * 0.6) % 1 // 0→1: anel crescendo e sumindo
    if (ring.current) {
      ring.current.scale.setScalar(10 + k * 50)
      ring.current.material.opacity = 0.7 * (1 - k)
    }
    if (beam.current) beam.current.material.opacity = 0.22 + Math.sin(t * 3) * 0.06
  })
  return (
    <group position={[pos.x, 0, pos.z]}>
      <mesh ref={beam} position={[0, 130, 0]}>
        <cylinderGeometry args={[3, 6, 260, 16, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.25} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} fog={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 3, 0]}>
        <ringGeometry args={[0.85, 1, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} fog={false} />
      </mesh>
      <Html position={[0, 150, 0]} center zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={tag} className="unit-tag" style={{ '--c': unit.color }}>
          <b>{unit.name}</b>
          <span>{unit.addr}</span>
        </div>
      </Html>
    </group>
  )
}
