/**
 * Testes integrados do provedor alternativo OpenRouter + prioridade Gemini -> OpenRouter -> Fallback local.
 * Executa offline com mocks determinísticos; sem consumir cota externa repetidamente.
 */
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import {
  CocoCognitiveEngine,
  GeminiIntelligenceAdapter,
  OpenRouterIntelligenceAdapter,
  compactReasoningRequestForAI,
  type CentralReasoningRequest,
} from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import {
  DEFAULT_OPENROUTER_MODEL,
  compactPayloadForOpenRouter,
  isOpenRouterServerConfigured,
  parseJsonObjectFromModelText,
  reasonCocoWithOpenRouter,
  resolveOpenRouterModel,
} from '../server/openrouterReasoner';
import { createCocoReasonOrchestrator } from '../server/providerOrchestrator';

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
    cycleNumber: 3,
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
      curiosityPercent: 78,
    },
    activeIntention: null,
    recentThoughtSignatures: {},
    recentThoughtTexts: [],
  };
}

async function main(): Promise<void> {
  console.log('\n=== OpenRouter Integration & Multi-Provider Fallback Tests ===\n');

  await test('resolveOpenRouterModel só aceita a allowlist de modelos gratuitos', () => {
    const prevModel = process.env.OPENROUTER_MODEL;
    delete process.env.OPENROUTER_MODEL;
    try {
      assertEq(resolveOpenRouterModel(), DEFAULT_OPENROUTER_MODEL, 'padrão deve ser openrouter/free');
      process.env.OPENROUTER_MODEL = 'google/gemma-4-31b-it:free';
      assertEq(
        resolveOpenRouterModel(),
        'google/gemma-4-31b-it:free',
        'respeita OPENROUTER_MODEL dentro da allowlist gratuita',
      );
      process.env.OPENROUTER_MODEL = 'openai/gpt-5';
      assertEq(
        resolveOpenRouterModel(),
        DEFAULT_OPENROUTER_MODEL,
        'modelo pago no env é ignorado e cai no padrão gratuito',
      );
      delete process.env.OPENROUTER_MODEL;
      assertEq(
        resolveOpenRouterModel('anthropic/claude-opus-4'),
        DEFAULT_OPENROUTER_MODEL,
        'modelo caro pedido pelo cliente é ignorado',
      );
      assertEq(
        resolveOpenRouterModel('google/gemma-4-31b-it:free'),
        'google/gemma-4-31b-it:free',
        'modelo gratuito da allowlist continua aceito',
      );
    } finally {
      if (prevModel !== undefined) process.env.OPENROUTER_MODEL = prevModel;
      else delete process.env.OPENROUTER_MODEL;
    }
  });

  await test('reasonCocoWithOpenRouter sem OPENROUTER_API_KEY falha com 503 seguro sem vazar segredo', async () => {
    const prevKey = process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    try {
      assertEq(isOpenRouterServerConfigured(), false, 'detecta ausência sem expor valor');
      const mind = new CocoMind();
      const repo = new InMemoryGraphRepository();
      const compacted = compactReasoningRequestForAI(buildSampleRequest(mind, repo));
      const res = await reasonCocoWithOpenRouter(compacted);
      assertEq(res.ok, false, 'não finge sucesso sem chave');
      assertEq(res.status, 503, 'retorna HTTP 503 seguro');
      assertEq(res.errorCode, 'OPENROUTER_API_KEY_NOT_CONFIGURED', 'errorCode esperado');
    } finally {
      if (prevKey !== undefined) process.env.OPENROUTER_API_KEY = prevKey;
    }
  });

  await test('reasonCocoWithOpenRouter converte formato OpenAI (incluindo markdown JSON) para formato cognitivo do Coco', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const compacted = compactReasoningRequestForAI(buildSampleRequest(mind, repo));

    let capturedAuthHeader = '';
    let capturedModel = '';
    const mockOpenRouterFetch: typeof fetch = async (_url, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      capturedAuthHeader = headers.Authorization ?? '';
      const reqJson = JSON.parse(String(init?.body ?? '{}')) as { model?: string; messages?: unknown[] };
      capturedModel = reqJson.model ?? '';
      assert(Array.isArray(reqJson.messages) && reqJson.messages.length === 2, 'usa formato chat/completions OpenAI');

      return new Response(
        JSON.stringify({
          model: 'openrouter/free:test-routed',
          choices: [
            {
              message: {
                content:
                  '```json\n' +
                  JSON.stringify({
                    thoughtText: 'Quero atravessar a ponte de madeira e observar o riacho!',
                    thoughtSignature: 'openrouter:ponte-riacho',
                    hypothesis: 'A correnteza traz novos brilhos perto da ponte.',
                    investigationAction: {
                      mode: 'start',
                      topic: 'Ponte do Riacho',
                      question: 'O que brilha sob a ponte de madeira?',
                      progressDelta: 20,
                    },
                    intention: {
                      type: 'investigate_target',
                      summary: 'Ir observar a Ponte do Riacho',
                      reason: 'Resposta convertida via OpenRouter',
                      priority: 82,
                      targetId: 'ponte-riacho',
                      expiresAfterCycles: 3,
                    },
                    memoryInsight: {
                      title: 'Observação via OpenRouter na Ponte',
                      summary: 'Hipótese sobre reflexos perto da ponte.',
                      nodeType: 'hypothesis',
                      tags: ['ponte', 'openrouter'],
                      linkToNodeIds: [repo.getState().nodes[0].id],
                    },
                  }) +
                  '\n```',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const res = await reasonCocoWithOpenRouter(compacted, {
      apiKey: 'test-or-key-only',
      fetchImpl: mockOpenRouterFetch,
    });

    assertEq(capturedModel, 'openrouter/free', 'solicita modelo openrouter/free');
    assert(capturedAuthHeader.startsWith('Bearer '), 'envia Authorization Bearer apenas no servidor');
    assertEq(res.ok, true, 'chamada OpenRouter convertida com sucesso');
    assertEq(res.provider, 'openrouter', 'identifica provedor openrouter');
    assertEq(res.model, 'openrouter/free:test-routed', 'preserva modelo efetivamente retornado');
    assert(parseJsonObjectFromModelText('{"ok":true}')?.ok === true, 'parser JSON direto funciona');
  });

  await test('orquestrador preserva prioridade do Gemini e aciona OpenRouter em falhas 429/503/timeout sem duplicar chamadas', async () => {
    let nowMs = 100_000;
    let geminiCalls = 0;
    let openrouterCalls = 0;
    let geminiShouldFail = true;

    const orchestrator = createCocoReasonOrchestrator({
      now: () => nowMs,
      geminiCooldownMs: 20_000,
      openrouterCooldownMs: 10_000,
      geminiReasoner: async () => {
        geminiCalls += 1;
        if (geminiShouldFail) {
          return {
            ok: false,
            status: 429,
            model: 'gemini-4-hydrogen',
            errorCode: 'RESOURCE_EXHAUSTED',
            message: 'Rate limit',
          };
        }
        return {
          ok: true,
          status: 200,
          model: 'gemini-4-hydrogen',
          reasoning: {
            thoughtText: 'Gemini voltou a responder como provedor principal!',
            thoughtSignature: 'gemini:principal',
            intention: {
              type: 'explore_novelty',
              summary: 'Explorar trilha leste',
              reason: 'Gemini principal',
              priority: 70,
              targetId: 'trilha-leste',
            },
          },
        };
      },
      openrouterReasoner: async () => {
        openrouterCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return {
          ok: true,
          status: 200,
          provider: 'openrouter',
          model: 'openrouter/free',
          reasoning: {
            thoughtText: 'Vou observar os cogumelos dourados enquanto descanso a mente.',
            thoughtSignature: 'or:cogumelos',
            intention: {
              type: 'investigate_target',
              summary: 'Checar Cogumelos Brilhantes',
              reason: 'Fallback externo OpenRouter',
              priority: 76,
              targetId: 'flora-cogumelos',
            },
          },
        };
      },
    });

    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const compacted = compactReasoningRequestForAI(buildSampleRequest(mind, repo));

    // Chamada simultânea idêntica (single-flight) não deve duplicar requisições aos provedores
    const [r1a, r1b] = await Promise.all([orchestrator(compacted), orchestrator(compacted)]);
    assertEq(geminiCalls, 1, 'Gemini chamado apenas 1 vez no mesmo ciclo simultâneo');
    assertEq(openrouterCalls, 1, 'OpenRouter chamado apenas 1 vez no mesmo ciclo simultâneo');
    assertEq(r1a.ok, true, 'OpenRouter assumiu após 429 do Gemini');
    assertEq(r1a.provider, 'openrouter', 'provider=openrouter');
    assertEq(r1a.fallbackUsed, true, 'fallbackUsed=true');
    assertEq(r1a.primaryErrorCode, 'RESOURCE_EXHAUSTED', 'registra erro do provedor primário');
    assertEq(r1b.provider, 'openrouter', 'segunda chamada simultânea reaproveitou mesma promessa');

    // Durante cooldown do Gemini (429 -> >= 60s), próximo ciclo vai direto para OpenRouter sem bombardear Gemini
    nowMs += 5_000;
    const compacted2 = { ...compacted, cycleNumber: 4 };
    const r2 = await orchestrator(compacted2);
    assertEq(geminiCalls, 1, 'respeita cooldown sem martelar Gemini em 429');
    assertEq(openrouterCalls, 2, 'acionou OpenRouter diretamente durante cooldown');
    assertEq(r2.provider, 'openrouter', 'OpenRouter respondeu ciclo 4');

    // Após expirar cooldown, Gemini volta a ser tentado primeiro como provedor principal
    nowMs += 70_000;
    geminiShouldFail = false;
    const compacted3 = { ...compacted, cycleNumber: 5 };
    const r3 = await orchestrator(compacted3);
    assertEq(geminiCalls, 2, 'Gemini volta a ser tentado primeiro após cooldown');
    assertEq(openrouterCalls, 2, 'não chama OpenRouter quando Gemini funciona');
    assertEq(r3.provider, 'gemini', 'Gemini retomou prioridade principal');
    assertEq(r3.fallbackUsed, false, 'fallbackUsed=false quando Gemini responde');
  });

  await test('falha de Gemini + OpenRouter cai para inteligência local sem quebrar ciclo cognitivo nem autonomia', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const nav = new WorldNavigationMap();
    const nodesBefore = repo.getState().nodes.length;

    // 1) Simular resposta do servidor vinda do OpenRouter no GeminiIntelligenceAdapter (mesma CocoCentralIntelligencePort)
    const adapterWithOpenRouterFallback = new GeminiIntelligenceAdapter({
      minExternalIntervalMs: 0,
      urgentBypassMinIntervalMs: 0,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: true,
            provider: 'openrouter',
            model: 'openrouter/free',
            fallbackUsed: true,
            primaryErrorCode: 'RESOURCE_EXHAUSTED',
            reasoning: {
              thoughtText: 'Quero checar o quadro de anotações agora!',
              thoughtSignature: 'or:quadro',
              intention: {
                type: 'investigate_target',
                summary: 'Ir ao Quadro de Anotações',
                reason: 'OpenRouter ativo após 429 do Gemini',
                priority: 82,
                targetId: 'quadro-de-campo',
              },
              memoryInsight: {
                title: 'Pista do Quadro via OpenRouter',
                summary: 'Conexão entre anotações do quadro e o bosque.',
                nodeType: 'thought',
                tags: ['quadro', 'openrouter'],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });

    const cogOR = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      intelligencePort: adapterWithOpenRouterFallback,
    });
    const cycleOR = await cogOR.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    assertEq(adapterWithOpenRouterFallback.getStatus().activeSource, 'openrouter', 'adapter reconhece activeSource=openrouter');
    assertEq(cycleOR.intention?.targetId, 'quadro-de-campo', 'converte intenção do OpenRouter corretamente');
    assert(repo.getState().nodes.length > nodesBefore, 'grava insight no grafo de memória existente');

    const autonomy = new CocoAutonomyEngine({
      navigationMap: nav,
      mind,
      cognitiveBridge: cogOR,
      seed: 19,
    });
    let approachedQuadro = false;
    for (let i = 0; i < 120; i++) {
      const snap = autonomy.step(0.05);
      if (snap.behaviorState === 'approaching_interest' && snap.currentTargetId === 'quadro-de-campo') {
        approachedQuadro = true;
        break;
      }
    }
    assert(approachedQuadro, 'CocoAutonomyEngine executou intenção vinda do OpenRouter sem alterar A*');

    // 2) Simular falha de AMBOS os provedores (Gemini + OpenRouter retornam 503) -> fallback local
    const failingAdapter = new GeminiIntelligenceAdapter({
      minExternalIntervalMs: 0,
      urgentBypassMinIntervalMs: 0,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            ok: false,
            provider: 'openrouter',
            fallbackUsed: true,
            primaryErrorCode: 'RESOURCE_EXHAUSTED',
            errorCode: 'OPENROUTER_UPSTREAM_ERROR',
          }),
          { status: 503 },
        ),
    });

    const cogBothFailed = new CocoCognitiveEngine({
      mind: new CocoMind(),
      memoryRepository: new InMemoryGraphRepository(),
      intelligencePort: failingAdapter,
    });
    const localCycle = await cogBothFailed.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    assertEq(failingAdapter.getStatus().activeSource, 'local-fallback', 'cai para local-fallback quando ambos falham');
    assert(localCycle.thought !== null && localCycle.intention !== null, 'fallback local mantém ciclo ativo');

    // 3) OpenRouterIntelligenceAdapter também alimenta a mesma CocoCentralIntelligencePort e cai no fallback local se offline
    const directOrAdapter = new OpenRouterIntelligenceAdapter({
      isOnline: () => false,
    });
    const cogDirect = new CocoCognitiveEngine({
      mind: new CocoMind(),
      intelligencePort: directOrAdapter,
    });
    const directRes = await cogDirect.runCycle({ kind: 'light' });
    assertEq(directOrAdapter.getStatus().activeSource, 'local-fallback', 'OpenRouterIntelligenceAdapter cai para fallback local offline');
    assert(directRes.thought !== null, 'ciclo segue normalmente');
  });

  await test('plano B enxuto: payload podado, retry sem response_format e diagnóstico HTTP x formato', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const compacted = compactReasoningRequestForAI(buildSampleRequest(mind, repo));
    const pruned = compactPayloadForOpenRouter(compacted);
    assert(
      JSON.stringify(pruned).length < JSON.stringify(compacted).length,
      'payload do plano B deveria ser menor que o completo',
    );
    assert(!('memoryGraph' in pruned), 'grafo detalhado fora do plano B');

    // 502 com response_format -> retry sem controle -> sucesso
    const bodies: any[] = [];
    let calls = 0;
    const flakyFetch: typeof fetch = async (_url, init) => {
      calls += 1;
      bodies.push(JSON.parse(String(init?.body)));
      if (calls === 1) return new Response('upstream', { status: 502 });
      return new Response(
        JSON.stringify({
          model: 'openrouter/free:test',
          choices: [{ message: { content: '{"thoughtText":"O riacho brilha.","thoughtSignature":"riacho:brilho",}' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };
    const recovered = await reasonCocoWithOpenRouter(compacted, {
      apiKey: 'test-key',
      fetchImpl: flakyFetch,
    });
    assertEq(recovered.ok, true, 'retry sem controle deveria recuperar');
    assertEq(calls, 2, 'duas tentativas');
    assert(bodies[0].response_format, '1ª tentativa pede JSON');
    assert(!bodies[1].response_format, '2ª tentativa sem controle');
    assert(!('reasoning' in bodies[0]), 'sem controle reasoning que modelo grátis recusa');
    assert(bodies[0].max_tokens <= 700, 'max_tokens enxuto');
    assertEq(recovered.diagnostic?.attempts, 2, 'diagnóstico conta tentativas');

    // Texto puro fora do formato vira pensamento, não 502
    const plainFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          model: 'openrouter/free:test',
          choices: [{ message: { content: 'Hoje o bosque cheira a chuva boa e quero espiar a ponte.' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    const plain = await reasonCocoWithOpenRouter(compacted, {
      apiKey: 'test-key',
      fetchImpl: plainFetch,
    });
    assertEq(plain.ok, true, 'texto puro aproveitável não pode virar 502');
    assertEq(plain.diagnostic?.recoveredPlainText, true, 'marca recuperação de texto');

    // Falha HTTP de verdade: diagnóstico separa http de formato
    const downFetch: typeof fetch = async () => new Response('down', { status: 503 });
    const down = await reasonCocoWithOpenRouter(compacted, {
      apiKey: 'test-key',
      fetchImpl: downFetch,
    });
    assertEq(down.ok, false, 'upstream fora continua falha honesta');
    assertEq(down.diagnostic?.failureKind, 'http', 'diagnóstico HTTP');
    assertEq(down.diagnostic?.httpStatus, 503, 'status HTTP no diagnóstico');
  });

  console.log(`\n=== Resultado OpenRouter: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal nos testes OpenRouter:', err);
  process.exitCode = 1;
});
