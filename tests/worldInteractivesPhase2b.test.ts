/**
 * Fase 2B dos interativos: mesa de desenho, itens escondidos
 * colecionáveis e noite de verdade. Harness sem runner; sem rede.
 */
import {
  HIDDEN_ITEMS,
  buildDrawingNode,
  buildHiddenItemNode,
  chooseDrawing,
  collectedItemIdsFrom,
  currentDiscoveryCards,
  hiddenItemById,
  loadFase2bSave,
  markItemCollected,
  nightThoughtForRound,
  saveFase2bSave,
  type Fase2bSave,
  type Fase2bStorage,
} from '../src/personagem/vida/cocoFase2b';
import { buildDiscoveryCards } from '../src/personagem/vida/cocoVidaPropria';
import { WorldNavigationMap, COCO_BODY_RADIUS } from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import { buildDrawingTable, DRAWING_TABLE_POSITION } from '../src/mundo/builders/buildDrawingTable';
import { buildHiddenItems } from '../src/mundo/builders/buildHiddenItems';
import { createLowPolyMaterials } from '../src/mundo/materials/lowPolyMaterials';
import type { MemoryNode } from '../src/memoria/types';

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

function fakeStorage(): Fase2bStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

function discoveryNode(id: string, title: string, importance: number, day: string): MemoryNode {
  return {
    id,
    explorerId: 'coco-explorer-01',
    type: 'discovery',
    title,
    summary: `Descoberta real: ${title}`,
    timestampLabel: 'ontem',
    importance,
    tags: ['bosque'],
    metadata: {},
    createdAt: `2026-12-${day}T10:00:00.000Z`,
  };
}

async function main(): Promise<void> {
  console.log('=== Interativos Fase 2B ===');

  await test('itens escondidos: 3 segredos com raridade honesta (sem sorteio)', () => {
    assert(HIDDEN_ITEMS.length === 3, 'três itens escondidos');
    const cards = buildDiscoveryCards({
      memoryNodes: HIDDEN_ITEMS.map((item) => buildHiddenItemNode(item)),
      researchNotes: [],
    });
    const byTitle = new Map(cards.map((c) => [c.title, c]));
    assert(byTitle.get('Castanha Dourada')?.rarity === 'raro', 'castanha é rara');
    assert(
      byTitle.get('Cristal do Riacho')?.rarity === 'tesouro',
      'cristal é tesouro do bosque',
    );
    assert(byTitle.get('Pena Azul do Pinheiro')?.rarity === 'incomum', 'pena é incomum');
    const crystal = hiddenItemById('cristal-do-riacho');
    assert(crystal?.glowsAtNight === true, 'cristal é o segredo que brilha no escuro');
  });

  await test('coleta persistente: coletado não reaparece (save + grafo)', () => {
    const storage = fakeStorage();
    let save: Fase2bSave = loadFase2bSave(storage);
    assert(save.collectedItemIds.length === 0, 'começa sem coleta');

    const first = markItemCollected(save, 'castanha-dourada');
    assert(first.newlyCollected, 'primeira coleta registra');
    save = first.save;
    const again = markItemCollected(save, 'castanha-dourada');
    assert(!again.newlyCollected, 'coletar de novo não duplica');
    assert(again.save.collectedItemIds.length === 1, 'continua um só');

    saveFase2bSave(save, storage);
    const reloaded = loadFase2bSave(storage);
    assert(
      collectedItemIdsFrom(reloaded, []).has('castanha-dourada'),
      'depois de recarregar, continua coletado',
    );

    // Mesmo sem o save da 2B, o nó de memória da coleta segura a verdade.
    const emptySave = loadFase2bSave(fakeStorage());
    const node = buildHiddenItemNode(hiddenItemById('cristal-do-riacho')!);
    assert(
      collectedItemIdsFrom(emptySave, [node]).has('cristal-do-riacho'),
      'nó de memória também marca coletado',
    );
    // Save corrompido/antigo não quebra: volta vazio e honesto.
    const broken = fakeStorage();
    broken.setItem('coco.local.fase2b.v1', '{"schemaVersion":99}');
    assert(loadFase2bSave(broken).collectedItemIds.length === 0, 'save inválido não quebra');
  });

  await test('desenho sem descoberta não inventa cartão (rabisco honesto)', () => {
    const choice = chooseDrawing([], []);
    assert(choice.kind === 'rabisco', 'sem descoberta é rabisco de treino');
    assert(choice.card === null, 'rabisco não tem cartão');
    assert(buildDrawingNode(choice) === null, 'rabisco não cria nó nem cartão');
    assert(/treino/i.test(choice.description), 'texto diz que é treino');
  });

  await test('desenho de descoberta recente vira cartão assinado; redesenho não duplica', () => {
    const nodes = [
      discoveryNode('desc-rio', 'O riacho canta', 0.6, '10'),
      discoveryNode('desc-cristal', 'Cristal do Riacho', 0.95, '12'),
    ];
    const cards = currentDiscoveryCards(nodes, []);
    const choice = chooseDrawing(cards, []);
    assert(choice.kind === 'nova-descoberta', 'desenha a descoberta mais recente');
    assert(choice.card?.title === 'Cristal do Riacho', 'a mais recente é o cristal');

    const node = buildDrawingNode(choice);
    assert(node?.type === 'drawing', 'nó de desenho criado');
    const cardsAfter = currentDiscoveryCards([...nodes, node!], []);
    assert(
      cardsAfter.some((c) => c.title === 'Desenho: Cristal do Riacho'),
      'desenho assinado entra no álbum como cartão',
    );

    // Tudo já desenhado: redesenha a memória mais querida, sem cartão novo.
    const redraw = chooseDrawing(cardsAfter, ['desc-rio', 'desc-cristal']);
    assert(redraw.kind === 'memoria-querida', 'redesenha memória querida');
    assert(redraw.card?.title === 'Cristal do Riacho', 'a mais querida é o tesouro');
    assert(buildDrawingNode(redraw) === null, 'redesenho não cria cartão duplicado');
  });

  await test('navegação: mesa e esconderijos alcançáveis, sem quebrar rotas', () => {
    const nav = new WorldNavigationMap();
    const table = nav.interestTargets.find((t) => t.id === 'mesa-de-desenho');
    assert(table, 'mesa é alvo de interesse');
    assert(
      nav.isWalkable(table!.standPoint.x, table!.standPoint.z, COCO_BODY_RADIUS),
      'ponto de parada da mesa é caminhável',
    );
    assert(
      Math.hypot(
        table!.standPoint.x - DRAWING_TABLE_POSITION.x,
        table!.standPoint.z - DRAWING_TABLE_POSITION.z,
      ) >= 0.6,
      'ele para fora do tronco-mesa (sem atravessar)',
    );
    for (const item of HIDDEN_ITEMS) {
      const stand = nav.findNearestWalkableSpot(item.standPoint, item.position);
      assert(
        nav.isWalkable(stand.x, stand.z, COCO_BODY_RADIUS),
        `parada alcançável: ${item.name}`,
      );
      const route = nav.buildRoute({ x: -2.4, z: 2.1 }, stand);
      assert(route.length > 0, `rota até o esconderijo: ${item.name}`);
      const last = route[route.length - 1];
      assert(
        Math.hypot(last.x - item.position.x, last.z - item.position.z) <= 2.2,
        `rota chega pertinho do item: ${item.name}`,
      );
    }
    // Alvos antigos continuam de pé.
    for (const id of ['cabana-troncos', 'robo-companheiro', 'cantinho-do-jazz', 'quadro-de-campo']) {
      assert(nav.interestTargets.some((t) => t.id === id), `alvo antigo intacto: ${id}`);
    }
  });

  await test('autonomia: convite pra desenhar leva à mesa e desenha; noite acalma', () => {
    const engine = new CocoAutonomyEngine({
      navigationMap: new WorldNavigationMap(),
      seed: 7,
      initialPosition: { x: -2.4, z: 2.1, headingRad: 0.78 },
      initialVitals: { curiosityPercent: 90, energyPercent: 85, attentionPercent: 90 },
    });
    for (let i = 0; i < 20; i++) engine.step(0.05);
    const invite = engine.inviteDrawAtTable();
    assert(invite.accepted, 'aceita o convite pra desenhar');
    let drawing = false;
    for (let i = 0; i < 3000 && !drawing; i++) {
      const snap = engine.step(0.05);
      drawing =
        snap.currentTargetId === 'mesa-de-desenho' &&
        snap.behaviorState === 'observing' &&
        snap.socialActivity === 'drawing';
    }
    assert(drawing, 'chegou na mesa e está desenhando');

    assert(engine.getSnapshot().isNight === false, 'começa de dia');
    engine.setNightMode(true);
    assert(engine.getSnapshot().isNight === true, 'noite ligada na autonomia');
    engine.setNightMode(false);
    assert(engine.getSnapshot().isNight === false, 'volta pro dia sem travar');
  });

  await test('noite: pensamentos quietos determinísticos, sem repetir em sequência', () => {
    const a = nightThoughtForRound(0);
    const b = nightThoughtForRound(1);
    assert(a !== b, 'rodadas seguidas mudam o pensamento');
    assert(nightThoughtForRound(0) === a, 'mesma rodada, mesmo pensamento');
  });

  await test('builders 3D: mesa e itens montam, coletado some, cristal acende à noite', () => {
    const materials = createLowPolyMaterials(true);
    const table = buildDrawingTable(materials);
    assert(table.group.name === 'MesaDeDesenho', 'mesa montada');
    table.update(1.2, true);
    table.dispose();

    const items = buildHiddenItems(materials);
    assert(items.group.children.length === 3, 'três itens no mundo');
    items.update(1.0, 0);
    items.update(1.0, 1);
    items.setCollected('castanha-dourada');
    assert(items.isCollectedVisual('castanha-dourada'), 'coletado some do mundo');
    const castanhaGroup = items.group.children.find(
      (c) => c.name === 'ItemEscondido:castanha-dourada',
    );
    assert(castanhaGroup?.visible === false, 'grupo do coletado invisível');
    items.dispose();
    materials.dispose();
  });

  console.log(`\n${passed} passaram, ${failed} falharam`);
  if (failed > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}

void main();
