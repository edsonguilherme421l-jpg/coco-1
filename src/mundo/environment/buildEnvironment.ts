import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CameraFilterPreset, CircadianPhase } from '../types';

export interface EnvironmentSystem {
  update: (
    elapsedTime: number,
    delta: number,
    targetPhase: CircadianPhase,
    filterPreset: CameraFilterPreset,
  ) => { nightFactor: number };
  dispose: () => void;
}

export function buildEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): EnvironmentSystem {
  // Mapa de ambiente procedural para reflexos PBR consistentes na água e metais
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRenderTarget.texture;
  pmremGenerator.dispose();

  const dayBgColor = new THREE.Color('#cce6d8');
  const nightBgColor = new THREE.Color('#142030');
  const warmBgColor = new THREE.Color('#edd2b4');
  const currentBgColor = dayBgColor.clone();

  scene.background = currentBgColor;
  const fog = new THREE.FogExp2(currentBgColor.getHex(), 0.021);
  scene.fog = fog;

  // Luz hemisférica céu/solo
  const hemiLight = new THREE.HemisphereLight('#dff5ff', '#5d4732', 0.85);
  hemiLight.position.set(0, 30, 0);
  scene.add(hemiLight);

  // Luz direcional principal (Sol / Lua) com sombra suave otimizada
  const keyLight = new THREE.DirectionalLight('#fff1d4', 1.65);
  keyLight.position.set(16, 22, 12);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 65;
  const shadowBounds = 22;
  keyLight.shadow.camera.left = -shadowBounds;
  keyLight.shadow.camera.right = shadowBounds;
  keyLight.shadow.camera.top = shadowBounds;
  keyLight.shadow.camera.bottom = -shadowBounds;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  // Luz de preenchimento suave do lado oposto
  const rimLight = new THREE.DirectionalLight('#9ed4b8', 0.45);
  rimLight.position.set(-14, 10, -14);
  scene.add(rimLight);

  // Partículas discretas (pólen diurno / vaga-lumes dourados à noite)
  const fireflyCount = 78;
  const fireflyGeo = new THREE.BufferGeometry();
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflyBase: Array<{ x: number; y: number; z: number; speed: number; phase: number }> = [];

  for (let i = 0; i < fireflyCount; i++) {
    const angle = (i / fireflyCount) * Math.PI * 2 + (i % 5) * 0.4;
    const radius = 1.6 + ((i * 7) % 13);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = 0.7 + ((i * 3) % 7) * 0.35;
    fireflyBase.push({
      x,
      y,
      z,
      speed: 0.7 + (i % 4) * 0.25,
      phase: i * 1.13,
    });
    fireflyPositions[i * 3] = x;
    fireflyPositions[i * 3 + 1] = y;
    fireflyPositions[i * 3 + 2] = z;
  }

  fireflyGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(fireflyPositions, 3),
  );

  // Textura circular suave gerada em Canvas 2D (sem dependência de arquivo externo)
  const particleCanvas = document.createElement('canvas');
  particleCanvas.width = 32;
  particleCanvas.height = 32;
  const ctx = particleCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255, 240, 145, 1)');
    grad.addColorStop(0.45, 'rgba(255, 210, 80, 0.7)');
    grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  const particleTex = new THREE.CanvasTexture(particleCanvas);
  particleTex.colorSpace = THREE.SRGBColorSpace;

  const fireflyMat = new THREE.PointsMaterial({
    map: particleTex,
    color: '#ffe378',
    size: 0.42,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.name = 'VagalumesEParticulas';
  scene.add(fireflies);

  let currentNightFactor = 0;
  const dayKeyColor = new THREE.Color('#fff1d4');
  const nightKeyColor = new THREE.Color('#7ca8e8');
  const dayHemiSky = new THREE.Color('#dff5ff');
  const nightHemiSky = new THREE.Color('#2d4a72');
  const dayHemiGround = new THREE.Color('#5d4732');
  const nightHemiGround = new THREE.Color('#1c2620');

  return {
    update: (
      elapsedTime: number,
      delta: number,
      targetPhase: CircadianPhase,
      filterPreset: CameraFilterPreset,
    ) => {
      const targetNight = targetPhase === 'night' ? 1 : 0;
      currentNightFactor = THREE.MathUtils.damp(
        currentNightFactor,
        targetNight,
        3.2,
        delta,
      );

      const baseTargetBg =
        filterPreset === 'warm-sunlight' && targetPhase !== 'night'
          ? warmBgColor
          : dayBgColor;
      currentBgColor.copy(baseTargetBg).lerp(nightBgColor, currentNightFactor);
      fog.color.copy(currentBgColor);
      fog.density = THREE.MathUtils.lerp(0.02, 0.029, currentNightFactor);

      // Posição solar/lunar e temperatura de cor
      keyLight.position.set(
        THREE.MathUtils.lerp(16, -12, currentNightFactor),
        THREE.MathUtils.lerp(22, 17, currentNightFactor),
        THREE.MathUtils.lerp(12, -10, currentNightFactor),
      );
      keyLight.color.copy(dayKeyColor).lerp(nightKeyColor, currentNightFactor);
      keyLight.intensity = THREE.MathUtils.lerp(1.65, 0.22, currentNightFactor);

      hemiLight.color.copy(dayHemiSky).lerp(nightHemiSky, currentNightFactor);
      hemiLight.groundColor
        .copy(dayHemiGround)
        .lerp(nightHemiGround, currentNightFactor);
      hemiLight.intensity = THREE.MathUtils.lerp(0.85, 0.16, currentNightFactor);
      // Noite de verdade: preenchimento também dorme, sem apagar o bosque.
      rimLight.intensity = THREE.MathUtils.lerp(0.45, 0.08, currentNightFactor);
      // O mapa de ambiente (reflexos) também escurece, senão ele segura
      // o bosque claro mesmo com as luzes baixas.
      scene.environmentIntensity = THREE.MathUtils.lerp(
        1,
        0.1,
        currentNightFactor,
      );

      const baseExposure =
        filterPreset === 'warm-sunlight'
          ? 1.18
          : filterPreset === 'firefly-glow'
            ? 1.06
            : 1.08;
      // À noite a exposição baixa de leve: escuro de verdade, mas legível
      // no celular (lanterna e vagalumes seguram os pontos de luz).
      renderer.toneMappingExposure = THREE.MathUtils.lerp(
        baseExposure,
        0.88,
        currentNightFactor,
      );

      // Vagalumes visíveis sutilmente perto do riacho de dia e intensos à noite
      const baseFireflyOpacity =
        filterPreset === 'firefly-glow' ? 0.85 : 0.35;
      fireflyMat.opacity =
        THREE.MathUtils.lerp(baseFireflyOpacity, 1.0, currentNightFactor) *
        (0.86 + Math.sin(elapsedTime * 3.1) * 0.14);
      // Noite de verdade: vagalumes maiores e bem acesos (pontinhos leves,
      // sem luz dinâmica pesada — continua leve no celular).
      fireflyMat.size = THREE.MathUtils.lerp(0.32, 0.72, currentNightFactor);

      const pos = fireflyGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fireflyCount; i++) {
        const b = fireflyBase[i];
        const t = elapsedTime * b.speed + b.phase;
        pos.setXYZ(
          i,
          b.x + Math.sin(t * 0.9) * 0.65,
          b.y + Math.sin(t * 1.4) * 0.32,
          b.z + Math.cos(t * 0.8) * 0.65,
        );
      }
      pos.needsUpdate = true;

      return { nightFactor: currentNightFactor };
    },
    dispose: () => {
      envRenderTarget.dispose();
      fireflyGeo.dispose();
      fireflyMat.dispose();
      particleTex.dispose();
      scene.remove(hemiLight, keyLight, rimLight, fireflies);
    },
  };
}
