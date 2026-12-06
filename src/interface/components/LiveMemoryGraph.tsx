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
import {
  KNOWLEDGE_DOMAINS,
  KNOWLEDGE_DOMAIN_LIST,
  computeIncrementalGraphLayout,
  getMemoryNodeVisualMeta,
  getPrimaryDomain,
  inferMemoryDomains,
  type GraphNodePosition,
  type KnowledgeDomainId,
} from './liveGraphLayout';

type GraphSubView = 'graph' | 'evolution';

interface LiveMemoryGraphProps {
  compact?: boolean;
  initialSelectedNodeId?: string | null;
}

const PULSE_TTL_MS = 4500;
const MAX_CONCURRENT_PULSE_NODES = 6;
const MAX_CONCURRENT_PULSE_EDGES = 6;

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16) || 'agora';
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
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
      return 'Novo nó';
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

export function LiveMemoryGraph({
  compact = false,
  initialSelectedNodeId = null,
}: LiveMemoryGraphProps) {
  const { state } = useSimulation();
  const {
    explorer,
    memoryGraph,
    cognitiveActivity,
    memoryEvolutionHistory,
    recentGraphPulse,
  } = state;

  const [subView, setSubView] = useState<GraphSubView>('graph');
  const [selectedDomainFilter, setSelectedDomainFilter] = useState<'all' | KnowledgeDomainId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedDomains, setCollapsedDomains] = useState<Set<KnowledgeDomainId>>(new Set());
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    initialSelectedNodeId ?? memoryGraph.nodes[0]?.id ?? 'coco-core',
  );

  useEffect(() => {
    if (initialSelectedNodeId) {
      setSelectedNodeId(initialSelectedNodeId);
      setSubView('graph');
    }
  }, [initialSelectedNodeId]);

  // Pan & Zoom
  const [zoom, setZoom] = useState<number>(compact ? 0.82 : 0.95);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  // Layout incremental estável
  const positionsCacheRef = useRef<Map<string, GraphNodePosition>>(new Map());
  const positions = useMemo(() => {
    const next = computeIncrementalGraphLayout(
      memoryGraph.nodes,
      memoryGraph.edges,
      positionsCacheRef.current,
    );
    positionsCacheRef.current = next;
    return next;
  }, [memoryGraph.nodes, memoryGraph.edges]);

  // Destaques temporários de pulso cognitivo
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

  const repository = useMemo(
    () => new InMemoryGraphRepository(memoryGraph),
    [memoryGraph],
  );

  // Mapeamento de nós e contagem de domínios
  const nodeById = useMemo(
    () => new Map(memoryGraph.nodes.map((n) => [n.id, n])),
    [memoryGraph.nodes],
  );

  const nodeDomainsMap = useMemo(() => {
    const map = new Map<string, KnowledgeDomainId[]>();
    for (const node of memoryGraph.nodes) {
      map.set(node.id, inferMemoryDomains(node));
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

  // Filtragem de nós visíveis por busca, domínio e estado de recolhimento
  const normalizedSearch = searchQuery.trim().toLowerCase();

  const visibleNodes = useMemo(() => {
    return memoryGraph.nodes.filter((node) => {
      const domains = nodeDomainsMap.get(node.id) ?? [];
      const primaryDomain = getPrimaryDomain(node);

      // Se o domínio primário do ramo estiver recolhido, oculta o nó
      if (collapsedDomains.has(primaryDomain)) {
        return false;
      }

      // Filtro de domínio selecionado
      if (selectedDomainFilter !== 'all' && !domains.includes(selectedDomainFilter)) {
        return false;
      }

      // Filtro de busca textual
      if (normalizedSearch) {
        const textToMatch = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();
        if (!textToMatch.includes(normalizedSearch)) {
          return false;
        }
      }

      return true;
    });
  }, [
    memoryGraph.nodes,
    nodeDomainsMap,
    collapsedDomains,
    selectedDomainFilter,
    normalizedSearch,
  ]);

  const visibleNodeIdSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes],
  );

  const visibleEdges = useMemo(
    () =>
      memoryGraph.edges.filter(
        (e) => visibleNodeIdSet.has(e.sourceId) && visibleNodeIdSet.has(e.targetId),
      ),
    [memoryGraph.edges, visibleNodeIdSet],
  );

  const activeNode: MemoryNode | null = useMemo(() => {
    if (selectedNodeId === 'coco-core' || selectedNodeId.startsWith('domain:')) {
      return null;
    }
    return (
      memoryGraph.nodes.find((n) => n.id === selectedNodeId) ??
      visibleNodes[0] ??
      memoryGraph.nodes[0] ??
      null
    );
  }, [memoryGraph.nodes, visibleNodes, selectedNodeId]);

  const activeDomainDef = useMemo(() => {
    if (!selectedNodeId.startsWith('domain:')) return null;
    const domId = selectedNodeId.replace('domain:', '') as KnowledgeDomainId;
    return KNOWLEDGE_DOMAINS[domId] ?? null;
  }, [selectedNodeId]);

  const isCoreSelected = selectedNodeId === 'coco-core';

  const traversal = useMemo(
    () => repository.getNeighbors(activeNode?.id ?? ''),
    [repository, activeNode?.id],
  );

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

  const toggleCollapseAll = useCallback(() => {
    if (collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length) {
      setCollapsedDomains(new Set());
    } else {
      setCollapsedDomains(new Set(KNOWLEDGE_DOMAIN_LIST.map((d) => d.id)));
    }
  }, [collapsedDomains.size]);

  const focusNode = useCallback(
    (nodeId: string) => {
      setSelectedNodeId(nodeId);
      setSubView('graph');
      const pos = positions.get(nodeId);
      if (pos) {
        setPan({ x: -pos.x * zoom, y: -pos.y * zoom });
      }
    },
    [positions, zoom],
  );

  const focusCore = useCallback(() => {
    setSelectedNodeId('coco-core');
    setSubView('graph');
    setPan({ x: 0, y: 0 });
    setZoom(compact ? 0.85 : 0.95);
  }, [compact]);

  const resetView = useCallback(() => {
    const nextZoom = compact ? 0.85 : 0.95;
    setZoom(nextZoom);
    setPan({ x: 0, y: 0 });
  }, [compact]);

  const handleWheel = useCallback((e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom((prev) => Math.max(0.4, Math.min(2.4, Number((prev * factor).toFixed(2)))));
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
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* released */
      }
    }
  }, []);

  return (
    <div className="flex flex-col gap-3 w-full h-full min-h-0">
      {/* Barra de Atividade Cognitiva em tempo real */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-surface-container border border-outline-variant/40">
        <div className="flex items-start sm:items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-[18px] text-primary shrink-0 mt-0.5 sm:mt-0">
            {getActivityIcon(cognitiveActivity.kind)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-title-sm text-[13px] text-on-surface">
                {cognitiveActivity.label}
              </span>
              <span className="text-outline-variant" aria-hidden="true">·</span>
              <span className="font-body-sm text-[12px] text-on-surface-variant truncate max-w-[42ch]">
                {cognitiveActivity.summary}
              </span>
            </div>

            {cognitiveActivity.recalledNodeTitles.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap mt-0.5 font-body-sm text-[11px] text-tertiary">
                <span>Memória consultada:</span>
                {cognitiveActivity.recalledNodeIds.slice(0, 3).map((nid, idx) => {
                  const title = cognitiveActivity.recalledNodeTitles[idx] ?? nid;
                  return (
                    <button
                      key={nid}
                      type="button"
                      onClick={() => focusNode(nid)}
                      className="underline decoration-dotted hover:text-primary cursor-pointer"
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
            )}

            {cognitiveActivity.associatedPairs.length > 0 && (
              <p className="font-body-sm text-[11px] text-secondary mt-0.5">
                Ideias associadas: {cognitiveActivity.associatedPairs[0].sourceTitle} →{' '}
                {cognitiveActivity.associatedPairs[0].targetTitle}
              </p>
            )}
          </div>
        </div>

        {/* Alternador Grafo Vivo / Evolução */}
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
            {memoryGraph.nodes.length} nós · 5 domínios
          </span>
          <div className="flex items-center p-0.5 rounded-lg bg-surface-container-high">
            <button
              type="button"
              onClick={() => setSubView('graph')}
              className={`px-2.5 py-1 rounded-md font-label-sm text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                subView === 'graph'
                  ? 'bg-surface-container-lowest text-primary shadow-sm font-semibold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Grafo Radial
            </button>
            <button
              type="button"
              onClick={() => setSubView('evolution')}
              className={`px-2.5 py-1 rounded-md font-label-sm text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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
          className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-surface-container-lowest border border-outline-variant/40 p-3 flex flex-col gap-2"
        >
          {memoryEvolutionHistory.length === 0 ? (
            <p className="font-body-sm text-body-sm text-on-surface-variant py-6 text-center">
              O histórico cronológico aparecerá aqui conforme Coco observar o bosque, criar hipóteses e conectar descobertas.
            </p>
          ) : (
            memoryEvolutionHistory.map((ev) => (
              <div
                key={ev.id}
                className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="material-symbols-outlined text-[18px] text-secondary shrink-0 mt-0.5">
                    {getEvolutionIcon(ev.kind)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-on-surface-variant flex-wrap">
                      <span className="font-label-sm text-primary">{getEvolutionLabel(ev.kind)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Ciclo {ev.cycleNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatShortTime(ev.at)}</span>
                    </div>
                    <p className="font-label-md text-[13px] text-on-surface mt-0.5">
                      {ev.title}
                    </p>
                    <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                      {ev.summary}
                    </p>
                  </div>
                </div>
                {ev.nodeId && nodeById.has(ev.nodeId) && (
                  <button
                    type="button"
                    onClick={() => focusNode(ev.nodeId!)}
                    className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-sm text-[11px] text-primary whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Ver no grafo
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5">
          {/* Controles do Grafo: Busca por palavra + Filtros de Domínio + Ações */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
              {/* Campo de Busca por palavra */}
              <div className="relative flex items-center min-w-[170px] max-w-[240px] flex-1">
                <span className="material-symbols-outlined text-[16px] text-on-surface-variant absolute left-2.5 pointer-events-none">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar memória ou tag..."
                  aria-label="Buscar memória por palavra ou tag"
                  className="w-full h-8 pl-8 pr-7 text-[12px] rounded-lg bg-surface-container border border-outline-variant/35 text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:border-primary"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-1.5 w-5 h-5 flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[14px]">close</span>
                  </button>
                )}
              </div>

              {/* Filtro por Domínio de Conhecimento */}
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-0.5 rounded-lg bg-surface-container-low">
                <button
                  type="button"
                  onClick={() => setSelectedDomainFilter('all')}
                  className={`px-2.5 py-1 rounded-md font-label-sm text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedDomainFilter === 'all'
                      ? 'bg-primary text-on-primary font-semibold shadow-sm'
                      : 'text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  Todos ({memoryGraph.nodes.length})
                </button>
                {KNOWLEDGE_DOMAIN_LIST.map((dom) => {
                  const isActive = selectedDomainFilter === dom.id;
                  const count = domainNodeCounts[dom.id] || 0;
                  return (
                    <button
                      key={dom.id}
                      type="button"
                      onClick={() => setSelectedDomainFilter(dom.id)}
                      className={`px-2.5 py-1 rounded-md font-label-sm text-[11px] whitespace-nowrap shrink-0 transition-colors flex items-center gap-1 cursor-pointer ${
                        isActive
                          ? 'bg-primary text-on-primary font-semibold shadow-sm'
                          : 'text-on-surface-variant hover:bg-surface-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[13px]">{dom.icon}</span>
                      <span>
                        {dom.shortLabel} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ações de navegação do Grafo */}
            <div className="flex items-center gap-1 shrink-0 self-end md:self-center">
              <button
                type="button"
                onClick={toggleCollapseAll}
                title={
                  collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length
                    ? 'Expandir todas as ramificações'
                    : 'Recolher todas as ramificações'
                }
                className="px-2.5 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-sm text-[11px] text-on-surface whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[15px]">
                  {collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length
                    ? 'unfold_more'
                    : 'unfold_less'}
                </span>
                <span className="hidden sm:inline">
                  {collapsedDomains.size === KNOWLEDGE_DOMAIN_LIST.length ? 'Expandir' : 'Recolher'}
                </span>
              </button>

              <button
                type="button"
                aria-label="Diminuir zoom"
                onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
                className="w-8 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">remove</span>
              </button>
              <span className="font-mono text-[11px] tabular-nums text-on-surface-variant w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Aumentar zoom"
                onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                className="w-8 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
              </button>
              <button
                type="button"
                onClick={resetView}
                className="px-2.5 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-sm text-[11px] text-on-surface whitespace-nowrap shrink-0 cursor-pointer"
              >
                Centralizar
              </button>
            </div>
          </div>

          {/* Palco do Grafo Radial (Esquerda) + Inspetor de Conhecimento (Direita) */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div
              className={`lg:col-span-7 relative rounded-xl bg-surface-container-lowest border border-outline-variant/40 overflow-hidden ${
                compact ? 'min-h-[260px] h-[300px] lg:h-full' : 'min-h-[380px] h-[440px] lg:h-[520px]'
              }`}
            >
              <svg
                aria-label="Visualização radial orgânica do grafo de memória do Coco"
                viewBox="-480 -360 960 720"
                className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
                onWheel={handleWheel}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              >
                <defs>
                  <pattern
                    id="coco-radial-grid"
                    width="44"
                    height="44"
                    patternUnits="userSpaceOnUse"
                  >
                    <circle cx="1" cy="1" r="1.1" fill="#b0b8aa" opacity="0.32" />
                  </pattern>

                  {/* Gradiente do Núcleo Central */}
                  <radialGradient id="coco-core-glow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#81c784" stopOpacity="0.8" />
                    <stop offset="60%" stopColor="#388e3c" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#1b5e20" stopOpacity="0" />
                  </radialGradient>

                  <clipPath id="coco-avatar-clip">
                    <circle cx="0" cy="0" r="23" />
                  </clipPath>
                </defs>

                <rect x="-3200" y="-3200" width="6400" height="6400" fill="url(#coco-radial-grid)" />

                <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                  {/* Órbitas orgânicas de referência visual */}
                  <circle cx="0" cy="0" r="175" fill="none" stroke="#cad4c5" strokeWidth="1" strokeDasharray="3 5" opacity="0.65" />
                  <circle cx="0" cy="0" r="310" fill="none" stroke="#e0e8db" strokeWidth="1" strokeDasharray="4 8" opacity="0.5" />

                  {/* 1. Ramos principais conectando o Núcleo aos 5 Domínios de Conhecimento */}
                  {KNOWLEDGE_DOMAIN_LIST.map((domain) => {
                    const isCollapsed = collapsedDomains.has(domain.id);
                    const isDomActive = selectedDomainFilter === 'all' || selectedDomainFilter === domain.id;
                    const cpx = domain.hubPos.x * 0.45 + (domain.hubPos.y * 0.12);
                    const cpy = domain.hubPos.y * 0.45 - (domain.hubPos.x * 0.12);

                    return (
                      <g key={`stem-${domain.id}`}>
                        <path
                          d={`M 0 0 Q ${cpx} ${cpy} ${domain.hubPos.x} ${domain.hubPos.y}`}
                          fill="none"
                          stroke={domain.stroke}
                          strokeWidth={isDomActive ? 2.8 : 1.4}
                          strokeOpacity={isDomActive ? 0.75 : 0.28}
                          strokeDasharray={isCollapsed ? '6 4' : undefined}
                        />
                      </g>
                    );
                  })}

                  {/* 2. Conexões entre o Hub de Domínio e seus Nós Primários */}
                  {visibleNodes.map((node) => {
                    const pos = positions.get(node.id);
                    if (!pos) return null;
                    const primaryDomain = getPrimaryDomain(node);
                    const domainDef = KNOWLEDGE_DOMAINS[primaryDomain];

                    return (
                      <line
                        key={`dom-link-${node.id}`}
                        x1={domainDef.hubPos.x}
                        y1={domainDef.hubPos.y}
                        x2={pos.x}
                        y2={pos.y}
                        stroke={domainDef.stroke}
                        strokeWidth="1.2"
                        strokeOpacity="0.32"
                        strokeDasharray="2 3"
                      />
                    );
                  })}

                  {/* 3. Arestas Semânticas Reais entre Nós de Memória */}
                  {visibleEdges.map((edge) => {
                    const p1 = positions.get(edge.sourceId);
                    const p2 = positions.get(edge.targetId);
                    if (!p1 || !p2) return null;

                    const isSelectedEdge =
                      activeNode &&
                      (edge.sourceId === activeNode.id || edge.targetId === activeNode.id);
                    const isNewEdge = createdEdgeSet.has(edge.id);
                    const mx = (p1.x + p2.x) / 2;
                    const my = (p1.y + p2.y) / 2;

                    return (
                      <g key={edge.id}>
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke={isNewEdge ? '#d97706' : isSelectedEdge ? '#1b5e20' : '#8fa189'}
                          strokeWidth={isNewEdge ? 3.0 : isSelectedEdge ? 2.4 : 1.4}
                          strokeDasharray={isNewEdge ? '6 4' : undefined}
                          opacity={isNewEdge || isSelectedEdge ? 0.95 : 0.65}
                        />
                        {(isSelectedEdge || isNewEdge) && (
                          <text
                            x={mx}
                            y={my - 5}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="600"
                            fill={isNewEdge ? '#b45309' : '#1b5e20'}
                          >
                            {edge.relation}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* 4. Nós de Memória nas Extremidades dos Domínios */}
                  {visibleNodes.map((node) => {
                    const pos = positions.get(node.id);
                    if (!pos) return null;
                    const meta = getMemoryNodeVisualMeta(node.type);
                    const domains = nodeDomainsMap.get(node.id) ?? [];
                    const isSelected = activeNode?.id === node.id;
                    const isRecalled = recalledSet.has(node.id);
                    const isCreated = createdNodeSet.has(node.id);
                    const isUpdated = updatedNodeSet.has(node.id);
                    const shortTitle =
                      node.title.length > 20 ? `${node.title.slice(0, 19)}…` : node.title;

                    return (
                      <g
                        key={node.id}
                        data-graph-interactive="true"
                        transform={`translate(${pos.x}, ${pos.y})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(node.id);
                        }}
                        className="cursor-pointer transition-transform duration-200"
                      >
                        {/* Halo de atividade / recall */}
                        {(isRecalled || isCreated || isUpdated) && (
                          <rect
                            x="-68"
                            y="-27"
                            width="136"
                            height="54"
                            rx="14"
                            fill="none"
                            stroke={
                              isRecalled ? '#d97706' : isCreated ? '#2e7d32' : '#00695c'
                            }
                            strokeWidth="2.8"
                            opacity="0.9"
                          />
                        )}

                        {/* Corpo do nó de memória */}
                        <rect
                          x="-62"
                          y="-21"
                          width="124"
                          height="42"
                          rx="10"
                          fill={meta.fill}
                          stroke={isSelected ? '#1d1b16' : meta.stroke}
                          strokeWidth={isSelected ? 2.5 : 1.3}
                          strokeDasharray={meta.natureTier === 'doubt' || meta.natureTier === 'hypothesis' ? '4 2' : undefined}
                        />

                        {/* Indicadores multi-domínio (pontinhos coloridos na margem superior) */}
                        <g transform="translate(-52, -14)">
                          {domains.slice(0, 4).map((dId, idx) => (
                            <circle
                              key={dId}
                              cx={idx * 8}
                              cy="0"
                              r="2.4"
                              fill={KNOWLEDGE_DOMAINS[dId].stroke}
                            />
                          ))}
                        </g>

                        {/* Rótulo de tipo de memória */}
                        <text
                          x="-20"
                          y="-11"
                          fontSize="8.5"
                          fontWeight="700"
                          fill={meta.text}
                        >
                          {meta.label}
                          {isRecalled
                            ? ' · Consultado'
                            : isCreated
                              ? ' · Novo'
                              : isUpdated
                                ? ' · Atualizado'
                                : ''}
                        </text>

                        {/* Título do nó */}
                        <text
                          x="-52"
                          y="8"
                          fontSize="10.5"
                          fontWeight="600"
                          fill="#1d1b16"
                        >
                          {shortTitle}
                        </text>
                      </g>
                    );
                  })}

                  {/* 5. Hubs dos 5 Grandes Domínios de Conhecimento */}
                  {KNOWLEDGE_DOMAIN_LIST.map((domain) => {
                    const isCollapsed = collapsedDomains.has(domain.id);
                    const isDomActive = selectedDomainFilter === 'all' || selectedDomainFilter === domain.id;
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
                        }}
                        className="cursor-pointer"
                      >
                        {/* Brilho do Hub */}
                        <circle
                          cx="0"
                          cy="0"
                          r="32"
                          fill={domain.badgeBg}
                          opacity={isDomActive ? 0.9 : 0.4}
                        />

                        {/* Corpo do Hub */}
                        <circle
                          cx="0"
                          cy="0"
                          r="25"
                          fill={domain.fill}
                          stroke={isSelected ? '#1d1b16' : domain.stroke}
                          strokeWidth={isSelected ? 3.0 : 2.0}
                          strokeDasharray={isCollapsed ? '5 3' : undefined}
                        />

                        {/* Rótulo e contagem */}
                        <text
                          x="0"
                          y="-3"
                          textAnchor="middle"
                          fontSize="9.5"
                          fontWeight="700"
                          fill={domain.text}
                        >
                          {domain.shortLabel}
                        </text>
                        <text
                          x="0"
                          y="10"
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="600"
                          fill={domain.stroke}
                        >
                          {count} {count === 1 ? 'nó' : 'nós'}
                        </text>

                        {/* Botão de expandir / recolher */}
                        <g
                          transform="translate(18, -18)"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleDomainCollapse(domain.id);
                          }}
                          className="hover:scale-110 transition-transform"
                        >
                          <circle cx="0" cy="0" r="9" fill={domain.stroke} />
                          <text
                            x="0"
                            y="3"
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="800"
                            fill="#ffffff"
                          >
                            {isCollapsed ? '+' : '−'}
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {/* 6. Núcleo Central: Coco & Conhecimento Integrado */}
                  <g
                    data-graph-interactive="true"
                    transform="translate(0, 0)"
                    onClick={(e) => {
                      e.stopPropagation();
                      focusCore();
                    }}
                    className="cursor-pointer"
                  >
                    {/* Halo de pulso orgânico do núcleo */}
                    <circle cx="0" cy="0" r="54" fill="url(#coco-core-glow)" />

                    <circle
                      cx="0"
                      cy="0"
                      r="33"
                      fill="#eef7ea"
                      stroke={isCoreSelected ? '#1b5e20' : '#2e7d32'}
                      strokeWidth={isCoreSelected ? 3.5 : 2.2}
                    />

                    {/* Avatar do Coco */}
                    <image
                      href={explorer.avatarUrl}
                      x="-23"
                      y="-23"
                      width="46"
                      height="46"
                      clipPath="url(#coco-avatar-clip)"
                      preserveAspectRatio="xMidYMid slice"
                    />

                    {/* Badge inferior do núcleo */}
                    <g transform="translate(0, 42)">
                      <rect
                        x="-46"
                        y="-10"
                        width="92"
                        height="20"
                        rx="10"
                        fill="#1b5e20"
                        stroke="#ffffff"
                        strokeWidth="1.2"
                      />
                      <text
                        x="0"
                        y="3"
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight="700"
                        fill="#ffffff"
                      >
                        COCO · {cognitiveActivity.label}
                      </text>
                    </g>
                  </g>
                </g>
              </svg>

              {/* Legenda discreta de navegação */}
              <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[11px] text-on-surface-variant bg-surface/88 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-outline-variant/30">
                <span>Clique nos 5 domínios para recolher/expandir · Arraste para mover</span>
                <span className="hidden sm:inline font-mono tabular-nums">
                  {visibleNodes.length}/{memoryGraph.nodes.length} nós ativos
                </span>
              </div>
            </div>

            {/* Painel Lateral de Inspeção do Conhecimento */}
            <aside className="lg:col-span-5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 p-3.5 overflow-y-auto flex flex-col gap-3 min-h-[220px]">
              {/* Caso A: Núcleo Central de Coco Selecionado */}
              {isCoreSelected && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2.5 pb-2 border-b border-outline-variant/30">
                    <img
                      src={explorer.avatarUrl}
                      alt="Avatar de Coco"
                      className="w-12 h-12 rounded-2xl object-cover ring-2 ring-primary/40 shrink-0"
                    />
                    <div className="min-w-0">
                      <h3 className="font-title-sm text-[15px] text-on-surface">
                        Núcleo de Conhecimento do Coco
                      </h3>
                      <p className="font-body-sm text-[12px] text-primary">
                        Estado mental: {cognitiveActivity.label}
                      </p>
                    </div>
                  </div>

                  <p className="font-body-sm text-[13px] text-on-surface-variant leading-relaxed">
                    O núcleo central reúne todas as percepções e aprendizados de Coco no Bosque dos Vagalumes,
                    irradiando para 5 grandes ramificações temáticas interconectadas.
                  </p>

                  <div className="flex flex-col gap-1.5 pt-1">
                    <span className="font-label-sm text-[11px] text-on-surface-variant uppercase tracking-wider">
                      Distribuição pelos 5 Domínios
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {KNOWLEDGE_DOMAIN_LIST.map((dom) => (
                        <button
                          key={dom.id}
                          type="button"
                          onClick={() => setSelectedNodeId(`domain:${dom.id}`)}
                          className="px-2.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors text-left flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="material-symbols-outlined text-[17px]" style={{ color: dom.stroke }}>
                              {dom.icon}
                            </span>
                            <span className="font-label-md text-[12px] text-on-surface">
                              {dom.label}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] tabular-nums font-semibold" style={{ color: dom.text }}>
                            {domainNodeCounts[dom.id] || 0} memórias
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Caso B: Grande Domínio Selecionado */}
              {activeDomainDef && !isCoreSelected && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant/30">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: activeDomainDef.badgeBg, color: activeDomainDef.stroke }}
                      >
                        <span className="material-symbols-outlined text-[22px]">
                          {activeDomainDef.icon}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-title-sm text-[15px] text-on-surface">
                          Domínio: {activeDomainDef.label}
                        </h3>
                        <p className="font-body-sm text-[12px] text-on-surface-variant">
                          {activeDomainDef.description}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleDomainCollapse(activeDomainDef.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high font-label-sm text-[11px] text-primary cursor-pointer whitespace-nowrap"
                    >
                      {collapsedDomains.has(activeDomainDef.id) ? 'Expandir' : 'Recolher'}
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="font-label-sm text-[11px] text-on-surface-variant uppercase tracking-wider">
                      Memórias vinculadas a este domínio ({domainNodeCounts[activeDomainDef.id] || 0})
                    </span>
                    <div className="flex flex-col gap-1 max-h-[280px] overflow-y-auto">
                      {memoryGraph.nodes
                        .filter((n) => (nodeDomainsMap.get(n.id) ?? []).includes(activeDomainDef.id))
                        .map((node) => (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => focusNode(node.id)}
                            className="p-2 rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors text-left flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-label-md text-[12px] text-on-surface truncate">
                              {node.title}
                            </span>
                            <span className="font-label-sm text-[10px] text-on-surface-variant uppercase shrink-0">
                              {node.type}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Caso C: Nó de Memória Real Selecionado */}
              {traversal.centerNode && !isCoreSelected && !activeDomainDef && (
                <>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant">
                      <span
                        className="font-label-sm flex items-center gap-1 font-semibold"
                        style={{
                          color: getMemoryNodeVisualMeta(traversal.centerNode.type).text,
                        }}
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {getMemoryNodeVisualMeta(traversal.centerNode.type).icon}
                        </span>
                        {getMemoryNodeVisualMeta(traversal.centerNode.type).label}
                      </span>
                      <span className="font-mono tabular-nums">
                        {traversal.centerNode.timestampLabel} ·{' '}
                        {Math.round(traversal.centerNode.importance * 100)}%
                      </span>
                    </div>

                    <h3 className="font-title-sm text-[15px] text-on-surface">
                      {traversal.centerNode.title}
                    </h3>
                    <p className="font-body-sm text-[13px] text-on-surface-variant leading-relaxed">
                      {traversal.centerNode.summary}
                    </p>

                    {/* Vínculo explícito aos domínios de conhecimento inferidos */}
                    <div className="pt-2 flex flex-col gap-1">
                      <span className="font-label-sm text-[11px] text-on-surface-variant uppercase tracking-wider">
                        Domínios Associados
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(nodeDomainsMap.get(traversal.centerNode.id) ?? []).map((domId) => {
                          const dom = KNOWLEDGE_DOMAINS[domId];
                          return (
                            <button
                              key={dom.id}
                              type="button"
                              onClick={() => setSelectedDomainFilter(dom.id)}
                              className="px-2 py-0.5 rounded-lg text-[11px] font-label-sm flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-85"
                              style={{ backgroundColor: dom.badgeBg, color: dom.text }}
                            >
                              <span className="material-symbols-outlined text-[12px]">{dom.icon}</span>
                              <span>{dom.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {traversal.centerNode.tags.length > 0 && (
                      <p className="font-body-sm text-[11px] text-outline mt-1">
                        Tags: {traversal.centerNode.tags.join(' · ')}
                      </p>
                    )}

                    {traversal.centerNode.type === 'investigation' &&
                      typeof traversal.centerNode.metadata.progress === 'number' && (
                        <p className="font-mono text-[11px] tabular-nums text-secondary mt-1">
                          Estado: {String(traversal.centerNode.metadata.status ?? 'ativa')} ·
                          Progresso {traversal.centerNode.metadata.progress}% · Evidências{' '}
                          {String(traversal.centerNode.metadata.evidenceCount ?? 0)}
                        </p>
                      )}
                  </div>

                  {/* Conexões semânticas entre memórias */}
                  <div className="pt-2 border-t border-surface-container-high flex flex-col gap-1.5">
                    <span className="font-label-md text-[12px] text-on-surface">
                      Relações conectadas ({traversal.edges.length})
                    </span>
                    {traversal.edges.length === 0 ? (
                      <p className="font-body-sm text-[12px] text-on-surface-variant">
                        Nenhuma conexão direta registrada ainda.
                      </p>
                    ) : (
                      traversal.edges.map((edge) => {
                        const otherId =
                          edge.sourceId === traversal.centerNode?.id
                            ? edge.targetId
                            : edge.sourceId;
                        const otherNode = nodeById.get(otherId);
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            onClick={() => otherNode && focusNode(otherNode.id)}
                            className="p-2 rounded-lg bg-surface-container hover:bg-surface-container-high transition-colors text-left flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-[10px] text-tertiary block">
                                {edge.relation} · peso {edge.weight}
                              </span>
                              <span className="font-label-md text-[12px] text-on-surface truncate block">
                                {otherNode?.title ?? otherId}
                              </span>
                            </div>
                            <span className="material-symbols-outlined text-[16px] text-on-surface-variant shrink-0">
                              arrow_forward
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
