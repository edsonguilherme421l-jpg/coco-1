/**
 * Fase 2A dos interativos: apontar um lugar, cantinho do jazz e
 * Robô da Clareira com repertório/amizade. Harness sem runner; sem rede.
 */
import * as THREE from 'three';
import { buildJazzCorner, JAZZ_CORNER_POSITION } from '../src/mundo/builders/buildJazzCorner';
import { buildInteractiveEffects } from '../src/mundo/interactions/interactiveEffects';
import { createLowPolyMaterials } from '../src/mundo/materials/lowPolyMaterials';
import { WorldNavigationMap, COCO_BODY_RADIUS } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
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

function stepUntil(
  engine: CocoAutonomyEngine,
  predicate: () => boolean,
  maxSteps = 4000,
): boolean {
  for (let i = 0; i < maxSteps; i++) {
    engine.step(0.05);
    if (predicate()) return true;
  }
  return predicate();
}

async function main(): Promise<void> {
  console.log('=== Interativos Fase 2A ===');

  await test('apontar um lugar: aceita, vai, investiga e registra na mente', () => {
    const mind = new CocoMind();
    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      mind,
      seed: 42,
      initialVitals: { curiosityPercent: 90, energyPercent: 85, attentionPercent: 90 },
    });
    for (let i = 0; i < 40; i++) engine.step(0.05);

    const result = engine.inviteInvestigatePoint({ x: 6, z: 4 }, 'a trilha do leste');
    assert(result.accepted, 'convite aceito');
    assert(Boolean(result.thought), 'ele responde ao convite');
    assert(result.standPoint !== null, 'ponto de parada seguro existe');
    assert(
      engine.getSnapshot().currentTargetLabel === 'a trilha do leste',
      'alvo temporário é o lugar apontado',
    );

    const spam = engine.inviteInvestigatePoint({ x: -6, z: 4 }, 'outro lugar');
    assert(!spam.accepted && spam.thought === null, 'spam de convite é ignorado');

    const arrived = stepUntil(
      engine,
      () =>
        engine.getSnapshot().behaviorState === 'observing' &&
        engine.getSnapshot().socialActivity === 'investigating_invite',
    );
    assert(arrived, 'ele chega e investiga o lugar apontado');
    const snap = engine.getSnapshot();
    assert(
      Math.hypot(snap.x - 6, snap.z - 4) < 2.6,
      `parou perto do lugar apontado (${snap.x.toFixed(1)}, ${snap.z.toFixed(1)})`,
    );
    const experiences = mind.getExperiences();
    assert(
      experiences.some((e) => e.description.includes('lugar que você apontou')),
      'investigação virou experiência/memória dele',
    );
  });

  await test('apontar lugar inalcançável ou cansado: recusa honesta', () => {
    const tired = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 3,
      initialVitals: { curiosityPercent: 90, energyPercent: 20, attentionPercent: 60 },
    });
    const refusedTired = tired.inviteInvestigatePoint({ x: 5, z: 5 }, 'longe');
    assert(!refusedTired.accepted && Boolean(refusedTired.thought), 'cansado recusa');

    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 3,
      initialVitals: { curiosityPercent: 90, energyPercent: 85, attentionPercent: 90 },
    });
    const far = engine.inviteInvestigatePoint({ x: 40, z: 40 }, 'fim do mundo');
    assert(!far.accepted && Boolean(far.thought), 'longe demais recusa');

    for (let i = 0; i < 160; i++) engine.step(0.05); // espera o cooldown anti-spam
    const cabin = engine.inviteInvestigatePoint({ x: -6.5, z: -4.8 }, 'dentro da cabana');
    // Dentro da cabana não tem ponto seguro perto: recusa ou para do lado de fora.
    if (cabin.accepted && cabin.standPoint) {
      const inside =
        cabin.standPoint.x > -8.9 && cabin.standPoint.x < -4.1 &&
        cabin.standPoint.z > -7.1 && cabin.standPoint.z < -2.6;
      assert(!inside, 'nunca para dentro da cabana');
    } else {
      assert(Boolean(cabin.thought), 'recusa da cabana é explicada');
    }
  });

  await test('cantinho do jazz: gramofone, alvo navegável e ele ouve balançando', () => {
    const materials = createLowPolyMaterials(true);
    const jazz = buildJazzCorner(materials);
    assert(!jazz.isPlaying(), 'começa desligado');
    assert(jazz.toggle() === true && jazz.isPlaying(), 'toque liga');
    for (let i = 0; i < 40; i++) jazz.update(i * 0.05, 0.05);
    assert(jazz.toggle() === false && !jazz.isPlaying(), 'toque desliga');
    const pos = jazz.getWorldPosition(new THREE.Vector3());
    assert(Math.abs(pos.x - JAZZ_CORNER_POSITION.x) < 0.01, 'posição casada com navegação');
    jazz.dispose();

    const nav = new WorldNavigationMap();
    const target = nav.interestTargets.find((t) => t.id === 'cantinho-do-jazz');
    assert(Boolean(target), 'alvo do jazz existe');
    assert(
      nav.isWalkable(target!.standPoint.x, target!.standPoint.z, COCO_BODY_RADIUS),
      'ponto de parada do jazz é caminhável',
    );
    assert(
      Math.hypot(target!.standPoint.x - JAZZ_CORNER_POSITION.x, target!.standPoint.z - JAZZ_CORNER_POSITION.z) < 1.6,
      'ele ouve de perto do gramofone',
    );
    assert(nav.buildRoute({ x: -2.4, z: 2.1 }, target!.standPoint).length > 0, 'rota até o jazz existe');

    const mind = new CocoMind();
    const engine = new CocoAutonomyEngine({
      navigationMap: nav,
      mind,
      seed: 11,
      initialPosition: { x: target!.standPoint.x, z: target!.standPoint.z },
      initialVitals: { curiosityPercent: 85, energyPercent: 80, attentionPercent: 85 },
    });
    const thought = engine.noticeJazzCorner(JAZZ_CORNER_POSITION, true);
    assert(Boolean(thought), 'perto, ele comenta o jazz');
    assert(engine.getSnapshot().socialActivity === 'jazz', 'atividade social = jazz');
    assert(
      mind.getExperiences().some((e) => e.description.includes('jazz')),
      'ouvir jazz virou memória leve',
    );
    materials.dispose();
  });

  await test('robô amigo: repertório, amizade sobe e visita sozinho fica mais provável', () => {
    const mind = new CocoMind();
    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      mind,
      seed: 7,
      initialPosition: { x: -2.6, z: -1.0, headingRad: 0 },
      initialVitals: { curiosityPercent: 88, energyPercent: 82, attentionPercent: 88 },
    });
    const thought = engine.noticeRobotInteraction({ x: -3.8, z: -1.8 });
    assert(Boolean(thought), 'perto do robô, ele responde');
    assert(engine.getSnapshot().socialActivity === 'robot', 'atividade social = robô');
    assert(engine.getSnapshot().robotFriendshipLevel >= 1, 'amizade subiu');
    assert(
      mind.getExperiences().some((e) => e.description.includes('Robô da Clareira')),
      'amizade registrada na mente',
    );
    const spam = engine.noticeRobotInteraction({ x: -3.8, z: -1.8 });
    assert(spam === null, 'spam no robô é espaçado');

    // Longe e curioso: ele vai visitar o amigo por conta própria.
    const farEngine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 7,
      initialPosition: { x: 6, z: 5, headingRad: 0 },
      initialVitals: { curiosityPercent: 92, energyPercent: 85, attentionPercent: 90 },
    });
    const farThought = farEngine.noticeRobotInteraction({ x: -3.8, z: -1.8 });
    assert(Boolean(farThought), 'longe, ele anuncia a visita');
    assert(
      farEngine.getSnapshot().currentTargetId === 'robo-companheiro',
      'destino é o robô amigo',
    );
  });

  await test('marcador do convite e notinhas rodam e somem', () => {
    const effects = buildInteractiveEffects();
    effects.showInviteMarker(new THREE.Vector3(2, 0.1, 3));
    assert(effects.isInviteMarkerVisible(), 'marcador aparece');
    effects.spawnMusicNotes(new THREE.Vector3(-2, 1.1, 0.55));
    for (let i = 0; i < 60; i++) effects.update(0.05);
    effects.hideInviteMarker();
    assert(!effects.isInviteMarkerVisible(), 'marcador some');
    effects.dispose();
  });

  await test('autonomia continua viva depois dos convites (sem travar)', () => {
    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 99,
      initialVitals: { curiosityPercent: 90, energyPercent: 85, attentionPercent: 90 },
    });
    engine.inviteInvestigatePoint({ x: 5, z: -3 }, 'um cantinho do bosque');
    let sawWalking = false;
    for (let i = 0; i < 3000; i++) {
      const snap = engine.step(0.05);
      if (snap.behaviorState === 'approaching_interest' || snap.behaviorState === 'exploring') {
        sawWalking = true;
      }
      assert(Number.isFinite(snap.x) && Number.isFinite(snap.z), 'posição finita');
    }
    assert(sawWalking, 'ele caminhou durante a simulação');
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal no teste', err);
  process.exitCode = 1;
});
