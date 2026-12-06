import type {
  DiaryEntry,
  GraphTraversalResult,
  MemoryEdge,
  MemoryGraphState,
  MemoryNode,
} from './types';
import { INITIAL_MEMORY_GRAPH_STATE } from './memorySeed';

/**
 * Contrato de repositório de memória em grafo.
 * Opera em memória local (com persistência opcional em navegador via onChange)
 * ou conectado ao Supabase mantendo esta interface.
 */
export interface MemoryGraphRepository {
  getState(): MemoryGraphState;
  getNeighbors(nodeId: string): GraphTraversalResult;
  addNode(node: MemoryNode): MemoryGraphState;
  addEdge(edge: MemoryEdge): MemoryGraphState;
  addDiaryEntry?(entry: DiaryEntry): MemoryGraphState | Promise<void> | void;
}

export interface InMemoryGraphRepositoryOptions {
  onChange?: (state: MemoryGraphState) => void;
}

export class InMemoryGraphRepository implements MemoryGraphRepository {
  private state: MemoryGraphState;
  private readonly onChange?: (state: MemoryGraphState) => void;

  constructor(
    initialState: MemoryGraphState = INITIAL_MEMORY_GRAPH_STATE,
    options: InMemoryGraphRepositoryOptions = {},
  ) {
    this.onChange = options.onChange;
    this.state = {
      ...initialState,
      nodes: [...initialState.nodes],
      edges: [...initialState.edges],
      diaryEntries: [...initialState.diaryEntries],
    };
  }

  getState(): MemoryGraphState {
    return this.state;
  }

  getNeighbors(nodeId: string): GraphTraversalResult {
    const centerNode =
      this.state.nodes.find((node) => node.id === nodeId) ?? null;

    if (!centerNode) {
      return { centerNode: null, connectedNodes: [], edges: [] };
    }

    const relatedEdges = this.state.edges.filter(
      (edge) => edge.sourceId === nodeId || edge.targetId === nodeId,
    );

    const connectedIds = new Set<string>();
    for (const edge of relatedEdges) {
      if (edge.sourceId !== nodeId) connectedIds.add(edge.sourceId);
      if (edge.targetId !== nodeId) connectedIds.add(edge.targetId);
    }

    const connectedNodes = this.state.nodes.filter((node) =>
      connectedIds.has(node.id),
    );

    return {
      centerNode,
      connectedNodes,
      edges: relatedEdges,
    };
  }

  addNode(node: MemoryNode): MemoryGraphState {
    const exists = this.state.nodes.some((n) => n.id === node.id);
    this.state = {
      ...this.state,
      nodes: exists
        ? this.state.nodes.map((n) => (n.id === node.id ? node : n))
        : [node, ...this.state.nodes],
    };
    this.onChange?.(this.state);
    return this.state;
  }

  addEdge(edge: MemoryEdge): MemoryGraphState {
    const exists = this.state.edges.some((e) => e.id === edge.id);
    this.state = {
      ...this.state,
      edges: exists
        ? this.state.edges.map((e) => (e.id === edge.id ? edge : e))
        : [edge, ...this.state.edges],
    };
    this.onChange?.(this.state);
    return this.state;
  }

  addDiaryEntry(entry: DiaryEntry): MemoryGraphState {
    const duplicate = this.state.diaryEntries.some(
      (d) =>
        d.id === entry.id ||
        (Boolean(entry.linkedNodeId) &&
          d.linkedNodeId === entry.linkedNodeId &&
          d.category === entry.category),
    );
    if (duplicate) return this.state;
    this.state = {
      ...this.state,
      diaryEntries: [entry, ...this.state.diaryEntries],
    };
    this.onChange?.(this.state);
    return this.state;
  }
}
