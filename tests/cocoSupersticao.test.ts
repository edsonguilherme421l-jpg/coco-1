/**
 * Superstição própria: nasce de acontecimento real, uma por vez,
 * ritual reforça, mundo contrariando enfraquece até aposentar,
 * save antigo abre normal. Sem runner, como os outros testes.
 */
import {
  EMPTY_SUPERSTICAO_SAVE,
  activeSuperstition,
  applySuperstitionEvent,
  buildSuperstitionDiaryEntry,
  buildSuperstitionNode,
  contradictSuperstition,
  followSuperstitionRitual,
  loadSupersticaoSave,
  saveSupersticaoSave,
  superstitionDefById,
  type SupersticaoStorage,
} from '../src/personagem/vida/cocoSupersticao';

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

await test('crença nasce de acontecimento real, com fala de nascimento', () => {
  const { save, born } = applySuperstitionEvent(
    EMPTY_SUPERSTICAO_SAVE,
    'robo-amizade',
  );
  assert(born !== null, 'devia nascer a crença do robô');
  assert(born!.def.id === 'cumprimentar-o-robo', 'crença errada');
  assert(born!.belief.strength === 60, 'força inicial devia ser 60');
  assert(born!.def.bornThought.length > 10, 'sem fala de nascimento');
  assert(activeSuperstition(save)?.def.id === 'cumprimentar-o-robo', 'não ficou ativa');
});

await test('uma crença por vez: acontecimento novo não atropela a ativa', () => {
  const first = applySuperstitionEvent(EMPTY_SUPERSTICAO_SAVE, 'robo-amizade');
  const second = applySuperstitionEvent(first.save, 'jazz-tocando');
  assert(second.born === null, 'não devia nascer outra com uma ativa');
  assert(
    activeSuperstition(second.save)?.def.id === 'cumprimentar-o-robo',
    'crença ativa mudou',
  );
});

await test('ritual no momento certo reforça; momento errado não faz nada', () => {
  const { save } = applySuperstitionEvent(EMPTY_SUPERSTICAO_SAVE, 'robo-amizade');
  const wrong = followSuperstitionRitual(save, 'anoiteceu');
  assert(wrong.thought === null, 'ritual fora de hora não devia falar');
  const right = followSuperstitionRitual(save, 'antes-da-pesquisa');
  assert(right.thought !== null && right.thought.includes('robô'), 'sem fala do ritual');
  assert(right.save.current!.strength === 68, 'seguir devia reforçar +8');
  assert(right.save.current!.timesFollowed === 1, 'não contou o ritual');
});

await test('mundo contrariando enfraquece, gera dúvida e aposenta', () => {
  let { save } = applySuperstitionEvent(EMPTY_SUPERSTICAO_SAVE, 'ponte-noite');
  const first = contradictSuperstition(save);
  assert(!first.retired && first.thought !== null, 'primeira dúvida devia só enfraquecer');
  assert(first.save.current!.strength === 40, 'força devia cair pra 40');
  const second = contradictSuperstition(first.save);
  assert(second.retired, 'segunda contrariedade devia aposentar (60-20-20=20)');
  assert(second.thought !== null, 'aposentadoria sem fala');
  assert(activeSuperstition(second.save) === null, 'aposentada não pode seguir ativa');
  // Aposentada não renasce igual; outra crença pode nascer depois.
  const again = applySuperstitionEvent(second.save, 'ponte-noite');
  assert(again.born === null, 'crença aposentada renasceu');
  const other = applySuperstitionEvent(second.save, 'jazz-tocando');
  assert(other.born?.def.id === 'folha-no-jazz', 'nova crença devia poder nascer');
});

await test('save antigo sem a chave abre normal e persiste a crença', () => {
  const store = new Map<string, string>();
  const storage: SupersticaoStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
  };
  const empty = loadSupersticaoSave(storage);
  assert(empty.current === null, 'save antigo devia abrir vazio, sem quebrar');
  const { save } = applySuperstitionEvent(empty, 'castanha-coletada');
  saveSupersticaoSave(save, storage);
  const loaded = loadSupersticaoSave(storage);
  assert(
    activeSuperstition(loaded)?.def.id === 'castanha-virada-pra-lua',
    'crença não persistiu',
  );
  store.set('coco.local.supersticao.v1', '{"schemaVersion":99}');
  assert(loadSupersticaoSave(storage).current === null, 'schema estranho devia cair no vazio');
});

await test('nó de memória e diário registram a crença', () => {
  const def = superstitionDefById('cumprimentar-o-robo')!;
  const node = buildSuperstitionNode(def);
  assert(node.type === 'hypothesis', 'nó devia ser hipótese');
  assert(node.summary.includes(def.rule), 'nó sem a regra da crença');
  const diary = buildSuperstitionDiaryEntry(def);
  assert(diary.linkedNodeId === node.id, 'diário não aponta pro nó');
});

console.log(`\ncocoSupersticao: ${passed} passaram, ${failed} falharam`);
if (failed > 0) {
  console.log(failures.join('\n'));
  process.exit(1);
}
