/**
 * Tipos de nó. Os 7 originais seguem válidos (compatibilidade total).
 * Os extras espelham exatamente o CHECK da tabela `memory_nodes` no Supabase
 * (ver supabase/migrations/0001_coco_memory.sql). Nada foi removido.
 */
export type MemoryNodeType =
  | 'place'
  | 'observation'
  | 'behavior'
  | 'collection'
  | 'thought'
  | 'item'
  | 'moment'
  // extras permitidos pelo esquema persistido (ETAPA 2B.2)
  | 'experience'
  | 'object'
  | 'question'
  | 'discovery'
  | 'knowledge'
  | 'hypothesis'
  | 'conversation'
  | 'drawing'
  | 'notebook'
  | 'interest'
  | 'curiosity'
  | 'goal'
  | 'investigation';

/**
 * Tipos de relação. Os 5 originais seguem válidos.
 * Os extras espelham o CHECK da tabela `memory_edges`. Nada foi removido.
 */
export type MemoryEdgeRelation =
  | 'OBSERVED_AT'
  | 'TRIGGERED_THOUGHT'
  | 'COLLECTED_AT'
  | 'INSPIRED_BY'
  | 'ASSOCIATED_WITH'
  // extras permitidos pelo esquema persistido (ETAPA 2B.2)
  | 'FOUND'
  | 'LEARNED'
  | 'ASKED'
  | 'INVESTIGATED'
  | 'RELATED'
  | 'DISCOVERED_FROM'
  | 'SOURCE';

export interface MemoryNode {
  id: string;
  explorerId: string;
  type: MemoryNodeType;
  title: string;
  summary: string;
  timestampLabel: string;
  importance: number;
  tags: string[];
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface MemoryEdge {
  id: string;
  explorerId: string;
  sourceId: string;
  targetId: string;
  relation: MemoryEdgeRelation;
  weight: number;
  createdAt: string;
}

export interface DiaryEntry {
  id: string;
  timeLabel: string;
  category: string;
  badgeLabel: string;
  badgeTone: 'primary' | 'secondary' | 'tertiary';
  icon: string;
  description: string;
  linkedNodeId: string;
}

export interface MemoryGraphState {
  /** `local-in-memory` (padrão atual) ou `supabase` (persistência conectada). */
  storageMode: 'local-in-memory' | 'supabase';
  /** `false` hoje na memória local; pode ser `true` quando o adaptador Supabase está ativo. */
  supabaseConnected: boolean;
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  diaryEntries: DiaryEntry[];
}

export interface GraphTraversalResult {
  centerNode: MemoryNode | null;
  connectedNodes: MemoryNode[];
  edges: MemoryEdge[];
}
