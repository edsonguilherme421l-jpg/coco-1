import * as THREE from 'three';

export interface BoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

export interface CylinderCollider {
  id: string;
  x: number;
  z: number;
  radius: number;
  maxY: number;
}

export const WORLD_HALF_EXTENT = 36;
export const WATER_LEVEL = -0.32;

/**
 * Curva central do riacho atravessando o cenário do nordeste ao sudoeste.
 */
export function getRiverCenterX(z: number): number {
  return Math.sin(z * 0.14) * 3.2 + z * -0.22 + 0.6;
}

export function getRiverHalfWidth(z: number): number {
  return 2.15 + Math.sin(z * 0.27 + 0.8) * 0.35;
}

export function getRiverDistance(x: number, z: number): number {
  const cx = getRiverCenterX(z);
  return Math.abs(x - cx);
}

/**
 * Máscara [0..1] indicando proximidade do leito do rio (1 = centro do canal).
 */
export function getRiverFactor(x: number, z: number): number {
  const dist = getRiverDistance(x, z);
  const hw = getRiverHalfWidth(z);
  if (dist >= hw + 1.8) return 0;
  if (dist <= hw * 0.6) return 1;
  const t = (dist - hw * 0.6) / (hw + 1.8 - hw * 0.6);
  return 1 - THREE.MathUtils.smoothstep(t, 0, 1);
}

/**
 * Máscara [0..1] para a clareira central ao redor do riacho, cabana e ponte.
 */
export function getClearingFactor(x: number, z: number): number {
  const dist = Math.hypot(x + 0.5, z + 0.5);
  return 1 - THREE.MathUtils.smoothstep(dist, 7.5, 16.5);
}

/**
 * Máscara [0..1] para os caminhos naturais de terra batida.
 */
export function getPathFactor(x: number, z: number): number {
  // Caminho 1: Cabana (-6.5, -4.8) até a Ponte (0.8, 0.4)
  const path1Dist = distanceToSegment2D(x, z, -5.2, -3.0, 0.8, 0.4);
  // Caminho 2: Ponte (0.8, 0.4) até Trilha Leste (11.5, 6.2)
  const path2Dist = distanceToSegment2D(x, z, 0.8, 0.4, 11.5, 6.2);
  // Caminho 3: Ramal sul da ponte até clareira dos cogumelos (5.5, 8.8)
  const path3Dist = distanceToSegment2D(x, z, 5.2, 2.8, 4.5, 9.5);

  const minDist = Math.min(path1Dist, path2Dist, path3Dist);
  if (minDist > 1.35) return 0;
  return 1 - THREE.MathUtils.smoothstep(minDist, 0.35, 1.35);
}

function distanceToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq === 0) return Math.hypot(px - ax, pz - az);
  const t = THREE.MathUtils.clamp(
    ((px - ax) * abx + (pz - az) * abz) / lenSq,
    0,
    1,
  );
  const projX = ax + t * abx;
  const projZ = az + t * abz;
  return Math.hypot(px - projX, pz - projZ);
}

/**
 * Altura determinística do terreno Low Poly.
 * Mantém a clareira suave, cria platôs nivelados para a cabana e cabeceiras da ponte,
 * e garante canal contínuo do rio abaixo da linha d'água com margens firmes acima dela.
 */
export function getTerrainHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Ondulações naturais suaves fora da clareira central
  const rollingHills =
    Math.sin(x * 0.17) * Math.cos(z * 0.15) * 0.85 +
    Math.sin(x * 0.33 + 1.2) * Math.sin(z * 0.29) * 0.35;

  // Elevação gradual nas bordas externas, reduzida no corredor do rio para a água fluir até a borda
  const riverDist = getRiverDistance(x, z);
  const hw = getRiverHalfWidth(z);
  const riverCorridorSuppress = 1 - THREE.MathUtils.smoothstep(riverDist, hw, hw + 5.5);
  const perimeterRise =
    THREE.MathUtils.smoothstep(distFromCenter, 15, 34) *
    3.4 *
    (1 - riverCorridorSuppress * 0.92);

  // Clareira central nivelada suavemente para cabana, ponte e exploração
  const clearingFlatten = getClearingFactor(x, z);
  let baseHeight =
    rollingHills * (1 - clearingFlatten * 0.72) + perimeterRise;

  // Platô nivelado sob a Cabana (-6.5, -4.8) para evitar cantos flutuando
  const cabinDist = Math.hypot(x + 6.5, z + 4.8);
  const cabinPlateau = 1 - THREE.MathUtils.smoothstep(cabinDist, 3.0, 5.4);
  baseHeight = THREE.MathUtils.lerp(baseHeight, 0.06, cabinPlateau);

  // Cabeceiras da ponte (z = 0.4) niveladas nas duas margens para encaixe exato das rampas
  const bridgeApproachX = Math.abs(x - getRiverCenterX(0.4));
  const bridgeApproachZ = Math.abs(z - 0.4);
  if (bridgeApproachZ < 3.4 && bridgeApproachX > hw + 0.5 && bridgeApproachX < 6.4) {
    const zWeight = 1 - THREE.MathUtils.smoothstep(bridgeApproachZ, 1.4, 3.4);
    const xWeight =
      THREE.MathUtils.smoothstep(bridgeApproachX, hw + 0.5, hw + 1.4) *
      (1 - THREE.MathUtils.smoothstep(bridgeApproachX, 4.4, 6.4));
    baseHeight = THREE.MathUtils.lerp(baseHeight, 0.12, zWeight * xWeight);
  }

  // Margem firme acima da água antes de descer ao canal, evitando água flutuando em baixadas
  const bankGuard =
    THREE.MathUtils.smoothstep(riverDist, hw + 0.4, hw + 1.6) *
    (1 - THREE.MathUtils.smoothstep(riverDist, hw + 1.8, hw + 4.0));
  if (bankGuard > 0) {
    baseHeight = THREE.MathUtils.lerp(
      baseHeight,
      Math.max(baseHeight, WATER_LEVEL + 0.36),
      bankGuard,
    );
  }

  // Escavação garantida do leito do rio sempre abaixo de WATER_LEVEL (-0.32)
  const riverMask = getRiverFactor(x, z);
  if (riverMask <= 0) return baseHeight;

  const riverBedTarget = WATER_LEVEL - 0.85;
  return THREE.MathUtils.lerp(baseHeight, riverBedTarget, riverMask);
}

/**
 * Colisores básicos de ambiente para evitar que a câmera atravesse cabana ou rochas grandes.
 */
export const STATIC_BOX_COLLIDERS: BoxCollider[] = [
  {
    id: 'cabana-principal',
    minX: -8.9,
    maxX: -4.1,
    minZ: -7.1,
    maxZ: -2.6,
    maxY: 4.4,
  },
];

export const STATIC_CYLINDER_COLLIDERS: CylinderCollider[] = [
  {
    id: 'rocha-clareira-norte',
    x: -1.4,
    z: -4.6,
    radius: 1.75,
    maxY: 2.2,
  },
  {
    id: 'rocha-coco-riacho',
    x: -2.4,
    z: 2.1,
    radius: 1.05,
    maxY: 1.0,
  },
];

/**
 * Ajusta a posição da câmera respeitando terreno e colisores básicos do ambiente.
 */
export function resolveCameraCollisions(
  camPos: THREE.Vector3,
  minGroundClearance = 1.15,
): void {
  // Limite horizontal do mundo para não sair da floresta
  camPos.x = THREE.MathUtils.clamp(camPos.x, -28, 28);
  camPos.z = THREE.MathUtils.clamp(camPos.z, -28, 28);

  // Colisão com caixas (cabana)
  for (const box of STATIC_BOX_COLLIDERS) {
    const pad = 0.65;
    if (
      camPos.x > box.minX - pad &&
      camPos.x < box.maxX + pad &&
      camPos.z > box.minZ - pad &&
      camPos.z < box.maxZ + pad &&
      camPos.y < box.maxY + 0.5
    ) {
      const dxMin = Math.abs(camPos.x - (box.minX - pad));
      const dxMax = Math.abs(box.maxX + pad - camPos.x);
      const dzMin = Math.abs(camPos.z - (box.minZ - pad));
      const dzMax = Math.abs(box.maxZ + pad - camPos.z);
      const minEdge = Math.min(dxMin, dxMax, dzMin, dzMax);

      if (minEdge === dxMin) camPos.x = box.minX - pad;
      else if (minEdge === dxMax) camPos.x = box.maxX + pad;
      else if (minEdge === dzMin) camPos.z = box.minZ - pad;
      else camPos.z = box.maxZ + pad;
    }
  }

  // Colisão com cilindros (rochas grandes)
  for (const cyl of STATIC_CYLINDER_COLLIDERS) {
    if (camPos.y < cyl.maxY + 0.4) {
      const dx = camPos.x - cyl.x;
      const dz = camPos.z - cyl.z;
      const dist = Math.hypot(dx, dz);
      const minDist = cyl.radius + 0.5;
      if (dist < minDist && dist > 0.001) {
        const push = minDist / dist;
        camPos.x = cyl.x + dx * push;
        camPos.z = cyl.z + dz * push;
      }
    }
  }

  // Nunca ficar abaixo do terreno ou da superfície da água
  const floorY = Math.max(getTerrainHeight(camPos.x, camPos.z), WATER_LEVEL);
  if (camPos.y < floorY + minGroundClearance) {
    camPos.y = floorY + minGroundClearance;
  }
}
