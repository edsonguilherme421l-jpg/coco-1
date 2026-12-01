import * as THREE from 'three';

export interface LowPolyPaletteMaterials {
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshPhysicalMaterial;
  woodDark: THREE.MeshStandardMaterial;
  woodWarm: THREE.MeshStandardMaterial;
  woodRoof: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  moss: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  oakFoliage: THREE.MeshStandardMaterial;
  bushFoliage: THREE.MeshStandardMaterial;
  grassBlade: THREE.MeshStandardMaterial;
  mushroomStem: THREE.MeshStandardMaterial;
  mushroomCap: THREE.MeshStandardMaterial;
  flowerPetal: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  smokePuff: THREE.MeshStandardMaterial;
  metalDark: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createLowPolyMaterials(
  isSoftwareGl: boolean,
): LowPolyPaletteMaterials {
  const terrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });

  const water = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#57b3d9'),
    roughness: 0.16,
    metalness: 0.05,
    flatShading: true,
    transparent: true,
    opacity: isSoftwareGl ? 0.86 : 0.88,
    clearcoat: isSoftwareGl ? 0 : 0.85,
    clearcoatRoughness: 0.12,
  });

  const woodDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#5c3c24'),
    roughness: 0.88,
    metalness: 0.0,
    flatShading: true,
  });

  const woodWarm = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8f5c34'),
    roughness: 0.82,
    metalness: 0.0,
    flatShading: true,
  });

  const woodRoof = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f472a'),
    roughness: 0.85,
    metalness: 0.0,
    flatShading: true,
  });

  const stone = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7f8384'),
    roughness: 0.9,
    metalness: 0.04,
    flatShading: true,
  });

  const moss = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#629245'),
    roughness: 0.88,
    metalness: 0.0,
    flatShading: true,
  });

  const pineFoliage = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.82,
    metalness: 0.0,
    flatShading: true,
  });

  const oakFoliage = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.8,
    metalness: 0.0,
    flatShading: true,
  });

  const bushFoliage = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.84,
    metalness: 0.0,
    flatShading: true,
  });

  const grassBlade = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.78,
    metalness: 0.0,
    flatShading: true,
  });

  const mushroomStem = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f7edd8'),
    roughness: 0.75,
    metalness: 0.0,
    flatShading: true,
  });

  const mushroomCap = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.62,
    metalness: 0.0,
    flatShading: true,
  });

  const flowerPetal = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: 0.58,
    metalness: 0.0,
    flatShading: true,
  });

  const lanternGlow = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffd37a'),
    emissive: new THREE.Color('#ffaa33'),
    emissiveIntensity: 1.5,
    roughness: 0.35,
    metalness: 0.1,
    flatShading: true,
  });

  const windowGlow = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffcf75'),
    emissive: new THREE.Color('#f59a2e'),
    emissiveIntensity: 1.2,
    roughness: 0.3,
    metalness: 0.0,
    flatShading: true,
  });

  const smokePuff = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#efe7da'),
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
    flatShading: true,
  });

  const metalDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b3a36'),
    roughness: 0.42,
    metalness: 0.65,
    flatShading: true,
  });

  const allMaterials = [
    terrain,
    water,
    woodDark,
    woodWarm,
    woodRoof,
    stone,
    moss,
    pineFoliage,
    oakFoliage,
    bushFoliage,
    grassBlade,
    mushroomStem,
    mushroomCap,
    flowerPetal,
    lanternGlow,
    windowGlow,
    smokePuff,
    metalDark,
  ];

  return {
    terrain,
    water,
    woodDark,
    woodWarm,
    woodRoof,
    stone,
    moss,
    pineFoliage,
    oakFoliage,
    bushFoliage,
    grassBlade,
    mushroomStem,
    mushroomCap,
    flowerPetal,
    lanternGlow,
    windowGlow,
    smokePuff,
    metalDark,
    dispose: () => {
      allMaterials.forEach((mat) => mat.dispose());
    },
  };
}
