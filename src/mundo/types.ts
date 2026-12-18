export type CircadianPhase = 'day' | 'dusk' | 'night';

export type CameraZoom = 100 | 130 | 160;

export type CameraMode = 'follow' | 'orbit' | 'overview';

export type CameraFilterPreset = 'natural' | 'warm-sunlight' | 'firefly-glow';

export interface WorldVector3 {
  x: number;
  y: number;
  z: number;
}

export interface ScreenProjection2D {
  /** Posição horizontal relativa (%) dentro do viewport na fase preparatória */
  topPercent: number;
  leftPercent: number;
}

export type PointOfInterestCategory =
  | 'shelter'
  | 'bridge'
  | 'water'
  | 'character'
  | 'fieldboard';

export interface PointOfInterest {
  id: string;
  label: string;
  description: string;
  category: PointOfInterestCategory;
  icon: string;
  worldPosition: WorldVector3;
  previewProjection: ScreenProjection2D;
}

export interface MicroclimateState {
  temperatureCelsius: number;
  humidityPercent: number;
  soundscapeTitle: string;
  soundscapeDetail: string;
  atmosphereLabel: string;
  atmosphereDetail: string;
  lightPercent: number;
  windKmh: number;
  weatherLabel: string;
}

export interface WorldBiomeState {
  id: string;
  name: string;
  sectorLabel: string;
  zoneLabel: string;
  seasonLabel: string;
  dayNumber: number;
  clockTime: string;
  coordinates: {
    x: number;
    y: number;
  };
  microclimate: MicroclimateState;
  pointsOfInterest: PointOfInterest[];
}

/**
 * Contrato preparatório para a Etapa 2 (Three.js + React Three Fiber).
 * Permite acoplar o Canvas 3D sem alterar o layout ou o HUD da aplicação.
 */
export interface World3DAdapterContract {
  engine: 'three-webgl' | 'pending-r3f-three';
  ready: boolean;
  supportsOrbitControls: boolean;
  supportsSnapshotCapture: boolean;
  mountTargetId: string;
}
