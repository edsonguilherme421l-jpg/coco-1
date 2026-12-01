import type {
  CharacterRigContract,
  ExplorerProfile,
  InventoryItem,
  ThoughtBubbleState,
} from './types';

export const INITIAL_COCO_PROFILE: ExplorerProfile = {
  id: 'coco-explorer-01',
  name: 'Coco',
  subtitle: 'Pequeno Explorador',
  level: 3,
  roleTitle: 'Nv. 3 Explorador Silvestre',
  avatarUrl: '/assets/coco-avatar.png',
  behaviorState: 'observing',
  behaviorLabel: 'Observando',
  currentAction: 'Observando os vagalumes nas pedras',
  bioQuote:
    'Fascinado pelas pedras úmidas do riacho e o brilho dos vagalumes poligonais.',
  moodLabel: '✨ Radiante & Atento',
  moodShortLabel: 'Radiante',
  natureBondLabel: '🌿 Amigo dos Bosques',
  vitals: {
    curiosityPercent: 92,
    energyPercent: 76,
    attentionPercent: 92,
  },
};

export const INITIAL_THOUGHT_BUBBLE: ThoughtBubbleState = {
  id: 'thought-vagalumes-pedra',
  quote:
    'As luzinhas douradas dançam na água... será que elas têm frio quando pousam na pedra molhada?',
  updatedAgoLabel: 'há 2 min',
  curiosityGainOnEncourage: 5,
};

export const INITIAL_INVENTORY_ITEMS: InventoryItem[] = [
  {
    id: 'item-castanha-sol',
    name: 'Castanha Sol',
    rarity: 'Raro',
    quantityLabel: 'x4',
    icon: 'grain',
    tone: 'tertiary',
    description:
      'Semente dourada aquecida pela copa das árvores perto da Cabana dos Troncos.',
    discoveredAtPlaceId: 'node-place-cabana',
  },
  {
    id: 'item-seiva-clara',
    name: 'Seiva Clara',
    rarity: 'Comum',
    quantityLabel: '120ml',
    icon: 'opacity',
    tone: 'secondary',
    description:
      'Resina translúcida de aroma doce coletada em troncos antigos do bosque.',
    discoveredAtPlaceId: 'node-place-bosque',
  },
  {
    id: 'item-cristal-rio',
    name: 'Cristal de Rio',
    rarity: 'Relíquia',
    quantityLabel: 'x1',
    icon: 'diamond',
    tone: 'primary',
    isNew: true,
    description:
      'Fragmento mineral polido pela correnteza do Riacho Poligonal que reflete a luz dos vagalumes.',
    discoveredAtPlaceId: 'node-place-riacho',
  },
];

export const MAX_INVENTORY_SLOTS = 8;

export const COCO_RIG_CONTRACT: CharacterRigContract = {
  rigId: 'coco-lowpoly-rig',
  initialPosition: { x: -2.4, y: 0.45, z: 2.1 },
  initialAnimation: 'idle_observing',
  followCameraAnchorOffset: { x: 6, y: 5.5, z: 6 },
};
