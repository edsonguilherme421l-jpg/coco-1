import type { DiaryEntry, MemoryEdge, MemoryGraphState, MemoryNode } from './types';
import type { SessionCognitiveRuntimeCache } from '../simulacao/types';

export const LOCAL_GRAPH_STORAGE_KEY = 'coco.local.memoryGraph.v1';
export const LOCAL_RUNTIME_STORAGE_KEY = 'coco.local.runtime.v1';

const MAX_PERSISTED_NODES = 120;
const MAX_PERSISTED_EDGES = 220;
const MAX_PERSISTED_DIARY = 60;

interface StoredGraphEnvelope {
  schemaVersion: 1;
  savedAt: string;
  memoryGraph: {
    nodes: MemoryNode[];
    edges: MemoryEdge[];
    diaryEntries: DiaryEntry[];
  };
}

interface StoredRuntimeEnvelope {
  schemaVersion: 1;
  savedAt: string;
  mindState?: SessionCognitiveRuntimeCache['mindState'];
  cognitiveState?: SessionCognitiveRuntimeCache['cognitiveState'];
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadLocalMemoryGraph(): MemoryGraphState | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_GRAPH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGraphEnvelope>;
    const g = parsed?.memoryGraph;
    if (
      parsed?.schemaVersion !== 1 ||
      !g ||
      !Array.isArray(g.nodes) ||
      !Array.isArray(g.edges) ||
      !Array.isArray(g.diaryEntries) ||
      g.nodes.length === 0
    ) {
      return null;
    }
    return {
      storageMode: 'local-in-memory',
      supabaseConnected: false,
      nodes: g.nodes,
      edges: g.edges,
      diaryEntries: g.diaryEntries,
    };
  } catch {
    return null;
  }
}

export function saveLocalMemoryGraph(state: MemoryGraphState): void {
  if (state.storageMode === 'supabase') return;
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const payload: StoredGraphEnvelope = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      memoryGraph: {
        nodes: state.nodes.slice(0, MAX_PERSISTED_NODES),
        edges: state.edges.slice(0, MAX_PERSISTED_EDGES),
        diaryEntries: state.diaryEntries.slice(0, MAX_PERSISTED_DIARY),
      },
    };
    storage.setItem(LOCAL_GRAPH_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort: quota cheia ou modo privado não interrompe a simulação
  }
}

export function loadLocalRuntime(): SessionCognitiveRuntimeCache | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_RUNTIME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRuntimeEnvelope>;
    if (parsed?.schemaVersion !== 1) return null;
    const result: SessionCognitiveRuntimeCache = {};
    if (parsed.mindState && typeof parsed.mindState === 'object') {
      result.mindState = parsed.mindState;
    }
    if (parsed.cognitiveState && typeof parsed.cognitiveState === 'object') {
      result.cognitiveState = parsed.cognitiveState;
    }
    if (!result.mindState && !result.cognitiveState) return null;
    return result;
  } catch {
    return null;
  }
}

export function saveLocalRuntime(cache: SessionCognitiveRuntimeCache): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const payload: StoredRuntimeEnvelope = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      ...(cache.mindState ? { mindState: cache.mindState } : {}),
      ...(cache.cognitiveState ? { cognitiveState: cache.cognitiveState } : {}),
    };
    storage.setItem(LOCAL_RUNTIME_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort sem quebrar o loop do mundo 3D
  }
}
