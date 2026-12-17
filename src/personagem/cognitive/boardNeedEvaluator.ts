import type { CocoMindState, CocoResearchNote } from '../mind/types';

export type DiscoveryBoardVisitReason =
  | 'contradiction'
  | 'new_discovery'
  | 'paused_study';

export interface DiscoveryBoardTrackerState {
  lastBoardVisitCycle: number;
  lastOrganizedDigest: string;
}

export interface DiscoveryBoardNeedDecision {
  reason: DiscoveryBoardVisitReason;
  noteId?: string;
  investigationId?: string;
  topic: string;
  priority: number;
  summary: string;
  thoughtText: string;
  digest: string;
}

export function buildDiscoveryBoardDigest(mindState: CocoMindState): string {
  const notes = mindState.interests.researchNotes ?? [];
  const notePart = notes
    .map((n) => {
      const hypSig = (n.hypothesisEntries ?? [])
        .map((h) => `${h.id}:${h.status}`)
        .join(',');
      return `${n.id}:${n.status}:${n.evidence.length}:${n.hypotheses.length}:${hypSig}:${n.lastBoardOrganizedAt ?? ''}`;
    })
    .join('|');
  const invPart = mindState.interests.investigations
    .map((inv) => `${inv.id}:${inv.status}:${inv.findings.length}`)
    .join('|');
  const qPart = mindState.interests.openQuestions
    .filter((q) => q.status === 'open')
    .map((q) => q.id)
    .join(',');
  const latestDiscoveryId =
    mindState.experiences.find((e) => e.type === 'discovery')?.id ?? '';
  return `${notePart}#${invPart}#${qPart}#${latestDiscoveryId}`;
}

export function evaluateDiscoveryBoardNeed(input: {
  mindState: CocoMindState;
  cycleNumber: number;
  tracker?: DiscoveryBoardTrackerState | null;
  blockedTargetCounts?: Record<string, number>;
  currentTargetId?: string | null;
}): DiscoveryBoardNeedDecision | null {
  const { mindState, cycleNumber, tracker, blockedTargetCounts = {}, currentTargetId } = input;
  if ((blockedTargetCounts['quadro-de-campo'] ?? 0) >= 2) {
    return null;
  }

  const { emotional, personality, interests } = mindState;
  const tired = emotional.energy < 28 || emotional.restNeed > 76;
  const fearful = emotional.fear > 58 && personality.caution >= personality.courage;
  if (tired || fearful) return null;

  const notes = interests.researchNotes ?? [];
  const pausedInvs = interests.investigations.filter((inv) => inv.status === 'paused');
  const digest = buildDiscoveryBoardDigest(mindState);
  const lastVisitCycle = tracker?.lastBoardVisitCycle ?? -100;
  const cyclesSinceVisit = cycleNumber - lastVisitCycle;
  const digestChanged = tracker?.lastOrganizedDigest !== digest;

  // Se acabou de visitar o quadro neste ciclo ou no ciclo anterior e nada novo mudou, evita loop
  if (!digestChanged && cyclesSinceVisit <= 3) {
    return null;
  }

  // Situação C: hipótese contradita ou pesquisa reaberta aguardando revisão no quadro
  const contradictedNote = notes.find((n) => {
    const hasContradictedHyp = (n.hypothesisEntries ?? []).some(
      (h) => h.status === 'contradita' || h.status === 'enfraquecida',
    );
    const needsBoardSync = !n.lastBoardOrganizedAt || n.updatedAt > n.lastBoardOrganizedAt;
    return (n.status === 'reaberta' || hasContradictedHyp) && needsBoardSync;
  });

  if (contradictedNote && currentTargetId !== 'quadro-de-campo') {
    return {
      reason: 'contradiction',
      noteId: contradictedNote.id,
      topic: contradictedNote.topic,
      priority: 84,
      summary: `Revisar hipótese contradita no Quadro: ${contradictedNote.title}`,
      thoughtText: `Uma evidência desafiou minha hipótese sobre "${contradictedNote.topic}". Vou ao Quadro de Descobertas revisar esse estudo.`,
      digest,
    };
  }

  // Situação A: nova descoberta ou anotação recente ainda não organizada no quadro
  const unorganizedNote = notes.find(
    (n) =>
      n.status !== 'concluida' &&
      !n.lastBoardOrganizedAt &&
      (n.evidence.length > 0 || n.observations.length > 0 || n.hypotheses.length > 0),
  );
  const recentDiscovery = mindState.experiences.find(
    (exp) => exp.type === 'discovery' && exp.importance >= 60,
  );

  if (
    (unorganizedNote || (recentDiscovery && cyclesSinceVisit >= 3 && digestChanged)) &&
    currentTargetId !== 'quadro-de-campo'
  ) {
    const topic = unorganizedNote?.topic ?? recentDiscovery?.involvedObject ?? recentDiscovery?.location ?? 'Descoberta recente';
    return {
      reason: 'new_discovery',
      noteId: unorganizedNote?.id,
      topic,
      priority: 80,
      summary: `Organizar nova descoberta no Quadro: ${topic}`,
      thoughtText: `Quero passar no Quadro de Descobertas para organizar o que encontrei sobre "${topic}".`,
      digest,
    };
  }

  // Situação B: pesquisa interrompida / pausada pronta para retomada no quadro
  const pausedInv = pausedInvs[0];
  const dormantNote: CocoResearchNote | undefined = notes.find(
    (n) =>
      (n.status === 'aguardando_observacao' ||
        n.status === 'aguardando_evidencias' ||
        n.status === 'duvida_aberta') &&
      (!n.lastBoardOrganizedAt || cyclesSinceVisit >= 4),
  );

  if (
    (pausedInv || dormantNote) &&
    emotional.energy >= 45 &&
    cyclesSinceVisit >= 2 &&
    (digestChanged || Boolean(pausedInv)) &&
    currentTargetId !== 'quadro-de-campo'
  ) {
    const topic = pausedInv?.topic ?? dormantNote!.topic;
    return {
      reason: 'paused_study',
      noteId: dormantNote?.id,
      investigationId: pausedInv?.id,
      topic,
      priority: 77,
      summary: `Retomar estudo interrompido no Quadro: ${topic}`,
      thoughtText: `Agora que recuperei o fôlego, vou ao Quadro de Descobertas retomar o estudo sobre "${topic}".`,
      digest,
    };
  }

  // Situação D: sem novas descobertas, sem contradições pendentes e sem estudo interrompido -> não vai em loop
  return null;
}
