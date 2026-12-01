export type MemoryNodeType =
  | 'place'
  | 'observation'
  | 'behavior'
  | 'collection'
  | 'thought'
  | 'item'
  | 'moment';

export type MemoryEdgeRelation =
  | 'OBSERVED_AT'
  | 'TRIGGERED_THOUGHT'
  | 'COLLECTED_AT'
  | 'INSPIRED_BY'
  | 'ASSOCIATED_WITH';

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
  storageMode: 'local-in-memory';
  supabaseConnected: false;
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  diaryEntries: DiaryEntry[];
}

export interface GraphTraversalResult {
  centerNode: MemoryNode | null;
  connectedNodes: MemoryNode[];
  edges: MemoryEdge[];
}
