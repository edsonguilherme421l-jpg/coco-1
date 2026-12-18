import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import { getTerrainHeight } from '../terrain/terrainMath';

/**
 * Mesa de desenho (Fase 2B): tronco-mesa com papel e lápis perto do quadro
 * de descobertas, geometria simples no visual natural do bosque.
 * Tocar abre o desenho atual e convida o Coco a desenhar.
 * Posição casada com o obstáculo/alvo em worldNavigation.
 */
export const DRAWING_TABLE_POSITION = { x: -4.9, z: 0.7 } as const;
/** Ponto onde ele para/senta, de frente pra mesa e pro quadro. */
export const DRAWING_TABLE_STAND = { x: -4.1, z: 0.7 } as const;

export interface DrawingTableSystem {
  group: THREE.Group;
  getWorldPosition: (target: THREE.Vector3) => THREE.Vector3;
  /** drawing=true enquanto ele risca: lápis e papel ganham vida. */
  update: (elapsedTime: number, drawing: boolean) => void;
  dispose: () => void;
}

export function buildDrawingTable(
  materials: LowPolyPaletteMaterials,
): DrawingTableSystem {
  const group = new THREE.Group();
  group.name = 'MesaDeDesenho';
  const baseY = getTerrainHeight(
    DRAWING_TABLE_POSITION.x,
    DRAWING_TABLE_POSITION.z,
  );
  group.position.set(DRAWING_TABLE_POSITION.x, baseY, DRAWING_TABLE_POSITION.z);
  // Frente da mesa virada pro leste, onde ele senta (quadro ao fundo, oeste).
  group.rotation.y = Math.PI / 2 + 0.18;

  const geometries: THREE.BufferGeometry[] = [];
  const ownMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const paperMat = new THREE.MeshStandardMaterial({
    color: '#f3ead2',
    roughness: 0.9,
    flatShading: true,
  });
  const scribbleMat = new THREE.MeshStandardMaterial({
    color: '#5d7a4a',
    roughness: 0.85,
    flatShading: true,
  });
  const pencilMat = new THREE.MeshStandardMaterial({
    color: '#c98a3d',
    roughness: 0.6,
    flatShading: true,
  });
  const pencilTipMat = new THREE.MeshStandardMaterial({
    color: '#3a332a',
    roughness: 0.7,
    flatShading: true,
  });
  ownMaterials.push(paperMat, scribbleMat, pencilMat, pencilTipMat);

  // Tronco-mesa: base grossa + tampo de tábua arredondada.
  const stump = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.34, 0.44, 0.52, 9)),
    materials.woodDark,
  );
  stump.position.y = 0.26;
  stump.castShadow = true;
  stump.receiveShadow = true;
  const tableTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.52, 0.52, 0.08, 10)),
    materials.woodWarm,
  );
  tableTop.position.y = 0.56;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;

  // Papel levemente inclinado pro lado de quem desenha, com rabisco verde
  // (traço simples de folhinha/riacho, sem imagem artificial).
  const paperGroup = new THREE.Group();
  paperGroup.position.set(0, 0.615, 0.08);
  paperGroup.rotation.x = -0.1;
  const paper = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.52, 0.015, 0.4)),
    paperMat,
  );
  paper.castShadow = true;
  paperGroup.add(paper);
  const scribbleSpots: Array<[number, number, number, number]> = [
    [-0.13, -0.08, 0.2, 0.5],
    [0.02, -0.02, 0.26, -0.3],
    [-0.05, 0.08, 0.18, 0.9],
    [0.14, 0.1, 0.12, 0.2],
  ];
  for (const [sx, sz, len, rot] of scribbleSpots) {
    const line = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(len, 0.006, 0.022)),
      scribbleMat,
    );
    line.position.set(sx, 0.012, sz);
    line.rotation.y = rot;
    paperGroup.add(line);
  }
  // Assinatura de patinha no cantinho do papel.
  const pawPad = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.028, 8, 6)),
    scribbleMat,
  );
  pawPad.scale.set(1, 0.3, 1.25);
  pawPad.position.set(0.19, 0.012, -0.14);
  paperGroup.add(pawPad);
  for (let i = 0; i < 3; i++) {
    const toe = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.013, 6, 5)),
      scribbleMat,
    );
    toe.scale.y = 0.3;
    toe.position.set(0.155 + i * 0.032, 0.012, -0.185);
    paperGroup.add(toe);
  }

  // Lápis apoiado no papel; risca sozinho (de leve) enquanto ele desenha.
  const pencil = new THREE.Group();
  const pencilBody = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6)),
    pencilMat,
  );
  pencilBody.rotation.z = Math.PI / 2;
  const pencilTip = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.02, 0.06, 6)),
    pencilTipMat,
  );
  pencilTip.rotation.z = Math.PI / 2;
  pencilTip.position.x = -0.18;
  pencil.add(pencilBody, pencilTip);
  pencil.position.set(0.05, 0.65, 0.16);
  pencil.rotation.y = 0.5;

  // Banquinho de tronco onde ele senta (ao lado do ponto de parada).
  const stool = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.26, 0.3, 0.3, 8)),
    materials.woodDark,
  );
  stool.position.set(0, 0.15, 0.78);
  stool.castShadow = true;
  stool.receiveShadow = true;
  const stoolTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 8)),
    materials.moss,
  );
  stoolTop.position.set(0, 0.32, 0.78);

  // Musgo e cogumelinhos na base, pra parecer que sempre esteve ali.
  const moss = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.26, 0)),
    materials.moss,
  );
  moss.scale.set(1.2, 0.35, 1);
  moss.position.set(-0.3, 0.05, 0.3);
  const mushroomStem = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.04, 0.055, 0.14, 6)),
    materials.mushroomStem,
  );
  mushroomStem.position.set(0.42, 0.08, -0.25);
  const mushroomCap = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.11, 0.1, 8)),
    materials.mushroomCap,
  );
  mushroomCap.position.set(0.42, 0.19, -0.25);

  // Alvo de toque generoso pro celular.
  const hitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  ownMaterials.push(hitMat);
  const hit = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.9, 10, 8)),
    hitMat,
  );
  hit.name = 'MesaDeDesenho';
  hit.position.y = 0.65;

  group.add(
    stump,
    tableTop,
    paperGroup,
    pencil,
    stool,
    stoolTop,
    moss,
    mushroomStem,
    mushroomCap,
    hit,
  );

  let pencilEnergy = 0;

  return {
    group,
    getWorldPosition: (target: THREE.Vector3) =>
      target.set(DRAWING_TABLE_POSITION.x, baseY + 0.85, DRAWING_TABLE_POSITION.z),
    update: (elapsedTime: number, drawing: boolean) => {
      pencilEnergy += ((drawing ? 1 : 0) - pencilEnergy) * 0.06;
      const e = pencilEnergy;
      // Lápis risca em vaivém curtinho; parado, só descansa no papel.
      pencil.position.x = 0.05 + Math.sin(elapsedTime * 7.3) * 0.07 * e;
      pencil.position.z = 0.16 + Math.cos(elapsedTime * 5.1) * 0.05 * e;
      pencil.position.y = 0.65 + Math.abs(Math.sin(elapsedTime * 7.3)) * 0.012 * e;
      pencil.rotation.y = 0.5 + Math.sin(elapsedTime * 3.7) * 0.16 * e;
      paperGroup.rotation.z = Math.sin(elapsedTime * 7.3) * 0.012 * e;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      ownMaterials.forEach((m) => m.dispose());
    },
  };
}
