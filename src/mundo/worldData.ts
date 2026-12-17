import type { World3DAdapterContract, WorldBiomeState } from './types';

export const INITIAL_WORLD_BIOME: WorldBiomeState = {
  id: 'bosque-dos-vagalumes',
  name: 'Mundo Vivo 3D: Bosque dos Vagalumes',
  sectorLabel: 'Setor Leste • Margem dos Vagalumes',
  zoneLabel: 'Clareira dos Cogumelos Dourados',
  seasonLabel: 'Solstício Outonal',
  dayNumber: 14,
  clockTime: '09:42',
  coordinates: {
    x: 142.8,
    y: 89.2,
  },
  microclimate: {
    temperatureCelsius: 21.4,
    humidityPercent: 62,
    soundscapeTitle: 'Riacho Suave + Vagalumes',
    soundscapeDetail: 'Canto de Bem-te-vi ao longe',
    atmosphereLabel: 'Pacífica',
    atmosphereDetail: 'Acolhedora & Sem Ameaças',
    lightPercent: 84,
    windKmh: 4,
    weatherLabel: 'Ensolarado, Brisa Suave',
  },
  pointsOfInterest: [
    {
      id: 'poi-cabana',
      label: 'Cabana dos Troncos (Descanso)',
      description: 'Abrigo de madeira aquecido por lanterna na clareira oeste.',
      category: 'shelter',
      icon: 'cottage',
      worldPosition: { x: -6.5, y: 3.1, z: -4.8 },
      previewProjection: { topPercent: 26, leftPercent: 22 },
    },
    {
      id: 'poi-ponte',
      label: 'Ponte do Riacho Cristalino',
      description: 'Ponte de tábuas artesanais ligando as duas margens do riacho.',
      category: 'bridge',
      icon: 'straighten',
      worldPosition: { x: 0.7, y: 1.45, z: 0.4 },
      previewProjection: { topPercent: 55, leftPercent: 54 },
    },
    {
      id: 'poi-riacho',
      label: 'Riacho Poligonal • Água Fresca',
      description: 'Correnteza rasa com pedras musgosas e brilho dos vagalumes.',
      category: 'water',
      icon: 'water_drop',
      worldPosition: { x: 0.2, y: 0.3, z: 4.1 },
      previewProjection: { topPercent: 72, leftPercent: 44 },
    },
    {
      id: 'poi-quadro',
      label: 'Quadro de Descobertas',
      description:
        'Quadro de madeira do pequeno laboratório na floresta para estudos, hipóteses e descobertas do Coco.',
      category: 'fieldboard',
      icon: 'science',
      worldPosition: { x: -5.5, y: 1.55, z: -1.6 },
      previewProjection: { topPercent: 42, leftPercent: 25 },
    },
  ],
};

export const WORLD_3D_ADAPTER_SPEC: World3DAdapterContract = {
  engine: 'three-webgl',
  ready: true,
  supportsOrbitControls: true,
  supportsSnapshotCapture: true,
  mountTargetId: 'coco-world-3d-viewport',
};
