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
import type {
  CocoGoal,
  CocoInvestigation,
  CocoResearchNote,
} from '../personagem/mind/types';
import type {
  CognitiveCycleResult,
  CognitiveLiveActivity,
  CognitiveThought,
  MemoryEvolutionEvent,
  OperationalActivityEntry,
} from '../personagem/cognitive/index';

export type SimulationSpeed = 1 | 2;

export interface GraphPulseWindow {
  atMs: number;
  recalledNodeIds: string[];
  createdNodeIds: string[];
  updatedNodeIds: string[];
  createdEdgeIds: string[];
}

export interface ChatTurnBubble {
  id: string;
  sender: 'player' | 'coco';
  text: string;
  atLabel: string;
  noteId?: string;
  knowledgeBasis?: 'confirmed_memory' | 'hypothesis' | 'unknown' | 'mixed';
}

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
  researchNotes: CocoResearchNote[];
  recentThoughts: CognitiveThought[];
  activeGoals: CocoGoal[];
  activeInvestigations: CocoInvestigation[];
  cognitiveActivity: CognitiveLiveActivity;
  memoryEvolutionHistory: MemoryEvolutionEvent[];
  operationalHistory: OperationalActivityEntry[];
  recentGraphPulse: GraphPulseWindow;
  notebookBusy: boolean;
  lastConversationReply: string | null;
  chatHistory: ChatTurnBubble[];
}

export interface AutonomySyncPayload {
  behaviorState: CocoBehaviorState;
  behaviorLabel: string;
  currentActionText: string;
  zoneLabel: string;
  vitals: CocoVitalsSnapshot;
  thoughtQuote?: string | null;
  memoryGraph?: MemoryGraphState;
  researchNotes?: CocoResearchNote[];
  recentThoughts?: CognitiveThought[];
  activeGoals?: CocoGoal[];
  activeInvestigations?: CocoInvestigation[];
  cognitiveActivity?: CognitiveLiveActivity;
  memoryEvolutionHistory?: MemoryEvolutionEvent[];
  operationalHistory?: OperationalActivityEntry[];
  graphPulse?: GraphPulseWindow;
}

export interface SessionCognitiveRuntimeCache {
  mindState?: import('../personagem/mind/types').CocoMindState;
  cognitiveState?: import('../personagem/cognitive/types').CognitiveEngineSnapshot;
}

export interface CognitiveNotebookBridge {
  discuss: (input: {
    message: string;
    noteId?: string;
    topic?: string;
    contradiction?: boolean;
  }) => Promise<CognitiveCycleResult>;
  studyNote: (noteId: string) => Promise<CognitiveCycleResult | null>;
}

export interface SimulationContextValue {
  state: SimulationState;
  selectedPoi: PointOfInterest | null;
  localGraphRepository: import('../memoria/memoryRepository').InMemoryGraphRepository;
  registerThoughtEncouragedHandler: (handler: ((thoughtQuote: string) => void) | null) => void;
  registerCognitiveBridge: (bridge: CognitiveNotebookBridge | null) => void;
  getSessionRuntime: () => SessionCognitiveRuntimeCache;
  saveSessionRuntime: (cache: SessionCognitiveRuntimeCache) => void;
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
  appendChatTurn: (turn: ChatTurnBubble) => void;
  askCocoInNotebook: (input: {
    message: string;
    noteId?: string;
    topic?: string;
    contradiction?: boolean;
  }) => Promise<CognitiveCycleResult | null>;
  studyResearchNoteInNotebook: (noteId: string) => Promise<CognitiveCycleResult | null>;
  syncAutonomyState: (payload: AutonomySyncPayload) => void;
  triggerCapturePreview: () => void;
  clearCapturePreview: () => void;
}
