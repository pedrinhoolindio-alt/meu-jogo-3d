// src/SoldierPilot.jsx
// Piloto realista dentro da cabine: personagem 3D com textura, esqueleto e animação de respiração
// (no lugar do boneco feito de esferas e cápsulas). Os pilotos da Fênix usam o uniforme original
// (armadura clara com capacete de faixas vermelhas); os do Caos ficam com a armadura preta.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { pilotModelUrl } from './assets'

const _v = new THREE.Vector3()

export default function SoldierPilot({ hostile = false, tint }) {
  const gltf = useGLTF(pilotModelUrl())
  const { obj, mixer } = useMemo(() => {
    const body = cloneSkinned(gltf.scene)
    const bones = {}
    body.traverse((o) => {
      if (o.isBone) bones[o.name.replace('mixamorig', '')] = o
      if (o.isMesh) {
        o.frustumCulled = false
        o.castShadow = true
        o.material = o.material.clone()
        if (hostile) {
          o.material.color.set('#34343a') // a cor multiplica a textura → armadura quase preta
          o.material.metalness = 0.5
          o.material.roughness = 0.4
          // Luz vermelha do painel iluminando o piloto (senão ele some no escuro da cabine)
          o.material.emissive = new THREE.Color('#5a0c08')
          o.material.emissiveMap = o.material.map
          o.material.emissiveIntensity = 0.55
        } else if (tint) {
          o.material.color.set(tint)
        }
      }
    })
    // Sentado: as pernas ficam "recolhidas" (estariam escondidas dentro da fuselagem de qualquer jeito)
    for (const k of ['LeftUpLeg', 'RightUpLeg']) bones[k] && bones[k].scale.setScalar(0.001)
    // Animação "Idle": respiração e pequenos movimentos de ombros e cabeça
    const mixer = new THREE.AnimationMixer(body)
    const idle = gltf.animations.find((c) => c.name === 'Idle')
    if (idle) {
      const a = mixer.clipAction(idle)
      a.play()
      a.time = Math.random() * idle.duration
    }
    mixer.update(0)
    // O modelo já olha para −Z (o nariz da nave). Um pouco menor (85%) para caber sob o vidro;
    // depois posiciona: a cabeça do esqueleto vai para o ponto da cabeça na cabine (0, 0,14, 0,04)
    const root = new THREE.Group()
    const pivot = new THREE.Group()
    pivot.scale.setScalar(0.85)
    pivot.add(body)
    root.add(pivot)
    root.updateMatrixWorld(true)
    ;(bones.Head || body).getWorldPosition(_v)
    pivot.position.set(-_v.x, 0.14 - _v.y, 0.04 - _v.z)
    return { obj: root, mixer }
  }, [gltf, hostile, tint])

  // Só anima quando está visível (o nível de detalhe esconde a cabine de longe)
  useFrame((_, dt) => {
    let o = obj
    while (o) {
      if (!o.visible) return
      o = o.parent
    }
    mixer.update(Math.min(dt, 0.1))
  })
  return <primitive object={obj} />
}

export const preloadPilot = () => useGLTF.preload(pilotModelUrl())
