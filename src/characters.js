// src/characters.js
// Elenco do jogo e todas as falas do rádio.
// Os aliados usam fotos (src/embedded/portraits.js); o vilão é uma ilustração (ui/Portrait.jsx).

export const CAST = {
  pedro: {
    name: 'Pedro',
    role: 'Fênix Líder · Piloto principal',
    color: '#ffd84a',
    photo: 'pedro',
  },
  roberta: {
    name: 'Cmdte. Roberta',
    role: 'Comandante · Cruzador Aurora',
    color: '#4fb3ff',
    photo: 'roberta',
  },
  ivone: {
    name: 'Ivone',
    role: 'Chefe do Centro de Comando',
    color: '#ffb347',
    photo: 'ivone',
  },
  janiele: {
    name: 'Janiele',
    role: 'Chefe da Equipe · Fênix 2',
    color: '#ff7ad9',
    photo: 'janiele',
  },
  jonas: {
    name: 'Jonas',
    role: 'Piloto · Fênix 3',
    color: '#ff8a3d',
    photo: 'jonas',
  },
  alan: {
    name: 'Alan',
    role: 'Inteligência & BI',
    color: '#9dff8a',
    photo: 'alan',
  },
  eduardo: {
    name: 'Lorde Eduardo Cavalcante',
    role: 'Imperador da Armada do Caos',
    color: '#ff2a3a',
    photo: 'eduardo',
    hostile: true, // transmissão inimiga (moldura vermelha com interferência)
  },
  korrath: {
    name: 'Almirante Vex Korrath',
    role: 'Armada do Caos Operacional',
    color: '#ff4d5e',
    hostile: true,
  },
}

const l = (who, text) => ({ who, text })

// Falas do vilão: uma por missão na abertura, mais provocações em momentos-chave
const VILLAIN_INTRO = [
  'Esquadrão Fênix... Eu sou Eduardo Cavalcante, Imperador da Armada do Caos. As matrículas de Fortaleza agora pertencem a mim.',
  'Vocês chamam isso de atendimento? Minha Colmeia-Mãe vai lotar cada agenda até o último horário.',
  'Turmas confirmadas? Eu adio todas. Espectros, tragam-me a nave do Pedro.',
  'Nenhum ônibus sai de Júpiter sem a minha autorização. Bloqueiem as rotas!',
  'Mil manifestações pendentes... e cada uma delas tem a minha assinatura.',
  'Hoje o amanhecer de Fortaleza será vermelho. Korrath, prepare a fortaleza. Eu mesmo vou assistir à queda do Fênix.',
]

export const LINES = {
  briefing: [l('roberta', 'Esquadrão Fênix, aqui é a comandante Roberta. As metas do Sesc e do Senac dependem de vocês. Pedro, você lidera!')],
  briefing2: [
    l('janiele', 'Janiele na sua asa esquerda, Pedro. Equipe pronta — vamos mostrar como se voa!'),
    l('jonas', 'Jonas, Fênix 3, na sua asa direita. Pode ir na frente, Pedro, que eu cubro.'),
  ],
  wave1: [l('ivone', 'Centro de Comando: primeira linha rompida! Interceptadores entrando pelos flancos.')],
  wave2: [l('ivone', 'Centro de Comando: bombardeiros pesados no radar. Derrubem antes que alcancem a Aurora!')],
  bossWarning: [l('ivone', 'Alerta máximo! Assinatura gigante saindo do hiperespaço... é a Fortaleza Korrath!')],
  bossTaunt: [l('korrath', 'Fechamento de metas? Não enquanto o Caos Operacional existir! Fortaleza, abrir fogo!')],
  villainIntro: VILLAIN_INTRO.map((t) => l('eduardo', t)),
  villainMother: [
    l('eduardo', 'Contemplem o poder da minha frota. Nenhum escudo do Sesc resiste a uma nave-mãe.'),
    l('eduardo', 'Mais uma nave-mãe, Pedro. Eu tenho quantas forem necessárias.'),
  ],
  villainMotherDown: [
    l('eduardo', 'Uma nave-mãe inteira... Impressionante. Mas o Império não perdoa.'),
    l('eduardo', 'Você destrói minhas naves, mas não destrói o Caos Operacional!'),
  ],
  villainEntry: [l('eduardo', 'Desçam atrás de mim se tiverem coragem. O céu de Fortaleza é meu território.')],
  villainLowShield: [
    l('eduardo', 'Sinto o seu escudo falhando, Pedro. Junte-se a mim e as metas serão suas.'),
    l('eduardo', 'Renda-se. Sua equipe não pode salvá-lo agora.'),
  ],
  villainBoss: [l('eduardo', 'Korrath, falhe comigo e será transferido para o setor de arquivo morto. ATAQUE!')],
  // ---- Poderes do Imperador (com os bordões) ----
  villainPower_demanda: [
    l('eduardo', 'DEMANDA ALEATÓRIA! Ninguém pediu, ninguém planejou... e é para ontem!'),
    l('eduardo', 'Chegou uma DEMANDA ALEATÓRIA para vocês, Esquadrão. Urgente, claro.'),
  ],
  villainPower_naoFazendo: [
    l('eduardo', 'Olha só essas alas... NÃO TÃO FAZENDO NADA! Pois agora vão ficar paradas de vez.'),
    l('eduardo', 'Janiele, Fênix 3... NÃO TÃO FAZENDO NADA! E esse turbo também vai descansar.'),
  ],
  villainPower_meta: [
    l('eduardo', 'OLHA A META, Pedro! OLHA A META! O seu prazo acabou de encolher.'),
    l('eduardo', 'OLHA A META! Eu adiantei o relógio de vocês. De nada.'),
  ],
  villainPower_salsa: [
    l('eduardo', 'Pelo TEOREMA DE SALSA: o que é esquerda vira direita, e o que é direita... vira problema seu.'),
    l('eduardo', 'Aplicando o TEOREMA DE SALSA! Nenhum manual explica isso, Pedro.'),
  ],
  villainPower_bosta: [
    l('eduardo', 'Esse escudo aí? TÁ UMA BOSTA! Deixa eu mostrar...'),
    l('eduardo', 'Analisei o seu desempenho, Pedro... TÁ UMA BOSTA! Toma esse feedback.'),
  ],
  teamPower_demanda: [l('ivone', 'Centro de Comando: onda surpresa entrando! Prioridade nas Agulhas e nos Enxames!')],
  teamPower_naoFazendo: [l('janiele', 'Pedro, nossos sistemas travaram! Sem turbo e sem apoio das alas por 8 segundos — segura sozinho!')],
  teamPower_meta: [l('alan', 'Ele mexeu no relógio! Perdemos 10 segundos de prazo. Bora acelerar os abates!')],
  teamPower_salsa: [l('alan', 'Teorema de Salsa: os controles estão invertidos por 5 segundos! Esquerda é direita!')],
  teamPower_bosta: [l('roberta', 'Escudo atingido! Desvie dos tiros por 3 segundos que ele começa a se recuperar.')],
  // ---- Chefes de fase (fim de cada missão, estilo Star Fox) ----
  stageBossWarning: [
    l('ivone', 'Alerta! O prazo acabou e uma assinatura gigante está vindo direto para nós. CHEFE DA FASE!'),
    l('ivone', 'Centro de Comando: nave de comando inimiga se aproximando! Preparem-se para o chefe!'),
  ],
  stageBossTip: [
    l('alan', 'Analisei o chefe: o núcleo tem escudo. Derrubem as quatro torres primeiro, depois o núcleo!'),
    l('alan', 'Mesmo padrão: quatro torres protegem o núcleo. Use os mísseis (F) nas torres!'),
  ],
  villainStageBoss: [
    l('eduardo', 'Acabou o prazo, Pedro. Agora vem a AUDITORIA. Destruam esse esquadrão!'),
    l('eduardo', 'Apresento a minha nave de comando. Ela não aceita justificativas.'),
    l('eduardo', 'Prazo encerrado! Hora da reunião de resultados... com a MINHA nave.'),
  ],
  stageBossDown: [
    l('roberta', 'Chefe da fase destruído! Excelente trabalho, Esquadrão Fênix. Voltem para a Aurora!'),
    l('janiele', 'Derrubamos o chefe! Essa fase é nossa, Pedro!'),
  ],
  villainStageBossDown: [
    l('eduardo', 'Mais uma nave de comando perdida... Isso vai aparecer no MEU relatório, não no seu.'),
    l('eduardo', 'Vocês venceram esta fase. Mas a próxima meta será ainda maior!'),
  ],
  villainFortressDown: [l('eduardo', 'Korrath, você falhou comigo pela última vez... Se quer algo bem feito, faça você mesmo. EU estou chegando!')],
  // ---- Chefe final verdadeiro: o Imperador gigante ----
  emperorArrive: [l('eduardo', 'Esquadrão Fênix... Vocês chegaram longe demais. Agora enfrentem o IMPERADOR em pessoa!')],
  teamEmperorArrive: [l('ivone', 'É ele! O Imperador Eduardo Cavalcante em pessoa, gigante sobre Fortaleza!')],
  emperorTip: [l('alan', 'O rosto tem escudo enquanto ele tiver as mãos. Mire nas palmas vermelhas e desvie dos tapas!')],
  emperorHand: [
    l('eduardo', 'MINHA MÃO! Ninguém toca na mão do Imperador!'),
    l('janiele', 'Uma das mãos caiu! Falta a outra, Pedro!'),
  ],
  emperorExposed: [l('eduardo', 'Sem as mãos... mas ainda tenho o Teorema de Salsa! Vocês não vão escapar!')],
  teamEmperorExposed: [l('alan', 'Escudo do rosto desligado! Tudo no rosto dele agora!')],
  emperorHalf: [
    l('eduardo', 'Isso... isso não está no planejamento! OLHA A META, OLHA A META!'),
    l('roberta', 'Ele está enfraquecendo! Tudo o que temos, Esquadrão Fênix!'),
  ],
  teamEmperorDown: [l('roberta', 'O Imperador caiu! As metas de 2026 estão salvas. Fortaleza agradece, Esquadrão Fênix!')],
  villainShipHit: [
    l('eduardo', 'Atirando na minha nave? Que ousadia... Isso vai para o seu relatório de desempenho.'),
    l('eduardo', 'Arranhou a pintura! Você sabe quanto custa uma nave dessas?'),
  ],
  villainFlee: [
    l('eduardo', 'Retirada estratégica! Isto não é uma fuga, é um REPLANEJAMENTO!'),
    l('eduardo', 'Hmpf! Eu volto. Sempre volto. Como demanda aleatória.'),
  ],
  teamVillainFlee: [l('janiele', 'O Imperador fugiu! Mil pontos para você, Pedro!')],
  villainTaunt: [
    l('eduardo', 'Eu sinto a sua hesitação, Pedro. A planilha não mente: vocês não vão bater essa meta.'),
    l('eduardo', 'Sua comandante Roberta confia demais em você. Esse é o erro dela.'),
    l('eduardo', 'Alan, seus gráficos não vão salvar o Esquadrão Fênix. Os meus dados dizem outra coisa.'),
    l('eduardo', 'Ivone, o seu Centro de Comando está sob o meu radar. Cada atendimento será adiado.'),
    l('eduardo', 'Janiele, ainda dá tempo de mudar de lado. O Império paga horas extras.'),
    l('eduardo', 'Vocês derrubam dez naves, eu mando cem. O Caos Operacional não tem fim.'),
    l('eduardo', 'Seu prazo está acabando, Fênix Líder. Tic-tac... tic-tac...'),
    l('eduardo', 'Todo relatório de metas termina na minha mesa. E eu sempre carimbo "reprovado".'),
    l('eduardo', 'Mais rápido, esquadrilha! Minhas Vespas estão entediadas.'),
    l('eduardo', 'Eu já fui como você, Pedro. Um piloto cheio de metas... até descobrir o poder do adiamento.'),
    l('eduardo', 'Você acha que isso é toda a minha frota? Isso foi só a reunião de alinhamento.'),
    l('eduardo', 'A sua mira é boa. Pena que o seu escudo não é.'),
    l('eduardo', 'Quando eu terminar, nem o café do Sesc vai sobreviver.'),
    l('eduardo', 'Orgulho da equipe? Eu vou transformar esse orgulho em pendência.'),
    l('eduardo', 'Olha a meta, Pedro... olha a meta! Ela está fugindo de você.'),
    l('eduardo', 'Vejo três naves voando bonito e não tão fazendo nada.'),
    l('eduardo', 'Essa formação de vocês? Tá uma bosta.'),
    l('eduardo', 'Prepare-se para uma demanda aleatória a qualquer momento...'),
    l('eduardo', 'Segundo o Teorema de Salsa, a chance de vocês vencerem é zero. Arredondado para baixo.'),
  ],
  villainFortaleza: [
    l('eduardo', 'Bem-vindos a Fortaleza... a MINHA Fortaleza. Da Beira-Mar ao Mucuripe, tudo é do Império.'),
    l('eduardo', 'Que vista linda da Praia de Iracema. Vai ficar ainda mais bonita sob a sombra da minha frota.'),
    l('eduardo', 'Nem o calor de Fortaleza derrete a minha armadura, Pedro.'),
    l('eduardo', 'Hoje o pôr do sol na Ponte dos Ingleses vai ser vermelho como o meu sabre.'),
    l('eduardo', 'Até o vento da Beira-Mar sopra a meu favor.'),
  ],
  villainHit: [
    l('eduardo', 'Sentiu esse? Foi só um aviso.'),
    l('eduardo', 'Seus escudos estão rachando, Fênix. Igual à sua confiança.'),
    l('eduardo', 'Hahaha! Mais um acerto para o Império!'),
  ],
  villainCombo: [
    l('eduardo', 'Doze abates seguidos?! Quem treinou esse piloto?!'),
    l('eduardo', 'Impressionante... a Força é forte com o Esquadrão Fênix. Mas não o suficiente.'),
  ],
  villainTurret: [
    l('eduardo', 'Era só uma torre. Eu tenho estoque.'),
    l('eduardo', 'Artilheiros, mirem no líder! Ignorem os outros!'),
  ],
  villainExposed: [l('eduardo', 'Protejam o reator! Quem deixar o Fênix passar vai para o arquivo morto!')],
  villainGoalHalf: [
    l('eduardo', 'Metade da meta? Eu chamo isso de meio fracasso.'),
    l('eduardo', 'Cinquenta por cento... Calma, Pedro, a segunda metade é a minha preferida.'),
  ],
  villainGoalDone: [
    l('eduardo', 'Meta batida?! Impossível! Recalculem esses números agora!'),
    l('eduardo', 'Aproveite esta vitória, Pedro. Ano que vem a meta será o dobro.'),
  ],
  villainBossHalf: [l('eduardo', 'Korrath, você está perdendo a minha fortaleza! Se ela cair, você vai junto!')],
  villainDefeat: [l('eduardo', 'Isto não acabou, Esquadrão Fênix... O Imperador sempre volta no próximo exercício fiscal!')],
  bossTip: [l('alan', 'A fortaleza está sobre Fortaleza! O núcleo tem escudo: derrubem as quatro torres primeiro!')],

  // Elogios da chefe da equipe em marcos de pontuação (ordem dos marcos no Director)
  praise: [
    l('janiele', 'Mil pontos, Pedro! Tá voando bonito hoje.'),
    l('janiele', 'Isso é que é pontaria! A equipe inteira tá vibrando com você.'),
    l('alan', 'Atualizei o painel: seis mil pontos. Você está acima de qualquer meta, Pedro!'),
    l('janiele', 'Dez mil! Vou pedir pra pintarem seu nome na parede do hangar.'),
    l('roberta', 'Quinze mil pontos. Pedro, a frota inteira está assistindo. Excelente trabalho.'),
    l('janiele', 'Lenda viva! A Armada Escarlate já treme quando vê a sua nave.'),
  ],

  lowShield: [
    l('ivone', 'Centro de Comando: Pedro, seus escudos estão caindo! Sai da linha de fogo!'),
    l('alan', 'Escudo abaixo de 40%. Os dados mostram módulos de reparo azuis por perto — pegue um!'),
    l('janiele', 'Tá levando muito tiro! Usa o giro (Q/E) pra rebater os lasers!'),
  ],
  critical: [
    l('roberta', 'Pedro, escudo crítico! Não podemos te perder agora — aguenta firme!'),
    l('ivone', 'Alerta! Integridade da nave em nível crítico. Recue e se reagrupe!'),
  ],
  combo: [
    l('janiele', 'Que sequência! Deixa alguns pra mim também!'),
    l('alan', 'Taxa de abates fora da curva! Nunca vi um gráfico desses.'),
  ],
  chatter: [
    l('janiele', 'Tinha um na minha cola... pronto, despistei.'),
    l('ivone', 'Centro de Comando monitorando. Formação estável.'),
    l('roberta', 'Aurora para Fênix: a frota aliada avança logo atrás de vocês.'),
    l('alan', 'Dica dos dados: segure Shift para o turbo, mas ele precisa recarregar.'),
    l('janiele', 'Olha o radar, Pedro: as setas na borda da tela mostram quem está atrás de você!'),
    l('alan', 'Segure V para olhar para trás e ver quem está na sua cola.'),
    l('alan', 'Bombas de prótons (B ou botão direito) limpam tudo num raio enorme.'),
    l('janiele', 'Tô vendo a frota inimiga no horizonte. É grande...'),
    l('jonas', 'Fênix 3 em posição. Motores no verde, canhões no verde.'),
    l('jonas', 'Pedro, tem dois tentando te cercar pela direita. Deixa comigo.'),
    l('jonas', 'Esse céu tá mais cheio que fila de matrícula em janeiro!'),
  ],
  wingKill: [
    l('janiele', 'Peguei um! Fênix 2 marcando ponto!'),
    l('janiele', 'Abatido! A equipe não perdoa.'),
    l('janiele', 'Esse era seu, Pedro. Foi mal!'),
    l('jonas', 'Fênix 3: um a menos!'),
    l('jonas', 'Derrubei! Pode marcar na conta do Jonas.'),
  ],
  pickup_shield: [l('alan', 'Reparo instalado. Escudos reforçados!')],
  pickup_weapon1: [l('alan', 'Upgrade recebido: quatro canhões sincronizados!')],
  pickup_weapon2: [l('alan', 'Plasma no máximo! Seu dano subiu 60%.')],
  pickup_weapon3: [l('alan', 'Plasma em leque instalado: seis disparos por rajada!')],
  pickup_weapon4: [l('alan', 'HIPER-LASER ativo! Os tiros atravessam até três naves.')],
  pickup_missile: [l('alan', 'Mais 4 mísseis teleguiados. Aperte F (ou o botão do meio do mouse) para lançar.')],
  pickup_drone: [l('janiele', 'Drone de escolta ativado! Ele vai atirar junto com você por 25 segundos.')],
  newEnemy_kamikaze: [l('ivone', 'Centro de Comando: Agulhas à vista! Elas perseguem e colidem — derrube antes que cheguem.')],
  newEnemy_gunship: [l('alan', 'Ômega detectada: dispara rajadas em leque. Fique na lateral dela!')],
  newEnemy_sniper: [l('alan', 'Cuidado com o Ferrão: quando aparecer a linha vermelha, saia da mira ou use o giro (Q/E)!')],
  newEnemy_carrier: [l('roberta', 'Porta-naves Colmeia no radar! Ela lança Agulhas sem parar. Use mísseis e bombas nela!')],
  newEnemy_swarm: [l('ivone', 'Enxame chegando! São rápidos e vêm em grupo de quatro. Gire e atire, não deixe encostarem!')],
  newEnemy_ace: [l('janiele', 'Cuidado, Pedro: os Espectros são os ases deles. Voam rápido e atiram em rajada tripla!')],
  newEnemy_raptor: [l('alan', 'Raptor no radar: interceptador pesado, aguenta mais tiros. Use os mísseis (F)!')],
  newEnemy_corsair: [l('janiele', 'Corsários fazendo passadas laterais! Não fique parado na linha deles.')],
  newEnemy_manta: [l('alan', 'Arraias disparam plasma roxo teleguiado. Faça curvas fechadas ou derrube o plasma a tiros!')],
  newEnemy_warden: [l('ivone', 'Sentinela à vista: blindagem pesada e leque de cinco tiros. Ataque pelos flancos!')],
  newEnemy_tormenta: [l('roberta', 'Tormenta detectada! Bombardeiro pesado com plasma teleguiado. Prioridade máxima!')],
  newEnemy_lancer: [l('alan', 'Arpão: atirador de longo alcance. Quando a linha vermelha aparecer, mude de direção!')],
  newEnemy_hive: [l('ivone', 'Colmeia Real lançando Enxames! Derrube a porta-naves antes que o céu fique lotado.')],
  newEnemy_interceptor: [l('ivone', 'Lanças entrando rápido! Elas mergulham e fazem a volta — fique de olho no radar.')],
  newEnemy_bomber: [l('ivone', 'Bombardeiros Martelo no setor. Lentos, mas o plasma laranja dói!')],
  motherArrive_leviata: [l('roberta', 'NAVE-MÃE LEVIATÃ saindo do hiperespaço! Destruam as torres para derrubar o escudo do reator na traseira!')],
  motherArrive_tita: [l('ivone', 'Alerta máximo: nave-mãe TITÃ! Ela lança os ases Espectro. Torres primeiro, depois o reator!')],
  motherArrive_colmeiaMae: [l('alan', 'COLMEIA-MÃE detectada: ela solta enxames sem parar. Reator brilhante na traseira é o ponto fraco!')],
  motherTurret: [
    l('janiele', 'Torre da nave-mãe destruída! Continua, Pedro!'),
    l('alan', 'Menos uma torre. O escudo do reator está enfraquecendo.'),
  ],
  motherExposed: [l('alan', 'Todas as torres caíram! O reator está exposto: mire no brilho vermelho na traseira!')],
  motherDown: [
    l('roberta', 'NAVE-MÃE DESTRUÍDA! Isso vale cinco na meta. Que orgulho, Esquadrão Fênix!'),
    l('janiele', 'Derrubamos a nave-mãe! Olha o tamanho dessa explosão!'),
  ],
  entry: [l('ivone', 'A frota inimiga está descendo para o planeta! Esquadrão Fênix, entrada na atmosfera — segurem firme!')],
  surface_fortaleza: [l('roberta', 'Estamos no céu de Fortaleza! Beira-Mar, Iracema e Mucuripe logo abaixo. Protejam a nossa cidade!')],
  surface_moonSurface: [l('ivone', 'Voo rasante sobre a Lua! Sem atmosfera, cuidado com as crateras. Busquem as cápsulas!')],
  surface_marsSurface: [l('janiele', 'Bem-vindos a Marte! Céu cor de caramelo e inimigo em todo lado. Bora!')],
  surface_jupiterClouds: [l('alan', 'Topo das nuvens de Júpiter: ventos de 600 km/h. Os passageiros estão logo à frente!')],
  surface_saturnClouds: [l('roberta', 'Dentro da tempestade de Saturno, com os anéis lá em cima. Última onda de manifestações!')],
  outOfBounds: [l('ivone', 'Pedro, você está saindo da área de combate! Piloto automático trazendo você de volta.')],
  lowAltitude: [l('janiele', 'Muito baixo! Puxa o nariz pra cima (W), Pedro!')],
  pickup_weaponMax: [l('alan', 'Armas já estão no limite. Converti a energia em pontos!')],
  pickup_bomb: [l('alan', 'Bomba de prótons carregada. Aperte B quando precisar.')],
  deflect: [l('janiele', 'Que giro! Rebateu o laser na raça!')],
  rollTip: [l('alan', 'Dica: Q e E fazem um giro evasivo que rebate os lasers inimigos.')],
  turretDown: [l('janiele', 'Uma torre a menos! Continuem martelando!')],
  coreExposed: [l('alan', 'O escudo do núcleo caiu! Mirem no centro vermelho!')],
  bossHalf: [l('korrath', 'Impossível! Escoltas, protejam a fortaleza!')],
  bossDown: [l('korrath', 'Impossível... metas... batidas...')],
  victory: [l('roberta', 'Fortaleza destruída! Pedro, o ano está fechado com as metas do Sesc e do Senac garantidas. Orgulho dessa equipe!')],
  playerDown: [l('roberta', 'Fênix Líder foi atingido! Equipes de resgate, agora!')],
}

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
