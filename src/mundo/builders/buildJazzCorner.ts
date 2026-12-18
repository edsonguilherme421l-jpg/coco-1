import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import { getTerrainHeight } from '../terrain/terrainMath';

/**
 * Cantinho do jazz (Fase 2A): gramofone de madeira na clareira,
 * geometria simples no visual natural do bosque. Tocar liga/desliga.
 * Posição casada com o obstáculo/alvo em worldNavigation.
 */
export const JAZZ_CORNER_POSITION = { x: -4.6, z: 3.8 } as const;

export interface JazzCornerSystem {
  group: THREE.Group;
  toggle: () => boolean;
  isPlaying: () => boolean;
  getWorldPosition: (target: THREE.Vector3) => THREE.Vector3;
  update: (elapsedTime: number, realDeltaSeconds: number) => void;
  dispose: () => void;
}

export function buildJazzCorner(
  materials: LowPolyPaletteMaterials,
): JazzCornerSystem {
  const group = new THREE.Group();
  group.name = 'CantinhoDoJazz';
  const baseY = getTerrainHeight(JAZZ_CORNER_POSITION.x, JAZZ_CORNER_POSITION.z);
  group.position.set(JAZZ_CORNER_POSITION.x, baseY, JAZZ_CORNER_POSITION.z);
  group.rotation.y = 0.7;

  const geometries: THREE.BufferGeometry[] = [];
  const ownMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const brass = new THREE.MeshStandardMaterial({
    color: '#c9a45c',
    roughness: 0.38,
    metalness: 0.65,
    flatShading: true,
  });
  const vinyl = new THREE.MeshStandardMaterial({
    color: '#2e2a26',
    roughness: 0.35,
    metalness: 0.15,
    flatShading: true,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    color: '#7fae5a',
    roughness: 0.7,
    flatShading: true,
  });
  ownMaterials.push(brass, vinyl, labelMat);

  // Tronco-mesa onde o gramofone mora.
  const stump = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.42, 0.5, 0.55, 8)),
    materials.woodDark,
  );
  stump.position.y = 0.27;
  stump.castShadow = true;
  stump.receiveShadow = true;
  const stumpTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 8)),
    materials.woodWarm,
  );
  stumpTop.position.y = 0.58;
  stumpTop.castShadow = true;

  // Caixa de madeira do gramofone.
  const box = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.62, 0.24, 0.62)),
    materials.woodWarm,
  );
  box.position.y = 0.74;
  box.castShadow = true;
  box.receiveShadow = true;

  // Disco que gira quando toca + selo verde no meio.
  const record = new THREE.Group();
  record.position.set(-0.05, 0.88, 0.02);
  const disc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.27, 0.27, 0.025, 24)),
    vinyl,
  );
  disc.castShadow = true;
  const discLabel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.032, 16)),
    labelMat,
  );
  const labelDot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.035, 8, 6)),
    brass,
  );
  labelDot.position.set(0.16, 0.02, 0);
  record.add(disc, discLabel, labelDot);

  // Corneta de latão (cone aberto) apontando pra clareira.
  const hornPivot = new THREE.Group();
  hornPivot.position.set(0.22, 0.86, -0.18);
  const horn = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.34, 0.62, 12, 1, true)),
    brass,
  );
  horn.rotation.z = -1.15;
  horn.position.set(0.24, 0.24, 0);
  horn.castShadow = true;
  const hornArm = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6)),
    brass,
  );
  hornArm.rotation.z = 0.5;
  hornArm.position.set(0.02, 0.16, 0);
  hornPivot.add(horn, hornArm);

  // Manivela lateral.
  const crank = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.11, 0.028, 6, 12)),
    brass,
  );
  crank.position.set(0.36, 0.72, 0.12);
  crank.rotation.y = Math.PI / 2;

  // Musgo e cogumelinhos na base, pra parecer que sempre esteve ali.
  const moss = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.3, 0)),
    materials.moss,
  );
  moss.scale.set(1.25, 0.35, 1.05);
  moss.position.set(0.18, 0.06, 0.34);
  const mushroomStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.045, 0.06, 0.16, 6)),
    materials.mushroomStem,
  );
  mushroomStem.position.set(-0.42, 0.1, 0.3);
  const mushroomCap = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.13, 0.11, 8)),
    materials.mushroomCap,
  );
  mushroomCap.position.set(-0.42, 0.22, 0.3);

  // Alvo de toque generoso pro celular.
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  ownMaterials.push(hitMat);
  const hit = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.85, 10, 8)),
    hitMat,
  );
  hit.name = 'CantinhoDoJazz';
  hit.position.y = 0.75;

  group.add(
    stump,
    stumpTop,
    box,
    record,
    hornPivot,
    crank,
    moss,
    mushroomStem,
    mushroomCap,
    hit,
  );

  let playing = false;
  let spinSpeed = 0;

  return {
    group,
    toggle: () => {
      playing = !playing;
      return playing;
    },
    isPlaying: () => playing,
    getWorldPosition: (target: THREE.Vector3) =>
      target.set(
        JAZZ_CORNER_POSITION.x,
        baseY + 1.05,
        JAZZ_CORNER_POSITION.z,
      ),
    update: (elapsedTime: number, realDeltaSeconds: number) => {
      const dt = Math.min(Math.max(realDeltaSeconds, 0), 0.08);
      const targetSpeed = playing ? 2.6 : 0;
      spinSpeed += (targetSpeed - spinSpeed) * (1 - Math.exp(-3 * dt));
      record.rotation.y += spinSpeed * dt;
      crank.rotation.x += spinSpeed * dt * 1.4;
      // Corneta balança de leve no ritmo quando toca.
      hornPivot.rotation.z = playing
        ? Math.sin(elapsedTime * 2.4) * 0.045
        : hornPivot.rotation.z * 0.9;
      hornPivot.rotation.y = playing
        ? Math.sin(elapsedTime * 1.2) * 0.06
        : hornPivot.rotation.y * 0.9;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      ownMaterials.forEach((m) => m.dispose());
    },
  };
}
