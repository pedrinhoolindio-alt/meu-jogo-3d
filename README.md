# Esquadrão Fênix — Campanha de Metas Sesc & Senac Ceará

Jogo de nave 3D no navegador no estilo **on-rails** (como Star Fox): a esquadrilha avança sozinha e você desvia e atira. Clima de batalha espacial épica.
Feito com React + Vite + Three.js + React Three Fiber + Drei + Postprocessing.

**Jogar online:** https://esquadrao-fenix.vercel.app (publicado automaticamente pela Vercel a cada atualização do GitHub)

## Jogar online (cooperativo, até 6 pessoas)

1. Na tela inicial, clique em **🌐 JOGAR ONLINE → CRIAR SALA**.
2. Clique em **COPIAR LINK PARA OS AMIGOS** e mande o link (ou só o código de 5 letras).
3. Cada amigo abre o link e **escolhe um piloto livre** (Pedro, Janiele, Jonas, Roberta, Ivone ou Alan).
4. O líder (quem criou a sala) escolhe a missão e clica em **COMEÇAR MISSÃO**.

Todos voam juntos contra os mesmos inimigos; quem é abatido volta em 4 s; no fim aparece o ranking de abates.
Sem servidor: os navegadores se conectam direto (WebRTC via Trystero/Nostr). O líder "comanda" a missão
(`src/net.js` e `src/NetSync.jsx`). Para testar em abas do mesmo navegador, adicione `?nettest=1` ao endereço.

## Rodar localmente

```bash
npm install
npm run dev
```

## Controles

| Ação | Tecla |
| --- | --- |
| Mover a nave na tela | Mouse, WASD ou setas |
| Olhar para trás | V (segure) |
| Trocar visão: perseguição → **cinema (câmera colada na nave, dá para ver o piloto)** → **dentro da nave (cabine)** → distante | T ou botão 👁 |
| Atirar | Clique ou Espaço (segure) — a mira trava sozinha em inimigos perto do centro |
| **Super laser** | Segure o tiro ~2 s até a barra encher e **solte**: um raio gigante atravessa e atinge tudo na linha da mira |
| Turbo | Shift |
| Giro evasivo (rebate lasers) | Q / E |
| Mísseis teleguiados | F ou botão do meio |
| Bomba de prótons | B ou botão direito |
| **Câmera de alvo** (janelinha com o piloto inimigo de perto) liga/desliga | R |
| Câmera 360° (modo foto — role o mouse para chegar bem perto da cabine) | C |
| Pausa | P ou Esc |
| Som | M |

No celular: joystick na tela (ou arrastar o dedo) para pilotar e botões de tiro, turbo, giro, míssil e bomba.

O **radar** (canto superior direito) mostra os inimigos à frente; os visíveis ganham colchetes
(vermelho = inimigo, verde = cápsula de meta, rosa = chefe). O escudo se recupera sozinho depois de 3 s sem levar dano.

## Visual

- **Naves HD**: as artes que o Pedro gerou no ChatGPT viraram modelos 3D no Tripo AI e no Meshy AI (image-to-3D) e foram otimizadas
  (texturas WebP, malha meshopt): a nave do jogador (laranja e branca), as alas (azul e amarela), os caças do Caos
  (Vespa, Lança, Espectro, Raptor, Corsário), o cruzador aliado e a nave-mãe do Caos (Leviatã, Titã e cruzador inimigo). Tabela `HD_SHIPS` em `src/assets.js`.

- Caças **FÊNIX FX-1** feitos em código com detalhe: placas e rebites no casco, nome pintado no nariz, canhões nas pontas das asas,
  motores com bocal aceso, luzes de navegação e **cabine de vidro com piloto** (capacete, viseira, macacão, mãos no manche e painel aceso).
  Cada piloto tem sua cor: Pedro (azul, Fênix 1), Janiele (rosa, Fênix 2) e Fênix 3 (laranja). Arquivo: `src/FenixShip.jsx`.
- Caças inimigos Vespa, Lança, Espectro, Raptor e Corsário também têm cabine e **piloto do Caos** (capacete preto, viseira vermelha acesa, respirador).
  A **visão do inimigo** (`src/TargetCam.jsx`) mostra, de dentro da cabine do caça do Caos mais próximo, a nossa esquadrilha vindo de frente.
- Explosões de cinema (`src/Explosions.jsx`): clarão, bola de fogo turbulenta, fumaça que sobe, faíscas esticadas,
  destroços girando que soltam fogo e fumaça. Naves avariadas soltam fumaça (e labaredas quando estão quase caindo);
  a sua nave também, quando o escudo fica baixo.
- Rastros de vapor nas pontas das asas (`src/Ribbon.jsx`) e nuvens na altura do voo no céu de Fortaleza.
- Sons gravados de verdade (explosões, lasers, impactos de metal, míssil — Kenney Sci-Fi Sounds, CC0) misturados com
  grave sintetizado e reverberação (`src/audio.js`).
- Reflexos de estúdio no metal e no vidro, curva de cor de cinema (ACES), grão de filme leve e antisserrilhado SMAA (`src/Effects.jsx`).

## Equipe

No modo solo, **todos os pilotos voam com você** (Janiele, Jonas, Roberta, Ivone e Alan), cada um com IA própria: caçam inimigos livremente pelo cenário (`src/Wingmen.jsx`).

Retratos de piloto fotorrealistas (gerados no ChatGPT a partir das fotos da equipe; originais em `assets-src/originals/pilots/`,
recortes em `assets-src/portraits/`): Pedro (Fênix Líder), Janiele (Fênix 2), **Jonas (Fênix 3, novo)**, Cmdte. Roberta, Ivone e Alan.
O holograma da nave do Imperador mostra o Eduardo pilotando.

## Vilão

**Lorde Eduardo Cavalcante**, Imperador da Armada do Caos, fala pelo rádio no começo de cada missão, quando chegam
as naves-mãe, na entrada da atmosfera e no fim da batalha final. O avatar é gerado a partir da foto por
`scripts/make-villain.py` (o retrato atual é a foto original dele, em `assets-src/portraits/eduardo.jpg`).

Poderes do Imperador (um a cada 30–45 s, anunciado no rádio com o bordão):

| Poder | Efeito |
| --- | --- |
| Demanda aleatória | Onda surpresa de 6 naves sorteadas |
| Não tão fazendo nada | Alas param de atirar e o turbo trava por 8 s |
| Olha a meta | O prazo perde 10 s (na missão do chefe, chama 4 ases) |
| Teorema de Salsa | Esquerda e direita invertidas por 5 s |
| Tá uma bosta | Golpe de 15% no escudo (nunca derruba a nave) |

## Campanha

Cada missão tem duas etapas: **combate em órbita** e, na metade do prazo, a **entrada na atmosfera**
(cinemática com reentrada em chamas) para a batalha perto do solo.

| # | Org. | Missão | Órbita → Atmosfera | Meta | Naves-mãe |
| --- | --- | --- | --- | --- | --- |
| 1 | SENAC | Campanha de Matrículas | Terra → **céu de Fortaleza-CE** | 16 matrículas | Leviatã (sobre Fortaleza) |
| 2 | SESC | Saúde & Odontologia | Lua → superfície lunar | 8 atendimentos | Colmeia-Mãe |
| 3 | SENAC | Ativo Aula | Marte → Valles Marineris | 20 turmas | Titã · Leviatã |
| 4 | SESC | Turismo Social & Cultura | Júpiter → topo das nuvens | 9 passageiros | Colmeia-Mãe |
| 5 | FECOMÉRCIO | Ouvidoria em Dia | Saturno → tempestade | 24 respostas | Leviatã · Titã · Colmeia-Mãe |
| 6 | SESC + SENAC | Fechamento Anual de Metas | Bloqueio em órbita → **amanhecer sobre Fortaleza** | Destruir a Fortaleza do Caos | Titã |

**Fortaleza em 3D de verdade:** os prédios, ruas e a Beira-Mar vêm do Google Photorealistic 3D Tiles (pelo Cesium ion, chave travada no domínio do jogo; código em `src/City3D.jsx`). A cidade começa a baixar ainda na órbita. `?cidade=0` desliga a cidade 3D.

Enquanto a cidade 3D carrega (ou se ela falhar), o solo de Fortaleza usa **imagens de satélite reais** baixadas na hora pelo navegador (Esri World Imagery;
se não estiver disponível, Sentinel-2 cloudless da EOX). Os créditos aparecem no canto da tela.

No fim de cada missão, o relatório mostra meta × realizado, % de atingimento e estrelas
(★ meta 100% · ★ superação 130% · ★ bônus). O fim da campanha traz o **Relatório Anual de Metas**.
As missões ficam em `MISSIONS` (`src/gameState.js`) — dá para mudar metas, prazos, inimigos e naves-mãe ali.

## Frota inimiga (só naves — sem meteoros)

| Tipo | Nave | Comportamento |
| --- | --- | --- |
| Caças | Vespa, Lança, Espectro (ás), Raptor | Passam atirando, arremetem e voltam |
| Suicidas | Agulha, Enxame (em grupos de 4) | Perseguem e colidem |
| Atiradores | Ferrão, Arpão | Mira laser vermelha + tiro carregado de longe |
| Pesadas | Martelo, Ômega, Sentinela | Circulam a distância e disparam em leque |
| Teleguiado | Arraia, Tormenta | Plasma roxo que persegue (dá para derrubar a tiros) |
| Passadas | Corsário | Ataques laterais |
| Porta-naves | Colmeia, Colmeia Real | Lançam Agulhas / Enxames |
| **Naves-mãe** | Leviatã, Titã, Colmeia-Mãe | Torres no casco + hangares que lançam caças + reator na traseira (ponto fraco, com escudo enquanto houver torres). Vale 5 na meta |
| **Chefe** | Fortaleza Korrath | 4 torres protegem o núcleo |

## Chefes (estilo Star Fox)

**Câmera de cinema** (`src/cine.js`): quando um chefe chega, entram faixas pretas de filme e a câmera faz três tomadas (sobre o ombro da sua nave com zoom, órbita em volta do chefe e ângulo de baixo para cima com o nome dele). Na derrota, órbita lenta em câmera lenta enquanto ele explode. Você não leva dano durante a cena; **Enter** ou o botão **PULAR** encerra.

- Missões 1 a 5: quando o prazo acaba, aparece o **CHEFE DA FASE** (o prazo fica parado; a missão termina ao derrotá-lo):
  Encouraçado Evasão, Colmeia das Agendas Lotadas, Dreadnought Adiamento, Catamarã do Bloqueio e Fortaleza das Pendências.
  Quatro torres protegem o núcleo; cada chefe é mais resistente que o anterior.
- Missão 6: Fortaleza Korrath e, depois dela, o **Imperador Eduardo Cavalcante gigante** no céu de Fortaleza:
  duas mãos enormes dão tapas na rota da esquadrilha (palmas vermelhas são o ponto fraco); sem as mãos,
  o rosto perde o escudo e ataca com anéis de plasma e enxames.

## Armas e itens

5 níveis de arma (duplo → quádruplo → plasma → plasma em leque → hiper-laser perfurante), mísseis
teleguiados, bombas de prótons e drone de escolta. Itens: escudo (azul), arma (dourado), bomba (vermelho),
mísseis (laranja), drone (ciano) e cápsulas de meta (verde).

Os arquivos grandes (modelos e texturas) ficam no repositório público
[fenix-assets](https://github.com/pedrinhoolindio-alt/fenix-assets) e são baixados pela CDN jsDelivr.

## Estrutura

| Arquivo | Função |
| --- | --- |
| `src/gameState.js` | Estado mutável, `CONFIG` (voo/ajustes), `ENEMY_TYPES`, `MOTHERSHIP_TYPES`, `MISSIONS`, colisões e alvos |
| `src/Director.jsx` | Roteiro da missão: etapas, nascimento de inimigos e naves-mãe, chefe e rádio |
| `src/Player.jsx` | Trilho on-rails, movimento no quadrado, câmeras (perseguição, cabine, distante), mira automática, reentrada |
| `src/Enemies.jsx` / `src/Motherships.jsx` / `src/Boss.jsx` | Inimigos, naves-mãe e chefe |
| `src/Lasers.jsx` / `src/EnemyLasers.jsx` / `src/Missiles.jsx` | Tiros, bomba, mísseis e drone |
| `src/Space.jsx` / `src/Surface.jsx` | Planetas em órbita e subfase planetária (Fortaleza, Lua, Marte, Júpiter, Saturno) |
| `src/FenixShip.jsx` | Caça do jogador e das alas, com cabine e piloto |
| `src/Wingmen.jsx` / `src/Pickups.jsx` | Alas e itens |
| `src/Explosions.jsx` / `src/Environment.jsx` / `src/Effects.jsx` | Visual |
| `src/characters.js` / `src/radio.js` | Elenco e falas do rádio |
| `src/audio.js` | Efeitos sonoros e música |
| `src/ui/*` | HUD (radar, marcadores 360°), rádio, retratos e telas |

## Créditos

- Naves HD: artes do Pedro (ChatGPT) → Tripo AI e Meshy AI (modelos públicos, uso não comercial)
- Naves: Quaternius Ultimate Spaceships Pack (CC0)
- Terra: NASA Visible Earth (domínio público) · Céu: ESA/Gaia/DPAC (CC BY-SA 3.0 IGO)
- Planetas: Solar System Scope (CC BY 4.0)
- Sons: Kenney Sci-Fi Sounds (CC0)
- Fortaleza 3D: Google Photorealistic 3D Tiles (via Cesium ion), créditos exibidos na tela durante o voo
- Fortaleza (mapa plano): Esri, Maxar, Earthstar Geographics e comunidade GIS · Sentinel-2 cloudless — s2maps.eu, EOX IT Services GmbH (dados Copernicus 2016, CC BY 4.0)
