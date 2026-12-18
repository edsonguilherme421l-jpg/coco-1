/**
 * Pensamentos leves variados + sem sistema de energia.
 * Offline e determinístico.
 */
import { pickLightThought } from '../src/personagem/cognitive/lightThoughts';
import { CocoCognitiveEngine } from '../src/personagem/cognitive/CocoCognitiveEngine';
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

async function main(): Promise<void> {
  console.log('\n=== Pensamentos leves variados ===\n');

  await test('anti-repetição: sequência longa sem repetir texto em janela curta', () => {
    const recent: string[] = [];
    const kinds = ['moment', 'arrival', 'invite', 'called', 'plant', 'river', 'lantern', 'jazz', 'robot', 'discovery', 'goal'] as const;
    for (let seq = 0; seq < 44; seq++) {
      const choice = pickLightThought(
        {
          kind: kinds[seq % kinds.length],
          label: 'Robô da Clareira',
          zoneLabel: 'Clareira dos Cogumelos Dourados',
          goalLabel: 'Explorar Robô da Clareira por iniciativa própria',
          memoryTitle: 'Dança Luminosa dos Vagalumes',
          curiosityPercent: 92,
        },
        recent,
        seq,
      );
      assert(!recent.slice(0, 4).includes(choice.text), `repetiu em sequência curta: ${choice.text}`);
      assert(!/energia|cansad|descans/i.test(choice.text), `frase de energia: ${choice.text}`);
      recent.unshift(choice.text);
    }
    const distinct = new Set(recent);
    assert(distinct.size >= 30, `pouca variedade: ${distinct.size} textos distintos`);
  });

  await test('interesses PC, jogos, jazz e desenho aparecem ao longo do dia', () => {
    const recent: string[] = [];
    const texts: string[] = [];
    for (let seq = 0; seq < 24; seq++) {
      const choice = pickLightThought(
        { kind: 'moment', label: 'a clareira', zoneLabel: 'Clareira', curiosityPercent: 80 },
        recent,
        seq,
      );
      texts.push(choice.text);
      recent.unshift(choice.text);
    }
    const joined = texts.join(' ').toLowerCase();
    assert(joined.includes('pc'), 'PC aparece');
    assert(joined.includes('joguinho') || joined.includes('jogo'), 'jogos aparecem');
    assert(joined.includes('jazz'), 'jazz aparece');
    assert(joined.includes('desenh'), 'desenho aparece');
  });

  await test('evento gera pensamento formal imediato e distinto', async () => {
    const cog = new CocoCognitiveEngine({ mind: new CocoMind() });
    const a = cog.recordLightThought(
      { kind: 'called', zoneLabel: 'Clareira', curiosityPercent: 90 },
      { force: true },
    );
    const b = cog.recordLightThought(
      { kind: 'invite', label: 'a margem do riacho', zoneLabel: 'Riacho', curiosityPercent: 95 },
      { force: true },
    );
    const c = cog.recordLightThought(
      { kind: 'arrival', label: 'a margem do riacho', zoneLabel: 'Riacho', curiosityPercent: 96 },
      { force: true },
    );
    assert(a && b && c, 'pensamentos criados');
    assert(a!.text !== b!.text && b!.text !== c!.text, 'textos distintos');
    assert(cog.getRecentThoughts().length >= 3, 'histórico formal atualizado');
    assert(cog.getRecentThoughts()[0].text === c!.text, 'mais recente é a chegada');
  });

  await test('save antigo com energia é ignorado', () => {
    const mind = new CocoMind();
    mind.restoreState({ emotional: { energy: 1, restNeed: 99, fear: 20 } as never });
    const emotional = mind.getEmotionalState() as unknown as Record<string, unknown>;
    assert(!('energy' in emotional), 'sem energy');
    assert(!('restNeed' in emotional), 'sem restNeed');
    assert(emotional.fear === 20, 'outros campos restauram');

    const cog = new CocoCognitiveEngine({ mind });
    cog.restoreState({
      activeIntention: {
        id: 'old', type: 'rest_and_reflect', summary: 'Descansar', reason: 'antigo',
        priority: 50, createdAt: new Date().toISOString(), expiresAfterCycles: 3, cyclesElapsed: 0,
      } as never,
      lastWorldContext: { energyPercent: 10, isResting: true, zoneLabel: 'Clareira' } as never,
    });
    assert(cog.getActiveIntention()?.type === 'observe_focus', 'intenção antiga migra');
    const snap = cog.getSnapshot() as unknown as { lastWorldContext: Record<string, unknown> };
    assert(!('energyPercent' in snap.lastWorldContext), 'contexto sem energia');
  });

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error('erro fatal no teste', err); process.exitCode = 1; });
