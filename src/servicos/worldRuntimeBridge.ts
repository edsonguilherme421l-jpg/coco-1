import type { World3DAdapterContract } from '../mundo/types';
import { WORLD_3D_ADAPTER_SPEC } from '../mundo/worldData';

export interface WorldRuntimeBridge {
  adapter: World3DAdapterContract;
  requestSnapshot: () => string | null;
}

/**
 * Ponte preparatória entre o estado da interface e o futuro Canvas Three.js / React Three Fiber.
 */
export function createWorldRuntimeBridge(): WorldRuntimeBridge {
  return {
    adapter: WORLD_3D_ADAPTER_SPEC,
    requestSnapshot: () => null,
  };
}
