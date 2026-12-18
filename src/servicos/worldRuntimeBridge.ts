import type { World3DAdapterContract } from '../mundo/types';
import { WORLD_3D_ADAPTER_SPEC } from '../mundo/worldData';

export type SnapshotProvider = () => string | null;

let activeSnapshotProvider: SnapshotProvider | null = null;

export function registerWorldSnapshotProvider(
  provider: SnapshotProvider,
): () => void {
  activeSnapshotProvider = provider;
  return () => {
    if (activeSnapshotProvider === provider) {
      activeSnapshotProvider = null;
    }
  };
}

export function captureWorldSnapshot(): string | null {
  return activeSnapshotProvider ? activeSnapshotProvider() : null;
}

export interface WorldRuntimeBridge {
  adapter: World3DAdapterContract;
  requestSnapshot: () => string | null;
}

export function createWorldRuntimeBridge(): WorldRuntimeBridge {
  return {
    adapter: WORLD_3D_ADAPTER_SPEC,
    requestSnapshot: captureWorldSnapshot,
  };
}

// --- Interativos Fase 1: chamar o Coco a partir do HUD ---
export type CallCocoProvider = () => void;

let activeCallCocoProvider: CallCocoProvider | null = null;

export function registerCallCocoProvider(
  provider: CallCocoProvider,
): () => void {
  activeCallCocoProvider = provider;
  return () => {
    if (activeCallCocoProvider === provider) {
      activeCallCocoProvider = null;
    }
  };
}

export function callCocoFromHud(): boolean {
  if (!activeCallCocoProvider) return false;
  activeCallCocoProvider();
  return true;
}
