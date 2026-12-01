import type {
  CocoAutonomyEvent,
  CocoBehaviorState,
} from '../personagem/autonomy/types';

/**
 * Porta preparatória para futura integração com Gemini (Etapa 3+).
 * IMPORTANTE: Deve ser acionada apenas em eventos discretos relevantes (ex: chegada a um marco,
 * descanso ou descoberta), nunca a cada frame de movimento.
 */
export interface CognitiveAdvisorPort {
  readonly mode: 'local-rule-based' | 'gemini-ready';
  resolveThoughtForEvent(event: CocoAutonomyEvent): string | null;
}

/**
 * Porta preparatória para futura sincronização com Supabase (Etapa 4+).
 * Mantém eventos de autonomia localmente sem depender de rede nesta etapa.
 */
export interface TelemetryPersistencePort {
  readonly mode: 'local-in-memory' | 'supabase-ready';
  recordMilestone(event: CocoAutonomyEvent): void;
  getRecentMilestones(): readonly CocoAutonomyEvent[];
}

const LOCAL_OBSERVE_THOUGHTS = [
  'Cada clareira do bosque tem um cheiro diferente de musgo e pinheiro...',
  'Se eu caminhar bem devagar, dá para ouvir o riacho conversando com as pedras.',
  'Quantas folhas novas brotaram perto da trilha desde ontem!',
];

const LOCAL_REST_THOUGHTS = [
  'Um minutinho de sombra e respiro fundo antes da próxima caminhada.',
  'O vento fresco nas copas ajuda a recuperar as forças para explorar mais longe.',
];

export class LocalRuleBasedCognitiveAdvisor implements CognitiveAdvisorPort {
  public readonly mode = 'local-rule-based' as const;
  private counter = 0;

  public resolveThoughtForEvent(event: CocoAutonomyEvent): string | null {
    if (event.type === 'arrived_at_interest' && event.defaultThoughtQuote) {
      return event.defaultThoughtQuote;
    }

    if (event.type === 'resting_started') {
      const idx = this.counter++ % LOCAL_REST_THOUGHTS.length;
      return LOCAL_REST_THOUGHTS[idx];
    }

    if (
      event.type === 'state_changed' &&
      event.behaviorState === 'observing' &&
      this.counter % 2 === 0
    ) {
      const idx = this.counter++ % LOCAL_OBSERVE_THOUGHTS.length;
      return LOCAL_OBSERVE_THOUGHTS[idx];
    }

    this.counter++;
    return null;
  }
}

export class InMemoryTelemetryPersistence implements TelemetryPersistencePort {
  public readonly mode = 'local-in-memory' as const;
  private readonly buffer: CocoAutonomyEvent[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 40) {
    this.maxEntries = maxEntries;
  }

  public recordMilestone(event: CocoAutonomyEvent): void {
    this.buffer.unshift(event);
    if (this.buffer.length > this.maxEntries) {
      this.buffer.length = this.maxEntries;
    }
  }

  public getRecentMilestones(): readonly CocoAutonomyEvent[] {
    return this.buffer;
  }
}

export function getBehaviorStateLabel(state: CocoBehaviorState): string {
  switch (state) {
    case 'exploring':
      return 'Explorando';
    case 'approaching_interest':
      return 'Curioso';
    case 'observing':
      return 'Observando';
    case 'resting':
      return 'Descansando';
  }
}
