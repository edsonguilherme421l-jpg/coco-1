import type { MemoryNode, MemoryNodeType } from '../../memoria/types';
import type { CocoExperience } from '../mind/types';

export type MemoryContentTier =
  | 'routine_event'
  | 'ephemeral_thought'
  | 'meaningful_memory';

export type OperationalActivityCategory =
  | 'descanso'
  | 'caminhada_deslocamento'
  | 'observacao_rotineira'
  | 'exploracao_rotineira'
  | 'evento_autonomia'
  | 'reflexao_rotineira'
  | 'estudo_no_quadro';

export interface OperationalActivityEntry {
  id: string;
  at: string;
  category: OperationalActivityCategory;
  title: string;
  summary: string;
  zoneLabel?: string;
  targetId?: string | null;
  source: 'autonomy' | 'cognitive_thought' | 'experience_filter';
}

export interface MemoryImportanceCriteria {
  hasNewInformation: boolean;
  isDiscovery: boolean;
  isLearning: boolean;
  isMeaningfulQuestion: boolean;
  isSignificantExperience: boolean;
  contributesToKnowledgeOrIdentity: boolean;
  isDuplicateOfExisting: boolean;
}

export interface MemoryWorthinessCandidate {
  id?: string;
  type: MemoryNodeType;
  title: string;
  summary: string;
  tags?: readonly string[];
  importance?: number; // 0..1 ou 0..100
  metadata?: Record<string, unknown>;
}

export interface MemoryWorthinessContext {
  existingNodes: readonly MemoryNode[];
  isRoutineAutonomyEvent?: boolean;
  isPlayerDialogue?: boolean;
  hasConversationOrExperimentTrigger?: boolean;
  hasActiveResearchContext?: boolean;
  hasConcreteFinding?: boolean;
}

export interface MemoryWorthinessDecision {
  shouldPersist: boolean;
  tier: MemoryContentTier;
  routineCategory?: OperationalActivityCategory;
  criteria: MemoryImportanceCriteria;
  reasons: string[];
}

export interface NodeNoiseClassification {
  nodeId: string;
  title: string;
  type: MemoryNodeType;
  tier: MemoryContentTier;
  routineCategory?: OperationalActivityCategory;
  reason: string;
}

export interface MemoryNoiseAuditReport {
  totalAnalyzed: number;
  meaningfulMemoryCount: number;
  ephemeralThoughtCount: number;
  routineEventCount: number;
  byRoutineCategory: Record<OperationalActivityCategory, number>;
  classified: NodeNoiseClassification[];
}

const STOP_WORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'por', 'para', 'com',
  'um', 'uma', 'uns', 'umas', 'e', 'ou', 'mas', 'que', 'se', 'o', 'a', 'os', 'as',
  'ao', 'aos', 'à', 'às', 'é', 'foi', 'ser', 'estar', 'ter', 'haver', 'fazer', 'dizer',
  'ver', 'dar', 'saber', 'querer', 'poder', 'ficar', 'vir', 'observou', 'notou', 'viu',
  'coco', 'perto', 'aqui', 'ali', 'lá', 'está', 'era', 'seria', 'sobre', 'entre', 'como',
  'quando', 'onde', 'qual', 'quais', 'quem', 'este', 'esta', 'estes', 'estas', 'esse',
  'essa', 'esses', 'essas', 'seu', 'sua', 'seus', 'suas', 'meu', 'minha', 'descoberta',
  'observacao', 'hipotese', 'duvida', 'investigacao', 'conhecimento', 'curiosidade',
  'experiencia', 'relacionei', 'lembranca', 'bosque', 'pista', 'pistas', 'registro',
  'nota', 'assunto', 'isso', 'ainda', 'mesmo', 'mais', 'menos',
]);

export function normalizeGateText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractGateKeywords(text: string): Set<string> {
  const words = normalizeGateText(text)
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return new Set(words);
}

function normalizeImportance01(raw: number | undefined, fallback = 0.6): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  const val = raw > 1 ? raw / 100 : raw;
  return Math.max(0, Math.min(1, val));
}

const ROUTINE_PATTERNS: Array<{
  pattern: RegExp;
  category: OperationalActivityCategory;
  reason: string;
}> = [
  {
    pattern:
      /\b(coco descansou|voltou a descansar|inicio de descanso|descansando em um cantinho|descansar em silencio|momento de calma ajudou a consolidar impressoes|recuperar energia para os proximos objetivos)\b/i,
    category: 'descanso',
    reason: 'Evento rotineiro de descanso/recuperação de energia',
  },
  {
    pattern:
      /\b(coco continuou caminhando|continuou caminhando|retomando caminhada|encontrou um obstaculo e mudou de rota|desvio necessario perto de|obstaculo em|mudou de direcao|melhor buscar outra rota segura|exigem rota alternativa pela navegacao)\b/i,
    category: 'caminhada_deslocamento',
    reason: 'Evento operacional de caminhada, desvio ou mudança de rota',
  },
  {
    pattern:
      /\b(coco parou e refletiu|parou e refletiu|reflexao tranquila no bosque)\b/i,
    category: 'reflexao_rotineira',
    reason: 'Reflexão rotineira de pausa sem nova descoberta',
  },
  {
    pattern:
      /\b(coco observou o ambiente|observou o ambiente|parando para observar os sons|observando o bosque em silencio|passei perto .* novamente)\b/i,
    category: 'observacao_rotineira',
    reason: 'Observação rotineira do ambiente sem achado novo',
  },
  {
    pattern:
      /\b(coco decidiu explorar|decidiu explorar|estado de autonomia|chegou e observou|chegou a um ponto de interesse em|explorei com atencao .* notando detalhes marcantes no ambiente|parei junto a .* para examinar cada nuance com curiosidade|observei de perto .* descobrindo novas pistas)\b/i,
    category: 'exploracao_rotineira',
    reason: 'Evento automático de exploração ou chegada rotineira sem descoberta concreta',
  },
  {
    pattern:
      /\b(abriu o quadro de descobertas|consultou o quadro de descobertas|consulta ao quadro de descobertas)\b/i,
    category: 'estudo_no_quadro',
    reason: 'Consulta operacional ao Quadro de Descobertas sem novo aprendizado consolidado',
  },
];

export function matchRoutineMemoryPattern(
  title: string,
  summary: string,
  tags: readonly string[] = [],
  metadata?: Record<string, unknown>,
): {
  isRoutine: boolean;
  category?: OperationalActivityCategory;
  reason?: string;
} {
  if (metadata?.isRoutineAutonomyEvent === true) {
    const cat =
      typeof metadata.routineCategory === 'string'
        ? (metadata.routineCategory as OperationalActivityCategory)
        : 'evento_autonomia';
    return {
      isRoutine: true,
      category: cat,
      reason: 'Marcado como evento operacional de autonomia',
    };
  }

  const combined = normalizeGateText(`${title} ${summary}`);
  for (const rule of ROUTINE_PATTERNS) {
    if (rule.pattern.test(combined)) {
      return {
        isRoutine: true,
        category: rule.category,
        reason: rule.reason,
      };
    }
  }

  const normalizedTags = tags.map((t) => normalizeGateText(t));
  if (
    normalizedTags.includes('descanso') &&
    normalizedTags.includes('reflexao') &&
    !/descoberta|conhecimento|experimento|investigacao/i.test(combined)
  ) {
    return {
      isRoutine: true,
      category: 'reflexao_rotineira',
      reason: 'Reflexão automática associada ao descanso sem novo aprendizado',
    };
  }

  return { isRoutine: false };
}

export function findEquivalentExistingNode(
  existingNodes: readonly MemoryNode[],
  candidate: Pick<MemoryWorthinessCandidate, 'id' | 'type' | 'title' | 'summary'>,
): MemoryNode | undefined {
  if (candidate.id) {
    const byId = existingNodes.find((n) => n.id === candidate.id);
    if (byId) return byId;
  }

  const titleNorm = normalizeGateText(candidate.title);
  if (titleNorm) {
    const exactTitle = existingNodes.find(
      (n) => n.type === candidate.type && normalizeGateText(n.title) === titleNorm,
    );
    if (exactTitle) return exactTitle;
  }

  const candidateKeywords = extractGateKeywords(candidate.title);
  if (candidateKeywords.size >= 2) {
    for (const node of existingNodes) {
      if (node.type !== candidate.type) continue;
      const nodeKeywords = extractGateKeywords(node.title);
      if (nodeKeywords.size === 0) continue;
      let shared = 0;
      for (const kw of candidateKeywords) {
        if (nodeKeywords.has(kw)) shared += 1;
      }
      const unionSize = new Set([...candidateKeywords, ...nodeKeywords]).size;
      const jaccard = unionSize > 0 ? shared / unionSize : 0;
      if (shared >= 2 && jaccard >= 0.5) {
        return node;
      }
    }
  }

  const summaryNorm = normalizeGateText(candidate.summary);
  if (summaryNorm.length >= 24) {
    const sameSummary = existingNodes.find(
      (n) => n.type === candidate.type && normalizeGateText(n.summary) === summaryNorm,
    );
    if (sameSummary) return sameSummary;
  }

  return undefined;
}

export function isRoutineOperationalExperience(
  experience: Pick<CocoExperience, 'type' | 'description' | 'importance' | 'memoryNodeId'>,
): boolean {
  const importance = Number.isFinite(experience.importance) ? experience.importance : 50;
  const descNorm = normalizeGateText(experience.description);

  // Descanso rotineiro e desvios de obstáculo pertencem ao estado/telemetria, não ao grafo
  if (experience.type === 'rest' && importance < 75) {
    return true;
  }
  if (
    experience.type === 'failure' &&
    /\b(obstaculo e mudou de rota|mudou de direcao|desvio)\b/i.test(descNorm) &&
    importance < 70
  ) {
    return true;
  }

  const routineMatch = matchRoutineMemoryPattern(experience.description, '');
  if (routineMatch.isRoutine && !experience.memoryNodeId && importance < 75) {
    return true;
  }

  return false;
}

export function evaluateMemoryNodeWorthiness(
  candidate: MemoryWorthinessCandidate,
  context: MemoryWorthinessContext,
): MemoryWorthinessDecision {
  const title = candidate.title.trim();
  const summary = candidate.summary.trim();
  const importance01 = normalizeImportance01(candidate.importance, 0.6);
  const reasons: string[] = [];

  if (!title || !summary) {
    return {
      shouldPersist: false,
      tier: 'routine_event',
      routineCategory: 'evento_autonomia',
      criteria: {
        hasNewInformation: false,
        isDiscovery: false,
        isLearning: false,
        isMeaningfulQuestion: false,
        isSignificantExperience: false,
        contributesToKnowledgeOrIdentity: false,
        isDuplicateOfExisting: false,
      },
      reasons: ['Registro vazio ou sem conteúdo informativo mínimo.'],
    };
  }

  const routineCheck = matchRoutineMemoryPattern(
    title,
    summary,
    candidate.tags ?? [],
    candidate.metadata,
  );
  const existingDuplicate = findEquivalentExistingNode(context.existingNodes, candidate);
  const isDuplicateOfExisting = Boolean(existingDuplicate);

  const hasConcreteResearchOverride =
    Boolean(context.hasConversationOrExperimentTrigger) ||
    Boolean(context.hasActiveResearchContext) ||
    Boolean(context.hasConcreteFinding);

  const effectiveRoutine =
    (Boolean(context.isRoutineAutonomyEvent) || routineCheck.isRoutine) &&
    !(
      hasConcreteResearchOverride &&
      candidate.type !== 'thought' &&
      !routineCheck.category?.match(/descanso|caminhada_deslocamento/)
    );

  const isLearning =
    candidate.type === 'knowledge' ||
    Boolean(candidate.metadata?.consolidated) ||
    Boolean(context.hasConversationOrExperimentTrigger && candidate.type !== 'thought');

  const isDiscovery =
    !effectiveRoutine &&
    (candidate.type === 'discovery' ||
      Boolean(context.hasConcreteFinding && candidate.type !== 'thought'));

  const isMeaningfulQuestion =
    !effectiveRoutine &&
    (candidate.type === 'question' ||
      candidate.type === 'investigation' ||
      candidate.type === 'hypothesis');

  const isSignificantExperience =
    !effectiveRoutine &&
    (candidate.type === 'experience' ||
      Boolean(context.isPlayerDialogue) ||
      Boolean(context.hasConversationOrExperimentTrigger) ||
      importance01 >= 0.68);

  const hasNewInformation =
    !effectiveRoutine &&
    !isDuplicateOfExisting &&
    summary.length >= 16 &&
    (isLearning ||
      isDiscovery ||
      isMeaningfulQuestion ||
      isSignificantExperience ||
      (candidate.type === 'observation' &&
        (hasConcreteResearchOverride || importance01 >= 0.55)));

  const contributesToKnowledgeOrIdentity =
    !effectiveRoutine &&
    (isLearning ||
      isDiscovery ||
      isMeaningfulQuestion ||
      isSignificantExperience ||
      candidate.type === 'place' ||
      candidate.type === 'item' ||
      candidate.type === 'collection' ||
      candidate.type === 'behavior');

  const criteria: MemoryImportanceCriteria = {
    hasNewInformation,
    isDiscovery,
    isLearning,
    isMeaningfulQuestion,
    isSignificantExperience,
    contributesToKnowledgeOrIdentity,
    isDuplicateOfExisting,
  };

  if (effectiveRoutine) {
    reasons.push(
      routineCheck.reason ??
        'Evento operacional/rotineiro preservado fora do grafo permanente de memórias.',
    );
    return {
      shouldPersist: false,
      tier: 'routine_event',
      routineCategory: routineCheck.category ?? 'evento_autonomia',
      criteria,
      reasons,
    };
  }

  // Pensamentos internos só entram no grafo quando carregam novidade real e relevância cognitiva
  if (candidate.type === 'thought') {
    const passesThoughtGate =
      !isDuplicateOfExisting &&
      hasNewInformation &&
      (hasConcreteResearchOverride || importance01 >= 0.72);
    if (!passesThoughtGate) {
      reasons.push(
        isDuplicateOfExisting
          ? 'Pensamento equivalente já registrado; mantido apenas no fluxo recente.'
          : 'Pensamento interno mantido no fluxo de pensamentos sem poluir o grafo permanente.',
      );
      return {
        shouldPersist: false,
        tier: 'ephemeral_thought',
        criteria,
        reasons,
      };
    }
  }

  // Observações genéricas sem vínculo investigativo nem novidade ficam fora do grafo
  if (
    candidate.type === 'observation' &&
    !hasConcreteResearchOverride &&
    importance01 < 0.55
  ) {
    reasons.push(
      'Observação pontual de baixa novidade mantida no histórico operacional.',
    );
    return {
      shouldPersist: false,
      tier: 'routine_event',
      routineCategory: 'observacao_rotineira',
      criteria,
      reasons,
    };
  }

  if (
    !hasNewInformation &&
    !isLearning &&
    !isDiscovery &&
    !isMeaningfulQuestion &&
    !isSignificantExperience
  ) {
    reasons.push('Registro sem valor cognitivo novo suficiente para integrar o grafo.');
    return {
      shouldPersist: false,
      tier: 'ephemeral_thought',
      criteria,
      reasons,
    };
  }

  if (
    isDuplicateOfExisting &&
    candidate.type !== 'investigation' &&
    candidate.type !== 'hypothesis' &&
    candidate.type !== 'knowledge' &&
    !candidate.id
  ) {
    reasons.push('Já existe memória equivalente no grafo.');
    return {
      shouldPersist: false,
      tier: 'meaningful_memory',
      criteria,
      reasons,
    };
  }

  reasons.push('Atende aos critérios cognitivos de relevância para o grafo de memória.');
  return {
    shouldPersist: true,
    tier: 'meaningful_memory',
    criteria,
    reasons,
  };
}

/**
 * Classificação SOMENTE LEITURA de nós já existentes no grafo.
 * Não altera, não recria e não remove nenhum nó, ID ou aresta.
 */
export function classifyMemoryNodeNoise(
  nodes: readonly MemoryNode[],
): MemoryNoiseAuditReport {
  const byRoutineCategory: Record<OperationalActivityCategory, number> = {
    descanso: 0,
    caminhada_deslocamento: 0,
    observacao_rotineira: 0,
    exploracao_rotineira: 0,
    evento_autonomia: 0,
    reflexao_rotineira: 0,
    estudo_no_quadro: 0,
  };

  let meaningfulMemoryCount = 0;
  let ephemeralThoughtCount = 0;
  let routineEventCount = 0;
  const classified: NodeNoiseClassification[] = [];

  for (const node of nodes) {
    const routineMatch = matchRoutineMemoryPattern(
      node.title,
      node.summary,
      node.tags,
      node.metadata,
    );

    if (routineMatch.isRoutine) {
      const cat = routineMatch.category ?? 'evento_autonomia';
      routineEventCount += 1;
      byRoutineCategory[cat] += 1;
      classified.push({
        nodeId: node.id,
        title: node.title,
        type: node.type,
        tier: 'routine_event',
        routineCategory: cat,
        reason: routineMatch.reason ?? 'Evento operacional de rotina.',
      });
      continue;
    }

    if (
      node.type === 'thought' &&
      normalizeImportance01(node.importance, 0.5) < 0.72 &&
      !node.tags.includes('hipótese') &&
      !node.tags.includes('hipotese')
    ) {
      ephemeralThoughtCount += 1;
      classified.push({
        nodeId: node.id,
        title: node.title,
        type: node.type,
        tier: 'ephemeral_thought',
        reason: 'Pensamento efêmero sem marco investigativo consolidado.',
      });
      continue;
    }

    meaningfulMemoryCount += 1;
    classified.push({
      nodeId: node.id,
      title: node.title,
      type: node.type,
      tier: 'meaningful_memory',
      reason: 'Memória relevante para o grafo de conhecimento.',
    });
  }

  return {
    totalAnalyzed: nodes.length,
    meaningfulMemoryCount,
    ephemeralThoughtCount,
    routineEventCount,
    byRoutineCategory,
    classified,
  };
}
