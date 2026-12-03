// src/FenixShip.jsx
// Caça FÊNIX FX-1 em alta definição (feito em código, peça por peça):
// fuselagem torneada, asas com chanfro, canhões nas pontas, motores com bocal, cabine de vidro
// e um PILOTO de verdade lá dentro (capacete, viseira, macacão, mãos no manche e painel aceso).
// Nariz para −Z (mesma convenção da nave do jogador).
import { Suspense, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from './gameState'
import Ribbon from './Ribbon'
import SoldierPilot from './SoldierPilot'

// ---------------------------------------------------------------------------
// Texturas geradas em canvas (cacheadas): placas do casco, rebites e sujeira
// ---------------------------------------------------------------------------
const texCache = {}
function hullTextures() {
  if (texCache.hull) return texCache.hull
  const S = 1024
  const rnd = mulberry(42)
  // Cor: branco-acinzentado com variação por placa e sujeira suave
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')
  g.fillStyle = '#d9dde2'
  g.fillRect(0, 0, S, S)
  // Rugosidade (branco = áspero) e relevo (escuro = vinco)
  const r = document.createElement('canvas')
  r.width = r.height = S
  const gr = r.getContext('2d')
  gr.fillStyle = '#8a8a8a'
  gr.fillRect(0, 0, S, S)
  const b = document.createElement('canvas')
  b.width = b.height = S
  const gb = b.getContext('2d')
  gb.fillStyle = '#808080'
  gb.fillRect(0, 0, S, S)
  // Placas: retângulos irregulares em fileiras
  let y = 0
  while (y < S) {
    const h = 90 + rnd() * 150
    let x = 0
    while (x < S) {
      const w = 120 + rnd() * 260
      const shade = 222 + rnd() * 16
      g.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`
      g.fillRect(x + 1, y + 1, w - 2, h - 2)
      const rough = 110 + rnd() * 60
      gr.fillStyle = `rgb(${rough},${rough},${rough})`
      gr.fillRect(x + 1, y + 1, w - 2, h - 2)
      // Vincos (linhas de painel)
      g.strokeStyle = 'rgba(60,66,74,0.32)'
      g.lineWidth = 2
      g.strokeRect(x + 0.5, y + 0.5, w, h)
      gb.strokeStyle = '#2a2a2a'
      gb.lineWidth = 3
      gb.strokeRect(x + 0.5, y + 0.5, w, h)
      // Rebites nos cantos
      for (const [px, py] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) {
        g.fillStyle = 'rgba(90,96,104,0.7)'
        g.beginPath()
        g.arc(px, py, 2, 0, Math.PI * 2)
        g.fill()
        gb.fillStyle = '#c0c0c0'
        gb.beginPath()
        gb.arc(px, py, 2.5, 0, Math.PI * 2)
        gb.fill()
      }
      // Escotilhas de manutenção ocasionais
      if (rnd() < 0.12) {
        g.strokeStyle = 'rgba(40,46,54,0.6)'
        g.strokeRect(x + w * 0.25, y + h * 0.25, w * 0.5, h * 0.5)
        gb.strokeStyle = '#3a3a3a'
        gb.strokeRect(x + w * 0.25, y + h * 0.25, w * 0.5, h * 0.5)
      }
      x += w
    }
    y += h
  }
  // Sujeira/fuligem suave
  for (let i = 0; i < 260; i++) {
    const px = rnd() * S
    const py = rnd() * S
    const rad = 10 + rnd() * 60
    const grd = g.createRadialGradient(px, py, 0, px, py, rad)
    grd.addColorStop(0, `rgba(70,64,58,${0.05 + rnd() * 0.08})`)
    grd.addColorStop(1, 'rgba(70,64,58,0)')
    g.fillStyle = grd
    g.fillRect(px - rad, py - rad, rad * 2, rad * 2)
  }
  const make = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 8
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  texCache.hull = { map: make(c, true), roughnessMap: make(r), bumpMap: make(b) }
  return texCache.hull
}

// Gerador pseudoaleatório com semente (as texturas saem sempre iguais)
function mulberry(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Tela do painel da cabine (radar, horizonte artificial)
function screenTexture(color) {
  const key = 'screen' + color
  if (texCache[key]) return texCache[key]
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = '#02080c'
  g.fillRect(0, 0, 256, 128)
  g.strokeStyle = color
  g.lineWidth = 2
  g.beginPath()
  g.arc(64, 64, 44, 0, Math.PI * 2)
  g.moveTo(20, 64)
  g.lineTo(108, 64)
  g.moveTo(64, 20)
  g.lineTo(64, 108)
  g.stroke()
  g.fillStyle = color
  for (let i = 0; i < 6; i++) g.fillRect(140, 20 + i * 16, 30 + ((i * 37) % 70), 6)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  texCache[key] = t
  return t
}

// Faixa com o nome pintado na lateral do nariz
function decalTexture(text, color) {
  const key = 'decal' + text + color
  if (texCache[key]) return texCache[key]
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = color
  g.fillRect(0, 34, 512, 18)
  g.fillRect(0, 58, 380, 8)
  g.font = 'bold 54px Arial, sans-serif'
  g.fillStyle = '#1b2330'
  g.fillText(text, 8, 118)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  texCache[key] = t
  return t
}

// ---------------------------------------------------------------------------
// Geometrias (criadas uma vez e compartilhadas)
// ---------------------------------------------------------------------------
const geo = {}
function geometries() {
  if (geo.ready) return geo
  // Fuselagem: perfil (raio, posição) girado em torno do eixo → LatheGeometry.
  // O eixo do torno é Y; depois giramos −90° em X para o nariz apontar para −Z.
  const prof = [
    [0.0, -2.7],
    [0.42, -2.65],
    [0.5, -2.3],
    [0.58, -1.2],
    [0.6, -0.2],
    [0.55, 0.6],
    [0.44, 1.5],
    [0.3, 2.4],
    [0.16, 3.1],
    [0.04, 3.55],
    [0.0, 3.62],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  geo.fuselage = new THREE.LatheGeometry(prof, 48)
  geo.fuselage.rotateX(-Math.PI / 2)
  geo.fuselage.scale(1, 0.72, 1) // achata: mais aerodinâmico

  // Asa (lado direito): contorno em flecha, extrudado com chanfro
  const w = new THREE.Shape()
  w.moveTo(0.35, -0.5)
  w.lineTo(3.0, 1.0)
  w.lineTo(3.25, 1.05)
  w.lineTo(3.25, 1.75)
  w.lineTo(0.4, 1.95)
  w.closePath()
  geo.wing = new THREE.ExtrudeGeometry(w, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.05, bevelSegments: 3, curveSegments: 4 })
  geo.wing.rotateX(Math.PI / 2) // contorno no plano XZ
  geo.wing.translate(0, 0.06, 0)

  // Deriva (estabilizador vertical)
  const f = new THREE.Shape()
  f.moveTo(0, 0)
  f.lineTo(0.95, 0)
  f.lineTo(1.05, 0.12)
  f.lineTo(0.75, 0.95)
  f.lineTo(0.5, 0.95)
  f.closePath()
  geo.fin = new THREE.ExtrudeGeometry(f, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 })
  geo.fin.rotateY(-Math.PI / 2)
  geo.fin.translate(0.025, 0, 0)

  // Motor (nacele): perfil torneado com entrada de ar e bocal
  const ep = [
    [0.0, -0.9],
    [0.22, -0.88],
    [0.3, -0.7],
    [0.32, 0.4],
    [0.29, 0.8],
    [0.24, 0.95],
    [0.21, 0.92],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  geo.engine = new THREE.LatheGeometry(ep, 32)
  geo.engine.rotateX(Math.PI / 2) // bocal para +Z (trás)

  // Chama: cone com a base na origem, crescendo para +Z (escala em Y = comprimento)
  // (fica no eixo Y; a malha gira +90° em X → base no bocal e ponta para +Z. O Player muda scale.y = comprimento)
  geo.flame = new THREE.ConeGeometry(0.15, 0.55, 20, 1, true)
  geo.flame.translate(0, 0.275, 0)

  // Canopi: meia elipsoide
  geo.canopy = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)
  geo.ready = true
  return geo
}

// ---------------------------------------------------------------------------
// Piloto (capacete, viseira, macacão, braços no manche)
// ---------------------------------------------------------------------------
function Pilot({ suit, helmet, stripe, headRef, hostile }) {
  return (
    <group>
      {/* Encosto do assento */}
      <mesh position={[0, 0.02, 0.18]} castShadow>
        <boxGeometry args={[0.36, 0.5, 0.08]} />
        <meshStandardMaterial color="#2b2f36" roughness={0.7} />
      </mesh>
      {/* Tronco (macacão) com colete */}
      <mesh position={[0, 0.02, 0.06]} castShadow>
        <capsuleGeometry args={[0.13, 0.22, 6, 14]} />
        <meshStandardMaterial color={suit} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.06, -0.03]}>
        <boxGeometry args={[0.24, 0.2, 0.06]} />
        <meshStandardMaterial color="#e8e8e8" roughness={0.6} />
      </mesh>
      {/* Braços até o manche */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.15, 0.02, -0.08]} rotation={[0.9, 0, s * 0.25]}>
            <capsuleGeometry args={[0.045, 0.16, 4, 10]} />
            <meshStandardMaterial color={suit} roughness={0.85} />
          </mesh>
          <mesh position={[s * 0.1, -0.06, -0.2]}>
            <sphereGeometry args={[0.04, 12, 10]} />
            <meshStandardMaterial color="#1a1a1a" roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* Manche */}
      <mesh position={[0, -0.12, -0.22]}>
        <cylinderGeometry args={[0.015, 0.02, 0.16, 8]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      {/* Cabeça: capacete, faixa, viseira refletiva e mangueira de oxigênio */}
      <group ref={headRef} position={[0, 0.27, 0.04]}>
        <mesh castShadow>
          <sphereGeometry args={[0.12, 28, 20]} />
          <meshStandardMaterial color={helmet} roughness={0.35} metalness={0.1} />
        </mesh>
        <mesh rotation={[0, 0, 0]} scale={[1.02, 0.25, 1.02]} position={[0, 0.07, 0]}>
          <sphereGeometry args={[0.12, 28, 8]} />
          <meshStandardMaterial color={stripe} roughness={0.4} />
        </mesh>
        {/* Viseira: espelhada dourada (Fênix) ou preta com faixa vermelha acesa (pilotos do Caos) */}
        {/* (na SphereGeometry o "phi" 1,5π fica virado para −Z = a frente do rosto) */}
        <mesh position={[0, -0.01, -0.004]}>
          <sphereGeometry args={[0.123, 28, 16, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.3, Math.PI * 0.42]} />
          <meshStandardMaterial color={hostile ? '#050505' : '#1a1206'} roughness={0.05} metalness={1} envMapIntensity={2.5} side={THREE.DoubleSide} />
        </mesh>
        {hostile && (
          <>
            <mesh position={[0, -0.01, -0.004]}>
              <sphereGeometry args={[0.1265, 24, 4, Math.PI * 1.22, Math.PI * 0.56, Math.PI * 0.45, Math.PI * 0.08]} />
              <meshBasicMaterial color={[4, 0.15, 0.1]} toneMapped={false} side={THREE.DoubleSide} />
            </mesh>
            {/* Respirador (máscara) com tubos */}
            <mesh position={[0, -0.075, -0.09]} rotation={[0.3, 0, 0]}>
              <boxGeometry args={[0.07, 0.06, 0.06]} />
              <meshStandardMaterial color="#1b1b1b" metalness={0.6} roughness={0.4} />
            </mesh>
            {[-1, 1].map((k) => (
              <mesh key={k} position={[k * 0.05, -0.1, -0.04]} rotation={[0.9, 0, k * 0.4]}>
                <cylinderGeometry args={[0.012, 0.012, 0.14, 6]} />
                <meshStandardMaterial color="#555" />
              </mesh>
            ))}
          </>
        )}
        <mesh position={[0, -0.1, -0.06]} rotation={[0.6, 0, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.12, 8]} />
          <meshStandardMaterial color="#3a3a3a" roughness={0.8} />
        </mesh>
      </group>
    </group>
  )
}

/**
 * Nave Fênix em alta definição.
 *  stripe: cor das faixas (azul = Pedro, rosa = Janiele, laranja = Fênix 3)
 *  name: texto pintado no nariz · flames: ref (array) das chamas (o Player muda o comprimento)
 */
// Materiais compartilhados por todas as naves com a mesma pintura (evita centenas de cópias)
const matCache = {}
function materials(stripe, hostile, tint) {
  const key = stripe + (hostile ? 'h' : 'p') + tint
  if (matCache[key]) return matCache[key]
  const tex = hullTextures()
  const hull = new THREE.MeshStandardMaterial({
    ...tex,
    color: tint, // a cor multiplica a textura: branco = casco claro, cinza-escuro = casco do Caos
    bumpScale: 1.2,
    metalness: hostile ? 0.7 : 0.55,
    roughness: hostile ? 0.45 : 0.55,
    envMapIntensity: 1.3,
  })
  // Asas/derivas usam UV em "unidades de forma" (≈3 por asa): textura repetida bem menos (0,3×)
  const hullWing = hull.clone()
  for (const k of ['map', 'roughnessMap', 'bumpMap']) {
    hullWing[k] = hull[k].clone()
    hullWing[k].repeat.set(0.3, 0.3)
    hullWing[k].needsUpdate = true
  }
  const flameColor = hostile ? new THREE.Color(2.2, 0.35, 0.15) : new THREE.Color(0.25, 0.6, 1.8)
  matCache[key] = {
    hull,
    hullWing,
    dark: new THREE.MeshStandardMaterial({ color: '#2a2f37', metalness: 0.8, roughness: 0.35 }),
    accent: new THREE.MeshStandardMaterial({ color: stripe, metalness: 0.4, roughness: 0.35, envMapIntensity: 1.2 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: hostile ? '#ffb0a0' : '#bfe6ff',
      metalness: 0.2,
      roughness: 0.04,
      transparent: true,
      opacity: hostile ? 0.14 : 0.18,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    flame: new THREE.MeshBasicMaterial({ color: flameColor, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    core: new THREE.MeshBasicMaterial({ color: hostile ? new THREE.Color(1.9, 0.4, 0.2) : new THREE.Color(0.6, 1.0, 1.9), toneMapped: false }),
  }
  return matCache[key]
}

const _wp = new THREE.Vector3()

/**
 * hostile: versão do Caos (casco escuro, motores vermelhos, piloto de capacete preto e viseira vermelha)
 * tint: cor do casco · wing: [largura, comprimento] das asas (varia o formato por tipo)
 * lod: distância em que os detalhes (piloto, painel, decalques) somem para economizar desempenho
 */
export default function FenixShip({ stripe = '#2f8cff', name = 'FÊNIX 1', suit = '#e8742a', helmet = '#f2f2f2', flames, hostile = false, tint = '#ffffff', wing = [1, 1], lod = 0, trails = false }) {
  const g = geometries()
  const head = useRef()
  const nav = useRef()
  const detail = useRef()
  const root = useRef()
  const { hull, hullWing, dark, accent, glass, flame: flameMat, core: coreMat } = materials(stripe, hostile, tint)
  const screen = useMemo(() => screenTexture(hostile ? '#ff4a3a' : '#56e0ff'), [hostile])
  const decal = useMemo(() => decalTexture(name, stripe), [name, stripe])
  const phase = useMemo(() => Math.random() * 10, [])

  // O piloto olha em volta e inclina a cabeça nas curvas; luzes de navegação piscam
  useFrame((state) => {
    const t = state.clock.elapsedTime + phase
    if (head.current) {
      head.current.rotation.y = Math.sin(t * 0.7) * 0.35 + (!hostile && game.offset ? -(game.target.x - game.offset.x) * 0.03 : 0)
      head.current.rotation.x = Math.sin(t * 0.5) * 0.08
    }
    if (nav.current) nav.current.visible = Math.floor(t * 1.5) % 2 === 0
    // Nível de detalhe: longe da câmera, piloto/painel/decalques não aparecem (são minúsculos)
    if (lod && detail.current && root.current) {
      root.current.getWorldPosition(_wp)
      detail.current.visible = _wp.distanceToSquared(state.camera.position) < lod * lod
    }
  })

  const flameRef = (i) => (el) => {
    if (flames && el) flames.current[i] = el
  }

  return (
    <group ref={root}>
      {/* Fuselagem */}
      <mesh geometry={g.fuselage} material={hull} castShadow receiveShadow />
      {/* Faixa colorida ao longo do dorso */}
      <mesh position={[0, 0.33, -0.2]} scale={[0.16, 0.02, 3.2]}>
        <boxGeometry />
        <primitive object={accent} attach="material" />
      </mesh>
      {/* Nome pintado nos dois lados do nariz */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.47, 0.0, -1.55]} rotation={[0, s * Math.PI / 2, 0]} visible={!lod}>
          <planeGeometry args={[1.1, 0.28]} />
          <meshStandardMaterial map={decal} transparent roughness={0.5} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      ))}

      {/* Asas, canhões e luzes de navegação */}
      {[-1, 1].map((s) => (
        <group key={s} scale={[s, 1, 1]}>
          <mesh scale={[wing[0], 1, wing[1]]} geometry={g.wing} material={hullWing} castShadow receiveShadow position={[0, -0.12, 0]} rotation={[0, 0, -0.04]} />
          {/* Faixa na asa */}
          <mesh position={[1.9 * wing[0], -0.02, 1.15 * wing[1]]} rotation={[-Math.PI / 2, 0, 0.5]}>
            <planeGeometry args={[1.4, 0.12]} />
            <primitive object={accent} attach="material" />
          </mesh>
          {/* Canhão da ponta da asa */}
          <mesh position={[3.15 * wing[0], -0.05, 0.3]} rotation={[Math.PI / 2, 0, 0]} material={dark} castShadow>
            <cylinderGeometry args={[0.06, 0.08, 2.2, 12]} />
          </mesh>
          <mesh position={[3.15 * wing[0], -0.05, -0.85]} rotation={[Math.PI / 2, 0, 0]} material={dark}>
            <cylinderGeometry args={[0.035, 0.05, 0.4, 10]} />
          </mesh>
          <mesh position={[3.15 * wing[0], -0.05, 1.3]} material={hull}>
            <boxGeometry args={[0.16, 0.16, 0.7]} />
          </mesh>
          {/* Luz de navegação (vermelha à esquerda, verde à direita) */}
          <mesh position={[3.28 * wing[0], 0.02, 1.25]}>
            <sphereGeometry args={[0.04, 10, 8]} />
            <meshBasicMaterial color={s < 0 ? [4, 0.2, 0.2] : [0.2, 4, 0.4]} toneMapped={false} />
          </mesh>
          {/* Motor */}
          <group position={[0.78, -0.08, 1.55]}>
            <mesh geometry={g.engine} material={hull} castShadow />
            <mesh position={[0, 0, 0.88]} rotation={[Math.PI / 2, 0, 0]} material={dark}>
              <torusGeometry args={[0.22, 0.035, 10, 28]} />
            </mesh>
            {/* Brilho interno do bocal */}
            <mesh position={[0, 0, 0.86]} material={coreMat}>
              <circleGeometry args={[0.18, 24]} />
            </mesh>
            {/* Chama */}
            <mesh ref={flameRef(s < 0 ? 0 : 1)} geometry={g.flame} material={flameMat} position={[0, 0, 0.9]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1.4, 1]} />
          </group>
          {/* Deriva */}
          <mesh geometry={g.fin} material={hullWing} position={[0.5, 0.15, 1.55]} rotation={[0, 0, -0.35]} castShadow />
          {/* Entrada de ar ao lado da cabine */}
          <mesh position={[0.5, -0.05, -0.2]} material={dark}>
            <boxGeometry args={[0.18, 0.22, 0.6]} />
          </mesh>
        </group>
      ))}

      {/* Rastros de vapor nas pontas das asas */}
      {trails && [-1, 1].map((s) => <Ribbon key={'t' + s} offset={[s * 3.3 * wing[0], -0.05, 1.3]} width={0.07} />)}

      {/* Luz branca piscando na cauda */}
      <mesh ref={nav} position={[0, 0.3, 2.55]}>
        <sphereGeometry args={[0.035, 10, 8]} />
        <meshBasicMaterial color={[5, 5, 5]} toneMapped={false} />
      </mesh>

      {/* ---------------- Cabine ---------------- */}
      <group position={[0, 0.2, -0.55]} scale={1.4}>
        <group ref={detail} userData={{ fenixDetail: true }}>
        {/* Abertura escura da cabine (fundo, abaixo do piloto) */}
        <mesh position={[0, -0.04, 0.05]} scale={[0.34, 0.08, 0.85]}>
          <sphereGeometry args={[1, 24, 12]} />
          <meshStandardMaterial color="#101317" roughness={0.9} />
        </mesh>
        {/* Painel com telas acesas */}
        <mesh position={[0, 0.12, -0.42]} rotation={[-0.5, 0, 0]}>
          <boxGeometry args={[0.5, 0.14, 0.06]} />
          <meshStandardMaterial color="#1a1e24" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.125, -0.385]} rotation={[-0.5, 0, 0]}>
          <planeGeometry args={[0.44, 0.11]} />
          <meshBasicMaterial map={screen} toneMapped={false} />
        </mesh>
        {/* Piloto */}
        <group position={[0, 0.02, 0.05]}>
          {/* Piloto realista (modelo 3D animado); o boneco simples só aparece enquanto o modelo carrega */}
          <Suspense fallback={<Pilot suit={suit} helmet={helmet} stripe={stripe} headRef={head} hostile={hostile} />}>
            <SoldierPilot hostile={hostile} />
          </Suspense>
        </group>
        </group>
        {/* Vidro da cabine + moldura */}
        <mesh geometry={g.canopy} material={glass} position={[0, 0.06, 0]} scale={[0.38, 0.36, 0.95]} />
        <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.38, 0.95, 1]} material={dark}>
          <torusGeometry args={[1, 0.035, 8, 48]} />
        </mesh>
        <mesh position={[0, 0.42, 0]} scale={[0.02, 0.02, 0.9]} material={dark}>
          <boxGeometry />
        </mesh>
        {/* Arco de proteção atrás do piloto */}
        <mesh position={[0, 0.06, 0.32]} rotation={[0, 0, 0]} scale={[0.36, 0.34, 1]} material={dark}>
          <torusGeometry args={[1, 0.045, 8, 32, Math.PI]} />
        </mesh>
      </group>
    </group>
  )
}
