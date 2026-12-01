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
  return Math.abs(lx) <= 3.85 && Math.abs(lz) <= halfWidthPad;
}

/**
 * Altura caminhável do cenário: considera terreno, rampa/tabuleiro da ponte
 * e o topo suave da rocha musgosa inicial do Coco.
 */
export function getWalkableSurfaceY(x: number, z: number): number {
  const terrainY = getTerrainHeight(x, z);

  // 1. Sobre a ponte do riacho (permite travessia seca acima da água)
  const { lx, lz } = worldToBridgeLocal(x, z);
  if (Math.abs(lx) <= 4.4 && Math.abs(lz) <= 1.2) {
    const endBlend = smoothstep01((Math.abs(lx) - 2.35) / (4.35 - 2.35));
    const bridgeDeckY = lerp(0.54, 0.12, endBlend);
    const sideBlend = 1 - smoothstep01((Math.abs(lz) - 0.78) / 0.42);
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

export class WorldNavigationMap {
  public readonly circleObstacles: CircleObstacle[];
  public readonly boxObstacles: BoxObstacle[];
  public readonly interestTargets: WorldInterestTarget[];
  public readonly bridgeWestApproach: WorldPoint2D;
  public readonly bridgeCenter: WorldPoint2D;
  public readonly bridgeEastApproach: WorldPoint2D;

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
    ];

    if (natureLayout) {
      baseObstacles.push(...natureLayout.obstacles);
    }

    this.circleObstacles = baseObstacles;
    this.bridgeWestApproach = bridgeLocalToWorld(-3.95, 0);
    this.bridgeCenter = bridgeLocalToWorld(0, 0);
    this.bridgeEastApproach = bridgeLocalToWorld(3.95, 0);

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
   * Ajusta um ponto desejado para o ponto caminhável livre mais próximo ao redor do foco.
   */
  public findNearestWalkableSpot(
    preferred: WorldPoint2D,
    lookFrom: WorldPoint2D,
  ): WorldPoint2D {
    if (this.isWalkable(preferred.x, preferred.z, COCO_BODY_RADIUS + 0.15)) {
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
        if (this.isWalkable(cx, cz, COCO_BODY_RADIUS + 0.15)) {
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

  /**
   * Planeja rota considerando a ponte caso origem e destino estejam em margens opostas do riacho.
   */
  public buildRoute(from: WorldPoint2D, to: WorldPoint2D): WorldPoint2D[] {
    const fromOnBridge = isOnBridgeCorridor(from.x, from.z, 0.85);
    const toOnBridge = isOnBridgeCorridor(to.x, to.z, 0.85);
    const fromBank = getRiverBankSide(from.x, from.z);
    const toBank = getRiverBankSide(to.x, to.z);

    if (fromOnBridge && toOnBridge) {
      return [to];
    }

    if (fromOnBridge) {
      const exitApproach =
        toBank === 'west' ? this.bridgeWestApproach : this.bridgeEastApproach;
      return [{ ...exitApproach }, to];
    }

    if (toOnBridge) {
      const entryApproach =
        fromBank === 'west' ? this.bridgeWestApproach : this.bridgeEastApproach;
      return [{ ...entryApproach }, to];
    }

    if (fromBank === toBank) {
      // Contorno simples da Cabana dos Troncos caso origem e destino estejam em lados opostos dela
      const fromSouthOfCabin = from.z > -2.7 && from.x < -3.0 && from.x > -9.4;
      const toNorthOfCabin = to.z < -4.2;
      if (fromSouthOfCabin && toNorthOfCabin) {
        const bypass =
          to.x < -7.5 ? { x: -9.8, z: -3.0 } : { x: -2.15, z: -2.6 };
        return [bypass, to];
      }
      const fromNorthOfCabin = from.z < -4.2 && from.x < -3.0 && from.x > -9.4;
      const toSouthOfCabin = to.z > -2.7;
      if (fromNorthOfCabin && toSouthOfCabin) {
        const bypass =
          from.x < -7.5 ? { x: -9.8, z: -3.0 } : { x: -2.15, z: -2.6 };
        return [bypass, to];
      }
      return [to];
    }

    if (fromBank === 'west') {
      const prefix =
        from.z < -4.2 && from.x < -3.2 ? [{ x: -2.15, z: -2.6 }] : [];
      return [
        ...prefix,
        { ...this.bridgeWestApproach },
        { ...this.bridgeCenter },
        { ...this.bridgeEastApproach },
        to,
      ];
    }

    const suffix =
      to.z < -4.2 && to.x < -3.2 ? [{ x: -2.15, z: -2.6 }] : [];
    return [
      { ...this.bridgeEastApproach },
      { ...this.bridgeCenter },
      { ...this.bridgeWestApproach },
      ...suffix,
      to,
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

    // 2. Se estiver sobre o vão da ponte em travessia, mantém no corredor das tábuas sem cair na água
    const bridgeLocal = worldToBridgeLocal(x, z);
    const onBridgeSpan =
      Math.abs(bridgeLocal.lx) <= 3.65 && Math.abs(bridgeLocal.lz) <= 0.85;

    if (allowBridgeCrossing && onBridgeSpan) {
      if (Math.abs(bridgeLocal.lx) <= 3.15) {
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
