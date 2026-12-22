/**
 * Ciclo de pesquisa aleatória do Coco (pedido do Edson):
 * "pesquisou sobre algo, foi lá, fez um desenho, fez um quadro de pesquisa
 * sobre o assunto — só que aleatório".
 *
 * Lógica pura, sem Three.js/DOM:
 * - ele escolhe sozinho um assunto do bosque, aleatório COM memória
 *   (pesa o que ainda não pesquisou e foge do que acabou de pesquisar);
 * - as pistas nascem de estar no lugar (contexto real passado por quem
 *   chama: dia/noite, item já coletado, amizade com o robô...), nunca de
 *   invenção solta;
 * - o desenho é rabisco procedural com semente guardada: mesmo cartão,
 *   mesmo desenho pra sempre; cartões diferentes, nunca gêmeos;
 * - o quadro de pesquisa junta desenho + pistas + conclusão + pergunta
 *   aberta, e vira nota do caderno (que já persiste e já vira cartão).
 */
import type { DiscoveryCardRarity } from './cocoVidaPropria';

// ---------------------------------------------------------------------------
// Temas de desenho rabiscado
// ---------------------------------------------------------------------------

export type SketchTheme =
  | 'robo'
  | 'cristal'
  | 'vagalumes'
  | 'ponte'
  | 'castanha'
  | 'gramofone'
  | 'bosque';

const THEME_KEYWORDS: Array<[SketchTheme, string[]]> = [
  ['robo', ['robô', 'robo', 'bip']],
  ['ponte', ['ponte', 'tábua', 'tabua', 'travessia']],
  ['cristal', ['cristal', 'riacho', 'margem', 'água', 'agua']],
  ['vagalumes', ['vagalume', 'noite', 'lanterna', 'luz']],
  ['castanha', ['castanha', 'pena', 'tesouro', 'coleta', 'item']],
  ['gramofone', ['jazz', 'gramofone', 'música', 'musica', 'cantinho']],
];

/** Tema do rabisco a partir do título/assunto da descoberta. */
export function sketchThemeFor(text: string): SketchTheme {
  const lower = text.toLowerCase();
  for (const [theme, keywords] of THEME_KEYWORDS) {
    if (keywords.some((k) => lower.includes(k))) return theme;
  }
  return 'bosque';
}

/** Semente estável (FNV-1a) — mesma entrada, mesmo desenho pra sempre. */
export function sketchSeedFor(sourceId: string, title: string): number {
  const text = `${sourceId}::${title}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Semente nova de verdade (começo novo, desenho novo): bit alto marca a
 * geração nova e os dois bits seguintes escolhem a composição. Sementes
 * antigas, sem o bit, mantêm a composição clássica — cartão antigo não muda.
 */
export function freshSketchSeed(rng: () => number = Math.random): number {
  const entropy = Math.floor(rng() * 0x80000000) >>> 0;
  return (entropy | 0x80000000) >>> 0;
}

/** Composição do rabisco: 0 clássica (sementes antigas), 1–3 nas novas. */
export function sketchVariantForSeed(seed: number): 0 | 1 | 2 | 3 {
  if ((seed >>> 31) === 0) return 0;
  return (((seed >>> 29) & 3) || 1) as 1 | 2 | 3;
}

/** RNG determinístico a partir da semente (mulberry32). */
export function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Assuntos de pesquisa do bosque
// ---------------------------------------------------------------------------

export interface ResearchSubject {
  id: string;
  title: string;
  question: string;
  theme: SketchTheme;
  /** Alvo de navegação onde ele vai observar de perto. */
  targetId: string;
  placeLabel: string;
  rarity: DiscoveryCardRarity;
  /** Pistas que só valem estando lá (observação direta do lugar). */
  placeClues: string[];
  conclusion: string;
  openQuestion: string;
}

export const RESEARCH_SUBJECTS: readonly ResearchSubject[] = [
  {
    id: 'robo-bips',
    title: 'Os bipzinhos do Robô da Clareira',
    question: 'O que o robô quer dizer com cada bip?',
    theme: 'robo',
    targetId: 'robo-companheiro',
    placeLabel: 'a clareira do robô',
    rarity: 'incomum',
    placeClues: [
      'O robô acena quando chego perto e os olhinhos dele piscam.',
      'Tem musgo nos pezinhos dele, igual sapato de floresta.',
    ],
    conclusion: 'Os bips mudam quando ele tá contente: ficam mais rapidinhos.',
    openQuestion: 'Será que ele sonha em bipzinhos também?',
  },
  {
    id: 'cristal-riacho',
    title: 'O brilho do cristal do riacho',
    question: 'Por que o cristal brilha mais no escuro?',
    theme: 'cristal',
    targetId: 'margem-vagalumes',
    placeLabel: 'a margem do riacho',
    rarity: 'raro',
    placeClues: [
      'A água passa por cima das pedras fazendo ondinhas brilhantes.',
      'Na margem tem pedrinhas redondas e a areia é fresquinha.',
    ],
    conclusion: 'O cristal guarda a luz do dia e solta devagarinho à noite.',
    openQuestion: 'Quantos cristais moram escondidos no riacho?',
  },
  {
    id: 'vagalumes-danca',
    title: 'A dança dos vagalumes',
    question: 'Os vagalumes dançam seguindo algum ritmo?',
    theme: 'vagalumes',
    targetId: 'margem-vagalumes',
    placeLabel: 'a margem dos vagalumes',
    rarity: 'incomum',
    placeClues: [
      'Os vagalumes acendem e apagam em ondas, um atrás do outro.',
      'Perto da água eles voam mais baixinho, espelhando no riacho.',
    ],
    conclusion: 'Eles piscam em turnos, como se conversassem com luz.',
    openQuestion: 'O que será que eles estão conversando?',
  },
  {
    id: 'ponte-tabuas',
    title: 'As tábuas tortinhas da ponte',
    question: 'Quem construiu a ponte sobre o riacho?',
    theme: 'ponte',
    targetId: 'ponte-riacho',
    placeLabel: 'a ponte de madeira',
    rarity: 'comum',
    placeClues: [
      'Cada tábua da ponte tem um tamanho e um rangido diferente.',
      'Do meio da ponte dá pra ver a água fazendo curvas lá embaixo.',
    ],
    conclusion: 'A ponte foi feita com carinho, tábua por tábua, pra atravessar sem molhar as patinhas.',
    openQuestion: 'Quem atravessou aqui antes de mim?',
  },
  {
    id: 'castanha-dourada',
    title: 'O segredo da castanha dourada',
    question: 'Por que essa castanha brilha dourado?',
    theme: 'castanha',
    targetId: 'cabana-troncos',
    placeLabel: 'atrás da cabana',
    rarity: 'raro',
    placeClues: [
      'Atrás da cabana as samambaias escondem cantinhos que ninguém vê.',
      'O sol bate ali no fim da tarde e tudo fica dourado por um tempo.',
    ],
    conclusion: 'A castanha guarda um pedacinho do sol da tarde.',
    openQuestion: 'Existe uma árvore de castanhas douradas em algum lugar?',
  },
  {
    id: 'jazz-gramofone',
    title: 'De onde vem o jazz do gramofone',
    question: 'Quem mora dentro do gramofone cantando jazz?',
    theme: 'gramofone',
    targetId: 'cantinho-do-jazz',
    placeLabel: 'o cantinho do jazz',
    rarity: 'incomum',
    placeClues: [
      'A corneta do gramofone é grande e dourada, e o som sai macio.',
      'Quando o jazz toca, até as folhas balançam no ritmo.',
    ],
    conclusion: 'Ninguém mora lá dentro: o jazz mora no bosque e o gramofone só empresta a voz.',
    openQuestion: 'Qual é a música favorita do bosque?',
  },
  {
    id: 'cabana-lanterna',
    title: 'A lanterna que guarda a cabana',
    question: 'A lanterna acende sozinha quando escurece?',
    theme: 'vagalumes',
    targetId: 'cabana-troncos',
    placeLabel: 'a cabana de troncos',
    rarity: 'comum',
    placeClues: [
      'A cabana é de troncos empilhados e cheira a madeira boa.',
      'A luz da lanterna faz um círculo quentinho no quintal.',
    ],
    conclusion: 'A lanterna é o farol da cabana: quem vê a luz, sabe que tem casa ali.',
    openQuestion: 'Quem acendeu a lanterna pela primeira vez?',
  },
  {
    id: 'pinheiros-vento',
    title: 'O vento entre os pinheiros',
    question: 'O que o vento conta pros pinheiros altos?',
    theme: 'bosque',
    targetId: 'trilha-leste',
    placeLabel: 'a trilha leste dos pinheiros',
    rarity: 'comum',
    placeClues: [
      'Os pinheiros do leste são mais altos e o silêncio ali é maior.',
      'As agulhinhas caídas fazem um tapete macio na trilha.',
    ],
    conclusion: 'O vento conta notícias de longe e os pinheiros guardam segredo.',
    openQuestion: 'De onde o vento vem antes de chegar aqui?',
  },
] as const;

export function researchSubjectById(id: string): ResearchSubject | undefined {
  return RESEARCH_SUBJECTS.find((s) => s.id === id);
}

// ---------------------------------------------------------------------------
// Escolha aleatória com memória
// ---------------------------------------------------------------------------

export interface ResearchMemory {
  /** Assuntos já pesquisados até o fim (quadro montado). */
  researchedSubjectIds: string[];
  /** Últimos assuntos escolhidos, do mais antigo pro mais recente. */
  recentSubjectIds: string[];
}

/**
 * Peso de cada assunto: quem nunca foi pesquisado pesa bem mais; quem
 * acabou de ser escolhido quase sai da roda. Aleatório, mas com memória.
 */
export function researchSubjectWeight(
  subject: ResearchSubject,
  memory: ResearchMemory,
): number {
  let weight = memory.researchedSubjectIds.includes(subject.id) ? 1 : 4;
  const recentIndex = memory.recentSubjectIds.lastIndexOf(subject.id);
  if (recentIndex >= 0) {
    const fromEnd = memory.recentSubjectIds.length - 1 - recentIndex;
    if (fromEnd === 0) weight *= 0.05;
    else if (fromEnd === 1) weight *= 0.3;
    else if (fromEnd === 2) weight *= 0.6;
  }
  return weight;
}

export function pickRandomResearchSubject(
  memory: ResearchMemory,
  rng: () => number = Math.random,
): ResearchSubject {
  const weights = RESEARCH_SUBJECTS.map((s) =>
    researchSubjectWeight(s, memory),
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < RESEARCH_SUBJECTS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return RESEARCH_SUBJECTS[i];
  }
  return RESEARCH_SUBJECTS[RESEARCH_SUBJECTS.length - 1];
}

// ---------------------------------------------------------------------------
// Pistas reais do momento e quadro de pesquisa
// ---------------------------------------------------------------------------

export interface ResearchContext {
  isNight: boolean;
  /** Itens escondidos já coletados (ids), pra pista honesta de estado. */
  collectedItemIds: readonly string[];
  robotFriendship: number;
}

/** Pistas do lugar + uma pista do estado real do jogo naquele momento. */
export function collectResearchClues(
  subject: ResearchSubject,
  context: ResearchContext,
): string[] {
  const clues = [...subject.placeClues];
  if (subject.id === 'cristal-riacho') {
    clues.push(
      context.collectedItemIds.includes('cristal-do-riacho')
        ? 'O cristal já mora na minha sacola — pesquisei o cantinho onde ele vivia.'
        : context.isNight
          ? 'É noite e dá pra ver um brilho azulzinho na beirinha da água.'
          : 'De dia o cristal quase some na água; ele aparece mesmo é no escuro.',
    );
  } else if (subject.id === 'castanha-dourada') {
    clues.push(
      context.collectedItemIds.includes('castanha-dourada')
        ? 'A castanha já tá na minha sacola; voltei pra estudar o esconderijo dela.'
        : 'Entre as samambaias tem um brilhinho dourado escondido.',
    );
  } else if (subject.id === 'robo-bips') {
    clues.push(
      context.robotFriendship > 0
        ? `A gente já é amigo: nível ${context.robotFriendship} de amizade em bipzinhos.`
        : 'Ainda estamos nos conhecendo, bip a bip.',
    );
  } else if (subject.id === 'vagalumes-danca') {
    clues.push(
      context.isNight
        ? 'É noite e a dança tá no auge, cheia de luzinhas.'
        : 'De dia eles descansam; a dança de verdade é quando escurece.',
    );
  } else {
    clues.push(
      context.isNight
        ? 'Pesquisei à noite, com a lanterna e os vagalumes de companhia.'
        : 'Pesquisei de dia, com o sol ajudando a enxergar os detalhes.',
    );
  }
  return clues;
}

export interface ResearchBoard {
  subjectId: string;
  title: string;
  question: string;
  theme: SketchTheme;
  rarity: DiscoveryCardRarity;
  clues: string[];
  conclusion: string;
  openQuestion: string;
  /** Semente do desenho: guardada, o cartão nunca muda ao reabrir. */
  seed: number;
  researchedAtIso: string;
}

/**
 * Monta o quadro de pesquisa. A semente nasce nova a cada quadro (entropia
 * injetável pra teste): começo novo pesquisando o mesmo assunto gera desenho
 * diferente, e o quadro guardado continua igual pra sempre porque a semente
 * fica salva nele e na nota do caderno.
 */
export function buildResearchBoard(
  subject: ResearchSubject,
  context: ResearchContext,
  timesResearchedBefore: number,
  now: Date = new Date(),
  entropySeed: number = freshSketchSeed(),
): ResearchBoard {
  return {
    subjectId: subject.id,
    title: subject.title,
    question: subject.question,
    theme: subject.theme,
    rarity: subject.rarity,
    clues: collectResearchClues(subject, context),
    conclusion: subject.conclusion,
    openQuestion: subject.openQuestion,
    // Mistura a entropia nova com assunto/rodada: nunca a semente fixa antiga.
    seed:
      (entropySeed ^
        sketchSeedFor(
          `pesquisa-${subject.id}-${timesResearchedBefore}`,
          subject.title,
        ) |
        0x80000000) >>>
      0,
    researchedAtIso: now.toISOString(),
  };
}

/** Id da nota do caderno desta pesquisa (única por rodada, sem duplicar). */
export function researchNoteId(board: ResearchBoard, round: number): string {
  return `pesquisa-${board.subjectId}-${round}`;
}

// ---------------------------------------------------------------------------
// Save do ciclo (chave própria, não quebra saves antigos)
// ---------------------------------------------------------------------------

export const PESQUISA_STORAGE_KEY = 'coco.local.pesquisa.v1';

export interface PesquisaSave {
  researchedSubjectIds: string[];
  recentSubjectIds: string[];
  /** Quadros já montados, do mais antigo pro mais recente. */
  boards: ResearchBoard[];
}

export const EMPTY_PESQUISA_SAVE: PesquisaSave = {
  researchedSubjectIds: [],
  recentSubjectIds: [],
  boards: [],
};

export interface PesquisaStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function browserStorage(): PesquisaStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadPesquisaSave(
  storage: PesquisaStorage | null = browserStorage(),
): PesquisaSave {
  if (!storage) return { ...EMPTY_PESQUISA_SAVE };
  try {
    const raw = storage.getItem(PESQUISA_STORAGE_KEY);
    if (!raw) return { ...EMPTY_PESQUISA_SAVE };
    const parsed = JSON.parse(raw) as Partial<PesquisaSave> & {
      schemaVersion?: number;
    };
    if (parsed?.schemaVersion !== 1) return { ...EMPTY_PESQUISA_SAVE };
    const known = new Set(RESEARCH_SUBJECTS.map((s) => s.id));
    const strings = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter(
            (id): id is string => typeof id === 'string' && known.has(id),
          )
        : [];
    return {
      researchedSubjectIds: strings(parsed.researchedSubjectIds),
      recentSubjectIds: strings(parsed.recentSubjectIds).slice(-6),
      boards: Array.isArray(parsed.boards)
        ? parsed.boards.filter(
            (b): b is ResearchBoard =>
              !!b &&
              typeof b.subjectId === 'string' &&
              known.has(b.subjectId) &&
              typeof b.seed === 'number' &&
              Array.isArray(b.clues),
          )
        : [],
    };
  } catch {
    return { ...EMPTY_PESQUISA_SAVE };
  }
}

export function savePesquisaSave(
  save: PesquisaSave,
  storage: PesquisaStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      PESQUISA_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, ...save }),
    );
  } catch {
    // Best-effort: quota cheia ou modo privado não interrompe o jogo.
  }
}

/** Registra a escolha (memória da aleatoriedade), sem duplicar o quadro. */
export function markSubjectChosen(
  save: PesquisaSave,
  subjectId: string,
): PesquisaSave {
  return {
    ...save,
    recentSubjectIds: [...save.recentSubjectIds, subjectId].slice(-6),
  };
}

/** Registra o quadro montado; mesmo quadro de novo não duplica. */
export function markBoardBuilt(
  save: PesquisaSave,
  board: ResearchBoard,
): { save: PesquisaSave; newlyBuilt: boolean } {
  const exists = save.boards.some(
    (b) => b.subjectId === board.subjectId && b.seed === board.seed,
  );
  if (exists) return { save, newlyBuilt: false };
  return {
    save: {
      ...save,
      researchedSubjectIds: save.researchedSubjectIds.includes(board.subjectId)
        ? save.researchedSubjectIds
        : [...save.researchedSubjectIds, board.subjectId],
      boards: [...save.boards, board],
    },
    newlyBuilt: true,
  };
}
