export { CocoCognitiveEngine, type CocoCognitiveEngineOptions } from './CocoCognitiveEngine';
export { LocalRuleBasedIntelligence, type CocoCentralIntelligencePort } from './ports';
export {
  GeminiIntelligenceAdapter,
  type GeminiAdapterStatus,
  type GeminiIntelligenceAdapterOptions,
} from './geminiIntelligenceAdapter';
export {
  OpenRouterIntelligenceAdapter,
  type OpenRouterAdapterStatus,
  type OpenRouterIntelligenceAdapterOptions,
} from './openrouterIntelligenceAdapter';
export {
  compactReasoningRequestForAI,
  sanitizeCentralReasoningResponse,
  sanitizeTargetId,
  type CompactedReasoningPayload,
} from './geminiPayload';
export {
  extractConversationTopicFromMessage,
  extractQueryTokens,
  expandSemanticQueryTokens,
  hasExplicitResearchIntent,
  isMessageRelevantToNote,
  isQuestionMessage,
  normalizeCognitiveText,
  scoreTextMatch,
  stemPortugueseWord,
} from './conversationHelpers';
export {
  WORLD_SEMANTIC_HINTS,
  evaluateGoal,
  hasCompletedInvestigationForTopic,
  inferTargetIdFromText,
  pickComplementaryTargetId,
  pickMemoryRelatedRevisit,
  selectBestGoalEvaluation,
  type GoalEvaluation,
  type GoalSelectionInput,
  type SemanticTargetHint,
} from './goalPlanner';
export {
  COGNITIVE_ACTIVITY_LABELS,
  COGNITIVE_CYCLE_PHASES,
  type CentralReasoningRequest,
  type CentralReasoningResponse,
  type CognitiveActivityKind,
  type CognitiveAssociatedPair,
  type CognitiveAutonomyBridge,
  type CognitiveAutonomyGuidance,
  type CognitiveCycleKind,
  type CognitiveCycleResult,
  type CognitiveEngineSnapshot,
  type CognitiveEventInput,
  type CognitiveEventKind,
  type CognitiveIntention,
  type CognitiveIntentionType,
  type CognitiveLiveActivity,
  type CognitiveMemoryContext,
  type CognitivePhase,
  type CognitiveThought,
  type CognitiveTriggerSource,
  type CognitiveWorldContext,
  type MemoryEvolutionEvent,
  type MemoryEvolutionEventKind,
  type PendingCognitiveTrigger,
} from './types';
export {
  classifyMemoryNodeNoise,
  evaluateMemoryNodeWorthiness,
  extractGateKeywords,
  findEquivalentExistingNode,
  isRoutineOperationalExperience,
  matchRoutineMemoryPattern,
  normalizeGateText,
  type MemoryContentTier,
  type MemoryImportanceCriteria,
  type MemoryNoiseAuditReport,
  type MemoryWorthinessCandidate,
  type MemoryWorthinessContext,
  type MemoryWorthinessDecision,
  type NodeNoiseClassification,
  type OperationalActivityCategory,
  type OperationalActivityEntry,
} from './memoryImportanceGate';
export {
  buildDiscoveryBoardDigest,
  evaluateDiscoveryBoardNeed,
  type DiscoveryBoardNeedDecision,
  type DiscoveryBoardTrackerState,
  type DiscoveryBoardVisitReason,
} from './boardNeedEvaluator';

