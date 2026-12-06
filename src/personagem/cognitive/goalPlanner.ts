import type { MemoryNode } from '../../memoria/types';
import type {
  CocoEmotionalState,
  CocoGoal,
  CocoInterest,
  CocoInvestigation,
  CocoMindState,
  CocoPersonality,
} from '../mind/types';
import type { CognitiveMemoryContext } from './types';

export interface SemanticTargetHint {
  targetId: string;
  keywords: string[];
  label: string;
  zoneLabel: string;
}

export const WORLD_SEMANTIC_HINTS: readonly SemanticTargetHint[] = [
  {
    targetId: 'cabana-troncos',
    keywords: ['cabana', 'lanterna', 'lenha', 'madeira', 'abrigo', 'varanda'],
    label: 'Cabana dos Troncos',
    zoneLabel: 'Varanda da Cabana dos Troncos',
  },
  {
    targetId: 'robo-companheiro',
    keywords: ['robô', 'robo', 'companheiro', 'zumbido', 'amigo', 'máquina'],
    label: 'Robô da Clareira',
    zoneLabel: 'Clareira Oeste • Companheiro',
  },
  {
    targetId: 'quadro-de-campo',
    keywords: ['quadro', 'mapa', 'anotaç', 'desenho', 'estudo', 'campo', 'símbolo'],
    label: 'Quadro de Anotações',
    zoneLabel: 'Canto de Estudos da Clareira',
  },
  {
    targetId: 'ponte-riacho',
    keywords: ['ponte', 'travessia', 'tábua', 'outro lado', 'madeira do riacho'],
    label: 'Ponte do Riacho',
    zoneLabel: 'Travessia da Ponte de Madeira',
  },
  {
    targetId: 'margem-vagalumes',
    keywords: ['riacho', 'vagalume', 'água', 'margem', 'correnteza', 'pedras'],
    label: 'Margem dos Vagalumes',
    zoneLabel: 'Setor Oeste • Margem do Riacho',
  },
  {
    targetId: 'trilha-leste',
    keywords: ['pinheiro', 'leste', 'trilha', 'floresta'],
    label: 'Trilha Leste dos Pinheiros',
    zoneLabel: 'Setor Leste • Trilha dos Pinheiros',
  },
  {
    targetId: 'flora-cogumelos',
    keywords: ['cogumelo', 'musgo', 'raiz', 'esporo'],
    label: 'Cogumelos do Bosque',
    zoneLabel: 'Clareira dos Cogumelos Dourados',
  },
  {
    targetId: 'flora-arbusto-florido',
    keywords: ['flor', 'arbusto', 'pétala', 'jardim'],
    label: 'Arbusto Florido',
    zoneLabel: 'Jardim Silvestre da Clareira',
  },
];

export function inferTargetIdFromText(text?: string | null): string | null {
  if (!text) return null;
  const lowered = text.toLowerCase();
  for (const hint of WORLD_SEMANTIC_HINTS) {
    if (hint.keywords.some((kw) => lowered.includes(kw))) {
      return hint.targetId;
    }
  }
  return null;
}

/**
 * Sugere um alvo complementar para o próximo passo de uma investigação contínua,
 * para o Coco buscar pistas relacionadas em outro marco (ex.: quadro ou robô)
 * sem ficar parado ou repetindo cegamente o mesmo local.
 */
export function pickComplementaryTargetId(
  primaryTargetId: string | null,
  relatedNodes: readonly MemoryNode[],
  blockedTargetCounts: Record<string, number> = {},
  rotationOffset = 0,
): string | null {
  for (const node of relatedNodes) {
    const inferred = inferTargetIdFromText(`${node.title} ${node.summary} ${node.tags.join(' ')}`);
    if (inferred && inferred !== primaryTargetId && (blockedTargetCounts[inferred] ?? 0) === 0) {
      return inferred;
    }
  }
  const fallbacks = [
    'quadro-de-campo',
    'robo-companheiro',
    'ponte-riacho',
    'cabana-troncos',
    'margem-vagalumes',
    'trilha-leste',
    'flora-cogumelos',
    'flora-arbusto-florido',
  ];
  const len = fallbacks.length;
  const start = ((rotationOffset % len) + len) % len;
  for (let i = 0; i < len; i++) {
    const candidate = fallbacks[(start + i) % len];
    if (candidate !== primaryTargetId && (blockedTargetCounts[candidate] ?? 0) === 0) {
      return candidate;
    }
  }
  return null;
}

export interface GoalEvaluation {
  goal: CocoGoal;
  importanceScore: number;
  urgencyScore: number;
  interestScore: number;
  difficultyScore: number;
  finalScore: number;
  targetId: string | null;
  linkedInvestigation: CocoInvestigation | null;
  recommendation: 'execute' | 'defer' | 'abandon';
  justification: string;
}

export interface GoalSelectionInput {
  goals: readonly CocoGoal[];
  mindState: CocoMindState;
  memoryContext: CognitiveMemoryContext;
  currentFocusGoalId?: string | null;
  focusCommitmentCycles?: number;
  blockedGoalCounts?: Record<string, number>;
  blockedTargetCounts?: Record<string, number>;
  pendingTopics?: readonly string[];
}

export function evaluateGoal(
  goal: CocoGoal,
  personality: CocoPersonality,
  emotional: CocoEmotionalState,
  memoryContext: CognitiveMemoryContext,
  options: {
    currentFocusGoalId?: string | null;
    blockedGoalCounts?: Record<string, number>;
    blockedTargetCounts?: Record<string, number>;
    pendingTopics?: readonly string[];
  } = {},
): GoalEvaluation {
  const linkedInvestigation =
    (goal.relatedInvestigationId
      ? memoryContext.activeInvestigations.find((i) => i.id === goal.relatedInvestigationId) ??
        memoryContext.pausedInvestigations.find((i) => i.id === goal.relatedInvestigationId)
      : undefined) ??
    memoryContext.activeInvestigations.find((i) => {
      const t = i.topic.toLowerCase();
      const d = `${goal.description} ${goal.reason}`.toLowerCase();
      return d.includes(t) || t.includes(goal.description.toLowerCase());
    }) ??
    null;

  const targetId =
    inferTargetIdFromText(goal.description) ??
    inferTargetIdFromText(linkedInvestigation?.topic) ??
    inferTargetIdFromText(goal.reason) ??
    inferTargetIdFromMemoryNodes(goal.description, memoryContext.relatedNodes);

  const goalBlockCount = options.blockedGoalCounts?.[goal.id] ?? 0;
  const targetBlockCount = targetId ? options.blockedTargetCounts?.[targetId] ?? 0 : 0;
  const totalBlockCount = Math.max(goalBlockCount, targetBlockCount);

  // Importância: prioridade do objetivo + peso extra se ligado a investigação ativa
  const invActiveBonus = linkedInvestigation?.status === 'active' ? 24 : 0;
  const importanceScore = Math.min(100, goal.priority + invActiveBonus);

  // Urgência: se há evento pendente no tema ou investigação já bem encaminhada
  const pendingMatch = (options.pendingTopics ?? []).some((t) =>
    `${goal.description} ${goal.reason}`.toLowerCase().includes(t.toLowerCase()),
  );
  const urgencyScore = Math.min(
    100,
    35 +
      (pendingMatch ? 30 : 0) +
      (linkedInvestigation ? Math.round(linkedInvestigation.progress * 0.35) : 0) +
      (goal.priority >= 75 ? 15 : 0),
  );

  // Interesse: personalidade curiosa + estado emocional + interesse correspondente
  const matchingInterest = memoryContext.currentInterests.find((i) =>
    `${goal.description} ${goal.reason}`.toLowerCase().includes(i.topic.toLowerCase()),
  );
  const interestScore = Math.min(
    100,
    Math.round(
      personality.curiosity * 0.45 +
        emotional.currentInterest * 0.35 +
        (matchingInterest ? matchingInterest.importance * 0.25 : 10),
    ),
  );

  // Dificuldade: bloqueios físicos acumulados + fadiga + medo relativo à coragem
  const fatigue = Math.max(0, 45 - emotional.energy) + Math.max(0, emotional.restNeed - 60);
  const fearPenalty =
    emotional.fear > 50 && personality.caution >= personality.courage
      ? (emotional.fear - 45) * 0.7
      : 0;
  const difficultyScore = Math.min(
    100,
    Math.round(totalBlockCount * 28 + fatigue * 0.7 + fearPenalty),
  );

  // Compatibilidade com energia/emoção e decisão de adiar/abandonar
  const tired = emotional.energy < 28 || emotional.restNeed > 76;
  const veryFearful = emotional.fear > 65 && personality.caution >= personality.courage;

  let recommendation: GoalEvaluation['recommendation'] = 'execute';
  let justification = 'Objetivo compatível com energia, emoção e prioridades atuais.';

  if (
    totalBlockCount >= 3 ||
    (totalBlockCount >= 2 && personality.persistence < 52 && goal.priority < 80)
  ) {
    recommendation = 'abandon';
    justification =
      'Objetivo abandonado após bloqueios físicos repetidos com persistência moderada/baixa.';
  } else if (totalBlockCount >= 1 && goal.priority < 75) {
    recommendation = 'defer';
    justification = 'Objetivo adiado temporariamente devido a bloqueio no trajeto.';
  } else if (tired && goal.priority < 88) {
    recommendation = 'defer';
    justification = 'Objetivo adiado para priorizar descanso devido à energia baixa.';
  } else if (veryFearful && difficultyScore >= 45) {
    recommendation = 'defer';
    justification = 'Objetivo adiado por cautela diante do medo elevado no momento.';
  }

  // Histerese de compromisso: mantém estabilidade no objetivo focado atual
  const commitmentBonus =
    options.currentFocusGoalId === goal.id && recommendation === 'execute' ? 18 : 0;
  const statusPenalty = goal.status === 'pending' ? 8 : 0;

  const finalScore =
    importanceScore * 0.36 +
    urgencyScore * 0.24 +
    interestScore * 0.24 -
    difficultyScore * 0.24 -
    statusPenalty +
    commitmentBonus;

  return {
    goal,
    importanceScore,
    urgencyScore,
    interestScore,
    difficultyScore,
    finalScore,
    targetId,
    linkedInvestigation,
    recommendation,
    justification,
  };
}

export function selectBestGoalEvaluation(input: GoalSelectionInput): GoalEvaluation | null {
  const candidates = input.goals.filter(
    (g) => g.status === 'active' || g.status === 'pending',
  );
  if (candidates.length === 0) return null;

  const evaluations = candidates.map((goal) =>
    evaluateGoal(goal, input.mindState.personality, input.mindState.emotional, input.memoryContext, {
      currentFocusGoalId: input.currentFocusGoalId,
      blockedGoalCounts: input.blockedGoalCounts,
      blockedTargetCounts: input.blockedTargetCounts,
      pendingTopics: input.pendingTopics,
    }),
  );

  // Prioriza objetivos executáveis; se nenhum for executável, retorna o primeiro para adiar/abandonar
  const executable = evaluations.filter((e) => e.recommendation === 'execute');
  const pool = executable.length > 0 ? executable : evaluations;
  pool.sort((a, b) => b.finalScore - a.finalScore);
  return pool[0] ?? null;
}

export function hasCompletedInvestigationForTopic(
  topic: string,
  mindState: CocoMindState,
): boolean {
  const needle = topic.trim().toLowerCase();
  if (!needle) return false;
  return mindState.interests.investigations.some(
    (inv) =>
      inv.status === 'completed' &&
      (inv.topic.toLowerCase() === needle ||
        inv.topic.toLowerCase().includes(needle) ||
        needle.includes(inv.topic.toLowerCase())),
  );
}

export function pickMemoryRelatedRevisit(
  mindState: CocoMindState,
  memoryContext: CognitiveMemoryContext,
  blockedTargetCounts: Record<string, number> = {},
): { topic: string; targetId: string | null; reason: string } | null {
  const dormantOrPast: CocoInterest | undefined =
    mindState.interests.current.find((i) => i.status === 'dormant') ??
    mindState.interests.pastInterests[0];

  if (dormantOrPast) {
    const targetId = inferTargetIdFromText(`${dormantOrPast.topic} ${dormantOrPast.context}`);
    if (!targetId || (blockedTargetCounts[targetId] ?? 0) === 0) {
      return {
        topic: dormantOrPast.topic,
        targetId,
        reason: `Lembrança anterior sobre "${dormantOrPast.topic}" despertou vontade de revisitar`,
      };
    }
  }

  const hasPersonalHistory =
    mindState.experiences.length > 0 ||
    mindState.interests.pastInterests.length > 0 ||
    mindState.interests.current.some((i) => i.status === 'dormant');

  if (hasPersonalHistory) {
    for (const node of [...memoryContext.relatedNodes, ...memoryContext.neighborNodes]) {
      const targetId = inferTargetIdFromText(`${node.title} ${node.summary} ${node.tags.join(' ')}`);
      if (targetId && (blockedTargetCounts[targetId] ?? 0) === 0) {
        return {
          topic: node.title,
          targetId,
          reason: `Memória associada ("${node.title}") convida a retornar ao local`,
        };
      }
    }
  }

  return null;
}

function inferTargetIdFromMemoryNodes(
  text: string,
  nodes: readonly MemoryNode[],
): string | null {
  const tokens = text
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  for (const node of nodes) {
    const hay = `${node.title} ${node.summary} ${node.tags.join(' ')}`.toLowerCase();
    if (tokens.some((tok) => hay.includes(tok))) {
      const inferred = inferTargetIdFromText(hay);
      if (inferred) return inferred;
    }
  }
  return null;
}
