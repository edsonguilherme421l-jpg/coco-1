/**
 * CocoMind — "mente própria" do Coco (ETAPA 1).
 *
 * Estrutura mental central, 100% LOCAL (sem rede, Supabase, Gemini, IA externa).
 * Guarda personalidade evolutiva, estado emocional/necessidades, curiosidades e
 * interesses, objetivos e registro estruturado de experiências. Conecta-se à
 * autonomia existente SEM substituí-la: `getAutonomyInfluence()` entrega
 * informação; `ingestAutonomyEvent()` registra experiências. Navegação,
 * pathfinding e mapa NÃO são tocados por esta classe.
 */
import type { CocoAutonomyEvent } from '../autonomy/types';
import {
  COCO_PERSONALITY_TRAITS,
  COCO_VALUE_MAX,
  COCO_VALUE_MIN,
  type CocoAutonomyInfluence,
  type CocoBoardEvidence,
  type CocoBoardHypothesis,
  type CocoCuriosity,
  type CocoCuriosityStatus,
  type CocoEmotionKey,
  type CocoEmotionalState,
  type CocoEvidenceSource,
  type CocoExperience,
  type CocoExperienceInput,
  type CocoExperienceType,
  type CocoGoal,
  type CocoGoalInput,
  type CocoGoalPriority,
  type CocoHypothesisOrigin,
  type CocoHypothesisStatus,
  type CocoInterest,
  type CocoInterestStatus,
  type CocoInterestsState,
  type CocoInvestigation,
  type CocoMentalEffect,
  type CocoMindState,
  type CocoOpenQuestion,
  type CocoPersonality,
  type CocoPersonalityTrait,
  type CocoResearchNote,
  type CocoResearchNoteHistoryEntry,
  type CocoResearchNoteHistoryKind,
  type CocoResearchNoteInput,
  type CocoResearchNoteStatus,
  type CocoResearchNoteUpdatePatch,
} from './types';

// ----------------------------------------------------------------------------
// Constantes de equilíbrio (sem aleatoriedade na personalidade)
// ----------------------------------------------------------------------------

const PERSONALITY_BASELINE = 50;
/** Fator de aprendizado: ajustes são sempre graduais. */
const PERSONALITY_LEARNING_RATE = 0.35;
/** Teto de variação de um traço por UMA experiência. */
const MAX_TRAIT_DELTA_PER_EXPERIENCE = 1.2;
/** Teto de variação de um traço aplicado de uma vez. */
const MAX_TRAIT_DELTA_PER_APPLY = 1.5;
/** O quanto a personalidade puxa influências nos biases de autonomia. */
const BIAS_GAIN = 0.5;
const BIAS_CLAMP = 0.25;

/** Personalidade inicial: equilibrada, curiosa e aberta a experiências. */
export const INITIAL_COCO_PERSONALITY: CocoPersonality = {
  curiosity: 58,
  courage: 48,
  caution: 52,
  playfulness: 55,
  persistence: 52,
  sociability: 55,
  creativity: 54,
};

/** Estado emocional/necessidades inicial. */
export const INITIAL_COCO_EMOTIONAL: CocoEmotionalState = {
  energy: 70,
  currentInterest: 50,
  confidence: 55,
  fear: 15,
  desireToPlay: 45,
  restNeed: 25,
  socialNeed: 35,
};

const EMOTIONAL_DEFAULTS = { ...INITIAL_COCO_EMOTIONAL };

// ----------------------------------------------------------------------------
// Utilitários
// ----------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Normaliza um valor para 0..100 com fallback seguro. */
function norm(v: number, fallback = PERSONALITY_BASELINE): number {
  if (!Number.isFinite(v)) return clamp(fallback, COCO_VALUE_MIN, COCO_VALUE_MAX);
  return clamp(v, COCO_VALUE_MIN, COCO_VALUE_MAX);
}

function clampTrait(v: number): number {
  return clamp(v, COCO_VALUE_MIN, COCO_VALUE_MAX);
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function jsonClone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

// ----------------------------------------------------------------------------
// Opções
// ----------------------------------------------------------------------------

export interface CocoMindOptions {
  initialPersonality?: Partial<CocoPersonality>;
  initialEmotional?: Partial<CocoEmotionalState>;
  /** Injetável p/ testes; padrão `new Date().toISOString()`. */
  now?: () => string;
  /** Prefixo de ids; padrão `coco-mind`. */
  idPrefix?: string;
  /** Limite de experiências mantidas em memória local. */
  maxExperiences?: number;
}

// ----------------------------------------------------------------------------
// CocoMind
// ----------------------------------------------------------------------------

export class CocoMind {
  private state: CocoMindState;
  private readonly now: () => string;
  private readonly idPrefix: string;
  private readonly maxExperiences: number;
  private idCounter = 0;

  constructor(options: CocoMindOptions = {}) {
    this.now = options.now ?? (() => new Date().toISOString());
    this.idPrefix = options.idPrefix ?? 'coco-mind';
    this.maxExperiences = options.maxExperiences ?? 500;

    const personality = { ...INITIAL_COCO_PERSONALITY };
    for (const trait of COCO_PERSONALITY_TRAITS) {
      const seed = options.initialPersonality?.[trait];
      if (typeof seed === 'number' && Number.isFinite(seed)) {
        personality[trait] = clampTrait(seed);
      }
    }

    const emotional: CocoEmotionalState = { ...EMOTIONAL_DEFAULTS };
    if (options.initialEmotional) {
      for (const key of Object.keys(emotional) as CocoEmotionKey[]) {
        const seed = options.initialEmotional[key];
        if (typeof seed === 'number' && Number.isFinite(seed)) {
          emotional[key] = clampTrait(seed);
        }
      }
    }

    const at = this.now();
    this.state = {
      schemaVersion: 1,
      personality,
      emotional,
      interests: emptyInterests(),
      activeInterestId: null,
      goals: [],
      experiences: [],
      totalExperiences: 0,
      experienceCountsByType: {},
      createdAt: at,
      updatedAt: at,
    };
  }

  // --------------------------------------------------------------------------
  // Leitura
  // --------------------------------------------------------------------------

  /** Snapshot profundo e imutável do estado mental. */
  public getState(): CocoMindState {
    return jsonClone(this.state);
  }

  public getPersonality(): CocoPersonality {
    return { ...this.state.personality };
  }

  public getTrait(trait: CocoPersonalityTrait): number {
    return this.state.personality[trait];
  }

  public getEmotionalState(): CocoEmotionalState {
    return { ...this.state.emotional };
  }

  public getInterests(): CocoInterestsState {
    return jsonClone(this.state.interests);
  }

  public getGoals(): CocoGoal[] {
    return jsonClone(this.state.goals);
  }

  public getExperiences(): CocoExperience[] {
    return jsonClone(this.state.experiences);
  }

  /** Alias `snapshot`. */
  public snapshot(): CocoMindState {
    return this.getState();
  }

  // --------------------------------------------------------------------------
  // Restauração de estado persistido (ETAPA 2B.2 — aditivo; NÃO reescreve a mente)
  // --------------------------------------------------------------------------

  /**
   * Restaura um estado mental completo vindo de uma memória persistente.
   *
   * - `null`/`undefined`/parcial: campos ausentes NÃO são sobrescritos por padrões.
   * - Personalidade/emoções: mescla traço a traço; valores inválidos são ignorados.
   * - Interesses/objetivos/experiências: restaurados apenas se presentes e válidos.
   * - Nunca lança; dados corrompidos são descartados com segurança.
   * - Avança o contador interno de ids para evitar colisões com ids restaurados.
   */
  public restoreState(state: Partial<CocoMindState> | null | undefined): void {
    if (!state || typeof state !== 'object') return;

    // personalidade (merge traço a traço; não sobrescreve com padrão)
    if (state.personality && typeof state.personality === 'object') {
      for (const trait of COCO_PERSONALITY_TRAITS) {
        const v = (state.personality as Partial<CocoPersonality>)[trait];
        if (typeof v === 'number' && Number.isFinite(v)) {
          this.state.personality[trait] = round(clampTrait(v));
        }
      }
    }

    // emoções/necessidades (merge; não sobrescreve com padrão)
    if (state.emotional && typeof state.emotional === 'object') {
      for (const key of Object.keys(this.state.emotional) as CocoEmotionKey[]) {
        const v = (state.emotional as Partial<CocoEmotionalState>)[key];
        if (typeof v === 'number' && Number.isFinite(v)) {
          this.state.emotional[key] = clampTrait(v);
        }
      }
    }

    // interesses/curiosidades/perguntas/investigações
    if (state.interests && typeof state.interests === 'object') {
      this.state.interests = restoreInterests(state.interests, this.state.interests);
    }
    if (state.activeInterestId === null || typeof state.activeInterestId === 'string') {
      this.state.activeInterestId = state.activeInterestId;
    }

    // objetivos
    if (Array.isArray(state.goals)) {
      this.state.goals = state.goals
        .map((g) => restoreGoal(g))
        .filter((g): g is CocoGoal => g !== null);
    }

    // experiências
    if (Array.isArray(state.experiences)) {
      const restored = state.experiences
        .map((e) => restoreExperience(e))
        .filter((e): e is CocoExperience => e !== null);
      restored.sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));
      this.state.experiences = restored.slice(0, this.maxExperiences);
    }

    // contadores (derivados persistidos; sem inventar valores)
    if (typeof state.totalExperiences === 'number' && Number.isFinite(state.totalExperiences) && state.totalExperiences >= 0) {
      this.state.totalExperiences = Math.floor(state.totalExperiences);
    } else {
      this.state.totalExperiences = Math.max(this.state.totalExperiences, this.state.experiences.length);
    }
    if (state.experienceCountsByType && typeof state.experienceCountsByType === 'object') {
      const counts: Record<string, number> = {};
      for (const [k, v] of Object.entries(state.experienceCountsByType)) {
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) counts[k] = Math.floor(v);
      }
      this.state.experienceCountsByType = counts;
    }

    // timestamps
    if (typeof state.createdAt === 'string' && state.createdAt) this.state.createdAt = state.createdAt;
    if (typeof state.updatedAt === 'string' && state.updatedAt) this.state.updatedAt = state.updatedAt;
    this.state.schemaVersion = 1;

    // evita colisão de ids com os restaurados
    const maxRestoredId = collectMaxIdCounter(this.state, this.idPrefix);
    this.idCounter = Math.max(this.idCounter, maxRestoredId, this.state.totalExperiences);

    this.touch();
  }

  // --------------------------------------------------------------------------
  // Atualização emocional (momentânea; SEPARADA da personalidade)
  // --------------------------------------------------------------------------

  /**
   * Aplica atualização emocional parcial com limites 0..100.
   * `reason` é informativo. Não altera personalidade.
   */
  public applyEmotionalUpdate(
    update: Partial<CocoEmotionalState>,
    _reason?: string,
  ): CocoEmotionalState {
    const e = this.state.emotional;
    for (const key of Object.keys(e) as CocoEmotionKey[]) {
      const v = update[key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        e[key] = clampTrait(v);
      }
    }
    this.touch();
    return { ...e };
  }

  /** Ajusta emocional por DELTAS (somado ao atual), com limites. */
  public nudgeEmotion(
    deltas: Partial<CocoEmotionalState>,
    _reason?: string,
  ): CocoEmotionalState {
    const e = this.state.emotional;
    for (const key of Object.keys(e) as CocoEmotionKey[]) {
      const d = deltas[key];
      if (typeof d === 'number' && Number.isFinite(d)) {
        e[key] = clampTrait(e[key] + d);
      }
    }
    this.touch();
    return { ...e };
  }

  /** Espelha energia vinda do motor de autonomia (não substitui o motor). */
  public syncFromEngineVitals(vitals: {
    energyPercent: number;
    curiosityPercent: number;
    attentionPercent: number;
  }): void {
    this.state.emotional.energy = clampTrait(norm(vitals.energyPercent, this.state.emotional.energy));
    this.touch();
  }

  /**
   * Evolução temporal passiva (necessidades/emoções), sempre com limites.
   * NÃO altera personalidade (isso só acontece via experiências).
   */
  public tick(deltaSeconds: number): CocoEmotionalState {
    const dt = clamp(Number.isFinite(deltaSeconds) ? deltaSeconds : 0, 0, 60);
    if (dt <= 0) return { ...this.state.emotional };
    const e = this.state.emotional;

    // necessidades sobem devagar; emoções transitórias decaem; interesse volta à base.
    e.restNeed = clampTrait(e.restNeed + dt * 0.35);
    e.socialNeed = clampTrait(e.socialNeed + dt * 0.12);
    e.fear = clampTrait(e.fear - dt * 0.8);
    e.currentInterest = clampTrait(e.currentInterest + (50 - e.currentInterest) * Math.min(1, dt * 0.04));
    e.desireToPlay = clampTrait(e.desireToPlay + (45 - e.desireToPlay) * Math.min(1, dt * 0.03));

    // interesses antigos podem ficar dormentes; nunca são apagados silenciosamente
    this.decayInterests(dt);

    this.touch();
    return { ...e };
  }

  // --------------------------------------------------------------------------
  // Personalidade evolutiva (gradual, determinística, com limites)
  // --------------------------------------------------------------------------

  /**
   * Aplica influência pequena e limitada a um traço. Nunca aleatório.
   * `cause` é informativo. Retorna novo valor do traço.
   */
  public applyPersonalityInfluence(
    trait: CocoPersonalityTrait,
    delta: number,
    _cause?: { source?: string; experienceId?: string; note?: string },
  ): number {
    if (!Number.isFinite(delta)) return this.state.personality[trait] ?? PERSONALITY_BASELINE;
    if (!COCO_PERSONALITY_TRAITS.includes(trait)) return this.state.personality[trait] ?? PERSONALITY_BASELINE;
    const safeDelta = clamp(delta, -MAX_TRAIT_DELTA_PER_APPLY, MAX_TRAIT_DELTA_PER_APPLY);
    const current = this.state.personality[trait];
    const next = clampTrait(current + safeDelta);
    this.state.personality[trait] = round(next);
    this.touch();
    return this.state.personality[trait];
  }

  // --------------------------------------------------------------------------
  // Curiosidades e interesses
  // --------------------------------------------------------------------------

  /** Registra/refresca um interesse atual. */
  public addInterest(input: {
    topic: string;
    context?: string;
    importance?: number;
    origin?: string;
    tags?: string[];
    status?: CocoInterestStatus;
  }): CocoInterest {
    const at = this.now();
    const topic = input.topic.trim();
    const existing = this.state.interests.current.find(
      (i) => i.topic.toLowerCase() === topic.toLowerCase(),
    );

    if (existing) {
      existing.importance = clampTrait(
        Math.max(existing.importance, norm(input.importance ?? existing.importance, existing.importance)),
      );
      existing.context = input.context ?? existing.context;
      existing.status = input.status ?? (existing.status === 'dormant' ? 'active' : existing.status);
      existing.lastRevisitedAt = at;
      existing.timesRevisited += 1;
      if (input.tags) existing.tags = uniqueStrings([...existing.tags, ...input.tags]);
      this.touch();
      return { ...existing };
    }

    // se era um interesse antigo, reativa em vez de duplicar
    const pastIdx = this.state.interests.pastInterests.findIndex(
      (i) => i.topic.toLowerCase() === topic.toLowerCase(),
    );
    if (pastIdx >= 0) {
      const revived = this.state.interests.pastInterests.splice(pastIdx, 1)[0];
      revived.status = 'active';
      revived.lastRevisitedAt = at;
      revived.timesRevisited += 1;
      revived.importance = clampTrait(Math.max(revived.importance, norm(input.importance ?? revived.importance, revived.importance)));
      this.state.interests.current.push(revived);
      this.touch();
      return { ...revived };
    }

    const interest: CocoInterest = {
      id: this.nextId('interest'),
      topic,
      context: input.context ?? '',
      importance: clampTrait(norm(input.importance ?? 50, 50)),
      status: input.status ?? 'active',
      origin: input.origin,
      createdAt: at,
      lastRevisitedAt: at,
      timesRevisited: 0,
      tags: uniqueStrings(input.tags ?? []),
    };
    this.state.interests.current.push(interest);
    this.touch();
    return { ...interest };
  }

  /** Assunto que despertou curiosidade. */
  public sparkCuriosity(input: {
    topic: string;
    context?: string;
    importance?: number;
    relatedInterestId?: string;
  }): CocoCuriosity {
    const at = this.now();
    const curiosity: CocoCuriosity = {
      id: this.nextId('curiosity'),
      topic: input.topic.trim(),
      context: input.context ?? '',
      importance: clampTrait(norm(input.importance ?? 50, 50)),
      status: 'sparked',
      createdAt: at,
      lastUpdatedAt: at,
      relatedInterestId: input.relatedInterestId,
    };
    this.state.interests.curiosities.push(curiosity);
    this.state.emotional.currentInterest = clampTrait(this.state.emotional.currentInterest + 4);
    this.touch();
    return { ...curiosity };
  }

  public setCuriosityStatus(id: string, status: CocoCuriosityStatus): void {
    const c = this.state.interests.curiosities.find((x) => x.id === id);
    if (c) {
      c.status = status;
      c.lastUpdatedAt = this.now();
      this.touch();
    }
  }

  /** Pergunta ainda sem resposta. */
  public addOpenQuestion(input: {
    question: string;
    context?: string;
    importance?: number;
    relatedInterestId?: string;
    suggestedBy?: 'coco' | 'player';
  }): CocoOpenQuestion {
    const q: CocoOpenQuestion = {
      id: this.nextId('question'),
      question: input.question.trim(),
      context: input.context ?? '',
      importance: clampTrait(norm(input.importance ?? 50, 50)),
      status: 'open',
      askedAt: this.now(),
      relatedInterestId: input.relatedInterestId,
      ...(input.suggestedBy ? { suggestedBy: input.suggestedBy } : {}),
    };
    this.state.interests.openQuestions.push(q);
    this.touch();
    return { ...q };
  }

  public answerOpenQuestion(id: string, answer: string): void {
    const q = this.state.interests.openQuestions.find((x) => x.id === id);
    if (q && q.status === 'open') {
      q.status = 'answered';
      q.answer = answer;
      q.answeredAt = this.now();
      this.touch();
    }
  }

  /** Investigação em andamento. */
  public startInvestigation(input: {
    topic: string;
    question: string;
    hypothesis?: string;
    relatedInterestId?: string;
    relatedGoalId?: string;
  }): CocoInvestigation {
    const at = this.now();
    const inv: CocoInvestigation = {
      id: this.nextId('investigation'),
      topic: input.topic.trim(),
      question: input.question.trim(),
      hypothesis: input.hypothesis,
      progress: 0,
      status: 'active',
      relatedInterestId: input.relatedInterestId,
      relatedGoalId: input.relatedGoalId,
      startedAt: at,
      updatedAt: at,
      findings: [],
    };
    this.state.interests.investigations.push(inv);
    // investigar reforça persistência de forma gradual (não aleatória)
    this.applyPersonalityInfluence('persistence', PERSONALITY_LEARNING_RATE * 0.4, {
      source: 'startInvestigation',
    });
    this.touch();
    return { ...inv };
  }

  public addInvestigationFinding(id: string, finding: string): void {
    const inv = this.state.interests.investigations.find((x) => x.id === id);
    if (inv) {
      inv.findings.push(finding);
      inv.updatedAt = this.now();
      inv.progress = clampTrait(inv.progress + 8);
      this.touch();
    }
  }

  public updateInvestigation(id: string, patch: Partial<Pick<CocoInvestigation, 'hypothesis' | 'progress' | 'status'>>): void {
    const inv = this.state.interests.investigations.find((x) => x.id === id);
    if (inv) {
      if (patch.hypothesis !== undefined) inv.hypothesis = patch.hypothesis;
      if (patch.progress !== undefined) inv.progress = clampTrait(norm(patch.progress, inv.progress));
      if (patch.status !== undefined) inv.status = patch.status;
      inv.updatedAt = this.now();
      this.touch();
    }
  }

  public completeInvestigation(id: string): void {
    const inv = this.state.interests.investigations.find((x) => x.id === id);
    if (inv) {
      inv.status = 'completed';
      inv.progress = 100;
      inv.updatedAt = this.now();
      // experiência positiva de investigação → persistência gradual
      this.applyPersonalityInfluence('persistence', PERSONALITY_LEARNING_RATE * 0.8, { source: 'completeInvestigation' });
      this.touch();
    }
  }

  /** Reativa um interesse antigo. */
  public reviveInterest(idOrTopic: string): CocoInterest | null {
    const lowered = idOrTopic.toLowerCase();
    const idx = this.state.interests.pastInterests.findIndex(
      (i) => i.id === idOrTopic || i.topic.toLowerCase() === lowered,
    );
    if (idx < 0) return null;
    const interest = this.state.interests.pastInterests.splice(idx, 1)[0];
    interest.status = 'active';
    interest.lastRevisitedAt = this.now();
    interest.timesRevisited += 1;
    this.state.interests.current.push(interest);
    this.touch();
    return { ...interest };
  }

  public setActiveInterest(id: string | null): void {
    if (id === null) {
      this.state.activeInterestId = null;
    } else {
      const found = this.state.interests.current.find((i) => i.id === id);
      if (found) {
        this.state.activeInterestId = id;
        found.lastRevisitedAt = this.now();
      }
    }
    this.touch();
  }

  // --------------------------------------------------------------------------
  // Caderno Autônomo de Pesquisas (dentro de interests.researchNotes)
  // --------------------------------------------------------------------------

  public getResearchNotes(): CocoResearchNote[] {
    return jsonClone(this.state.interests.researchNotes ?? []);
  }

  public getResearchNote(id: string): CocoResearchNote | null {
    const notes = this.state.interests.researchNotes ?? [];
    const found = notes.find((n) => n.id === id);
    return found ? jsonClone(found) : null;
  }

  public createResearchNote(input: CocoResearchNoteInput): CocoResearchNote {
    const at = this.now();
    const notes = (this.state.interests.researchNotes ??= []);
    const title = input.title.trim();
    const mainQuestion = input.mainQuestion.trim();
    const topic = (input.topic ?? title).trim();
    const curiosityReason = input.curiosityReason.trim() || 'Despertada por observação recente';
    const normTopic = topic.toLowerCase();
    const normQuestion = mainQuestion.toLowerCase();

    // Evita duplicar anotação em aberto sobre o mesmo tema ou pergunta
    const existingOpen = notes.find(
      (n) =>
        n.status !== 'concluida' &&
        (n.topic.toLowerCase() === normTopic || n.mainQuestion.toLowerCase() === normQuestion),
    );
    if (existingOpen) {
      const merged = this.updateResearchNote(existingOpen.id, {
        addObservation: input.observations?.[0],
        addKnownFact: input.knownFacts?.[0],
        addOpenGap: input.openGaps?.[0],
        addHypothesis: input.hypotheses?.[0],
        addEvidence: input.evidence?.[0],
        hypothesisOrigin: input.hypothesisOrigin,
        evidenceSource: input.evidenceSource,
        linkedMemoryNodeId: input.linkedMemoryNodeIds?.[0],
        linkedInvestigationId: input.linkedInvestigationIds?.[0],
        linkedGoalId: input.linkedGoalIds?.[0],
        linkedDiaryEntryId: input.linkedDiaryEntryIds?.[0],
        targetId: input.targetId !== undefined ? input.targetId : existingOpen.targetId,
        studiedNow: true,
        historyKind: 'observation',
        historySummary: `Nova percepção adicionada sobre "${topic}".`,
      });
      return merged ?? jsonClone(existingOpen);
    }

    const evidenceList = uniqueStrings(input.evidence ?? []);
    const observationList = uniqueStrings(input.observations ?? []);
    const hypothesisList = uniqueStrings(input.hypotheses ?? []);
    let initialStatus: CocoResearchNoteStatus = input.status ?? 'duvida_aberta';
    if (initialStatus === 'concluida' && evidenceList.length < 2) {
      initialStatus = evidenceList.length >= 1 ? 'aguardando_evidencias' : 'aguardando_observacao';
    }

    const initialHypothesisEntries: CocoBoardHypothesis[] = hypothesisList.map((text) => ({
      id: this.nextId('hyp'),
      text,
      origin: input.hypothesisOrigin ?? (input.suggestedBy === 'player' ? 'sugestao_jogador' : 'coco_observacao'),
      status: 'em_analise',
      confirmed: false,
      supportingEvidenceIds: [],
      contradictingEvidenceIds: [],
      createdAt: at,
      updatedAt: at,
    }));

    const initialEvidenceEntries: CocoBoardEvidence[] = [
      ...observationList.map((text) => ({
        id: this.nextId('evid'),
        kind: 'observation' as const,
        text,
        source: input.evidenceSource ?? 'observacao_direta',
        createdAt: at,
      })),
      ...evidenceList.map((text) => ({
        id: this.nextId('evid'),
        kind: 'evidence' as const,
        text,
        source: input.evidenceSource ?? 'observacao_direta',
        createdAt: at,
      })),
    ];

    const note: CocoResearchNote = {
      id: this.nextId('research'),
      title: title || `Pesquisa sobre ${topic}`,
      mainQuestion: mainQuestion || `O que explica ${topic}?`,
      topic: topic || title,
      curiosityReason,
      status: initialStatus,
      targetId: input.targetId ?? null,
      observations: observationList,
      knownFacts: uniqueStrings(input.knownFacts ?? []),
      openGaps: uniqueStrings(
        input.openGaps && input.openGaps.length > 0
          ? input.openGaps
          : [`Verificar mais evidências práticas sobre ${topic || title}.`],
      ),
      hypotheses: hypothesisList,
      evidence: evidenceList,
      hypothesisEntries: initialHypothesisEntries,
      evidenceEntries: initialEvidenceEntries,
      ...(input.suggestedBy ? { suggestedBy: input.suggestedBy } : {}),
      studyCount: 1,
      createdAt: at,
      updatedAt: at,
      lastStudiedAt: at,
      linkedMemoryNodeIds: uniqueStrings(input.linkedMemoryNodeIds ?? []),
      linkedInvestigationIds: uniqueStrings(input.linkedInvestigationIds ?? []),
      linkedGoalIds: uniqueStrings(input.linkedGoalIds ?? []),
      linkedDiaryEntryIds: uniqueStrings(input.linkedDiaryEntryIds ?? []),
      history: [
        {
          at,
          kind: 'created',
          summary: `Anotação criada: ${mainQuestion || title}`,
          status: initialStatus,
        },
      ],
    };

    notes.unshift(note);
    // Anotações concluídas nunca são apagadas; limite seguro preserva todas concluídas + recentes abertas
    if (notes.length > 48) {
      const idxToTrim = [...notes]
        .reverse()
        .findIndex((n) => n.status !== 'concluida');
      if (idxToTrim >= 0) {
        notes.splice(notes.length - 1 - idxToTrim, 1);
      }
    }

    this.applyPersonalityInfluence('curiosity', PERSONALITY_LEARNING_RATE * 0.25, {
      source: 'createResearchNote',
    });
    this.touch();
    return jsonClone(note);
  }

  public updateResearchNote(
    id: string,
    patch: CocoResearchNoteUpdatePatch,
  ): CocoResearchNote | null {
    const notes = this.state.interests.researchNotes ?? [];
    const note = notes.find((n) => n.id === id);
    if (!note) return null;

    const at = this.now();
    const pushUnique = (target: string[], raw?: string): boolean => {
      const cleaned = raw?.trim();
      if (!cleaned) return false;
      if (target.some((item) => item.toLowerCase() === cleaned.toLowerCase())) return false;
      target.push(cleaned);
      return true;
    };

    if (patch.title?.trim()) note.title = patch.title.trim();
    if (patch.mainQuestion?.trim()) note.mainQuestion = patch.mainQuestion.trim();
    if (patch.topic?.trim()) note.topic = patch.topic.trim();
    if (patch.curiosityReason?.trim()) note.curiosityReason = patch.curiosityReason.trim();
    if (patch.targetId !== undefined) note.targetId = patch.targetId;
    if (patch.lastBoardOrganizedAt) note.lastBoardOrganizedAt = patch.lastBoardOrganizedAt;

    const obsAdded = pushUnique(note.observations, patch.addObservation);
    pushUnique(note.knownFacts, patch.addKnownFact);
    pushUnique(note.openGaps, patch.addOpenGap);
    if (patch.resolveOpenGap?.trim()) {
      const needle = patch.resolveOpenGap.trim().toLowerCase();
      note.openGaps = note.openGaps.filter((gap) => !gap.toLowerCase().includes(needle));
    }
    const hypAdded = pushUnique(note.hypotheses, patch.addHypothesis);
    const evAdded = pushUnique(note.evidence, patch.addEvidence);

    if (hypAdded && patch.addHypothesis?.trim()) {
      const hypEntries = (note.hypothesisEntries ??= []);
      const cleanHyp = patch.addHypothesis.trim();
      if (!hypEntries.some((h) => h.text.toLowerCase() === cleanHyp.toLowerCase())) {
        hypEntries.push({
          id: this.nextId('hyp'),
          text: cleanHyp,
          origin: patch.hypothesisOrigin ?? 'coco_reflexao',
          status: 'em_analise',
          confirmed: false,
          supportingEvidenceIds: [],
          contradictingEvidenceIds: [],
          createdAt: at,
          updatedAt: at,
        });
      }
    }

    if (obsAdded && patch.addObservation?.trim()) {
      const evEntries = (note.evidenceEntries ??= []);
      const cleanObs = patch.addObservation.trim();
      if (!evEntries.some((e) => e.text.toLowerCase() === cleanObs.toLowerCase())) {
        evEntries.push({
          id: this.nextId('evid'),
          kind: 'observation',
          text: cleanObs,
          source: patch.evidenceSource ?? 'observacao_direta',
          createdAt: at,
        });
      }
    }

    if (evAdded && patch.addEvidence?.trim()) {
      const evEntries = (note.evidenceEntries ??= []);
      const cleanEv = patch.addEvidence.trim();
      if (!evEntries.some((e) => e.text.toLowerCase() === cleanEv.toLowerCase())) {
        evEntries.push({
          id: this.nextId('evid'),
          kind: 'evidence',
          text: cleanEv,
          source: patch.evidenceSource ?? 'observacao_direta',
          createdAt: at,
        });
      }
    }

    if (patch.linkedMemoryNodeId?.trim()) {
      pushUnique(note.linkedMemoryNodeIds, patch.linkedMemoryNodeId);
    }
    if (patch.linkedInvestigationId?.trim()) {
      pushUnique(note.linkedInvestigationIds, patch.linkedInvestigationId);
    }
    if (patch.linkedGoalId?.trim()) {
      pushUnique(note.linkedGoalIds, patch.linkedGoalId);
    }
    if (patch.linkedDiaryEntryId?.trim()) {
      pushUnique(note.linkedDiaryEntryIds, patch.linkedDiaryEntryId);
    }

    let nextStatus = patch.status ?? note.status;
    let blockedPrematureConclusion = false;

    if (nextStatus === 'concluida') {
      // Rigor científico: não inventar resposta nem concluir sem evidências acumuladas (>= 2)
      if (note.evidence.length < 2) {
        blockedPrematureConclusion = true;
        nextStatus = note.observations.length > 0 || note.evidence.length > 0
          ? 'aguardando_evidencias'
          : 'aguardando_observacao';
      } else {
        note.conclusion =
          patch.conclusion?.trim() ||
          note.conclusion ||
          note.evidence[note.evidence.length - 1];
        note.openGaps = [];
      }
    } else if (patch.conclusion?.trim() && note.evidence.length >= 2) {
      note.conclusion = patch.conclusion.trim();
    }

    const statusChanged = nextStatus !== note.status;
    note.status = nextStatus;

    if (patch.studiedNow || obsAdded || hypAdded || evAdded || statusChanged) {
      note.studyCount += 1;
      note.lastStudiedAt = at;
    }

    let historyKind: CocoResearchNoteHistoryKind = patch.historyKind ?? 'studied';
    if (nextStatus === 'concluida' && statusChanged) {
      historyKind = 'concluded';
    } else if (nextStatus === 'reaberta' && statusChanged) {
      historyKind = 'reopened';
    } else if (evAdded && !patch.historyKind) {
      historyKind = 'evidence';
    } else if (hypAdded && !patch.historyKind) {
      historyKind = 'hypothesis';
    } else if (obsAdded && !patch.historyKind) {
      historyKind = 'observation';
    } else if (statusChanged && !patch.historyKind) {
      historyKind = 'status_changed';
    }

    const historySummary =
      blockedPrematureConclusion
        ? 'Tentativa de concluir adiada: ainda faltam evidências suficientes (>= 2).'
        : patch.historySummary?.trim() ||
          (evAdded && patch.addEvidence?.trim()) ||
          (hypAdded && `Nova hipótese: ${patch.addHypothesis?.trim()}`) ||
          (obsAdded && patch.addObservation?.trim()) ||
          (statusChanged
            ? `Estado atualizado para ${COCO_RESEARCH_STATUS_TEXT[nextStatus]}.`
            : 'Nota retomada para estudo.');

    if (
      patch.historySummary ||
      blockedPrematureConclusion ||
      obsAdded ||
      hypAdded ||
      evAdded ||
      statusChanged ||
      patch.studiedNow
    ) {
      note.history.unshift({
        at,
        kind: historyKind,
        summary: historySummary,
        status: note.status,
      });
      if (note.history.length > 24) {
        note.history.length = 24;
      }
    }

    note.updatedAt = at;
    this.touch();
    return jsonClone(note);
  }

  public addStructuredHypothesis(
    noteId: string,
    input: { text: string; origin: CocoHypothesisOrigin },
  ): { note: CocoResearchNote; hypothesis: CocoBoardHypothesis } | null {
    const notes = this.state.interests.researchNotes ?? [];
    const note = notes.find((n) => n.id === noteId);
    const cleanText = input.text.trim();
    if (!note || !cleanText) return null;

    const at = this.now();
    const entries = (note.hypothesisEntries ??= []);
    const existing = entries.find((h) => h.text.toLowerCase() === cleanText.toLowerCase());
    if (existing) {
      return { note: jsonClone(note), hypothesis: jsonClone(existing) };
    }

    const created: CocoBoardHypothesis = {
      id: this.nextId('hyp'),
      text: cleanText,
      origin: input.origin,
      status: 'em_analise',
      confirmed: false,
      supportingEvidenceIds: [],
      contradictingEvidenceIds: [],
      createdAt: at,
      updatedAt: at,
    };
    entries.push(created);

    const updated = this.updateResearchNote(noteId, {
      addHypothesis: cleanText,
      hypothesisOrigin: input.origin,
      status: note.status === 'duvida_aberta' ? 'em_estudo' : note.status,
      historyKind: 'hypothesis',
      historySummary: `Hipótese registrada (${input.origin === 'sugestao_jogador' ? 'sugestão do jogador' : 'Coco'}): ${cleanText}`,
    });
    return updated ? { note: updated, hypothesis: jsonClone(created) } : null;
  }

  public addStructuredEvidence(
    noteId: string,
    input: {
      text: string;
      source: CocoEvidenceSource;
      kind?: 'observation' | 'evidence';
      hypothesisId?: string;
      contradicts?: boolean;
    },
  ): { note: CocoResearchNote; evidence: CocoBoardEvidence; reopened: boolean } | null {
    const notes = this.state.interests.researchNotes ?? [];
    const note = notes.find((n) => n.id === noteId);
    const cleanText = input.text.trim();
    if (!note || !cleanText) return null;

    const at = this.now();
    const kind = input.kind ?? 'evidence';
    const entries = (note.evidenceEntries ??= []);
    const wasConcluded = note.status === 'concluida';

    const evidenceEntry: CocoBoardEvidence = {
      id: this.nextId('evid'),
      kind,
      text: cleanText,
      source: input.source,
      ...(input.hypothesisId && !input.contradicts ? { supportsHypothesisId: input.hypothesisId } : {}),
      ...(input.hypothesisId && input.contradicts ? { contradictsHypothesisId: input.hypothesisId } : {}),
      createdAt: at,
    };
    entries.push(evidenceEntry);

    if (input.hypothesisId) {
      const hypEntries = (note.hypothesisEntries ??= []);
      const targetHyp = hypEntries.find((h) => h.id === input.hypothesisId);
      if (targetHyp) {
        if (input.contradicts) {
          if (!targetHyp.contradictingEvidenceIds.includes(evidenceEntry.id)) {
            targetHyp.contradictingEvidenceIds.push(evidenceEntry.id);
          }
          targetHyp.status = 'contradita';
        } else {
          if (!targetHyp.supportingEvidenceIds.includes(evidenceEntry.id)) {
            targetHyp.supportingEvidenceIds.push(evidenceEntry.id);
          }
          if (targetHyp.status === 'em_analise') {
            targetHyp.status = 'apoiada';
          } else if (targetHyp.status === 'contradita') {
            targetHyp.status = 'enfraquecida';
          }
        }
        targetHyp.updatedAt = at;
      }
    }

    let updated: CocoResearchNote | null = null;
    if (input.contradicts) {
      updated = this.updateResearchNote(noteId, {
        status: 'reaberta',
        addObservation: kind === 'observation' ? cleanText : undefined,
        addEvidence: kind === 'evidence' ? cleanText : undefined,
        evidenceSource: input.source,
        addOpenGap: `Reavaliar hipótese diante de contradição: ${cleanText}`,
        studiedNow: true,
        historyKind: 'reopened',
        historySummary: wasConcluded
          ? `Pesquisa reaberta por evidência contraditória: ${cleanText}`
          : `Evidência contraditória registrada no quadro: ${cleanText}`,
      });
    } else {
      updated = this.updateResearchNote(noteId, {
        addObservation: kind === 'observation' ? cleanText : undefined,
        addEvidence: kind === 'evidence' ? cleanText : undefined,
        evidenceSource: input.source,
        status:
          note.status === 'duvida_aberta' || note.status === 'aguardando_observacao'
            ? 'aguardando_evidencias'
            : note.status,
        studiedNow: true,
        historyKind: kind,
        historySummary: `${kind === 'observation' ? 'Observação' : 'Evidência'} registrada (${input.source}): ${cleanText}`,
      });
    }

    return updated
      ? {
          note: updated,
          evidence: jsonClone(evidenceEntry),
          reopened: Boolean(input.contradicts),
        }
      : null;
  }

  public markResearchNoteBoardOrganized(noteId: string, summary?: string): CocoResearchNote | null {
    const at = this.now();
    return this.updateResearchNote(noteId, {
      lastBoardOrganizedAt: at,
      studiedNow: Boolean(summary),
      historyKind: 'studied',
      historySummary: summary,
    });
  }

  public reopenResearchNote(
    id: string,
    reason: string,
    detail?: string,
    kind: 'observation' | 'evidence' = 'observation',
  ): CocoResearchNote | null {
    const notes = this.state.interests.researchNotes ?? [];
    const note = notes.find((n) => n.id === id);
    if (!note) return null;

    const cleanReason = reason.trim() || 'Nova evidência contraditória ou complementar encontrada.';
    return this.updateResearchNote(id, {
      status: 'reaberta',
      addObservation: kind === 'observation' ? detail ?? cleanReason : undefined,
      addEvidence: kind === 'evidence' ? detail : undefined,
      addOpenGap: `Reavaliar conclusão anterior diante de: ${cleanReason}`,
      studiedNow: true,
      historyKind: 'reopened',
      historySummary: `Pesquisa reaberta: ${cleanReason}`,
    });
  }

  // --------------------------------------------------------------------------
  // Objetivos
  // --------------------------------------------------------------------------

  /** Cria um objetivo próprio do Coco. */
  public createGoal(input: CocoGoalInput): CocoGoal {
    const at = this.now();
    const goal: CocoGoal = {
      id: this.nextId('goal'),
      description: input.description.trim(),
      reason: input.reason.trim(),
      priority: clampTrait(norm(input.priority ?? 50, 50)),
      status: input.status ?? 'active',
      progress: clampTrait(norm(input.progress ?? 0, 0)),
      relatedExperienceId: input.relatedExperienceId,
      relatedInterestId: input.relatedInterestId,
      relatedCuriosityId: input.relatedCuriosityId,
      relatedInvestigationId: input.relatedInvestigationId,
      createdAt: at,
      updatedAt: at,
    };
    this.state.goals.push(goal);
    this.touch();
    return { ...goal };
  }

  /** Atualiza um objetivo (parcial), mantendo limites. */
  public updateGoal(
    id: string,
    patch: Partial<Pick<CocoGoal, 'description' | 'reason' | 'priority' | 'status' | 'progress' | 'relatedExperienceId' | 'relatedInterestId' | 'relatedCuriosityId' | 'relatedInvestigationId'>>,
  ): CocoGoal | null {
    const goal = this.state.goals.find((g) => g.id === id);
    if (!goal) return null;
    if (patch.description !== undefined) goal.description = patch.description;
    if (patch.reason !== undefined) goal.reason = patch.reason;
    if (patch.priority !== undefined) goal.priority = clampTrait(norm(patch.priority, goal.priority));
    if (patch.status !== undefined) goal.status = patch.status;
    if (patch.progress !== undefined) goal.progress = clampTrait(norm(patch.progress, goal.progress));
    if (patch.relatedExperienceId !== undefined) goal.relatedExperienceId = patch.relatedExperienceId;
    if (patch.relatedInterestId !== undefined) goal.relatedInterestId = patch.relatedInterestId;
    if (patch.relatedCuriosityId !== undefined) goal.relatedCuriosityId = patch.relatedCuriosityId;
    if (patch.relatedInvestigationId !== undefined) goal.relatedInvestigationId = patch.relatedInvestigationId;
    goal.updatedAt = this.now();
    this.touch();
    return { ...goal };
  }

  public setGoalProgress(id: string, progress: number): CocoGoal | null {
    return this.updateGoal(id, { progress });
  }

  public setGoalPriority(id: string, priority: CocoGoalPriority): CocoGoal | null {
    return this.updateGoal(id, { priority });
  }

  /** Conclui um objetivo. */
  public completeGoal(id: string): CocoGoal | null {
    const goal = this.state.goals.find((g) => g.id === id);
    if (!goal) return null;
    goal.status = 'completed';
    goal.progress = 100;
    goal.completedAt = this.now();
    goal.updatedAt = goal.completedAt;
    // concluir objetivo é um sinal positivo gradual
    this.applyPersonalityInfluence('persistence', PERSONALITY_LEARNING_RATE * 0.5, { source: 'completeGoal' });
    this.applyEmotionalUpdate(
      { confidence: clampTrait(this.state.emotional.confidence + 3) },
      'completeGoal',
    );
    this.touch();
    return { ...goal };
  }

  /** Abandona um objetivo. */
  public abandonGoal(id: string, _reason?: string): CocoGoal | null {
    const goal = this.state.goals.find((g) => g.id === id);
    if (!goal) return null;
    goal.status = 'abandoned';
    goal.updatedAt = this.now();
    this.touch();
    return { ...goal };
  }

  // --------------------------------------------------------------------------
  // Experiências
  // --------------------------------------------------------------------------

  /**
   * Registra uma experiência estruturada. Aplica efeito no estado mental,
   * evolui personalidade GRADUALMENTE, atualiza interesses/curiosidades e objetivos.
   * Não faz nenhuma chamada de rede/IA.
   */
  public recordExperience(input: CocoExperienceInput): CocoExperience {
    const occurredAt = input.occurredAt ?? this.now();
    const intensity = clampTrait(norm(input.intensity ?? 50, 50));
    const importance = clampTrait(norm(input.importance ?? 50, 50));

    const experience: CocoExperience = {
      id: this.nextId('experience'),
      type: input.type,
      description: input.description,
      location: input.location,
      involvedObject: input.involvedObject,
      involvedCharacter: input.involvedCharacter,
      intensity,
      importance,
      occurredAt,
      effectOnMentalState: input.effectOnMentalState,
      memoryNodeId: input.memoryNodeId,
      memoryEdgeIds: input.memoryEdgeIds,
      memorySync: input.memorySync ?? 'local',
    };

    // efeitos + evolução (ordem importa: contar repetição ANTES de inserir)
    this.applyMentalEffect(experience.effectOnMentalState, experience.id);
    this.applyEmotionalFromExperience(experience);
    this.evolvePersonalityFromExperience(experience);
    this.registerInterestSignals(experience, input);

    // objetivo opcional derivado da experiência
    if (input.goalDescription) {
      this.createGoal({
        description: input.goalDescription,
        reason: `Surgiu da experiência: ${experience.description}`,
        priority: importance,
        relatedExperienceId: experience.id,
        relatedInterestId: undefined,
      });
    }

    // guardar
    this.state.experiences.unshift(experience);
    if (this.state.experiences.length > this.maxExperiences) {
      this.state.experiences.length = this.maxExperiences;
    }
    this.state.totalExperiences += 1;
    const key = String(experience.type);
    this.state.experienceCountsByType[key] = (this.state.experienceCountsByType[key] ?? 0) + 1;

    this.touch();
    return { ...experience };
  }

  /**
   * Recebe eventos do motor de autonomia EXISTENTE e os transforma em experiências.
   * Não altera a autonomia; só escuta. (`state_changed` é ignorado para não inundar.)
   */
  public ingestAutonomyEvent(event: CocoAutonomyEvent): CocoExperience | null {
    switch (event.type) {
      case 'arrived_at_interest': {
        return this.recordExperience({
          type: 'discovery',
          description: event.targetLabel
            ? `Chegou e observou: ${event.targetLabel}`
            : `Chegou a um ponto de interesse em ${event.zoneLabel}`,
          location: event.zoneLabel,
          involvedObject: event.targetLabel ?? undefined,
          intensity: 58,
          importance: 62,
          interestTopic: event.targetLabel ?? undefined,
          effectOnMentalState: {
            emotional: { currentInterest: clampTrait(this.state.emotional.currentInterest + 3), confidence: clampTrait(this.state.emotional.confidence + 1) },
          },
        });
      }
      case 'resting_started': {
        return this.recordExperience({
          type: 'rest',
          description: 'Coco descansou em um cantinho tranquilo',
          location: event.zoneLabel,
          intensity: 40,
          importance: 35,
        });
      }
      case 'obstacle_rerouted': {
        return this.recordExperience({
          type: 'failure',
          description: 'Encontrou um obstáculo e mudou de rota',
          location: event.zoneLabel,
          intensity: 38,
          importance: 30,
        });
      }
      case 'player_invite_investigated': {
        return this.recordExperience({
          type: 'investigation',
          description: event.targetLabel
            ? `Investigou o lugar que você apontou: ${event.targetLabel}`
            : 'Investigou um lugar apontado por você',
          location: event.zoneLabel,
          involvedObject: event.targetLabel ?? undefined,
          involvedCharacter: 'Você',
          intensity: 62,
          importance: 66,
          interestTopic: event.targetLabel ?? undefined,
          effectOnMentalState: {
            emotional: {
              currentInterest: clampTrait(this.state.emotional.currentInterest + 4),
              socialNeed: clampTrait(this.state.emotional.socialNeed - 4),
            },
          },
        });
      }
      case 'robot_friendship': {
        return this.recordExperience({
          type: 'social',
          description: 'Passou um tempo com o Robô da Clareira, seu amigo do bosque',
          location: event.zoneLabel,
          involvedCharacter: 'Robô da Clareira',
          intensity: 56,
          importance: 60,
          interestTopic: 'Robô da Clareira',
          effectOnMentalState: {
            emotional: {
              socialNeed: clampTrait(this.state.emotional.socialNeed - 6),
              confidence: clampTrait(this.state.emotional.confidence + 2),
            },
          },
        });
      }
      case 'jazz_listened': {
        return this.recordExperience({
          type: 'play',
          description: 'Ouviu jazz baixinho no cantinho da clareira',
          location: event.zoneLabel,
          involvedObject: 'Gramofone do cantinho do jazz',
          intensity: 48,
          importance: 46,
          interestTopic: 'Jazz na clareira',
          effectOnMentalState: {
            emotional: {
              restNeed: clampTrait(this.state.emotional.restNeed - 3),
              desireToPlay: clampTrait(this.state.emotional.desireToPlay + 2),
            },
          },
        });
      }
      case 'state_changed':
      default:
        return null;
    }
  }

  /** Espelha vitais do motor (chamado pelo motor se integrado; não substitui). */
  public syncAutonomyVitals(event: CocoAutonomyEvent): void {
    this.syncFromEngineVitals({
      energyPercent: event.vitals.energyPercent,
      curiosityPercent: event.vitals.curiosityPercent,
      attentionPercent: event.vitals.attentionPercent,
    });
  }

  // --------------------------------------------------------------------------
  // Integração com a autonomia existente (informativo + leve; sem tocar navegação)
  // --------------------------------------------------------------------------

  /**
   * Informação para o sistema de decisão existente.
   * Multiplicadores ~1.0 = sem mudança; uma mente recém-criada retorna exatamente 1.0.
   */
  public getAutonomyInfluence(): CocoAutonomyInfluence {
    const p = this.state.personality;
    const e = this.state.emotional;

    const bias = (trait: CocoPersonalityTrait, baseline: number, extra = 0): number =>
      round(1 + clamp(((p[trait] - baseline) / 100) * BIAS_GAIN + extra, -BIAS_CLAMP, BIAS_CLAMP));

    const restExtra = clamp(((e.restNeed - EMOTIONAL_DEFAULTS.restNeed) / 100) * BIAS_GAIN, -BIAS_CLAMP, BIAS_CLAMP);
    const restEnergyExtra = clamp(((EMOTIONAL_DEFAULTS.energy - e.energy) / 100) * BIAS_GAIN, -BIAS_CLAMP, BIAS_CLAMP);

    const interestBias = round(
      1 +
        clamp(
          ((p.curiosity - INITIAL_COCO_PERSONALITY.curiosity) / 100) * BIAS_GAIN +
            ((e.currentInterest - EMOTIONAL_DEFAULTS.currentInterest) / 100) * (BIAS_GAIN * 0.5),
          -BIAS_CLAMP,
          BIAS_CLAMP,
        ),
    );

    const activeInterest = this.getActiveInterest();
    const activeGoal =
      this.state.goals
        .filter((g) => g.status === 'active' || g.status === 'pending')
        .sort((a, b) => b.priority - a.priority)[0] ?? null;

    return {
      interestBias,
      restPriority: round(1 + clamp(restExtra + restEnergyExtra, -BIAS_CLAMP, BIAS_CLAMP)),
      playBias: bias('playfulness', INITIAL_COCO_PERSONALITY.playfulness, ((e.desireToPlay - EMOTIONAL_DEFAULTS.desireToPlay) / 100) * BIAS_GAIN * 0.5),
      socialSeek: bias('sociability', INITIAL_COCO_PERSONALITY.sociability, ((e.socialNeed - EMOTIONAL_DEFAULTS.socialNeed) / 100) * BIAS_GAIN * 0.5),
      persistenceBias: bias('persistence', INITIAL_COCO_PERSONALITY.persistence),
      cautionBias: bias('caution', INITIAL_COCO_PERSONALITY.caution, ((e.fear - EMOTIONAL_DEFAULTS.fear) / 100) * BIAS_GAIN * 0.5),
      courage: round(p.courage),
      creativityBias: bias('creativity', INITIAL_COCO_PERSONALITY.creativity),
      energyLevel: round(e.energy),
      curiosityLevel: round(p.curiosity),
      fearLevel: round(e.fear),
      restNeed: round(e.restNeed),
      activeInterest,
      activeGoal: activeGoal ? { ...activeGoal } : null,
      suggestsRest: e.energy < 25 || e.restNeed > 75,
    };
  }

  public getActiveInterest(): CocoInterest | null {
    if (!this.state.activeInterestId) {
      // sem foco explícito, retorna o interesse atual mais importante
      const top = [...this.state.interests.current].sort((a, b) => b.importance - a.importance)[0];
      return top ? { ...top } : null;
    }
    const found = this.state.interests.current.find((i) => i.id === this.state.activeInterestId);
    return found ? { ...found } : null;
  }

  // --------------------------------------------------------------------------
  // Interno
  // --------------------------------------------------------------------------

  private applyMentalEffect(effect: CocoMentalEffect | undefined, experienceId: string): void {
    if (!effect) return;
    if (effect.emotional) this.nudgeEmotion(effect.emotional, 'effectOnMentalState');
    if (effect.personality) {
      for (const trait of COCO_PERSONALITY_TRAITS) {
        const d = effect.personality[trait];
        if (typeof d === 'number' && Number.isFinite(d)) {
          this.applyPersonalityInfluence(
            trait,
            clamp(d, -MAX_TRAIT_DELTA_PER_EXPERIENCE, MAX_TRAIT_DELTA_PER_EXPERIENCE),
            { source: 'effectOnMentalState', experienceId, note: effect.note },
          );
        }
      }
    }
  }

  private applyEmotionalFromExperience(exp: CocoExperience): void {
    const w = (norm(exp.intensity, 50) * 0.5 + norm(exp.importance, 50) * 0.5) / 100; // 0..1
    const e = this.state.emotional;
    const kind = String(exp.type);

    switch (kind) {
      case 'scare':
        e.fear = clampTrait(e.fear + 25 * w);
        e.confidence = clampTrait(e.confidence - 8 * w);
        e.restNeed = clampTrait(e.restNeed + 4 * w);
        break;
      case 'rest':
        e.energy = clampTrait(e.energy + 12 * w);
        e.restNeed = clampTrait(e.restNeed - 18 * w);
        e.fear = clampTrait(e.fear - 4 * w);
        break;
      case 'discovery':
        e.currentInterest = clampTrait(e.currentInterest + 6 * w);
        e.confidence = clampTrait(e.confidence + 3 * w);
        break;
      case 'exploration':
        e.confidence = clampTrait(e.confidence + 3 * w);
        e.currentInterest = clampTrait(e.currentInterest + 3 * w);
        e.energy = clampTrait(e.energy - 2 * w);
        break;
      case 'investigation':
        e.currentInterest = clampTrait(e.currentInterest + 3 * w);
        break;
      case 'social':
      case 'conversation':
        e.socialNeed = clampTrait(e.socialNeed - 8 * w);
        e.confidence = clampTrait(e.confidence + 2 * w);
        break;
      case 'play':
        e.desireToPlay = clampTrait(e.desireToPlay - 6 * w);
        e.energy = clampTrait(e.energy - 2 * w);
        break;
      case 'success':
        e.confidence = clampTrait(e.confidence + 5 * w);
        break;
      case 'failure':
        e.confidence = clampTrait(e.confidence - 3 * w);
        e.fear = clampTrait(e.fear + 3 * w);
        break;
      default:
        break;
    }
  }

  private evolvePersonalityFromExperience(exp: CocoExperience): void {
    const w = ((norm(exp.intensity, 50) * 0.5 + norm(exp.importance, 50) * 0.5) / 100) * PERSONALITY_LEARNING_RATE;
    const kind = String(exp.type);
    const add = (trait: CocoPersonalityTrait, base: number): void => {
      const delta = clamp(base * w, -MAX_TRAIT_DELTA_PER_EXPERIENCE, MAX_TRAIT_DELTA_PER_EXPERIENCE);
      this.applyPersonalityInfluence(trait, delta, { source: kind, experienceId: exp.id });
    };

    switch (kind) {
      case 'exploration':
        // experiências positivas de exploração aumentam confiança gradualmente
        // (confiança momentânea é emocional; aqui reforçamos a Coragem como traço)
        add('courage', 1.0);
        add('curiosity', 0.5);
        add('caution', -0.15);
        break;
      case 'success':
        add('courage', 0.9);
        add('persistence', 0.3);
        break;
      case 'discovery':
        add('curiosity', 0.8);
        add('creativity', 0.4);
        add('courage', 0.3);
        break;
      case 'investigation':
        // experiências repetidas de investigação desenvolvem persistência
        add('persistence', 0.9);
        add('curiosity', 0.4);
        add('creativity', 0.25);
        break;
      case 'social':
      case 'conversation':
        // interações sociais positivas influenciam sociabilidade
        add('sociability', 0.9);
        add('courage', 0.15);
        break;
      case 'play':
        add('playfulness', 0.7);
        add('creativity', 0.25);
        break;
      case 'creation':
        add('creativity', 0.9);
        break;
      case 'observation':
        add('curiosity', 0.3);
        break;
      case 'scare': {
        // medo momentâneo (emocional) + cautela permanente pequena; repetição aumenta
        const priorScaries = this.countRecentSimilarScaries(exp);
        add('caution', 0.8 + Math.min(1.0, priorScaries * 0.25));
        add('courage', -0.2);
        break;
      }
      case 'failure':
        // persistência leve + cautela leve; nunca punição exagerada
        add('persistence', 0.4);
        add('caution', 0.3);
        break;
      case 'rest':
      default:
        break;
    }
  }

  private registerInterestSignals(exp: CocoExperience, input: CocoExperienceInput): void {
    const topic =
      input.interestTopic ??
      input.curiosityTopic ??
      exp.involvedObject ??
      (kind(exp) === 'discovery' ? exp.description : undefined);

    if (kind(exp) === 'discovery' || input.interestTopic) {
      if (topic) {
        this.addInterest({
          topic,
          context: exp.description,
          importance: exp.importance,
          origin: exp.location,
        });
      }
    }

    if (input.curiosityTopic || kind(exp) === 'discovery') {
      const cTopic = input.curiosityTopic ?? topic ?? exp.description;
      if (cTopic) {
        const needle = cTopic.trim().toLowerCase();
        const existingCuriosity = this.state.interests.curiosities.find(
          (c) =>
            c.topic.trim().toLowerCase() === needle &&
            c.status !== 'answered' &&
            c.status !== 'set-aside',
        );
        const curiosity =
          existingCuriosity ??
          this.sparkCuriosity({
            topic: cTopic,
            context: exp.description,
            importance: exp.importance,
          });
        // investigação em andamento para descobertas relevantes (sem duplicar ativa/pausada/concluída)
        const hasExistingInvestigation = this.state.interests.investigations.some((inv) => {
          const invTopic = inv.topic.trim().toLowerCase();
          return (
            invTopic === needle ||
            invTopic.includes(needle) ||
            needle.includes(invTopic)
          );
        });
        if (kind(exp) === 'discovery' && exp.importance >= 55 && !hasExistingInvestigation) {
          this.startInvestigation({
            topic: cTopic,
            question: `O que há por trás de "${cTopic}"?`,
            relatedInterestId: undefined,
          });
          this.setCuriosityStatus(curiosity.id, 'investigating');
        }
      }
    }

    if (input.openQuestion) {
      this.addOpenQuestion({ question: input.openQuestion, context: exp.description, importance: exp.importance });
    }
  }

  private countRecentSimilarScaries(exp: CocoExperience): number {
    let count = 0;
    for (const past of this.state.experiences) {
      if (past.type !== 'scare') continue;
      const sameObject = !!exp.involvedObject && past.involvedObject === exp.involvedObject;
      const sameLocation = !!exp.location && past.location === exp.location;
      if (sameObject || sameLocation || (!exp.involvedObject && !exp.location)) count++;
    }
    return count;
  }

  private decayInterests(dt: number): void {
    // interesses resolvidos vão p/ "antigos" (podem ser retomados); nada é apagado
    const list = this.state.interests.current;
    for (let idx = list.length - 1; idx >= 0; idx--) {
      const i = list[idx];
      if (i.status === 'resolved') {
        list.splice(idx, 1);
        this.state.interests.pastInterests.push(i);
      }
    }
    // importância de interesses ativos decai MUITO devagar
    const decay = Math.min(1, dt * 0.002);
    for (const i of this.state.interests.current) {
      i.importance = clampTrait(i.importance - i.importance * decay);
    }
  }

  private nextId(kind: string): string {
    this.idCounter += 1;
    return `${this.idPrefix}-${kind}-${this.idCounter}`;
  }

  private touch(): void {
    this.state.updatedAt = this.now();
  }
}

function kind(exp: CocoExperience): CocoExperienceType | string {
  return exp.type;
}

function emptyInterests(): CocoInterestsState {
  return {
    current: [],
    curiosities: [],
    openQuestions: [],
    investigations: [],
    pastInterests: [],
    researchNotes: [],
  };
}

// ----------------------------------------------------------------------------
// Helpers de restauração segura (ETAPA 2B.2) — nunca lançam
// ----------------------------------------------------------------------------

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function restoreInterest(raw: unknown): CocoInterest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CocoInterest>;
  if (typeof r.id !== 'string' || typeof r.topic !== 'string') return null;
  const status: CocoInterestStatus =
    r.status === 'active' || r.status === 'paused' || r.status === 'resolved' || r.status === 'dormant'
      ? r.status
      : 'active';
  return {
    id: r.id,
    topic: r.topic,
    context: typeof r.context === 'string' ? r.context : '',
    importance: clampTrait(isNum(r.importance) ? r.importance : 50),
    status,
    origin: typeof r.origin === 'string' ? r.origin : undefined,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
    lastRevisitedAt: typeof r.lastRevisitedAt === 'string' ? r.lastRevisitedAt : new Date(0).toISOString(),
    timesRevisited: isNum(r.timesRevisited) && r.timesRevisited >= 0 ? Math.floor(r.timesRevisited) : 0,
    tags: Array.isArray(r.tags) ? uniqueStrings(r.tags.filter((t): t is string => typeof t === 'string')) : [],
  };
}

function restoreInterests(raw: Partial<CocoInterestsState>, current: CocoInterestsState): CocoInterestsState {
  const pickList = (list: unknown, fallback: CocoInterest[]): CocoInterest[] =>
    Array.isArray(list)
      ? list.map(restoreInterest).filter((i): i is CocoInterest => i !== null)
      : fallback;

  const curiosities = Array.isArray(raw.curiosities)
    ? raw.curiosities.filter((c): c is CocoCuriosity => {
        return !!c && typeof c === 'object' && typeof (c as CocoCuriosity).id === 'string' && typeof (c as CocoCuriosity).topic === 'string';
      }).map((c) => ({
        id: c.id,
        topic: c.topic,
        context: typeof c.context === 'string' ? c.context : '',
        importance: clampTrait(isNum(c.importance) ? c.importance : 50),
        status: c.status === 'sparked' || c.status === 'investigating' || c.status === 'answered' || c.status === 'set-aside' ? c.status : 'sparked',
        createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date(0).toISOString(),
        lastUpdatedAt: typeof c.lastUpdatedAt === 'string' ? c.lastUpdatedAt : new Date(0).toISOString(),
        relatedInterestId: typeof c.relatedInterestId === 'string' ? c.relatedInterestId : undefined,
      }))
    : current.curiosities;

  const openQuestions = Array.isArray(raw.openQuestions)
    ? raw.openQuestions.filter((q): q is CocoOpenQuestion => {
        return !!q && typeof q === 'object' && typeof (q as CocoOpenQuestion).id === 'string' && typeof (q as CocoOpenQuestion).question === 'string';
      }).map((q) => ({
        id: q.id,
        question: q.question,
        context: typeof q.context === 'string' ? q.context : '',
        importance: clampTrait(isNum(q.importance) ? q.importance : 50),
        status: q.status === 'open' || q.status === 'answered' || q.status === 'abandoned' ? q.status : 'open',
        askedAt: typeof q.askedAt === 'string' ? q.askedAt : new Date(0).toISOString(),
        answeredAt: typeof q.answeredAt === 'string' ? q.answeredAt : undefined,
        answer: typeof q.answer === 'string' ? q.answer : undefined,
        relatedInterestId: typeof q.relatedInterestId === 'string' ? q.relatedInterestId : undefined,
        suggestedBy: q.suggestedBy === 'player' || q.suggestedBy === 'coco' ? q.suggestedBy : undefined,
      }))
    : current.openQuestions;

  const investigations = Array.isArray(raw.investigations)
    ? raw.investigations.filter((i): i is CocoInvestigation => {
        return !!i && typeof i === 'object' && typeof (i as CocoInvestigation).id === 'string' && typeof (i as CocoInvestigation).topic === 'string';
      }).map((i) => ({
        id: i.id,
        topic: i.topic,
        question: typeof i.question === 'string' ? i.question : '',
        hypothesis: typeof i.hypothesis === 'string' ? i.hypothesis : undefined,
        progress: clampTrait(isNum(i.progress) ? i.progress : 0),
        status: i.status === 'active' || i.status === 'paused' || i.status === 'completed' || i.status === 'abandoned' ? i.status : 'active',
        relatedInterestId: typeof i.relatedInterestId === 'string' ? i.relatedInterestId : undefined,
        relatedGoalId: typeof i.relatedGoalId === 'string' ? i.relatedGoalId : undefined,
        startedAt: typeof i.startedAt === 'string' ? i.startedAt : new Date(0).toISOString(),
        updatedAt: typeof i.updatedAt === 'string' ? i.updatedAt : new Date(0).toISOString(),
        findings: Array.isArray(i.findings) ? i.findings.filter((f): f is string => typeof f === 'string') : [],
      }))
    : current.investigations;

  const researchNotes = Array.isArray(raw.researchNotes)
    ? raw.researchNotes
        .map(restoreResearchNote)
        .filter((n): n is CocoResearchNote => n !== null)
    : current.researchNotes ?? [];

  return {
    current: pickList(raw.current, current.current),
    curiosities,
    openQuestions,
    investigations,
    pastInterests: pickList(raw.pastInterests, current.pastInterests),
    researchNotes,
  };
}

const COCO_RESEARCH_STATUS_TEXT: Record<CocoResearchNoteStatus, string> = {
  duvida_aberta: 'Dúvida aberta',
  aguardando_observacao: 'Aguardando observação',
  em_estudo: 'Em estudo',
  aguardando_evidencias: 'Aguardando evidências',
  concluida: 'Concluída',
  reaberta: 'Reaberta',
};

function restoreHypothesisEntries(raw: unknown): CocoBoardHypothesis[] {
  if (!Array.isArray(raw)) return [];
  const validOrigins: Set<CocoHypothesisOrigin> = new Set([
    'coco_observacao',
    'coco_reflexao',
    'sugestao_jogador',
    'conversa',
    'experimento',
    'memoria',
  ]);
  const validStatuses: Set<CocoHypothesisStatus> = new Set([
    'em_analise',
    'apoiada',
    'enfraquecida',
    'contradita',
  ]);
  return raw
    .filter(
      (h): h is Partial<CocoBoardHypothesis> =>
        !!h && typeof h === 'object' && typeof (h as CocoBoardHypothesis).text === 'string',
    )
    .map((h, idx) => ({
      id: typeof h.id === 'string' && h.id ? h.id : `restored-hyp-${idx + 1}`,
      text: h.text!,
      origin: validOrigins.has(h.origin as CocoHypothesisOrigin)
        ? (h.origin as CocoHypothesisOrigin)
        : 'coco_reflexao',
      status: validStatuses.has(h.status as CocoHypothesisStatus)
        ? (h.status as CocoHypothesisStatus)
        : 'em_analise',
      confirmed: false,
      supportingEvidenceIds: Array.isArray(h.supportingEvidenceIds)
        ? h.supportingEvidenceIds.filter((s): s is string => typeof s === 'string')
        : [],
      contradictingEvidenceIds: Array.isArray(h.contradictingEvidenceIds)
        ? h.contradictingEvidenceIds.filter((s): s is string => typeof s === 'string')
        : [],
      createdAt: typeof h.createdAt === 'string' ? h.createdAt : new Date(0).toISOString(),
      updatedAt: typeof h.updatedAt === 'string' ? h.updatedAt : new Date(0).toISOString(),
    }));
}

function restoreEvidenceEntries(raw: unknown): CocoBoardEvidence[] {
  if (!Array.isArray(raw)) return [];
  const validSources: Set<CocoEvidenceSource> = new Set([
    'observacao_direta',
    'experimento',
    'pesquisa_livro',
    'conversa',
    'memoria',
  ]);
  return raw
    .filter(
      (e): e is Partial<CocoBoardEvidence> =>
        !!e && typeof e === 'object' && typeof (e as CocoBoardEvidence).text === 'string',
    )
    .map((e, idx) => ({
      id: typeof e.id === 'string' && e.id ? e.id : `restored-evid-${idx + 1}`,
      kind: e.kind === 'observation' ? 'observation' : 'evidence',
      text: e.text!,
      source: validSources.has(e.source as CocoEvidenceSource)
        ? (e.source as CocoEvidenceSource)
        : 'observacao_direta',
      supportsHypothesisId:
        typeof e.supportsHypothesisId === 'string' ? e.supportsHypothesisId : undefined,
      contradictsHypothesisId:
        typeof e.contradictsHypothesisId === 'string' ? e.contradictsHypothesisId : undefined,
      createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date(0).toISOString(),
    }));
}

function restoreResearchNote(raw: unknown): CocoResearchNote | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CocoResearchNote>;
  if (typeof r.id !== 'string' || typeof r.title !== 'string') return null;
  const status: CocoResearchNoteStatus =
    r.status === 'duvida_aberta' ||
    r.status === 'aguardando_observacao' ||
    r.status === 'em_estudo' ||
    r.status === 'aguardando_evidencias' ||
    r.status === 'concluida' ||
    r.status === 'reaberta'
      ? r.status
      : 'duvida_aberta';
  const stringArray = (val: unknown): string[] =>
    Array.isArray(val) ? uniqueStrings(val.filter((x): x is string => typeof x === 'string')) : [];
  const history: CocoResearchNoteHistoryEntry[] = Array.isArray(r.history)
    ? r.history
        .filter(
          (h): h is CocoResearchNoteHistoryEntry =>
            !!h &&
            typeof h === 'object' &&
            typeof (h as CocoResearchNoteHistoryEntry).summary === 'string' &&
            typeof (h as CocoResearchNoteHistoryEntry).at === 'string',
        )
        .map((h) => ({
          at: h.at,
          kind: h.kind ?? 'studied',
          summary: h.summary,
          status: h.status ?? status,
        }))
    : [];
  const evidence = stringArray(r.evidence);
  const safeStatus =
    status === 'concluida' && evidence.length < 2 ? 'aguardando_evidencias' : status;

  return {
    id: r.id,
    title: r.title,
    mainQuestion: typeof r.mainQuestion === 'string' && r.mainQuestion ? r.mainQuestion : r.title,
    topic: typeof r.topic === 'string' && r.topic ? r.topic : r.title,
    curiosityReason: typeof r.curiosityReason === 'string' ? r.curiosityReason : '',
    status: safeStatus,
    targetId: typeof r.targetId === 'string' ? r.targetId : null,
    observations: stringArray(r.observations),
    knownFacts: stringArray(r.knownFacts),
    openGaps: stringArray(r.openGaps),
    hypotheses: stringArray(r.hypotheses),
    evidence,
    hypothesisEntries: restoreHypothesisEntries(r.hypothesisEntries),
    evidenceEntries: restoreEvidenceEntries(r.evidenceEntries),
    suggestedBy: r.suggestedBy === 'player' || r.suggestedBy === 'coco' ? r.suggestedBy : undefined,
    lastBoardOrganizedAt:
      typeof r.lastBoardOrganizedAt === 'string' ? r.lastBoardOrganizedAt : undefined,
    conclusion: typeof r.conclusion === 'string' ? r.conclusion : undefined,
    studyCount: isNum(r.studyCount) && r.studyCount >= 0 ? Math.floor(r.studyCount) : 1,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date(0).toISOString(),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date(0).toISOString(),
    lastStudiedAt: typeof r.lastStudiedAt === 'string' ? r.lastStudiedAt : undefined,
    linkedMemoryNodeIds: stringArray(r.linkedMemoryNodeIds),
    linkedInvestigationIds: stringArray(r.linkedInvestigationIds),
    linkedGoalIds: stringArray(r.linkedGoalIds),
    linkedDiaryEntryIds: stringArray(r.linkedDiaryEntryIds),
    history,
  };
}

function restoreGoal(raw: unknown): CocoGoal | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Partial<CocoGoal>;
  if (typeof g.id !== 'string' || typeof g.description !== 'string') return null;
  const status: CocoGoal['status'] =
    g.status === 'pending' || g.status === 'active' || g.status === 'completed' || g.status === 'abandoned' || g.status === 'blocked'
      ? g.status
      : 'active';
  return {
    id: g.id,
    description: g.description,
    reason: typeof g.reason === 'string' ? g.reason : '',
    priority: clampTrait(isNum(g.priority) ? g.priority : 50),
    status,
    progress: clampTrait(isNum(g.progress) ? g.progress : 0),
    relatedExperienceId: typeof g.relatedExperienceId === 'string' ? g.relatedExperienceId : undefined,
    relatedInterestId: typeof g.relatedInterestId === 'string' ? g.relatedInterestId : undefined,
    relatedCuriosityId: typeof g.relatedCuriosityId === 'string' ? g.relatedCuriosityId : undefined,
    relatedInvestigationId: typeof g.relatedInvestigationId === 'string' ? g.relatedInvestigationId : undefined,
    createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date(0).toISOString(),
    updatedAt: typeof g.updatedAt === 'string' ? g.updatedAt : new Date(0).toISOString(),
    completedAt: typeof g.completedAt === 'string' ? g.completedAt : undefined,
  };
}

function restoreExperience(raw: unknown): CocoExperience | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<CocoExperience>;
  if (typeof e.id !== 'string' || typeof e.description !== 'string') return null;
  return {
    id: e.id,
    type: typeof e.type === 'string' && e.type ? e.type : 'other',
    description: e.description,
    location: typeof e.location === 'string' ? e.location : undefined,
    involvedObject: typeof e.involvedObject === 'string' ? e.involvedObject : undefined,
    involvedCharacter: typeof e.involvedCharacter === 'string' ? e.involvedCharacter : undefined,
    intensity: clampTrait(isNum(e.intensity) ? e.intensity : 50),
    importance: clampTrait(isNum(e.importance) ? e.importance : 50),
    occurredAt: typeof e.occurredAt === 'string' && e.occurredAt ? e.occurredAt : new Date(0).toISOString(),
    effectOnMentalState: e.effectOnMentalState && typeof e.effectOnMentalState === 'object' ? e.effectOnMentalState : undefined,
    memoryNodeId: typeof e.memoryNodeId === 'string' ? e.memoryNodeId : undefined,
    memoryEdgeIds: Array.isArray(e.memoryEdgeIds) ? e.memoryEdgeIds.filter((x): x is string => typeof x === 'string') : undefined,
    memorySync: e.memorySync === 'local' || e.memorySync === 'pending' || e.memorySync === 'synced' || e.memorySync === 'error' ? e.memorySync : undefined,
  };
}

/** Maior N em ids `${prefix}-kind-N`, para avançar o contador interno. */
function collectMaxIdCounter(state: CocoMindState, prefix: string): number {
  let max = 0;
  const re = new RegExp(`^${escapeRegExp(prefix)}-[a-z]+-(\\d+)$`);
  const scan = (id: string): void => {
    const m = re.exec(id);
    if (m) max = Math.max(max, Number(m[1]) || 0);
  };
  for (const e of state.experiences) scan(e.id);
  for (const g of state.goals) scan(g.id);
  const i = state.interests;
  for (const x of [...i.current, ...i.pastInterests]) scan(x.id);
  for (const x of i.curiosities) scan(x.id);
  for (const x of i.openQuestions) scan(x.id);
  for (const x of i.investigations) scan(x.id);
  for (const x of i.researchNotes ?? []) scan(x.id);
  return max;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter((v) => v && v.trim().length > 0)));
}
