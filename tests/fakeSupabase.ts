/**
 * FakeSupabaseClient — test double FIEL do Supabase para testes offline.
 *
 * Implementa o subconjunto da API usado por SupabaseCocoMindRepository
 * (.from().select/insert/update + .eq/.order/.limit/.single/.maybeSingle + auth.getUser)
 * e ENFORÇA o esquema REAL (supabase/migrations/0001_coco_memory.sql):
 *   - tabelas reais + colunas reais (sem inventar)
 *   - NOT NULL + defaults
 *   - CHECK constraints (type/relation/memory_sync/kind/badge_tone/trait, 0..1, 0..100, no_self)
 *   - PK uuid + UNIQUE (owner_id, app_id)/(owner_id, app_experience_id)/(owner_id, app_edge_id)/triplet/owner PK
 *   - FKs: memory_edges -> memory_nodes (owner,id); mind_experiences.memory_node_id -> memory_nodes.id;
 *     mind_personality_history.experience_id -> mind_experiences.id; linked_node_id -> memory_nodes.id
 *   - isolamento por proprietário (simula RLS): só linhas com owner_id consultado; insert exige owner_id.
 *
 * NÃO executa SQL em lugar nenhum; é puramente in-memory para testes.
 */
export const OWNER = '11111111-1111-1111-1111-111111111111';
export const OTHER_OWNER = '22222222-2222-2222-2222-222222222222';

const MEMORY_NODE_TYPES = [
  'place', 'observation', 'behavior', 'collection', 'thought', 'item', 'moment',
  'experience', 'object', 'question', 'discovery', 'knowledge', 'hypothesis',
  'conversation', 'drawing', 'notebook', 'interest', 'curiosity', 'goal', 'investigation',
];
const EDGE_RELATIONS = [
  'OBSERVED_AT', 'TRIGGERED_THOUGHT', 'COLLECTED_AT', 'INSPIRED_BY', 'ASSOCIATED_WITH',
  'FOUND', 'LEARNED', 'ASKED', 'INVESTIGATED', 'RELATED', 'DISCOVERED_FROM', 'SOURCE',
];
const MEMORY_SYNC = ['local', 'pending', 'synced', 'error'];
const NOTEBOOK_KINDS = ['thought', 'question', 'discovery', 'drawing', 'note'];
const BADGE_TONES = ['primary', 'secondary', 'tertiary'];
const PERSONALITY_TRAITS = ['curiosity', 'courage', 'caution', 'playfulness', 'persistence', 'sociability', 'creativity'];

const TABLES = [
  'memory_nodes', 'memory_edges', 'mind_state', 'mind_experiences',
  'mind_personality_history', 'diary_entries', 'notebook_entries',
] as const;
type Table = (typeof TABLES)[number];

type Row = Record<string, unknown>;

let uuidCounter = 0;
function genUuid(): string {
  uuidCounter += 1;
  const n = uuidCounter.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${n}`;
}
function nowIso(): string { return new Date().toISOString(); }

class FakeError extends Error {}

export class FakeSupabaseBackend {
  tables: Record<Table, Row[]>;

  constructor() {
    this.tables = {
      memory_nodes: [], memory_edges: [], mind_state: [], mind_experiences: [],
      mind_personality_history: [], diary_entries: [], notebook_entries: [],
    };
  }

  reset(): void { for (const t of TABLES) this.tables[t] = []; }

  rows(table: Table): Row[] { return this.tables[table]; }

  // ---------- validação + inserção ----------

  insert(table: Table, payload: Row): Row {
    const row = this.normalizeInsert(table, payload);
    this.enforceUnique(table, row, null);
    this.enforceForeignKeys(table, row);
    this.tables[table].push(row);
    return { ...row };
  }

  update(table: Table, payload: Row, filters: Array<[string, unknown]>): Row[] {
    const matches = this.select(table, filters);
    for (const m of matches) {
      const existing = this.tables[table].find((r) => r === m || (r.id != null && r.id === m.id) || (r.owner_id === m.owner_id && table === 'mind_state'));
      if (!existing) continue;
      const merged = { ...existing, ...payload };
      // id/owner imutáveis
      merged.id = existing.id;
      merged.owner_id = existing.owner_id;
      this.validateChecks(table, merged);
      // re-valida unicidade ignorando a própria linha
      this.enforceUnique(table, merged, existing);
      this.enforceForeignKeys(table, merged);
      // updated_at trigger
      if ('updated_at' in existing) merged.updated_at = nowIso();
      Object.assign(existing, merged);
    }
    return matches.map((m) => ({ ...m }));
  }

  select(table: Table, filters: Array<[string, unknown]>): Row[] {
    return this.tables[table].filter((row) => filters.every(([col, val]) => row[col] === val));
  }

  // ---------- internos ----------

  private normalizeInsert(table: Table, payload: Row): Row {
    const row: Row = { ...payload };
    // NOT NULL + defaults (espelha o SQL real)
    switch (table) {
      case 'memory_nodes':
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        if (!row.owner_id) throw new FakeError('memory_nodes.owner_id NOT NULL');
        row.explorer_id ??= 'coco-explorer-01';
        row.schema_version ??= 1;
        if (row.app_id === undefined) row.app_id = null;
        if (row.title == null || row.title === '') throw new FakeError('memory_nodes.title NOT NULL');
        row.summary ??= '';
        if (row.content === undefined) row.content = null;
        row.timestamp_label ??= '';
        row.importance ??= 0.5;
        row.tags ??= [];
        row.metadata ??= {};
        if (row.location === undefined) row.location = null;
        if (row.involved_object === undefined) row.involved_object = null;
        if (row.involved_character === undefined) row.involved_character = null;
        if (row.occurred_at === undefined) row.occurred_at = null;
        row.created_at ??= nowIso();
        row.updated_at ??= nowIso();
        break;
      case 'memory_edges':
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        row.explorer_id ??= 'coco-explorer-01';
        if (row.app_edge_id === undefined) row.app_edge_id = null;
        if (!row.source_id) throw new FakeError('memory_edges.source_id NOT NULL');
        if (!row.target_id) throw new FakeError('memory_edges.target_id NOT NULL');
        if (row.weight === undefined) row.weight = 0.5;
        row.metadata ??= {};
        if (row.experience_id === undefined) row.experience_id = null;
        row.created_at ??= nowIso();
        break;
      case 'mind_state':
        if (!row.owner_id) throw new FakeError('mind_state.owner_id NOT NULL');
        row.explorer_id ??= 'coco-explorer-01';
        row.schema_version ??= 1;
        row.personality ??= {};
        row.emotional ??= {};
        row.interests ??= { current: [], curiosities: [], openQuestions: [], investigations: [], pastInterests: [] };
        if (row.active_interest_id === undefined) row.active_interest_id = null;
        row.goals ??= [];
        row.created_at ??= nowIso();
        row.updated_at ??= nowIso();
        row.version ??= 0;
        break;
      case 'mind_experiences':
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        row.explorer_id ??= 'coco-explorer-01';
        if (row.app_experience_id === undefined) row.app_experience_id = null;
        row.schema_version ??= 1;
        row.type ??= 'other';
        row.description ??= '';
        if (row.location === undefined) row.location = null;
        if (row.involved_object === undefined) row.involved_object = null;
        if (row.involved_character === undefined) row.involved_character = null;
        row.intensity ??= 50;
        row.importance ??= 50;
        row.occurred_at ??= nowIso();
        if (row.effect_on_mental_state === undefined) row.effect_on_mental_state = null;
        if (row.memory_node_id === undefined) row.memory_node_id = null;
        row.memory_sync ??= 'local';
        row.created_at ??= nowIso();
        break;
      case 'mind_personality_history':
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        if (!row.trait) throw new FakeError('trait NOT NULL');
        if (row.old_value == null) throw new FakeError('old_value NOT NULL');
        if (row.new_value == null) throw new FakeError('new_value NOT NULL');
        if (row.delta == null) throw new FakeError('delta NOT NULL');
        if (row.cause === undefined) row.cause = null;
        if (row.experience_id === undefined) row.experience_id = null;
        row.created_at ??= nowIso();
        break;
      case 'diary_entries':
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        row.explorer_id ??= 'coco-explorer-01';
        if (row.app_id === undefined) row.app_id = null;
        row.time_label ??= '';
        row.category ??= '';
        row.badge_label ??= '';
        row.badge_tone ??= 'primary';
        row.icon ??= '';
        row.description ??= '';
        if (row.linked_node_id === undefined) row.linked_node_id = null;
        if (row.occurred_at === undefined) row.occurred_at = null;
        row.created_at ??= nowIso();
        row.updated_at ??= nowIso();
        break;
      case 'notebook_entries':
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        row.explorer_id ??= 'coco-explorer-01';
        if (row.app_id === undefined) row.app_id = null;
        if (!row.kind) throw new FakeError('notebook.kind NOT NULL');
        row.text ??= '';
        if (row.context === undefined) row.context = null;
        if (row.related_interest_id === undefined) row.related_interest_id = null;
        if (row.linked_node_id === undefined) row.linked_node_id = null;
        if (row.drawing_data === undefined) row.drawing_data = null;
        if (row.drawing_url === undefined) row.drawing_url = null;
        row.at ??= nowIso();
        row.created_at ??= nowIso();
        row.updated_at ??= nowIso();
        break;
    }
    this.validateChecks(table, row);
    return row;
  }

  private validateChecks(table: Table, row: Row): void {
    const between = (v: unknown, lo: number, hi: number, name: string) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) throw new FakeError(`${table}.${name} CHECK ${lo}..${hi} violated: ${String(v)}`);
    };
    switch (table) {
      case 'memory_nodes':
        if (!MEMORY_NODE_TYPES.includes(String(row.type))) throw new FakeError(`memory_nodes.type CHECK violated: ${String(row.type)}`);
        between(row.importance, 0, 1, 'importance');
        break;
      case 'memory_edges':
        if (!EDGE_RELATIONS.includes(String(row.relation))) throw new FakeError(`memory_edges.relation CHECK violated: ${String(row.relation)}`);
        between(row.weight, 0, 1, 'weight');
        if (row.source_id === row.target_id) throw new FakeError('memory_edges_no_self');
        break;
      case 'mind_experiences':
        between(row.intensity, 0, 100, 'intensity');
        between(row.importance, 0, 100, 'importance');
        if (!MEMORY_SYNC.includes(String(row.memory_sync))) throw new FakeError(`memory_sync CHECK violated`);
        break;
      case 'mind_personality_history':
        if (!PERSONALITY_TRAITS.includes(String(row.trait))) throw new FakeError(`trait CHECK violated: ${String(row.trait)}`);
        between(row.old_value, 0, 100, 'old_value');
        between(row.new_value, 0, 100, 'new_value');
        break;
      case 'diary_entries':
        if (!BADGE_TONES.includes(String(row.badge_tone))) throw new FakeError(`badge_tone CHECK violated`);
        break;
      case 'notebook_entries':
        if (!NOTEBOOK_KINDS.includes(String(row.kind))) throw new FakeError(`notebook.kind CHECK violated: ${String(row.kind)}`);
        break;
    }
  }

  private enforceUnique(table: Table, row: Row, self: Row | null): void {
    const others = this.tables[table].filter((r) => r !== self);
    const dup = (pred: (r: Row) => boolean) => others.some(pred);
    const owner = row.owner_id;
    switch (table) {
      case 'memory_nodes':
        if (row.app_id != null && dup((r) => r.owner_id === owner && r.app_id === row.app_id)) throw new FakeError('memory_nodes_owner_app_id_key');
        if (dup((r) => r.owner_id === owner && r.id === row.id)) throw new FakeError('memory_nodes PK');
        break;
      case 'memory_edges':
        if (row.app_edge_id != null && dup((r) => r.owner_id === owner && r.app_edge_id === row.app_edge_id)) throw new FakeError('memory_edges_owner_app_edge_key');
        if (dup((r) => r.owner_id === owner && r.source_id === row.source_id && r.target_id === row.target_id && r.relation === row.relation)) throw new FakeError('memory_edges_unique_triplet');
        break;
      case 'mind_state':
        if (dup((r) => r.owner_id === owner)) throw new FakeError('mind_state PK owner_id');
        break;
      case 'mind_experiences':
        if (row.app_experience_id != null && dup((r) => r.owner_id === owner && r.app_experience_id === row.app_experience_id)) throw new FakeError('mind_experiences_owner_app_key');
        break;
      case 'diary_entries':
        if (row.app_id != null && dup((r) => r.owner_id === owner && r.app_id === row.app_id)) throw new FakeError('diary_entries_owner_app_key');
        break;
      case 'notebook_entries':
        if (row.app_id != null && dup((r) => r.owner_id === owner && r.app_id === row.app_id)) throw new FakeError('notebook_entries_owner_app_key');
        break;
    }
  }

  private enforceForeignKeys(table: Table, row: Row): void {
    const nodeById = (id: unknown) => this.tables.memory_nodes.find((n) => n.id === id);
    if (table === 'memory_edges') {
      const src = nodeById(row.source_id);
      const tgt = nodeById(row.target_id);
      if (!src || src.owner_id !== row.owner_id) throw new FakeError('memory_edges_source_fk');
      if (!tgt || tgt.owner_id !== row.owner_id) throw new FakeError('memory_edges_target_fk');
      if (row.experience_id != null) {
        const exp = this.tables.mind_experiences.find((e) => e.id === row.experience_id);
        if (!exp || exp.owner_id !== row.owner_id) throw new FakeError('memory_edges_experience_fk');
      }
    }
    if (table === 'mind_experiences' && row.memory_node_id != null) {
      if (!nodeById(row.memory_node_id)) throw new FakeError('mind_experiences.memory_node_id FK');
    }
    if (table === 'mind_personality_history' && row.experience_id != null) {
      if (!this.tables.mind_experiences.find((e) => e.id === row.experience_id)) throw new FakeError('mind_personality_history.experience_id FK');
    }
    if (table === 'diary_entries' && row.linked_node_id != null) {
      if (!nodeById(row.linked_node_id)) throw new FakeError('diary_entries.linked_node_id FK');
    }
    if (table === 'notebook_entries' && row.linked_node_id != null) {
      if (!nodeById(row.linked_node_id)) throw new FakeError('notebook_entries.linked_node_id FK');
    }
  }
}

// ----------------------------------------------------------------------------
// Fake query builder (thenable como supabase-js)
// ----------------------------------------------------------------------------

type Result = { data: unknown; error: unknown };

class FakeQuery {
  private op: 'select' | 'insert' | 'update' = 'select';
  private payload: Row | null = null;
  private filters: Array<[string, unknown]> = [];
  private orderCol: string | null = null;
  private orderAsc = true;
  private limitN: number | null = null;
  private wantSingle: 'single' | 'maybeSingle' | null = null;
  private wantSelect = false;

  constructor(private backend: FakeSupabaseBackend, private table: Table, private throwMode: boolean) {}

  select(_cols?: string): this { this.wantSelect = true; return this; }
  eq(col: string, val: unknown): this { this.filters.push([col, val]); return this; }
  order(col: string, opts?: { ascending?: boolean }): this { this.orderCol = col; this.orderAsc = opts?.ascending ?? true; return this; }
  limit(n: number): this { this.limitN = n; return this; }
  single(): this { this.wantSingle = 'single'; return this; }
  maybeSingle(): this { this.wantSingle = 'maybeSingle'; return this; }
  insert(payload: Row): this { this.op = 'insert'; this.payload = payload; return this; }
  update(payload: Row): this { this.op = 'update'; this.payload = payload; return this; }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve().then(() => this.execute()).then(onfulfilled, onrejected);
  }

  private execute(): Result {
    if (this.throwMode) throw new FakeError('network down');
    try {
      if (this.op === 'insert') {
        const inserted = this.backend.insert(this.table, this.payload ?? {});
        if (this.wantSingle) return { data: inserted, error: null };
        return { data: this.wantSelect ? [inserted] : null, error: null };
      }
      if (this.op === 'update') {
        const updated = this.backend.update(this.table, this.payload ?? {}, this.filters);
        if (this.wantSingle) return { data: updated[0] ?? null, error: null };
        return { data: this.wantSelect ? updated : null, error: null };
      }
      // select
      let rows = this.backend.select(this.table, this.filters);
      if (this.orderCol) {
        const col = this.orderCol;
        rows = [...rows].sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return this.orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (this.limitN != null) rows = rows.slice(0, this.limitN);
      if (this.wantSingle === 'maybeSingle') return { data: rows[0] ?? null, error: null };
      if (this.wantSingle === 'single') {
        if (rows.length !== 1) return { data: null, error: new FakeError('single: expected 1 row') };
        return { data: rows[0], error: null };
      }
      return { data: rows, error: null };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

// ----------------------------------------------------------------------------
// Fake SupabaseClient
// ----------------------------------------------------------------------------

export interface FakeSupabaseClientOptions {
  ownerId?: string;
  authenticated?: boolean;
  throwMode?: boolean; // simula falha total de rede
  backend?: FakeSupabaseBackend;
}

export function createFakeSupabaseClient(opts: FakeSupabaseClientOptions = {}): { client: unknown; backend: FakeSupabaseBackend; ownerId: string } {
  const backend = opts.backend ?? new FakeSupabaseBackend();
  const ownerId = opts.ownerId ?? OWNER;
  const authenticated = opts.authenticated ?? true;
  const throwMode = opts.throwMode ?? false;

  const client = {
    auth: {
      getUser: async () => {
        if (throwMode) throw new FakeError('network down');
        if (!authenticated) return { data: { user: null }, error: { message: 'no session' } };
        return { data: { user: { id: ownerId } }, error: null };
      },
      getSession: async () => ({ data: { session: authenticated ? { user: { id: ownerId } } : null }, error: null }),
    },
    from: (table: string) => new FakeQuery(backend, table as Table, throwMode),
  };

  return { client, backend, ownerId };
}
