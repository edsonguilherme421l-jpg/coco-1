/**
 * ETAPA 2B.2 — teste com a biblioteca REAL @supabase/supabase-js.
 *
 * Sem Supabase vivo: levanta um mock HTTP local (127.0.0.1) que emula o mínimo de
 * GoTrue + PostgREST, e aponta `createClient` (REAL) para ele. Verifica que o
 * adaptador gera chamadas corretas (tabelas/colunas reais, owner_id, sem inventar,
 * sem service_role) e parseia respostas + faz round-trip. NÃO executa SQL.
 */
import http from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { SupabaseCocoMindRepository, createSupabaseCocoMindRepository } from '../src/personagem/mind/supabaseMemoryRepository';

const OWNER = '11111111-1111-1111-1111-111111111111';
const ANON_KEY = 'public-anon-key-test'; // NÃO é service_role

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** JWT estruturalmente válido (assinatura não verificada pelo mock). */
const FAKE_JWT = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: OWNER, aud: 'authenticated', role: 'authenticated', exp: 9999999999 })}.sig`;

const TABLES = ['memory_nodes','memory_edges','mind_state','mind_experiences','mind_personality_history','diary_entries','notebook_entries'];
const store: Record<string, Array<Record<string, unknown>>> = {};
for (const t of TABLES) store[t] = [];
let uuidN = 0;
const genUuid = () => `00000000-0000-4000-8000-${(++uuidN).toString(16).padStart(12, '0')}`;

interface Captured { method: string; url: string; body: unknown; apikey?: string; auth?: string; }
const captured: Captured[] = [];

// colunas reais (espelha 0001_coco_memory.sql) para verificar "não inventa coluna"
const COLUMNS: Record<string, string[]> = {
  memory_nodes: ['id','owner_id','explorer_id','app_id','schema_version','type','title','summary','content','timestamp_label','importance','tags','metadata','location','involved_object','involved_character','occurred_at','created_at','updated_at'],
  memory_edges: ['id','owner_id','explorer_id','app_edge_id','source_id','target_id','relation','weight','metadata','experience_id','created_at'],
  mind_state: ['owner_id','explorer_id','schema_version','personality','emotional','interests','active_interest_id','goals','created_at','updated_at','version'],
  mind_experiences: ['id','owner_id','explorer_id','app_experience_id','schema_version','type','description','location','involved_object','involved_character','intensity','importance','occurred_at','effect_on_mental_state','memory_node_id','memory_sync','created_at'],
  mind_personality_history: ['id','owner_id','trait','old_value','new_value','delta','cause','experience_id','created_at'],
  diary_entries: ['id','owner_id','explorer_id','app_id','time_label','category','badge_label','badge_tone','icon','description','linked_node_id','occurred_at','created_at','updated_at'],
  notebook_entries: ['id','owner_id','explorer_id','app_id','kind','text','context','related_interest_id','linked_node_id','drawing_data','drawing_url','at','created_at','updated_at'],
};

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => resolve(d)); });
}

async function main(): Promise<void> {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const bodyStr = await readBody(req);
    const body = bodyStr ? JSON.parse(bodyStr) : null;
    const apikey = req.headers['apikey'] as string | undefined;
    const auth = req.headers['authorization'] as string | undefined;
    captured.push({ method: req.method ?? '', url: req.url ?? '', body, apikey, auth });

    // GoTrue
    if (url.pathname === '/auth/v1/user') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: OWNER, aud: 'authenticated', role: 'authenticated' }));
      return;
    }
    if (url.pathname === '/auth/v1/health') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); return; }

    // PostgREST
    const m = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (!m) { res.writeHead(404); res.end('{}'); return; }
    const table = m[1];
    const cols = COLUMNS[table] ?? [];
    const wantObject = (req.headers['accept'] ?? '').toString().includes('vnd.pgrst.object+json');

    // filtros eq
    const filters: Array<[string, string]> = [];
    url.searchParams.forEach((val, key) => {
      if (key === 'select' || key === 'order' || key === 'limit') return;
      const mm = /^eq\.(.*)$/.exec(val);
      if (mm) filters.push([key, mm[1]]);
    });

    if (req.method === 'POST') {
      const rows = Array.isArray(body) ? body : [body];
      const inserted = rows.map((r: Record<string, unknown>) => {
        const row: Record<string, unknown> = { ...r };
        // verifica colunas reais
        for (const k of Object.keys(row)) {
          if (!cols.includes(k)) throw new Error(`coluna inventada ${table}.${k}`);
        }
        row.id ??= genUuid();
        row.owner_id ??= OWNER;
        store[table].push(row);
        return row;
      });
      const out = wantObject ? inserted[0] : inserted;
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
      return;
    }

    if (req.method === 'PATCH') {
      const matches = store[table].filter((row) => filters.every(([c, v]) => String(row[c]) === v));
      for (const row of matches) Object.assign(row, body);
      const out = wantObject ? (matches[0] ?? null) : matches;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
      return;
    }

    // GET
    let rows = store[table].filter((row) => filters.every(([c, v]) => String(row[c]) === v));
    const limit = url.searchParams.get('limit');
    if (limit) rows = rows.slice(0, Number(limit));
    if (wantObject) {
      if (rows.length === 0) { res.writeHead(406, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'no rows' })); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(rows[0])); return;
    }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(rows));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const url = `http://127.0.0.1:${port}`;

  let passed = 0; let failed = 0;
  const ok = (c: unknown, msg: string) => { if (c) { passed++; console.log('  ✓ ' + msg); } else { failed++; console.error('  ✗ ' + msg); } };

  console.log('\n=== teste com @supabase/supabase-js REAL + mock HTTP local ===\n');

  // cliente REAL
  const client = createClient(url, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  // estabelece sessão autenticada (mock GoTrue valida) -> auth.uid() disponível
  await client.auth.setSession({ access_token: FAKE_JWT, refresh_token: 'fake-refresh' });

  // factory: auth + config
  const repo = await createSupabaseCocoMindRepository({ client, networkTimeoutMs: 1000, loadGraph: true });
  ok(repo !== null, 'createSupabaseCocoMindRepository com auth real -> repo');

  // salva experiência
  const repoTyped = repo!;
  const occurredAt = new Date().toISOString();
  await repoTyped.appendExperience({ id: 'coco-mind-experience-1', type: 'discovery', description: 'vagalume real', intensity: 60, importance: 70, occurredAt });

  const expInserts = captured.filter((c) => c.method === 'POST' && c.url.startsWith('/rest/v1/mind_experiences'));
  ok(expInserts.length >= 1, 'POST mind_experiences real');
  const expBody = expInserts[0]?.body as Record<string, unknown>;
  ok(expBody && expBody.owner_id === OWNER, 'owner_id = auth.uid()');
  ok(expBody && !('service_role' in expBody) && !('apikey' in expBody), 'nenhum segredo no body');
  ok(expInserts.every((c) => (c.apikey ?? '') !== 'service_role' && !(c.apikey ?? '').includes('service')), 'apikey pública anon; nunca service_role');

  // verifica tabelas reais usadas
  const tablesUsed = new Set(captured.map((c) => { const m = /^\/rest\/v1\/([a-z_]+)/.exec(c.url); return m?.[1]; }).filter(Boolean));
  ok(tablesUsed.has('memory_nodes') && tablesUsed.has('mind_experiences'), 'usa memory_nodes + mind_experiences');

  // mind_state salva
  const repoAny = repoTyped as unknown as SupabaseCocoMindRepository;
  // constrói estado mínimo válido via nova mente
  const { PersistentCocoMind } = await import('../src/personagem/mind/cocoMindPersistence');
  const mind = new PersistentCocoMind();
  mind.applyPersonalityInfluence('curiosity', 4, { source: 'test' });
  await repoAny.saveMindState(mind.getState());
  const msWrites = captured.filter((c) => (c.method === 'POST' || c.method === 'PATCH') && c.url.startsWith('/rest/v1/mind_state'));
  ok(msWrites.length >= 1, 'mind_state gravado');

  // round-trip: nova instância sobre mesmo servidor
  const client2 = createClient(url, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  await client2.auth.setSession({ access_token: FAKE_JWT, refresh_token: 'fake-refresh' });
  const repo2 = await createSupabaseCocoMindRepository({ client: client2, networkTimeoutMs: 1000 });
  const loaded = await repo2!.loadMindState();
  ok(loaded !== null, 'loadMindState após restart');
  ok(loaded!.experiences.some((e) => e.id === 'coco-mind-experience-1'), 'experiência recuperada após restart');
  ok(Math.round(loaded!.personality.curiosity) >= 58, 'personalidade recuperada');

  // sem service_role em nenhum request
  ok(captured.every((c) => (c.apikey ?? '') !== 'service_role'), 'nenhum request com service_role');

  server.close();
  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => { console.error('erro fatal', err); process.exitCode = 1; });
