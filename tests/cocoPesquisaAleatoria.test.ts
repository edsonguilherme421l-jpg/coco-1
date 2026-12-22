/**
 * Ciclo de pesquisa aleatória: curiosidade com memória, pistas do estado
 * real, desenho com semente estável e quadro sem duplicar. Sem runner.
 */
import {
  RESEARCH_SUBJECTS,
  buildResearchBoard,
  freshSketchSeed,
  sketchVariantForSeed,
  collectResearchClues,
  loadPesquisaSave,
  markBoardBuilt,
  markSubjectChosen,
  pickRandomResearchSubject,
  researchSubjectWeight,
  savePesquisaSave,
  seededRng,
  sketchSeedFor,
  sketchThemeFor,
  type PesquisaStorage,
} from '../src/personagem/vida/cocoPesquisa';
import { buildDiscoveryCards } from '../src/personagem/vida/cocoVidaPropria';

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

const ctx = { isNight: false, collectedItemIds: [], robotFriendship: 0 };

await test('escolha aleatória com memória foge do assunto recém-escolhido', () => {
  const memory = {
    researchedSubjectIds: [] as string[],
    recentSubjectIds: ['robo-bips'],
  };
  const robo = RESEARCH_SUBJECTS.find((s) => s.id === 'robo-bips')!;
  const cristal = RESEARCH_SUBJECTS.find((s) => s.id === 'cristal-riacho')!;
  assert(
    researchSubjectWeight(robo, memory) < researchSubjectWeight(cristal, memory) / 10,
    'assunto recém-escolhido deveria pesar quase nada',
  );
  const rng = seededRng(42);
  let roboPicks = 0;
  for (let i = 0; i < 400; i++) {
    if (pickRandomResearchSubject(memory, rng).id === 'robo-bips') roboPicks++;
  }
  assert(roboPicks < 12, `robô escolhido ${roboPicks}x em 400 — repetição demais`);
});

await test('assunto nunca pesquisado pesa mais que já pesquisado', () => {
  const memory = {
    researchedSubjectIds: RESEARCH_SUBJECTS.map((s) => s.id).filter(
      (id) => id !== 'ponte-tabuas',
    ),
    recentSubjectIds: [] as string[],
  };
  const rng = seededRng(7);
  let pontePicks = 0;
  for (let i = 0; i < 400; i++) {
    if (pickRandomResearchSubject(memory, rng).id === 'ponte-tabuas') pontePicks++;
  }
  assert(pontePicks > 80, `ponte (única nova) escolhida só ${pontePicks}x em 400`);
});

await test('semente estável: mesmo cartão, mesmo desenho; cartões diferentes, nunca gêmeos', () => {
  assert(
    sketchSeedFor('nota-1', 'Robô') === sketchSeedFor('nota-1', 'Robô'),
    'mesma entrada deveria dar mesma semente',
  );
  assert(
    sketchSeedFor('nota-1', 'Robô') !== sketchSeedFor('nota-2', 'Robô'),
    'cartões diferentes não podem ter a mesma semente',
  );
  const subject = RESEARCH_SUBJECTS[0];
  const entropy = freshSketchSeed(seededRng(99));
  const first = buildResearchBoard(subject, ctx, 0, new Date(), entropy);
  const again = buildResearchBoard(subject, ctx, 0, new Date(), entropy);
  const secondRound = buildResearchBoard(subject, ctx, 1, new Date(), entropy);
  assert(first.seed === again.seed, 'mesma entropia guardada mantém a semente');
  assert(first.seed !== secondRound.seed, 'pesquisar de novo gera desenho primo, não gêmeo');
  // Começo novo no mesmo assunto: entropia nova, desenho novo (não gêmeo)
  const freshStart = buildResearchBoard(
    subject,
    ctx,
    0,
    new Date(),
    freshSketchSeed(seededRng(12345)),
  );
  assert(freshStart.seed !== first.seed, 'começo novo repetiu a semente fixa antiga');
  assert(sketchVariantForSeed(first.seed) >= 1, 'semente nova escolhe composição nova');
  assert(
    sketchVariantForSeed(sketchSeedFor('nota-1', 'Robô')) === 0,
    'semente antiga mantém composição clássica',
  );
});

await test('pistas nascem do estado real do jogo', () => {
  const cristal = RESEARCH_SUBJECTS.find((s) => s.id === 'cristal-riacho')!;
  const night = collectResearchClues(cristal, { ...ctx, isNight: true });
  assert(night.some((c) => c.includes('brilho azulzinho')), 'pista da noite faltando');
  const collected = collectResearchClues(cristal, {
    ...ctx,
    collectedItemIds: ['cristal-do-riacho'],
  });
  assert(
    collected.some((c) => c.includes('minha sacola')),
    'pista de item já coletado faltando',
  );
});

await test('quadro não duplica e save antigo/quebrado não quebra', () => {
  const board = buildResearchBoard(RESEARCH_SUBJECTS[1], ctx, 0);
  const first = markBoardBuilt(
    { researchedSubjectIds: [], recentSubjectIds: [], boards: [] },
    board,
  );
  assert(first.newlyBuilt, 'primeiro quadro deveria ser novo');
  const second = markBoardBuilt(first.save, board);
  assert(!second.newlyBuilt, 'mesmo quadro não pode duplicar');
  assert(second.save.boards.length === 1, 'quadro duplicado no save');

  const store = new Map<string, string>();
  const storage: PesquisaStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
  };
  savePesquisaSave(markSubjectChosen(first.save, 'ponte-tabuas'), storage);
  const loaded = loadPesquisaSave(storage);
  assert(loaded.boards.length === 1, 'save não recarregou o quadro');
  assert(
    loaded.recentSubjectIds.includes('ponte-tabuas'),
    'memória da escolha não persistiu',
  );
  store.set('coco.local.pesquisa.v1', '{quebrado');
  assert(loadPesquisaSave(storage).boards.length === 0, 'save quebrado deveria virar vazio');
});

await test('tema do desenho vem do assunto e cartão antigo ganha desenho', () => {
  assert(sketchThemeFor('Robô da Clareira') === 'robo', 'tema robô');
  assert(sketchThemeFor('Cristal do Riacho') === 'cristal', 'tema cristal');
  assert(sketchThemeFor('Cantinho do Jazz') === 'gramofone', 'tema jazz');
  assert(sketchThemeFor('Coisa misteriosa') === 'bosque', 'tema genérico');
  const cards = buildDiscoveryCards({
    memoryNodes: [
      {
        id: 'n1',
        explorerId: 'coco-explorer-01',
        type: 'discovery',
        title: 'Ponte de Tábuas',
        summary: 'Atravessei a ponte.',
        timestampLabel: 'ontem',
        importance: 0.6,
        tags: ['ponte'],
        metadata: {},
        createdAt: '2026-12-17T10:00:00.000Z',
      },
    ],
    researchNotes: [],
  });
  assert(cards.length === 1, 'cartão antigo sumiu');
  assert(cards[0].sketchTheme === 'ponte', 'cartão antigo sem tema de desenho');
  assert(typeof cards[0].sketchSeed === 'number', 'cartão antigo sem semente');
});

console.log(`\ncocoPesquisaAleatoria: ${passed} passaram, ${failed} falharam`);
if (failed > 0) {
  console.log(failures.join('\n'));
  process.exit(1);
}
