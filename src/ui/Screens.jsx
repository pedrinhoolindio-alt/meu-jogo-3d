// src/ui/Screens.jsx
// Telas: título, briefing da missão, relatório da missão, pausa e relatório anual (fim de jogo).
import { useEffect, useState } from 'react'
import { useUI } from '../store'
import { startGame, togglePause, toMenu, startMission, nextMission, openHangar, closeHangar, togglePhoto, startOnlineMission } from '../flow'
import { net, openRoom, leaveRoom, pickPilot, shareLink, PILOTS, ranking } from '../net'
import { ui } from '../store'
import { initAudio } from '../audio'
import { getQuality, setQuality } from '../assets'
import { LOCATIONS } from '../Space'
import { MISSIONS, MOTHERSHIP_TYPES, game } from '../gameState'
import { CAST } from '../characters'
import { playIntro } from '../audio'
import Portrait from './Portrait'

const stop = (e) => e.stopPropagation()
export const ORG_COLORS = { SESC: '#e8402f', SENAC: '#2f8fff', FECOMÉRCIO: '#2fd0b0', 'SESC + SENAC': '#ffb347' }

function Controls() {
  return (
    <div className="controls">
      <div><kbd>Mouse</kbd> / <kbd>WASD</kbd> ou <b>Joystick Touch</b> mover a nave (a esquadrilha avança sozinha)</div>
      <div><kbd>R</kbd> câmera de alvo (vê o <b>piloto inimigo</b> de perto)</div>
      <div><kbd>T</kbd> trocar visão: perseguição · <b>cinema (veja o piloto)</b> · <b>dentro da nave</b> · distante</div>
      <div><kbd>V</kbd> olhar para trás · o escudo se recupera sozinho fora da linha de fogo</div>
      <div><kbd>Clique</kbd> / <kbd>Espaço</kbd> ou <b>Botão TIRO</b> atirar</div>
      <div><b>Segure o tiro</b> para carregar o <b>SUPER LASER</b> e <b>solte</b> com a barra cheia</div>
      <div><kbd>Shift</kbd> ou <b>Botão TURBO</b> acelerar</div>
      <div><kbd>Q</kbd> <kbd>E</kbd> ou <b>Botão GIRO</b> esquiva (rebate lasers)</div>
      <div><kbd>F</kbd> / <kbd>Botão do meio</kbd> mísseis teleguiados</div>
      <div><kbd>B</kbd> ou <b>Botão BOMBA</b> detonar</div>
      <div><kbd>C</kbd> câmera 360° (modo foto)</div>
      <div><kbd>P</kbd> ou <b>Botão ⏸</b> pausar · <kbd>M</kbd> som</div>
      <div className="mobile-hint" style={{ gridColumn: '1 / -1', color: 'var(--cyan)', marginTop: '4px' }}>
        📱 Celular: Use o Joystick na esquerda e os botões táticos na direita (com Auto-Tiro opcional)
      </div>
    </div>
  )
}

function Stars({ n, max = 3 }) {
  return (
    <span className="stars">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < n ? 'on' : ''}>★</span>
      ))}
    </span>
  )
}

const OrgTag = ({ org }) => (
  <span className="org-tag" style={{ '--org': ORG_COLORS[org] || '#7cf3ff' }}>
    {org}
  </span>
)

// Qualidade das texturas dos planetas (vale a partir do próximo carregamento da página)
function QualityToggle() {
  const [q, setQ] = useState(getQuality())
  const change = () => {
    const next = q === '8k' ? '4k' : '8k'
    setQuality(next)
    setQ(next)
    window.location.reload()
  }
  return (
    <button className="btn small" onClick={change} title="Texturas dos planetas">
      GRÁFICOS: {q.toUpperCase()}
    </button>
  )
}

// Hangar: a nave gira sozinha e o jogador pode arrastar para olhar de qualquer ângulo
function Hangar() {
  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Escape' || e.code === 'Enter') closeHangar()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="cam-overlay">
      <div className="cam-title">HANGAR · CAÇA FÊNIX-1 “EXECUTOR”</div>
      <div className="cam-sub">Arraste para girar 360° · role para aproximar · {LOCATIONS.earth.name}</div>
      <button className="btn small" onClick={closeHangar}>
        VOLTAR
      </button>
    </div>
  )
}

// Modo foto durante a missão (tecla C): ação congelada, câmera livre
function Photo() {
  return (
    <div className="cam-overlay">
      <div className="cam-title">MODO FOTO 360°</div>
      <div className="cam-sub">Arraste para girar · role para aproximar · C para voltar ao combate</div>
      <button className="btn small" onClick={togglePhoto}>
        VOLTAR AO COMBATE
      </button>
    </div>
  )
}

function openLobby() {
  initAudio()
  game.phase = 'lobby'
  ui.set({ phase: 'lobby' })
}

function Title() {
  const best = useUI((s) => s.best)
  // Chegou pelo link de uma sala (?sala=CÓDIGO): vai direto para a sala
  useEffect(() => {
    if (new URLSearchParams(location.search).get('sala')) openLobby()
  }, [])

  useEffect(() => {
    playIntro()
    const onUserGesture = () => {
      playIntro()
      window.removeEventListener('click', onUserGesture)
      window.removeEventListener('keydown', onUserGesture)
      window.removeEventListener('touchstart', onUserGesture)
    }
    window.addEventListener('click', onUserGesture)
    window.addEventListener('keydown', onUserGesture)
    window.addEventListener('touchstart', onUserGesture)
    return () => {
      window.removeEventListener('click', onUserGesture)
      window.removeEventListener('keydown', onUserGesture)
      window.removeEventListener('touchstart', onUserGesture)
    }
  }, [])

  return (
    <div className="screen title-screen" onMouseDown={stop}>
      <div className="logo">
        <div className="logo-top">ESQUADRÃO</div>
        <div className="logo-main">FÊNIX</div>
        <div className="logo-sub">CAMPANHA DE METAS · SESC & SENAC CEARÁ</div>
      </div>
      <p className="story">
        A Armada do Caos Operacional, do Almirante Korrath e de um chefe misterioso, quer derrubar as metas do ano. Pedro, lidere o Esquadrão Fênix em 6
        missões — matrículas, atendimentos, turmas, turismo, ouvidoria e o fechamento anual — e bata cada meta antes do prazo.
      </p>
      <div className="crew">
        {/* O vilão fica de fora de propósito: ele é a surpresa da primeira missão */}
        {['pedro', 'janiele', 'jonas', 'roberta', 'ivone', 'alan'].map((id) => (
          <div className={`crew-card ${CAST[id].hostile ? 'enemy' : ''}`} key={id} style={{ '--accent': CAST[id].color }}>
            <Portrait who={id} />
            <div className="crew-name">{CAST[id].name}</div>
            <div className="crew-role">{CAST[id].role}</div>
          </div>
        ))}
      </div>
      <div className="title-actions">
        <button id="botao-start" className="btn primary" onClick={startGame}>
          INICIAR CAMPANHA
        </button>
        <button className="btn online" onClick={openLobby}>
          🌐 JOGAR ONLINE
        </button>
        <button className="btn" onClick={openHangar}>
          VER NAVE 360°
        </button>
        <QualityToggle />
      </div>
      {best > 0 && <div className="best">RECORDE: {best.toLocaleString('pt-BR')}</div>}
      <Controls />
    </div>
  )
}

function Briefing() {
  const index = useUI((s) => s.mission)
  const m = MISSIONS[index]
  const speaker = CAST[m.speaker]
  // Enter ou Espaço também iniciam a missão
  useEffect(() => {
    const onKey = (e) => {
      if (!e.repeat && (e.code === 'Enter' || e.code === 'Space')) startMission()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="screen briefing-screen" onMouseDown={stop}>
      <div className="mission-card" style={{ '--org': ORG_COLORS[m.org] }}>
        <div className="mission-head">
          <span className="mission-num">MISSÃO {index + 1} / {MISSIONS.length}</span>
          <OrgTag org={m.org} />
        </div>
        <h2 className="mission-title">{m.title}</h2>
        <div className="mission-place">{m.place}</div>
        <div className="mission-brief" style={{ '--accent': speaker.color }}>
          <div className="mission-portrait">
            <Portrait who={m.speaker} />
          </div>
          <div>
            <div className="radio-name">{speaker.name}</div>
            <p>{m.briefing}</p>
          </div>
        </div>
        <div className="objectives">
          <div className="obj main">
            <span>META</span>
            <b>{m.boss ? 'Destruir a Fortaleza do Caos' : `${m.indicator.meta} ${m.indicator.label}`}</b>
          </div>
          {!m.boss && (
            <div className="obj">
              <span>PRAZO</span>
              <b>{m.duration} segundos</b>
            </div>
          )}
          <div className="obj">
            <span>BÔNUS</span>
            <b>{m.bonus.label}</b>
          </div>
          <div className="obj wide">
            <span>ETAPAS</span>
            <b>{m.boss ? `Órbita (${m.orbitKills} abates) → atmosfera → Fortaleza Korrath → o Imperador em pessoa` : `Órbita → atmosfera na metade do prazo → chefe da fase no fim: ${m.stageBoss?.name || ''}`}</b>
          </div>
          {m.motherships && (
            <div className="obj wide">
              <span>NAVES-MÃE</span>
              <b>
                {Object.entries(m.motherships)
                  .map(([st, list]) => list.map((t) => `${MOTHERSHIP_TYPES[t].name} (${st === 'orbit' ? 'órbita' : 'atmosfera'})`).join(', '))
                  .join(' · ')}
              </b>
            </div>
          )}
          <div className="obj wide">
            <span>ESTRELAS</span>
            <b>★ meta 100% · ★ superação 130% · ★ bônus</b>
          </div>
        </div>
        <button className="btn primary" onClick={startMission}>
          INICIAR MISSÃO
        </button>
        <div className="hint-small">Enter / Espaço</div>
      </div>
    </div>
  )
}

function Debrief() {
  const r = useUI((s) => s.debrief)
  useEffect(() => {
    const onKey = (e) => {
      if (!e.repeat && (e.code === 'Enter' || e.code === 'Space')) nextMission()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  if (!r) return null
  const hit = r.pct >= 100
  const comment = r.pct >= 130 ? 'Superação! Resultado acima de 130% da meta.' : hit ? 'Meta batida dentro do prazo. Ótimo trabalho!' : 'Meta não atingida. Vamos recuperar na próxima missão!'
  return (
    <div className="screen debrief-screen" onMouseDown={stop}>
      <div className="mission-card" style={{ '--org': ORG_COLORS[r.org] }}>
        <div className="mission-head">
          <span className="mission-num">RELATÓRIO DA MISSÃO</span>
          <OrgTag org={r.org} />
        </div>
        <h2 className="mission-title">{r.title}</h2>
        <div className={`big-pct ${hit ? 'ok' : 'bad'}`}>{r.pct}%</div>
        <div className="pct-label">de atingimento da meta</div>
        <div className="gauge">
          <div className={`gauge-fill ${hit ? 'ok' : 'bad'}`} style={{ width: `${Math.min(100, r.pct / 1.5)}%` }} />
          <div className="gauge-mark" />
        </div>
        <div className="kpis">
          <div><span>META</span><b>{r.meta}</b></div>
          <div><span>REALIZADO</span><b>{r.realized}</b></div>
          <div><span>PRECISÃO</span><b>{r.accuracy}%</b></div>
        </div>
        <div className={`bonus-line ${r.bonusOk ? 'ok' : 'bad'}`}>
          {r.bonusOk ? '✔' : '✖'} Bônus: {r.bonusLabel} (obtido: {r.bonusValue})
        </div>
        <Stars n={r.stars} />
        <div className="mission-brief" style={{ '--accent': CAST.alan.color }}>
          <div className="mission-portrait">
            <Portrait who="alan" />
          </div>
          <div>
            <div className="radio-name">{CAST.alan.name} · BI</div>
            <p>{comment}</p>
          </div>
        </div>
        <NetRanking />
        {!net.online || net.isHost ? (
          <button className="btn primary" onClick={nextMission}>
            PRÓXIMA MISSÃO {net.online ? '(PARA TODOS)' : ''}
          </button>
        ) : (
          <div className="lobby-status">Aguardando o líder da sala começar a próxima missão…</div>
        )}
      </div>
    </div>
  )
}

// Ranking da sala (quem derrubou mais)
function NetRanking() {
  useUI((s) => s.ranking)
  if (!net.online) return null
  const list = ranking()
  if (!list.length) return null
  return (
    <table className="net-ranking">
      <tbody>
        {list.map((p, i) => (
          <tr key={p.id} style={{ color: CAST[p.char].color }}>
            <td>{i + 1}º</td>
            <td>
              <b>{CAST[p.char].name}</b> {p.id === net.selfId ? '(você)' : ''}
            </td>
            <td style={{ textAlign: 'right' }}>{p.kills} abates</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---------------------------------------------------------------------------
// SALA ONLINE: criar/entrar, escolher piloto, líder começa a missão
// ---------------------------------------------------------------------------
function Lobby() {
  const lobby = useUI((s) => s.netLobby)
  const [code, setCode] = useState(() => (new URLSearchParams(location.search).get('sala') || '').toUpperCase())
  const [mission, setMission] = useState(0)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  // Entrou pelo link (?sala=CÓDIGO): já conecta
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('sala')
    if (c && !net.online) {
      setBusy(true)
      openRoom({ create: false, code: c }).finally(() => setBusy(false))
    }
  }, [])

  const inRoom = net.online && lobby
  const players = inRoom ? Object.values(lobby.players) : []
  const takenBy = {}
  for (const p of players) if (p.char) takenBy[p.char] = p.id
  const ready = players.filter((p) => p.char)

  const create = async () => {
    setBusy(true)
    await openRoom({ create: true })
    setBusy(false)
    const saved = localStorage.getItem('fenix-pilot')
    pickPilot(saved && PILOTS.includes(saved) ? saved : 'pedro')
  }
  const join = async () => {
    if (code.trim().length < 4) return
    setBusy(true)
    await openRoom({ create: false, code: code.trim() })
    setBusy(false)
  }
  const copy = async () => {
    const link = shareLink()
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      prompt('Copie o link da sala:', link)
    }
  }
  const back = async () => {
    await leaveRoom()
    game.phase = 'title'
    ui.set({ phase: 'title' })
  }

  return (
    <div className="screen lobby-screen" onMouseDown={stop}>
      <div className="lobby-card">
        <h2>🌐 JOGAR ONLINE</h2>
        <div className="lobby-status">{busy ? 'Conectando…' : net.status}</div>

        {!inRoom && (
          <>
            <p>Crie uma sala e mande o link para os amigos, ou digite o código da sala de alguém.</p>
            <div className="lobby-row">
              <button className="btn primary" onClick={create} disabled={busy}>
                CRIAR SALA
              </button>
            </div>
            <div className="lobby-row">
              <input className="lobby-input" maxLength={5} placeholder="CÓDIGO" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && join()} />
              <button className="btn" onClick={join} disabled={busy}>
                ENTRAR NA SALA
              </button>
            </div>
          </>
        )}

        {inRoom && (
          <>
            <div className="lobby-row">
              <span>SALA</span>
              <span className="lobby-code">{net.code}</span>
              <button className="btn" onClick={copy}>
                {copied ? 'LINK COPIADO ✔' : 'COPIAR LINK PARA OS AMIGOS'}
              </button>
            </div>
            <div>Escolha o seu piloto:</div>
            <div className="pilot-grid">
              {PILOTS.map((id) => {
                const owner = takenBy[id]
                const mine = owner === net.selfId
                const taken = owner && !mine
                return (
                  <div key={id} className={`pilot-pick ${mine ? 'mine' : ''} ${taken ? 'taken' : ''}`} style={{ '--accent': CAST[id].color }} onClick={() => !taken && pickPilot(id)}>
                    <Portrait who={id} />
                    {CAST[id].name}
                    <span className="who">{mine ? 'VOCÊ' : taken ? 'OCUPADO' : ''}</span>
                  </div>
                )
              })}
            </div>
            <div className="lobby-players">
              Na sala: {players.length} {players.length === 1 ? 'jogador' : 'jogadores'} · prontos: {ready.map((p) => CAST[p.char].name).join(', ') || '—'}
            </div>
            {net.isHost ? (
              <div className="lobby-row">
                <select className="lobby-input" style={{ width: 'auto', letterSpacing: 0, fontSize: 15 }} value={mission} onChange={(e) => setMission(Number(e.target.value))}>
                  {MISSIONS.map((m, i) => (
                    <option key={i} value={i}>
                      Missão {i + 1} · {m.title}
                    </option>
                  ))}
                </select>
                <button className="btn primary" disabled={!net.me.char} onClick={() => startOnlineMission(mission)}>
                  COMEÇAR MISSÃO ({ready.length})
                </button>
              </div>
            ) : (
              <div className="lobby-status">{net.me.char ? 'Pronto! Aguardando o líder começar a missão…' : 'Escolha um piloto livre.'}</div>
            )}
          </>
        )}
        <div className="lobby-row">
          <button className="btn" onClick={back}>
            {inRoom ? 'SAIR DA SALA' : 'VOLTAR'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Pause() {
  return (
    <div className="screen pause-screen" onMouseDown={stop}>
      <h2>PAUSADO</h2>
      <button className="btn primary" onClick={togglePause}>
        CONTINUAR
      </button>
      <button className="btn" onClick={toMenu}>
        {net.online ? "VOLTAR À SALA" : "ABANDONAR CAMPANHA"}
      </button>
      <Controls />
    </div>
  )
}

function Result({ kind }) {
  const result = useUI((s) => s.result)
  const best = useUI((s) => s.best)
  if (!result) return null
  const win = kind === 'victory'
  const speaker = win ? 'roberta' : 'janiele'
  const quote = win
    ? `Pedro, fechamos o ano com ${result.overall}% de atingimento médio das metas. O Sesc e o Senac agradecem a você e à equipe!`
    : 'A gente te tira daí, Pedro. Respira fundo e volta pro cockpit — as metas ainda podem ser batidas!'
  return (
    <div className={`screen result-screen ${win ? 'win' : 'lose'}`} onMouseDown={stop}>
      <h1>{win ? 'METAS DO ANO FECHADAS!' : 'NAVE ABATIDA'}</h1>
      <div className="result-quote" style={{ '--accent': CAST[speaker].color }}>
        <div className="result-portrait">
          <Portrait who={speaker} />
        </div>
        <div>
          <div className="radio-name">{CAST[speaker].name}</div>
          <p>{quote}</p>
        </div>
      </div>

      {/* Relatório anual de metas */}
      <div className="report">
        <div className="report-title">RELATÓRIO ANUAL DE METAS</div>
        <table>
          <thead>
            <tr>
              <th>Missão</th>
              <th>Meta</th>
              <th>Realizado</th>
              <th>%</th>
              <th>Bônus</th>
              <th>Estrelas</th>
            </tr>
          </thead>
          <tbody>
            {result.report.map((r, i) => (
              <tr key={i}>
                <td>
                  <OrgTag org={r.org} /> {r.title}
                  {r.incomplete && <em> (interrompida)</em>}
                </td>
                <td>{r.meta}</td>
                <td>{r.realized}</td>
                <td className={r.pct >= 100 ? 'ok' : 'bad'}>{r.pct}%</td>
                <td className={r.bonusOk ? 'ok' : 'bad'}>{r.bonusOk ? '✔' : '✖'}</td>
                <td>
                  <Stars n={r.stars} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="report-total">
          <span>
            Atingimento médio: <b className={result.overall >= 100 ? 'ok' : 'bad'}>{result.overall}%</b>
          </span>
          <span>
            Estrelas: <b>{result.stars}</b> / {result.maxStars}
          </span>
          <span>
            Pontos: <b>{result.score.toLocaleString('pt-BR')}</b>
          </span>
        </div>
      </div>

      <NetRanking />
      {result.newRecord ? <div className="record">★ NOVO RECORDE ★</div> : <div className="best">RECORDE: {best.toLocaleString('pt-BR')}</div>}
      {!net.online && (
        <button className="btn primary" onClick={startGame}>
          {win ? 'JOGAR NOVAMENTE' : 'TENTAR NOVAMENTE'}
        </button>
      )}
      <button className="btn" onClick={toMenu}>
        {net.online ? "VOLTAR À SALA" : "MENU PRINCIPAL"}
      </button>
    </div>
  )
}

export default function Screens() {
  const phase = useUI((s) => s.phase)
  if (phase === 'title') return <Title />
  if (phase === 'lobby') return <Lobby />
  if (phase === 'hangar') return <Hangar />
  if (phase === 'photo') return <Photo />
  if (phase === 'briefing') return <Briefing />
  if (phase === 'debrief') return <Debrief />
  if (phase === 'paused') return <Pause />
  if (phase === 'gameover' || phase === 'victory') return <Result kind={phase} />
  return null
}
