import type { MemoryGraphRepository } from '../../memoria/memoryRepository';
import type { DiaryEntry, MemoryEdge, MemoryEdgeRelation, MemoryNode } from '../../memoria/types';
import type { CocoAutonomyEvent } from '../autonomy/types';
import type { CocoMind } from '../mind/CocoMind';
import type { CocoNotebookPort } from '../mind/ports';
import type {
  CocoBoardEvidence,
  CocoBoardHypothesis,
  CocoEvidenceSource,
  CocoGoal,
  CocoHypothesisOrigin,
  CocoOpenQuestion,
  CocoResearchNote,
} from '../mind/types';
import {
  hasCompletedInvestigationForTopic,
  inferTargetIdFromText,
  selectBestGoalEvaluation,
} from './goalPlanner';
import { sanitizeCentralReasoningResponse } from './geminiPayload';
import {
  extractConversationTopicFromMessage,
  extractQueryTokens,
  expandSemanticQueryTokens,
  isMessageRelevantToNote,
  isQuestionMessage,
  scoreTextMatch,
} from './conversationHelpers';
import { LocalRuleBasedIntelligence, type CocoCentralIntelligencePort } from './ports';
import { pickLightThought, type LightThoughtContext } from './lightThoughts';
import {
  evaluateMemoryNodeWorthiness,
  type OperationalActivityCategory,
  type OperationalActivityEntry,
} from './memoryImportanceGate';
import {
  buildDiscoveryBoardDigest,
  evaluateDiscoveryBoardNeed,
  type DiscoveryBoardTrackerState,
} from './boardNeedEvaluator';
import {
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
  type CognitiveIntention,
  type CognitiveLiveActivity,
  type CognitiveMemoryContext,
  type CognitiveThought,
  type CognitiveTriggerSource,
  type CognitiveWorldContext,
  type MemoryEvolutionEvent,
  type MemoryEvolutionEventKind,
  type PendingCognitiveTrigger,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function jsonClone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

const MEMORY_STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'com',
  'um', 'uma', 'uns', 'umas', 'e', 'ou', 'mas', 'que', 'se', 'o', 'a', 'os', 'as',
  'ao', 'aos', 'à', 'às', 'é', 'foi', 'ser', 'estar', 'ter', 'haver', 'fazer', 'dizer',
  'ver', 'dar', 'saber', 'querer', 'poder', 'ficar', 'vir', 'observou', 'notou', 'viu',
  'coco', 'perto', 'aqui', 'ali', 'lá', 'está', 'era', 'seria', 'sobre', 'entre', 'como',
  'quando', 'onde', 'qual', 'quais', 'quem', 'este', 'esta', 'estes', 'estas', 'esse',
  'essa', 'esses', 'essas', 'aquele', 'aquela', 'aqueles', 'aquelas', 'seu', 'sua',
  'seus', 'suas', 'meu', 'minha', 'teu', 'tua', 'nosso', 'nossa', 'dele', 'dela',
  'descoberta', 'observacao', 'hipotese', 'duvida', 'investigacao', 'conhecimento',
  'curiosidade', 'experiencia', 'relacionei', 'lembranca', 'bosque', 'pista', 'pistas',
  'registro', 'nota', 'assunto', 'isso', 'ainda', 'mesmo', 'mais', 'menos'
]);

function getSignificantKeywords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !MEMORY_STOP_WORDS.has(w));
  return new Set(words);
}

function findMatchingDuplicateNode(
  nodes: MemoryNode[],
  candidate: { id?: string; type: string; title: string; summary?: string; tags?: string[] },
): MemoryNode | undefined {
  if (candidate.id) {
    const byId = nodes.find((n) => n.id === candidate.id);
    if (byId) return byId;
  }

  const candidateTitleNorm = candidate.title.trim().toLowerCase();
  const exactTitleMatch = nodes.find(
    (n) => n.type === candidate.type && n.title.trim().toLowerCase() === candidateTitleNorm,
  );
  if (exactTitleMatch) return exactTitleMatch;

  const candidateTitleKeywords = getSignificantKeywords(candidate.title);
  if (candidateTitleKeywords.size === 0) return undefined;

  for (const n of nodes) {
    if (n.type !== candidate.type) continue;
    const nTitleKeywords = getSignificantKeywords(n.title);
    if (nTitleKeywords.size === 0) continue;

    let sharedCount = 0;
    for (const kw of candidateTitleKeywords) {
      if (nTitleKeywords.has(kw)) sharedCount++;
    }

    const unionSize = new Set([...candidateTitleKeywords, ...nTitleKeywords]).size;
    const jaccard = unionSize > 0 ? sharedCount / unionSize : 0;

    // Uma única palavra compartilhada nunca funde memórias; exige múltiplos termos significativos no título e alta similaridade
    if (sharedCount >= 2 && jaccard >= 0.5) {
      return n;
    }
  }

  return undefined;
}

export interface CocoCognitiveEngineOptions {
  mind: CocoMind;
  memoryRepository?: MemoryGraphRepository | null;
  intelligencePort?: CocoCentralIntelligencePort;
  notebookPort?: CocoNotebookPort;
  /** Intervalo (s) para pensamentos leves em atividade contínua. Padrão: 7.5s. */
  lightCycleIntervalSec?: number;
  /** Intervalo (s) para reflexões profundas. Padrão: 24s. */
  deepCycleIntervalSec?: number;
  /** Intervalo mínimo (s) entre ciclos reativos antecipados por eventos. Padrão: 1.5s. */
  minReactiveCooldownSec?: number;
  /** Janela em número de ciclos na qual assinaturas idênticas são evitadas. Padrão: 4. */
  thoughtDedupeWindowCycles?: number;
  /** Limite máximo de gatilhos pendentes na fila (evita fila infinita). Padrão: 8. */
  maxPendingTriggers?: number;
  /** Limite máximo de pensamentos mantidos em histórico recente. Padrão: 20. */
  maxRecentThoughts?: number;
  /** Limite máximo de objetivos ativos/pendentes antes de consolidar. Padrão: 4. */
  maxActiveGoals?: number;
  /** Registra insights cognitivos relevantes no grafo de memória quando disponível. Padrão: true. */
  persistNodesToGraph?: boolean;
  explorerId?: string;
  now?: () => number;
  isoNow?: () => string;
  onThoughtGenerated?: (thought: CognitiveThought, result: CognitiveCycleResult) => void;
  onIntentionChanged?: (intention: CognitiveIntention | null) => void;
  onCycleCompleted?: (result: CognitiveCycleResult) => void;
  onActivityChanged?: (activity: CognitiveLiveActivity) => void;
}

export class CocoCognitiveEngine implements CognitiveAutonomyBridge {
  private readonly mind: CocoMind;
  private memoryRepository: MemoryGraphRepository | null;
  private intelligencePort: CocoCentralIntelligencePort;
  private readonly notebookPort?: CocoNotebookPort;

  private readonly lightCycleIntervalSec: number;
  private readonly deepCycleIntervalSec: number;
  private readonly minReactiveCooldownSec: number;
  private readonly thoughtDedupeWindowCycles: number;
  private readonly maxPendingTriggers: number;
  private readonly maxRecentThoughts: number;
  private readonly maxActiveGoals: number;
  private readonly persistNodesToGraph: boolean;
  private readonly explorerId: string;
  private readonly now: () => number;
  private readonly isoNow: () => string;

  private readonly onThoughtGenerated?: (
    thought: CognitiveThought,
    result: CognitiveCycleResult,
  ) => void;
  private readonly onIntentionChanged?: (intention: CognitiveIntention | null) => void;
  private readonly onCycleCompleted?: (result: CognitiveCycleResult) => void;
  private readonly onActivityChanged?: (activity: CognitiveLiveActivity) => void;

  private cycleCount = 0;
  private idCounter = 0;
  private paused = false;
  private lightAccumulatorSec = 0;
  private deepAccumulatorSec = 0;
  private lastCycleAtMs = 0;
  private lastReactiveAtMs = 0;
  private simClockMs = 0;

  private activeIntention: CognitiveIntention | null = null;
  private recentThoughts: CognitiveThought[] = [];
  private pendingTriggers: PendingCognitiveTrigger[] = [];
  private recentThoughtSignatures: Record<string, number> = {};
  private lastWorldContext: CognitiveWorldContext = {};
  private lastCycleResult: CognitiveCycleResult | null = null;
  private currentFocusGoalId: string | null = null;
  private focusCommitmentCycles = 0;
  private blockedGoalCounts: Record<string, number> = {};
  private blockedTargetCounts: Record<string, number> = {};
  private evolutionHistory: MemoryEvolutionEvent[] = [];
  private operationalHistory: OperationalActivityEntry[] = [];
  private lightThoughtSequence = 0;
  private lastLightThoughtKey = '';
  private lastLightThoughtSimMs = -100000;
  private boardTracker: DiscoveryBoardTrackerState = {
    lastBoardVisitCycle: -100,
    lastOrganizedDigest: '',
  };
  private liveActivity: CognitiveLiveActivity;

  /** Bloqueio single-flight: impede múltiplos ciclos cognitivos simultâneos. */
  private cycleInFlightPromise: Promise<CognitiveCycleResult> | null = null;

  constructor(options: CocoCognitiveEngineOptions) {
    this.mind = options.mind;
    this.memoryRepository = options.memoryRepository ?? null;
    this.intelligencePort = options.intelligencePort ?? new LocalRuleBasedIntelligence();
    this.notebookPort = options.notebookPort;

    this.lightCycleIntervalSec = Math.max(0.5, options.lightCycleIntervalSec ?? 7.5);
    this.deepCycleIntervalSec = Math.max(
      this.lightCycleIntervalSec * 1.5,
      options.deepCycleIntervalSec ?? 24,
    );
    this.minReactiveCooldownSec = Math.max(0.1, options.minReactiveCooldownSec ?? 1.5);
    this.thoughtDedupeWindowCycles = Math.max(1, options.thoughtDedupeWindowCycles ?? 4);
    this.maxPendingTriggers = Math.max(1, options.maxPendingTriggers ?? 8);
    this.maxRecentThoughts = Math.max(4, options.maxRecentThoughts ?? 20);
    this.maxActiveGoals = Math.max(2, options.maxActiveGoals ?? 4);
    this.persistNodesToGraph = options.persistNodesToGraph ?? true;
    this.explorerId = options.explorerId ?? 'coco-explorer-01';
    this.now = options.now ?? (() => Date.now());
    this.isoNow = options.isoNow ?? (() => new Date(this.now()).toISOString());

    this.onThoughtGenerated = options.onThoughtGenerated;
    this.onIntentionChanged = options.onIntentionChanged;
    this.onCycleCompleted = options.onCycleCompleted;
    this.onActivityChanged = options.onActivityChanged;

    this.liveActivity = {
      kind: 'idle',
      label: COGNITIVE_ACTIVITY_LABELS.idle,
      summary: 'Observando o Bosque dos Vagalumes.',
      cycleNumber: 0,
      recalledNodeIds: [],
      recalledNodeTitles: [],
      associatedPairs: [],
      at: this.isoNow(),
    };

    // Reconstrói foco pendente caso CocoMind já tenha sido restaurado antes da criação
    this.reconcileWithMind();
  }

  // --------------------------------------------------------------------------
  // Configuração / Integração
  // --------------------------------------------------------------------------

  public getIntelligencePort(): CocoCentralIntelligencePort {
    return this.intelligencePort;
  }

  public setIntelligencePort(port: CocoCentralIntelligencePort): void {
    this.intelligencePort = port;
  }

  public setMemoryRepository(repo: MemoryGraphRepository | null): void {
    this.memoryRepository = repo;
  }

  public isCycleRunning(): boolean {
    return this.cycleInFlightPromise !== null;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public pause(): void {
    this.paused = true;
  }

  public resume(): void {
    this.paused = false;
    this.reconcileWithMind();
  }

  public async waitForIdle(): Promise<void> {
    if (this.cycleInFlightPromise) {
      await this.cycleInFlightPromise;
    }
  }

  // --------------------------------------------------------------------------
  // Leitura & Ponte para Autonomia (sem tocar navegação/pathfinding)
  // --------------------------------------------------------------------------

  public getActiveIntention(): CognitiveIntention | null {
    return this.activeIntention ? jsonClone(this.activeIntention) : null;
  }

  public getRecentThoughts(): CognitiveThought[] {
    return jsonClone(this.recentThoughts);
  }

  public getLastCycleResult(): CognitiveCycleResult | null {
    return this.lastCycleResult ? jsonClone(this.lastCycleResult) : null;
  }

  public getLiveActivity(): CognitiveLiveActivity {
    return jsonClone(this.liveActivity);
  }

  public getEvolutionHistory(): MemoryEvolutionEvent[] {
    return jsonClone(this.evolutionHistory);
  }

  public getOperationalHistory(): OperationalActivityEntry[] {
    return jsonClone(this.operationalHistory);
  }

  public getDiscoveryBoardTracker(): DiscoveryBoardTrackerState {
    return { ...this.boardTracker };
  }

  public getPendingTriggerCount(): number {
    return this.pendingTriggers.length;
  }

  public getAutonomyGuidance(): CognitiveAutonomyGuidance | null {
    this.invalidateStaleIntention();
    if (!this.activeIntention) {
      this.reconcileWithMind();
    }
    if (!this.activeIntention) return null;
    const i = this.activeIntention;
    const targetId = i.targetId ?? inferTargetIdFromText(i.topicHint ?? i.summary);
    return {
      intentionId: i.id,
      type: i.type,
      summary: i.summary,
      reason: i.reason,
      priority: i.priority,
      preferredTargetId: targetId,
      topicHint: i.topicHint,
      zoneHint: i.zoneHint,
      goalId: i.goalId,
      investigationId: i.investigationId,
      preferInterestVisit:
        i.type === 'investigate_target' ||
        i.type === 'revisit_interest' ||
        i.type === 'seek_connection' ||
        (i.type === 'explore_novelty' && targetId !== null),
      preferExploreUnknown:
        (i.type === 'explore_novelty' && targetId === null) ||
        (i.type === 'investigate_target' && targetId === null),
      preferObserve: i.type === 'observe_focus',
      allowRevisit: Boolean(i.allowRevisit),
    };
  }

  public getSnapshot(): CognitiveEngineSnapshot {
    return jsonClone({
      schemaVersion: 1,
      cycleCount: this.cycleCount,
      paused: this.paused,
      isCycleRunning: this.cycleInFlightPromise !== null,
      lightAccumulatorSec: this.lightAccumulatorSec,
      deepAccumulatorSec: this.deepAccumulatorSec,
      lastCycleAtMs: this.lastCycleAtMs,
      lastReactiveAtMs: this.lastReactiveAtMs,
      activeIntention: this.activeIntention,
      recentThoughts: this.recentThoughts,
      pendingTriggers: this.pendingTriggers,
      recentThoughtSignatures: this.recentThoughtSignatures,
      lastWorldContext: this.lastWorldContext,
      currentFocusGoalId: this.currentFocusGoalId,
      focusCommitmentCycles: this.focusCommitmentCycles,
      blockedGoalCounts: this.blockedGoalCounts,
      blockedTargetCounts: this.blockedTargetCounts,
      evolutionHistory: this.evolutionHistory,
      operationalHistory: this.operationalHistory,
      boardTracker: { ...this.boardTracker },
      lightThoughtSequence: this.lightThoughtSequence,
    });
  }

  public exportState(): CognitiveEngineSnapshot {
    return this.getSnapshot();
  }

  /**
   * Restaura estado cognitivo serializado após pausa ou reinício do jogo.
   * Não finge que houve pensamento enquanto o app esteve fechado; retoma
   * intenções, pensamentos recentes e gatilhos pendentes com segurança.
   */
  public restoreState(snapshot: Partial<CognitiveEngineSnapshot> | null | undefined): void {
    if (snapshot && typeof snapshot === 'object') {
      if (typeof snapshot.cycleCount === 'number' && Number.isFinite(snapshot.cycleCount)) {
        this.cycleCount = Math.max(0, Math.floor(snapshot.cycleCount));
      }
      if (typeof snapshot.lightAccumulatorSec === 'number' && Number.isFinite(snapshot.lightAccumulatorSec)) {
        this.lightAccumulatorSec = clamp(snapshot.lightAccumulatorSec, 0, this.lightCycleIntervalSec);
      }
      if (typeof snapshot.deepAccumulatorSec === 'number' && Number.isFinite(snapshot.deepAccumulatorSec)) {
        this.deepAccumulatorSec = clamp(snapshot.deepAccumulatorSec, 0, this.deepCycleIntervalSec);
      }
      if (typeof snapshot.lastCycleAtMs === 'number' && Number.isFinite(snapshot.lastCycleAtMs)) {
        this.lastCycleAtMs = Math.max(0, snapshot.lastCycleAtMs);
      }
      if (typeof snapshot.lastReactiveAtMs === 'number' && Number.isFinite(snapshot.lastReactiveAtMs)) {
        this.lastReactiveAtMs = Math.max(0, snapshot.lastReactiveAtMs);
      }
      if (snapshot.activeIntention && typeof snapshot.activeIntention === 'object') {
        const restoredIntention = jsonClone(snapshot.activeIntention) as CognitiveIntention;
        // Save antigo: intenção de descanso vira observação tranquila.
        if ((restoredIntention.type as string) === 'rest_and_reflect') {
          restoredIntention.type = 'observe_focus';
        }
        this.activeIntention = restoredIntention;
      }
      if (typeof snapshot.lightThoughtSequence === 'number' && Number.isFinite(snapshot.lightThoughtSequence)) {
        this.lightThoughtSequence = Math.max(0, Math.floor(snapshot.lightThoughtSequence));
      }
      if (Array.isArray(snapshot.recentThoughts)) {
        this.recentThoughts = snapshot.recentThoughts.slice(0, this.maxRecentThoughts).map(jsonClone);
      }
      if (Array.isArray(snapshot.pendingTriggers)) {
        this.pendingTriggers = snapshot.pendingTriggers.slice(0, this.maxPendingTriggers).map(jsonClone);
      }
      if (snapshot.recentThoughtSignatures && typeof snapshot.recentThoughtSignatures === 'object') {
        this.recentThoughtSignatures = { ...snapshot.recentThoughtSignatures };
      }
      if (snapshot.lastWorldContext && typeof snapshot.lastWorldContext === 'object') {
        // Save antigo pode trazer energia/descanso: ignora esses campos.
        const { energyPercent: _oldEnergy, isResting: _oldResting, ...restContext } =
          snapshot.lastWorldContext as CognitiveWorldContext & {
            energyPercent?: number;
            isResting?: boolean;
          };
        this.lastWorldContext = restContext;
      }
      if (typeof snapshot.paused === 'boolean') {
        this.paused = snapshot.paused;
      }
      if (snapshot.currentFocusGoalId === null || typeof snapshot.currentFocusGoalId === 'string') {
        this.currentFocusGoalId = snapshot.currentFocusGoalId;
      }
      if (typeof snapshot.focusCommitmentCycles === 'number' && Number.isFinite(snapshot.focusCommitmentCycles)) {
        this.focusCommitmentCycles = Math.max(0, Math.floor(snapshot.focusCommitmentCycles));
      }
      if (snapshot.blockedGoalCounts && typeof snapshot.blockedGoalCounts === 'object') {
        this.blockedGoalCounts = { ...snapshot.blockedGoalCounts };
      }
      if (snapshot.blockedTargetCounts && typeof snapshot.blockedTargetCounts === 'object') {
        this.blockedTargetCounts = { ...snapshot.blockedTargetCounts };
      }
      if (Array.isArray(snapshot.evolutionHistory)) {
        this.evolutionHistory = snapshot.evolutionHistory.slice(0, 180).map(jsonClone);
      }
      if (Array.isArray(snapshot.operationalHistory)) {
        this.operationalHistory = snapshot.operationalHistory.slice(0, 80).map(jsonClone);
      }
      if (snapshot.boardTracker && typeof snapshot.boardTracker === 'object') {
        this.boardTracker = {
          lastBoardVisitCycle:
            typeof snapshot.boardTracker.lastBoardVisitCycle === 'number' &&
            Number.isFinite(snapshot.boardTracker.lastBoardVisitCycle)
              ? snapshot.boardTracker.lastBoardVisitCycle
              : -100,
          lastOrganizedDigest:
            typeof snapshot.boardTracker.lastOrganizedDigest === 'string'
              ? snapshot.boardTracker.lastOrganizedDigest
              : '',
        };
      }
    }

    this.reconcileWithMind();
  }

  /**
   * Garante continuidade e coerência com o estado atual de `CocoMind`:
   * limpa intenções ligadas a objetivos/investigações já encerrados e,
   * se não houver intenção ativa, seleciona o objetivo/investigação prioritário.
   */
  public reconcileWithMind(): void {
    this.invalidateStaleIntention();

    const mindState = this.mind.getState();
    const { interests, goals, emotional } = mindState;
    const activeInv = interests.investigations.find((inv) => inv.status === 'active');

    // Reativa objetivos adiados ('pending') se não há bloqueio recorrente
    if (emotional.fear <= 50) {
      for (const g of goals) {
        if (g.status === 'pending' && (this.blockedGoalCounts[g.id] ?? 0) === 0) {
          this.mind.updateGoal(g.id, { status: 'active' });
        }
      }
    }

    const refreshedGoals = this.mind.getGoals();
    const bestEval = selectBestGoalEvaluation({
      goals: refreshedGoals,
      mindState,
      memoryContext: {
        relatedNodes: [],
        neighborNodes: [],
        relatedEdges: [],
        recentExperiences: [],
        activeInvestigations: interests.investigations.filter((i) => i.status === 'active'),
        pausedInvestigations: interests.investigations.filter((i) => i.status === 'paused'),
        openQuestions: interests.openQuestions.filter((q) => q.status === 'open'),
        activeGoals: refreshedGoals.filter((g) => g.status === 'active'),
        curiosities: interests.curiosities,
        currentInterests: interests.current,
        pastInterests: interests.pastInterests,
        researchNotes: interests.researchNotes ?? [],
      },
      currentFocusGoalId: this.currentFocusGoalId,
      focusCommitmentCycles: this.focusCommitmentCycles,
      blockedGoalCounts: this.blockedGoalCounts,
      blockedTargetCounts: this.blockedTargetCounts,
    });

    if (!this.activeIntention && activeInv) {
      const targetId = inferTargetIdFromText(activeInv.topic);
      const linkedGoal = refreshedGoals.find(
        (g) =>
          (g.status === 'active' || g.status === 'pending') &&
          (g.relatedInvestigationId === activeInv.id ||
            g.description.toLowerCase().includes(activeInv.topic.toLowerCase())),
      );
      this.activeIntention = {
        id: this.nextId('intention'),
        type: targetId ? 'investigate_target' : 'explore_novelty',
        summary: `Investigar: ${activeInv.topic}`,
        reason: activeInv.question,
        priority: 76,
        targetId,
        topicHint: activeInv.topic,
        investigationId: activeInv.id,
        goalId: linkedGoal?.id,
        createdAt: this.isoNow(),
        expiresAfterCycles: 4,
        cyclesElapsed: 0,
      };
      if (linkedGoal) this.currentFocusGoalId = linkedGoal.id;
      this.onIntentionChanged?.(this.getActiveIntention());
    } else if (!this.activeIntention && bestEval && bestEval.recommendation === 'execute') {
      this.activeIntention = {
        id: this.nextId('intention'),
        type: bestEval.targetId ? 'investigate_target' : 'explore_novelty',
        summary: bestEval.goal.description,
        reason: bestEval.goal.reason || bestEval.justification,
        priority: bestEval.goal.priority,
        targetId: bestEval.targetId,
        topicHint: bestEval.goal.description,
        goalId: bestEval.goal.id,
        investigationId: bestEval.linkedInvestigation?.id,
        createdAt: this.isoNow(),
        expiresAfterCycles: 4,
        cyclesElapsed: 0,
      };
      this.currentFocusGoalId = bestEval.goal.id;
      this.onIntentionChanged?.(this.getActiveIntention());
    }
  }


  /**
   * Pensamento leve imediato, local e sem custo de IA: a mente acompanha
   * o corpo quando ele chega, é chamado, aceita convite ou interage.
   * Anti-repetição pelo histórico recente e pela sequência de frases.
   */
  public recordLightThought(
    context: LightThoughtContext,
    options: { force?: boolean; trigger?: CognitiveTriggerSource; cycleKind?: CognitiveCycleKind } = {},
  ): CognitiveThought | null {
    if (this.paused && !options.force) return null;
    const key = `${context.kind}:${(context.label ?? '').trim().toLowerCase()}`;
    if (
      !options.force &&
      key === this.lastLightThoughtKey &&
      this.simClockMs - this.lastLightThoughtSimMs < 3000
    ) {
      return null;
    }

    const mindState = this.mind.getState();
    const focusGoal =
      mindState.goals.find((g) => g.id === this.currentFocusGoalId) ??
      mindState.goals.find((g) => g.status === 'active');
    const activeInv = mindState.interests.investigations.find((i) => i.status === 'active');
    const memoryTitle =
      context.memoryTitle ??
      mindState.experiences[0]?.involvedObject ??
      activeInv?.topic;
    const choice = pickLightThought(
      {
        ...context,
        goalLabel: context.goalLabel ?? focusGoal?.description ?? this.activeIntention?.summary,
        memoryTitle,
        curiosityPercent: context.curiosityPercent ?? this.lastWorldContext.curiosityPercent,
        zoneLabel: context.zoneLabel ?? this.lastWorldContext.zoneLabel,
        behaviorState: context.behaviorState ?? this.lastWorldContext.behaviorState,
      },
      this.recentThoughts.map((t) => t.text),
      this.lightThoughtSequence,
    );
    if (this.recentThoughts.slice(0, 4).some((t) => t.text === choice.text)) {
      return null;
    }
    this.lightThoughtSequence += 1;
    this.lastLightThoughtKey = key;
    this.lastLightThoughtSimMs = this.simClockMs;

    const thought: CognitiveThought = {
      id: this.nextId('thought'),
      signature: choice.signature,
      cycleNumber: this.cycleCount,
      cycleKind: options.cycleKind ?? 'light',
      trigger: options.trigger ?? 'world_event',
      text: choice.text,
      relatedTopic: context.label ?? activeInv?.topic,
      relatedGoalId: focusGoal?.id,
      relatedInvestigationId: activeInv?.id,
      createdAt: this.isoNow(),
    };
    this.recentThoughts.unshift(thought);
    if (this.recentThoughts.length > this.maxRecentThoughts) {
      this.recentThoughts.length = this.maxRecentThoughts;
    }
    this.recentThoughtSignatures[choice.signature] = this.cycleCount;
    this.pruneOldSignatures();

    const result: CognitiveCycleResult = {
      cycleNumber: this.cycleCount,
      kind: thought.cycleKind,
      trigger: thought.trigger,
      phasesExecuted: [],
      processedEvents: [],
      thought: jsonClone(thought),
      intention: this.getActiveIntention(),
      createdGoalIds: [],
      updatedGoalIds: [],
      startedInvestigationIds: [],
      progressedInvestigationIds: [],
      completedInvestigationIds: [],
      raisedQuestionIds: [],
      answeredQuestionIds: [],
      learnedNotes: [],
      recordedMemoryNodeIds: [],
      updatedMemoryNodeIds: [],
      createdEdgeIds: [],
      recalledNodeIds: [],
      evolutionEvents: [],
      createdResearchNoteIds: [],
      updatedResearchNoteIds: [],
      concludedResearchNoteIds: [],
      reopenedResearchNoteIds: [],
    };
    this.emitActivity('thinking', this.cycleCount, { summary: thought.text });
    this.onThoughtGenerated?.(jsonClone(thought), jsonClone(result));
    return thought;
  }

  public perceiveBlockedTarget(targetId: string | null, zoneLabel?: string): void {
    const effectiveTarget = targetId ?? this.activeIntention?.targetId ?? null;
    if (effectiveTarget) {
      this.blockedTargetCounts[effectiveTarget] =
        (this.blockedTargetCounts[effectiveTarget] ?? 0) + 1;
    }
    const focusGoalId = this.activeIntention?.goalId ?? this.currentFocusGoalId;
    if (focusGoalId) {
      this.blockedGoalCounts[focusGoalId] = (this.blockedGoalCounts[focusGoalId] ?? 0) + 1;
    }
    if (zoneLabel) {
      this.lastWorldContext = { ...this.lastWorldContext, zoneLabel };
    }
  }

  // --------------------------------------------------------------------------
  // Percepção de acontecimentos do mundo, autonomia, conversas e experimentos
  // --------------------------------------------------------------------------

  public perceiveEvent(
    input: CognitiveEventInput,
    source: CognitiveTriggerSource = 'world_event',
  ): void {
    const signature = this.buildTriggerSignature(input);
    // Evita flood idêntico na fila pendente
    const existingIdx = this.pendingTriggers.findIndex((t) => t.signature === signature);
    if (existingIdx >= 0) {
      // Atualiza urgência se o novo evento for mais urgente
      if (input.urgent && !this.pendingTriggers[existingIdx].urgent) {
        this.pendingTriggers[existingIdx].urgent = true;
      }
      this.pendingTriggers[existingIdx].event = { ...input };
      return;
    }

    const trigger: PendingCognitiveTrigger = {
      id: this.nextId('trigger'),
      signature,
      source,
      event: { ...input },
      urgent: Boolean(input.urgent),
      enqueuedAtMs: this.now(),
    };

    if (this.pendingTriggers.length >= this.maxPendingTriggers) {
      // Remove primeiro um gatilho não-urgente mais antigo; senão o mais antigo
      const dropIdx = this.pendingTriggers.findIndex((t) => !t.urgent);
      if (dropIdx >= 0) {
        this.pendingTriggers.splice(dropIdx, 1);
      } else {
        this.pendingTriggers.shift();
      }
    }

    this.pendingTriggers.push(trigger);
  }

  public perceiveDiscovery(input: {
    topic: string;
    description: string;
    zoneLabel?: string;
    targetId?: string | null;
    targetLabel?: string | null;
    importance?: number;
  }): void {
    this.recordLightThought(
      {
        kind: 'discovery',
        label: input.targetLabel ?? input.topic,
        zoneLabel: input.zoneLabel,
      },
      { force: true, trigger: 'discovery' },
    );
    this.perceiveEvent(
      {
        kind: 'discovery',
        title: input.topic,
        topic: input.topic,
        description: input.description,
        zoneLabel: input.zoneLabel,
        targetId: input.targetId ?? null,
        targetLabel: input.targetLabel ?? input.topic,
        importance: input.importance ?? 70,
        urgent: true,
      },
      'discovery',
    );
  }

  public perceiveConversation(input: {
    topic: string;
    summary: string;
    speaker?: string;
    importance?: number;
  }): void {
    this.perceiveEvent(
      {
        kind: 'conversation',
        title: `Conversa sobre ${input.topic}`,
        topic: input.topic,
        description: input.summary,
        importance: input.importance ?? 68,
        urgent: true,
        metadata: input.speaker ? { speaker: input.speaker } : undefined,
      },
      'conversation',
    );
  }

  public perceiveExperiment(input: {
    topic: string;
    outcome: string;
    zoneLabel?: string;
    importance?: number;
  }): void {
    this.perceiveEvent(
      {
        kind: 'experiment',
        title: `Experimento: ${input.topic}`,
        topic: input.topic,
        description: input.outcome,
        zoneLabel: input.zoneLabel,
        importance: input.importance ?? 72,
        urgent: true,
      },
      'experiment',
    );
  }

  /**
   * Interação direta pela aba Conversar / Caderno de Pesquisas.
   * Reutiliza exatamente o mesmo pipeline cognitivo e CocoCentralIntelligencePort.
   */
  public async discussWithPlayer(input: {
    message: string;
    noteId?: string;
    topic?: string;
    contradiction?: boolean;
  }): Promise<CognitiveCycleResult> {
    if (this.cycleInFlightPromise) {
      await this.cycleInFlightPromise.catch(() => undefined);
    }
    const trimmedMessage = input.message.trim();
    const explicitTopic = input.topic?.trim();
    const rawNote = input.noteId ? this.mind.getResearchNote(input.noteId) : null;
    const isRelevantNote = Boolean(
      rawNote &&
        (input.contradiction ||
          isMessageRelevantToNote(trimmedMessage, rawNote) ||
          (explicitTopic ? isMessageRelevantToNote(explicitTopic, rawNote) : false)),
    );
    const relevantNote = isRelevantNote ? rawNote : null;
    const topic =
      explicitTopic ||
      (relevantNote ? relevantNote.topic : undefined) ||
      extractConversationTopicFromMessage(trimmedMessage);

    this.perceiveEvent(
      {
        kind: 'conversation',
        title: `Conversa sobre ${topic}`,
        topic,
        description: trimmedMessage,
        targetId: relevantNote?.targetId ?? null,
        importance: 72,
        urgent: true,
        metadata: {
          speaker: 'Observador',
          isPlayerDialogue: true,
          isQuestion: isQuestionMessage(trimmedMessage),
          explicitTopic: Boolean(explicitTopic),
          ...(relevantNote ? { noteId: relevantNote.id } : {}),
          ...(input.contradiction ? { contradiction: true } : {}),
        },
      },
      'conversation',
    );
    return this.runCycle({
      kind: 'reactive',
      trigger: 'conversation',
      force: true,
    });
  }

  /**
   * Retoma ou aprofunda o estudo de uma anotação específica usando o motor cognitivo único.
   */
  public async studyResearchNote(
    noteId: string,
    options: { prompt?: string } = {},
  ): Promise<CognitiveCycleResult | null> {
    const note = this.mind.getResearchNote(noteId);
    if (!note) return null;
    if (this.cycleInFlightPromise) {
      await this.cycleInFlightPromise.catch(() => undefined);
    }
    this.perceiveEvent(
      {
        kind: 'observation',
        title: `Estudo: ${note.title}`,
        topic: note.topic,
        description:
          options.prompt?.trim() ||
          `Retomando anotação "${note.title}" para consultar memórias e verificar evidências: ${note.mainQuestion}`,
        targetId: note.targetId ?? null,
        importance: 74,
        urgent: true,
        metadata: {
          noteId: note.id,
        },
      },
      'manual',
    );
    return this.runCycle({
      kind: 'deep',
      trigger: 'manual',
      force: true,
    });
  }

  // --------------------------------------------------------------------------
  // Quadro de Descobertas — conectado a CocoMind, Caderno, Gate e Grafo
  // --------------------------------------------------------------------------

  /**
   * Consulta operacional ao Quadro de Descobertas (abrir/ler sem criar ruído no grafo).
   */
  public consultDiscoveryBoard(reason?: string): OperationalActivityEntry {
    const entry: OperationalActivityEntry = {
      id: this.nextId('op'),
      at: this.isoNow(),
      category: 'estudo_no_quadro',
      title: 'Consulta ao Quadro de Descobertas',
      summary:
        reason?.trim() ||
        'Consultou pesquisas, hipóteses e descobertas no Quadro de Descobertas.',
      zoneLabel: 'Canto de Estudos da Clareira',
      targetId: 'quadro-de-campo',
      source: 'autonomy',
    };
    this.operationalHistory.unshift(entry);
    if (this.operationalHistory.length > 80) {
      this.operationalHistory.length = 80;
    }
    return jsonClone(entry);
  }

  /**
   * Registra nova pergunta ou ideia no Quadro de Descobertas.
   * Sugestões do jogador ficam sempre marcadas como dúvida aberta / não confirmada,
   * nunca como descoberta comprovada do Coco.
   */
  public recordBoardIdea(input: {
    question: string;
    context?: string;
    topic?: string;
    suggestedBy?: 'player' | 'coco';
  }): { question: CocoOpenQuestion; note: CocoResearchNote; nodeId?: string } | null {
    const cleanQuestion = input.question.trim();
    if (!cleanQuestion) return null;

    const suggestedBy = input.suggestedBy ?? 'player';
    const topic = (input.topic?.trim() || extractConversationTopicFromMessage(cleanQuestion)).slice(0, 80);
    const context =
      input.context?.trim() ||
      (suggestedBy === 'player'
        ? 'Ideia ou pergunta sugerida pelo jogador no Quadro de Descobertas (aguardando investigação).'
        : 'Pergunta registrada no Quadro de Descobertas.');

    const question = this.mind.addOpenQuestion({
      question: cleanQuestion,
      context,
      importance: 70,
      suggestedBy,
    });

    const targetId = inferTargetIdFromText(`${cleanQuestion} ${topic} ${context}`);
    const note = this.mind.createResearchNote({
      title:
        suggestedBy === 'player'
          ? `Ideia sugerida: ${topic}`
          : `Dúvida: ${topic}`,
      mainQuestion: cleanQuestion,
      topic,
      curiosityReason: context,
      status: 'duvida_aberta',
      targetId,
      openGaps: [`Observar pistas reais no bosque para investigar: ${cleanQuestion}`],
      suggestedBy,
    });

    let nodeId: string | undefined;
    if (this.persistNodesToGraph && this.memoryRepository) {
      const qNodeId = `q-board-${question.id}`;
      const decision = evaluateMemoryNodeWorthiness(
        {
          id: qNodeId,
          type: 'question',
          title: cleanQuestion,
          summary: context,
          tags: ['dúvida', 'quadro', suggestedBy === 'player' ? 'sugestão do jogador' : 'coco'],
          importance: 0.72,
          metadata: {
            source: 'discovery_board',
            suggestedBy,
            confirmed: false,
          },
        },
        {
          existingNodes: this.memoryRepository.getState().nodes,
          isPlayerDialogue: suggestedBy === 'player',
          hasActiveResearchContext: true,
        },
      );
      if (decision.shouldPersist) {
        const nowIso = this.isoNow();
        this.memoryRepository.addNode({
          id: qNodeId,
          explorerId: this.explorerId,
          type: 'question',
          title: cleanQuestion,
          summary: context,
          timestampLabel: nowIso.slice(11, 19),
          importance: 0.72,
          tags: ['dúvida', 'quadro', suggestedBy === 'player' ? 'sugestão-jogador' : 'coco'],
          metadata: {
            source: 'discovery_board',
            suggestedBy,
            confirmed: false,
            researchNoteId: note.id,
          },
          createdAt: nowIso,
        });
        nodeId = qNodeId;
        this.mind.updateResearchNote(note.id, { linkedMemoryNodeId: qNodeId });
      }
    }

    this.consultDiscoveryBoard(
      suggestedBy === 'player'
        ? `Nova ideia sugerida pelo jogador no Quadro: ${cleanQuestion}`
        : `Nova pergunta registrada no Quadro: ${cleanQuestion}`,
    );

    const refreshed = this.mind.getResearchNote(note.id) ?? note;
    return { question, note: refreshed, nodeId };
  }

  /**
   * Registra uma hipótese no Quadro de Descobertas com origem explícita e status sempre não confirmado.
   */
  public recordBoardHypothesis(input: {
    noteId?: string;
    topic?: string;
    text: string;
    origin?: CocoHypothesisOrigin;
  }): { note: CocoResearchNote; hypothesis: CocoBoardHypothesis; nodeId?: string } | null {
    const cleanText = input.text.trim();
    if (!cleanText) return null;

    const origin = input.origin ?? 'sugestao_jogador';
    let targetNote = input.noteId ? this.mind.getResearchNote(input.noteId) : null;
    if (!targetNote) {
      const topic = (input.topic?.trim() || extractConversationTopicFromMessage(cleanText)).slice(0, 80);
      targetNote = this.mind.createResearchNote({
        title: `Estudo: ${topic}`,
        mainQuestion: `O que explica ${topic}?`,
        topic,
        curiosityReason: 'Hipótese levantada para investigação no Quadro de Descobertas.',
        status: 'em_estudo',
        targetId: inferTargetIdFromText(`${topic} ${cleanText}`),
        suggestedBy: origin === 'sugestao_jogador' ? 'player' : 'coco',
      });
    }

    const res = this.mind.addStructuredHypothesis(targetNote.id, {
      text: cleanText,
      origin,
    });
    if (!res) return null;

    let nodeId: string | undefined;
    if (this.persistNodesToGraph && this.memoryRepository) {
      const hypNodeId = `hyp-board-${res.hypothesis.id}`;
      const decision = evaluateMemoryNodeWorthiness(
        {
          id: hypNodeId,
          type: 'hypothesis',
          title: `Hipótese: ${cleanText.slice(0, 58)}${cleanText.length > 58 ? '…' : ''}`,
          summary: cleanText,
          tags: ['hipótese', 'não confirmada', res.note.topic],
          importance: 0.78,
          metadata: {
            source: 'discovery_board',
            origin,
            confirmed: false,
            researchNoteId: res.note.id,
          },
        },
        {
          existingNodes: this.memoryRepository.getState().nodes,
          isPlayerDialogue: origin === 'sugestao_jogador',
          hasActiveResearchContext: true,
        },
      );
      if (decision.shouldPersist) {
        const nowIso = this.isoNow();
        this.memoryRepository.addNode({
          id: hypNodeId,
          explorerId: this.explorerId,
          type: 'hypothesis',
          title: `Hipótese: ${cleanText.slice(0, 58)}${cleanText.length > 58 ? '…' : ''}`,
          summary: cleanText,
          timestampLabel: nowIso.slice(11, 19),
          importance: 0.78,
          tags: ['hipótese', res.note.topic],
          metadata: {
            source: 'discovery_board',
            origin,
            confirmed: false,
            status: res.hypothesis.status,
            researchNoteId: res.note.id,
          },
          createdAt: nowIso,
        });
        nodeId = hypNodeId;
        this.mind.updateResearchNote(res.note.id, { linkedMemoryNodeId: hypNodeId });
      }
    }

    this.consultDiscoveryBoard(`Hipótese registrada no Quadro: ${cleanText}`);
    return {
      note: this.mind.getResearchNote(res.note.id) ?? res.note,
      hypothesis: res.hypothesis,
      nodeId,
    };
  }

  /**
   * Associa uma observação ou evidência real (com origem explícita) a um estudo/hipótese no Quadro.
   * Quando `contradicts` for true, reabre o estudo e marca a hipótese como contradita.
   */
  public recordBoardEvidence(input: {
    noteId: string;
    text: string;
    source: CocoEvidenceSource;
    kind?: 'observation' | 'evidence';
    hypothesisId?: string;
    contradicts?: boolean;
  }): {
    note: CocoResearchNote;
    evidence: CocoBoardEvidence;
    reopened: boolean;
    nodeId?: string;
  } | null {
    const cleanText = input.text.trim();
    if (!cleanText) return null;

    const added = this.mind.addStructuredEvidence(input.noteId, {
      text: cleanText,
      source: input.source,
      kind: input.kind ?? 'evidence',
      hypothesisId: input.hypothesisId,
      contradicts: input.contradicts,
    });
    if (!added) return null;

    let nodeId: string | undefined;
    if (this.persistNodesToGraph && this.memoryRepository) {
      const evNodeId = `ev-board-${added.evidence.id}`;
      const nodeTitle = added.reopened
        ? `Contradição: ${added.note.topic}`
        : `${input.kind === 'observation' ? 'Observação' : 'Evidência'}: ${added.note.topic}`;
      const decision = evaluateMemoryNodeWorthiness(
        {
          id: evNodeId,
          type: 'observation',
          title: nodeTitle,
          summary: cleanText,
          tags: [
            input.kind === 'observation' ? 'observação' : 'evidência',
            input.source,
            added.note.topic,
            ...(added.reopened ? ['contradição'] : []),
          ],
          importance: added.reopened ? 0.84 : 0.72,
          metadata: {
            source: 'discovery_board',
            provenance: input.source,
            contradicts: Boolean(added.reopened),
            researchNoteId: added.note.id,
          },
        },
        {
          existingNodes: this.memoryRepository.getState().nodes,
          hasActiveResearchContext: true,
          hasConcreteFinding: Boolean(added.reopened || input.source === 'experimento'),
        },
      );
      if (decision.shouldPersist) {
        const nowIso = this.isoNow();
        this.memoryRepository.addNode({
          id: evNodeId,
          explorerId: this.explorerId,
          type: 'observation',
          title: nodeTitle,
          summary: cleanText,
          timestampLabel: nowIso.slice(11, 19),
          importance: added.reopened ? 0.84 : 0.72,
          tags: [
            input.kind === 'observation' ? 'observação' : 'evidência',
            input.source,
            added.note.topic,
          ],
          metadata: {
            source: 'discovery_board',
            provenance: input.source,
            contradicts: Boolean(added.reopened),
            researchNoteId: added.note.id,
          },
          createdAt: nowIso,
        });
        nodeId = evNodeId;
        this.mind.updateResearchNote(added.note.id, { linkedMemoryNodeId: evNodeId });
        const linkedExisting = added.note.linkedMemoryNodeIds.find((id) => id !== evNodeId);
        if (linkedExisting) {
          this.memoryRepository.addEdge({
            id: this.nextId('cog-edge'),
            explorerId: this.explorerId,
            sourceId: evNodeId,
            targetId: linkedExisting,
            relation: added.reopened ? 'INVESTIGATED' : 'SOURCE',
            weight: 0.85,
            createdAt: nowIso,
          });
        }
      }
    }

    if (added.reopened) {
      this.evolutionHistory.unshift({
        id: this.nextId('evo'),
        at: this.isoNow(),
        cycleNumber: this.cycleCount,
        kind: 'investigation_evolved',
        title: `Hipótese contradita: ${added.note.title}`,
        summary: cleanText,
        nodeId,
        researchNoteId: added.note.id,
        researchStatus: added.note.status,
      });
    }

    this.consultDiscoveryBoard(
      added.reopened
        ? `Contradição registrada no Quadro para "${added.note.title}": ${cleanText}`
        : `Evidência (${input.source}) associada a "${added.note.title}"`,
    );

    return {
      note: this.mind.getResearchNote(added.note.id) ?? added.note,
      evidence: added.evidence,
      reopened: added.reopened,
      nodeId,
    };
  }

  private handleDiscoveryBoardArrival(event: CocoAutonomyEvent): void {
    const mindBefore = this.mind.getState();
    const boardNeed = evaluateDiscoveryBoardNeed({
      mindState: mindBefore,
      cycleNumber: this.cycleCount,
      tracker: this.boardTracker,
      blockedTargetCounts: this.blockedTargetCounts,
      currentTargetId: null,
    });

    const notes = this.mind.getResearchNotes();
    let summary = 'Consultou o Quadro de Descobertas para revisar seus estudos.';
    let nextTargetTopic: string | undefined;

    if (boardNeed?.reason === 'contradiction' && boardNeed.noteId) {
      const note = notes.find((n) => n.id === boardNeed.noteId);
      if (note) {
        this.mind.markResearchNoteBoardOrganized(
          note.id,
          'Contradição revisada no Quadro de Descobertas; preparando nova checagem em campo.',
        );
        summary = `Revisou no Quadro a hipótese contradita sobre "${note.topic}".`;
        nextTargetTopic = note.topic;
      }
    } else if (boardNeed?.reason === 'paused_study') {
      const pausedInv = mindBefore.interests.investigations.find(
        (inv) => inv.status === 'paused',
      );
      if (pausedInv) {
        this.mind.updateInvestigation(pausedInv.id, {
          status: 'active',
          progress: Math.min(95, pausedInv.progress + 5),
        });
        nextTargetTopic = pausedInv.topic;
        summary = `Retomou no Quadro a pesquisa interrompida sobre "${pausedInv.topic}".`;
      }
      if (boardNeed.noteId) {
        this.mind.markResearchNoteBoardOrganized(
          boardNeed.noteId,
          'Estudo interrompido reorganizado no Quadro para retomada em campo.',
        );
        if (!nextTargetTopic) {
          nextTargetTopic = notes.find((n) => n.id === boardNeed.noteId)?.topic;
        }
      }
    } else {
      const unorganized = notes.filter(
        (n) => n.status !== 'concluida' && !n.lastBoardOrganizedAt,
      );
      for (const n of unorganized) {
        this.mind.markResearchNoteBoardOrganized(
          n.id,
          'Descoberta e hipóteses organizadas no Quadro de Descobertas.',
        );
      }
      if (unorganized[0]) {
        nextTargetTopic = unorganized[0].topic;
        summary = `Organizou no Quadro o estudo sobre "${unorganized[0].topic}".`;
      }
    }

    const updatedDigest = buildDiscoveryBoardDigest(this.mind.getState());
    this.boardTracker = {
      lastBoardVisitCycle: this.cycleCount,
      lastOrganizedDigest: updatedDigest,
    };

    this.recordOperationalActivity({
      category: 'estudo_no_quadro',
      title: 'Estudo no Quadro de Descobertas',
      summary,
      zoneLabel: event.zoneLabel,
      targetId: event.targetId,
      source: 'autonomy',
    });

    if (this.activeIntention?.targetId === 'quadro-de-campo') {
      const fieldTarget = nextTargetTopic ? inferTargetIdFromText(nextTargetTopic) : null;
      if (fieldTarget && fieldTarget !== 'quadro-de-campo') {
        this.activeIntention = {
          id: this.nextId('intention'),
          type: 'investigate_target',
          summary: `Verificar pistas sobre ${nextTargetTopic} em campo`,
          reason: summary,
          priority: 76,
          targetId: fieldTarget,
          topicHint: nextTargetTopic,
          createdAt: this.isoNow(),
          expiresAfterCycles: 3,
          cyclesElapsed: 0,
        };
      } else {
        this.activeIntention = null;
      }
      this.onIntentionChanged?.(this.getActiveIntention());
    }

    this.emitActivity('investigating', this.cycleCount, {
      summary,
      activeNoteId: boardNeed?.noteId,
      activeInvestigationId: boardNeed?.investigationId,
    });
  }

  public perceiveAutonomyEvent(event: CocoAutonomyEvent): void {
    this.lastWorldContext = {
      ...this.lastWorldContext,
      behaviorState: event.behaviorState,
      zoneLabel: event.zoneLabel,
      currentTargetId: event.targetId,
      currentTargetLabel: event.targetLabel,
      curiosityPercent: event.vitals.curiosityPercent,
      attentionPercent: event.vitals.attentionPercent,
    };

    if (event.type === 'arrived_at_interest') {
      this.recordLightThought(
        {
          kind: 'arrival',
          label: event.targetLabel ?? event.zoneLabel,
          zoneLabel: event.zoneLabel,
          behaviorState: event.behaviorState,
          curiosityPercent: event.vitals.curiosityPercent,
        },
        { trigger: 'autonomy_event' },
      );
      if (event.targetId === 'quadro-de-campo') {
        this.handleDiscoveryBoardArrival(event);
        return;
      }
      const topic = event.targetLabel ?? event.zoneLabel;
      const topicNorm = topic.trim().toLowerCase();
      const interests = this.mind.getInterests();
      const hasMatchingInv = interests.investigations.some(
        (inv) =>
          (inv.status === 'active' || inv.status === 'paused') &&
          (inv.topic.toLowerCase().includes(topicNorm) ||
            topicNorm.includes(inv.topic.toLowerCase()) ||
            (event.targetId ? inferTargetIdFromText(inv.topic) === event.targetId : false)),
      );
      const hasMatchingQuestion = interests.openQuestions.some(
        (q) =>
          q.status === 'open' &&
          (`${q.question} ${q.context}`.toLowerCase().includes(topicNorm) ||
            (event.targetId
              ? inferTargetIdFromText(`${q.question} ${q.context}`) === event.targetId
              : false)),
      );
      const hasMatchingNote = this.mind.getResearchNotes().some(
        (note) =>
          note.status !== 'concluida' &&
          (note.targetId === event.targetId ||
            note.topic.toLowerCase().includes(topicNorm) ||
            topicNorm.includes(note.topic.toLowerCase())),
      );
      const isDirectedByIntention = Boolean(
        event.targetId && this.activeIntention?.targetId === event.targetId,
      );
      const isPurposefulArrival =
        hasMatchingInv || hasMatchingQuestion || hasMatchingNote || isDirectedByIntention;

      if (!isPurposefulArrival) {
        this.recordOperationalActivity({
          category: 'exploracao_rotineira',
          title: `Passagem por ${topic}`,
          summary: event.defaultThoughtQuote ?? `Observou ${topic} em ${event.zoneLabel} durante o passeio.`,
          zoneLabel: event.zoneLabel,
          targetId: event.targetId,
          source: 'autonomy',
        });
        this.perceiveEvent(
          {
            kind: 'observation',
            title: topic,
            topic,
            description:
              event.defaultThoughtQuote ??
              `Passando por ${topic} em ${event.zoneLabel} durante a caminhada.`,
            zoneLabel: event.zoneLabel,
            targetId: event.targetId,
            targetLabel: event.targetLabel,
            importance: 38,
            urgent: false,
            metadata: {
              isRoutineAutonomyEvent: true,
              routineCategory: 'exploracao_rotineira',
              autonomyEventType: event.type,
            },
          },
          'autonomy_event',
        );
        return;
      }

      const phrases = [
        `Explorei com atenção ${topic} na ${event.zoneLabel}, notando detalhes marcantes no ambiente.`,
        `Parei junto a ${topic} (${event.zoneLabel}) para examinar cada nuance com curiosidade.`,
        `Observei de perto ${topic} em ${event.zoneLabel}, descobrindo novas pistas.`,
      ];
      const desc = phrases[Math.abs(topic.charCodeAt(0)) % phrases.length];
      this.perceiveEvent(
        {
          kind: 'discovery',
          title: topic,
          topic,
          description: event.defaultThoughtQuote ?? desc,
          zoneLabel: event.zoneLabel,
          targetId: event.targetId,
          targetLabel: event.targetLabel,
          importance: 68,
          urgent: true,
          metadata: {
            autonomyEventType: event.type,
            purposefulInvestigation: true,
          },
        },
        'autonomy_event',
      );
      return;
    }

    if (
      event.type === 'player_invite_investigated' ||
      event.type === 'jazz_listened' ||
      event.type === 'robot_friendship'
    ) {
      this.recordLightThought(
        {
          kind:
            event.type === 'jazz_listened'
              ? 'jazz'
              : event.type === 'robot_friendship'
                ? 'robot'
                : 'arrival',
          label: event.targetLabel ?? event.zoneLabel,
          zoneLabel: event.zoneLabel,
          behaviorState: event.behaviorState,
          curiosityPercent: event.vitals.curiosityPercent,
        },
        { trigger: 'autonomy_event' },
      );
      return;
    }

    if (event.type === 'obstacle_rerouted') {
      this.recordLightThought(
        {
          kind: 'moment',
          label: event.targetLabel ?? event.zoneLabel,
          zoneLabel: event.zoneLabel,
          behaviorState: event.behaviorState,
          curiosityPercent: event.vitals.curiosityPercent,
        },
        { trigger: 'autonomy_event' },
      );
      this.recordOperationalActivity({
        category: 'caminhada_deslocamento',
        title: `Desvio perto de ${event.zoneLabel}`,
        summary: `Encontrou um obstáculo perto de ${event.zoneLabel} e ajustou a rota.`,
        zoneLabel: event.zoneLabel,
        targetId: event.targetId ?? this.activeIntention?.targetId ?? null,
        source: 'autonomy',
      });
      this.perceiveBlockedTarget(event.targetId, event.zoneLabel);
      this.perceiveEvent(
        {
          kind: 'obstacle',
          title: `Obstáculo em ${event.zoneLabel}`,
          topic: event.targetLabel ?? event.zoneLabel,
          description: `Desvio necessário perto de ${event.zoneLabel}.`,
          zoneLabel: event.zoneLabel,
          targetId: event.targetId ?? this.activeIntention?.targetId ?? null,
          targetLabel: event.targetLabel,
          importance: 45,
          urgent: true,
        },
        'autonomy_event',
      );
      return;
    }
  }

  // --------------------------------------------------------------------------
  // Agendador contínuo (sem raciocínio pesado por frame)
  // --------------------------------------------------------------------------

  /**
   * Avança o agendador cognitivo a partir do tempo de simulação (`deltaSeconds`).
   * - Não executa raciocínio pesado a cada frame: apenas acumula tempo.
   * - Dispara pensamento leve, reflexão profunda ou ciclo reativo antecipado.
   * - Impede execução simultânea de ciclos (`isCycleRunning()`).
   * - Continua ativo durante a exploração e ausência de interação do jogador.
   */
  public tick(
    deltaSeconds: number,
    worldContext?: CognitiveWorldContext,
  ): Promise<CognitiveCycleResult> | null {
    if (worldContext) {
      this.lastWorldContext = { ...this.lastWorldContext, ...worldContext };
    }

    const dt = Number.isFinite(deltaSeconds) ? clamp(deltaSeconds, 0, 5) : 0;
    if (this.paused || dt <= 0) {
      return null;
    }

    this.simClockMs += dt * 1000;
    this.lightAccumulatorSec += dt;
    this.deepAccumulatorSec += dt;

    // Nunca dispara um ciclo paralelo se outro ainda estiver executando
    if (this.cycleInFlightPromise) {
      return null;
    }

    const hasUrgent = this.pendingTriggers.some((t) => t.urgent);
    const reactiveElapsedSec = (this.simClockMs - this.lastReactiveAtMs) / 1000;
    if (hasUrgent && reactiveElapsedSec >= this.minReactiveCooldownSec) {
      const urgentTrigger = this.pendingTriggers.find((t) => t.urgent)!;
      this.lastReactiveAtMs = this.simClockMs;
      return this.runCycle({
        kind: 'reactive',
        trigger: urgentTrigger.source,
      });
    }

    if (this.deepAccumulatorSec >= this.deepCycleIntervalSec) {
      this.deepAccumulatorSec = 0;
      this.lightAccumulatorSec = 0;
      return this.runCycle({
        kind: 'deep',
        trigger: 'scheduler_deep',
      });
    }

    if (this.lightAccumulatorSec >= this.lightCycleIntervalSec) {
      this.lightAccumulatorSec = 0;
      return this.runCycle({
        kind: 'light',
        trigger: 'scheduler_light',
      });
    }

    return null;
  }

  /**
   * Executa um ciclo cognitivo completo:
   * PERCEBER -> RECORDAR -> PENSAR -> DESEJAR -> PLANEJAR -> AGIR -> APRENDER
   */
  public runCycle(options: {
    kind?: CognitiveCycleKind;
    trigger?: CognitiveTriggerSource;
    force?: boolean;
  } = {}): Promise<CognitiveCycleResult> {
    const kind = options.kind ?? 'light';
    const trigger =
      options.trigger ??
      (kind === 'deep' ? 'scheduler_deep' : kind === 'reactive' ? 'world_event' : 'manual');

    if (this.paused && !options.force) {
      return Promise.resolve(this.skippedResult(kind, trigger, 'paused'));
    }

    if (this.cycleInFlightPromise) {
      return Promise.resolve(this.skippedResult(kind, trigger, 'already_running'));
    }

    const promise = this.executeCycleInternal(kind, trigger).finally(() => {
      if (this.cycleInFlightPromise === promise) {
        this.cycleInFlightPromise = null;
      }
    });

    this.cycleInFlightPromise = promise;
    return promise;
  }

  // --------------------------------------------------------------------------
  // Pipeline cognitivo de 7 estágios
  // --------------------------------------------------------------------------

  private async executeCycleInternal(
    kind: CognitiveCycleKind,
    trigger: CognitiveTriggerSource,
  ): Promise<CognitiveCycleResult> {
    const nextCycleNumber = this.cycleCount + 1;
    const result: CognitiveCycleResult = {
      cycleNumber: nextCycleNumber,
      kind,
      trigger,
      phasesExecuted: [...COGNITIVE_CYCLE_PHASES],
      processedEvents: [],
      thought: null,
      intention: null,
      createdGoalIds: [],
      updatedGoalIds: [],
      startedInvestigationIds: [],
      progressedInvestigationIds: [],
      completedInvestigationIds: [],
      raisedQuestionIds: [],
      answeredQuestionIds: [],
      learnedNotes: [],
      recordedMemoryNodeIds: [],
      updatedMemoryNodeIds: [],
      createdEdgeIds: [],
      recalledNodeIds: [],
      evolutionEvents: [],
      createdResearchNoteIds: [],
      updatedResearchNoteIds: [],
      concludedResearchNoteIds: [],
      reopenedResearchNoteIds: [],
    };

    // 1. PERCEBER: consome lote limitado de eventos pendentes + estado atual
    const batchTriggers = this.perceivePhase(kind);
    result.processedEvents = batchTriggers.map((t) => t.event);

    // 2. RECORDAR: consulta CocoMind + grafo de memória (nós e vizinhos)
    const memoryContext = this.rememberPhase(batchTriggers);
    const consultedNodes = memoryContext.relatedNodes.slice(0, 4);
    result.recalledNodeIds = consultedNodes.map((n) => n.id);
    if (consultedNodes.length > 0) {
      this.emitActivity('recalling', nextCycleNumber, {
        summary: `Consultando ${consultedNodes.map((n) => n.title).slice(0, 2).join(' e ')}`,
        recalledNodeIds: consultedNodes.map((n) => n.id),
        recalledNodeTitles: consultedNodes.map((n) => n.title),
      });
    }

    // 3. PENSAR: raciocínio central via porta unificada (local fallback por padrão)
    const thinkSummary =
      batchTriggers[0]?.event.title ??
      memoryContext.activeInvestigations[0]?.topic ??
      this.activeIntention?.summary ??
      'Organizando observações do bosque';
    this.emitActivity('thinking', nextCycleNumber, {
      summary: thinkSummary,
      recalledNodeIds: consultedNodes.map((n) => n.id),
      recalledNodeTitles: consultedNodes.map((n) => n.title),
    });

    const reasoning = await this.thinkPhase(
      nextCycleNumber,
      kind,
      trigger,
      batchTriggers,
      memoryContext,
    );

    this.cycleCount = nextCycleNumber;
    this.lastCycleAtMs = this.now();

    // Evita repetir pensamento/decisão idêntica na janela recente (a menos que haja evento novo ou transição real de estado/objetivo)
    const sig =
      reasoning.thoughtSignature ??
      `cycle:${kind}:${reasoning.thoughtText ?? reasoning.replyText ?? 'idle'}`;
    const lastSeenAtCycle = this.recentThoughtSignatures[sig];
    const isWakingDeferredGoal =
      reasoning.goalAction?.mode === 'advance' &&
      Boolean(reasoning.goalAction.goalId) &&
      memoryContext.activeGoals.some(
        (g) => g.id === reasoning.goalAction!.goalId && g.status === 'pending',
      );
    const isDuplicateThought =
      batchTriggers.length === 0 &&
      !isWakingDeferredGoal &&
      typeof lastSeenAtCycle === 'number' &&
      this.cycleCount - lastSeenAtCycle < this.thoughtDedupeWindowCycles;

    if (isDuplicateThought) {
      this.advanceIntentionAge();
      this.invalidateStaleIntention();
      result.skippedReason = 'cooldown_or_duplicate';
      result.intention = this.getActiveIntention();
      // Não repete o mesmo pensamento: nota o momento com uma frase leve nova,
      // sem repetir os efeitos colaterais do ciclo (objetivo/memória).
      const momentThought = this.recordLightThought(
        {
          kind: 'moment',
          label: this.lastWorldContext.currentTargetLabel ?? undefined,
          zoneLabel: this.lastWorldContext.zoneLabel,
          behaviorState: this.lastWorldContext.behaviorState,
          curiosityPercent: this.lastWorldContext.curiosityPercent,
        },
        { force: true, trigger, cycleKind: kind },
      );
      if (momentThought) result.thought = jsonClone(momentThought);
      this.emitActivity('thinking', nextCycleNumber, {
        summary: momentThought?.text ?? 'Observando o bosque em silêncio.',
        recalledNodeIds: consultedNodes.map((n) => n.id),
        recalledNodeTitles: consultedNodes.map((n) => n.title),
      });
      this.lastCycleResult = result;
      this.onCycleCompleted?.(jsonClone(result));
      return result;
    }

    this.recentThoughtSignatures[sig] = this.cycleCount;
    this.pruneOldSignatures();

    // 4. DESEJAR + 5. PLANEJAR: avalia emoções/interesses, prioriza investigações e gera objetivos
    const planOutcome = this.desireAndPlanPhase(reasoning, memoryContext, result);

    if (reasoning.hypothesis || reasoning.researchNoteAction?.hypothesis || reasoning.investigationAction?.hypothesis) {
      this.emitActivity('hypothesizing', nextCycleNumber, {
        summary:
          reasoning.hypothesis ??
          reasoning.researchNoteAction?.hypothesis ??
          reasoning.investigationAction?.hypothesis ??
          'Avaliando hipótese',
        recalledNodeIds: consultedNodes.map((n) => n.id),
        recalledNodeTitles: consultedNodes.map((n) => n.title),
        activeNoteId: planOutcome.relatedResearchNoteId,
        activeInvestigationId: planOutcome.relatedInvestigationId,
      });
    } else if (
      result.startedInvestigationIds.length > 0 ||
      result.progressedInvestigationIds.length > 0 ||
      (result.createdResearchNoteIds?.length ?? 0) > 0 ||
      (result.updatedResearchNoteIds?.length ?? 0) > 0
    ) {
      this.emitActivity('investigating', nextCycleNumber, {
        summary:
          reasoning.investigationAction?.topic ??
          reasoning.researchNoteAction?.title ??
          'Investigando pista ativa',
        recalledNodeIds: consultedNodes.map((n) => n.id),
        recalledNodeTitles: consultedNodes.map((n) => n.title),
        activeNoteId: planOutcome.relatedResearchNoteId,
        activeInvestigationId: planOutcome.relatedInvestigationId,
      });
    }

    // 6. AGIR: registra pensamento, atualiza intenção cognitiva para a autonomia e notifica caderninho
    this.actPhase(
      nextCycleNumber,
      kind,
      trigger,
      sig,
      reasoning,
      planOutcome.relatedGoalId,
      planOutcome.relatedInvestigationId,
      result,
    );

    // 7. APRENDER: consolida descobertas, responde perguntas, gera objetivos derivados e atualiza memória
    this.learnPhase(
      reasoning,
      memoryContext,
      batchTriggers,
      planOutcome.relatedResearchNoteId,
      planOutcome.relatedInvestigationId,
      result,
    );

    this.lastCycleResult = result;
    this.onCycleCompleted?.(jsonClone(result));
    return result;
  }

  private perceivePhase(kind: CognitiveCycleKind): PendingCognitiveTrigger[] {
    if (this.pendingTriggers.length === 0) return [];
    const maxBatch = kind === 'deep' ? 3 : 2;
    // Prioriza eventos urgentes primeiro mantendo ordem de chegada
    const urgent = this.pendingTriggers.filter((t) => t.urgent);
    const normal = this.pendingTriggers.filter((t) => !t.urgent);
    const ordered = [...urgent, ...normal];
    const selected = ordered.slice(0, maxBatch);
    const selectedIds = new Set(selected.map((t) => t.id));
    this.pendingTriggers = this.pendingTriggers.filter((t) => !selectedIds.has(t.id));

    for (const trig of selected) {
      if (trig.event.emotionalHint) {
        this.mind.nudgeEmotion(trig.event.emotionalHint, `perceive:${trig.event.kind}`);
      }
    }
    return selected;
  }

  private rememberPhase(batchTriggers: PendingCognitiveTrigger[]): CognitiveMemoryContext {
    const interests = this.mind.getInterests();
    const goals = this.mind.getGoals();
    const experiences = this.mind.getExperiences();

    const activeInvestigations = interests.investigations.filter((i) => i.status === 'active');
    const pausedInvestigations = interests.investigations.filter((i) => i.status === 'paused');
    const openQuestions = interests.openQuestions.filter((q) => q.status === 'open');
    const activeGoals = goals.filter((g) => g.status === 'active' || g.status === 'pending');
    const researchNotes = this.mind.getResearchNotes();

    const isConversationCycle = batchTriggers.some(
      (t) => t.event.kind === 'conversation' || t.event.metadata?.isPlayerDialogue === true,
    );

    const tokenSet = new Set<string>();
    for (const t of batchTriggers) {
      const eventText = [
        t.event.description,
        t.event.topic ?? '',
        t.event.title,
        t.event.zoneLabel ?? '',
        t.event.targetLabel ?? '',
      ]
        .filter(Boolean)
        .join(' ');
      for (const tok of extractQueryTokens(eventText)) {
        tokenSet.add(tok);
      }
      if (typeof t.event.metadata?.noteId === 'string') {
        const linkedNote = researchNotes.find((n) => n.id === t.event.metadata?.noteId);
        if (linkedNote) {
          for (const tok of extractQueryTokens(`${linkedNote.topic} ${linkedNote.title}`)) {
            tokenSet.add(tok);
          }
        }
      }
    }

    if (!isConversationCycle) {
      for (const inv of activeInvestigations) {
        for (const tok of extractQueryTokens(inv.topic)) {
          tokenSet.add(tok);
        }
      }
      for (const note of researchNotes.filter((n) => n.status !== 'concluida').slice(0, 3)) {
        for (const tok of extractQueryTokens(`${note.topic} ${note.title}`)) {
          tokenSet.add(tok);
        }
      }
      for (const interest of interests.current.slice(0, 3)) {
        for (const tok of extractQueryTokens(interest.topic)) {
          tokenSet.add(tok);
        }
      }
    }

    const directTokens = Array.from(tokenSet);
    const expandedTokens = expandSemanticQueryTokens(directTokens);

    let relatedNodes: MemoryNode[] = [];
    const neighborNodeMap = new Map<string, MemoryNode>();
    const relatedEdgeMap = new Map<string, MemoryEdge>();

    if (this.memoryRepository) {
      const allNodes = this.memoryRepository.getState().nodes;
      if (isConversationCycle) {
        if (directTokens.length > 0) {
          const matched = allNodes
            .map((node) => {
              const haystack = `${node.title} ${node.summary} ${node.tags.join(' ')}`;
              const match = scoreTextMatch(haystack, directTokens, expandedTokens);
              return { node, match };
            })
            .filter((entry) => entry.match.score > 0)
            .sort((a, b) => {
              const scoreA = a.match.score * 10 + a.node.importance;
              const scoreB = b.match.score * 10 + b.node.importance;
              return scoreB - scoreA;
            })
            .slice(0, 6);
          relatedNodes = matched.map((entry) => entry.node);
        }
      } else {
        const scored = allNodes
          .map((node) => {
            const haystack = `${node.title} ${node.summary} ${node.tags.join(' ')}`;
            const match = scoreTextMatch(haystack, directTokens, expandedTokens);
            return { node, score: node.importance + match.score };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 6);
        relatedNodes = scored.map((s) => s.node);
      }

      for (const node of relatedNodes.slice(0, 3)) {
        const trav = this.memoryRepository.getNeighbors(node.id);
        for (const n of trav.connectedNodes) {
          if (!relatedNodes.some((rn) => rn.id === n.id)) {
            neighborNodeMap.set(n.id, n);
          }
        }
        for (const edge of trav.edges) {
          relatedEdgeMap.set(edge.id, edge);
        }
      }
    }

    return {
      relatedNodes,
      neighborNodes: Array.from(neighborNodeMap.values()).slice(0, 6),
      relatedEdges: Array.from(relatedEdgeMap.values()).slice(0, 8),
      recentExperiences: experiences.slice(0, 8),
      activeInvestigations,
      pausedInvestigations,
      openQuestions,
      activeGoals,
      curiosities: interests.curiosities.slice(-6),
      currentInterests: interests.current.slice(0, 8),
      pastInterests: interests.pastInterests.slice(0, 6),
      researchNotes,
    };
  }

  private async thinkPhase(
    cycleNumber: number,
    cycleKind: CognitiveCycleKind,
    trigger: CognitiveTriggerSource,
    pendingEvents: PendingCognitiveTrigger[],
    memoryContext: CognitiveMemoryContext,
  ): Promise<CentralReasoningResponse> {
    const request: CentralReasoningRequest = {
      cycleNumber,
      cycleKind,
      trigger,
      mindState: this.mind.getState(),
      memoryContext,
      pendingEvents,
      worldContext: { ...this.lastWorldContext },
      activeIntention: this.getActiveIntention(),
      recentThoughtSignatures: { ...this.recentThoughtSignatures },
      recentThoughtTexts: this.recentThoughts.slice(0, 6).map((t) => t.text),
      currentFocusGoalId: this.currentFocusGoalId,
      focusCommitmentCycles: this.focusCommitmentCycles,
      blockedGoalCounts: { ...this.blockedGoalCounts },
      blockedTargetCounts: { ...this.blockedTargetCounts },
      boardTracker: { ...this.boardTracker },
    };

    try {
      const rawResponse = await this.intelligencePort.reasonCycle(request);
      if (this.intelligencePort.mode === 'external-ai') {
        const sanitized = sanitizeCentralReasoningResponse(rawResponse, request);
        if (!sanitized.thoughtText && !sanitized.replyText && !sanitized.intention) {
          return new LocalRuleBasedIntelligence().reasonCycle(request);
        }
        return sanitized;
      }
      return rawResponse ?? {};
    } catch {
      // Resiliência: se um adaptador externo falhar, fallback local assume sem travar
      if (this.intelligencePort.mode !== 'local-fallback') {
        return new LocalRuleBasedIntelligence().reasonCycle(request);
      }
      return {};
    }
  }

  private desireAndPlanPhase(
    reasoning: CentralReasoningResponse,
    memoryContext: CognitiveMemoryContext,
    result: CognitiveCycleResult,
  ): { relatedGoalId?: string; relatedInvestigationId?: string; relatedResearchNoteId?: string } {
    let relatedGoalId: string | undefined;
    let relatedInvestigationId: string | undefined;
    let relatedResearchNoteId: string | undefined;

    // Curiosidade nova (evitando duplicata exata entre curiosidades recentes)
    if (reasoning.newCuriosity && reasoning.newCuriosity.topic.trim()) {
      const topicLower = reasoning.newCuriosity.topic.trim().toLowerCase();
      const exists = memoryContext.curiosities.some(
        (c) =>
          c.topic.toLowerCase() === topicLower &&
          c.status !== 'answered' &&
          c.status !== 'set-aside',
      );
      if (!exists) {
        this.mind.sparkCuriosity({
          topic: reasoning.newCuriosity.topic,
          context: reasoning.newCuriosity.context,
          importance: reasoning.newCuriosity.importance,
        });
      }
    }

    // Pergunta aberta nova (evitando duplicata)
    if (reasoning.newQuestion && reasoning.newQuestion.question.trim()) {
      const qLower = reasoning.newQuestion.question.trim().toLowerCase();
      const alreadyOpen = memoryContext.openQuestions.some(
        (q) => q.question.toLowerCase() === qLower,
      );
      if (!alreadyOpen) {
        const createdQ = this.mind.addOpenQuestion({
          question: reasoning.newQuestion.question,
          context: reasoning.newQuestion.context,
          importance: reasoning.newQuestion.importance,
        });
        result.raisedQuestionIds.push(createdQ.id);
      }
    }

    // Investigação: iniciar, avançar, pausar ou concluir sem duplicar tópico ativo ou repetir concluída
    if (reasoning.investigationAction) {
      const invAct = reasoning.investigationAction;
      const candidatePool = [
        ...memoryContext.activeInvestigations,
        ...memoryContext.pausedInvestigations,
      ];
      const existingInv =
        (invAct.investigationId
          ? candidatePool.find((i) => i.id === invAct.investigationId)
          : undefined) ??
        candidatePool.find(
          (i) => i.topic.toLowerCase() === invAct.topic.trim().toLowerCase(),
        );

      const alreadyCompletedTopic =
        !existingInv && hasCompletedInvestigationForTopic(invAct.topic, this.mind.getState());

      if (invAct.mode === 'start' && !existingInv && !alreadyCompletedTopic) {
        const started = this.mind.startInvestigation({
          topic: invAct.topic,
          question: invAct.question ?? `O que explica ${invAct.topic}?`,
          hypothesis: invAct.hypothesis ?? reasoning.hypothesis,
        });
        if (invAct.finding) {
          this.mind.addInvestigationFinding(started.id, invAct.finding);
        }
        const initialProgress = clamp(invAct.progressDelta ?? 20, 0, 45);
        if (initialProgress > started.progress) {
          this.mind.updateInvestigation(started.id, { progress: initialProgress });
        }
        relatedInvestigationId = started.id;
        result.startedInvestigationIds.push(started.id);
        this.mind.addInterest({
          topic: invAct.topic,
          context: invAct.question ?? reasoning.thoughtText ?? invAct.topic,
          importance: 65,
        });
      } else if (existingInv) {
        relatedInvestigationId = existingInv.id;
        if (invAct.mode === 'pause') {
          this.mind.updateInvestigation(existingInv.id, { status: 'paused' });
          result.progressedInvestigationIds.push(existingInv.id);
        } else {
          if (existingInv.status === 'paused') {
            this.mind.updateInvestigation(existingInv.id, { status: 'active' });
          }
          let totalFindings = existingInv.findings.length;
          if (invAct.finding) {
            this.mind.addInvestigationFinding(existingInv.id, invAct.finding);
            totalFindings += 1;
          }
          const delta = invAct.progressDelta ?? 12;
          const nextProgress = clamp(existingInv.progress + delta, 0, 100);
          // Só conclui se houver observações/achados suficientes registrados (>= 2)
          const eligibleToComplete = totalFindings >= 2 && nextProgress >= 68;
          if ((invAct.mode === 'complete' && totalFindings >= 1) || eligibleToComplete) {
            if (invAct.hypothesis) {
              this.mind.updateInvestigation(existingInv.id, { hypothesis: invAct.hypothesis });
            }
            this.mind.completeInvestigation(existingInv.id);
            result.completedInvestigationIds.push(existingInv.id);
          } else {
            this.mind.updateInvestigation(existingInv.id, {
              hypothesis: invAct.hypothesis ?? existingInv.hypothesis,
              progress: Math.min(95, nextProgress),
            });
            result.progressedInvestigationIds.push(existingInv.id);
          }
        }
      }
    }

    // Objetivos: criar, avançar, adiar, concluir ou abandonar mantendo teto saudável
    if (reasoning.goalAction) {
      const gAct = reasoning.goalAction;
      const existingGoal = gAct.goalId
        ? memoryContext.activeGoals.find((g) => g.id === gAct.goalId) ??
          this.mind.getGoals().find((g) => g.id === gAct.goalId && (g.status === 'active' || g.status === 'pending'))
        : gAct.description
          ? memoryContext.activeGoals.find(
              (g) => g.description.toLowerCase() === gAct.description!.trim().toLowerCase(),
            )
          : undefined;

      if (gAct.mode === 'create' && gAct.description) {
        if (existingGoal) {
          relatedGoalId = existingGoal.id;
          const nextProgress = clamp(existingGoal.progress + (gAct.progressDelta ?? 10), 0, 99);
          this.mind.updateGoal(existingGoal.id, { status: 'active', progress: nextProgress });
          result.updatedGoalIds.push(existingGoal.id);
        } else {
          this.enforceActiveGoalCap(memoryContext.activeGoals);
          const created = this.mind.createGoal({
            description: gAct.description,
            reason: gAct.reason ?? 'Iniciativa do ciclo cognitivo',
            priority: gAct.priority ?? 64,
            relatedInvestigationId,
          });
          relatedGoalId = created.id;
          result.createdGoalIds.push(created.id);
        }
      } else if (existingGoal) {
        if (gAct.mode === 'complete') {
          this.mind.completeGoal(existingGoal.id);
          result.updatedGoalIds.push(existingGoal.id);
          if (this.currentFocusGoalId === existingGoal.id) {
            this.currentFocusGoalId = null;
            this.focusCommitmentCycles = 0;
          }
          if (this.activeIntention?.goalId === existingGoal.id) {
            this.activeIntention = null;
          }
        } else if (gAct.mode === 'abandon') {
          this.mind.abandonGoal(existingGoal.id, gAct.reason);
          result.updatedGoalIds.push(existingGoal.id);
          if (this.currentFocusGoalId === existingGoal.id) {
            this.currentFocusGoalId = null;
            this.focusCommitmentCycles = 0;
          }
          if (this.activeIntention?.goalId === existingGoal.id) {
            this.activeIntention = null;
          }
        } else if (gAct.mode === 'defer') {
          this.mind.updateGoal(existingGoal.id, {
            status: 'pending',
            reason: gAct.reason ?? existingGoal.reason,
          });
          result.updatedGoalIds.push(existingGoal.id);
          if (this.currentFocusGoalId === existingGoal.id) {
            this.currentFocusGoalId = null;
            this.focusCommitmentCycles = 0;
          }
          if (this.activeIntention?.goalId === existingGoal.id) {
            this.activeIntention = null;
          }
        } else if (gAct.mode === 'advance') {
          const nextProgress = clamp(existingGoal.progress + (gAct.progressDelta ?? 18), 0, 100);
          if (nextProgress >= 100) {
            this.mind.completeGoal(existingGoal.id);
            if (this.currentFocusGoalId === existingGoal.id) {
              this.currentFocusGoalId = null;
            }
          } else {
            relatedGoalId = existingGoal.id;
            this.mind.updateGoal(existingGoal.id, {
              status: 'active',
              progress: nextProgress,
              relatedInvestigationId: relatedInvestigationId ?? existingGoal.relatedInvestigationId,
            });
          }
          result.updatedGoalIds.push(existingGoal.id);
        }
      }
    }

    if (!relatedGoalId && relatedInvestigationId) {
      const linkedGoal = this.mind
        .getGoals()
        .find((g) => g.status === 'active' && g.relatedInvestigationId === relatedInvestigationId);
      if (linkedGoal) relatedGoalId = linkedGoal.id;
    }

    if (!relatedGoalId && reasoning.intention) {
      const needle = (reasoning.intention.topicHint ?? reasoning.intention.summary)
        .trim()
        .toLowerCase();
      if (needle) {
        const matchedActive = this.mind
          .getGoals()
          .find(
            (g) =>
              g.status === 'active' &&
              (g.description.toLowerCase() === needle ||
                g.description.toLowerCase().includes(needle) ||
                needle.includes(g.description.toLowerCase())),
          );
        if (matchedActive) relatedGoalId = matchedActive.id;
      }
    }

    // Caderno Autônomo de Pesquisas: criar, estudar, registrar evidência, concluir (com prova >= 2) ou reabrir
    if (reasoning.researchNoteAction) {
      const rna = reasoning.researchNoteAction;
      const existingNotes = this.mind.getResearchNotes();
      const topicLower = (rna.topic ?? rna.title ?? '').trim().toLowerCase();
      const existingNote =
        (rna.noteId ? existingNotes.find((n) => n.id === rna.noteId) : undefined) ??
        (topicLower
          ? existingNotes.find(
              (n) =>
                n.topic.toLowerCase() === topicLower ||
                n.title.toLowerCase() === topicLower,
            )
          : undefined);

      const matchingGraphNode = this.findRelevantGraphNodeForTopic(
        rna.topic ?? rna.title ?? '',
        memoryContext,
      );

      if (rna.mode === 'create' && (!existingNote || existingNote.status === 'concluida')) {
        const noteTopic = (rna.topic ?? rna.title ?? 'Descoberta no bosque').trim();
        const created = this.mind.createResearchNote({
          title: rna.title ?? `Pesquisa: ${noteTopic}`,
          mainQuestion: rna.mainQuestion ?? `O que explica ${noteTopic}?`,
          topic: noteTopic,
          curiosityReason:
            rna.curiosityReason ??
            reasoning.thoughtText ??
            'Curiosidade despertada durante a exploração.',
          status: rna.nextStatus ?? 'duvida_aberta',
          targetId:
            rna.targetId !== undefined
              ? rna.targetId
              : inferTargetIdFromText(`${noteTopic} ${rna.mainQuestion ?? ''}`),
          observations: rna.observation ? [rna.observation] : [],
          knownFacts: rna.knownFact ? [rna.knownFact] : [],
          openGaps: rna.openGap ? [rna.openGap] : [],
          hypotheses: rna.hypothesis ? [rna.hypothesis] : [],
          evidence: rna.evidence ? [rna.evidence] : [],
          linkedMemoryNodeIds: matchingGraphNode ? [matchingGraphNode.id] : [],
          linkedInvestigationIds: relatedInvestigationId ? [relatedInvestigationId] : [],
          linkedGoalIds: relatedGoalId ? [relatedGoalId] : [],
        });
        relatedResearchNoteId = created.id;
        result.createdResearchNoteIds?.push(created.id);
      } else if (existingNote) {
        if (rna.mode === 'reopen') {
          const reopened = this.mind.reopenResearchNote(
            existingNote.id,
            rna.openGap ?? rna.observation ?? 'Nova pista mudou a interpretação anterior.',
            rna.evidence ?? rna.observation,
            rna.evidence ? 'evidence' : 'observation',
          );
          if (reopened) {
            if (matchingGraphNode || relatedInvestigationId || relatedGoalId || rna.hypothesis) {
              this.mind.updateResearchNote(reopened.id, {
                addHypothesis: rna.hypothesis,
                linkedMemoryNodeId: matchingGraphNode?.id,
                linkedInvestigationId: relatedInvestigationId,
                linkedGoalId: relatedGoalId,
              });
            }
            relatedResearchNoteId = reopened.id;
            result.reopenedResearchNoteIds?.push(reopened.id);
          }
        } else {
          const updated = this.mind.updateResearchNote(existingNote.id, {
            title: rna.title,
            mainQuestion: rna.mainQuestion,
            topic: rna.topic,
            curiosityReason: rna.curiosityReason,
            targetId: rna.targetId,
            addObservation: rna.observation,
            addKnownFact: rna.knownFact,
            addOpenGap: rna.openGap,
            resolveOpenGap: rna.resolveGap,
            addHypothesis: rna.hypothesis,
            addEvidence: rna.evidence,
            conclusion: rna.conclusion,
            status:
              rna.mode === 'conclude'
                ? 'concluida'
                : rna.mode === 'plan_experiment'
                  ? rna.nextStatus ?? 'aguardando_observacao'
                  : rna.nextStatus,
            linkedMemoryNodeId: matchingGraphNode?.id,
            linkedInvestigationId: relatedInvestigationId,
            linkedGoalId: relatedGoalId,
            studiedNow: true,
          });
          if (updated) {
            relatedResearchNoteId = updated.id;
            if (updated.status === 'concluida' && existingNote.status !== 'concluida') {
              result.concludedResearchNoteIds?.push(updated.id);
            } else {
              result.updatedResearchNoteIds?.push(updated.id);
            }
          }
        }
      }
    } else if (relatedInvestigationId) {
      // Sincronização automática: se investigação pausou ou concluiu sem researchNoteAction explícito, atualiza ou cria nota
      const inv = this.mind
        .getInterests()
        .investigations.find((i) => i.id === relatedInvestigationId);
      if (inv && (inv.status === 'paused' || inv.status === 'completed' || inv.findings.length > 0)) {
        const matchedNote = this.mind
          .getResearchNotes()
          .find((n) => n.topic.toLowerCase() === inv.topic.toLowerCase());
        const latestFinding = inv.findings[inv.findings.length - 1];
        if (matchedNote) {
          const updated = this.mind.updateResearchNote(matchedNote.id, {
            addEvidence: latestFinding,
            addHypothesis: inv.hypothesis,
            status:
              inv.status === 'completed' && matchedNote.evidence.length + (latestFinding ? 1 : 0) >= 2
                ? 'concluida'
                : inv.status === 'paused'
                  ? 'aguardando_observacao'
                  : undefined,
            linkedInvestigationId: inv.id,
            linkedGoalId: relatedGoalId,
          });
          if (updated) {
            relatedResearchNoteId = updated.id;
            result.updatedResearchNoteIds?.push(updated.id);
          }
        } else if (inv.status === 'paused') {
          const created = this.mind.createResearchNote({
            title: `Investigação pendente: ${inv.topic}`,
            mainQuestion: inv.question,
            topic: inv.topic,
            curiosityReason: 'Investigação pausada aguardando retomada e novas evidências.',
            status: 'aguardando_observacao',
            targetId: inferTargetIdFromText(inv.topic),
            hypotheses: inv.hypothesis ? [inv.hypothesis] : [],
            evidence: inv.findings,
            linkedInvestigationIds: [inv.id],
            linkedGoalIds: relatedGoalId ? [relatedGoalId] : [],
          });
          relatedResearchNoteId = created.id;
          result.createdResearchNoteIds?.push(created.id);
        }
      }
    }

    return { relatedGoalId, relatedInvestigationId, relatedResearchNoteId };
  }

  private actPhase(
    cycleNumber: number,
    kind: CognitiveCycleKind,
    trigger: CognitiveTriggerSource,
    signature: string,
    reasoning: CentralReasoningResponse,
    relatedGoalId: string | undefined,
    relatedInvestigationId: string | undefined,
    result: CognitiveCycleResult,
  ): void {
    const isPlayerDialogueCycle = result.processedEvents.some(
      (ev) => ev.metadata?.isPlayerDialogue === true,
    );

    if (!isPlayerDialogueCycle) {
      this.advanceIntentionAge();
      this.invalidateStaleIntention();
    }

    if (reasoning.intention) {
      const targetId =
        reasoning.intention.targetId !== undefined
          ? reasoning.intention.targetId
          : inferTargetIdFromText(reasoning.intention.topicHint ?? reasoning.intention.summary);
      const nextIntention: CognitiveIntention = {
        id: this.nextId('intention'),
        type: reasoning.intention.type,
        summary: reasoning.intention.summary,
        reason: reasoning.intention.reason,
        priority: clamp(reasoning.intention.priority, 0, 100),
        targetId,
        topicHint: reasoning.intention.topicHint,
        zoneHint: reasoning.intention.zoneHint,
        goalId: relatedGoalId,
        investigationId: relatedInvestigationId,
        createdAt: this.isoNow(),
        expiresAfterCycles: Math.max(1, reasoning.intention.expiresAfterCycles ?? 3),
        cyclesElapsed: 0,
        allowRevisit: reasoning.intention.allowRevisit,
      };
      this.activeIntention = nextIntention;
      if (relatedGoalId) {
        if (this.currentFocusGoalId === relatedGoalId) {
          this.focusCommitmentCycles += 1;
        } else {
          this.currentFocusGoalId = relatedGoalId;
          this.focusCommitmentCycles = 1;
        }
      }
      result.intention = jsonClone(nextIntention);
      this.onIntentionChanged?.(jsonClone(nextIntention));
    } else {
      result.intention = this.getActiveIntention();
    }

    if (isPlayerDialogueCycle) {
      const reply = reasoning.replyText?.trim() || reasoning.thoughtText?.trim() || undefined;
      if (reply) {
        result.conversationReply = reply;
      }
      if (reasoning.conversationKnowledgeBasis) {
        result.conversationKnowledgeBasis = reasoning.conversationKnowledgeBasis;
      }
    }

    if (reasoning.thoughtText && reasoning.thoughtText.trim()) {
      const trimmedThought = reasoning.thoughtText.trim();
      const shouldEmitThought =
        !isPlayerDialogueCycle || trimmedThought !== result.conversationReply;
      if (shouldEmitThought) {
        const thought: CognitiveThought = {
          id: this.nextId('thought'),
          signature,
          cycleNumber,
          cycleKind: kind,
          trigger,
          text: trimmedThought,
          hypothesis: reasoning.hypothesis,
          questionRaised: reasoning.newQuestion?.question,
          relatedTopic:
            reasoning.intention?.topicHint ??
            reasoning.investigationAction?.topic ??
            reasoning.newCuriosity?.topic,
          relatedGoalId,
          relatedInvestigationId,
          createdAt: this.isoNow(),
        };
        if (!isPlayerDialogueCycle) {
          this.recentThoughts.unshift(thought);
          if (this.recentThoughts.length > this.maxRecentThoughts) {
            this.recentThoughts.length = this.maxRecentThoughts;
          }
        }
        result.thought = jsonClone(thought);

        if (this.notebookPort && !isPlayerDialogueCycle && (kind === 'deep' || kind === 'reactive')) {
          void Promise.resolve(
            this.notebookPort.record({
              kind: thought.questionRaised ? 'question' : 'thought',
              text: thought.text,
              context: thought.relatedTopic,
              at: thought.createdAt,
            }),
          ).catch(() => undefined);
        }

        this.onThoughtGenerated?.(jsonClone(thought), jsonClone(result));
      }
    }
  }

  private learnPhase(
    reasoning: CentralReasoningResponse,
    memoryContext: CognitiveMemoryContext,
    batchTriggers: PendingCognitiveTrigger[],
    relatedResearchNoteId: string | undefined,
    relatedInvestigationId: string | undefined,
    result: CognitiveCycleResult,
  ): void {
    const associatedPairs: CognitiveAssociatedPair[] = [];
    const createdAt = this.isoNow();
    const parsedDate = new Date(createdAt);
    const pad2 = (n: number): string => String(n).padStart(2, '0');
    const hasValidDate = !Number.isNaN(parsedDate.getTime());
    const hhmm = hasValidDate
      ? `${pad2(parsedDate.getHours())}:${pad2(parsedDate.getMinutes())}`
      : createdAt.slice(11, 16);
    const hhmmss = hasValidDate
      ? `${hhmm}:${pad2(parsedDate.getSeconds())}`
      : createdAt.slice(11, 19);

    const ensureSemanticEdge = (
      sourceId: string,
      targetId: string,
      relation: MemoryEdgeRelation,
      weight = 0.8,
    ): MemoryEdge | null => {
      if (!this.memoryRepository || !sourceId || !targetId || sourceId === targetId) return null;
      const graph = this.memoryRepository.getState();
      const sourceNode = graph.nodes.find((n) => n.id === sourceId);
      const targetNode = graph.nodes.find((n) => n.id === targetId);
      if (!sourceNode || !targetNode) return null;

      const exists = graph.edges.some(
        (e) =>
          (e.sourceId === sourceId && e.targetId === targetId && e.relation === relation) ||
          (relation === 'ASSOCIATED_WITH' &&
            e.sourceId === targetId &&
            e.targetId === sourceId &&
            e.relation === relation),
      );
      if (exists) return null;

      const edge: MemoryEdge = {
        id: this.nextId('cog-edge'),
        explorerId: this.explorerId,
        sourceId,
        targetId,
        relation,
        weight,
        createdAt,
      };
      this.memoryRepository.addEdge(edge);
      result.createdEdgeIds?.push(edge.id);
      associatedPairs.push({
        sourceId,
        targetId,
        sourceTitle: sourceNode.title,
        targetTitle: targetNode.title,
        relation,
      });
      this.recordEvolutionEvent(result, {
        kind: 'edge_created',
        title: `Conexão: ${sourceNode.title} → ${targetNode.title}`,
        summary: `Relação ${relation} ligou "${sourceNode.title}" a "${targetNode.title}".`,
        edgeId: edge.id,
        relatedNodeIds: [sourceId, targetId],
      });
      return edge;
    };

    const upsertRealNode = (
      nodeInput: Omit<MemoryNode, 'explorerId' | 'timestampLabel' | 'createdAt'>,
      reasonSummary?: string,
    ): { node: MemoryNode; created: boolean } | null => {
      if (!this.memoryRepository) return null;
      const allNodes = this.memoryRepository.getState().nodes;
      const existingByTitle = findMatchingDuplicateNode(allNodes, nodeInput);

      const finalNode: MemoryNode = {
        ...nodeInput,
        id: existingByTitle ? existingByTitle.id : nodeInput.id,
        explorerId: this.explorerId,
        title: nodeInput.title.trim(),
        summary: nodeInput.summary.trim(),
        timestampLabel: hhmmss,
        tags: Array.from(new Set([...(existingByTitle?.tags ?? []), ...nodeInput.tags.filter(Boolean)])),
        metadata: {
          ...(existingByTitle?.metadata ?? {}),
          ...nodeInput.metadata,
        },
        createdAt: existingByTitle?.createdAt ?? createdAt,
      };

      const changed =
        !existingByTitle ||
        existingByTitle.summary !== finalNode.summary ||
        JSON.stringify(existingByTitle.metadata) !== JSON.stringify(finalNode.metadata);

      if (!changed) {
        return { node: existingByTitle, created: false };
      }

      this.memoryRepository.addNode(finalNode);
      if (existingByTitle) {
        result.updatedMemoryNodeIds?.push(finalNode.id);
        this.recordEvolutionEvent(result, {
          kind: 'node_updated',
          title: `Ideia atualizada: ${finalNode.title}`,
          summary: reasonSummary ?? finalNode.summary,
          nodeId: finalNode.id,
          relatedNodeIds: [finalNode.id],
        });
        return { node: finalNode, created: false };
      } else {
        result.recordedMemoryNodeIds.push(finalNode.id);
        this.recordEvolutionEvent(result, {
          kind: 'node_created',
          title: finalNode.title,
          summary: reasonSummary ?? finalNode.summary,
          nodeId: finalNode.id,
          relatedNodeIds: [finalNode.id],
        });
        return { node: finalNode, created: true };
      }
    };

    // 1. Responder pergunta aberta se o raciocínio concluiu resposta
    if (reasoning.answeredQuestion) {
      const q = memoryContext.openQuestions.find(
        (item) => item.id === reasoning.answeredQuestion!.questionId,
      );
      if (q && q.status === 'open') {
        this.mind.answerOpenQuestion(q.id, reasoning.answeredQuestion.answer);
        result.answeredQuestionIds.push(q.id);
        result.learnedNotes.push(
          `Pergunta respondida: "${q.question}" -> ${reasoning.answeredQuestion.answer}`,
        );
      }
    }

    // 2. Quando investigação concluiu neste ciclo, gera novo objetivo de desdobramento se ainda não existir
    if (result.completedInvestigationIds.length > 0 && result.createdGoalIds.length === 0) {
      const finishedInvId = result.completedInvestigationIds[0];
      const finishedInv = this.mind
        .getInterests()
        .investigations.find((i) => i.id === finishedInvId);
      if (finishedInv) {
        const followUp = this.mind.createGoal({
          description: `Aplicar descobertas de "${finishedInv.topic}" em novas áreas`,
          reason: `Aprendizado gerado após concluir investigação sobre ${finishedInv.topic}`,
          priority: 66,
          relatedInvestigationId: finishedInv.id,
        });
        result.createdGoalIds.push(followUp.id);
        result.learnedNotes.push(
          `Investigação concluída gerou novo objetivo: ${followUp.description}`,
        );
      }
    }

    // 3. Experiência estruturada de aprendizado (apenas para aprendizados reais, ex. conversa/experimento)
    if (reasoning.learningExperience) {
      const le = reasoning.learningExperience;
      this.mind.recordExperience({
        type: le.type,
        description: le.description,
        importance: clamp(le.importance, 0, 100),
        intensity: clamp(le.intensity, 0, 100),
        location: le.location,
        involvedObject: le.involvedObject,
        involvedCharacter: le.involvedCharacter,
        interestTopic: le.topic,
      });
      result.learnedNotes.push(le.description);
    }

    let primaryCycleNodeId: string | undefined;
    const isPlayerDialogueCycle = batchTriggers.some(
      (t) => t.event.metadata?.isPlayerDialogue === true,
    );
    const hasConversationOrExperimentTrigger = batchTriggers.some(
      (t) => t.event.kind === 'conversation' || t.event.kind === 'experiment',
    );
    const hasActiveResearchContext = Boolean(
      relatedInvestigationId ||
        relatedResearchNoteId ||
        result.startedInvestigationIds.length > 0 ||
        result.progressedInvestigationIds.length > 0 ||
        result.completedInvestigationIds.length > 0 ||
        (result.createdResearchNoteIds?.length ?? 0) > 0 ||
        (result.updatedResearchNoteIds?.length ?? 0) > 0 ||
        (result.concludedResearchNoteIds?.length ?? 0) > 0,
    );

    // 4. Registrar nó + arestas relevantes do insight principal no grafo de memória
    if (this.persistNodesToGraph && this.memoryRepository && reasoning.memoryInsight) {
      const insight = reasoning.memoryInsight;
      const allNodes = this.memoryRepository.getState().nodes;
      const insightImportance = clamp(
        (batchTriggers[0]?.event.importance ??
          (insight.nodeType === 'knowledge'
            ? 84
            : result.kind === 'deep'
              ? 75
              : 62)) / 100,
        0.2,
        1,
      );
      const insightWorthiness = evaluateMemoryNodeWorthiness(
        {
          type: insight.nodeType,
          title: insight.title,
          summary: insight.summary,
          tags: insight.tags,
          importance: insightImportance,
          metadata: {
            source: 'cognitive_engine',
            cycleKind: result.kind,
          },
        },
        {
          existingNodes: allNodes,
          isRoutineAutonomyEvent:
            batchTriggers.length > 0 &&
            batchTriggers.every((t) => t.event.metadata?.isRoutineAutonomyEvent === true),
          isPlayerDialogue: isPlayerDialogueCycle,
          hasConversationOrExperimentTrigger,
          hasActiveResearchContext,
          hasConcreteFinding:
            insight.nodeType === 'discovery' ||
            insight.nodeType === 'knowledge' ||
            insight.nodeType === 'investigation',
        },
      );

      if (!insightWorthiness.shouldPersist) {
        if (insightWorthiness.tier === 'routine_event') {
          this.recordOperationalActivity({
            category: insightWorthiness.routineCategory ?? 'evento_autonomia',
            title: insight.title.trim(),
            summary: insight.summary.trim(),
            source: 'cognitive_thought',
          });
        }
      } else {
        const duplicateNode = findMatchingDuplicateNode(allNodes, {
          type: insight.nodeType,
          title: insight.title,
          summary: insight.summary,
          tags: insight.tags,
        });

        if (!duplicateNode) {
          const nodeId = this.nextId('cog-node');
          const node: MemoryNode = {
            id: nodeId,
            explorerId: this.explorerId,
            type: insight.nodeType,
            title: insight.title.trim(),
            summary: insight.summary.trim(),
            timestampLabel: hhmmss,
            importance: insightImportance,
            tags: Array.from(new Set(insight.tags.filter(Boolean))),
            metadata: {
              source: 'cognitive_engine',
              cycleNumber: result.cycleNumber,
              cycleKind: result.kind,
            },
            createdAt,
          };
          this.memoryRepository.addNode(node);
          result.recordedMemoryNodeIds.push(node.id);
          primaryCycleNodeId = node.id;
          this.recordEvolutionEvent(result, {
            kind: 'node_created',
            title: node.title,
            summary: node.summary,
            nodeId: node.id,
            relatedNodeIds: [node.id],
          });

          const targetLinks = insight.linkToNodeIds ?? [];
          const relation: MemoryEdgeRelation =
            insight.nodeType === 'discovery'
              ? 'DISCOVERED_FROM'
              : insight.nodeType === 'knowledge'
                ? 'LEARNED'
                : 'TRIGGERED_THOUGHT';

          for (const targetId of targetLinks) {
            ensureSemanticEdge(targetId, node.id, relation, 0.8);
          }

          if (
            this.memoryRepository.addDiaryEntry &&
            (insight.nodeType === 'discovery' ||
              insight.nodeType === 'knowledge' ||
              insight.nodeType === 'investigation' ||
              result.completedInvestigationIds.length > 0)
          ) {
            const isCompleted = result.completedInvestigationIds.length > 0;
            const diaryEntry: DiaryEntry = {
              id: `diary-${node.id}`,
              timeLabel: hhmm,
              category: isCompleted
                ? 'Investigação Concluída'
                : insight.nodeType === 'knowledge'
                  ? 'Aprendizado'
                  : 'Descoberta 3D',
              badgeLabel: isCompleted
                ? 'Investigação'
                : insight.nodeType === 'knowledge'
                  ? 'Conhecimento'
                  : 'Descoberta',
              badgeTone: isCompleted ? 'secondary' : insight.nodeType === 'knowledge' ? 'tertiary' : 'primary',
              icon: isCompleted ? 'fact_check' : insight.nodeType === 'knowledge' ? 'psychology' : 'explore',
              description: `${node.title}: ${node.summary}`,
              linkedNodeId: node.id,
            };
            void this.memoryRepository.addDiaryEntry(diaryEntry);
          }
        } else {
          primaryCycleNodeId = duplicateNode.id;
        }
      }
    } else if (
      this.persistNodesToGraph &&
      this.memoryRepository?.addDiaryEntry &&
      result.completedInvestigationIds.length > 0
    ) {
      const completedInv = this.mind
        .getInterests()
        .investigations.find((inv) => inv.id === result.completedInvestigationIds[0]);
      if (completedInv) {
        const lastFinding =
          completedInv.findings[completedInv.findings.length - 1] ?? completedInv.question;
        void this.memoryRepository.addDiaryEntry({
          id: `diary-inv-${completedInv.id}`,
          timeLabel: hhmm,
          category: 'Investigação Concluída',
          badgeLabel: 'Investigação',
          badgeTone: 'secondary',
          icon: 'fact_check',
          description: `${completedInv.topic}: ${lastFinding}`,
          linkedNodeId: '',
        });
      }
    }

    // 4b. Espelhar eventos cognitivos reais no grafo (observação relevante, descoberta, dúvida, hipótese, investigação, conclusão)
    if (this.persistNodesToGraph && this.memoryRepository) {
      const eventTrigger = batchTriggers.find(
        (t) =>
          (t.event.kind === 'discovery' || t.event.kind === 'observation') &&
          t.event.title !== 'Início de descanso' &&
          t.event.metadata?.isRoutineAutonomyEvent !== true,
      );
      if (eventTrigger && !primaryCycleNodeId) {
        const ev = eventTrigger.event;
        const evTitle = ev.title.trim();
        const evNodeId = `ev-${ev.kind}-${this.slugifyKey(evTitle)}`;
        const evType = ev.kind === 'discovery' ? 'discovery' : 'observation';
        const evImportance = clamp((ev.importance ?? 62) / 100, 0.25, 1);
        const evWorthiness = evaluateMemoryNodeWorthiness(
          {
            id: evNodeId,
            type: evType,
            title: evTitle,
            summary: ev.description,
            tags: [ev.kind === 'discovery' ? 'descoberta' : 'observação', ev.zoneLabel ?? 'bosque'].filter(Boolean),
            importance: evImportance,
            metadata: ev.metadata,
          },
          {
            existingNodes: this.memoryRepository.getState().nodes,
            isRoutineAutonomyEvent: ev.metadata?.isRoutineAutonomyEvent === true,
            isPlayerDialogue: ev.metadata?.isPlayerDialogue === true,
            hasConversationOrExperimentTrigger,
            hasActiveResearchContext: Boolean(
              hasActiveResearchContext || ev.metadata?.noteId || ev.metadata?.purposefulInvestigation,
            ),
            hasConcreteFinding: ev.kind === 'discovery',
          },
        );
        if (!evWorthiness.shouldPersist) {
          this.recordOperationalActivity({
            category: evWorthiness.routineCategory ?? 'observacao_rotineira',
            title: evTitle,
            summary: ev.description,
            zoneLabel: ev.zoneLabel,
            targetId: ev.targetId,
            source: 'autonomy',
          });
        } else {
          const evOutcome = upsertRealNode({
            id: evNodeId,
            type: evType,
            title: evTitle,
            summary: ev.description,
            importance: evImportance,
            tags: [ev.kind === 'discovery' ? 'descoberta' : 'observação', ev.zoneLabel ?? 'bosque'].filter(Boolean),
            metadata: {
              source: 'cognitive_engine',
              cycleNumber: result.cycleNumber,
              ...(ev.targetId ? { targetId: ev.targetId } : {}),
              ...(relatedResearchNoteId ? { researchNoteId: relatedResearchNoteId } : {}),
            },
          });
          if (evOutcome) {
            primaryCycleNodeId = evOutcome.node.id;
            const placeMatch = this.findMatchingPlaceNode(ev.zoneLabel, ev.targetId);
            if (placeMatch) {
              ensureSemanticEdge(evOutcome.node.id, placeMatch.id, 'OBSERVED_AT', 0.82);
            }
          }
        }
      }

      // Nova dúvida levantada
      let questionNodeId: string | undefined;
      for (const qId of result.raisedQuestionIds) {
        const q = this.mind.getInterests().openQuestions.find((item) => item.id === qId);
        if (!q) continue;
        const qWorthiness = evaluateMemoryNodeWorthiness(
          {
            id: `q-node-${q.id}`,
            type: 'question',
            title: q.question,
            summary: q.context || 'Pergunta aberta surgida durante a exploração.',
            importance: clamp(q.importance / 100, 0.3, 1),
            tags: ['dúvida', 'curiosidade'],
          },
          {
            existingNodes: this.memoryRepository.getState().nodes,
            hasActiveResearchContext: true,
          },
        );
        if (!qWorthiness.shouldPersist) continue;
        const qOutcome = upsertRealNode({
          id: `q-node-${q.id}`,
          type: 'question',
          title: q.question,
          summary: q.context || 'Pergunta aberta surgida durante a exploração.',
          importance: clamp(q.importance / 100, 0.3, 1),
          tags: ['dúvida', 'curiosidade'],
          metadata: {
            source: 'cognitive_engine',
            questionId: q.id,
            status: q.status,
          },
        });
        if (qOutcome) {
          questionNodeId = qOutcome.node.id;
          const relatedContextNode = this.findRelevantGraphNodeForTopic(q.question, memoryContext);
          if (relatedContextNode) {
            ensureSemanticEdge(relatedContextNode.id, qOutcome.node.id, 'ASKED', 0.78);
          }
          if (relatedResearchNoteId) {
            const note = this.mind.getResearchNote(relatedResearchNoteId);
            if (note) {
              this.recordEvolutionEvent(result, {
                kind: 'question_to_research',
                title: `Dúvida originou pesquisa: ${note.title}`,
                summary: q.question,
                nodeId: qOutcome.node.id,
                researchNoteId: note.id,
                researchStatus: note.status,
                relatedNodeIds: [qOutcome.node.id],
              });
            }
          }
        }
      }

      // Nova ou atualizada hipótese
      const rawHypothesis =
        reasoning.hypothesis?.trim() ||
        reasoning.researchNoteAction?.hypothesis?.trim() ||
        reasoning.investigationAction?.hypothesis?.trim();
      let hypothesisNodeId: string | undefined;
      if (rawHypothesis) {
        const hypId = relatedInvestigationId
          ? `hyp-inv-${relatedInvestigationId}`
          : relatedResearchNoteId
            ? `hyp-note-${relatedResearchNoteId}`
            : `hyp-${this.slugifyKey(rawHypothesis)}`;
        const hypWorthiness = evaluateMemoryNodeWorthiness(
          {
            id: hypId,
            type: 'hypothesis',
            title: `Hipótese: ${rawHypothesis.slice(0, 58)}${rawHypothesis.length > 58 ? '…' : ''}`,
            summary: rawHypothesis,
            importance: 0.82,
            tags: ['hipótese', ...(reasoning.intention?.topicHint ? [reasoning.intention.topicHint] : [])],
          },
          {
            existingNodes: this.memoryRepository.getState().nodes,
            isRoutineAutonomyEvent:
              batchTriggers.length > 0 &&
              batchTriggers.every(
                (t) =>
                  t.event.kind === 'obstacle' ||
                  t.event.metadata?.isRoutineAutonomyEvent === true,
              ),
            hasActiveResearchContext,
            hasConversationOrExperimentTrigger,
          },
        );
        if (hypWorthiness.shouldPersist) {
          const hypOutcome = upsertRealNode(
            {
              id: hypId,
              type: 'hypothesis',
              title: `Hipótese: ${rawHypothesis.slice(0, 58)}${rawHypothesis.length > 58 ? '…' : ''}`,
              summary: rawHypothesis,
              importance: 0.82,
              tags: ['hipótese', ...(reasoning.intention?.topicHint ? [reasoning.intention.topicHint] : [])],
              metadata: {
                source: 'cognitive_engine',
                cycleNumber: result.cycleNumber,
                ...(relatedInvestigationId ? { investigationId: relatedInvestigationId } : {}),
                ...(relatedResearchNoteId ? { researchNoteId: relatedResearchNoteId } : {}),
              },
            },
            rawHypothesis,
          );
          if (hypOutcome) {
            hypothesisNodeId = hypOutcome.node.id;
            const sourceForHyp = questionNodeId ?? primaryCycleNodeId;
            if (sourceForHyp) {
              ensureSemanticEdge(sourceForHyp, hypOutcome.node.id, 'TRIGGERED_THOUGHT', 0.84);
            }
          }
        }
      }

      // Investigação iniciada, progredida ou concluída + evidências conectadas
      const touchedInvIds = Array.from(
        new Set([
          ...result.startedInvestigationIds,
          ...result.progressedInvestigationIds,
          ...result.completedInvestigationIds,
        ]),
      );
      for (const invId of touchedInvIds) {
        const inv = this.mind.getInterests().investigations.find((i) => i.id === invId);
        if (!inv) continue;
        const latestFinding = inv.findings[inv.findings.length - 1];
        const invSummaryParts = [
          inv.question,
          inv.hypothesis ? `Hipótese: ${inv.hypothesis}` : '',
          latestFinding ? `Evidência recente: ${latestFinding}` : '',
          `Progresso: ${Math.round(inv.progress)}% (${inv.status === 'completed' ? 'concluída' : inv.status === 'paused' ? 'pausada' : 'ativa'})`,
        ].filter(Boolean);

        const invOutcome = upsertRealNode(
          {
            id: `inv-node-${inv.id}`,
            type: 'investigation',
            title: `Investigação: ${inv.topic}`,
            summary: invSummaryParts.join(' · '),
            importance: inv.status === 'completed' ? 0.94 : 0.84,
            tags: ['investigação', inv.status],
            metadata: {
              source: 'cognitive_engine',
              investigationId: inv.id,
              status: inv.status,
              progress: Math.round(inv.progress),
              evidenceCount: inv.findings.length,
            },
          },
          latestFinding ?? inv.question,
        );

        if (invOutcome) {
          if (primaryCycleNodeId) {
            ensureSemanticEdge(primaryCycleNodeId, invOutcome.node.id, 'INVESTIGATED', 0.86);
          }
          if (questionNodeId) {
            ensureSemanticEdge(questionNodeId, invOutcome.node.id, 'INVESTIGATED', 0.82);
          }
          if (hypothesisNodeId) {
            ensureSemanticEdge(hypothesisNodeId, invOutcome.node.id, 'INVESTIGATED', 0.85);
          }

          if (inv.status === 'completed' && reasoning.memoryInsight?.nodeType !== 'knowledge') {
            const knowOutcome = upsertRealNode(
              {
                id: `know-inv-${inv.id}`,
                type: 'knowledge',
                title: `Conhecimento: ${inv.topic}`,
                summary:
                  latestFinding ??
                  inv.hypothesis ??
                  `Conclusão consolidada da investigação sobre ${inv.topic}.`,
                importance: 0.95,
                tags: ['conhecimento', 'conclusão', inv.topic],
                metadata: {
                  source: 'cognitive_engine',
                  investigationId: inv.id,
                  consolidated: true,
                },
              },
              latestFinding,
            );
            if (knowOutcome) {
              ensureSemanticEdge(invOutcome.node.id, knowOutcome.node.id, 'LEARNED', 0.92);
            }
          }

          this.recordEvolutionEvent(result, {
            kind: 'investigation_evolved',
            title:
              inv.status === 'completed'
                ? `Investigação concluída: ${inv.topic}`
                : result.startedInvestigationIds.includes(inv.id)
                  ? `Investigação iniciada: ${inv.topic}`
                  : `Evidência adicionada: ${inv.topic}`,
            summary: latestFinding ?? `${inv.question} (${Math.round(inv.progress)}%)`,
            nodeId: invOutcome.node.id,
            investigationId: inv.id,
            relatedNodeIds: [invOutcome.node.id],
          });
        }
      }
    }

    // 5. Vincular nós recém-gravados ao Caderno Autônomo de Pesquisas e registrar marcos importantes
    const touchedNoteId =
      relatedResearchNoteId ??
      result.createdResearchNoteIds?.[0] ??
      result.updatedResearchNoteIds?.[0] ??
      result.concludedResearchNoteIds?.[0] ??
      result.reopenedResearchNoteIds?.[0];

    if (touchedNoteId) {
      const note = this.mind.getResearchNote(touchedNoteId);
      if (note) {
        const newNodeId = primaryCycleNodeId ?? result.recordedMemoryNodeIds[0];
        if (newNodeId && !note.linkedMemoryNodeIds.includes(newNodeId)) {
          this.mind.updateResearchNote(note.id, {
            linkedMemoryNodeId: newNodeId,
          });
        }

        if (result.createdResearchNoteIds?.includes(note.id)) {
          this.recordEvolutionEvent(result, {
            kind: 'question_to_research',
            title: `Nova anotação no caderno: ${note.title}`,
            summary: note.mainQuestion,
            nodeId: newNodeId,
            researchNoteId: note.id,
            researchStatus: note.status,
            relatedNodeIds: newNodeId ? [newNodeId] : undefined,
          });
        } else if (
          (result.concludedResearchNoteIds?.includes(note.id) ?? false) ||
          (result.reopenedResearchNoteIds?.includes(note.id) ?? false)
        ) {
          this.recordEvolutionEvent(result, {
            kind: 'investigation_evolved',
            title: result.reopenedResearchNoteIds?.includes(note.id)
              ? `Pesquisa reaberta: ${note.title}`
              : `Pesquisa concluída: ${note.title}`,
            summary: note.conclusion ?? note.history[0]?.summary ?? note.mainQuestion,
            nodeId: newNodeId,
            researchNoteId: note.id,
            researchStatus: note.status,
            relatedNodeIds: newNodeId ? [newNodeId] : undefined,
          });
        }

        const isNotableEvent =
          (result.createdResearchNoteIds?.includes(note.id) ?? false) ||
          (result.concludedResearchNoteIds?.includes(note.id) ?? false) ||
          (result.reopenedResearchNoteIds?.includes(note.id) ?? false);

        if (isNotableEvent && this.notebookPort) {
          void Promise.resolve(
            this.notebookPort.record({
              kind: 'note',
              text: `[${note.status}] ${note.title} — ${note.mainQuestion}`,
              context: note.topic,
              at: note.updatedAt,
            }),
          ).catch(() => undefined);
        }

        if (
          this.persistNodesToGraph &&
          this.memoryRepository?.addDiaryEntry &&
          ((result.concludedResearchNoteIds?.includes(note.id) ?? false) ||
            (result.reopenedResearchNoteIds?.includes(note.id) ?? false))
        ) {
          const isReopened = result.reopenedResearchNoteIds?.includes(note.id) ?? false;
          const diaryId = `diary-research-${note.id}-${note.studyCount}`;
          void this.memoryRepository.addDiaryEntry({
            id: diaryId,
            timeLabel: hhmm,
            category: isReopened ? 'Pesquisa Reaberta' : 'Pesquisa Concluída',
            badgeLabel: isReopened ? 'Reaberta' : 'Caderno',
            badgeTone: isReopened ? 'tertiary' : 'primary',
            icon: isReopened ? 'refresh' : 'menu_book',
            description: isReopened
              ? `Reabri "${note.title}" diante de novas pistas: ${note.history[0]?.summary ?? note.mainQuestion}`
              : `Concluí "${note.title}": ${note.conclusion ?? note.evidence[note.evidence.length - 1] ?? note.mainQuestion}`,
            linkedNodeId: newNodeId ?? note.linkedMemoryNodeIds[0] ?? '',
          });
          this.mind.updateResearchNote(note.id, {
            linkedDiaryEntryId: diaryId,
          });
        }
      }
    }

    // 6. Atualizar atividade cognitiva visível (associação ou aprendizado)
    const recalledIds = result.recalledNodeIds ?? [];
    const recalledTitles = memoryContext.relatedNodes
      .filter((n) => recalledIds.includes(n.id))
      .map((n) => n.title);

    if (associatedPairs.length > 0) {
      this.emitActivity('associating', result.cycleNumber, {
        summary: `Associando "${associatedPairs[0].sourceTitle}" a "${associatedPairs[0].targetTitle}"`,
        recalledNodeIds: recalledIds,
        recalledNodeTitles: recalledTitles,
        associatedPairs,
        activeNoteId: touchedNoteId,
        activeInvestigationId: relatedInvestigationId,
      });
    } else if (
      result.recordedMemoryNodeIds.length > 0 ||
      (result.updatedMemoryNodeIds?.length ?? 0) > 0 ||
      result.answeredQuestionIds.length > 0 ||
      result.completedInvestigationIds.length > 0
    ) {
      this.emitActivity('learning', result.cycleNumber, {
        summary:
          result.learnedNotes[0] ??
          reasoning.thoughtText ??
          'Consolidando aprendizado na memória.',
        recalledNodeIds: recalledIds,
        recalledNodeTitles: recalledTitles,
        activeNoteId: touchedNoteId,
        activeInvestigationId: relatedInvestigationId,
      });
    } else {
      this.emitActivity('idle', result.cycleNumber, {
        summary: reasoning.thoughtText ?? 'Observando o Bosque dos Vagalumes.',
        recalledNodeIds: recalledIds,
        recalledNodeTitles: recalledTitles,
        activeNoteId: touchedNoteId,
        activeInvestigationId: relatedInvestigationId,
      });
    }
  }

  private emitActivity(
    kind: CognitiveActivityKind,
    cycleNumber: number,
    details: {
      summary: string;
      recalledNodeIds?: string[];
      recalledNodeTitles?: string[];
      associatedPairs?: CognitiveAssociatedPair[];
      activeNoteId?: string;
      activeInvestigationId?: string;
    },
  ): void {
    this.liveActivity = {
      kind,
      label: COGNITIVE_ACTIVITY_LABELS[kind],
      summary: details.summary,
      cycleNumber,
      recalledNodeIds: details.recalledNodeIds ?? [],
      recalledNodeTitles: details.recalledNodeTitles ?? [],
      associatedPairs: details.associatedPairs ?? [],
      activeNoteId: details.activeNoteId,
      activeInvestigationId: details.activeInvestigationId,
      at: this.isoNow(),
    };
    this.onActivityChanged?.(jsonClone(this.liveActivity));
  }

  private recordEvolutionEvent(
    result: CognitiveCycleResult,
    input: {
      kind: MemoryEvolutionEventKind;
      title: string;
      summary: string;
      nodeId?: string;
      edgeId?: string;
      relatedNodeIds?: string[];
      investigationId?: string;
      researchNoteId?: string;
      researchStatus?: import('../mind/types').CocoResearchNoteStatus;
    },
  ): void {
    const event: MemoryEvolutionEvent = {
      id: this.nextId('evo'),
      at: this.isoNow(),
      cycleNumber: result.cycleNumber,
      kind: input.kind,
      title: input.title,
      summary: input.summary,
      nodeId: input.nodeId,
      edgeId: input.edgeId,
      relatedNodeIds: input.relatedNodeIds,
      investigationId: input.investigationId,
      researchNoteId: input.researchNoteId,
      researchStatus: input.researchStatus,
    };
    this.evolutionHistory.unshift(event);
    if (this.evolutionHistory.length > 180) {
      this.evolutionHistory.length = 180;
    }
    result.evolutionEvents?.push(event);
  }

  private recordOperationalActivity(input: {
    category: OperationalActivityCategory;
    title: string;
    summary: string;
    zoneLabel?: string;
    targetId?: string | null;
    source: OperationalActivityEntry['source'];
  }): void {
    const entry: OperationalActivityEntry = {
      id: this.nextId('op'),
      at: this.isoNow(),
      category: input.category,
      title: input.title,
      summary: input.summary,
      ...(input.zoneLabel ? { zoneLabel: input.zoneLabel } : {}),
      ...(input.targetId !== undefined ? { targetId: input.targetId } : {}),
      source: input.source,
    };
    this.operationalHistory.unshift(entry);
    if (this.operationalHistory.length > 80) {
      this.operationalHistory.length = 80;
    }
  }

  private slugifyKey(text: string): string {
    return (
      text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 38) || 'item'
    );
  }

  private findMatchingPlaceNode(
    zoneLabel?: string,
    targetId?: string | null,
  ): MemoryNode | null {
    if (!this.memoryRepository) return null;
    const placeNodes = this.memoryRepository
      .getState()
      .nodes.filter((n) => n.type === 'place');
    if (placeNodes.length === 0) return null;
    const query = `${zoneLabel ?? ''} ${targetId ?? ''}`.toLowerCase();
    for (const node of placeNodes) {
      const tokens = node.title.toLowerCase().split(/\s+/).filter((t) => t.length >= 4);
      if (tokens.some((tok) => query.includes(tok))) {
        return node;
      }
    }
    return null;
  }

  private findRelevantGraphNodeForTopic(
    topic: string,
    memoryContext: CognitiveMemoryContext,
  ): MemoryNode | null {
    const tokens = topic
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    if (tokens.length === 0) return null;
    for (const node of [...memoryContext.relatedNodes, ...memoryContext.neighborNodes]) {
      const hay = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();
      if (tokens.some((tok) => hay.includes(tok))) {
        return node;
      }
    }
    return null;
  }

  private enforceActiveGoalCap(activeGoals: CocoGoal[]): void {
    if (activeGoals.length < this.maxActiveGoals) return;
    // Abandona o objetivo ativo de menor prioridade e menor progresso para evitar acúmulo infinito
    const victim = [...activeGoals].sort(
      (a, b) => a.priority + a.progress - (b.priority + b.progress),
    )[0];
    if (victim) {
      this.mind.abandonGoal(victim.id, 'Substituído por foco cognitivo mais prioritário');
    }
  }

  private invalidateStaleIntention(): void {
    if (!this.activeIntention) return;
    if (this.activeIntention.goalId) {
      const goal = this.mind.getGoals().find((g) => g.id === this.activeIntention!.goalId);
      const isInactive =
        !goal ||
        goal.status === 'completed' ||
        goal.status === 'abandoned' ||
        goal.status === 'blocked' ||
        goal.status === 'pending';
      if (isInactive) {
        if (this.currentFocusGoalId === this.activeIntention.goalId) {
          this.currentFocusGoalId = null;
          this.focusCommitmentCycles = 0;
        }
        this.activeIntention = null;
        this.onIntentionChanged?.(null);
        return;
      }
    }

    if (this.activeIntention.investigationId) {
      const inv = this.mind
        .getInterests()
        .investigations.find((i) => i.id === this.activeIntention!.investigationId);
      if (!inv || inv.status === 'completed' || inv.status === 'abandoned') {
        this.activeIntention = null;
        this.onIntentionChanged?.(null);
      }
    }
  }

  private advanceIntentionAge(): void {
    if (!this.activeIntention) return;
    this.activeIntention.cyclesElapsed += 1;
    if (this.activeIntention.cyclesElapsed >= this.activeIntention.expiresAfterCycles) {
      this.activeIntention = null;
      this.onIntentionChanged?.(null);
    }
  }

  private pruneOldSignatures(): void {
    const keepThreshold = this.cycleCount - this.thoughtDedupeWindowCycles * 2;
    for (const [k, cycle] of Object.entries(this.recentThoughtSignatures)) {
      if (cycle < keepThreshold) {
        delete this.recentThoughtSignatures[k];
      }
    }
  }

  private buildTriggerSignature(input: CognitiveEventInput): string {
    const topic = (input.topic ?? input.targetId ?? input.title).trim().toLowerCase();
    const zone = (input.zoneLabel ?? '').trim().toLowerCase();
    return `${input.kind}:${topic}:${zone}`;
  }

  private skippedResult(
    kind: CognitiveCycleKind,
    trigger: CognitiveTriggerSource,
    skippedReason: NonNullable<CognitiveCycleResult['skippedReason']>,
  ): CognitiveCycleResult {
    return {
      cycleNumber: this.cycleCount,
      kind,
      trigger,
      phasesExecuted: [],
      processedEvents: [],
      thought: null,
      intention: this.getActiveIntention(),
      createdGoalIds: [],
      updatedGoalIds: [],
      startedInvestigationIds: [],
      progressedInvestigationIds: [],
      completedInvestigationIds: [],
      raisedQuestionIds: [],
      answeredQuestionIds: [],
      learnedNotes: [],
      recordedMemoryNodeIds: [],
      updatedMemoryNodeIds: [],
      createdEdgeIds: [],
      recalledNodeIds: [],
      evolutionEvents: [],
      createdResearchNoteIds: [],
      updatedResearchNoteIds: [],
      concludedResearchNoteIds: [],
      reopenedResearchNoteIds: [],
      skippedReason,
    };
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `coco-cog-${prefix}-${this.idCounter}`;
  }
}
