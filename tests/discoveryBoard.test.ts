/**
 * Testes da ETAPA 2 — Quadro de Descobertas como primeiro objeto funcional do mundo 3D
 * integrado à mente (CocoMind), caderno de pesquisas, autonomia, cognição,
 * gate de importância e persistência (localStorage + FakeSupabase).
 */
import { INITIAL_WORLD_BIOME } from '../src/mundo/worldData';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import { INITIAL_MEMORY_EDGES, INITIAL_MEMORY_NODES } from '../src/memoria/memorySeed';
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import {
  CocoCognitiveEngine,
  evaluateDiscoveryBoardNeed,
  type CocoCentralIntelligencePort,
} from '../src/personagem/cognitive';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import {
  loadLocalRuntime,
  saveLocalRuntime,
} from '../src/memoria/localBrowserPersistence';
import { CocoMindPersistence, PersistentCocoMind } from '../src/personagem/mind/cocoMindPersistence';
import { SupabaseCocoMindRepository } from '../src/personagem/mind/supabaseMemoryRepository';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createFakeSupabaseClient, OWNER } from './fakeSupabase';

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

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

function assertEq<T>(a: T, b: T, msg: string): void {
  if (a !== b) {
    throw new Error(`${msg} — esperado ${String(b)}, recebido ${String(a)}`);
  }
}

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

async function main(): Promise<void> {
  console.log('\n=== ETAPA 2 — Quadro de Descobertas (Objeto 3D + Mente + Autonomia + Persistência) ===\n');

  await test('1. Quadro de Descobertas existe no mundo com posição física e POI preservando navegação existente', () => {
    const navMap = new WorldNavigationMap();
    const poi = INITIAL_WORLD_BIOME.pointsOfInterest.find((p) => p.id === 'poi-quadro');
    const navTarget = navMap.interestTargets.find((t) => t.id === 'quadro-de-campo');
    assert(poi !== undefined, 'POI poi-quadro deve existir em INITIAL_WORLD_BIOME');
    assert(navTarget !== undefined, 'Alvo quadro-de-campo deve existir em WorldNavigationMap');
    assertEq(poi!.label, 'Quadro de Descobertas', 'nome do POI');
    assertEq(Math.round(poi!.worldPosition.x * 10), Math.round(navTarget!.lookAtPoint.x * 10), 'posição X alinhada ao colisor/navegação');
    assertEq(Math.round(poi!.worldPosition.z * 10), Math.round(navTarget!.lookAtPoint.z * 10), 'posição Z alinhada ao colisor/navegação');
  });

  await test('2. Consultar/abrir/fechar o Quadro gera atividade operacional sem pausar cognição nem poluir o grafo', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    const nodesBefore = repo.getState().nodes.length;
    const edgesBefore = repo.getState().edges.length;

    const op = engine.consultDiscoveryBoard('Jogador clicou no Quadro de Descobertas no bosque.');
    assertEq(op.category, 'estudo_no_quadro', 'categoria operacional correta');
    assertEq(engine.getOperationalHistory()[0]?.id, op.id, 'registrado no histórico operacional');
    assertEq(repo.getState().nodes.length, nodesBefore, 'consulta ao quadro não cria MemoryNode espúrio');
    assertEq(repo.getState().edges.length, edgesBefore, 'consulta ao quadro não altera arestas');

    // Simulação e cognição continuam ativas normalmente após consulta
    const cycle = await engine.runCycle({ kind: 'reactive', trigger: 'manual', force: true });
    assert(cycle.cycleNumber >= 1, 'motor cognitivo segue executando ciclos sem bloqueio');
  });

  await test('3 & 4. Jogador sugere nova pergunta/ideia -> registrada sempre como dúvida aberta (nunca descoberta confirmada)', () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    const created = engine.recordBoardIdea({
      question: 'Por que o musgo perto do riacho parece mais brilhante à noite?',
      topic: 'Musgo do riacho',
      context: 'Observado perto das pedras úmidas ao anoitecer.',
      suggestedBy: 'player',
    });
    assert(created !== null, 'ideia deve ser registrada');
    assertEq(created!.question.status, 'open', 'pergunta permanece em aberto');
    assertEq(created!.question.suggestedBy, 'player', 'origem marcada como jogador');
    assertEq(created!.note.status, 'duvida_aberta', 'anotação nasce como duvida_aberta');
    assertEq(created!.note.suggestedBy, 'player', 'anotação marcada como sugerida pelo jogador');
    assertEq(created!.note.knownFacts.length, 0, 'sugestão do jogador não vira fato confirmado');
    assert(!created!.note.conclusion, 'sugestão do jogador não ganha conclusão antecipada');

    if (created!.nodeId) {
      const node = repo.getState().nodes.find((n) => n.id === created!.nodeId);
      assert(node !== undefined, 'nó de dúvida espelhado no grafo');
      assertEq(node!.type, 'question', 'nó no grafo tem tipo question (nunca discovery/knowledge)');
      assertEq(node!.metadata.confirmed, false, 'metadado explícito confirmed=false');
    }
  });

  await test('5. Registrar hipótese preserva origem explícita e mantém status não confirmado', () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    const idea = engine.recordBoardIdea({
      question: 'O que faz as lanternas atraírem mariposas?',
      topic: 'Lanternas e mariposas',
      suggestedBy: 'coco',
    })!;

    const hypRes = engine.recordBoardHypothesis({
      noteId: idea.note.id,
      text: 'Talvez o calor da chama libere algum aroma da madeira aquecida.',
      origin: 'coco_reflexao',
    });
    assert(hypRes !== null, 'hipótese deve ser criada');
    assertEq(hypRes!.hypothesis.confirmed, false, 'hipótese nunca nasce confirmada');
    assertEq(hypRes!.hypothesis.status, 'em_analise', 'status inicial em_analise');
    assertEq(hypRes!.hypothesis.origin, 'coco_reflexao', 'origem preservada');

    const storedNote = mind.getResearchNote(idea.note.id)!;
    assert((storedNote.hypothesisEntries?.length ?? 0) === 1, 'entrada estruturada salva na nota');
    assert(storedNote.hypotheses.includes(hypRes!.hypothesis.text), 'lista legível sincronizada');
  });

  await test('6 & 7. Associar observações/evidências preserva proveniência e contradição reabre estudo e marca hipótese contradita', () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    const note = mind.createResearchNote({
      title: 'Brilho dos Vagalumes',
      mainQuestion: 'Vagalumes só aparecem quando faz calor?',
      topic: 'Vagalumes',
      curiosityReason: 'Curiosidade antiga perto do riacho.',
      status: 'concluida',
      conclusion: 'Antes parecia acontecer só em noites quentes.',
      linkedMemoryNodeIds: ['node-obs-vagalume'],
    });
    const hyp = mind.addStructuredHypothesis(note.id, {
      text: 'Vagalumes só acendem em noites quentes.',
      origin: 'coco_observacao',
    })!;

    // 6. Evidência com proveniência explícita
    const supportRes = engine.recordBoardEvidence({
      noteId: note.id,
      text: 'Registro de campo mostrando atividade forte perto da água fresca.',
      source: 'pesquisa_livro',
      kind: 'evidence',
      hypothesisId: hyp.hypothesis.id,
      contradicts: false,
    })!;
    assertEq(supportRes.evidence.source, 'pesquisa_livro', 'proveniência real preservada');
    assertEq(supportRes.reopened, false, 'evidência de apoio não contradiz');

    // 7. Contradição real -> reabre nota concluída + marca hipótese contradita + aresta válida no esquema
    const contraRes = engine.recordBoardEvidence({
      noteId: note.id,
      text: 'Em uma noite fria após a chuva, dezenas de vagalumes acenderam perto do riacho.',
      source: 'observacao_direta',
      kind: 'observation',
      hypothesisId: hyp.hypothesis.id,
      contradicts: true,
    })!;
    assertEq(contraRes.reopened, true, 'contradição deve reabrir pesquisa concluída');
    const updatedNote = mind.getResearchNote(note.id)!;
    assertEq(updatedNote.status, 'reaberta', 'status da pesquisa mudou para reaberta');
    assertEq(
      updatedNote.hypothesisEntries?.find((h) => h.id === hyp.hypothesis.id)?.status,
      'contradita',
      'hipótese marcada como contradita',
    );
    assert(updatedNote.openGaps.some((g) => g.includes('Contradição')), 'lacuna aberta registrada para revisão');
    assert(
      engine.getEvolutionHistory().some((ev) => ev.researchNoteId === note.id),
      'histórico de evolução registrou contradição',
    );
    if (contraRes.nodeId) {
      const edge = repo.getState().edges.find((e) => e.sourceId === contraRes.nodeId);
      assert(edge !== undefined, 'aresta ligada à memória existente criada');
      assertEq(edge!.relation, 'INVESTIGATED', 'relação compatível com CHECK do Supabase');
    }
  });

  await test('8 & 13. Descobertas existentes e todos os 12 nós + 8 arestas iniciais permanecem preservados intactos', () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    engine.recordBoardIdea({ question: 'Nova curiosidade de teste', suggestedBy: 'player' });
    const ids = new Set(repo.getState().nodes.map((n) => n.id));
    for (const seedNode of INITIAL_MEMORY_NODES) {
      assert(ids.has(seedNode.id), `nó inicial ${seedNode.id} deve permanecer intacto`);
    }
    const edgeIds = new Set(repo.getState().edges.map((e) => e.id));
    for (const seedEdge of INITIAL_MEMORY_EDGES) {
      assert(edgeIds.has(seedEdge.id), `aresta inicial ${seedEdge.id} deve permanecer intacta`);
    }
  });

  await test('9. Persistência localStorage + FakeSupabase preserva notas, hipóteses estruturadas, evidências, origem e estado do quadro', async () => {
    const storage = makeMemoryStorage();
    const { client, backend } = createFakeSupabaseClient({ authenticated: true });
    const sbRepo = new SupabaseCocoMindRepository(client as unknown as SupabaseClient, OWNER, {
      networkTimeoutMs: 200,
    });
    const mind = new PersistentCocoMind();
    const persistence = new CocoMindPersistence(mind, { repository: sbRepo });
    mind.setPersistence(persistence);
    await persistence.ready;

    const memRepo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: memRepo });
    const idea = engine.recordBoardIdea({
      question: 'As pedras do riacho esquentam diferente do solo?',
      topic: 'Pedras do riacho',
      suggestedBy: 'player',
    })!;
    const hyp = engine.recordBoardHypothesis({
      noteId: idea.note.id,
      text: 'A água mantém as pedras mais frias por mais tempo.',
      origin: 'experimento',
    })!;
    engine.recordBoardEvidence({
      noteId: idea.note.id,
      text: 'Medição manual comparou pedra úmida e terra seca.',
      source: 'experimento',
      hypothesisId: hyp.hypothesis.id,
      contradicts: false,
    });

    // Simula persistência local (browser) + flush Supabase
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: { localStorage: Storage } }).window = { localStorage: storage };
    try {
      saveLocalRuntime({
        mindState: mind.getState(),
        cognitiveState: engine.exportState(),
      });
      await persistence.flushAll();
      persistence.dispose();

      // Reload localStorage
      const reloadedLocal = loadLocalRuntime()!;
      assert(reloadedLocal !== null, 'runtime recarregado do localStorage');
      const restoredLocalMind = new CocoMind(reloadedLocal.mindState);
      const localNote = restoredLocalMind.getResearchNote(idea.note.id)!;
      assertEq(localNote.suggestedBy, 'player', 'suggestedBy preservado no localStorage');
      assertEq(localNote.hypothesisEntries?.[0]?.origin, 'experimento', 'origem da hipótese preservada no localStorage');
      assertEq(localNote.evidenceEntries?.[0]?.source, 'experimento', 'proveniência da evidência preservada no localStorage');
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }

    // Reload FakeSupabase
    const { client: client2 } = createFakeSupabaseClient({ backend, authenticated: true });
    const sbRepo2 = new SupabaseCocoMindRepository(client2 as unknown as SupabaseClient, OWNER, {
      networkTimeoutMs: 200,
    });
    const loadedState = await sbRepo2.loadMindState();
    assert(loadedState !== null, 'mind_state recarregado do FakeSupabase');
    const restoredSbMind = new CocoMind(loadedState!);
    const sbNote = restoredSbMind.getResearchNote(idea.note.id)!;
    assertEq(sbNote.suggestedBy, 'player', 'suggestedBy preservado no Supabase');
    assertEq(sbNote.hypothesisEntries?.[0]?.confirmed, false, 'confirmed=false preservado no Supabase');
    assertEq(sbNote.evidenceEntries?.[0]?.source, 'experimento', 'source preservado no Supabase');
  });

  await test('10 & 11. Autonomia usa o Quadro nas situações A, B, C e evita loop na situação D (sem spam de nós)', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const autonomy = new CocoAutonomyEngine();
    const engine = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    // Situação A: nova anotação/descoberta ainda não organizada no quadro
    const noteA = mind.createResearchNote({
      title: 'Esporos após chuva',
      mainQuestion: 'Os esporos aumentam depois da chuva?',
      topic: 'Esporos',
      curiosityReason: 'Achado recente na clareira.',
      status: 'em_estudo',
      observations: ['Vários pontos brilhantes perto da trilha úmida.'],
    });
    const cycleA = await engine.runCycle({ kind: 'deep', trigger: 'periodic', force: true });
    assertEq(
      cycleA.autonomousIntention?.targetId,
      'quadro-de-campo',
      'Situação A deve direcionar Coco ao Quadro de Descobertas',
    );
    autonomy.setCognitiveIntention(cycleA.autonomousIntention ?? null);

    // Simula chegada ao Quadro -> organiza sem criar MemoryNode falso
    const nodesBeforeArrival = repo.getState().nodes.length;
    engine.notifyAutonomyEvent({
      kind: 'arrived_at_interest',
      summary: 'Coco chegou ao Quadro de Descobertas',
      targetId: 'quadro-de-campo',
      zoneLabel: 'Canto de Estudos da Clareira',
    });
    assertEq(
      repo.getState().nodes.length,
      nodesBeforeArrival,
      'visita autônoma ao quadro registra histórico operacional, sem spam de MemoryNode',
    );
    assert(
      mind.getResearchNote(noteA.id)?.lastBoardOrganizedAt !== undefined,
      'anotação marcada como organizada no quadro',
    );
    assert(
      engine.getOperationalHistory().some((o) => o.category === 'estudo_no_quadro'),
      'visita registrada como estudo_no_quadro no histórico operacional',
    );

    // Situação D: sem novidades após organização -> não entra em loop para quadro-de-campo
    const needD = evaluateDiscoveryBoardNeed({
      mindState: mind.getState(),
      cycleNumber: engine.exportState().cycleCount + 1,
      tracker: engine.exportState().boardTracker,
    });
    assertEq(needD, null, 'Situação D sem novidades não deve mandar Coco ao quadro em loop');

    // Situação B: pesquisa pausada + Coco descansado -> retoma no quadro
    const inv = mind.startInvestigation({
      topic: 'Pedra Rúnica',
      question: 'O musgo muda de cor sobre a pedra?',
      status: 'paused',
    });
    mind.updateEmotion({ energy: 82, restNeed: 18 });
    const needB = evaluateDiscoveryBoardNeed({
      mindState: mind.getState(),
      cycleNumber: engine.exportState().cycleCount + 4,
      tracker: engine.exportState().boardTracker,
    });
    assert(needB !== null && needB.reason === 'paused_study', 'Situação B detecta estudo pausado');

    // Chegada ao quadro retoma a investigação pausada
    engine.notifyAutonomyEvent({
      kind: 'arrived_at_interest',
      summary: 'Coco chegou ao Quadro para retomar pesquisa',
      targetId: 'quadro-de-campo',
      zoneLabel: 'Canto de Estudos da Clareira',
    });
    const resumedInv = mind.getState().interests.investigations.find((i) => i.id === inv.id);
    assertEq(resumedInv?.status, 'active', 'investigação pausada foi retomada no quadro');

    // Situação C: evidência contradiz hipótese -> redireciona ao quadro para revisar
    const contraNote = mind.createResearchNote({
      title: 'Som da cachoeira',
      mainQuestion: 'O som fica mais alto ao meio-dia?',
      topic: 'Riacho',
      curiosityReason: 'Teste acústico.',
      status: 'concluida',
      lastBoardOrganizedAt: '2026-01-01T00:00:00.000Z',
    });
    const hyp = mind.addStructuredHypothesis(contraNote.id, {
      text: 'O som diminui à noite.',
      origin: 'coco_observacao',
    })!;
    engine.recordBoardEvidence({
      noteId: contraNote.id,
      text: 'À noite o fluxo ficou ainda mais intenso após vento norte.',
      source: 'observacao_direta',
      hypothesisId: hyp.hypothesis.id,
      contradicts: true,
    });
    const needC = evaluateDiscoveryBoardNeed({
      mindState: mind.getState(),
      cycleNumber: engine.exportState().cycleCount + 1,
      tracker: engine.exportState().boardTracker,
    });
    assert(needC !== null && needC.reason === 'contradiction', 'Situação C detecta contradição para ir ao quadro');
  });

  await test('12. Funciona 100% offline mesmo quando a IA externa falha (fallback determinístico)', async () => {
    const failingPort: CocoCentralIntelligencePort = {
      name: 'failing-external',
      isAvailable: () => true,
      async reasonCycle() {
        throw new Error('rede indisponível');
      },
      async respondConversation() {
        throw new Error('rede indisponível');
      },
    };
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: failingPort,
    });
    mind.createResearchNote({
      title: 'Estudo offline no quadro',
      mainQuestion: 'O quadro funciona sem internet?',
      topic: 'Estudo offline',
      curiosityReason: 'Validar resiliência.',
      status: 'em_estudo',
      observations: ['Observação registrada localmente.'],
    });
    const cycle = await engine.runCycle({ kind: 'deep', trigger: 'periodic', force: true });
    assertEq(cycle.usedFallback, true, 'caiu graciosamente para fallback local');
    assertEq(cycle.autonomousIntention?.targetId, 'quadro-de-campo', 'decisão de usar o quadro funciona offline');
  });

  console.log(`\nResultado: ${passed} passaram, ${failed} falharam.`);
  if (failed > 0) {
    for (const f of failures) console.error(' -', f);
    process.exitCode = 1;
  }
}

void main();
