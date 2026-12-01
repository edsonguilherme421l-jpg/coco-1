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
