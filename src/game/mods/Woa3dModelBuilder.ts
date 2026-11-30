import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { ModAssetReadResult } from '../../utils/platformExit';
import type { Woa3dModelDescriptor } from './modTypes';
import { normalizeModAssetPath } from './ModAssetResolver';

export interface ModMaterialLike {
  id: string;
  modId: string;
  color?: string | number;
  roughness?: number;
  metalness?: number;
  emissive?: string | number;
  emissiveIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  doubleSided?: boolean;
  map?: string;
  normalMap?: string;
  roughnessMap?: string;
  metalnessMap?: string;
  emissiveMap?: string;
  alphaMap?: string;
  aoMap?: string;
}

export interface Woa3dColliderSpec {
  shape: 'box' | 'sphere' | 'capsule';
  size: [number, number, number];
  center: [number, number, number];
  radius?: number;
  enabled: boolean;
}

type Woa3dModelLookup = (modelRefOrId: string) => Woa3dModelDescriptor | undefined;
type ModTextureUrlProvider = (canonicalRef: string) => Promise<string | null>;
type ModModelAssetReadProvider = (canonicalRef: string) => Promise<ModAssetReadResult | null>;
type ModMaterialLookup = (materialId: string) => ModMaterialLike | undefined;
type ModAnimationLookup = (animId: string) => Record<string, unknown> | undefined;
type Woa3dAssetLogger = (message: string, modId?: string) => void;

interface CachedExternalModelTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

let externalModelResolver: Woa3dModelLookup | null = null;
let externalTextureUrlProvider: ModTextureUrlProvider | null = null;
let externalModelAssetReadProvider: ModModelAssetReadProvider | null = null;
let externalMaterialProvider: ModMaterialLookup | null = null;
let externalAnimationProvider: ModAnimationLookup | null = null;
let externalAssetLogger: Woa3dAssetLogger | null = null;

const externalParsedModelCache = new Map<string, Promise<CachedExternalModelTemplate | null>>();

export function setExternalWoa3dModelProvider(provider: Woa3dModelLookup | null): void {
  externalModelResolver = provider;
}

export function setExternalModTextureUrlProvider(provider: ModTextureUrlProvider | null): void {
  externalTextureUrlProvider = provider;
}

export function setExternalModModelAssetProvider(provider: ModModelAssetReadProvider | null): void {
  externalModelAssetReadProvider = provider;
}

export function setExternalModMaterialProvider(provider: ModMaterialLookup | null): void {
  externalMaterialProvider = provider;
}

export function setExternalModAnimationProvider(provider: ModAnimationLookup | null): void {
  externalAnimationProvider = provider;
}

export function setExternalWoa3dAssetLogger(logger: Woa3dAssetLogger | null): void {
  externalAssetLogger = logger;
}

export function clearExternalModelCache(): void {
  externalParsedModelCache.clear();
}

export function resolveExternalWoa3dModel(
  modelRefOrId: string | undefined,
): Woa3dModelDescriptor | undefined {
  if (!modelRefOrId || !externalModelResolver) return undefined;
  return externalModelResolver(modelRefOrId);
}

export function isExternalMeshModelPath(modelPath: string | undefined): boolean {
  if (!modelPath) return false;
  return /\.(glb|gltf|obj)(?:[?#].*)?$/i.test(modelPath.trim());
}

/**
 * Advances any Three.js AnimationMixers attached to a mod 3D model hierarchy.
 * Safe and zero-cost if the object tree has no mixers.
 */
export function updateModModelAnimations(
  root: THREE.Object3D | null | undefined,
  dt: number,
): void {
  if (!root || !Number.isFinite(dt) || dt <= 0) return;
  const safeDt = Math.min(0.1, dt);
  root.traverse((obj) => {
    const mixers = obj.userData?.__modAnimMixers as THREE.AnimationMixer[] | undefined;
    if (Array.isArray(mixers)) {
      for (let i = 0; i < mixers.length; i++) {
        mixers[i].update(safeDt);
      }
    }
  });
}

function attachMixersToGroup(
  root: THREE.Object3D,
  clips: THREE.AnimationClip[],
  disposables: Array<{ dispose: () => void }>,
): void {
  if (!clips.length) return;
  const mixer = new THREE.AnimationMixer(root);
  const existing = (root.userData.__modAnimMixers as THREE.AnimationMixer[] | undefined) ?? [];
  existing.push(mixer);
  root.userData.__modAnimMixers = existing;
  for (const clip of clips) {
    const action = mixer.clipAction(clip);
    action.play();
  }
  disposables.push({
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  const buf = (globalThis as { Buffer?: { from: (s: string, enc: string) => Uint8Array } }).Buffer?.from(clean, 'base64');
  return buf ? new Uint8Array(buf) : new Uint8Array(0);
}

function uint8ToUtf8String(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function extractModIdFromRef(ref: string): string {
  const idx = ref.indexOf('://');
  if (idx > 0) return ref.slice(0, idx);
  return '';
}

function resolveModMaterialRef(
  rawRef: unknown,
  modId: string,
  visited = new Set<string>(),
): ModMaterialLike | undefined {
  if (!externalMaterialProvider || typeof rawRef !== 'string' || !rawRef.trim()) {
    return undefined;
  }
  const trimmed = rawRef.trim();
  const visitKey = !trimmed.includes(':') && modId ? `${modId}:${trimmed}` : trimmed;
  if (visited.has(visitKey)) {
    externalAssetLogger?.(
      `[ModAsset] Cyclic material reference detected at "${visitKey}".`,
      modId || undefined,
    );
    return undefined;
  }
  visited.add(visitKey);
  const direct = externalMaterialProvider(trimmed);
  const resolved = direct ?? (!trimmed.includes(':') && modId ? externalMaterialProvider(`${modId}:${trimmed}`) : undefined);
  if (!resolved) return undefined;
  const resolvedRec = resolved as unknown as Record<string, unknown>;
  const parentRef = resolvedRec.extends ?? resolvedRec.parentMaterialId;
  if (typeof parentRef === 'string' && parentRef.trim()) {
    const parent = resolveModMaterialRef(parentRef, modId, visited);
    if (parent) {
      return { ...parent, ...resolved };
    }
  }
  return resolved;
}

function resolveModAnimationRef(
  rawRef: unknown,
  modId: string,
  visited = new Set<string>(),
): Record<string, unknown> | undefined {
  if (!externalAnimationProvider || typeof rawRef !== 'string' || !rawRef.trim()) {
    return undefined;
  }
  const trimmed = rawRef.trim();
  const visitKey = !trimmed.includes(':') && modId ? `${modId}:${trimmed}` : trimmed;
  if (visited.has(visitKey)) {
    externalAssetLogger?.(
      `[ModAsset] Cyclic animation reference detected at "${visitKey}".`,
      modId || undefined,
    );
    return undefined;
  }
  visited.add(visitKey);
  const direct = externalAnimationProvider(trimmed);
  const resolved = direct ?? (!trimmed.includes(':') && modId ? externalAnimationProvider(`${modId}:${trimmed}`) : undefined);
  if (!resolved) return undefined;
  const parentRef = resolved.extends ?? resolved.parentAnimationId;
  if (typeof parentRef === 'string' && parentRef.trim()) {
    const parent = resolveModAnimationRef(parentRef, modId, visited);
    if (parent) {
      return { ...parent, ...resolved };
    }
  }
  return resolved;
}

async function loadAndParseExternalMeshTemplate(
  canonicalRef: string,
): Promise<CachedExternalModelTemplate | null> {
  if (!externalModelAssetReadProvider) return null;
  const modId = extractModIdFromRef(canonicalRef);
  try {
    const res = await externalModelAssetReadProvider(canonicalRef);
    if (!res || !res.ok || !res.base64) {
      externalAssetLogger?.(
        `[ModAsset] Failed reading 3D model "${canonicalRef}": ${res?.error ?? 'ASSET_READ_FAILED'}.`,
        modId || undefined,
      );
      return null;
    }

    const bytes = base64ToUint8Array(res.base64);
    const lower = canonicalRef.toLowerCase();

    if (lower.endsWith('.obj')) {
      const loader = new OBJLoader();
      const objGroup = loader.parse(uint8ToUtf8String(bytes));
      return { scene: objGroup, animations: [] };
    }

    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
      const loader = new GLTFLoader();
      const arrayBuf = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      const gltf = await loader.parseAsync(arrayBuf, '');
      const root = gltf.scene || new THREE.Group();
      return {
        scene: root,
        animations: Array.isArray(gltf.animations) ? gltf.animations : [],
      };
    }
  } catch (err) {
    externalAssetLogger?.(
      `[ModAsset] Failed parsing 3D model "${canonicalRef}": ${err instanceof Error ? err.message : 'PARSE_ERROR'}.`,
      modId || undefined,
    );
  }
  return null;
}

function getCachedExternalModelTemplate(
  canonicalRef: string,
): Promise<CachedExternalModelTemplate | null> {
  const key = canonicalRef.trim();
  let promise = externalParsedModelCache.get(key);
  if (!promise) {
    promise = loadAndParseExternalMeshTemplate(key);
    externalParsedModelCache.set(key, promise);
  }
  return promise;
}

type PbrTextureSlot =
  | 'map'
  | 'normalMap'
  | 'roughnessMap'
  | 'metalnessMap'
  | 'emissiveMap'
  | 'alphaMap'
  | 'aoMap';

function ensureUv2IfNeeded(geo: THREE.BufferGeometry | undefined): void {
  if (!geo) return;
  if (!geo.attributes.uv2 && geo.attributes.uv) {
    geo.setAttribute('uv2', geo.attributes.uv.clone());
  }
}

function attachPbrTextureSlot(
  mesh: THREE.Mesh,
  mat: THREE.MeshStandardMaterial,
  slot: PbrTextureSlot,
  rawTextureRef: unknown,
  modId: string,
  modelLabel: string,
  disposables: Array<{ dispose: () => void }>,
): void {
  if (typeof rawTextureRef !== 'string' || !rawTextureRef.trim() || !modId) return;
  const norm = normalizeModAssetPath(modId, rawTextureRef);
  if (!norm.ok) {
    externalAssetLogger?.(
      `[ModAsset] Invalid ${slot} texture reference "${rawTextureRef}" in model "${modelLabel}": ${norm.message}`,
      modId,
    );
    return;
  }
  if (!externalTextureUrlProvider) return;

  if (slot === 'aoMap') {
    ensureUv2IfNeeded(mesh.geometry);
  }

  let cancelled = false;
  let loadedTexture: THREE.Texture | null = null;
  disposables.push({
    dispose: () => {
      cancelled = true;
      if (loadedTexture) {
        loadedTexture.dispose();
        loadedTexture = null;
      }
    },
  });

  void externalTextureUrlProvider(norm.canonicalRef)
    .then((dataUrl) => {
      if (cancelled || mesh.userData.__isPreviewMesh === true) return;
      if (!dataUrl) {
        externalAssetLogger?.(
          `[ModAsset] Missing ${slot} texture "${norm.canonicalRef}" referenced by model "${modelLabel}".`,
          modId,
        );
        return;
      }
      if (typeof Image === 'undefined') return;
      const loader = new THREE.TextureLoader();
      loader.load(
        dataUrl,
        (tex) => {
          if (cancelled || mesh.userData.__isPreviewMesh === true) {
            tex.dispose();
            return;
          }
          // Per Three.js PBR specification: sRGB for color/emissive maps, linear NoColorSpace for data maps
          tex.colorSpace =
            slot === 'map' || slot === 'emissiveMap'
              ? THREE.SRGBColorSpace
              : THREE.NoColorSpace;
          tex.needsUpdate = true;
          loadedTexture = tex;
          if (slot === 'map') mat.map = tex;
          else if (slot === 'normalMap') mat.normalMap = tex;
          else if (slot === 'roughnessMap') mat.roughnessMap = tex;
          else if (slot === 'metalnessMap') mat.metalnessMap = tex;
          else if (slot === 'emissiveMap') mat.emissiveMap = tex;
          else if (slot === 'alphaMap') {
            mat.alphaMap = tex;
            mat.transparent = true;
          } else if (slot === 'aoMap') {
            ensureUv2IfNeeded(mesh.geometry);
            mat.aoMap = tex;
          }
          mat.needsUpdate = true;
        },
        undefined,
        () => {
          externalAssetLogger?.(
            `[ModAsset] Failed decoding ${slot} texture "${norm.canonicalRef}" for model "${modelLabel}".`,
            modId,
          );
        },
      );
    })
    .catch((err) => {
      externalAssetLogger?.(
        `[ModAsset] Failed loading ${slot} texture "${norm.canonicalRef}" for model "${modelLabel}": ${err instanceof Error ? err.message : 'TEXTURE_LOAD_FAILED'}`,
        modId,
      );
    });
}

function applyTextureToObject3D(
  root: THREE.Object3D,
  textureRef: string,
  modId: string,
  disposables: Array<{ dispose: () => void }>,
): void {
  if (!modId || !externalTextureUrlProvider || typeof Image === 'undefined') return;
  const norm = normalizeModAssetPath(modId, textureRef);
  if (!norm.ok) return;
  let cancelled = false;
  let tex: THREE.Texture | null = null;
  disposables.push({
    dispose: () => {
      cancelled = true;
      tex?.dispose();
      tex = null;
    },
  });
  void externalTextureUrlProvider(norm.canonicalRef)
    .then((dataUrl) => {
      if (cancelled || !dataUrl || typeof Image === 'undefined') return;
      new THREE.TextureLoader().load(
        dataUrl,
        (loaded) => {
          if (cancelled) {
            loaded.dispose();
            return;
          }
          loaded.colorSpace = THREE.SRGBColorSpace;
          loaded.needsUpdate = true;
          tex = loaded;
          root.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              for (const m of mats) {
                if (m && 'map' in m) {
                  (m as THREE.MeshStandardMaterial).map = loaded;
                  m.needsUpdate = true;
                }
              }
            }
          });
        },
        undefined,
        () => {
          externalAssetLogger?.(
            `[ModAsset] Failed decoding texture "${norm.canonicalRef}".`,
            modId,
          );
        },
      );
    })
    .catch((err) => {
      externalAssetLogger?.(
        `[ModAsset] Failed loading texture "${norm.canonicalRef}": ${err instanceof Error ? err.message : 'TEXTURE_LOAD_FAILED'}`,
        modId,
      );
    });
}

export interface AttachExternalModelOptions {
  categoryHint?: string;
  fallbackColor?: number;
  texturePath?: string;
  modId?: string;
  fallbackNodesToHide?: THREE.Object3D[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  targetMaxDimension?: number;
}

/**
 * Resolves either a `.woa3d` descriptor (synchronously) or `.glb` / `.gltf` / `.obj`
 * asset (asynchronously) and attaches the resulting model into `targetGroup`.
 * Returns true if a valid mod model path was recognized and scheduled/attached.
 */
export function attachExternalModelByPath(
  targetGroup: THREE.Group,
  modelPath: string | undefined,
  disposables: Array<{ dispose: () => void }>,
  options?: AttachExternalModelOptions,
): boolean {
  if (!modelPath || typeof modelPath !== 'string' || !modelPath.trim()) {
    return false;
  }

  const woaModel = resolveExternalWoa3dModel(modelPath);
  if (woaModel) {
    const built = buildGroupFromWoa3dModel(woaModel, {
      categoryHint: options?.categoryHint,
      fallbackColor: options?.fallbackColor,
    });
    if (options?.texturePath) {
      applyTextureToObject3D(
        built.group,
        options.texturePath,
        options.modId ?? woaModel.modId,
        disposables,
      );
    }
    if (options?.fallbackNodesToHide) {
      for (const node of options.fallbackNodesToHide) {
        node.visible = false;
      }
    }
    targetGroup.add(built.group);
    if (built.group.userData?.modCollider) {
      targetGroup.userData.modCollider = built.group.userData.modCollider;
    }
    disposables.push(...built.disposables);
    return true;
  }

  if (!isExternalMeshModelPath(modelPath)) {
    return false;
  }

  const modId = options?.modId ?? extractModIdFromRef(modelPath);
  let canonicalRef = modelPath.trim();
  if (modId) {
    const norm = normalizeModAssetPath(modId, canonicalRef);
    if (!norm.ok) return false;
    canonicalRef = norm.canonicalRef;
  }

  let cancelled = false;
  disposables.push({
    dispose: () => {
      cancelled = true;
    },
  });

  void getCachedExternalModelTemplate(canonicalRef)
    .then((template) => {
      if (cancelled || !template) return;
      let hasSkinnedMesh = false;
      template.scene.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
          hasSkinnedMesh = true;
        }
      });
      const cloned = hasSkinnedMesh
        ? (SkeletonUtils.clone(template.scene) as THREE.Group)
        : template.scene.clone(true);
      cloned.name = `modmodel:${canonicalRef}`;
      cloned.traverse((child) => {
        if (
          !Number.isFinite(child.position.x) ||
          !Number.isFinite(child.position.y) ||
          !Number.isFinite(child.position.z)
        ) {
          child.position.set(0, 0, 0);
        }
        if (
          !Number.isFinite(child.scale.x) ||
          !Number.isFinite(child.scale.y) ||
          !Number.isFinite(child.scale.z) ||
          child.scale.x === 0 ||
          child.scale.y === 0 ||
          child.scale.z === 0
        ) {
          child.scale.set(1, 1, 1);
        }
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (options?.castShadow !== undefined) m.castShadow = options.castShadow;
          if (options?.receiveShadow !== undefined) m.receiveShadow = options.receiveShadow;
        }
      });
      if (options?.targetMaxDimension && Number.isFinite(options.targetMaxDimension) && options.targetMaxDimension > 0) {
        try {
          const box = new THREE.Box3().setFromObject(cloned);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxAxis = Math.max(size.x, size.y, size.z);
          if (Number.isFinite(maxAxis) && maxAxis > 0.001) {
            const factor = options.targetMaxDimension / maxAxis;
            if (Number.isFinite(factor) && factor > 0) {
              cloned.scale.multiplyScalar(factor);
            }
          }
        } catch (err) {
          externalAssetLogger?.(
            `[ModAsset] Failed computing bounds for model "${canonicalRef}": ${err instanceof Error ? err.message : 'BOUNDS_ERROR'}`,
            modId || undefined,
          );
        }
      }
      if (options?.texturePath && modId) {
        applyTextureToObject3D(cloned, options.texturePath, modId, disposables);
      }
      if (template.animations.length > 0) {
        attachMixersToGroup(cloned, template.animations, disposables);
      }
      if (options?.fallbackNodesToHide) {
        for (const node of options.fallbackNodesToHide) {
          node.visible = false;
        }
      }
      targetGroup.add(cloned);
    })
    .catch((err) => {
      externalAssetLogger?.(
        `[ModAsset] Failed attaching external 3D model "${canonicalRef}": ${err instanceof Error ? err.message : 'MODEL_ATTACH_FAILED'}`,
        modId || undefined,
      );
    });

  return true;
}

export interface BuiltWoa3dModelResult {
  group: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function parseColorNumber(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/^#/, '').replace(/^0x/i, '');
    const parsed = Number.parseInt(cleaned, 16);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function parseVec3(
  raw: unknown,
  defaultVal: [number, number, number],
): [number, number, number] {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return [raw, raw, raw];
  }
  if (Array.isArray(raw)) {
    return [
      typeof raw[0] === 'number' && Number.isFinite(raw[0]) ? raw[0] : defaultVal[0],
      typeof raw[1] === 'number' && Number.isFinite(raw[1]) ? raw[1] : defaultVal[1],
      typeof raw[2] === 'number' && Number.isFinite(raw[2]) ? raw[2] : defaultVal[2],
    ];
  }
  if (isRecord(raw)) {
    return [
      typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : defaultVal[0],
      typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : defaultVal[1],
      typeof raw.z === 'number' && Number.isFinite(raw.z) ? raw.z : defaultVal[2],
    ];
  }
  return defaultVal;
}

function parsePartRotation(part: Record<string, unknown>): [number, number, number] {
  if (isRecord(part.rotationDeg) || Array.isArray(part.rotationDeg)) {
    const deg = parseVec3(part.rotationDeg, [0, 0, 0]);
    const k = Math.PI / 180;
    return [deg[0] * k, deg[1] * k, deg[2] * k];
  }
  const vec = parseVec3(part.rotation, [0, 0, 0]);
  const unit =
    typeof part.rotationUnit === 'string' ? part.rotationUnit.trim().toLowerCase() : 'radians';
  if (unit === 'deg' || unit === 'degree' || unit === 'degrees') {
    const k = Math.PI / 180;
    return [vec[0] * k, vec[1] * k, vec[2] * k];
  }
  return vec;
}

function parseColliderSpec(raw: Record<string, unknown>): Woa3dColliderSpec | undefined {
  const c = raw.collider ?? raw.hitbox ?? raw.bounds;
  if (!isRecord(c)) return undefined;
  if (c.enabled === false) {
    return {
      shape: 'box',
      size: [0, 0, 0],
      center: [0, 0, 0],
      enabled: false,
    };
  }
  const rawShape = String(c.shape ?? c.type ?? 'box').trim().toLowerCase();
  const shape: Woa3dColliderSpec['shape'] =
    rawShape === 'sphere' ? 'sphere' : rawShape === 'capsule' ? 'capsule' : 'box';
  const radius = typeof c.radius === 'number' && c.radius > 0 ? c.radius : undefined;
  const fallbackDim = radius ? radius * 2 : 1;
  const size = parseVec3(c.size ?? c.dimensions, [
    typeof c.width === 'number' && c.width > 0 ? c.width : fallbackDim,
    typeof c.height === 'number' && c.height > 0 ? c.height : fallbackDim,
    typeof c.depth === 'number' && c.depth > 0 ? c.depth : fallbackDim,
  ]);
  const center = parseVec3(c.center ?? c.offset ?? c.position, [0, size[1] * 0.5, 0]);
  return {
    shape,
    size: [Math.max(0.05, size[0]), Math.max(0.05, size[1]), Math.max(0.05, size[2])],
    center,
    ...(radius !== undefined ? { radius } : {}),
    enabled: true,
  };
}

function createPrimitiveGeometry(part: Record<string, unknown>): THREE.BufferGeometry {
  const shape = String(
    part.shape ?? part.type ?? part.primitive ?? part.geometryType ?? 'box',
  )
    .trim()
    .toLowerCase();

  const sizeArr = parseVec3(part.size ?? part.dimensions, [
    typeof part.width === 'number' ? part.width : 0.4,
    typeof part.height === 'number' ? part.height : 0.4,
    typeof part.depth === 'number' ? part.depth : 0.4,
  ]);
  const sx = Math.max(0.01, sizeArr[0]);
  const sy = Math.max(0.01, sizeArr[1]);
  const sz = Math.max(0.01, sizeArr[2]);

  if (shape === 'cylinder' || shape === 'tube') {
    const rTop =
      typeof part.radiusTop === 'number' && part.radiusTop >= 0
        ? part.radiusTop
        : typeof part.radius === 'number' && part.radius > 0
          ? part.radius
          : Math.max(sx, sz) * 0.5;
    const rBottom =
      typeof part.radiusBottom === 'number' && part.radiusBottom >= 0
        ? part.radiusBottom
        : rTop;
    const segs =
      typeof part.segments === 'number' && part.segments >= 3
        ? Math.min(32, Math.trunc(part.segments))
        : 10;
    return new THREE.CylinderGeometry(rTop, rBottom, sy, segs);
  }

  if (shape === 'sphere' || shape === 'orb' || shape === 'ball') {
    const r =
      typeof part.radius === 'number' && part.radius > 0
        ? part.radius
        : Math.max(sx, sy, sz) * 0.5;
    const segs =
      typeof part.segments === 'number' && part.segments >= 4
        ? Math.min(24, Math.trunc(part.segments))
        : 12;
    return new THREE.SphereGeometry(r, segs, Math.max(6, Math.trunc(segs * 0.75)));
  }

  if (shape === 'cone' || shape === 'pyramid' || shape === 'spike') {
    const r =
      typeof part.radius === 'number' && part.radius > 0
        ? part.radius
        : Math.max(sx, sz) * 0.5;
    const radial = shape === 'pyramid' ? 4 : 8;
    return new THREE.ConeGeometry(r, sy, radial);
  }

  if (shape === 'capsule') {
    const r =
      typeof part.radius === 'number' && part.radius > 0
        ? part.radius
        : Math.min(sx, sz) * 0.45;
    const len = Math.max(0.02, sy - r * 2);
    return new THREE.CapsuleGeometry(r, len, 4, 8);
  }

  if (shape === 'torus' || shape === 'ring') {
    const r =
      typeof part.radius === 'number' && part.radius > 0
        ? part.radius
        : Math.max(sx, sy) * 0.42;
    const tube =
      typeof part.tube === 'number' && part.tube > 0 ? part.tube : r * 0.24;
    return new THREE.TorusGeometry(r, tube, 8, 18);
  }

  if (shape === 'octahedron' || shape === 'crystal' || shape === 'gem') {
    const r =
      typeof part.radius === 'number' && part.radius > 0
        ? part.radius
        : Math.max(sx, sy, sz) * 0.5;
    return new THREE.OctahedronGeometry(r, 0);
  }

  if (shape === 'plane' || shape === 'quad') {
    return new THREE.PlaneGeometry(sx, sy);
  }

  return new THREE.BoxGeometry(sx, sy, sz);
}

function buildCustomBufferGeometry(rawGeo: Record<string, unknown>): THREE.BufferGeometry | null {
  const posArr = Array.isArray(rawGeo.positions)
    ? rawGeo.positions
    : Array.isArray(rawGeo.vertices)
      ? rawGeo.vertices
      : null;
  if (!posArr || posArr.length < 9) return null;

  const flatPositions: number[] = [];
  for (const item of posArr) {
    if (typeof item === 'number' && Number.isFinite(item)) {
      flatPositions.push(item);
    } else if (Array.isArray(item) && item.length >= 3) {
      flatPositions.push(Number(item[0]) || 0, Number(item[1]) || 0, Number(item[2]) || 0);
    }
  }
  if (flatPositions.length < 9) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(flatPositions, 3));

  if (Array.isArray(rawGeo.indices) && rawGeo.indices.length >= 3) {
    const cleanIdx = rawGeo.indices
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0)
      .map((n) => Math.trunc(n));
    if (cleanIdx.length >= 3) {
      geo.setIndex(cleanIdx);
    }
  }

  if (Array.isArray(rawGeo.normals) && rawGeo.normals.length >= 3) {
    const flatNormals: number[] = [];
    for (const item of rawGeo.normals) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        flatNormals.push(item);
      } else if (Array.isArray(item) && item.length >= 3) {
        flatNormals.push(Number(item[0]) || 0, Number(item[1]) || 1, Number(item[2]) || 0);
      }
    }
    if (flatNormals.length === flatPositions.length) {
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(flatNormals, 3));
    } else {
      geo.computeVertexNormals();
    }
  } else {
    geo.computeVertexNormals();
  }

  if (Array.isArray(rawGeo.uvs) && rawGeo.uvs.length >= 2) {
    const flatUvs: number[] = [];
    for (const item of rawGeo.uvs) {
      if (typeof item === 'number' && Number.isFinite(item)) {
        flatUvs.push(item);
      } else if (Array.isArray(item) && item.length >= 2) {
        flatUvs.push(Number(item[0]) || 0, Number(item[1]) || 0);
      }
    }
    if (flatUvs.length > 0) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(flatUvs, 2));
    }
  }

  return geo;
}

function buildStandardMaterialWithPbr(
  rawPart: Record<string, unknown>,
  rawRoot: Record<string, unknown>,
  modId: string,
  fallbackColor: number,
): {
  material: THREE.MeshStandardMaterial;
  matDesc?: ModMaterialLike;
} {
  const matDesc =
    resolveModMaterialRef(rawPart.materialId ?? rawPart.material, modId) ??
    resolveModMaterialRef(rawRoot.materialId ?? rawRoot.material, modId);
  const inlineMat = isRecord(rawPart.material)
    ? rawPart.material
    : isRecord(rawRoot.material)
      ? rawRoot.material
      : undefined;

  const color = parseColorNumber(
    rawPart.color ?? rawPart.hex ?? inlineMat?.color ?? matDesc?.color ?? rawRoot.primaryColor,
    fallbackColor,
  );
  const emissive = parseColorNumber(
    rawPart.emissive ?? inlineMat?.emissive ?? matDesc?.emissive ?? rawRoot.emissive,
    0x000000,
  );
  const emissiveIntensity =
    typeof rawPart.emissiveIntensity === 'number'
      ? rawPart.emissiveIntensity
      : typeof inlineMat?.emissiveIntensity === 'number'
        ? inlineMat.emissiveIntensity
        : typeof matDesc?.emissiveIntensity === 'number'
          ? matDesc.emissiveIntensity
          : emissive !== 0
            ? 0.45
            : 0;
  const rawMetalness =
    typeof rawPart.metalness === 'number'
      ? rawPart.metalness
      : typeof inlineMat?.metalness === 'number'
        ? inlineMat.metalness
        : typeof matDesc?.metalness === 'number'
          ? matDesc.metalness
          : 0.35;
  const rawRoughness =
    typeof rawPart.roughness === 'number'
      ? rawPart.roughness
      : typeof inlineMat?.roughness === 'number'
        ? inlineMat.roughness
        : typeof matDesc?.roughness === 'number'
          ? matDesc.roughness
          : 0.48;
  const opacity =
    typeof rawPart.opacity === 'number'
      ? rawPart.opacity
      : typeof inlineMat?.opacity === 'number'
        ? inlineMat.opacity
        : typeof matDesc?.opacity === 'number'
          ? matDesc.opacity
          : 1;
  const transparent =
    Boolean(rawPart.transparent ?? inlineMat?.transparent ?? matDesc?.transparent) || opacity < 1;
  const doubleSided = Boolean(
    rawPart.doubleSided ??
      inlineMat?.doubleSided ??
      matDesc?.doubleSided ??
      rawRoot.doubleSided,
  );

  const material = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    metalness: Math.max(0, Math.min(1, rawMetalness)),
    roughness: Math.max(0.04, Math.min(1, rawRoughness)),
    ...(transparent ? { transparent: true, opacity: Math.max(0.05, Math.min(1, opacity)) } : {}),
    ...(doubleSided ? { side: THREE.DoubleSide } : {}),
  });

  return { material, matDesc };
}

function attachAllPbrTextureChannels(
  mesh: THREE.Mesh,
  mat: THREE.MeshStandardMaterial,
  rawPart: Record<string, unknown>,
  rawRoot: Record<string, unknown>,
  matDesc: ModMaterialLike | undefined,
  model: Woa3dModelDescriptor | undefined,
  disposables: Array<{ dispose: () => void }>,
): void {
  const modId = model?.modId ?? matDesc?.modId ?? '';
  if (!modId) return;
  const label = model?.relativePath ?? model?.id ?? 'unknown';
  const inlineMat = isRecord(rawPart.material)
    ? rawPart.material
    : isRecord(rawRoot.material)
      ? rawRoot.material
      : undefined;

  const mapRef =
    rawPart.texture ??
    rawPart.texturePath ??
    rawPart.map ??
    inlineMat?.map ??
    inlineMat?.texture ??
    matDesc?.map ??
    rawRoot.texture ??
    rawRoot.texturePath ??
    rawRoot.map;
  attachPbrTextureSlot(mesh, mat, 'map', mapRef, modId, label, disposables);

  const otherSlots: Array<Exclude<PbrTextureSlot, 'map'>> = [
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'alphaMap',
    'aoMap',
  ];
  for (const slot of otherSlots) {
    const ref = rawPart[slot] ?? inlineMat?.[slot] ?? matDesc?.[slot] ?? rawRoot[slot];
    attachPbrTextureSlot(mesh, mat, slot, ref, modId, label, disposables);
  }
}

function buildAnimationClipFromDefinition(
  animDef: Record<string, unknown>,
  fallbackName: string,
): THREE.AnimationClip | null {
  const clipName =
    typeof animDef.name === 'string' && animDef.name.trim()
      ? animDef.name.trim()
      : typeof animDef.id === 'string' && animDef.id.trim()
        ? animDef.id.trim()
        : fallbackName;

  const tracks: THREE.KeyframeTrack[] = [];
  const rawTracks = Array.isArray(animDef.tracks)
    ? animDef.tracks
    : Array.isArray(animDef.channels)
      ? animDef.channels
      : null;

  if (rawTracks) {
    for (const rt of rawTracks) {
      if (!isRecord(rt)) continue;
      const targetName =
        typeof rt.target === 'string' && rt.target.trim()
          ? `${rt.target.trim()}.`
          : typeof rt.node === 'string' && rt.node.trim()
            ? `${rt.node.trim()}.`
            : '';
      const propRaw = String(rt.property ?? rt.path ?? 'rotation').trim().toLowerCase();
      const unitDeg =
        String(rt.unit ?? rt.rotationUnit ?? animDef.rotationUnit ?? '').toLowerCase().startsWith('deg');

      let times: number[] = [];
      let rawTriples: [number, number, number][] = [];
      let scalarValues: number[] | null = null;
      const axisMatch = /^(rotation|euler|position|translation|scale)\.(x|y|z)$/.exec(propRaw);

      if (Array.isArray(rt.keyframes) && rt.keyframes.length >= 2) {
        const scalars: number[] = [];
        for (const kf of rt.keyframes) {
          if (!isRecord(kf) || typeof kf.time !== 'number' || !Number.isFinite(kf.time)) continue;
          times.push(kf.time);
          if (axisMatch && typeof kf.value === 'number' && Number.isFinite(kf.value)) {
            scalars.push(kf.value);
            const ax = axisMatch[2];
            rawTriples.push([
              ax === 'x' ? kf.value : 0,
              ax === 'y' ? kf.value : 0,
              ax === 'z' ? kf.value : 0,
            ]);
          } else {
            rawTriples.push(parseVec3(kf.value, [0, 0, 0]));
          }
        }
        if (axisMatch && scalars.length === times.length) {
          scalarValues = scalars;
        }
      } else if (Array.isArray(rt.times) && Array.isArray(rt.values) && rt.times.length >= 2) {
        times = rt.times.filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
        if (axisMatch && rt.values.length === times.length && rt.values.every((v) => typeof v === 'number' && Number.isFinite(v))) {
          const ax = axisMatch[2];
          scalarValues = rt.values.map((v) => Number(v));
          for (const val of scalarValues) {
            rawTriples.push([
              ax === 'x' ? val : 0,
              ax === 'y' ? val : 0,
              ax === 'z' ? val : 0,
            ]);
          }
        } else if (rt.values.length === times.length * 3) {
          for (let i = 0; i < times.length; i++) {
            rawTriples.push([
              Number(rt.values[i * 3]) || 0,
              Number(rt.values[i * 3 + 1]) || 0,
              Number(rt.values[i * 3 + 2]) || 0,
            ]);
          }
        } else if (rt.values.length === times.length) {
          for (let i = 0; i < times.length; i++) {
            rawTriples.push(parseVec3(rt.values[i], [0, 0, 0]));
          }
        }
      }

      if (times.length < 2 || rawTriples.length !== times.length) continue;

      if (
        propRaw === 'rotation' ||
        propRaw === 'euler' ||
        propRaw === 'quaternion' ||
        (axisMatch && (axisMatch[1] === 'rotation' || axisMatch[1] === 'euler'))
      ) {
        const qValues: number[] = [];
        const euler = new THREE.Euler();
        const quat = new THREE.Quaternion();
        const k = unitDeg ? Math.PI / 180 : 1;
        for (const v of rawTriples) {
          euler.set(v[0] * k, v[1] * k, v[2] * k, 'XYZ');
          quat.setFromEuler(euler);
          qValues.push(quat.x, quat.y, quat.z, quat.w);
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}quaternion`, times, qValues));
      } else if (axisMatch && scalarValues && (axisMatch[1] === 'position' || axisMatch[1] === 'translation')) {
        tracks.push(new THREE.NumberKeyframeTrack(`${targetName}position[${axisMatch[2]}]`, times, scalarValues));
      } else if (axisMatch && scalarValues && axisMatch[1] === 'scale') {
        tracks.push(new THREE.NumberKeyframeTrack(`${targetName}scale[${axisMatch[2]}]`, times, scalarValues));
      } else if (propRaw === 'position' || propRaw === 'translation') {
        const flat: number[] = [];
        for (const v of rawTriples) flat.push(v[0], v[1], v[2]);
        tracks.push(new THREE.VectorKeyframeTrack(`${targetName}position`, times, flat));
      } else if (propRaw === 'scale') {
        const flat: number[] = [];
        for (const v of rawTriples) flat.push(v[0], v[1], v[2]);
        tracks.push(new THREE.VectorKeyframeTrack(`${targetName}scale`, times, flat));
      }
    }
  } else {
    // Shorthand procedural animation descriptors (spin / bob / pulse)
    const kind = String(animDef.type ?? animDef.preset ?? '').trim().toLowerCase();
    const duration =
      typeof animDef.duration === 'number' && animDef.duration > 0.05 ? animDef.duration : 2.0;
    const targetName =
      typeof animDef.target === 'string' && animDef.target.trim()
        ? `${animDef.target.trim()}.`
        : '';
    if (kind === 'spin' || kind === 'rotate') {
      const axis = String(animDef.axis ?? 'y').trim().toLowerCase();
      const times = [0, duration * 0.25, duration * 0.5, duration * 0.75, duration];
      const qValues: number[] = [];
      const euler = new THREE.Euler();
      const quat = new THREE.Quaternion();
      for (let i = 0; i < times.length; i++) {
        const angle = (Math.PI * 2 * i) / (times.length - 1);
        euler.set(
          axis === 'x' ? angle : 0,
          axis === 'y' ? angle : 0,
          axis === 'z' ? angle : 0,
        );
        quat.setFromEuler(euler);
        qValues.push(quat.x, quat.y, quat.z, quat.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}quaternion`, times, qValues));
    } else if (kind === 'bob' || kind === 'hover' || kind === 'float') {
      const amp =
        typeof animDef.amplitude === 'number' && Number.isFinite(animDef.amplitude)
          ? animDef.amplitude
          : 0.14;
      const times = [0, duration * 0.25, duration * 0.5, duration * 0.75, duration];
      const values = [0, 0, 0, 0, amp, 0, 0, 0, 0, 0, -amp, 0, 0, 0, 0];
      tracks.push(new THREE.VectorKeyframeTrack(`${targetName}position`, times, values));
    } else if (kind === 'pulse') {
      const amp =
        typeof animDef.amplitude === 'number' && Number.isFinite(animDef.amplitude)
          ? animDef.amplitude
          : 0.12;
      const times = [0, duration * 0.5, duration];
      const hi = 1 + amp;
      const values = [1, 1, 1, hi, hi, hi, 1, 1, 1];
      tracks.push(new THREE.VectorKeyframeTrack(`${targetName}scale`, times, values));
    }
  }

  if (tracks.length === 0) return null;
  const duration =
    typeof animDef.duration === 'number' && animDef.duration > 0 ? animDef.duration : -1;
  return new THREE.AnimationClip(clipName, duration, tracks);
}

function collectWoa3dAnimationClips(
  raw: Record<string, unknown>,
  modId: string,
): THREE.AnimationClip[] {
  const clips: THREE.AnimationClip[] = [];
  const pushDef = (entry: unknown, idx: number) => {
    if (typeof entry === 'string') {
      const resolved = resolveModAnimationRef(entry, modId);
      if (resolved) {
        const clip = buildAnimationClipFromDefinition(resolved, `anim_${idx}`);
        if (clip) clips.push(clip);
      }
      return;
    }
    if (isRecord(entry)) {
      const clip = buildAnimationClipFromDefinition(entry, `anim_${idx}`);
      if (clip) clips.push(clip);
    }
  };

  if (Array.isArray(raw.animations)) {
    raw.animations.forEach((entry, idx) => pushDef(entry, idx));
  } else if (isRecord(raw.animations)) {
    Object.entries(raw.animations).forEach(([key, entry], idx) => {
      if (isRecord(entry)) {
        const clip = buildAnimationClipFromDefinition({ id: key, ...entry }, key);
        if (clip) clips.push(clip);
      } else {
        pushDef(entry, idx);
      }
    });
  }
  if (isRecord(raw.animation)) {
    pushDef(raw.animation, clips.length);
  }
  if (typeof raw.animationId === 'string') {
    pushDef(raw.animationId, clips.length);
  }
  if (Array.isArray(raw.animationIds)) {
    raw.animationIds.forEach((id, idx) => pushDef(id, clips.length + idx));
  }
  return clips;
}

export function buildGroupFromWoa3dModel(
  model: Woa3dModelDescriptor | undefined,
  options?: {
    categoryHint?: string;
    fallbackColor?: number;
  },
): BuiltWoa3dModelResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  if (model) {
    group.name = `woa3d:${model.id}`;
    group.userData.woa3dModelId = model.id;
    group.userData.woa3dPath = model.relativePath;
  }

  const raw = model?.raw;
  if (raw) {
    const collider = parseColliderSpec(raw);
    if (collider) {
      group.userData.modCollider = collider;
    }

    const partsSource = Array.isArray(raw.parts)
      ? raw.parts
      : Array.isArray(raw.meshes)
        ? raw.meshes
        : Array.isArray(raw.primitives)
          ? raw.primitives
          : Array.isArray(raw.elements)
            ? raw.elements
            : null;

    if (partsSource && partsSource.length > 0) {
      for (let i = 0; i < partsSource.length; i++) {
        const rawPart = partsSource[i];
        if (!isRecord(rawPart)) continue;
        const geo = isRecord(rawPart.geometry)
          ? buildCustomBufferGeometry(rawPart.geometry) ?? createPrimitiveGeometry(rawPart)
          : createPrimitiveGeometry(rawPart);
        const { material: mat, matDesc } = buildStandardMaterialWithPbr(
          rawPart,
          raw,
          model?.modId ?? '',
          options?.fallbackColor ?? 0xd7e3ef,
        );
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name =
          typeof rawPart.name === 'string' && rawPart.name.trim()
            ? rawPart.name.trim()
            : typeof rawPart.id === 'string' && rawPart.id.trim()
              ? rawPart.id.trim()
              : `part_${i}`;
        const pos = parseVec3(rawPart.position ?? rawPart.offset, [0, 0, 0]);
        const rot = parsePartRotation(rawPart);
        const scale = parseVec3(rawPart.scale, [1, 1, 1]);
        mesh.position.set(pos[0], pos[1], pos[2]);
        mesh.rotation.set(rot[0], rot[1], rot[2]);
        mesh.scale.set(
          Math.max(0.001, scale[0]),
          Math.max(0.001, scale[1]),
          Math.max(0.001, scale[2]),
        );
        mesh.castShadow = rawPart.castShadow !== false;
        mesh.receiveShadow = rawPart.receiveShadow !== false;
        attachAllPbrTextureChannels(mesh, mat, rawPart, raw, matDesc, model, disposables);
        group.add(mesh);
        disposables.push(geo, mat);
      }
    } else if (isRecord(raw.geometry)) {
      const geo = buildCustomBufferGeometry(raw.geometry);
      if (geo) {
        const { material: mat, matDesc } = buildStandardMaterialWithPbr(
          raw,
          raw,
          model?.modId ?? '',
          options?.fallbackColor ?? 0xd7e3ef,
        );
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'mesh_0';
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        attachAllPbrTextureChannels(mesh, mat, raw, raw, matDesc, model, disposables);
        group.add(mesh);
        disposables.push(geo, mat);
      }
    }

    if (group.children.length > 0) {
      const rootScale = parseVec3(raw.scale, [1, 1, 1]);
      group.scale.set(
        Math.max(0.001, rootScale[0]),
        Math.max(0.001, rootScale[1]),
        Math.max(0.001, rootScale[2]),
      );
      const clips = collectWoa3dAnimationClips(raw, model?.modId ?? '');
      if (clips.length > 0) {
        attachMixersToGroup(group, clips, disposables);
      }
      return { group, disposables };
    }
  }

  // Stylized category fallback when .woa3d contains metadata without explicit mesh primitives
  const category = (model?.canonicalCategory ?? options?.categoryHint ?? 'models').toLowerCase();
  const accentColor = parseColorNumber(raw?.color ?? raw?.primaryColor, options?.fallbackColor ?? 0x7cb8ff);

  if (category === 'weapons' || category === 'tools') {
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x4c3222, roughness: 0.72, metalness: 0.1 });
    const metalMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.18,
      roughness: 0.25,
      metalness: 0.85,
    });
    const gripGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.22, 8);
    gripGeo.rotateX(Math.PI * 0.5);
    const guardGeo = new THREE.BoxGeometry(0.22, 0.04, 0.045);
    const bladeGeo = new THREE.BoxGeometry(0.07, 0.022, 0.78);
    const tipGeo = new THREE.ConeGeometry(0.048, 0.16, 4);
    tipGeo.rotateX(Math.PI * 0.5);

    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(0, 0, 0.02);
    const guard = new THREE.Mesh(guardGeo, metalMat);
    guard.position.set(0, 0, 0.13);
    const blade = new THREE.Mesh(bladeGeo, metalMat);
    blade.position.set(0, 0, 0.54);
    blade.castShadow = true;
    const tip = new THREE.Mesh(tipGeo, metalMat);
    tip.position.set(0, 0, 1.0);
    tip.castShadow = true;

    group.add(grip, guard, blade, tip);
    disposables.push(gripMat, metalMat, gripGeo, guardGeo, bladeGeo, tipGeo);
    return { group, disposables };
  }

  if (category === 'decorations' || category === 'buildings') {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.85, metalness: 0.12 });
    const topMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.15,
      roughness: 0.4,
      metalness: 0.45,
    });
    const baseGeo = new THREE.BoxGeometry(1.1, 0.45, 1.1);
    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.42, 1.1, 8);
    const crownGeo = new THREE.OctahedronGeometry(0.38, 0);

    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(0, 0.225, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    const pillar = new THREE.Mesh(pillarGeo, baseMat);
    pillar.position.set(0, 0.95, 0);
    pillar.castShadow = true;
    const crown = new THREE.Mesh(crownGeo, topMat);
    crown.position.set(0, 1.75, 0);
    crown.castShadow = true;

    group.add(base, pillar, crown);
    disposables.push(baseMat, topMat, baseGeo, pillarGeo, crownGeo);
    return { group, disposables };
  }

  const crystalMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.22,
    roughness: 0.3,
    metalness: 0.4,
  });
  const crystalGeo = new THREE.OctahedronGeometry(0.28, 0);
  const crystal = new THREE.Mesh(crystalGeo, crystalMat);
  crystal.castShadow = true;
  group.add(crystal);
  disposables.push(crystalMat, crystalGeo);
  return { group, disposables };
}

export function buildGroupFromModelPath(
  modelRefOrId: string | undefined,
  options?: AttachExternalModelOptions,
): BuiltWoa3dModelResult | null {
  if (!modelRefOrId || typeof modelRefOrId !== 'string' || !modelRefOrId.trim()) {
    return null;
  }
  const woaModel = resolveExternalWoa3dModel(modelRefOrId);
  if (woaModel) {
    return buildGroupFromWoa3dModel(woaModel, {
      categoryHint: options?.categoryHint,
      fallbackColor: options?.fallbackColor,
    });
  }
  if (!isExternalMeshModelPath(modelRefOrId)) {
    return null;
  }
  const placeholder = buildGroupFromWoa3dModel(undefined, {
    categoryHint: options?.categoryHint,
    fallbackColor: options?.fallbackColor,
  });
  const fallbackNodes = [...placeholder.group.children];
  attachExternalModelByPath(placeholder.group, modelRefOrId, placeholder.disposables, {
    ...options,
    fallbackNodesToHide: fallbackNodes,
  });
  return placeholder;
}
