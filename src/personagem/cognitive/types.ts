import type { CocoAutonomyEvent, CocoBehaviorState } from '../autonomy/types';
import type {
  CocoCuriosity,
  CocoEmotionalState,
  CocoExperience,
  CocoExperienceType,
  CocoGoal,
  CocoInterest,
  CocoInvestigation,
  CocoMindState,
  CocoOpenQuestion,
  CocoResearchNote,
  CocoResearchNoteStatus,
} from '../mind/types';
import type { OperationalActivityEntry } from './memoryImportanceGate';
import type { DiscoveryBoardTrackerState } from './boardNeedEvaluator';
import type { MemoryEdge, MemoryEdgeRelation, MemoryNode } from '../../memoria/types';

export type CognitivePhase =
  | 'perceive'
  | 'remember'
  | 'think'
  | 'desire'
  | 'plan'
  | 'act'
  | 'learn';

export type CognitiveActivityKind =
  | 'idle'
  | 'thinking'
  | 'recalling'
  | 'associating'
  | 'hypothesizing'
  | 'investigating'
  | 'learning';

export const COGNITIVE_ACTIVITY_LABELS: Record<CognitiveActivityKind, string> = {
  idle: 'Em observação',
  thinking: 'Pensando',
  recalling: 'Recordando',
  associating: 'Associando ideias',
  hypothesizing: 'Formulando hipótese',
  investigating: 'Investigando',
  learning: 'Aprendendo',
};

export interface CognitiveAssociatedPair {
  sourceId: string;
  targetId: string;
  sourceTitle: string;
  targetTitle: string;
  relation: MemoryEdgeRelation;
}

export interface CognitiveLiveActivity {
  kind: CognitiveActivityKind;
  label: string;
  summary: string;
  cycleNumber: number;
  recalledNodeIds: string[];
  recalledNodeTitles: string[];
  associatedPairs: CognitiveAssociatedPair[];
  activeNoteId?: string;
  activeInvestigationId?: string;
  at: string;
}

export type MemoryEvolutionEventKind =
  | 'node_created'
  | 'node_updated'
  | 'edge_created'
  | 'question_to_research'
  | 'investigation_evolved';

export interface MemoryEvolutionEvent {
  id: string;
  at: string;
  cycleNumber: number;
  kind: MemoryEvolutionEventKind;
  title: string;
  summary: string;
  nodeId?: string;
  edgeId?: string;
  relatedNodeIds?: string[];
  investigationId?: string;
  researchNoteId?: string;
  researchStatus?: CocoResearchNoteStatus;
}

export const COGNITIVE_CYCLE_PHASES: readonly CognitivePhase[] = [
  'perceive',
  'remember',
  'think',
  'desire',
  'plan',
  'act',
  'learn',
] as const;

export type CognitiveCycleKind = 'light' | 'deep' | 'reactive';

export type CognitiveTriggerSource =
  | 'scheduler_light'
  | 'scheduler_deep'
  | 'world_event'
  | 'autonomy_event'
  | 'discovery'
  | 'conversation'
  | 'experiment'
  | 'manual'
  | 'resumption';

export type CognitiveEventKind =
  | 'world_event'
  | 'autonomy_milestone'
  | 'discovery'
  | 'obstacle'
  | 'conversation'
  | 'experiment'
  | 'observation'
  | 'player_idle';

export interface CognitiveEventInput {
  kind: CognitiveEventKind;
  title: string;
  description: string;
  topic?: string;
  zoneLabel?: string;
  targetId?: string | null;
  targetLabel?: string | null;
  /** Importância 0..100 (padrão varia conforme tipo). */
  importance?: number;
  /** Emoções sugeridas para ajuste leve na percepção. */
  emotionalHint?: Partial<CocoEmotionalState>;
  /** Se true, antecipa um ciclo cognitivo reativo respeitando cooldown e single-flight. */
  urgent?: boolean;
  /** Metadados opcionais (ex.: falas de conversa, resultado de experimento). */
  metadata?: Record<string, string | number | boolean>;
  occurredAt?: string;
}

export interface PendingCognitiveTrigger {
  id: string;
  signature: string;
  source: CognitiveTriggerSource;
  event: CognitiveEventInput;
  urgent: boolean;
  enqueuedAtMs: number;
}

export interface CognitiveWorldContext {
  behaviorState?: CocoBehaviorState | string;
  zoneLabel?: string;
  currentTargetId?: string | null;
  currentTargetLabel?: string | null;
  playerSilentSeconds?: number;
  curiosityPercent?: number;
  attentionPercent?: number;
}

export type CognitiveIntentionType =
  | 'investigate_target'
  | 'explore_novelty'
  | 'observe_focus'
  | 'revisit_interest'
  | 'seek_connection';

export interface CognitiveIntention {
  id: string;
  type: CognitiveIntentionType;
  summary: string;
  reason: string;
  /** Prioridade 0..100. */
  priority: number;
  targetId?: string | null;
  topicHint?: string;
  zoneHint?: string;
  goalId?: string;
  investigationId?: string;
  createdAt: string;
  expiresAfterCycles: number;
  cyclesElapsed: number;
  /** Permite revisitar o mesmo targetId após intervalo ou novo passo investigativo. */
  allowRevisit?: boolean;
}

export interface CognitiveAutonomyGuidance {
  intentionId: string;
  type: CognitiveIntentionType;
  summary: string;
  reason?: string;
  priority: number;
  preferredTargetId: string | null;
  topicHint?: string;
  zoneHint?: string;
  goalId?: string;
  investigationId?: string;
  preferInterestVisit: boolean;
  preferExploreUnknown: boolean;
  preferObserve: boolean;
  allowRevisit?: boolean;
}

export interface CognitiveThought {
  id: string;
  signature: string;
  cycleNumber: number;
  cycleKind: CognitiveCycleKind;
  trigger: CognitiveTriggerSource;
  text: string;
  hypothesis?: string;
  questionRaised?: string;
  relatedTopic?: string;
  relatedGoalId?: string;
  relatedInvestigationId?: string;
  createdAt: string;
}

export interface CognitiveMemoryContext {
  relatedNodes: MemoryNode[];
  neighborNodes: MemoryNode[];
  relatedEdges: MemoryEdge[];
  recentExperiences: CocoExperience[];
  activeInvestigations: CocoInvestigation[];
  pausedInvestigations: CocoInvestigation[];
  openQuestions: CocoOpenQuestion[];
  activeGoals: CocoGoal[];
  curiosities: CocoCuriosity[];
  currentInterests: CocoInterest[];
  pastInterests: CocoInterest[];
  researchNotes?: CocoResearchNote[];
}

export interface CognitiveCycleResult {
  cycleNumber: number;
  kind: CognitiveCycleKind;
  trigger: CognitiveTriggerSource;
  phasesExecuted: readonly CognitivePhase[];
  processedEvents: CognitiveEventInput[];
  thought: CognitiveThought | null;
  intention: CognitiveIntention | null;
  createdGoalIds: string[];
  updatedGoalIds: string[];
  startedInvestigationIds: string[];
  progressedInvestigationIds: string[];
  completedInvestigationIds: string[];
  raisedQuestionIds: string[];
  answeredQuestionIds: string[];
  learnedNotes: string[];
  recordedMemoryNodeIds: string[];
  updatedMemoryNodeIds?: string[];
  createdEdgeIds?: string[];
  recalledNodeIds?: string[];
  evolutionEvents?: MemoryEvolutionEvent[];
  createdResearchNoteIds?: string[];
  updatedResearchNoteIds?: string[];
  concludedResearchNoteIds?: string[];
  reopenedResearchNoteIds?: string[];
  conversationReply?: string;
  conversationKnowledgeBasis?: 'confirmed_memory' | 'hypothesis' | 'unknown' | 'mixed';
  skippedReason?: 'paused' | 'already_running' | 'cooldown_or_duplicate';
}

export interface CognitiveEngineSnapshot {
  schemaVersion: 1;
  cycleCount: number;
  paused: boolean;
  isCycleRunning: boolean;
  lightAccumulatorSec: number;
  deepAccumulatorSec: number;
  lastCycleAtMs: number;
  lastReactiveAtMs: number;
  activeIntention: CognitiveIntention | null;
  recentThoughts: CognitiveThought[];
  pendingTriggers: PendingCognitiveTrigger[];
  recentThoughtSignatures: Record<string, number>;
  lastWorldContext: CognitiveWorldContext;
  currentFocusGoalId?: string | null;
  focusCommitmentCycles?: number;
  blockedGoalCounts?: Record<string, number>;
  blockedTargetCounts?: Record<string, number>;
  evolutionHistory?: MemoryEvolutionEvent[];
  operationalHistory?: OperationalActivityEntry[];
  boardTracker?: DiscoveryBoardTrackerState;
  lightThoughtSequence?: number;
}

export interface CognitiveAutonomyBridge {
  perceiveAutonomyEvent(event: CocoAutonomyEvent): void;
  getAutonomyGuidance(): CognitiveAutonomyGuidance | null;
  perceiveBlockedTarget?(targetId: string | null, zoneLabel?: string): void;
}

export interface CentralReasoningRequest {
  cycleNumber: number;
  cycleKind: CognitiveCycleKind;
  trigger: CognitiveTriggerSource;
  mindState: CocoMindState;
  memoryContext: CognitiveMemoryContext;
  pendingEvents: PendingCognitiveTrigger[];
  worldContext: CognitiveWorldContext;
  activeIntention: CognitiveIntention | null;
  recentThoughtSignatures: Record<string, number>;
  recentThoughtTexts: string[];
  currentFocusGoalId?: string | null;
  focusCommitmentCycles?: number;
  blockedGoalCounts?: Record<string, number>;
  blockedTargetCounts?: Record<string, number>;
  boardTracker?: DiscoveryBoardTrackerState;
  lightThoughtSequence?: number;
}

export interface CentralReasoningResponse {
  replyText?: string;
  conversationKnowledgeBasis?: 'confirmed_memory' | 'hypothesis' | 'unknown' | 'mixed';
  thoughtText?: string;
  thoughtSignature?: string;
  hypothesis?: string;
  newCuriosity?: {
    topic: string;
    context: string;
    importance: number;
  };
  newQuestion?: {
    question: string;
    context: string;
    importance: number;
    relatedTopic?: string;
  };
  answeredQuestion?: {
    questionId: string;
    answer: string;
  };
  investigationAction?: {
    mode: 'start' | 'advance' | 'complete' | 'pause';
    investigationId?: string;
    topic: string;
    question?: string;
    hypothesis?: string;
    finding?: string;
    progressDelta?: number;
  };
  goalAction?: {
    mode: 'create' | 'advance' | 'complete' | 'abandon' | 'defer';
    goalId?: string;
    description?: string;
    reason?: string;
    priority?: number;
    progressDelta?: number;
    relatedTopic?: string;
  };
  intention?: {
    type: CognitiveIntentionType;
    summary: string;
    reason: string;
    priority: number;
    targetId?: string | null;
    topicHint?: string;
    zoneHint?: string;
    investigationId?: string;
    expiresAfterCycles?: number;
    allowRevisit?: boolean;
  };
  learningExperience?: {
    type: CocoExperienceType;
    description: string;
    importance: number;
    intensity: number;
    location?: string;
    involvedObject?: string;
    involvedCharacter?: string;
    topic?: string;
  };
  memoryInsight?: {
    title: string;
    summary: string;
    nodeType: 'thought' | 'hypothesis' | 'discovery' | 'knowledge' | 'question' | 'investigation';
    tags: string[];
    linkToNodeIds?: string[];
  };
  researchNoteAction?: {
    mode: 'create' | 'study' | 'add_evidence' | 'plan_experiment' | 'conclude' | 'reopen';
    noteId?: string;
    title?: string;
    mainQuestion?: string;
    curiosityReason?: string;
    topic?: string;
    observation?: string;
    knownFact?: string;
    openGap?: string;
    resolveGap?: string;
    hypothesis?: string;
    evidence?: string;
    conclusion?: string;
    nextStatus?: CocoResearchNoteStatus;
    targetId?: string | null;
  };
}
