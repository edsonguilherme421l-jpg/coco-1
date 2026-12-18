import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import {
  extractInstancedParts,
  type LoadedGlbEntry,
  type NormalizeGlbOptions,
} from '../assets/assetLoader';
import {
  getClearingFactor,
  getPathFactor,
  getRiverCenterX,
  getRiverDistance,
  getRiverHalfWidth,
  getTerrainHeight,
} from '../terrain/terrainMath';

import type {
  CircleObstacle,
  WorldPoint2D,
} from '../../personagem/autonomy/types';

const BRIDGE_Z = 0.4;
const BRIDGE_X = getRiverCenterX(BRIDGE_Z);
const BRIDGE_COS = Math.cos(0.22);
const BRIDGE_SIN = Math.sin(0.22);

function isBlockingBridgeApproach(x: number, z: number, minCenterRadius: number): boolean {
  const dx = x - BRIDGE_X;
  const dz = z - BRIDGE_Z;
  if (Math.hypot(dx, dz) < minCenterRadius) return true;
  const lx = dx * BRIDGE_COS - dz * BRIDGE_SIN;
  const lz = dx * BRIDGE_SIN + dz * BRIDGE_COS;
  return Math.abs(lx) < 7.2 && Math.abs(lz) < 1.85;
}

export interface NatureLayoutData {
  obstacles: CircleObstacle[];
  flowerSpots: WorldPoint2D[];
  mushroomSpots: WorldPoint2D[];
}

export type InteractivePlantKind = 'bush' | 'flower-bush' | 'fern' | 'flower';

export interface PlantTapResult {
  kind: InteractivePlantKind;
  position: THREE.Vector3;
}

export interface NatureSystem {
  group: THREE.Group;
  /** Esferas invisíveis de toque generoso sobre arbustos/samambaias/flores. */
  plantHitMesh: THREE.InstancedMesh;
  getNavigationLayout: () => NatureLayoutData;
  applyNatureGlbs: (loadedGlbs: Map<string, LoadedGlbEntry>) => void;
  /** Balança a planta tocada; devolve onde ela está pra soltar pétalas. */
  pokePlant: (instanceId: number) => PlantTapResult | null;
  /** Posições das plantas interativas (captura/teste). */
  getPlantTapSpots: () => Array<{ kind: InteractivePlantKind; position: THREE.Vector3 }>;
  update: (elapsedTime: number, realDeltaSeconds?: number) => void;
  dispose: () => void;
}

interface PlacementSample {
  x: number;
  y: number;
  z: number;
  s: number;
  rot: number;
  phase?: number;
}

// Gerador pseudo-aleatório determinístico para layout consistente e reproduzível
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function isClearForVegetation(x: number, z: number): boolean {
  const riverDist = getRiverDistance(x, z);
  const riverHalfW = getRiverHalfWidth(z);
  if (riverDist < riverHalfW + 1.15) return false;

  // Evitar a cabana (-6.5, -4.8)
  if (Math.hypot(x + 6.5, z + 4.8) < 4.2) return false;

  // Evitar a ponte e suas cabeceiras/entradas oeste e leste
  if (isBlockingBridgeApproach(x, z, 3.6)) return false;

  // Evitar rocha do Coco (-2.4, 2.1)
  if (Math.hypot(x + 2.4, z - 2.1) < 1.8) return false;

  // Evitar robô e quadro na clareira
  if (Math.hypot(x + 3.8, z + 1.8) < 1.3) return false;
  if (Math.hypot(x + 5.5, z + 1.6) < 1.3) return false;

  // Evitar caminhos naturais
  if (getPathFactor(x, z) > 0.25) return false;

  return true;
}

function getGroundedY(
  x: number,
  z: number,
  footprintRadius: number,
  embedDepth: number,
): number {
  const centerY = getTerrainHeight(x, z);
  if (footprintRadius <= 0.01) return centerY - embedDepth;
  const minNeighbor = Math.min(
    centerY,
    getTerrainHeight(x + footprintRadius, z),
    getTerrainHeight(x - footprintRadius, z),
    getTerrainHeight(x, z + footprintRadius),
    getTerrainHeight(x, z - footprintRadius),
  );
  return minNeighbor - embedDepth;
}

function sampleRingPositions(
  rng: () => number,
  targetCount: number,
  maxAttempts: number,
  minRadius: number,
  maxRadius: number,
  minScale: number,
  maxScale: number,
  options?: {
    avoidClearing?: boolean;
    allowRiverEdge?: boolean;
    riverOffset?: number;
    withPhase?: boolean;
    footprintRadius?: number;
    embedDepth?: number;
  },
): PlacementSample[] {
  const results: PlacementSample[] = [];
  const riverOffset = options?.riverOffset ?? 1.05;
  const baseRadius = options?.footprintRadius ?? 0.25;
  const embedDepth = options?.embedDepth ?? 0.06;

  for (let i = 0; i < maxAttempts && results.length < targetCount; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = minRadius + rng() * (maxRadius - minRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (options?.allowRiverEdge) {
      const riverDist = getRiverDistance(x, z);
      const riverHalfW = getRiverHalfWidth(z);
      if (riverDist < riverHalfW + riverOffset) continue;
      if (Math.hypot(x + 6.5, z + 4.8) < 4.4) continue;
      if (isBlockingBridgeApproach(x, z, 4.5)) continue;
      if (Math.hypot(x + 2.4, z - 2.1) < 1.8) continue;
      if (getPathFactor(x, z) > 0.35) continue;
    } else if (!isClearForVegetation(x, z)) {
      continue;
    }

    if (options?.avoidClearing && getClearingFactor(x, z) > 0.55) continue;

    const scale = minScale + rng() * (maxScale - minScale);
    results.push({
      x,
      y: getGroundedY(x, z, baseRadius * scale, embedDepth),
      z,
      s: scale,
      rot: rng() * Math.PI * 2,
      phase: options?.withPhase ? rng() * Math.PI * 2 : undefined,
    });
  }
  return results;
}

export function buildNature(materials: LowPolyPaletteMaterials): NatureSystem {
  const group = new THREE.Group();
  group.name = 'VegetacaoERochas';

  const proceduralGroup = new THREE.Group();
  proceduralGroup.name = 'VegetacaoProceduralFallback';
  group.add(proceduralGroup);

  const glbNatureGroup = new THREE.Group();
  glbNatureGroup.name = 'VegetacaoGlbInstanced';
  group.add(glbNatureGroup);

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  const rng = createRng(20261201);
  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  // Amostras determinísticas com assentamento multiponto ao terreno
  const pinePositions = sampleRingPositions(rng, 32, 160, 8.2, 29.0, 0.78, 1.35, {
    avoidClearing: true,
    footprintRadius: 0.85,
    embedDepth: 0.22,
  });
  const tallPinePositions = sampleRingPositions(
    rng,
    20,
    120,
    11.0,
    30.0,
    0.85,
    1.28,
    { avoidClearing: true, footprintRadius: 0.95, embedDepth: 0.24 },
  );
  const deadTreePositions = sampleRingPositions(
    rng,
    7,
    80,
    14.5,
    27.0,
    0.78,
    1.12,
    { avoidClearing: true, footprintRadius: 0.9, embedDepth: 0.24 },
  );
  const oakPositions = sampleRingPositions(rng, 18, 100, 9.2, 26.0, 0.85, 1.35, {
    footprintRadius: 0.8,
    embedDepth: 0.2,
  });

  const bushPositions = sampleRingPositions(rng, 26, 95, 4.2, 20.5, 0.72, 1.32, {
    footprintRadius: 0.5,
    embedDepth: 0.12,
  });
  const flowerBushPositions = sampleRingPositions(
    rng,
    14,
    80,
    3.5,
    15.5,
    0.78,
    1.25,
    { footprintRadius: 0.5, embedDepth: 0.12 },
  );
  const fernPositions = sampleRingPositions(rng, 26, 100, 3.0, 17.5, 0.72, 1.3, {
    allowRiverEdge: true,
    riverOffset: 1.05,
    footprintRadius: 0.4,
    embedDepth: 0.1,
  });
  const mushData = sampleRingPositions(rng, 28, 90, 2.6, 12.5, 0.68, 1.32, {
    footprintRadius: 0.22,
    embedDepth: 0.06,
  });
  const flowerData = sampleRingPositions(rng, 34, 100, 2.5, 14.5, 0.75, 1.25, {
    footprintRadius: 0.22,
    embedDepth: 0.06,
  });
  const cloverData = sampleRingPositions(rng, 32, 95, 2.4, 13.5, 0.78, 1.3, {
    footprintRadius: 0.2,
    embedDepth: 0.05,
  });
  const grassData = sampleRingPositions(rng, 68, 160, 2.0, 17.0, 0.72, 1.3, {
    withPhase: true,
    footprintRadius: 0.22,
    embedDepth: 0.06,
  });
  const wispyGrassData = sampleRingPositions(
    rng,
    36,
    110,
    2.8,
    15.5,
    0.75,
    1.25,
    {
      allowRiverEdge: true,
      riverOffset: 1.0,
      withPhase: true,
      footprintRadius: 0.25,
      embedDepth: 0.06,
    },
  );
  const roundPebbleData = sampleRingPositions(
    rng,
    26,
    90,
    2.8,
    16.5,
    0.75,
    1.65,
    {
      allowRiverEdge: true,
      riverOffset: 0.75,
      footprintRadius: 0.28,
      embedDepth: 0.06,
    },
  );
  const squarePebbleData = sampleRingPositions(
    rng,
    20,
    80,
    3.2,
    17.5,
    0.75,
    1.55,
    {
      allowRiverEdge: true,
      riverOffset: 0.85,
      footprintRadius: 0.28,
      embedDepth: 0.06,
    },
  );

  // -------------------------------------------------------
  // FALLBACK PROCEDURAL IMEDIATO (removido por categoria conforme GLBs carregam)
  // -------------------------------------------------------
  const procTreesGroup = new THREE.Group();
  const procRocksGroup = new THREE.Group();
  const procBushesGroup = new THREE.Group();
  const procMushroomsGroup = new THREE.Group();
  const procFlowersGroup = new THREE.Group();
  const procGrassGroup = new THREE.Group();
  proceduralGroup.add(
    procTreesGroup,
    procRocksGroup,
    procBushesGroup,
    procMushroomsGroup,
    procFlowersGroup,
    procGrassGroup,
  );

  // Pinheiros procedurais
  const pineTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.26, 1.4, 6));
  pineTrunkGeo.translate(0, 0.7, 0);
  const pineCone1Geo = trackGeo(new THREE.ConeGeometry(1.35, 2.1, 7));
  pineCone1Geo.translate(0, 2.05, 0);
  const pineCone2Geo = trackGeo(new THREE.ConeGeometry(1.02, 1.85, 7));
  pineCone2Geo.translate(0, 3.15, 0);
  const pineCone3Geo = trackGeo(new THREE.ConeGeometry(0.68, 1.5, 7));
  pineCone3Geo.translate(0, 4.15, 0);

  const pineTrunks = new THREE.InstancedMesh(
    pineTrunkGeo,
    materials.woodDark,
    pinePositions.length,
  );
  const pineTier1 = new THREE.InstancedMesh(
    pineCone1Geo,
    materials.pineFoliage,
    pinePositions.length,
  );
  const pineTier2 = new THREE.InstancedMesh(
    pineCone2Geo,
    materials.pineFoliage,
    pinePositions.length,
  );
  const pineTier3 = new THREE.InstancedMesh(
    pineCone3Geo,
    materials.pineFoliage,
    pinePositions.length,
  );

  const pinePalette = ['#366732', '#42773c', '#2d5830', '#4f8245'];
  pinePositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y - 0.08, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();

    pineTrunks.setMatrixAt(idx, dummy.matrix);
    pineTier1.setMatrixAt(idx, dummy.matrix);
    pineTier2.setMatrixAt(idx, dummy.matrix);
    pineTier3.setMatrixAt(idx, dummy.matrix);

    tempColor.set(pinePalette[idx % pinePalette.length]);
    pineTier1.setColorAt(idx, tempColor);
    pineTier2.setColorAt(idx, tempColor.clone().offsetHSL(0, 0, 0.03));
    pineTier3.setColorAt(idx, tempColor.clone().offsetHSL(0, 0, 0.06));
  });

  [pineTrunks, pineTier1, pineTier2, pineTier3].forEach((mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    procTreesGroup.add(mesh);
  });

  // Carvalhos procedurais
  const oakTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.36, 2.2, 6));
  oakTrunkGeo.translate(0, 1.1, 0);
  const oakCrownMainGeo = trackGeo(new THREE.IcosahedronGeometry(1.35, 0));
  oakCrownMainGeo.translate(0, 2.85, 0);
  const oakCrownSubGeo = trackGeo(new THREE.IcosahedronGeometry(0.95, 0));
  oakCrownSubGeo.translate(0.75, 2.45, 0.35);

  const oakTrunks = new THREE.InstancedMesh(
    oakTrunkGeo,
    materials.woodWarm,
    oakPositions.length,
  );
  const oakCrownsMain = new THREE.InstancedMesh(
    oakCrownMainGeo,
    materials.oakFoliage,
    oakPositions.length,
  );
  const oakCrownsSub = new THREE.InstancedMesh(
    oakCrownSubGeo,
    materials.oakFoliage,
    oakPositions.length,
  );

  const oakPalette = ['#689742', '#7ba64a', '#55873e', '#86ae54'];
  oakPositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y - 0.08, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();

    oakTrunks.setMatrixAt(idx, dummy.matrix);
    oakCrownsMain.setMatrixAt(idx, dummy.matrix);
    oakCrownsSub.setMatrixAt(idx, dummy.matrix);

    tempColor.set(oakPalette[idx % oakPalette.length]);
    oakCrownsMain.setColorAt(idx, tempColor);
    oakCrownsSub.setColorAt(idx, tempColor.clone().offsetHSL(0.01, 0, 0.04));
  });

  [oakTrunks, oakCrownsMain, oakCrownsSub].forEach((mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    procTreesGroup.add(mesh);
  });

  // Pedras procedurais
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.45, 0));
  const rocks = new THREE.InstancedMesh(
    rockGeo,
    materials.stone,
    roundPebbleData.length,
  );
  roundPebbleData.forEach((r, idx) => {
    dummy.position.set(r.x, r.y + 0.06, r.z);
    dummy.rotation.set(0.2, r.rot, 0.15);
    dummy.scale.set(r.s * 0.9, r.s * 0.55, r.s * 0.85);
    dummy.updateMatrix();
    rocks.setMatrixAt(idx, dummy.matrix);
  });
  rocks.receiveShadow = true;
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  procRocksGroup.add(rocks);

  // Arbustos procedurais
  const bushGeo = trackGeo(new THREE.IcosahedronGeometry(0.58, 0));
  bushGeo.translate(0, 0.36, 0);
  const bushes = new THREE.InstancedMesh(
    bushGeo,
    materials.bushFoliage,
    bushPositions.length,
  );
  const bushPalette = ['#4b8042', '#5f964a', '#3d6d3b'];
  bushPositions.forEach((b, idx) => {
    dummy.position.set(b.x, b.y - 0.05, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(b.s * 1.15, b.s * 0.82, b.s);
    dummy.updateMatrix();
    bushes.setMatrixAt(idx, dummy.matrix);
    tempColor.set(bushPalette[idx % bushPalette.length]);
    bushes.setColorAt(idx, tempColor);
  });
  bushes.castShadow = true;
  bushes.receiveShadow = true;
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.computeBoundingSphere();
  procBushesGroup.add(bushes);

  // Cogumelos procedurais
  const mushStemGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.24, 6));
  mushStemGeo.translate(0, 0.12, 0);
  const mushCapGeo = trackGeo(new THREE.ConeGeometry(0.22, 0.18, 7));
  mushCapGeo.translate(0, 0.27, 0);

  const mushStems = new THREE.InstancedMesh(
    mushStemGeo,
    materials.mushroomStem,
    mushData.length,
  );
  const mushCaps = new THREE.InstancedMesh(
    mushCapGeo,
    materials.mushroomCap,
    mushData.length,
  );
  const mushroomColors = ['#e76f51', '#f4a261', '#c66b9b', '#e9c46a'];

  mushData.forEach((m, idx) => {
    dummy.position.set(m.x, m.y - 0.02, m.z);
    dummy.rotation.set(0, m.rot, 0);
    dummy.scale.setScalar(m.s);
    dummy.updateMatrix();
    mushStems.setMatrixAt(idx, dummy.matrix);
    mushCaps.setMatrixAt(idx, dummy.matrix);

    tempColor.set(mushroomColors[idx % mushroomColors.length]);
    mushCaps.setColorAt(idx, tempColor);
  });
  mushStems.instanceMatrix.needsUpdate = true;
  mushCaps.instanceMatrix.needsUpdate = true;
  if (mushCaps.instanceColor) mushCaps.instanceColor.needsUpdate = true;
  mushStems.computeBoundingSphere();
  mushCaps.computeBoundingSphere();
  procMushroomsGroup.add(mushStems, mushCaps);

  // Flores procedurais
  const flowerGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
  flowerGeo.translate(0, 0.14, 0);
  const flowers = new THREE.InstancedMesh(
    flowerGeo,
    materials.flowerPetal,
    flowerData.length,
  );
  const flowerColors = ['#ffd166', '#ef476f', '#fff3b0', '#f78c6b'];
  flowerData.forEach((f, idx) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, f.rot, 0);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix();
    flowers.setMatrixAt(idx, dummy.matrix);
    tempColor.set(flowerColors[idx % flowerColors.length]);
    flowers.setColorAt(idx, tempColor);
  });
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  flowers.computeBoundingSphere();
  procFlowersGroup.add(flowers);

  // Grama procedural animada
  const grassGeo = trackGeo(new THREE.ConeGeometry(0.08, 0.42, 4));
  grassGeo.translate(0, 0.2, 0);
  const procGrassMesh = new THREE.InstancedMesh(
    grassGeo,
    materials.grassBlade,
    grassData.length,
  );
  procGrassMesh.frustumCulled = false;
  const grassColors = ['#699c43', '#7cae4d', '#588a3c'];
  grassData.forEach((g, idx) => {
    dummy.position.set(g.x, g.y - 0.03, g.z);
    dummy.rotation.set(0, g.rot, 0);
    dummy.scale.setScalar(g.s);
    dummy.updateMatrix();
    procGrassMesh.setMatrixAt(idx, dummy.matrix);
    tempColor.set(grassColors[idx % grassColors.length]);
    procGrassMesh.setColorAt(idx, tempColor);
  });
  procGrassMesh.instanceMatrix.needsUpdate = true;
  if (procGrassMesh.instanceColor) procGrassMesh.instanceColor.needsUpdate = true;
  procGrassGroup.add(procGrassMesh);

  let useProceduralGrassAnim = true;
  const animatedGlbGrass: Array<{
    meshes: THREE.InstancedMesh[];
    samples: PlacementSample[];
  }> = [];

  // --- Interativos Fase 1: plantas que balançam ao toque ---
  interface InteractivePlantBatch {
    kind: InteractivePlantKind;
    meshes: THREE.InstancedMesh[];
    samples: PlacementSample[];
    baseMatrices: THREE.Matrix4[];
    ySink: number;
  }
  const interactivePlantBatches: InteractivePlantBatch[] = [];
  const activePokes: Array<{
    batch: InteractivePlantBatch;
    index: number;
    startedAt: number;
  }> = [];
  let pokeClock = 0;

  const registerInteractiveBatch = (
    kind: InteractivePlantKind,
    meshes: THREE.InstancedMesh[],
    samples: PlacementSample[],
    ySink: number,
  ): void => {
    if (meshes.length === 0 || samples.length === 0) return;
    const baseMatrices = samples.map((_, i) => {
      const m = new THREE.Matrix4();
      meshes[0].getMatrixAt(i, m);
      return m;
    });
    interactivePlantBatches.push({ kind, meshes, samples, baseMatrices, ySink });
  };

  const createGlbInstancedBatch = (
    loadedGlbs: Map<string, LoadedGlbEntry>,
    glbKey: string,
    normOptions: NormalizeGlbOptions,
    samples: PlacementSample[],
    castShadow: boolean,
    receiveShadow: boolean,
    ySink = 0.04,
    interactiveKind?: InteractivePlantKind,
  ): THREE.InstancedMesh[] => {
    const entry = loadedGlbs.get(glbKey);
    if (!entry || samples.length === 0) return [];

    const parts = extractInstancedParts(entry.scene, normOptions);
    const created: THREE.InstancedMesh[] = [];

    for (const part of parts) {
      trackGeo(part.geometry);
      const instMesh = new THREE.InstancedMesh(
        part.geometry,
        part.material,
        samples.length,
      );
      instMesh.castShadow = castShadow;
      instMesh.receiveShadow = receiveShadow;
      instMesh.frustumCulled = false;

      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        dummy.position.set(p.x, p.y - ySink, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        instMesh.setMatrixAt(i, dummy.matrix);
      }

      instMesh.instanceMatrix.needsUpdate = true;
      instMesh.computeBoundingSphere();
      glbNatureGroup.add(instMesh);
      created.push(instMesh);
    }

    if (interactiveKind) {
      registerInteractiveBatch(interactiveKind, created, samples, ySink);
    }
    return created;
  };

  // Arbusto procedural também balança enquanto o GLB não carrega.
  registerInteractiveBatch('bush', [bushes], bushPositions, 0.05);

  // Alvos de toque generosos (celular): uma esfera invisível por planta
  // interativa, mapeada de volta pro lote/instância certa ao tocar.
  const plantHitSpots: Array<{
    kind: InteractivePlantKind;
    samples: PlacementSample[];
    index: number;
    radius: number;
    height: number;
  }> = [];
  const addHitSpots = (
    kind: InteractivePlantKind,
    samples: PlacementSample[],
    radius: number,
    height: number,
  ) => {
    samples.forEach((_, index) => {
      plantHitSpots.push({ kind, samples, index, radius, height });
    });
  };
  addHitSpots('flower-bush', flowerBushPositions, 0.85, 0.75);
  addHitSpots('bush', bushPositions, 0.85, 0.7);
  addHitSpots('fern', fernPositions, 0.7, 0.45);
  addHitSpots('flower', flowerData, 0.55, 0.35);

  const plantHitGeo = trackGeo(new THREE.SphereGeometry(1, 8, 6));
  const plantHitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const plantHitMesh = new THREE.InstancedMesh(
    plantHitGeo,
    plantHitMat,
    plantHitSpots.length,
  );
  plantHitMesh.name = 'PlantaInterativa';
  plantHitMesh.frustumCulled = false;
  plantHitSpots.forEach((spot, i) => {
    const p = spot.samples[spot.index];
    dummy.position.set(p.x, p.y + spot.height * p.s, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(spot.radius * p.s);
    dummy.updateMatrix();
    plantHitMesh.setMatrixAt(i, dummy.matrix);
  });
  plantHitMesh.instanceMatrix.needsUpdate = true;
  plantHitMesh.computeBoundingSphere();
  group.add(plantHitMesh);

  const cachedLayout: NatureLayoutData = (() => {
    const obstacles: CircleObstacle[] = [];

    pinePositions.forEach((p, idx) => {
      obstacles.push({
        id: `pine-${idx}`,
        kind: 'tree',
        x: p.x,
        z: p.z,
        radius: 0.55 * p.s + 0.15,
      });
    });
    tallPinePositions.forEach((p, idx) => {
      obstacles.push({
        id: `tall-pine-${idx}`,
        kind: 'tree',
        x: p.x,
        z: p.z,
        radius: 0.62 * p.s + 0.15,
      });
    });
    deadTreePositions.forEach((p, idx) => {
      obstacles.push({
        id: `dead-tree-${idx}`,
        kind: 'tree',
        x: p.x,
        z: p.z,
        radius: 0.58 * p.s + 0.15,
      });
    });
    oakPositions.forEach((p, idx) => {
      obstacles.push({
        id: `oak-${idx}`,
        kind: 'tree',
        x: p.x,
        z: p.z,
        radius: 0.6 * p.s + 0.15,
      });
    });
    bushPositions.forEach((p, idx) => {
      obstacles.push({
        id: `bush-${idx}`,
        kind: 'bush',
        x: p.x,
        z: p.z,
        radius: 0.52 * p.s,
      });
    });
    flowerBushPositions.forEach((p, idx) => {
      obstacles.push({
        id: `flower-bush-${idx}`,
        kind: 'bush',
        x: p.x,
        z: p.z,
        radius: 0.54 * p.s,
      });
    });
    roundPebbleData.forEach((p, idx) => {
      obstacles.push({
        id: `pebble-round-${idx}`,
        kind: 'rock',
        x: p.x,
        z: p.z,
        radius: 0.36 * p.s,
      });
    });
    squarePebbleData.forEach((p, idx) => {
      obstacles.push({
        id: `pebble-square-${idx}`,
        kind: 'rock',
        x: p.x,
        z: p.z,
        radius: 0.34 * p.s,
      });
    });

    const flowerSpots: WorldPoint2D[] = flowerBushPositions
      .slice(0, 4)
      .map((p) => ({ x: p.x, z: p.z }));
    const mushroomSpots: WorldPoint2D[] = mushData
      .slice(0, 4)
      .map((p) => ({ x: p.x, z: p.z }));

    return { obstacles, flowerSpots, mushroomSpots };
  })();

  return {
    group,
    plantHitMesh,
    getNavigationLayout: () => cachedLayout,
    getPlantTapSpots: () =>
      plantHitSpots.map((spot) => {
        const sample = spot.samples[spot.index];
        return {
          kind: spot.kind,
          position: new THREE.Vector3(
            sample.x,
            sample.y + spot.height * sample.s,
            sample.z,
          ),
        };
      }),
    pokePlant: (instanceId: number) => {
      const spot = plantHitSpots[instanceId];
      if (!spot) return null;
      const sample = spot.samples[spot.index];
      // Lote GLB quando carregado; senão o procedural registrado.
      const batch =
        [...interactivePlantBatches]
          .reverse()
          .find((b) => b.kind === spot.kind && b.samples === spot.samples) ??
        interactivePlantBatches.find((b) => b.kind === spot.kind);
      if (batch) {
        const existing = activePokes.findIndex(
          (poke) => poke.batch === batch && poke.index === spot.index,
        );
        if (existing >= 0) activePokes.splice(existing, 1);
        activePokes.push({ batch, index: spot.index, startedAt: pokeClock });
      }
      return {
        kind: spot.kind,
        position: new THREE.Vector3(
          sample.x,
          sample.y + spot.height * sample.s + 0.25,
          sample.z,
        ),
      };
    },
    applyNatureGlbs: (loadedGlbs: Map<string, LoadedGlbEntry>) => {
      // Árvores reais (já com altura assentada pelo perímetro em p.y)
      const pines = createGlbInstancedBatch(
        loadedGlbs,
        'pine-glb',
        { targetSpan: 5.4, matchAxis: 'height' },
        pinePositions,
        true,
        true,
        0,
      );
      const tallPines = createGlbInstancedBatch(
        loadedGlbs,
        'pine-tall-glb',
        { targetSpan: 6.8, matchAxis: 'height' },
        tallPinePositions,
        true,
        true,
        0,
      );
      createGlbInstancedBatch(
        loadedGlbs,
        'dead-tree-glb',
        { targetSpan: 5.8, matchAxis: 'height' },
        deadTreePositions,
        true,
        true,
        0,
      );
      if (pines.length > 0 || tallPines.length > 0) {
        proceduralGroup.remove(procTreesGroup);
      }

      // Arbustos e arbustos floridos
      const glbBushes = createGlbInstancedBatch(
        loadedGlbs,
        'bush-glb',
        { targetSpan: 1.15, matchAxis: 'height' },
        bushPositions,
        true,
        true,
        0,
        'bush',
      );
      const glbFlowerBushes = createGlbInstancedBatch(
        loadedGlbs,
        'bush-flowers-glb',
        { targetSpan: 1.2, matchAxis: 'height' },
        flowerBushPositions,
        true,
        true,
        0,
        'flower-bush',
      );
      if (glbBushes.length > 0 || glbFlowerBushes.length > 0) {
        proceduralGroup.remove(procBushesGroup);
      }

      // Samambaias
      createGlbInstancedBatch(
        loadedGlbs,
        'fern-glb',
        { targetSpan: 0.62, matchAxis: 'height' },
        fernPositions,
        false,
        true,
        0,
        'fern',
      );

      // Flores e trevos
      const glbFlowers = createGlbInstancedBatch(
        loadedGlbs,
        'flower-group-glb',
        { targetSpan: 0.44, matchAxis: 'height' },
        flowerData,
        false,
        true,
        0,
        'flower',
      );
      if (glbFlowers.length > 0) {
        proceduralGroup.remove(procFlowersGroup);
      }

      createGlbInstancedBatch(
        loadedGlbs,
        'clover-glb',
        { targetSpan: 0.28, matchAxis: 'height' },
        cloverData,
        false,
        true,
        0,
      );

      // Cogumelos
      const glbMushrooms = createGlbInstancedBatch(
        loadedGlbs,
        'mushroom-glb',
        { targetSpan: 0.34, matchAxis: 'height' },
        mushData,
        false,
        true,
        0,
      );
      if (glbMushrooms.length > 0) {
        proceduralGroup.remove(procMushroomsGroup);
      }

      // Pedrinhas redondas e quadradas
      const glbRoundPebbles = createGlbInstancedBatch(
        loadedGlbs,
        'pebble-round-glb',
        { targetSpan: 0.65, matchAxis: 'longest-xz' },
        roundPebbleData,
        false,
        true,
        0,
      );
      const glbSquarePebbles = createGlbInstancedBatch(
        loadedGlbs,
        'pebble-square-glb',
        { targetSpan: 0.58, matchAxis: 'longest-xz' },
        squarePebbleData,
        false,
        true,
        0,
      );
      if (glbRoundPebbles.length > 0 || glbSquarePebbles.length > 0) {
        proceduralGroup.remove(procRocksGroup);
      }

      // Grama comum e grama alta com balanço suave ao vento
      const glbGrass = createGlbInstancedBatch(
        loadedGlbs,
        'grass-glb',
        { targetSpan: 0.48, matchAxis: 'height' },
        grassData,
        false,
        true,
        0,
      );
      const glbWispyGrass = createGlbInstancedBatch(
        loadedGlbs,
        'grass-wispy-glb',
        { targetSpan: 0.58, matchAxis: 'height' },
        wispyGrassData,
        false,
        true,
        0,
      );
      if (glbGrass.length > 0) {
        animatedGlbGrass.push({ meshes: glbGrass, samples: grassData });
      }
      if (glbWispyGrass.length > 0) {
        animatedGlbGrass.push({
          meshes: glbWispyGrass,
          samples: wispyGrassData,
        });
      }
      if (glbGrass.length > 0 || glbWispyGrass.length > 0) {
        proceduralGroup.remove(procGrassGroup);
        useProceduralGrassAnim = false;
      }
    },
    update: (elapsedTime: number, realDeltaSeconds = 0) => {
      // Balanço das plantas tocadas (relógio real: funciona até pausado).
      pokeClock += Math.min(Math.max(realDeltaSeconds, 0), 0.08);
      if (activePokes.length > 0) {
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scl = new THREE.Vector3();
        const swayQuat = new THREE.Quaternion();
        const swayEuler = new THREE.Euler();
        for (let i = activePokes.length - 1; i >= 0; i--) {
          const poke = activePokes[i];
          const t = (pokeClock - poke.startedAt) / 1.15;
          const base = poke.batch.baseMatrices[poke.index];
          if (!base || t >= 1) {
            if (base) {
              for (const mesh of poke.batch.meshes) {
                mesh.setMatrixAt(poke.index, base);
                mesh.instanceMatrix.needsUpdate = true;
              }
            }
            activePokes.splice(i, 1);
            continue;
          }
          base.decompose(pos, quat, scl);
          const decay = 1 - t;
          const angle = Math.sin(t * Math.PI * 5) * decay * 0.16;
          swayEuler.set(angle, 0, angle * 0.7);
          swayQuat.setFromEuler(swayEuler);
          quat.multiply(swayQuat);
          const pulse = 1 + Math.sin(t * Math.PI) * 0.05;
          dummy.position.copy(pos);
          dummy.quaternion.copy(quat);
          dummy.scale.copy(scl).multiplyScalar(pulse);
          dummy.updateMatrix();
          for (const mesh of poke.batch.meshes) {
            mesh.setMatrixAt(poke.index, dummy.matrix);
            mesh.instanceMatrix.needsUpdate = true;
          }
        }
      }

      if (useProceduralGrassAnim) {
        for (let i = 0; i < grassData.length; i++) {
          const g = grassData[i];
          const sway = Math.sin(elapsedTime * 1.9 + (g.phase ?? 0)) * 0.14;
          dummy.position.set(g.x, g.y, g.z);
          dummy.rotation.set(sway, g.rot, sway * 0.6);
          dummy.scale.setScalar(g.s);
          dummy.updateMatrix();
          procGrassMesh.setMatrixAt(i, dummy.matrix);
        }
        procGrassMesh.instanceMatrix.needsUpdate = true;
        return;
      }

      for (let b = 0; b < animatedGlbGrass.length; b++) {
        const batch = animatedGlbGrass[b];
        const samples = batch.samples;
        const meshes = batch.meshes;
        for (let i = 0; i < samples.length; i++) {
          const g = samples[i];
          const sway = Math.sin(elapsedTime * 1.7 + (g.phase ?? 0)) * 0.085;
          dummy.position.set(g.x, g.y, g.z);
          dummy.rotation.set(sway, g.rot, sway * 0.55);
          dummy.scale.setScalar(g.s);
          dummy.updateMatrix();
          for (let m = 0; m < meshes.length; m++) {
            meshes[m].setMatrixAt(i, dummy.matrix);
          }
        }
        for (let m = 0; m < meshes.length; m++) {
          meshes[m].instanceMatrix.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      plantHitMat.dispose();
      geometriesToDispose.forEach((geo) => geo.dispose());
    },
  };
}
