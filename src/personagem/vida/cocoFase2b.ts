/**
 * Fase 2B dos interativos — lógica pura (sem Three.js, sem DOM além do
 * storage injetável): mesa de desenho, itens escondidos colecionáveis e
 * noite de verdade.
 *
 * Regras da casa aplicadas aqui:
 * - Nada de memória falsa: desenho nasce de descoberta real; sem descoberta
 *   nova, ele redesenha uma memória querida ou faz rabisco de treino — e o
 *   cartão diz isso com honestidade (rabisco NÃO vira cartão).
 * - Item escondido é finito: coletou, não reaparece. A coleta fica salva em
 *   chave própria do localStorage E vira nó de memória (que já persiste),
 *   então saves antigos continuam válidos e a coleta sobrevive aos dois.
 * - Raridade sem sorteio: vem da importância fixa do item/descoberta, pelo
 *   mesmo critério dos cartões da vida própria.
 */
import type { DiaryEntry, MemoryNode } from '../../memoria/types';
import type { InventoryItem } from '../types';
import {
  buildDiscoveryCards,
  type DiscoveryCard,
  type DiscoveryCardRarity,
} from './cocoVidaPropria';
import type { CocoResearchNote } from '../mind/types';
import type { ResearchBoard, SketchTheme } from './cocoPesquisa';

// ---------------------------------------------------------------------------
// Itens escondidos colecionáveis (finitos e honestos)
// ---------------------------------------------------------------------------

export interface HiddenItemDef {
  id: string;
  name: string;
  description: string;
  /** Importância 0..100 na memória dele — define a raridade do cartão. */
  importance: number;
  rarityLabel: string;
  icon: string;
  tone: InventoryItem['tone'];
  /** Onde o item mora no mundo (esconderijo). */
  position: { x: number; z: number };
  /** Ponto seguro preferido pra ele parar e pegar (validado na navegação). */
  standPoint: { x: number; z: number };
  /** Brilho forte só no escuro (segredo da noite). */
  glowsAtNight: boolean;
  /** Dica que o Coco dá quando passa perto sem ter coletado. */
  hintThought: string;
  /** Fala dele ao coletar. */
  collectThought: string;
  topic: string;
}

export const HIDDEN_ITEMS: readonly HiddenItemDef[] = [
  {
    id: 'castanha-dourada',
    name: 'Castanha Dourada',
    description:
      'Castanha dourada escondida atrás da cabana, entre as samambaias. Brilha de leve, como se guardasse um pedacinho de sol.',
    importance: 82,
    rarityLabel: 'Raro',
    icon: 'grain',
    tone: 'tertiary',
    position: { x: -8.2, z: -7.9 },
    standPoint: { x: -7.4, z: -7.9 },
    glowsAtNight: false,
    hintThought:
      'Hmm... atrás da cabana tem um brilhinho dourado entre as folhas. Será que é uma castanha especial?',
    collectThought: 'Achei! Uma castanha dourada atrás da cabana. Essa vai pra minha sacola! 🌰',
    topic: 'tesouro do bosque',
  },
  {
    id: 'cristal-do-riacho',
    name: 'Cristal do Riacho',
    description:
      'Cristal escondido na beirinha do riacho. De dia quase some na água; à noite acende um brilho azulzinho que só aparece no escuro.',
    importance: 95,
    rarityLabel: 'Tesouro do bosque',
    icon: 'diamond',
    tone: 'primary',
    position: { x: -0.45, z: 6.5 },
    standPoint: { x: -1.75, z: 6.5 },
    glowsAtNight: true,
    hintThought:
      'Na beirinha do riacho tem uma coisinha brilhando... de noite ela brilha bem mais. O que será?',
    collectThought:
      'O cristal do riacho! Ele brilha no escuro igual vagalume de pedra. Guardei na sacola! 💎',
    topic: 'segredo da noite',
  },
  {
    id: 'pena-azul-do-pinheiro',
    name: 'Pena Azul do Pinheiro',
    description:
      'Pena azul caída na trilha leste dos pinheiros, macia e com cheiro de vento alto.',
    importance: 68,
    rarityLabel: 'Incomum',
    icon: 'flutter_dash',
    tone: 'secondary',
    position: { x: 8.6, z: 5.2 },
    standPoint: { x: 7.9, z: 4.6 },
    glowsAtNight: false,
    hintThought:
      'Vi uma peninha azul perto dos pinheiros do leste... quem será que passou voando por aqui?',
    collectThought: 'Uma pena azul do pinheiro alto! Vou guardar pra desenhar com ela depois. 🪶',
    topic: 'trilha leste',
  },
] as const;

export function hiddenItemById(id: string): HiddenItemDef | undefined {
  return HIDDEN_ITEMS.find((item) => item.id === id);
}

/** Id do nó de memória que registra a coleta (persiste junto do grafo). */
export function hiddenItemNodeId(itemId: string): string {
  return `item-escondido-${itemId}`;
}

/** Id do nó de memória do desenho assinado de uma descoberta. */
export function drawingNodeId(sourceId: string): string {
  return `desenho-${sourceId}`;
}

// ---------------------------------------------------------------------------
// Save da Fase 2B (chave própria, não quebra saves antigos)
// ---------------------------------------------------------------------------

export const FASE2B_STORAGE_KEY = 'coco.local.fase2b.v1';

export interface LastDrawingRecord {
  kind: DrawingKind;
  /** Título do que foi desenhado (descoberta real ou rabisco honesto). */
  title: string;
  description: string;
  rarity?: DiscoveryCardRarity;
  /** Número do cartão no álbum, quando o desenho virou cartão. */
  cardNumber?: number;
  flavor?: string;
  drawnAtIso: string;
  /** Desenho rabiscado deste registro (tema + semente guardada). */
  sketchTheme?: SketchTheme;
  sketchSeed?: number;
  /** Quadro de pesquisa, quando o desenho nasceu de uma pesquisa dele. */
  researchBoard?: ResearchBoard;
}

export interface Fase2bSave {
  collectedItemIds: string[];
  /** sourceIds de descobertas que já viraram desenho assinado. */
  drawnSourceIds: string[];
  lastDrawing: LastDrawingRecord | null;
}

export const EMPTY_FASE2B_SAVE: Fase2bSave = {
  collectedItemIds: [],
  drawnSourceIds: [],
  lastDrawing: null,
};

export interface Fase2bStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function browserStorage(): Fase2bStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadFase2bSave(
  storage: Fase2bStorage | null = browserStorage(),
): Fase2bSave {
  if (!storage) return { ...EMPTY_FASE2B_SAVE };
  try {
    const raw = storage.getItem(FASE2B_STORAGE_KEY);
    if (!raw) return { ...EMPTY_FASE2B_SAVE };
    const parsed = JSON.parse(raw) as Partial<Fase2bSave> & {
      schemaVersion?: number;
    };
    if (parsed?.schemaVersion !== 1) return { ...EMPTY_FASE2B_SAVE };
    const knownIds = new Set(HIDDEN_ITEMS.map((i) => i.id));
    return {
      collectedItemIds: Array.isArray(parsed.collectedItemIds)
        ? parsed.collectedItemIds.filter(
            (id): id is string => typeof id === 'string' && knownIds.has(id),
          )
        : [],
      drawnSourceIds: Array.isArray(parsed.drawnSourceIds)
        ? parsed.drawnSourceIds.filter(
            (id): id is string => typeof id === 'string',
          )
        : [],
      lastDrawing:
        parsed.lastDrawing && typeof parsed.lastDrawing.title === 'string'
          ? parsed.lastDrawing
          : null,
    };
  } catch {
    return { ...EMPTY_FASE2B_SAVE };
  }
}

export function saveFase2bSave(
  save: Fase2bSave,
  storage: Fase2bStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      FASE2B_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, ...save }),
    );
  } catch {
    // Best-effort: quota cheia ou modo privado não interrompe o jogo.
  }
}

/**
 * Coletados de verdade = união do save da 2B com os nós de memória da
 * coleta. Assim, mesmo se um dos dois se perder, o item não reaparece
 * como se nada tivesse acontecido.
 */
export function collectedItemIdsFrom(
  save: Fase2bSave,
  memoryNodes: readonly MemoryNode[],
): Set<string> {
  const collected = new Set(save.collectedItemIds);
  for (const item of HIDDEN_ITEMS) {
    if (memoryNodes.some((node) => node.id === hiddenItemNodeId(item.id))) {
      collected.add(item.id);
    }
  }
  return collected;
}

/** Registra a coleta no save (idempotente: coletar de novo não duplica). */
export function markItemCollected(
  save: Fase2bSave,
  itemId: string,
): { save: Fase2bSave; newlyCollected: boolean } {
  if (save.collectedItemIds.includes(itemId)) {
    return { save, newlyCollected: false };
  }
  return {
    save: { ...save, collectedItemIds: [...save.collectedItemIds, itemId] },
    newlyCollected: true,
  };
}

/** Nó de memória da coleta — é ele que vira cartão no álbum da sacola. */
export function buildHiddenItemNode(
  item: HiddenItemDef,
  now: Date = new Date(),
): MemoryNode {
  return {
    id: hiddenItemNodeId(item.id),
    explorerId: 'coco-explorer-01',
    type: 'collection',
    title: item.name,
    summary: item.description,
    timestampLabel: 'agora mesmo',
    importance: item.importance / 100,
    tags: [item.topic],
    metadata: { fase2b: 'item-escondido', itemId: item.id },
    createdAt: now.toISOString(),
  };
}

export function buildHiddenItemDiaryEntry(
  item: HiddenItemDef,
  now: Date = new Date(),
): DiaryEntry {
  return {
    id: `diario-item-${item.id}`,
    timeLabel: now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    category: 'coleta',
    badgeLabel: item.rarityLabel,
    badgeTone: item.tone,
    icon: item.icon,
    description: `Achei ${item.name} escondido no bosque e guardei na sacola.`,
    linkedNodeId: hiddenItemNodeId(item.id),
  };
}

/** Item da sacola correspondente ao coletável (pra aparecer no inventário). */
export function hiddenItemToInventoryItem(
  item: HiddenItemDef,
): InventoryItem {
  return {
    id: `sacola-${item.id}`,
    name: item.name,
    rarity: item.rarityLabel as InventoryItem['rarity'],
    quantityLabel: 'x1',
    icon: item.icon,
    tone: item.tone,
    isNew: true,
    description: item.description,
    discoveredAtPlaceId: hiddenItemNodeId(item.id),
  };
}

// ---------------------------------------------------------------------------
// Mesa de desenho — escolha honesta do que desenhar
// ---------------------------------------------------------------------------

export type DrawingKind = 'nova-descoberta' | 'memoria-querida' | 'rabisco';

export interface DrawingChoice {
  kind: DrawingKind;
  /** Cartão real desenhado; null no rabisco (sem cartão falso). */
  card: DiscoveryCard | null;
  title: string;
  description: string;
  /** Fala dele ao terminar o desenho. */
  thought: string;
}

/**
 * Escolhe o desenho a partir dos cartões reais do álbum:
 * 1. descoberta recente ainda não desenhada → vira desenho assinado;
 * 2. tudo já desenhado → redesenha a memória mais querida (maior raridade,
 *    a mais recente em empate), dito com honestidade, sem cartão novo;
 * 3. nenhuma descoberta → rabisco de treino, sem inventar cartão.
 * Cartões que já são desenhos não entram na fila (desenho de desenho não).
 */
export function chooseDrawing(
  cards: readonly DiscoveryCard[],
  drawnSourceIds: readonly string[],
): DrawingChoice {
  const drawable = cards.filter(
    (card) => !card.sourceId.startsWith('desenho-'),
  );
  const drawn = new Set(drawnSourceIds);

  const fresh = [...drawable]
    .reverse()
    .find((card) => !drawn.has(card.sourceId));
  if (fresh) {
    return {
      kind: 'nova-descoberta',
      card: fresh,
      title: fresh.title,
      description: fresh.description,
      thought: `Desenhei ${fresh.title} na minha mesa e assinei com a patinha. Foi pra o álbum! 🎨`,
    };
  }

  if (drawable.length > 0) {
    const rarityRank: Record<DiscoveryCardRarity, number> = {
      comum: 0,
      incomum: 1,
      raro: 2,
      tesouro: 3,
    };
    const beloved = [...drawable].sort(
      (a, b) =>
        rarityRank[b.rarity] - rarityRank[a.rarity] || b.number - a.number,
    )[0];
    return {
      kind: 'memoria-querida',
      card: beloved,
      title: beloved.title,
      description: beloved.description,
      thought: `Nada de novo pra desenhar hoje, então redesenhei uma memória querida: ${beloved.title}. 🎨`,
    };
  }

  return {
    kind: 'rabisco',
    card: null,
    title: 'Rabisco de treino',
    description:
      'Ainda não descobri nada novo pra desenhar, então treinei rabiscando vagalumes e folhinhas. Sem cartão dessa vez — é só treino.',
    thought:
      'Fiz um rabisco de treino na mesa. Quando eu descobrir algo novo, desenho de verdade e assino! 🎨',
  };
}

/**
 * Nó de memória do desenho assinado. Só existe pra descoberta nova:
 * redesenho e rabisco NÃO criam nó nem cartão (honestidade).
 */
export function buildDrawingNode(
  choice: DrawingChoice,
  now: Date = new Date(),
): MemoryNode | null {
  if (choice.kind !== 'nova-descoberta' || !choice.card) return null;
  const rarityImportance: Record<DiscoveryCardRarity, number> = {
    comum: 0.5,
    incomum: 0.65,
    raro: 0.82,
    tesouro: 0.95,
  };
  return {
    id: drawingNodeId(choice.card.sourceId),
    explorerId: 'coco-explorer-01',
    type: 'drawing',
    title: `Desenho: ${choice.card.title}`,
    summary: `Desenhei ${choice.card.title} na mesa de desenho e assinei com a patinha. ${choice.card.description}`,
    timestampLabel: 'agora mesmo',
    importance: rarityImportance[choice.card.rarity],
    tags: ['desenho'],
    metadata: {
      fase2b: 'mesa-de-desenho',
      sourceId: choice.card.sourceId,
      cardNumber: choice.card.number,
    },
    createdAt: now.toISOString(),
  };
}

export function buildDrawingDiaryEntry(
  choice: DrawingChoice,
  now: Date = new Date(),
): DiaryEntry | null {
  if (choice.kind === 'rabisco') return null;
  return {
    id: `diario-desenho-${choice.card?.sourceId ?? 'treino'}-${now
      .toISOString()
      .slice(0, 10)}`,
    timeLabel: now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    category: 'desenho',
    badgeLabel: choice.kind === 'nova-descoberta' ? 'Desenho novo' : 'Redesenho',
    badgeTone: 'secondary',
    icon: 'draw',
    description:
      choice.kind === 'nova-descoberta'
        ? `Desenhei ${choice.title} na mesa de desenho e assinei com a patinha.`
        : `Redesenhei uma memória querida na mesa: ${choice.title}.`,
    linkedNodeId: choice.card ? drawingNodeId(choice.card.sourceId) : '',
  };
}

/** Cartões atuais do álbum a partir do estado real (reusa a vida própria). */
export function currentDiscoveryCards(
  memoryNodes: readonly MemoryNode[],
  researchNotes: readonly CocoResearchNote[],
): DiscoveryCard[] {
  return buildDiscoveryCards({ memoryNodes, researchNotes });
}

// ---------------------------------------------------------------------------
// Noite de verdade — pensamentos quietos
// ---------------------------------------------------------------------------

export const NIGHT_QUIET_THOUGHTS = [
  'O bosque de noite pensa mais devagar. Eu também. 🌙',
  'Os vagalumes acenderam... parece que o riacho ganhou estrelinhas.',
  'A lanterna da cabana é meu farol no escuro. Fica aconchegante.',
  'De noite os sons ficam baixinhos e eu escuto melhor o vento.',
  'O robô tá sonolento, bipando devagarinho. Boa noite, amigo.',
] as const;

/** Pensamento noturno determinístico por rodada (sem repetir em sequência). */
export function nightThoughtForRound(round: number): string {
  const index = Math.abs(Math.trunc(round)) % NIGHT_QUIET_THOUGHTS.length;
  return NIGHT_QUIET_THOUGHTS[index];
}
