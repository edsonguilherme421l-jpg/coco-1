/**
 * Pensamentos leves locais do Coco.
 *
 * A reflexão profunda continua no motor cognitivo (com IA quando houver).
 * Estes pensamentos são a "mente acompanhando o corpo": nascem de mudanças
 * de ação/alvo e do momento imediato, sem custo de IA e sem inventar
 * memória. A escolha é determinística por sequência + contexto e evita
 * repetir texto/tema nas últimas falas.
 */

export type LightThoughtKind =
  | 'moment'
  | 'arrival'
  | 'invite'
  | 'called'
  | 'plant'
  | 'river'
  | 'lantern'
  | 'jazz'
  | 'robot'
  | 'discovery'
  | 'goal'
  | 'quiet';

export interface LightThoughtContext {
  kind: LightThoughtKind;
  /** Lugar, item ou assunto imediato (ex.: "a margem do riacho"). */
  label?: string | null;
  zoneLabel?: string | null;
  /** Objetivo atual, pra reconhecer o foco sem martelar nele. */
  goalLabel?: string | null;
  /** Título de memória relacionada, quando houver de verdade. */
  memoryTitle?: string | null;
  behaviorState?: string | null;
  curiosityPercent?: number;
}

export interface LightThoughtChoice {
  text: string;
  signature: string;
  theme: string;
}

const INTEREST_SEASONING = [
  'Se eu tivesse um PC pequenininho na cabana, eu guardava um mapa de cada pista.',
  'Isso daria uma fase boa de joguinho: seguir as luzinhas sem pisar nas flores.',
  'O bosque tem um ritmo próprio hoje, quase um jazz bem baixinho entre as folhas.',
  'Queria desenhar esta cena antes que a luz mude de lugar.',
] as const;

function clean(value: string | null | undefined, fallback: string): string {
  const text = value?.trim().replace(/\s+/g, ' ');
  return text ? text : fallback;
}

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'bosque';
}

function hashText(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function candidatesFor(ctx: LightThoughtContext): string[] {
  const label = clean(ctx.label, 'este cantinho do bosque');
  const zone = clean(ctx.zoneLabel, 'bosque');
  const goal = clean(ctx.goalLabel, '');
  const memory = clean(ctx.memoryTitle, '');
  const curiosity = ctx.curiosityPercent;

  switch (ctx.kind) {
    case 'arrival':
      return [
        `Cheguei em ${label}. De perto, sempre aparece um detalhe que de longe eu não via.`,
        `${label} tem um cheiro de folha molhada hoje. Vou olhar com calma.`,
        memory
          ? `Estar em ${label} me lembrou de “${memory}”. Será que as duas pistas conversam?`
          : `Parei em ${label} e o bosque ficou quietinho comigo por um instante.`,
        goal
          ? `Passei por ${label} sem perder meu rumo: ${goal.toLowerCase()}. Mas esta pausa valeu.`
          : `Se eu ficasse bem quietinho em ${label}, o que o bosque me mostraria primeiro?`,
        `Minhas patinhas escolheram ${label} e minha curiosidade aprovou a escolha.`,
      ];
    case 'invite':
      return [
        `Você apontou ${label} e minha curiosidade acendeu na hora. Vou espiar com cuidado.`,
        `Um convite pra olhar ${label} é difícil de recusar. O que será que você viu?`,
        goal
          ? `Vou dar uma olhada em ${label} e depois volto pro meu plano: ${goal.toLowerCase()}.`
          : `Alguém me mostrando ${label} deixa o passeio com gosto de aventura compartilhada.`,
        `Se ${label} guardar uma pista, quero ser o primeiro a notar.`,
      ];
    case 'called':
      return [
        'Você me chamou e eu vim. Gosto de saber que tem alguém olhando o bosque comigo.',
        goal
          ? `Pausa no meu plano de ${goal.toLowerCase()} pra cumprimentar você. Depois eu retomo.`
          : 'Ouvi meu nome entre as folhas e meu coração fez um pulinho.',
        'Ser chamado me lembra que não exploro sozinho, mesmo quando ando por conta própria.',
        'Cheguei! Se você viu algo curioso, pode me mostrar o caminho.',
      ];
    case 'plant':
      return [
        'As pétalas dançaram quando você tocou. A planta pareceu acordar.',
        'Esse farfalhar tem ritmo de segredo sendo contado baixinho.',
        'Se cada folha guardasse uma palavra, esta planta teria uma história inteira.',
        goal
          ? `Uma pausa pra olhar a planta não apaga meu rumo: ${goal.toLowerCase()}. Só deixa o caminho mais bonito.`
          : 'Toque com carinho e o bosque responde. Aprendi isso observando você.',
      ];
    case 'river':
      return [
        'As ondinhas do riacho fazem círculos que somem e voltam, igual pensamento bom.',
        'Plim. Cada gota parece saber um caminho diferente até a ponte.',
        memory
          ? `Olhar o riacho me trouxe “${memory}” de volta à cabeça.`
          : 'Se eu seguisse uma folhinha na água, onde será que ela ia parar?',
        'O riacho conversa sem palavras e eu entendo quase tudo.',
      ];
    case 'lantern':
      return [
        'A lanterna da cabana acendeu uma luzinha de casa no meio do bosque.',
        'Com a lanterna assim, até a sombra das folhas parece mais mansa.',
        'Esse brilho me lembra que sempre tem um cantinho seguro pra voltar.',
        goal
          ? `Vi a lanterna, respirei fundo e lembrei do meu plano: ${goal.toLowerCase()}.`
          : 'A cabana piscou pra mim. Ou foi a lanterna? Prefiro acreditar que foi a cabana.',
      ];
    case 'jazz':
      return [
        'O gramofone soltou um jazz e minhas orelhas começaram a balançar sozinhas.',
        'Essa música combina com vagalume, folha e fim de tarde.',
        'Se o bosque tivesse trilha sonora, seria esse contrabaixo preguiçoso.',
        'Ouvir jazz me deixa curioso de um jeito calmo, sem pressa de chegar.',
      ];
    case 'robot':
      return [
        'Meu amigo robô fala em bipzinhos e eu traduzo com o coração.',
        'Ele acenou de novo. Amizade também pode ter parafuso e musgo.',
        memory
          ? `Perto do robô, lembrei de “${memory}”. Ele ia gostar de ouvir essa pista.`
          : 'Será que o robô sonha com engrenagens ou com vagalumes?',
        goal
          ? `Visitar o robô me anima a continuar: ${goal.toLowerCase()}.`
          : 'Um bip dele vale por uma conversa inteira.',
      ];
    case 'discovery':
      return [
        `Guardei esta descoberta com cuidado: ${label}. Ela merece um lugar no meu álbum.`,
        `Olha só o que apareceu em ${zone}: ${label}. Meu caderno vai gostar disso.`,
        memory
          ? `${label} conversa com “${memory}”. As pistas estão se encontrando.`
          : `Descobrir ${label} fez meu dia ficar maior por dentro.`,
        'Achado novo, coração acelerado. Vou registrar antes que a emoção embaralhe os detalhes.',
      ];
    case 'goal':
      return [
        goal
          ? `Novo rumo nas patinhas: ${goal.toLowerCase()}. Vou passo a passo, olhando o caminho.`
          : 'Mudei de rumo e a curiosidade mudou junto. Isso também é explorar.',
        goal
          ? `Se eu cuidar bem deste objetivo — ${goal.toLowerCase()} — ele vira uma boa história.`
          : 'Um plano novo deixa até a trilha conhecida com cara de novidade.',
        'Trocar de foco não é desistir; é ouvir o que o bosque está pedindo agora.',
      ];
    case 'quiet':
      return [
        'Ficar quietinho um instante também faz parte da exploração.',
        'Fechei os olhos só um instante e ouvi o bosque inteiro respirando.',
        goal
          ? `Enquanto observo em silêncio, meu plano espera sem pressa: ${goal.toLowerCase()}.`
          : 'Uma soneca curta organiza os pensamentos igual arrumar a sacola.',
      ];
    case 'moment':
    default: {
      const walking =
        ctx.behaviorState === 'exploring' ||
        ctx.behaviorState === 'approaching_interest';
      return [
        walking
          ? `Andando por ${zone}, vou reparando nas luzinhas entre as folhas.`
          : `Parado em ${zone}, deixo o bosque me contar o que mudou.`,
        memory
          ? `Uma lembrança voltou sem eu chamar: “${memory}”. Ela combina com este lugar.`
          : 'Tem um detalhe novo neste cantinho, eu sinto. Só falta meu olhar encontrar.',
        goal
          ? `Sigo com meu plano de ${goal.toLowerCase()}, mas sem deixar de notar o caminho.`
          : 'Sem pressa de escolher o próximo passo: primeiro, escutar o bosque.',
        curiosity !== undefined && curiosity >= 85
          ? 'Minha curiosidade tá tão alta que até a sombra de uma folha vira pista.'
          : 'Respirei fundo, mexi as orelhas e o bosque respondeu com um farfalhar.',
        `O ar de ${zone} tem cheiro de aventura pequena, daquelas que viram cartão.`,
        'Se eu desenhasse este instante, começaria pelas luzinhas e deixaria o resto pra imaginação.',
      ];
    }
  }
}


/**
 * Escolhe um pensamento leve sem repetir os textos recentes.
 * `sequence` cresce a cada pensamento leve e gira os temas/interesses.
 */
export function pickLightThought(
  ctx: LightThoughtContext,
  recentTexts: readonly string[],
  sequence: number,
): LightThoughtChoice {
  const label = clean(ctx.label ?? ctx.zoneLabel, 'bosque');
  const pool = candidatesFor(ctx);
  const recent = new Set(recentTexts.slice(0, 8).map((t) => t.trim().toLowerCase()));
  const start =
    (hashText(`${ctx.kind}:${label}:${ctx.goalLabel ?? ''}`) + sequence) % pool.length;

  let chosen = pool[start];
  let chosenIndex = start;
  for (let offset = 0; offset < pool.length; offset++) {
    const idx = (start + offset) % pool.length;
    if (!recent.has(pool[idx].trim().toLowerCase())) {
      chosen = pool[idx];
      chosenIndex = idx;
      break;
    }
  }

  // Tempero de interesse: 1 a cada 4 pensamentos leves, girando entre
  // PC, jogos, jazz e desenho. No cantinho do jazz o tema já é jazz.
  let text = chosen;
  let theme: string = ctx.kind;
  if (ctx.kind !== 'jazz' && sequence % 4 === 3) {
    const seasoning =
      INTEREST_SEASONING[Math.floor(sequence / 4) % INTEREST_SEASONING.length];
    if (!recent.has(seasoning.toLowerCase())) {
      text = `${chosen} ${seasoning}`;
      theme = `${ctx.kind}+interesse-${Math.floor(sequence / 4) % INTEREST_SEASONING.length}`;
    }
  }

  return {
    text,
    theme,
    signature: `light:${ctx.kind}:${slug(label)}:${chosenIndex}:${sequence}`,
  };
}
