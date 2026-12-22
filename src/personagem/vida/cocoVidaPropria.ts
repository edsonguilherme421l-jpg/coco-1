/**
 * "Vida própria" do Coco — camada de apresentação da mente que ele já tem.
 *
 * Nada aqui inventa memória: manhã, pensamento do dia, cartões de descoberta
 * e o resumo de retorno são derivados do estado real (memória, caderno,
 * objetivos, investigações e pensamentos recentes). Os cartões são
 * determinísticos a partir desse estado persistido, então não precisam de um
 * save novo e não quebram saves antigos.
 *
 * Tempero de personalidade (pedido do Edson): PC, jogos, jazz e desenho
 * aparecem de leve e de vez em quando — sonho de desenhar o que viu, jazz da
 * floresta, curiosidade por jogos e por como o mundo dele funciona por dentro.
 * Nunca em toda fala.
 */
import type { MemoryNode } from '../../memoria/types';
import type {
  CocoGoal,
  CocoInvestigation,
  CocoOpenQuestion,
  CocoResearchNote,
} from '../mind/types';
import type { CognitiveThought } from '../cognitive/types';
import {
  sketchSeedFor,
  sketchThemeFor,
  type SketchTheme,
} from './cocoPesquisa';

// ---------------------------------------------------------------------------
// Interesses do Coco (tempero leve, determinístico por dia/cartão)
// ---------------------------------------------------------------------------

export const COCO_INTEREST_FLAVORS = [
  'Sonhei que desenhava o riacho inteiro num caderno gigante.',
  'Acordei com um jazz baixinho na cabeça, igual vento nas folhas.',
  'Fiquei imaginando um joguinho em que eu coleciono vagalumes.',
  'Às vezes penso em como meu bosque funciona por dentro, igual um PC pequenininho.',
] as const;

/** Frase de interesse do dia: muda por dia do jogo, sem repetir toda hora. */
export function interestFlavorForDay(dayNumber: number): string {
  const index = Math.abs(Math.trunc(dayNumber)) % COCO_INTEREST_FLAVORS.length;
  return COCO_INTEREST_FLAVORS[index];
}

// ---------------------------------------------------------------------------
// Cartões de descoberta colecionáveis
// ---------------------------------------------------------------------------

export type DiscoveryCardRarity = 'comum' | 'incomum' | 'raro' | 'tesouro';

export const DISCOVERY_CARD_RARITY_LABELS: Record<DiscoveryCardRarity, string> = {
  comum: 'Comum',
  incomum: 'Incomum',
  raro: 'Raro',
  tesouro: 'Tesouro do bosque',
};

export interface DiscoveryCard {
  /** Número colecionável estável (ordem cronológica da descoberta). */
  number: number;
  sourceId: string;
  title: string;
  description: string;
  rarity: DiscoveryCardRarity;
  /** Critério legível da raridade, pra não parecer sorteio escondido. */
  rarityReason: string;
  topic: string;
  /** Tempero ocasional (desenho/jazz/jogos/PC); só em alguns cartões. */
  flavor?: string;
  /** Tema do desenho rabiscado deste cartão. */
  sketchTheme: SketchTheme;
  /** Semente do desenho: mesmo cartão, mesmo desenho pra sempre. */
  sketchSeed: number;
  /** Quadro de pesquisa, quando o cartão nasceu de uma pesquisa dele. */
  research?: {
    question: string;
    clues: string[];
    conclusion: string;
    openQuestion: string;
  };
}

const CARD_NODE_TYPES = new Set([
  'discovery',
  'observation',
  'collection',
  'item',
  'knowledge',
  'drawing',
]);

function rarityFromScore(score: number): DiscoveryCardRarity {
  if (score >= 92) return 'tesouro';
  if (score >= 75) return 'raro';
  if (score >= 55) return 'incomum';
  return 'comum';
}

function cardFlavor(number: number): string | undefined {
  // Um em cada quatro cartões ganha tempero; o resto fica só com a descoberta.
  if (number % 4 !== 0) return undefined;
  return COCO_INTEREST_FLAVORS[(number / 4 - 1) % COCO_INTEREST_FLAVORS.length];
}

export interface DiscoveryCardSources {
  memoryNodes: readonly MemoryNode[];
  researchNotes: readonly CocoResearchNote[];
}

/**
 * Deriva os cartões das descobertas reais: nós de memória de descoberta/
 * observação/coleta/conhecimento e pesquisas do caderno. Numeração e
 * raridade são determinísticas (mesmo estado → mesmos cartões).
 */
export function buildDiscoveryCards(sources: DiscoveryCardSources): DiscoveryCard[] {
  interface Draft {
    sourceId: string;
    title: string;
    description: string;
    topic: string;
    sketchSeed?: number;
    research?: DiscoveryCard['research'];
    score: number;
    reason: string;
    createdAt: string;
  }
  const drafts: Draft[] = [];
  const seenTitles = new Set<string>();

  const push = (draft: Draft) => {
    const key = draft.title.trim().toLowerCase();
    if (!key || seenTitles.has(key)) return;
    seenTitles.add(key);
    drafts.push(draft);
  };

  for (const node of sources.memoryNodes) {
    if (!CARD_NODE_TYPES.has(node.type)) continue;
    const importance = Math.round(Math.min(1, Math.max(0, node.importance)) * 100);
    push({
      sourceId: node.id,
      title: node.title,
      description: node.summary,
      topic: node.tags[0] ?? 'bosque',
      score: importance,
      reason: `importância ${importance} na memória dele`,
      createdAt: node.createdAt,
    });
  }

  for (const note of sources.researchNotes) {
    const evidenceCount =
      (note.evidenceEntries?.length ?? 0) + note.evidence.length + note.knownFacts.length;
    const concluded = note.status === 'concluida';
    const score = Math.min(
      100,
      30 + evidenceCount * 10 + note.studyCount * 5 + (concluded ? 25 : 0),
    );
    push({
      sourceId: note.id,
      sketchSeed: note.sketchSeed,
      title: note.title,
      description: note.conclusion ?? note.mainQuestion,
      topic: note.topic || 'pesquisa',
      research:
        note.evidence.length > 0 || note.conclusion
          ? {
              question: note.mainQuestion,
              clues: [...note.evidence, ...note.observations].slice(0, 5),
              conclusion: note.conclusion ?? 'Ainda estou juntando as pistas.',
              openQuestion:
                note.openGaps[0] ?? 'O que mais esse assunto esconde?',
            }
          : undefined,
      score,
      reason: concluded
        ? `pesquisa concluída com ${evidenceCount} pistas`
        : `${evidenceCount} pistas juntadas até agora`,
      createdAt: note.createdAt,
    });
  }

  drafts.sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.sourceId.localeCompare(b.sourceId)
      : a.createdAt.localeCompare(b.createdAt),
  );

  return drafts.map((draft, index) => {
    const number = index + 1;
    return {
      number,
      sourceId: draft.sourceId,
      title: draft.title,
      description: draft.description,
      rarity: rarityFromScore(draft.score),
      rarityReason: draft.reason,
      topic: draft.topic,
      flavor: cardFlavor(number),
      sketchTheme: sketchThemeFor(`${draft.title} ${draft.topic}`),
      sketchSeed:
        draft.sketchSeed ?? sketchSeedFor(draft.sourceId, draft.title),
      research: draft.research,
    };
  });
}

// ---------------------------------------------------------------------------
// Manhã, pensamento do dia e retorno honesto
// ---------------------------------------------------------------------------

export interface MorningBriefInput {
  dayNumber: number;
  clockTime: string;
  activeGoals: readonly CocoGoal[];
  activeInvestigations: readonly CocoInvestigation[];
  openQuestions: readonly CocoOpenQuestion[];
  recentThoughts: readonly CognitiveThought[];
  /** Última vez que o jogador abriu o jogo (ISO), se houver registro. */
  lastSeenAt?: string | null;
  now?: Date;
}

export interface MorningBrief {
  greeting: string;
  memoryLine: string;
  planLine: string;
  flavorLine: string;
  /** Resumo honesto do retorno; null quando não houve ausência longa. */
  awayLine: string | null;
  thoughtOfDay: string;
  thoughtSource: 'pensamento' | 'plano';
}

function cleanTopic(text: string): string {
  return text.trim().replace(/\s+/g, ' ').replace(/[.?!]+$/, '');
}

export function buildMorningBrief(input: MorningBriefInput): MorningBrief {
  const now = input.now ?? new Date();
  const investigation = input.activeInvestigations[0];
  const goal = [...input.activeGoals].sort((a, b) => b.priority - a.priority)[0];
  const question = input.openQuestions.find((q) => q.status === 'open');
  const latestThought = [...input.recentThoughts]
    .filter((t) => t.text.trim().length >= 12)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const focus = investigation
    ? cleanTopic(investigation.topic)
    : goal
      ? cleanTopic(goal.description)
      : question
        ? cleanTopic(question.question)
        : null;

  const memoryLine = latestThought
    ? `Dormi pensando nisto: “${cleanTopic(latestThought.text)}”.`
    : focus
      ? `Acordei com ${focus} na cabeça.`
      : 'É meu primeiro dia por aqui e já estou curioso com tudo.';

  const planLine = investigation
    ? `Hoje quero continuar investigando ${cleanTopic(investigation.topic)} — já avancei ${Math.round(investigation.progress)}% nisso.`
    : goal
      ? `Hoje meu plano é: ${cleanTopic(goal.description)}.`
      : question
        ? `Hoje quero correr atrás desta pergunta: ${cleanTopic(question.question)}?`
        : 'Hoje quero explorar o bosque e descobrir uma coisa nova.';

  let awayLine: string | null = null;
  if (input.lastSeenAt) {
    const last = new Date(input.lastSeenAt).getTime();
    const awayMs = now.getTime() - last;
    if (Number.isFinite(last) && awayMs >= 30 * 60 * 1000) {
      const hours = Math.floor(awayMs / 3600000);
      const when =
        hours >= 24
          ? `há ${Math.floor(hours / 24)} dia(s)`
          : hours >= 1
            ? `há ${hours} hora(s)`
            : 'há um tempinho';
      awayLine =
        `Você voltou! A gente se viu ${when}. Enquanto você estava fora, ` +
        'eu fiquei guardado nas minhas memórias — não vivi offline. ' +
        (focus ? `Retomei pensando em ${focus}.` : 'Retomei pronto pra explorar.');
    }
  }

  return {
    greeting: `Bom dia! Dia ${input.dayNumber} no bosque, ${input.clockTime}.`,
    memoryLine,
    planLine,
    flavorLine: interestFlavorForDay(input.dayNumber),
    awayLine,
    thoughtOfDay: latestThought ? cleanTopic(latestThought.text) : planLine,
    thoughtSource: latestThought ? 'pensamento' : 'plano',
  };
}
