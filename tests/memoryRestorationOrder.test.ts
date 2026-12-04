/**
 * Etapa correção: restauração da memória antes da autonomia.
 * Offline; sem Supabase real; sem credenciais; sem SQL; sem apagar dados.
 */
import { PersistentCocoMind, CocoMindPersistence } from '../src/personagem/mind/cocoMindPersistence';
import type { CocoMindMemoryRepository } from '../src/personagem/mind/ports';
import type { CocoExperience, CocoMindState } from '../src/personagem/mind/types';
import type { MemoryGraphState, MemoryNode, MemoryEdge, GraphTraversalResult } from '../src/memoria/types';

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

function emptyGraph(): MemoryGraphState {
  return { storageMode: 'local-in-memory', supabaseConnected: false, nodes: [], edges: [], diaryEntries: [] };
}

function baseMindState(): CocoMindState {
  return new PersistentCocoMind().getState();
}

const restoredExperience: CocoExperience = {
  id: 'teste_memoria_coco_2B3',
  type: 'other',
  description: 'Teste temporário de memória persistente Coco 2B.3',
  intensity: 50,
  importance: 50,
  occurredAt: '2026-12-02T00:00:00.000Z',
};

function makeFakeRepo(overrides: Partial<CocoMindMemoryRepository> = {}): CocoMindMemoryRepository {
  return {
    getState: () => emptyGraph(),
    getNeighbors: (): GraphTraversalResult => ({ centerNode: null, connectedNodes: [], edges: [] }),
    addNode: (_n: MemoryNode): MemoryGraphState => emptyGraph(),
    addEdge: (_e: MemoryEdge): MemoryGraphState => emptyGraph(),
    loadMindState: async () => null,
    saveMindState: async () => undefined,
    appendExperience: async () => ({ node: { id: 'n', explorerId: 'e', type: 'experience', title: '', summary: '', timestampLabel: '', importance: 0.5, tags: [], metadata: {}, createdAt: new Date(0).toISOString() }, edges: [] }),
    ...overrides,
  };
}

async function main(): Promise<void> {
  console.log('\n=== restauração da memória antes da autonomia ===\n');

  await test('nenhum tick antes de `ready`; tick só depois', async () => {
    let resolveRepo!: (repo: CocoMindMemoryRepository | null) => void;
    const repoPromise = new Promise<CocoMindMemoryRepository | null>((r) => { resolveRepo = r; });
    const restored: CocoMindState = { ...baseMindState(), experiences: [restoredExperience], totalExperiences: 1, experienceCountsByType: { other: 1 } };

    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, { repositoryFactory: () => repoPromise });
    mind.setPersistence(p);

    let mindTicks = 0;
    const origTick = mind.tick.bind(mind);
    mind.tick = (dt: number) => { mindTicks += 1; return origTick(dt); };

    let readyResolved = false;
    let ticksBeforeReady = -1;

    const start = (async () => {
      await p.ready; // mesma garantia usada por WorldCanvas3D
      readyResolved = true;
      mind.tick(0.016); // 1º tick só depois
    })();

    // antes de resolver o repositório: `ready` pendente; nenhum tick
    ticksBeforeReady = mindTicks;
    assertEq(readyResolved, false, 'ready ainda pendente');
    assertEq(ticksBeforeReady, 0, 'nenhum tick antes de ready');

    resolveRepo(makeFakeRepo({ loadMindState: async () => restored }));
    await start;

    assertEq(readyResolved, true, 'ready concluída');
    assertEq(mindTicks, 1, '1º tick só depois de ready');
    assert(mind.getState().experiences.some((e) => e.id === 'teste_memoria_coco_2B3'), 'mente restaurada antes do tick');
    p.dispose();
  });

  await test('fallback offline: Supabase indisponível não quebra; memória local segue', async () => {
    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, {
      repositoryFactory: async () => { throw new Error('Supabase indisponível'); },
    });
    mind.setPersistence(p);

    await p.ready; // nunca rejeita
    const exp = mind.recordExperience({ type: 'exploration', description: 'offline', intensity: 50, importance: 50 });
    assert(exp.id, 'experiência local registrada');
    assertEq(mind.getState().totalExperiences, 1, 'memória local intacta');
    await p.flushAll();
    p.dispose();
  });

  await test('fallback: repository null (sem config/auth) -> memória local', async () => {
    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, { repositoryFactory: async () => null });
    mind.setPersistence(p);
    await p.ready;
    assertEq(p.getRepository(), null, 'repositório null');
    assertEq(mind.getState().totalExperiences, 0, 'não sobrescreve com padrão');
    p.dispose();
  });

  await test('fallback: loadMindState falha -> restauração ignorada; local não apagado', async () => {
    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, {
      repository: makeFakeRepo({ loadMindState: async () => { throw new Error('rede'); } }),
    });
    mind.setPersistence(p);
    mind.recordExperience({ type: 'other', description: 'local', intensity: 50, importance: 50 });
    await p.ready;
    assertEq(mind.getState().totalExperiences, 1, 'memória local preservada');
    p.dispose();
  });

  await test('restauração válida não é descartada por progresso local na inicialização', async () => {
    let resolveRepo!: (repo: CocoMindMemoryRepository | null) => void;
    const repoPromise = new Promise<CocoMindMemoryRepository | null>((r) => { resolveRepo = r; });
    const restored: CocoMindState = {
      ...baseMindState(),
      personality: { ...baseMindState().personality, curiosity: 77 },
      experiences: [restoredExperience],
      totalExperiences: 1,
      experienceCountsByType: { other: 1 },
    };

    const mind = new PersistentCocoMind();
    const p = new CocoMindPersistence(mind, { repositoryFactory: () => repoPromise });
    mind.setPersistence(p);

    // experiência local criada DURANTE a inicialização (antes de `ready`)
    const localExp = mind.recordExperience({ type: 'other', description: 'local-init', intensity: 50, importance: 50 });
    assertEq(mind.getState().totalExperiences, 1, 'progresso local antes de ready');

    resolveRepo(makeFakeRepo({ loadMindState: async () => restored }));
    await p.ready;

    const s = mind.getState();
    assert(s.experiences.some((e) => e.id === 'teste_memoria_coco_2B3'), 'experiência restaurada não descartada');
    assert(s.experiences.some((e) => e.id === localExp.id), 'experiência local preservada');
    assertEq(s.totalExperiences, 2, 'união por id; nada apagado');
    assertEq(s.personality.curiosity, 77, 'estado mental restaurado');
    p.dispose();
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error('erro fatal no teste', err); process.exitCode = 1; });
