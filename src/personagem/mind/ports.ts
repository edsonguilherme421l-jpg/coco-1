/**
 * Interfaces claras preparadas para integrações FUTURAS (ETAPA 1 não implementa nada disso).
 *
 * Tudo aqui é apenas contrato (porta/adapter). Nada chama rede, Supabase, Gemini,
 * robô físico ou caderninho físico nesta etapa. A mente funciona 100% local.
 */
import type { DiaryEntry, MemoryEdge, MemoryNode, MemoryGraphState } from '../../memoria/types';
import type { MemoryGraphRepository } from '../../memoria/memoryRepository';
import type {
  CocoExperience,
  CocoMentalEffect,
  CocoMindState,
  CocoPersonality,
  CocoPersonalityTrait,
} from './types';

// ----------------------------------------------------------------------------
// Repositório de memória persistente (futuro Supabase)
// ----------------------------------------------------------------------------

/**
 * Reaproveita o contrato `MemoryGraphRepository` já existente no projeto
 * (`src/memoria/memoryRepository.ts`) e adiciona persistência da mente +
 * registro de experiências. Hoje só `InMemoryGraphRepository` existe.
 * Um adaptador Supabase implementará esta interface no futuro.
 */
export interface CocoMindMemoryRepository extends MemoryGraphRepository {
  /** Carrega o estado mental persistido, se houver. */
  loadMindState(): Promise<CocoMindState | null> | CocoMindState | null;
  /** Salva o estado mental. */
  saveMindState(state: CocoMindState): Promise<void> | void;
  /** Conecta uma experiência ao grafo de memória (nó + arestas). */
  appendExperience(experience: CocoExperience): Promise<{ node: MemoryNode; edges: MemoryEdge[] }>;

  // --- ETAPA 2B.2 (opcionais; adaptadores antigos seguem compatíveis) ---

  /** Registra uma mudança de personalidade no histórico persistido (`mind_personality_history`). */
  recordPersonalityChange?(change: CocoPersonalityChange): Promise<void> | void;
  /** Adiciona/atualiza uma entrada de diário (`diary_entries`). */
  addDiaryEntry?(entry: DiaryEntry): Promise<void> | void;
  /** Lista entradas de diário persistidas. */
  listDiaryEntries?(): Promise<DiaryEntry[]> | DiaryEntry[];
  /** Registra uma entrada no caderninho (`notebook_entries`). */
  recordNotebookEntry?(entry: CocoNotebookEntry): Promise<void> | void;
  /** Lista entradas do caderninho persistidas. */
  listNotebookEntries?(kind?: CocoNotebookEntryKind): Promise<CocoNotebookEntry[]> | CocoNotebookEntry[];
}

/** Mudança de um traço de personalidade (escala 0..100), para histórico. */
export interface CocoPersonalityChange {
  trait: CocoPersonalityTrait;
  oldValue: number;
  newValue: number;
  /** newValue - oldValue. */
  delta: number;
  /** Origem (experiência, investigação, objetivo...). */
  cause?: string;
  /** id da experiência (id da aplicação) que motivou, quando disponível. */
  experienceId?: string;
}

// ----------------------------------------------------------------------------
// Gemini como inteligência de interpretação e conversa (futuro; NÃO chamado agora)
// ----------------------------------------------------------------------------

export interface CocoExperienceInterpretation {
  /** Resumo em linguagem natural. */
  summary?: string;
  /** Efeito sugerido no estado mental (a mente local decide aplicar/limitar). */
  suggestedEffect?: CocoMentalEffect;
  /** Interesses sugeridos. */
  suggestedInterests?: string[];
  /** Perguntas abertas sugeridas. */
  suggestedOpenQuestions?: string[];
  /** Ajuste sugerido de personalidade (sempre limitado pela mente local). */
  suggestedPersonality?: Partial<CocoPersonality>;
}

/**
 * Porta para um LLM (ex.: Gemini) interpretar experiências e conversar.
 * NUNCA é chamada pela mente local nesta etapa; sem internet a mente funciona.
 */
export interface CocoInterpretationPort {
  readonly mode: 'local-rule-based' | 'gemini-ready';
  interpretExperience(
    experience: CocoExperience,
    mind: CocoMindState,
  ): Promise<CocoExperienceInterpretation | null>;
  /** Conversa futura; retorna texto da resposta. */
  converse?(userMessage: string, mind: CocoMindState): Promise<string>;
}

// ----------------------------------------------------------------------------
// Robô como amigo e interface de comunicação (futuro; NÃO implementado agora)
// ----------------------------------------------------------------------------

export interface CocoRobotMessage {
  from: 'coco' | 'robot';
  text: string;
  /** Referência opcional a um interesse/experiência. */
  relatedInterestId?: string;
  at: string;
}

/** Ponte futura com o robô companheiro (`robo-companheiro`) como amigo + interface. */
export interface CocoRobotBridge {
  /** Coco compartilha um pensamento/descoberta com o robô. */
  shareWithRobot(message: CocoRobotMessage): void;
  /** Recebe comunicação do robô. */
  onRobotMessage?(message: CocoRobotMessage): void;
}

// ----------------------------------------------------------------------------
// Caderninho como registro de pensamentos, perguntas e descobertas (futuro)
// ----------------------------------------------------------------------------

export type CocoNotebookEntryKind = 'thought' | 'question' | 'discovery' | 'drawing' | 'note';

export interface CocoNotebookEntry {
  kind: CocoNotebookEntryKind;
  text: string;
  context?: string;
  relatedInterestId?: string;
  at: string;
}

/** Porta futura para um "caderninho" (diário) de pensamentos/perguntas/descobertas. */
export interface CocoNotebookPort {
  record(entry: CocoNotebookEntry): void;
  list?(kind?: CocoNotebookEntryKind): CocoNotebookEntry[];
}

// ----------------------------------------------------------------------------
// Hook opcional de memória do grafo (re-export p/ conveniência)
// ----------------------------------------------------------------------------

export type { MemoryGraphState, MemoryNode, MemoryEdge };
