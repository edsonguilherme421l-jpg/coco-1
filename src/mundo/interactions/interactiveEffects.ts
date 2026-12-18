import * as THREE from 'three';

/**
 * Efeitos leves dos interativos da Fase 1: pétalas ao tocar na planta,
 * ondinhas ao tocar no riacho e faíscas suaves na lanterna.
 * Sem texturas novas: só pontos coloridos e anéis translúcidos,
 * reaproveitados em pool pra não pesar no celular.
 */

const MAX_PETALS = 260;
const MAX_RIPPLES = 14;

interface PetalParticle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  swayPhase: number;
}

interface RippleRing {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  delay: number;
  active: boolean;
}

export interface InteractiveEffectsSystem {
  group: THREE.Group;
  spawnPetals: (point: THREE.Vector3, palette?: string[]) => void;
  spawnSparkles: (point: THREE.Vector3) => void;
  spawnRipple: (point: THREE.Vector3) => void;
  update: (realDeltaSeconds: number) => void;
  dispose: () => void;
}

export function buildInteractiveEffects(): InteractiveEffectsSystem {
  const group = new THREE.Group();
  group.name = 'EfeitosInterativos';

  // --- Pétalas / faíscas (Points em pool) ---
  const petalPositions = new Float32Array(MAX_PETALS * 3);
  const petalColors = new Float32Array(MAX_PETALS * 3);
  for (let i = 0; i < MAX_PETALS; i++) {
    petalPositions[i * 3 + 1] = -999;
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPositions, 3));
  petalGeo.setAttribute('color', new THREE.BufferAttribute(petalColors, 3));
  const petalMat = new THREE.PointsMaterial({
    size: 0.17,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const petals = new THREE.Points(petalGeo, petalMat);
  petals.frustumCulled = false;
  petals.name = 'PetalasInterativas';
  group.add(petals);

  const particles: PetalParticle[] = Array.from({ length: MAX_PETALS }, () => ({
    life: 0,
    maxLife: 1,
    vx: 0,
    vy: 0,
    vz: 0,
    swayPhase: 0,
  }));
  let petalCursor = 0;
  const tempColor = new THREE.Color();

  const spawnBurst = (
    point: THREE.Vector3,
    count: number,
    palette: string[],
    speed: number,
    lift: number,
    gravityLife: [number, number],
  ) => {
    for (let n = 0; n < count; n++) {
      const i = petalCursor;
      petalCursor = (petalCursor + 1) % MAX_PETALS;
      const p = particles[i];
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * 0.42;
      petalPositions[i * 3] = point.x + Math.cos(angle) * radius;
      petalPositions[i * 3 + 1] = point.y + Math.random() * 0.35;
      petalPositions[i * 3 + 2] = point.z + Math.sin(angle) * radius;
      p.vx = Math.cos(angle) * speed * (0.4 + Math.random() * 0.8);
      p.vz = Math.sin(angle) * speed * (0.4 + Math.random() * 0.8);
      p.vy = lift * (0.55 + Math.random() * 0.9);
      p.maxLife = gravityLife[0] + Math.random() * (gravityLife[1] - gravityLife[0]);
      p.life = p.maxLife;
      p.swayPhase = Math.random() * Math.PI * 2;
      tempColor.set(palette[n % palette.length]);
      petalColors[i * 3] = tempColor.r;
      petalColors[i * 3 + 1] = tempColor.g;
      petalColors[i * 3 + 2] = tempColor.b;
    }
    petalGeo.attributes.position.needsUpdate = true;
    petalGeo.attributes.color.needsUpdate = true;
  };

  // --- Ondinhas do riacho (anéis em pool) ---
  const rippleGeo = new THREE.RingGeometry(0.34, 0.5, 40);
  const ripples: RippleRing[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#dff3e8',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.name = 'OndinhaDoRiacho';
    group.add(mesh);
    ripples.push({ mesh, age: 0, delay: 0, active: false });
  }
  let rippleCursor = 0;

  return {
    group,
    spawnPetals: (point, palette = ['#f6c6d9', '#fff1d6', '#b7d99a', '#e88ca0']) => {
      spawnBurst(point, 38, palette, 0.7, 1.0, [1.3, 2.2]);
    },
    spawnSparkles: (point) => {
      spawnBurst(point, 18, ['#ffd98a', '#ffb45e', '#fff3c4'], 0.35, 0.55, [0.7, 1.2]);
    },
    spawnRipple: (point) => {
      // Dois anéis defasados dão a sensação de onda se abrindo.
      for (let k = 0; k < 2; k++) {
        const ring = ripples[rippleCursor];
        rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
        ring.active = true;
        ring.age = 0;
        ring.delay = k * 0.28;
        ring.mesh.visible = true;
        ring.mesh.position.set(point.x, point.y, point.z);
        ring.mesh.scale.setScalar(0.35);
        ring.mesh.material.opacity = 0;
      }
    },
    update: (realDeltaSeconds) => {
      const dt = Math.min(Math.max(realDeltaSeconds, 0), 0.08);
      if (dt <= 0) return;

      let petalsChanged = false;
      for (let i = 0; i < MAX_PETALS; i++) {
        const p = particles[i];
        if (p.life <= 0) continue;
        p.life -= dt;
        petalsChanged = true;
        if (p.life <= 0) {
          petalPositions[i * 3 + 1] = -999;
          continue;
        }
        p.vy -= dt * 1.15; // gravidade suave de pétala
        p.vx *= 1 - dt * 1.4;
        p.vz *= 1 - dt * 1.4;
        const sway = Math.sin(p.swayPhase + p.life * 6) * dt * 0.35;
        petalPositions[i * 3] += p.vx * dt + sway;
        petalPositions[i * 3 + 1] += p.vy * dt;
        petalPositions[i * 3 + 2] += p.vz * dt + sway * 0.6;
      }
      if (petalsChanged) {
        petalGeo.attributes.position.needsUpdate = true;
      }

      for (const ring of ripples) {
        if (!ring.active) continue;
        ring.age += dt;
        const t = (ring.age - ring.delay) / 1.5;
        if (t < 0) continue;
        if (t >= 1) {
          ring.active = false;
          ring.mesh.visible = false;
          ring.mesh.material.opacity = 0;
          continue;
        }
        const eased = 1 - Math.pow(1 - t, 2);
        ring.mesh.scale.setScalar(0.35 + eased * 3.4);
        ring.mesh.material.opacity = 0.85 * (1 - t);
      }
    },
    dispose: () => {
      petalGeo.dispose();
      petalMat.dispose();
      rippleGeo.dispose();
      ripples.forEach((r) => r.mesh.material.dispose());
    },
  };
}
