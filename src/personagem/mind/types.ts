/**
 * Tipos da "mente própria" do Coco (ETAPA 1).
 *
 * Estrutura puramente local: nada aqui depende de rede, Supabase, Gemini ou IA externa.
 * Os nomes seguem o padrão do projeto (identificadores em inglês + rótulos em português),
 * mas os comentários referem-se aos conceitos pedidos em português.
 */

// ----------------------------------------------------------------------------
// Limites comuns
// ----------------------------------------------------------------------------

/** Todos os valores graduais ficam sempre entre 0 e 100 (inclusivo). */
export const COCO_VALUE_MIN = 0;
export const COCO_VALUE_MAX = 100;

// ----------------------------------------------------------------------------
// Personalidade (tendências de comportamento, NÃO emoções momentâneas)
// ----------------------------------------------------------------------------

export type CocoPersonalityTrait =
  | 'curiosity' // Curiosidade
  | 'courage' // Coragem
  | 'caution' // Cautela
  | 'playfulness' // Brincadeira
  | 'persistence' // Persistência
  | 'sociability' // Sociabilidade
  | 'creativity'; // Criatividade

export const COCO_PERSONALITY_TRAITS: readonly CocoPersonalityTrait[] = [
  'curiosity',
  'courage',
  'caution',
  'playfulness',
  'persistence',
  'sociability',
  'creativity',
];

/** Rótulos em português para exibição (não afetam a lógica). */
export const COCO_PERSONALITY_TRAIT_LABELS: Record<CocoPersonalityTrait, string> = {
  curiosity: 'Curiosidade',
  courage: 'Coragem',
  caution: 'Cautela',
  playfulness: 'Brincadeira',
  persistence: 'Persistência',
  sociability: 'Sociabilidade',
  creativity: 'Criatividade',
};

export type CocoPersonality = Record<CocoPersonalityTrait, number>;

// ----------------------------------------------------------------------------
// Estado emocional e necessidades (momentâneos, SEPARADOS da personalidade)
// ----------------------------------------------------------------------------

export type CocoEmotionKey =
  | 'energy' // Energia
  | 'currentInterest' // Interesse atual
  | 'confidence' // Confiança (momentânea; não é a mesma coisa que Coragem)
  | 'fear' // Medo (momentâneo; não é a mesma coisa que Cautela)
  | 'desireToPlay' // Vontade de brincar
  | 'restNeed' // Necessidade de descanso
  | 'socialNeed'; // Necessidade de interação social

export const COCO_EMOTION_KEYS: readonly CocoEmotionKey[] = [
  'energy',
  'currentInterest',
  'confidence',
  'fear',
  'desireToPlay',
  'restNeed',
  'socialNeed',
];

export const COCO_EMOTION_LABELS: Record<CocoEmotionKey, string> = {
  energy: 'Energia',
  currentInterest: 'Interesse atual',
  confidence: 'Confiança',
  fear: 'Medo',
  desireToPlay: 'Vontade de brincar',
  restNeed: 'Necessidade de descanso',
  socialNeed: 'Necessidade de interação social',
};

export interface CocoEmotionalState {
  /** Energia física/vital disponível. */
  energy: number;
  /** Nível de interesse atual (intensidade do foco), não a lista de interesses. */
  currentInterest: number;
  /** Confiança momentânea (≠ traço Coragem). */
  confidence: number;
  /** Medo momentâneo (≠ traço Cautela). */
  fear: number;
  /** Vontade de brincar no momento. */
  desireToPlay: number;
  /** Necessidade de descanso no momento. */
  restNeed: number;
  /** Necessidade de interação social no momento. */
  socialNeed: number;
}

// ----------------------------------------------------------------------------
// Curiosidades e interesses (cada um com contexto + importância, não só palavra)
// ----------------------------------------------------------------------------

export type CocoInterestStatus = 'active' | 'paused' | 'resolved' | 'dormant';

export interface CocoInterest {
  id: string;
  /** Assunto/tema. */
  topic: string;
  /** Contexto em que surgiu / por que importa. */
  context: string;
  /** Importância 0..100. */
  importance: number;
  status: CocoInterestStatus;
  /** Origem (experiência, marco, conversa, objeto). */
  origin?: string;
  createdAt: string;
  lastRevisitedAt: string;
  /** Quantas vezes foi revisitado/retomado. */
  timesRevisited: number;
  tags: string[];
}

export type CocoCuriosityStatus = 'sparked' | 'investigating' | 'answered' | 'set-aside';

/** Assunto que despertou curiosidade. */
export interface CocoCuriosity {
  id: string;
  topic: string;
  context: string;
  /** Importância 0..100. */
  importance: number;
  status: CocoCuriosityStatus;
  createdAt: string;
  lastUpdatedAt: string;
  relatedInterestId?: string;
}

export type CocoOpenQuestionStatus = 'open' | 'answered' | 'abandoned';

/** Pergunta ainda sem resposta. */
export interface CocoOpenQuestion {
  id: string;
  question: string;
  context: string;
  /** Importância 0..100. */
  importance: number;
  status: CocoOpenQuestionStatus;
  askedAt: string;
  answeredAt?: string;
  answer?: string;
  relatedInterestId?: string;
  suggestedBy?: 'coco' | 'player';
}

export type CocoInvestigationStatus = 'active' | 'paused' | 'completed' | 'abandoned';

/** Investigação em andamento. */
export interface CocoInvestigation {
  id: string;
  topic: string;
  question: string;
  hypothesis?: string;
  /** Progresso 0..100. */
  progress: number;
  status: CocoInvestigationStatus;
  relatedInterestId?: string;
  relatedGoalId?: string;
  startedAt: string;
  updatedAt: string;
  /** Achados registrados ao longo da investigação. */
  findings: string[];
}

export type CocoResearchNoteStatus =
  | 'duvida_aberta'
  | 'aguardando_observacao'
  | 'em_estudo'
  | 'aguardando_evidencias'
  | 'concluida'
  | 'reaberta';

export const COCO_RESEARCH_NOTE_STATUS_LABELS: Record<CocoResearchNoteStatus, string> = {
  duvida_aberta: 'Dúvida aberta',
  aguardando_observacao: 'Aguardando observação',
  em_estudo: 'Em estudo',
  aguardando_evidencias: 'Aguardando evidências',
  concluida: 'Concluída',
  reaberta: 'Reaberta',
};

export type CocoResearchNoteHistoryKind =
  | 'created'
  | 'observation'
  | 'hypothesis'
  | 'evidence'
  | 'studied'
  | 'status_changed'
  | 'concluded'
  | 'reopened';

export interface CocoResearchNoteHistoryEntry {
  at: string;
  kind: CocoResearchNoteHistoryKind;
  summary: string;
  status: CocoResearchNoteStatus;
}

export type CocoEvidenceSource =
  | 'observacao_direta'
  | 'experimento'
  | 'pesquisa_livro'
  | 'conversa'
  | 'memoria';

export const COCO_EVIDENCE_SOURCE_LABELS: Record<CocoEvidenceSource, string> = {
  observacao_direta: 'Observação direta',
  experimento: 'Experimento',
  pesquisa_livro: 'Pesquisa / livro',
  conversa: 'Conversa',
  memoria: 'Memória',
};

export type CocoHypothesisOrigin =
  | 'coco_observacao'
  | 'coco_reflexao'
  | 'sugestao_jogador'
  | 'conversa'
  | 'experimento'
  | 'memoria';

export const COCO_HYPOTHESIS_ORIGIN_LABELS: Record<CocoHypothesisOrigin, string> = {
  coco_observacao: 'Observação do Coco',
  coco_reflexao: 'Reflexão do Coco',
  sugestao_jogador: 'Sugestão do jogador',
  conversa: 'Conversa no bosque',
  experimento: 'Resultado de experimento',
  memoria: 'Associação com memória',
};

export type CocoHypothesisStatus = 'em_analise' | 'apoiada' | 'enfraquecida' | 'contradita';

export const COCO_HYPOTHESIS_STATUS_LABELS: Record<CocoHypothesisStatus, string> = {
  em_analise: 'Em análise (não confirmada)',
  apoiada: 'Apoiada por pistas',
  enfraquecida: 'Enfraquecida',
  contradita: 'Contradita (reavaliar)',
};

export interface CocoBoardHypothesis {
  id: string;
  text: string;
  origin: CocoHypothesisOrigin;
  status: CocoHypothesisStatus;
  confirmed: false;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CocoBoardEvidence {
  id: string;
  kind: 'observation' | 'evidence';
  text: string;
  source: CocoEvidenceSource;
  supportsHypothesisId?: string;
  contradictsHypothesisId?: string;
  createdAt: string;
}

/** Anotação estruturada no Caderno Autônomo de Pesquisas de Coco. */
export interface CocoResearchNote {
  id: string;
  title: string;
  mainQuestion: string;
  topic: string;
  curiosityReason: string;
  status: CocoResearchNoteStatus;
  targetId?: string | null;
  observations: string[];
  knownFacts: string[];
  openGaps: string[];
  hypotheses: string[];
  evidence: string[];
  hypothesisEntries?: CocoBoardHypothesis[];
  evidenceEntries?: CocoBoardEvidence[];
  suggestedBy?: 'coco' | 'player';
  lastBoardOrganizedAt?: string;
  conclusion?: string;
  studyCount: number;
  createdAt: string;
  updatedAt: string;
  lastStudiedAt?: string;
  linkedMemoryNodeIds: string[];
  linkedInvestigationIds: string[];
  linkedGoalIds: string[];
  linkedDiaryEntryIds: string[];
  history: CocoResearchNoteHistoryEntry[];
}

export interface CocoResearchNoteInput {
  title: string;
  mainQuestion: string;
  topic?: string;
  curiosityReason: string;
  status?: CocoResearchNoteStatus;
  targetId?: string | null;
  observations?: string[];
  knownFacts?: string[];
  openGaps?: string[];
  hypotheses?: string[];
  evidence?: string[];
  suggestedBy?: 'coco' | 'player';
  hypothesisOrigin?: CocoHypothesisOrigin;
  evidenceSource?: CocoEvidenceSource;
  linkedMemoryNodeIds?: string[];
  linkedInvestigationIds?: string[];
  linkedGoalIds?: string[];
  linkedDiaryEntryIds?: string[];
}

export interface CocoResearchNoteUpdatePatch {
  title?: string;
  mainQuestion?: string;
  topic?: string;
  curiosityReason?: string;
  status?: CocoResearchNoteStatus;
  targetId?: string | null;
  addObservation?: string;
  addKnownFact?: string;
  addOpenGap?: string;
  resolveOpenGap?: string;
  addHypothesis?: string;
  addEvidence?: string;
  hypothesisOrigin?: CocoHypothesisOrigin;
  evidenceSource?: CocoEvidenceSource;
  lastBoardOrganizedAt?: string;
  conclusion?: string;
  linkedMemoryNodeId?: string;
  linkedInvestigationId?: string;
  linkedGoalId?: string;
  linkedDiaryEntryId?: string;
  studiedNow?: boolean;
  historyKind?: CocoResearchNoteHistoryKind;
  historySummary?: string;
}

export interface CocoInterestsState {
  /** Interesses atuais. */
  current: CocoInterest[];
  /** Assuntos que despertaram curiosidade. */
  curiosities: CocoCuriosity[];
  /** Perguntas ainda sem resposta. */
  openQuestions: CocoOpenQuestion[];
  /** Investigações em andamento. */
  investigations: CocoInvestigation[];
  /** Interesses antigos que podem ser retomados. */
  pastInterests: CocoInterest[];
  /** Anotações do Caderno Autônomo de Pesquisas. */
  researchNotes?: CocoResearchNote[];
}

// ----------------------------------------------------------------------------
// Objetivos (goals)
// ----------------------------------------------------------------------------

export type CocoGoalStatus = 'pending' | 'active' | 'completed' | 'abandoned' | 'blocked';

/** Prioridade 0..100 (100 = mais urgente/importante). */
export type CocoGoalPriority = number;

export interface CocoGoal {
  /** Identificador. */
  id: string;
  /** Descrição. */
  description: string;
  /** Motivo (por que Coco quer isso). */
  reason: string;
  /** Prioridade 0..100. */
  priority: CocoGoalPriority;
  /** Estado. */
  status: CocoGoalStatus;
  /** Progresso 0..100. */
  progress: number;
  /** Relação com uma experiência. */
  relatedExperienceId?: string;
  /** Relação com um interesse. */
  relatedInterestId?: string;
  /** Relação com uma curiosidade. */
  relatedCuriosityId?: string;
  /** Relação com uma investigação. */
  relatedInvestigationId?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface CocoGoalInput {
  description: string;
  reason: string;
  priority?: CocoGoalPriority;
  status?: CocoGoalStatus;
  progress?: number;
  relatedExperienceId?: string;
  relatedInterestId?: string;
  relatedCuriosityId?: string;
  relatedInvestigationId?: string;
}

// ----------------------------------------------------------------------------
// Experiências
// ----------------------------------------------------------------------------

/** Tipos conhecidos de acontecimento (string livre também é aceita). */
export type CocoExperienceType =
  | 'exploration' // exploração
  | 'discovery' // descoberta
  | 'investigation' // investigação
  | 'observation' // observação
  | 'social' // interação social
  | 'conversation' // conversa
  | 'play' // brincadeira
  | 'rest' // descanso
  | 'scare' // susto / ameaça
  | 'success' // sucesso
  | 'failure' // falha / obstáculo
  | 'creation' // criação
  | 'other';

/** Preparado para futura ligação ao grafo de memória (Supabase). Não persiste agora. */
export type CocoMemorySyncState = 'local' | 'pending' | 'synced' | 'error';

/** Efeito provocado no estado mental (deltas pequenos e limitados). */
export interface CocoMentalEffect {
  personality?: Partial<CocoPersonality>;
  emotional?: Partial<CocoEmotionalState>;
  note?: string;
}

export interface CocoExperience {
  id: string;
  /** Tipo de acontecimento. */
  type: CocoExperienceType | string;
  /** Descrição. */
  description: string;
  /** Local, quando disponível. */
  location?: string;
  /** Objeto envolvido, quando disponível. */
  involvedObject?: string;
  /** Personagem envolvido, quando disponível. */
  involvedCharacter?: string;
  /** Intensidade 0..100. */
  intensity: number;
  /** Importância 0..100. */
  importance: number;
  /** Data/instante ISO da experiência. */
  occurredAt: string;
  /** Efeito provocado no estado mental. */
  effectOnMentalState?: CocoMentalEffect;
  // --- preparação para memória persistente (Supabase) no futuro; não usado agora ---
  /** id de `MemoryNode` no grafo, quando sincronizado no futuro. */
  memoryNodeId?: string;
  /** ids de `MemoryEdge`, quando sincronizado no futuro. */
  memoryEdgeIds?: string[];
  /** Estado de sincronização com a memória persistente. */
  memorySync?: CocoMemorySyncState;
}

/** Entrada para registrar uma experiência (campos auto-preenchidos quando omitidos). */
export interface CocoExperienceInput {
  type: CocoExperienceType | string;
  description: string;
  location?: string;
  involvedObject?: string;
  involvedCharacter?: string;
  /** 0..100 (padrão 50). */
  intensity?: number;
  /** 0..100 (padrão 50). */
  importance?: number;
  /** ISO; padrão agora. */
  occurredAt?: string;
  effectOnMentalState?: CocoMentalEffect;
  memoryNodeId?: string;
  memoryEdgeIds?: string[];
  memorySync?: CocoMemorySyncState;
  /** Se informado, registra/refresca um interesse relacionado. */
  interestTopic?: string;
  /** Se informado, cria/atualiza uma curiosidade relacionada. */
  curiosityTopic?: string;
  /** Se informado, registra uma pergunta em aberto. */
  openQuestion?: string;
  /** Se informado, cria um objetivo a partir desta experiência. */
  goalDescription?: string;
}

// ----------------------------------------------------------------------------
// Estado mental completo + influência na autonomia
// ----------------------------------------------------------------------------

export interface CocoMindState {
  /** Versão do schema (para evolução futura / persistência). */
  schemaVersion: 1;
  personality: CocoPersonality;
  emotional: CocoEmotionalState;
  interests: CocoInterestsState;
  /** id do interesse atualmente em foco (dentro de `interests.current`), se houver. */
  activeInterestId: string | null;
  goals: CocoGoal[];
  experiences: CocoExperience[];
  /** Contagem total acumulada de experiências registradas. */
  totalExperiences: number;
  /** Contagem de experiências por tipo. */
  experienceCountsByType: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Informação que a mente disponibiliza para o sistema de decisão EXISTENTE.
 * Não substitui `CocoAutonomyEngine`; apenas modula levemente e com limites.
 * Multiplicadores ~1.0 significam "sem mudança".
 */
export interface CocoAutonomyInfluence {
  /** >1: Coco curioso/interessado demonstra maior interesse em marcos desconhecidos. */
  interestBias: number;
  /** >1: Coco cansado / com necessidade de descanso prioriza descanso. */
  restPriority: number;
  /** >1: Coco brincalhão procura atividades recreativas. */
  playBias: number;
  /** >1: Coco social procura interação. */
  socialSeek: number;
  /** >1: Coco persistente insiste mais em investigações. */
  persistenceBias: number;
  /** Informativo; NÃO altera navegação/pathfinding. */
  cautionBias: number;
  /** Informativo; NÃO altera navegação/pathfinding. */
  courage: number;
  /** Informativo. */
  creativityBias: number;
  /** Energia atual 0..100. */
  energyLevel: number;
  /** Curiosidade (traço) 0..100. */
  curiosityLevel: number;
  /** Medo momentâneo 0..100. */
  fearLevel: number;
  /** Necessidade de descanso 0..100. */
  restNeed: number;
  /** Interesse atualmente em foco, se houver. */
  activeInterest: CocoInterest | null;
  /** Objetivo ativo de maior prioridade, se houver. */
  activeGoal: CocoGoal | null;
  /** true quando energia baixa e/ou necessidade de descanso alta. */
  suggestsRest: boolean;
}
