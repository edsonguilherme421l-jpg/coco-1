import * as THREE from 'three';
import { getTerrainHeight } from '../terrain/terrainMath';

export interface CocoCharacterSystem {
  group: THREE.Group;
  headAnchorWorld: THREE.Vector3;
  getTargetWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  update: (elapsedTime: number) => void;
  dispose: () => void;
}

/**
 * Modelo provisório composto em Cartoon Low Poly (Grupo 12+ partes) representando Coco
 * na margem do riacho, até que um coco.glb seja fornecido ou a Etapa 3 integre locomoção.
 */
export function buildCocoPlaceholder(): CocoCharacterSystem {
  const group = new THREE.Group();
  group.name = 'CocoPersonagemProvisorio';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const matFurDark = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6e452a',
      roughness: 0.82,
      flatShading: true,
    }),
  );
  const matFurLight = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ddb084',
      roughness: 0.78,
      flatShading: true,
    }),
  );
  const matLeather = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8b4c1e',
      roughness: 0.62,
      flatShading: true,
    }),
  );
  const matBrass = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e6be6a',
      roughness: 0.3,
      metalness: 0.75,
      flatShading: true,
    }),
  );
  const matEyeWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fffcf5',
      roughness: 0.25,
      flatShading: true,
    }),
  );
  const matEyePupil = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#28180d',
      roughness: 0.18,
      flatShading: true,
    }),
  );

  // Posicionar sobre a rocha musgosa na margem do riacho
  const baseX = -2.4;
  const baseZ = 2.1;
  const rockTopY = getTerrainHeight(baseX, baseZ) + 0.62;
  group.position.set(baseX, rockTopY, baseZ);
  group.rotation.y = 0.78;

  // Tronco e barriga clara
  const torso = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.32, 0)),
    matFurDark,
  );
  torso.scale.set(0.92, 1.15, 0.85);
  torso.position.y = 0.36;
  torso.castShadow = true;
  group.add(torso);

  const belly = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.22, 0)),
    matFurLight,
  );
  belly.scale.set(0.88, 1.05, 0.65);
  belly.position.set(0, 0.35, 0.14);
  group.add(belly);

  // Alça da mochila de couro transversal + fivela
  const strap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.29, 0.04, 5, 10)),
    matLeather,
  );
  strap.position.set(0, 0.4, 0.01);
  strap.rotation.set(0.35, 0.2, 0.68);
  group.add(strap);

  const buckle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.04)),
    matBrass,
  );
  buckle.position.set(0.08, 0.45, 0.27);
  buckle.rotation.z = 0.68;
  group.add(buckle);

  // Bolsa traseira
  const satchel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.22, 0.14)),
    matLeather,
  );
  satchel.position.set(-0.12, 0.28, -0.24);
  satchel.rotation.y = -0.35;
  satchel.castShadow = true;
  group.add(satchel);

  // Perninhas e bracinhos apoiados
  const limbGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.065, 0.32, 6));
  for (const xSign of [-1, 1]) {
    const arm = new THREE.Mesh(limbGeo, matFurDark);
    arm.position.set(xSign * 0.27, 0.34, 0.12);
    arm.rotation.set(-0.45, 0, xSign * 0.25);
    arm.castShadow = true;
    group.add(arm);

    const leg = new THREE.Mesh(limbGeo, matFurDark);
    leg.position.set(xSign * 0.15, 0.11, 0.16);
    leg.rotation.set(1.2, 0, xSign * 0.15);
    leg.castShadow = true;
    group.add(leg);
  }

  // Cauda curvada
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.18, -0.22),
    new THREE.Vector3(-0.18, 0.25, -0.45),
    new THREE.Vector3(-0.34, 0.48, -0.36),
  ]);
  const tail = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(tailCurve, 8, 0.045, 5, false)),
    matFurDark,
  );
  tail.castShadow = true;
  group.add(tail);

  // Cabeça articulada para animação sutil de curiosidade
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0.03);

  const head = new THREE.Mesh(
    trackGeo(new THREE.IcosahedronGeometry(0.32, 1)),
    matFurDark,
  );
  head.position.y = 0.18;
  head.castShadow = true;
  headPivot.add(head);

  const faceMask = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.24, 0)),
    matFurLight,
  );
  faceMask.scale.set(1.02, 0.85, 0.72);
  faceMask.position.set(0, 0.13, 0.16);
  headPivot.add(faceMask);

  // Orelhas grandes e simpáticas
  const earOuterGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 7));
  const earInnerGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 7));
  for (const xSign of [-1, 1]) {
    const ear = new THREE.Mesh(earOuterGeo, matFurDark);
    ear.rotation.x = Math.PI / 2;
    ear.position.set(xSign * 0.33, 0.2, 0.02);
    ear.castShadow = true;

    const earInner = new THREE.Mesh(earInnerGeo, matFurLight);
    earInner.rotation.x = Math.PI / 2;
    earInner.position.set(xSign * 0.33, 0.2, 0.03);
    headPivot.add(ear, earInner);
  }

  // Olhos expressivos
  const eyeGeo = trackGeo(new THREE.IcosahedronGeometry(0.068, 0));
  const pupilGeo = trackGeo(new THREE.IcosahedronGeometry(0.042, 0));
  for (const xSign of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, matEyeWhite);
    eye.position.set(xSign * 0.11, 0.21, 0.28);
    const pupil = new THREE.Mesh(pupilGeo, matEyePupil);
    pupil.position.set(xSign * 0.11, 0.21, 0.32);
    headPivot.add(eye, pupil);
  }

  // Topete low poly
  const tuft = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.07, 0.16, 5)),
    matFurDark,
  );
  tuft.position.set(0, 0.52, 0.02);
  tuft.rotation.z = -0.18;
  headPivot.add(tuft);

  group.add(headPivot);

  const headAnchorWorld = new THREE.Vector3();

  return {
    group,
    headAnchorWorld,
    getTargetWorldPosition: (out: THREE.Vector3) => {
      out.set(baseX, rockTopY + 0.72, baseZ);
      return out;
    },
    update: (elapsedTime: number) => {
      // Respiração leve e olhar curioso para os vagalumes
      torso.scale.y = 1.15 + Math.sin(elapsedTime * 2.2) * 0.025;
      headPivot.rotation.y = Math.sin(elapsedTime * 0.85) * 0.24;
      headPivot.rotation.x = Math.sin(elapsedTime * 1.1) * 0.06 - 0.05;
      tail.rotation.y = Math.sin(elapsedTime * 1.6) * 0.14;
      headAnchorWorld.set(baseX, rockTopY + 1.45, baseZ);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
