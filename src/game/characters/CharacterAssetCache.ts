import * as THREE from 'three';
import { applySubsurfaceScattering } from '../world/SubsurfaceScattering';
import {
  createSharedSurfaceBumpTexture,
  createStylizedFaceTexture,
} from './CharacterTextures';
import type { CharacterVisualSpec } from './characterVisualSpecs';

export interface CharacterMaterialSet {
  skinMat: THREE.MeshStandardMaterial;
  faceMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  whiteMat: THREE.MeshStandardMaterial;
  tunicMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  trouserMat: THREE.MeshStandardMaterial;
  bootMat: THREE.MeshStandardMaterial;
  beltMat: THREE.MeshStandardMaterial;
  metalMat: THREE.MeshStandardMaterial;
  capeMat: THREE.MeshStandardMaterial;
  darkClothMat: THREE.MeshStandardMaterial;
  lensMat: THREE.MeshStandardMaterial;
}

interface CachedPaletteEntry {
  materials: CharacterMaterialSet;
  faceMap: THREE.CanvasTexture | null;
  refCount: number;
}

const geometryCache = new Map<string, THREE.BufferGeometry>();
const paletteCache = new Map<string, CachedPaletteEntry>();

interface SharedSurfaceBumpMaps {
  cloth: THREE.CanvasTexture | null;
  leather: THREE.CanvasTexture | null;
  hair: THREE.CanvasTexture | null;
  metal: THREE.CanvasTexture | null;
}

let sharedBumps: SharedSurfaceBumpMaps | null = null;

function getSharedBumps(): SharedSurfaceBumpMaps {
  if (!sharedBumps) {
    sharedBumps = {
      cloth: createSharedSurfaceBumpTexture('cloth'),
      leather: createSharedSurfaceBumpTexture('leather'),
      hair: createSharedSurfaceBumpTexture('hair'),
      metal: createSharedSurfaceBumpTexture('metal'),
    };
  }
  return sharedBumps;
}

export function acquireCachedGeometry<T extends THREE.BufferGeometry>(
  key: string,
  factory: () => T,
): T {
  const existing = geometryCache.get(key);
  if (existing) {
    return existing as T;
  }
  const created = factory();
  geometryCache.set(key, created);
  return created;
}

export function acquireCharacterMaterials(
  spec: CharacterVisualSpec,
): CharacterMaterialSet {
  const existing = paletteCache.get(spec.id);
  if (existing) {
    existing.refCount += 1;
    return existing.materials;
  }

  const bumps = getSharedBumps();
  const faceMap = createStylizedFaceTexture({
    skinColor: spec.skinColor,
    eyeColor: spec.eyeColor,
    hairColor: spec.hairColor,
    gender: spec.gender,
    facialFeature: spec.facialFeature,
  });

  const materials: CharacterMaterialSet = {
    skinMat: new THREE.MeshStandardMaterial({
      color: spec.skinColor,
      roughness: 0.72,
      metalness: 0.0,
    }),
    faceMat: new THREE.MeshStandardMaterial({
      // White base when faceMap exists so sRGB albedo stays faithful; skinColor fallback in headless Node
      color: faceMap ? 0xffffff : spec.skinColor,
      map: faceMap,
      roughness: 0.72,
      metalness: 0.0,
    }),
    hairMat: new THREE.MeshStandardMaterial({
      color: spec.hairColor,
      bumpMap: bumps.hair,
      bumpScale: 0.012,
      roughness: 0.62,
      metalness: 0.06,
    }),
    eyeMat: new THREE.MeshStandardMaterial({
      color: spec.eyeColor,
      roughness: 0.22,
      metalness: 0.05,
    }),
    whiteMat: new THREE.MeshStandardMaterial({
      color: 0xf1ece3,
      bumpMap: bumps.cloth,
      bumpScale: 0.01,
      roughness: 0.78,
      metalness: 0.02,
    }),
    tunicMat: new THREE.MeshStandardMaterial({
      color: spec.tunicColor,
      bumpMap: spec.metallicTorso ? bumps.metal : bumps.cloth,
      bumpScale: spec.metallicTorso ? 0.008 : 0.014,
      roughness: spec.metallicTorso ? 0.28 : 0.82,
      metalness: spec.metallicTorso ? 0.72 : 0.04,
    }),
    accentMat: new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      bumpMap: bumps.cloth,
      bumpScale: 0.01,
      roughness: 0.56,
      metalness: 0.16,
    }),
    trouserMat: new THREE.MeshStandardMaterial({
      color: spec.trouserColor,
      bumpMap: bumps.cloth,
      bumpScale: 0.012,
      roughness: 0.86,
      metalness: 0.02,
    }),
    bootMat: new THREE.MeshStandardMaterial({
      color: spec.bootColor,
      bumpMap: bumps.leather,
      bumpScale: 0.014,
      roughness: 0.54,
      metalness: 0.08,
    }),
    beltMat: new THREE.MeshStandardMaterial({
      color: spec.beltColor,
      bumpMap: bumps.leather,
      bumpScale: 0.014,
      roughness: 0.52,
      metalness: 0.08,
    }),
    metalMat: new THREE.MeshStandardMaterial({
      color: spec.metalColor,
      bumpMap: bumps.metal,
      bumpScale: 0.008,
      roughness: 0.24,
      metalness: 0.84,
    }),
    capeMat: new THREE.MeshStandardMaterial({
      color: spec.capeColor,
      bumpMap: bumps.cloth,
      bumpScale: 0.015,
      roughness: 0.86,
      metalness: 0.03,
      side: THREE.DoubleSide,
    }),
    darkClothMat: new THREE.MeshStandardMaterial({
      color: 0x202228,
      bumpMap: bumps.cloth,
      bumpScale: 0.012,
      roughness: 0.82,
      metalness: 0.04,
    }),
    lensMat: new THREE.MeshStandardMaterial({
      color: 0x89d6eb,
      roughness: 0.12,
      metalness: 0.35,
      emissive: 0x163847,
      emissiveIntensity: 0.38,
    }),
  };

  applySubsurfaceScattering(materials.skinMat, 'skin', 1.0);
  applySubsurfaceScattering(materials.faceMat, 'skin', 0.9);

  paletteCache.set(spec.id, { materials, faceMap, refCount: 1 });
  return materials;
}

export function releaseCharacterMaterials(characterId: string): void {
  const entry = paletteCache.get(characterId);
  if (!entry) return;
  entry.refCount -= 1;
  if (entry.refCount <= 0) {
    Object.values(entry.materials).forEach((mat) => {
      mat.dispose();
    });
    entry.faceMap?.dispose();
    paletteCache.delete(characterId);
  }
}

export function getActivePaletteCacheCount(): number {
  return paletteCache.size;
}
