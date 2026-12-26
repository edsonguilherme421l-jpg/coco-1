/**
 * Superstição própria do Coco (evolução a partir dos salvos do Edson):
 * ele inventa uma crença a partir de um acontecimento real do bosque,
 * age conforme ela num pequeno ritual visível e pode enfraquecer ou
 * aposentar a crença se o mundo provar o contrário. Sem copiar
 * personagem, nome ou arte de ninguém: as crenças são do bosque dele.
 *
 * Lógica pura, sem Three.js/DOM. Save em chave própria versionada:
 * save antigo, sem esta chave, abre normal e a primeira crença nasce
 * do próximo acontecimento real.
 */
import type { DiaryEntry, MemoryNode } from '../../memoria/types';

/** Acontecimentos reais do jogo que podem dar origem a uma crença. */
export type SuperstitionEvent =
  | 'robo-amizade'
  | 'ponte-noite'
  | 'castanha-coletada'
  | 'lanterna-noite'
  | 'jazz-tocando';

/** Momentos em que o ritual pode aparecer na tela. */
export type SuperstitionRitualMoment =
  | 'antes-da-pesquisa'
  | 'chegou-na-ponte-noite'
  | 'anoiteceu'
  | 'lanterna-acesa'
  | 'jazz-comecou';

export interface SuperstitionDef {
  id: string;
  /** Acontecimento que faz a crença nascer. */
  bornFrom: SuperstitionEvent;
  title: string;
  /** A regra que ele inventou pra si. */
  rule: string;
  /** O que aconteceu de verdade e virou a origem da crença. */
  origin: string;
  /** Fala dele no momento em que a crença nasce. */
  bornThought: string;
  ritualMoment: SuperstitionRitualMoment;
  /** Fala/pensamento do pequeno ritual, quando ele segue a crença. */
  ritualThought: string;
  /** Fala quando o mundo contraria a crença e ela enfraquece. */
  doubtThought: string;
  /** Fala quando ele aposenta a crença de vez. */
  retiredThought: string;
}

export const SUPERSTITION_DEFS: readonly SuperstitionDef[] = [
  {
    id: 'cumprimentar-o-robo',
    bornFrom: 'robo-amizade',
    title: 'Cumprimentar o robô antes de pesquisar',
    rule: 'Antes de pesquisar qualquer assunto, cumprimento o Robô da Clareira. Pesquisa que começa com bip de amigo rende pista boa.',
    origin: 'O robô acenou e bipou contente quando cheguei perto, e logo depois eu achei uma pista boa.',
    bornThought:
      'Percebi uma coisa: quando cumprimento meu amigo robô antes, a pesquisa rende. Vou fazer isso sempre! 🤖',
    ritualMoment: 'antes-da-pesquisa',
    ritualThought:
      'Antes de pesquisar: oi, amigo robô! Bip de sorte pra mim. 🤖✨ Agora sim, bora investigar.',
    doubtThought:
      'Pesquisei sem cumprimentar o robô e achei pista boa do mesmo jeito... será que era só coincidência?',
    retiredThought:
      'Acho que o bip de sorte era só amizade mesmo. Continuo cumprimentando porque gosto, não por superstição.',
  },
  {
    id: 'contar-vagalumes-na-ponte',
    bornFrom: 'ponte-noite',
    title: 'Contar os vagalumes antes da ponte',
    rule: 'À noite, antes de pisar na ponte, conto três vagalumes acendendo. Ponte atravessada sem contar dá azar nas patinhas.',
    origin: 'Atravessei a ponte à noite no meio dos vagalumes e cheguei do outro lado sem escorregar em nenhuma tábua.',
    bornThought:
      'Os vagalumes me guiaram na ponte sem eu escorregar. Nova regra minha: contar três luzinhas antes de atravessar à noite. ✨',
    ritualMoment: 'chegou-na-ponte-noite',
    ritualThought:
      'Espera... um vagalume, dois, três! ✨ Agora posso pisar na ponte sem azar.',
    doubtThought:
      'Atravessei a ponte à noite sem contar os vagalumes e não escorreguei... talvez eles só gostem de mim.',
    retiredThought:
      'A ponte é firme com ou sem contagem. Os vagalumes são companhia, não feitiço.',
  },
  {
    id: 'castanha-virada-pra-lua',
    bornFrom: 'castanha-coletada',
    title: 'Castanha virada pra lua',
    rule: 'Quando anoitece, deixo a castanha dourada virada pra lua na sacola. Ela guarda o sol da tarde e devolve um pouquinho à noite.',
    origin: 'Achei a castanha dourada escondida atrás da cabana, brilhando igual pedacinho de sol.',
    bornThought:
      'Essa castanha guarda sol da tarde. Quando escurecer, deixo ela virada pra lua pra não perder o brilho. 🌙',
    ritualMoment: 'anoiteceu',
    ritualThought:
      'Anoiteceu: castanha virada pra lua na sacola, pra guardar o brilho até amanhã. 🌙',
    doubtThought:
      'Esqueci de virar a castanha pra lua e ela continuou dourada... será que o brilho é dela mesma?',
    retiredThought:
      'A castanha brilha sozinha, sem precisar da lua. O tesouro era ela, não o ritual.',
  },
  {
    id: 'boa-noite-pra-lanterna',
    bornFrom: 'lanterna-noite',
    title: 'Dar boa-noite pra lanterna',
    rule: 'Quando a lanterna acende à noite, dou boa-noite pra ela. Lanterna cumprimentada guarda a cabana até de manhã.',
    origin: 'A lanterna acendeu no escuro e o quintal da cabana ficou quentinho e seguro.',
    bornThought:
      'A lanterna acendeu e a cabana ficou protegida. Nova regra: boa-noite pra lanterna, toda noite. 🏮',
    ritualMoment: 'lanterna-acesa',
    ritualThought:
      'Boa-noite, lanterna. Guarda a cabana pra mim até de manhã, tá? 🏮',
    doubtThought:
      'A lanterna guardou a cabana sem eu dar boa-noite... talvez ela seja responsável sozinha.',
    retiredThought:
      'A lanterna faz o trabalho dela sem meu boa-noite. Mas continuo achando ela simpática.',
  },
  {
    id: 'folha-no-jazz',
    bornFrom: 'jazz-tocando',
    title: 'Uma folha balançando no jazz',
    rule: 'Quando o jazz toca, procuro uma folha balançando no ritmo. Se a folha dança, o dia seguinte vai ser bom.',
    origin: 'O gramofone tocou jazz e as folhas da clareira balançaram juntinhas no ritmo.',
    bornThought:
      'As folhas dançaram com o jazz! Se uma folha balança no ritmo, o dia seguinte é bom. Anotado na minha cabeça. 🎷',
    ritualMoment: 'jazz-comecou',
    ritualThought:
      'Jazz tocando... cadê uma folha balançando no ritmo? Ali! Amanhã vai ser dia bom. 🎷🍃',
    doubtThought:
      'O jazz tocou sem folha dançando e o dia foi bom do mesmo jeito... hmm.',
    retiredThought:
      'Folha dançando é só o vento ouvindo jazz comigo. Dia bom quem faz é a gente.',
  },
] as const;

export function superstitionDefById(id: string): SuperstitionDef | undefined {
  return SUPERSTITION_DEFS.find((d) => d.id === id);
}

export type SuperstitionStatus = 'ativa' | 'aposentada';

export interface CocoSuperstition {
  defId: string;
  status: SuperstitionStatus;
  /** Força da crença, 0–100. Seguir reforça; o mundo contrariar enfraquece. */
  strength: number;
  bornAtIso: string;
  timesFollowed: number;
  timesContradicted: number;
}

export const SUPERSTITION_BORN_STRENGTH = 60;
export const SUPERSTITION_FOLLOW_GAIN = 8;
export const SUPERSTITION_CONTRADICT_LOSS = 20;
export const SUPERSTITION_RETIRE_AT = 20;

export interface SupersticaoSave {
  /** Crença atual (ativa) ou a última aposentada, pra história dele. */
  current: CocoSuperstition | null;
  /** Ids de crenças já aposentadas: não renascem iguais. */
  retiredDefIds: string[];
}

export const EMPTY_SUPERSTICAO_SAVE: SupersticaoSave = {
  current: null,
  retiredDefIds: [],
};

export function activeSuperstition(
  save: SupersticaoSave,
): { belief: CocoSuperstition; def: SuperstitionDef } | null {
  if (!save.current || save.current.status !== 'ativa') return null;
  const def = superstitionDefById(save.current.defId);
  return def ? { belief: save.current, def } : null;
}

export interface SuperstitionEventResult {
  save: SupersticaoSave;
  /** Crença que acabou de nascer neste acontecimento, se nasceu. */
  born: { belief: CocoSuperstition; def: SuperstitionDef } | null;
}

/**
 * Um acontecimento real pode fazer nascer uma crença — só se ele não
 * tiver uma ativa no momento e aquela crença nunca tiver sido aposentada.
 * Uma por vez: superstição nova não atropela a que ele já vive.
 */
export function applySuperstitionEvent(
  save: SupersticaoSave,
  event: SuperstitionEvent,
  now: Date = new Date(),
): SuperstitionEventResult {
  if (activeSuperstition(save)) return { save, born: null };
  const def = SUPERSTITION_DEFS.find((d) => d.bornFrom === event);
  if (!def || save.retiredDefIds.includes(def.id)) {
    return { save, born: null };
  }
  const belief: CocoSuperstition = {
    defId: def.id,
    status: 'ativa',
    strength: SUPERSTITION_BORN_STRENGTH,
    bornAtIso: now.toISOString(),
    timesFollowed: 0,
    timesContradicted: 0,
  };
  return {
    save: { ...save, current: belief },
    born: { belief, def },
  };
}

export interface SuperstitionRitualResult {
  save: SupersticaoSave;
  /** Fala do ritual, se a crença ativa combina com este momento. */
  thought: string | null;
}

/** Ele segue a própria crença: ritual visível e crença um pouco mais forte. */
export function followSuperstitionRitual(
  save: SupersticaoSave,
  moment: SuperstitionRitualMoment,
): SuperstitionRitualResult {
  const active = activeSuperstition(save);
  if (!active || active.def.ritualMoment !== moment) {
    return { save, thought: null };
  }
  const belief: CocoSuperstition = {
    ...active.belief,
    strength: Math.min(100, active.belief.strength + SUPERSTITION_FOLLOW_GAIN),
    timesFollowed: active.belief.timesFollowed + 1,
  };
  return {
    save: { ...save, current: belief },
    thought: active.def.ritualThought,
  };
}

export interface SuperstitionContradictionResult {
  save: SupersticaoSave;
  /** Fala de dúvida ou de aposentadoria, se havia crença ativa. */
  thought: string | null;
  retired: boolean;
}

/**
 * O mundo contrariou a crença (deu certo sem ritual): ela enfraquece e,
 * fraca demais, ele aposenta a superstição com as próprias palavras.
 */
export function contradictSuperstition(
  save: SupersticaoSave,
): SuperstitionContradictionResult {
  const active = activeSuperstition(save);
  if (!active) return { save, thought: null, retired: false };
  const strength = active.belief.strength - SUPERSTITION_CONTRADICT_LOSS;
  const retired = strength <= SUPERSTITION_RETIRE_AT;
  const belief: CocoSuperstition = {
    ...active.belief,
    strength: Math.max(0, strength),
    status: retired ? 'aposentada' : 'ativa',
    timesContradicted: active.belief.timesContradicted + 1,
  };
  return {
    save: {
      current: belief,
      retiredDefIds: retired
        ? [...new Set([...save.retiredDefIds, active.def.id])]
        : save.retiredDefIds,
    },
    thought: retired ? active.def.retiredThought : active.def.doubtThought,
    retired,
  };
}

// ---------------------------------------------------------------------------
// Registro na memória e no diário (o caderno recebe a nota em quem chama)
// ---------------------------------------------------------------------------

export function superstitionNodeId(defId: string): string {
  return `supersticao-${defId}`;
}

export function buildSuperstitionNode(
  def: SuperstitionDef,
  now: Date = new Date(),
): MemoryNode {
  return {
    id: superstitionNodeId(def.id),
    explorerId: 'coco-explorer-01',
    type: 'hypothesis',
    title: `Superstição minha: ${def.title}`,
    summary: `${def.rule} Nasceu assim: ${def.origin}`,
    timestampLabel: 'agora mesmo',
    importance: 0.72,
    tags: ['supersticao', 'vida-propria'],
    metadata: { supersticao: def.id },
    createdAt: now.toISOString(),
  };
}

export function buildSuperstitionDiaryEntry(
  def: SuperstitionDef,
  now: Date = new Date(),
): DiaryEntry {
  return {
    id: `diario-supersticao-${def.id}`,
    timeLabel: now.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    category: 'crença',
    badgeLabel: 'Superstição nova',
    badgeTone: 'tertiary',
    icon: 'auto_awesome',
    description: `Inventei uma superstição minha: ${def.rule}`,
    linkedNodeId: superstitionNodeId(def.id),
  };
}

// ---------------------------------------------------------------------------
// Save (chave própria, não quebra saves antigos)
// ---------------------------------------------------------------------------

export const SUPERSTICAO_STORAGE_KEY = 'coco.local.supersticao.v1';

export interface SupersticaoStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function browserStorage(): SupersticaoStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function parseBelief(value: unknown): CocoSuperstition | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<CocoSuperstition>;
  if (typeof raw.defId !== 'string' || !superstitionDefById(raw.defId)) {
    return null;
  }
  return {
    defId: raw.defId,
    status: raw.status === 'aposentada' ? 'aposentada' : 'ativa',
    strength:
      typeof raw.strength === 'number'
        ? Math.max(0, Math.min(100, raw.strength))
        : SUPERSTITION_BORN_STRENGTH,
    bornAtIso:
      typeof raw.bornAtIso === 'string'
        ? raw.bornAtIso
        : new Date(0).toISOString(),
    timesFollowed:
      typeof raw.timesFollowed === 'number' ? raw.timesFollowed : 0,
    timesContradicted:
      typeof raw.timesContradicted === 'number' ? raw.timesContradicted : 0,
  };
}

export function loadSupersticaoSave(
  storage: SupersticaoStorage | null = browserStorage(),
): SupersticaoSave {
  if (!storage) return { ...EMPTY_SUPERSTICAO_SAVE };
  try {
    const raw = storage.getItem(SUPERSTICAO_STORAGE_KEY);
    if (!raw) return { ...EMPTY_SUPERSTICAO_SAVE };
    const parsed = JSON.parse(raw) as Partial<SupersticaoSave> & {
      schemaVersion?: number;
    };
    if (parsed?.schemaVersion !== 1) return { ...EMPTY_SUPERSTICAO_SAVE };
    return {
      current: parseBelief(parsed.current),
      retiredDefIds: Array.isArray(parsed.retiredDefIds)
        ? parsed.retiredDefIds.filter(
            (id): id is string =>
              typeof id === 'string' && !!superstitionDefById(id),
          )
        : [],
    };
  } catch {
    return { ...EMPTY_SUPERSTICAO_SAVE };
  }
}

export function saveSupersticaoSave(
  save: SupersticaoSave,
  storage: SupersticaoStorage | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      SUPERSTICAO_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, ...save }),
    );
  } catch {
    // Best-effort: quota cheia ou modo privado não interrompe o jogo.
  }
}
