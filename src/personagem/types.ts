import type { CocoBehaviorState } from './autonomy/types';

export interface ExplorerVitals {
  curiosityPercent: number;
  energyPercent: number;
  attentionPercent: number;
}

export interface ExplorerProfile {
  id: string;
  name: string;
  subtitle: string;
  level: number;
  roleTitle: string;
  avatarUrl: string;
  behaviorState: CocoBehaviorState;
  behaviorLabel: string;
  currentAction: string;
  bioQuote: string;
  moodLabel: string;
  moodShortLabel: string;
  natureBondLabel: string;
  vitals: ExplorerVitals;
}

export type ItemRarity =
  | 'Comum'
  | 'Incomum'
  | 'Raro'
  | 'Tesouro do bosque'
  | 'Relíquia';

export interface InventoryItem {
  id: string;
  name: string;
  rarity: ItemRarity;
  quantityLabel: string;
  icon: string;
  tone: 'tertiary' | 'secondary' | 'primary';
  isNew?: boolean;
  description: string;
  discoveredAtPlaceId: string;
}

export interface ThoughtBubbleState {
  id: string;
  quote: string;
  updatedAgoLabel: string;
  curiosityGainOnEncourage: number;
}

/**
 * Contrato preparatório para o controlador 3D do Coco na Etapa 2.
 */
export interface CharacterRigContract {
  rigId: string;
  initialPosition: { x: number; y: number; z: number };
  initialAnimation: 'idle_observing' | 'walking' | 'resting' | 'collecting';
  followCameraAnchorOffset: { x: number; y: number; z: number };
}
