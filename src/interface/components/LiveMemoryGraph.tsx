import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { InMemoryGraphRepository } from '../../memoria/memoryRepository';
import type { MemoryNode } from '../../memoria/types';
import type { MemoryEvolutionEvent } from '../../personagem/cognitive/types';
import { useSimulation } from '../../simulacao/SimulationContext';
import { buildCocoMemoryCommentary, buildCoreCommentary } from './cocoMemoryHumor';
import {
  KNOWLEDGE_DOMAINS,
  KNOWLEDGE_DOMAIN_LIST,
  SEMANTIC_CATEGORIES,
  buildProgressiveMindScene,
  computeIncrementalGraphLayout,
  computeProgressiveViewportFit,
  getPrimaryDomain,
  getSemanticCategory,
  inferMemoryDomains,
  inferMemorySubcategory,
  type GraphNodePosition,
  type KnowledgeDomainId,
  type MindClusterNode,
  type SemanticCategoryId,
} from './liveGraphLayout';

type GraphSubView = 'graph' | 'evolution';

interface LiveMemoryGraphProps {
  compact?: boolean;
  initialSelectedNodeId?: string | null;
}

const PULSE_TTL_MS = 4500;
const MAX_CONCURRENT_PULSE_NODES = 6;
const MAX_CONCURRENT_PULSE_EDGES = 6;
const SIDEBAR_QUICK_LIST_LIMIT = 60;

// Estrelas sutis de fundo determinísticas (zero loop contínuo)
const AMBIENT_SKY_SPECKS = Array.from({ length: 36 }, (_, idx) => {
  const angle = idx * 2.39996;
  const dist = 70 + ((idx * 41) % 430);
  return {
    id: idx,
    x: Math.round(Math.cos(angle) * dist * 1.35),
    y: Math.round(Math.sin(angle) * dist * 0.95),
    r: idx % 5 === 0 ? 1.6 : 1.0,
    opacity: idx % 4 === 0 ? 0.36 : 0.18,
  };
});

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16) || 'agora';
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function formatReadableDate(iso: string, fallback: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback || 'Sessão atual';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} · ${hh}:${min}`;
}

function getActivityIcon(kind: string): string {
  switch (kind) {
    case 'recalling':
      return 'history';
    case 'thinking':
      return 'psychology';
    case 'associating':
      return 'hub';
    case 'hypothesizing':
      return 'science';
    case 'investigating':
      return 'manage_search';
    case 'learning':
      return 'school';
    default:
      return 'visibility';
  }
}

function getEvolutionIcon(kind: MemoryEvolutionEvent['kind']): string {
  switch (kind) {
    case 'node_created':
      return 'add_circle';
    case 'node_updated':
      return 'edit_note';
    case 'edge_created':
      return 'share';
    case 'question_to_research':
      return 'menu_book';
    case 'investigation_evolved':
      return 'manage_search';
  }
}

function getEvolutionLabel(kind: MemoryEvolutionEvent['kind']): string {
  switch (kind) {
    case 'node_created':
      return 'Nova estrela';
    case 'node_updated':
      return 'Ideia atualizada';
    case 'edge_created':
      return 'Nova conexão';
    case 'question_to_research':
      return 'Dúvida → Pesquisa';
    case 'investigation_evolved':
      return 'Investigação';
  }
}

function getRelationLabel(relation: string): string {
  switch (relation) {
    case 'OBSERVED_AT':
      return 'Observado em';
    case 'TRIGGERED_THOUGHT':
      return 'Gerou pensamento';
    case 'COLLECTED_AT':
      return 'Coletado em';
    case 'INSPIRED_BY':
      return 'Inspirado por';
    case 'ASSOCIATED_WITH':
      return 'Associado a';
    case 'FOUND':
      return 'Encontrado';
    case 'LEARNED':
      return 'Aprendeu';
    case 'ASKED':
      return 'Perguntou sobre';
    case 'INVESTIGATED':
      return 'Investigou';
    case 'RELATED':
      return 'Relacionado a';
    case 'DISCOVERED_FROM':
      return 'Descoberto de';
    case 'SOURCE':
      return 'Fonte';
    default:
      return relation;
  }
}

function renderSemanticGlyph(
  categoryId: SemanticCategoryId,
  starColor: string,
  radius: number,
  isSelected: boolean,
) {
  switch (categoryId) {
    case 'experiencia': {
      // Estrela-bússola de 4 pontas para experiências & descobertas vividas
      const outer = radius * 1.32;
      const inner = radius * 0.44;
      const path = `M 0 ${-outer} L ${inner} ${-inner} L ${outer} 0 L ${inner} ${inner} L 0 ${outer} L ${-inner} ${inner} L ${-outer} 0 L ${-inner} ${-inner} Z`;
      return (
        <g>
          <path
            d={path}
            fill={starColor}
            stroke={isSelected ? '#ffffff' : '#101d15'}
            strokeWidth={isSelected ? 1.8 : 1.1}
          />
          <circle cx="0" cy="0" r={radius * 0.28} fill="#ffffff" opacity="0.92" />
        </g>
      );
    }
    case 'conhecimento': {
      // Selo dourado com halo de evidência para conhecimento consolidado
      const outer = radius * 1.08;
      const inner = radius * 0.4;
      const path = `M 0 ${-outer} L ${inner} ${-inner} L ${outer} 0 L ${inner} ${inner} L 0 ${outer} L ${-inner} ${inner} L ${-outer} 0 L ${-inner} ${-inner} Z`;
      return (
        <g>
          <circle
            cx="0"
            cy="0"
            r={radius * 1.12}
            fill="rgba(253, 224, 71, 0.16)"
            stroke={starColor}
            strokeWidth={isSelected ? 2.2 : 1.5}
          />
          <path d={path} fill={starColor} />
        </g>
      );
    }
    case 'hipotese': {
      // Prisma tracejado para hipóteses em teste
      const r = radius * 1.12;
      return (
        <g>
          <polygon
            points={`0,${-r} ${r},0 0,${r} ${-r},0`}
            fill="rgba(103, 232, 249, 0.22)"
            stroke={starColor}
            strokeWidth={isSelected ? 2.2 : 1.5}
            strokeDasharray="3 2"
          />
          <circle cx="0" cy="0" r={radius * 0.34} fill={starColor} />
        </g>
      );
    }
    case 'duvida': {
      // Anel aberto com interrogação para dúvidas
      return (
        <g>
          <circle
            cx="0"
            cy="0"
            r={radius * 1.04}
            fill="rgba(251, 191, 36, 0.18)"
            stroke={starColor}
            strokeWidth={isSelected ? 2.2 : 1.6}
            strokeDasharray="5 3"
          />
          <text
            x="0"
            y="4.5"
            textAnchor="middle"
            fontSize={Math.max(11, Math.round(radius * 0.9))}
            fontWeight="800"
            fill={starColor}
          >
            ?
          </text>
        </g>
      );
    }
    case 'pensamento': {
      // Duplo núcleo suave para pensamentos e reflexões
      return (
        <g>
          <circle
            cx="0"
            cy="0"
            r={radius * 1.06}
            fill="rgba(196, 181, 253, 0.22)"
            stroke={starColor}
            strokeWidth={isSelected ? 2 : 1.3}
          />
          <circle cx="-2.4" cy="0" r={radius * 0.36} fill={starColor} />
          <circle cx="3" cy="-2" r={radius * 0.22} fill="#ffffff" opacity="0.88" />
        </g>
      );
    }
    default: {
      // Orbe nítido com pupila de observação direta
      return (
        <g>
          <circle
            cx="0"
            cy="0"
            r={radius}
            fill={starColor}
            stroke={isSelected ? '#ffffff' : '#101d15'}
            strokeWidth={isSelected ? 2 : 1.1}
          />
          <circle cx="0" cy="0" r={radius * 0.34} fill="#ffffff" opacity="0.88" />
        </g>
      );
    }
  }
}

export function LiveMemoryGraph({
  compact = false,
  initialSelectedNodeId = null,
}: LiveMemoryGraphProps) {
  const { state } = useSimulation();
  const {
    explorer,
    memoryGraph,
    researchNotes,
    cognitiveActivity,
    memoryEvolutionHistory,
    recentGraphPulse,
  } = state;

  const [subView, setSubView] = useState<GraphSubView>('graph');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : !compact,
  );
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(Boolean(initialSelectedNodeId));

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomainFilter, setSelectedDomainFilter] = useState<'all' | KnowledgeDomainId>('all');
  const [selectedSubcategoryFilter, setSelectedSubcategoryFilter] = useState<string | null>(null);
  const [selectedSemanticFilter, setSelectedSemanticFilter] = useState<'all' | SemanticCategoryId>('all');
  const [expandedSidebarDomains, setExpandedSidebarDomains] = useState<Set<KnowledgeDomainId>>(
    () => new Set(['natureza', 'ideias_conhecimentos']),
  );

  const [collapsedDomains, setCollapsedDomains] = useState<Set<KnowledgeDomainId>>(new Set());
  const [expandedSubcategories, setExpandedSubcategories] = useState<Set<string>>(new Set());
  const [subcategoryLimits, setSubcategoryLimits] = useState<Map<string, number>>(new Map());
  const [forceExpandAll, setForceExpandAll] = useState<boolean>(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    initialSelectedNodeId ?? null,
  );
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [searchResultIndex, setSearchResultIndex] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  const [zoom, setZoom] = useState<number>(compact ? 0.96 : 1.02);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  const repository = useMemo(
    () => new InMemoryGraphRepository(memoryGraph),
    [memoryGraph],
  );

  const nodeById = useMemo(
    () => new Map(memoryGraph.nodes.map((n) => [n.id, n])),
    [memoryGraph.nodes],
  );

  // Cache incremental de posições base (para grafos pequenos / estáveis)
  const positionsCacheRef = useRef<Map<string, GraphNodePosition>>(new Map());
  const basePositions = useMemo(() => {
    const next = computeIncrementalGraphLayout(
      memoryGraph.nodes,
      memoryGraph.edges,
      positionsCacheRef.current,
    );
    positionsCacheRef.current = next;
    return next;
  }, [memoryGraph.nodes, memoryGraph.edges]);

  // Destaques temporários de pulso cognitivo em tempo real
  const [pulseNow, setPulseNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!recentGraphPulse.atMs) return;
    setPulseNow(Date.now());
    const remaining = Math.max(200, recentGraphPulse.atMs + PULSE_TTL_MS - Date.now());
    const timer = window.setTimeout(() => {
      setPulseNow(Date.now());
    }, remaining + 40);
    return () => window.clearTimeout(timer);
  }, [recentGraphPulse]);

  const pulseActive =
    recentGraphPulse.atMs > 0 && pulseNow - recentGraphPulse.atMs < PULSE_TTL_MS;

  const recalledSet = useMemo(() => {
    const ids = new Set<string>();
    if (cognitiveActivity.kind === 'recalling') {
      for (const id of cognitiveActivity.recalledNodeIds.slice(0, MAX_CONCURRENT_PULSE_NODES)) {
        ids.add(id);
      }
    }
    if (pulseActive) {
      for (const id of recentGraphPulse.recalledNodeIds.slice(0, MAX_CONCURRENT_PULSE_NODES)) {
        ids.add(id);
      }
    }
    return ids;
  }, [cognitiveActivity, pulseActive, recentGraphPulse.recalledNodeIds]);

  const createdNodeSet = useMemo(
    () =>
      new Set(
        pulseActive ? recentGraphPulse.createdNodeIds.slice(0, MAX_CONCURRENT_PULSE_NODES) : [],
      ),
    [pulseActive, recentGraphPulse.createdNodeIds],
  );

  const updatedNodeSet = useMemo(
    () =>
      new Set(
        pulseActive ? recentGraphPulse.updatedNodeIds.slice(0, MAX_CONCURRENT_PULSE_NODES) : [],
      ),
    [pulseActive, recentGraphPulse.updatedNodeIds],
  );

  const createdEdgeSet = useMemo(
    () =>
      new Set(
        pulseActive ? recentGraphPulse.createdEdgeIds.slice(0, MAX_CONCURRENT_PULSE_EDGES) : [],
      ),
    [pulseActive, recentGraphPulse.createdEdgeIds],
  );

  const highlightedNodeIds = useMemo(() => {
    const set = new Set<string>();
    recalledSet.forEach((id) => set.add(id));
    createdNodeSet.forEach((id) => set.add(id));
    updatedNodeSet.forEach((id) => set.add(id));
    return set;
  }, [recalledSet, createdNodeSet, updatedNodeSet]);

  const nodeDomainsMap = useMemo(() => {
    const map = new Map<string, KnowledgeDomainId[]>();
    for (const node of memoryGraph.nodes) {
      map.set(node.id, inferMemoryDomains(node));
    }
    return map;
  }, [memoryGraph.nodes]);

  const nodeSubcategoryMap = useMemo(() => {
    const map = new Map<string, { key: string; label: string; domainId: KnowledgeDomainId }>();
    for (const node of memoryGraph.nodes) {
      const domId = getPrimaryDomain(node);
      const sub = inferMemorySubcategory(node, domId);
      map.set(node.id, { key: `${domId}:${sub.id}`, label: sub.label, domainId: domId });
    }
    return map;
  }, [memoryGraph.nodes]);

  const domainNodeCounts = useMemo(() => {
    const counts: Record<KnowledgeDomainId, number> = {
      natureza: 0,
      seres_vivos: 0,
      objetos_materiais: 0,
      ideias_conhecimentos: 0,
      experiencias_relacoes: 0,
    };
    for (const node of memoryGraph.nodes) {
      const domains = nodeDomainsMap.get(node.id) ?? [];
      for (const d of domains) {
        counts[d] = (counts[d] || 0) + 1;
      }
    }
    return counts;
  }, [memoryGraph.nodes, nodeDomainsMap]);

  const semanticCounts = useMemo(() => {
    const counts: Record<SemanticCategoryId, number> = {
      pensamento: 0,
      duvida: 0,
      observacao: 0,
      hipotese: 0,
      conhecimento: 0,
      experiencia: 0,
    };
    for (const node of memoryGraph.nodes) {
      const cat = getSemanticCategory(node);
      counts[cat.id] = (counts[cat.id] || 0) + 1;
    }
    return counts;
  }, [memoryGraph.nodes]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const hasActiveFilters =
    normalizedSearch.length > 0 ||
    selectedDomainFilter !== 'all' ||
    selectedSubcategoryFilter !== null ||
    selectedSemanticFilter !== 'all';

  const filteredNodes = useMemo(() => {
    return memoryGraph.nodes.filter((node) => {
      const domains = nodeDomainsMap.get(node.id) ?? [];
      const subInfo = nodeSubcategoryMap.get(node.id);
      const sem = getSemanticCategory(node);

      if (selectedDomainFilter !== 'all' && !domains.includes(selectedDomainFilter)) {
        return false;
      }
      if (selectedSubcategoryFilter && subInfo?.key !== selectedSubcategoryFilter) {
        return false;
      }
      if (selectedSemanticFilter !== 'all' && sem.id !== selectedSemanticFilter) {
        return false;
      }
      if (normalizedSearch) {
        const domainLabels = domains.map((d) => KNOWLEDGE_DOMAINS[d].label).join(' ');
        const haystack = `${node.title} ${node.summary} ${node.tags.join(' ')} ${sem.label} ${domainLabels} ${subInfo?.label ?? ''}`.toLowerCase();
        if (!haystack.includes(normalizedSearch)) {
          return false;
        }
      }
      return true;
    });
  }, [
    memoryGraph.nodes,
    nodeDomainsMap,
    nodeSubcategoryMap,
    selectedDomainFilter,
    selectedSubcategoryFilter,
    selectedSemanticFilter,
    normalizedSearch,
  ]);

  const progressiveScene = useMemo(
    () =>
      buildProgressiveMindScene({
        allNodes: memoryGraph.nodes,
        allEdges: memoryGraph.edges,
        filteredNodes,
        positions: basePositions,
        collapsedDomains,
        expandedSubcategories,
        subcategoryLimits,
        selectedNodeId,
        highlightedNodeIds,
        forceExpandAll,
      }),
    [
      memoryGraph.nodes,
      memoryGraph.edges,
      filteredNodes,
      basePositions,
      collapsedDomains,
      expandedSubcategories,
      subcategoryLimits,
      selectedNodeId,
      highlightedNodeIds,
      forceExpandAll,
    ],
  );

  // Nó, domínio ou núcleo selecionado (nunca seleciona memória aleatória se busca vier vazia)
  const isCoreSelected = selectedNodeId === 'coco-core';
  const activeDomainDef = useMemo(() => {
    if (!selectedNodeId || !selectedNodeId.startsWith('domain:')) return null;
    const domId = selectedNodeId.replace('domain:', '') as KnowledgeDomainId;
    return KNOWLEDGE_DOMAINS[domId] ?? null;
  }, [selectedNodeId]);

  const activeNode: MemoryNode | null = useMemo(() => {
    if (!selectedNodeId || isCoreSelected || selectedNodeId.startsWith('domain:')) {
      return null;
    }
    return nodeById.get(selectedNodeId) ?? null;
  }, [selectedNodeId, isCoreSelected, nodeById]);

  const traversal = useMemo(
    () => repository.getNeighbors(activeNode?.id ?? ''),
    [repository, activeNode?.id],
  );

  const highlightFocusId = hoveredNodeId ?? activeNode?.id ?? null;

  const connectedToHighlightSet = useMemo(() => {
    const set = new Set<string>();
    if (!highlightFocusId) return set;
    set.add(highlightFocusId);
    for (const edge of progressiveScene.visibleEdges) {
      if (edge.sourceId === highlightFocusId) set.add(edge.targetId);
      if (edge.targetId === highlightFocusId) set.add(edge.sourceId);
    }
    return set;
  }, [highlightFocusId, progressiveScene.visibleEdges]);

  const activeCommentary = useMemo(() => {
    if (!traversal.centerNode) return null;
    const node = traversal.centerNode;
    return buildCocoMemoryCommentary({
      node,
      connectedEdges: traversal.edges,
      domains: nodeDomainsMap.get(node.id) ?? [],
      semanticCategory: getSemanticCategory(node),
      evolutionEvents: memoryEvolutionHistory,
      isRecalled: recalledSet.has(node.id),
    });
  }, [traversal, nodeDomainsMap, memoryEvolutionHistory, recalledSet]);

  // Evidências reais associadas ao nó selecionado (metadados + caderno de pesquisas + diário)
  const activeNodeEvidences = useMemo(() => {
    if (!activeNode) return { items: [] as string[], linkedNotesCount: 0 };
    const items: string[] = [];
    const md = activeNode.metadata ?? {};

    if (typeof md.zoneLabel === 'string' && md.zoneLabel.trim()) {
      items.push(`Local observado: ${md.zoneLabel.trim()}`);
    }
    if (typeof md.evidenceCount === 'number' && md.evidenceCount > 0) {
      items.push(`${md.evidenceCount} ${md.evidenceCount === 1 ? 'evidência registrada' : 'evidências registradas'}`);
    }
    if (typeof md.status === 'string' && md.status.trim()) {
      const progressPart = typeof md.progress === 'number' ? ` (${md.progress}%)` : '';
      items.push(`Estado da investigação: ${md.status}${progressPart}`);
    }
    if (typeof md.source === 'string' && md.source.trim()) {
      items.push(`Origem: ${md.source.trim()}`);
    }
    if (typeof md.confidence === 'number') {
      items.push(`Confiança estimada: ${Math.round(md.confidence * 100)}%`);
    }

    const matchingNotes = researchNotes.filter(
      (note) =>
        note.linkedMemoryNodeIds.includes(activeNode.id) ||
        activeNode.title.toLowerCase().includes(note.topic.toLowerCase()),
    );
    for (const note of matchingNotes.slice(0, 3)) {
      for (const ev of note.evidence.slice(0, 3)) {
        if (ev && !items.includes(ev)) {
          items.push(ev);
        }
      }
    }

    const matchingDiary = memoryGraph.diaryEntries.filter(
      (entry) => entry.linkedNodeId === activeNode.id,
    );
    for (const d of matchingDiary.slice(0, 2)) {
      const label = `${d.timeLabel} · ${d.description}`;
      if (!items.includes(label)) items.push(label);
    }

    return { items, linkedNotesCount: matchingNotes.length };
  }, [activeNode, researchNotes, memoryGraph.diaryEntries]);

  const activeNodeEvolution = useMemo(() => {
    if (!activeNode) return [];
    return memoryEvolutionHistory.filter(
      (ev) => ev.nodeId === activeNode.id || (ev.relatedNodeIds?.includes(activeNode.id) ?? false),
    );
  }, [activeNode, memoryEvolutionHistory]);

  // Centralizar suavemente o canvas em um nó real (expandindo domínio/subcategoria se preciso)
  const focusNode = useCallback(
    (nodeId: string, preferredZoom?: number) => {
      const target = nodeById.get(nodeId);
      if (!target) return;

      const subInfo = nodeSubcategoryMap.get(nodeId);
      if (subInfo) {
        setCollapsedDomains((prev) => {
          if (!prev.has(subInfo.domainId)) return prev;
          const next = new Set(prev);
          next.delete(subInfo.domainId);
          return next;
        });
        setExpandedSubcategories((prev) => {
          if (prev.has(subInfo.key)) return prev;
          const next = new Set(prev);
          next.add(subInfo.key);
          return next;
        });
      }

      setSelectedNodeId(nodeId);
      setInspectorOpen(true);
      setSubView('graph');

      const nextZoom = preferredZoom ?? Math.max(zoom, 1.05);
      if (preferredZoom !== undefined || zoom < 1.05) {
        setZoom(nextZoom);
      }

      // Usa posição calculada na cena ou aguarda o próximo frame se recém-expandido
      const currentPos = progressiveScene.renderedPositions.get(nodeId) ?? basePositions.get(nodeId);
      if (currentPos) {
        setPan({
          x: Math.round(-currentPos.x * nextZoom),
          y: Math.round(-currentPos.y * nextZoom),
        });
      }
    },
    [nodeById, nodeSubcategoryMap, zoom, progressiveScene.renderedPositions, basePositions],
  );

  // Quando o nó selecionado muda ou é recém-expandido, garante que o pan acompanha a posição real renderizada
  const lastCenteredIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeNode) return;
    if (lastCenteredIdRef.current === activeNode.id) return;
    const pos = progressiveScene.renderedPositions.get(activeNode.id);
    if (pos) {
      lastCenteredIdRef.current = activeNode.id;
      setPan({
        x: Math.round(-pos.x * zoom),
        y: Math.round(-pos.y * zoom),
      });
    }
  }, [activeNode, progressiveScene.renderedPositions, zoom]);

  // Sincroniza seleção externa vinda do Caderno / Mente / Biblioteca
  useEffect(() => {
    if (initialSelectedNodeId && nodeById.has(initialSelectedNodeId)) {
      lastCenteredIdRef.current = null;
      focusNode(initialSelectedNodeId);
    }
  }, [initialSelectedNodeId, nodeById, focusNode]);

  // Busca / filtro: centraliza o resultado encontrado e nunca seleciona memória aleatória se zero resultados
  useEffect(() => {
    if (filteredNodes.length === 0 && hasActiveFilters) {
      setSelectedNodeId(null);
      setInspectorOpen(false);
      setSearchResultIndex(0);
      return;
    }

    if (!normalizedSearch) {
      setSearchResultIndex(0);
      return;
    }

    const first = filteredNodes[0];
    if (!first) return;
    setSearchResultIndex(0);
    lastCenteredIdRef.current = null;
    focusNode(first.id, Math.max(zoom, 1.05));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedSearch, selectedDomainFilter, selectedSubcategoryFilter, selectedSemanticFilter]);

  const stepSearchResult = useCallback(
    (delta: number) => {
      if (filteredNodes.length === 0) return;
      const nextIdx = (searchResultIndex + delta + filteredNodes.length) % filteredNodes.length;
      const target = filteredNodes[nextIdx];
      if (!target) return;
      setSearchResultIndex(nextIdx);
      lastCenteredIdRef.current = null;
      focusNode(target.id, Math.max(zoom, 1.08));
    },
    [filteredNodes, searchResultIndex, focusNode, zoom],
  );

  const focusCore = useCallback(() => {
    lastCenteredIdRef.current = null;
    setSelectedNodeId('coco-core');
    setInspectorOpen(true);
    setSubView('graph');
    setPan({ x: 0, y: 0 });
    setZoom(compact ? 0.96 : 1.02);
  }, [compact]);

  const fitToScreen = useCallback(() => {
    const fitted = computeProgressiveViewportFit(
      progressiveScene.clusters,
      progressiveScene.renderedPositions,
    );
    setZoom(fitted.zoom);
    setPan(fitted.pan);
  }, [progressiveScene.clusters, progressiveScene.renderedPositions]);

  const resetToOverview = useCallback(() => {
    lastCenteredIdRef.current = null;
    setExpandedSubcategories(new Set());
    setSubcategoryLimits(new Map());
    setCollapsedDomains(new Set());
    setForceExpandAll(false);
    setSelectedNodeId(null);
    setInspectorOpen(false);
    setPan({ x: 0, y: 0 });
    setZoom(compact ? 0.94 : 1.0);
  }, [compact]);

  const clearAllFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedDomainFilter('all');
    setSelectedSubcategoryFilter(null);
    setSelectedSemanticFilter('all');
    setCollapsedDomains(new Set());
    setSearchResultIndex(0);
  }, []);

  const toggleDomainCollapse = useCallback((domainId: KnowledgeDomainId) => {
    setCollapsedDomains((prev) => {
      const next = new Set(prev);
      if (next.has(domainId)) {
        next.delete(domainId);
      } else {
        next.add(domainId);
      }
      return next;
    });
  }, []);

  const toggleAllDomains = useCallback(() => {
    if (collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length) {
      setCollapsedDomains(new Set());
    } else {
      setCollapsedDomains(new Set(KNOWLEDGE_DOMAIN_LIST.map((d) => d.id)));
    }
  }, [collapsedDomains.size]);

  const handleClusterClick = useCallback(
    (cluster: MindClusterNode) => {
      lastCenteredIdRef.current = null;
      if (!cluster.isExpanded) {
        setExpandedSubcategories((prev) => {
          const next = new Set(prev);
          next.add(cluster.key);
          return next;
        });
        setPan({
          x: Math.round(-cluster.x * Math.max(zoom, 0.95)),
          y: Math.round(-cluster.y * Math.max(zoom, 0.95)),
        });
      } else if (cluster.hiddenCount > 0) {
        setSubcategoryLimits((prev) => {
          const next = new Map(prev);
          next.set(cluster.key, (prev.get(cluster.key) ?? 24) + 24);
          return next;
        });
      } else {
        setExpandedSubcategories((prev) => {
          const next = new Set(prev);
          next.delete(cluster.key);
          return next;
        });
      }
    },
    [zoom],
  );

  const handleWheel = useCallback((e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom((prev) => Math.max(0.35, Math.min(2.4, Number((prev * factor).toFixed(2)))));
  }, []);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if ((e.target as HTMLElement).closest('[data-graph-interactive="true"]')) return;
      dragStateRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      setIsDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [pan],
  );

  const handlePointerMove = useCallback((e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragStateRef.current.moved = true;
    }
    setPan({
      x: dragStateRef.current.originX + dx,
      y: dragStateRef.current.originY + dy,
    });
  }, []);

  const handlePointerUp = useCallback((e: ReactPointerEvent<SVGSVGElement>) => {
    if (dragStateRef.current.active) {
      dragStateRef.current.active = false;
      setIsDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* released */
      }
    }
  }, []);

  // Domínios secundários do nó destacado para mostrar pontes sutis sem duplicar o nó
  const activeSecondaryDomainBridges = useMemo(() => {
    if (!highlightFocusId) return [];
    const focusNodeObj = nodeById.get(highlightFocusId);
    const focusPos = progressiveScene.renderedPositions.get(highlightFocusId);
    if (!focusNodeObj || !focusPos) return [];
    const primary = getPrimaryDomain(focusNodeObj);
    const domains = nodeDomainsMap.get(focusNodeObj.id) ?? [];
    return domains
      .filter((d) => d !== primary && !collapsedDomains.has(d))
      .map((d) => ({
        domainId: d,
        from: focusPos,
        to: KNOWLEDGE_DOMAINS[d].hubPos,
        color: KNOWLEDGE_DOMAINS[d].glow,
      }));
  }, [highlightFocusId, nodeById, progressiveScene.renderedPositions, nodeDomainsMap, collapsedDomains]);

  const quickListNodes = useMemo(
    () => filteredNodes.slice(0, SIDEBAR_QUICK_LIST_LIMIT),
    [filteredNodes],
  );

  return (
    <div className="flex-1 flex flex-col gap-2 w-full h-full min-h-0 overflow-hidden">
      {/* Barra superior limpa e orgânica */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/35">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {subView === 'graph' && (
            <button
              type="button"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-expanded={sidebarOpen}
              aria-label={sidebarOpen ? 'Recolher barra lateral de exploração' : 'Abrir barra lateral de exploração'}
              className={`h-9 px-3 rounded-lg text-[12.5px] font-label-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                sidebarOpen
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'bg-surface-container hover:bg-surface-container-high text-on-surface border border-outline-variant/40'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]">
                {sidebarOpen ? 'left_panel_close' : 'left_panel_open'}
              </span>
              <span>Explorar</span>
            </button>
          )}

          <div className="min-w-0 flex items-center gap-2 truncate">
            <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
              {getActivityIcon(cognitiveActivity.kind)}
            </span>
            <span className="font-title-sm text-[13px] text-on-surface whitespace-nowrap shrink-0">
              {cognitiveActivity.label}
            </span>
            <span className="text-outline-variant hidden sm:inline shrink-0" aria-hidden="true">
              ·
            </span>
            <span className="font-body-sm text-[12px] text-on-surface-variant truncate hidden sm:inline">
              {cognitiveActivity.summary}
            </span>
            {cognitiveActivity.recalledNodeIds.length > 0 && (
              <>
                <span className="text-outline-variant hidden xl:inline shrink-0" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => focusNode(cognitiveActivity.recalledNodeIds[0])}
                  className="hidden xl:inline font-label-sm text-[11.5px] text-tertiary underline decoration-dotted hover:text-primary cursor-pointer truncate max-w-[24ch] shrink-0"
                >
                  Lembrou: {cognitiveActivity.recalledNodeTitles[0] ?? cognitiveActivity.recalledNodeIds[0]}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden md:inline font-mono text-[11.5px] tabular-nums text-on-surface-variant">
            {memoryGraph.nodes.length} memórias · {memoryGraph.edges.length} conexões
          </span>

          <div className="flex items-center p-0.5 rounded-lg bg-surface-container-high">
            <button
              type="button"
              onClick={() => setSubView('graph')}
              className={`px-3 py-1.5 rounded-md font-label-sm text-[12px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                subView === 'graph'
                  ? 'bg-surface-container-lowest text-primary shadow-sm font-semibold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Mapa Mental
            </button>
            <button
              type="button"
              onClick={() => setSubView('evolution')}
              className={`px-3 py-1.5 rounded-md font-label-sm text-[12px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                subView === 'evolution'
                  ? 'bg-surface-container-lowest text-primary shadow-sm font-semibold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Evolução ({memoryEvolutionHistory.length})
            </button>
          </div>
        </div>
      </div>

      {subView === 'evolution' ? (
        <section
          aria-label="Histórico de evolução da memória"
          className="flex-1 min-h-0 overflow-y-auto rounded-2xl bg-surface-container-lowest border border-outline-variant/35 p-4 flex flex-col gap-2.5"
        >
          {memoryEvolutionHistory.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
              <span className="material-symbols-outlined text-[36px] text-primary/50 mb-2">
                timeline
              </span>
              <p className="font-body-md text-on-surface-variant max-w-[44ch]">
                A linha do tempo aparecerá aqui conforme Coco observar o bosque, formular hipóteses e conectar novas descobertas.
              </p>
            </div>
          ) : (
            memoryEvolutionHistory.map((ev) => (
              <div
                key={ev.id}
                className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[19px] text-secondary shrink-0 mt-0.5">
                    {getEvolutionIcon(ev.kind)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11.5px] text-on-surface-variant flex-wrap">
                      <span className="font-label-sm text-primary">{getEvolutionLabel(ev.kind)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Ciclo {ev.cycleNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatShortTime(ev.at)}</span>
                    </div>
                    <p className="font-label-md text-[13.5px] text-on-surface mt-0.5">{ev.title}</p>
                    <p className="font-body-sm text-[12.5px] text-on-surface-variant mt-0.5">
                      {ev.summary}
                    </p>
                  </div>
                </div>
                {ev.nodeId && nodeById.has(ev.nodeId) && (
                  <button
                    type="button"
                    onClick={() => focusNode(ev.nodeId!)}
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-sm text-[11.5px] text-primary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Ver no mapa
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      ) : (
        <div className="flex-1 min-h-0 flex gap-2.5 relative overflow-hidden">
          {/* BARRA LATERAL RECOLHÍVEL: Pesquisa, 5 Domínios, Subcategorias, Tipos e Acesso Rápido */}
          {sidebarOpen && (
            <aside
              aria-label="Navegação da mente do Coco"
              className="w-[268px] sm:w-[280px] shrink-0 h-full min-h-0 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 flex flex-col overflow-hidden z-20 max-sm:absolute max-sm:left-0 max-sm:top-0 max-sm:bottom-0 max-sm:shadow-2xl"
            >
              {/* Campo de pesquisa + Navegação entre resultados */}
              <div className="p-3 border-b border-outline-variant/25 flex flex-col gap-2 shrink-0">
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Pesquisar memórias ou tags..."
                    aria-label="Pesquisar memórias por título, conteúdo, tag ou tipo"
                    className="w-full h-10 pl-9 pr-8 text-[13px] rounded-xl bg-surface-container border border-outline-variant/40 text-on-surface placeholder:text-on-surface-variant/65 focus:outline-none focus:border-primary"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpar pesquisa"
                      className="absolute right-1.5 w-7 h-7 flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  )}
                </div>

                {hasActiveFilters && (
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-mono tabular-nums text-on-surface-variant">
                      {filteredNodes.length}{' '}
                      {filteredNodes.length === 1 ? 'resultado' : 'resultados'}
                    </span>

                    <div className="flex items-center gap-1">
                      {filteredNodes.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => stepSearchResult(-1)}
                            aria-label="Resultado anterior"
                            title="Resultado anterior"
                            className="w-7 h-7 rounded-lg bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">chevron_left</span>
                          </button>
                          <span className="font-mono text-[11px] tabular-nums text-on-surface-variant px-1">
                            {Math.min(searchResultIndex + 1, filteredNodes.length)}/{filteredNodes.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => stepSearchResult(1)}
                            aria-label="Próximo resultado"
                            title="Próximo resultado"
                            className="w-7 h-7 rounded-lg bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="px-2 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-label-sm text-[11px] whitespace-nowrap cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Conteúdo rolável da barra lateral */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-4">
                {/* 5 Grandes Domínios & Subcategorias */}
                <section aria-label="Domínios de conhecimento">
                  <div className="flex items-center justify-between mb-1.5">
                    <h3 className="font-label-sm text-[11.5px] text-on-surface-variant">
                      Domínios e grupos
                    </h3>
                    {selectedDomainFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDomainFilter('all');
                          setSelectedSubcategoryFilter(null);
                        }}
                        className="font-label-sm text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        Todos
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    {KNOWLEDGE_DOMAIN_LIST.map((dom) => {
                      const isDomSelected = selectedDomainFilter === dom.id;
                      const isExpandedInSidebar = expandedSidebarDomains.has(dom.id);
                      const subs = progressiveScene.subcategoriesByDomain[dom.id] ?? [];

                      return (
                        <div key={dom.id} className="flex flex-col">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedSidebarDomains((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(dom.id)) next.delete(dom.id);
                                  else next.add(dom.id);
                                  return next;
                                });
                              }}
                              aria-label={`Alternar subcategorias de ${dom.label}`}
                              className="w-7 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[16px]">
                                {isExpandedInSidebar ? 'expand_more' : 'chevron_right'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (isDomSelected && !selectedSubcategoryFilter) {
                                  setSelectedDomainFilter('all');
                                } else {
                                  setSelectedDomainFilter(dom.id);
                                  setSelectedSubcategoryFilter(null);
                                  setCollapsedDomains((prev) => {
                                    const next = new Set(prev);
                                    next.delete(dom.id);
                                    return next;
                                  });
                                }
                              }}
                              className={`flex-1 min-w-0 h-8 px-2 rounded-lg flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                                isDomSelected && !selectedSubcategoryFilter
                                  ? 'bg-primary/12 text-primary font-semibold'
                                  : 'hover:bg-surface-container text-on-surface'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className="material-symbols-outlined text-[16px] shrink-0"
                                  style={{ color: dom.stroke }}
                                >
                                  {dom.icon}
                                </span>
                                <span className="text-[12.5px] truncate">{dom.label}</span>
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-on-surface-variant shrink-0">
                                {domainNodeCounts[dom.id] || 0}
                              </span>
                            </button>
                          </div>

                          {isExpandedInSidebar && subs.length > 0 && (
                            <div className="pl-7 pr-1 py-0.5 flex flex-col gap-0.5">
                              {subs.map((sub) => {
                                const isSubSelected = selectedSubcategoryFilter === sub.key;
                                return (
                                  <button
                                    key={sub.key}
                                    type="button"
                                    onClick={() => {
                                      if (isSubSelected) {
                                        setSelectedSubcategoryFilter(null);
                                      } else {
                                        setSelectedDomainFilter(dom.id);
                                        setSelectedSubcategoryFilter(sub.key);
                                        setExpandedSubcategories((prev) => {
                                          const next = new Set(prev);
                                          next.add(sub.key);
                                          return next;
                                        });
                                      }
                                    }}
                                    className={`w-full px-2 py-1 rounded-md flex items-center justify-between gap-2 text-left text-[11.5px] cursor-pointer transition-colors ${
                                      isSubSelected
                                        ? 'bg-primary/12 text-primary font-semibold'
                                        : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                                    }`}
                                  >
                                    <span className="truncate">{sub.label}</span>
                                    <span className="font-mono text-[10.5px] tabular-nums shrink-0">
                                      {sub.totalCount}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 6 Tipos Semânticos */}
                <section aria-label="Filtrar por tipo semântico">
                  <div className="flex items-center justify-between mb-1.5">
                    <h3 className="font-label-sm text-[11.5px] text-on-surface-variant">
                      Tipos na mente
                    </h3>
                    {selectedSemanticFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedSemanticFilter('all')}
                        className="font-label-sm text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        Todos
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1">
                    {(Object.values(SEMANTIC_CATEGORIES) as {
                      id: SemanticCategoryId;
                      label: string;
                      icon: string;
                      color: string;
                    }[]).map((cat) => {
                      const active = selectedSemanticFilter === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() =>
                            setSelectedSemanticFilter(active ? 'all' : cat.id)
                          }
                          className={`px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-1.5 cursor-pointer transition-colors border ${
                            active
                              ? 'bg-primary/10 border-primary/40 text-on-surface font-semibold'
                              : 'bg-surface-container-low border-transparent hover:bg-surface-container text-on-surface'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="material-symbols-outlined text-[15px] shrink-0"
                              style={{ color: cat.color }}
                            >
                              {cat.icon}
                            </span>
                            <span className="text-[11.5px] truncate">{cat.label}</span>
                          </span>
                          <span className="font-mono text-[10.5px] tabular-nums text-on-surface-variant shrink-0">
                            {semanticCounts[cat.id] || 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Acesso rápido às memórias filtradas */}
                <section aria-label="Acesso rápido às memórias" className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-label-sm text-[11.5px] text-on-surface-variant">
                      Acesso rápido
                    </h3>
                    <span className="font-mono text-[10.5px] tabular-nums text-on-surface-variant">
                      {filteredNodes.length}
                    </span>
                  </div>

                  {quickListNodes.length === 0 ? (
                    <p className="text-[12px] text-on-surface-variant py-2">
                      Nenhuma memória corresponde aos filtros ativos.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {quickListNodes.map((node) => {
                        const sem = getSemanticCategory(node);
                        const isCurrent = activeNode?.id === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => focusNode(node.id)}
                            className={`w-full px-2.5 py-2 rounded-xl text-left flex items-start gap-2 cursor-pointer transition-colors ${
                              isCurrent
                                ? 'bg-primary/12 text-on-surface'
                                : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
                            }`}
                          >
                            <span
                              className="material-symbols-outlined text-[15px] shrink-0 mt-0.5"
                              style={{ color: sem.color }}
                            >
                              {sem.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="block text-[12px] font-medium truncate">
                                {node.title}
                              </span>
                              <span className="block text-[10.5px] text-on-surface-variant truncate">
                                {sem.label} · {node.timestampLabel}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                      {filteredNodes.length > SIDEBAR_QUICK_LIST_LIMIT && (
                        <p className="text-[11px] text-on-surface-variant px-1 pt-1">
                          Mostrando {SIDEBAR_QUICK_LIST_LIMIT} de {filteredNodes.length}. Use a pesquisa ou subcategorias para refinar.
                        </p>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </aside>
          )}

          {/* PALCO PRINCIPAL DO GRAFO (Maior área da tela) */}
          <div className="flex-1 min-w-0 h-full relative rounded-2xl border border-outline-variant/40 overflow-hidden bg-[#0f1d15]">
            {/* Controles intuitivos flutuantes no topo do mapa */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 flex-wrap">
              <div className="pointer-events-auto flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#0c1710]/85 backdrop-blur-md border border-white/12 shadow-lg">
                <button
                  type="button"
                  onClick={focusCore}
                  title="Centralizar no Coco"
                  className="h-8 px-2.5 rounded-lg hover:bg-white/10 text-[#e2f5dc] text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px] text-[#86efac]">
                    my_location
                  </span>
                  <span>Coco</span>
                </button>

                <button
                  type="button"
                  onClick={fitToScreen}
                  title="Ajustar mapa à tela"
                  className="h-8 px-2.5 rounded-lg hover:bg-white/10 text-[#e2f5dc] text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">fit_screen</span>
                  <span className="hidden sm:inline">Ajustar</span>
                </button>

                <button
                  type="button"
                  onClick={resetToOverview}
                  title="Voltar à visão geral"
                  className="h-8 px-2.5 rounded-lg hover:bg-white/10 text-[#e2f5dc] text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">hub</span>
                  <span className="hidden md:inline">Visão geral</span>
                </button>

                <button
                  type="button"
                  onClick={toggleAllDomains}
                  title={
                    collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length
                      ? 'Expandir domínios'
                      : 'Recolher domínios'
                  }
                  className="h-8 px-2.5 rounded-lg hover:bg-white/10 text-[#e2f5dc] text-[12px] font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length
                      ? 'unfold_more'
                      : 'unfold_less'}
                  </span>
                  <span className="hidden lg:inline">
                    {collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length
                      ? 'Expandir'
                      : 'Recolher'}
                  </span>
                </button>

                {progressiveScene.isClusteredMode && filteredNodes.length <= 160 && (
                  <button
                    type="button"
                    onClick={() => setForceExpandAll((v) => !v)}
                    title={forceExpandAll ? 'Agrupar em constelações' : 'Mostrar todas as memórias'}
                    className="h-8 px-2.5 rounded-lg hover:bg-white/10 text-[#fde047] text-[12px] font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {forceExpandAll ? 'workspaces' : 'scatter_plot'}
                    </span>
                    <span className="hidden lg:inline">
                      {forceExpandAll ? 'Agrupar' : 'Expandir tudo'}
                    </span>
                  </button>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    title="Limpar filtros ativos"
                    className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#fde047] text-[12px] font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">filter_alt_off</span>
                    <span>Limpar</span>
                  </button>
                )}
              </div>

              {/* Controles de Zoom */}
              <div className="pointer-events-auto flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#0c1710]/85 backdrop-blur-md border border-white/12 shadow-lg">
                <button
                  type="button"
                  aria-label="Afastar mapa"
                  title="Afastar"
                  onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
                  className="w-8 h-8 rounded-lg hover:bg-white/10 text-[#e2f5dc] flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">remove</span>
                </button>
                <span className="font-mono text-[12px] font-semibold tabular-nums text-[#cfe4d4] w-11 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Aproximar mapa"
                  title="Aproximar"
                  onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                  className="w-8 h-8 rounded-lg hover:bg-white/10 text-[#e2f5dc] flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">add</span>
                </button>
              </div>
            </div>

            {/* Canvas SVG Orgânico */}
            <svg
              aria-label="Explorador visual da mente do Coco"
              viewBox="-420 -310 840 620"
              className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
              onWheel={handleWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <defs>
                <radialGradient id="mind-sky-bg" cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor="#1b3224" />
                  <stop offset="65%" stopColor="#101f17" />
                  <stop offset="100%" stopColor="#09120d" />
                </radialGradient>

                <radialGradient id="coco-mind-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#86efac" stopOpacity="0.58" />
                  <stop offset="55%" stopColor="#2e7d32" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#101f17" stopOpacity="0" />
                </radialGradient>

                <clipPath id="coco-explorer-clip">
                  <circle cx="0" cy="0" r="28" />
                </clipPath>
              </defs>

              <rect x="-3600" y="-3600" width="7200" height="7200" fill="url(#mind-sky-bg)" />

              <g
                transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
                style={{
                  transition: isDragging
                    ? 'none'
                    : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="motion-reduce:transition-none"
              >
                {/* Fundo estelar discreto */}
                {AMBIENT_SKY_SPECKS.map((speck) => (
                  <circle
                    key={`speck-${speck.id}`}
                    cx={speck.x}
                    cy={speck.y}
                    r={speck.r}
                    fill="#dff4db"
                    opacity={speck.opacity}
                  />
                ))}

                {/* Guias orbitais discretas */}
                <circle
                  cx="0"
                  cy="0"
                  r="175"
                  fill="none"
                  stroke="#74a87e"
                  strokeWidth="0.8"
                  strokeDasharray="3 7"
                  opacity="0.22"
                />
                <circle
                  cx="0"
                  cy="0"
                  r="300"
                  fill="none"
                  stroke="#74a87e"
                  strokeWidth="0.7"
                  strokeDasharray="4 10"
                  opacity="0.14"
                />

                {/* 1. Filamentos curvos do Núcleo aos 5 Domínios */}
                {KNOWLEDGE_DOMAIN_LIST.map((domain) => {
                  const isCollapsed = collapsedDomains.has(domain.id);
                  const isDomActive =
                    selectedDomainFilter === 'all' || selectedDomainFilter === domain.id;
                  const cpx = domain.hubPos.x * 0.46 + domain.hubPos.y * 0.12;
                  const cpy = domain.hubPos.y * 0.46 - domain.hubPos.x * 0.12;

                  return (
                    <path
                      key={`stem-${domain.id}`}
                      d={`M 0 0 Q ${cpx} ${cpy} ${domain.hubPos.x} ${domain.hubPos.y}`}
                      fill="none"
                      stroke={domain.glow}
                      strokeWidth={isDomActive ? 2.1 : 1.0}
                      strokeOpacity={isDomActive ? 0.52 : 0.16}
                      strokeDasharray={isCollapsed ? '5 4' : undefined}
                    />
                  );
                })}

                {/* 2. Ligações dos Domínios aos Agrupamentos (Clusters) */}
                {progressiveScene.clusters.map((cluster) => {
                  const dom = KNOWLEDGE_DOMAINS[cluster.domainId];
                  return (
                    <line
                      key={`cluster-link-${cluster.key}`}
                      x1={dom.hubPos.x}
                      y1={dom.hubPos.y}
                      x2={cluster.x}
                      y2={cluster.y}
                      stroke={dom.glow}
                      strokeWidth={cluster.isExpanded ? 1.7 : 1.1}
                      strokeOpacity={cluster.isExpanded ? 0.65 : 0.34}
                    />
                  );
                })}

                {/* 3. Ligações suaves para os nós individuais renderizados */}
                {progressiveScene.renderedNodes.map((node) => {
                  const pos = progressiveScene.renderedPositions.get(node.id);
                  if (!pos) return null;
                  const primaryDomain = getPrimaryDomain(node);
                  const domainDef = KNOWLEDGE_DOMAINS[primaryDomain];
                  const subInfo = nodeSubcategoryMap.get(node.id);
                  const cluster = subInfo
                    ? progressiveScene.clusters.find((c) => c.key === subInfo.key)
                    : undefined;
                  const anchorX = cluster ? cluster.x : domainDef.hubPos.x;
                  const anchorY = cluster ? cluster.y : domainDef.hubPos.y;
                  const isFocused = highlightFocusId === node.id;

                  return (
                    <line
                      key={`node-anchor-${node.id}`}
                      x1={anchorX}
                      y1={anchorY}
                      x2={pos.x}
                      y2={pos.y}
                      stroke={domainDef.glow}
                      strokeWidth={isFocused ? 1.5 : 0.85}
                      strokeOpacity={highlightFocusId ? (isFocused ? 0.72 : 0.14) : 0.28}
                      strokeDasharray="2 4"
                    />
                  );
                })}

                {/* 4. Pontes multidomínio sutis do nó focado (sem duplicar o nó!) */}
                {activeSecondaryDomainBridges.map((bridge) => (
                  <line
                    key={`bridge-${bridge.domainId}`}
                    x1={bridge.from.x}
                    y1={bridge.from.y}
                    x2={bridge.to.x}
                    y2={bridge.to.y}
                    stroke={bridge.color}
                    strokeWidth="1.4"
                    strokeDasharray="4 4"
                    strokeOpacity="0.65"
                  />
                ))}

                {/* 5. Arestas Semânticas entre memórias visíveis */}
                {progressiveScene.visibleEdges.map((edge) => {
                  const p1 = progressiveScene.renderedPositions.get(edge.sourceId);
                  const p2 = progressiveScene.renderedPositions.get(edge.targetId);
                  if (!p1 || !p2) return null;

                  const isConnectedToFocus =
                    highlightFocusId !== null &&
                    (edge.sourceId === highlightFocusId || edge.targetId === highlightFocusId);
                  const isNewEdge = createdEdgeSet.has(edge.id);
                  const mx = (p1.x + p2.x) / 2;
                  const my = (p1.y + p2.y) / 2;

                  const stroke = isNewEdge
                    ? '#fbbf24'
                    : isConnectedToFocus
                      ? '#fde047'
                      : '#8ab595';
                  const opacity = isNewEdge
                    ? 0.95
                    : highlightFocusId
                      ? isConnectedToFocus
                        ? 0.92
                        : 0.14
                      : 0.42;

                  return (
                    <g key={edge.id}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={stroke}
                        strokeWidth={isNewEdge ? 2.5 : isConnectedToFocus ? 2.1 : 1.1}
                        strokeDasharray={isNewEdge ? '6 4' : undefined}
                        opacity={opacity}
                      />
                      {(isConnectedToFocus || isNewEdge) && (
                        <g transform={`translate(${mx}, ${my})`}>
                          <rect
                            x="-56"
                            y="-11"
                            width="112"
                            height="18"
                            rx="5"
                            fill="rgba(10, 18, 13, 0.92)"
                            stroke="rgba(253, 224, 71, 0.42)"
                            strokeWidth="0.9"
                          />
                          <text
                            x="0"
                            y="1.5"
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="600"
                            fill="#fef08a"
                          >
                            {getRelationLabel(edge.relation)}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* 6. Agrupamentos Organizados de Subcategorias (Clusters Progressivos) */}
                {progressiveScene.clusters.map((cluster) => {
                  const dom = KNOWLEDGE_DOMAINS[cluster.domainId];
                  const semDef = SEMANTIC_CATEGORIES[cluster.dominantSemantic];

                  return (
                    <g
                      key={`cluster-${cluster.key}`}
                      data-graph-interactive="true"
                      transform={`translate(${cluster.x}, ${cluster.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClusterClick(cluster);
                      }}
                      className="cursor-pointer"
                    >
                      <circle
                        cx="0"
                        cy="0"
                        r={cluster.isExpanded ? 29 : 25}
                        fill="#162a1e"
                        stroke={cluster.isExpanded ? '#fde047' : dom.glow}
                        strokeWidth={cluster.isExpanded ? 2.2 : 1.5}
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r={cluster.isExpanded ? 34 : 30}
                        fill="none"
                        stroke={semDef.starColor}
                        strokeWidth="1"
                        strokeDasharray="3 3"
                        opacity="0.45"
                      />
                      <text
                        x="0"
                        y="-1"
                        textAnchor="middle"
                        fontSize="11.5"
                        fontWeight="700"
                        fill="#f4fbf4"
                      >
                        {cluster.totalCount}
                      </text>
                      <text
                        x="0"
                        y="10"
                        textAnchor="middle"
                        fontSize="7.5"
                        fontWeight="600"
                        fill={cluster.isExpanded ? '#fde047' : dom.glow}
                      >
                        {cluster.isExpanded
                          ? cluster.hiddenCount > 0
                            ? `+${Math.min(24, cluster.hiddenCount)} mais`
                            : 'aberto'
                          : 'abrir'}
                      </text>
                      <text
                        x="0"
                        y="39"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="600"
                        fill="#d7ebd9"
                        style={{
                          paintOrder: 'stroke',
                          stroke: 'rgba(10, 18, 13, 0.9)',
                          strokeWidth: '3px',
                          strokeLinejoin: 'round',
                        }}
                      >
                        {cluster.label}
                      </text>
                    </g>
                  );
                })}

                {/* 7. Nós Individuais de Memória (6 identidades semânticas distintas) */}
                {progressiveScene.renderedNodes.map((node) => {
                  const pos = progressiveScene.renderedPositions.get(node.id);
                  if (!pos) return null;

                  const semCat = getSemanticCategory(node);
                  const domains = nodeDomainsMap.get(node.id) ?? [];
                  const isSelected = activeNode?.id === node.id;
                  const isHovered = hoveredNodeId === node.id;
                  const isRecalled = recalledSet.has(node.id);
                  const isCreated = createdNodeSet.has(node.id);
                  const isUpdated = updatedNodeSet.has(node.id);
                  const isConnected = connectedToHighlightSet.has(node.id);
                  const isDimmed =
                    highlightFocusId !== null &&
                    !isConnected &&
                    !isRecalled &&
                    !isCreated;

                  const starRadius = 11 + Math.round(node.importance * 5);
                  const shortTitle =
                    node.title.length > 24 ? `${node.title.slice(0, 23)}…` : node.title;

                  return (
                    <g
                      key={node.id}
                      data-graph-interactive="true"
                      transform={`translate(${pos.x}, ${pos.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        lastCenteredIdRef.current = null;
                        focusNode(node.id);
                      }}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() =>
                        setHoveredNodeId((prev) => (prev === node.id ? null : prev))
                      }
                      opacity={isDimmed ? 0.34 : 1}
                      className="cursor-pointer"
                    >
                      <circle cx="0" cy="0" r="24" fill="transparent" />

                      <circle
                        cx="0"
                        cy="0"
                        r={isSelected || isHovered ? starRadius * 2.2 : starRadius * 1.55}
                        fill={semCat.glowColor}
                        opacity={isSelected ? 0.72 : isHovered ? 0.56 : 0.24}
                      />

                      {(isSelected || isRecalled || isCreated || isUpdated) && (
                        <circle
                          cx="0"
                          cy="0"
                          r={starRadius + 7}
                          fill="none"
                          stroke={
                            isSelected
                              ? '#ffffff'
                              : isRecalled
                                ? '#fbbf24'
                                : isCreated
                                  ? '#6ee7b7'
                                  : '#67e8f9'
                          }
                          strokeWidth={isSelected ? 2.2 : 1.7}
                          strokeDasharray={isSelected ? undefined : '4 2'}
                          opacity="0.92"
                        />
                      )}

                      {renderSemanticGlyph(semCat.id, semCat.starColor, starRadius, isSelected)}

                      {/* Indicadores sutis de multidomínio sem duplicar o nó */}
                      {domains.length > 1 && (
                        <g transform={`translate(${-(domains.length - 1) * 4}, ${-starRadius - 7})`}>
                          {domains.slice(0, 4).map((dId, idx) => (
                            <circle
                              key={dId}
                              cx={idx * 8}
                              cy="0"
                              r="2.4"
                              fill={KNOWLEDGE_DOMAINS[dId].glow}
                            />
                          ))}
                        </g>
                      )}

                      <text
                        x="0"
                        y={starRadius + 16}
                        textAnchor="middle"
                        fontSize={isSelected || isHovered ? '12.5' : '11'}
                        fontWeight={isSelected || isHovered ? '700' : '500'}
                        fill={isSelected ? '#ffffff' : '#dff1e2'}
                        style={{
                          paintOrder: 'stroke',
                          stroke: 'rgba(10, 18, 13, 0.9)',
                          strokeWidth: '3.2px',
                          strokeLinejoin: 'round',
                        }}
                      >
                        {isHovered ? node.title : shortTitle}
                      </text>
                    </g>
                  );
                })}

                {/* 8. Hubs dos 5 Grandes Domínios */}
                {KNOWLEDGE_DOMAIN_LIST.map((domain) => {
                  const isCollapsed = collapsedDomains.has(domain.id);
                  const isDomActive =
                    selectedDomainFilter === 'all' || selectedDomainFilter === domain.id;
                  const isSelected = selectedNodeId === `domain:${domain.id}`;
                  const count = domainNodeCounts[domain.id] || 0;

                  return (
                    <g
                      key={`hub-${domain.id}`}
                      data-graph-interactive="true"
                      transform={`translate(${domain.hubPos.x}, ${domain.hubPos.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(`domain:${domain.id}`);
                        setInspectorOpen(true);
                      }}
                      className="cursor-pointer"
                      opacity={isDomActive ? 1 : 0.36}
                    >
                      <circle cx="0" cy="0" r="42" fill={domain.glow} opacity="0.16" />
                      <circle
                        cx="0"
                        cy="0"
                        r="32"
                        fill="#172a1e"
                        stroke={isSelected ? '#ffffff' : domain.glow}
                        strokeWidth={isSelected ? 2.8 : 2}
                        strokeDasharray={isCollapsed ? '4 3' : undefined}
                      />
                      <text
                        x="0"
                        y="-2"
                        textAnchor="middle"
                        fontSize="11.5"
                        fontWeight="700"
                        fill="#f4fbf4"
                      >
                        {domain.shortLabel}
                      </text>
                      <text
                        x="0"
                        y="12"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="600"
                        fill={domain.glow}
                      >
                        {count}
                      </text>

                      {/* Recolher / Expandir domínio */}
                      <g
                        transform="translate(23, -23)"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleDomainCollapse(domain.id);
                        }}
                      >
                        <circle
                          cx="0"
                          cy="0"
                          r="11"
                          fill={domain.stroke}
                          stroke="#101f17"
                          strokeWidth="1.3"
                        />
                        <text
                          x="0"
                          y="4"
                          textAnchor="middle"
                          fontSize="11.5"
                          fontWeight="800"
                          fill="#ffffff"
                        >
                          {isCollapsed ? '+' : '−'}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* 9. Núcleo Central: Coco */}
                <g
                  data-graph-interactive="true"
                  transform="translate(0, 0)"
                  onClick={(e) => {
                    e.stopPropagation();
                    focusCore();
                  }}
                  className="cursor-pointer"
                >
                  <circle cx="0" cy="0" r="64" fill="url(#coco-mind-glow)" />
                  <circle
                    cx="0"
                    cy="0"
                    r="38"
                    fill="#16291e"
                    stroke={isCoreSelected ? '#fde047' : '#86efac'}
                    strokeWidth={isCoreSelected ? 3.2 : 2.2}
                  />
                  <image
                    href={explorer.avatarUrl}
                    x="-28"
                    y="-28"
                    width="56"
                    height="56"
                    clipPath="url(#coco-explorer-clip)"
                    preserveAspectRatio="xMidYMid slice"
                  />
                  <text
                    x="0"
                    y="52"
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="700"
                    fill="#e2f5dc"
                    style={{
                      paintOrder: 'stroke',
                      stroke: 'rgba(10, 18, 13, 0.92)',
                      strokeWidth: '3.2px',
                    }}
                  >
                    COCO · {cognitiveActivity.label}
                  </text>
                </g>
              </g>
            </svg>

            {/* Estado vazio explícito (nunca seleciona memória aleatória) */}
            {filteredNodes.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0f1d15]/90 backdrop-blur-sm z-20">
                <span className="material-symbols-outlined text-[42px] text-[#86efac]/75 mb-2">
                  search_off
                </span>
                <h4 className="font-title-md text-[17px] text-[#f3faf4]">
                  Nenhuma memória encontrada
                </h4>
                <p className="font-body-sm text-[13px] text-[#b9d4c0] mt-1 max-w-[38ch]">
                  Nenhum registro corresponde aos critérios ativos
                  {searchQuery ? ` para "${searchQuery}"` : ''}.
                </p>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-4 px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-[13px] cursor-pointer shadow-sm"
                >
                  Limpar filtros
                </button>
              </div>
            )}

            {/* Legenda inferior discreta dos 6 tipos semânticos */}
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 flex-wrap">
              <div className="pointer-events-auto flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#0c1710]/85 backdrop-blur-md border border-white/10 text-[11px] text-[#d5ead9] overflow-x-auto max-w-full no-scrollbar">
                {(Object.values(SEMANTIC_CATEGORIES) as {
                  id: SemanticCategoryId;
                  label: string;
                  starColor: string;
                }[]).map((cat) => {
                  const active = selectedSemanticFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        setSelectedSemanticFilter(active ? 'all' : cat.id)
                      }
                      className={`flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-opacity ${
                        selectedSemanticFilter !== 'all' && !active
                          ? 'opacity-45 hover:opacity-85'
                          : 'opacity-100'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.starColor }}
                        aria-hidden="true"
                      />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="px-2.5 py-1 rounded-lg bg-[#0c1710]/80 text-[11px] font-mono tabular-nums text-[#9ed494] border border-white/10">
                {progressiveScene.isClusteredMode
                  ? `${progressiveScene.renderedNodes.length} abertas de ${filteredNodes.length}`
                  : `${progressiveScene.renderedNodes.length} visíveis`}
              </div>
            </div>
          </div>

          {/* INSPETOR LATERAL DE MEMÓRIA (não esconde o grafo) */}
          {inspectorOpen && (activeNode || activeDomainDef || isCoreSelected) && (
            <aside
              aria-label="Inspetor de memória"
              className="w-[300px] lg:w-[344px] shrink-0 h-full min-h-0 rounded-2xl bg-surface-container-lowest border border-outline-variant/40 flex flex-col overflow-hidden z-20 max-sm:absolute max-sm:right-0 max-sm:top-0 max-sm:bottom-0 max-sm:shadow-2xl"
            >
              <div className="px-3.5 py-2.5 border-b border-outline-variant/25 flex items-center justify-between gap-2 shrink-0 bg-surface-container-low/70">
                <span className="font-label-sm text-[11.5px] text-on-surface-variant">
                  {isCoreSelected
                    ? 'Núcleo da mente'
                    : activeDomainDef
                      ? 'Domínio de conhecimento'
                      : 'Detalhes da memória'}
                </span>
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  aria-label="Fechar inspetor"
                  title="Fechar inspetor"
                  className="w-7 h-7 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
                {/* Caso 1: Núcleo Central Coco */}
                {isCoreSelected && (
                  <>
                    <div className="flex items-center gap-3">
                      <img
                        src={explorer.avatarUrl}
                        alt="Avatar de Coco"
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-2xl object-cover ring-2 ring-primary/30 shrink-0"
                      />
                      <div className="min-w-0">
                        <h3 className="font-title-md text-[16px] text-on-surface">
                          Mente Viva do Coco
                        </h3>
                        <p className="font-body-sm text-[12px] text-on-surface-variant">
                          {cognitiveActivity.label} · {memoryGraph.nodes.length} memórias
                        </p>
                      </div>
                    </div>

                    <p className="font-body-sm text-[13px] text-on-surface leading-relaxed p-3 rounded-xl bg-surface-container-low">
                      “{buildCoreCommentary({
                        totalNodes: memoryGraph.nodes.length,
                        totalEdges: memoryGraph.edges.length,
                        activityLabel: cognitiveActivity.label,
                      })}”
                    </p>

                    <div className="flex flex-col gap-1.5">
                      <span className="font-label-sm text-[11.5px] text-on-surface-variant">
                        Os cinco grandes domínios
                      </span>
                      {KNOWLEDGE_DOMAIN_LIST.map((dom) => (
                        <button
                          key={dom.id}
                          type="button"
                          onClick={() => {
                            setSelectedNodeId(`domain:${dom.id}`);
                            setSelectedDomainFilter(dom.id);
                          }}
                          className="px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="material-symbols-outlined text-[17px]"
                              style={{ color: dom.stroke }}
                            >
                              {dom.icon}
                            </span>
                            <span className="text-[12.5px] font-medium text-on-surface truncate">
                              {dom.label}
                            </span>
                          </span>
                          <span className="font-mono text-[11.5px] tabular-nums text-on-surface-variant">
                            {domainNodeCounts[dom.id] || 0}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* Caso 2: Domínio selecionado */}
                {activeDomainDef && !isCoreSelected && (
                  <>
                    <div className="flex items-start gap-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: activeDomainDef.badgeBg,
                          color: activeDomainDef.stroke,
                        }}
                      >
                        <span className="material-symbols-outlined text-[22px]">
                          {activeDomainDef.icon}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-title-md text-[16px] text-on-surface">
                          {activeDomainDef.label}
                        </h3>
                        <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                          {activeDomainDef.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleDomainCollapse(activeDomainDef.id)}
                        className="flex-1 h-9 px-3 rounded-xl bg-surface-container hover:bg-surface-container-high text-[12px] font-label-md text-on-surface cursor-pointer"
                      >
                        {collapsedDomains.has(activeDomainDef.id) ? 'Expandir no mapa' : 'Recolher no mapa'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDomainFilter(
                            selectedDomainFilter === activeDomainDef.id ? 'all' : activeDomainDef.id,
                          )
                        }
                        className="flex-1 h-9 px-3 rounded-xl bg-primary/12 hover:bg-primary/20 text-[12px] font-label-md text-primary cursor-pointer"
                      >
                        {selectedDomainFilter === activeDomainDef.id ? 'Mostrar todos' : 'Filtrar domínio'}
                      </button>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="font-label-sm text-[11.5px] text-on-surface-variant">
                        Agrupamentos ({progressiveScene.subcategoriesByDomain[activeDomainDef.id]?.length ?? 0})
                      </span>
                      {(progressiveScene.subcategoriesByDomain[activeDomainDef.id] ?? []).map((sub) => (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => {
                            setSelectedDomainFilter(activeDomainDef.id);
                            setSelectedSubcategoryFilter(sub.key);
                            setExpandedSubcategories((prev) => new Set(prev).add(sub.key));
                          }}
                          className="px-3 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-left flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-[12.5px] text-on-surface truncate">{sub.label}</span>
                          <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                            {sub.totalCount}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {/* Caso 3: Memória Individual Completa */}
                {activeNode && activeCommentary && !isCoreSelected && !activeDomainDef && (
                  <>
                    {/* Tipo semântico, Subcategoria e Data */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span
                          className="font-label-sm flex items-center gap-1.5 font-semibold"
                          style={{ color: getSemanticCategory(activeNode).color }}
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            {getSemanticCategory(activeNode).icon}
                          </span>
                          {getSemanticCategory(activeNode).label}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                          {formatReadableDate(activeNode.createdAt, activeNode.timestampLabel)}
                        </span>
                      </div>

                      {/* Título */}
                      <h3 className="font-title-md text-[17px] text-on-surface leading-snug">
                        {activeNode.title}
                      </h3>

                      {/* Conteúdo completo */}
                      <p className="font-body-sm text-[13.5px] text-on-surface-variant leading-relaxed">
                        {activeNode.summary}
                      </p>
                    </div>

                    {/* Nota de campo bem-humorada do Coco baseada nos dados reais */}
                    <div className="p-3 rounded-xl bg-surface-container-low flex items-start gap-2.5">
                      <img
                        src={explorer.avatarUrl}
                        alt="Coco comentando"
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-xl object-cover ring-1 ring-primary/25 shrink-0 mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block font-label-sm text-[11px] text-primary">
                          Nota do Coco · {activeCommentary.moodLabel}
                        </span>
                        <p className="font-body-sm text-[12.5px] text-on-surface leading-snug mt-0.5">
                          “{activeCommentary.quip}”
                        </p>
                      </div>
                    </div>

                    {/* Importância, Domínio e Subcategoria */}
                    <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-variant/25">
                      <div>
                        <div className="flex items-center justify-between text-[12px] mb-1">
                          <span className="font-label-sm text-on-surface-variant">Importância</span>
                          <span className="font-mono font-semibold tabular-nums text-on-surface">
                            {activeCommentary.stats.importancePercent}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${activeCommentary.stats.importancePercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1 text-[12px]">
                        <span className="font-label-sm text-[11px] text-on-surface-variant">
                          Domínio e agrupamento
                        </span>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-on-surface">
                          {(nodeDomainsMap.get(activeNode.id) ?? []).map((domId, idx) => {
                            const dom = KNOWLEDGE_DOMAINS[domId];
                            return (
                              <span key={dom.id} className="inline-flex items-center gap-1">
                                {idx > 0 && (
                                  <span className="text-outline-variant" aria-hidden="true">
                                    ·
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedDomainFilter(dom.id)}
                                  className="hover:underline font-medium cursor-pointer"
                                  style={{ color: dom.text }}
                                >
                                  {dom.label}
                                </button>
                              </span>
                            );
                          })}
                        </div>
                        {nodeSubcategoryMap.get(activeNode.id) && (
                          <span className="text-[11.5px] text-on-surface-variant">
                            Grupo: {nodeSubcategoryMap.get(activeNode.id)!.label}
                          </span>
                        )}
                        {activeNode.tags.length > 0 && (
                          <span className="text-[11.5px] text-on-surface-variant">
                            Assuntos: {activeNode.tags.join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Evidências */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/25">
                      <span className="font-label-sm text-[11.5px] text-on-surface-variant">
                        Evidências e origem
                      </span>
                      {activeNodeEvidences.items.length === 0 ? (
                        <p className="font-body-sm text-[12px] text-on-surface-variant">
                          Registro direto sem evidências adicionais anexadas.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {activeNodeEvidences.items.map((ev, idx) => (
                            <li
                              key={`${activeNode.id}-ev-${idx}`}
                              className="text-[12px] text-on-surface leading-snug px-2.5 py-1.5 rounded-lg bg-surface-container-low"
                            >
                              {ev}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Relações & Memórias relacionadas */}
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/25">
                      <span className="font-label-sm text-[11.5px] text-on-surface-variant">
                        Relações e memórias ligadas ({traversal.edges.length})
                      </span>
                      {traversal.edges.length === 0 ? (
                        <p className="font-body-sm text-[12px] text-on-surface-variant">
                          Nenhuma relação conectada a esta memória ainda.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {traversal.edges.map((edge) => {
                            const otherId =
                              edge.sourceId === activeNode.id ? edge.targetId : edge.sourceId;
                            const otherNode = nodeById.get(otherId);
                            const otherSem = otherNode ? getSemanticCategory(otherNode) : null;
                            return (
                              <button
                                key={edge.id}
                                type="button"
                                onClick={() => {
                                  if (otherNode) {
                                    lastCenteredIdRef.current = null;
                                    focusNode(otherNode.id);
                                  }
                                }}
                                className="p-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors text-left flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <span className="font-mono text-[10.5px] text-tertiary tabular-nums block">
                                    {getRelationLabel(edge.relation)} · {Math.round(edge.weight * 100)}%
                                    {otherSem ? ` · ${otherSem.label}` : ''}
                                  </span>
                                  <span className="font-label-md text-[12.5px] text-on-surface truncate block">
                                    {otherNode?.title ?? otherId}
                                  </span>
                                </div>
                                <span className="material-symbols-outlined text-[16px] text-primary shrink-0">
                                  arrow_forward
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Histórico de evolução (quando disponível) */}
                    {activeNodeEvolution.length > 0 && (
                      <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/25">
                        <span className="font-label-sm text-[11.5px] text-on-surface-variant">
                          Histórico de evolução ({activeNodeEvolution.length})
                        </span>
                        <div className="flex flex-col gap-1.5">
                          {activeNodeEvolution.map((ev) => (
                            <div
                              key={ev.id}
                              className="p-2 rounded-lg bg-surface-container-low text-[11.5px]"
                            >
                              <div className="flex items-center justify-between gap-2 text-on-surface-variant">
                                <span className="font-semibold text-primary">
                                  {getEvolutionLabel(ev.kind)}
                                </span>
                                <span className="font-mono tabular-nums">
                                  Ciclo {ev.cycleNumber} · {formatShortTime(ev.at)}
                                </span>
                              </div>
                              <p className="text-on-surface mt-0.5">{ev.summary}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
