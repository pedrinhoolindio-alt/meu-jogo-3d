// src/Ribbon.jsx
// Rastro em fita (contrail): guarda as últimas posições de um ponto da nave e desenha uma fita
// virada para a câmera, que afina e some no fim. Usado nas pontas das asas (vapor) das naves da Fênix.
import { useMemo, useRef } from 'react'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { game } from './gameState'

const N = 48 // pontos guardados (≈ 0,8 s a 60 fps)
const p = new THREE.Vector3()
const tan = new THREE.Vector3()
const toCam = new THREE.Vector3()
const side = new THREE.Vector3()
const WHITE = new THREE.Color(1, 1, 1)

export default function Ribbon({ offset = [0, 0, 0], width = 0.18, color = '#cfe6ff', alpha = 0.45 }) {
  const { scene } = useThree()
  const anchor = useRef()
  const pts = useMemo(() => Array.from({ length: N }, () => new THREE.Vector3()), [])
  const st = useRef({ filled: 0 })
  const base = useMemo(() => new THREE.Color(color), [color])
  const { geo, pos, colAttr } = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const pos = new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const colAttr = new THREE.BufferAttribute(new Float32Array(N * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', pos)
    g.setAttribute('color', colAttr)
    const idx = []
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    g.setIndex(idx)
    return { geo: g, pos, colAttr }
  }, [])
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    []
  )

  useFrame(({ camera }) => {
    const a = anchor.current
    if (!a) return
    a.getWorldPosition(p)
    const s = st.current
    // Desliza o histórico (o mais novo no índice 0). Se a nave "teleportou" (reinício), zera o rastro.
    if (s.filled && p.distanceTo(pts[0]) > 60) s.filled = 0
    for (let i = N - 1; i > 0; i--) pts[i].copy(pts[i - 1])
    pts[0].copy(p)
    if (!s.filled) for (let i = 1; i < N; i++) pts[i].copy(p)
    s.filled = 1
    // Mais forte no turbo
    const k = alpha * (game.boosting ? 1.8 : 1) * (game.phase === 'playing' ? 1 : 0.4)
    const surf = game.stage === 'surface'
    const c = surf ? WHITE : base // na atmosfera vira vapor branco (mistura normal; no espaço, brilho aditivo)
    const blend = surf ? THREE.NormalBlending : THREE.AdditiveBlending
    if (mat.blending !== blend) {
      mat.blending = blend
      mat.needsUpdate = true
    }
    const pm = surf ? 0 : 1
    const P = pos.array
    const C = colAttr.array
    for (let i = 0; i < N; i++) {
      // Tangente da fita e vetor até a câmera → "lado" da fita = tangente × (até a câmera)
      const a2 = pts[Math.max(0, i - 1)]
      const b2 = pts[Math.min(N - 1, i + 1)]
      tan.subVectors(a2, b2)
      if (tan.lengthSq() < 1e-8) tan.set(0, 0, 1)
      toCam.subVectors(camera.position, pts[i])
      side.crossVectors(tan, toCam).normalize()
      const f = 1 - i / (N - 1) // 1 na nave → 0 no fim
      const w = width * (0.35 + 0.65 * f)
      side.multiplyScalar(w)
      P[i * 6] = pts[i].x + side.x
      P[i * 6 + 1] = pts[i].y + side.y
      P[i * 6 + 2] = pts[i].z + side.z
      P[i * 6 + 3] = pts[i].x - side.x
      P[i * 6 + 4] = pts[i].y - side.y
      P[i * 6 + 5] = pts[i].z - side.z
      const al = k * f * f * Math.min(1, i / 3) // começa um pouco atrás da asa
      for (let j = 0; j < 2; j++) {
        C[i * 8 + j * 4] = c.r * (pm ? al : 1)
        C[i * 8 + j * 4 + 1] = c.g * (pm ? al : 1)
        C[i * 8 + j * 4 + 2] = c.b * (pm ? al : 1)
        C[i * 8 + j * 4 + 3] = al
      }
    }
    pos.needsUpdate = true
    colAttr.needsUpdate = true
    geo.computeBoundingSphere()
  })

  return (
    <>
      <group ref={anchor} position={offset} />
      {createPortal(<mesh geometry={geo} material={mat} frustumCulled={false} />, scene)}
    </>
  )
}
