import type { MemoryEdge, MemoryNode, MemoryNodeType } from '../../memoria/types';

export interface GraphNodePosition {
  x: number;
  y: number;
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

function hasOverlap(
  candidate: GraphNodePosition,
  placed: GraphNodePosition[],
  minDist = 112,
): boolean {
  const minSq = minDist * minDist;
  for (let i = 0; i < placed.length; i++) {
    const dx = candidate.x - placed[i].x;
    const dy = candidate.y - placed[i].y;
    if (dx * dx + dy * dy < minSq) return true;
  }
  return false;
}

/**
 * Layout incremental radial com Núcleo Central (Coco) e 5 Grandes Domínios:
 * - Mantém (x, y) de nós preexistentes (sem saltos visuais nem recálculo de todo o grafo).
 * - Posiciona novos nós irradiando organicamente a partir de seu Domínio de Conhecimento primário.
 * - Suporta recolher/expandir domínios.
 */
export function computeIncrementalGraphLayout(
  nodes: MemoryNode[],
  edges: MemoryEdge[],
  previousPositions: Map<string, GraphNodePosition>,
): Map<string, GraphNodePosition> {
  const next = new Map<string, GraphNodePosition>();
  const placedList: GraphNodePosition[] = [];

  // Protege o núcleo central (0, 0) de sobreposições de nós
  placedList.push({ x: 0, y: 0 });

  // Adiciona a posição fixa de cada um dos 5 hubs de domínio
  for (const domain of KNOWLEDGE_DOMAIN_LIST) {
    placedList.push(domain.hubPos);
  }

  // 1. Preserva posições de nós já alocados anteriormente
  for (const node of nodes) {
    const existing = previousPositions.get(node.id);
    if (existing) {
      next.set(node.id, existing);
      placedList.push(existing);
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

  for (const node of orderedNew) {
    const primaryDomainId = getPrimaryDomain(node);
    const domainDef = KNOWLEDGE_DOMAINS[primaryDomainId];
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
        if (!hasOverlap(candidate, placedList, 108)) {
          chosen = candidate;
        }
      }
    }

    // Se não encontrou perto do vizinho, irradia a partir do Domínio de Conhecimento primário
    if (!chosen) {
      const baseAngle = domainDef.angle + (seed - 0.5) * 0.95;
      const baseDistance = 125;
      for (let step = 0; step < 36 && !chosen; step++) {
        const radius = baseDistance + Math.floor(step / 4) * 58;
        const angle = baseAngle + (step % 2 === 0 ? 1 : -1) * (Math.floor(step / 2) * 0.22);
        const candidate = {
          x: Math.round(domainDef.hubPos.x + Math.cos(angle) * radius),
          y: Math.round(domainDef.hubPos.y + Math.sin(angle) * radius),
        };
        if (!hasOverlap(candidate, placedList, 106)) {
          chosen = candidate;
        }
      }
    }

    // Posição de contingência radial
    if (!chosen) {
      const fallbackAngle = domainDef.angle + (seed - 0.5) * 0.6;
      chosen = {
        x: Math.round(Math.cos(fallbackAngle) * 360),
        y: Math.round(Math.sin(fallbackAngle) * 360),
      };
    }

    next.set(node.id, chosen);
    placedList.push(chosen);
  }

  return next;
}
