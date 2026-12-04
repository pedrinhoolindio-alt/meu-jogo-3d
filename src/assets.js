// src/assets.js
// De onde carregar modelos 3D e texturas de planetas.
// 1º tenta a pasta local /assets (npm run dev, se você copiar o repositório fenix-assets para public/assets).
// Se não existir (ex.: Google AI Studio), baixa do repositório público "fenix-assets" pela CDN jsDelivr.
import PHOTOS from './embedded/portraits'

const LOCAL = (import.meta.env.BASE_URL || '/') + 'assets/'
// Versão fixa (commit) para a CDN não servir arquivos antigos do cache
export const ASSETS_VERSION = '68ae89586ab3b52b67dcd0e47061b8999f976956'
// Chave pública do Cesium ion (só funciona no site do jogo: travada por domínio no painel do Cesium).
// Serve para baixar a Fortaleza 3D fotorrealista (Google Photorealistic 3D Tiles). Vazia = usa o mapa plano.
export const CESIUM_TOKEN =
  import.meta.env.VITE_CESIUM_TOKEN ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImxabERIZTh2ZExOWUJCY3giLCJqdGkiOiIwMzY3YmJlNC0zNmQyLTQ5OTYtOWQ4OC01OTEwYmE0MDQ2NTMiLCJpZCI6NTYyNzczLCJzdWIiOiJwZWRyb2FsdmVzIiwiaXNzIjoiaHR0cHM6Ly9hcGkuY2VzaXVtLmNvbSIsImF1ZCI6IkVzcXVhZHJhbyBGZW5peCAtIEZvcnRhbGV6YSAzRCIsImlhdCI6MTc5NjQyMzk3OX0.Ecsvg7jIWy4wWJSzU3MCi6PeU4kDYClGwLGRPumFfBE'
const CDN = `https://cdn.jsdelivr.net/gh/pedrinhoolindio-alt/fenix-assets@${ASSETS_VERSION}/`

let base = CDN

export async function resolveAssetBase() {
  try {
    const r = await fetch(LOCAL + 'manifest.json', { cache: 'no-store' })
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) base = LOCAL
  } catch {
    /* sem pasta local: usa a CDN */
  }
  return base
}

export const modelUrl = (name) => `${base}models/${name}.glb`
export const planetUrl = (file) => `${base}planets/${file}`

// Modelos (Quaternius Ultimate Spaceships Pack — CC0) com mapas PBR gerados
export const SHIPS = {
  player: 'fenix_hd',
  janiele: 'ala_hd',
  wing3: 'fenix_hd', // Jonas voa a nave laranja (a versão "07" da arte)
  fighter: 'caos_hd',
  interceptor: 'caos_hd',
  bomber: 'insurgent_red',
  kamikaze: 'zenith_red',
  gunship: 'omen_red',
  carrier: 'challenger_red',
  sniper: 'spitfire_red',
  swarm: 'zenith_purple',
  ace: 'caos_hd',
  raptor: 'caos_hd',
  corsair: 'caos_hd',
  manta: 'bob_purple',
  warden: 'omen_purple',
  tormenta: 'insurgent_purple',
  lancer: 'spitfire_purple',
  hive: 'challenger_purple',
  motherLeviata: 'navemae_hd',
  motherTita: 'navemae_hd',
  motherColmeia: 'pancake_purple',
  villain: 'villain_hd', // nave do Imperador (caça grande com garras)
  boss: 'boss_hd',
  bossPurple: 'bossPurple_hd',
  allyCruiser: 'cruzador_hd',
  allyCruiser2: 'cruzador2_hd', // segundo cruzador da Fênix (Meshy)
  enemyCruiser: 'navemae_hd',
}

// Naves HD geradas a partir das artes do Pedro (ChatGPT → Tripo AI, image-to-3D) e otimizadas
// (texturas WebP 1024, malha compactada com meshopt). O arquivo vem com ~1 unidade de comprimento,
// nariz para +Z. fit = maior medida horizontal desejada (igual à do modelo antigo que ela substitui);
// exhausts = bocais dos motores em unidades do arquivo original (antes do fit).
export const HD_SHIPS = {
  fenix_hd: { fit: 7, exhausts: [[-0.14, 0.17, -0.5], [0.14, 0.17, -0.5]] },
  ala_hd: { fit: 7, exhausts: [[-0.14, 0.17, -0.5], [0.14, 0.17, -0.5]] },
  cruzador_hd: { fit: 20, flame: 1.6, exhausts: [[0, 0.19, -0.5], [0, 0.09, -0.5]] },
  navemae_hd: { fit: 20, tint: '#a0a0a8', flame: 1.8, exhausts: [[-0.06, 0.1, -0.5], [0.06, 0.1, -0.5]] },
  cruzador2_hd: { fit: 22, rotY: Math.PI / 2, flame: 1.4, exhausts: [[-0.1, -0.03, -0.95], [0.1, -0.03, -0.95], [0, -0.12, -0.95]] },
  // Caça grande do Caos com garras (Meshy) — vira a nave do Imperador e o chefe das fases
  villain_hd: { file: 'reaver_hd', fit: 10, rotY: Math.PI / 2, exhausts: [[-0.2, 0, -0.75], [0.2, 0, -0.75]] },
  boss_hd: { file: 'reaver_hd', fit: 11, rotY: Math.PI / 2, exhausts: [[-0.2, 0, -0.75], [0.2, 0, -0.75]] },
  bossPurple_hd: { file: 'reaver_hd', fit: 11, rotY: Math.PI / 2, tint: '#b49cff', exhausts: [[-0.2, 0, -0.75], [0.2, 0, -0.75]] },
  caos_hd: { fit: 9, tint: '#8c8c96', exhausts: [[-0.12, 0.12, -0.5], [0.12, 0.12, -0.5]] },
}

// Foto/avatar do personagem (data URL embutido — repositório privado)
export const photoUrl = (key) => PHOTOS[key]

// ---------------------------------------------------------------------------
// Qualidade gráfica: 8K (texturas máximas) ou 4K (mais leve)
// ---------------------------------------------------------------------------
export function getQuality() {
  try {
    const q = localStorage.getItem('fenix-gfx')
    if (q === '8k' || q === '4k') return q
  } catch {
    /* ignora */
  }
  // Padrão: 8K em computadores, 4K em celulares
  return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? '4k' : '8k'
}

export function setQuality(q) {
  try {
    localStorage.setItem('fenix-gfx', q)
  } catch {
    /* ignora */
  }
}

// Piloto 3D (personagem "Soldier" com esqueleto e animação, dos exemplos oficiais do three.js).
// Carregado direto do repositório do three.js pela CDN (não é copiado para os nossos repositórios).
export const pilotModelUrl = () =>
  base === LOCAL ? LOCAL + 'pilots/Soldier.glb' : 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Soldier.glb'
