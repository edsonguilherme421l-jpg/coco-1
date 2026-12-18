import * as THREE from 'three';
import type { LowPolyPaletteMaterials } from '../materials/lowPolyMaterials';
import { getTerrainHeight } from '../terrain/terrainMath';
import { HIDDEN_ITEMS, type HiddenItemDef } from '../../personagem/vida/cocoFase2b';

/**
 * Itens escondidos colecionáveis (Fase 2B): castanha dourada atrás da
 * cabana, cristal do riacho que brilha no escuro e pena azul na trilha
 * leste. Brilho discreto, alvo de toque generoso, visual natural.
 * Item coletado some e não reaparece (persistência na lógica da 2B).
 */

export interface HiddenItemsSystem {
  group: THREE.Group;
  /** Esconde o item coletado (definitivo). */
  setCollected: (itemId: string) => void;
  isCollectedVisual: (itemId: string) => boolean;
  getWorldPosition: (itemId: string, target: THREE.Vector3) => THREE.Vector3 | null;
  update: (elapsedTime: number, nightFactor: number) => void;
  dispose: () => void;
}

interface ItemVisual {
  def: HiddenItemDef;
  group: THREE.Group;
  glowMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshStandardMaterial;
  baseY: number;
  collected: boolean;
}

export function buildHiddenItems(
  materials: LowPolyPaletteMaterials,
): HiddenItemsSystem {
  const group = new THREE.Group();
  group.name = 'ItensEscondidos';
  const geometries: THREE.BufferGeometry[] = [];
  const ownMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const visuals: ItemVisual[] = [];

  for (const def of HIDDEN_ITEMS) {
    const itemGroup = new THREE.Group();
    itemGroup.name = `ItemEscondido:${def.id}`;
    const groundY = getTerrainHeight(def.position.x, def.position.z);
    // Cristal mora na beirinha da água: um pouquinho acima da lâmina.
    const baseY = def.id === 'cristal-do-riacho' ? 0.16 : groundY;
    itemGroup.position.set(def.position.x, baseY, def.position.z);

    let coreMat: THREE.MeshStandardMaterial;

    if (def.id === 'castanha-dourada') {
      coreMat = new THREE.MeshStandardMaterial({
        color: '#d9a441',
        roughness: 0.35,
        metalness: 0.45,
        emissive: '#8a5a12',
        emissiveIntensity: 0.35,
        flatShading: true,
      });
      const nut = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.17, 10, 8)),
        coreMat,
      );
      nut.scale.set(1, 1.18, 1);
      nut.position.y = 0.2;
      nut.castShadow = true;
      const cap = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.15, 0.14, 9)),
        materials.woodDark,
      );
      cap.position.y = 0.4;
      cap.castShadow = true;
      const stem = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.025, 0.035, 0.14, 6)),
        materials.woodDark,
      );
      stem.position.y = 0.5;
      stem.rotation.z = 0.35;
      // Samambaias ao redor: escondida, mas achável.
      itemGroup.add(nut, cap, stem);
      for (let i = 0; i < 5; i++) {
        const fern = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(0.16, 0.5, 6)),
          materials.moss,
        );
        const angle = (i / 5) * Math.PI * 2 + 0.4;
        fern.position.set(Math.cos(angle) * 0.34, 0.2, Math.sin(angle) * 0.34);
        fern.rotation.set(Math.sin(angle) * 0.45, 0, Math.cos(angle) * 0.45);
        itemGroup.add(fern);
      }
    } else if (def.id === 'cristal-do-riacho') {
      coreMat = new THREE.MeshStandardMaterial({
        color: '#9fd8e8',
        roughness: 0.15,
        metalness: 0.1,
        emissive: '#3d7ea6',
        emissiveIntensity: 0.25,
        flatShading: true,
        transparent: true,
        opacity: 0.92,
      });
      const crystal = new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.22, 0)),
        coreMat,
      );
      crystal.scale.set(0.75, 1.5, 0.75);
      crystal.position.y = 0.22;
      crystal.rotation.y = 0.6;
      crystal.castShadow = true;
      const shard = new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.11, 0)),
        coreMat,
      );
      shard.scale.set(0.7, 1.4, 0.7);
      shard.position.set(0.2, 0.1, 0.12);
      shard.rotation.z = -0.4;
      const pebble = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(0.2, 0)),
        materials.stone,
      );
      pebble.scale.set(1.3, 0.45, 1);
      pebble.position.y = -0.02;
      itemGroup.add(crystal, shard, pebble);
    } else {
      // Pena azul do pinheiro: lâmina achatada + cabinho, pousada na trilha.
      coreMat = new THREE.MeshStandardMaterial({
        color: '#5b8fc9',
        roughness: 0.7,
        emissive: '#24466e',
        emissiveIntensity: 0.3,
        flatShading: true,
        side: THREE.DoubleSide,
      });
      const blade = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.16, 0.62, 7)),
        coreMat,
      );
      blade.scale.set(1, 1, 0.22);
      blade.position.y = 0.3;
      blade.rotation.z = 0.5;
      blade.castShadow = true;
      const quill = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.018, 0.028, 0.5, 6)),
        materials.woodWarm,
      );
      quill.position.set(-0.12, 0.16, 0);
      quill.rotation.z = 0.5;
      const mossPad = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(0.26, 0)),
        materials.moss,
      );
      mossPad.scale.set(1.25, 0.32, 1.05);
      mossPad.position.y = 0.03;
      itemGroup.add(blade, quill, mossPad);
    }
    ownMaterials.push(coreMat);

    // Halo de brilho discreto (sem luz dinâmica: leve no celular).
    const glowMat = new THREE.MeshBasicMaterial({
      color: def.glowsAtNight ? '#8fd4ff' : '#ffe29a',
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    ownMaterials.push(glowMat);
    const glow = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.33, 12, 10)),
      glowMat,
    );
    glow.position.y = 0.28;
    itemGroup.add(glow);

    // Alvo de toque generoso pro celular.
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    ownMaterials.push(hitMat);
    const hit = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.95, 10, 8)),
      hitMat,
    );
    hit.name = `ItemEscondido:${def.id}`;
    hit.position.y = 0.3;
    itemGroup.add(hit);

    group.add(itemGroup);
    visuals.push({ def, group: itemGroup, glowMat, coreMat, baseY, collected: false });
  }

  return {
    group,
    setCollected: (itemId: string) => {
      const visual = visuals.find((v) => v.def.id === itemId);
      if (!visual) return;
      visual.collected = true;
      visual.group.visible = false;
    },
    isCollectedVisual: (itemId: string) =>
      visuals.find((v) => v.def.id === itemId)?.collected ?? false,
    getWorldPosition: (itemId: string, target: THREE.Vector3) => {
      const visual = visuals.find((v) => v.def.id === itemId);
      if (!visual) return null;
      return target.set(
        visual.def.position.x,
        visual.baseY + 0.35,
        visual.def.position.z,
      );
    },
    update: (elapsedTime: number, nightFactor: number) => {
      for (const visual of visuals) {
        if (visual.collected) continue;
        const pulse = 0.5 + Math.sin(elapsedTime * 2.2 + visual.def.position.x) * 0.5;
        if (visual.def.glowsAtNight) {
          // Segredo da noite: de dia quase some, no escuro acende forte.
          visual.glowMat.opacity = 0.05 + nightFactor * (0.34 + pulse * 0.2);
          visual.coreMat.emissiveIntensity = 0.18 + nightFactor * (1.5 + pulse * 0.7);
        } else {
          visual.glowMat.opacity = 0.05 + pulse * 0.06 + nightFactor * 0.1;
          visual.coreMat.emissiveIntensity = 0.3 + pulse * 0.25 + nightFactor * 0.3;
        }
        // Flutua de leve, como se o bosque estivesse mostrando o segredo.
        visual.group.position.y =
          visual.baseY + Math.sin(elapsedTime * 1.6 + visual.def.position.z) * 0.03;
        visual.group.rotation.y =
          Math.sin(elapsedTime * 0.7 + visual.def.position.x) * 0.14;
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      ownMaterials.forEach((m) => m.dispose());
    },
  };
}
