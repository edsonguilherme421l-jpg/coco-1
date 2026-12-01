import {
  createContext,
  useCallback,
  useContext,
  useMemo,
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
import { captureWorldSnapshot } from '../servicos/worldRuntimeBridge';
import type {
  AutonomySyncPayload,
  SimulationContextValue,
  SimulationState,
} from './types';

const SimulationContext = createContext<SimulationContextValue | null>(null);

const FILTER_ORDER: CameraFilterPreset[] = [
  'natural',
  'warm-sunlight',
  'firefly-glow',
];

export function SimulationProvider({ children }: { children: ReactNode }) {
  const repository = useMemo(() => new InMemoryGraphRepository(), []);

  const [state, setState] = useState<SimulationState>(() => ({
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
  }));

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
    setState((prev) => {
      if (prev.thoughtEncouraged) {
        return prev;
      }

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
      };
    });
  }, []);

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
      syncAutonomyState,
      triggerCapturePreview,
      clearCapturePreview,
    }),
    [
      state,
      selectedPoi,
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
