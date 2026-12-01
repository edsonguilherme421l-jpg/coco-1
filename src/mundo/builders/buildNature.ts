import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import {
  getClearingFactor,
  getPathFactor,
  getRiverDistance,
  getRiverHalfWidth,
  getTerrainHeight,
} from '../terrain/terrainMath';

export interface NatureSystem {
  group: THREE.Group;
  update: (elapsedTime: number) => void;
  dispose: () => void;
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

  // Evitar a ponte (0.6, 0.4)
  if (Math.hypot(x - 0.6, z - 0.4) < 3.4) return false;

  // Evitar rocha do Coco (-2.4, 2.1)
  if (Math.hypot(x + 2.4, z - 2.1) < 1.8) return false;

  // Evitar caminhos naturais
  if (getPathFactor(x, z) > 0.25) return false;

  return true;
}

export function buildNature(materials: LowPolyPaletteMaterials): NatureSystem {
  const group = new THREE.Group();
  group.name = 'VegetacaoERochas';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  const rng = createRng(20261201);
  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  // -------------------------------------------------------
  // 1. PINHEIROS LOW POLY (InstancedMesh por camada)
  // -------------------------------------------------------
  const pinePositions: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 160 && pinePositions.length < 44; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 8.5 + rng() * 21.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearForVegetation(x, z)) continue;
    // Manter centro da clareira aberto
    if (getClearingFactor(x, z) > 0.55) continue;

    pinePositions.push({
      x,
      y: getTerrainHeight(x, z),
      z,
      s: 0.78 + rng() * 0.65,
      rot: rng() * Math.PI * 2,
    });
  }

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

    const hex = pinePalette[idx % pinePalette.length];
    tempColor.set(hex);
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
    group.add(mesh);
  });

  // -------------------------------------------------------
  // 2. ÁRVORES DE COPA ARREDONDADA (Carvalho / Faia Low Poly)
  // -------------------------------------------------------
  const oakPositions: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 120 && oakPositions.length < 22; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 9.2 + rng() * 18.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearForVegetation(x, z)) continue;

    oakPositions.push({
      x,
      y: getTerrainHeight(x, z),
      z,
      s: 0.85 + rng() * 0.52,
      rot: rng() * Math.PI * 2,
    });
  }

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
    group.add(mesh);
  });

  // -------------------------------------------------------
  // 3. PEDRAS, ARBUSTOS, COGUMELOS, FLORES E GRAMA (InstancedMesh)
  // -------------------------------------------------------
  // Pedras naturais
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.55, 0));
  const rockCount = 26;
  const rocks = new THREE.InstancedMesh(rockGeo, materials.stone, rockCount);
  for (let i = 0; i < rockCount; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 3.5 + rng() * 17.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = getTerrainHeight(x, z);
    dummy.position.set(x, y + 0.1, z);
    dummy.rotation.set(rng() * 1.2, rng() * Math.PI, rng() * 0.8);
    dummy.scale.set(
      0.55 + rng() * 1.1,
      0.42 + rng() * 0.55,
      0.55 + rng() * 1.0,
    );
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  group.add(rocks);

  // Arbustos Low Poly
  const bushGeo = trackGeo(new THREE.IcosahedronGeometry(0.58, 0));
  bushGeo.translate(0, 0.36, 0);
  const bushPositions: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 90 && bushPositions.length < 34; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 4.2 + rng() * 16;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearForVegetation(x, z)) continue;
    bushPositions.push({
      x,
      y: getTerrainHeight(x, z),
      z,
      s: 0.65 + rng() * 0.7,
      rot: rng() * Math.PI * 2,
    });
  }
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
  group.add(bushes);

  // Cogumelos coloridos (Clareira dos Cogumelos Dourados)
  const mushData: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 70 && mushData.length < 28; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 2.6 + rng() * 11.5;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearForVegetation(x, z)) continue;
    mushData.push({
      x,
      y: getTerrainHeight(x, z),
      z,
      s: 0.55 + rng() * 0.75,
      rot: rng() * Math.PI * 2,
    });
  }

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
  mushStems.castShadow = true;
  mushCaps.castShadow = true;
  mushStems.instanceMatrix.needsUpdate = true;
  mushCaps.instanceMatrix.needsUpdate = true;
  if (mushCaps.instanceColor) mushCaps.instanceColor.needsUpdate = true;
  mushStems.computeBoundingSphere();
  mushCaps.computeBoundingSphere();
  group.add(mushStems, mushCaps);

  // Flores campestres
  const flowerData: Array<{ x: number; y: number; z: number; s: number }> = [];
  for (let i = 0; i < 90 && flowerData.length < 40; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 2.5 + rng() * 13;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearForVegetation(x, z)) continue;
    flowerData.push({
      x,
      y: getTerrainHeight(x, z),
      z,
      s: 0.7 + rng() * 0.5,
    });
  }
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
    dummy.rotation.set(0, idx * 0.6, 0);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix();
    flowers.setMatrixAt(idx, dummy.matrix);
    tempColor.set(flowerColors[idx % flowerColors.length]);
    flowers.setColorAt(idx, tempColor);
  });
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  flowers.computeBoundingSphere();
  group.add(flowers);

  // Tufos de grama com leve balanço ao vento
  const grassData: Array<{
    x: number;
    y: number;
    z: number;
    s: number;
    rot: number;
    phase: number;
  }> = [];
  for (let i = 0; i < 160 && grassData.length < 85; i++) {
    const angle = rng() * Math.PI * 2;
    const radius = 2.0 + rng() * 16;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isClearForVegetation(x, z)) continue;
    grassData.push({
      x,
      y: getTerrainHeight(x, z),
      z,
      s: 0.65 + rng() * 0.6,
      rot: rng() * Math.PI * 2,
      phase: rng() * Math.PI * 2,
    });
  }
  const grassGeo = trackGeo(new THREE.ConeGeometry(0.08, 0.42, 4));
  grassGeo.translate(0, 0.2, 0);
  const grassMesh = new THREE.InstancedMesh(
    grassGeo,
    materials.grassBlade,
    grassData.length,
  );
  grassMesh.frustumCulled = false;
  const grassColors = ['#699c43', '#7cae4d', '#588a3c'];
  grassData.forEach((g, idx) => {
    dummy.position.set(g.x, g.y - 0.03, g.z);
    dummy.rotation.set(0, g.rot, 0);
    dummy.scale.setScalar(g.s);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(idx, dummy.matrix);
    tempColor.set(grassColors[idx % grassColors.length]);
    grassMesh.setColorAt(idx, tempColor);
  });
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  return {
    group,
    update: (elapsedTime: number) => {
      // Animação suave de brisa na grama
      for (let i = 0; i < grassData.length; i++) {
        const g = grassData[i];
        const sway = Math.sin(elapsedTime * 1.9 + g.phase) * 0.14;
        dummy.position.set(g.x, g.y - 0.03, g.z);
        dummy.rotation.set(sway, g.rot, sway * 0.6);
        dummy.scale.setScalar(g.s);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(i, dummy.matrix);
      }
      grassMesh.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      geometriesToDispose.forEach((geo) => geo.dispose());
    },
  };
}
