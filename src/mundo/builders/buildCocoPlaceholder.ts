import * as THREE from 'three';
import { getTerrainHeight } from '../terrain/terrainMath';
import type { CocoPoseMode } from '../../personagem/autonomy/types';

export interface CocoRenderPose {
  x: number;
  y: number;
  z: number;
  headingRad: number;
  lookYawOffset: number;
  poseMode: CocoPoseMode;
  speedNormalized: number;
  socialActivity?: 'none' | 'jazz' | 'robot' | 'investigating_invite' | 'drawing';
  /** Noite de verdade: olhinhos sonolentos no descanso. */
  isNight?: boolean;
}

export interface CocoCharacterSystem {
  group: THREE.Group;
  headAnchorWorld: THREE.Vector3;
  getTargetWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  update: (elapsedTime: number, pose?: CocoRenderPose) => void;
  dispose: () => void;
}

/**
 * Modelo provisório composto em Cartoon Low Poly (Grupo 12+ partes) representando Coco.
 * Mantém o visual provisório enquanto recebe posição, orientação e animação procedural
 * da máquina de estados autônoma (caminhar, observar, descansar).
 */
export function buildCocoPlaceholder(): CocoCharacterSystem {
  const group = new THREE.Group();
  group.name = 'CocoPersonagemProvisorio';

  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);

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

  // Posição inicial sobre a rocha musgosa na margem do riacho
  const baseX = -2.4;
  const baseZ = 2.1;
  const rockTopY = getTerrainHeight(baseX, baseZ) + 0.48;
  group.position.set(baseX, rockTopY, baseZ);
  group.rotation.y = 0.78;

  // Tronco e barriga clara
  const torso = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.32, 0)),
    matFurDark,
  );
  torso.scale.set(0.92, 1.15, 0.85);
  torso.position.y = 0.46;
  torso.castShadow = true;
  bodyRoot.add(torso);

  const belly = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.22, 0)),
    matFurLight,
  );
  belly.scale.set(0.88, 1.05, 0.65);
  belly.position.set(0, 0.45, 0.14);
  bodyRoot.add(belly);

  // Alça da mochila de couro transversal + fivela
  const strap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.29, 0.04, 5, 10)),
    matLeather,
  );
  strap.position.set(0, 0.5, 0.01);
  strap.rotation.set(0.35, 0.2, 0.68);
  bodyRoot.add(strap);

  const buckle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.04)),
    matBrass,
  );
  buckle.position.set(0.08, 0.55, 0.27);
  buckle.rotation.z = 0.68;
  bodyRoot.add(buckle);

  // Bolsa traseira
  const satchel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.22, 0.14)),
    matLeather,
  );
  satchel.position.set(-0.12, 0.38, -0.24);
  satchel.rotation.y = -0.35;
  satchel.castShadow = true;
  bodyRoot.add(satchel);

  // Braços e pernas com pivôs articulados para caminhada, observação e descanso
  const limbGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.06, 0.3, 6));
  limbGeo.translate(0, -0.14, 0);

  const armPivots: THREE.Group[] = [];
  const legPivots: THREE.Group[] = [];

  for (const xSign of [-1, 1]) {
    const armPivot = new THREE.Group();
    armPivot.position.set(xSign * 0.28, 0.58, 0.04);
    const arm = new THREE.Mesh(limbGeo, matFurDark);
    arm.rotation.z = xSign * 0.18;
    arm.castShadow = true;
    armPivot.add(arm);
    bodyRoot.add(armPivot);
    armPivots.push(armPivot);

    const legPivot = new THREE.Group();
    legPivot.position.set(xSign * 0.14, 0.26, 0.03);
    const leg = new THREE.Mesh(limbGeo, matFurDark);
    leg.castShadow = true;
    legPivot.add(leg);
    bodyRoot.add(legPivot);
    legPivots.push(legPivot);
  }

  // Cauda curvada
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.28, -0.22),
    new THREE.Vector3(-0.18, 0.35, -0.45),
    new THREE.Vector3(-0.34, 0.58, -0.36),
  ]);
  const tail = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(tailCurve, 8, 0.045, 5, false)),
    matFurDark,
  );
  tail.castShadow = true;
  bodyRoot.add(tail);

  // Cabeça articulada para animação de curiosidade e observação
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.82, 0.03);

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

  // Olhos expressivos (fecham de leve ouvindo jazz)
  const eyeGeo = trackGeo(new THREE.IcosahedronGeometry(0.068, 0));
  const pupilGeo = trackGeo(new THREE.IcosahedronGeometry(0.042, 0));
  const eyeMeshes: THREE.Mesh[] = [];
  for (const xSign of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, matEyeWhite);
    eye.position.set(xSign * 0.11, 0.21, 0.28);
    const pupil = new THREE.Mesh(pupilGeo, matEyePupil);
    pupil.position.set(xSign * 0.11, 0.21, 0.32);
    headPivot.add(eye, pupil);
    eyeMeshes.push(eye, pupil);
  }

  // Topete low poly
  const tuft = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.07, 0.16, 5)),
    matFurDark,
  );
  tuft.position.set(0, 0.52, 0.02);
  tuft.rotation.z = -0.18;
  headPivot.add(tuft);

  bodyRoot.add(headPivot);

  const headAnchorWorld = new THREE.Vector3(baseX, rockTopY + 1.5, baseZ);
  let walkCyclePhase = 0;
  let lastElapsed = 0;

  return {
    group,
    headAnchorWorld,
    getTargetWorldPosition: (out: THREE.Vector3) => {
      out.set(group.position.x, group.position.y + 0.82, group.position.z);
      return out;
    },
    update: (elapsedTime: number, pose?: CocoRenderPose) => {
      const dt = Math.max(0, Math.min(elapsedTime - lastElapsed, 0.1));
      lastElapsed = elapsedTime;

      const mode: CocoPoseMode = pose?.poseMode ?? 'observe';
      const speedNorm = pose?.speedNormalized ?? 0;

      if (pose) {
        group.position.set(pose.x, pose.y, pose.z);
        group.rotation.y = pose.headingRad;
      }

      if (mode === 'walk' && speedNorm > 0.05) {
        walkCyclePhase += dt * (7.5 + speedNorm * 4.5);
        const swing = Math.sin(walkCyclePhase);
        const bounce = Math.abs(Math.sin(walkCyclePhase)) * 0.055 * speedNorm;

        bodyRoot.position.y = THREE.MathUtils.lerp(bodyRoot.position.y, bounce, 0.35);
        bodyRoot.rotation.x = THREE.MathUtils.lerp(bodyRoot.rotation.x, 0.08 * speedNorm, 0.2);

        legPivots[0].rotation.x = swing * 0.62 * speedNorm;
        legPivots[1].rotation.x = -swing * 0.62 * speedNorm;
        armPivots[0].rotation.x = -swing * 0.52 * speedNorm;
        armPivots[1].rotation.x = swing * 0.52 * speedNorm;

        torso.scale.y = 1.15 + Math.sin(walkCyclePhase * 2) * 0.025;
        headPivot.rotation.y = pose?.lookYawOffset ?? 0;
        headPivot.rotation.x = 0.04;
        tail.rotation.y = Math.sin(elapsedTime * 4.2) * 0.24;
      } else if (mode === 'rest') {
        bodyRoot.position.y = THREE.MathUtils.lerp(bodyRoot.position.y, -0.1, 0.15);
        bodyRoot.rotation.x = THREE.MathUtils.lerp(bodyRoot.rotation.x, 0.05, 0.15);

        // Pernas dobradas para frente em postura sentada de descanso
        legPivots[0].rotation.x = THREE.MathUtils.lerp(legPivots[0].rotation.x, -1.15, 0.15);
        legPivots[1].rotation.x = THREE.MathUtils.lerp(legPivots[1].rotation.x, -1.15, 0.15);
        armPivots[0].rotation.x = THREE.MathUtils.lerp(armPivots[0].rotation.x, -0.35, 0.15);
        armPivots[1].rotation.x = THREE.MathUtils.lerp(armPivots[1].rotation.x, -0.35, 0.15);

        torso.scale.y = 1.13 + Math.sin(elapsedTime * 1.4) * 0.028;
        headPivot.rotation.y = pose?.lookYawOffset ?? Math.sin(elapsedTime * 0.5) * 0.12;
        headPivot.rotation.x = 0.12 + Math.sin(elapsedTime * 0.9) * 0.03;
        tail.rotation.y = Math.sin(elapsedTime * 0.9) * 0.08;
        // Noite de verdade: olhinhos pesando de sono no descanso.
        const eyeTarget = pose?.isNight ? 0.22 : 0.55;
        eyeMeshes.forEach((eye) => {
          eye.scale.y = THREE.MathUtils.lerp(eye.scale.y, eyeTarget, 0.08);
        });
      } else if (pose?.socialActivity === 'drawing') {
        // Desenhando na mesa: sentadinho, inclinado pro papel, patinha
        // riscando em vaivém e corpinho balançando como quem capricha.
        const scribble = Math.sin(elapsedTime * 7.3);
        bodyRoot.position.y = THREE.MathUtils.lerp(bodyRoot.position.y, -0.08, 0.15);
        bodyRoot.rotation.x = THREE.MathUtils.lerp(bodyRoot.rotation.x, 0.22, 0.15);
        bodyRoot.rotation.z = Math.sin(elapsedTime * 2.1) * 0.05;
        legPivots[0].rotation.x = THREE.MathUtils.lerp(legPivots[0].rotation.x, -1.05, 0.15);
        legPivots[1].rotation.x = THREE.MathUtils.lerp(legPivots[1].rotation.x, -1.05, 0.15);
        armPivots[0].rotation.x = -0.85 + scribble * 0.28;
        armPivots[1].rotation.x = THREE.MathUtils.lerp(armPivots[1].rotation.x, -0.55, 0.15);
        torso.scale.y = 1.14 + Math.sin(elapsedTime * 3.6) * 0.018;
        headPivot.rotation.y = Math.sin(elapsedTime * 1.7) * 0.14;
        headPivot.rotation.x = 0.34 + Math.sin(elapsedTime * 7.3) * 0.03;
        tail.rotation.y = Math.sin(elapsedTime * 2.6) * 0.18;
        eyeMeshes.forEach((eye) => {
          eye.scale.y = THREE.MathUtils.lerp(eye.scale.y, 0.8, 0.15);
        });
      } else if (pose?.socialActivity === 'jazz') {
        // Ouvindo jazz: balança no ritmo, olhinhos fechados.
        const sway = Math.sin(elapsedTime * 2.4);
        bodyRoot.position.y = Math.abs(Math.sin(elapsedTime * 2.4)) * 0.035;
        bodyRoot.rotation.x = THREE.MathUtils.lerp(bodyRoot.rotation.x, 0, 0.2);
        bodyRoot.rotation.z = sway * 0.09;
        legPivots[0].rotation.x = THREE.MathUtils.lerp(legPivots[0].rotation.x, 0.06, 0.2);
        legPivots[1].rotation.x = THREE.MathUtils.lerp(legPivots[1].rotation.x, -0.04, 0.2);
        armPivots[0].rotation.x = Math.sin(elapsedTime * 2.4 + 0.6) * 0.35;
        armPivots[1].rotation.x = Math.sin(elapsedTime * 2.4 + Math.PI + 0.6) * 0.35;
        torso.scale.y = 1.15 + Math.sin(elapsedTime * 4.8) * 0.02;
        headPivot.rotation.y = sway * 0.18;
        headPivot.rotation.x = 0.08 + Math.sin(elapsedTime * 2.4) * 0.05;
        tail.rotation.y = Math.sin(elapsedTime * 2.4) * 0.3;
        eyeMeshes.forEach((eye) => {
          eye.scale.y = THREE.MathUtils.lerp(eye.scale.y, 0.16, 0.18);
        });
      } else {
        // Modo observando: postura atenta e curiosa
        bodyRoot.position.y = THREE.MathUtils.lerp(bodyRoot.position.y, 0, 0.2);
        bodyRoot.rotation.x = THREE.MathUtils.lerp(bodyRoot.rotation.x, 0, 0.2);
        bodyRoot.rotation.z = THREE.MathUtils.lerp(bodyRoot.rotation.z, 0, 0.2);
        eyeMeshes.forEach((eye) => {
          eye.scale.y = THREE.MathUtils.lerp(eye.scale.y, 1, 0.18);
        });

        legPivots[0].rotation.x = THREE.MathUtils.lerp(legPivots[0].rotation.x, 0.06, 0.2);
        legPivots[1].rotation.x = THREE.MathUtils.lerp(legPivots[1].rotation.x, -0.04, 0.2);
        armPivots[0].rotation.x = THREE.MathUtils.lerp(armPivots[0].rotation.x, -0.22, 0.2);
        armPivots[1].rotation.x = THREE.MathUtils.lerp(armPivots[1].rotation.x, -0.18, 0.2);

        torso.scale.y = 1.15 + Math.sin(elapsedTime * 2.2) * 0.025;
        headPivot.rotation.y =
          pose?.lookYawOffset ?? Math.sin(elapsedTime * 0.85) * 0.24;
        headPivot.rotation.x = Math.sin(elapsedTime * 1.1) * 0.06 - 0.05;
        tail.rotation.y = Math.sin(elapsedTime * 1.6) * 0.14;
      }

      headAnchorWorld.set(
        group.position.x,
        group.position.y + (mode === 'rest' ? 1.38 : 1.52),
        group.position.z,
      );
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
