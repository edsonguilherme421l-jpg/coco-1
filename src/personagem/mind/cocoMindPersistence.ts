/**
 * ETAPA 2B.2 — Camada de persistência segura sobre `CocoMind`.
 *
 * NÃO reescreve `CocoMind` e NÃO substitui a autonomia. É uma camada aditiva:
 *   - `PersistentCocoMind extends CocoMind`: mesma mente; só notifica a persistência
 *     DEPOIS que a mudança local já foi aplicada (ordem e comportamento preservados).
 *   - `CocoMindPersistence`: orquestra restauração + salvamento com controle de
 *     frequência (debounce + intervalo mínimo) e prevenção de gravações simultâneas
 *     (single-flight). Toda falha é silenciosa — o jogo NUNCA trava.
 *
 * Fase 3 (carregamento): ao iniciar, restaura `mind_state` + experiências persistidas
 * SEM sobrescrever com padrões; se não houver conexão/dados, segue 100% local.
 * Fase 4 (salvamento): salva após experiências relevantes, mudanças de personalidade,
 * descobertas/aprendizados, atualizações de objetivos/interesses. NADA por frame.
 */
import type { CocoMindMemoryRepository, CocoNotebookEntry } from './ports';
import type {
  CocoCuriosity,
  CocoCuriosityStatus,
  CocoExperience,
  CocoExperienceInput,
  CocoGoal,
  CocoGoalInput,
  CocoInterest,
  CocoInvestigation,
  CocoMindState,
  CocoOpenQuestion,
  CocoPersonalityTrait,
  CocoResearchNote,
  CocoResearchNoteInput,
  CocoResearchNoteUpdatePatch,
} from './types';
import { CocoMind, type CocoMindOptions } from './CocoMind';
import type { CocoAutonomyEvent } from '../autonomy/types';
import { isRoutineOperationalExperience } from '../cognitive/memoryImportanceGate';

// ----------------------------------------------------------------------------
// Opções
// ----------------------------------------------------------------------------

export interface CocoMindPersistenceOptions {
  /** repositório direto (síncrono) OU factory assíncrona (ex.: createSupabaseCocoMindRepository). */
  repository?: CocoMindMemoryRepository | null;
  repositoryFactory?: () => Promise<CocoMindMemoryRepository | null>;
  /** debounce antes de salvar estado mental, em ms (padrão 800). */
  debounceMs?: number;
  /** intervalo mínimo entre gravações de estado mental, em ms (padrão 1500). */
  minIntervalMs?: number;
  /** experiências com importance >= threshold são "relevantes" (padrão 0 => salva todas). */
  relevantImportanceThreshold?: number;
  /** timeout da factory de repositório / restauração (padrão 4000). */
  startupTimeoutMs?: number;
  /** restaurar ao iniciar (padrão true). */
  restoreOnStart?: boolean;
  /** salvar pendente ao dispose (padrão true, best-effort). */
  flushOnDispose?: boolean;
}

// ----------------------------------------------------------------------------
// Controlador de persistência
// ----------------------------------------------------------------------------

export class CocoMindPersistence {
  private readonly mind: PersistentCocoMind;
  private repository: CocoMindMemoryRepository | null;
  private readonly repositoryPromise: Promise<CocoMindMemoryRepository | null> | null;
  private readonly debounceMs: number;
  private readonly minIntervalMs: number;
  private readonly relevantImportanceThreshold: number;
  private readonly startupTimeoutMs: number;
  private readonly flushOnDispose: boolean;

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private saving = false; // single-flight
  private pendingAfterSave = false;
  /** side-effects (appendExperience/histórico/caderninho) em voo. */
  private readonly pendingOps = new Set<Promise<void>>();
  private lastSaveAt = 0;
  private disposed = false;
  /** promessa de inicialização (restauração) — nunca rejeita. */
  public readonly ready: Promise<void>;

  constructor(mind: PersistentCocoMind, options: CocoMindPersistenceOptions = {}) {
    this.mind = mind;
    this.repository = options.repository ?? null;
    this.repositoryPromise = options.repositoryFactory
      ? safePromise(options.repositoryFactory)
      : Promise.resolve(this.repository);
    this.debounceMs = options.debounceMs ?? 800;
    this.minIntervalMs = options.minIntervalMs ?? 1500;
    this.relevantImportanceThreshold = options.relevantImportanceThreshold ?? 0;
    this.startupTimeoutMs = options.startupTimeoutMs ?? 4000;
    this.flushOnDispose = options.flushOnDispose ?? true;

    this.ready = this.init(options.restoreOnStart ?? true);
  }

  /** repositório resolvido (ou null). */
  public getRepository(): CocoMindMemoryRepository | null {
    return this.repository;
  }

  private async init(restoreOnStart: boolean): Promise<void> {
    try {
      const repo = await withTimeout(this.repositoryPromise ?? Promise.resolve(null), this.startupTimeoutMs, null);
      this.repository = repo ?? this.repository ?? null;
      if (!repo || !restoreOnStart || this.disposed) return;

      // Fase 3: restaurar SEM sobrescrever o que já foi registrado localmente nem com padrões.
      let loaded: CocoMindState | null = null;
      const graphCapable = repo as CocoMindMemoryRepository & {
        loadGraphState?: () => Promise<unknown>;
      };
      try {
        const [loadedMind] = await Promise.all([
          repo.loadMindState(),
          graphCapable.loadGraphState ? graphCapable.loadGraphState().catch(() => null) : Promise.resolve(null),
        ]);
        loaded = loadedMind;
      } catch {
        loaded = null;
      }
      if (this.disposed || !loaded) return;

      // Não descartar restauração válida por causa de progresso local criado durante a inicialização.
      // Mesclar (união por id) preserva memórias locais e persistidas; nada é apagado.
      const local = this.mind.getState();
      const merged = this.hasLocalProgress()
        ? mergeMindStateForRestore(local, loaded)
        : loaded;
      this.mind.restoreState(merged);
    } catch {
      /* memória local segue funcionando */
    } finally {
      // esvazia o que foi marcado enquanto o repositório inicializava
      if (!this.disposed && this.dirty) this.scheduleSave();
    }
  }

  private hasLocalProgress(): boolean {
    const s = this.mind.getState();
    return s.totalExperiences > 0 || s.experiences.length > 0;
  }

  /** `safe` + registra a promise p/ flushAll aguardar. */
  private trackSafe(fn: () => Promise<void>): void {
    const p = safe(fn);
    this.pendingOps.add(p);
    void p.finally(() => this.pendingOps.delete(p));
  }

  // --------------------------------------------------------------------------
  // Gatilhos (chamados por PersistentCocoMind DEPOIS da mudança local)
  // --------------------------------------------------------------------------

  /** Experiência relevante registrada. */
  public onExperienceRecorded(experience: CocoExperience): void {
    if (!this.isRelevant(experience)) return;
    // persistência append-only da experiência (independente do snapshot mental); aguarda repo pronto
    this.trackSafe(async () => {
      await this.ready; // nunca rejeita
      const repo = this.repository;
      if (!repo) return; // memória local; nada se perde localmente
      if (repo.appendExperience) await repo.appendExperience(experience);
      // caderninho: descobertas/aprendizados (persistência, sem novo comportamento da mente)
      if (repo.recordNotebookEntry && (experience.type === 'discovery' || experience.type === 'investigation')) {
        await repo.recordNotebookEntry({
          kind: experience.type === 'discovery' ? 'discovery' : 'thought',
          text: experience.description,
          context: experience.location,
          at: experience.occurredAt,
        });
      }
    });
    this.scheduleSave();
  }

  /** Mudança de traço de personalidade. */
  public onPersonalityChanged(
    trait: CocoPersonalityTrait,
    oldValue: number,
    newValue: number,
    cause?: { source?: string; experienceId?: string; note?: string },
  ): void {
    if (oldValue === newValue) return;
    this.trackSafe(async () => {
      await this.ready;
      const repo = this.repository;
      if (!repo?.recordPersonalityChange) return;
      await repo.recordPersonalityChange({
        trait,
        oldValue,
        newValue,
        delta: newValue - oldValue,
        cause: cause?.note ? `${cause.source ?? ''} ${cause.note ?? ''}`.trim() : cause?.source,
        experienceId: cause?.experienceId,
      });
    });
    this.scheduleSave();
  }

  /** Objetivo criado/atualizado/concluído. */
  public onGoalsChanged(): void { this.scheduleSave(); }

  /** Interesse/curiosidade/pergunta/investigação atualizada. */
  public onInterestsChanged(): void { this.scheduleSave(); }

  /** Pergunta aberta registrada (caderninho). */
  public onOpenQuestionAdded(question: CocoOpenQuestion): void {
    this.trackSafe(async () => {
      await this.ready;
      const repo = this.repository;
      if (!repo?.recordNotebookEntry) return;
      await repo.recordNotebookEntry({
        kind: 'question',
        text: question.question,
        context: question.context,
        relatedInterestId: question.relatedInterestId,
        at: question.askedAt,
      });
    });
    this.scheduleSave();
  }

  // --------------------------------------------------------------------------
  // Controle de frequência + prevenção de gravações simultâneas
  // --------------------------------------------------------------------------

  public scheduleSave(): void {
    if (this.disposed) return;
    this.dirty = true; // mantido mesmo sem repositório; flush re-checa
    if (this.saveTimer) return; // já agendado
    const now = Date.now();
    const wait = Math.max(this.debounceMs, this.minIntervalMs - (now - this.lastSaveAt));
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flush();
    }, Math.max(0, wait));
  }

  /** Salva estado mental se dirty. Single-flight. Nunca lança. */
  public async flush(): Promise<void> {
    if (this.disposed) return;
    if (this.saving) { this.pendingAfterSave = true; return; }
    if (!this.dirty) return;
    try { await this.ready; } catch { /* noop */ } // não grava antes de restaurar/carregar
    if (this.disposed || !this.dirty) return;
    const repo = this.repository;
    if (!repo) return; // mantém dirty; será tentado quando houver repositório

    this.saving = true;
    this.dirty = false;
    try {
      await safe(() => Promise.resolve(repo.saveMindState(this.mind.getState())).then(() => undefined));
      this.lastSaveAt = Date.now();
    } finally {
      this.saving = false;
      if (this.pendingAfterSave || this.dirty) {
        this.pendingAfterSave = false;
        this.scheduleSave();
      }
    }
  }

  /** Aguarda fila + repositório + pendências. Nunca lança. */
  public async flushAll(): Promise<void> {
    try { await this.ready; } catch { /* noop */ }
    // espera side-effects em voo (appendExperience/histórico/caderninho)
    try { await Promise.all(Array.from(this.pendingOps)); } catch { /* noop */ }
    await this.flush();
    const repo = this.repository as (CocoMindMemoryRepository & { flush?: () => Promise<void> }) | null;
    if (repo?.flush) { try { await repo.flush(); } catch { /* noop */ } }
  }

  /** Cancela agendamento; best-effort flush final. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    if (this.flushOnDispose) {
      // não podemos bloquear; dispara flush síncrono de última chance
      const repo = this.repository;
      if (repo && this.dirty) {
        void safe(() => Promise.resolve(repo.saveMindState(this.mind.getState())).then(() => undefined));
      }
      const flushable = repo as (CocoMindMemoryRepository & { flush?: () => Promise<void> }) | null;
      if (flushable?.flush) void safe(() => flushable.flush!());
    }
  }

  // --------------------------------------------------------------------------

  private isRelevant(experience: CocoExperience): boolean {
    if (isRoutineOperationalExperience(experience)) return false;
    // relevante = importância suficiente OU tipo que sempre persiste
    if (experience.importance >= this.relevantImportanceThreshold) return true;
    const always = experience.type === 'discovery' || experience.type === 'investigation' || experience.type === 'scare' || experience.type === 'success';
    return always;
  }
}

// ----------------------------------------------------------------------------
// PersistentCocoMind — mesma CocoMind; só notifica persistência DEPOIS
// ----------------------------------------------------------------------------

export class PersistentCocoMind extends CocoMind {
  private persistence: CocoMindPersistence | null = null;

  constructor(options: CocoMindOptions = {}) {
    super(options);
  }

  /** Liga a persistência (criada após a construção). */
  public setPersistence(persistence: CocoMindPersistence | null): void {
    this.persistence = persistence;
  }

  public getPersistence(): CocoMindPersistence | null {
    return this.persistence;
  }

  // ---- experiências ----
  public override recordExperience(input: CocoExperienceInput): CocoExperience {
    const experience = super.recordExperience(input);
    this.persistence?.onExperienceRecorded(experience);
    return experience;
  }

  public override ingestAutonomyEvent(event: CocoAutonomyEvent): CocoExperience | null {
    // super chama this.recordExperience -> nosso override notifica; não duplicar aqui
    return super.ingestAutonomyEvent(event);
  }

  // ---- personalidade ----
  public override applyPersonalityInfluence(
    trait: CocoPersonalityTrait,
    delta: number,
    cause?: { source?: string; experienceId?: string; note?: string },
  ): number {
    const before = this.getTrait(trait);
    const after = super.applyPersonalityInfluence(trait, delta, cause);
    if (after !== before) this.persistence?.onPersonalityChanged(trait, before, after, cause);
    return after;
  }

  // ---- objetivos ----
  public override createGoal(input: CocoGoalInput): CocoGoal {
    const goal = super.createGoal(input);
    this.persistence?.onGoalsChanged();
    return goal;
  }

  public override updateGoal(id: string, patch: Parameters<CocoMind['updateGoal']>[1]): CocoGoal | null {
    const updated = super.updateGoal(id, patch);
    if (updated) this.persistence?.onGoalsChanged();
    return updated;
  }

  public override completeGoal(id: string): CocoGoal | null {
    const goal = super.completeGoal(id);
    if (goal) this.persistence?.onGoalsChanged();
    return goal;
  }

  public override abandonGoal(id: string, reason?: string): CocoGoal | null {
    const goal = super.abandonGoal(id, reason);
    if (goal) this.persistence?.onGoalsChanged();
    return goal;
  }

  // ---- interesses / curiosidades / perguntas / investigações ----
  public override addInterest(input: Parameters<CocoMind['addInterest']>[0]): CocoInterest {
    const interest = super.addInterest(input);
    this.persistence?.onInterestsChanged();
    return interest;
  }

  public override sparkCuriosity(input: Parameters<CocoMind['sparkCuriosity']>[0]): CocoCuriosity {
    const curiosity = super.sparkCuriosity(input);
    this.persistence?.onInterestsChanged();
    return curiosity;
  }

  public override setCuriosityStatus(id: string, status: CocoCuriosityStatus): void {
    super.setCuriosityStatus(id, status);
    this.persistence?.onInterestsChanged();
  }

  public override addOpenQuestion(input: Parameters<CocoMind['addOpenQuestion']>[0]): CocoOpenQuestion {
    const question = super.addOpenQuestion(input);
    this.persistence?.onOpenQuestionAdded(question);
    return question;
  }

  public override answerOpenQuestion(id: string, answer: string): void {
    super.answerOpenQuestion(id, answer);
    this.persistence?.onInterestsChanged();
  }

  public override startInvestigation(input: Parameters<CocoMind['startInvestigation']>[0]): CocoInvestigation {
    const investigation = super.startInvestigation(input);
    this.persistence?.onInterestsChanged();
    return investigation;
  }

  public override addInvestigationFinding(id: string, finding: string): void {
    super.addInvestigationFinding(id, finding);
    this.persistence?.onInterestsChanged();
  }

  public override updateInvestigation(id: string, patch: Parameters<CocoMind['updateInvestigation']>[1]): void {
    super.updateInvestigation(id, patch);
    this.persistence?.onInterestsChanged();
  }

  public override completeInvestigation(id: string): void {
    super.completeInvestigation(id);
    this.persistence?.onInterestsChanged();
  }

  public override reviveInterest(idOrTopic: string): CocoInterest | null {
    const interest = super.reviveInterest(idOrTopic);
    if (interest) this.persistence?.onInterestsChanged();
    return interest;
  }

  public override setActiveInterest(id: string | null): void {
    super.setActiveInterest(id);
    this.persistence?.onInterestsChanged();
  }

  public override createResearchNote(input: CocoResearchNoteInput): CocoResearchNote {
    const note = super.createResearchNote(input);
    this.persistence?.onInterestsChanged();
    return note;
  }

  public override updateResearchNote(id: string, patch: CocoResearchNoteUpdatePatch): CocoResearchNote | null {
    const note = super.updateResearchNote(id, patch);
    if (note) this.persistence?.onInterestsChanged();
    return note;
  }

  public override reopenResearchNote(
    id: string,
    reason: string,
    detail?: string,
    kind: 'observation' | 'evidence' = 'observation',
  ): CocoResearchNote | null {
    const note = super.reopenResearchNote(id, reason, detail, kind);
    if (note) this.persistence?.onInterestsChanged();
    return note;
  }
}

// ----------------------------------------------------------------------------
// Factory + helpers
// ----------------------------------------------------------------------------

/**
 * Mescla estado local (criado durante a inicialização) com estado restaurado do Supabase.
 * Não apaga memórias: união por `id`; duplicatas por `id` ficam com o estado restaurado.
 */
function mergeMindStateForRestore(local: CocoMindState, restored: CocoMindState): CocoMindState {
  const experiences = mergeExperiences(local.experiences ?? [], restored.experiences ?? []);
  const noteMap = new Map<string, CocoResearchNote>();
  for (const n of restored.interests?.researchNotes ?? []) {
    if (n && typeof n.id === 'string' && n.id) noteMap.set(n.id, n);
  }
  for (const n of local.interests?.researchNotes ?? []) {
    if (n && typeof n.id === 'string' && n.id && !noteMap.has(n.id)) noteMap.set(n.id, n);
  }
  return {
    ...restored,
    interests: {
      ...(restored.interests ?? local.interests),
      researchNotes: Array.from(noteMap.values()),
    },
    experiences,
    totalExperiences: Math.max(
      experiences.length,
      Number.isFinite(restored.totalExperiences) ? restored.totalExperiences : 0,
      Number.isFinite(local.totalExperiences) ? local.totalExperiences : 0,
    ),
    experienceCountsByType: countExperienceTypes(experiences),
  };
}

function mergeExperiences(local: CocoExperience[], restored: CocoExperience[]): CocoExperience[] {
  const map = new Map<string, CocoExperience>();
  // restaurado primeiro; locais só entram se não conflitarem por id (nada é descartado)
  for (const e of restored) {
    if (e && typeof e.id === 'string' && e.id) map.set(e.id, e);
  }
  for (const e of local) {
    if (e && typeof e.id === 'string' && e.id && !map.has(e.id)) map.set(e.id, e);
  }
  return Array.from(map.values()).sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));
}

function countExperienceTypes(experiences: CocoExperience[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of experiences) {
    const key = typeof e.type === 'string' ? e.type : 'other';
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Cria `PersistentCocoMind` + liga `CocoMindPersistence`. Não bloqueia; `ready` nunca rejeita. */
export function createPersistentCocoMind(
  mindOptions: CocoMindOptions = {},
  persistenceOptions: CocoMindPersistenceOptions = {},
): { mind: PersistentCocoMind; persistence: CocoMindPersistence } {
  const mind = new PersistentCocoMind(mindOptions);
  const persistence = new CocoMindPersistence(mind, persistenceOptions);
  mind.setPersistence(persistence);
  return { mind, persistence };
}

function safe(fn: () => Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => undefined, () => undefined); // nunca rejeita
}

function safePromise<T>(fn: () => Promise<T>): Promise<T | null> {
  return Promise.resolve().then(fn).then((v) => v, () => null);
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; resolve(fallback); } }, ms);
    p.then(
      (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } },
      () => { if (!settled) { settled = true; clearTimeout(timer); resolve(fallback); } },
    );
  });
}

// re-export de conveniência
export type { CocoNotebookEntry };
