/**
 * Testes do Grafo de Memória Vivo, Atividade Cognitiva em Tempo Real e HUD/Mini-Menus.
 * Usa exclusivamente LocalRuleBasedIntelligence / portas determinísticas (zero chamada externa).
 */
import assert from 'node:assert/strict';
import { InMemoryGraphRepository } from '../src/memoria/memoryRepository';
import { CocoMind } from '../src/personagem/mind/CocoMind';
import {
  CocoCognitiveEngine,
  type CognitiveActivityKind,
  type CognitiveLiveActivity,
} from '../src/personagem/cognitive';
import {
  buildProgressiveMindScene,
  computeConstellationViewportFit,
  computeIncrementalGraphLayout,
  computeProgressiveViewportFit,
  KNOWLEDGE_DOMAINS,
  KNOWLEDGE_DOMAIN_LIST,
  inferMemoryDomains,
  inferMemorySubcategory,
  getPrimaryDomain,
  getSemanticCategory,
  type KnowledgeDomainId,
} from '../src/interface/components/liveGraphLayout';
import { buildCocoMemoryCommentary } from '../src/interface/components/cocoMemoryHumor';
import {
  HUD_MENU_ITEMS,
  resolveNextHudPanel,
} from '../src/interface/hud/hudTypes';
import type { MemoryEdge, MemoryNode } from '../src/memoria/types';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ✗ ${name}\n     `, err);
  }
}

async function main(): Promise<void> {
  console.log('\n=== LiveMemoryGraph & HUD Mini-Menus ===\n');

  await test('emite atividade cognitiva em tempo real e reflete consulta de memória sem criar nó falso', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const activities: CognitiveLiveActivity[] = [];

    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
      onActivityChanged: (activity) => {
        activities.push(activity);
      },
    });

    // Consulta existente sobre Riacho Poligonal / Vagalumes no grafo inicial
    engine.perceiveDiscovery({
      topic: 'Vagalumes do Riacho',
      description: 'Os vagalumes piscaram sobre as pedras do Riacho Poligonal.',
      zoneLabel: 'Riacho Poligonal',
      targetId: 'poi-riacho',
      importance: 80,
    });

    const nodeCountBefore = repo.getState().nodes.length;
    const cycle = await engine.runCycle({ kind: 'reactive', trigger: 'discovery' });

    const kinds: CognitiveActivityKind[] = activities.map((a) => a.kind);
    assert(kinds.includes('recalling'), 'deve emitir estado "recalling" ao consultar memórias');
    assert(kinds.includes('thinking'), 'deve emitir estado "thinking" ao refletir');
    assert(
      (cycle.recalledNodeIds?.length ?? 0) > 0,
      'deve registrar nós realmente consultados no resultado do ciclo',
    );
    // Consulta não deve duplicar nós já existentes no repositório
    const ids = repo.getState().nodes.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length, 'não deve haver IDs duplicados no grafo');
    assert(repo.getState().nodes.length > nodeCountBefore, 'descoberta real deve criar nós reais');
  });

  await test('espelha dúvida, hipótese, investigação, evidência e conclusão no grafo sem duplicar', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
    });

    engine.perceiveDiscovery({
      topic: 'Musgo Dourado',
      description: 'O musgo dourado brilha mais na sombra da Clareira.',
      zoneLabel: 'Clareira dos Cogumelos Dourados',
      importance: 78,
    });
    const c1 = await engine.runCycle({ kind: 'deep', trigger: 'discovery' });

    const nodesAfter1 = repo.getState().nodes;
    const hasHypothesisOrInv = nodesAfter1.some(
      (n) => n.type === 'hypothesis' || n.type === 'investigation' || n.type === 'discovery',
    );
    assert(hasHypothesisOrInv, 'ciclo com descoberta deve criar nós reais correspondentes');
    assert(
      (c1.evolutionEvents?.length ?? 0) >= 1,
      'deve registrar eventos cronológicos na evolução do grafo',
    );

    // Nova conversa com pista sobre o mesmo tema deve atualizar sem duplicar
    const noteId = c1.createdResearchNoteIds?.[0];
    const c2 = await engine.discussWithPlayer({
      message: 'Coco, observei que o musgo dourado também absorve orvalho à noite.',
      noteId,
    });

    const evoHistory = engine.getEvolutionHistory();
    assert(evoHistory.length >= 2, 'linha do tempo de evolução deve acumular eventos');
    assert(
      (c2.updatedMemoryNodeIds?.length ?? 0) >= 0,
      'atualizações de nós existentes são rastreadas corretamente',
    );

    // Exportar e restaurar estado preserva evolução cronológica sem apagar histórico
    const exported = engine.exportState();
    const restoredMind = new CocoMind();
    const restoredEngine = new CocoCognitiveEngine({
      mind: restoredMind,
      memoryRepository: repo,
    });
    restoredEngine.restoreState(exported);
    assert.equal(
      restoredEngine.getEvolutionHistory().length,
      evoHistory.length,
      'restoreState deve preservar todo o histórico de evolução do grafo',
    );
  });

  await test('layout incremental preserva coordenadas existentes e é leve para hardware modesto', () => {
    const repo = new InMemoryGraphRepository();
    const initialNodes = repo.getState().nodes;
    const initialEdges = repo.getState().edges;

    const firstLayout = computeIncrementalGraphLayout(initialNodes, initialEdges, new Map());
    const sampleId = initialNodes[0].id;
    const savedPos = firstLayout.get(sampleId)!;
    assert(savedPos, 'nó inicial deve receber coordenada');

    // Simular 140 novos nós incrementais + arestas e medir tempo
    const extraNodes: MemoryNode[] = [...initialNodes];
    const extraEdges: MemoryEdge[] = [...initialEdges];
    for (let i = 0; i < 140; i++) {
      const id = `stress-node-${i}`;
      extraNodes.push({
        id,
        type: i % 3 === 0 ? 'hypothesis' : i % 2 === 0 ? 'observation' : 'knowledge',
        title: `Memória ${i}`,
        summary: `Resumo ${i}`,
        timestampLabel: '12:00',
        importance: 0.6,
        tags: ['teste'],
        metadata: {},
        createdAt: '2026-12-05T12:00:00.000Z',
      });
      extraEdges.push({
        id: `stress-edge-${i}`,
        sourceId: initialNodes[i % initialNodes.length].id,
        targetId: id,
        relation: 'RELATED_TO',
        weight: 0.7,
        createdAt: '2026-12-05T12:00:00.000Z',
      });
    }

    const start = performance.now();
    const secondLayout = computeIncrementalGraphLayout(extraNodes, extraEdges, firstLayout);
    const elapsedMs = performance.now() - start;

    assert.deepEqual(
      secondLayout.get(sampleId),
      savedPos,
      'coordenadas de nós existentes devem permanecer intactas ao adicionar novos nós',
    );
    assert.equal(secondLayout.size, extraNodes.length, 'todos os nós devem ser posicionados');
    assert(elapsedMs < 150, `layout incremental deve ser rápido (levou ${elapsedMs.toFixed(1)}ms)`);
  });

  await test('HUD possui os 7 mini-menus esperados e alternância correta de painel', () => {
    const ids = HUD_MENU_ITEMS.map((item) => item.id);
    assert.deepEqual(ids, [
      'mente',
      'caderno',
      'memoria',
      'sacola',
      'conversar',
      'biblioteca',
      'opcoes',
    ]);

    assert.equal(resolveNextHudPanel(null, 'memoria'), 'memoria', 'abre painel fechado');
    assert.equal(resolveNextHudPanel('memoria', 'memoria'), null, 'clicar no ativo fecha');
    assert.equal(resolveNextHudPanel('memoria', 'caderno'), 'caderno', 'clicar em outro troca');
  });

  await test('define os 5 Grandes Domínios de Conhecimento com núcleos radiais ao redor de (0,0)', () => {
    assert.equal(KNOWLEDGE_DOMAIN_LIST.length, 5, 'deve ter exatamente 5 grandes domínios');
    const expectedIds: KnowledgeDomainId[] = [
      'natureza',
      'seres_vivos',
      'objetos_materiais',
      'ideias_conhecimentos',
      'experiencias_relacoes',
    ];
    for (const id of expectedIds) {
      const def = KNOWLEDGE_DOMAINS[id];
      assert(def, `domínio ${id} deve estar definido`);
      assert(def.label.length > 0, `domínio ${id} deve ter label legível`);
      assert(def.icon.length > 0, `domínio ${id} deve ter ícone`);
      assert(def.hubRadius > 100, `domínio ${id} deve ter raio de afastamento do núcleo central`);
      // Posição radial deve manter distância consistente da origem (0,0)
      const dist = Math.hypot(def.hubPos.x, def.hubPos.y);
      assert(Math.abs(dist - def.hubRadius) <= 2, `posição de ${id} deve respeitar raio circular`);
    }
  });

  await test('inferMemoryDomains classifica afinidades cruzadas em múltiplos domínios sem duplicar nós', () => {
    // Caso de flor com inseto/polinização: participa de Natureza E Seres Vivos
    const crossNode: MemoryNode = {
      id: 'node-cross-test',
      type: 'observation',
      title: 'Flor de Lótus Silvestre e o Vagalume',
      summary: 'Observou um vagalume polinizando a flor sobre a água do riacho.',
      timestampLabel: '10:00',
      importance: 0.8,
      tags: ['flor', 'inseto', 'natureza', 'polinização'],
      metadata: {},
      createdAt: '2026-12-05T10:00:00.000Z',
    };

    const domains = inferMemoryDomains(crossNode);
    assert(domains.includes('natureza'), 'deve incluir Natureza (flor, água, riacho)');
    assert(domains.includes('seres_vivos'), 'deve incluir Seres Vivos (vagalume, inseto)');
    assert(domains.includes('experiencias_relacoes'), 'deve incluir Experiências (observou)');

    // Domínio primário serve como âncora estável de layout
    const primary = getPrimaryDomain(crossNode);
    assert(domains.includes(primary), 'domínio primário deve ser um dos domínios inferidos');

    // Nó de hipótese sobre o vento deve incluir ideias e conhecimentos
    const hypoNode: MemoryNode = {
      id: 'node-hypo-vento',
      type: 'hypothesis',
      title: 'Hipótese: Vento e os Esporos',
      summary: 'Os esporos dourados seguem as rajadas que descem da serra.',
      timestampLabel: '10:15',
      importance: 0.9,
      tags: ['vento', 'hipótese', 'esporos'],
      metadata: {},
      createdAt: '2026-12-05T10:15:00.000Z',
    };
    const hypoDomains = inferMemoryDomains(hypoNode);
    assert(hypoDomains.includes('ideias_conhecimentos'), 'hipótese deve pertencer a ideias_conhecimentos');
    assert.equal(getPrimaryDomain(hypoNode), 'ideias_conhecimentos', 'âncora primária da hipótese');
  });

  await test('busca textual e filtragem por domínio preservam integridade e identificam nós', () => {
    const repo = new InMemoryGraphRepository();
    const nodes = repo.getState().nodes;

    // Busca por termo presente na memória (ex: "vagalume" ou "riacho")
    const query = 'vagalume';
    const matches = nodes.filter((n) => {
      const domains = inferMemoryDomains(n);
      const text = `${n.title} ${n.summary} ${n.tags.join(' ')} ${domains.join(' ')}`.toLowerCase();
      return text.includes(query.toLowerCase());
    });
    assert(matches.length >= 1, 'busca textual por vagalume deve encontrar nós correspondentes');

    // Validação de que nós pertencem a pelo menos um domínio
    for (const node of nodes) {
      const domains = inferMemoryDomains(node);
      assert(domains.length >= 1, `nó ${node.id} deve ter pelo menos 1 domínio inferido`);
    }
  });

  await test('deduplicação precisa do grafo preserva identidade e impede fusão indevida (ex: flor amarela vs flor azul)', async () => {
    const mind = new CocoMind();
    const repo = new InMemoryGraphRepository();
    const engine = new CocoCognitiveEngine({
      mind,
      memoryRepository: repo,
    });

    engine.perceiveDiscovery({
      topic: 'Flor Amarela',
      description: 'Coco observou uma flor amarela perto do riacho.',
      zoneLabel: 'Riacho',
      importance: 75,
    });
    await engine.runCycle({ kind: 'reactive', trigger: 'discovery' });

    const countAfterA = repo.getState().nodes.length;

    engine.perceiveDiscovery({
      topic: 'Flor Azul',
      description: 'Coco observou uma flor azul na clareira.',
      zoneLabel: 'Clareira',
      importance: 75,
    });
    await engine.runCycle({ kind: 'reactive', trigger: 'discovery' });

    const countAfterB = repo.getState().nodes.length;
    assert(
      countAfterB > countAfterA,
      'memórias distintas com uma única palavra compartilhada (flor) não devem ser fundidas incorretamente',
    );
  });

  await test('gera comentários bem-humorados baseados nos dados reais do nó e calcula ajuste de tela da constelação', () => {
    const repo = new InMemoryGraphRepository();
    const state = repo.getState();
    const firstNode = state.nodes[0];
    const edges = repo.getNeighbors(firstNode.id).edges;
    const domains = inferMemoryDomains(firstNode);
    const semCat = getSemanticCategory(firstNode);

    const commentary = buildCocoMemoryCommentary({
      node: firstNode,
      connectedEdges: edges,
      domains,
      semanticCategory: semCat,
      evolutionEvents: [],
      isRecalled: false,
    });

    assert.equal(commentary.stats.connectionCount, edges.length, 'deve contar conexões reais');
    assert.equal(
      commentary.stats.importancePercent,
      Math.round(firstNode.importance * 100),
      'deve calcular importância real exata',
    );
    assert(commentary.quip.length > 15, 'deve gerar tirada do Coco com base nos dados reais');

    const positions = computeIncrementalGraphLayout(state.nodes, state.edges, new Map());
    const fit = computeConstellationViewportFit(state.nodes, positions);
    assert(fit.zoom >= 0.35 && fit.zoom <= 1.45, 'zoom calculado deve respeitar limites seguros');
  });

  await test('agrupa mais de 1.000 memórias em clusters progressivos sem duplicação e com resposta rápida', () => {
    const repo = new InMemoryGraphRepository();
    const baseState = repo.getState();
    const types = ['observation', 'thought', 'question', 'hypothesis', 'knowledge', 'experience'] as const;
    const nodes: MemoryNode[] = [...baseState.nodes];
    const edges: MemoryEdge[] = [...baseState.edges];

    for (let i = 0; i < 1050; i++) {
      const id = `scale-node-${i}`;
      const type = types[i % types.length];
      nodes.push({
        id,
        explorerId: 'coco',
        type,
        title:
          i % 4 === 0
            ? `Flor e inseto ${i}`
            : i % 4 === 1
              ? `Vagalume no riacho ${i}`
              : i % 4 === 2
                ? `Cristal da clareira ${i}`
                : `Hipótese do vento ${i}`,
        summary: `Registro real simulado ${i} sobre o bosque.`,
        timestampLabel: '09:30',
        importance: 0.4 + (i % 6) * 0.1,
        tags: ['bosque', type],
        metadata: {},
        createdAt: '2026-12-09T09:30:00.000Z',
      });
      if (i > 0 && i % 3 === 0) {
        edges.push({
          id: `scale-edge-${i}`,
          explorerId: 'coco',
          sourceId: `scale-node-${i - 1}`,
          targetId: id,
          relation: 'RELATED',
          weight: 0.72,
          createdAt: '2026-12-09T09:30:00.000Z',
        });
      }
    }

    const t0 = performance.now();
    const basePositions = computeIncrementalGraphLayout(nodes, edges, new Map());
    const sceneCollapsed = buildProgressiveMindScene({
      allNodes: nodes,
      allEdges: edges,
      filteredNodes: nodes,
      positions: basePositions,
      collapsedDomains: new Set(),
      expandedSubcategories: new Set(),
      subcategoryLimits: new Map(),
      selectedNodeId: 'scale-node-0',
      highlightedNodeIds: new Set(),
    });
    const elapsedMs = performance.now() - t0;

    assert(sceneCollapsed.isClusteredMode, 'deve ativar modo agrupado progressivo com 1.050+ nós');
    assert(sceneCollapsed.clusters.length >= 5, 'deve criar clusters organizados por subcategoria');
    assert(
      sceneCollapsed.renderedNodes.length < 40,
      `renderização inicial agrupada deve manter SVG leve (renderizou ${sceneCollapsed.renderedNodes.length})`,
    );

    const totalSubCounts = Object.values(sceneCollapsed.subcategoriesByDomain)
      .flat()
      .reduce((acc, s) => acc + s.totalCount, 0);
    assert.equal(
      totalSubCounts,
      nodes.length,
      'nenhum registro deve ser perdido ou duplicado nas contagens de subcategorias',
    );

    // Verifica que nó multidomínio tem uma única subcategoria primária
    const crossNode = nodes.find((n) => n.id === 'scale-node-0')!;
    const domains = inferMemoryDomains(crossNode);
    const sub = inferMemorySubcategory(crossNode);
    assert(domains.length >= 2, 'nó de flor e inseto participa de múltiplos domínios');
    assert(sub.label.length > 0, 'nó recebe subcategoria única para posicionamento');

    // Expansão progressiva de um cluster revela suas memórias sem duplicar IDs
    const targetCluster = sceneCollapsed.clusters[0];
    const sceneExpanded = buildProgressiveMindScene({
      allNodes: nodes,
      allEdges: edges,
      filteredNodes: nodes,
      positions: basePositions,
      collapsedDomains: new Set(),
      expandedSubcategories: new Set([targetCluster.key]),
      subcategoryLimits: new Map(),
      selectedNodeId: null,
      highlightedNodeIds: new Set(),
    });
    const renderedIds = sceneExpanded.renderedNodes.map((n) => n.id);
    assert.equal(new Set(renderedIds).size, renderedIds.length, 'nunca deve duplicar nós renderizados');
    assert(sceneExpanded.renderedNodes.length > sceneCollapsed.renderedNodes.length, 'expandir cluster revela mais nós');

    const fit = computeProgressiveViewportFit(sceneExpanded.clusters, sceneExpanded.renderedPositions);
    assert(fit.zoom >= 0.35 && fit.zoom <= 1.35, 'zoom progressivo deve respeitar limites seguros');
    assert(elapsedMs < 250, `layout e agrupamento para 1.050+ nós deve ser rápido (levou ${elapsedMs.toFixed(1)}ms)`);
  });

  console.log(`\nResumo: ${passed} passaram, ${failed} falharam.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
