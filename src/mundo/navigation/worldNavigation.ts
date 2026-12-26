import {
  STATIC_BOX_COLLIDERS,
  STATIC_CYLINDER_COLLIDERS,
  getRiverCenterX,
  getRiverDistance,
  getRiverHalfWidth,
  getTerrainHeight,
} from '../terrain/terrainMath';
import type { NatureLayoutData } from '../builders/buildNature';
import type {
  BoxObstacle,
  CircleObstacle,
  WorldInterestTarget,
  WorldPoint2D,
} from '../../personagem/autonomy/types';

export const EXPLORATION_RADIUS_MAX = 22.5;
export const COCO_BODY_RADIUS = 0.28;

const BRIDGE_Z = 0.4;
const BRIDGE_X = getRiverCenterX(BRIDGE_Z);
const BRIDGE_ROT_Y = 0.22;
const COS_B = Math.cos(BRIDGE_ROT_Y);
const SIN_B = Math.sin(BRIDGE_ROT_Y);

const COCO_ROCK_X = -2.4;
const COCO_ROCK_Z = 2.1;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function worldToBridgeLocal(x: number, z: number): { lx: number; lz: number } {
  const dx = x - BRIDGE_X;
  const dz = z - BRIDGE_Z;
  return {
    lx: dx * COS_B - dz * SIN_B,
    lz: dx * SIN_B + dz * COS_B,
  };
}

export function bridgeLocalToWorld(lx: number, lz: number): WorldPoint2D {
  return {
    x: BRIDGE_X + lx * COS_B + lz * SIN_B,
    z: BRIDGE_Z - lx * SIN_B + lz * COS_B,
  };
}

export function isOnBridgeCorridor(x: number, z: number, halfWidthPad = 0.82): boolean {
  const { lx, lz } = worldToBridgeLocal(x, z);
  return Math.abs(lx) <= 4.15 && Math.abs(lz) <= halfWidthPad;
}

export function isOnBridgeApproachApron(x: number, z: number): boolean {
  const { lx, lz } = worldToBridgeLocal(x, z);
  return Math.abs(lx) <= 4.85 && Math.abs(lz) <= 0.95;
}

/**
 * Qual ponte está visível no mundo. A procedural (fallback enquanto o GLB
 * carrega, ou se ele falhar) tem tabuleiro baixo; o modelo bridge.glb
 * normalizado para span 8.6 tem topo bem mais alto e em degraus.
 * A altura caminhável precisa acompanhar o modelo que está na tela,
 * senão o Coco afunda nas tábuas (GLB) ou flutua sobre elas (fallback).
 */
export type BridgeSurfaceProfile = 'procedural' | 'glb';

let activeBridgeSurfaceProfile: BridgeSurfaceProfile = 'procedural';

export function setBridgeSurfaceProfile(profile: BridgeSurfaceProfile): void {
  activeBridgeSurfaceProfile = profile;
}

export function getBridgeSurfaceProfile(): BridgeSurfaceProfile {
  return activeBridgeSurfaceProfile;
}

/**
 * Topo real das tábuas do bridge.glb já normalizado (span 8.6, pivô y=-0.34),
 * medido dos vértices do modelo: platô central em 1.188, rampas laterais em
 * degraus até a tábua da ponta em 0.202 (|lx| = 4.3). Pontos [|lx|, topoY].
 */
const GLB_BRIDGE_DECK_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 1.188],
  [2.398, 1.188],
  [2.921, 0.953],
  [2.971, 0.795],
  [3.366, 0.714],
  [3.416, 0.511],
  [3.814, 0.419],
  [3.864, 0.202],
  [4.3, 0.202],
];

function getGlbBridgeDeckY(absLx: number): number {
  const profile = GLB_BRIDGE_DECK_PROFILE;
  if (absLx <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) {
    const [x1, y1] = profile[i];
    if (absLx <= x1) {
      const [x0, y0] = profile[i - 1];
      const t = x1 === x0 ? 0 : (absLx - x0) / (x1 - x0);
      return lerp(y0, y1, t);
    }
  }
  return profile[profile.length - 1][1];
}

/**
 * Altura caminhável do cenário: considera terreno, rampa/tabuleiro da ponte
 * e o topo suave da rocha musgosa inicial do Coco.
 */
export function getWalkableSurfaceY(x: number, z: number): number {
  const terrainY = getTerrainHeight(x, z);

  // 1. Sobre a ponte do riacho (permite travessia seca acima da água)
  const { lx, lz } = worldToBridgeLocal(x, z);
  const absLx = Math.abs(lx);
  const absLz = Math.abs(lz);
  if (activeBridgeSurfaceProfile === 'glb') {
    // Tabuleiro do GLB: largura útil até |lz| ≈ 1.52 (guarda-corpo em 1.53+)
    // e pontas em |lx| = 4.3, descendo suave até o terreno da cabeceira.
    if (absLx <= 4.9 && absLz <= 1.75) {
      let bridgeDeckY = getGlbBridgeDeckY(absLx);
      if (absLx > 4.3) {
        const approachBlend = smoothstep01((absLx - 4.3) / 0.55);
        bridgeDeckY = lerp(bridgeDeckY, terrainY, approachBlend);
      }
      const sideBlend = 1 - smoothstep01((absLz - 1.28) / 0.44);
      return lerp(terrainY, Math.max(terrainY, bridgeDeckY), sideBlend);
    }
  } else if (absLx <= 4.4 && absLz <= 1.2) {
    // Ponte procedural de fallback: arco baixo (topo ≈ 0.54 no centro).
    const endBlend = smoothstep01((absLx - 2.35) / (4.35 - 2.35));
    const bridgeDeckY = lerp(0.54, 0.12, endBlend);
    const sideBlend = 1 - smoothstep01((absLz - 0.78) / 0.42);
    return lerp(terrainY, Math.max(terrainY, bridgeDeckY), sideBlend);
  }

  // 2. Descida suave da rocha musgosa inicial (-2.4, 2.1)
  const rockDist = Math.hypot(x - COCO_ROCK_X, z - COCO_ROCK_Z);
  if (rockDist < 1.18) {
    const rockTopY = getTerrainHeight(COCO_ROCK_X, COCO_ROCK_Z) + 0.48;
    const domeBlend = 1 - smoothstep01((rockDist - 0.35) / (1.18 - 0.35));
    return Math.max(terrainY, lerp(terrainY, rockTopY, domeBlend));
  }

  return terrainY;
}

export type RiverBankSide = 'west' | 'east';

export function getRiverBankSide(x: number, z: number): RiverBankSide {
  return x < getRiverCenterX(z) ? 'west' : 'east';
}

export function isPointInWater(x: number, z: number, bankMargin = 0.75): boolean {
  if (isOnBridgeCorridor(x, z, 0.82)) return false;
  const riverDist = getRiverDistance(x, z);
  const hw = getRiverHalfWidth(z);
  return riverDist < hw + bankMargin;
}

export const NAV_GRID_CELL = 0.25;
const NAV_GRID_HALF_CELLS = Math.ceil(EXPLORATION_RADIUS_MAX / NAV_GRID_CELL);
const NAV_GRID_SIZE = NAV_GRID_HALF_CELLS * 2 + 1;
const NAV_GRID_TOTAL = NAV_GRID_SIZE * NAV_GRID_SIZE;
const SMOOTHING_COMFORT_PAD = 0.22;

function gridIndexToWorld(idx: number): number {
  return (idx - NAV_GRID_HALF_CELLS) * NAV_GRID_CELL;
}

function worldToGridIndex(coord: number): number {
  return clamp(
    Math.round(coord / NAV_GRID_CELL) + NAV_GRID_HALF_CELLS,
    0,
    NAV_GRID_SIZE - 1,
  );
}

function distSqPointToSegment2D(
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
  if (lenSq <= 1e-10) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
  const cx = ax + t * abx;
  const cz = az + t * abz;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
}

function segmentIntersectsExpandedBox(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) <= 1e-10) {
    if (ax <= minX || ax >= maxX) return false;
  } else {
    const invDx = 1 / dx;
    let t1 = (minX - ax) * invDx;
    let t2 = (maxX - ax) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin >= tMax) return false;
  }

  if (Math.abs(dz) <= 1e-10) {
    if (az <= minZ || az >= maxZ) return false;
  } else {
    const invDz = 1 / dz;
    let t1 = (minZ - az) * invDz;
    let t2 = (maxZ - az) * invDz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin >= tMax) return false;
  }

  return tMax - tMin > 1e-6;
}

export class WorldNavigationMap {
  public readonly circleObstacles: CircleObstacle[];
  public readonly boxObstacles: BoxObstacle[];
  public readonly interestTargets: WorldInterestTarget[];
  public readonly bridgeWestApproach: WorldPoint2D;
  public readonly bridgeCenter: WorldPoint2D;
  public readonly bridgeEastApproach: WorldPoint2D;

  private readonly walkableMask: Uint8Array;
  private readonly cellPenalty: Float32Array;
  private readonly componentMask: Uint8Array;

  // Buffers reutilizáveis para A* sem alocações por busca (estado interno determinístico)
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly parentCell: Int32Array;
  private readonly openStamp: Uint32Array;
  private readonly closedStamp: Uint32Array;
  private readonly heapCells: Int32Array;
  private searchStamp = 0;

  constructor(natureLayout?: NatureLayoutData) {
    this.boxObstacles = STATIC_BOX_COLLIDERS.map((box) => ({
      id: box.id,
      kind: 'structure' as const,
      minX: box.minX,
      maxX: box.maxX,
      minZ: box.minZ,
      maxZ: box.maxZ,
    }));

    const baseObstacles: CircleObstacle[] = [
      ...STATIC_CYLINDER_COLLIDERS.map((c) => ({
        id: c.id,
        kind: 'rock' as const,
        x: c.x,
        z: c.z,
        radius: c.id === 'rocha-coco-riacho' ? 0.85 : c.radius,
      })),
      // Robô companheiro e quadro de campo na clareira oeste
      { id: 'robo-companheiro', kind: 'prop', x: -3.8, z: -1.8, radius: 0.52 },
      { id: 'quadro-de-campo', kind: 'prop', x: -5.5, z: -1.6, radius: 0.52 },
      // Gramofone do cantinho do jazz (Fase 2A)
      { id: 'cantinho-do-jazz', kind: 'prop', x: -4.6, z: 3.8, radius: 0.4 },
      // Tronco-mesa de desenho perto do quadro (Fase 2B)
      { id: 'mesa-de-desenho', kind: 'prop', x: -4.9, z: 0.7, radius: 0.36 },
      // Canteirinho de germinação na clareira oeste
      { id: 'canteirinho-do-coco', kind: 'prop', x: -6.4, z: 2.2, radius: 0.5 },
    ];

    if (natureLayout) {
      baseObstacles.push(...natureLayout.obstacles);
    }

    this.circleObstacles = baseObstacles;
    this.bridgeWestApproach = bridgeLocalToWorld(-4.65, -0.22);
    this.bridgeCenter = bridgeLocalToWorld(0, 0);
    this.bridgeEastApproach = bridgeLocalToWorld(4.45, 0);

    // Pré-computa grade caminhável, custos de proximidade e componentes principais (oeste=1, leste=2)
    this.walkableMask = new Uint8Array(NAV_GRID_TOTAL);
    this.cellPenalty = new Float32Array(NAV_GRID_TOTAL);
    this.componentMask = new Uint8Array(NAV_GRID_TOTAL);
    this.gScore = new Float32Array(NAV_GRID_TOTAL);
    this.fScore = new Float32Array(NAV_GRID_TOTAL);
    this.parentCell = new Int32Array(NAV_GRID_TOTAL);
    this.openStamp = new Uint32Array(NAV_GRID_TOTAL);
    this.closedStamp = new Uint32Array(NAV_GRID_TOTAL);
    this.heapCells = new Int32Array(NAV_GRID_TOTAL);

    this.buildNavigationGrid();

    const dynamicTargets: WorldInterestTarget[] = [];

    if (natureLayout && natureLayout.mushroomSpots.length > 0) {
      const m = natureLayout.mushroomSpots[0];
      const stand = this.findNearestWalkableSpot(
        { x: m.x + 0.85, z: m.z + 0.65 },
        m,
      );
      dynamicTargets.push({
        id: 'flora-cogumelos',
        label: 'Cogumelos do Bosque',
        zoneLabel: 'Clareira dos Cogumelos Dourados',
        category: 'flora',
        standPoint: stand,
        lookAtPoint: m,
        arrivalRadius: 0.55,
        observeActionText: 'Examinando cogumelos coloridos no musgo',
        approachActionText: 'Indo observar os cogumelos do bosque',
        thoughtHint:
          'Esses cogumelos parecem pequenos guarda-chuvas coloridos cuidando da raiz das árvores.',
        weight: 1.0,
      });
    }

    if (natureLayout && natureLayout.flowerSpots.length > 0) {
      const f = natureLayout.flowerSpots[0];
      const stand = this.findNearestWalkableSpot(
        { x: f.x - 0.9, z: f.z + 0.75 },
        f,
      );
      dynamicTargets.push({
        id: 'flora-arbusto-florido',
        label: 'Arbusto Florido',
        zoneLabel: 'Jardim Silvestre da Clareira',
        category: 'flora',
        standPoint: stand,
        lookAtPoint: f,
        arrivalRadius: 0.55,
        observeActionText: 'Cheirando as flores silvestres do arbusto',
        approachActionText: 'Caminhando até um arbusto cheio de flores',
        thoughtHint:
          'As pétalas balançam no mesmo ritmo da brisa que vem lá das copas.',
        weight: 1.0,
      });
    }

    const baseTargets: WorldInterestTarget[] = [
      {
        id: 'cabana-troncos',
        label: 'Cabana dos Troncos',
        zoneLabel: 'Varanda da Cabana dos Troncos',
        category: 'shelter',
        standPoint: this.findNearestWalkableSpot(
          { x: -3.1, z: -2.9 },
          { x: -6.5, z: -4.8 },
        ),
        lookAtPoint: { x: -6.5, z: -4.8 },
        arrivalRadius: 0.6,
        observeActionText: 'Observando a lanterna da Cabana dos Troncos',
        approachActionText: 'Caminhando em direção à Cabana dos Troncos',
        thoughtHint:
          'A madeira da cabana guarda o cheiro quentinho da lanterna e da lenha empilhada.',
        weight: 1.25,
      },
      {
        id: 'robo-companheiro',
        label: 'Robô da Clareira',
        zoneLabel: 'Clareira Oeste • Companheiro',
        category: 'companion',
        standPoint: this.findNearestWalkableSpot(
          { x: -2.4, z: -1.4 },
          { x: -3.8, z: -1.8 },
        ),
        lookAtPoint: { x: -3.8, z: -1.8 },
        arrivalRadius: 0.55,
        observeActionText: 'Curioso com os movimentos do robô da clareira',
        approachActionText: 'Aproximando-se do robô amigo na clareira',
        thoughtHint:
          'Será que o robô também escuta o zumbido baixinho dos vagalumes ao entardecer?',
        weight: 1.35,
      },
      {
        id: 'cantinho-do-jazz',
        label: 'Cantinho do Jazz',
        zoneLabel: 'Clareira Oeste • Cantinho do Jazz',
        category: 'music',
        standPoint: this.findNearestWalkableSpot(
          { x: -3.8, z: 4.4 },
          { x: -4.6, z: 3.8 },
        ),
        lookAtPoint: { x: -4.6, z: 3.8 },
        arrivalRadius: 0.55,
        observeActionText: 'Ouvindo jazz no cantinho da clareira',
        approachActionText: 'Indo ouvir jazz no cantinho da clareira',
        thoughtHint: 'Esse som combina com o bosque. 🎷',
        weight: 1.2,
      },
      {
        id: 'quadro-de-campo',
        label: 'Quadro de Anotações',
        zoneLabel: 'Canto de Estudos da Clareira',
        category: 'fieldboard',
        standPoint: this.findNearestWalkableSpot(
          { x: -4.6, z: -0.35 },
          { x: -5.5, z: -1.6 },
        ),
        lookAtPoint: { x: -5.5, z: -1.6 },
        arrivalRadius: 0.55,
        observeActionText: 'Espiando os desenhos no quadro de campo',
        approachActionText: 'Indo conferir o quadro de campo na grama',
        thoughtHint:
          'Esse quadro parece guardar mapas das trilhas e anotações de quem veio antes.',
        weight: 1.1,
      },
      {
        id: 'mesa-de-desenho',
        label: 'Mesa de Desenho',
        zoneLabel: 'Clareira Oeste • Mesa de Desenho',
        category: 'drawing',
        standPoint: this.findNearestWalkableSpot(
          { x: -4.1, z: 0.7 },
          { x: -4.9, z: 0.7 },
        ),
        lookAtPoint: { x: -4.9, z: 0.7 },
        arrivalRadius: 0.28,
        observeActionText: 'Desenhando na mesa de desenho',
        approachActionText: 'Indo desenhar na mesa perto do quadro',
        thoughtHint: 'Vou desenhar o que eu descobri e assinar com a patinha. 🎨',
        weight: 1.15,
      },
      {
        id: 'canteirinho-do-coco',
        label: 'Canteirinho do Coco',
        zoneLabel: 'Clareira Oeste • Canteirinho',
        category: 'flora',
        standPoint: this.findNearestWalkableSpot(
          { x: -5.45, z: 2.2 },
          { x: -6.4, z: 2.2 },
        ),
        lookAtPoint: { x: -6.4, z: 2.2 },
        arrivalRadius: 0.45,
        observeActionText: 'Cuidando da plantinha do canteirinho',
        approachActionText: 'Indo ver como tá a plantinha do canteirinho',
        thoughtHint: 'Minha plantinha cresce no tempo dela. Eu só rego e observo. 🌱',
        weight: 1.15,
      },
      {
        id: 'ponte-riacho',
        label: 'Ponte do Riacho',
        zoneLabel: 'Travessia da Ponte de Madeira',
        category: 'bridge',
        standPoint: { ...this.bridgeCenter },
        lookAtPoint: { x: this.bridgeCenter.x + 0.6, z: 3.4 },
        arrivalRadius: 0.55,
        observeActionText: 'Observando a correnteza do alto da ponte',
        approachActionText: 'Subindo a ponte sobre o riacho cristalino',
        thoughtHint:
          'Daqui de cima da ponte dá para ver a água fazendo curvas brilhantes lá embaixo!',
        weight: 1.25,
      },
      {
        id: 'margem-vagalumes',
        label: 'Margem dos Vagalumes',
        zoneLabel: 'Setor Oeste • Margem do Riacho',
        category: 'river',
        standPoint: this.findNearestWalkableSpot(
          { x: -2.8, z: 3.9 },
          { x: 0.2, z: 4.1 },
        ),
        lookAtPoint: { x: 0.2, z: 4.1 },
        arrivalRadius: 0.6,
        observeActionText: 'Admirando o brilho do riacho na margem',
        approachActionText: 'Indo até a margem fresca do riacho',
        thoughtHint:
          'As ondinhas da água refletem cada feixe de luz entre as folhas.',
        weight: 1.15,
      },
      {
        id: 'trilha-leste',
        label: 'Trilha Leste dos Pinheiros',
        zoneLabel: 'Setor Leste • Trilha dos Pinheiros',
        category: 'flora',
        standPoint: this.findNearestWalkableSpot(
          { x: 7.4, z: 3.8 },
          { x: 10.5, z: 5.5 },
        ),
        lookAtPoint: { x: 10.5, z: 5.5 },
        arrivalRadius: 0.65,
        observeActionText: 'Escutando o vento entre os pinheiros do leste',
        approachActionText: 'Explorando a trilha além da ponte',
        thoughtHint:
          'Do outro lado do riacho os pinheiros ficam ainda mais altos e silenciosos.',
        weight: 1.1,
      },
    ];

    this.interestTargets = [...baseTargets, ...dynamicTargets];
  }

  private buildNavigationGrid(): void {
    for (let gz = 0; gz < NAV_GRID_SIZE; gz++) {
      const wz = gridIndexToWorld(gz);
      const rowOffset = gz * NAV_GRID_SIZE;
      for (let gx = 0; gx < NAV_GRID_SIZE; gx++) {
        const wx = gridIndexToWorld(gx);
        const idx = rowOffset + gx;
        if (!this.isWalkable(wx, wz, COCO_BODY_RADIUS)) continue;
        this.walkableMask[idx] = 1;

        if (!this.isWalkable(wx, wz, COCO_BODY_RADIUS + 0.14)) {
          this.cellPenalty[idx] = 0.85;
        } else if (!this.isWalkable(wx, wz, COCO_BODY_RADIUS + 0.3)) {
          this.cellPenalty[idx] = 0.38;
        } else if (!this.isWalkable(wx, wz, COCO_BODY_RADIUS + 0.48)) {
          this.cellPenalty[idx] = 0.12;
        }
      }
    }

    this.floodFillBankComponent(
      this.findRawNearestWalkableCell(-3.2, 3.4, 'west'),
      'west',
      1,
    );
    this.floodFillBankComponent(
      this.findRawNearestWalkableCell(5.5, 2.6, 'east'),
      'east',
      2,
    );
  }

  private findRawNearestWalkableCell(
    x: number,
    z: number,
    bank?: RiverBankSide,
  ): number {
    const startGx = worldToGridIndex(x);
    const startGz = worldToGridIndex(z);
    let bestIdx = -1;
    let bestDistSq = Infinity;
    const maxRadius = 16;

    for (let r = 0; r <= maxRadius; r++) {
      const minGx = Math.max(0, startGx - r);
      const maxGx = Math.min(NAV_GRID_SIZE - 1, startGx + r);
      const minGz = Math.max(0, startGz - r);
      const maxGz = Math.min(NAV_GRID_SIZE - 1, startGz + r);

      for (let gz = minGz; gz <= maxGz; gz++) {
        const wz = gridIndexToWorld(gz);
        for (let gx = minGx; gx <= maxGx; gx++) {
          if (
            r > 0 &&
            gx !== minGx &&
            gx !== maxGx &&
            gz !== minGz &&
            gz !== maxGz
          ) {
            continue;
          }
          const idx = gz * NAV_GRID_SIZE + gx;
          if (!this.walkableMask[idx]) continue;
          const wx = gridIndexToWorld(gx);
          if (bank && getRiverBankSide(wx, wz) !== bank) continue;
          const distSq = (wx - x) * (wx - x) + (wz - z) * (wz - z);
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestIdx = idx;
          }
        }
      }
      if (bestIdx !== -1 && bestDistSq <= r * NAV_GRID_CELL * r * NAV_GRID_CELL) {
        break;
      }
    }
    return bestIdx;
  }

  private canStepGridEdge(
    fromIdx: number,
    toIdx: number,
    fromGx: number,
    fromGz: number,
    toGx: number,
    toGz: number,
  ): boolean {
    if (fromGx !== toGx && fromGz !== toGz) {
      const adj1 = fromGz * NAV_GRID_SIZE + toGx;
      const adj2 = toGz * NAV_GRID_SIZE + fromGx;
      if (!this.walkableMask[adj1] || !this.walkableMask[adj2]) return false;
    }

    if (this.cellPenalty[fromIdx] > 0.4 || this.cellPenalty[toIdx] > 0.4) {
      return this.hasClearPath(
        { x: gridIndexToWorld(fromGx), z: gridIndexToWorld(fromGz) },
        { x: gridIndexToWorld(toGx), z: gridIndexToWorld(toGz) },
        COCO_BODY_RADIUS,
      );
    }

    return true;
  }

  private floodFillBankComponent(
    seedIdx: number,
    bank: RiverBankSide,
    componentId: 1 | 2,
  ): void {
    if (seedIdx < 0 || !this.walkableMask[seedIdx]) return;
    const queue = new Int32Array(NAV_GRID_TOTAL);
    let head = 0;
    let tail = 0;
    this.componentMask[seedIdx] = componentId;
    queue[tail++] = seedIdx;

    while (head < tail) {
      const cur = queue[head++];
      const gx = cur % NAV_GRID_SIZE;
      const gz = Math.floor(cur / NAV_GRID_SIZE);

      for (let dz = -1; dz <= 1; dz++) {
        const nz = gz + dz;
        if (nz < 0 || nz >= NAV_GRID_SIZE) continue;
        const wz = gridIndexToWorld(nz);
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = gx + dx;
          if (nx < 0 || nx >= NAV_GRID_SIZE) continue;
          const nIdx = nz * NAV_GRID_SIZE + nx;
          if (!this.walkableMask[nIdx] || this.componentMask[nIdx] !== 0) {
            continue;
          }
          const wx = gridIndexToWorld(nx);
          if (getRiverBankSide(wx, wz) !== bank) continue;
          if (!this.canStepGridEdge(cur, nIdx, gx, gz, nx, nz)) continue;
          this.componentMask[nIdx] = componentId;
          queue[tail++] = nIdx;
        }
      }
    }
  }

  public isInMainComponent(x: number, z: number): boolean {
    if (isOnBridgeCorridor(x, z, 0.85)) return true;
    const bankComp = getRiverBankSide(x, z) === 'west' ? 1 : 2;
    const gx = worldToGridIndex(x);
    const gz = worldToGridIndex(z);
    if (this.componentMask[gz * NAV_GRID_SIZE + gx] === bankComp) {
      return true;
    }
    for (let dz = -1; dz <= 1; dz++) {
      const nz = gz + dz;
      if (nz < 0 || nz >= NAV_GRID_SIZE) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx;
        if (nx < 0 || nx >= NAV_GRID_SIZE) continue;
        const idx = nz * NAV_GRID_SIZE + nx;
        if (this.componentMask[idx] !== bankComp) continue;
        const cx = gridIndexToWorld(nx);
        const cz = gridIndexToWorld(nz);
        if (Math.hypot(cx - x, cz - z) <= NAV_GRID_CELL * 1.1) {
          return true;
        }
      }
    }
    return false;
  }

  public isWalkable(
    x: number,
    z: number,
    clearance = COCO_BODY_RADIUS,
    ignoreCocoRock = false,
  ): boolean {
    if (Math.hypot(x, z) > EXPLORATION_RADIUS_MAX) return false;
    if (isPointInWater(x, z, clearance + 0.35)) return false;

    for (let i = 0; i < this.boxObstacles.length; i++) {
      const box = this.boxObstacles[i];
      if (
        x > box.minX - clearance &&
        x < box.maxX + clearance &&
        z > box.minZ - clearance &&
        z < box.maxZ + clearance
      ) {
        return false;
      }
    }

    for (let i = 0; i < this.circleObstacles.length; i++) {
      const c = this.circleObstacles[i];
      if (ignoreCocoRock && c.id === 'rocha-coco-riacho') continue;
      const dist = Math.hypot(x - c.x, z - c.z);
      if (dist < c.radius + clearance) {
        return false;
      }
    }

    return true;
  }

  /**
   * Verifica se o segmento [a -> b] mantém distância livre para o raio de corpo informado
   * contra caixas, círculos, água e limite do mapa.
   */
  public hasClearPath(
    a: WorldPoint2D,
    b: WorldPoint2D,
    clearance = COCO_BODY_RADIUS,
  ): boolean {
    if (
      Math.hypot(a.x, a.z) > EXPLORATION_RADIUS_MAX ||
      Math.hypot(b.x, b.z) > EXPLORATION_RADIUS_MAX
    ) {
      return false;
    }

    for (let i = 0; i < this.boxObstacles.length; i++) {
      const box = this.boxObstacles[i];
      if (
        segmentIntersectsExpandedBox(
          a.x,
          a.z,
          b.x,
          b.z,
          box.minX - clearance,
          box.maxX + clearance,
          box.minZ - clearance,
          box.maxZ + clearance,
        )
      ) {
        return false;
      }
    }

    for (let i = 0; i < this.circleObstacles.length; i++) {
      const c = this.circleObstacles[i];
      const minRadius = c.radius + clearance;
      if (
        distSqPointToSegment2D(c.x, c.z, a.x, a.z, b.x, b.z) <
        minRadius * minRadius
      ) {
        return false;
      }
    }

    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(segLen / 0.1));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = lerp(a.x, b.x, t);
      const pz = lerp(a.z, b.z, t);
      if (Math.hypot(px, pz) > EXPLORATION_RADIUS_MAX) return false;
      if (isPointInWater(px, pz, clearance + 0.35)) return false;
    }

    return true;
  }

  /**
   * Ajusta um ponto desejado para o ponto caminhável livre mais próximo ao redor do foco.
   */
  public findNearestWalkableSpot(
    preferred: WorldPoint2D,
    lookFrom: WorldPoint2D,
  ): WorldPoint2D {
    if (
      this.isWalkable(preferred.x, preferred.z, COCO_BODY_RADIUS + 0.15) &&
      this.isInMainComponent(preferred.x, preferred.z)
    ) {
      return preferred;
    }

    const baseAngle = Math.atan2(
      preferred.z - lookFrom.z,
      preferred.x - lookFrom.x,
    );
    for (let r = 0.5; r <= 3.5; r += 0.5) {
      for (let a = 0; a < 12; a++) {
        const angle = baseAngle + (a * Math.PI) / 6;
        const cx = preferred.x + Math.cos(angle) * r;
        const cz = preferred.z + Math.sin(angle) * r;
        if (
          this.isWalkable(cx, cz, COCO_BODY_RADIUS + 0.15) &&
          this.isInMainComponent(cx, cz)
        ) {
          return { x: cx, z: cz };
        }
      }
    }
    return preferred;
  }

  /**
   * Escolhe um ponto aleatório válido na floresta, longe de obstáculos, água e pontos recentes.
   */
  public sampleRandomWalkablePoint(
    from: WorldPoint2D,
    recentPoints: readonly WorldPoint2D[],
    rng: () => number,
  ): WorldPoint2D {
    const preferCrossRiver = rng() < 0.28;
    const fromSide = getRiverBankSide(from.x, from.z);

    for (let attempt = 0; attempt < 64; attempt++) {
      const radius = 3.2 + rng() * 15.5;
      const angle = rng() * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      if (!this.isWalkable(x, z, COCO_BODY_RADIUS + 0.3)) continue;
      if (!this.isInMainComponent(x, z)) continue;

      const distFromCurrent = Math.hypot(x - from.x, z - from.z);
      if (distFromCurrent < 3.4 || distFromCurrent > 17.5) continue;

      if (attempt < 28 && preferCrossRiver && getRiverBankSide(x, z) === fromSide) {
        continue;
      }

      let tooCloseToRecent = false;
      for (let i = 0; i < recentPoints.length; i++) {
        if (Math.hypot(x - recentPoints[i].x, z - recentPoints[i].z) < 2.8) {
          tooCloseToRecent = true;
          break;
        }
      }
      if (tooCloseToRecent && attempt < 48) continue;

      return { x, z };
    }

    // Fallback seguro na clareira oeste ou leste
    return fromSide === 'west' ? { x: -3.2, z: 3.4 } : { x: 5.5, z: 2.6 };
  }

  private findClosestComponentCell(
    point: WorldPoint2D,
    componentId: 1 | 2,
    preferLineOfSight: boolean,
    goalHint?: WorldPoint2D,
  ): number {
    const startGx = worldToGridIndex(point.x);
    const startGz = worldToGridIndex(point.z);
    const allowBridgeCells = isOnBridgeCorridor(point.x, point.z, 0.85);
    let bestVisibleIdx = -1;
    let bestVisibleScore = Infinity;
    let bestAnyIdx = -1;
    let bestAnyScore = Infinity;

    for (let r = 0; r <= 24; r++) {
      const minGx = Math.max(0, startGx - r);
      const maxGx = Math.min(NAV_GRID_SIZE - 1, startGx + r);
      const minGz = Math.max(0, startGz - r);
      const maxGz = Math.min(NAV_GRID_SIZE - 1, startGz + r);

      for (let gz = minGz; gz <= maxGz; gz++) {
        const wz = gridIndexToWorld(gz);
        for (let gx = minGx; gx <= maxGx; gx++) {
          if (
            r > 0 &&
            gx !== minGx &&
            gx !== maxGx &&
            gz !== minGz &&
            gz !== maxGz
          ) {
            continue;
          }
          const idx = gz * NAV_GRID_SIZE + gx;
          if (this.componentMask[idx] !== componentId) continue;

          const wx = gridIndexToWorld(gx);
          if (!allowBridgeCells && isOnBridgeCorridor(wx, wz, 0.85)) continue;
          const distFromPoint = Math.hypot(wx - point.x, wz - point.z);
          const hintDist = goalHint
            ? Math.hypot(wx - goalHint.x, wz - goalHint.z) * 0.25
            : 0;
          const score = distFromPoint + hintDist + this.cellPenalty[idx] * 0.35;

          if (score < bestAnyScore) {
            bestAnyScore = score;
            bestAnyIdx = idx;
          }

          if (
            preferLineOfSight &&
            score < bestVisibleScore &&
            this.hasClearPath(point, { x: wx, z: wz }, COCO_BODY_RADIUS)
          ) {
            bestVisibleScore = score;
            bestVisibleIdx = idx;
          }
        }
      }

      if (bestVisibleIdx !== -1 && r >= 5) {
        return bestVisibleIdx;
      }
      if (!preferLineOfSight && bestAnyIdx !== -1 && r >= 7) {
        return bestAnyIdx;
      }
    }

    if (bestVisibleIdx !== -1) return bestVisibleIdx;
    if (bestAnyIdx !== -1) return bestAnyIdx;

    // Varredura global de segurança caso o ponto esteja muito longe de células válidas
    for (let idx = 0; idx < NAV_GRID_TOTAL; idx++) {
      if (this.componentMask[idx] !== componentId) continue;
      const gx = idx % NAV_GRID_SIZE;
      const gz = Math.floor(idx / NAV_GRID_SIZE);
      const wx = gridIndexToWorld(gx);
      const wz = gridIndexToWorld(gz);
      const dist = Math.hypot(wx - point.x, wz - point.z);
      if (dist < bestAnyScore) {
        bestAnyScore = dist;
        bestAnyIdx = idx;
      }
    }
    return bestAnyIdx;
  }

  private runAStarGrid(
    startIdx: number,
    goalIdx: number,
    componentId: 1 | 2,
  ): WorldPoint2D[] {
    if (startIdx < 0 || goalIdx < 0) return [];
    if (startIdx === goalIdx) {
      const gx = goalIdx % NAV_GRID_SIZE;
      const gz = Math.floor(goalIdx / NAV_GRID_SIZE);
      return [{ x: gridIndexToWorld(gx), z: gridIndexToWorld(gz) }];
    }

    const stamp = ++this.searchStamp;
    if (stamp === 0xffffffff) {
      this.openStamp.fill(0);
      this.closedStamp.fill(0);
      this.searchStamp = 1;
    }
    const activeStamp = this.searchStamp;

    const goalGx = goalIdx % NAV_GRID_SIZE;
    const goalGz = Math.floor(goalIdx / NAV_GRID_SIZE);
    const startGx = startIdx % NAV_GRID_SIZE;
    const startGz = Math.floor(startIdx / NAV_GRID_SIZE);

    const octile = (gx: number, gz: number): number => {
      const dx = Math.abs(gx - goalGx);
      const dz = Math.abs(gz - goalGz);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };

    this.gScore[startIdx] = 0;
    this.fScore[startIdx] = octile(startGx, startGz);
    this.parentCell[startIdx] = -1;
    this.openStamp[startIdx] = activeStamp;

    let heapSize = 0;
    const heapPush = (cell: number) => {
      let i = heapSize++;
      this.heapCells[i] = cell;
      while (i > 0) {
        const p = (i - 1) >> 1;
        const pCell = this.heapCells[p];
        if (this.fScore[cell] >= this.fScore[pCell]) break;
        this.heapCells[i] = pCell;
        this.heapCells[p] = cell;
        i = p;
      }
    };

    const heapPop = (): number => {
      const top = this.heapCells[0];
      const last = this.heapCells[--heapSize];
      if (heapSize > 0) {
        let i = 0;
        while (true) {
          const left = (i << 1) + 1;
          if (left >= heapSize) break;
          const right = left + 1;
          let smallest = left;
          if (
            right < heapSize &&
            this.fScore[this.heapCells[right]] <
              this.fScore[this.heapCells[left]]
          ) {
            smallest = right;
          }
          if (this.fScore[last] <= this.fScore[this.heapCells[smallest]]) break;
          this.heapCells[i] = this.heapCells[smallest];
          i = smallest;
        }
        this.heapCells[i] = last;
      }
      return top;
    };

    heapPush(startIdx);

    while (heapSize > 0) {
      const cur = heapPop();
      if (this.closedStamp[cur] === activeStamp) continue;
      this.closedStamp[cur] = activeStamp;

      if (cur === goalIdx) {
        const reversed: WorldPoint2D[] = [];
        let trace = goalIdx;
        while (trace !== -1) {
          const tx = trace % NAV_GRID_SIZE;
          const tz = Math.floor(trace / NAV_GRID_SIZE);
          reversed.push({
            x: gridIndexToWorld(tx),
            z: gridIndexToWorld(tz),
          });
          trace = this.parentCell[trace];
        }
        reversed.reverse();
        return reversed;
      }

      const gx = cur % NAV_GRID_SIZE;
      const gz = Math.floor(cur / NAV_GRID_SIZE);
      const curG = this.gScore[cur];

      for (let dz = -1; dz <= 1; dz++) {
        const nz = gz + dz;
        if (nz < 0 || nz >= NAV_GRID_SIZE) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = gx + dx;
          if (nx < 0 || nx >= NAV_GRID_SIZE) continue;
          const nIdx = nz * NAV_GRID_SIZE + nx;
          if (
            this.componentMask[nIdx] !== componentId ||
            this.closedStamp[nIdx] === activeStamp
          ) {
            continue;
          }

          if (!this.canStepGridEdge(cur, nIdx, gx, gz, nx, nz)) continue;

          const moveCost =
            (dx !== 0 && dz !== 0 ? Math.SQRT2 : 1) + this.cellPenalty[nIdx];
          const tentativeG = curG + moveCost;

          if (
            this.openStamp[nIdx] !== activeStamp ||
            tentativeG < this.gScore[nIdx]
          ) {
            this.parentCell[nIdx] = cur;
            this.gScore[nIdx] = tentativeG;
            this.fScore[nIdx] = tentativeG + octile(nx, nz);
            this.openStamp[nIdx] = activeStamp;
            heapPush(nIdx);
          }
        }
      }
    }

    return [];
  }

  private smoothLandPath(
    from: WorldPoint2D,
    rawGridPoints: WorldPoint2D[],
    to: WorldPoint2D,
  ): WorldPoint2D[] {
    if (rawGridPoints.length === 0) return [to];

    const fromWalkable = this.isWalkable(from.x, from.z, COCO_BODY_RADIUS);
    const toWalkable = this.isWalkable(to.x, to.z, COCO_BODY_RADIUS);
    const waypoints: WorldPoint2D[] = [];

    const nodes: WorldPoint2D[] = [];
    if (fromWalkable) {
      nodes.push(from);
    }
    for (let i = 0; i < rawGridPoints.length; i++) {
      const p = rawGridPoints[i];
      const prev = nodes[nodes.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.05) {
        nodes.push(p);
      }
    }
    if (toWalkable) {
      const last = nodes[nodes.length - 1];
      if (!last || Math.hypot(to.x - last.x, to.z - last.z) > 0.05) {
        nodes.push(to);
      } else {
        nodes[nodes.length - 1] = to;
      }
    }

    if (nodes.length === 0) return [to];

    let cursorIdx = 0;
    if (!fromWalkable) {
      waypoints.push(nodes[0]);
    }

    const comfortPad = COCO_BODY_RADIUS + SMOOTHING_COMFORT_PAD;

    while (cursorIdx < nodes.length - 1) {
      const anchor = nodes[cursorIdx];
      const anchorComfort = this.isWalkable(anchor.x, anchor.z, comfortPad);
      let nextIdx = cursorIdx + 1;

      for (let probe = nodes.length - 1; probe > cursorIdx + 1; probe--) {
        const candidate = nodes[probe];
        const candComfort = this.isWalkable(
          candidate.x,
          candidate.z,
          comfortPad,
        );
        const requiredClearance =
          anchorComfort && candComfort ? comfortPad : COCO_BODY_RADIUS;

        if (this.hasClearPath(anchor, candidate, requiredClearance)) {
          nextIdx = probe;
          break;
        }
      }

      waypoints.push(nodes[nextIdx]);
      cursorIdx = nextIdx;
    }

    // Evita que o 1º waypoint fique dentro do arrivalRadius intermediário e seja pulado antes da curva
    if (
      fromWalkable &&
      waypoints.length >= 2 &&
      Math.hypot(waypoints[0].x - from.x, waypoints[0].z - from.z) <= 0.42
    ) {
      if (this.hasClearPath(from, waypoints[1], COCO_BODY_RADIUS)) {
        waypoints.shift();
      } else {
        for (const t of [0.35, 0.5, 0.25, 0.65]) {
          const shifted = {
            x: lerp(waypoints[0].x, waypoints[1].x, t),
            z: lerp(waypoints[0].z, waypoints[1].z, t),
          };
          if (
            Math.hypot(shifted.x - from.x, shifted.z - from.z) > 0.45 &&
            this.hasClearPath(from, shifted, COCO_BODY_RADIUS) &&
            this.hasClearPath(shifted, waypoints[1], COCO_BODY_RADIUS)
          ) {
            waypoints[0] = shifted;
            break;
          }
        }
      }
    }

    const lastWp = waypoints[waypoints.length - 1];
    if (!lastWp) return [to];
    if (
      Math.hypot(lastWp.x - to.x, lastWp.z - to.z) > 0.05 &&
      (!toWalkable || this.hasClearPath(lastWp, to, COCO_BODY_RADIUS))
    ) {
      waypoints.push(to);
    }

    return waypoints;
  }

  private planSameBankSegment(
    from: WorldPoint2D,
    to: WorldPoint2D,
    bank: RiverBankSide,
  ): WorldPoint2D[] {
    const comfortClearance = COCO_BODY_RADIUS + SMOOTHING_COMFORT_PAD;
    const directClearance =
      this.isWalkable(from.x, from.z, comfortClearance) &&
      this.isWalkable(to.x, to.z, comfortClearance)
        ? comfortClearance
        : COCO_BODY_RADIUS;

    if (this.hasClearPath(from, to, directClearance)) {
      return [to];
    }

    const componentId: 1 | 2 = bank === 'west' ? 1 : 2;
    const startIdx = this.findClosestComponentCell(
      from,
      componentId,
      this.isWalkable(from.x, from.z, COCO_BODY_RADIUS),
      to,
    );
    const goalIdx = this.findClosestComponentCell(
      to,
      componentId,
      this.isWalkable(to.x, to.z, COCO_BODY_RADIUS),
      from,
    );

    const rawGridPoints = this.runAStarGrid(startIdx, goalIdx, componentId);
    if (rawGridPoints.length === 0) {
      return [to];
    }

    return this.smoothLandPath(from, rawGridPoints, to);
  }

  /**
   * Planeja rota em área caminhável usando A* com suavização que respeita o tamanho do Coco
   * e mantém travessia pela ponte entre margens opostas do riacho.
   */
  public buildRoute(from: WorldPoint2D, to: WorldPoint2D): WorldPoint2D[] {
    const fromOnBridge = isOnBridgeCorridor(from.x, from.z, 0.85);
    const toOnBridge = isOnBridgeCorridor(to.x, to.z, 0.85);
    const fromBank = getRiverBankSide(from.x, from.z);
    const toBank = getRiverBankSide(to.x, to.z);

    const bridgeWestEntry = bridgeLocalToWorld(-3.35, -0.2);

    if (fromOnBridge && toOnBridge) {
      return [to];
    }

    if (fromOnBridge) {
      const exitApproach =
        toBank === 'west' ? this.bridgeWestApproach : this.bridgeEastApproach;
      const tail = this.planSameBankSegment(exitApproach, to, toBank);
      return toBank === 'west'
        ? [bridgeWestEntry, { ...exitApproach }, ...tail]
        : [{ ...exitApproach }, ...tail];
    }

    if (toOnBridge) {
      const entryApproach =
        fromBank === 'west' ? this.bridgeWestApproach : this.bridgeEastApproach;
      const head = this.planSameBankSegment(from, entryApproach, fromBank);
      return fromBank === 'west'
        ? [...head, bridgeWestEntry, to]
        : [...head, to];
    }

    if (fromBank === toBank) {
      return this.planSameBankSegment(from, to, fromBank);
    }

    if (fromBank === 'west') {
      const westLeg = this.planSameBankSegment(
        from,
        this.bridgeWestApproach,
        'west',
      );
      const eastLeg = this.planSameBankSegment(
        this.bridgeEastApproach,
        to,
        'east',
      );
      return [
        ...westLeg,
        bridgeWestEntry,
        { ...this.bridgeCenter },
        { ...this.bridgeEastApproach },
        ...eastLeg,
      ];
    }

    const eastLeg = this.planSameBankSegment(
      from,
      this.bridgeEastApproach,
      'east',
    );
    const westLeg = this.planSameBankSegment(
      this.bridgeWestApproach,
      to,
      'west',
    );
    return [
      ...eastLeg,
      { ...this.bridgeCenter },
      bridgeWestEntry,
      { ...this.bridgeWestApproach },
      ...westLeg,
    ];
  }

  /**
   * Resolve penetração sólida contra obstáculos e borda da água mantendo Coco sempre em terreno válido.
   */
  public resolvePosition(
    pos: { x: number; z: number },
    clearance = COCO_BODY_RADIUS,
    allowInsideCocoRock = false,
    allowBridgeCrossing = false,
  ): { x: number; z: number; collided: boolean } {
    let x = pos.x;
    let z = pos.z;
    let collided = false;

    // 1. Limite circular de exploração do mundo
    const radialDist = Math.hypot(x, z);
    if (radialDist > EXPLORATION_RADIUS_MAX) {
      const s = EXPLORATION_RADIUS_MAX / radialDist;
      x *= s;
      z *= s;
      collided = true;
    }

    // 2. Se estiver sobre o vão ou rampa da ponte em travessia, mantém no corredor das tábuas sem cair na água
    const bridgeLocal = worldToBridgeLocal(x, z);
    const onBridgeSpan =
      Math.abs(bridgeLocal.lx) <= 4.15 && Math.abs(bridgeLocal.lz) <= 0.85;

    if (allowBridgeCrossing && onBridgeSpan) {
      // Corredor central em todo o vão, inclusive nas pontas: sem isso o Coco
      // podia derivar para a beirada/poste ao chegar na cabeceira.
      if (Math.abs(bridgeLocal.lx) <= 4.15) {
        const clampedLz = clamp(bridgeLocal.lz, -0.62, 0.62);
        if (clampedLz !== bridgeLocal.lz) {
          const clampedWorld = bridgeLocalToWorld(bridgeLocal.lx, clampedLz);
          x = clampedWorld.x;
          z = clampedWorld.z;
          collided = true;
        }
      }
    } else {
      // 3. Evitar entrar na água fora da ponte
      const riverCenter = getRiverCenterX(z);
      const riverDist = Math.abs(x - riverCenter);
      const minSafeRiverDist = getRiverHalfWidth(z) + clearance + 0.25;
      if (riverDist < minSafeRiverDist) {
        const sideSign = x >= riverCenter ? 1 : -1;
        x = riverCenter + sideSign * minSafeRiverDist;
        collided = true;
      }
    }

    // 4. Colisores de caixa (cabana)
    for (let i = 0; i < this.boxObstacles.length; i++) {
      const box = this.boxObstacles[i];
      const minX = box.minX - clearance;
      const maxX = box.maxX + clearance;
      const minZ = box.minZ - clearance;
      const maxZ = box.maxZ + clearance;
      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        const dLeft = x - minX;
        const dRight = maxX - x;
        const dTop = z - minZ;
        const dBot = maxZ - z;
        const minEdge = Math.min(dLeft, dRight, dTop, dBot);
        if (minEdge === dLeft) x = minX;
        else if (minEdge === dRight) x = maxX;
        else if (minEdge === dTop) z = minZ;
        else z = maxZ;
        collided = true;
      }
    }

    // 5. Colisores circulares (árvores, arbustos, pedras, robô, quadro)
    if (!(allowBridgeCrossing && onBridgeSpan)) {
      for (let i = 0; i < this.circleObstacles.length; i++) {
        const c = this.circleObstacles[i];
        if (allowInsideCocoRock && c.id === 'rocha-coco-riacho') continue;
        const dx = x - c.x;
        const dz = z - c.z;
        const dist = Math.hypot(dx, dz);
        const minDist = c.radius + clearance;
        if (dist < minDist) {
          if (dist > 0.0001) {
            const push = minDist / dist;
            x = c.x + dx * push;
            z = c.z + dz * push;
          } else {
            x = c.x + minDist;
          }
          collided = true;
        }
      }
    }

    return { x, z, collided };
  }
}
