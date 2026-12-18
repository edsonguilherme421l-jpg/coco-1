import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import {
  WATER_LEVEL,
  WORLD_HALF_EXTENT,
  getClearingFactor,
  getPathFactor,
  getRiverCenterX,
  getRiverFactor,
  getRiverHalfWidth,
  getTerrainHeight,
} from '../terrain/terrainMath';

export interface TerrainAndRiverSystem {
  group: THREE.Group;
  /** Malha do riacho, alvo do toque que faz ondinhas. */
  riverMesh: THREE.Mesh;
  update: (elapsedTime: number) => void;
  dispose: () => void;
}

export function buildTerrainAndRiver(
  materials: LowPolyPaletteMaterials,
): TerrainAndRiverSystem {
  const group = new THREE.Group();
  group.name = 'TerrenoERio';

  const geometriesToDispose: THREE.BufferGeometry[] = [];

  // 1. Terreno Low Poly facetado com vertex colors (clareira, caminhos, margens e colinas)
  const size = WORLD_HALF_EXTENT * 2;
  const segments = 68;
  const terrainGeo = new THREE.PlaneGeometry(size, size, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const cGrassDeep = new THREE.Color('#4a773a');
  const cGrassClearing = new THREE.Color('#6fa148');
  const cPathDirt = new THREE.Color('#b68652');
  const cRiverBank = new THREE.Color('#8f7b58');
  const cRiverBed = new THREE.Color('#43635c');
  const tempColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);

    // Pequeno jitter determinístico em X/Z interno para facetas triangulares orgânicas
    const isBorder =
      Math.abs(x) > WORLD_HALF_EXTENT - 1.2 ||
      Math.abs(z) > WORLD_HALF_EXTENT - 1.2;
    const jx = isBorder ? 0 : Math.sin(x * 1.9 + z * 1.3) * 0.16;
    const jz = isBorder ? 0 : Math.cos(z * 1.7 - x * 1.1) * 0.16;
    const finalX = x + jx;
    const finalZ = z + jz;

    const y = getTerrainHeight(finalX, finalZ);
    posAttr.setXYZ(i, finalX, y, finalZ);

    const clearing = getClearingFactor(finalX, finalZ);
    const path = getPathFactor(finalX, finalZ);
    const river = getRiverFactor(finalX, finalZ);

    tempColor.copy(cGrassDeep).lerp(cGrassClearing, clearing * 0.85);
    if (path > 0.05 && river < 0.35) {
      tempColor.lerp(cPathDirt, path * 0.88);
    }
    if (river > 0.05) {
      tempColor.lerp(cRiverBank, THREE.MathUtils.clamp(river * 1.2, 0, 1));
      if (river > 0.55) {
        tempColor.lerp(cRiverBed, (river - 0.55) / 0.45);
      }
    }

    colors[i * 3] = tempColor.r;
    colors[i * 3 + 1] = tempColor.g;
    colors[i * 3 + 2] = tempColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  geometriesToDispose.push(terrainGeo);

  const terrainMesh = new THREE.Mesh(terrainGeo, materials.terrain);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  terrainMesh.name = 'TerrenoFloresta';
  group.add(terrainMesh);

  // 2. Superfície animada do Riacho Poligonal (fita segmentada acompanhando a curva do rio)
  const riverLengthSegs = 64;
  const riverWidthSegs = 6;
  const riverGeo = new THREE.BufferGeometry();
  const riverVerts: number[] = [];
  const riverIndices: number[] = [];
  const baseRiverHeights: number[] = [];

  for (let iz = 0; iz <= riverLengthSegs; iz++) {
    const z = THREE.MathUtils.lerp(
      -WORLD_HALF_EXTENT,
      WORLD_HALF_EXTENT,
      iz / riverLengthSegs,
    );
    const cx = getRiverCenterX(z);
    const hw = getRiverHalfWidth(z) + 1.05;

    for (let ix = 0; ix <= riverWidthSegs; ix++) {
      const u = ix / riverWidthSegs;
      const x = THREE.MathUtils.lerp(cx - hw, cx + hw, u);
      const waveBase = WATER_LEVEL + Math.sin(iz * 0.7 + ix * 1.3) * 0.025;
      riverVerts.push(x, waveBase, z);
      baseRiverHeights.push(waveBase);
    }
  }

  const stride = riverWidthSegs + 1;
  for (let iz = 0; iz < riverLengthSegs; iz++) {
    for (let ix = 0; ix < riverWidthSegs; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      riverIndices.push(a, c, b, b, c, d);
    }
  }

  riverGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(riverVerts, 3),
  );
  riverGeo.setIndex(riverIndices);
  riverGeo.computeVertexNormals();
  geometriesToDispose.push(riverGeo);

  const riverMesh = new THREE.Mesh(riverGeo, materials.water);
  riverMesh.receiveShadow = true;
  riverMesh.name = 'RiachoPoligonal';
  group.add(riverMesh);

  // 3. Pedras de travessia ancoradas no leito e rocha principal do Coco na margem do riacho
  const steppingStones: Array<{ x: number; z: number; scale: [number, number, number] }> = [
    { x: getRiverCenterX(3.8) - 0.55, z: 3.8, scale: [0.62, 0.58, 0.52] },
    { x: getRiverCenterX(4.4) + 0.45, z: 4.4, scale: [0.54, 0.54, 0.48] },
    { x: getRiverCenterX(-6.8) - 0.35, z: -6.8, scale: [0.68, 0.6, 0.56] },
  ];

  const stoneGeo = new THREE.DodecahedronGeometry(1, 0);
  geometriesToDispose.push(stoneGeo);

  steppingStones.forEach((item, index) => {
    const stone = new THREE.Mesh(stoneGeo, materials.stone);
    stone.position.set(item.x, WATER_LEVEL - 0.34, item.z);
    stone.scale.set(...item.scale);
    stone.rotation.set(0.15 * index, 0.9 * index, 0.08);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  });

  // Rocha musgosa onde o Coco observa os vagalumes
  const cocoRockGroup = new THREE.Group();
  const cocoRockX = -2.4;
  const cocoRockZ = 2.1;
  const cocoRockBaseY = getTerrainHeight(cocoRockX, cocoRockZ) - 0.14;
  cocoRockGroup.position.set(cocoRockX, cocoRockBaseY, cocoRockZ);

  const rockBase = new THREE.Mesh(stoneGeo, materials.stone);
  rockBase.scale.set(1.18, 0.58, 1.05);
  rockBase.position.y = 0.28;
  rockBase.rotation.y = 0.4;
  rockBase.castShadow = true;
  rockBase.receiveShadow = true;

  const rockMossTop = new THREE.Mesh(stoneGeo, materials.moss);
  rockMossTop.scale.set(0.95, 0.24, 0.86);
  rockMossTop.position.set(0.03, 0.52, -0.02);
  rockMossTop.rotation.y = 0.9;
  rockMossTop.castShadow = true;
  rockMossTop.receiveShadow = true;

  cocoRockGroup.add(rockBase, rockMossTop);
  cocoRockGroup.name = 'RochaDoCoco';
  group.add(cocoRockGroup);

  const riverPosAttr = riverGeo.attributes.position as THREE.BufferAttribute;

  return {
    group,
    riverMesh,
    update: (elapsedTime: number) => {
      for (let i = 0; i < riverPosAttr.count; i++) {
        const x = riverPosAttr.getX(i);
        const z = riverPosAttr.getZ(i);
        const wave =
          Math.sin(z * 1.4 - elapsedTime * 2.1 + x * 0.9) * 0.04 +
          Math.cos(x * 2.2 + elapsedTime * 1.5) * 0.018;
        riverPosAttr.setY(i, baseRiverHeights[i] + wave);
      }
      riverPosAttr.needsUpdate = true;
      riverGeo.computeVertexNormals();
    },
    dispose: () => {
      geometriesToDispose.forEach((geo) => geo.dispose());
    },
  };
}
