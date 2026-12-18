/**
 * Fase 1 dos interativos: planta que balança, ondinhas, lanterna
 * acende/apaga e chamar o Coco sem quebrar a autonomia.
 * Harness no mesmo padrão dos outros testes (sem runner; sem rede).
 */
import * as THREE from 'three';
import { buildNature } from '../src/mundo/builders/buildNature';
import { buildStructures } from '../src/mundo/builders/buildStructures';
import { buildTerrainAndRiver } from '../src/mundo/builders/buildTerrainAndRiver';
import { buildInteractiveEffects } from '../src/mundo/interactions/interactiveEffects';
import { createLowPolyMaterials } from '../src/mundo/materials/lowPolyMaterials';
import { WorldNavigationMap } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';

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

async function main(): Promise<void> {
  console.log('=== Interativos Fase 1 ===');

  await test('planta tocada balança e volta ao lugar', () => {
    const materials = createLowPolyMaterials(true);
    const nature = buildNature(materials);
    assert(nature.plantHitMesh.count > 40, 'alvos de toque das plantas existem');

    const tapped = nature.pokePlant(0);
    assert(tapped !== null, 'pokePlant devolve a planta tocada');
    assert(tapped!.position.length() > 0, 'posição da planta pra pétalas');

    // Avança o relógio do balanço até terminar sem erro.
    for (let i = 0; i < 40; i++) nature.update(i * 0.05, 0.05);
    assert(nature.pokePlant(99999) === null, 'índice inválido não quebra');
    nature.dispose();
    materials.dispose();
  });

  await test('efeitos de pétalas e ondinhas rodam e somem', () => {
    const effects = buildInteractiveEffects();
    effects.spawnPetals(new THREE.Vector3(0, 1, 0));
    effects.spawnRipple(new THREE.Vector3(1, 0.1, 1));
    effects.spawnSparkles(new THREE.Vector3(-1, 1.5, -1));
    for (let i = 0; i < 80; i++) effects.update(0.05);
    effects.dispose();
  });

  await test('lanterna acende e apaga no toque', () => {
    const materials = createLowPolyMaterials(true);
    const structures = buildStructures(materials);
    assert(structures.isLanternOn(), 'lanterna começa acesa');
    structures.update(1, 1);
    const onIntensity = structures.cabinPointLight.intensity;
    assert(onIntensity > 0.5, `acesa à noite ilumina (${onIntensity})`);

    assert(structures.toggleLantern() === false, 'toque apaga');
    for (let i = 0; i < 30; i++) structures.update(1 + i * 0.05, 1);
    assert(
      structures.cabinPointLight.intensity < 0.05,
      `apagada não ilumina (${structures.cabinPointLight.intensity})`,
    );

    assert(structures.toggleLantern() === true, 'toque de novo acende');
    for (let i = 0; i < 30; i++) structures.update(3 + i * 0.05, 1);
    assert(structures.cabinPointLight.intensity > 0.5, 'reacende de verdade');

    const pos = structures.getLanternWorldPosition(new THREE.Vector3());
    assert(pos.length() > 1, 'posição mundial da lanterna existe');
    structures.dispose();
    materials.dispose();
  });

  await test('riacho expõe a malha do toque', () => {
    const materials = createLowPolyMaterials(true);
    const terrain = buildTerrainAndRiver(materials);
    assert(terrain.riverMesh.name === 'RiachoPoligonal', 'malha do rio nomeada');
    terrain.update(1);
    terrain.dispose();
    materials.dispose();
  });

  await test('chamar o Coco: cumprimenta, cooldown e descanso respeitado', () => {
    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 42,
      initialVitals: { curiosityPercent: 90, energyPercent: 80, attentionPercent: 90 },
    });
    // Deixa ele entrar em atividade.
    for (let i = 0; i < 60; i++) engine.step(0.05);

    const first = engine.invitePlayerCall({ x: 0, z: 6 });
    assert(first.accepted, 'primeiro chamado é aceito');
    assert(Boolean(first.thought), 'ele responde com cumprimento');
    assert(
      engine.getSnapshot().behaviorState === 'observing',
      'ele para pra olhar quem chamou',
    );

    const spam = engine.invitePlayerCall({ x: 0, z: 6 });
    assert(!spam.accepted && spam.thought === null, 'spam de chamado é ignorado');

    // Depois do cooldown ele volta à vida dele sozinho.
    for (let i = 0; i < 200; i++) engine.step(0.05);
    const snap = engine.getSnapshot();
    assert(snap.behaviorState !== undefined, 'autonomia continua depois do chamado');
  });

  await test('tocar no mundo perto dele gera comentário; longe, não interrompe', () => {
    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 7,
      initialPosition: { x: -2.4, z: 2.1, headingRad: 0.78 },
    });
    for (let i = 0; i < 20; i++) engine.step(0.05);
    const snap = engine.getSnapshot();

    const near = engine.noticeWorldInteraction(
      { x: snap.x + 1, z: snap.z },
      'plant',
    );
    assert(Boolean(near), 'perto, ele comenta a planta tocada');

    const spam = engine.noticeWorldInteraction({ x: snap.x + 1, z: snap.z }, 'river');
    assert(spam === null, 'toques em sequência não viram spam de pensamento');

    const farEngine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 7,
      initialPosition: { x: -2.4, z: 2.1, headingRad: 0.78 },
    });
    const far = farEngine.noticeWorldInteraction({ x: 25, z: 25 }, 'river');
    assert(far === null, 'longe, ele segue a vida dele');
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
