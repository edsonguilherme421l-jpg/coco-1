/**
 * Testes do motor cognitivo central do Coco (Etapa 1).
 * Offline; determinístico; sem chamadas externas de IA; sem alterações na navegação.
 */
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import {
  COGNITIVE_CYCLE_PHASES,
  CocoCognitiveEngine,
  LocalRuleBasedIntelligence,
  type CentralReasoningRequest,
  type CentralReasoningResponse,
  type CocoCentralIntelligencePort,
} from '../src/personagem/cognitive';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import { PersistentCocoMind, CocoMindPersistence } from '../src/personagem/mind/cocoMindPersistence';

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

function assertDeep(a: unknown, b: unknown, msg: string): void {
  const sa = JSON.stringify(a);
  const sb = JSON.stringify(b);
  if (sa !== sb) {
    throw new Error(`${msg} — esperado ${sb}, recebido ${sa}`);
  }
}

async function main(): Promise<void> {
  console.log('\n=== CocoCognitiveEngine — Etapa 1 (motor cognitivo central) ===\n');

  await test('executa ciclo de 7 fases com iniciativa própria e sem IA externa', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const cog = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
    });

    assertEq(cog.getIntelligencePort().mode, 'local-fallback', 'opera em fallback local');
    const result = await cog.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });

    assertDeep(result.phasesExecuted, COGNITIVE_CYCLE_PHASES, 'todas as 7 fases executadas');
    assertEq(result.skippedReason, undefined, 'ciclo executado normalmente');
    assert(result.thought !== null && result.thought.text.length > 0, 'gera pensamento próprio');
    assert(result.intention !== null, 'produz intenção cognitiva');
    assert(mind.getGoals().length > 0, 'cria objetivo próprio no CocoMind');
    assert(mind.getInterests().openQuestions.length > 0 || mind.getInterests().curiosities.length > 0, 'gera curiosidade ou pergunta aberta');
  });

  await test('cria, atualiza e evita duplicação excessiva de objetivos e perguntas', async () => {
    const mind = new CocoMind();
    const cog = new CocoCognitiveEngine({ mind, maxActiveGoals: 3 });

    cog.perceiveDiscovery({
      topic: 'Quadro de Anotações',
      description: 'Desenhos novos mostram símbolos perto da ponte.',
      zoneLabel: 'Canto de Estudos',
      targetId: 'quadro-de-campo',
    });
    const c1 = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });
    assert(c1.createdGoalIds.length === 1, 'cria objetivo inicial da descoberta');
    assert(c1.startedInvestigationIds.length === 1, 'inicia investigação da descoberta');
    assert(c1.raisedQuestionIds.length === 1, 'cria pergunta em aberto');

    // Segunda descoberta no mesmo tópico avança a investigação e não duplica
    cog.perceiveDiscovery({
      topic: 'Quadro de Anotações',
      description: 'As marcas no canto apontam para a trilha leste.',
      zoneLabel: 'Canto de Estudos',
      targetId: 'quadro-de-campo',
    });
    const c2 = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });
    assertEq(c2.startedInvestigationIds.length, 0, 'não duplica investigação no mesmo tópico');
    assert(c2.progressedInvestigationIds.length === 1, 'avança investigação existente');
    assert(c2.updatedGoalIds.length >= 1, 'atualiza progresso do objetivo existente');
  });

  await test('continuidade de investigações: prioriza andamento, responde pergunta e gera novo objetivo ao concluir', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const cog = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    const inv = mind.startInvestigation({
      topic: 'Lanterna da Cabana',
      question: 'Por que a lanterna pisca mais forte ao entardecer?',
      hypothesis: 'O vento pode mexer no suporte perto da varanda.',
    });
    mind.addInvestigationFinding(inv.id, 'Vidro limpo e chama estável sem vento.');
    mind.updateInvestigation(inv.id, { progress: 62 });
    const q = mind.addOpenQuestion({
      question: 'Por que a Lanterna da Cabana muda de brilho?',
      context: 'Lanterna da Cabana',
    });

    cog.perceiveDiscovery({
      topic: 'Lanterna da Cabana',
      description: 'Percebi um pequeno refletor atrás da lanterna.',
      zoneLabel: 'Varanda da Cabana',
      targetId: 'cabana-troncos',
    });
    const cycle = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });

    assert(cycle.completedInvestigationIds.includes(inv.id), 'conclui investigação em andamento ao acumular evidências');
    assert(cycle.answeredQuestionIds.includes(q.id), 'responde pergunta aberta relacionada');
    assert(cycle.createdGoalIds.length >= 1, 'cria novo objetivo desdobrado a partir da descoberta');
    assert(cycle.recordedMemoryNodeIds.length >= 1, 'registra descoberta no grafo de memória');

    const updatedQ = mind.getInterests().openQuestions.find((x) => x.id === q.id);
    assertEq(updatedQ?.status, 'answered', 'pergunta marcada como respondida no CocoMind');
  });

  await test('aprende com conversas e experimentos registrando experiências e nós ligados', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const initialNodesCount = repo.getState().nodes.length;
    const cog = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    cog.perceiveConversation({
      topic: 'Ponte do Riacho',
      summary: 'O robô mencionou que as tábuas da ponte ficam úmidas perto da correnteza.',
      speaker: 'Robô da Clareira',
    });
    const convCycle = await cog.runCycle({ kind: 'reactive', trigger: 'conversation' });
    assert(convCycle.learnedNotes.length > 0, 'conversa gera aprendizado');

    cog.perceiveExperiment({
      topic: 'Correnteza do Riacho',
      outcome: 'Folhas soltas giram em redemoinho perto da pedra central.',
      zoneLabel: 'Margem do Riacho',
    });
    const expCycle = await cog.runCycle({ kind: 'reactive', trigger: 'experiment' });
    assert(expCycle.learnedNotes.length > 0, 'experimento gera aprendizado');
    assert(mind.getExperiences().length >= 2, 'experiências registradas no CocoMind');
    assert(repo.getState().nodes.length > initialNodesCount, 'grafo de memória recebeu novos nós de conhecimento/descoberta');
  });

  await test('agendador contínuo: não roda raciocínio a cada frame, respeita intervalos e pensa durante observação', async () => {
    const mind = new CocoMind();
    let reasonCalls = 0;
    const spyPort: CocoCentralIntelligencePort = {
      mode: 'local-fallback',
      modelLabel: 'spy-local',
      reasonCycle: (req: CentralReasoningRequest): CentralReasoningResponse => {
        reasonCalls += 1;
        return new LocalRuleBasedIntelligence().reasonCycle(req);
      },
    };

    const cog = new CocoCognitiveEngine({
      mind,
      intelligencePort: spyPort,
      lightCycleIntervalSec: 4,
      deepCycleIntervalSec: 10,
    });

    // Vários frames pequenos (1s total) -> nenhum raciocínio pesado por frame
    for (let i = 0; i < 60; i++) {
      const pending = cog.tick(0.016, { behaviorState: 'exploring' });
      if (pending) await pending;
    }
    assertEq(reasonCalls, 0, 'nenhum ciclo pesado executado durante 0.96s de frames curtos');

    // Atinge ciclo leve observando (sem interação do jogador)
    for (let i = 0; i < 70; i++) {
      const pending = cog.tick(0.05, { behaviorState: 'observing', playerSilentSeconds: 20 });
      if (pending) await pending;
    }
    assertEq(reasonCalls, 1, 'dispara pensamento leve mesmo observando e sem interação');
    assertEq(cog.getLastCycleResult()?.kind, 'light', 'primeiro ciclo agendado é light');

    // Continua observando até completar intervalo profundo (10s totais)
    for (let i = 0; i < 120; i++) {
      const pending = cog.tick(0.05, { behaviorState: 'observing', playerSilentSeconds: 26 });
      if (pending) await pending;
    }
    assert(reasonCalls >= 2, 'dispara reflexão profunda no intervalo maior');
    assert(
      cog.getRecentThoughts().some((t) => t.cycleKind === 'deep'),
      'reflexão profunda registrada durante observação/inatividade',
    );
  });

  await test('antecipação por evento importante, deduplicação e fila limitada', async () => {
    const mind = new CocoMind();
    const cog = new CocoCognitiveEngine({
      mind,
      lightCycleIntervalSec: 20,
      deepCycleIntervalSec: 60,
      minReactiveCooldownSec: 0.5,
      maxPendingTriggers: 4,
      thoughtDedupeWindowCycles: 5,
    });

    // Flood de eventos parecidos + eventos diferentes -> fila permanece limitada
    for (let i = 0; i < 12; i++) {
      cog.perceiveEvent({
        kind: 'world_event',
        title: `Som ${i % 6}`,
        topic: `tópico-${i % 6}`,
        description: `Evento ${i}`,
        urgent: i === 11,
      });
    }
    assert(cog.getPendingTriggerCount() <= 4, 'fila de gatilhos nunca cresce infinitamente');

    // Antecipa ciclo reativo após apenas 0.6s (< 20s do ciclo leve)
    const reactivePromise = cog.tick(0.6);
    assert(reactivePromise !== null, 'evento urgente antecipa ciclo cognitivo antes do intervalo leve');
    const reactiveResult = await reactivePromise!;
    assertEq(reactiveResult.kind, 'reactive', 'tipo do ciclo antecipado é reactive');

    // Deduplicação de pensamento idêntico em porta estática
    const staticCog = new CocoCognitiveEngine({
      mind: new CocoMind(),
      thoughtDedupeWindowCycles: 4,
      intelligencePort: {
        mode: 'local-fallback',
        modelLabel: 'static-dup-test',
        reasonCycle: () => ({
          thoughtText: 'Mesmo pensamento repetido.',
          thoughtSignature: 'sig-repetida',
        }),
      },
    });
    const first = await staticCog.runCycle({ kind: 'light' });
    const second = await staticCog.runCycle({ kind: 'light' });
    assertEq(first.skippedReason, undefined, 'primeiro pensamento é aceito');
    assertEq(second.skippedReason, 'cooldown_or_duplicate', 'pensamento idêntico consecutivo é evitado');
    const texts = staticCog.getRecentThoughts().map((t) => t.text);
    assertEq(texts.filter((t) => t === 'Mesmo pensamento repetido.').length, 1, 'não duplica o mesmo texto');
    assert(texts.length >= 2 && texts[0] !== 'Mesmo pensamento repetido.', 'ciclo duplicado gera pensamento leve do momento');
  });

  await test('bloqueio de concorrência: impede ciclos cognitivos simultâneos com porta assíncrona lenta', async () => {
    const mind = new CocoMind();
    let inFlight = 0;
    let maxConcurrent = 0;
    let releaseReasoning!: () => void;

    const slowAsyncPort: CocoCentralIntelligencePort = {
      mode: 'external-ai',
      modelLabel: 'mock-async-ai',
      reasonCycle: async () => {
        inFlight += 1;
        maxConcurrent = Math.max(maxConcurrent, inFlight);
        await new Promise<void>((resolve) => {
          releaseReasoning = resolve;
        });
        inFlight -= 1;
        return {
          thoughtText: 'Resposta assíncrona concluída com segurança.',
          thoughtSignature: 'async-ok',
        };
      },
    };

    const cog = new CocoCognitiveEngine({
      mind,
      intelligencePort: slowAsyncPort,
      lightCycleIntervalSec: 1,
    });

    const p1 = cog.runCycle({ kind: 'deep' });
    assertEq(cog.isCycleRunning(), true, 'sinaliza ciclo em andamento');

    // Tentativas simultâneas enquanto p1 está aberto
    const p2 = await cog.runCycle({ kind: 'light' });
    const tickDuringFlight = cog.tick(2.0);
    assertEq(p2.skippedReason, 'already_running', 'segunda chamada simultânea é bloqueada');
    assertEq(tickDuringFlight, null, 'tick não dispara ciclo paralelo enquanto há execução ativa');

    releaseReasoning();
    const r1 = await p1;
    assertEq(r1.skippedReason, undefined, 'primeiro ciclo conclui normalmente');
    assertEq(maxConcurrent, 1, 'nunca executa mais de um ciclo por vez');
    assertEq(cog.isCycleRunning(), false, 'libera lock ao finalizar');
  });

  await test('pausa, retomada e reconstrução após reinício preservando estado e pendências', async () => {
    const mind1 = new CocoMind();
    const cog1 = new CocoCognitiveEngine({
      mind: mind1,
      lightCycleIntervalSec: 5,
      deepCycleIntervalSec: 15,
    });

    cog1.perceiveDiscovery({
      topic: 'Cogumelos do Bosque',
      description: 'Esporos brilham levemente sob a sombra.',
      targetId: 'flora-cogumelos',
    });
    await cog1.runCycle({ kind: 'reactive', trigger: 'discovery' });

    // Enfileira novo evento e pausa no meio
    cog1.perceiveEvent({
      kind: 'observation',
      title: 'Folha brilhante',
      topic: 'Cogumelos do Bosque',
      description: 'Uma folha caiu perto dos cogumelos.',
      urgent: true,
    });
    cog1.pause();
    assertEq(cog1.tick(10), null, 'enquanto pausado não avança ciclos');

    const mindSnapshot = mind1.getState();
    const cogSnapshot = cog1.exportState();

    // Simula reinício do jogo: restaura CocoMind + restaura CocoCognitiveEngine
    const mind2 = new CocoMind();
    mind2.restoreState(mindSnapshot);

    const cog2 = new CocoCognitiveEngine({
      mind: mind2,
      lightCycleIntervalSec: 5,
      deepCycleIntervalSec: 15,
    });
    cog2.restoreState(cogSnapshot);
    cog2.resume();

    assertEq(cog2.getPendingTriggerCount(), 1, 'evento pendente preservado após reinício');
    assert(cog2.getActiveIntention() !== null, 'intenção ativa preservada após retomada');

    const resumedCycle = cog2.tick(1.6);
    assert(resumedCycle !== null, 'retoma processamento de pensamentos pendentes após resume');
    await resumedCycle;
    assert(
      cog2.getSnapshot().cycleCount > cogSnapshot.cycleCount,
      'contador cognitivo avança continuamente após retomada',
    );

    // Mesmo sem snapshot cognitivo (apenas CocoMind restaurado), reconstrói foco pendente
    const cogFromMindOnly = new CocoCognitiveEngine({ mind: mind2 });
    assert(
      cogFromMindOnly.getActiveIntention() !== null,
      'reconstrói intenção inicial a partir de investigações/objetivos restaurados do CocoMind',
    );
  });

  await test('integração mínima com CocoAutonomyEngine e PersistentCocoMind sem quebrar navegação', async () => {
    const nav = new WorldNavigationMap();
    const { mind, persistence } = (() => {
      const m = new PersistentCocoMind();
      const p = new CocoMindPersistence(m, { repository: null });
      m.setPersistence(p);
      return { mind: m, persistence: p };
    })();
    await persistence.ready;

    const cog = new CocoCognitiveEngine({
      mind,
      lightCycleIntervalSec: 2,
      deepCycleIntervalSec: 6,
    });
    const engine = new CocoAutonomyEngine({
      navigationMap: nav,
      mind,
      cognitiveBridge: cog,
      seed: 42,
    });

    for (let i = 0; i < 160; i++) {
      const snap = engine.step(0.05);
      const pending = cog.tick(0.05, {
        behaviorState: snap.behaviorState,
                zoneLabel: snap.zoneLabel,
      });
      if (pending) await pending;
      assert(Number.isFinite(snap.x) && Number.isFinite(snap.z), 'posição física válida');
    }

    assert(cog.getSnapshot().cycleCount >= 2, 'motor cognitivo ciclou integrado à autonomia');
    assert(mind.getGoals().length >= 1, 'objetivos criados durante execução integrada');
    persistence.dispose();
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal no teste cognitivo', err);
  process.exitCode = 1;
});
