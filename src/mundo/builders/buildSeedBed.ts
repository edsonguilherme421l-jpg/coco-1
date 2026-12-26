import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import { getTerrainHeight } from '../terrain/terrainMath';
import type { GerminationStage } from '../../personagem/vida/cocoGerminacao';

/**
 * Canteirinho do Coco: terra cercada de tronquinhos na clareira oeste,
 * onde ele planta uma semente, rega, observa crescer por etapas e
 * colhe. Geometria procedural leve, visual natural do bosque, sem
 * asset novo. Posição casada com o obstáculo/alvo em worldNavigation.
 */
export const SEED_BED_POSITION = { x: -6.4, z: 2.2 } as const;
/** Ponto onde ele para pra cuidar, de frente pro canteiro. */
export const SEED_BED_STAND = { x: -5.45, z: 2.2 } as const;

export interface SeedBedSystem {
  group: THREE.Group;
  getWorldPosition: (target: THREE.Vector3) => THREE.Vector3;
  /** Mostra a planta na etapa atual (null = terra vazia/descansando). */
  setPlant: (
    stage: GerminationStage | null,
    bloomColor: string,
    progress: number,
  ) => void;
  /** Regador inclina e caem gotinhas por um instante. */
  triggerWatering: () => void;
  update: (elapsedTime: number) => void;
  dispose: () => void;
}

const STAGE_HEIGHT: Record<GerminationStage, number> = {
  semente: 0,
  broto: 0.24,
  muda: 0.48,
  crescendo: 0.82,
  florindo: 1.05,
  pronta: 1.16,
};
const STAGE_LEAVES: Record<GerminationStage, number> = {
  semente: 0,
  broto: 2,
  muda: 4,
  crescendo: 6,
  florindo: 8,
  pronta: 8,
};

export function buildSeedBed(
  materials: LowPolyPaletteMaterials,
): SeedBedSystem {
  const group = new THREE.Group();
  group.name = 'CanteirinhoDoCoco';
  const baseY = getTerrainHeight(SEED_BED_POSITION.x, SEED_BED_POSITION.z);
  group.position.set(SEED_BED_POSITION.x, baseY, SEED_BED_POSITION.z);
  group.rotation.y = 0.35;

  const geometries: THREE.BufferGeometry[] = [];
  const ownMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const ownMat = (color: string, roughness = 0.9) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      flatShading: true,
    });
    ownMaterials.push(mat);
    return mat;
  };

  const soilMat = ownMat('#5a4230', 1);
  const soilDarkMat = ownMat('#453222', 1);
  const stemMat = ownMat('#4e7a3d', 0.85);
  const leafMat = ownMat('#5d8a45', 0.85);
  const leafLightMat = ownMat('#7aa855', 0.85);
  const bloomMat = ownMat('#e8b84b', 0.7);
  const bloomCenterMat = ownMat('#8a5a2b', 0.8);
  const canMat = ownMat('#7d8b7a', 0.6);
  const dropMat = new THREE.MeshStandardMaterial({
    color: '#8fc7e8',
    roughness: 0.25,
    flatShading: true,
    transparent: true,
    opacity: 0.85,
  });
  ownMaterials.push(dropMat);

  // Terra do canteiro: caixa baixa arredondada pelos tronquinhos.
  const soil = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.5, 0.16, 1.0)),
    soilMat,
  );
  soil.position.y = 0.08;
  soil.receiveShadow = true;
  group.add(soil);

  // Tronquinhos cercando a terra (frente, fundo e laterais).
  const logGeoLong = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 1.62, 7));
  const logGeoShort = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 1.12, 7));
  const addLog = (
    geo: THREE.BufferGeometry,
    x: number,
    z: number,
    rotZ: number,
    rotY: number,
  ) => {
    const log = new THREE.Mesh(geo, materials.woodDark);
    log.position.set(x, 0.1, z);
    log.rotation.set(0, rotY, rotZ);
    log.castShadow = true;
    log.receiveShadow = true;
    group.add(log);
  };
  addLog(logGeoLong, 0, 0.55, Math.PI / 2, 0);
  addLog(logGeoLong, 0, -0.55, Math.PI / 2, 0);
  addLog(logGeoShort, 0.8, 0, Math.PI / 2, Math.PI / 2);
  addLog(logGeoShort, -0.8, 0, Math.PI / 2, Math.PI / 2);

  // Montinhos de terra onde a semente dorme.
  const moundGeo = trackGeo(new THREE.SphereGeometry(0.2, 8, 6));
  for (const [mx, mz, s] of [
    [0, 0, 1],
    [-0.45, 0.18, 0.75],
    [0.45, -0.15, 0.8],
  ] as const) {
    const mound = new THREE.Mesh(moundGeo, soilDarkMat);
    mound.position.set(mx, 0.14, mz);
    mound.scale.set(s, s * 0.45, s);
    mound.receiveShadow = true;
    group.add(mound);
  }

  // Plaquinha de graveto marcando onde ele plantou.
  const marker = new THREE.Group();
  const stick = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 0.42, 6)),
    materials.woodWarm,
  );
  stick.position.y = 0.21;
  stick.castShadow = true;
  const flag = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.09, 0.2, 5)),
    leafLightMat,
  );
  flag.position.set(0.08, 0.4, 0);
  flag.rotation.z = -Math.PI / 2.4;
  flag.scale.z = 0.35;
  marker.add(stick, flag);
  marker.position.set(0.34, 0.14, 0.3);
  marker.rotation.z = 0.12;
  group.add(marker);

  // --- A planta em si (caule, folhas, flor/frutos por etapa) ---
  const plant = new THREE.Group();
  plant.position.set(0, 0.18, 0);
  group.add(plant);

  const stem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.035, 0.055, 1, 7)),
    stemMat,
  );
  stem.castShadow = true;
  plant.add(stem);

  const leafGeo = trackGeo(new THREE.SphereGeometry(0.16, 7, 5));
  const leaves: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i += 1) {
    const leaf = new THREE.Mesh(leafGeo, i % 2 ? leafLightMat : leafMat);
    leaf.castShadow = true;
    leaves.push(leaf);
    plant.add(leaf);
  }

  // Flor/fruto no topo: miolo + pétalas/frutinhas ao redor.
  const bloom = new THREE.Group();
  const bloomCenter = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 8, 6)),
    bloomCenterMat,
  );
  bloomCenter.scale.z = 0.55;
  bloomCenter.castShadow = true;
  bloom.add(bloomCenter);
  const petalGeo = trackGeo(new THREE.SphereGeometry(0.1, 7, 5));
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, bloomMat);
    petal.position.set(Math.cos(angle) * 0.17, Math.sin(angle) * 0.17, -0.02);
    petal.scale.set(1, 0.62, 0.3);
    petal.rotation.z = angle;
    petal.castShadow = true;
    bloom.add(petal);
  }
  // Frutinhas penduradas (aparecem na etapa pronta).
  const fruitGeo = trackGeo(new THREE.SphereGeometry(0.07, 7, 6));
  const fruits: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 + 0.4;
    const fruit = new THREE.Mesh(fruitGeo, bloomMat);
    fruit.position.set(Math.cos(angle) * 0.3, -0.22 - (i % 2) * 0.1, Math.sin(angle) * 0.3);
    fruit.castShadow = true;
    fruits.push(fruit);
    bloom.add(fruit);
  }
  plant.add(bloom);

  // Regadorzinho encostado no canteiro.
  const wateringCan = new THREE.Group();
  const canBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 0.3, 9)),
    canMat,
  );
  canBody.position.y = 0.15;
  canBody.castShadow = true;
  const spout = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.035, 0.055, 0.42, 7)),
    canMat,
  );
  spout.position.set(-0.24, 0.2, 0);
  spout.rotation.z = 0.9;
  spout.castShadow = true;
  const handle = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.13, 0.028, 6, 12, Math.PI)),
    canMat,
  );
  handle.position.y = 0.3;
  wateringCan.add(canBody, spout, handle);
  wateringCan.position.set(1.05, 0, 0.45);
  wateringCan.rotation.y = -0.7;
  group.add(wateringCan);

  // Gotinhas da rega (só aparecem durante a animação).
  const dropGeo = trackGeo(new THREE.SphereGeometry(0.035, 6, 5));
  const drops: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i += 1) {
    const drop = new THREE.Mesh(dropGeo, dropMat);
    drop.scale.y = 1.7;
    drop.visible = false;
    drops.push(drop);
    group.add(drop);
  }
  let wateringUntilMs = 0;

  let currentStage: GerminationStage | null = null;
  let currentProgress = 0;

  const layoutPlant = () => {
    if (!currentStage || currentStage === 'semente') {
      plant.visible = false;
      marker.visible = currentStage === 'semente';
      return;
    }
    plant.visible = true;
    marker.visible = currentStage === 'broto';
    const stages = Object.keys(STAGE_HEIGHT) as GerminationStage[];
    const idx = stages.indexOf(currentStage);
    const nextStage = stages[idx + 1];
    const baseH = STAGE_HEIGHT[currentStage];
    const nextH = nextStage ? STAGE_HEIGHT[nextStage] : baseH;
    const height = baseH + (nextH - baseH) * currentProgress * 0.7;
    stem.scale.y = height;
    stem.position.y = height / 2;
    const leafCount = STAGE_LEAVES[currentStage];
    leaves.forEach((leaf, i) => {
      leaf.visible = i < leafCount;
      if (!leaf.visible) return;
      const frac = leafCount <= 1 ? 0.8 : 0.3 + (i / (leafCount - 1)) * 0.6;
      const angle = i * 2.4;
      const reach = 0.16 + frac * 0.14;
      leaf.position.set(
        Math.cos(angle) * reach,
        height * frac,
        Math.sin(angle) * reach,
      );
      leaf.scale.set(1 + frac * 0.5, 0.32, 0.62);
      leaf.rotation.set(0.25, -angle, 0.5);
    });
    const showBloom = currentStage === 'florindo' || currentStage === 'pronta';
    bloom.visible = showBloom;
    if (showBloom) {
      const bloomScale =
        currentStage === 'pronta' ? 1.15 : 0.65 + currentProgress * 0.35;
      bloom.scale.setScalar(bloomScale);
      bloom.position.set(0, height + 0.08, 0);
      bloom.rotation.x = -0.35;
      fruits.forEach((fruit) => {
        fruit.visible = currentStage === 'pronta';
      });
    }
  };
  layoutPlant();

  return {
    group,
    getWorldPosition: (target: THREE.Vector3) =>
      target.set(
        SEED_BED_POSITION.x,
        getTerrainHeight(SEED_BED_POSITION.x, SEED_BED_POSITION.z) + 0.55,
        SEED_BED_POSITION.z,
      ),
    setPlant: (stage, bloomColor, progress) => {
      currentStage = stage;
      currentProgress = Math.max(0, Math.min(1, progress));
      bloomMat.color.set(bloomColor);
      layoutPlant();
    },
    triggerWatering: () => {
      wateringUntilMs = performance.now() + 2200;
    },
    update: (elapsedTime: number) => {
      // Balanço suave na brisa, igual ao resto da flora.
      if (plant.visible) {
        plant.rotation.z = Math.sin(elapsedTime * 1.3) * 0.035;
        plant.rotation.x = Math.cos(elapsedTime * 1.05) * 0.025;
      }
      const watering = performance.now() < wateringUntilMs;
      wateringCan.rotation.z = watering
        ? -0.55 + Math.sin(elapsedTime * 6) * 0.06
        : 0;
      wateringCan.position.y = watering ? 0.35 : 0;
      drops.forEach((drop, i) => {
        drop.visible = watering;
        if (!watering) return;
        const phase = (elapsedTime * 1.6 + i / drops.length) % 1;
        const angle = i * 2.399;
        drop.position.set(
          Math.cos(angle) * 0.32 * phase + 0.55 - phase * 0.55,
          0.85 - phase * 0.62,
          Math.sin(angle) * 0.3 * phase + 0.3 - phase * 0.3,
        );
      });
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      ownMaterials.forEach((m) => m.dispose());
    },
  };
}
