import type {
  CameraFilterPreset,
  CameraMode,
  CameraZoom,
  CircadianPhase,
  PointOfInterest,
  WorldBiomeState,
} from '../mundo/types';
import type {
  ExplorerProfile,
  InventoryItem,
  ThoughtBubbleState,
} from '../personagem/types';
import type { MemoryGraphState } from '../memoria/types';
import type {
  CocoBehaviorState,
  CocoVitalsSnapshot,
} from '../personagem/autonomy/types';

export type SimulationSpeed = 1 | 2;

export interface SimulationState {
  isPaused: boolean;
  speed: SimulationSpeed;
  audioEnabled: boolean;
  circadianPhase: CircadianPhase;
  cameraMode: CameraMode;
  cameraZoom: CameraZoom;
  cameraFilter: CameraFilterPreset;
  selectedPoiId: string | null;
  selectedInventoryItemId: string | null;
  lastCaptureLabel: string | null;
  lastCaptureDataUrl: string | null;
  thoughtEncouraged: boolean;
  world: WorldBiomeState;
  explorer: ExplorerProfile;
  thought: ThoughtBubbleState;
  inventory: InventoryItem[];
  memoryGraph: MemoryGraphState;
}

export interface AutonomySyncPayload {
  behaviorState: CocoBehaviorState;
  behaviorLabel: string;
  currentActionText: string;
  zoneLabel: string;
  vitals: CocoVitalsSnapshot;
  thoughtQuote?: string | null;
}

export interface SimulationContextValue {
  state: SimulationState;
  selectedPoi: PointOfInterest | null;
  togglePaused: () => void;
  cycleSpeed: () => void;
  toggleAudio: () => void;
  toggleCircadianPhase: () => void;
  setCameraMode: (mode: CameraMode) => void;
  setCameraZoom: (zoom: CameraZoom) => void;
  cycleCameraFilter: () => void;
  selectPoi: (poiId: string | null) => void;
  selectInventoryItem: (itemId: string | null) => void;
  encourageThought: () => void;
  syncAutonomyState: (payload: AutonomySyncPayload) => void;
  triggerCapturePreview: () => void;
  clearCapturePreview: () => void;
}
