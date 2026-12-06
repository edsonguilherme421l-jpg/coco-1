/**
 * Testes da Etapa 2 — Comportamento orientado por objetivos.
 * Valida integração entre CocoCognitiveEngine, CocoMind, memória e CocoAutonomyEngine
 * usando exclusivamente a navegação e pathfinding A* existentes.
 */
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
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

async function main(): Promise<void> {
  console.log('\n=== Etapa 2 — Comportamento orientado por objetivos ===\n');

  await test('objetivo cognitivo gera intenção executável', async () => {
    const mind = new CocoMind();
    const goal = mind.createGoal({
      description: 'Verificar as anotações novas no Quadro de Anotações',
      reason: 'Pode conter pistas sobre as trilhas do bosque',
      priority: 86,
    });

    const cog = new CocoCognitiveEngine({ mind });
    const cycle = await cog.runCycle({ kind: 'light', trigger: 'manual' });
    const guidance = cog.getAutonomyGuidance();

    assertEq(cog.getIntelligencePort().mode, 'local-fallback', 'opera 100% sem IA externa');
    assert(cycle.intention !== null, 'ciclo gera intenção');
    assert(guidance !== null, 'expõe orientação executável para autonomia');
    assertEq(guidance!.preferredTargetId, 'quadro-de-campo', 'mapeia objetivo para marco real');
    assertEq(guidance!.preferInterestVisit, true, 'sinaliza aproximação ao ponto de interesse');
    assertEq(guidance!.goalId, goal.id, 'vincula intenção ao objetivo prioritário');
  });

  await test('intenção chega corretamente à autonomia e guia deslocamento real via A*', async () => {
    const nav = new WorldNavigationMap();
    const mind = new CocoMind();
    mind.createGoal({
      description: 'Aproximar-se da Cabana dos Troncos para observar a lanterna',
      reason: 'Investigar a luz quente na varanda',
      priority: 88,
    });

    const cog = new CocoCognitiveEngine({
      mind,
      lightCycleIntervalSec: 4,
      deepCycleIntervalSec: 12,
    });
    await cog.runCycle({ kind: 'light' });

    const engine = new CocoAutonomyEngine({
      navigationMap: nav,
      mind,
      cognitiveBridge: cog,
      seed: 17,
    });

    let approachedCabin = false;
    let arrivedCabin = false;

    for (let i = 0; i < 420; i++) {
      const snap = engine.step(0.05);
      if (snap.behaviorState === 'approaching_interest' && snap.currentTargetId === 'cabana-troncos') {
        approachedCabin = true;
      }
      if (snap.behaviorState === 'observing' && snap.currentTargetId === 'cabana-troncos') {
        arrivedCabin = true;
        break;
      }
    }

    assert(approachedCabin, 'autonomia recebeu a intenção e escolheu a Cabana dos Troncos');
    assert(arrivedCabin, 'autonomia navegou pelo A* existente até chegar à Cabana dos Troncos');
  });

  await test('Coco inicia investigação e NÃO conclui apenas ao chegar no 1º destino', async () => {
    const nav = new WorldNavigationMap();
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const cog = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      lightCycleIntervalSec: 3,
      deepCycleIntervalSec: 10,
    });

    // Descoberta inicial desperta curiosidade, pergunta aberta e investigação ativa
    cog.perceiveDiscovery({
      topic: 'Ponte do Riacho',
      description: 'Notei um brilho estranho refletido perto das tábuas da ponte.',
      zoneLabel: 'Travessia da Ponte de Madeira',
      targetId: 'ponte-riacho',
    });
    const c1 = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });

    assertEq(c1.startedInvestigationIds.length, 1, 'inicia nova investigação');
    assert(mind.getInterests().openQuestions.length >= 1, 'formula pergunta aberta');
    assert(mind.getInterests().curiosities.length >= 1, 'registra curiosidade');
    const invAfterStart = mind.getInterests().investigations[0];
    assertEq(invAfterStart.status, 'active', 'investigação inicia ativa (não concluída)');

    // Execução física no mundo até chegar à ponte -> 1ª chegada registra observação mas não conclui sozinha
    const engine = new CocoAutonomyEngine({
      navigationMap: nav,
      mind,
      cognitiveBridge: cog,
      seed: 21,
    });
    for (let i = 0; i < 500; i++) {
      const snap = engine.step(0.05);
      const pending = cog.tick(0.05, {
        behaviorState: snap.behaviorState,
        isResting: snap.behaviorState === 'resting',
        zoneLabel: snap.zoneLabel,
        currentTargetId: snap.currentTargetId,
      });
      if (pending) await pending;
      if (snap.behaviorState === 'observing' && snap.currentTargetId === 'ponte-riacho') {
        // avança 1.6s para processar ciclo reativo da chegada
        for (let k = 0; k < 35; k++) {
          const p = cog.tick(0.05, {
            behaviorState: 'observing',
            currentTargetId: 'ponte-riacho',
          });
          if (p) await p;
        }
        break;
      }
    }

    const invAfterArrival = mind.getInterests().investigations.find((x) => x.id === invAfterStart.id);
    assert(invAfterArrival !== undefined, 'investigação preservada');
    assert(invAfterArrival!.findings.length >= 1, 'observação registrada após chegada');
    assert(
      invAfterArrival!.findings.length >= 2 || invAfterArrival!.status === 'active',
      'não conclui investigação sem evidências suficientes após uma única chegada',
    );
  });

  await test('Coco continua investigação após observação e descoberta atualiza investigação e memória', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const nodesBefore = repo.getState().nodes.length;
    const cog = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    // Investigação já iniciada com 1ª observação e pergunta aberta
    const inv = mind.startInvestigation({
      topic: 'Robô da Clareira',
      question: 'Por que o robô pisca quando os vagalumes passam?',
      hypothesis: 'Sensores de luz podem reagir aos vagalumes.',
    });
    mind.addInvestigationFinding(inv.id, 'Primeira observação: luz do visor piscou ao entardecer.');
    mind.updateInvestigation(inv.id, { progress: 35 });
    const question = mind.addOpenQuestion({
      question: 'Como o Robô da Clareira reage à luz do entardecer?',
      context: 'Robô da Clareira',
    });

    // Sem evento novo, ciclo seguinte continua priorizando a investigação em andamento
    const cCont = await cog.runCycle({ kind: 'light' });
    assertEq(cCont.completedInvestigationIds.length, 0, 'continua em andamento antes da 2ª evidência');
    assert(cCont.progressedInvestigationIds.includes(inv.id), 'avança investigação existente');
    assert(cCont.intention !== null && cCont.intention.type === 'investigate_target', 'define ação para seguir investigando');

    // Nova descoberta traz 2ª evidência real -> conclui investigação, responde pergunta e grava memória
    cog.perceiveDiscovery({
      topic: 'Robô da Clareira',
      description: 'Quando aproximei a lanterna, o visor acendeu no mesmo ritmo.',
      zoneLabel: 'Clareira Oeste',
      targetId: 'robo-companheiro',
    });
    const cFinish = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });

    assert(cFinish.completedInvestigationIds.includes(inv.id), 'conclui investigação após acumular observações');
    assert(cFinish.answeredQuestionIds.includes(question.id), 'responde pergunta aberta relacionada');
    assert(repo.getState().nodes.length > nodesBefore, 'descoberta registrada no grafo de memória');

    // Não repete investigação já concluída ao perceber referência ao mesmo tópico
    cog.perceiveDiscovery({
      topic: 'Robô da Clareira',
      description: 'Passei perto do robô novamente.',
      targetId: 'robo-companheiro',
    });
    const cRepeat = await cog.runCycle({ kind: 'reactive', trigger: 'discovery' });
    assertEq(cRepeat.startedInvestigationIds.length, 0, 'não reinicia investigação já concluída');
  });

  await test('objetivo concluído deixa de orientar o comportamento imediatamente', async () => {
    const nav = new WorldNavigationMap();
    const mind = new CocoMind();
    const goalA = mind.createGoal({
      description: 'Inspecionar a Ponte do Riacho',
      reason: 'Verificar as tábuas',
      priority: 90,
    });
    const goalB = mind.createGoal({
      description: 'Conferir os Cogumelos do Bosque',
      reason: 'Observar musgo novo',
      priority: 68,
    });

    const cog = new CocoCognitiveEngine({ mind });
    await cog.runCycle({ kind: 'light' });
    assertEq(cog.getAutonomyGuidance()?.goalId, goalA.id, 'orienta inicialmente pelo objetivo A');
    assertEq(cog.getAutonomyGuidance()?.preferredTargetId, 'ponte-riacho', 'alvo inicial é a ponte');

    // Conclui o objetivo A -> imediatamente para de orientar por ele e passa ao próximo válido
    mind.completeGoal(goalA.id);
    const afterGuidance = cog.getAutonomyGuidance();
    assert(afterGuidance?.goalId !== goalA.id, 'objetivo concluído deixa de orientar imediatamente');
    assertEq(afterGuidance?.goalId, goalB.id, 'assume próximo objetivo ativo pendente');
    assertEq(afterGuidance?.preferredTargetId, 'flora-cogumelos', 'alvo muda para os cogumelos');

    // Conclui também o objetivo B -> orientação para objetivos encerrados desaparece
    mind.completeGoal(goalB.id);
    assertEq(cog.getAutonomyGuidance(), null, 'sem objetivos ativos pendentes, guidance fica null');

    // Autonomia segue livre sem travar
    const engine = new CocoAutonomyEngine({ navigationMap: nav, mind, cognitiveBridge: cog, seed: 5 });
    for (let i = 0; i < 80; i++) engine.step(0.05);
    assert(Number.isFinite(engine.getSnapshot().x), 'autonomia continua normalmente');
  });

  await test('mudança de energia ou emoção altera prioridade, adia e retoma depois', async () => {
    const mind = new CocoMind({
      initialEmotional: { energy: 80, restNeed: 15, fear: 10 },
    });
    const goal = mind.createGoal({
      description: 'Explorar a Trilha Leste dos Pinheiros',
      reason: 'Mapear o outro lado do riacho',
      priority: 72,
    });

    const cog = new CocoCognitiveEngine({ mind });
    await cog.runCycle({ kind: 'light' });
    assertEq(cog.getAutonomyGuidance()?.preferredTargetId, 'trilha-leste', 'com energia alta, foca na trilha leste');

    // Queda forte de energia e aumento da necessidade de descanso
    mind.applyEmotionalUpdate({ energy: 18, restNeed: 86 }, 'fadiga');
    await cog.runCycle({ kind: 'light' });
    const tiredGuidance = cog.getAutonomyGuidance();
    assertEq(tiredGuidance?.preferRest, true, 'baixa energia altera prioridade para descansar');
    assertEq(
      mind.getGoals().find((g) => g.id === goal.id)?.status,
      'pending',
      'objetivo físico foi adiado coerentemente para pending',
    );

    // Recuperação de energia reativa o objetivo adiado
    mind.applyEmotionalUpdate({ energy: 85, restNeed: 15 }, 'descansado');
    await cog.runCycle({ kind: 'light' });
    const restedGuidance = cog.getAutonomyGuidance();
    assertEq(restedGuidance?.preferRest, false, 'após descansar, volta à ação');
    assertEq(
      mind.getGoals().find((g) => g.id === goal.id)?.status,
      'active',
      'objetivo adiado foi retomado',
    );
    assertEq(restedGuidance?.preferredTargetId, 'trilha-leste', 'retoma objetivo anterior');
  });

  await test('objetivos não ficam alternando sem necessidade (histerese de foco)', async () => {
    const mind = new CocoMind();
    const g1 = mind.createGoal({
      description: 'Observar a Cabana dos Troncos',
      reason: 'Verificar lanterna',
      priority: 72,
    });
    const g2 = mind.createGoal({
      description: 'Observar o Robô da Clareira',
      reason: 'Verificar visor',
      priority: 71,
    });

    const cog = new CocoCognitiveEngine({ mind, thoughtDedupeWindowCycles: 1 });
    const chosenIds: string[] = [];

    for (let i = 0; i < 4; i++) {
      await cog.runCycle({ kind: 'light' });
      const gid = cog.getAutonomyGuidance()?.goalId;
      if (gid) chosenIds.push(gid);
    }

    assert(chosenIds.length === 4, 'manteve foco objetivo em todos os ciclos');
    assert(
      chosenIds.every((id) => id === chosenIds[0]) && (chosenIds[0] === g1.id || chosenIds[0] === g2.id),
      `não alternou entre objetivos parecidos sem motivo (${chosenIds.join(', ')})`,
    );
  });

  await test('bloqueios físicos respeitam a navegação e fazem o cognitivo adaptar o objetivo', async () => {
    const baseNav = new WorldNavigationMap();
    // Cria cenário onde 'cabana-troncos' devolve rota vazia (inacessível), mas outros destinos funcionam
    const blockedNav = Object.create(baseNav) as WorldNavigationMap;
    blockedNav.buildRoute = (from, to) => {
      const cabin = baseNav.interestTargets.find((t) => t.id === 'cabana-troncos');
      if (
        cabin &&
        Math.hypot(to.x - cabin.standPoint.x, to.z - cabin.standPoint.z) < 0.25
      ) {
        return []; // rota bloqueada fisicamente pela navegação
      }
      return baseNav.buildRoute(from, to);
    };

    const mind = new CocoMind({ initialPersonality: { persistence: 42 } });
    const blockedGoal = mind.createGoal({
      description: 'Entrar na área da Cabana dos Troncos',
      reason: 'Tentar chegar perto da parede bloqueada',
      priority: 70,
    });
    const altGoal = mind.createGoal({
      description: 'Observar o Quadro de Anotações',
      reason: 'Caminho alternativo aberto',
      priority: 65,
    });

    const cog = new CocoCognitiveEngine({ mind, minReactiveCooldownSec: 0.1 });
    await cog.runCycle({ kind: 'light' });
    assertEq(cog.getAutonomyGuidance()?.preferredTargetId, 'cabana-troncos', 'tenta alvo inicial');

    const engine = new CocoAutonomyEngine({
      navigationMap: blockedNav,
      mind,
      cognitiveBridge: cog,
      seed: 11,
    });

    // Avança autonomia até tentar escolher destino; rota bloqueada não deve fazer o Coco teletransportar ou quebrar
    for (let i = 0; i < 120; i++) {
      const snap = engine.step(0.05);
      assert(
        baseNav.isWalkable(snap.x, snap.z, 0.24, true) || snap.isCrossingBridge,
        'posição do Coco permanece em área fisicamente caminhável',
      );
    }

    // Registra segundo bloqueio (ex.: obstáculo em rota) -> cognitivo adia/abandona objetivo bloqueado e pivota
    cog.perceiveBlockedTarget('cabana-troncos', 'Varanda da Cabana');
    cog.perceiveEvent(
      {
        kind: 'obstacle',
        title: 'Obstáculo na cabana',
        topic: 'Cabana dos Troncos',
        description: 'Passagem obstruída repetidamente',
        targetId: 'cabana-troncos',
        urgent: true,
      },
      'autonomy_event',
    );
    await cog.runCycle({ kind: 'reactive', trigger: 'autonomy_event' });

    const blockedStatus = mind.getGoals().find((g) => g.id === blockedGoal.id)?.status;
    assert(
      blockedStatus === 'pending' || blockedStatus === 'abandoned',
      `objetivo bloqueado foi adiado/abandonado com justificativa (${blockedStatus})`,
    );
    assertEq(
      cog.getAutonomyGuidance()?.preferredTargetId,
      'quadro-de-campo',
      `pivota para alternativa viável (${altGoal.description})`,
    );
  });

  await test('retorna a locais ligados a memórias anteriores em reflexão profunda', async () => {
    const mind = new CocoMind();
    mind.addInterest({
      topic: 'Margem dos Vagalumes',
      context: 'Lembrança antiga da água brilhando',
      importance: 75,
      status: 'dormant',
    });
    const repo = new InMemoryGraphRepository();
    const cog = new CocoCognitiveEngine({ mind, memoryRepository: repo });

    const deep = await cog.runCycle({ kind: 'deep', trigger: 'scheduler_deep' });
    assertEq(deep.intention?.type, 'revisit_interest', 'cria intenção de revisitar memória antiga');
    assertEq(deep.intention?.targetId, 'margem-vagalumes', 'aponta para o local associado à memória');
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal no teste de comportamento orientado por objetivos', err);
  process.exitCode = 1;
});
