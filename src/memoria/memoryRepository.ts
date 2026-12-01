import type {
  GraphTraversalResult,
  MemoryEdge,
  MemoryGraphState,
  MemoryNode,
} from './types';
import { INITIAL_MEMORY_GRAPH_STATE } from './memorySeed';

/**
 * Contrato de repositório de memória em grafo.
 * Nesta Etapa 1 opera exclusivamente em memória local (InMemoryGraphRepository).
 * Na etapa de persistência, será implementado um adaptador Supabase mantendo esta interface.
 */
export interface MemoryGraphRepository {
  getState(): MemoryGraphState;
  getNeighbors(nodeId: string): GraphTraversalResult;
  addNode(node: MemoryNode): MemoryGraphState;
  addEdge(edge: MemoryEdge): MemoryGraphState;
}

export class InMemoryGraphRepository implements MemoryGraphRepository {
  private state: MemoryGraphState;

  constructor(initialState: MemoryGraphState = INITIAL_MEMORY_GRAPH_STATE) {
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
    this.state = {
      ...this.state,
      nodes: [node, ...this.state.nodes],
    };
    return this.state;
  }

  addEdge(edge: MemoryEdge): MemoryGraphState {
    this.state = {
      ...this.state,
      edges: [edge, ...this.state.edges],
    };
    return this.state;
  }
}
