/**
 * Germinação: plantar, cuidar sem obrigação, crescer por etapas com o
 * tempo, colher e descansar a terra. Save antigo abre normal.
 * Sem runner, como os outros testes.
 */
import {
  EMPTY_GERMINACAO_SAVE,
  GERMINACAO_STORAGE_KEY,
  buildGerminationDiaryEntry,
  buildGerminationNode,
  canPlant,
  careForPlant,
  harvestPlant,
  loadGerminacaoSave,
  noteStageAdvance,
  plantSeed,
  plantState,
  saveGerminacaoSave,
  stageForGrowth,
  type GerminacaoStorage,
} from '../src/personagem/vida/cocoGerminacao';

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
    console.log(`  ✗ ${name}: ${msg}`);
  }
}

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const T0 = new Date('2026-12-25T12:00:00.000Z');
const minutesAfter = (min: number) => new Date(T0.getTime() + min * 60000);

await test('planta uma semente por vez, com fala e etapa semente', () => {
  const { save, planted } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  assert(planted !== null, 'devia plantar');
  assert(planted!.thought.length > 10, 'sem fala de plantio');
  assert(plantState(save, T0)?.stage === 'semente', 'etapa inicial errada');
  const again = plantSeed(save, minutesAfter(1));
  assert(again.planted === null, 'não devia plantar outra com uma crescendo');
});

await test('cresce por etapas visíveis com o tempo real, sem cuidar', () => {
  const { save } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  assert(plantState(save, minutesAfter(2))?.stage === 'semente', 'cedo demais pra brotar');
  assert(plantState(save, minutesAfter(4))?.stage === 'broto', 'devia ter brotado');
  assert(plantState(save, minutesAfter(10))?.stage === 'muda', 'devia ser muda');
  assert(plantState(save, minutesAfter(17))?.stage === 'crescendo', 'devia estar crescendo');
  assert(plantState(save, minutesAfter(24))?.stage === 'florindo', 'devia estar florindo');
  const ready = plantState(save, minutesAfter(30));
  assert(ready?.stage === 'pronta' && ready.readyToHarvest, 'devia estar pronta');
  // Não cuidar nunca mata nem atrasa: só o tempo já leva até a colheita.
  assert(stageForGrowth(0) === 'semente', 'stageForGrowth(0) errado');
});

await test('cuidar adianta um pouquinho, com respiro anti-farm', () => {
  const { save } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  const care1 = careForPlant(save, minutesAfter(1));
  assert(care1.cared && care1.thought !== null, 'primeiro cuidado devia contar');
  assert(
    plantState(care1.save, minutesAfter(1))!.growthMinutes > 1,
    'cuidado devia adiantar o crescimento',
  );
  const spam = careForPlant(care1.save, minutesAfter(2));
  assert(!spam.cared && spam.thought === null, 'spam de cuidado devia ser ignorado');
  const care2 = careForPlant(care1.save, minutesAfter(6));
  assert(care2.cared, 'depois do respiro devia contar de novo');
});

await test('etapa nova rende fala uma vez só', () => {
  const { save } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  const early = noteStageAdvance(save, minutesAfter(1));
  assert(early.advanced === null, 'sem etapa nova, sem fala');
  const sprout = noteStageAdvance(save, minutesAfter(5));
  assert(sprout.advanced?.stage === 'broto', 'devia notar o broto');
  assert(sprout.advanced!.thought.length > 10, 'sem fala do broto');
  const again = noteStageAdvance(sprout.save, minutesAfter(6));
  assert(again.advanced === null, 'não devia repetir a fala do broto');
});

await test('colhe só pronta, terra descansa e a próxima semente gira', () => {
  const { save } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  const early = harvestPlant(save, minutesAfter(10));
  assert(early.harvested === null, 'não devia colher antes da hora');
  const done = harvestPlant(save, minutesAfter(30));
  assert(done.harvested !== null, 'devia colher pronta');
  assert(done.save.cycle === null && done.save.totalHarvests === 1, 'save pós-colheita errado');
  assert(!canPlant(done.save, minutesAfter(32)), 'terra devia descansar um pouco');
  assert(canPlant(done.save, minutesAfter(40)), 'depois do descanso devia plantar');
  const next = plantSeed(done.save, minutesAfter(40));
  assert(next.planted !== null, 'devia plantar a próxima');
  assert(
    next.planted!.def.id !== done.harvested!.def.id,
    'a próxima semente devia ser outra do bosque',
  );
});

await test('registro em memória e diário com ids estáveis', () => {
  const { save, planted } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  const node = buildGerminationNode(planted!.def, save.cyclesPlanted, T0);
  assert(node.title.includes(planted!.def.name), 'nó sem o nome da planta');
  assert(node.tags.includes('germinacao'), 'nó sem tag de germinação');
  const diary = buildGerminationDiaryEntry(planted!.def, save.cyclesPlanted, 'plantou', T0);
  assert(diary.linkedNodeId === node.id, 'diário devia ligar no nó');
  const harvestDiary = buildGerminationDiaryEntry(planted!.def, save.cyclesPlanted, 'colheu', T0);
  assert(harvestDiary.id !== diary.id, 'diário de colheita devia ser outro registro');
});

await test('save antigo/corrompido abre normal; save novo faz round-trip', () => {
  const mem = new Map<string, string>();
  const storage: GerminacaoStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => void mem.set(k, v),
  };
  assert(loadGerminacaoSave(storage).cycle === null, 'sem save devia abrir vazio');
  mem.set(GERMINACAO_STORAGE_KEY, '{quebrado');
  assert(loadGerminacaoSave(storage).cycle === null, 'save corrompido devia abrir vazio');
  mem.set(GERMINACAO_STORAGE_KEY, JSON.stringify({ schemaVersion: 99, cycle: {} }));
  assert(loadGerminacaoSave(storage).cycle === null, 'versão desconhecida devia abrir vazio');

  const { save } = plantSeed(EMPTY_GERMINACAO_SAVE, T0);
  const cared = careForPlant(save, minutesAfter(1)).save;
  saveGerminacaoSave(cared, storage);
  const loaded = loadGerminacaoSave(storage);
  assert(loaded.cycle?.seedId === save.cycle?.seedId, 'round-trip perdeu a planta');
  assert(loaded.cycle?.timesCared === 1, 'round-trip perdeu o cuidado');
  assert(
    plantState(loaded, minutesAfter(30))?.readyToHarvest === true,
    'tempo com jogo fechado devia contar pro crescimento',
  );
});

console.log(`\ncocoGerminacao: ${passed} passaram, ${failed} falharam`);
if (failures.length) {
  console.log(failures.join('\n'));
  process.exit(1);
}
