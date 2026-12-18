/**
 * Testes unitários da persistência local no navegador e geração automática de entradas no Diário de Bordo.
 * Offline; determinístico; sem alterar Supabase ou arquitetura da mente.
 */
import { INITIAL_MEMORY_GRAPH_STATE } from '../src/memoria/memorySeed';
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import {
  LOCAL_CHAT_HISTORY_STORAGE_KEY,
  LOCAL_GRAPH_STORAGE_KEY,
  LOCAL_RUNTIME_STORAGE_KEY,
  clearLocalCocoData,
  loadLocalChatHistory,
  loadLocalMemoryGraph,
  loadLocalRuntime,
  saveLocalChatHistory,
  saveLocalMemoryGraph,
  saveLocalRuntime,
} from '../src/memoria/localBrowserPersistence';
import { CocoCognitiveEngine } from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';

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

function withMockWindowStorage(fn: (store: Map<string, string>) => void): void {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  const mockStorage: Storage = {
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
  (globalThis as { window?: unknown }).window = { localStorage: mockStorage };
  try {
    fn(store);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

async function main(): Promise<void> {
  console.log('\n=== Persistência local no navegador & Diário automático ===\n');

  await test('no-op seguro em Node sem window/localStorage', () => {
    assertEq(loadLocalMemoryGraph(), null, 'loadLocalMemoryGraph retorna null sem window');
    assertEq(loadLocalRuntime(), null, 'loadLocalRuntime retorna null sem window');
    saveLocalMemoryGraph(INITIAL_MEMORY_GRAPH_STATE);
    saveLocalRuntime({});
  });

  await test('InMemoryGraphRepository persiste grafo e diário via localStorage com deduplicação', () => {
    withMockWindowStorage((store) => {
      const repo = new InMemoryGraphRepository(INITIAL_MEMORY_GRAPH_STATE, {
        onChange: saveLocalMemoryGraph,
      });

      const initialDiary = repo.getState().diaryEntries.length;
      const initialNodes = repo.getState().nodes.length;

      repo.addNode({
        id: 'node-teste-1',
        explorerId: 'coco-1',
        type: 'discovery',
        title: 'Descoberta: Pedra Brilhante',
        summary: 'Uma pedra reflete a luz da tarde perto do riacho.',
        timestampLabel: '10:15:00',
        importance: 0.8,
        tags: ['teste'],
        metadata: {},
        createdAt: new Date().toISOString(),
      });

      repo.addDiaryEntry({
        id: 'diary-teste-1',
        timeLabel: '10:15',
        category: 'Descoberta 3D',
        badgeLabel: 'Descoberta',
        badgeTone: 'primary',
        icon: 'explore',
        description: 'Descoberta: Pedra Brilhante',
        linkedNodeId: 'node-teste-1',
      });

      // Duplicado por linkedNodeId não deve duplicar
      repo.addDiaryEntry({
        id: 'diary-teste-2',
        timeLabel: '10:16',
        category: 'Descoberta 3D',
        badgeLabel: 'Descoberta',
        badgeTone: 'primary',
        icon: 'explore',
        description: 'Duplicata',
        linkedNodeId: 'node-teste-1',
      });

      assert(store.has(LOCAL_GRAPH_STORAGE_KEY), 'salvou snapshot do grafo no localStorage');

      const restored = loadLocalMemoryGraph();
      assert(restored !== null, 'carregou snapshot do localStorage');
      assertEq(restored!.nodes.length, initialNodes + 1, 'manteve novo nó restaurado');
      assertEq(restored!.diaryEntries.length, initialDiary + 1, 'manteve nova entrada sem duplicar');
      assertEq(restored!.storageMode, 'local-in-memory', 'força modo local-in-memory');
      assertEq(restored!.supabaseConnected, false, 'mantém supabaseConnected=false');
    });
  });

  await test('saveLocalMemoryGraph não sobrescreve quando modo é supabase e runtime restaura mente/cog', () => {
    withMockWindowStorage((store) => {
      saveLocalMemoryGraph({
        ...INITIAL_MEMORY_GRAPH_STATE,
        storageMode: 'supabase',
        supabaseConnected: true,
      });
      assert(!store.has(LOCAL_GRAPH_STORAGE_KEY), 'não grava cache local quando storageMode=supabase');

      const mind = new CocoMind();
      mind.recordExperience({
        type: 'exploration',
        description: 'Visitou a clareira',
        intensity: 60,
        importance: 70,
      });
      const cog = new CocoCognitiveEngine({ mind });

      saveLocalRuntime({
        mindState: mind.getState(),
        cognitiveState: cog.exportState(),
      });
      assert(store.has(LOCAL_RUNTIME_STORAGE_KEY), 'salvou runtime local no localStorage');

      const restoredRuntime = loadLocalRuntime();
      assert(restoredRuntime?.mindState !== undefined, 'restaurou mindState');
      assert(restoredRuntime?.cognitiveState !== undefined, 'restaurou cognitiveState');
      assertEq(restoredRuntime!.mindState!.totalExperiences, 1, 'experiência preservada no runtime');
    });
  });

  await test('CocoCognitiveEngine cria entrada no Diário de Bordo ao registrar descoberta e concluir investigação', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const initialDiaryCount = repo.getState().diaryEntries.length;

    const cog = new CocoCognitiveEngine({ mind, memoryRepository: repo });
    cog.perceiveDiscovery({
      topic: 'Cogumelos Luminosos',
      description: 'Os chapéus dourados refletem um brilho suave na sombra.',
      zoneLabel: 'Clareira Central',
      targetId: 'flora-cogumelos',
    });

    const cycle1 = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });
    assert(cycle1.recordedMemoryNodeIds.length >= 1, 'registrou nó de descoberta no grafo');
    assert(
      repo.getState().diaryEntries.length > initialDiaryCount,
      'adicionou entrada de descoberta no Diário de Bordo',
    );
    assert(
      repo.getState().diaryEntries[0].linkedNodeId === cycle1.recordedMemoryNodeIds[0],
      'entrada do diário vinculada ao nó recém-criado no grafo',
    );

    // Concluir uma investigação sem insight de nó separado também gera entrada no Diário
    const inv = mind.startInvestigation({
      topic: 'Ponte Antiga',
      question: 'Por que a ponte range perto da água?',
      hypothesis: 'Umidade nas tábuas.',
    });
    mind.updateInvestigation(inv.id, { progress: 75 });
    const cogWithoutDuplicateInsight = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: {
        mode: 'local-fallback',
        modelLabel: 'test-complete-inv',
        reasonCycle: () => ({
          thoughtText: 'Entendi por que a ponte range quando está úmida.',
          thoughtSignature: 'ponte-concluida-sem-node',
          investigationAction: {
            mode: 'complete',
            investigationId: inv.id,
            topic: 'Ponte Antiga',
            finding: 'Tábuas úmidas expandem com o vapor do riacho.',
          },
        }),
      },
    });
    const beforeCompleteDiary = repo.getState().diaryEntries.length;
    const cycle2 = await cogWithoutDuplicateInsight.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    assert(cycle2.completedInvestigationIds.includes(inv.id), 'investigação marcada como concluída');
    assertEq(
      repo.getState().diaryEntries.length,
      beforeCompleteDiary + 1,
      'investigação concluída gera entrada no Diário de Bordo',
    );
  });

  await test('saveLocalChatHistory e loadLocalChatHistory persistem histórico de conversa isolado da mente autônoma', () => {
    assertEq(loadLocalChatHistory().length, 0, 'retorna array vazio sem window');
    withMockWindowStorage((store) => {
      saveLocalChatHistory([
        { id: 'c1', sender: 'player', text: 'De onde vêm as plantas?', atLabel: '14:10' },
        {
          id: 'c2',
          sender: 'coco',
          text: 'Ainda não observei todas as origens das plantas por aqui.',
          atLabel: '14:10',
          knowledgeBasis: 'unknown',
        },
      ]);
      assert(store.has(LOCAL_CHAT_HISTORY_STORAGE_KEY), 'salvou histórico em chave dedicada');
      const restored = loadLocalChatHistory();
      assertEq(restored.length, 2, 'restaurou os 2 turnos da conversa');
      assertEq(restored[0].sender, 'player', 'preservou remetente jogador');
      assertEq(restored[1].knowledgeBasis, 'unknown', 'preservou base epistêmica');
      assertEq(loadLocalRuntime(), null, 'não contaminou coco.local.runtime.v1');
    });
  });

  await test('zerar a memória apaga só as chaves locais do Coco', () => {
    withMockWindowStorage((store) => {
      store.set(LOCAL_GRAPH_STORAGE_KEY, '{}');
      store.set(LOCAL_RUNTIME_STORAGE_KEY, '{}');
      store.set(LOCAL_CHAT_HISTORY_STORAGE_KEY, '{}');
      store.set('coco.local.fase2b.v1', '{}');
      store.set('coco.local.vida.lastSeenAt.v1', 'ontem');
      store.set('outro-app.chave', 'fica');
      const removed = clearLocalCocoData();
      assert(removed >= 5, 'apagou as chaves locais do Coco');
      assert(!store.has(LOCAL_GRAPH_STORAGE_KEY), 'grafo local apagado');
      assert(!store.has(LOCAL_RUNTIME_STORAGE_KEY), 'mente local apagada');
      assert(!store.has(LOCAL_CHAT_HISTORY_STORAGE_KEY), 'conversa local apagada');
      assert(store.has('outro-app.chave'), 'não tocou em chave de outro app');
      assertEq(loadLocalMemoryGraph(), null, 'próxima abertura volta aos nós iniciais');
    });
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal no teste de persistência local', err);
  process.exitCode = 1;
});
