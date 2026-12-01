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
    key: 'coco-character-glb',
    expectedPath: '/assets/models/coco.glb',
    kind: 'glb',
    existsInPublicAssets: false,
    fallbackStrategy: 'Geometria 3D Cartoon Low Poly procedural (Coco na pedra musgosa)',
  },
  {
    key: 'trees-glb',
    expectedPath: '/assets/models/arvores.glb',
    kind: 'glb',
    existsInPublicAssets: false,
    fallbackStrategy: 'Pinheiros e árvores de copa arredondada via InstancedMesh',
  },
  {
    key: 'nature-props-glb',
    expectedPath: '/assets/models/natureza.glb',
    kind: 'glb',
    existsInPublicAssets: false,
    fallbackStrategy: 'Pedras, cogumelos, samambaias, flores e grama via InstancedMesh',
  },
];

export function getAvailableGlbCount(): number {
  return PUBLIC_ASSETS_AUDIT.filter(
    (entry) => entry.kind === 'glb' && entry.existsInPublicAssets,
  ).length;
}
