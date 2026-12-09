import type { MemoryEdge, MemoryNode, MemoryNodeType } from '../../memoria/types';

export interface GraphNodePosition {
  x: number;
  y: number;
}

export type SemanticCategoryId =
  | 'pensamento'
  | 'duvida'
  | 'observacao'
  | 'hipotese'
  | 'conhecimento'
  | 'experiencia';

export interface SemanticCategoryDefinition {
  id: SemanticCategoryId;
  label: string;
  icon: string;
  color: string;
  bg: string;
  starColor: string;
  glowColor: string;
  description: string;
}

export const SEMANTIC_CATEGORIES: Record<SemanticCategoryId, SemanticCategoryDefinition> = {
  pensamento: {
    id: 'pensamento',
    label: 'Pensamento',
    icon: 'psychology',
    color: '#6d28d9',
    bg: '#f3e8ff',
    starColor: '#c4b5fd',
    glowColor: 'rgba(196, 181, 253, 0.42)',
    description: 'Reflexão interna e monólogo de Coco',
  },
  duvida: {
    id: 'duvida',
    label: 'Dúvida',
    icon: 'help',
    color: '#b45309',
    bg: '#fef3c7',
    starColor: '#fbbf24',
    glowColor: 'rgba(251, 191, 36, 0.45)',
    description: 'Pergunta aberta ou curiosidade não respondida',
  },
  observacao: {
    id: 'observacao',
    label: 'Observação',
    icon: 'visibility',
    color: '#15803d',
    bg: '#dcfce7',
    starColor: '#6ee7b7',
    glowColor: 'rgba(110, 231, 183, 0.42)',
    description: 'Algo percebido diretamente no mundo 3D',
  },
  hipotese: {
    id: 'hipotese',
    label: 'Hipótese',
    icon: 'science',
    color: '#0369a1',
    bg: '#e0f2fe',
    starColor: '#67e8f9',
    glowColor: 'rgba(103, 232, 249, 0.45)',
    description: 'Explicação possível ainda não comprovada',
  },
  conhecimento: {
    id: 'conhecimento',
    label: 'Conhecimento',
    icon: 'school',
    color: '#a16207',
    bg: '#fef9c3',
    starColor: '#fde047',
    glowColor: 'rgba(253, 224, 71, 0.52)',
    description: 'Informação sustentada por evidências suficientes',
  },
  experiencia: {
    id: 'experiencia',
    label: 'Experiência',
    icon: 'explore',
    color: '#c2410c',
    bg: '#ffedd5',
    starColor: '#fdba74',
    glowColor: 'rgba(253, 186, 116, 0.45)',
    description: 'Acontecimento vivido, tentativa ou descoberta',
  },
};

export function getSemanticCategory(node: MemoryNode): SemanticCategoryDefinition {
  switch (node.type) {
    case 'thought':
      return SEMANTIC_CATEGORIES.pensamento;
    case 'question':
    case 'curiosity':
    case 'interest':
      return SEMANTIC_CATEGORIES.duvida;
    case 'observation':
    case 'place':
    case 'behavior':
    case 'item':
    case 'object':
      return SEMANTIC_CATEGORIES.observacao;
    case 'hypothesis':
      return SEMANTIC_CATEGORIES.hipotese;
    case 'knowledge':
      return SEMANTIC_CATEGORIES.conhecimento;
    default:
      return SEMANTIC_CATEGORIES.experiencia;
  }
}


export type KnowledgeDomainId =
  | 'natureza'
  | 'seres_vivos'
  | 'objetos_materiais'
  | 'ideias_conhecimentos'
  | 'experiencias_relacoes';

export interface KnowledgeDomainDefinition {
  id: KnowledgeDomainId;
  label: string;
  shortLabel: string;
  description: string;
  icon: string;
  angle: number; // radianos no plano 2D
  hubRadius: number; // distância do núcleo central (0,0)
  hubPos: GraphNodePosition;
  stroke: string;
  fill: string;
  text: string;
  glow: string;
  badgeBg: string;
}

const R_HUB = 175;

export const KNOWLEDGE_DOMAINS: Record<KnowledgeDomainId, KnowledgeDomainDefinition> = {
  natureza: {
    id: 'natureza',
    label: 'Natureza',
    shortLabel: 'Natureza',
    description: 'Plantas, rios, fungos, clima e relevo',
    icon: 'forest',
    angle: -Math.PI * 0.5, // -90° (topo, 12h)
    hubRadius: R_HUB,
    hubPos: {
      x: 0,
      y: -R_HUB,
    },
    stroke: '#2e7d32',
    fill: '#e8f5e9',
    text: '#1b5e20',
    glow: '#81c784',
    badgeBg: 'rgba(46, 125, 50, 0.14)',
  },
  seres_vivos: {
    id: 'seres_vivos',
    label: 'Seres Vivos',
    shortLabel: 'Seres Vivos',
    description: 'Fauna, insetos, comportamento e vida silvestre',
    icon: 'pest_control_rodent',
    angle: -Math.PI * 0.1, // -18° (nordeste)
    hubRadius: R_HUB,
    hubPos: {
      x: Math.round(R_HUB * Math.cos(-Math.PI * 0.1)),
      y: Math.round(R_HUB * Math.sin(-Math.PI * 0.1)),
    },
    stroke: '#e65100',
    fill: '#fff3e0',
    text: '#bf360c',
    glow: '#ffb74d',
    badgeBg: 'rgba(230, 81, 0, 0.14)',
  },
  objetos_materiais: {
    id: 'objetos_materiais',
    label: 'Objetos & Materiais',
    shortLabel: 'Objetos',
    description: 'Ferramentas, relíquias, estruturas e recursos',
    icon: 'diamond',
    angle: Math.PI * 0.3, // 54° (sudeste)
    hubRadius: R_HUB,
    hubPos: {
      x: Math.round(R_HUB * Math.cos(Math.PI * 0.3)),
      y: Math.round(R_HUB * Math.sin(Math.PI * 0.3)),
    },
    stroke: '#795548',
    fill: '#efebe9',
    text: '#4e342e',
    glow: '#bcaaa4',
    badgeBg: 'rgba(121, 85, 72, 0.14)',
  },
  ideias_conhecimentos: {
    id: 'ideias_conhecimentos',
    label: 'Ideias & Conhecimentos',
    shortLabel: 'Ideias',
    description: 'Hipóteses, investigações, dúvidas e saberes',
    icon: 'science',
    angle: Math.PI * 0.7, // 126° (sudoeste)
    hubRadius: R_HUB,
    hubPos: {
      x: Math.round(R_HUB * Math.cos(Math.PI * 0.7)),
      y: Math.round(R_HUB * Math.sin(Math.PI * 0.7)),
    },
    stroke: '#00695c',
    fill: '#e0f2f1',
    text: '#004d40',
    glow: '#4db6ac',
    badgeBg: 'rgba(0, 105, 92, 0.14)',
  },
  experiencias_relacoes: {
    id: 'experiencias_relacoes',
    label: 'Experiências & Relações',
    shortLabel: 'Experiências',
    description: 'Observações de campo, conversas e vivências',
    icon: 'hiking',
    angle: Math.PI * 1.1, // 198° (noroeste)
    hubRadius: R_HUB,
    hubPos: {
      x: Math.round(R_HUB * Math.cos(Math.PI * 1.1)),
      y: Math.round(R_HUB * Math.sin(Math.PI * 1.1)),
    },
    stroke: '#512da8',
    fill: '#ede7f6',
    text: '#311b92',
    glow: '#9575cd',
    badgeBg: 'rgba(81, 45, 168, 0.14)',
  },
};

export const KNOWLEDGE_DOMAIN_LIST = Object.values(KNOWLEDGE_DOMAINS);

export interface MemoryNodeVisualMeta {
  label: string;
  filterGroup:
    | 'all'
    | 'observation'
    | 'discovery'
    | 'question'
    | 'hypothesis'
    | 'investigation'
    | 'knowledge'
    | 'other';
  icon: string;
  stroke: string;
  fill: string;
  text: string;
  natureTier?: 'consolidated' | 'doubt' | 'hypothesis' | 'discovery' | 'observation' | 'relic';
}

const NODE_VISUAL_META: Record<MemoryNodeType, MemoryNodeVisualMeta> = {
  observation: {
    label: 'Observação',
    filterGroup: 'observation',
    icon: 'visibility',
    stroke: '#366732',
    fill: '#eef7ea',
    text: '#20511f',
    natureTier: 'observation',
  },
  discovery: {
    label: 'Descoberta',
    filterGroup: 'discovery',
    icon: 'explore',
    stroke: '#9a5414',
    fill: '#fff1e3',
    text: '#6f3800',
    natureTier: 'discovery',
  },
  question: {
    label: 'Dúvida',
    filterGroup: 'question',
    icon: 'help',
    stroke: '#b45309',
    fill: '#fef3c7',
    text: '#78350f',
    natureTier: 'doubt',
  },
  hypothesis: {
    label: 'Hipótese',
    filterGroup: 'hypothesis',
    icon: 'science',
    stroke: '#2b5c6b',
    fill: '#e6f3f6',
    text: '#1b434f',
    natureTier: 'hypothesis',
  },
  investigation: {
    label: 'Investigação',
    filterGroup: 'investigation',
    icon: 'manage_search',
    stroke: '#7b5735',
    fill: '#ffecdb',
    text: '#604020',
    natureTier: 'hypothesis',
  },
  knowledge: {
    label: 'Conhecimento',
    filterGroup: 'knowledge',
    icon: 'school',
    stroke: '#1f5120',
    fill: '#d9f2d2',
    text: '#0e3610',
    natureTier: 'consolidated',
  },
  place: {
    label: 'Local',
    filterGroup: 'other',
    icon: 'place',
    stroke: '#4e8049',
    fill: '#f1f7ee',
    text: '#2c5429',
    natureTier: 'observation',
  },
  behavior: {
    label: 'Comportamento',
    filterGroup: 'other',
    icon: 'footprint',
    stroke: '#5b6654',
    fill: '#f3ede3',
    text: '#3c4537',
    natureTier: 'observation',
  },
  collection: {
    label: 'Coleta',
    filterGroup: 'other',
    icon: 'spa',
    stroke: '#7a5634',
    fill: '#ffeedd',
    text: '#593b1d',
    natureTier: 'relic',
  },
  thought: {
    label: 'Pensamento',
    filterGroup: 'hypothesis',
    icon: 'psychology',
    stroke: '#5d4d6d',
    fill: '#f3eef8',
    text: '#3f324d',
    natureTier: 'hypothesis',
  },
  item: {
    label: 'Relíquia',
    filterGroup: 'discovery',
    icon: 'diamond',
    stroke: '#8b4c11',
    fill: '#ffe9d6',
    text: '#6f3800',
    natureTier: 'relic',
  },
  moment: {
    label: 'Momento',
    filterGroup: 'other',
    icon: 'schedule',
    stroke: '#6c685d',
    fill: '#f4efe6',
    text: '#413e36',
    natureTier: 'observation',
  },
  experience: {
    label: 'Experiência',
    filterGroup: 'observation',
    icon: 'hiking',
    stroke: '#366732',
    fill: '#eef7ea',
    text: '#20511f',
    natureTier: 'observation',
  },
  object: {
    label: 'Objeto',
    filterGroup: 'other',
    icon: 'category',
    stroke: '#7b5735',
    fill: '#f8efe5',
    text: '#583b1e',
    natureTier: 'relic',
  },
  conversation: {
    label: 'Conversa',
    filterGroup: 'other',
    icon: 'forum',
    stroke: '#2b5c6b',
    fill: '#ebf4f6',
    text: '#1b434f',
    natureTier: 'observation',
  },
  drawing: {
    label: 'Esboço',
    filterGroup: 'other',
    icon: 'draw',
    stroke: '#8b4c11',
    fill: '#fff1e3',
    text: '#6f3800',
    natureTier: 'observation',
  },
  notebook: {
    label: 'Anotação',
    filterGroup: 'investigation',
    icon: 'menu_book',
    stroke: '#7b5735',
    fill: '#ffecdb',
    text: '#604020',
    natureTier: 'hypothesis',
  },
  interest: {
    label: 'Interesse',
    filterGroup: 'other',
    icon: 'star',
    stroke: '#8b4c11',
    fill: '#fff3e0',
    text: '#6f3800',
    natureTier: 'doubt',
  },
  curiosity: {
    label: 'Curiosidade',
    filterGroup: 'question',
    icon: 'lightbulb',
    stroke: '#b45309',
    fill: '#fef3c7',
    text: '#78350f',
    natureTier: 'doubt',
  },
  goal: {
    label: 'Objetivo',
    filterGroup: 'investigation',
    icon: 'flag',
    stroke: '#366732',
    fill: '#eef7ea',
    text: '#20511f',
    natureTier: 'hypothesis',
  },
};

export function getMemoryNodeVisualMeta(type: MemoryNodeType): MemoryNodeVisualMeta {
  return NODE_VISUAL_META[type] ?? NODE_VISUAL_META.observation;
}

/**
 * Inferência semântica de domínios para uma memória real:
 * Uma memória pode participar de múltiplos domínios (ex: flor conecta a Natureza e Seres Vivos/Insetos).
 * Não duplica o nó, apenas classifica todas as suas áreas de afinidade.
 */
export function inferMemoryDomains(node: MemoryNode): KnowledgeDomainId[] {
  const hay = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();
  const matched = new Set<KnowledgeDomainId>();

  // Natureza
  if (
    /planta|árvore|arvore|flor|cogumelo|fungo|riacho|rio|água|agua|correnteza|rocha|pedra|solo|vento|clima|orvalho|esporo|bosque|natureza|clareira|floresta|bioma/i.test(
      hay,
    ) ||
    node.type === 'place'
  ) {
    matched.add('natureza');
  }

  // Seres Vivos
  if (
    /vagalume|inseto|animal|ave|fauna|bicho|comportamento|espécie|especie|formiga|pássaro|passaro|peixe|criatura|vida|reflexo/i.test(
      hay,
    ) ||
    node.type === 'behavior'
  ) {
    matched.add('seres_vivos');
  }

  // Objetos & Materiais
  if (
    /cristal|semente|madeira|ponte|cabana|ferramenta|construção|construcao|recurso|material|objeto|relíquia|reliquia|tronco|fivela|mochila/i.test(
      hay,
    ) ||
    node.type === 'item' ||
    node.type === 'collection' ||
    node.type === 'object'
  ) {
    matched.add('objetos_materiais');
  }

  // Ideias & Conhecimentos
  if (
    /pensamento|hipótese|hipotese|dúvida|duvida|pergunta|conhecimento|teoria|conceito|investigação|investigacao|aprendizado|saber|conclusão|conclusao/i.test(
      hay,
    ) ||
    node.type === 'question' ||
    node.type === 'hypothesis' ||
    node.type === 'knowledge' ||
    node.type === 'investigation' ||
    node.type === 'thought' ||
    node.type === 'curiosity' ||
    node.type === 'goal'
  ) {
    matched.add('ideias_conhecimentos');
  }

  // Experiências & Relações
  if (
    /observação|observacao|experiência|experiencia|experimento|conversa|diálogo|dialogo|encontro|olhar|ver|parou|subiu|recolheu|momento|caderno/i.test(
      hay,
    ) ||
    node.type === 'observation' ||
    node.type === 'experience' ||
    node.type === 'conversation' ||
    node.type === 'moment' ||
    node.type === 'notebook' ||
    node.type === 'drawing'
  ) {
    matched.add('experiencias_relacoes');
  }

  if (matched.size === 0) {
    // Fallback de domínio primário pelo tipo do nó
    if (node.type === 'place') matched.add('natureza');
    else if (node.type === 'behavior') matched.add('seres_vivos');
    else if (node.type === 'item' || node.type === 'collection') matched.add('objetos_materiais');
    else if (
      node.type === 'question' ||
      node.type === 'hypothesis' ||
      node.type === 'knowledge' ||
      node.type === 'investigation'
    )
      matched.add('ideias_conhecimentos');
    else matched.add('experiencias_relacoes');
  }

  return Array.from(matched);
}

/**
 * Retorna o domínio primário que atua como âncora radial para posicionamento orgânico no grafo.
 */
export function getPrimaryDomain(node: MemoryNode): KnowledgeDomainId {
  const domains = inferMemoryDomains(node);
  // Prioridade de âncora para posicionamento estável
  if (node.type === 'knowledge' || node.type === 'question' || node.type === 'hypothesis' || node.type === 'investigation') {
    if (domains.includes('ideias_conhecimentos')) return 'ideias_conhecimentos';
  }
  if (node.type === 'item' || node.type === 'collection') {
    if (domains.includes('objetos_materiais')) return 'objetos_materiais';
  }
  if (node.type === 'place') {
    if (domains.includes('natureza')) return 'natureza';
  }
  if (node.type === 'behavior') {
    if (domains.includes('seres_vivos')) return 'seres_vivos';
  }
  return domains[0] ?? 'natureza';
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

const SPATIAL_CELL_SIZE = 112;

function addToSpatialGrid(
  grid: Map<string, GraphNodePosition[]>,
  pos: GraphNodePosition,
): void {
  const gx = Math.floor(pos.x / SPATIAL_CELL_SIZE);
  const gy = Math.floor(pos.y / SPATIAL_CELL_SIZE);
  const key = `${gx}:${gy}`;
  const bucket = grid.get(key);
  if (bucket) {
    bucket.push(pos);
  } else {
    grid.set(key, [pos]);
  }
}

function hasOverlapInGrid(
  candidate: GraphNodePosition,
  grid: Map<string, GraphNodePosition[]>,
  minDist = 112,
): boolean {
  const minSq = minDist * minDist;
  const gx = Math.floor(candidate.x / SPATIAL_CELL_SIZE);
  const gy = Math.floor(candidate.y / SPATIAL_CELL_SIZE);

  for (let dxCell = -1; dxCell <= 1; dxCell++) {
    for (let dyCell = -1; dyCell <= 1; dyCell++) {
      const bucket = grid.get(`${gx + dxCell}:${gy + dyCell}`);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const dx = candidate.x - bucket[i].x;
        const dy = candidate.y - bucket[i].y;
        if (dx * dx + dy * dy < minSq) return true;
      }
    }
  }
  return false;
}

/**
 * Layout incremental radial com Núcleo Central (Coco) e 5 Grandes Domínios:
 * - Mantém (x, y) de nós preexistentes (sem saltos visuais nem recálculo de todo o grafo).
 * - Posiciona novos nós irradiando organicamente a partir de seu Domínio de Conhecimento primário.
 * - Usa grade espacial O(1) para suportar centenas ou milhares de memórias sem travar nem empilhar nós.
 */
export function computeIncrementalGraphLayout(
  nodes: MemoryNode[],
  edges: MemoryEdge[],
  previousPositions: Map<string, GraphNodePosition>,
): Map<string, GraphNodePosition> {
  const next = new Map<string, GraphNodePosition>();
  const spatialGrid = new Map<string, GraphNodePosition[]>();
  let placedCount = 0;

  const markPlaced = (pos: GraphNodePosition) => {
    addToSpatialGrid(spatialGrid, pos);
    placedCount += 1;
  };

  // Protege o núcleo central (0, 0) de sobreposições de nós
  markPlaced({ x: 0, y: 0 });

  // Adiciona a posição fixa de cada um dos 5 hubs de domínio
  for (const domain of KNOWLEDGE_DOMAIN_LIST) {
    markPlaced(domain.hubPos);
  }

  // 1. Preserva posições de nós já alocados anteriormente
  for (const node of nodes) {
    const existing = previousPositions.get(node.id);
    if (existing) {
      next.set(node.id, existing);
      markPlaced(existing);
    }
  }

  // 2. Filtra nós novos que precisam de alocação orgânica
  const orderedNew = [...nodes]
    .filter((n) => !next.has(n.id))
    .reverse();

  if (orderedNew.length === 0) {
    return next;
  }

  const edgesByNode = new Map<string, string[]>();
  for (const edge of edges) {
    if (!edgesByNode.has(edge.sourceId)) edgesByNode.set(edge.sourceId, []);
    if (!edgesByNode.has(edge.targetId)) edgesByNode.set(edge.targetId, []);
    edgesByNode.get(edge.sourceId)!.push(edge.targetId);
    edgesByNode.get(edge.targetId)!.push(edge.sourceId);
  }

  const domainCounts = new Map<KnowledgeDomainId, number>();

  for (const node of orderedNew) {
    const primaryDomainId = getPrimaryDomain(node);
    const domainDef = KNOWLEDGE_DOMAINS[primaryDomainId];
    const domainSlotIdx = domainCounts.get(primaryDomainId) ?? 0;
    domainCounts.set(primaryDomainId, domainSlotIdx + 1);

    const seed = hashSeed(node.id);
    const neighborIds = edgesByNode.get(node.id) ?? [];
    const anchorNeighborPos = neighborIds.map((id) => next.get(id)).find(Boolean);

    let chosen: GraphNodePosition | null = null;

    // Se possui vizinho conectado já posicionado, tenta orbitar perto do vizinho
    if (anchorNeighborPos) {
      const baseAngle = seed * Math.PI * 2;
      for (let ring = 0; ring < 12 && !chosen; ring++) {
        const radius = 120 + Math.floor(ring / 3) * 44;
        const angle = baseAngle + ring * 0.94;
        const candidate = {
          x: Math.round(anchorNeighborPos.x + Math.cos(angle) * radius),
          y: Math.round(anchorNeighborPos.y + Math.sin(angle) * radius),
        };
        if (!hasOverlapInGrid(candidate, spatialGrid, 108)) {
          chosen = candidate;
        }
      }
    }

    // Se não encontrou perto do vizinho, irradia a partir do Domínio de Conhecimento primário
    if (!chosen) {
      const startRing = Math.floor(domainSlotIdx / 8);
      const baseAngle = domainDef.angle + (seed - 0.5) * 0.98;
      const baseDistance = 125 + startRing * 36;
      for (let step = 0; step < 48 && !chosen; step++) {
        const radius = baseDistance + Math.floor(step / 5) * 58;
        const angle = baseAngle + (step % 2 === 0 ? 1 : -1) * (Math.floor(step / 2) * 0.19);
        const candidate = {
          x: Math.round(domainDef.hubPos.x + Math.cos(angle) * radius),
          y: Math.round(domainDef.hubPos.y + Math.sin(angle) * radius),
        };
        if (!hasOverlapInGrid(candidate, spatialGrid, 102)) {
          chosen = candidate;
        }
      }
    }

    // Posição de contingência em espiral aberta por domínio (nunca empilha em um único raio)
    if (!chosen) {
      const spiralRadius = 360 + Math.floor(placedCount / 16) * 72;
      const fallbackAngle = domainDef.angle + (seed - 0.5) * 1.05;
      chosen = {
        x: Math.round(Math.cos(fallbackAngle) * spiralRadius),
        y: Math.round(Math.sin(fallbackAngle) * spiralRadius),
      };
    }

    next.set(node.id, chosen);
    markPlaced(chosen);
  }

  return next;
}

/**
 * Calcula zoom e pan ideais para enquadrar todos os nós visíveis e os 5 domínios dentro do viewBox (-380 -285 760 570).
 */
export function computeConstellationViewportFit(
  visibleNodes: MemoryNode[],
  positions: Map<string, GraphNodePosition>,
): { zoom: number; pan: { x: number; y: number } } {
  let minX = -220;
  let maxX = 220;
  let minY = -220;
  let maxY = 220;

  for (const dom of KNOWLEDGE_DOMAIN_LIST) {
    if (dom.hubPos.x < minX) minX = dom.hubPos.x;
    if (dom.hubPos.x > maxX) maxX = dom.hubPos.x;
    if (dom.hubPos.y < minY) minY = dom.hubPos.y;
    if (dom.hubPos.y > maxY) maxY = dom.hubPos.y;
  }

  for (const node of visibleNodes) {
    const pos = positions.get(node.id);
    if (!pos) continue;
    if (pos.x - 85 < minX) minX = pos.x - 85;
    if (pos.x + 85 > maxX) maxX = pos.x + 85;
    if (pos.y - 55 < minY) minY = pos.y - 55;
    if (pos.y + 55 > maxY) maxY = pos.y + 55;
  }

  const width = Math.max(240, maxX - minX);
  const height = Math.max(240, maxY - minY);
  const fitZoom = Math.min(680 / width, 500 / height);
  const clampedZoom = Math.max(0.35, Math.min(1.45, Number(fitZoom.toFixed(2))));

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return {
    zoom: clampedZoom,
    pan: {
      x: Math.round(-cx * clampedZoom),
      y: Math.round(-cy * clampedZoom),
    },
  };
}

export interface SubcategoryDefinition {
  id: string;
  label: string;
  domainId: KnowledgeDomainId;
}

export interface DomainSubcategorySummary {
  key: string;
  domainId: KnowledgeDomainId;
  subcategoryId: string;
  label: string;
  totalCount: number;
  filteredCount: number;
}

export interface MindClusterNode {
  key: string;
  domainId: KnowledgeDomainId;
  subcategoryId: string;
  label: string;
  x: number;
  y: number;
  totalCount: number;
  renderedCount: number;
  hiddenCount: number;
  isExpanded: boolean;
  dominantSemantic: SemanticCategoryId;
  semanticCounts: Record<SemanticCategoryId, number>;
  sampleNodeIds: string[];
}

export interface ProgressiveMindScene {
  clusters: MindClusterNode[];
  renderedNodes: MemoryNode[];
  renderedPositions: Map<string, GraphNodePosition>;
  visibleEdges: MemoryEdge[];
  subcategoriesByDomain: Record<KnowledgeDomainId, DomainSubcategorySummary[]>;
  isClusteredMode: boolean;
}

/**
 * Classificação puramente visual (somente leitura) de subcategoria dentro do domínio primário.
 * Nunca altera IDs, tipos ou classificação original do MemoryNode.
 */
export function inferMemorySubcategory(
  node: MemoryNode,
  primaryDomain?: KnowledgeDomainId,
): SubcategoryDefinition {
  const domainId = primaryDomain ?? getPrimaryDomain(node);
  const hay = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();

  switch (domainId) {
    case 'natureza': {
      if (/flor|planta|árvore|arvore|folha|raiz|pétala|petala|semente|pólen|polen|poliniza/i.test(hay)) {
        return { id: 'flora', label: 'Botânica & Flora', domainId };
      }
      if (/riacho|rio|água|agua|correnteza|orvalho|chuva|lago|umidade/i.test(hay)) {
        return { id: 'aguas', label: 'Águas & Riacho', domainId };
      }
      if (/cogumelo|fungo|musgo|esporo|líquen|liquen/i.test(hay)) {
        return { id: 'fungos', label: 'Fungos & Musgos', domainId };
      }
      if (node.type === 'place' || /clareira|bosque|serra|vento|rocha|pedra|solo|trilha|clima/i.test(hay)) {
        return { id: 'lugares', label: 'Lugares & Clima', domainId };
      }
      return { id: 'natureza_geral', label: 'Ambiente Natural', domainId };
    }
    case 'seres_vivos': {
      if (/vagalume|inseto|formiga|abelha|borboleta|besouro|poliniza/i.test(hay)) {
        return { id: 'insetos', label: 'Insetos & Vagalumes', domainId };
      }
      if (/pássaro|passaro|ave|peixe|animal|bicho|criatura|fauna/i.test(hay)) {
        return { id: 'fauna', label: 'Fauna & Aves', domainId };
      }
      if (node.type === 'behavior' || /comportamento|hábito|habito|reflexo|canto|voo/i.test(hay)) {
        return { id: 'comportamentos', label: 'Comportamentos', domainId };
      }
      return { id: 'vida_geral', label: 'Vida Silvestre', domainId };
    }
    case 'objetos_materiais': {
      if (node.type === 'item' || /cristal|relíquia|reliquia|fivela|amuleto|tesouro/i.test(hay)) {
        return { id: 'reliquias', label: 'Cristais & Relíquias', domainId };
      }
      if (node.type === 'collection' || /semente|coleta|amostra|espécime/i.test(hay)) {
        return { id: 'coletas', label: 'Amostras & Coletas', domainId };
      }
      return { id: 'estruturas', label: 'Objetos & Estruturas', domainId };
    }
    case 'ideias_conhecimentos': {
      if (node.type === 'question' || node.type === 'curiosity' || node.type === 'interest') {
        return { id: 'duvidas', label: 'Dúvidas & Perguntas', domainId };
      }
      if (node.type === 'hypothesis') {
        return { id: 'hipoteses', label: 'Hipóteses & Teorias', domainId };
      }
      if (node.type === 'investigation' || node.type === 'goal') {
        return { id: 'investigacoes', label: 'Investigações', domainId };
      }
      if (node.type === 'knowledge') {
        return { id: 'saberes', label: 'Saberes Consolidados', domainId };
      }
      return { id: 'reflexoes', label: 'Conceitos & Reflexões', domainId };
    }
    case 'experiencias_relacoes': {
      if (node.type === 'discovery' || /descoberta|achado/i.test(hay)) {
        return { id: 'descobertas', label: 'Descobertas de Campo', domainId };
      }
      if (node.type === 'conversation' || /conversa|diálogo|dialogo|encontro/i.test(hay)) {
        return { id: 'dialogos', label: 'Diálogos & Encontros', domainId };
      }
      if (node.type === 'notebook' || node.type === 'drawing' || node.type === 'thought') {
        return { id: 'caderno', label: 'Caderno & Reflexões', domainId };
      }
      return { id: 'vivencias', label: 'Vivências & Observações', domainId };
    }
  }
}

export function buildProgressiveMindScene(params: {
  allNodes: MemoryNode[];
  allEdges: MemoryEdge[];
  filteredNodes: MemoryNode[];
  positions: Map<string, GraphNodePosition>;
  collapsedDomains: Set<KnowledgeDomainId>;
  expandedSubcategories: Set<string>;
  subcategoryLimits: Map<string, number>;
  selectedNodeId: string | null;
  highlightedNodeIds: Set<string>;
  forceExpandAll?: boolean;
}): ProgressiveMindScene {
  const {
    allNodes,
    allEdges,
    filteredNodes,
    positions,
    collapsedDomains,
    expandedSubcategories,
    subcategoryLimits,
    selectedNodeId,
    highlightedNodeIds,
    forceExpandAll = false,
  } = params;

  const subcategoriesByDomain: Record<KnowledgeDomainId, DomainSubcategorySummary[]> = {
    natureza: [],
    seres_vivos: [],
    objetos_materiais: [],
    ideias_conhecimentos: [],
    experiencias_relacoes: [],
  };

  // Agrupa todos os nós para contagem real por subcategoria
  const allSubMap = new Map<string, DomainSubcategorySummary>();
  const nodeSubKeyMap = new Map<string, string>();

  for (const node of allNodes) {
    const domId = getPrimaryDomain(node);
    const sub = inferMemorySubcategory(node, domId);
    const key = `${domId}:${sub.id}`;
    nodeSubKeyMap.set(node.id, key);
    let summary = allSubMap.get(key);
    if (!summary) {
      summary = {
        key,
        domainId: domId,
        subcategoryId: sub.id,
        label: sub.label,
        totalCount: 0,
        filteredCount: 0,
      };
      allSubMap.set(key, summary);
    }
    summary.totalCount += 1;
  }

  // Agrupa nós filtrados por domínio e subcategoria (sem duplicar nós)
  const filteredBuckets = new Map<string, MemoryNode[]>();
  for (const node of filteredNodes) {
    const domId = getPrimaryDomain(node);
    const sub = inferMemorySubcategory(node, domId);
    const key = `${domId}:${sub.id}`;
    nodeSubKeyMap.set(node.id, key);
    let summary = allSubMap.get(key);
    if (!summary) {
      summary = {
        key,
        domainId: domId,
        subcategoryId: sub.id,
        label: sub.label,
        totalCount: 0,
        filteredCount: 0,
      };
      allSubMap.set(key, summary);
    }
    summary.filteredCount += 1;

    const bucket = filteredBuckets.get(key);
    if (bucket) {
      bucket.push(node);
    } else {
      filteredBuckets.set(key, [node]);
    }
  }

  for (const summary of allSubMap.values()) {
    subcategoriesByDomain[summary.domainId].push(summary);
  }
  for (const domId of Object.keys(subcategoriesByDomain) as KnowledgeDomainId[]) {
    subcategoriesByDomain[domId].sort((a, b) => b.totalCount - a.totalCount);
  }

  // Modo agrupado progressivo ativa quando há muitos registros visíveis (> 36)
  const isClusteredMode = !forceExpandAll && filteredNodes.length > 36;

  // Garante visibilidade imediata do nó selecionado, seus vizinhos e pulsos cognitivos
  const pinnedIds = new Set<string>(highlightedNodeIds);
  if (selectedNodeId && !selectedNodeId.startsWith('domain:') && selectedNodeId !== 'coco-core') {
    pinnedIds.add(selectedNodeId);
    for (const edge of allEdges) {
      if (edge.sourceId === selectedNodeId) pinnedIds.add(edge.targetId);
      if (edge.targetId === selectedNodeId) pinnedIds.add(edge.sourceId);
    }
  }

  const clusters: MindClusterNode[] = [];
  const renderedNodeMap = new Map<string, MemoryNode>();
  const renderedPositions = new Map<string, GraphNodePosition>();

  for (const domain of KNOWLEDGE_DOMAIN_LIST) {
    if (collapsedDomains.has(domain.id)) {
      continue;
    }

    const domainSubs = subcategoriesByDomain[domain.id].filter(
      (s) => (filteredBuckets.get(s.key)?.length ?? 0) > 0,
    );

    const subCount = domainSubs.length;
    domainSubs.forEach((sub, idx) => {
      const nodesInSub = filteredBuckets.get(sub.key) ?? [];
      if (nodesInSub.length === 0) return;

      // Calcula posição orbital limpa do cluster ao redor do hub do domínio
      const spreadAngle = subCount <= 1 ? 0 : (idx - (subCount - 1) / 2) * 0.56;
      const clusterAngle = domain.angle + spreadAngle;
      const clusterDist = 112 + (idx % 2) * 24;
      const clusterPos = {
        x: Math.round(domain.hubPos.x + Math.cos(clusterAngle) * clusterDist),
        y: Math.round(domain.hubPos.y + Math.sin(clusterAngle) * clusterDist),
      };

      const isExpanded = !isClusteredMode || expandedSubcategories.has(sub.key);
      const limit = isExpanded
        ? forceExpandAll
          ? nodesInSub.length
          : subcategoryLimits.get(sub.key) ?? 24
        : 0;

      // Ordena por importância + recência para priorizar memórias marcantes ao expandir
      const sortedNodes = [...nodesInSub].sort((a, b) => {
        const aPin = pinnedIds.has(a.id) ? 1 : 0;
        const bPin = pinnedIds.has(b.id) ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        return b.importance - a.importance;
      });

      const semanticCounts: Record<SemanticCategoryId, number> = {
        pensamento: 0,
        duvida: 0,
        observacao: 0,
        hipotese: 0,
        conhecimento: 0,
        experiencia: 0,
      };
      for (const n of nodesInSub) {
        const cat = getSemanticCategory(n);
        semanticCounts[cat.id] += 1;
      }

      let dominantSemantic: SemanticCategoryId = 'observacao';
      let maxSemCount = -1;
      for (const [semId, cnt] of Object.entries(semanticCounts) as [SemanticCategoryId, number][]) {
        if (cnt > maxSemCount) {
          maxSemCount = cnt;
          dominantSemantic = semId;
        }
      }

      const nodesToRender = new Set<MemoryNode>();
      if (isExpanded) {
        for (let i = 0; i < Math.min(limit, sortedNodes.length); i++) {
          nodesToRender.add(sortedNodes[i]);
        }
      }
      // Sempre renderiza nós pinados (selecionado / vizinho direto / pulso recente)
      for (const n of sortedNodes) {
        if (pinnedIds.has(n.id)) {
          nodesToRender.add(n);
        }
      }

      const renderedList = Array.from(nodesToRender);

      if (isClusteredMode) {
        clusters.push({
          key: sub.key,
          domainId: domain.id,
          subcategoryId: sub.subcategoryId,
          label: sub.label,
          x: clusterPos.x,
          y: clusterPos.y,
          totalCount: nodesInSub.length,
          renderedCount: renderedList.length,
          hiddenCount: Math.max(0, nodesInSub.length - renderedList.length),
          isExpanded,
          dominantSemantic,
          semanticCounts,
          sampleNodeIds: sortedNodes.slice(0, 3).map((n) => n.id),
        });
      }

      // Posiciona nós expandidos em um leque orbital organizado sem sobreposição
      renderedList.forEach((node, nIdx) => {
        renderedNodeMap.set(node.id, node);
        if (!isClusteredMode) {
          const basePos = positions.get(node.id);
          if (basePos) {
            renderedPositions.set(node.id, basePos);
            return;
          }
        }
        const anchor = isClusteredMode ? clusterPos : domain.hubPos;
        const ring = Math.floor(nIdx / 8);
        const slotInRing = nIdx % 8;
        const totalInRing = Math.min(8, renderedList.length - ring * 8);
        const arcSpan = Math.min(Math.PI * 1.4, Math.max(0.55, totalInRing * 0.42));
        const offsetAngle =
          totalInRing <= 1 ? 0 : (slotInRing / (totalInRing - 1) - 0.5) * arcSpan;
        const nodeAngle = clusterAngle + offsetAngle;
        const nodeDist = (isClusteredMode ? 88 : 122) + ring * 68;
        renderedPositions.set(node.id, {
          x: Math.round(anchor.x + Math.cos(nodeAngle) * nodeDist),
          y: Math.round(anchor.y + Math.sin(nodeAngle) * nodeDist),
        });
      });
    });
  }

  const renderedNodes = Array.from(renderedNodeMap.values());
  const renderedIdSet = new Set(renderedNodes.map((n) => n.id));
  const visibleEdges = allEdges.filter(
    (edge) => renderedIdSet.has(edge.sourceId) && renderedIdSet.has(edge.targetId),
  );

  return {
    clusters,
    renderedNodes,
    renderedPositions,
    visibleEdges,
    subcategoriesByDomain,
    isClusteredMode,
  };
}

export function computeProgressiveViewportFit(
  clusters: MindClusterNode[],
  renderedPositions: Map<string, GraphNodePosition>,
): { zoom: number; pan: { x: number; y: number } } {
  let minX = -240;
  let maxX = 240;
  let minY = -240;
  let maxY = 240;

  for (const dom of KNOWLEDGE_DOMAIN_LIST) {
    if (dom.hubPos.x - 50 < minX) minX = dom.hubPos.x - 50;
    if (dom.hubPos.x + 50 > maxX) maxX = dom.hubPos.x + 50;
    if (dom.hubPos.y - 50 < minY) minY = dom.hubPos.y - 50;
    if (dom.hubPos.y + 50 > maxY) maxY = dom.hubPos.y + 50;
  }

  for (const cluster of clusters) {
    if (cluster.x - 75 < minX) minX = cluster.x - 75;
    if (cluster.x + 75 > maxX) maxX = cluster.x + 75;
    if (cluster.y - 50 < minY) minY = cluster.y - 50;
    if (cluster.y + 50 > maxY) maxY = cluster.y + 50;
  }

  for (const pos of renderedPositions.values()) {
    if (pos.x - 75 < minX) minX = pos.x - 75;
    if (pos.x + 75 > maxX) maxX = pos.x + 75;
    if (pos.y - 50 < minY) minY = pos.y - 50;
    if (pos.y + 50 > maxY) maxY = pos.y + 50;
  }

  const width = Math.max(260, maxX - minX);
  const height = Math.max(240, maxY - minY);
  const fitZoom = Math.min(720 / width, 540 / height);
  const clampedZoom = Math.max(0.35, Math.min(1.35, Number(fitZoom.toFixed(2))));

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  return {
    zoom: clampedZoom,
    pan: {
      x: Math.round(-cx * clampedZoom),
      y: Math.round(-cy * clampedZoom),
    },
  };
}

