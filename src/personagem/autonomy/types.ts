export type CocoBehaviorState =
  | 'exploring'
  | 'approaching_interest'
  | 'observing'
  | 'resting';

export type CocoPoseMode = 'walk' | 'observe' | 'rest';

export interface WorldPoint2D {
  x: number;
  z: number;
}

export interface CircleObstacle {
  id: string;
  kind: 'tree' | 'bush' | 'rock' | 'prop';
  x: number;
  z: number;
  radius: number;
}

export interface BoxObstacle {
  id: string;
  kind: 'structure';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type InterestCategory =
  | 'shelter'
  | 'bridge'
  | 'companion'
  | 'fieldboard'
  | 'river'
  | 'flora'
  | 'music'
  | 'drawing'
  | 'player_invite';

export interface WorldInterestTarget {
  id: string;
  label: string;
  zoneLabel: string;
  category: InterestCategory;
  /** Ponto seguro e caminhável onde o Coco deve parar */
  standPoint: WorldPoint2D;
  /** Ponto de referência para o qual o Coco vira o olhar ao observar */
  lookAtPoint: WorldPoint2D;
  arrivalRadius: number;
  observeActionText: string;
  approachActionText: string;
  thoughtHint: string;
  weight: number;
}

export interface CocoVitalsSnapshot {
  curiosityPercent: number;
  energyPercent: number;
  attentionPercent: number;
}

export interface CocoAutonomySnapshot {
  x: number;
  y: number;
  z: number;
  headingRad: number;
  lookYawOffset: number;
  behaviorState: CocoBehaviorState;
  behaviorLabel: string;
  poseMode: CocoPoseMode;
  speedNormalized: number;
  currentTargetId: string | null;
  currentTargetLabel: string | null;
  currentActionText: string;
  zoneLabel: string;
  vitals: CocoVitalsSnapshot;
  isCrossingBridge: boolean;
  /** Atividade social/musical atual (Fase 2A), pra renderização e HUD. */
  socialActivity: 'none' | 'jazz' | 'robot' | 'investigating_invite' | 'drawing';
  /** Noite de verdade (Fase 2B): ele fica mais quieto e sonolento. */
  isNight: boolean;
  /** Nível de amizade com o Robô da Clareira (0..5). */
  robotFriendshipLevel: number;
}

export type CocoAutonomyEventType =
  | 'state_changed'
  | 'arrived_at_interest'
  | 'resting_started'
  | 'obstacle_rerouted'
  | 'player_invite_investigated'
  | 'robot_friendship'
  | 'jazz_listened'
  | 'drawing_at_table';

export interface CocoAutonomyEvent {
  type: CocoAutonomyEventType;
  timestampMs: number;
  behaviorState: CocoBehaviorState;
  targetId: string | null;
  targetLabel: string | null;
  zoneLabel: string;
  position: { x: number; y: number; z: number };
  vitals: CocoVitalsSnapshot;
  defaultThoughtQuote?: string;
}
