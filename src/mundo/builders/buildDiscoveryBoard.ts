import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import { getTerrainHeight } from '../terrain/terrainMath';

export interface DiscoveryBoardSystem {
  group: THREE.Group;
  update: (elapsedTime: number, nightFactor: number, activeStudy?: boolean) => void;
  dispose: () => void;
}

/**
 * Quadro de Descobertas em madeira estilo laboratório científico de campo na floresta.
 * Pivô centralizado na base inferior (y = 0) e posicionado exatamente no ponto físico
 * existente `quadro-de-campo` (-5.5, -1.6), respeitando seu colisor (raio 0.52).
 */
export function buildDiscoveryBoard(
  materials: LowPolyPaletteMaterials,
): DiscoveryBoardSystem {
  const group = new THREE.Group();
  group.name = 'QuadroDeDescobertas';

  const bx = -5.5;
  const bz = -1.6;
  const boardGroundY =
    Math.min(
      getTerrainHeight(bx, bz),
      getTerrainHeight(bx + 0.42, bz),
      getTerrainHeight(bx - 0.42, bz),
      getTerrainHeight(bx, bz + 0.28),
      getTerrainHeight(bx, bz - 0.28),
    ) - 0.03;

  group.position.set(bx, boardGroundY, bz);
  group.rotation.y = 0.42;

  const geometries: THREE.BufferGeometry[] = [];
  const localMaterials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    localMaterials.push(mat);
    return mat;
  };

  const corkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b68652'),
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    }),
  );
  const slateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#273b33'),
      roughness: 0.85,
      metalness: 0.05,
      flatShading: true,
    }),
  );
  const paperCreamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f7eed8'),
      roughness: 0.78,
      metalness: 0.0,
      flatShading: true,
    }),
  );
  const paperMintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dfecd8'),
      roughness: 0.78,
      metalness: 0.0,
      flatShading: true,
    }),
  );
  const paperAmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f6dfc1'),
      roughness: 0.78,
      metalness: 0.0,
      flatShading: true,
    }),
  );
  const pinHighlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d97736'),
      emissive: new THREE.Color('#c85a17'),
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.2,
      flatShading: true,
    }),
  );
  const glassJarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b7e6d8'),
      emissive: new THREE.Color('#4fa387'),
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.82,
      flatShading: true,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c99a45'),
      roughness: 0.35,
      metalness: 0.7,
      flatShading: true,
    }),
  );
  const miniLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffd882'),
      emissive: new THREE.Color('#ffaa33'),
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.05,
      flatShading: true,
    }),
  );

  // Base em pedra musgosa rasa + dois pés de madeira fincados no chão (dentro do raio 0.48)
  const basePad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.08, 0.42)),
    materials.stone,
  );
  basePad.position.set(0, 0.04, 0);
  basePad.receiveShadow = true;
  basePad.castShadow = true;
  group.add(basePad);

  const postGeo = trackGeo(new THREE.BoxGeometry(0.09, 1.46, 0.09));
  for (const px of [-0.4, 0.4]) {
    const post = new THREE.Mesh(postGeo, materials.woodDark);
    post.position.set(px, 0.77, 0);
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);

    const footBrace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.12, 0.34)),
      materials.woodDark,
    );
    footBrace.position.set(px, 0.11, 0);
    footBrace.castShadow = true;
    footBrace.receiveShadow = true;
    group.add(footBrace);
  }

  // Painel traseiro de madeira + moldura do quadro
  const backPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.84, 0.74, 0.06)),
    materials.woodWarm,
  );
  backPanel.position.set(0, 1.04, 0);
  backPanel.castShadow = true;
  backPanel.receiveShadow = true;
  group.add(backPanel);

  // Área esquerda (cortiça de campo) e direita (ardósia botânica escura)
  const corkSurface = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.62, 0.03)),
    corkMat,
  );
  corkSurface.position.set(-0.19, 1.04, 0.032);
  corkSurface.receiveShadow = true;
  group.add(corkSurface);

  const slateSurface = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.36, 0.62, 0.03)),
    slateMat,
  );
  slateSurface.position.set(0.19, 1.04, 0.032);
  slateSurface.receiveShadow = true;
  group.add(slateSurface);

  // Telhado pequeno de ripas inclinadas protegendo os estudos da chuva da clareira
  const canopyRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.98, 0.08, 0.36)),
    materials.woodRoof,
  );
  canopyRoof.position.set(0, 1.5, 0.04);
  canopyRoof.rotation.x = 0.18;
  canopyRoof.castShadow = true;
  canopyRoof.receiveShadow = true;
  group.add(canopyRoof);

  const canopyRidge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.0, 0.06, 0.1)),
    materials.woodDark,
  );
  canopyRidge.position.set(0, 1.55, -0.02);
  canopyRidge.castShadow = true;
  group.add(canopyRidge);

  // Fichas de anotações, hipóteses e conexões presas ao quadro
  const notesSpec = [
    { x: -0.26, y: 1.18, w: 0.18, h: 0.16, rot: 0.06, mat: paperCreamMat },
    { x: -0.1, y: 1.02, w: 0.16, h: 0.18, rot: -0.07, mat: paperAmberMat },
    { x: -0.23, y: 0.87, w: 0.19, h: 0.14, rot: 0.04, mat: paperMintMat },
    { x: 0.13, y: 1.17, w: 0.18, h: 0.15, rot: -0.04, mat: paperMintMat },
    { x: 0.25, y: 0.94, w: 0.18, h: 0.19, rot: 0.05, mat: paperCreamMat },
  ];
  const noteGeoList: THREE.Mesh[] = [];
  for (const spec of notesSpec) {
    const card = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(spec.w, spec.h, 0.015)),
      spec.mat,
    );
    card.position.set(spec.x, spec.y, 0.052);
    card.rotation.z = spec.rot;
    card.castShadow = true;
    group.add(card);
    noteGeoList.push(card);

    const pin = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.018, 6, 6)),
      pinHighlightMat,
    );
    pin.position.set(spec.x, spec.y + spec.h * 0.34, 0.063);
    group.add(pin);
  }

  // Fio de ligação entre hipóteses e evidências no quadro
  const thread = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.4, 0.008, 0.008)),
    pinHighlightMat,
  );
  thread.position.set(-0.04, 1.12, 0.058);
  thread.rotation.z = -0.18;
  group.add(thread);

  // Prateleira inferior científica: frasco com esporos brilhantes, lupa e caderno de campo
  const shelf = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.82, 0.05, 0.24)),
    materials.woodWarm,
  );
  shelf.position.set(0, 0.56, 0.11);
  shelf.castShadow = true;
  shelf.receiveShadow = true;
  group.add(shelf);

  // Frasco de amostra botânica brilhante
  const specimenJar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.048, 0.052, 0.13, 8)),
    glassJarMat,
  );
  specimenJar.position.set(-0.24, 0.65, 0.13);
  group.add(specimenJar);

  const jarLid = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.025, 8)),
    brassMat,
  );
  jarLid.position.set(-0.24, 0.725, 0.13);
  group.add(jarLid);

  // Caderno aberto pousado na prateleira
  const fieldBook = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.2, 0.032, 0.14)),
    paperCreamMat,
  );
  fieldBook.position.set(0.02, 0.602, 0.13);
  fieldBook.rotation.y = 0.16;
  group.add(fieldBook);

  // Lupa de campo apoiada
  const lensRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.044, 0.01, 6, 12)),
    brassMat,
  );
  lensRim.position.set(0.24, 0.6, 0.14);
  lensRim.rotation.x = Math.PI / 2;
  group.add(lensRim);

  const lensHandle = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.012, 0.11, 6)),
    materials.woodDark,
  );
  lensHandle.position.set(0.3, 0.6, 0.19);
  lensHandle.rotation.x = Math.PI / 2;
  lensHandle.rotation.z = -0.65;
  group.add(lensHandle);

  // Mini-lanterna lateral para consulta ao quadro ao entardecer ou quando Coco está estudando
  const lanternBracket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.04, 0.04)),
    materials.metalDark,
  );
  lanternBracket.position.set(0.47, 1.38, 0.05);
  group.add(lanternBracket);

  const lanternGlass = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.068, 0)),
    miniLanternMat,
  );
  lanternGlass.position.set(0.51, 1.29, 0.05);
  group.add(lanternGlass);

  const boardLight = new THREE.PointLight('#ffbb55', 0.45, 5.2, 1.8);
  boardLight.position.set(0.51, 1.29, 0.28);
  group.add(boardLight);

  return {
    group,
    update: (elapsedTime: number, nightFactor: number, activeStudy = false) => {
      const studyBoost = activeStudy ? 0.55 + Math.sin(elapsedTime * 3.2) * 0.12 : 0;
      const pulse = Math.sin(elapsedTime * 2.4) * 0.06;

      boardLight.intensity =
        THREE.MathUtils.lerp(0.28, 1.55, nightFactor) + studyBoost + pulse;
      miniLanternMat.emissiveIntensity =
        THREE.MathUtils.lerp(0.55, 1.75, nightFactor) + studyBoost;
      glassJarMat.emissiveIntensity =
        THREE.MathUtils.lerp(0.25, 0.85, nightFactor) + (activeStudy ? 0.35 : 0);
      pinHighlightMat.emissiveIntensity = activeStudy
        ? 0.55 + Math.sin(elapsedTime * 4) * 0.15
        : 0.2;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      localMaterials.forEach((m) => m.dispose());
    },
  };
}
