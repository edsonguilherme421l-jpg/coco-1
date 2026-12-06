/**
 * Testes integrados da inteligência principal Gemini + fallback local + memória + autonomia.
 * Executa offline com mocks determinísticos de fetch; sem chamadas externas reais nem exposição de chaves.
 */
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import {
  CocoCognitiveEngine,
  GeminiIntelligenceAdapter,
  compactReasoningRequestForAI,
  sanitizeCentralReasoningResponse,
  type CentralReasoningRequest,
} from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import { CocoMindPersistence, PersistentCocoMind } from '../src/personagem/mind/cocoMindPersistence';
import { reasonCocoWithGemini } from '../server/geminiReasoner';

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

function buildSampleRequest(mind: CocoMind, repo: InMemoryGraphRepository): CentralReasoningRequest {
  const state = mind.getState();
  const nodes = repo.getState().nodes;
  return {
    cycleNumber: 5,
    cycleKind: 'deep',
    trigger: 'scheduler_deep',
    mindState: state,
    memoryContext: {
      relatedNodes: nodes.slice(0, 4),
      neighborNodes: nodes.slice(4, 6),
      relatedEdges: repo.getState().edges.slice(0, 4),
      recentExperiences: state.experiences,
      activeInvestigations: state.interests.investigations.filter((i) => i.status === 'active'),
      pausedInvestigations: state.interests.investigations.filter((i) => i.status === 'paused'),
      openQuestions: state.interests.openQuestions.filter((q) => q.status === 'open'),
      activeGoals: state.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
      curiosities: state.interests.curiosities,
      currentInterests: state.interests.current,
      pastInterests: state.interests.pastInterests,
    },
    pendingEvents: [],
    worldContext: {
      behaviorState: 'exploring',
      zoneLabel: 'Clareira Oeste',
      energyPercent: 80,
      curiosityPercent: 75,
    },
    activeIntention: null,
    recentThoughtSignatures: {},
    recentThoughtTexts: ['Pensamento anterior 1'],
  };
}

async function main(): Promise<void> {
  console.log('\n=== Gemini Integration & Cognitive End-to-End Tests ===\n');

  await test('compactReasoningRequestForAI resume histórico grande sem enviar todas as experiências', () => {
    const mind = new CocoMind();
    for (let i = 0; i < 60; i++) {
      mind.recordExperience({
        type: 'observation',
        description: `Experiência ${i}`,
        importance: 50,
        intensity: 40,
      });
    }
    const repo = new InMemoryGraphRepository();
    const req = buildSampleRequest(mind, repo);
    const compacted = compactReasoningRequestForAI(req);

    assert(compacted.recentExperiences.length <= 8, 'limita experiências enviadas ao Gemini');
    assert(compacted.availableTargets.length >= 8, 'inclui lista real de alvos do mapa');
    assert(compacted.memoryGraph.relatedNodes.length > 0, 'inclui nós do grafo de memória');
  });

  await test('sanitizeCentralReasoningResponse bloqueia IDs inventados, alvos inválidos e conclusão prematura', () => {
    const mind = new CocoMind();
    const inv = mind.startInvestigation({
      topic: 'Ponte do Riacho',
      question: 'Por que as tábuas brilham?',
    });
    const q = mind.addOpenQuestion({ question: 'O brilho vem dos vagalumes?' });
    const goal = mind.createGoal({ description: 'Observar a ponte', reason: 'Teste', priority: 70 });
    const repo = new InMemoryGraphRepository();
    const req = buildSampleRequest(mind, repo);

    const sanitized = sanitizeCentralReasoningResponse(
      {
        thoughtText: 'Vou checar a ponte com cuidado.',
        thoughtSignature: 'test:sanitize',
        answeredQuestion: { questionId: 'id-falso-999', answer: 'não deve passar' },
        investigationAction: {
          mode: 'complete',
          investigationId: inv.id,
          topic: 'Ponte do Riacho',
          finding: 'Primeira observação',
        },
        goalAction: {
          mode: 'complete',
          goalId: 'goal-inexistente',
        },
        intention: {
          type: 'investigate_target',
          summary: 'Ir até coordenada inventada',
          reason: 'Teste de segurança',
          priority: 82,
          targetId: 'castelo-secreto-que-nao-existe',
        },
        memoryInsight: {
          title: 'Registro Ponte',
          summary: 'Conectando à memória real.',
          nodeType: 'discovery',
          tags: ['ponte'],
          linkToNodeIds: [repo.getState().nodes[0].id, 'node-inventado-xyz'],
        },
      },
      req,
    );

    assertEq(sanitized.answeredQuestion, undefined, 'rejeita questionId inexistente');
    assertEq(sanitized.goalAction, undefined, 'rejeita goalId inexistente');
    assertEq(sanitized.investigationAction?.mode, 'advance', 'impede concluir investigação sem achados prévios');
    assertEq(sanitized.intention?.targetId, null, 'descarta targetId fora dos alvos válidos do mundo');
    assertEq(
      sanitized.memoryInsight?.linkToNodeIds?.length,
      1,
      'mantém apenas linkToNodeIds existentes no contexto do grafo',
    );
    assert(q.id.length > 0 && goal.id.length > 0, 'entidades locais íntegras');
  });

  await test('GeminiIntelligenceAdapter usa backend Gemini como principal e atualiza mente, grafo e autonomia', async () => {
    const nav = new WorldNavigationMap();
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const nodesBefore = repo.getState().nodes.length;
    let fetchCalls = 0;
    let capturedBody = '';

    const mockFetch: typeof fetch = async (_url, init) => {
      fetchCalls += 1;
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          ok: true,
          model: 'gemini-4-hydrogen',
          reasoning: {
            thoughtText: 'Quero investigar as anotações antigas no quadro perto da cabana!',
            thoughtSignature: 'gemini:quadro-de-campo',
            hypothesis: 'O quadro pode ter pistas sobre o brilho do riacho.',
            newCuriosity: {
              topic: 'Quadro de Anotações',
              context: 'Conexão com o brilho dos vagalumes',
              importance: 78,
            },
            investigationAction: {
              mode: 'start',
              topic: 'Quadro de Anotações',
              question: 'Que anotações existem no quadro sobre os vagalumes?',
              hypothesis: 'Mapas desenhados indicam trilhas luminosas.',
              progressDelta: 20,
            },
            goalAction: {
              mode: 'create',
              description: 'Checar o Quadro de Anotações',
              reason: 'Decisão central do Gemini',
              priority: 84,
              relatedTopic: 'Quadro de Anotações',
            },
            intention: {
              type: 'investigate_target',
              summary: 'Ir observar o Quadro de Anotações',
              reason: 'Pista ligada às memórias do riacho',
              priority: 85,
              targetId: 'quadro-de-campo',
              topicHint: 'Quadro de Anotações',
              expiresAfterCycles: 4,
            },
            memoryInsight: {
              title: 'Hipótese sobre o Quadro de Campo',
              summary: 'Relação possível entre anotações do quadro e os vagalumes.',
              nodeType: 'hypothesis',
              tags: ['quadro', 'gemini'],
              linkToNodeIds: [repo.getState().nodes[0].id],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const adapter = new GeminiIntelligenceAdapter({
      fetchImpl: mockFetch,
      minExternalIntervalMs: 0,
      urgentBypassMinIntervalMs: 0,
    });

    const cog = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: adapter,
    });

    const result = await cog.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    assertEq(fetchCalls, 1, 'chamou endpoint backend do Gemini');
    assert(capturedBody.includes('availableTargets'), 'enviou payload compactado');
    assertEq(adapter.getStatus().activeSource, 'gemini', 'fonte ativa confirmada como gemini');
    assertEq(result.startedInvestigationIds.length, 1, 'iniciou investigação via Gemini');
    assert(repo.getState().nodes.length > nodesBefore, 'gravou nó de memória no grafo');

    // Agora autonomia física executa a intenção escolhida pelo Gemini via A* existente
    const engine = new CocoAutonomyEngine({
      navigationMap: nav,
      mind,
      cognitiveBridge: cog,
      seed: 31,
    });

    let approachedQuadro = false;
    for (let i = 0; i < 120; i++) {
      const snap = engine.step(0.05);
      if (snap.behaviorState === 'approaching_interest' && snap.currentTargetId === 'quadro-de-campo') {
        approachedQuadro = true;
        break;
      }
    }
    assert(approachedQuadro, 'autonomia obedeceu à intenção do Gemini e navegou para quadro-de-campo via A*');
  });

  await test('fallback automático e contínuo para inteligência local quando offline, 503 ou timeout', async () => {
    let nowMs = 10_000;
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();

    // 1) Modo offline -> fallback imediato sem chamar fetch
    let calledWhileOffline = 0;
    const offlineAdapter = new GeminiIntelligenceAdapter({
      isOnline: () => false,
      now: () => nowMs,
      fetchImpl: async () => {
        calledWhileOffline += 1;
        return new Response('{}', { status: 200 });
      },
    });
    const cogOffline = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: offlineAdapter,
    });
    const rOffline = await cogOffline.runCycle({ kind: 'light' });
    assertEq(calledWhileOffline, 0, 'não tenta rede quando offline');
    assertEq(offlineAdapter.getStatus().activeSource, 'local-fallback', 'opera em fallback local offline');
    assert(rOffline.thought !== null && rOffline.intention !== null, 'continua pensando normalmente offline');

    // 2) Erro HTTP 503 (sem chave no servidor) -> fallback + backoff sem travar
    let calls503 = 0;
    const unconfiguredAdapter = new GeminiIntelligenceAdapter({
      now: () => nowMs,
      minExternalIntervalMs: 0,
      backoffOnFailureMs: 5000,
      fetchImpl: async () => {
        calls503 += 1;
        return new Response(
          JSON.stringify({ ok: false, errorCode: 'GEMINI_API_KEY_NOT_CONFIGURED' }),
          { status: 503 },
        );
      },
    });
    const cog503 = new CocoCognitiveEngine({
      mind: new CocoMind(),
      memoryRepository: new InMemoryGraphRepository(),
      intelligencePort: unconfiguredAdapter,
      thoughtDedupeWindowCycles: 1,
    });
    const r1 = await cog503.runCycle({ kind: 'deep' });
    const r2 = await cog503.runCycle({ kind: 'deep' });
    assertEq(calls503, 1, 'respeita backoff após 503 sem flood de rede');
    assertEq(unconfiguredAdapter.getStatus().activeSource, 'local-fallback', 'fallback assumiu após 503');
    assert(r1.thought !== null && r2.intention !== null, 'ciclos seguem normalmente em fallback');

    // 3) Timeout (AbortController) -> aborta e responde via fallback local
    const slowAdapter = new GeminiIntelligenceAdapter({
      now: () => nowMs,
      timeoutMs: 1000,
      minExternalIntervalMs: 0,
      fetchImpl: async (_url, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      },
    });
    const cogTimeout = new CocoCognitiveEngine({
      mind: new CocoMind(),
      intelligencePort: slowAdapter,
    });
    const rTimeout = await cogTimeout.runCycle({ kind: 'light' });
    assertEq(slowAdapter.getStatus().lastFallbackReason, 'timeout', 'detecta timeout com segurança');
    assert(rTimeout.thought !== null, 'devolve pensamento válido via fallback mesmo após timeout');
  });

  await test('correções de integração: explore_novelty com targetId, observe_focus e sem investigações duplicadas', async () => {
    const nav = new WorldNavigationMap();
    const mind = new CocoMind();

    // Duas experiências iguais de descoberta no CocoMind NÃO duplicam investigação
    mind.recordExperience({
      type: 'discovery',
      description: 'Observou a ponte',
      involvedObject: 'Ponte do Riacho',
      importance: 62,
      intensity: 58,
    });
    mind.recordExperience({
      type: 'discovery',
      description: 'Observou a ponte outra vez',
      involvedObject: 'Ponte do Riacho',
      importance: 62,
      intensity: 58,
    });
    const ponteInvs = mind
      .getInterests()
      .investigations.filter((i) => i.topic.toLowerCase().includes('ponte'));
    assertEq(ponteInvs.length, 1, 'não duplica investigação do mesmo tópico no CocoMind');

    // explore_novelty com targetId deve guiar CocoAutonomyEngine até o marco escolhido
    const cogExplore = new CocoCognitiveEngine({
      mind: new CocoMind(),
      intelligencePort: {
        mode: 'external-ai',
        modelLabel: 'mock-explore',
        reasonCycle: () => ({
          thoughtText: 'Quero explorar a margem iluminada pelos vagalumes!',
          thoughtSignature: 'explore:margem-vagalumes',
          intention: {
            type: 'explore_novelty',
            summary: 'Explorar Margem dos Vagalumes',
            reason: 'Curiosidade espontânea',
            priority: 56,
            targetId: 'margem-vagalumes',
          },
        }),
      },
    });
    await cogExplore.runCycle({ kind: 'light' });
    const guidance = cogExplore.getAutonomyGuidance();
    assertEq(guidance?.preferInterestVisit, true, 'explore_novelty com targetId ativa visita guiada');
    assertEq(guidance?.preferredTargetId, 'margem-vagalumes', 'mantém targetId na orientação');

    const engine = new CocoAutonomyEngine({
      navigationMap: nav,
      cognitiveBridge: cogExplore,
      seed: 9,
    });
    let wentToBank = false;
    for (let i = 0; i < 120; i++) {
      const snap = engine.step(0.05);
      if (snap.behaviorState === 'approaching_interest' && snap.currentTargetId === 'margem-vagalumes') {
        wentToBank = true;
        break;
      }
    }
    assert(wentToBank, 'CocoAutonomyEngine executou explore_novelty com targetId e prioridade 56');

    // observe_focus mantém observação consciente uma vez por intenção sem travar
    const cogObserve = new CocoCognitiveEngine({
      mind: new CocoMind(),
      intelligencePort: {
        mode: 'external-ai',
        modelLabel: 'mock-observe',
        reasonCycle: () => ({
          thoughtText: 'Vou parar um instante e observar com atenção.',
          thoughtSignature: 'observe:calmo',
          intention: {
            type: 'observe_focus',
            summary: 'Observando detalhes da clareira com calma',
            reason: 'Foco de observação consciente',
            priority: 72,
            targetId: null,
          },
        }),
      },
    });
    await cogObserve.runCycle({ kind: 'light' });
    assertEq(cogObserve.getAutonomyGuidance()?.preferObserve, true, 'sinaliza preferObserve');
    const engineObs = new CocoAutonomyEngine({
      navigationMap: nav,
      cognitiveBridge: cogObserve,
      seed: 12,
    });
    let sawCognitiveObserveText = false;
    let exitedObserveLater = false;
    for (let i = 0; i < 200; i++) {
      const snap = engineObs.step(0.05);
      if (snap.currentActionText.includes('Observando detalhes da clareira')) {
        sawCognitiveObserveText = true;
      }
      if (sawCognitiveObserveText && snap.behaviorState !== 'observing') {
        exitedObserveLater = true;
        break;
      }
    }
    assert(sawCognitiveObserveText, 'CocoAutonomyEngine aplicou observe_focus');
    assert(exitedObserveLater, 'CocoAutonomyEngine não ficou preso em observe_focus');
  });

  await test('persistência entre reinícios e carregamento de grafo no CocoMindPersistence', async () => {
    let graphLoaded = false;
    const savedRepoState = new InMemoryGraphRepository().getState();
    const m1 = new PersistentCocoMind();
    let storedMind = m1.getState();

    const persistence = new CocoMindPersistence(m1, {
      repository: {
        getState: () => savedRepoState,
        getNeighbors: () => ({ centerNode: null, connectedNodes: [], edges: [] }),
        addNode: () => savedRepoState,
        addEdge: () => savedRepoState,
        loadMindState: async () => storedMind,
        saveMindState: async (s) => {
          storedMind = s;
        },
        appendExperience: async () => ({
          node: savedRepoState.nodes[0],
          edges: [],
        }),
        loadGraphState: async () => {
          graphLoaded = true;
          return savedRepoState;
        },
      } as unknown as Parameters<typeof CocoMindPersistence['prototype']['getRepository']>[never],
    });
    await persistence.ready;
    assert(graphLoaded, 'CocoMindPersistence.init carrega também o grafo quando loadGraphState está disponível');
    persistence.dispose();

    // Experiência pré-reinício influencia decisão pós-reinício via GeminiIntelligenceAdapter
    const mindBefore = new CocoMind();
    mindBefore.addInterest({
      topic: 'Margem dos Vagalumes',
      context: 'Vagalumes piscaram em ritmo constante ontem',
      importance: 82,
      status: 'dormant',
    });
    const savedMindSnapshot = mindBefore.getState();

    const mindAfter = new CocoMind();
    mindAfter.restoreState(savedMindSnapshot);
    let sawDormantInterestInPayload = false;
    const cogAfter = new CocoCognitiveEngine({
      mind: mindAfter,
      memoryRepository: new InMemoryGraphRepository(),
      intelligencePort: new GeminiIntelligenceAdapter({
        minExternalIntervalMs: 0,
        fetchImpl: async (_url, init) => {
          const bodyText = String(init?.body ?? '');
          sawDormantInterestInPayload = bodyText.includes('Margem dos Vagalumes');
          return new Response(
            JSON.stringify({
              ok: true,
              model: 'gemini-4-hydrogen',
              reasoning: {
                thoughtText: 'Lembrei da Margem dos Vagalumes e quero voltar lá!',
                thoughtSignature: 'revisit:margem-vagalumes',
                intention: {
                  type: 'revisit_interest',
                  summary: 'Revisitar Margem dos Vagalumes',
                  reason: 'Memória restaurada após reiniciar o jogo',
                  priority: 75,
                  targetId: 'margem-vagalumes',
                  allowRevisit: true,
                },
              },
            }),
            { status: 200 },
          );
        },
      }),
    });

    const deepAfterRestart = await cogAfter.runCycle({ kind: 'deep', trigger: 'resumption' });
    assert(sawDormantInterestInPayload, 'memória restaurada após reinício chega ao raciocínio Gemini');
    assertEq(deepAfterRestart.intention?.targetId, 'margem-vagalumes', 'decisão pós-reinício reflete memória anterior');
  });

  await test('reasonCocoWithGemini sem GEMINI_API_KEY falha com 503 seguro sem vazar chave', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const mind = new CocoMind();
      const repo = new InMemoryGraphRepository();
      const compacted = compactReasoningRequestForAI(buildSampleRequest(mind, repo));
      const res = await reasonCocoWithGemini(compacted);
      assertEq(res.ok, false, 'não finge sucesso sem GEMINI_API_KEY');
      assertEq(res.status, 503, 'retorna HTTP 503 claro');
      assertEq(res.errorCode, 'GEMINI_API_KEY_NOT_CONFIGURED', 'código de erro seguro');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal nos testes Gemini:', err);
  process.exitCode = 1;
});
