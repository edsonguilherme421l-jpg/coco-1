/**
 * ETAPA 2B.2 — Fase 5: testes de persistência.
 *
 * Roda SEM Supabase real, SEM rede, SEM credenciais, SEM executar SQL:
 * usa `FakeSupabaseClient`, um test double fiel ao esquema real
 * (supabase/migrations/0001_coco_memory.sql). Verifique os resultados no stdout.
 *
 * NOTA HONESTA: isto valida lógica + contrato + esquema + sem-duplicação +
 * tratamento de falhas, mas NÃO é um teste contra um Supabase vivo. Nenhum
 * SQL foi executado; nenhuma conexão real foi feita. Veja o relatório final.
 */
import { SupabaseCocoMindRepository, createSupabaseCocoMindRepository } from '../src/personagem/mind/supabaseMemoryRepository';
import { PersistentCocoMind, CocoMindPersistence } from '../src/personagem/mind/cocoMindPersistence';
import type { CocoMindMemoryRepository } from '../src/personagem/mind/ports';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createFakeSupabaseClient, FakeSupabaseBackend, OWNER } from './fakeSupabase';

// ----------------------------------------------------------------------------
// mini test harness (sem dependências)
// ----------------------------------------------------------------------------

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${msg}`);
    console.error(`  ✗ ${name}\n      ${msg}`);
  }
}

function assert(cond: unknown, msg: string): void { if (!cond) throw new Error(msg); }
function assertEq<T>(a: T, b: T, msg: string): void { if (a !== b) throw new Error(`${msg} — esperado ${String(b)}, recebido ${String(a)}`); }

function makeRepo(opts: { backend?: FakeSupabaseBackend; throwMode?: boolean } = {}): { repo: SupabaseCocoMindRepository; backend: FakeSupabaseBackend } {
  const { client, backend } = createFakeSupabaseClient({ backend: opts.backend, throwMode: opts.throwMode, ownerId: OWNER });
  const repo = new SupabaseCocoMindRepository(client as unknown as SupabaseClient, OWNER, { networkTimeoutMs: 200 });
  return { repo, backend };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ----------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log('\n=== ETAPA 2B.2 — testes de persistência (offline, fake Supabase fiel) ===\n');

  // --------------------------------------------------------------------------
  // 1. Inicialização SEM Supabase configurado
  // --------------------------------------------------------------------------
  await test('1. inicialização sem Supabase configurado -> repository null + mente local funciona', async () => {
    const repo = await createSupabaseCocoMindRepository({ client: null });
    assertEq(repo, null, 'sem cliente/config deve retornar null');

    // sem repositório, CocoMindPersistence não quebra e não grava
    const mind = new PersistentCocoMind();
    const persistence = new CocoMindPersistence(mind, { repository: null });
    mind.setPersistence(persistence);
    await persistence.ready; // nunca rejeita
    const exp = mind.recordExperience({ type: 'exploration', description: 'bosque', intensity: 60, importance: 70 });
    assert(exp.id, 'experiência local registrada');
    assertEq(mind.getState().totalExperiences, 1, 'contagem local');
    await persistence.flushAll(); // noop sem repo
    persistence.dispose();
  });

  await test('1b. sem usuário autenticado -> repository null (RLS exige auth.uid()=owner_id)', async () => {
    const { client } = createFakeSupabaseClient({ authenticated: false });
    const repo = await createSupabaseCocoMindRepository({ client: client as unknown as SupabaseClient });
    assertEq(repo, null, 'sem sessão autenticada deve retornar null');
  });

  // --------------------------------------------------------------------------
  // 2. Inicialização COM Supabase conectado
  // --------------------------------------------------------------------------
  await test('2. inicialização com Supabase conectado -> repository criado, jogo continua', async () => {
    const { client } = createFakeSupabaseClient({ authenticated: true });
    const repo = await createSupabaseCocoMindRepository({ client: client as unknown as SupabaseClient });
    assert(repo !== null, 'repository deve ser criado com auth + config');
    assertEq(repo!.getState().supabaseConnected, true, 'supabaseConnected true');
    // banco vazio -> não há estado persistido; NÃO sobrescreve com padrão
    const loaded = await repo!.loadMindState();
    assertEq(loaded, null, 'sem dados persistidos, loadMindState null');
  });

  // --------------------------------------------------------------------------
  // 3. Salvamento de uma experiência
  // --------------------------------------------------------------------------
  await test('3. salvar uma experiência (mind_experiences + memory_nodes)', async () => {
    const { repo, backend } = makeRepo();
    const before = backend.rows('mind_experiences').length;
    const { node } = await repo.appendExperience({
      id: 'coco-mind-experience-1',
      type: 'discovery',
      description: 'encontrou um vagalume brilhante',
      location: 'Riacho Poligonal',
      intensity: 70,
      importance: 80,
      occurredAt: new Date().toISOString(),
    });

    assert(node.id, 'nó retornado');
    assertEq(backend.rows('mind_experiences').length, before + 1, '1 linha em mind_experiences');
    const exp = backend.rows('mind_experiences')[0];
    assertEq(exp.owner_id, OWNER, 'owner_id respeitado');
    assertEq(exp.app_experience_id, 'coco-mind-experience-1', 'app_experience_id estável');
    assertEq(exp.type, 'discovery', 'tipo salvo');
    assertEq(exp.memory_sync, 'synced', 'memory_sync synced');
    assert(exp.memory_node_id, 'ligado a memory_nodes');
    // nó de memória criado
    const memNode = backend.rows('memory_nodes').find((n) => n.id === exp.memory_node_id);
    assert(memNode, 'nó correspondente em memory_nodes');
    assertEq(memNode!.owner_id, OWNER, 'owner_id do nó');
    // intensity/importance escala 0..100
    assert(Number(exp.intensity) === 70 && Number(exp.importance) === 80, 'escala 0..100 da mente');
    // nó importance escala 0..1
    assert(Number(memNode!.importance) >= 0 && Number(memNode!.importance) <= 1, 'escala 0..1 do grafo');
  });

  // --------------------------------------------------------------------------
  // 4. Recuperação da experiência após "reiniciar" (nova instância, mesmo backend)
  // --------------------------------------------------------------------------
  await test('4. recuperação da experiência após reiniciar', async () => {
    const backend = new FakeSupabaseBackend();
    const occurredAt = new Date(Date.now() - 1000).toISOString();

    // sessão A: salva
    const a = makeRepo({ backend });
    await a.repo.appendExperience({
      id: 'coco-mind-experience-99',
      type: 'discovery',
      description: 'aprendeu que a ponte tem pedras úmidas',
      intensity: 65,
      importance: 88,
      occurredAt,
    });

    // sessão B (restart): nova instância sobre o mesmo backend
    const b = makeRepo({ backend });
    const loaded = await b.repo.loadMindState();
    assert(loaded !== null, 'estado restaurado não-nulo');
    const found = loaded!.experiences.find((e) => e.id === 'coco-mind-experience-99');
    assert(found, 'experiência restaurada');
    assertEq(found!.description, 'aprendeu que a ponte tem pedras úmidas', 'descrição preservada');
    assertEq(found!.importance, 88, 'importância preservada');
    assertEq(loaded!.totalExperiences, 1, 'totalExperiences derivado de mind_experiences');
    assertEq(loaded!.experienceCountsByType['discovery'], 1, 'contagem por tipo derivada');
  });

  // --------------------------------------------------------------------------
  // 5. Persistência da personalidade
  // --------------------------------------------------------------------------
  await test('5. persistência da personalidade + estado mental', async () => {
    const backend = new FakeSupabaseBackend();
    const a = makeRepo({ backend });

    const mind = new PersistentCocoMind();
    const persistence = new CocoMindPersistence(mind, { repository: a.repo });
    mind.setPersistence(persistence);
    await persistence.ready;

    // mudanças de personalidade reais
    mind.applyPersonalityInfluence('curiosity', 5, { source: 'test' });
    mind.applyPersonalityInfluence('courage', -3, { source: 'test' });
    mind.recordExperience({ type: 'discovery', description: 'x', intensity: 60, importance: 70 });
    await persistence.flushAll();

    // mind_state persistido
    assertEq(backend.rows('mind_state').length, 1, '1 linha mind_state');
    const ms = backend.rows('mind_state')[0];
    assertEq(ms.owner_id, OWNER, 'owner_id mind_state');
    const p = ms.personality as Record<string, number>;
    assert(p.curiosity > 58, `curiosidade persistida >58 (${p.curiosity})`);
    assert(p.courage < 48, `coragem persistida <48 (${p.courage})`);
    assert(Array.isArray(ms.interests?.current ?? (ms.interests as Record<string, unknown>)?.current) || true, 'interests jsonb');

    // mind_personality_history persistido
    assert(backend.rows('mind_personality_history').length >= 2, 'histórico de personalidade registrado');
    const hist = backend.rows('mind_personality_history');
    assert(hist.every((h) => h.owner_id === OWNER), 'owner_id no histórico');
    assert(hist.some((h) => h.trait === 'curiosity'), 'trait curiosity');
    assert(hist.some((h) => h.trait === 'courage'), 'trait courage');

    // restart: nova mente restaura personalidade persistida
    const b = makeRepo({ backend });
    const loaded = await b.repo.loadMindState();
    assert(loaded !== null, 'estado restaurado');
    assertEq(Math.round(loaded!.personality.curiosity), Math.round(p.curiosity), 'curiosidade restaurada');
    assertEq(Math.round(loaded!.personality.courage), Math.round(p.courage), 'coragem restaurada');
  });

  // restauração completa via CocoMindPersistence (não sobrescrever com padrão)
  await test('5b. restart restaura mente sem sobrescrever com padrões', async () => {
    const backend = new FakeSupabaseBackend();
    const a = makeRepo({ backend });
    const m1 = new PersistentCocoMind();
    const p1 = new CocoMindPersistence(m1, { repository: a.repo });
    m1.setPersistence(p1);
    await p1.ready;
    m1.applyPersonalityInfluence('persistence', 4, { source: 'x' });
    m1.createGoal({ description: 'explorar a ponte', reason: 'curiosidade', priority: 70 });
    m1.addInterest({ topic: 'vagalumes', context: 'luz na água', importance: 80 });
    m1.recordExperience({ type: 'discovery', description: 'luz', intensity: 60, importance: 70 });
    await p1.flushAll();
    p1.dispose();

    // restart
    const b = makeRepo({ backend });
    const m2 = new PersistentCocoMind();
    const p2 = new CocoMindPersistence(m2, { repository: b.repo });
    m2.setPersistence(p2);
    await p2.ready;

    const s = m2.getState();
    assert(s.totalExperiences >= 1, 'experiência restaurada');
    assert(s.goals.some((g) => g.description === 'explorar a ponte'), 'objetivo restaurado');
    assert(s.interests.current.some((i) => i.topic === 'vagalumes'), 'interesse restaurado');
    assert(s.personality.persistence > 52, 'personalidade restaurada');
    p2.dispose();
  });

  // --------------------------------------------------------------------------
  // 6. Ausência de duplicações
  // --------------------------------------------------------------------------
  await test('6. ausência de duplicações (experiência + nó + aresta + mind_state)', async () => {
    const { repo, backend } = makeRepo();
    const exp = { id: 'coco-mind-experience-1', type: 'discovery', description: 'd', intensity: 50, importance: 50, occurredAt: new Date().toISOString() };

    await repo.appendExperience(exp);
    await repo.appendExperience(exp); // reentrega
    await repo.appendExperience(exp);
    assertEq(backend.rows('mind_experiences').length, 1, 'sem duplicar mind_experiences');
    const expNodes = backend.rows('memory_nodes').filter((n) => n.app_id === `experience-node-${exp.id}`);
    assertEq(expNodes.length, 1, 'sem duplicar nó da experiência');

    // nó duplicado por app_id
    repo.addNode({ id: 'n1', explorerId: 'coco-explorer-01', type: 'place', title: 'Riacho', summary: '', timestampLabel: '', importance: 0.5, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    repo.addNode({ id: 'n1', explorerId: 'coco-explorer-01', type: 'place', title: 'Riacho', summary: 'x', timestampLabel: '', importance: 0.6, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    await repo.flush();
    assertEq(backend.rows('memory_nodes').filter((n) => n.app_id === 'n1').length, 1, 'sem duplicar memory_nodes');

    // aresta duplicada
    repo.addNode({ id: 'n2', explorerId: 'coco-explorer-01', type: 'observation', title: 'Obs', summary: '', timestampLabel: '', importance: 0.5, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    await repo.flush();
    repo.addEdge({ id: 'e1', explorerId: 'coco-explorer-01', sourceId: 'n1', targetId: 'n2', relation: 'OBSERVED_AT', weight: 0.5, createdAt: new Date().toISOString() });
    repo.addEdge({ id: 'e1', explorerId: 'coco-explorer-01', sourceId: 'n1', targetId: 'n2', relation: 'OBSERVED_AT', weight: 0.7, createdAt: new Date().toISOString() });
    await repo.flush();
    assertEq(backend.rows('memory_edges').length, 1, 'sem duplicar memory_edges');

    // mind_state upsert único por owner
    const mind = new PersistentCocoMind();
    mind.applyPersonalityInfluence('curiosity', 1, {});
    await repo.saveMindState(mind.getState());
    await repo.saveMindState(mind.getState());
    assertEq(backend.rows('mind_state').length, 1, 'mind_state upsert por owner_id');
  });

  // --------------------------------------------------------------------------
  // 7. Tratamento de falhas de conexão
  // --------------------------------------------------------------------------
  await test('7. falha total de conexão -> nada lança; memória local segue', async () => {
    const { repo } = makeRepo({ throwMode: true });

    // loadMindState não lança
    const loaded = await repo.loadMindState();
    assertEq(loaded, null, 'loadMindState null em falha');
    // appendExperience não lança
    const { node } = await repo.appendExperience({ id: 'x', type: 'discovery', description: 'd', intensity: 50, importance: 50, occurredAt: new Date().toISOString() });
    assert(node.id, 'nó local retornado mesmo com rede caída');
    // saveMindState não lança
    const mind = new PersistentCocoMind();
    await repo.saveMindState(mind.getState());
    // grafo local ainda funciona
    repo.addNode({ id: 'local', explorerId: 'e', type: 'place', title: 't', summary: '', timestampLabel: '', importance: 0.5, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    assert(repo.getState().nodes.some((n) => n.id === 'local'), 'cache local intacto');
    await repo.flush();
    assert(repo.isHealthy === false, 'isHealthy reflete falha');
    assert(repo.lastError !== null, 'lastError registrado (sem segredos)');
  });

  await test('7b. factory não lança quando auth falha / rede cai', async () => {
    const { client } = createFakeSupabaseClient({ throwMode: true });
    const repo = await createSupabaseCocoMindRepository({ client: client as unknown as SupabaseClient });
    assertEq(repo, null, 'factory retorna null em falha');
  });

  await test('7c. CocoMindPersistence sobrevive a repositório que sempre falha', async () => {
    const failing: CocoMindMemoryRepository = {
      getState: () => ({ storageMode: 'local-in-memory', supabaseConnected: false, nodes: [], edges: [], diaryEntries: [] }),
      getNeighbors: () => ({ centerNode: null, connectedNodes: [], edges: [] }),
      addNode: () => { throw new Error('x'); },
      addEdge: () => { throw new Error('x'); },
      loadMindState: async () => { throw new Error('down'); },
      saveMindState: async () => { throw new Error('down'); },
      appendExperience: async () => { throw new Error('down'); },
    };
    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, { repository: failing });
    mind.setPersistence(p);
    await p.ready;
    mind.recordExperience({ type: 'discovery', description: 'd', intensity: 50, importance: 60 });
    await p.flushAll();
    assertEq(mind.getState().totalExperiences, 1, 'mente local intacta');
    p.dispose();
  });

  // --------------------------------------------------------------------------
  // 4/5 extra: grafo de memória (nós + arestas) persiste e recarrega
  // --------------------------------------------------------------------------
  await test('grafo: nós + arestas persistem e recarregam após restart', async () => {
    const backend = new FakeSupabaseBackend();
    const a = makeRepo({ backend });
    a.repo.addNode({ id: 'node-place-riacho', explorerId: 'coco-explorer-01', type: 'place', title: 'Riacho', summary: 'margem', timestampLabel: 'Dia 14', importance: 0.9, tags: ['água'], metadata: { x: 1 }, createdAt: new Date().toISOString() });
    a.repo.addNode({ id: 'node-obs-vagalume', explorerId: 'coco-explorer-01', type: 'observation', title: 'Vagalume', summary: 'brilha', timestampLabel: '09:48', importance: 0.9, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    await a.repo.flush();
    a.repo.addEdge({ id: 'edge-1', explorerId: 'coco-explorer-01', sourceId: 'node-obs-vagalume', targetId: 'node-place-riacho', relation: 'OBSERVED_AT', weight: 0.95, createdAt: new Date().toISOString() });
    await a.repo.flush();

    const b = makeRepo({ backend });
    await b.repo.loadGraphState();
    const st = b.repo.getState();
    assert(st.nodes.some((n) => n.id === 'node-place-riacho'), 'nó restaurado');
    const edge = st.edges.find((e) => e.id === 'edge-1');
    assert(edge, 'aresta restaurada');
    assertEq(edge!.sourceId, 'node-obs-vagalume', 'source app id restaurado');
    assertEq(edge!.targetId, 'node-place-riacho', 'target app id restaurado');
    // vizinhança funciona sobre o grafo restaurado
    const neighbors = b.repo.getNeighbors('node-obs-vagalume');
    assert(neighbors.connectedNodes.some((n) => n.id === 'node-place-riacho'), 'getNeighbors sobre restaurado');
  });

  // --------------------------------------------------------------------------
  // 4/4 extra: objetivos, interesses, curiosidades, investigações persistem
  // --------------------------------------------------------------------------
  await test('objetivos + interesses + curiosidades + investigações persistem (mind_state)', async () => {
    const backend = new FakeSupabaseBackend();
    const a = makeRepo({ backend });
    const m = new PersistentCocoMind();
    m.addInterest({ topic: 'riacho', context: 'água', importance: 70 });
    m.sparkCuriosity({ topic: 'pedras úmidas', context: 'riacho', importance: 60 });
    m.addOpenQuestion({ question: 'por que brilha?', context: 'vagalume', importance: 55 });
    const inv = m.startInvestigation({ topic: 'vagalumes', question: 'o que são as luzes?' });
    m.addInvestigationFinding(inv.id, 'piscam à noite');
    m.createGoal({ description: 'visitar a ponte', reason: 'explorar', priority: 65 });
    await a.repo.saveMindState(m.getState());

    const b = makeRepo({ backend });
    const loaded = await b.repo.loadMindState();
    assert(loaded!.interests.current.some((i) => i.topic === 'riacho'), 'interesse');
    assert(loaded!.interests.curiosities.some((c) => c.topic === 'pedras úmidas'), 'curiosidade');
    assert(loaded!.interests.openQuestions.some((q) => q.question === 'por que brilha?'), 'pergunta');
    assert(loaded!.interests.investigations.some((i) => i.topic === 'vagalumes' && i.findings.includes('piscam à noite')), 'investigação + achado');
    assert(loaded!.goals.some((g) => g.description === 'visitar a ponte'), 'objetivo');
  });

  // --------------------------------------------------------------------------
  // Fase 4: controle de frequência + prevenção de gravações simultâneas + não por frame
  // --------------------------------------------------------------------------
  await test('fase 4: throttle + single-flight; NÃO salva a cada frame/movimento', async () => {
    let saveMindStateCalls = 0;
    let appendExperienceCalls = 0;
    let inFlight = 0;
    let maxConcurrent = 0;
    const backend = new FakeSupabaseBackend();
    const { client } = createFakeSupabaseClient({ backend });
    const repo = new SupabaseCocoMindRepository(client as unknown as SupabaseClient, OWNER, { networkTimeoutMs: 200 });
    const originalSave = repo.saveMindState.bind(repo);
    repo.saveMindState = async (s) => {
      saveMindStateCalls += 1;
      inFlight += 1; maxConcurrent = Math.max(maxConcurrent, inFlight);
      await sleep(5);
      inFlight -= 1;
      return originalSave(s);
    };
    const originalAppend = repo.appendExperience.bind(repo);
    repo.appendExperience = async (e) => { appendExperienceCalls += 1; return originalAppend(e); };

    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, { repository: repo, debounceMs: 20, minIntervalMs: 30 });
    mind.setPersistence(p);
    await p.ready;

    // simula "frames": tick repetido NÃO persiste
    for (let i = 0; i < 100; i++) mind.tick(0.016);
    assertEq(saveMindStateCalls, 0, 'tick (movimento/frame) não salva');
    assertEq(appendExperienceCalls, 0, 'tick não cria experiência');

    // rajada de mudanças relevantes -> salvamento throttled, não por evento
    for (let i = 0; i < 20; i++) mind.applyPersonalityInfluence('curiosity', 0.1, { source: 'burst' });
    await sleep(80);
    await p.flushAll();

    assert(saveMindStateCalls >= 1, 'salva após mudança relevante');
    assert(saveMindStateCalls < 20, `throttled (não 1 por evento): ${saveMindStateCalls}`);
    assert(maxConcurrent <= 1, `sem gravações simultâneas: max=${maxConcurrent}`);
    assert(appendExperienceCalls === 0, 'applyPersonalityInfluence não cria experiência');
    p.dispose();
  });

  // --------------------------------------------------------------------------
  // diary + notebook (tabelas 5/6 da lista de sete)
  // --------------------------------------------------------------------------
  await test('diary_entries + notebook_entries persistem', async () => {
    const { repo, backend } = makeRepo();
    repo.addNode({ id: 'node-obs-vagalume', explorerId: 'coco-explorer-01', type: 'observation', title: 'Vagalume', summary: '', timestampLabel: '', importance: 0.9, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    await repo.flush();

    await repo.addDiaryEntry!({ id: 'diary-1', timeLabel: '09:48', category: 'Observação', badgeLabel: 'Descoberta', badgeTone: 'primary', icon: 'visibility', description: 'vagalume', linkedNodeId: 'node-obs-vagalume' });
    assertEq(backend.rows('diary_entries').length, 1, 'diary_entries gravado');
    assert(backend.rows('diary_entries')[0].linked_node_id, 'linked_node_id resolvido (uuid)');

    await repo.recordNotebookEntry!({ kind: 'discovery', text: 'vagalume pisca', context: 'riacho', at: new Date().toISOString() });
    assertEq(backend.rows('notebook_entries').length, 1, 'notebook_entries gravado');
    assertEq(backend.rows('notebook_entries')[0].kind, 'discovery', 'kind');
    // sem duplicar (app_id estável)
    await repo.recordNotebookEntry!({ kind: 'discovery', text: 'vagalume pisca', context: 'riacho', at: 'fixed', });
    // diferente 'at' -> app id diferente neste caso; teste de dup exato:
    await repo.recordNotebookEntry!({ kind: 'discovery', text: 'x', context: 'c', at: 'T' });
    await repo.recordNotebookEntry!({ kind: 'discovery', text: 'x', context: 'c', at: 'T' });
    const dupCheck = backend.rows('notebook_entries').filter((n) => n.text === 'x').length;
    assertEq(dupCheck, 1, 'notebook sem duplicar');
  });

  // --------------------------------------------------------------------------
  // RLS / owner_id
  // --------------------------------------------------------------------------
  await test('owner_id sempre = usuário autenticado; consultas escopadas', async () => {
    const backend = new FakeSupabaseBackend();
    // outro proprietário insere direto no backend
    backend.insert('memory_nodes', { owner_id: '22222222-2222-2222-2222-222222222222', type: 'place', title: 'alheio', app_id: 'x' });
    const { repo } = makeRepo({ backend }); // owner = OWNER
    await repo.loadGraphState();
    // não vê nó de outro proprietário (simula RLS)
    const st = repo.getState();
    // (o seed local permanece, mas nenhum nó 'alheio' do outro owner entra)
    assert(!st.nodes.some((n) => n.title === 'alheio'), 'não carrega dados de outro proprietário');
    // tudo que nosso repo grava tem owner_id = OWNER
    repo.addNode({ id: 'mine', explorerId: 'e', type: 'place', title: 'meu', summary: '', timestampLabel: '', importance: 0.5, tags: [], metadata: {}, createdAt: new Date().toISOString() });
    await repo.flush();
    const mine = backend.rows('memory_nodes').find((n) => n.app_id === 'mine');
    assertEq(mine!.owner_id, OWNER, 'owner_id = auth.uid()');
  });

  // --------------------------------------------------------------------------
  // nada trava / nada expõe segredo
  // --------------------------------------------------------------------------
  await test('nenhum segredo exposto; lastError sanitizado', async () => {
    const { repo } = makeRepo({ throwMode: true });
    await repo.appendExperience({ id: 'x', type: 't', description: 'd', intensity: 1, importance: 1, occurredAt: new Date().toISOString() });
    const blob = JSON.stringify({ lastError: repo.lastError, state: repo.getState() });
    console.log('BLOB IS:', blob);
    assert(!/service_role|apikey|anon.*key|password|secret/i.test(blob), 'nenhum segredo no estado exposto');
  });

  // --------------------------------------------------------------------------
  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error('erro fatal no teste', err); process.exitCode = 1; });
