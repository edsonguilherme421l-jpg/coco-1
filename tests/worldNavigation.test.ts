/**
 * Etapa 1 — testes reais de rotas seguras do WorldNavigationMap (offline).
 *
 * Verifica A* em grade caminhável, conectividade de componente principal e suavização
 * que respeita COCO_BODY_RADIUS ao redor de cabana, quadro, robô e floresta densa.
 * Harness no mesmo padrão de tests/cocoAutonomyEngine.test.ts (sem runner; sem rede).
 */
import {
  COCO_BODY_RADIUS,
  WorldNavigationMap,
  bridgeLocalToWorld,
  getWalkableSurfaceY,
  isOnBridgeCorridor,
  isPointInWater,
  setBridgeSurfaceProfile,
  worldToBridgeLocal,
} from '../src/mundo/navigation/worldNavigation';
import { CocoAutonomyEngine } from '../src/personagem/autonomy/cocoAutonomyEngine';
import { buildNature } from '../src/mundo/builders/buildNature';
import { createLowPolyMaterials } from '../src/mundo/materials/lowPolyMaterials';
import type { WorldPoint2D } from '../src/personagem/autonomy/types';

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

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function assertSafeLandRoute(
  nav: WorldNavigationMap,
  label: string,
  from: WorldPoint2D,
  to: WorldPoint2D,
): WorldPoint2D[] {
  const fromBefore = { ...from };
  const toBefore = { ...to };
  const route = nav.buildRoute(from, to);

  assert(
    from.x === fromBefore.x && from.z === fromBefore.z,
    `${label}: buildRoute não muta from`,
  );
  assert(
    to.x === toBefore.x && to.z === toBefore.z,
    `${label}: buildRoute não muta to`,
  );
  assert(route.length > 0, `${label}: rota deve ter ao menos 1 waypoint`);

  const finalWp = route[route.length - 1];
  assert(
    Math.hypot(finalWp.x - to.x, finalWp.z - to.z) <= 0.15,
    `${label}: rota deve alcançar o destino (${to.x}, ${to.z}), terminou em (${finalWp.x.toFixed(2)}, ${finalWp.z.toFixed(2)})`,
  );

  let prev = from;
  for (let i = 0; i < route.length; i++) {
    const wp = route[i];
    assert(
      !(Math.abs(wp.x - -2.15) < 0.05 && Math.abs(wp.z - -2.6) < 0.05),
      `${label}: não deve emitir waypoint antigo na água (-2.15, -2.6)`,
    );
    assert(
      nav.isWalkable(wp.x, wp.z, COCO_BODY_RADIUS),
      `${label}: waypoint[${i}] (${wp.x.toFixed(2)}, ${wp.z.toFixed(2)}) deve ser caminhável`,
    );
    assert(
      nav.isInMainComponent(wp.x, wp.z),
      `${label}: waypoint[${i}] (${wp.x.toFixed(2)}, ${wp.z.toFixed(2)}) deve estar no componente principal`,
    );

    const bridgeSegment =
      isOnBridgeCorridor(prev.x, prev.z, 0.85) ||
      isOnBridgeCorridor(wp.x, wp.z, 0.85);
    if (!bridgeSegment) {
      assert(
        nav.hasClearPath(prev, wp, COCO_BODY_RADIUS),
        `${label}: segmento (${prev.x.toFixed(2)}, ${prev.z.toFixed(2)}) -> (${wp.x.toFixed(2)}, ${wp.z.toFixed(2)}) viola COCO_BODY_RADIUS`,
      );
    }

    prev = wp;
  }

  return route;
}

async function main(): Promise<void> {
  console.log('\n=== Etapa 1 — testes reais de rotas seguras (WorldNavigationMap) ===\n');

  const materials = createLowPolyMaterials(true);
  const nature = buildNature(materials);
  const nav = new WorldNavigationMap(nature.getNavigationLayout());

  try {
    await test('todos os interestTargets têm standPoint caminhável e alcançável', () => {
      assert(nav.interestTargets.length >= 6, 'ao menos 6 alvos de interesse');
      for (const target of nav.interestTargets) {
        const sp = target.standPoint;
        assert(
          nav.isWalkable(sp.x, sp.z, COCO_BODY_RADIUS),
          `${target.id}: standPoint (${sp.x.toFixed(2)}, ${sp.z.toFixed(2)}) inválido`,
        );
        assert(
          nav.isInMainComponent(sp.x, sp.z),
          `${target.id}: standPoint isolado fora do componente principal`,
        );
        assert(
          !isPointInWater(sp.x, sp.z, COCO_BODY_RADIUS + 0.35),
          `${target.id}: standPoint dentro da faixa de água`,
        );
      }
    });

    await test('sampleRandomWalkablePoint sempre sorteia destinos válidos no componente conectado', () => {
      const rng = createSeededRng(20261203);
      const recent: WorldPoint2D[] = [];
      let origin: WorldPoint2D = { x: -3.2, z: 3.4 };
      for (let i = 0; i < 100; i++) {
        const pt = nav.sampleRandomWalkablePoint(origin, recent, rng);
        assert(
          nav.isWalkable(pt.x, pt.z, COCO_BODY_RADIUS),
          `amostra ${i} (${pt.x.toFixed(2)}, ${pt.z.toFixed(2)}) não caminhável`,
        );
        assert(
          nav.isInMainComponent(pt.x, pt.z),
          `amostra ${i} (${pt.x.toFixed(2)}, ${pt.z.toFixed(2)}) em bolsão isolado`,
        );
        recent.unshift(pt);
        if (recent.length > 6) recent.pop();
        origin = pt;
      }
    });

    await test('Cabana dos Troncos: rotas seguras contorno sul/norte/leste/oeste sem cortar paredes', () => {
      const pairs: Array<[string, WorldPoint2D, WorldPoint2D]> = [
        ['sul -> norte da cabana', { x: -5.5, z: -0.6 }, { x: -6.5, z: -8.2 }],
        ['norte -> sul da cabana', { x: -6.5, z: -8.2 }, { x: -5.5, z: -0.6 }],
        ['varanda leste -> norte da cabana', { x: -3.1, z: -2.9 }, { x: -6.5, z: -8.2 }],
        ['varanda leste -> oeste da cabana', { x: -3.1, z: -2.9 }, { x: -10.2, z: -5.0 }],
        ['oeste da cabana -> norte da cabana', { x: -10.5, z: -5.0 }, { x: -4.2, z: -8.0 }],
      ];

      for (const [label, from, to] of pairs) {
        const route = assertSafeLandRoute(nav, label, from, to);
        assert(
          route.length >= 2,
          `${label}: deveria contornar a cabana com waypoints intermediários`,
        );
      }
    });

    await test('Quadro de campo e Robô: respeita vãos estreitos atrás dos props e conecta lados opostos', () => {
      const quadro = nav.interestTargets.find((t) => t.id === 'quadro-de-campo')!;
      const robo = nav.interestTargets.find((t) => t.id === 'robo-companheiro')!;
      const cabana = nav.interestTargets.find((t) => t.id === 'cabana-troncos')!;

      assertSafeLandRoute(
        nav,
        'quadro -> norte da cabana',
        quadro.standPoint,
        { x: -6.5, z: -8.2 },
      );
      assertSafeLandRoute(
        nav,
        'norte da cabana -> quadro',
        { x: -6.5, z: -8.2 },
        quadro.standPoint,
      );
      assertSafeLandRoute(
        nav,
        'norte da cabana -> robô',
        { x: -6.5, z: -8.2 },
        robo.standPoint,
      );
      assertSafeLandRoute(
        nav,
        'quadro -> robô',
        quadro.standPoint,
        robo.standPoint,
      );
      assertSafeLandRoute(
        nav,
        'robô -> cabana',
        robo.standPoint,
        cabana.standPoint,
      );
    });

    await test('Floresta densa (oeste e leste): A* contorna árvores/arbustos/pedras com suavização segura', () => {
      const forestPairs: Array<[string, WorldPoint2D, WorldPoint2D]> = [
        ['oeste norte -> sul', { x: -6.5, z: -14.0 }, { x: -6.0, z: 12.0 }],
        ['oeste densa -> noroeste', { x: -14.8, z: -2.5 }, { x: -8.5, z: -10.5 }],
        ['oeste densa -> sudoeste', { x: -14.8, z: -2.5 }, { x: -10.2, z: 5.2 }],
        ['leste centro -> nordeste', { x: 13.3, z: 0.68 }, { x: 5.0, z: -8.0 }],
        ['leste trilha -> sudeste', { x: 7.4, z: 3.8 }, { x: 11.5, z: -10.0 }],
      ];

      for (const [label, from, to] of forestPairs) {
        assertSafeLandRoute(nav, label, from, to);
      }
    });

    await test('travessia entre margens via ponte usa segmentos de terra seguros nos dois lados', () => {
      const routeWtoE = assertSafeLandRoute(
        nav,
        'oeste cabana -> trilha leste',
        { x: -10.5, z: -5.0 },
        { x: 7.4, z: 3.8 },
      );
      assert(
        routeWtoE.some(
          (p) => Math.hypot(p.x - nav.bridgeCenter.x, p.z - nav.bridgeCenter.z) < 0.05,
        ),
        'rota oeste->leste passa pelo centro da ponte',
      );

      const routeEtoW = assertSafeLandRoute(
        nav,
        'trilha leste -> quadro',
        { x: 7.4, z: 3.8 },
        { x: -4.6, z: -0.35 },
      );
      assert(
        routeEtoW.some(
          (p) => Math.hypot(p.x - nav.bridgeCenter.x, p.z - nav.bridgeCenter.z) < 0.05,
        ),
        'rota leste->oeste passa pelo centro da ponte',
      );
    });

    await test('suavização respeita largura do corpo quando há espaço aberto (clearance confortável)', () => {
      const from = { x: -5.5, z: -0.6 };
      const to = { x: -6.5, z: -8.2 };
      const route = nav.buildRoute(from, to);
      let prev = from;
      for (const wp of route) {
        assert(
          nav.hasClearPath(prev, wp, COCO_BODY_RADIUS),
          `segmento (${prev.x.toFixed(2)}, ${prev.z.toFixed(2)}) -> (${wp.x.toFixed(2)}, ${wp.z.toFixed(2)}) falhou clearance mínimo`,
        );
        prev = wp;
      }
      // Determinismo entre chamadas repetidas
      const route2 = nav.buildRoute(from, to);
      assert(
        JSON.stringify(route) === JSON.stringify(route2),
        'buildRoute determinístico em chamadas repetidas',
      );
    });

    await test('Etapa 2 — Ponte: entradas oeste/leste livres da rocha e travessia sem invadir água', () => {
      const cocoRock = nav.circleObstacles.find((o) => o.id === 'rocha-coco-riacho');
      assert(cocoRock !== undefined, 'rocha-coco-riacho presente');

      assert(
        nav.isWalkable(nav.bridgeWestApproach.x, nav.bridgeWestApproach.z, COCO_BODY_RADIUS + 0.15),
        'bridgeWestApproach deve ser caminhável com folga',
      );
      assert(
        nav.isWalkable(nav.bridgeEastApproach.x, nav.bridgeEastApproach.z, COCO_BODY_RADIUS + 0.15),
        'bridgeEastApproach deve ser caminhável com folga',
      );
      assert(
        nav.isInMainComponent(nav.bridgeWestApproach.x, nav.bridgeWestApproach.z) &&
          nav.isInMainComponent(nav.bridgeEastApproach.x, nav.bridgeEastApproach.z),
        'entradas oeste e leste conectadas aos respectivos bancos',
      );

      const westRockClear =
        Math.hypot(nav.bridgeWestApproach.x - cocoRock!.x, nav.bridgeWestApproach.z - cocoRock!.z) -
        cocoRock!.radius;
      assert(
        westRockClear > COCO_BODY_RADIUS + 0.3,
        `entrada oeste da ponte muito próxima da rocha (${westRockClear.toFixed(2)}m)`,
      );

      // Rotas de entrada na ponte vindas de vários ângulos na margem oeste
      const westAngles: WorldPoint2D[] = [
        { x: -3.2, z: 3.4 },
        { x: -4.6, z: -0.35 },
        { x: -3.1, z: -2.9 },
        { x: -6.5, z: -8.2 },
      ];
      for (const origin of westAngles) {
        const route = assertSafeLandRoute(nav, `aproximação ponte (${origin.x}, ${origin.z})`, origin, {
          x: 7.4,
          z: 3.8,
        });
        assert(
          route.some((p) => Math.hypot(p.x - nav.bridgeCenter.x, p.z - nav.bridgeCenter.z) < 0.05),
          'rota oeste->leste atravessa o centro da ponte',
        );
      }

      // Simulação física com CocoAutonomyEngine atravessando oeste->leste e voltando leste->oeste
      let crossedEast = false;
      let crossedWestBack = false;
      let maxDeckY = -Infinity;
      let waterViolations = 0;
      let sideSlips = 0;
      const engine = new CocoAutonomyEngine({
        navigationMap: nav,
        seed: 1994,
      });

      for (let i = 0; i < 4000; i++) {
        const snap = engine.step(0.05);
        if (isPointInWater(snap.x, snap.z, 0.25) && !snap.isCrossingBridge) {
          waterViolations += 1;
        }
        const bl = worldToBridgeLocal(snap.x, snap.z);
        if (snap.isCrossingBridge) {
          maxDeckY = Math.max(maxDeckY, snap.y);
          if (Math.abs(bl.lx) < 3.2 && Math.abs(bl.lz) > 0.72) {
            sideSlips += 1;
          }
        }
        if (snap.x > 4.0) crossedEast = true;
        if (crossedEast && snap.x < -3.0) crossedWestBack = true;
        if (crossedEast && crossedWestBack) break;
      }

      assert(crossedEast && crossedWestBack, 'Coco atravessou a ponte nos dois sentidos');
      assert(maxDeckY >= 0.42, `altura no tabuleiro da ponte insuficiente (${maxDeckY.toFixed(2)})`);
      assert(waterViolations === 0, `invasões de margem/água detectadas: ${waterViolations}`);
      assert(sideSlips === 0, `escorregões laterais fora das tábuas da ponte: ${sideSlips}`);
    });

    await test('Ponte GLB: altura caminhável acompanha o topo real das tábuas (sem afundar na ponta)', () => {
      const deckYAt = (lx: number, lz = 0): number => {
        const p = bridgeLocalToWorld(lx, lz);
        return getWalkableSurfaceY(p.x, p.z);
      };

      try {
        // Fallback procedural: arco baixo, topo ≈ 0.54 no centro.
        setBridgeSurfaceProfile('procedural');
        assert(
          Math.abs(deckYAt(0) - 0.54) < 0.05,
          `procedural: centro esperado ≈0.54, obteve ${deckYAt(0).toFixed(3)}`,
        );

        // GLB normalizado (span 8.6, pivô -0.34): topo medido dos vértices.
        setBridgeSurfaceProfile('glb');
        const cases: Array<[number, number]> = [
          [0, 1.188],
          [2.398, 1.188],
          [2.921, 0.953],
          [3.366, 0.714],
          [3.814, 0.419],
          [4.3, 0.202],
          [-3.814, 0.419],
          [-4.3, 0.202],
        ];
        for (const [lx, expected] of cases) {
          const y = deckYAt(lx);
          assert(
            Math.abs(y - expected) < 0.04,
            `GLB: lx=${lx} esperado ≈${expected}, obteve ${y.toFixed(3)}`,
          );
        }

        // Perto da beirada do tabuleiro (lz=1.0, guarda-corpo em 1.53)
        // o Coco continua sobre as tábuas, sem afundar para o terreno.
        assert(
          deckYAt(0, 1.0) > 1.1,
          `GLB: beirada do tabuleiro afundou (${deckYAt(0, 1.0).toFixed(3)})`,
        );

        // Saindo da ponta, desce suave até o terreno da cabeceira (≈0.12).
        const approachY = deckYAt(4.85);
        assert(
          approachY > 0.05 && approachY < 0.22,
          `GLB: cabeceira leste fora do esperado (${approachY.toFixed(3)})`,
        );
      } finally {
        setBridgeSurfaceProfile('procedural');
      }
    });

    await test('Etapa 3 — Destravamento: contorno sem oscilação, recuo/replanejamento em canto estreito e 5 seeds sem loops', () => {
      // Testa recuperação ativa a partir da quina cabana/robô mirando o norte da cabana
      let cornerReroutes = 0;
      const cornerEngine = new CocoAutonomyEngine({
        navigationMap: nav,
        seed: 77,
        initialPosition: { x: -4.3, z: -2.4, headingRad: 1.1 },
        initialVitals: { curiosityPercent: 80, attentionPercent: 80 },
        onMilestoneEvent: (ev) => {
          if (ev.type === 'obstacle_rerouted') cornerReroutes += 1;
        },
      });
      const cornerAny = cornerEngine as unknown as {
        behaviorState: string;
        currentRoute: WorldPoint2D[];
        routeIndex: number;
      };
      cornerAny.behaviorState = 'exploring';
      cornerAny.currentRoute = nav.buildRoute({ x: -4.3, z: -2.4 }, { x: -9.5, z: -7.5 });
      cornerAny.routeIndex = 0;

      for (let i = 0; i < 400; i++) {
        cornerEngine.step(0.05);
      }
      const afterCorner = cornerEngine.getSnapshot();
      assert(
        Math.hypot(afterCorner.x - -4.3, afterCorner.z - -2.4) > 2.0,
        `Coco não escapou do canto cabana/robô (terminou em ${afterCorner.x.toFixed(2)}, ${afterCorner.z.toFixed(2)})`,
      );
      assert(cornerReroutes === 0, `esperado 0 reroutes no escape do canto, obteve ${cornerReroutes}`);

      // Validação multi-seed (5 seeds x 300s): 0 travamentos, travessias reais e chegada a marcos
      for (const seed of [20261202, 101, 202, 303, 404]) {
        let reroutes = 0;
        let arrivals = 0;
        let waterHits = 0;
        let crossings = 0;
        let lastBank = 'west';
        const eng = new CocoAutonomyEngine({
          navigationMap: nav,
          seed,
          onMilestoneEvent: (ev) => {
            if (ev.type === 'obstacle_rerouted') reroutes += 1;
            if (ev.type === 'arrived_at_interest' || ev.type === 'jazz_listened' || ev.type === 'robot_friendship' || ev.type === 'player_invite_investigated' || ev.type === 'drawing_at_table') arrivals += 1;
          },
        });
        for (let i = 0; i < 6000; i++) {
          const s = eng.step(0.05);
          if (isPointInWater(s.x, s.z, 0.25) && !s.isCrossingBridge) waterHits += 1;
          const bank = s.x < 0.7 ? 'west' : 'east';
          if (bank !== lastBank) {
            crossings += 1;
            lastBank = bank;
          }
        }
        assert(reroutes === 0, `seed ${seed}: esperado 0 obstacle_rerouted, obteve ${reroutes}`);
        assert(waterHits === 0, `seed ${seed}: invasão de água (${waterHits})`);
        assert(arrivals >= 8, `seed ${seed}: poucas chegadas a marcos (${arrivals})`);
        assert(crossings >= 2, `seed ${seed}: deveria cruzar a ponte nos dois sentidos (${crossings})`);
      }
    });
  } finally {
    nature.dispose();
    materials.dispose();
  }

  console.log(`\n=== Resultado: ${passed} passaram, ${failed} falharam ===`);
  if (failed > 0) {
    console.error('\nFalhas:\n' + failures.map((f) => ' - ' + f).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('erro fatal no teste de navegação', err);
  process.exitCode = 1;
});
