// src/City3D.jsx
// FORTALEZA EM 3D DE VERDADE: os prédios, ruas, a Beira-Mar e o mar da cidade real
// (Google Photorealistic 3D Tiles, entregues pelo Cesium ion com a chave do projeto).
//
// Como funciona:
//  - A biblioteca 3d-tiles-renderer baixa só os pedaços ("tiles") da cidade que a câmera está vendo,
//    com mais detalhe perto e menos detalhe longe (nível de detalhe = LOD).
//  - O ReorientationPlugin põe o ponto FORTALEZA (lat/lon) na origem, com o "para cima" no +Y.
//    O plugin deixa o NORTE no +Z e o OESTE no +X; o jogo usa NORTE no −Z (o mar fica à frente)
//    e LESTE no +X → giramos o grupo 180° em Y (+Z vira −Z e +X vira −X).
//  - Escala: os tiles vêm em METROS e o jogo usa 1 unidade = 2 m → grupo com escala 0,5.
//  - Altura: as alturas do Google são do elipsoide (não do nível do mar). Para o chão ficar em y = 0
//    (game.ground), lançamos um raio de cima para baixo na origem e descemos o grupo até o chão encostar.
// Se não houver chave ou a cidade não carregar, o jogo continua com o mapa de satélite plano (MapGround).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { TilesRenderer } from '3d-tiles-renderer'
import { CesiumIonAuthPlugin } from '3d-tiles-renderer/core/plugins'
import { GLTFExtensionsPlugin, ReorientationPlugin, TilesFadePlugin, TileCompressionPlugin } from '3d-tiles-renderer/three/plugins'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { game } from './gameState'
import { CESIUM_TOKEN } from './assets'

const GOOGLE_3D_TILES_ASSET = '2275207' // "Google Photorealistic 3D Tiles" no Cesium ion
const DEG = Math.PI / 180
const ray = new THREE.Raycaster()
const down = new THREE.Vector3(0, -1, 0)
const from = new THREE.Vector3()

export function cityAvailable() {
  if (!CESIUM_TOKEN) return false
  try {
    if (new URLSearchParams(location.search).get('cidade') === '0') return false
  } catch {
    /* ignora */
  }
  return true
}

export default function City3D({ center, tint = [1, 1, 1], onReady }) {
  const { camera, gl } = useThree()
  const wrap = useRef()
  const st = useRef({ calibrated: 0, tries: 0, ready: false, attrT: 0, attr: '' })
  const attrEl = useRef(null)

  const tiles = useMemo(() => {
    const t = new TilesRenderer()
    t.registerPlugin(new CesiumIonAuthPlugin({ apiToken: CESIUM_TOKEN, assetId: GOOGLE_3D_TILES_ASSET, autoRefreshToken: true }))
    const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')
    t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }))
    t.registerPlugin(new ReorientationPlugin({ lat: center.lat * DEG, lon: center.lon * DEG, height: 0, recenter: true }))
    t.registerPlugin(new TileCompressionPlugin())
    t.registerPlugin(new TilesFadePlugin({ fadeDuration: 300 }))
    // errorTarget = quantos pixels de "erro" aceitamos antes de pedir um tile mais detalhado.
    // Maior = menos download e mais leve (bom para celular); menor = mais nítido.
    t.errorTarget = window.innerWidth < 800 ? 24 : 12
    t.maxDepth = 30
    // Cor do dia/amanhecer: multiplica a cor das texturas (os materiais dos tiles não recebem luz)
    t.addEventListener('load-model', ({ scene }) => {
      scene.traverse((o) => {
        if (o.material) {
          o.material.color?.setRGB(tint[0], tint[1], tint[2])
          o.material.fog = true
        }
      })
    })
    t.addEventListener('load-error', (e) => {
      console.warn('[Fortaleza 3D] erro ao carregar:', e?.error?.message || e)
      game.cityError = (game.cityError || 0) + 1
    })
    return t
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    tiles.setCamera(camera)
    tiles.setResolutionFromRenderer(camera, gl)
    const g = wrap.current
    g.add(tiles.group)
    game.city = tiles
    window.__fenixCity = { tiles, wrap: g } // (diagnóstico pelo console do navegador)
    // Créditos obrigatórios (logo do Google + donos dos dados), no canto da tela
    const el = document.createElement('div')
    el.className = 'city-attrib'
    document.body.appendChild(el)
    attrEl.current = el
    return () => {
      g.remove(tiles.group)
      tiles.dispose()
      el.remove()
      if (game.city === tiles) game.city = null
      game.cityReady = false
    }
  }, [tiles, camera, gl])

  useFrame(() => {
    const s = st.current
    tiles.setResolutionFromRenderer(camera, gl)
    camera.updateMatrixWorld()
    tiles.update()

    // ---- Calibração da altura: raio vertical na origem (centro de Fortaleza) ----
    // O elipsoide (altura 0 do plugin) fica a poucos metros do chão real de Fortaleza.
    // Os primeiros tiles que chegam são "cascas" grosseiras do planeta inteiro, bem abaixo do chão
    // de verdade (a corda de uma esfera fica por dentro dela) → ignoramos qualquer acerto a mais de
    // 40 unidades (80 m) do elipsoide. Só os tiles da cidade passam nesse filtro.
    // Repete a cada ~0,5 s durante os primeiros 30 acertos (tiles mais detalhados = chão mais exato).
    if (s.calibrated < 30 && tiles.root) {
      s.tries++
      if (s.tries % 30 === 0) {
        wrap.current.updateMatrixWorld(true)
        from.set(0, 3000, 0)
        ray.set(from, down)
        ray.far = 6000
        const hit = ray.intersectObject(tiles.group, true)[0]
        if (hit) {
          const raw = hit.point.y - wrap.current.position.y // altura do chão em relação ao elipsoide (unidades)
          if (Math.abs(raw) < 40) {
            // primeira vez: encaixa direto; depois: ajuste suave (sem "pulos" na cidade)
            wrap.current.position.y = s.calibrated ? THREE.MathUtils.lerp(wrap.current.position.y, -raw, 0.5) : -raw
            s.calibrated++
            if (!s.ready) {
              s.ready = true
              game.cityReady = true
              onReady && onReady(true)
            }
          }
        }
      }
    }

    // ---- Créditos (atualiza 1× por segundo) ----
    s.attrT -= 1 / 60
    if (s.attrT <= 0 && attrEl.current) {
      s.attrT = 1
      const list = tiles.getAttributions()
      const txt = list
        .filter((a) => a.type === 'string')
        .map((a) => a.value)
        .join(' · ')
      const label = 'Google' + (txt ? ' · ' + txt : '')
      if (label !== s.attr) {
        s.attr = label
        attrEl.current.textContent = 'Fortaleza 3D: ' + label
      }
      attrEl.current.style.display = s.ready ? 'block' : 'none'
    }
  })

  // Grupo de fora: gira 180° (norte para −Z) e converte metros → unidades do jogo (×0,5)
  return <group ref={wrap} rotation={[0, Math.PI, 0]} scale={0.5} />
}
