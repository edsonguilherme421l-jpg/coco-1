/**
 * Ciclo de germinação do Coco (a partir dos salvos do Edson:
 * germinar semente na prática — molhar, esperar, conferir de tempos
 * em tempos sem encharcar, ver a radícula/broto aparecer).
 *
 * Ele planta uma semente no canteirinho da clareira oeste, volta pra
 * regar e observar, a planta cresce por etapas visíveis com o tempo
 * real (inclusive com o jogo fechado) e um dia ele colhe. Ciclo calmo
 * de vida própria: cuidar ajuda um pouquinho, mas não cuidar não
 * mata, não murcha e não vira obrigação — sem energia, sem cansaço,
 * sem farm. Uma planta por vez; depois da colheita a terra descansa
 * e ele planta outra semente quando der vontade.
 *
 * Lógica pura, sem Three.js/DOM. Save em chave própria versionada:
 * save antigo, sem esta chave, abre normal com o canteiro vazio.
 */
import type { DiaryEntry, MemoryNode } from '../../memoria/types';

export interface SeedDef {
  id: string;
  /** Nome da semente/planta nas falas dele. */
  name: string;
  /** Cor da flor/fruto quando cresce (visual natural do bosque). */
  bloomColor: string;
  /** O que ele colhe no fim. */
  harvestLabel: string;
  plantThought: string;
  sproutThought: string;
  harvestThought: string;
}

export const SEED_DEFS: readonly SeedDef[] = [
  {
    id: 'girassol-do-bosque',
    name: 'girassol do bosque',
    bloomColor: '#e8b84b',
    harvestLabel: 'sementinhas de girassol',
    plantThought:
      'Plantei uma sementinha de girassol no canteirinho. Agora é esperar, regar de vez em quando e não ter pressa. 🌱',
    sproutThought:
      'Brotou! Duas folhinhas verdes espiando a terra. Meu girassol começou. 🌱✨',
    harvestThought:
      'Colhi as sementinhas do meu girassol! Guardei umas pra plantar de novo e o resto é tesouro da sacola. 🌻',
  },
  {
    id: 'amora-da-clareira',
    name: 'amora da clareira',
    bloomColor: '#7a4a72',
    harvestLabel: 'amorinhas doces',
    plantThought:
      'Enterrei uma sementinha de amora no canteirinho. Se o bosque ajudar, um dia tem frutinha roxa aqui. 🌱',
    sproutThought:
      'Olha só: a amora brotou! Folhinha nova, cheirinho de terra molhada. 🌱✨',
    harvestThought:
      'Colhi as amorinhas! Docinhas igual manhã de sol. Deixei duas pros passarinhos, claro. 🫐',
  },
  {
    id: 'florzinha-da-margem',
    name: 'florzinha da margem',
    bloomColor: '#e8a0b4',
    harvestLabel: 'pétalas cheirosas',
    plantThought:
      'Plantei uma sementinha de florzinha da margem. Quero ver ela abrir pertinho de mim. 🌱',
    sproutThought:
      'Brotou a florzinha! Ainda é só folhinha, mas já tem cara de primavera. 🌱✨',
    harvestThought:
      'Colhi as pétalas cheirosas da minha florzinha e guardei no caderno, pra perfumar as páginas. 🌸',
  },
] as const;

export function seedDefById(id: string): SeedDef | undefined {
  return SEED_DEFS.find((d) => d.id === id);
}

/** Etapas visíveis do crescimento, da semente à colheita. */
export type GerminationStage =
  | 'semente'
  | 'broto'
  | 'muda'
  | 'crescendo'
  | 'florindo'
  | 'pronta';

export const GERMINATION_STAGES: readonly {
  id: GerminationStage;
  label: string;
  /** Minutos de tempo real desde o plantio pra entrar nesta etapa. */
  atMinutes: number;
}[] = [
  { id: 'semente', label: 'semente dormindo na terra', atMinutes: 0 },
  { id: 'broto', label: 'brotinho com duas folhinhas', atMinutes: 3 },
  { id: 'muda', label: 'mudinha ganhando folhas', atMinutes: 8 },
  { id: 'crescendo', label: 'planta crescendo e engrossando o caule', atMinutes: 15 },
  { id: 'florindo', label: 'florindo, quase pronta', atMinutes: 22 },
  { id: 'pronta', label: 'pronta pra colher', atMinutes: 28 },
] as const;

/** Regar/olhar de perto adianta um pouquinho — ajuda, nunca é exigência. */
export const CARE_BOOST_MINUTES = 1.5;
/** Respiro entre cuidados que contam: sem spam, sem farm. */
export const CARE_COOLDOWN_MINUTES = 4;
/** Depois da colheita, a terra descansa antes da próxima semente. */
export const REST_AFTER_HARVEST_MINUTES = 6;

export interface PlantCycle {
  seedId: string;
  plantedAtIso: string;
  /** Minutos extras ganhos com cuidado (rega/observação). */
  careBoostMinutes: number;
  timesCared: number;
  lastCareAtIso: string | null;
  /** Última etapa que ele já viu/comentou (pra falar só quando muda). */
  lastSeenStage: GerminationStage;
}

export interface GerminacaoSave {
  /** Planta atual no canteiro, ou null com a terra descansando/vazia. */
  cycle: PlantCycle | null;
  totalHarvests: number;
  /** Quantos ciclos já plantou (gira a semente da próxima vez). */
  cyclesPlanted: number;
  lastHarvestAtIso: string | null;
}

export const EMPTY_GERMINACAO_SAVE: GerminacaoSave = {
  cycle: null,
  totalHarvests: 0,
  cyclesPlanted: 0,
  lastHarvestAtIso: null,
};

/** Idade "de crescimento" da planta: tempo real + empurrãozinho do cuidado. */
export function growthMinutes(cycle: PlantCycle, now: Date = new Date()): number {
  const planted = Date.parse(cycle.plantedAtIso);
  const elapsed = Number.isFinite(planted)
    ? Math.max(0, (now.getTime() - planted) / 60000)
    : 0;
  return elapsed + Math.max(0, cycle.careBoostMinutes);
}

export function stageForGrowth(minutes: number): GerminationStage {
  let stage: GerminationStage = 'semente';
  for (const entry of GERMINATION_STAGES) {
    if (minutes >= entry.atMinutes) stage = entry.id;
  }
  return stage;
}

export function stageLabel(stage: GerminationStage): string {
  return GERMINATION_STAGES.find((s) => s.id === stage)?.label ?? stage;
}

/** 0–1 dentro da etapa atual, pra planta crescer suave na tela. */
export function stageProgress(minutes: number): number {
  const idx = GERMINATION_STAGES.findIndex(
    (s) => s.id === stageForGrowth(minutes),
  );
  const current = GERMINATION_STAGES[idx];
  const next = GERMINATION_STAGES[idx + 1];
  if (!next) return 1;
  const span = next.atMinutes - current.atMinutes;
  if (span <= 0) return 1;
  return Math.max(0, Math.min(1, (minutes - current.atMinutes) / span));
}

export interface PlantState {
  def: SeedDef;
  stage: GerminationStage;
  growthMinutes: number;
  progress: number;
  readyToHarvest: boolean;
}

export function plantState(
  save: GerminacaoSave,
  now: Date = new Date(),
): PlantState | null {
  if (!save.cycle) return null;
  const def = seedDefById(save.cycle.seedId);
  if (!def) return null;
  const minutes = growthMinutes(save.cycle, now);
  const stage = stageForGrowth(minutes);
  return {
    def,
    stage,
    growthMinutes: minutes,
    progress: stageProgress(minutes),
    readyToHarvest: stage === 'pronta',
  };
}

/** A terra está livre e descansada o bastante pra ele plantar de novo? */
export function canPlant(save: GerminacaoSave, now: Date = new Date()): boolean {
  if (save.cycle) return false;
  if (!save.lastHarvestAtIso) return true;
  const last = Date.parse(save.lastHarvestAtIso);
  if (!Number.isFinite(last)) return true;
  return (now.getTime() - last) / 60000 >= REST_AFTER_HARVEST_MINUTES;
}

export interface PlantResult {
  save: GerminacaoSave;
  planted: { def: SeedDef; thought: string } | null;
}

/** Ele planta a próxima semente da fila (gira entre as três do bosque). */
export function plantSeed(
  save: GerminacaoSave,
  now: Date = new Date(),
): PlantResult {
  if (!canPlant(save, now)) return { save, planted: null };
  const def = SEED_DEFS[save.cyclesPlanted % SEED_DEFS.length];
  const cycle: PlantCycle = {
    seedId: def.id,
    plantedAtIso: now.toISOString(),
    careBoostMinutes: 0,
    timesCared: 0,
    lastCareAtIso: null,
    lastSeenStage: 'semente',
  };
  return {
    save: { ...save, cycle, cyclesPlanted: save.cyclesPlanted + 1 },
    planted: { def, thought: def.plantThought },
  };
}

export interface CareResult {
  save: GerminacaoSave;
  /** Fala dele cuidando, se o cuidado contou (fora do respiro). */
  thought: string | null;
  cared: boolean;
}

const CARE_THOUGHTS: Record<GerminationStage, string> = {
  semente:
    'Reguei a terrinha do canteirinho, sem encharcar. Dorme bem, sementinha, cresce no seu tempo. 💧🌱',
  broto:
    'Água fresquinha pro brotinho, só um pouquinho. Você tá indo muito bem. 💧🌱',
  muda: 'Reguei a mudinha e tirei uma folhinha seca do caminho. Tá firme! 💧🍃',
  crescendo:
    'Água na raiz, com calma. Esse caule tá engrossando igual gente grande. 💧🌿',
  florindo:
    'Reguei de leve pra não molhar a flor. Quase lá, quase lá... 💧🌸',
  pronta: 'Tá pronta! Só um carinho na folha antes da colheita. 🌻',
};

/**
 * Cuidar (regar/observar de perto): adianta um pouquinho o crescimento
 * e rende uma fala. Dentro do respiro, ele só olha — sem repetir fala
 * nem virar farm de clique. Não cuidar nunca prejudica a planta.
 */
export function careForPlant(
  save: GerminacaoSave,
  now: Date = new Date(),
): CareResult {
  const state = plantState(save, now);
  if (!state || !save.cycle) return { save, thought: null, cared: false };
  const lastCare = save.cycle.lastCareAtIso
    ? Date.parse(save.cycle.lastCareAtIso)
    : NaN;
  if (
    Number.isFinite(lastCare) &&
    (now.getTime() - lastCare) / 60000 < CARE_COOLDOWN_MINUTES
  ) {
    return { save, thought: null, cared: false };
  }
  const cycle: PlantCycle = {
    ...save.cycle,
    careBoostMinutes: save.cycle.careBoostMinutes + CARE_BOOST_MINUTES,
    timesCared: save.cycle.timesCared + 1,
    lastCareAtIso: now.toISOString(),
  };
  return {
    save: { ...save, cycle },
    thought: CARE_THOUGHTS[state.stage],
    cared: true,
  };
}

export interface StageAdvanceResult {
  save: GerminacaoSave;
  /** Etapa nova que ele acabou de notar, com a fala dela. */
  advanced: { stage: GerminationStage; thought: string } | null;
}

const STAGE_THOUGHTS: Partial<Record<GerminationStage, (def: SeedDef) => string>> = {
  broto: (def) => def.sproutThought,
  muda: (def) =>
    `A mudinha de ${def.name} ganhou folhas novas. Tá virando plantinha de verdade. 🍃`,
  crescendo: (def) =>
    `Olha o tamanho do meu ${def.name}! Cresceu enquanto eu vivia o bosque. 🌿`,
  florindo: (def) =>
    `Floriu! Meu ${def.name} abriu cor no canteirinho. Falta pouquinho pra colher. 🌸✨`,
  pronta: (def) =>
    `Tá pronta pra colher: ${def.harvestLabel} me esperando no canteirinho! 🌻`,
};

/**
 * Confere se a planta entrou numa etapa nova desde a última vez que ele
 * viu. Fala uma vez por etapa — voltar depois de um tempo rende a
 * surpresa, sem repetir a mesma fala a cada visita.
 */
export function noteStageAdvance(
  save: GerminacaoSave,
  now: Date = new Date(),
): StageAdvanceResult {
  const state = plantState(save, now);
  if (!state || !save.cycle) return { save, advanced: null };
  if (state.stage === save.cycle.lastSeenStage) {
    return { save, advanced: null };
  }
  const cycle: PlantCycle = { ...save.cycle, lastSeenStage: state.stage };
  const thoughtFn = STAGE_THOUGHTS[state.stage];
  return {
    save: { ...save, cycle },
    advanced: thoughtFn
      ? { stage: state.stage, thought: thoughtFn(state.def) }
      : null,
  };
}

export interface HarvestResult {
  save: GerminacaoSave;
  harvested: { def: SeedDef; thought: string; totalHarvests: number } | null;
}

/** Colheita só quando está pronta; a terra descansa depois. */
export function harvestPlant(
  save: GerminacaoSave,
  now: Date = new Date(),
): HarvestResult {
  const state = plantState(save, now);
  if (!state || !state.readyToHarvest) return { save, harvested: null };
  const totalHarvests = save.totalHarvests + 1;
  return {
    save: {
      ...save,
      cycle: null,
      totalHarvests,
      lastHarvestAtIso: now.toISOString(),
    },
    harvested: {
      def: state.def,
      thought: state.def.harvestThought,
      totalHarvests,
    },
  };
}

// ---------------------------------------------------------------------------
// Registro na memória e no diário (o caderno recebe a nota em quem chama)
// ---------------------------------------------------------------------------

export function germinationNodeId(seedId: string, cyclesPlanted: number): string {
  return `germinacao-${seedId}-${cyclesPlanted}`;
}

export function buildGerminationNode(
  def: SeedDef,
  cyclesPlanted: number,
  now: Date = new Date(),
): MemoryNode {
  return {
    id: germinationNodeId(def.id, cyclesPlanted),
    explorerId: 'coco-explorer-01',
    type: 'discovery',
    title: `Meu canteirinho: ${def.name}`,
    summary: `Plantei uma semente de ${def.name} no canteirinho da clareira oeste. Vou regar de vez em quando, observar o broto e esperar crescer no tempo dela, até colher ${def.harvestLabel}.`,
    timestampLabel: 'agora mesmo',
    importance: 0.68,
    tags: ['germinacao', 'vida-propria', 'canteirinho'],
    metadata: { germinacao: def.id },
    createdAt: now.toISOString(),
  };
}

export function buildGerminationDiaryEntry(
  def: SeedDef,
  cyclesPlanted: number,
  kind: 'plantou' | 'colheu',
  now: Date = new Date(),
): DiaryEntry {
  return {
    id: `diario-germinacao-${kind}-${def.id}-${cyclesPlanted}`,
    timeLabel: now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    category: 'canteirinho',
    badgeLabel: kind === 'plantou' ? 'Semente plantada' : 'Colheita do canteirinho',
    badgeTone: 'tertiary',
    icon: 'eco',
    description:
      kind === 'plantou'
        ? `Plantei ${def.name} no canteirinho. Agora é cuidar e esperar brotar.`
        : `Colhi ${def.harvestLabel} do meu ${def.name}. A terra vai descansar um pouquinho.`,
    linkedNodeId: germinationNodeId(def.id, cyclesPlanted),
  };
}

// ---------------------------------------------------------------------------
// Save (chave própria, não quebra saves antigos)
// ---------------------------------------------------------------------------

export const GERMINACAO_STORAGE_KEY = 'coco.local.germinacao.v1';

export interface GerminacaoStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function browserStorage(): GerminacaoStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function parseCycle(value: unknown): PlantCycle | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<PlantCycle>;
  if (typeof raw.seedId !== 'string' || !seedDefById(raw.seedId)) return null;
  if (typeof raw.plantedAtIso !== 'string' || !Number.isFinite(Date.parse(raw.plantedAtIso))) {
    return null;
  }
  const stageIds = GERMINATION_STAGES.map((s) => s.id) as string[];
  return {
    seedId: raw.seedId,
    plantedAtIso: raw.plantedAtIso,
    careBoostMinutes:
      typeof raw.careBoostMinutes === 'number' && raw.careBoostMinutes >= 0
        ? raw.careBoostMinutes
        : 0,
    timesCared: typeof raw.timesCared === 'number' ? raw.timesCared : 0,
    lastCareAtIso:
      typeof raw.lastCareAtIso === 'string' ? raw.lastCareAtIso : null,
    lastSeenStage: stageIds.includes(raw.lastSeenStage as string)
      ? (raw.lastSeenStage as GerminationStage)
      : 'semente',
  };
}

export function loadGerminacaoSave(
  storage: GerminacaoStorage | null = browserStorage(),
): GerminacaoSave {
  if (!storage) return { ...EMPTY_GERMINACAO_SAVE };
  try {
    const raw = storage.getItem(GERMINACAO_STORAGE_KEY);
    if (!raw) return { ...EMPTY_GERMINACAO_SAVE };
    const parsed = JSON.parse(raw) as Partial<GerminacaoSave> & {
      schemaVersion?: number;
    };
    if (parsed?.schemaVersion !== 1) return { ...EMPTY_GERMINACAO_SAVE };
    return {
      cycle: parseCycle(parsed.cycle),
      totalHarvests:
        typeof parsed.totalHarvests === 'number' ? parsed.totalHarvests : 0,
      cyclesPlanted:
        typeof parsed.cyclesPlanted === 'number' ? parsed.cyclesPlanted : 0,
      lastHarvestAtIso:
        typeof parsed.lastHarvestAtIso === 'string'
          ? parsed.lastHarvestAtIso
          : null,
    };
  } catch {
    return { ...EMPTY_GERMINACAO_SAVE };
  }
}

export function saveGerminacaoSave(
  save: GerminacaoSave,
  storage: GerminacaoStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      GERMINACAO_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, ...save }),
    );
  } catch {
    // Best-effort: quota cheia ou modo privado não interrompe o jogo.
  }
}
