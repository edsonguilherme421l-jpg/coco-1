import { WORLD_SEMANTIC_HINTS, inferTargetIdFromText } from './goalPlanner';
import { hasExplicitResearchIntent } from './conversationHelpers';
import type {
  CentralReasoningRequest,
  CentralReasoningResponse,
  CognitiveIntentionType,
} from './types';
import type { CocoExperienceType, CocoResearchNoteStatus } from '../mind/types';

const VALID_INTENTION_TYPES: readonly CognitiveIntentionType[] = [
  'investigate_target',
  'explore_novelty',
  'observe_focus',
  'rest_and_reflect',
  'revisit_interest',
  'seek_connection',
];

const VALID_NODE_TYPES = new Set([
  'thought',
  'hypothesis',
  'discovery',
  'knowledge',
  'question',
  'investigation',
]);

const VALID_EXPERIENCE_TYPES: readonly string[] = [
  'discovery',
  'exploration',
  'investigation',
  'observation',
  'social',
  'conversation',
  'play',
  'creation',
  'rest',
  'scare',
  'success',
  'failure',
];

const VALID_TARGET_IDS = new Set(WORLD_SEMANTIC_HINTS.map((h) => h.targetId));

export interface CompactedReasoningPayload {
  cycleNumber: number;
  cycleKind: CentralReasoningRequest['cycleKind'];
  trigger: CentralReasoningRequest['trigger'];
  personality: CentralReasoningRequest['mindState']['personality'];
  emotional: CentralReasoningRequest['mindState']['emotional'];
  worldContext: CentralReasoningRequest['worldContext'];
  currentFocusGoalId: string | null;
  focusCommitmentCycles: number;
  activeIntention: {
    type: CognitiveIntentionType;
    summary: string;
    targetId: string | null;
    goalId?: string;
    investigationId?: string;
    cyclesElapsed: number;
    expiresAfterCycles: number;
  } | null;
  availableTargets: Array<{
    id: string;
    label: string;
    zoneLabel: string;
    blockedCount: number;
  }>;
  activeGoals: Array<{
    id: string;
    description: string;
    reason: string;
    priority: number;
    status: string;
    progress: number;
    relatedInvestigationId?: string;
    blockedCount: number;
  }>;
  activeInvestigations: Array<{
    id: string;
    topic: string;
    question: string;
    hypothesis?: string;
    progress: number;
    findingsCount: number;
    recentFindings: string[];
  }>;
  pausedInvestigations: Array<{
    id: string;
    topic: string;
    question: string;
    progress: number;
  }>;
  completedTopics: string[];
  openQuestions: Array<{
    id: string;
    question: string;
    context: string;
    importance: number;
  }>;
  curiosities: Array<{
    id: string;
    topic: string;
    context: string;
    importance: number;
    status: string;
  }>;
  researchNotes: Array<{
    id: string;
    title: string;
    mainQuestion: string;
    topic: string;
    status: CocoResearchNoteStatus;
    targetId?: string | null;
    hypothesesCount: number;
    latestHypothesis?: string;
    evidenceCount: number;
    recentEvidence: string[];
    openGaps: string[];
    linkedMemoryNodeIds: string[];
  }>;
  currentInterests: Array<{
    topic: string;
    importance: number;
    status: string;
    timesRevisited: number;
  }>;
  pastInterests: Array<{
    topic: string;
    importance: number;
  }>;
  recentExperiences: Array<{
    type: string;
    description: string;
    location?: string;
    involvedObject?: string;
    importance: number;
  }>;
  memoryGraph: {
    relatedNodes: Array<{
      id: string;
      type: string;
      title: string;
      summary: string;
      tags: string[];
    }>;
    neighborNodes: Array<{
      id: string;
      type: string;
      title: string;
      summary: string;
    }>;
    relatedEdges: Array<{
      sourceId: string;
      targetId: string;
      relation: string;
    }>;
  };
  pendingEvents: Array<{
    kind: string;
    title: string;
    description: string;
    topic?: string;
    zoneLabel?: string;
    targetId?: string | null;
    importance?: number;
  }>;
  conversationContext?: {
    playerMessage: string;
    inferredTopic: string;
    isPlayerDialogue: boolean;
    linkedNoteId?: string;
    linkedNoteTitle?: string;
    hasRelevantMemories: boolean;
    recalledMemoryCount: number;
  };
  recentThoughtTexts: string[];
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

export function compactReasoningRequestForAI(
  request: CentralReasoningRequest,
): CompactedReasoningPayload {
  const {
    cycleNumber,
    cycleKind,
    trigger,
    mindState,
    memoryContext,
    pendingEvents,
    worldContext,
    activeIntention,
    recentThoughtTexts,
    currentFocusGoalId = null,
    focusCommitmentCycles = 0,
    blockedGoalCounts = {},
    blockedTargetCounts = {},
  } = request;

  const completedTopics = mindState.interests.investigations
    .filter((inv) => inv.status === 'completed')
    .slice(-8)
    .map((inv) => cleanText(inv.topic, 80))
    .filter(Boolean);

  return {
    cycleNumber,
    cycleKind,
    trigger,
    personality: { ...mindState.personality },
    emotional: { ...mindState.emotional },
    worldContext: { ...worldContext },
    currentFocusGoalId,
    focusCommitmentCycles,
    activeIntention: activeIntention
      ? {
          type: activeIntention.type,
          summary: cleanText(activeIntention.summary, 120),
          targetId: activeIntention.targetId ?? null,
          goalId: activeIntention.goalId,
          investigationId: activeIntention.investigationId,
          cyclesElapsed: activeIntention.cyclesElapsed,
          expiresAfterCycles: activeIntention.expiresAfterCycles,
        }
      : null,
    availableTargets: WORLD_SEMANTIC_HINTS.map((h) => ({
      id: h.targetId,
      label: h.label,
      zoneLabel: h.zoneLabel,
      blockedCount: blockedTargetCounts[h.targetId] ?? 0,
    })),
    activeGoals: memoryContext.activeGoals.slice(0, 6).map((g) => ({
      id: g.id,
      description: cleanText(g.description, 140),
      reason: cleanText(g.reason, 120),
      priority: Math.round(g.priority),
      status: g.status,
      progress: Math.round(g.progress),
      relatedInvestigationId: g.relatedInvestigationId,
      blockedCount: blockedGoalCounts[g.id] ?? 0,
    })),
    activeInvestigations: memoryContext.activeInvestigations.slice(0, 5).map((inv) => ({
      id: inv.id,
      topic: cleanText(inv.topic, 80),
      question: cleanText(inv.question, 140),
      hypothesis: inv.hypothesis ? cleanText(inv.hypothesis, 140) : undefined,
      progress: Math.round(inv.progress),
      findingsCount: inv.findings.length,
      recentFindings: inv.findings.slice(-3).map((f) => cleanText(f, 140)),
    })),
    pausedInvestigations: memoryContext.pausedInvestigations.slice(0, 4).map((inv) => ({
      id: inv.id,
      topic: cleanText(inv.topic, 80),
      question: cleanText(inv.question, 140),
      progress: Math.round(inv.progress),
    })),
    completedTopics,
    openQuestions: memoryContext.openQuestions.slice(0, 6).map((q) => ({
      id: q.id,
      question: cleanText(q.question, 140),
      context: cleanText(q.context, 100),
      importance: Math.round(q.importance),
    })),
    curiosities: memoryContext.curiosities.slice(-6).map((c) => ({
      id: c.id,
      topic: cleanText(c.topic, 80),
      context: cleanText(c.context, 100),
      importance: Math.round(c.importance),
      status: c.status,
    })),
    researchNotes: (() => {
      const notes = memoryContext.researchNotes ?? mindState.interests.researchNotes ?? [];
      const activeFirst = [
        ...notes.filter((n) => n.status !== 'concluida').slice(0, 4),
        ...notes.filter((n) => n.status === 'concluida').slice(0, 2),
      ];
      return activeFirst.slice(0, 6).map((n) => ({
        id: n.id,
        title: cleanText(n.title, 90),
        mainQuestion: cleanText(n.mainQuestion, 150),
        topic: cleanText(n.topic, 70),
        status: n.status,
        targetId: n.targetId ?? null,
        hypothesesCount: n.hypotheses.length,
        latestHypothesis: n.hypotheses.length > 0 ? cleanText(n.hypotheses[n.hypotheses.length - 1], 140) : undefined,
        evidenceCount: n.evidence.length,
        recentEvidence: n.evidence.slice(-2).map((e) => cleanText(e, 140)),
        openGaps: n.openGaps.slice(0, 3).map((g) => cleanText(g, 120)),
        linkedMemoryNodeIds: n.linkedMemoryNodeIds.slice(0, 4),
      }));
    })(),
    currentInterests: memoryContext.currentInterests.slice(0, 6).map((i) => ({
      topic: cleanText(i.topic, 80),
      importance: Math.round(i.importance),
      status: i.status,
      timesRevisited: i.timesRevisited,
    })),
    pastInterests: memoryContext.pastInterests.slice(0, 4).map((i) => ({
      topic: cleanText(i.topic, 80),
      importance: Math.round(i.importance),
    })),
    recentExperiences: memoryContext.recentExperiences.slice(0, 8).map((e) => ({
      type: String(e.type),
      description: cleanText(e.description, 150),
      location: e.location ? cleanText(e.location, 80) : undefined,
      involvedObject: e.involvedObject ? cleanText(e.involvedObject, 80) : undefined,
      importance: Math.round(e.importance),
    })),
    memoryGraph: {
      relatedNodes: memoryContext.relatedNodes.slice(0, 6).map((n) => ({
        id: n.id,
        type: String(n.type),
        title: cleanText(n.title, 100),
        summary: cleanText(n.summary, 160),
        tags: n.tags.slice(0, 5).map((t) => cleanText(t, 40)).filter(Boolean),
      })),
      neighborNodes: memoryContext.neighborNodes.slice(0, 6).map((n) => ({
        id: n.id,
        type: String(n.type),
        title: cleanText(n.title, 100),
        summary: cleanText(n.summary, 140),
      })),
      relatedEdges: memoryContext.relatedEdges.slice(0, 8).map((e) => ({
        sourceId: e.sourceId,
        targetId: e.targetId,
        relation: String(e.relation),
      })),
    },
    pendingEvents: pendingEvents.slice(0, 4).map((p) => ({
      kind: p.event.kind,
      title: cleanText(p.event.title, 100),
      description: cleanText(p.event.description, 340),
      topic: p.event.topic ? cleanText(p.event.topic, 80) : undefined,
      zoneLabel: p.event.zoneLabel ? cleanText(p.event.zoneLabel, 80) : undefined,
      targetId: p.event.targetId ?? null,
      importance: p.event.importance,
    })),
    ...((): { conversationContext?: CompactedReasoningPayload['conversationContext'] } => {
      const conv = pendingEvents.find(
        (p) => p.event.kind === 'conversation' || p.event.metadata?.isPlayerDialogue === true,
      );
      if (!conv) return {};
      const noteId =
        typeof conv.event.metadata?.noteId === 'string' ? conv.event.metadata.noteId : undefined;
      const linkedNote = noteId
        ? (memoryContext.researchNotes ?? mindState.interests.researchNotes ?? []).find(
            (n) => n.id === noteId,
          )
        : undefined;
      return {
        conversationContext: {
          playerMessage: cleanText(conv.event.description, 340),
          inferredTopic: cleanText(conv.event.topic ?? conv.event.title, 80),
          isPlayerDialogue: conv.event.metadata?.isPlayerDialogue === true,
          ...(linkedNote ? { linkedNoteId: linkedNote.id, linkedNoteTitle: cleanText(linkedNote.title, 90) } : {}),
          hasRelevantMemories: memoryContext.relatedNodes.length > 0,
          recalledMemoryCount: memoryContext.relatedNodes.length,
        },
      };
    })(),
    recentThoughtTexts: recentThoughtTexts.slice(0, 6).map((t) => cleanText(t, 160)).filter(Boolean),
  };
}

export function sanitizeTargetId(raw: unknown, fallbackText?: string): string | null {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (VALID_TARGET_IDS.has(trimmed)) {
      return trimmed;
    }
    const inferred = inferTargetIdFromText(trimmed);
    if (inferred && VALID_TARGET_IDS.has(inferred)) {
      return inferred;
    }
  }
  if (fallbackText) {
    const inferred = inferTargetIdFromText(fallbackText);
    if (inferred && VALID_TARGET_IDS.has(inferred)) {
      return inferred;
    }
  }
  return null;
}

export function sanitizeCentralReasoningResponse(
  raw: unknown,
  request: CentralReasoningRequest,
): CentralReasoningResponse {
  if (!raw || typeof raw !== 'object') {
    return {};
  }

  const input = raw as Record<string, unknown>;
  const out: CentralReasoningResponse = {};

  const replyText = cleanText(input.replyText, 480);
  if (replyText) {
    out.replyText = replyText;
  }

  const validBases = new Set(['confirmed_memory', 'hypothesis', 'unknown', 'mixed']);
  if (typeof input.conversationKnowledgeBasis === 'string' && validBases.has(input.conversationKnowledgeBasis)) {
    out.conversationKnowledgeBasis =
      input.conversationKnowledgeBasis as CentralReasoningResponse['conversationKnowledgeBasis'];
  }

  const thoughtText = cleanText(input.thoughtText, 240);
  if (thoughtText) {
    out.thoughtText = thoughtText;
  }

  const thoughtSignature = cleanText(input.thoughtSignature, 100);
  if (thoughtSignature) {
    out.thoughtSignature = thoughtSignature;
  }

  const hypothesis = cleanText(input.hypothesis, 200);
  if (hypothesis) {
    out.hypothesis = hypothesis;
  }

  if (input.newCuriosity && typeof input.newCuriosity === 'object') {
    const c = input.newCuriosity as Record<string, unknown>;
    const topic = cleanText(c.topic, 80);
    if (topic) {
      out.newCuriosity = {
        topic,
        context: cleanText(c.context, 160) || `Despertado no ciclo ${request.cycleNumber}`,
        importance: clamp(c.importance, 20, 95, 62),
      };
    }
  }

  if (input.newQuestion && typeof input.newQuestion === 'object') {
    const q = input.newQuestion as Record<string, unknown>;
    const question = cleanText(q.question, 160);
    if (question) {
      const relatedTopic = cleanText(q.relatedTopic, 80);
      out.newQuestion = {
        question,
        context: cleanText(q.context, 160) || relatedTopic || question,
        importance: clamp(q.importance, 25, 95, 62),
        ...(relatedTopic ? { relatedTopic } : {}),
      };
    }
  }

  if (input.answeredQuestion && typeof input.answeredQuestion === 'object') {
    const a = input.answeredQuestion as Record<string, unknown>;
    const qId = cleanText(a.questionId, 80);
    const answer = cleanText(a.answer, 220);
    const existsOpen = request.memoryContext.openQuestions.some(
      (q) => q.id === qId && q.status === 'open',
    );
    if (existsOpen && answer) {
      out.answeredQuestion = { questionId: qId, answer };
    }
  }

  if (input.investigationAction && typeof input.investigationAction === 'object') {
    const ia = input.investigationAction as Record<string, unknown>;
    const mode = ia.mode;
    const topic = cleanText(ia.topic, 80);
    if (
      (mode === 'start' || mode === 'advance' || mode === 'complete' || mode === 'pause') &&
      topic
    ) {
      const pool = [
        ...request.memoryContext.activeInvestigations,
        ...request.memoryContext.pausedInvestigations,
      ];
      const requestedId = cleanText(ia.investigationId, 80);
      const matchedInv =
        (requestedId ? pool.find((i) => i.id === requestedId) : undefined) ??
        pool.find((i) => i.topic.toLowerCase() === topic.toLowerCase());

      // Regra de continuidade: nunca concluir sem observações prévias acumuladas
      let safeMode: 'start' | 'advance' | 'complete' | 'pause' = mode;
      if (safeMode === 'complete') {
        if (!matchedInv || matchedInv.findings.length < 1) {
          safeMode = matchedInv ? 'advance' : 'start';
        }
      }
      if ((safeMode === 'advance' || safeMode === 'pause') && !matchedInv) {
        safeMode = 'start';
      }

      const question = cleanText(ia.question, 160);
      const invHyp = cleanText(ia.hypothesis, 180);
      const finding = cleanText(ia.finding, 200);

      out.investigationAction = {
        mode: safeMode,
        ...(matchedInv ? { investigationId: matchedInv.id } : {}),
        topic: matchedInv ? matchedInv.topic : topic,
        ...(question ? { question } : {}),
        ...(invHyp ? { hypothesis: invHyp } : {}),
        ...(finding ? { finding } : {}),
        progressDelta: clamp(ia.progressDelta, 0, 100, safeMode === 'start' ? 20 : 25),
      };
    }
  }

  if (input.goalAction && typeof input.goalAction === 'object') {
    const ga = input.goalAction as Record<string, unknown>;
    const mode = ga.mode;
    if (
      mode === 'create' ||
      mode === 'advance' ||
      mode === 'complete' ||
      mode === 'abandon' ||
      mode === 'defer'
    ) {
      const openGoals = request.mindState.goals.filter(
        (g) => g.status === 'active' || g.status === 'pending',
      );
      const requestedGoalId = cleanText(ga.goalId, 80);
      const matchedGoal = requestedGoalId
        ? openGoals.find((g) => g.id === requestedGoalId)
        : undefined;

      if (mode === 'create') {
        const description = cleanText(ga.description, 150);
        if (description) {
          const reason = cleanText(ga.reason, 140);
          const relatedTopic = cleanText(ga.relatedTopic, 80);
          out.goalAction = {
            mode: 'create',
            description,
            reason: reason || 'Objetivo criado pelo raciocínio do Coco',
            priority: clamp(ga.priority, 20, 95, 65),
            ...(relatedTopic ? { relatedTopic } : {}),
          };
        }
      } else if (matchedGoal) {
        const reason = cleanText(ga.reason, 140);
        out.goalAction = {
          mode,
          goalId: matchedGoal.id,
          ...(reason ? { reason } : {}),
          ...(mode === 'advance'
            ? { progressDelta: clamp(ga.progressDelta, 1, 100, 18) }
            : {}),
        };
      }
    }
  }

  if (input.intention && typeof input.intention === 'object') {
    const it = input.intention as Record<string, unknown>;
    const rawType = it.type;
    if (
      typeof rawType === 'string' &&
      (VALID_INTENTION_TYPES as readonly string[]).includes(rawType)
    ) {
      const type = rawType as CognitiveIntentionType;
      const summary = cleanText(it.summary, 120);
      const reason = cleanText(it.reason, 160);
      const topicHint = cleanText(it.topicHint, 80);
      const zoneHint = cleanText(it.zoneHint, 80);

      let targetId: string | null = null;
      if (type !== 'rest_and_reflect' && type !== 'observe_focus') {
        targetId = sanitizeTargetId(
          it.targetId,
          `${topicHint} ${summary}`,
        );
      }

      if (summary) {
        out.intention = {
          type,
          summary,
          reason: reason || summary,
          priority: clamp(it.priority, 25, 100, 68),
          targetId,
          ...(topicHint ? { topicHint } : {}),
          ...(zoneHint ? { zoneHint } : {}),
          expiresAfterCycles: Math.round(clamp(it.expiresAfterCycles, 1, 5, 3)),
          allowRevisit: typeof it.allowRevisit === 'boolean' ? it.allowRevisit : undefined,
        };
      }
    }
  }

  if (input.learningExperience && typeof input.learningExperience === 'object') {
    const le = input.learningExperience as Record<string, unknown>;
    const rawExpType = typeof le.type === 'string' ? le.type : '';
    const description = cleanText(le.description, 200);
    if (VALID_EXPERIENCE_TYPES.includes(rawExpType) && description) {
      const location = cleanText(le.location, 80);
      const involvedObject = cleanText(le.involvedObject, 80);
      const involvedCharacter = cleanText(le.involvedCharacter, 80);
      const topic = cleanText(le.topic, 80);
      out.learningExperience = {
        type: rawExpType as CocoExperienceType,
        description,
        importance: clamp(le.importance, 10, 100, 62),
        intensity: clamp(le.intensity, 10, 100, 55),
        ...(location ? { location } : {}),
        ...(involvedObject ? { involvedObject } : {}),
        ...(involvedCharacter ? { involvedCharacter } : {}),
        ...(topic ? { topic } : {}),
      };
    }
  }

  if (input.memoryInsight && typeof input.memoryInsight === 'object') {
    const mi = input.memoryInsight as Record<string, unknown>;
    const title = cleanText(mi.title, 100);
    const summary = cleanText(mi.summary, 220);
    const nodeType = typeof mi.nodeType === 'string' && VALID_NODE_TYPES.has(mi.nodeType)
      ? (mi.nodeType as NonNullable<CentralReasoningResponse['memoryInsight']>['nodeType'])
      : 'thought';

    if (title && summary) {
      const knownNodeIds = new Set([
        ...request.memoryContext.relatedNodes.map((n) => n.id),
        ...request.memoryContext.neighborNodes.map((n) => n.id),
      ]);
      const tags = Array.isArray(mi.tags)
        ? mi.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => cleanText(t, 36).toLowerCase())
            .filter(Boolean)
            .slice(0, 6)
        : [];
      const linkToNodeIds = Array.isArray(mi.linkToNodeIds)
        ? mi.linkToNodeIds
            .filter((id): id is string => typeof id === 'string' && knownNodeIds.has(id))
            .slice(0, 4)
        : undefined;

      out.memoryInsight = {
        title,
        summary,
        nodeType,
        tags: tags.length > 0 ? tags : ['cognitivo'],
        ...(linkToNodeIds && linkToNodeIds.length > 0 ? { linkToNodeIds } : {}),
      };
    }
  }

  if (input.researchNoteAction && typeof input.researchNoteAction === 'object') {
    const rna = input.researchNoteAction as Record<string, unknown>;
    const rawMode = rna.mode;
    const validModes = new Set(['create', 'study', 'add_evidence', 'plan_experiment', 'conclude', 'reopen']);
    if (typeof rawMode === 'string' && validModes.has(rawMode)) {
      const notes = request.mindState.interests.researchNotes ?? [];
      const requestedNoteId = cleanText(rna.noteId, 80);
      const topic = cleanText(rna.topic, 80);
      const title = cleanText(rna.title, 100);
      const matchedNote =
        (requestedNoteId ? notes.find((n) => n.id === requestedNoteId) : undefined) ??
        (topic ? notes.find((n) => n.topic.toLowerCase() === topic.toLowerCase()) : undefined);

      const observation = cleanText(rna.observation, 200);
      const knownFact = cleanText(rna.knownFact, 180);
      const openGap = cleanText(rna.openGap, 160);
      const resolveGap = cleanText(rna.resolveGap, 160);
      const hypothesis = cleanText(rna.hypothesis, 180);
      const evidence = cleanText(rna.evidence, 200);
      const conclusion = cleanText(rna.conclusion, 220);
      const mainQuestion = cleanText(rna.mainQuestion, 170);
      const curiosityReason = cleanText(rna.curiosityReason, 160);

      let safeMode = rawMode as NonNullable<CentralReasoningResponse['researchNoteAction']>['mode'];
      if ((safeMode === 'study' || safeMode === 'add_evidence' || safeMode === 'plan_experiment' || safeMode === 'conclude' || safeMode === 'reopen') && !matchedNote) {
        safeMode = title || mainQuestion || topic ? 'create' : 'study';
      }

      const validStatuses = new Set<CocoResearchNoteStatus>([
        'duvida_aberta',
        'aguardando_observacao',
        'em_estudo',
        'aguardando_evidencias',
        'concluida',
        'reaberta',
      ]);
      let nextStatus =
        typeof rna.nextStatus === 'string' && validStatuses.has(rna.nextStatus as CocoResearchNoteStatus)
          ? (rna.nextStatus as CocoResearchNoteStatus)
          : undefined;

      // Impede concluir sem evidências suficientes acumulados (nunca inventar resposta)
      const projectedEvidenceCount = (matchedNote?.evidence.length ?? 0) + (evidence ? 1 : 0);
      if ((safeMode === 'conclude' || nextStatus === 'concluida') && projectedEvidenceCount < 2) {
        safeMode = evidence ? 'add_evidence' : matchedNote ? 'study' : 'create';
        nextStatus = projectedEvidenceCount >= 1 || observation ? 'aguardando_evidencias' : 'aguardando_observacao';
      }

      if (safeMode === 'create' && !(title || mainQuestion || topic)) {
        // Sem identificação mínima não cria nota vazia
      } else if (safeMode !== 'create' && !matchedNote) {
        // Sem nota existente correspondente
      } else {
        const sanitizedTarget =
          rna.targetId === null
            ? null
            : sanitizeTargetId(rna.targetId, `${topic} ${title} ${mainQuestion}`);
        out.researchNoteAction = {
          mode: safeMode,
          ...(matchedNote ? { noteId: matchedNote.id } : {}),
          ...(title ? { title } : {}),
          ...(mainQuestion ? { mainQuestion } : {}),
          ...(curiosityReason ? { curiosityReason } : {}),
          ...(topic ? { topic } : {}),
          ...(observation ? { observation } : {}),
          ...(knownFact ? { knownFact } : {}),
          ...(openGap ? { openGap } : {}),
          ...(resolveGap ? { resolveGap } : {}),
          ...(hypothesis ? { hypothesis } : {}),
          ...(evidence ? { evidence } : {}),
          ...(conclusion && projectedEvidenceCount >= 2 ? { conclusion } : {}),
          ...(nextStatus ? { nextStatus } : {}),
          ...(rna.targetId !== undefined ? { targetId: sanitizedTarget } : {}),
        };
      }
    }
  }

  const playerConvEvent = request.pendingEvents.find(
    (p) => p.event.kind === 'conversation' && p.event.metadata?.isPlayerDialogue === true,
  );
  if (playerConvEvent) {
    const allowsResearchSideEffect = Boolean(
      playerConvEvent.event.metadata?.noteId ||
        playerConvEvent.event.metadata?.contradiction ||
        playerConvEvent.event.metadata?.explicitTopic ||
        hasExplicitResearchIntent(playerConvEvent.event.description),
    );
    if (!out.replyText && out.thoughtText) {
      out.replyText = out.thoughtText;
      delete out.thoughtText;
    }
    if (!allowsResearchSideEffect) {
      if (out.researchNoteAction?.mode === 'create') {
        delete out.researchNoteAction;
      }
      delete out.intention;
      delete out.investigationAction;
      delete out.goalAction;
    }
  }

  return out;
}
