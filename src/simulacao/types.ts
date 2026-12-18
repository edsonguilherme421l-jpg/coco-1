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
  CocoBoardEvidence,
  CocoBoardHypothesis,
  CocoEvidenceSource,
  CocoGoal,
  CocoHypothesisOrigin,
  CocoInvestigation,
  CocoOpenQuestion,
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
  openQuestions: CocoOpenQuestion[];
  recentThoughts: CognitiveThought[];
  activeGoals: CocoGoal[];
  activeInvestigations: CocoInvestigation[];
  cognitiveActivity: CognitiveLiveActivity;
  memoryEvolutionHistory: MemoryEvolutionEvent[];
  operationalHistory: OperationalActivityEntry[];
  recentGraphPulse: GraphPulseWindow;
  notebookBusy: boolean;
  discoveryBoardOpen: boolean;
  discoveryBoardSelectedNoteId: string | null;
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
  openQuestions?: CocoOpenQuestion[];
  recentThoughts?: CognitiveThought[];
  activeGoals?: CocoGoal[];
  activeInvestigations?: CocoInvestigation[];
  cognitiveActivity?: CognitiveLiveActivity;
  memoryEvolutionHistory?: MemoryEvolutionEvent[];
  operationalHistory?: OperationalActivityEntry[];
  graphPulse?: GraphPulseWindow;
  /** Sacola atualizada (Fase 2B: itens escondidos coletados). */
  inventory?: InventoryItem[];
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
  consultBoard: (reason?: string) => void;
  recordBoardIdea: (input: {
    question: string;
    context?: string;
    topic?: string;
    suggestedBy?: 'player' | 'coco';
  }) => { question: CocoOpenQuestion; note: CocoResearchNote; nodeId?: string } | null;
  recordBoardHypothesis: (input: {
    noteId?: string;
    topic?: string;
    text: string;
    origin?: CocoHypothesisOrigin;
  }) => { note: CocoResearchNote; hypothesis: CocoBoardHypothesis; nodeId?: string } | null;
  recordBoardEvidence: (input: {
    noteId: string;
    text: string;
    source: CocoEvidenceSource;
    kind?: 'observation' | 'evidence';
    hypothesisId?: string;
    contradicts?: boolean;
  }) => {
    note: CocoResearchNote;
    evidence: CocoBoardEvidence;
    reopened: boolean;
    nodeId?: string;
  } | null;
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
  openDiscoveryBoard: (noteId?: string | null) => void;
  closeDiscoveryBoard: () => void;
  recordBoardIdea: (input: {
    question: string;
    context?: string;
    topic?: string;
    suggestedBy?: 'player' | 'coco';
  }) => Promise<{ question: CocoOpenQuestion; note: CocoResearchNote; nodeId?: string } | null>;
  recordBoardHypothesis: (input: {
    noteId?: string;
    topic?: string;
    text: string;
    origin?: CocoHypothesisOrigin;
  }) => Promise<{ note: CocoResearchNote; hypothesis: CocoBoardHypothesis; nodeId?: string } | null>;
  recordBoardEvidence: (input: {
    noteId: string;
    text: string;
    source: CocoEvidenceSource;
    kind?: 'observation' | 'evidence';
    hypothesisId?: string;
    contradicts?: boolean;
  }) => Promise<{
    note: CocoResearchNote;
    evidence: CocoBoardEvidence;
    reopened: boolean;
    nodeId?: string;
  } | null>;
  syncAutonomyState: (payload: AutonomySyncPayload) => void;
  triggerCapturePreview: () => void;
  clearCapturePreview: () => void;
}
