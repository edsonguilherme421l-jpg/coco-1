import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PUBLIC_ASSETS_AUDIT } from './assetManifest';

THREE.Cache.enabled = true;

export interface LoadedGlbEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface LoadedWorldAssets {
  loadedGlbs: Map<string, LoadedGlbEntry>;
  missingGlbKeys: string[];
  dispose: () => void;
}

export interface NormalizeGlbOptions {
  targetSpan: number;
  matchAxis: 'height' | 'longest-xz';
  orientLongestAxisToX?: boolean;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * Normaliza escala, orientação opcional e pivô de um modelo GLB carregado:
 * centraliza X/Z em (0, 0) e alinha a base mínima (min.y) em y = 0.
 */
export function normalizeGlbModel(
  model: THREE.Group,
  options: NormalizeGlbOptions,
): THREE.Group {
  if (options.orientLongestAxisToX) {
    model.updateMatrixWorld(true);
    _box.setFromObject(model);
    _box.getSize(_size);
    if (_size.z > _size.x) {
      model.rotation.y += Math.PI / 2;
    }
  }

  model.updateMatrixWorld(true);
  _box.setFromObject(model);
  _box.getSize(_size);

  const currentSpan =
    options.matchAxis === 'height' ? _size.y : Math.max(_size.x, _size.z);

  if (currentSpan > 0.00001) {
    const scaleFactor = options.targetSpan / currentSpan;
    model.scale.multiplyScalar(scaleFactor);
  }

  model.updateMatrixWorld(true);
  _box.setFromObject(model);
  _box.getCenter(_center);

  const pivot = new THREE.Group();
  model.position.x -= _center.x;
  model.position.y -= _box.min.y;
  model.position.z -= _center.z;
  pivot.add(model);

  return pivot;
}

export interface InstancedGlbPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
}

function tuneFoliageMaterial(mat: THREE.Material): void {
  const stdMat = mat as THREE.MeshStandardMaterial;
  if (stdMat.transparent && stdMat.map) {
    stdMat.transparent = false;
    stdMat.alphaTest = 0.42;
    stdMat.depthWrite = true;
    stdMat.side = THREE.DoubleSide;
    stdMat.needsUpdate = true;
  }
}

/**
 * Extrai geometrias já normalizadas (com escala/pivô aplicados aos vértices)
 * e ajusta materiais de folhagem com alpha-cutout para uso seguro em InstancedMesh.
 */
export function extractInstancedParts(
  scene: THREE.Group,
  options: NormalizeGlbOptions,
): InstancedGlbPart[] {
  const pivot = normalizeGlbModel(scene, options);
  pivot.updateMatrixWorld(true);

  const parts: InstancedGlbPart[] = [];
  pivot.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const bakedGeo = mesh.geometry.clone();
      bakedGeo.applyMatrix4(mesh.matrixWorld);
      bakedGeo.computeBoundingBox();
      bakedGeo.computeBoundingSphere();

      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(tuneFoliageMaterial);
      } else if (mesh.material) {
        tuneFoliageMaterial(mesh.material);
      }

      parts.push({
        geometry: bakedGeo,
        material: mesh.material,
      });
    }
  });

  return parts;
}

function disposeMaterialAndTextures(mat: THREE.Material): void {
  const stdMat = mat as THREE.MeshStandardMaterial;
  const texProps: Array<keyof THREE.MeshStandardMaterial> = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
  ];
  for (const prop of texProps) {
    const value = stdMat[prop];
    if (value instanceof THREE.Texture) {
      value.dispose();
    }
  }
  mat.dispose();
}

/**
 * Carregador modular para modelos GLB reais.
 * Só tenta carregar entradas marcadas como `existsInPublicAssets: true` no manifesto,
 * evitando requisições 404 para modelos ainda não adicionados ao projeto.
 */
export async function loadAvailableWorldAssets(): Promise<LoadedWorldAssets> {
  const manager = new THREE.LoadingManager();
  const gltfLoader = new GLTFLoader(manager);
  const loadedGlbs = new Map<string, LoadedGlbEntry>();
  const missingGlbKeys: string[] = [];

  const glbEntries = PUBLIC_ASSETS_AUDIT.filter((entry) => entry.kind === 'glb');

  await Promise.all(
    glbEntries.map(async (entry) => {
      if (!entry.existsInPublicAssets) {
        missingGlbKeys.push(entry.key);
        return;
      }

      try {
        const gltf = await gltfLoader.loadAsync(entry.expectedPath);
        gltf.scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
              mesh.frustumCulled = false;
            }
          }
        });
        loadedGlbs.set(entry.key, {
          scene: gltf.scene,
          animations: gltf.animations ?? [],
        });
      } catch {
        missingGlbKeys.push(entry.key);
      }
    }),
  );

  return {
    loadedGlbs,
    missingGlbKeys,
    dispose: () => {
      loadedGlbs.forEach(({ scene }) => {
        scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.geometry?.dispose();
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach(disposeMaterialAndTextures);
            } else if (mesh.material) {
              disposeMaterialAndTextures(mesh.material);
            }
          }
        });
      });
      loadedGlbs.clear();
    },
  };
}
