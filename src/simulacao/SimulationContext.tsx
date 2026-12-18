import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { INITIAL_WORLD_BIOME } from '../mundo/worldData';
import type { CameraFilterPreset, CameraMode, CameraZoom } from '../mundo/types';
import {
  INITIAL_COCO_PROFILE,
  INITIAL_INVENTORY_ITEMS,
  INITIAL_THOUGHT_BUBBLE,
} from '../personagem/cocoData';
import { InMemoryGraphRepository } from '../memoria/memoryRepository';
import {
  loadLocalChatHistory,
  loadLocalMemoryGraph,
  loadLocalRuntime,
  saveLocalChatHistory,
  saveLocalMemoryGraph,
  saveLocalRuntime,
} from '../memoria/localBrowserPersistence';
import { INITIAL_MEMORY_GRAPH_STATE } from '../memoria/memorySeed';
import { captureWorldSnapshot } from '../servicos/worldRuntimeBridge';
import {
  CocoMindPersistence,
  PersistentCocoMind,
} from '../personagem/mind/cocoMindPersistence';
import { createSupabaseCocoMindRepository } from '../personagem/mind/supabaseMemoryRepository';
import {
  CocoCognitiveEngine,
  GeminiIntelligenceAdapter,
} from '../personagem/cognitive';
import type {
  AutonomySyncPayload,
  ChatTurnBubble,
  CognitiveNotebookBridge,
  GraphPulseWindow,
  SessionCognitiveRuntimeCache,
  SimulationContextValue,
  SimulationState,
} from './types';
import type {
  CognitiveCycleResult,
  CognitiveLiveActivity,
} from '../personagem/cognitive/types';

const INITIAL_LIVE_ACTIVITY: CognitiveLiveActivity = {
  kind: 'idle',
  label: 'Em observação',
  summary: 'Observando o Bosque dos Vagalumes.',
  cycleNumber: 0,
  recalledNodeIds: [],
  recalledNodeTitles: [],
  associatedPairs: [],
  at: new Date().toISOString(),
};

const EMPTY_GRAPH_PULSE: GraphPulseWindow = {
  atMs: 0,
  recalledNodeIds: [],
  createdNodeIds: [],
  updatedNodeIds: [],
  createdEdgeIds: [],
};

const SimulationContext = createContext<SimulationContextValue | null>(null);

const FILTER_ORDER: CameraFilterPreset[] = [
  'natural',
  'warm-sunlight',
  'firefly-glow',
];

export function SimulationProvider({ children }: { children: ReactNode }) {
  const repository = useMemo(
    () =>
      new InMemoryGraphRepository(loadLocalMemoryGraph() ?? INITIAL_MEMORY_GRAPH_STATE, {
        onChange: saveLocalMemoryGraph,
      }),
    [],
  );
  const thoughtEncouragedHandlerRef = useRef<((thoughtQuote: string) => void) | null>(null);
  const cognitiveBridgeRef = useRef<CognitiveNotebookBridge | null>(null);
  const notebookBusyRef = useRef(false);
  const sessionRuntimeRef = useRef<SessionCognitiveRuntimeCache>(loadLocalRuntime() ?? {});

  const registerThoughtEncouragedHandler = useCallback(
    (handler: ((thoughtQuote: string) => void) | null) => {
      thoughtEncouragedHandlerRef.current = handler;
    },
    [],
  );

  const registerCognitiveBridge = useCallback(
    (bridge: CognitiveNotebookBridge | null) => {
      cognitiveBridgeRef.current = bridge;
    },
    [],
  );

  const getSessionRuntime = useCallback(() => sessionRuntimeRef.current, []);
  const saveSessionRuntime = useCallback((cache: SessionCognitiveRuntimeCache) => {
    sessionRuntimeRef.current = cache;
    saveLocalRuntime(cache);
  }, []);

  const [state, setState] = useState<SimulationState>(() => {
    const cached = sessionRuntimeRef.current;
    const restoredChat = loadLocalChatHistory();
    const lastCocoTurn = [...restoredChat].reverse().find((t) => t.sender === 'coco');
    return {
      isPaused: false,
      speed: 1,
      audioEnabled: true,
      circadianPhase: 'day',
      cameraMode: 'follow',
      cameraZoom: 100,
      cameraFilter: 'natural',
      selectedPoiId: null,
      selectedInventoryItemId: null,
      lastCaptureLabel: null,
      lastCaptureDataUrl: null,
      thoughtEncouraged: false,
      world: INITIAL_WORLD_BIOME,
      explorer: INITIAL_COCO_PROFILE,
      thought: INITIAL_THOUGHT_BUBBLE,
      inventory: INITIAL_INVENTORY_ITEMS,
      memoryGraph: repository.getState(),
      researchNotes: cached.mindState?.interests?.researchNotes ?? [],
      openQuestions: cached.mindState?.interests?.openQuestions ?? [],
      recentThoughts: cached.cognitiveState?.recentThoughts ?? [],
      activeGoals: cached.mindState?.goals?.filter((g) => g.status === 'active' || g.status === 'pending') ?? [],
      activeInvestigations:
        cached.mindState?.interests?.investigations?.filter(
          (inv) => inv.status === 'active' || inv.status === 'paused',
        ) ?? [],
      cognitiveActivity: INITIAL_LIVE_ACTIVITY,
      memoryEvolutionHistory: cached.cognitiveState?.evolutionHistory ?? [],
      operationalHistory: cached.cognitiveState?.operationalHistory ?? [],
      recentGraphPulse: EMPTY_GRAPH_PULSE,
      notebookBusy: false,
      discoveryBoardOpen: false,
      discoveryBoardSelectedNoteId: null,
      lastConversationReply: lastCocoTurn?.text ?? null,
      chatHistory: restoredChat,
    };
  });

  const togglePaused = useCallback(() => {
    setState((prev) => ({ ...prev, isPaused: !prev.isPaused }));
  }, []);

  const cycleSpeed = useCallback(() => {
    setState((prev) => ({
      ...prev,
      speed: prev.speed === 1 ? 2 : 1,
    }));
  }, []);

  const toggleAudio = useCallback(() => {
    setState((prev) => ({ ...prev, audioEnabled: !prev.audioEnabled }));
  }, []);

  const toggleCircadianPhase = useCallback(() => {
    setState((prev) => ({
      ...prev,
      circadianPhase: prev.circadianPhase === 'day' ? 'night' : 'day',
    }));
  }, []);

  const setCameraMode = useCallback((cameraMode: CameraMode) => {
    setState((prev) => ({ ...prev, cameraMode }));
  }, []);

  const setCameraZoom = useCallback((cameraZoom: CameraZoom) => {
    setState((prev) => ({ ...prev, cameraZoom }));
  }, []);

  const cycleCameraFilter = useCallback(() => {
    setState((prev) => {
      const idx = FILTER_ORDER.indexOf(prev.cameraFilter);
      const next = FILTER_ORDER[(idx + 1) % FILTER_ORDER.length];
      return { ...prev, cameraFilter: next };
    });
  }, []);

  const selectPoi = useCallback((selectedPoiId: string | null) => {
    setState((prev) => ({
      ...prev,
      selectedPoiId:
        prev.selectedPoiId === selectedPoiId ? null : selectedPoiId,
    }));
  }, []);

  const selectInventoryItem = useCallback((selectedInventoryItemId: string | null) => {
    setState((prev) => ({
      ...prev,
      selectedInventoryItemId:
        prev.selectedInventoryItemId === selectedInventoryItemId
          ? null
          : selectedInventoryItemId,
    }));
  }, []);

  const encourageThought = useCallback(() => {
    let encouragedQuote: string | null = null;
    setState((prev) => {
      if (prev.thoughtEncouraged) {
        return prev;
      }

      encouragedQuote = prev.thought.quote;
      const nextCuriosity = Math.min(
        100,
        prev.explorer.vitals.curiosityPercent +
          prev.thought.curiosityGainOnEncourage,
      );

      return {
        ...prev,
        thoughtEncouraged: true,
        explorer: {
          ...prev.explorer,
          vitals: {
            ...prev.explorer.vitals,
            curiosityPercent: nextCuriosity,
            attentionPercent: nextCuriosity,
          },
        },
      };
    });
    if (encouragedQuote) {
      thoughtEncouragedHandlerRef.current?.(encouragedQuote);
    }
  }, []);

  const appendChatTurn = useCallback((turn: ChatTurnBubble) => {
    setState((prev) => {
      const nextHistory = [...prev.chatHistory, turn].slice(-40);
      saveLocalChatHistory(nextHistory);
      return {
        ...prev,
        chatHistory: nextHistory,
      };
    });
  }, []);

  const syncAutonomyState = useCallback((payload: AutonomySyncPayload) => {
    setState((prev) => {
      const nextThought =
        payload.thoughtQuote && payload.thoughtQuote !== prev.thought.quote
          ? {
              ...prev.thought,
              id: `thought-auto-${Date.now()}`,
              quote: payload.thoughtQuote,
              updatedAgoLabel: 'agora mesmo',
            }
          : prev.thought;

      return {
        ...prev,
        thoughtEncouraged:
          payload.thoughtQuote && payload.thoughtQuote !== prev.thought.quote
            ? false
            : prev.thoughtEncouraged,
        world: {
          ...prev.world,
          zoneLabel: payload.zoneLabel,
        },
        explorer: {
          ...prev.explorer,
          behaviorState: payload.behaviorState,
          behaviorLabel: payload.behaviorLabel,
          currentAction: payload.currentActionText,
          vitals: {
            curiosityPercent: payload.vitals.curiosityPercent,
            energyPercent: payload.vitals.energyPercent,
            attentionPercent: payload.vitals.attentionPercent,
          },
        },
        thought: nextThought,
        memoryGraph: payload.memoryGraph ?? prev.memoryGraph,
        researchNotes: payload.researchNotes ?? prev.researchNotes,
        openQuestions: payload.openQuestions ?? prev.openQuestions,
        recentThoughts: payload.recentThoughts ?? prev.recentThoughts,
        activeGoals: payload.activeGoals ?? prev.activeGoals,
        activeInvestigations: payload.activeInvestigations ?? prev.activeInvestigations,
        cognitiveActivity: payload.cognitiveActivity ?? prev.cognitiveActivity,
        memoryEvolutionHistory: payload.memoryEvolutionHistory ?? prev.memoryEvolutionHistory,
        operationalHistory: payload.operationalHistory ?? prev.operationalHistory,
        recentGraphPulse: payload.graphPulse ?? prev.recentGraphPulse,
        inventory: payload.inventory ?? prev.inventory,
      };
    });
  }, []);

  const runUnmountedCognitiveTurn = useCallback(
    async (
      runner: (engine: CocoCognitiveEngine) => Promise<CognitiveCycleResult | null>,
    ): Promise<CognitiveCycleResult | null> => {
      const mind = new PersistentCocoMind();
      const persistence = new CocoMindPersistence(mind, {
        repositoryFactory: () => createSupabaseCocoMindRepository(),
        startupTimeoutMs: 2500,
      });
      mind.setPersistence(persistence);
      try {
        await persistence.ready;
      } catch {
        /* fallback local */
      }
      const activeRepo = persistence.getRepository();
      if (!activeRepo && sessionRuntimeRef.current.mindState) {
        mind.restoreState(sessionRuntimeRef.current.mindState);
      }
      const activeMemoryRepo = activeRepo ?? repository;
      const engine = new CocoCognitiveEngine({
        mind,
        memoryRepository: activeMemoryRepo,
        intelligencePort: new GeminiIntelligenceAdapter(),
        notebookPort:
          activeRepo && 'record' in activeRepo
            ? (activeRepo as import('../personagem/mind/ports').CocoNotebookPort)
            : undefined,
      });
      if (sessionRuntimeRef.current.cognitiveState) {
        engine.restoreState(sessionRuntimeRef.current.cognitiveState);
      }
      try {
        const result = await runner(engine);
        const nextMindState = mind.getState();
        const nextCognitiveState = engine.exportState();
        if (!activeRepo) {
          saveSessionRuntime({
            mindState: nextMindState,
            cognitiveState: nextCognitiveState,
          });
        } else {
          await persistence.flushAll();
        }
        const isConversationCycle =
          result?.trigger === 'conversation' ||
          result?.processedEvents.some((ev) => ev.metadata?.isPlayerDialogue === true);
        setState((prev) => ({
          ...prev,
          memoryGraph: activeMemoryRepo.getState(),
          researchNotes: mind.getResearchNotes(),
          openQuestions: nextMindState.interests.openQuestions,
          recentThoughts: engine.getRecentThoughts(),
          activeGoals: nextMindState.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
          activeInvestigations: nextMindState.interests.investigations.filter(
            (inv) => inv.status === 'active' || inv.status === 'paused',
          ),
          cognitiveActivity: engine.getLiveActivity(),
          memoryEvolutionHistory: engine.getEvolutionHistory(),
          operationalHistory: engine.getOperationalHistory(),
          recentGraphPulse: result
            ? {
                atMs: Date.now(),
                recalledNodeIds: result.recalledNodeIds ?? [],
                createdNodeIds: result.recordedMemoryNodeIds,
                updatedNodeIds: result.updatedMemoryNodeIds ?? [],
                createdEdgeIds: result.createdEdgeIds ?? [],
              }
            : prev.recentGraphPulse,
          lastConversationReply:
            result?.conversationReply ??
            (isConversationCycle ? result?.thought?.text : undefined) ??
            prev.lastConversationReply,
          thought:
            !isConversationCycle && result?.thought?.text
              ? {
                  ...prev.thought,
                  id: `thought-conv-${Date.now()}`,
                  quote: result.thought.text,
                  updatedAgoLabel: 'agora mesmo',
                }
              : prev.thought,
        }));
        return result;
      } finally {
        persistence.dispose();
      }
    },
    [repository, saveSessionRuntime],
  );

  const runUnmountedBoardAction = useCallback(
    async <T,>(runner: (engine: CocoCognitiveEngine) => T): Promise<T> => {
      const mind = new PersistentCocoMind();
      const persistence = new CocoMindPersistence(mind, {
        repositoryFactory: () => createSupabaseCocoMindRepository(),
        startupTimeoutMs: 2500,
      });
      mind.setPersistence(persistence);
      try {
        await persistence.ready;
      } catch {
        /* fallback local */
      }
      const activeRepo = persistence.getRepository();
      if (!activeRepo && sessionRuntimeRef.current.mindState) {
        mind.restoreState(sessionRuntimeRef.current.mindState);
      }
      const activeMemoryRepo = activeRepo ?? repository;
      const engine = new CocoCognitiveEngine({
        mind,
        memoryRepository: activeMemoryRepo,
        intelligencePort: new GeminiIntelligenceAdapter(),
        notebookPort:
          activeRepo && 'record' in activeRepo
            ? (activeRepo as import('../personagem/mind/ports').CocoNotebookPort)
            : undefined,
      });
      if (sessionRuntimeRef.current.cognitiveState) {
        engine.restoreState(sessionRuntimeRef.current.cognitiveState);
      }
      try {
        const value = runner(engine);
        const nextMindState = mind.getState();
        const nextCognitiveState = engine.exportState();
        if (!activeRepo) {
          saveSessionRuntime({
            mindState: nextMindState,
            cognitiveState: nextCognitiveState,
          });
        } else {
          await persistence.flushAll();
        }
        setState((prev) => ({
          ...prev,
          memoryGraph: activeMemoryRepo.getState(),
          researchNotes: mind.getResearchNotes(),
          openQuestions: nextMindState.interests.openQuestions,
          activeGoals: nextMindState.goals.filter((g) => g.status === 'active' || g.status === 'pending'),
          activeInvestigations: nextMindState.interests.investigations.filter(
            (inv) => inv.status === 'active' || inv.status === 'paused',
          ),
          cognitiveActivity: engine.getLiveActivity(),
          memoryEvolutionHistory: engine.getEvolutionHistory(),
          operationalHistory: engine.getOperationalHistory(),
        }));
        return value;
      } finally {
        persistence.dispose();
      }
    },
    [repository, saveSessionRuntime],
  );

  const askCocoInNotebook = useCallback(
    async (input: {
      message: string;
      noteId?: string;
      topic?: string;
      contradiction?: boolean;
    }): Promise<CognitiveCycleResult | null> => {
      const trimmed = input.message.trim();
      if (!trimmed || notebookBusyRef.current) return null;
      notebookBusyRef.current = true;
      setState((prev) => ({ ...prev, notebookBusy: true }));
      try {
        const bridge = cognitiveBridgeRef.current;
        if (bridge) {
          const result = await bridge.discuss({ ...input, message: trimmed });
          setState((prev) => ({
            ...prev,
            lastConversationReply:
              result.conversationReply ?? result.thought?.text ?? prev.lastConversationReply,
          }));
          return result;
        }
        return await runUnmountedCognitiveTurn((engine) =>
          engine.discussWithPlayer({ ...input, message: trimmed }),
        );
      } finally {
        notebookBusyRef.current = false;
        setState((prev) => ({ ...prev, notebookBusy: false }));
      }
    },
    [runUnmountedCognitiveTurn],
  );

  const studyResearchNoteInNotebook = useCallback(
    async (noteId: string): Promise<CognitiveCycleResult | null> => {
      if (!noteId || notebookBusyRef.current) return null;
      notebookBusyRef.current = true;
      setState((prev) => ({ ...prev, notebookBusy: true }));
      try {
        const bridge = cognitiveBridgeRef.current;
        if (bridge) {
          const result = await bridge.studyNote(noteId);
          setState((prev) => ({
            ...prev,
            lastConversationReply:
              result?.conversationReply ?? result?.thought?.text ?? prev.lastConversationReply,
          }));
          return result;
        }
        return await runUnmountedCognitiveTurn((engine) =>
          engine.studyResearchNote(noteId),
        );
      } finally {
        notebookBusyRef.current = false;
        setState((prev) => ({ ...prev, notebookBusy: false }));
      }
    },
    [runUnmountedCognitiveTurn],
  );

  const openDiscoveryBoard = useCallback((noteId?: string | null) => {
    cognitiveBridgeRef.current?.consultBoard('Jogador abriu o Quadro de Descobertas no bosque.');
    setState((prev) => ({
      ...prev,
      discoveryBoardOpen: true,
      discoveryBoardSelectedNoteId:
        noteId !== undefined ? noteId : prev.discoveryBoardSelectedNoteId,
    }));
  }, []);

  const closeDiscoveryBoard = useCallback(() => {
    setState((prev) => ({
      ...prev,
      discoveryBoardOpen: false,
    }));
  }, []);

  const recordBoardIdea = useCallback(
    async (input: {
      question: string;
      context?: string;
      topic?: string;
      suggestedBy?: 'player' | 'coco';
    }) => {
      const bridge = cognitiveBridgeRef.current;
      if (bridge) {
        return bridge.recordBoardIdea(input);
      }
      return runUnmountedBoardAction((engine) => engine.recordBoardIdea(input));
    },
    [runUnmountedBoardAction],
  );

  const recordBoardHypothesis = useCallback(
    async (input: {
      noteId?: string;
      topic?: string;
      text: string;
      origin?: import('../personagem/mind/types').CocoHypothesisOrigin;
    }) => {
      const bridge = cognitiveBridgeRef.current;
      if (bridge) {
        return bridge.recordBoardHypothesis(input);
      }
      return runUnmountedBoardAction((engine) => engine.recordBoardHypothesis(input));
    },
    [runUnmountedBoardAction],
  );

  const recordBoardEvidence = useCallback(
    async (input: {
      noteId: string;
      text: string;
      source: import('../personagem/mind/types').CocoEvidenceSource;
      kind?: 'observation' | 'evidence';
      hypothesisId?: string;
      contradicts?: boolean;
    }) => {
      const bridge = cognitiveBridgeRef.current;
      if (bridge) {
        return bridge.recordBoardEvidence(input);
      }
      return runUnmountedBoardAction((engine) => engine.recordBoardEvidence(input));
    },
    [runUnmountedBoardAction],
  );

  const triggerCapturePreview = useCallback(() => {
    const dataUrl = captureWorldSnapshot();
    setState((prev) => ({
      ...prev,
      lastCaptureDataUrl: dataUrl,
      lastCaptureLabel: dataUrl
        ? `Momento 3D capturado (${prev.world.clockTime})`
        : `Captura indisponível no momento (${prev.world.clockTime})`,
    }));
  }, []);

  const clearCapturePreview = useCallback(() => {
    setState((prev) => ({
      ...prev,
      lastCaptureLabel: null,
      lastCaptureDataUrl: null,
    }));
  }, []);

  const selectedPoi = useMemo(
    () =>
      state.world.pointsOfInterest.find(
        (poi) => poi.id === state.selectedPoiId,
      ) ?? null,
    [state.world.pointsOfInterest, state.selectedPoiId],
  );

  const value = useMemo<SimulationContextValue>(
    () => ({
      state,
      selectedPoi,
      localGraphRepository: repository,
      registerThoughtEncouragedHandler,
      registerCognitiveBridge,
      getSessionRuntime,
      saveSessionRuntime,
      togglePaused,
      cycleSpeed,
      toggleAudio,
      toggleCircadianPhase,
      setCameraMode,
      setCameraZoom,
      cycleCameraFilter,
      selectPoi,
      selectInventoryItem,
      encourageThought,
      appendChatTurn,
      askCocoInNotebook,
      studyResearchNoteInNotebook,
      openDiscoveryBoard,
      closeDiscoveryBoard,
      recordBoardIdea,
      recordBoardHypothesis,
      recordBoardEvidence,
      syncAutonomyState,
      triggerCapturePreview,
      clearCapturePreview,
    }),
    [
      state,
      selectedPoi,
      repository,
      registerThoughtEncouragedHandler,
      registerCognitiveBridge,
      getSessionRuntime,
      saveSessionRuntime,
      togglePaused,
      cycleSpeed,
      toggleAudio,
      toggleCircadianPhase,
      setCameraMode,
      setCameraZoom,
      cycleCameraFilter,
      selectPoi,
      selectInventoryItem,
      encourageThought,
      appendChatTurn,
      askCocoInNotebook,
      studyResearchNoteInNotebook,
      openDiscoveryBoard,
      closeDiscoveryBoard,
      recordBoardIdea,
      recordBoardHypothesis,
      recordBoardEvidence,
      syncAutonomyState,
      triggerCapturePreview,
      clearCapturePreview,
    ],
  );

  return (
    <SimulationContext.Provider value={value}>
      {children}
    </SimulationContext.Provider>
  );
}

export function useSimulation(): SimulationContextValue {
  const ctx = useContext(SimulationContext);
  if (!ctx) {
    throw new Error('useSimulation deve ser usado dentro de SimulationProvider');
  }
  return ctx;
}
