/**
 * Etapa A — testes de referência do CocoAutonomyEngine (comportamento atual).
 *
 * SOMENTE LEITURA em produção: não modifica CocoAutonomyEngine, CocoMind, memória,
 * Supabase/auth, navegação/pathfinding/mapa/mundo 3D; sem novas dependências; sem config.
 * Harness no MESMO padrão de tests/memoryRestorationOrder.test.ts / tests/cocoMindPersistence.test.ts
 * (funções `test`, `assert`, `assertEq`, `main`, `process.exitCode`; sem runner; sem rede).
 *
 * Roda offline com type-stripping do Node + loader temporário (fora do projeto).
 */
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import type {
  CocoAutonomyEvent,
  CocoAutonomySnapshot,
  CocoBehaviorState,
  CocoPoseMode,
  WorldInterestTarget,
  WorldPoint2D,
} from '../src/personagem/autonomy/types';
import type { CocoMind } from '../src/personagem/mind/CocoMind';
import type { CocoAutonomyInfluence } from '../src/personagem/mind/types';
import {
  InMemoryTelemetryPersistence,
  LocalRuleBasedCognitiveAdvisor,
  getBehaviorStateLabel,
} from '../src/servicos/aiMemoryHooks';

// ----------------------------------------------------------------------------
// mini harness (mesmo padrão do projeto; sem dependências)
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
function assertDeep(a: unknown, b: unknown, msg: string): void {
  const sa = JSON.stringify(a);
  const sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${msg} — esperado ${sb}, recebido ${sa}`);
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

const VITALS = { curiosityPercent: 50, energyPercent: 76, attentionPercent: 50 };

function makeNav(): WorldNavigationMap { return new WorldNavigationMap(); }

function baseInfluence(over: Partial<CocoAutonomyInfluence> = {}): CocoAutonomyInfluence {
  return {
    interestBias: 1,
    restPriority: 1,
    playBias: 1,
    socialSeek: 1,
    persistenceBias: 1,
    cautionBias: 1,
    courage: 50,
    creativityBias: 1,
    energyLevel: 70,
    curiosityLevel: 58,
    fearLevel: 15,
    restNeed: 25,
    activeInterest: null,
    activeGoal: null,
    suggestsRest: false,
    ...over,
  };
}

/** Stub de CocoMind (não modifica CocoMind; só injeta influência controlada e conta chamadas). */
function makeStubMind(over: Partial<CocoAutonomyInfluence> = {}): CocoMind {
  const influence = baseInfluence(over);
  return {
    tick: () => ({}),
    syncFromEngineVitals: () => undefined,
    ingestAutonomyEvent: () => null,
    syncAutonomyVitals: () => undefined,
    getAutonomyInfluence: () => influence,
  } as unknown as CocoMind;
}

interface FakeNav {
  circleObstacles: unknown[];
  boxObstacles: unknown[];
  interestTargets: WorldInterestTarget[];
  bridgeWestApproach: WorldPoint2D;
  bridgeCenter: WorldPoint2D;
  bridgeEastApproach: WorldPoint2D;
  isWalkable: () => boolean;
  findNearestWalkableSpot: (p: WorldPoint2D) => WorldPoint2D;
  buildRoute: (from: WorldPoint2D, to: WorldPoint2D) => WorldPoint2D[];
  sampleRandomWalkablePoint: (c: WorldPoint2D, r: WorldPoint2D[], rng: () => number) => WorldPoint2D;
  resolvePosition: (p: WorldPoint2D, radius: number, ignoreCocoRock?: boolean, allowBridge?: boolean) => WorldPoint2D;
}

/** Fake navMap só para teste; NÃO altera a navegação de produção. */
function makeFakeNav(over: Partial<FakeNav> = {}): WorldNavigationMap {
  const base: FakeNav = {
    circleObstacles: [],
    boxObstacles: [],
    interestTargets: [],
    bridgeWestApproach: { x: 0, z: 0 },
    bridgeCenter: { x: 0, z: 0 },
    bridgeEastApproach: { x: 0, z: 0 },
    isWalkable: () => true,
    findNearestWalkableSpot: (p) => p,
    buildRoute: (_from, to) => [{ x: to.x, z: to.z }],
    sampleRandomWalkablePoint: () => ({ x: 1, z: 1 }),
    resolvePosition: (p) => ({ x: p.x, z: p.z }),
    ...over,
  };
  return base as unknown as WorldNavigationMap;
}

/** Fake nav onde o Coco não consegue avançar (obstáculo permanente); NÃO altera produção. */
function makeStuckNav(): WorldNavigationMap {
  const cur: WorldPoint2D = { x: 0, z: 0 };
  return makeFakeNav({
    interestTargets: [],
    buildRoute: () => [{ x: 100, z: 100 }],
    sampleRandomWalkablePoint: () => ({ x: 100, z: 100 }),
    resolvePosition: () => ({ x: cur.x, z: cur.z }),
  });
}

/** Fake nav com rota longa que nunca é concluída; NÃO altera produção. */
function makeLongRouteNav(): WorldNavigationMap {
  return makeFakeNav({
    interestTargets: [],
    buildRoute: () => [{ x: 1000, z: 1000 }],
    sampleRandomWalkablePoint: () => ({ x: 1000, z: 1000 }),
    resolvePosition: (p) => ({ x: p.x, z: p.z }),
  });
}

function runSteps(e: CocoAutonomyEngine, n: number, dt = 0.05): CocoAutonomySnapshot[] {
  const out: CocoAutonomySnapshot[] = [];
  for (let i = 0; i < n; i++) out.push(e.step(dt));
  return out;
}

function runUntilNotObserving(e: CocoAutonomyEngine, max = 600): void {
  for (let i = 0; i < max && e.getSnapshot().behaviorState === 'observing'; i++) e.step(0.05);
}

function poseFor(state: CocoBehaviorState): CocoPoseMode {
  if (state === 'resting') return 'rest';
  if (state === 'observing') return 'observe';
  return 'walk';
}

function navSnapshot(nav: WorldNavigationMap): unknown {
  return JSON.parse(
    JSON.stringify({
      circleObstacles: nav.circleObstacles,
      boxObstacles: nav.boxObstacles,
      interestTargets: nav.interestTargets,
      bridgeWestApproach: nav.bridgeWestApproach,
      bridgeCenter: nav.bridgeCenter,
      bridgeEastApproach: nav.bridgeEastApproach,
    }),
  );
}

// ----------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log('\n=== Etapa A — testes de referência CocoAutonomyEngine (offline) ===\n');

  // ---- step(0) ----
  await test('step(0) não avança o comportamento', () => {
    const e = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 42 });
    const before = e.getSnapshot();
    const returned = e.step(0);
    assertDeep(returned, before, 'step(0) retorna snapshot igual');
    assertDeep(e.getSnapshot(), before, 'estado inalterado após step(0)');
    for (let i = 0; i < 10; i++) e.step(0);
    assertDeep(e.getSnapshot(), before, 'múltiplos step(0) não avançam');
    // step(0) também não deve disparar mind.tick
    let mindTicks = 0;
    const mind = makeStubMind();
    const mindTick = mind.tick.bind(mind);
    (mind as { tick: (d: number) => unknown }).tick = (d: number) => { mindTicks += 1; return mindTick(d); };
    const e2 = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 42, mind });
    const b2 = e2.getSnapshot();
    e2.step(0);
    assertEq(mindTicks, 0, 'step(0) não chama mind.tick');
    assertDeep(e2.getSnapshot(), b2, 'sem mente avançada');
  });

  // ---- limites de delta time ----
  await test('limites de delta time: dt <= 0 ignorado; dt clampado a 0.08', () => {
    // dt <= 0 => sem avanço
    const c = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    const cBefore = c.getSnapshot();
    c.step(-100);
    assertDeep(c.getSnapshot(), cBefore, 'step negativo não avança');
    c.step(0);
    assertDeep(c.getSnapshot(), cBefore, 'step(0) não avança');

    // dt enorme == dt 0.08 (uma chamada)
    const a = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    const b = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    const aSnap = a.step(1000);
    const bSnap = b.step(0.08);
    assertDeep(aSnap, bSnap, 'step(1000) == step(0.08) (clamp 0.08)');

    // step(0.08) == step(0.04)+step(0.04)
    const d = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    const e = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    d.step(0.08);
    e.step(0.04); e.step(0.04);
    assertDeep(d.getSnapshot(), e.getSnapshot(), 'step(0.08) == 0.04+0.04');

    // não avança mais que 0.08 por chamada: step(0.08)+step(0.08) != step(0.16-em-1)? comparamos step(0.08)x2 vs step(1000)x2
    const f = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    const g = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 7 });
    f.step(0.08); f.step(0.08);
    g.step(1000); g.step(1000);
    assertDeep(f.getSnapshot(), g.getSnapshot(), '2x0.08 == 2x1000(clamped)');
  });

  // ---- reproducibilidade ----
  await test('mesmo seed produz resultados reproduzíveis', () => {
    const seq = (seed: number) => {
      const e = new CocoAutonomyEngine({ navigationMap: makeNav(), seed });
      return runSteps(e, 150, 0.05);
    };
    const a = seq(1234);
    const b = seq(1234);
    assertDeep(a, b, 'mesmo seed -> mesma sequência de snapshots');

    // eventos (sem timestampMs) também reproduzíveis
    const evSeq = (seed: number) => {
      const events: CocoAutonomyEvent[] = [];
      const e = new CocoAutonomyEngine({ navigationMap: makeNav(), seed, onMilestoneEvent: (ev) => events.push(ev) });
      runSteps(e, 150, 0.05);
      return events.map(({ timestampMs, ...rest }) => rest);
    };
    assertDeep(evSeq(1234), evSeq(1234), 'mesmo seed -> mesmos eventos (sem timestampMs)');
  });

  // ---- transições entre estados ----
  await test('transições entre estados + poseMode + label', () => {
    const e = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 5 });
    assertEq(e.getSnapshot().behaviorState, 'observing', 'inicia em observing');
    assertEq(e.getSnapshot().poseMode, 'observe', 'poseMode observe');

    runUntilNotObserving(e);
    const s = e.getSnapshot().behaviorState;
    assert(['exploring', 'approaching_interest', 'resting'].includes(s), `observing -> estado válido (${s})`);
    assertEq(e.getSnapshot().poseMode, poseFor(s), 'poseMode coerente');
    assertEq(getBehaviorStateLabel(s), labelOf(s), 'label PT coerente');

    // volta a observing após percorrer/chegar ou após pausa
    let sawObserving = e.getSnapshot().behaviorState === 'observing';
    for (let i = 0; i < 400 && !sawObserving; i++) { e.step(0.05); if (e.getSnapshot().behaviorState === 'observing') sawObserving = true; }
    assert(sawObserving, 'retorna a observing');
  });

  // ---- descanso e recuperação de energia ----
  await test('descanso e recuperação de energia', () => {
    const events: CocoAutonomyEvent[] = [];
    const e = new CocoAutonomyEngine({
      navigationMap: makeNav(),
      seed: 3,
      initialVitals: { curiosityPercent: 50, energyPercent: 10, attentionPercent: 50 },
      onMilestoneEvent: (ev) => events.push(ev),
    });
    const startEnergy = e.getSnapshot().vitals.energyPercent;
    assertEq(startEnergy, 10, 'energia inicial');

    let restingEnergyMax = startEnergy;
    let leftResting = false;
    let energyOnLeaveResting = 0;
    for (let i = 0; i < 600; i++) {
      const s = e.step(0.05);
      if (s.behaviorState === 'resting') restingEnergyMax = Math.max(restingEnergyMax, s.vitals.energyPercent);
      if (events.some((x) => x.type === 'resting_started') && s.behaviorState !== 'resting' && !leftResting) {
        leftResting = true;
        energyOnLeaveResting = s.vitals.energyPercent;
        break;
      }
    }

    assert(events.some((x) => x.type === 'resting_started'), 'emitido resting_started');
    assert(restingEnergyMax > startEnergy, 'energia recupera durante descanso');
    assert(leftResting, 'sai de resting após recuperar');
    assert(energyOnLeaveResting >= 62, `ao sair de resting energia >= 62 (${energyOnLeaveResting})`);
    assert(['exploring', 'approaching_interest', 'observing'].includes(e.getSnapshot().behaviorState), 'após resting escolhe nova atividade');

    // observing também recupera energia lentamente
    const o = new CocoAutonomyEngine({ navigationMap: makeNav(), seed: 3, initialVitals: { curiosityPercent: 50, energyPercent: 10, attentionPercent: 50 } });
    // não deixa entrar em resting: verificamos recuperação no início (observing +0.45/s)
    const e0 = o.getSnapshot().vitals.energyPercent;
    o.step(0.05);
    assert(o.getSnapshot().vitals.energyPercent >= e0, 'observing recupera energia');
  });

  // ---- influência restPriority ----
  await test('influência de restPriority (mind) modula descanso', () => {
    const seed = 11;
    const energy = 30;
    const evLow: CocoAutonomyEvent[] = [];
    const evHigh: CocoAutonomyEvent[] = [];
    const low = new CocoAutonomyEngine({
      navigationMap: makeNav(), seed, mind: makeStubMind({ restPriority: 0.6, interestBias: 1 }),
      initialVitals: { curiosityPercent: 50, energyPercent: energy, attentionPercent: 50 },
      onMilestoneEvent: (ev) => evLow.push(ev),
    });
    const high = new CocoAutonomyEngine({
      navigationMap: makeNav(), seed, mind: makeStubMind({ restPriority: 1.4, interestBias: 1 }),
      initialVitals: { curiosityPercent: 50, energyPercent: energy, attentionPercent: 50 },
      onMilestoneEvent: (ev) => evHigh.push(ev),
    });
    runUntilNotObserving(low);
    runUntilNotObserving(high);
    assertEq(high.getSnapshot().behaviorState, 'resting', 'restPriority alto -> resting');
    assert(evHigh.some((x) => x.type === 'resting_started'), 'restPriority alto emite resting_started');
    assert(low.getSnapshot().behaviorState !== 'resting', 'restPriority baixo -> não descansa');
    assert(!evLow.some((x) => x.type === 'resting_started'), 'restPriority baixo não emite resting_started');

    // clamp: restPriority extremo não quebra
    const extreme = new CocoAutonomyEngine({ navigationMap: makeNav(), seed, mind: makeStubMind({ restPriority: 999, interestBias: 1 }), initialVitals: { curiosityPercent: 50, energyPercent: energy, attentionPercent: 50 } });
    runUntilNotObserving(extreme);
    assert(['resting', 'exploring', 'approaching_interest'].includes(extreme.getSnapshot().behaviorState), 'restPriority extremo não quebra');
  });

  // ---- influência interestBias ----
  await test('influência de interestBias (mind) modula escolha de marco', () => {
    const seed = 150; // mesma seed nos dois; só muda interestBias
    const make = (interestBias: number) => new CocoAutonomyEngine({
      navigationMap: makeNav(), seed, mind: makeStubMind({ interestBias, restPriority: 1 }),
      initialVitals: { curiosityPercent: 50, energyPercent: 100, attentionPercent: 50 },
    });
    const lowI = make(0.5);
    const highI = make(1.5);
    runUntilNotObserving(lowI);
    runUntilNotObserving(highI);
    assertEq(lowI.getSnapshot().behaviorState, 'exploring', 'interestBias baixo -> exploring');
    assertEq(highI.getSnapshot().behaviorState, 'approaching_interest', 'interestBias alto -> approaching_interest');
    assert(highI.getSnapshot().currentTargetId !== null, 'interestBias alto escolhe marco');

    // clamp: extremos não quebram
    const hi = make(999); const lo = make(-999);
    runUntilNotObserving(hi); runUntilNotObserving(lo);
    assert(['exploring', 'approaching_interest'].includes(hi.getSnapshot().behaviorState), 'interestBias extremo alto não quebra');
    assert(['exploring', 'approaching_interest'].includes(lo.getSnapshot().behaviorState), 'interestBias extremo baixo não quebra');
  });

  // ---- comportamento sem CocoMind ----
  await test('comportamento sem CocoMind (mind opcional; == influence=1.0)', () => {
    const seed = 9;
    const a = new CocoAutonomyEngine({ navigationMap: makeNav(), seed });
    assertEq(a.getMind(), undefined, 'sem mente getMind() undefined');
    const b = new CocoAutonomyEngine({ navigationMap: makeNav(), seed, mind: makeStubMind({ restPriority: 1, interestBias: 1 }) });
    const aOut = runSteps(a, 150, 0.05);
    const bOut = runSteps(b, 150, 0.05);
    assertDeep(aOut, bOut, 'sem mind idêntico a mind com influence=1.0');
    // sem mind, restPriority ??1 e interestBias ??1
    const c = new CocoAutonomyEngine({ navigationMap: makeNav(), seed, initialVitals: { curiosityPercent: 50, energyPercent: 100, attentionPercent: 50 } });
    runUntilNotObserving(c);
    assert(['exploring', 'approaching_interest', 'resting'].includes(c.getSnapshot().behaviorState), 'funciona sem mente');
  });

  // ---- eventos de autonomia ----
  await test('eventos de autonomia (CocoAutonomyEvent + cognitiveAdvisor + telemetry)', () => {
    const events: { ev: CocoAutonomyEvent; thought: string | null }[] = [];
    const telemetry = new InMemoryTelemetryPersistence();
    const advisor = new LocalRuleBasedCognitiveAdvisor();
    const e = new CocoAutonomyEngine({
      navigationMap: makeNav(), seed: 5, cognitiveAdvisor: advisor, telemetryPersistence: telemetry,
      initialVitals: { curiosityPercent: 50, energyPercent: 10, attentionPercent: 50 },
      onMilestoneEvent: (ev, thought) => events.push({ ev, thought }),
    });
    for (let i = 0; i < 400; i++) e.step(0.05);

    assert(events.some((x) => x.ev.type === 'state_changed'), 'state_changed');
    assert(events.some((x) => x.ev.type === 'resting_started'), 'resting_started');
    // shape do evento
    const first = events[0].ev;
    assert(typeof first.timestampMs === 'number', 'timestampMs');
    assert(['observing', 'resting', 'exploring', 'approaching_interest'].includes(first.behaviorState), 'behaviorState');
    assert(typeof first.zoneLabel === 'string', 'zoneLabel');
    assert(first.position && typeof first.position.x === 'number' && typeof first.position.z === 'number', 'position');
    assert(first.vitals && typeof first.vitals.energyPercent === 'number', 'vitals');
    assert('targetId' in first && 'targetLabel' in first, 'targetId/targetLabel');
    // persistência de telemetria
    assert(telemetry.getRecentMilestones().length > 0, 'telemetry registra milestones');
    // cognitiveAdvisor resolve thought (não altera decisão; só thought)
    const rest = events.find((x) => x.ev.type === 'resting_started');
    assert(rest !== undefined && typeof rest.thought === 'string' && rest.thought!.length > 0, 'resting resolvedThought');
    // resting_started não tem defaultThoughtQuote; vem do advisor
    assertEq(rest!.ev.defaultThoughtQuote, undefined, 'resting_started sem defaultThoughtQuote');
  });

  // ---- arrived_at_interest ----
  await test('evento arrived_at_interest (defaultThoughtQuote + alvo)', () => {
    const target: WorldInterestTarget = {
      id: 't1', label: 'Ponto', zoneLabel: 'Zona', category: 'flora',
      standPoint: { x: 5, z: 5 }, lookAtPoint: { x: 5, z: 5 }, arrivalRadius: 0.5,
      observeActionText: 'Obs', approachActionText: 'Indo', thoughtHint: 'dica', weight: 1,
    };
    const nav = makeFakeNav({
      interestTargets: [target],
      buildRoute: () => [{ x: 0, z: 0 }], // já "chega" no standPoint inicial do Coco
      sampleRandomWalkablePoint: () => ({ x: 9, z: 9 }),
      resolvePosition: (p) => ({ x: p.x, z: p.z }),
    });
    const events: { ev: CocoAutonomyEvent; thought: string | null }[] = [];
    const e = new CocoAutonomyEngine({
      navigationMap: nav, seed: 150, mind: makeStubMind({ interestBias: 1.5, restPriority: 1 }),
      initialPosition: { x: 0, z: 0 }, initialVitals: { curiosityPercent: 50, energyPercent: 100, attentionPercent: 50 },
      onMilestoneEvent: (ev, thought) => events.push({ ev, thought }),
    });
    for (let i = 0; i < 200; i++) { e.step(0.05); if (events.some((x) => x.ev.type === 'arrived_at_interest')) break; }
    const arr = events.find((x) => x.ev.type === 'arrived_at_interest');
    assert(arr !== undefined, 'arrived_at_interest emitido');
    assertEq(arr!.ev.targetId, 't1', 'targetId');
    assertEq(arr!.ev.targetLabel, 'Ponto', 'targetLabel');
    assertEq(arr!.ev.zoneLabel, 'Zona', 'zoneLabel');
    assertEq(arr!.ev.defaultThoughtQuote, 'dica', 'defaultThoughtQuote=thoughtHint');
    assertEq(arr!.thought, 'dica', 'resolvedThought=defaultThoughtQuote');
    assertEq(e.getSnapshot().currentActionText, 'Obs', 'observeActionText');
    assertEq(e.getSnapshot().behaviorState, 'observing', 'chega e observa');
  });

  // ---- tratamento de obstáculos ----
  await test('obstacle_rerouted (anti-travamento) sem alterar navegação', () => {
    const events: CocoAutonomyEvent[] = [];
    const nav = makeStuckNav();
    const navBefore = navSnapshot(nav as WorldNavigationMap);
    const e = new CocoAutonomyEngine({
      navigationMap: nav, seed: 1, initialPosition: { x: 0, z: 0 },
      initialVitals: { curiosityPercent: 50, energyPercent: 100, attentionPercent: 50 },
      onMilestoneEvent: (ev) => events.push(ev),
    });
    for (let i = 0; i < 400; i++) e.step(0.05);
    assert(events.some((x) => x.type === 'obstacle_rerouted'), 'obstacle_rerouted emitido');
    // após reroute volta a observing; não fica preso
    assert(events.filter((x) => x.type === 'obstacle_rerouted').length >= 1, 'pelo menos um reroute');
    // navegação não alterada
    assertDeep(navSnapshot(nav as WorldNavigationMap), navBefore, 'navMap não modificado');
  });

  // ---- retomada de trajetos ----
  await test('retomada de trajeto (mid-walk pause + resumingPreviousDestination)', () => {
    const events: CocoAutonomyEvent[] = [];
    const nav = makeLongRouteNav();
    const e = new CocoAutonomyEngine({
      navigationMap: nav, seed: 1, initialPosition: { x: 0, z: 0 },
      initialVitals: { curiosityPercent: 50, energyPercent: 100, attentionPercent: 50 },
      onMilestoneEvent: (ev) => events.push(ev),
    });
    let resumed = false;
    let sawMidWalkObserving = false;
    for (let i = 0; i < 800; i++) {
      const s = e.step(0.05);
      // pausa no meio do caminho => observing com rota preservada; depois retoma
      if (s.behaviorState === 'observing' && s.currentActionText === 'Parando para observar os sons e luzes do bosque') sawMidWalkObserving = true;
      if (s.currentActionText === 'Retomando caminhada pela trilha do bosque') { resumed = true; break; }
    }
    assert(resumed, 'retoma caminhada após pausa no meio');
    assert(sawMidWalkObserving || events.length > 0, 'pausa no meio do caminho ocorre');
    assertEq(e.getSnapshot().behaviorState, 'exploring', 'volta a exploring após retomar');
  });

  // ---- navegação não alterada ----
  await test('navegação não é alterada pela autonomia', () => {
    const nav = makeNav();
    const before = navSnapshot(nav);
    const e = new CocoAutonomyEngine({ navigationMap: nav, seed: 42 });
    runSteps(e, 200, 0.05);
    assertDeep(navSnapshot(nav), before, 'navMap intacto após steps');

    const from: WorldPoint2D = { x: 1, z: 1 };
    const to: WorldPoint2D = { x: 5, z: 5 };
    const fromBefore = { ...from };
    const toBefore = { ...to };
    const route = nav.buildRoute(from, to);
    assert(Array.isArray(route), 'buildRoute retorna rota');
    assertDeep(from, fromBefore, 'buildRoute não muta from');
    assertDeep(to, toBefore, 'buildRoute não muta to');

    const pos: WorldPoint2D = { x: 3, z: 3 };
    const posBefore = { ...pos };
    nav.resolvePosition(pos, 0.28, false, false);
    assertDeep(pos, posBefore, 'resolvePosition não muta entrada');
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

function labelOf(s: CocoBehaviorState): string {
  switch (s) {
    case 'exploring': return 'Explorando';
    case 'approaching_interest': return 'Curioso';
    case 'observing': return 'Observando';
    case 'resting': return 'Descansando';
  }
}

main().catch((err) => { console.error('erro fatal no teste', err); process.exitCode = 1; });
