/**
 * Testes da separação entre eventos rotineiros, pensamentos e memórias relevantes,
 * critério cognitivo de criação de nós e auditoria não-destrutiva de ruído histórico.
 */
import { INITIAL_MEMORY_EDGES, INITIAL_MEMORY_NODES } from '../src/memoria/memorySeed';
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import type { MemoryNode } from '../src/memoria/types';
import {
  CocoCognitiveEngine,
  classifyMemoryNodeNoise,
  evaluateMemoryNodeWorthiness,
  isRoutineOperationalExperience,
  type CocoCentralIntelligencePort,
} from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import { CocoMindPersistence, PersistentCocoMind } from '../src/personagem/mind/cocoMindPersistence';
import type { CocoMindMemoryRepository } from '../src/personagem/mind/ports';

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

async function main(): Promise<void> {
  console.log('\n=== Separação Atividade vs Memória + Gate Cognitivo ===\n');

  await test('eventos de rotina explícitos são bloqueados de gerar nós e redirecionados para histórico operacional', () => {
    const routineCases = [
      { title: 'Coco descansou', summary: 'Coco descansou na clareira para recuperar energia.' },
      { title: 'Coco parou e refletiu', summary: 'Coco parou e refletiu em silêncio perto das árvores.' },
      { title: 'Coco continuou caminhando', summary: 'Coco continuou caminhando pela trilha principal.' },
      { title: 'Coco observou o ambiente', summary: 'Coco observou o ambiente ao redor sem novidades.' },
      { title: 'Coco decidiu explorar', summary: 'Coco decidiu explorar o outro lado da clareira.' },
      { title: 'Coco voltou a descansar', summary: 'Coco voltou a descansar sob a sombra.' },
    ];

    for (const item of routineCases) {
      const decision = evaluateMemoryNodeWorthiness(
        {
          type: 'observation',
          title: item.title,
          summary: item.summary,
          importance: 0.55,
        },
        { existingNodes: INITIAL_MEMORY_NODES },
      );
      assertEq(decision.shouldPersist, false, `não deve criar nó para "${item.title}"`);
      assertEq(decision.tier, 'routine_event', `tier deve ser routine_event para "${item.title}"`);
      assert(decision.routineCategory !== undefined, `categoria operacional definida para "${item.title}"`);
    }
  });

  await test('pensamento interno efêmero continua válido no fluxo, mas não polui o grafo sem novidade', () => {
    const routineThought = evaluateMemoryNodeWorthiness(
      {
        type: 'thought',
        title: 'Pensamento passageiro',
        summary: 'A brisa está agradável enquanto caminho pelo bosque.',
        importance: 0.48,
      },
      { existingNodes: INITIAL_MEMORY_NODES },
    );
    assertEq(routineThought.shouldPersist, false, 'pensamento comum fica fora do grafo');
    assertEq(routineThought.tier, 'ephemeral_thought', 'classificado como ephemeral_thought');

    const novelThought = evaluateMemoryNodeWorthiness(
      {
        type: 'thought',
        title: 'Conexão entre esporos e umidade noturna',
        summary: 'Se os esporos brilham mais perto do musgo molhado, a umidade pode ativar a luminescência.',
        importance: 0.8,
      },
      { existingNodes: INITIAL_MEMORY_NODES, hasActiveResearchContext: true },
    );
    assertEq(novelThought.shouldPersist, true, 'pensamento novo e relevante pode ser persistido');
    assertEq(novelThought.tier, 'meaningful_memory', 'classificado como meaningful_memory');
  });

  await test('memórias relevantes (descoberta, pergunta, conhecimento, duplicata) respeitam os 7 critérios', () => {
    const discovery = evaluateMemoryNodeWorthiness(
      {
        type: 'discovery',
        title: 'Cogumelos reagem ao som da água',
        summary: 'Ao tocar a margem do riacho, os chapéus dos cogumelos vibraram e liberaram pólen dourado.',
        importance: 0.85,
      },
      { existingNodes: INITIAL_MEMORY_NODES, hasConcreteFinding: true },
    );
    assertEq(discovery.shouldPersist, true, 'descoberta nova entra no grafo');
    assert(discovery.criteria.isDiscovery && discovery.criteria.hasNewInformation, 'critérios de descoberta e novidade preenchidos');
    assertEq(discovery.criteria.isDuplicateOfExisting, false, 'não é duplicata');

    const duplicate = evaluateMemoryNodeWorthiness(
      {
        type: 'discovery',
        title: 'Esporos Luminescentes da Clareira',
        summary: 'Encontrou cogumelos dourados cujos esporos flutuam como pequenas constelações na penumbra.',
        importance: 0.89,
      },
      { existingNodes: INITIAL_MEMORY_NODES, hasConcreteFinding: true },
    );
    assertEq(duplicate.criteria.isDuplicateOfExisting, true, 'detecta memória equivalente já existente');
    assertEq(duplicate.shouldPersist, false, 'evita criar nó duplicado');

    const question = evaluateMemoryNodeWorthiness(
      {
        type: 'question',
        title: 'Por que a pedra central aquece ao pôr do sol?',
        summary: 'Pergunta investigável sobre a temperatura incomum da pedra perto da ponte.',
        importance: 0.72,
      },
      { existingNodes: INITIAL_MEMORY_NODES, hasActiveResearchContext: true },
    );
    assertEq(question.shouldPersist, true, 'pergunta genuína entra no grafo');
    assert(question.criteria.isMeaningfulQuestion, 'critério de pergunta investigável ativo');
  });

  await test('CocoCognitiveEngine mantém descanso/caminhada/pensamentos vivos sem criar nós no grafo', async () => {
    const mind = new CocoMind({
      initialEmotional: { energy: 14, restNeed: 90 },
    });
    const repo = new InMemoryGraphRepository();
    const initialNodes = repo.getState().nodes.length;

    const cog = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      lightCycleIntervalSec: 2,
      deepCycleIntervalSec: 5,
    });

    // Descanso iniciado + obstáculo + chegada casual sem investigação ativa
    cog.perceiveAutonomyEvent({
      type: 'resting_started',
      timestampMs: 1000,
      behaviorState: 'resting',
      zoneLabel: 'Clareira Central',
      position: { x: 0, z: 0 },
      vitals: { curiosityPercent: 50, energyPercent: 14, attentionPercent: 45 },
      targetId: null,
      targetLabel: null,
    });
    await cog.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });

    cog.perceiveAutonomyEvent({
      type: 'obstacle_rerouted',
      timestampMs: 2000,
      behaviorState: 'exploring',
      zoneLabel: 'Margem do Riacho',
      position: { x: 1, z: 2 },
      vitals: { curiosityPercent: 55, energyPercent: 70, attentionPercent: 55 },
      targetId: null,
      targetLabel: null,
    });
    await cog.runCycle({ kind: 'reactive', trigger: 'autonomy_event' });

    cog.perceiveAutonomyEvent({
      type: 'arrived_at_interest',
      timestampMs: 3000,
      behaviorState: 'observing',
      zoneLabel: 'Travessia da Ponte de Madeira',
      position: { x: 1.2, z: 0.4 },
      vitals: { curiosityPercent: 60, energyPercent: 72, attentionPercent: 65 },
      targetId: 'ponte-riacho',
      targetLabel: 'Ponte do Riacho',
      defaultThoughtQuote: 'Olhei a madeira antiga da ponte durante o passeio.',
    });
    await cog.runCycle({ kind: 'reactive', trigger: 'autonomy_event' });

    assertEq(
      repo.getState().nodes.length,
      initialNodes,
      'eventos rotineiros e pensamentos de descanso não criaram nós permanentes no grafo',
    );
    assert(cog.getRecentThoughts().length >= 2, 'Coco continua pensando normalmente durante os ciclos');
    assert(cog.getOperationalHistory().length >= 3, 'atividades operacionais ficam registradas em seu histórico próprio');
  });

  await test('porta externa não consegue inserir memória rotineira, mas descoberta real e chegada investigativa entram', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const initialNodes = repo.getState().nodes.length;

    let emitRoutine = true;
    const port: CocoCentralIntelligencePort = {
      mode: 'external-ai',
      modelLabel: 'mock-gate-test',
      reasonCycle: () =>
        emitRoutine
          ? {
              thoughtText: 'Vou descansar mais um pouco antes de voltar a caminhar.',
              thoughtSignature: 'rotina-descanso',
              memoryInsight: {
                nodeType: 'observation',
                title: 'Coco voltou a descansar',
                summary: 'Coco voltou a descansar perto da árvore central sem ocorrências.',
                tags: ['descanso'],
              },
            }
          : {
              thoughtText: 'Descobri um padrão claro entre o brilho do cristal e a água fria.',
              thoughtSignature: 'descoberta-cristal',
              memoryInsight: {
                nodeType: 'discovery',
                title: 'Resonância luminosa do cristal na água',
                summary: 'O cristal poligonal pulsa duas vezes mais rápido quando encosta na água fria do riacho.',
                tags: ['cristal', 'descoberta'],
              },
            },
    };

    const cog = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: port,
    });

    await cog.runCycle({ kind: 'light' });
    assertEq(repo.getState().nodes.length, initialNodes, 'insight rotineiro vindo da IA é barrado pelo gate');
    assert(
      cog.getOperationalHistory().some((item) => item.title.includes('Coco voltou a descansar')),
      'insight rotineiro barrado vai para histórico operacional',
    );

    emitRoutine = false;
    await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });
    assertEq(repo.getState().nodes.length, initialNodes + 1, 'descoberta real vinda da IA entra no grafo');
    assert(
      repo.getState().nodes.some((n) => n.title === 'Resonância luminosa do cristal na água'),
      'nó relevante salvo corretamente',
    );

    // Chegada proposital com investigação ativa continua funcionando normalmente no motor cognitivo
    const invMind = new CocoMind();
    const invRepo = new InMemoryGraphRepository();
    const invCog = new CocoCognitiveEngine({
      mind: invMind,
      memoryRepository: invRepo,
    });
    invMind.startInvestigation({
      topic: 'Lanterna da Cabana',
      question: 'Como a lanterna muda de intensidade?',
    });
    invCog.perceiveAutonomyEvent({
      type: 'arrived_at_interest',
      timestampMs: 5000,
      behaviorState: 'observing',
      zoneLabel: 'Varanda da Cabana',
      position: { x: -6.5, z: -4.8 },
      vitals: { curiosityPercent: 80, energyPercent: 82, attentionPercent: 85 },
      targetId: 'cabana-troncos',
      targetLabel: 'Lanterna da Cabana',
      defaultThoughtQuote: 'A chama responde diretamente à abertura lateral do vidro.',
    });
    const invCycle = await invCog.runCycle({ kind: 'reactive', trigger: 'autonomy_event' });
    assert(
      invCycle.progressedInvestigationIds.length > 0 && invCycle.recordedMemoryNodeIds.length > 0,
      'chegada ligada à investigação mantém progresso cognitivo ativo e registra achado no grafo',
    );
  });

  await test('CocoMindPersistence filtra experiências operacionais de rotina antes de gravar nós no repositório', async () => {
    const appendedIds: string[] = [];
    const fakeRepo: CocoMindMemoryRepository = {
      getState: () => ({
        storageMode: 'local-in-memory',
        supabaseConnected: false,
        nodes: [],
        edges: [],
        diaryEntries: [],
      }),
      getNeighbors: () => ({ centerNode: null, connectedNodes: [], edges: [] }),
      addNode: () => undefined,
      addEdge: () => undefined,
      loadMindState: async () => null,
      saveMindState: async () => undefined,
      appendExperience: async (exp) => {
        appendedIds.push(exp.id);
        return {
          node: {
            id: `experience-node-${exp.id}`,
            explorerId: 'coco-explorer-01',
            type: 'experience',
            title: exp.description,
            summary: exp.description,
            timestampLabel: 'agora',
            importance: exp.importance / 100,
            tags: [],
            metadata: {},
            createdAt: exp.occurredAt,
          },
          deduplicated: false,
        };
      },
    };

    const mind = new PersistentCocoMind();
    const persistence = new CocoMindPersistence(mind, { repository: fakeRepo, debounceMs: 5, minIntervalMs: 5 });
    mind.setPersistence(persistence);
    await persistence.ready;

    const restExp = mind.ingestAutonomyEvent({
      type: 'resting_started',
      timestampMs: 100,
      behaviorState: 'resting',
      zoneLabel: 'Clareira',
      position: { x: 0, z: 0 },
      vitals: { curiosityPercent: 40, energyPercent: 18, attentionPercent: 40 },
      targetId: null,
      targetLabel: null,
    });
    const rerouteExp = mind.ingestAutonomyEvent({
      type: 'obstacle_rerouted',
      timestampMs: 200,
      behaviorState: 'exploring',
      zoneLabel: 'Trilha',
      position: { x: 2, z: 2 },
      vitals: { curiosityPercent: 50, energyPercent: 70, attentionPercent: 50 },
      targetId: null,
      targetLabel: null,
    });
    const arrivalExp = mind.ingestAutonomyEvent({
      type: 'arrived_at_interest',
      timestampMs: 300,
      behaviorState: 'observing',
      zoneLabel: 'Bosque',
      position: { x: 3, z: 3 },
      vitals: { curiosityPercent: 60, energyPercent: 70, attentionPercent: 60 },
      targetId: 'arvore-central',
      targetLabel: 'Árvore Central',
    });
    const realDiscovery = mind.recordExperience({
      type: 'discovery',
      description: 'Descobriu que o musgo brilha sob gotas de orvalho.',
      intensity: 80,
      importance: 86,
    });

    await persistence.flushAll();
    assert(restExp !== null && rerouteExp !== null && arrivalExp !== null, 'CocoMind continua registrando localmente');
    assert(isRoutineOperationalExperience(restExp!), 'experiência de descanso reconhecida como operacional');
    assert(isRoutineOperationalExperience(rerouteExp!), 'experiência de desvio reconhecida como operacional');
    assert(isRoutineOperationalExperience(arrivalExp!), 'chegada rotineira reconhecida como operacional');
    assertEq(appendedIds.includes(restExp!.id), false, 'descanso não é promovido ao grafo via appendExperience');
    assertEq(appendedIds.includes(rerouteExp!.id), false, 'desvio não é promovido ao grafo via appendExperience');
    assertEq(appendedIds.includes(arrivalExp!.id), false, 'chegada genérica não é promovida ao grafo via appendExperience');
    assertEq(appendedIds.includes(realDiscovery.id), true, 'descoberta significativa é persistida no grafo');
    persistence.dispose();
  });

  await test('auditoria classifyMemoryNodeNoise identifica ruído antigo sem apagar nem alterar IDs ou arestas', () => {
    const sampleNodes: MemoryNode[] = [
      ...INITIAL_MEMORY_NODES,
      {
        id: 'old-routine-1',
        explorerId: 'coco-explorer-01',
        type: 'thought',
        title: 'Reflexão tranquila no bosque',
        summary: 'Descansar em silêncio ajuda a recuperar energia para os próximos objetivos.',
        timestampLabel: '10:00',
        importance: 0.62,
        tags: ['descanso', 'reflexão'],
        metadata: {},
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        id: 'old-routine-2',
        explorerId: 'coco-explorer-01',
        type: 'experience',
        title: 'Coco descansou',
        summary: 'Coco descansou em um cantinho tranquilo',
        timestampLabel: '10:05',
        importance: 0.35,
        tags: ['rest'],
        metadata: {},
        createdAt: '2026-12-01T10:05:00.000Z',
      },
      {
        id: 'old-routine-3',
        explorerId: 'coco-explorer-01',
        type: 'hypothesis',
        title: 'Hipótese: Passagens perto de Margem exigem rota alternativa',
        summary: 'Passagens perto de Margem do Riacho exigem rota alternativa pela navegação.',
        timestampLabel: '10:10',
        importance: 0.82,
        tags: ['hipótese'],
        metadata: {},
        createdAt: '2026-12-01T10:10:00.000Z',
      },
      {
        id: 'old-routine-4',
        explorerId: 'coco-explorer-01',
        type: 'discovery',
        title: 'Chegou e observou: Ponte do Riacho',
        summary: 'Coco observou o ambiente e decidiu explorar o entorno.',
        timestampLabel: '10:15',
        importance: 0.62,
        tags: ['discovery'],
        metadata: {},
        createdAt: '2026-12-01T10:15:00.000Z',
      },
    ];

    const snapshotBefore = JSON.stringify({ nodes: sampleNodes, edges: INITIAL_MEMORY_EDGES });
    const seedAudit = classifyMemoryNodeNoise(INITIAL_MEMORY_NODES);
    assertEq(seedAudit.totalAnalyzed, INITIAL_MEMORY_NODES.length, 'audita os 12 nós iniciais');
    assertEq(seedAudit.routineEventCount, 0, 'seed inicial curado não contém ruído rotineiro');

    const mixedAudit = classifyMemoryNodeNoise(sampleNodes);
    assertEq(mixedAudit.totalAnalyzed, INITIAL_MEMORY_NODES.length + 4, 'analisa todos os nós sem remover nada');
    assertEq(mixedAudit.routineEventCount, 4, 'identifica exatamente os 4 eventos rotineiros históricos');
    assertEq(mixedAudit.byRoutineCategory.descanso, 2, 'classifica registros de descanso');
    assertEq(mixedAudit.byRoutineCategory.caminhada_deslocamento, 1, 'classifica registro de rota/desvio');
    assertEq(mixedAudit.byRoutineCategory.observacao_rotineira + mixedAudit.byRoutineCategory.exploracao_rotineira, 1, 'classifica observação/exploração rotineira');

    const snapshotAfter = JSON.stringify({ nodes: sampleNodes, edges: INITIAL_MEMORY_EDGES });
    assertEq(snapshotAfter, snapshotBefore, 'nenhum nó, ID ou aresta foi modificado durante a auditoria');
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal nos testes do gate de memória', err);
  process.exitCode = 1;
});
