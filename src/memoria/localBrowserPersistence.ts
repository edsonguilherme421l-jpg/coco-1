import type { DiaryEntry, MemoryEdge, MemoryGraphState, MemoryNode } from './types';
import type { ChatTurnBubble, SessionCognitiveRuntimeCache } from '../simulacao/types';

export const LOCAL_GRAPH_STORAGE_KEY = 'coco.local.memoryGraph.v1';
export const LOCAL_RUNTIME_STORAGE_KEY = 'coco.local.runtime.v1';
export const LOCAL_CHAT_HISTORY_STORAGE_KEY = 'coco.local.chatHistory.v1';

const MAX_PERSISTED_NODES = 120;
const MAX_PERSISTED_EDGES = 220;
const MAX_PERSISTED_DIARY = 60;
const MAX_PERSISTED_CHAT_TURNS = 40;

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

interface StoredChatHistoryEnvelope {
  schemaVersion: 1;
  savedAt: string;
  turns: ChatTurnBubble[];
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

export function loadLocalChatHistory(): ChatTurnBubble[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_CHAT_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredChatHistoryEnvelope>;
    if (parsed?.schemaVersion !== 1 || !Array.isArray(parsed.turns)) return [];
    return parsed.turns
      .filter(
        (t): t is ChatTurnBubble =>
          Boolean(t) &&
          typeof t.id === 'string' &&
          (t.sender === 'player' || t.sender === 'coco') &&
          typeof t.text === 'string' &&
          typeof t.atLabel === 'string',
      )
      .slice(-MAX_PERSISTED_CHAT_TURNS);
  } catch {
    return [];
  }
}

export function saveLocalChatHistory(turns: readonly ChatTurnBubble[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const payload: StoredChatHistoryEnvelope = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      turns: turns.slice(-MAX_PERSISTED_CHAT_TURNS),
    };
    storage.setItem(LOCAL_CHAT_HISTORY_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort sem interromper conversa
  }
}

/**
 * Zera os dados locais do Coco neste navegador (memória, mente, conversa,
 * itens escondidos e última visita), voltando aos nós iniciais na próxima
 * abertura. Não toca na conta nem nos dados salvos na nuvem (Supabase):
 * quem estiver logado pode ver a memória da conta voltar ao recarregar.
 * Retorna quantas chaves foram apagadas.
 */
export function clearLocalCocoData(
  storageOverride?: Pick<Storage, 'length' | 'key' | 'removeItem'> | null,
): number {
  const storage = storageOverride ?? getSafeStorage();
  if (!storage) return 0;
  const knownKeys = [
    LOCAL_GRAPH_STORAGE_KEY,
    LOCAL_RUNTIME_STORAGE_KEY,
    LOCAL_CHAT_HISTORY_STORAGE_KEY,
    'coco.local.fase2b.v1',
    'coco.local.vida.lastSeenAt.v1',
  ];
  const keysToRemove = new Set<string>(knownKeys);
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith('coco.local.')) keysToRemove.add(key);
    }
  } catch {
    // segue só com as chaves conhecidas
  }
  let removed = 0;
  for (const key of keysToRemove) {
    try {
      storage.removeItem(key);
      removed += 1;
    } catch {
      // best-effort
    }
  }
  return removed;
}
