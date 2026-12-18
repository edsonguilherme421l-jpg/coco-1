import {
  COCO_BODY_RADIUS,
  WorldNavigationMap,
  getRiverBankSide,
  getWalkableSurfaceY,
  isOnBridgeApproachApron,
  isOnBridgeCorridor,
} from '../../mundo/navigation/worldNavigation';
import { getRiverCenterX, getRiverHalfWidth } from '../../mundo/terrain/terrainMath';
import {
  getBehaviorStateLabel,
  type CognitiveAdvisorPort,
  type TelemetryPersistencePort,
} from '../../servicos/aiMemoryHooks';
import type {
  CocoAutonomyEvent,
  CocoAutonomySnapshot,
  CocoBehaviorState,
  CocoPoseMode,
  WorldInterestTarget,
  WorldPoint2D,
} from './types';
import type { CocoMind } from '../mind/CocoMind';
import type { CognitiveAutonomyBridge } from '../cognitive/types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  const factor = 1 - Math.exp(-lambda * dt);
  return normalizeAngle(current + diff * factor);
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface CocoAutonomyEngineOptions {
  navigationMap: WorldNavigationMap;
  cognitiveAdvisor?: CognitiveAdvisorPort;
  telemetryPersistence?: TelemetryPersistencePort;
  initialPosition?: { x: number; z: number; headingRad?: number };
  initialVitals?: {
    curiosityPercent: number;
    energyPercent: number;
    attentionPercent: number;
  };
  onMilestoneEvent?: (
    event: CocoAutonomyEvent,
    resolvedThought: string | null,
  ) => void;
  seed?: number;
  /**
   * Mente própria do Coco (ETAPA 1). Opcional.
   * Sem ela, o comportamento é IDÊNTICO ao anterior. Com ela, a mente
   * recebe eventos (vira experiências) e informa levemente e limitada a
   * decisão; NÃO altera navegação, pathfinding nem mapa.
   */
  mind?: CocoMind;
  /**
   * Ponte opcional com o motor cognitivo central.
   * Fornece intenções de alto nível (ex.: foco de interesse ou reflexão) sem
   * alterar pathfinding, rotas ou desvio físico de obstáculos.
   */
  cognitiveBridge?: CognitiveAutonomyBridge;
}

export class CocoAutonomyEngine {
  private readonly navMap: WorldNavigationMap;
  private readonly cognitiveAdvisor?: CognitiveAdvisorPort;
  private readonly telemetryPersistence?: TelemetryPersistencePort;
  private readonly onMilestoneEvent?: (
    event: CocoAutonomyEvent,
    resolvedThought: string | null,
  ) => void;
  /** Mente própria (opcional). */
  private readonly mind?: CocoMind;
  private readonly cognitiveBridge?: CognitiveAutonomyBridge;
  private readonly rng: () => number;

  private x: number;
  private y: number;
  private z: number;
  private headingRad: number;
  private lookYawOffset = 0;

  private behaviorState: CocoBehaviorState = 'observing';
  private stateTimer = 0;
  private stateDuration = 2.6;
  private cyclesSinceRest = 0;

  private speedNormalized = 0;
  private currentRoute: WorldPoint2D[] = [];
  private routeIndex = 0;
  private currentTarget: WorldInterestTarget | null = null;
  private lookAtWorldPoint: WorldPoint2D | null = null;
  private zoneLabel = 'Clareira dos Cogumelos Dourados';
  private currentActionText = 'Observando os vagalumes na margem do riacho';

  private curiosityPercent: number;
  private energyPercent: number;
  private attentionPercent: number;

  // Memória curta espacial para evitar repetições e andar em círculos
  private readonly recentTargets: string[] = [];
  private readonly recentRandomPoints: WorldPoint2D[] = [];

  // Controle de desvio tangencial consistente e detecção de travamento/círculos
  private avoidSign: 1 | -1 = 1;
  private avoidSignLockTimer = 0;
  private progressCheckTimer = 0;
  private progressCheckOrigin: WorldPoint2D;
  private cumulativeTurnRad = 0;
  private waypointElapsed = 0;
  private midWalkPauseTimer = 0;
  private nextMidWalkPauseAt = 10.5;
  private resumingPreviousDestination = false;
  private isLeavingInitialRock = true;
  private recoveryAttemptsForLeg = 0;
  private elapsedSec = 0;
  private lastArrivedTargetId: string | null = null;
  private lastObservedIntentionId: string | null = null;
  private appliedMidWalkIntentionId: string | null = null;
  private readonly blockedTargetUntil = new Map<string, number>();

  // Interativos Fase 1: convites do jogador (chamar / tocar no mundo).
  // Convite, não ordem: cooldown anti-spam e descanso respeitado.
  private lastPlayerCallAtSec = -100;
  private lastWorldNoticeAtSec = -100;

  // Interativos Fase 2A: convite pra investigar, jazz e robô amigo.
  private lastInviteAtSec = -100;
  private inviteCounter = 0;
  private lastRobotInteractionAtSec = -100;
  private lastJazzNoticeAtSec = -100;
  private robotFriendshipLevel = 0;
  private socialActivity: CocoAutonomySnapshot['socialActivity'] = 'none';
  private socialActivityUntilSec = -1;

  // Interativos Fase 2B: mesa de desenho e noite de verdade.
  private lastDrawingInviteAtSec = -100;
  private nightMode = false;

  constructor(options: CocoAutonomyEngineOptions) {
    this.navMap = options.navigationMap;
    this.cognitiveAdvisor = options.cognitiveAdvisor;
    this.telemetryPersistence = options.telemetryPersistence;
    this.onMilestoneEvent = options.onMilestoneEvent;
    this.mind = options.mind;
    this.cognitiveBridge = options.cognitiveBridge;
    this.rng = createSeededRng(options.seed ?? 20261202);

    this.x = options.initialPosition?.x ?? -2.4;
    this.z = options.initialPosition?.z ?? 2.1;
    this.y = getWalkableSurfaceY(this.x, this.z);
    this.headingRad = options.initialPosition?.headingRad ?? 0.78;

    this.curiosityPercent = options.initialVitals?.curiosityPercent ?? 92;
    this.energyPercent = options.initialVitals?.energyPercent ?? 76;
    this.attentionPercent = options.initialVitals?.attentionPercent ?? 92;

    this.progressCheckOrigin = { x: this.x, z: this.z };
  }

  /** Mente própria conectada (ETAPA 1), se houver. */
  public getMind(): CocoMind | undefined {
    return this.mind;
  }

  public getSnapshot(): CocoAutonomySnapshot {
    const poseMode: CocoPoseMode =
      this.behaviorState === 'resting'
        ? 'rest'
        : this.behaviorState === 'observing'
          ? 'observe'
          : 'walk';

    return {
      x: this.x,
      y: this.y,
      z: this.z,
      headingRad: this.headingRad,
      lookYawOffset: this.lookYawOffset,
      behaviorState: this.behaviorState,
      behaviorLabel: getBehaviorStateLabel(this.behaviorState),
      poseMode,
      speedNormalized: this.speedNormalized,
      currentTargetId: this.currentTarget?.id ?? null,
      currentTargetLabel: this.currentTarget?.label ?? null,
      currentActionText: this.currentActionText,
      zoneLabel: this.zoneLabel,
      vitals: {
        curiosityPercent: Math.round(this.curiosityPercent),
        energyPercent: Math.round(this.energyPercent),
        attentionPercent: Math.round(this.attentionPercent),
      },
      isCrossingBridge: isOnBridgeCorridor(this.x, this.z, 0.85),
      socialActivity:
        this.elapsedSec <= this.socialActivityUntilSec
          ? this.socialActivity
          : 'none',
      robotFriendshipLevel: this.robotFriendshipLevel,
      isNight: this.nightMode,
    };
  }

  /**
   * Jogador chamou o Coco (toque nele ou botão "Chamar Coco").
   * Ele olha pra câmera e cumprimenta; se estava a caminho de um lugar,
   * pausa a caminhada e retoma depois. Descansando ou muito cansado,
   * ele pede um minutinho em vez de obedecer na hora.
   */
  public invitePlayerCall(cameraPoint: WorldPoint2D): {
    accepted: boolean;
    thought: string | null;
  } {
    if (this.elapsedSec - this.lastPlayerCallAtSec < 5) {
      return { accepted: false, thought: null };
    }
    this.lastPlayerCallAtSec = this.elapsedSec;

    if (this.behaviorState === 'resting' || this.energyPercent < 28) {
      this.lookAtWorldPoint = { ...cameraPoint };
      this.currentActionText = 'Descansando um pouquinho antes de continuar';
      return {
        accepted: false,
        thought: 'Oi... só um minutinho, tô recarregando as patinhas. 🍃',
      };
    }

    const wasWalking =
      this.behaviorState === 'exploring' ||
      this.behaviorState === 'approaching_interest';
    if (wasWalking && this.currentRoute.length > 0) {
      // Pausa pra cumprimentar e retoma o trajeto em seguida.
      this.resumingPreviousDestination = true;
    }
    this.behaviorState = 'observing';
    this.stateTimer = 0;
    this.stateDuration = 2.8;
    this.speedNormalized = 0;
    this.lookAtWorldPoint = { ...cameraPoint };
    this.attentionPercent = clamp(this.attentionPercent + 6, 25, 100);
    this.currentActionText = 'Veio cumprimentar quem chamou';
    const greetings = [
      'Oi! Você me chamou? Tava de olho no bosque. 🌿',
      'Oi oi! Cheguei. Quer me mostrar alguma coisa?',
      'Você chamou? Adoro quando aparece por aqui.',
    ];
    return {
      accepted: true,
      thought: greetings[Math.floor(this.rng() * greetings.length)],
    };
  }

  /**
   * Jogador tocou em algo do mundo (planta, riacho, lanterna).
   * Se o Coco estiver perto, ele olha pra lá e pode comentar.
   * Longe ou em spam de toques, ele segue a vida dele sem interromper.
   */
  public noticeWorldInteraction(
    point: WorldPoint2D,
    kind: 'plant' | 'river' | 'lantern',
  ): string | null {
    const dist = Math.hypot(point.x - this.x, point.z - this.z);
    if (dist > 9) return null;
    if (this.elapsedSec - this.lastWorldNoticeAtSec < 8) return null;
    this.lastWorldNoticeAtSec = this.elapsedSec;

    if (this.behaviorState === 'observing') {
      this.lookAtWorldPoint = { ...point };
      this.stateDuration = Math.max(this.stateDuration, this.stateTimer + 1.6);
    } else if (dist > 4.5) {
      return null; // andando longe: só percebe, não comenta nem desvia
    }

    const thoughts: Record<typeof kind, string[]> = {
      plant: [
        'As pétalas dançaram! O bosque responde quando a gente toca com carinho.',
        'Ouviu o farfalhar? Essa planta guarda segredos.',
      ],
      river: [
        'Ondinhas! O riacho gosta de brincar de círculos.',
        'Plim... cada gota conta uma história do bosque.',
      ],
      lantern: [
        'A lanterna da cabana mudou de humor. Fica aconchegante, né?',
        'Luzinha da cabana... é meu farol no bosque.',
      ],
    };
    const options = thoughts[kind];
    return options[Math.floor(this.rng() * options.length)];
  }


  /**
   * Jogador apontou um lugar do bosque ("olha aquilo ali!").
   * Convite, não ordem: ele aceita se estiver curioso e com energia,
   * valida se dá pra chegar e recusa com honestidade se não der.
   */
  public inviteInvestigatePoint(
    point: WorldPoint2D,
    label = 'cantinho do bosque',
  ): {
    accepted: boolean;
    thought: string | null;
    standPoint: WorldPoint2D | null;
  } {
    if (this.elapsedSec - this.lastInviteAtSec < 6) {
      return { accepted: false, thought: null, standPoint: null };
    }
    this.lastInviteAtSec = this.elapsedSec;

    if (this.behaviorState === 'resting' || this.energyPercent < 28) {
      this.lookAtWorldPoint = { ...point };
      return {
        accepted: false,
        thought: 'Quero ver sim... mas agora tô recarregando as patinhas. Me mostra daqui a pouco? 🍃',
        standPoint: null,
      };
    }
    if (this.curiosityPercent < 32) {
      this.lookAtWorldPoint = { ...point };
      return {
        accepted: false,
        thought: 'Hmm, agora tô concentrado em outra coisa. Daqui a pouco eu vou espiar.',
        standPoint: null,
      };
    }
    if (Math.hypot(point.x, point.z) > 22.5) {
      return {
        accepted: false,
        thought: 'Ali é longe demais pras minhas patinhas... não consigo chegar.',
        standPoint: null,
      };
    }

    // Ponto seguro de parada perto do lugar apontado (nunca dentro da
    // planta/pedra/água). Se o ponto seguro ficar longe demais do
    // apontado, é inalcançável de verdade.
    const towardCoco = Math.atan2(this.x - point.x, this.z - point.z);
    const preferred = {
      x: point.x + Math.sin(towardCoco) * 1.05,
      z: point.z + Math.cos(towardCoco) * 1.05,
    };
    const standPoint = this.navMap.findNearestWalkableSpot(preferred, point);
    const standDist = Math.hypot(standPoint.x - point.x, standPoint.z - point.z);
    const route = this.navMap.buildRoute({ x: this.x, z: this.z }, standPoint);
    if (standDist > 2.4 || route.length === 0) {
      this.lookAtWorldPoint = { ...point };
      return {
        accepted: false,
        thought: 'Ali eu não consigo chegar... o caminho fecha antes. Me mostra outro cantinho?',
        standPoint: null,
      };
    }

    this.inviteCounter += 1;
    const target: WorldInterestTarget = {
      id: `convite-jogador-${this.inviteCounter}`,
      label,
      zoneLabel:
        point.x > getRiverCenterX(point.z)
          ? 'Setor Leste • Lugar apontado por você'
          : 'Setor Oeste • Lugar apontado por você',
      category: 'player_invite',
      standPoint,
      lookAtPoint: { ...point },
      arrivalRadius: 0.55,
      observeActionText: `Investigando o lugar que você apontou: ${label}`,
      approachActionText: `Indo espiar o lugar que você apontou: ${label}`,
      thoughtHint: `Você me mostrou ${label}. Vou guardar esse cantinho na memória.`,
      weight: 1,
    };
    this.currentTarget = target;
    this.currentRoute = route;
    this.routeIndex = 0;
    this.behaviorState = 'approaching_interest';
    this.stateTimer = 0;
    this.resumingPreviousDestination = false;
    this.recoveryAttemptsForLeg = 0;
    this.lookAtWorldPoint = { ...point };
    this.currentActionText = target.approachActionText;
    this.curiosityPercent = clamp(this.curiosityPercent + 4, 25, 100);
    this.resetAntiStuckCounters();
    this.emitEvent('state_changed');
    return {
      accepted: true,
      thought: 'Opa, você viu alguma coisa ali? Já vou espiar! 👀',
      standPoint,
    };
  }

  /**
   * Gramofone do cantinho do jazz foi ligado/desligado.
   * Perto, ele para pra ouvir balançando; longe e curioso, pode vir;
   * longe sem vontade, só comenta. Desligar não interrompe nada.
   */
  public noticeJazzCorner(point: WorldPoint2D, playing: boolean): string | null {
    if (!playing) return null;
    if (this.elapsedSec - this.lastJazzNoticeAtSec < 10) return null;
    this.lastJazzNoticeAtSec = this.elapsedSec;

    const dist = Math.hypot(point.x - this.x, point.z - this.z);
    if (this.behaviorState === 'resting' || this.energyPercent < 28) {
      return dist <= 9
        ? 'Jazz baixinho... vou ouvir daqui, de olhinhos fechados. 🎷'
        : null;
    }

    const jazzTarget = this.navMap.interestTargets.find(
      (t) => t.id === 'cantinho-do-jazz',
    );
    if (dist <= 2.6) {
      this.behaviorState = 'observing';
      this.stateTimer = 0;
      this.stateDuration = 7 + this.rng() * 3;
      this.speedNormalized = 0;
      this.currentTarget = jazzTarget ?? this.currentTarget;
      this.currentRoute = [];
      this.lookAtWorldPoint = { ...point };
      this.currentActionText = 'Ouvindo jazz no cantinho da clareira';
      this.socialActivity = 'jazz';
      this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
      this.energyPercent = clamp(this.energyPercent + 3, 18, 100);
      this.attentionPercent = clamp(this.attentionPercent + 4, 25, 100);
      this.emitEvent('jazz_listened', 'Esse som combina com o bosque. 🎷');
      return 'Esse som combina com o bosque. 🎷';
    }
    if (dist <= 11 && this.curiosityPercent >= 45 && jazzTarget) {
      const route = this.navMap.buildRoute(
        { x: this.x, z: this.z },
        jazzTarget.standPoint,
      );
      if (route.length > 0) {
        this.currentTarget = jazzTarget;
        this.currentRoute = route;
        this.routeIndex = 0;
        this.behaviorState = 'approaching_interest';
        this.stateTimer = 0;
        this.currentActionText = jazzTarget.approachActionText;
        this.resetAntiStuckCounters();
        this.emitEvent('state_changed');
        return 'Tá tocando jazz na clareira? Tô indo ouvir de perto! 🎷';
      }
    }
    return dist <= 11 ? 'Ouvi um jazz lá da clareira... depois eu passo lá.' : null;
  }

  /**
   * Jogador tocou no Robô da Clareira: ele faz o repertório de gestos
   * e o Coco responde se estiver por perto. Amizade sobe devagarinho,
   * com cooldown pra não virar spam.
   */
  public noticeRobotInteraction(point: WorldPoint2D): string | null {
    if (this.elapsedSec - this.lastRobotInteractionAtSec < 7) return null;
    this.lastRobotInteractionAtSec = this.elapsedSec;

    const dist = Math.hypot(point.x - this.x, point.z - this.z);
    if (dist > 3.0) {
      // Longe: se estiver sociável/curioso, ele vai visitar o amigo.
      const robotTarget = this.navMap.interestTargets.find(
        (t) => t.id === 'robo-companheiro',
      );
      if (
        robotTarget &&
        this.behaviorState !== 'resting' &&
        this.energyPercent >= 32 &&
        this.curiosityPercent >= 40
      ) {
        const route = this.navMap.buildRoute(
          { x: this.x, z: this.z },
          robotTarget.standPoint,
        );
        if (route.length > 0) {
          this.currentTarget = robotTarget;
          this.currentRoute = route;
          this.routeIndex = 0;
          this.behaviorState = 'approaching_interest';
          this.stateTimer = 0;
          this.currentActionText = 'Indo visitar o Robô da Clareira';
          this.resetAntiStuckCounters();
          this.emitEvent('state_changed');
          return 'O robô chamou? Tô indo visitar meu amigo! 🤖';
        }
      }
      return null;
    }

    this.behaviorState = 'observing';
    this.stateTimer = 0;
    this.stateDuration = 4.5 + this.rng() * 1.5;
    this.speedNormalized = 0;
    this.currentRoute = [];
    this.lookAtWorldPoint = { ...point };
    this.currentActionText = 'Conversando em bipzinhos com o Robô da Clareira';
    this.socialActivity = 'robot';
    this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
    this.robotFriendshipLevel = Math.min(5, this.robotFriendshipLevel + 1);
    this.attentionPercent = clamp(this.attentionPercent + 5, 25, 100);
    const thoughts = [
      'Bip bip! Ele disse que o riacho tá cantando hoje. 🤖',
      'Ele acenou pra mim! A gente se entende sem palavras.',
      'Meu amigo de lata e musgo. Gosto dele.',
    ];
    const thought = thoughts[Math.floor(this.rng() * thoughts.length)];
    this.emitEvent('robot_friendship', thought);
    return thought;
  }

  /**
   * Noite de verdade (Fase 2B): o botão dia/noite avisa a autonomia.
   * À noite ele descansa mais fácil, observa por mais tempo e prefere
   * cantinhos aconchegantes (cabana/mesa). Não prende ele: de dia volta
   * ao ritmo normal na hora.
   */
  public setNightMode(night: boolean): void {
    this.nightMode = night;
  }

  public isNightMode(): boolean {
    return this.nightMode;
  }

  /**
   * Jogador tocou na mesa de desenho: convite pra ele ir desenhar.
   * Convite, não ordem — descansando ou muito cansado, ele pede um
   * minutinho; já desenhando, só avisa que tá no meio do desenho.
   */
  public inviteDrawAtTable(): { accepted: boolean; thought: string | null } {
    if (this.elapsedSec - this.lastDrawingInviteAtSec < 6) {
      return { accepted: false, thought: null };
    }
    this.lastDrawingInviteAtSec = this.elapsedSec;

    const tableTarget = this.navMap.interestTargets.find(
      (t) => t.id === 'mesa-de-desenho',
    );
    if (!tableTarget) return { accepted: false, thought: null };

    if (
      this.currentTarget?.id === 'mesa-de-desenho' &&
      this.behaviorState === 'observing'
    ) {
      return {
        accepted: true,
        thought: 'Tô desenhando! Espera só eu assinar com a patinha. 🎨',
      };
    }
    if (this.behaviorState === 'resting' || this.energyPercent < 28) {
      this.lookAtWorldPoint = { ...tableTarget.lookAtPoint };
      return {
        accepted: false,
        thought: 'Quero desenhar sim... mas agora tô recarregando as patinhas. Daqui a pouco eu desenho. 🍃',
      };
    }

    const dist = Math.hypot(
      tableTarget.standPoint.x - this.x,
      tableTarget.standPoint.z - this.z,
    );
    if (dist <= 1.1) {
      this.behaviorState = 'observing';
      this.stateTimer = 0;
      this.stateDuration = 9 + this.rng() * 2;
      this.speedNormalized = 0;
      this.currentTarget = tableTarget;
      this.currentRoute = [];
      this.lookAtWorldPoint = { ...tableTarget.lookAtPoint };
      this.currentActionText = tableTarget.observeActionText;
      this.socialActivity = 'drawing';
      this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
      this.emitEvent('drawing_at_table', tableTarget.thoughtHint);
      return { accepted: true, thought: 'Boa ideia! Vou desenhar aqui na mesa. 🎨' };
    }

    const route = this.navMap.buildRoute(
      { x: this.x, z: this.z },
      tableTarget.standPoint,
    );
    if (route.length === 0) {
      return {
        accepted: false,
        thought: 'Agora não consigo chegar na mesa... daqui a pouco eu tento.',
      };
    }
    this.currentTarget = tableTarget;
    this.currentRoute = route;
    this.routeIndex = 0;
    this.behaviorState = 'approaching_interest';
    this.stateTimer = 0;
    this.resumingPreviousDestination = false;
    this.recoveryAttemptsForLeg = 0;
    this.currentActionText = tableTarget.approachActionText;
    this.resetAntiStuckCounters();
    this.emitEvent('state_changed');
    return {
      accepted: true,
      thought: 'Desenhar? Adoro! Tô indo pra mesa. 🎨',
    };
  }

  public step(deltaSeconds: number): CocoAutonomySnapshot {
    const dt = clamp(deltaSeconds, 0, 0.08);
    if (dt <= 0) {
      return this.getSnapshot();
    }

    this.stateTimer += dt;
    this.elapsedSec += dt;
    if (this.avoidSignLockTimer > 0) {
      this.avoidSignLockTimer = Math.max(0, this.avoidSignLockTimer - dt);
    }

    // Atualizar se o Coco já desceu da rocha inicial
    if (this.isLeavingInitialRock && Math.hypot(this.x + 2.4, this.z - 2.1) > 1.35) {
      this.isLeavingInitialRock = false;
    }

    switch (this.behaviorState) {
      case 'observing':
        this.stepObserving(dt);
        break;
      case 'resting':
        this.stepResting(dt);
        break;
      case 'exploring':
      case 'approaching_interest':
        this.stepWalking(dt);
        break;
    }

    // Atualizar altura suave no terreno, rocha inicial ou ponte.
    // Subindo (rampa/degraus da ponte) responde mais rápido para o pé não
    // afundar na tábua; descendo mantém a suavização gentil.
    const targetGroundY = getWalkableSurfaceY(this.x, this.z);
    const yRate = targetGroundY > this.y ? 30 : 14;
    const yFactor = 1 - Math.exp(-yRate * dt);
    this.y += (targetGroundY - this.y) * yFactor;

    // Mente própria (ETAPA 1): evolução temporal passiva + espelhar vitais.
    // Não altera navegação; só mantém o estado mental coerente.
    if (this.mind) {
      this.mind.tick(dt);
      this.mind.syncFromEngineVitals({
        energyPercent: this.energyPercent,
        curiosityPercent: this.curiosityPercent,
        attentionPercent: this.attentionPercent,
      });
    }

    return this.getSnapshot();
  }

  private stepObserving(dt: number): void {
    this.speedNormalized = Math.max(0, this.speedNormalized - dt * 4);
    this.energyPercent = clamp(this.energyPercent + dt * 0.45, 18, 100);
    this.curiosityPercent = clamp(
      this.curiosityPercent + dt * (this.currentTarget ? 0.85 : 0.35),
      25,
      100,
    );
    this.attentionPercent = clamp(
      this.curiosityPercent * 0.7 + this.energyPercent * 0.3,
      25,
      100,
    );

    if (this.lookAtWorldPoint) {
      const targetHeading = Math.atan2(
        this.lookAtWorldPoint.x - this.x,
        this.lookAtWorldPoint.z - this.z,
      );
      this.headingRad = dampAngle(this.headingRad, targetHeading, 4.5, dt);
      this.lookYawOffset = Math.sin(this.stateTimer * 1.15) * 0.22;
    } else {
      this.lookYawOffset = Math.sin(this.stateTimer * 1.05) * 0.38;
    }

    if (this.stateTimer >= this.stateDuration) {
      this.chooseNextActivity();
    }
  }

  private stepResting(dt: number): void {
    this.speedNormalized = Math.max(0, this.speedNormalized - dt * 5);
    this.energyPercent = clamp(this.energyPercent + dt * 6.8, 18, 100);
    this.curiosityPercent = clamp(this.curiosityPercent + dt * 0.15, 25, 100);
    this.attentionPercent = clamp(
      this.curiosityPercent * 0.65 + this.energyPercent * 0.35,
      25,
      100,
    );
    this.lookYawOffset = Math.sin(this.stateTimer * 0.55) * 0.12;

    if (this.stateTimer >= this.stateDuration && this.energyPercent >= 62) {
      this.cyclesSinceRest = 0;
      this.pickNewDestination();
    }
  }

  private stepWalking(dt: number): void {
    const activeWaypoint = this.currentRoute[this.routeIndex];
    if (!activeWaypoint) {
      this.enterObservingState(false);
      return;
    }

    // Consumo suave de energia ao caminhar
    this.energyPercent = clamp(this.energyPercent - dt * 1.45, 16, 100);
    if (this.behaviorState === 'approaching_interest') {
      this.curiosityPercent = clamp(this.curiosityPercent + dt * 0.35, 25, 100);
    }
    this.attentionPercent = clamp(
      this.curiosityPercent * 0.68 + this.energyPercent * 0.32,
      25,
      100,
    );

    const dxToWp = activeWaypoint.x - this.x;
    const dzToWp = activeWaypoint.z - this.z;
    const distToWp = Math.hypot(dxToWp, dzToWp);

    const isFinalWaypoint = this.routeIndex === this.currentRoute.length - 1;
    const arrivalRadius = isFinalWaypoint
      ? this.currentTarget?.arrivalRadius ?? 0.62
      : 0.34;

    if (distToWp <= arrivalRadius) {
      if (!isFinalWaypoint) {
        this.routeIndex++;
        this.resetAntiStuckCounters();
        return;
      }

      // Chegou ao destino final!
      const arrivedAtInterest = this.currentTarget !== null;
      this.enterObservingState(arrivedAtInterest);
      return;
    }

    // Parada ocasional no meio de caminhadas longas para observar a floresta
    if (
      this.behaviorState === 'exploring' &&
      !isOnBridgeCorridor(this.x, this.z, 1.2) &&
      distToWp > 3.0
    ) {
      const liveGuidance = this.cognitiveBridge?.getAutonomyGuidance() ?? null;
      if (
        liveGuidance &&
        liveGuidance.preferredTargetId &&
        liveGuidance.priority >= 68 &&
        this.appliedMidWalkIntentionId !== liveGuidance.intentionId &&
        (this.blockedTargetUntil.get(liveGuidance.preferredTargetId) ?? -1) <= this.elapsedSec
      ) {
        this.appliedMidWalkIntentionId = liveGuidance.intentionId;
        this.pickNewDestination();
        return;
      }

      this.midWalkPauseTimer += dt;
      if (this.midWalkPauseTimer >= this.nextMidWalkPauseAt) {
        this.midWalkPauseTimer = 0;
        this.nextMidWalkPauseAt = 9.0 + this.rng() * 6.0;
        this.resumingPreviousDestination = true;
        this.enterObservingState(false, 2.3 + this.rng() * 1.5, true);
        return;
      }
    }

    // Direção desejada + desvio de obstáculos
    const goalDirX = dxToWp / distToWp;
    const goalDirZ = dzToWp / distToWp;

    const nearBridgeExitTarget =
      Math.hypot(
        activeWaypoint.x - this.navMap.bridgeWestApproach.x,
        activeWaypoint.z - this.navMap.bridgeWestApproach.z,
      ) < 0.4 ||
      Math.hypot(
        activeWaypoint.x - this.navMap.bridgeEastApproach.x,
        activeWaypoint.z - this.navMap.bridgeEastApproach.z,
      ) < 0.4;

    const isBridgeSegment =
      isOnBridgeCorridor(activeWaypoint.x, activeWaypoint.z, 0.92) ||
      (isOnBridgeCorridor(this.x, this.z, 0.92) &&
        (nearBridgeExitTarget ||
          getRiverBankSide(this.x, this.z) !==
            getRiverBankSide(activeWaypoint.x, activeWaypoint.z)));

    const steer = this.computeSteeringDirection(
      goalDirX,
      goalDirZ,
      isBridgeSegment,
    );

    const baseSpeed =
      this.behaviorState === 'approaching_interest' ? 1.82 : 1.62;
    const moveSpeed = isBridgeSegment ? 1.72 : baseSpeed;

    const nextX = this.x + steer.x * moveSpeed * dt;
    const nextZ = this.z + steer.z * moveSpeed * dt;

    const resolved = this.navMap.resolvePosition(
      { x: nextX, z: nextZ },
      COCO_BODY_RADIUS,
      this.isLeavingInitialRock,
      isBridgeSegment,
    );

    const movedDx = resolved.x - this.x;
    const movedDz = resolved.z - this.z;
    this.x = resolved.x;
    this.z = resolved.z;

    const actualStepSpeed = Math.hypot(movedDx, movedDz) / dt;
    this.speedNormalized = clamp(actualStepSpeed / moveSpeed, 0.15, 1);

    const desiredHeading = Math.atan2(steer.x, steer.z);
    const prevHeading = this.headingRad;
    this.headingRad = dampAngle(this.headingRad, desiredHeading, 8.5, dt);
    this.cumulativeTurnRad += normalizeAngle(this.headingRad - prevHeading);
    this.lookYawOffset = Math.sin(this.stateTimer * 1.9) * 0.08;

    // Verificação anti-círculos e anti-travamento
    this.waypointElapsed += dt;
    this.progressCheckTimer += dt;

    const circlingDetected =
      Math.abs(this.cumulativeTurnRad) > Math.PI * 2.5 &&
      this.waypointElapsed > 5.0;
    const timedOut = this.waypointElapsed > 18.5;

    let stuckDetected = false;
    if (this.progressCheckTimer >= 2.3) {
      const netDisp = Math.hypot(
        this.x - this.progressCheckOrigin.x,
        this.z - this.progressCheckOrigin.z,
      );
      if (netDisp < 0.44) {
        stuckDetected = true;
      }
      this.progressCheckTimer = 0;
      this.progressCheckOrigin = { x: this.x, z: this.z };
    }

    if (circlingDetected || stuckDetected || timedOut) {
      if (this.tryRecoverWithBackoffAndReplan(activeWaypoint)) {
        return;
      }
      // Evita repetir o ponto bloqueado e escolhe nova direção sem ficar girando
      const blockedTarget = this.currentTarget;
      if (blockedTarget) {
        this.blockedTargetUntil.set(blockedTarget.id, this.elapsedSec + 24);
      }
      this.recordRecentRandomPoint({ x: activeWaypoint.x, z: activeWaypoint.z });
      this.currentRoute = [];
      this.routeIndex = 0;
      this.currentTarget = null;
      this.resumingPreviousDestination = false;
      this.emitEvent('obstacle_rerouted');
      if (blockedTarget) {
        this.cognitiveBridge?.perceiveBlockedTarget?.(
          blockedTarget.id,
          blockedTarget.zoneLabel,
        );
      }
      this.enterObservingState(false, 1.5 + this.rng() * 0.9);
    }
  }

  private tryRecoverWithBackoffAndReplan(blockedWaypoint: WorldPoint2D): boolean {
    if (this.recoveryAttemptsForLeg >= 1) return false;
    if (
      typeof this.navMap.isWalkable !== 'function' ||
      typeof this.navMap.isInMainComponent !== 'function' ||
      typeof this.navMap.hasClearPath !== 'function'
    ) {
      return false;
    }
    if (isOnBridgeCorridor(this.x, this.z, 0.92)) {
      return false;
    }

    const finalDest =
      this.currentTarget?.standPoint ??
      this.currentRoute[this.currentRoute.length - 1] ??
      blockedWaypoint;
    const awayBaseAngle = this.headingRad + Math.PI;
    const angleOffsets = [
      0,
      0.52,
      -0.52,
      1.05,
      -1.05,
      1.57,
      -1.57,
      2.09,
      -2.09,
      2.62,
      -2.62,
      Math.PI,
    ];

    let escapeSpot: WorldPoint2D | null = null;
    let bestEscapeScore = -Infinity;

    for (const offset of angleOffsets) {
      const angle = awayBaseAngle + offset;
      const dirX = Math.sin(angle);
      const dirZ = Math.cos(angle);
      let px = this.x;
      let pz = this.z;

      for (let s = 0; s < 6; s++) {
        const res = this.navMap.resolvePosition(
          { x: px + dirX * 0.22, z: pz + dirZ * 0.22 },
          COCO_BODY_RADIUS,
          this.isLeavingInitialRock,
          false,
        );
        px = res.x;
        pz = res.z;
      }

      const movedDist = Math.hypot(px - this.x, pz - this.z);
      if (
        movedDist >= 0.45 &&
        this.navMap.isWalkable(px, pz, COCO_BODY_RADIUS) &&
        this.navMap.isInMainComponent(px, pz)
      ) {
        const score = movedDist - Math.hypot(px - finalDest.x, pz - finalDest.z) * 0.08;
        if (score > bestEscapeScore) {
          bestEscapeScore = score;
          escapeSpot = { x: px, z: pz };
        }
      }
    }

    if (!escapeSpot && typeof this.navMap.findNearestWalkableSpot === 'function') {
      const candidate = this.navMap.findNearestWalkableSpot(
        {
          x: this.x + Math.sin(awayBaseAngle) * 0.9,
          z: this.z + Math.cos(awayBaseAngle) * 0.9,
        },
        { x: this.x, z: this.z },
      );
      if (
        Math.hypot(candidate.x - this.x, candidate.z - this.z) > 0.35 &&
        this.navMap.isWalkable(candidate.x, candidate.z, COCO_BODY_RADIUS) &&
        this.navMap.isInMainComponent(candidate.x, candidate.z)
      ) {
        escapeSpot = candidate;
      }
    }

    if (!escapeSpot) return false;

    const replanned = this.navMap.buildRoute(escapeSpot, finalDest);
    if (replanned.length === 0) return false;

    this.recoveryAttemptsForLeg += 1;
    this.avoidSign = this.avoidSign === 1 ? -1 : 1;
    this.currentRoute = [escapeSpot, ...replanned];
    this.routeIndex = 0;
    this.resetAntiStuckCounters();
    return true;
  }

  private computeSteeringDirection(
    goalDirX: number,
    goalDirZ: number,
    isBridgeSegment: boolean,
  ): { x: number; z: number } {
    // Sobre o tabuleiro ou rampa de entrada da ponte, segue alinhado ao eixo da travessia
    if (
      isBridgeSegment &&
      (isOnBridgeCorridor(this.x, this.z, 0.92) ||
        isOnBridgeApproachApron(this.x, this.z))
    ) {
      return { x: goalDirX, z: goalDirZ };
    }

    let steerX = goalDirX;
    let steerZ = goalDirZ;

    // 1. Repulsão suave + tangencial para obstáculos circulares (ajustada para corredores A*)
    let strongestObsStrength = 0;
    let chosenTangentX = 0;
    let chosenTangentZ = 0;

    const obstacles = this.navMap.circleObstacles;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (this.isLeavingInitialRock && obs.id === 'rocha-coco-riacho') continue;

      const dx = this.x - obs.x;
      const dz = this.z - obs.z;
      const dist = Math.hypot(dx, dz);
      const safeDist = obs.radius + COCO_BODY_RADIUS + 0.26;

      if (dist < safeDist && dist > 0.001) {
        const proximity = (safeDist - dist) / safeDist;
        const nx = dx / dist;
        const nz = dz / dist;

        // Só reage fortemente se o obstáculo estiver à frente ou próximo da lateral
        const forwardDot = -(nx * goalDirX + nz * goalDirZ);
        if (forwardDot > -0.25) {
          steerX += nx * proximity * 0.95;
          steerZ += nz * proximity * 0.95;
        }

        if (forwardDot > 0.05 && proximity > strongestObsStrength) {
          strongestObsStrength = proximity;
          if (this.avoidSignLockTimer <= 0) {
            const tangentDot = -nz * goalDirX + nx * goalDirZ;
            this.avoidSign = tangentDot >= 0 ? 1 : -1;
            this.avoidSignLockTimer = 1.8;
          }
          chosenTangentX = -nz * this.avoidSign;
          chosenTangentZ = nx * this.avoidSign;
        }
      }
    }

    // 2. Repulsão suave da cabana (box collider)
    for (let i = 0; i < this.navMap.boxObstacles.length; i++) {
      const box = this.navMap.boxObstacles[i];
      const pad = COCO_BODY_RADIUS + 0.36;
      const closestX = clamp(this.x, box.minX, box.maxX);
      const closestZ = clamp(this.z, box.minZ, box.maxZ);
      const dx = this.x - closestX;
      const dz = this.z - closestZ;
      const dist = Math.hypot(dx, dz);

      if (dist < pad && dist > 0.001) {
        const proximity = (pad - dist) / pad;
        const nx = dx / dist;
        const nz = dz / dist;
        const forwardDot = -(nx * goalDirX + nz * goalDirZ);
        if (forwardDot > -0.25) {
          steerX += nx * proximity * 1.25;
          steerZ += nz * proximity * 1.25;
        }

        if (forwardDot > 0.05 && proximity > strongestObsStrength) {
          strongestObsStrength = proximity;
          if (this.avoidSignLockTimer <= 0) {
            const tangentDot = -nz * goalDirX + nx * goalDirZ;
            this.avoidSign = tangentDot >= 0 ? 1 : -1;
            this.avoidSignLockTimer = 1.8;
          }
          chosenTangentX = -nz * this.avoidSign;
          chosenTangentZ = nx * this.avoidSign;
        }
      }
    }

    if (strongestObsStrength > 0) {
      // Mantém lado de contorno consistente enquanto contorna o mesmo obstáculo
      if (strongestObsStrength > 0.15) {
        this.avoidSignLockTimer = Math.max(this.avoidSignLockTimer, 0.55);
      }
      const tangentWeight = 1.15 * strongestObsStrength + 0.25;
      steerX += chosenTangentX * tangentWeight;
      steerZ += chosenTangentZ * tangentWeight;
    }

    // 3. Evitar aproximação desnecessária da água fora da travessia pela ponte
    if (!isBridgeSegment && !isOnBridgeCorridor(this.x, this.z, 0.92)) {
      const riverCenter = getRiverCenterX(this.z);
      const hw = getRiverHalfWidth(this.z);
      const riverDist = Math.abs(this.x - riverCenter);
      const bankBuffer = hw + COCO_BODY_RADIUS + 0.44;
      if (riverDist < bankBuffer) {
        const pushStrength = ((bankBuffer - riverDist) / bankBuffer) * 1.5;
        const sideSign = this.x >= riverCenter ? 1 : -1;
        steerX += sideSign * pushStrength;
      }
    }

    const len = Math.hypot(steerX, steerZ);
    if (len > 0.0001) {
      return { x: steerX / len, z: steerZ / len };
    }
    return { x: goalDirX, z: goalDirZ };
  }

  private chooseNextActivity(): void {
    // Se interrompeu uma caminhada apenas para dar uma olhadinha, retoma o trajeto
    if (
      this.resumingPreviousDestination &&
      this.currentRoute.length > 0 &&
      this.routeIndex < this.currentRoute.length
    ) {
      this.resumingPreviousDestination = false;
      this.behaviorState = 'exploring';
      this.stateTimer = 0;
      this.currentActionText = 'Retomando caminhada pela trilha do bosque';
      this.lookAtWorldPoint = null;
      this.resetAntiStuckCounters();
      this.emitEvent('state_changed');
      return;
    }

    this.resumingPreviousDestination = false;

    // Alternar para descanso quando energia baixa ou após ciclos de exploração.
    // A mente pode PRIORIZAR descanso (restPriority ~1 sem mente; com mente, leve e limitado).
    const baseRestPriority = clamp(this.mind?.getAutonomyInfluence().restPriority ?? 1, 0.6, 1.4);
    const cognitiveGuidance = this.cognitiveBridge?.getAutonomyGuidance() ?? null;
    const restPriority =
      cognitiveGuidance?.preferRest && this.energyPercent <= 56
        ? Math.max(baseRestPriority, 1.2)
        : baseRestPriority;

    let shouldRest: boolean;
    if (cognitiveGuidance?.preferRest && this.energyPercent <= 56 && (this.cyclesSinceRest >= 1 || this.energyPercent <= 34)) {
      shouldRest = true;
    } else if (
      cognitiveGuidance &&
      !cognitiveGuidance.preferRest &&
      cognitiveGuidance.priority >= 68 &&
      this.energyPercent > 36 &&
      this.cyclesSinceRest < 4
    ) {
      shouldRest = false;
    } else {
      shouldRest =
        this.energyPercent <= 34 * restPriority ||
        (this.cyclesSinceRest >= 3 && this.energyPercent <= 60 * restPriority && this.rng() < 0.72) ||
        // À noite o soninho bate mais cedo.
        (this.nightMode && this.cyclesSinceRest >= 2 && this.energyPercent <= 68 && this.rng() < 0.65);
    }

    if (shouldRest) {
      this.enterRestingState();
      return;
    }

    if (
      cognitiveGuidance?.preferObserve &&
      this.lastObservedIntentionId !== cognitiveGuidance.intentionId
    ) {
      this.lastObservedIntentionId = cognitiveGuidance.intentionId;
      this.enterObservingState(false, 2.8 + this.rng() * 1.2);
      if (cognitiveGuidance.summary) {
        this.currentActionText = cognitiveGuidance.summary;
      }
      return;
    }

    this.pickNewDestination();
  }

  private enterRestingState(): void {
    this.behaviorState = 'resting';
    this.stateTimer = 0;
    this.stateDuration = 5.5 + this.rng() * 3.0;
    this.speedNormalized = 0;
    this.currentTarget = null;
    this.currentRoute = [];
    this.lookAtWorldPoint = null;
    this.lastArrivedTargetId = null;
    this.currentActionText = 'Descansando em um cantinho tranquilo da clareira';
    this.emitEvent('resting_started');
  }

  private enterObservingState(
    arrivedAtInterest: boolean,
    customDuration?: number,
    preserveRoute = false,
  ): void {
    this.behaviorState = 'observing';
    this.stateTimer = 0;
    this.speedNormalized = 0;
    this.stateDuration =
      customDuration ?? (arrivedAtInterest ? 4.2 + this.rng() * 2.3 : 3.0 + this.rng() * 2.0);
    if (this.nightMode) {
      // Noite de verdade: ele fica mais tempo quietinho em cada cantinho.
      this.stateDuration *= 1.45;
    }

    if (arrivedAtInterest && this.currentTarget) {
      this.lastArrivedTargetId = this.currentTarget.id;
      this.zoneLabel = this.currentTarget.zoneLabel;
      this.currentActionText = this.currentTarget.observeActionText;
      this.lookAtWorldPoint = this.currentTarget.lookAtPoint;
      this.curiosityPercent = clamp(this.curiosityPercent + 2.5, 25, 100);
      if (this.currentTarget.category === 'player_invite') {
        this.stateDuration = Math.max(this.stateDuration, 5.5);
        this.socialActivity = 'investigating_invite';
        this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
        this.emitEvent(
          'player_invite_investigated',
          `Cheguei! Você tinha razão, valeu espiar ${this.currentTarget.label}. Guardei na memória. 🌿`,
        );
      } else if (this.currentTarget.id === 'cantinho-do-jazz') {
        this.stateDuration = Math.max(this.stateDuration, 8);
        this.socialActivity = 'jazz';
        this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
        this.energyPercent = clamp(this.energyPercent + 3, 18, 100);
        this.emitEvent('jazz_listened', this.currentTarget.thoughtHint);
      } else if (this.currentTarget.id === 'mesa-de-desenho') {
        // Desenhar leva um tempinho: senta, risca, assina.
        this.stateDuration = Math.max(this.stateDuration, 9 + this.rng() * 2);
        this.socialActivity = 'drawing';
        this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
        this.energyPercent = clamp(this.energyPercent + 2, 18, 100);
        this.emitEvent('drawing_at_table', this.currentTarget.thoughtHint);
      } else if (this.currentTarget.id === 'robo-companheiro') {
        this.stateDuration = Math.max(this.stateDuration, 5.5);
        this.socialActivity = 'robot';
        this.socialActivityUntilSec = this.elapsedSec + this.stateDuration;
        this.robotFriendshipLevel = Math.min(5, this.robotFriendshipLevel + 1);
        this.emitEvent('robot_friendship', this.currentTarget.thoughtHint);
      } else {
        this.emitEvent('arrived_at_interest', this.currentTarget.thoughtHint);
      }
    } else {
      if (!preserveRoute) {
        this.currentTarget = null;
        this.currentRoute = [];
      }
      this.lookAtWorldPoint = null;
      this.currentActionText = 'Parando para observar os sons e luzes do bosque';
      this.emitEvent('state_changed');
    }
  }

  private pickNewDestination(): void {
    this.cyclesSinceRest++;
    this.resumingPreviousDestination = false;
    this.recoveryAttemptsForLeg = 0;
    this.lookAtWorldPoint = null;

    // ~55% chance de visitar um objeto/marco interessante; ~45% ponto aleatório válido.
    // Um Coco mais curioso/interessado (mente) pode aumentar levemente essa chance
    // (interestBias ~1 sem mente; limitado). Não altera rota/pathfinding.
    const interestBias = clamp(this.mind?.getAutonomyInfluence().interestBias ?? 1, 0.5, 1.5);
    const cognitiveGuidance = this.cognitiveBridge?.getAutonomyGuidance() ?? null;

    // 1. Execução orientada por intenção cognitiva (sem contornar navegação ou pathfinding)
    if (
      cognitiveGuidance &&
      (cognitiveGuidance.preferInterestVisit || Boolean(cognitiveGuidance.preferredTargetId)) &&
      cognitiveGuidance.preferredTargetId &&
      cognitiveGuidance.priority >= 45
    ) {
      const directedTarget = this.navMap.interestTargets.find(
        (t) => t.id === cognitiveGuidance.preferredTargetId,
      );
      const blockedUntil = directedTarget
        ? this.blockedTargetUntil.get(directedTarget.id) ?? -1
        : Infinity;
      const canRevisit =
        Boolean(cognitiveGuidance.allowRevisit) ||
        this.lastArrivedTargetId !== directedTarget?.id;

      if (
        directedTarget &&
        blockedUntil <= this.elapsedSec &&
        canRevisit &&
        Math.hypot(directedTarget.standPoint.x - this.x, directedTarget.standPoint.z - this.z) >
          Math.max(0.75, directedTarget.arrivalRadius)
      ) {
        const directedRoute = this.navMap.buildRoute(
          { x: this.x, z: this.z },
          directedTarget.standPoint,
        );
        if (directedRoute.length > 0) {
          this.appliedMidWalkIntentionId = cognitiveGuidance.intentionId;
          this.currentTarget = directedTarget;
          this.currentRoute = directedRoute;
          this.routeIndex = 0;
          this.behaviorState = 'approaching_interest';
          this.stateTimer = 0;
          this.currentActionText = cognitiveGuidance.summary || directedTarget.approachActionText;
          this.recentTargets.unshift(directedTarget.id);
          if (this.recentTargets.length > 3) {
            this.recentTargets.length = 3;
          }
          this.resetAntiStuckCounters();
          this.emitEvent('state_changed');
          return;
        }
        this.blockedTargetUntil.set(directedTarget.id, this.elapsedSec + 24);
        this.cognitiveBridge?.perceiveBlockedTarget?.(
          directedTarget.id,
          directedTarget.zoneLabel,
        );
      }
    }

    // 2. Exploração de área desconhecida guiada por intenção sem alvo fixo
    if (
      cognitiveGuidance &&
      cognitiveGuidance.preferExploreUnknown &&
      !cognitiveGuidance.preferredTargetId
    ) {
      const unknownSpot = this.navMap.sampleRandomWalkablePoint(
        { x: this.x, z: this.z },
        this.recentRandomPoints,
        this.rng,
      );
      this.recordRecentRandomPoint(unknownSpot);
      this.appliedMidWalkIntentionId = cognitiveGuidance.intentionId;
      this.currentTarget = null;
      this.lastArrivedTargetId = null;
      this.currentRoute = this.navMap.buildRoute({ x: this.x, z: this.z }, unknownSpot);
      this.routeIndex = 0;
      this.behaviorState = 'exploring';
      this.stateTimer = 0;
      this.zoneLabel =
        unknownSpot.x > getRiverCenterX(unknownSpot.z)
          ? 'Setor Leste • Floresta de Pinheiros'
          : 'Setor Oeste • Clareira da Cabana';
      this.currentActionText =
        cognitiveGuidance.summary || 'Explorando área desconhecida por curiosidade';
      this.resetAntiStuckCounters();
      this.emitEvent('state_changed');
      return;
    }

    const guidanceInterestBoost = cognitiveGuidance?.preferInterestVisit ? 0.12 : 0;
    const pickInterestChance = clamp(0.56 * interestBias + guidanceInterestBoost, 0.25, 0.9);
    const pickInterest =
      this.navMap.interestTargets.length > 0 && this.rng() < pickInterestChance;

    if (pickInterest) {
      const target = this.pickInterestTarget(cognitiveGuidance?.preferredTargetId ?? null);
      if (target) {
        this.currentTarget = target;
        this.currentRoute = this.navMap.buildRoute(
          { x: this.x, z: this.z },
          target.standPoint,
        );
        this.routeIndex = 0;
        this.behaviorState = 'approaching_interest';
        this.stateTimer = 0;
        this.currentActionText = target.approachActionText;
        this.resetAntiStuckCounters();
        this.emitEvent('state_changed');
        return;
      }
    }

    const randomGoal = this.navMap.sampleRandomWalkablePoint(
      { x: this.x, z: this.z },
      this.recentRandomPoints,
      this.rng,
    );
    this.recordRecentRandomPoint(randomGoal);
    this.currentTarget = null;
    this.lastArrivedTargetId = null;
    this.currentRoute = this.navMap.buildRoute(
      { x: this.x, z: this.z },
      randomGoal,
    );
    this.routeIndex = 0;
    this.behaviorState = 'exploring';
    this.stateTimer = 0;
    this.zoneLabel =
      randomGoal.x > getRiverCenterX(randomGoal.z)
        ? 'Setor Leste • Floresta de Pinheiros'
        : 'Setor Oeste • Clareira da Cabana';
    this.currentActionText = 'Explorando livremente as trilhas do bosque';
    this.resetAntiStuckCounters();
    this.emitEvent('state_changed');
  }

  private pickInterestTarget(preferredTargetId: string | null = null): WorldInterestTarget | null {
    const candidates = this.navMap.interestTargets.filter(
      (t) =>
        !this.recentTargets.includes(t.id) &&
        (this.blockedTargetUntil.get(t.id) ?? -1) <= this.elapsedSec &&
        Math.hypot(t.standPoint.x - this.x, t.standPoint.z - this.z) > 1.4,
    );

    const pool =
      candidates.length > 0
        ? candidates
        : this.navMap.interestTargets.filter(
            (t) =>
              (this.blockedTargetUntil.get(t.id) ?? -1) <= this.elapsedSec &&
              Math.hypot(t.standPoint.x - this.x, t.standPoint.z - this.z) > 1.2,
          );

    if (pool.length === 0) return null;

    let totalWeight = 0;
    const effectiveWeights = pool.map((item) => {
      let boost = preferredTargetId && item.id === preferredTargetId ? 2.4 : 1;
      // Amigo é amigo: quanto mais amizade com o robô, mais ele visita sozinho.
      if (item.id === 'robo-companheiro') {
        boost *= 1 + this.robotFriendshipLevel * 0.45;
      }
      if (item.id === 'cantinho-do-jazz') {
        boost *= 1.15;
      }
      if (item.id === 'mesa-de-desenho') {
        // Desenhar é descanso criativo: mais provável com energia média/baixa.
        boost *= this.energyPercent <= 62 ? 1.5 : 1.05;
      }
      if (this.nightMode && (item.id === 'cabana-troncos' || item.id === 'mesa-de-desenho')) {
        // À noite ele procura a lanterna da cabana e a mesa quietinha.
        boost *= 1.7;
      }
      const w = item.weight * boost;
      totalWeight += w;
      return w;
    });
    let roll = this.rng() * totalWeight;
    let chosen = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
      roll -= effectiveWeights[i];
      if (roll <= 0) {
        chosen = pool[i];
        break;
      }
    }

    this.recentTargets.unshift(chosen.id);
    if (this.recentTargets.length > 3) {
      this.recentTargets.length = 3;
    }

    return chosen;
  }

  private recordRecentRandomPoint(point: WorldPoint2D): void {
    this.recentRandomPoints.unshift(point);
    if (this.recentRandomPoints.length > 6) {
      this.recentRandomPoints.length = 6;
    }
  }

  private resetAntiStuckCounters(): void {
    this.progressCheckTimer = 0;
    this.progressCheckOrigin = { x: this.x, z: this.z };
    this.cumulativeTurnRad = 0;
    this.waypointElapsed = 0;
    this.midWalkPauseTimer = 0;
    this.avoidSignLockTimer = 0;
  }

  private emitEvent(
    type: CocoAutonomyEvent['type'],
    defaultThoughtQuote?: string,
  ): void {
    const event: CocoAutonomyEvent = {
      type,
      timestampMs: Date.now(),
      behaviorState: this.behaviorState,
      targetId: this.currentTarget?.id ?? null,
      targetLabel: this.currentTarget?.label ?? null,
      zoneLabel: this.zoneLabel,
      position: { x: this.x, y: this.y, z: this.z },
      vitals: {
        curiosityPercent: Math.round(this.curiosityPercent),
        energyPercent: Math.round(this.energyPercent),
        attentionPercent: Math.round(this.attentionPercent),
      },
      defaultThoughtQuote,
    };

    this.telemetryPersistence?.recordMilestone(event);
    const resolvedThought =
      this.cognitiveAdvisor?.resolveThoughtForEvent(event) ??
      defaultThoughtQuote ??
      null;
    this.onMilestoneEvent?.(event, resolvedThought);

    // Mente própria (ETAPA 1): transforma eventos da autonomia em experiências locais.
    // Não substitui a autonomia nem telemetria; não faz rede/IA.
    if (this.mind) {
      this.mind.ingestAutonomyEvent(event);
      this.mind.syncAutonomyVitals(event);
    }

    if (this.cognitiveBridge) {
      this.cognitiveBridge.perceiveAutonomyEvent(event);
    }
  }
}
