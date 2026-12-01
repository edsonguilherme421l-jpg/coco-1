export interface AssetAuditEntry {
  key: string;
  expectedPath: string;
  kind: 'image' | 'glb';
  existsInPublicAssets: boolean;
  fallbackStrategy: string;
}

/**
 * Inventário honesto de public/assets/ verificado no projeto.
 * Apenas modelos reais presentes em public/assets/models/ possuem existsInPublicAssets: true.
 */
export const PUBLIC_ASSETS_AUDIT: AssetAuditEntry[] = [
  {
    key: 'coco-avatar',
    expectedPath: '/assets/coco-avatar.png',
    kind: 'image',
    existsInPublicAssets: true,
    fallbackStrategy: 'Asset presente em public/assets/',
  },
  {
    key: 'bosque-vagalumes-ref',
    expectedPath: '/assets/bosque-vagalumes.png',
    kind: 'image',
    existsInPublicAssets: true,
    fallbackStrategy: 'Arte de referência presente em public/assets/',
  },
  {
    key: 'cabin-glb',
    expectedPath: '/assets/models/cabin.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Christmas Cabin) carregado em public/assets/models/',
  },
  {
    key: 'bridge-glb',
    expectedPath: '/assets/models/bridge.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Bridge) carregado em public/assets/models/',
  },
  {
    key: 'robot-glb',
    expectedPath: '/assets/models/robot.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real animado (Animated Robot) carregado em public/assets/models/',
  },
  {
    key: 'whiteboard-glb',
    expectedPath: '/assets/models/whiteboard.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Whiteboard) carregado em public/assets/models/',
  },
  {
    key: 'pine-glb',
    expectedPath: '/assets/models/pine.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Pine) carregado via InstancedMesh',
  },
  {
    key: 'pine-tall-glb',
    expectedPath: '/assets/models/pine-tall.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Pine variante alta) carregado via InstancedMesh',
  },
  {
    key: 'dead-tree-glb',
    expectedPath: '/assets/models/dead-tree.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Dead Tree) carregado via InstancedMesh',
  },
  {
    key: 'bush-glb',
    expectedPath: '/assets/models/bush.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Bush) carregado via InstancedMesh',
  },
  {
    key: 'bush-flowers-glb',
    expectedPath: '/assets/models/bush-flowers.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Bush with Flowers) carregado via InstancedMesh',
  },
  {
    key: 'fern-glb',
    expectedPath: '/assets/models/fern.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Fern) carregado via InstancedMesh',
  },
  {
    key: 'flower-group-glb',
    expectedPath: '/assets/models/flower-group.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Flower Group) carregado via InstancedMesh',
  },
  {
    key: 'grass-glb',
    expectedPath: '/assets/models/grass.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Grass) carregado via InstancedMesh',
  },
  {
    key: 'grass-wispy-glb',
    expectedPath: '/assets/models/grass-wispy.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Grass Wispy) carregado via InstancedMesh',
  },
  {
    key: 'clover-glb',
    expectedPath: '/assets/models/clover.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Clover) carregado via InstancedMesh',
  },
  {
    key: 'mushroom-glb',
    expectedPath: '/assets/models/mushroom.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Mushroom) carregado via InstancedMesh',
  },
  {
    key: 'pebble-round-glb',
    expectedPath: '/assets/models/pebble-round.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Pebble Round) carregado via InstancedMesh',
  },
  {
    key: 'pebble-square-glb',
    expectedPath: '/assets/models/pebble-square.glb',
    kind: 'glb',
    existsInPublicAssets: true,
    fallbackStrategy: 'Modelo GLB real (Pebble Square) carregado via InstancedMesh',
  },
  {
    key: 'coco-character-glb',
    expectedPath: '/assets/models/coco.glb',
    kind: 'glb',
    existsInPublicAssets: false,
    fallbackStrategy: 'Geometria 3D Cartoon Low Poly procedural (Coco na pedra musgosa)',
  },
];

export function getAvailableGlbCount(): number {
  return PUBLIC_ASSETS_AUDIT.filter(
    (entry) => entry.kind === 'glb' && entry.existsInPublicAssets,
  ).length;
}
