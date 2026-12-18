import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import { normalizeGlbModel } from '../assets/assetLoader';
import { getRiverCenterX, getTerrainHeight } from '../terrain/terrainMath';
import { setBridgeSurfaceProfile } from '../navigation/worldNavigation';

export interface StructuresSystem {
  group: THREE.Group;
  cabinPointLight: THREE.PointLight;
  /** Acende/apaga a lanterna da cabana; devolve o novo estado. */
  toggleLantern: () => boolean;
  isLanternOn: () => boolean;
  /** Posição mundial da lanterna (pra faíscas e captura). */
  getLanternWorldPosition: (target: THREE.Vector3) => THREE.Vector3;
  replaceCabinWithGlb: (cabinScene: THREE.Group) => void;
  replaceBridgeWithGlb: (bridgeScene: THREE.Group) => void;
  update: (elapsedTime: number, nightFactor: number) => void;
  dispose: () => void;
}

export function buildStructures(
  materials: LowPolyPaletteMaterials,
): StructuresSystem {
  const group = new THREE.Group();
  group.name = 'EstruturasDaFloresta';

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometriesToDispose.push(g);
    return g;
  };

  // -------------------------------------------------------
  // 1. CABANA DE MADEIRA (Grupo composto em Low Poly / GLB)
  // -------------------------------------------------------
  const cabinGroup = new THREE.Group();
  cabinGroup.name = 'CabanaDosTroncos';
  const cabinX = -6.5;
  const cabinZ = -4.8;
  const cabinY = getTerrainHeight(cabinX, cabinZ) - 0.04;
  cabinGroup.position.set(cabinX, cabinY, cabinZ);
  cabinGroup.rotation.y = 0.56;

  const proceduralCabinGroup = new THREE.Group();
  proceduralCabinGroup.name = 'CabanaProceduralFallback';
  cabinGroup.add(proceduralCabinGroup);

  // Fundação de pedra
  const foundationGeo = trackGeo(new THREE.BoxGeometry(4.1, 0.42, 3.5));
  const foundation = new THREE.Mesh(foundationGeo, materials.stone);
  foundation.position.y = 0.14;
  foundation.castShadow = true;
  foundation.receiveShadow = true;
  proceduralCabinGroup.add(foundation);

  // Paredes de troncos empilhados
  const logGeoLong = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 3.85, 7));
  const logGeoShort = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 3.25, 7));

  for (let row = 0; row < 5; row++) {
    const y = 0.46 + row * 0.34;
    const frontLog = new THREE.Mesh(logGeoLong, materials.woodWarm);
    frontLog.rotation.z = Math.PI / 2;
    frontLog.position.set(0, y, 1.48);
    frontLog.castShadow = true;
    frontLog.receiveShadow = true;

    const backLog = new THREE.Mesh(logGeoLong, materials.woodWarm);
    backLog.rotation.z = Math.PI / 2;
    backLog.position.set(0, y, -1.48);
    backLog.castShadow = true;
    backLog.receiveShadow = true;

    const leftLog = new THREE.Mesh(logGeoShort, materials.woodDark);
    leftLog.rotation.x = Math.PI / 2;
    leftLog.position.set(-1.72, y + 0.04, 0);
    leftLog.castShadow = true;
    leftLog.receiveShadow = true;

    const rightLog = new THREE.Mesh(logGeoShort, materials.woodDark);
    rightLog.rotation.x = Math.PI / 2;
    rightLog.position.set(1.72, y + 0.04, 0);
    rightLog.castShadow = true;
    rightLog.receiveShadow = true;

    proceduralCabinGroup.add(frontLog, backLog, leftLog, rightLog);
  }

  // Corpo interno de madeira para vedação sólida
  const bodyCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.38, 1.75, 2.86)),
    materials.woodDark,
  );
  bodyCore.position.y = 1.15;
  bodyCore.castShadow = true;
  bodyCore.receiveShadow = true;
  proceduralCabinGroup.add(bodyCore);

  // Empena frontal e traseira triangular (ExtrudeGeometry)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-1.82, 0);
  gableShape.lineTo(1.82, 0);
  gableShape.lineTo(0, 1.35);
  gableShape.closePath();

  const gableGeo = trackGeo(
    new THREE.ExtrudeGeometry(gableShape, {
      depth: 2.95,
      bevelEnabled: false,
    }),
  );
  gableGeo.translate(0, 0, -1.475);
  const gableMesh = new THREE.Mesh(gableGeo, materials.woodWarm);
  gableMesh.position.y = 1.98;
  gableMesh.castShadow = true;
  gableMesh.receiveShadow = true;
  proceduralCabinGroup.add(gableMesh);

  // Telhado inclinado com beirais e ripas
  const roofSlopeGeo = trackGeo(new THREE.BoxGeometry(2.65, 0.18, 3.7));
  const leftRoof = new THREE.Mesh(roofSlopeGeo, materials.woodRoof);
  leftRoof.position.set(-1.02, 2.66, 0);
  leftRoof.rotation.z = 0.64;
  leftRoof.castShadow = true;
  leftRoof.receiveShadow = true;

  const rightRoof = new THREE.Mesh(roofSlopeGeo, materials.woodRoof);
  rightRoof.position.set(1.02, 2.66, 0);
  rightRoof.rotation.z = -0.64;
  rightRoof.castShadow = true;
  rightRoof.receiveShadow = true;

  const ridgeBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.24, 3.8)),
    materials.woodDark,
  );
  ridgeBeam.position.set(0, 3.4, 0);
  ridgeBeam.castShadow = true;
  proceduralCabinGroup.add(leftRoof, rightRoof, ridgeBeam);

  // Porta frontal e batente
  const door = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.78, 1.32, 0.14)),
    materials.woodDark,
  );
  door.position.set(0.32, 1.0, 1.56);
  proceduralCabinGroup.add(door);

  // Janelas iluminadas (frontal e lateral)
  const frontWindow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.62, 0.56, 0.1)),
    materials.windowGlow,
  );
  frontWindow.position.set(-0.78, 1.32, 1.54);

  const atticWindow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.1)),
    materials.windowGlow,
  );
  atticWindow.position.set(0, 2.48, 1.48);

  const sideWindow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.1, 0.56, 0.64)),
    materials.windowGlow,
  );
  sideWindow.position.set(1.78, 1.32, 0.2);

  proceduralCabinGroup.add(frontWindow, atticWindow, sideWindow);

  // Lanterna pendurada + PointLight aconchegante.
  // Grupo próprio, fora do fallback procedural: continua visível e
  // clicável quando a cabana GLB substitui a procedural.
  const lanternGroup = new THREE.Group();
  lanternGroup.name = 'LanternaDaCabana';
  lanternGroup.position.set(2.45, 1.3, 2.3);

  // Poste de madeira no quintal da cabana: visível e clicável de qualquer
  // ângulo, sem ficar escondida atrás do telhado do modelo GLB.
  const lanternPost = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 1.5, 6)),
    materials.woodDark,
  );
  lanternPost.position.set(0, -0.72, 0);
  lanternPost.castShadow = true;
  const lanternArm = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.08, 0.08)),
    materials.woodDark,
  );
  lanternArm.position.set(-0.14, 0.16, 0);

  const lanternBody = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.27, 0)),
    materials.lanternGlow,
  );
  lanternBody.castShadow = true;

  // Halo quente translúcido + alvo de toque generoso pro celular.
  const lanternHaloMat = new THREE.MeshBasicMaterial({
    color: '#ffb45e',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const lanternHalo = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.58, 12, 10)),
    lanternHaloMat,
  );
  const lanternHitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const lanternHit = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.72, 8, 6)),
    lanternHitMat,
  );
  lanternHit.name = 'LanternaDaCabana';
  lanternGroup.add(lanternPost, lanternArm, lanternBody, lanternHalo, lanternHit);
  cabinGroup.add(lanternGroup);

  let lanternOn = true;
  let lanternLevel = 1; // 0 apagada .. 1 acesa (transição suave)
  let lastUpdateElapsed = 0;

  const cabinPointLight = new THREE.PointLight('#ffaa44', 1.4, 14, 1.7);
  cabinPointLight.position.set(2.45, 1.35, 2.55);
  cabinGroup.add(cabinPointLight);

  // Chaminé de pedra + fumaça animada
  const chimney = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.56, 1.45, 0.56)),
    materials.stone,
  );
  chimney.position.set(-0.95, 3.25, -0.75);
  chimney.castShadow = true;
  proceduralCabinGroup.add(chimney);

  let smokeOriginX = -0.95;
  let smokeBaseY = 4.05;
  let smokeOriginZ = -0.75;
  const smokePuffs: THREE.Mesh[] = [];
  const puffGeo = trackGeo(new THREE.DodecahedronGeometry(0.24, 0));
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(puffGeo, materials.smokePuff);
    puff.position.set(smokeOriginX, smokeBaseY + 0.1 + i * 0.48, smokeOriginZ);
    cabinGroup.add(puff);
    smokePuffs.push(puff);
  }

  // Pilha de lenha lateral e cerca rústica
  const firewoodGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.85, 6));
  for (let i = 0; i < 5; i++) {
    const log = new THREE.Mesh(firewoodGeo, materials.woodWarm);
    log.rotation.x = Math.PI / 2;
    log.position.set(-2.15 + (i % 3) * 0.21, 0.22 + Math.floor(i / 3) * 0.18, 0.7);
    log.castShadow = true;
    proceduralCabinGroup.add(log);
  }

  // Cerca rústica ao redor da lateral frontal
  const postGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.72, 0.12));
  const railGeo = trackGeo(new THREE.BoxGeometry(1.45, 0.08, 0.06));
  const fenceAnchors = [
    { x: -2.4, z: 2.35, rot: 0.15 },
    { x: 2.35, z: 1.9, rot: -0.35 },
  ];
  for (const f of fenceAnchors) {
    const fGroup = new THREE.Group();
    fGroup.position.set(f.x, 0.1, f.z);
    fGroup.rotation.y = f.rot;
    const p1 = new THREE.Mesh(postGeo, materials.woodDark);
    p1.position.set(-0.62, 0.34, 0);
    const p2 = new THREE.Mesh(postGeo, materials.woodDark);
    p2.position.set(0.62, 0.34, 0);
    const r1 = new THREE.Mesh(railGeo, materials.woodWarm);
    r1.position.set(0, 0.5, 0);
    const r2 = new THREE.Mesh(railGeo, materials.woodWarm);
    r2.position.set(0, 0.24, 0);
    fGroup.add(p1, p2, r1, r2);
    fGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    proceduralCabinGroup.add(fGroup);
  }

  group.add(cabinGroup);

  // -------------------------------------------------------
  // 2. PONTE DE MADEIRA SOBRE O RIACHO (Procedural / GLB)
  // -------------------------------------------------------
  // Até o GLB carregar (ou se ele falhar), quem está na tela é a ponte
  // procedural: a altura caminhável precisa ser a do arco baixo dela.
  setBridgeSurfaceProfile('procedural');

  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'PonteDoRiacho';
  const bridgeZ = 0.4;
  const bridgeX = getRiverCenterX(bridgeZ);
  bridgeGroup.position.set(bridgeX, 0.0, bridgeZ);
  bridgeGroup.rotation.y = 0.22;

  const proceduralBridgeGroup = new THREE.Group();
  proceduralBridgeGroup.name = 'PonteProceduralFallback';
  bridgeGroup.add(proceduralBridgeGroup);

  const plankGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.11, 2.05));
  const plankCount = 9;
  const bridgeSpan = 5.4;

  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1) - 0.5;
    const x = t * bridgeSpan;
    const archY = Math.cos(t * Math.PI) * 0.42;
    const plank = new THREE.Mesh(plankGeo, materials.woodWarm);
    plank.position.set(x, archY, 0);
    plank.rotation.z = -Math.sin(t * Math.PI) * 0.14;
    plank.castShadow = true;
    plank.receiveShadow = true;
    proceduralBridgeGroup.add(plank);
  }

  // Vigas laterais e corrimãos
  const railBeamGeo = trackGeo(new THREE.BoxGeometry(bridgeSpan + 0.5, 0.12, 0.12));
  for (const zSign of [-1, 1]) {
    const sideZ = zSign * 0.98;
    const deckBeam = new THREE.Mesh(railBeamGeo, materials.woodDark);
    deckBeam.position.set(0, 0.24, sideZ);
    deckBeam.castShadow = true;
    proceduralBridgeGroup.add(deckBeam);

    const handRail = new THREE.Mesh(railBeamGeo, materials.woodWarm);
    handRail.position.set(0, 1.02, sideZ);
    handRail.castShadow = true;
    proceduralBridgeGroup.add(handRail);

    for (const px of [-2.4, 0, 2.4]) {
      const post = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.15, 1.25, 0.15)),
        materials.woodDark,
      );
      post.position.set(px, 0.52, sideZ);
      post.castShadow = true;
      proceduralBridgeGroup.add(post);
    }
  }

  group.add(bridgeGroup);

  let glbCabinPivot: THREE.Group | null = null;
  let glbBridgePivot: THREE.Group | null = null;
  let glbBridgeSupports: THREE.Group | null = null;

  return {
    group,
    cabinPointLight,
    toggleLantern: () => {
      lanternOn = !lanternOn;
      return lanternOn;
    },
    isLanternOn: () => lanternOn,
    getLanternWorldPosition: (target: THREE.Vector3) =>
      lanternGroup.getWorldPosition(target),
    replaceCabinWithGlb: (cabinScene: THREE.Group) => {
      if (glbCabinPivot) {
        cabinGroup.remove(glbCabinPivot);
      }
      cabinGroup.remove(proceduralCabinGroup);
      glbCabinPivot = normalizeGlbModel(cabinScene, {
        targetSpan: 4.8,
        matchAxis: 'longest-xz',
      });
      glbCabinPivot.name = 'CabanaGlbModel';
      cabinGroup.add(glbCabinPivot);

      // Reposiciona lanterna e fumaça para a escala do modelo GLB
      lanternGroup.position.set(2.65, 1.35, 2.45);
      cabinPointLight.position.set(2.65, 1.4, 2.7);
      smokeOriginX = -0.35;
      smokeBaseY = 3.25;
      smokeOriginZ = -0.35;
    },
    replaceBridgeWithGlb: (bridgeScene: THREE.Group) => {
      if (glbBridgePivot) {
        bridgeGroup.remove(glbBridgePivot);
      }
      if (glbBridgeSupports) {
        bridgeGroup.remove(glbBridgeSupports);
      }
      bridgeGroup.remove(proceduralBridgeGroup);

      glbBridgePivot = normalizeGlbModel(bridgeScene, {
        targetSpan: 8.6,
        matchAxis: 'longest-xz',
        orientLongestAxisToX: true,
      });
      glbBridgePivot.name = 'PonteGlbModel';
      // Encaixa as rampas nas margens niveladas (+0.12) e afunda os pilares abaixo da linha d'água
      glbBridgePivot.position.y = -0.34;
      bridgeGroup.add(glbBridgePivot);

      // O tabuleiro do GLB é bem mais alto que o da procedural (topo 1.188
      // no centro contra 0.54): avisa a navegação pra o Coco pisar em cima
      // das tábuas em vez de afundar nelas.
      setBridgeSurfaceProfile('glb');

      // Pilares submersos e cabeceiras de pedra conectando a ponte firmemente ao leito e às margens
      glbBridgeSupports = new THREE.Group();
      glbBridgeSupports.name = 'PilaresECabeceirasDaPonte';

      const submergedPierGeo = trackGeo(new THREE.BoxGeometry(0.32, 1.25, 0.32));
      for (const px of [-2.45, -1.05, 1.05, 2.45]) {
        for (const pz of [-1.55, 1.55]) {
          const pier = new THREE.Mesh(submergedPierGeo, materials.woodDark);
          pier.position.set(px, -0.78, pz);
          pier.castShadow = true;
          pier.receiveShadow = true;
          glbBridgeSupports.add(pier);
        }
      }

      const abutmentGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.45, 3.2));
      for (const ax of [-3.95, 3.95]) {
        const abutment = new THREE.Mesh(abutmentGeo, materials.stone);
        // Topo em -0.045, logo abaixo da face inferior da tábua da ponta
        // (-0.032): a pedra apoia a cabeceira sem atravessar o piso.
        abutment.position.set(ax, -0.27, 0);
        abutment.receiveShadow = true;
        abutment.castShadow = true;
        glbBridgeSupports.add(abutment);
      }

      bridgeGroup.add(glbBridgeSupports);
    },
    update: (elapsedTime: number, nightFactor: number) => {
      // Fumaça subindo suavemente da chaminé
      for (let i = 0; i < smokePuffs.length; i++) {
        const puff = smokePuffs[i];
        const phase = (elapsedTime * 0.45 + i * 0.25) % 1;
        puff.position.y = smokeBaseY + phase * 1.9;
        puff.position.x = smokeOriginX + Math.sin(elapsedTime * 1.4 + i) * 0.18;
        puff.position.z = smokeOriginZ;
        const s = 0.65 + phase * 0.75;
        puff.scale.setScalar(s);
        puff.rotation.y = elapsedTime * 0.6 + i;
      }

      // Intensidade da lanterna e janelas cresce ao anoitecer.
      // Apagada pelo toque, a luz some suave e o vidro fica fosco.
      const dt = Math.min(Math.max(elapsedTime - lastUpdateElapsed, 0), 0.08);
      lastUpdateElapsed = elapsedTime;
      const lanternTarget = lanternOn ? 1 : 0;
      lanternLevel +=
        (lanternTarget - lanternLevel) * (1 - Math.exp(-7 * Math.max(dt, 0.016)));
      if (Math.abs(lanternTarget - lanternLevel) < 0.01) {
        lanternLevel = lanternTarget;
      }
      const flicker = Math.sin(elapsedTime * 7.5) * 0.08;
      cabinPointLight.intensity =
        (THREE.MathUtils.lerp(0.8, 3.4, nightFactor) + flicker) * lanternLevel;
      materials.lanternGlow.emissiveIntensity =
        THREE.MathUtils.lerp(0.06, THREE.MathUtils.lerp(0.9, 2.3, nightFactor), lanternLevel);
      lanternHaloMat.opacity = 0.24 * lanternLevel * (0.55 + nightFactor * 0.75);
      const haloPulse = 1 + Math.sin(elapsedTime * 3.2) * 0.05;
      lanternHalo.scale.setScalar(haloPulse);
      materials.windowGlow.emissiveIntensity = THREE.MathUtils.lerp(
        0.65,
        1.85,
        nightFactor,
      );
    },
    dispose: () => {
      lanternHaloMat.dispose();
      lanternHitMat.dispose();
      geometriesToDispose.forEach((geo) => geo.dispose());
      setBridgeSurfaceProfile('procedural');
    },
  };
}
