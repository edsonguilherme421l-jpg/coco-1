/**
 * ETAPA 2B.2 — Adaptador Supabase para `CocoMindMemoryRepository`.
 *
 * Persiste a memória do Coco nas SETE tabelas reais (ver
 * supabase/migrations/0001_coco_memory.sql; NÃO executa SQL; NÃO inventa colunas):
 *   memory_nodes · memory_edges · mind_state · mind_experiences
 *   mind_personality_history · diary_entries · notebook_entries
 *
 * Segurança:
 *   - Usa apenas o cliente público (anon key) + sessão autenticada. NUNCA service_role.
 *   - `owner_id` sempre = id do usuário autenticado; respeita RLS.
 *   - Sem usuário autenticado / sem configuração → a factory retorna `null` (memória local).
 *   - Toda chamada de rede é protegida (try/catch + timeout). Nada trava o jogo.
 *
 * Compatibilidade:
 *   - `MemoryGraphRepository` tem métodos SÍNCRONOS; mantemos um cache local síncrono
 *     e persistimos em background por uma fila SERIALIZADA (sem gravações simultâneas).
 *   - `appendExperience` / `loadMindState` / `saveMindState` são assíncronos.
 *   - `MemoryNode.id` da aplicação (string) → coluna `app_id`; o `id` uuid do banco é
 *     resolvido por proprietário. `MemoryEdge.id` → `app_edge_id`. Nada é inventado.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DiaryEntry,
  GraphTraversalResult,
  MemoryEdge,
  MemoryEdgeRelation,
  MemoryGraphState,
  MemoryNode,
  MemoryNodeType,
} from '../../memoria/types';
import { INITIAL_MEMORY_GRAPH_STATE } from '../../memoria/memorySeed';
import { getSupabaseClient, isSupabaseConfigured } from '../../servicos/supabaseClient';
import type {
  CocoEmotionalState,
  CocoExperience,
  CocoGoal,
  CocoInterestsState,
  CocoMindState,
  CocoPersonality,
} from './types';
import { COCO_EMOTION_KEYS, COCO_PERSONALITY_TRAITS } from './types';
import type {
  CocoMindMemoryRepository,
  CocoNotebookEntry,
  CocoNotebookEntryKind,
  CocoNotebookPort,
  CocoPersonalityChange,
} from './ports';

// ----------------------------------------------------------------------------
// Constantes do esquema real (CHECK constraints) — sem inventar valores
// ----------------------------------------------------------------------------

const DEFAULT_EXPLORER_ID = 'coco-explorer-01';
const DEFAULT_NETWORK_TIMEOUT_MS = 4000;
const EXPERIENCE_MEMORY_NODE_PREFIX = 'experience-node-';
const MIND_EXPERIENCE_LIMIT = 500;

/** `memory_nodes.type` CHECK (0001_coco_memory.sql). */
const MEMORY_NODE_TYPES: readonly string[] = [
  'place', 'observation', 'behavior', 'collection', 'thought', 'item', 'moment',
  'experience', 'object', 'question', 'discovery', 'knowledge', 'hypothesis',
  'conversation', 'drawing', 'notebook', 'interest', 'curiosity', 'goal', 'investigation',
];

/** `memory_edges.relation` CHECK. */
const MEMORY_EDGE_RELATIONS: readonly string[] = [
  'OBSERVED_AT', 'TRIGGERED_THOUGHT', 'COLLECTED_AT', 'INSPIRED_BY', 'ASSOCIATED_WITH',
  'FOUND', 'LEARNED', 'ASKED', 'INVESTIGATED', 'RELATED', 'DISCOVERED_FROM', 'SOURCE',
];

/** `memory_sync` CHECK em `mind_experiences`. */
type MemorySync = 'local' | 'pending' | 'synced' | 'error';

/** `notebook_entries.kind` CHECK. */
const NOTEBOOK_KINDS: readonly string[] = ['thought', 'question', 'discovery', 'drawing', 'note'];

/** `mind_personality_history.trait` CHECK == COCO_PERSONALITY_TRAITS. */
const PERSONALITY_TRAITS = COCO_PERSONALITY_TRAITS;

const BADGE_TONES: readonly string[] = ['primary', 'secondary', 'tertiary'];

// Tabelas (nomes reais).
const T = {
  memoryNodes: 'memory_nodes',
  memoryEdges: 'memory_edges',
  mindState: 'mind_state',
  mindExperiences: 'mind_experiences',
  mindPersonalityHistory: 'mind_personality_history',
  diaryEntries: 'diary_entries',
  notebookEntries: 'notebook_entries',
} as const;

// ----------------------------------------------------------------------------
// Linhas reais do banco (apenas colunas existentes)
// ----------------------------------------------------------------------------

interface MemoryNodeRow {
  id: string;
  owner_id: string;
  explorer_id: string;
  app_id: string | null;
  schema_version: number;
  type: string;
  title: string;
  summary: string;
  content: string | null;
  timestamp_label: string;
  importance: number;
  tags: string[] | null;
  metadata: Record<string, unknown> | null;
  location: unknown;
  involved_object: string | null;
  involved_character: string | null;
  occurred_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MemoryEdgeRow {
  id: string;
  owner_id: string;
  explorer_id: string;
  app_edge_id: string | null;
  source_id: string;
  target_id: string;
  relation: string;
  weight: number;
  metadata: Record<string, unknown> | null;
  experience_id: string | null;
  created_at: string;
}

interface MindStateRow {
  owner_id: string;
  explorer_id: string;
  schema_version: number;
  personality: Partial<CocoPersonality> | null;
  emotional: Partial<CocoEmotionalState> | null;
  interests: Partial<CocoInterestsState> | null;
  active_interest_id: string | null;
  goals: CocoGoal[] | null;
  created_at: string;
  updated_at: string;
  version: number;
}

interface MindExperienceRow {
  id: string;
  owner_id: string;
  explorer_id: string;
  app_experience_id: string | null;
  schema_version: number;
  type: string;
  description: string;
  location: string | null;
  involved_object: string | null;
  involved_character: string | null;
  intensity: number;
  importance: number;
  occurred_at: string;
  effect_on_mental_state: CocoExperience['effectOnMentalState'] | null;
  memory_node_id: string | null;
  memory_sync: MemorySync;
  created_at: string;
}

interface DiaryEntryRow {
  id: string;
  owner_id: string;
  explorer_id: string;
  app_id: string | null;
  time_label: string;
  category: string;
  badge_label: string;
  badge_tone: string;
  icon: string;
  description: string;
  linked_node_id: string | null;
  occurred_at: string | null;
  created_at: string;
  updated_at: string;
}

interface NotebookEntryRow {
  id: string;
  owner_id: string;
  explorer_id: string;
  app_id: string | null;
  kind: string;
  text: string;
  context: string | null;
  related_interest_id: string | null;
  linked_node_id: string | null;
  drawing_data: unknown;
  drawing_url: string | null;
  at: string;
  created_at: string;
  updated_at: string;
}

// ----------------------------------------------------------------------------
// Opções
// ----------------------------------------------------------------------------

export interface SupabaseCocoMindRepositoryOptions {
  /** `explorer_id` (default 'coco-explorer-01'). */
  explorerId?: string;
  /** timeout de rede por chamada, em ms. */
  networkTimeoutMs?: number;
  /** nº máximo de experiências restauradas. */
  maxExperiences?: number;
  /** cache inicial do grafo (padrão: seed local atual). */
  initialGraph?: MemoryGraphState;
}

// ----------------------------------------------------------------------------
// Utilitários seguros
// ----------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
function clamp01(v: number, fallback = 0.5): number {
  return Number.isFinite(v) ? clamp(v, 0, 1) : clamp(fallback, 0, 1);
}
function clamp100(v: number, fallback = 50): number {
  return Number.isFinite(v) ? clamp(v, 0, 100) : clamp(fallback, 0, 100);
}
function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}
function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

function jsonClone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function sanitizeNodeType(type: string): MemoryNodeType {
  return (MEMORY_NODE_TYPES.includes(type) ? type : 'observation') as MemoryNodeType;
}
function sanitizeEdgeRelation(rel: string): MemoryEdgeRelation {
  return (MEMORY_EDGE_RELATIONS.includes(rel) ? rel : 'ASSOCIATED_WITH') as MemoryEdgeRelation;
}
function sanitizeBadgeTone(t: string): DiaryEntry['badgeTone'] {
  return (BADGE_TONES.includes(t) ? t : 'primary') as DiaryEntry['badgeTone'];
}
function sanitizeNotebookKind(k: string): string {
  return NOTEBOOK_KINDS.includes(k) ? k : 'note';
}

/** `metadata` da app é Record<string, string|number|boolean>; no banco é jsonb. */
function sanitizeMetadata(raw: unknown): MemoryNode['metadata'] {
  if (!raw || typeof raw !== 'object') return {};
  const out: MemoryNode['metadata'] = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

function sanitizePersonality(raw: Partial<CocoPersonality> | null | undefined, fallback: CocoPersonality): CocoPersonality {
  const base: CocoPersonality = { ...fallback };
  if (raw && typeof raw === 'object') {
    for (const trait of PERSONALITY_TRAITS) {
      const v = raw[trait];
      if (typeof v === 'number' && Number.isFinite(v)) base[trait] = clamp100(v, base[trait]);
    }
  }
  return base;
}

const DEFAULT_PERSONALITY: CocoPersonality = {
  curiosity: 58, courage: 48, caution: 52, playfulness: 55, persistence: 52, sociability: 55, creativity: 54,
};
const DEFAULT_EMOTIONAL: CocoEmotionalState = {
  energy: 70, currentInterest: 50, confidence: 55, fear: 15, desireToPlay: 45, restNeed: 25, socialNeed: 35,
};

function sanitizeEmotional(raw: Partial<CocoEmotionalState> | null | undefined, fallback: CocoEmotionalState): CocoEmotionalState {
  const base: CocoEmotionalState = { ...fallback };
  if (raw && typeof raw === 'object') {
    for (const key of COCO_EMOTION_KEYS) {
      const v = raw[key];
      if (typeof v === 'number' && Number.isFinite(v)) base[key] = clamp100(v, base[key]);
    }
  }
  return base;
}

function emptyInterests(): CocoInterestsState {
  return { current: [], curiosities: [], openQuestions: [], investigations: [], pastInterests: [] };
}

/** Timeout best-effort; nunca rejeita por causa de rede lenta. */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; resolve(fallback); }
    }, ms);
    p.then(
      (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } },
      () => { if (!settled) { settled = true; clearTimeout(timer); resolve(fallback); } },
    );
  });
}

// ----------------------------------------------------------------------------
// Adaptador
// ----------------------------------------------------------------------------

export class SupabaseCocoMindRepository implements CocoMindMemoryRepository, CocoNotebookPort {
  private readonly client: SupabaseClient;
  private readonly ownerId: string;
  private readonly explorerId: string;
  private readonly networkTimeoutMs: number;
  private readonly maxExperiences: number;

  private cache: MemoryGraphState;
  /** app_id (app) -> uuid (banco) de memory_nodes, por proprietário. */
  private readonly nodeDbId = new Map<string, string>();
  /** uuid (banco) -> app_id. */
  private readonly nodeAppId = new Map<string, string>();

  /** Fila serializada: nenhuma gravação simultânea. */
  private writeQueue: Promise<void> = Promise.resolve();

  /** Saúde/observabilidade (não expõe segredos). */
  public lastError: string | null = null;
  public isHealthy = true;

  constructor(client: SupabaseClient, ownerId: string, options: SupabaseCocoMindRepositoryOptions = {}) {
    this.client = client;
    this.ownerId = ownerId;
    this.explorerId = options.explorerId ?? DEFAULT_EXPLORER_ID;
    this.networkTimeoutMs = options.networkTimeoutMs ?? DEFAULT_NETWORK_TIMEOUT_MS;
    this.maxExperiences = options.maxExperiences ?? MIND_EXPERIENCE_LIMIT;
    const base = options.initialGraph ? jsonClone(options.initialGraph) : jsonClone(INITIAL_MEMORY_GRAPH_STATE);
    this.cache = {
      storageMode: 'supabase',
      supabaseConnected: true,
      nodes: base.nodes ?? [],
      edges: base.edges ?? [],
      diaryEntries: base.diaryEntries ?? [],
    };
    for (const n of this.cache.nodes) this.rememberNode(n);
  }

  // --------------------------------------------------------------------------
  // MemoryGraphRepository (síncrono sobre cache; persistência em background)
  // --------------------------------------------------------------------------

  public getState(): MemoryGraphState {
    return jsonClone(this.cache);
  }

  public getNeighbors(nodeId: string): GraphTraversalResult {
    const centerNode = this.cache.nodes.find((n) => n.id === nodeId) ?? null;
    if (!centerNode) return { centerNode: null, connectedNodes: [], edges: [] };
    const relatedEdges = this.cache.edges.filter((e) => e.sourceId === nodeId || e.targetId === nodeId);
    const connectedIds = new Set<string>();
    for (const edge of relatedEdges) {
      if (edge.sourceId !== nodeId) connectedIds.add(edge.sourceId);
      if (edge.targetId !== nodeId) connectedIds.add(edge.targetId);
    }
    const connectedNodes = this.cache.nodes.filter((n) => connectedIds.has(n.id));
    return { centerNode, connectedNodes, edges: relatedEdges };
  }

  public addNode(node: MemoryNode): MemoryGraphState {
    this.upsertCacheNode(node);
    this.enqueue(async () => { await this.persistNode(node); });
    return this.getState();
  }

  public addEdge(edge: MemoryEdge): MemoryGraphState {
    this.upsertCacheEdge(edge);
    this.enqueue(async () => { await this.persistEdge(edge, null); });
    return this.getState();
  }

  // --------------------------------------------------------------------------
  // Carregamento (Fase 3)
  // --------------------------------------------------------------------------

  /** Recarrega grafo (nós/arestas/diário) do Supabase. Nunca lança; preserva cache local em erro. */
  public async loadGraphState(): Promise<MemoryGraphState> {
    try {
      // nós primeiro (precisamos do mapa uuid<->app_id p/ mapear arestas)
      const fetchedNodes = await this.fetchNodes();
      const diary = await this.fetchDiaryEntries();
      const edges = await this.fetchEdges();

      const nodes = fetchedNodes.map((x) => x.node);
      // mescla: nunca apaga memória local se o banco vier vazio; dados do banco vencem em conflito.
      const mergedNodes = mergeById(this.cache.nodes, nodes);
      const mergedDiary = mergeById(this.cache.diaryEntries, diary);

      // (re)constrói mapeamento uuid<->app_id
      this.nodeDbId.clear();
      this.nodeAppId.clear();
      for (const x of fetchedNodes) {
        this.nodeDbId.set(x.appId, x.dbId);
        this.nodeAppId.set(x.dbId, x.appId);
      }

      // arestas: source/target uuid -> app id quando conhecido
      const appIdForNode = (dbId: string): string => this.nodeAppId.get(dbId) ?? dbId;
      const remappedEdges = edges.map((e) => ({
        ...e,
        sourceId: appIdForNode(e.sourceId),
        targetId: appIdForNode(e.targetId),
      }));
      const mergedEdges = mergeById(this.cache.edges, remappedEdges);

      this.cache = {
        storageMode: 'supabase',
        supabaseConnected: true,
        nodes: mergedNodes,
        edges: mergedEdges,
        diaryEntries: mergedDiary,
      };
      this.markHealthy();
    } catch (err) {
      this.markError(err);
    }
    return this.getState();
  }

  /** Carrega o estado mental persistido (`mind_state` + `mind_experiences` + grafo). Nunca lança. */
  public async loadMindState(): Promise<CocoMindState | null> {
    try {
      const [mindRow, experienceRows] = await Promise.all([
        this.fetchMindStateRow(),
        this.fetchExperienceRows(),
      ]);

      const experiences = experienceRows
        .map((r) => experienceRowToCoco(r))
        .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));

      // contadores DERIVADOS de mind_experiences (o esquema não guarda colunas cache)
      const totalExperiences = experienceRows.length;
      const countsByType: Record<string, number> = {};
      for (const r of experienceRows) countsByType[r.type] = (countsByType[r.type] ?? 0) + 1;

      if (!mindRow) {
        // sem linha mind_state: só restaura se houver experiências; senão null (não sobrescrever com padrão)
        if (experiences.length === 0) return null;
        return {
          schemaVersion: 1,
          personality: { ...DEFAULT_PERSONALITY },
          emotional: { ...DEFAULT_EMOTIONAL },
          interests: emptyInterests(),
          activeInterestId: null,
          goals: [],
          experiences: experiences.slice(0, this.maxExperiences),
          totalExperiences,
          experienceCountsByType: countsByType,
          createdAt: experiences[experiences.length - 1]?.occurredAt ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      const interests = mindRow.interests ?? {};
      return {
        schemaVersion: 1,
        personality: sanitizePersonality(mindRow.personality, DEFAULT_PERSONALITY),
        emotional: sanitizeEmotional(mindRow.emotional, DEFAULT_EMOTIONAL),
        interests: {
          current: Array.isArray(interests.current) ? interests.current : [],
          curiosities: Array.isArray(interests.curiosities) ? interests.curiosities : [],
          openQuestions: Array.isArray(interests.openQuestions) ? interests.openQuestions : [],
          investigations: Array.isArray(interests.investigations) ? interests.investigations : [],
          pastInterests: Array.isArray(interests.pastInterests) ? interests.pastInterests : [],
          researchNotes: Array.isArray(interests.researchNotes) ? interests.researchNotes : [],
        },
        activeInterestId: typeof mindRow.active_interest_id === 'string' ? mindRow.active_interest_id : null,
        goals: Array.isArray(mindRow.goals) ? mindRow.goals : [],
        experiences: experiences.slice(0, this.maxExperiences),
        totalExperiences,
        experienceCountsByType: countsByType,
        createdAt: mindRow.created_at ?? new Date().toISOString(),
        updatedAt: mindRow.updated_at ?? new Date().toISOString(),
      };
    } catch (err) {
      this.markError(err);
      return null; // memória local segue funcionando
    }
  }

  // --------------------------------------------------------------------------
  // Salvamento (Fase 4)
  // --------------------------------------------------------------------------

  /** Salva o snapshot mental em `mind_state` (upsert por owner_id; version bump). Nunca lança. */
  public async saveMindState(state: CocoMindState): Promise<void> {
    await this.enqueue(() => this.persistMindState(state));
  }

  /** Acrescenta uma experiência: nó de memória + `mind_experiences` + aresta(s). Nunca lança. */
  public async appendExperience(experience: CocoExperience): Promise<{ node: MemoryNode; edges: MemoryEdge[] }> {
    // sempre cria um nó dedicado à experiência; `experience.memoryNodeId` só serve p/ aresta extra (não sobrescreve nó existente)
    const nodeAppId = `${EXPERIENCE_MEMORY_NODE_PREFIX}${experience.id}`;
    const occurredAt = isNonEmptyString(experience.occurredAt) ? experience.occurredAt : new Date().toISOString();
    const node: MemoryNode = {
      id: nodeAppId,
      explorerId: this.explorerId,
      type: 'experience',
      title: truncate(experience.description || `Experiência: ${experience.type}`, 160),
      summary: experience.description ?? '',
      timestampLabel: occurredAt,
      importance: clamp01(clamp100(experience.importance, 50) / 100, 0.5),
      tags: uniqueStrings([String(experience.type), ...(experience.location ? [experience.location] : [])]),
      metadata: {
        experienceType: String(experience.type),
        intensity: clamp100(experience.intensity, 50),
        ...(experience.involvedObject ? { involvedObject: experience.involvedObject } : {}),
        ...(experience.involvedCharacter ? { involvedCharacter: experience.involvedCharacter } : {}),
      },
      createdAt: occurredAt,
    };

    const edges: MemoryEdge[] = [];
    let nodeDbId: string | null = null;

    await this.enqueue(async () => {
      nodeDbId = await this.persistNode(node);
      this.upsertCacheNode(node);

      // persiste a experiência mental (mind_experiences)
      let memorySync: MemorySync = 'pending';
      try {
        if (nodeDbId) {
          await this.persistExperience(experience, nodeDbId, occurredAt);
          memorySync = 'synced';
        } else {
          memorySync = 'error';
        }
      } catch (err) {
        this.markError(err);
        memorySync = 'error';
      }

      // melhor-esforço: liga ao nó referenciado / local correspondente (só se existir; nunca inventa FK)
      const linked = await this.findBestEffortLinkTarget(experience);
      if (linked && nodeDbId && linked.dbId !== nodeDbId) {
        const appSource = nodeAppId;
        const appTarget = linked.appId;
        const edge: MemoryEdge = {
          id: `edge-${nodeAppId}-${appTarget}`,
          explorerId: this.explorerId,
          sourceId: appSource,
          targetId: appTarget,
          relation: linked.relation,
          weight: clamp01(clamp100(experience.importance, 50) / 100, 0.5),
          createdAt: occurredAt,
        };
        try {
          const persistedEdge = await this.persistEdge(edge, /*experienceDbId*/ null);
          if (persistedEdge) {
            this.upsertCacheEdge(edge);
            edges.push(edge);
          }
        } catch (err) {
          this.markError(err);
        }
      }

      // reflete memory_sync persistido de volta no cache local
      void memorySync;
    });

    return { node, edges };
  }

  /** Registra mudança de personalidade em `mind_personality_history`. Nunca lança. */
  public async recordPersonalityChange(change: CocoPersonalityChange): Promise<void> {
    await this.enqueue(() => this.persistPersonalityChange(change));
  }

  /** Adiciona/atualiza entrada de diário (`diary_entries`). Nunca lança. */
  public async addDiaryEntry(entry: DiaryEntry): Promise<void> {
    this.upsertCacheDiary(entry);
    await this.enqueue(() => this.persistDiaryEntry(entry));
  }

  /** Lista diário persistido. Nunca lança. */
  public async listDiaryEntries(): Promise<DiaryEntry[]> {
    try {
      const rows = await this.fetchDiaryEntries();
      return rows;
    } catch (err) {
      this.markError(err);
      return this.cache.diaryEntries;
    }
  }

  /** Caderninho: registra entrada (`notebook_entries`). Fire-and-forget seguro. */
  public record(entry: CocoNotebookEntry): void {
    void this.enqueue(() => this.persistNotebookEntry(entry));
  }

  /** Alias assíncrono explícito. */
  public async recordNotebookEntry(entry: CocoNotebookEntry): Promise<void> {
    await this.enqueue(() => this.persistNotebookEntry(entry));
  }

  /** Lista entradas do caderninho. Nunca lança. */
  public async listNotebookEntries(kind?: CocoNotebookEntryKind): Promise<CocoNotebookEntry[]> {
    try {
      const timeout = this.networkTimeoutMs;
      const query = this.client
        .from(T.notebookEntries)
        .select('*')
        .eq('owner_id', this.ownerId)
        .order('at', { ascending: false });
      if (kind) query.eq('kind', kind);
      const { data, error } = await withTimeout(query as unknown as Promise<{ data: NotebookEntryRow[] | null; error: unknown }>, timeout, { data: null, error: 'timeout' });
      if (error) throw error;
      return (data ?? []).map(notebookRowToCoco);
    } catch (err) {
      this.markError(err);
      return [];
    }
  }

  /** `list` do CocoNotebookPort (síncrono sobre o que já foi registrado não é possível; use listNotebookEntries). */
  public list(_kind?: CocoNotebookEntryKind): CocoNotebookEntry[] {
    return [];
  }

  /** Aguarda a fila de escrita pendente. Nunca lança. */
  public async flush(): Promise<void> {
    try { await this.writeQueue; } catch { /* noop */ }
  }

  // --------------------------------------------------------------------------
  // Interno — persistência (sempre dentro da fila serializada; nunca lança p/ fora)
  // --------------------------------------------------------------------------

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.writeQueue.then(task, task); // roda mesmo se anterior falhou
    const safe = run.catch((err) => { this.markError(err); });
    this.writeQueue = safe;
    return safe;
  }

  private async persistNode(node: MemoryNode): Promise<string | null> {
    const appId = node.id;
    try {
      // colunas reais de memory_nodes (sem inventar); created_at NÃO é tocado no UPDATE
      const basePayload = {
        owner_id: this.ownerId,
        explorer_id: isNonEmptyString(node.explorerId) ? node.explorerId : this.explorerId,
        app_id: appId,
        schema_version: 1,
        type: sanitizeNodeType(String(node.type)),
        title: str(node.title, '').slice(0, 500) || appId,
        summary: str(node.summary, ''),
        timestamp_label: str(node.timestampLabel, ''),
        importance: clamp01(node.importance, 0.5),
        tags: uniqueStrings(node.tags ?? []),
        metadata: sanitizeMetadata(node.metadata),
      };
      const insertPayload = {
        ...basePayload,
        created_at: isNonEmptyString(node.createdAt) ? node.createdAt : new Date().toISOString(),
      };

      const existingId = this.nodeDbId.get(appId) ?? (await this.findNodeDbId(appId));
      let dbId: string | null = null;

      if (existingId) {
        // UPDATE (não cria duplicata; não sobrescreve created_at)
        const { data, error } = await this.call(
          this.client.from(T.memoryNodes).update(basePayload).eq('owner_id', this.ownerId).eq('id', existingId).select('id').single(),
        );
        if (error) throw error;
        dbId = (data as { id?: string } | null)?.id ?? existingId;
      } else {
        const { data, error } = await this.call(
          this.client.from(T.memoryNodes).insert(insertPayload).select('id').single(),
        );
        if (error) {
          // corrida/reentrega: se a unicidade barrou, tenta achar e atualizar
          const retryId = await this.findNodeDbId(appId);
          if (!retryId) throw error;
          const upd = await this.call(
            this.client.from(T.memoryNodes).update(basePayload).eq('owner_id', this.ownerId).eq('id', retryId).select('id').single(),
          );
          if (upd.error) throw upd.error;
          dbId = retryId;
        } else {
          dbId = (data as { id?: string } | null)?.id ?? null;
        }
      }

      if (dbId) {
        this.nodeDbId.set(appId, dbId);
        this.nodeAppId.set(dbId, appId);
      }
      this.markHealthy();
      return dbId;
    } catch (err) {
      this.markError(err);
      return null; // não trava o jogo
    }
  }

  private async persistEdge(edge: MemoryEdge, experienceDbId: string | null): Promise<boolean> {
    try {
      const sourceDb = await this.ensureNodeDbId(edge.sourceId);
      const targetDb = await this.ensureNodeDbId(edge.targetId);
      if (!sourceDb || !targetDb || sourceDb === targetDb) return false; // FK + no_self

      const relation = sanitizeEdgeRelation(String(edge.relation));
      const payload = {
        owner_id: this.ownerId,
        explorer_id: isNonEmptyString(edge.explorerId) ? edge.explorerId : this.explorerId,
        app_edge_id: edge.id,
        source_id: sourceDb,
        target_id: targetDb,
        relation,
        weight: clamp01(edge.weight, 0.5),
        metadata: {},
        experience_id: experienceDbId, // FK composta (owner_id, experience_id) quando presente
        created_at: isNonEmptyString(edge.createdAt) ? edge.createdAt : new Date().toISOString(),
      };

      // evita duplicar: por app_edge_id OU pela trinca única (owner, source, target, relation)
      const existingId = await this.findEdgeDbId(edge.id, sourceDb, targetDb, relation);
      if (existingId) {
        const { error } = await this.call(
          this.client.from(T.memoryEdges).update({ weight: payload.weight, app_edge_id: payload.app_edge_id }).eq('owner_id', this.ownerId).eq('id', existingId),
        );
        if (error) throw error;
        return true;
      }

      const { error } = await this.call(this.client.from(T.memoryEdges).insert(payload));
      if (error) {
        // corrida contra índice único: tenta atualizar
        const retry = await this.findEdgeDbId(edge.id, sourceDb, targetDb, relation);
        if (!retry) throw error;
        const upd = await this.call(this.client.from(T.memoryEdges).update({ weight: payload.weight }).eq('owner_id', this.ownerId).eq('id', retry));
        if (upd.error) throw upd.error;
      }
      this.markHealthy();
      return true;
    } catch (err) {
      this.markError(err);
      return false;
    }
  }

  private async persistExperience(experience: CocoExperience, memoryNodeDbId: string, occurredAt: string): Promise<void> {
    const appExpId = isNonEmptyString(experience.id) ? experience.id : null;
    const payload = {
      owner_id: this.ownerId,
      explorer_id: this.explorerId,
      app_experience_id: appExpId,
      schema_version: 1,
      type: str(String(experience.type), 'other') || 'other',
      description: experience.description ?? '',
      location: experience.location ?? null,
      involved_object: experience.involvedObject ?? null,
      involved_character: experience.involvedCharacter ?? null,
      intensity: clamp100(experience.intensity, 50),
      importance: clamp100(experience.importance, 50),
      occurred_at: occurredAt,
      effect_on_mental_state: experience.effectOnMentalState ? jsonClone(experience.effectOnMentalState) : null,
      memory_node_id: memoryNodeDbId,
      memory_sync: 'synced' satisfies MemorySync,
    };

    // evita duplicar: por app_experience_id do proprietário
    let existingId: string | null = null;
    if (appExpId) {
      const { data, error } = await this.call(
        this.client.from(T.mindExperiences).select('id').eq('owner_id', this.ownerId).eq('app_experience_id', appExpId).maybeSingle(),
      );
      if (error) throw error;
      existingId = (data as { id?: string } | null)?.id ?? null;
    }

    if (existingId) {
      const { error } = await this.call(
        this.client.from(T.mindExperiences).update(payload).eq('owner_id', this.ownerId).eq('id', existingId),
      );
      if (error) throw error;
    } else {
      const { error } = await this.call(this.client.from(T.mindExperiences).insert(payload));
      if (error) throw error;
    }
    this.markHealthy();
  }

  private async persistMindState(state: CocoMindState): Promise<void> {
    const personality = sanitizePersonality(state.personality, DEFAULT_PERSONALITY);
    const emotional = sanitizeEmotional(state.emotional, DEFAULT_EMOTIONAL);
    const interests: CocoInterestsState = {
      current: Array.isArray(state.interests?.current) ? state.interests.current : [],
      curiosities: Array.isArray(state.interests?.curiosities) ? state.interests.curiosities : [],
      openQuestions: Array.isArray(state.interests?.openQuestions) ? state.interests.openQuestions : [],
      investigations: Array.isArray(state.interests?.investigations) ? state.interests.investigations : [],
      pastInterests: Array.isArray(state.interests?.pastInterests) ? state.interests.pastInterests : [],
      researchNotes: Array.isArray(state.interests?.researchNotes) ? state.interests.researchNotes : [],
    };
    const goals = Array.isArray(state.goals) ? state.goals : [];

    // version bump (otimista); mantém created_at no update
    const { data: existing, error: readErr } = await this.call(
      this.client.from(T.mindState).select('version, created_at').eq('owner_id', this.ownerId).maybeSingle(),
    );
    if (readErr) throw readErr;
    const currentVersion = (existing as { version?: number } | null)?.version ?? -1;
    const version = currentVersion + 1;

    const basePayload = {
      owner_id: this.ownerId,
      explorer_id: this.explorerId,
      schema_version: 1,
      personality: jsonClone(personality),
      emotional: jsonClone(emotional),
      interests: jsonClone(interests),
      active_interest_id: typeof state.activeInterestId === 'string' ? state.activeInterestId : null,
      goals: jsonClone(goals),
      version,
    };

    if (existing) {
      const { error } = await this.call(
        this.client.from(T.mindState).update(basePayload).eq('owner_id', this.ownerId),
      );
      if (error) throw error;
    } else {
      const { error } = await this.call(
        this.client.from(T.mindState).insert({ ...basePayload, created_at: new Date().toISOString() }),
      );
      if (error) throw error;
    }
    this.markHealthy();
  }

  private async persistPersonalityChange(change: CocoPersonalityChange): Promise<void> {
    const trait = change.trait;
    if (!PERSONALITY_TRAITS.includes(trait)) return; // CHECK da tabela
    const oldValue = clamp100(change.oldValue, 0);
    const newValue = clamp100(change.newValue, 0);
    const delta = Number.isFinite(change.delta) ? change.delta : newValue - oldValue;

    // experience_id referencia mind_experiences(id) uuid; resolve por app_experience_id quando possível
    let experienceDbId: string | null = null;
    if (isNonEmptyString(change.experienceId)) {
      experienceDbId = await this.findExperienceDbId(change.experienceId);
    }

    const payload = {
      owner_id: this.ownerId,
      trait,
      old_value: oldValue,
      new_value: newValue,
      delta,
      cause: change.cause ?? null,
      experience_id: experienceDbId, // null permitido; nunca inventa FK
    };
    const { error } = await this.call(this.client.from(T.mindPersonalityHistory).insert(payload));
    if (error) throw error;
    this.markHealthy();
  }

  private async persistDiaryEntry(entry: DiaryEntry): Promise<void> {
    const appId = isNonEmptyString(entry.id) ? entry.id : `diary-${Date.now()}`;
    let linkedNodeDbId: string | null = null;
    if (isNonEmptyString(entry.linkedNodeId)) linkedNodeDbId = await this.ensureNodeDbId(entry.linkedNodeId);

    const payload = {
      owner_id: this.ownerId,
      explorer_id: this.explorerId,
      app_id: appId,
      time_label: str(entry.timeLabel, ''),
      category: str(entry.category, ''),
      badge_label: str(entry.badgeLabel, ''),
      badge_tone: sanitizeBadgeTone(String(entry.badgeTone)),
      icon: str(entry.icon, ''),
      description: str(entry.description, ''),
      linked_node_id: linkedNodeDbId, // FK simples memory_nodes(id); nunca inventa
      occurred_at: null,
      updated_at: new Date().toISOString(),
    };

    const { data: existing, error: readErr } = await this.call(
      this.client.from(T.diaryEntries).select('id').eq('owner_id', this.ownerId).eq('app_id', appId).maybeSingle(),
    );
    if (readErr) throw readErr;
    const existingId = (existing as { id?: string } | null)?.id ?? null;

    if (existingId) {
      const { error } = await this.call(this.client.from(T.diaryEntries).update(payload).eq('owner_id', this.ownerId).eq('id', existingId));
      if (error) throw error;
    } else {
      const { error } = await this.call(this.client.from(T.diaryEntries).insert(payload));
      if (error) throw error;
    }
    this.markHealthy();
  }

  private async persistNotebookEntry(entry: CocoNotebookEntry): Promise<void> {
    const kind = sanitizeNotebookKind(String(entry.kind));
    const appId = `notebook-${kind}-${hashId(entry.text)}-${hashId(entry.at ?? '')}`; // estável -> sem duplicar
    let linkedNodeDbId: string | null = null;
    // notebook_entries não tem app linked app-id; linked_node_id é uuid memory_nodes
    const payload = {
      owner_id: this.ownerId,
      explorer_id: this.explorerId,
      app_id: appId,
      kind,
      text: entry.text ?? '',
      context: entry.context ?? null,
      related_interest_id: typeof entry.relatedInterestId === 'string' ? entry.relatedInterestId : null,
      linked_node_id: linkedNodeDbId,
      at: isNonEmptyString(entry.at) ? entry.at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data: existing, error: readErr } = await this.call(
      this.client.from(T.notebookEntries).select('id').eq('owner_id', this.ownerId).eq('app_id', appId).maybeSingle(),
    );
    if (readErr) throw readErr;
    const existingId = (existing as { id?: string } | null)?.id ?? null;

    if (existingId) {
      const { error } = await this.call(this.client.from(T.notebookEntries).update(payload).eq('owner_id', this.ownerId).eq('id', existingId));
      if (error) throw error;
    } else {
      const { error } = await this.call(this.client.from(T.notebookEntries).insert(payload));
      if (error) throw error;
    }
    this.markHealthy();
  }

  // --------------------------------------------------------------------------
  // Consultas auxiliares (sempre escopadas por owner_id; RLS reforça)
  // --------------------------------------------------------------------------

  /** Wrapper de rede com timeout; converte exceção em {error}. */
  private async call<T extends { data: unknown; error: unknown }>(builder: PromiseLike<T>): Promise<T> {
    return withTimeout(Promise.resolve(builder), this.networkTimeoutMs, { data: null, error: 'timeout' } as T);
  }

  private async fetchNodes(): Promise<Array<{ node: MemoryNode; appId: string; dbId: string }>> {
    const { data, error } = await this.call(
      this.client.from(T.memoryNodes).select('*').eq('owner_id', this.ownerId).order('created_at', { ascending: true }),
    );
    if (error) throw error;
    const rows = (data as MemoryNodeRow[] | null) ?? [];
    const out: Array<{ node: MemoryNode; appId: string; dbId: string }> = [];
    for (const row of rows) {
      const node = memoryNodeRowToCoco(row);
      if (!node) continue;
      const appId = node.id;
      out.push({ node, appId, dbId: row.id });
    }
    return out;
  }

  private async fetchEdges(): Promise<MemoryEdge[]> {
    const { data, error } = await this.call(
      this.client.from(T.memoryEdges).select('*').eq('owner_id', this.ownerId).order('created_at', { ascending: true }),
    );
    if (error) throw error;
    return ((data as MemoryEdgeRow[] | null) ?? []).map(memoryEdgeRowToCoco).filter((e): e is MemoryEdge => e !== null);
  }

  private async fetchDiaryEntries(): Promise<DiaryEntry[]> {
    const { data, error } = await this.call(
      this.client.from(T.diaryEntries).select('*').eq('owner_id', this.ownerId).order('created_at', { ascending: true }),
    );
    if (error) throw error;
    return ((data as DiaryEntryRow[] | null) ?? []).map(diaryRowToCoco);
  }

  private async fetchMindStateRow(): Promise<MindStateRow | null> {
    const { data, error } = await this.call(
      this.client.from(T.mindState).select('*').eq('owner_id', this.ownerId).maybeSingle(),
    );
    if (error) throw error;
    return (data as MindStateRow | null) ?? null;
  }

  private async fetchExperienceRows(): Promise<MindExperienceRow[]> {
    const { data, error } = await this.call(
      this.client.from(T.mindExperiences).select('*').eq('owner_id', this.ownerId).order('occurred_at', { ascending: false }).limit(this.maxExperiences),
    );
    if (error) throw error;
    return (data as MindExperienceRow[] | null) ?? [];
  }

  private async findNodeDbId(appId: string): Promise<string | null> {
    if (this.nodeDbId.has(appId)) return this.nodeDbId.get(appId) ?? null;
    // app_id OU uuid do próprio banco
    let q = this.client.from(T.memoryNodes).select('id, app_id').eq('owner_id', this.ownerId).eq('app_id', appId).limit(1);
    const first = await this.call(q);
    if (first.error) throw first.error;
    let row = ((first.data as Array<{ id: string; app_id: string | null }> | null) ?? [])[0];
    if (!row && isUuid(appId)) {
      const second = await this.call(this.client.from(T.memoryNodes).select('id, app_id').eq('owner_id', this.ownerId).eq('id', appId).limit(1));
      if (second.error) throw second.error;
      row = ((second.data as Array<{ id: string; app_id: string | null }> | null) ?? [])[0];
    }
    if (!row) return null;
    this.nodeDbId.set(appId, row.id);
    if (row.app_id) {
      this.nodeDbId.set(row.app_id, row.id);
      this.nodeAppId.set(row.id, row.app_id);
    }
    return row.id;
  }

  private async ensureNodeDbId(appIdOrDbId: string): Promise<string | null> {
    const cached = this.nodeDbId.get(appIdOrDbId);
    if (cached) return cached;
    const found = await this.findNodeDbId(appIdOrDbId);
    if (found) return found;
    // se conhecemos o nó local, persiste antes de ligar a aresta
    const local = this.cache.nodes.find((n) => n.id === appIdOrDbId);
    if (local) return this.persistNode(local);
    return null;
  }

  private async findEdgeDbId(appEdgeId: string, sourceDb: string, targetDb: string, relation: string): Promise<string | null> {
    // por app_edge_id
    if (isNonEmptyString(appEdgeId)) {
      const r1 = await this.call(this.client.from(T.memoryEdges).select('id').eq('owner_id', this.ownerId).eq('app_edge_id', appEdgeId).limit(1));
      if (r1.error) throw r1.error;
      const row = ((r1.data as Array<{ id: string }> | null) ?? [])[0];
      if (row) return row.id;
    }
    // pela trinca única
    const r2 = await this.call(
      this.client.from(T.memoryEdges).select('id').eq('owner_id', this.ownerId).eq('source_id', sourceDb).eq('target_id', targetDb).eq('relation', relation).limit(1),
    );
    if (r2.error) throw r2.error;
    return (((r2.data as Array<{ id: string }> | null) ?? [])[0]?.id) ?? null;
  }

  private async findExperienceDbId(appExperienceId: string): Promise<string | null> {
    const { data, error } = await this.call(
      this.client.from(T.mindExperiences).select('id').eq('owner_id', this.ownerId).eq('app_experience_id', appExperienceId).limit(1),
    );
    if (error) throw error;
    return (((data as Array<{ id: string }> | null) ?? [])[0]?.id) ?? null;
  }

  /** Melhor esforço: acha nó já existente p/ ligar a experiência (nunca inventa FK). */
  private async findBestEffortLinkTarget(experience: CocoExperience): Promise<{ appId: string; dbId: string; relation: MemoryEdgeRelation } | null> {
    try {
      // experiência explícita
      if (isNonEmptyString(experience.memoryNodeId)) {
        const dbId = await this.findNodeDbId(experience.memoryNodeId);
        const appId = this.nodeAppId.get(dbId ?? '') ?? experience.memoryNodeId;
        if (dbId) return { appId, dbId, relation: 'RELATED' };
      }
      // objeto envolvido -> nó com mesmo título
      if (isNonEmptyString(experience.involvedObject)) {
        const dbId = await this.findNodeDbIdByTitle(experience.involvedObject);
        if (dbId) return { appId: this.nodeAppId.get(dbId) ?? dbId, dbId, relation: 'ASSOCIATED_WITH' };
      }
      // local -> nó 'place' com mesmo título
      if (isNonEmptyString(experience.location)) {
        const dbId = await this.findNodeDbIdByTitle(experience.location);
        if (dbId) return { appId: this.nodeAppId.get(dbId) ?? dbId, dbId, relation: 'OBSERVED_AT' };
      }
    } catch {
      /* melhor esforço */
    }
    return null;
  }

  private async findNodeDbIdByTitle(title: string): Promise<string | null> {
    // match por título no cache local primeiro
    const local = this.cache.nodes.find((n) => n.title.toLowerCase() === title.toLowerCase());
    if (local) {
      const dbId = this.nodeDbId.get(local.id);
      if (dbId) return dbId;
      const found = await this.findNodeDbId(local.id);
      if (found) return found;
    }
    return null;
  }

  // --------------------------------------------------------------------------
  // Cache local (espelho síncrono)
  // --------------------------------------------------------------------------

  private rememberNode(_n: MemoryNode): void {
    // o mapeamento app_id -> uuid só é definido quando conhecido (banco/persist), nunca por chute
  }

  private upsertCacheNode(node: MemoryNode): void {
    const idx = this.cache.nodes.findIndex((n) => n.id === node.id);
    if (idx >= 0) this.cache.nodes[idx] = node;
    else this.cache.nodes.unshift(node);
  }

  private upsertCacheEdge(edge: MemoryEdge): void {
    const idx = this.cache.edges.findIndex((e) => e.id === edge.id);
    if (idx >= 0) this.cache.edges[idx] = edge;
    else this.cache.edges.unshift(edge);
  }

  private upsertCacheDiary(entry: DiaryEntry): void {
    const idx = this.cache.diaryEntries.findIndex((d) => d.id === entry.id);
    if (idx >= 0) this.cache.diaryEntries[idx] = entry;
    else this.cache.diaryEntries.unshift(entry);
  }

  private markHealthy(): void { this.isHealthy = true; this.lastError = null; }
  private markError(err: unknown): void {
    this.isHealthy = false;
    this.lastError = err instanceof Error ? err.message : typeof err === 'string' ? err : 'erro desconhecido';
  }
}

// ----------------------------------------------------------------------------
// Mapeadores linha -> app
// ----------------------------------------------------------------------------

function memoryNodeRowToCoco(row: MemoryNodeRow): MemoryNode | null {
  if (!row || typeof row.id !== 'string') return null;
  const appId = isNonEmptyString(row.app_id) ? row.app_id! : row.id;
  return {
    id: appId,
    explorerId: str(row.explorer_id, DEFAULT_EXPLORER_ID),
    type: sanitizeNodeType(str(row.type, 'observation')),
    title: str(row.title, ''),
    summary: str(row.summary, ''),
    timestampLabel: str(row.timestamp_label, ''),
    importance: clamp01(Number(row.importance), 0.5),
    tags: Array.isArray(row.tags) ? row.tags.filter((t): t is string => typeof t === 'string') : [],
    metadata: sanitizeMetadata(row.metadata),
    createdAt: str(row.created_at, new Date(0).toISOString()),
  };
}

function memoryEdgeRowToCoco(row: MemoryEdgeRow): MemoryEdge | null {
  if (!row || typeof row.id !== 'string') return null;
  // source/target uuid -> app id quando mapeado; senão mantém uuid
  const sourceId = row.source_id;
  const targetId = row.target_id;
  return {
    id: isNonEmptyString(row.app_edge_id) ? row.app_edge_id! : row.id,
    explorerId: str(row.explorer_id, DEFAULT_EXPLORER_ID),
    sourceId,
    targetId,
    relation: sanitizeEdgeRelation(str(row.relation, 'ASSOCIATED_WITH')),
    weight: clamp01(Number(row.weight), 0.5),
    createdAt: str(row.created_at, new Date(0).toISOString()),
  };
}

function experienceRowToCoco(row: MindExperienceRow): CocoExperience {
  return {
    id: isNonEmptyString(row.app_experience_id) ? row.app_experience_id! : row.id,
    type: str(row.type, 'other') || 'other',
    description: str(row.description, ''),
    location: row.location ?? undefined,
    involvedObject: row.involved_object ?? undefined,
    involvedCharacter: row.involved_character ?? undefined,
    intensity: clamp100(Number(row.intensity), 50),
    importance: clamp100(Number(row.importance), 50),
    occurredAt: str(row.occurred_at, new Date(0).toISOString()),
    effectOnMentalState: row.effect_on_mental_state ?? undefined,
    memoryNodeId: row.memory_node_id ?? undefined,
    memorySync: row.memory_sync === 'synced' ? 'synced' : row.memory_sync ?? undefined,
  };
}

function diaryRowToCoco(row: DiaryEntryRow): DiaryEntry {
  return {
    id: isNonEmptyString(row.app_id) ? row.app_id! : row.id,
    timeLabel: str(row.time_label, ''),
    category: str(row.category, ''),
    badgeLabel: str(row.badge_label, ''),
    badgeTone: sanitizeBadgeTone(str(row.badge_tone, 'primary')),
    icon: str(row.icon, ''),
    description: str(row.description, ''),
    linkedNodeId: row.linked_node_id ?? '',
  };
}

function notebookRowToCoco(row: NotebookEntryRow): CocoNotebookEntry {
  return {
    kind: sanitizeNotebookKind(str(row.kind, 'note')) as CocoNotebookEntryKind,
    text: str(row.text, ''),
    context: row.context ?? undefined,
    relatedInterestId: row.related_interest_id ?? undefined,
    at: str(row.at, new Date(0).toISOString()),
  };
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((v) => typeof v === 'string' && v.trim().length > 0)));
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) : s;
}

function hashId(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; }
  return (h >>> 0).toString(36);
}

function mergeById<T extends { id: string }>(local: T[], remote: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of local) map.set(item.id, item);
  for (const item of remote) map.set(item.id, item); // banco vence em conflito
  return Array.from(map.values());
}

// ----------------------------------------------------------------------------
// Factory (Fase 3: verifica configuração + autenticação; nunca lança; não bloqueia)
// ----------------------------------------------------------------------------

export interface CreateSupabaseCocoMindRepositoryOptions extends SupabaseCocoMindRepositoryOptions {
  /** cliente injetado (testes); padrão: `getSupabaseClient()`. */
  client?: SupabaseClient | null;
  /** timeout para verificação de auth + carga inicial. */
  startupTimeoutMs?: number;
  /** carregar grafo inicial (padrão true, best-effort). */
  loadGraph?: boolean;
}

/**
 * Cria o adaptador Supabase SE:
 *   - há configuração pública (VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY), OU cliente injetado;
 *   - há sessão de usuário autenticado (`auth.getUser()`).
 * Caso contrário retorna `null` (memória local). Nunca lança. Nunca usa service_role.
 */
export async function createSupabaseCocoMindRepository(
  options: CreateSupabaseCocoMindRepositoryOptions = {},
): Promise<SupabaseCocoMindRepository | null> {
  try {
    const client = options.client ?? (isSupabaseConfigured() ? getSupabaseClient() : null);
    if (!client) return null;

    const startupTimeoutMs = options.startupTimeoutMs ?? DEFAULT_NETWORK_TIMEOUT_MS;

    // Fase 3: verificar autenticação
    const userResult = await withTimeout(
      (async () => {
        try { return await client.auth.getUser(); }
        catch { return { data: { user: null }, error: 'auth-error' }; }
      })(),
      startupTimeoutMs,
      { data: { user: null }, error: 'timeout' },
    );
    const user = (userResult?.data as { user?: { id?: string } | null } | undefined)?.user ?? null;
    const userId = typeof user?.id === 'string' ? user.id : null;
    if (!userId) return null; // sem usuário autenticado verificado -> memória local (RLS exigiria auth.uid()=owner_id)

    const repo = new SupabaseCocoMindRepository(client, userId, options);

    // carga inicial best-effort; nunca bloqueia o jogo
    if (options.loadGraph !== false) {
      try { await repo.loadGraphState(); } catch { /* memória local segue */ }
    }
    return repo;
  } catch {
    return null;
  }
}
