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
//    (game.ground), lançamos um raio de cima para baixo na origem e ajustamos o grupo até o chão encostar.
//  - PRÉ-CARREGAMENTO: a cidade começa a baixar ainda no espaço (CityPrefetch), com uma "câmera
//    fantasma" parada no ponto onde a esquadrilha vai chegar. Quando a nave entra na atmosfera,
//    a cidade já está pronta. Por isso existe UMA cidade só (singleton), reaproveitada nas missões.
// Se não houver chave ou a cidade não carregar, o jogo continua com o mapa de satélite plano (MapGround).
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { TilesRenderer } from '3d-tiles-renderer'
import { CesiumIonAuthPlugin } from '3d-tiles-renderer/core/plugins'
import { GLTFExtensionsPlugin, ReorientationPlugin, TilesFadePlugin, TileCompressionPlugin } from '3d-tiles-renderer/three/plugins'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { game, CONFIG } from './gameState'
import { CESIUM_TOKEN } from './assets'

const GOOGLE_3D_TILES_ASSET = '2275207' // "Google Photorealistic 3D Tiles" no Cesium ion
const DEG = Math.PI / 180
const ray = new THREE.Raycaster()
const down = new THREE.Vector3(0, -1, 0)
const from = new THREE.Vector3()

// Centro do mapa (o mesmo do mapa plano em Surface.jsx): entre o Centro, a Praia de Iracema e a Aldeota
const CENTER = { lat: -3.7275, lon: -38.5 }

export function cityAvailable() {
  if (!CESIUM_TOKEN) return false
  try {
    if (new URLSearchParams(location.search).get('cidade') === '0') return false
  } catch {
    /* ignora */
  }
  return true
}

// ---------------------------------------------------------------------------
// A cidade única (criada na primeira vez que alguém pede)
// ---------------------------------------------------------------------------
const city = {
  tiles: null,
  wrap: null, // grupo de fora: giro de 180° + escala 0,5 + ajuste de altura
  tint: new THREE.Color(1, 1, 1),
  calibrated: 0,
  tries: 0,
  minRaw: Infinity, // menor altura de chão já medida (unidades, em relação ao elipsoide)
  ready: false,
  ghost: null, // câmera fantasma do pré-carregamento
}

function applyTint(scene) {
  scene.traverse((o) => {
    if (o.material) {
      o.material.color?.copy(city.tint) // cor do dia/amanhecer (os materiais dos tiles não recebem luz)
      o.material.fog = true
    }
  })
}

function getCity() {
  if (city.tiles) return city
  const t = new TilesRenderer()
  t.registerPlugin(new CesiumIonAuthPlugin({ apiToken: CESIUM_TOKEN, assetId: GOOGLE_3D_TILES_ASSET, autoRefreshToken: true }))
  const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')
  t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }))
  t.registerPlugin(new ReorientationPlugin({ lat: CENTER.lat * DEG, lon: CENTER.lon * DEG, height: 0, recenter: true }))
  t.registerPlugin(new TileCompressionPlugin())
  t.registerPlugin(new TilesFadePlugin({ fadeDuration: 300 }))
  t.addEventListener('load-model', ({ scene }) => applyTint(scene))
  t.addEventListener('load-root-tileset', () => {
    // errorTarget = quantos pixels de "erro" aceitamos antes de pedir um tile mais detalhado.
    // Maior = menos download e mais leve (bom para celular); menor = mais nítido.
    // (definido depois do tileset raiz porque o plugin do Cesium aplica o valor recomendado dele)
    t.errorTarget = window.innerWidth < 800 ? 24 : 14
  })
  t.addEventListener('load-error', (e) => {
    console.warn('[Fortaleza 3D] erro ao carregar:', e?.error?.message || e)
    game.cityError = (game.cityError || 0) + 1
  })
  const wrap = new THREE.Group()
  wrap.name = 'Fortaleza3D'
  wrap.rotation.y = Math.PI
  wrap.scale.setScalar(0.5)
  wrap.add(t.group)
  city.tiles = t
  city.wrap = wrap
  if (typeof window !== 'undefined') window.__fenixCity = city // (diagnóstico pelo console do navegador)
  return city
}

// ---- Calibração da altura: raio vertical logo abaixo da câmera ----
// O elipsoide (altura 0 do plugin) fica a poucos metros do chão real de Fortaleza.
// Os primeiros tiles que chegam são "cascas" grosseiras do planeta inteiro (centenas de km de largura).
// Só vale um acerto num tile pequeno (menos de 3 km de raio = tile da cidade) e perto do elipsoide.
// Repete a cada ~0,5 s durante os primeiros 30 acertos (tiles mais detalhados = chão mais exato).
function calibrate(at, onReady) {
  const c = city
  if (c.calibrated >= 30 || !c.tiles.root) return
  c.tries++
  if (c.tries % 30) return
  c.wrap.updateMatrixWorld(true)
  from.set(at.x, 3000, at.z) // logo abaixo da câmera: é onde os tiles estão mais detalhados
  ray.set(from, down)
  ray.far = 6000
  const hit = ray.intersectObject(c.tiles.group, true)[0]
  if (!hit) return
  const geo = hit.object.geometry
  if (!geo.boundingSphere) geo.computeBoundingSphere()
  if (geo.boundingSphere.radius > 3000) return // ainda é a casca grosseira do planeta
  const raw = hit.point.y - c.wrap.position.y // altura do chão em relação ao elipsoide (unidades)
  if (Math.abs(raw) > 40) return
  // O raio pode cair num telhado: o CHÃO é o ponto mais baixo encontrado → guardamos o menor valor
  c.minRaw = Math.min(c.minRaw, raw)
  c.wrap.position.y = -c.minRaw
  c.calibrated++
  if (!c.ready) {
    c.ready = true
    onReady && onReady()
  }
}

// ---------------------------------------------------------------------------
// Pré-carregamento (montado na órbita das missões de Fortaleza)
// ---------------------------------------------------------------------------
export function CityPrefetch() {
  const { gl, size } = useThree()
  useEffect(() => {
    const c = getCity()
    // Câmera fantasma: onde a esquadrilha aparece depois da entrada (trilho da superfície), olhando para o mar
    const cam = new THREE.PerspectiveCamera(60, size.width / Math.max(1, size.height), 1, 30000)
    cam.position.set(0, CONFIG.railAltitude + 10, CONFIG.surfaceStartZ)
    cam.lookAt(0, 60, CONFIG.surfaceStartZ - 900)
    cam.updateMatrixWorld()
    c.ghost = cam
    c.tiles.setCamera(cam)
    return () => {
      c.tiles.deleteCamera(cam)
      if (c.ghost === cam) c.ghost = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useFrame(() => {
    const c = city
    if (!c.ghost) return
    c.tiles.setResolutionFromRenderer(c.ghost, gl)
    c.wrap.updateMatrixWorld(true) // fora da cena: atualiza as matrizes "na mão"
    c.tiles.update()
    calibrate(c.ghost.position)
  })
  return null
}

// ---------------------------------------------------------------------------
// A cidade na cena (subfase de Fortaleza)
// ---------------------------------------------------------------------------
export default function City3D({ tint = [1, 1, 1], onReady }) {
  const { camera, gl } = useThree()
  const attrEl = useRef(null)
  const st = useRef({ attrT: 0, attr: '' })
  const c = getCity()

  useEffect(() => {
    // Cor do céu desta missão (dia ou amanhecer) em todos os tiles já baixados
    city.tint.setRGB(tint[0], tint[1], tint[2])
    applyTint(city.tiles.group)
    city.tiles.setCamera(camera)
    city.tiles.setResolutionFromRenderer(camera, gl)
    game.city = city.tiles
    if (city.ready) {
      game.cityReady = true
      onReady && onReady(true)
    }
    // Créditos obrigatórios (Google + donos dos dados), no canto da tela
    const el = document.createElement('div')
    el.className = 'city-attrib'
    el.style.display = 'none'
    document.body.appendChild(el)
    attrEl.current = el
    return () => {
      city.tiles.deleteCamera(camera)
      el.remove()
      game.city = null
      game.cityReady = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl])

  useFrame(() => {
    const s = st.current
    city.tiles.setResolutionFromRenderer(camera, gl)
    camera.updateMatrixWorld()
    city.tiles.update()
    calibrate(camera.position)
    // A cidade ficou pronta (aqui ou ainda no pré-carregamento): esconde o mapa plano e mostra os créditos
    if (city.ready && !game.cityReady) {
      game.cityReady = true
      onReady && onReady(true)
    }

    // ---- Créditos (atualiza 1× por segundo) ----
    s.attrT -= 1 / 60
    if (s.attrT <= 0 && attrEl.current) {
      s.attrT = 1
      const txt = city.tiles
        .getAttributions()
        .filter((a) => a.type === 'string')
        .map((a) => a.value)
        .join(' · ')
      const label = txt.includes('Google') ? txt : 'Google' + (txt ? ' · ' + txt : '')
      if (label !== s.attr) {
        s.attr = label
        attrEl.current.textContent = 'Fortaleza 3D: ' + label
      }
      attrEl.current.style.display = city.ready ? 'block' : 'none'
    }
  })

  return <primitive object={c.wrap} dispose={null} />
}
