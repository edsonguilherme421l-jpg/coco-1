/**
 * Testes do pacote "vida própria": manhã, pensamento do dia, cartões de
 * descoberta colecionáveis e retorno honesto (sem fingir vida offline).
 */
import { INITIAL_MEMORY_NODES } from '../src/memoria/memorySeed';
import {
  buildDiscoveryCards,
  buildMorningBrief,
  interestFlavorForDay,
} from '../src/personagem/vida/cocoVidaPropria';
import type { CocoResearchNote } from '../src/personagem/mind/types';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`${name}: ${msg}`);
    console.error(`  ✗ ${name}\n      ${msg}`);
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const note = (patch: Partial<CocoResearchNote>): CocoResearchNote => ({
  id: 'note-1',
  title: 'Cristal do rio',
  mainQuestion: 'Por que o cristal brilha?',
  topic: 'rio',
  curiosityReason: 'brilho estranho',
  status: 'em_estudo',
  observations: [],
  knownFacts: [],
  openGaps: [],
  hypotheses: [],
  evidence: [],
  studyCount: 0,
  createdAt: '2026-12-02T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
  linkedMemoryNodeIds: [],
  linkedInvestigationIds: [],
  linkedGoalIds: [],
  linkedDiaryEntryIds: [],
  history: [],
  ...patch,
});

test('cartões nascem das memórias reais, numerados e determinísticos', () => {
  const first = buildDiscoveryCards({ memoryNodes: INITIAL_MEMORY_NODES, researchNotes: [] });
  const second = buildDiscoveryCards({ memoryNodes: INITIAL_MEMORY_NODES, researchNotes: [] });
  assert(first.length > 0, 'esperava cartões das memórias iniciais');
  assert(
    JSON.stringify(first) === JSON.stringify(second),
    'mesmo estado deveria gerar os mesmos cartões',
  );
  first.forEach((card, index) => {
    assert(card.number === index + 1, 'numeração deveria ser sequencial');
    assert(card.title.length > 0 && card.rarityReason.length > 0, 'cartão sem título/motivo');
  });
});

test('pesquisa concluída com pistas vira cartão raro ou tesouro', () => {
  const cards = buildDiscoveryCards({
    memoryNodes: [],
    researchNotes: [
      note({
        status: 'concluida',
        conclusion: 'O cristal reflete os vagalumes.',
        knownFacts: ['a', 'b', 'c'],
        evidence: ['d', 'e'],
        studyCount: 2,
      }),
    ],
  });
  assert(cards.length === 1, 'esperava 1 cartão');
  assert(
    cards[0].rarity === 'raro' || cards[0].rarity === 'tesouro',
    `raridade inesperada: ${cards[0].rarity}`,
  );
  assert(cards[0].description.includes('vagalumes'), 'conclusão deveria ir pro cartão');
});

test('tempero de interesses aparece só de vez em quando', () => {
  const cards = buildDiscoveryCards({ memoryNodes: INITIAL_MEMORY_NODES, researchNotes: [] });
  const flavored = cards.filter((c) => c.flavor);
  assert(flavored.length <= Math.ceil(cards.length / 4), 'tempero demais nos cartões');
  assert(
    interestFlavorForDay(14) === interestFlavorForDay(14),
    'sabor do dia deveria ser estável no mesmo dia',
  );
});

test('manhã usa objetivo/investigação reais e pensamento recente', () => {
  const brief = buildMorningBrief({
    dayNumber: 14,
    clockTime: '09:42',
    activeGoals: [],
    activeInvestigations: [
      {
        id: 'inv-1',
        topic: 'o cristal do rio',
        question: 'Por que brilha?',
        progress: 40,
        status: 'active',
        startedAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        findings: [],
      },
    ],
    openQuestions: [],
    recentThoughts: [
      {
        id: 't1',
        signature: 's1',
        cycleNumber: 3,
        cycleKind: 'deep',
        trigger: 'scheduled',
        text: 'O rio guarda luz mesmo de manhã.',
        createdAt: '2026-12-02T08:00:00.000Z',
      },
    ],
  });
  assert(brief.planLine.includes('cristal do rio'), 'plano deveria citar a investigação');
  assert(brief.thoughtOfDay.includes('rio guarda luz'), 'pensamento do dia deveria ser o real');
  assert(brief.awayLine === null, 'sem ausência registrada, sem resumo de retorno');
});

test('retorno após ausência é honesto: não finge vida offline', () => {
  const brief = buildMorningBrief({
    dayNumber: 14,
    clockTime: '09:42',
    activeGoals: [],
    activeInvestigations: [],
    openQuestions: [],
    recentThoughts: [],
    lastSeenAt: '2026-12-16T09:42:00.000Z',
    now: new Date('2026-12-18T09:42:00.000Z'),
  });
  assert(brief.awayLine !== null, 'esperava resumo de retorno');
  assert(
    brief.awayLine!.includes('não vivi offline'),
    'resumo deveria admitir que não viveu offline',
  );
});

test('sem histórico, manhã de estreia não inventa memória', () => {
  const brief = buildMorningBrief({
    dayNumber: 1,
    clockTime: '09:42',
    activeGoals: [],
    activeInvestigations: [],
    openQuestions: [],
    recentThoughts: [],
  });
  assert(brief.memoryLine.includes('primeiro dia'), 'estreia deveria ser assumida');
  assert(brief.thoughtSource === 'plano', 'sem pensamento real, usa o plano');
});

console.log(`\nVida própria: ${passed} passaram, ${failed} falharam`);
if (failed > 0) {
  console.error(failures.join('\n'));
  process.exit(1);
}
