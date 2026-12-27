import * as THREE from 'three';
import { applySubsurfaceScattering } from '../world/SubsurfaceScattering';
import type { NpcBehaviorState, NpcRole } from '../types';
import {
  createSharedSurfaceBumpTexture,
  createStylizedFaceTexture,
} from '../characters/CharacterTextures';
import {
  buildArmBracerGeometry,
  buildBackPropParts,
  buildCollarShawlGeometry,
  buildDrapedCapeGeometry,
  buildFacialHairGeometry,
  buildGarmentHemGeometry,
  buildHairStyleGeometry,
  buildHeadgearParts,
  buildLoftedGeometry,
  buildOutfitOverlayParts,
  buildPauldronGeometry,
  buildSculptedArmGeometry,
  buildSculptedBootGeometry,
  buildSculptedEarGeometry,
  buildSculptedHandGeometry,
  buildSculptedHeadGeometry,
  buildSculptedLegGeometry,
  buildSculptedNeckGeometry,
  buildSculptedTorsoGeometry,
  buildWaistBeltGeometry,
  mergeSubGeometries,
} from '../characters/CharacterGeometrySculptor';
import type { CharacterMaterialSet } from '../characters/CharacterAssetCache';
import {
  resolveNpcVisualProfile,
  type NpcExtraHeadgear,
  type NpcVisualProfile,
} from './NpcVisualRegistry';
import type { CharacterHairStyle } from '../characters/characterVisualSpecs';

interface CachedNpcMaterialEntry {
  materials: CharacterMaterialSet;
  lampMat: THREE.MeshStandardMaterial;
  strawMat: THREE.MeshStandardMaterial;
  faceMap: THREE.CanvasTexture | null;
}

export interface NpcSharedAssets {
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;
  farLodGeo: THREE.BufferGeometry;
  roleMaterials: Record<
    NpcRole,
    { tunic: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial }
  >;
  acquireGeometry: <T extends THREE.BufferGeometry>(
    key: string,
    factory: () => T,
  ) => T;
  acquireProfileMaterials: (
    profile: NpcVisualProfile,
  ) => {
    mats: CharacterMaterialSet;
    strawMat: THREE.MeshStandardMaterial;
    lampMat: THREE.MeshStandardMaterial;
  };
  dispose: () => void;
}

function buildSculptedStrawHatParts(): {
  brim: THREE.BufferGeometry;
  band: THREE.BufferGeometry;
} {
  // Curved woven sun-hat brim + tapered crown hovering slightly above scalp
  const brim = buildLoftedGeometry(
    [
      {
        y: 0.278,
        rx: 0.365,
        rzFront: 0.375,
        rzBack: 0.375,
        offsetZ: -0.012,
        rippleAmp: 0.03,
        rippleFreq: 4,
      },
      {
        y: 0.312,
        rx: 0.195,
        rzFront: 0.2,
        rzBack: 0.205,
        offsetZ: -0.012,
      },
      {
        y: 0.415,
        rx: 0.168,
        rzFront: 0.172,
        rzBack: 0.178,
        offsetZ: -0.012,
      },
      {
        y: 0.468,
        rx: 0.118,
        rzFront: 0.122,
        rzBack: 0.126,
        offsetZ: -0.012,
      },
      {
        y: 0.482,
        rx: 0.045,
        rzFront: 0.045,
        rzBack: 0.045,
        offsetZ: -0.012,
      },
    ],
    20,
    { capBottom: false, capTop: true },
  );

  const band = buildLoftedGeometry(
    [
      { y: 0.316, rx: 0.198, rzFront: 0.204, rzBack: 0.209, offsetZ: -0.012 },
      { y: 0.354, rx: 0.19, rzFront: 0.196, rzBack: 0.202, offsetZ: -0.012 },
    ],
    18,
    { capBottom: false, capTop: false },
  );

  return { brim, band };
}

function buildSculptedMinerHelmParts(): {
  dome: THREE.BufferGeometry;
  mount: THREE.BufferGeometry;
  lamp: THREE.BufferGeometry;
} {
  // Open-face iron miner dome with short visor bill + brass headlamp
  const dome = buildLoftedGeometry(
    [
      {
        y: 0.258,
        rx: 0.192,
        rzFront: 0.215,
        rzBack: 0.21,
        offsetZ: -0.01,
        shapeMod: (theta) => ({
          dx: 0,
          dz: Math.cos(theta) > 0.35 ? Math.cos(theta) * 0.032 : 0,
        }),
      },
      { y: 0.32, rx: 0.188, rzFront: 0.198, rzBack: 0.208, offsetZ: -0.012 },
      { y: 0.388, rx: 0.152, rzFront: 0.158, rzBack: 0.17, offsetZ: -0.012 },
      { y: 0.432, rx: 0.075, rzFront: 0.08, rzBack: 0.086, offsetZ: -0.012 },
    ],
    18,
    { capBottom: false, capTop: true },
  );

  const mount = new THREE.CylinderGeometry(0.036, 0.042, 0.038, 10);
  mount.rotateX(Math.PI / 2);
  mount.translate(0, 0.34, 0.192);

  const lamp = new THREE.SphereGeometry(0.028, 10, 8);
  lamp.scale(1, 1, 0.72);
  lamp.translate(0, 0.34, 0.212);

  return { dome, mount, lamp };
}

function buildNpcFarLodSilhouette(): THREE.BufferGeometry {
  // Clean low-poly stylized humanoid silhouette grounded at y = 0 for distant LOD
  const legs = buildLoftedGeometry(
    [
      { y: 0.0, rx: 0.18, rzFront: 0.11, rzBack: 0.09 },
      { y: 0.36, rx: 0.15, rzFront: 0.1, rzBack: 0.1 },
      { y: 0.68, rx: 0.21, rzFront: 0.14, rzBack: 0.15 },
    ],
    8,
    { capBottom: true, capTop: false },
  );
  const torso = buildLoftedGeometry(
    [
      { y: 0.68, rx: 0.21, rzFront: 0.14, rzBack: 0.15 },
      { y: 0.92, rx: 0.2, rzFront: 0.14, rzBack: 0.13 },
      { y: 1.24, rx: 0.28, rzFront: 0.16, rzBack: 0.15 },
      { y: 1.4, rx: 0.1, rzFront: 0.09, rzBack: 0.09 },
    ],
    8,
    { capBottom: false, capTop: true },
  );
  const head = buildLoftedGeometry(
    [
      { y: 1.44, rx: 0.08, rzFront: 0.09, rzBack: 0.08 },
      { y: 1.62, rx: 0.155, rzFront: 0.165, rzBack: 0.17 },
      { y: 1.8, rx: 0.08, rzFront: 0.08, rzBack: 0.09 },
    ],
    8,
    { capBottom: true, capTop: true },
  );
  return mergeSubGeometries([legs, torso, head]);
}

export function createNpcSharedAssets(
  contactShadowMap: THREE.Texture,
): NpcSharedAssets {
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const materialCache = new Map<string, CachedNpcMaterialEntry>();

  const clothBump = createSharedSurfaceBumpTexture('cloth');
  const leatherBump = createSharedSurfaceBumpTexture('leather');
  const hairBump = createSharedSurfaceBumpTexture('hair');
  const metalBump = createSharedSurfaceBumpTexture('metal');

  const shadowGeo = new THREE.PlaneGeometry(1.25, 1.25);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.44,
  });

  const farLodGeo = buildNpcFarLodSilhouette();

  const roleMaterials: Record<
    NpcRole,
    { tunic: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial }
  > = {
    villager: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x456953, roughness: 0.85 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xc98a4b, roughness: 0.82 }),
    },
    merchant: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x8f3a32, roughness: 0.82 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xe6bb5e, roughness: 0.72 }),
    },
    farmer: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x637842, roughness: 0.86 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xb88648, roughness: 0.84 }),
    },
    guard: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x3c4d63, roughness: 0.6, metalness: 0.28 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xa8382c, roughness: 0.78 }),
    },
    blacksmith: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x4b423f, roughness: 0.76, metalness: 0.14 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.68 }),
    },
    hunter: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x36593b, roughness: 0.84 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x8a5b35, roughness: 0.78 }),
    },
    woodcutter: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x7a402c, roughness: 0.86 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xc7924e, roughness: 0.82 }),
    },
    fisherman: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x356475, roughness: 0.82 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd4be7a, roughness: 0.86 }),
    },
    healer: {
      tunic: new THREE.MeshStandardMaterial({ color: 0xc9d6bf, roughness: 0.82 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x499465, roughness: 0.74 }),
    },
    innkeeper: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x6e3649, roughness: 0.8 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xe6bf6e, roughness: 0.74 }),
    },
    carpenter: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x785e40, roughness: 0.84 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xc29356, roughness: 0.8 }),
    },
    miner: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x50565e, roughness: 0.82, metalness: 0.1 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xd99b43, roughness: 0.55 }),
    },
    elder: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x54456e, roughness: 0.78 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xe3c368, roughness: 0.68 }),
    },
    traveling_merchant: {
      tunic: new THREE.MeshStandardMaterial({ color: 0x965529, roughness: 0.8 }),
      accent: new THREE.MeshStandardMaterial({ color: 0x429c8d, roughness: 0.76 }),
    },
  };

  const acquireGeometry = <T extends THREE.BufferGeometry>(
    key: string,
    factory: () => T,
  ): T => {
    const existing = geoCache.get(key);
    if (existing) return existing as T;
    const created = factory();
    geoCache.set(key, created);
    return created;
  };

  const acquireProfileMaterials = (profile: NpcVisualProfile) => {
    const existing = materialCache.get(profile.paletteKey);
    if (existing) {
      return {
        mats: existing.materials,
        strawMat: existing.strawMat,
        lampMat: existing.lampMat,
      };
    }

    const s = profile.spec;
    let faceMap: THREE.CanvasTexture | null = null;
    try {
      faceMap = createStylizedFaceTexture({
        skinColor: s.skinColor,
        eyeColor: s.eyeColor,
        hairColor: s.hairColor,
        gender: s.gender,
        facialFeature: s.facialFeature,
      });
    } catch {
      faceMap = null;
    }

    const materials: CharacterMaterialSet = {
      skinMat: new THREE.MeshStandardMaterial({
        color: s.skinColor,
        roughness: 0.72,
        metalness: 0.0,
      }),
      faceMat: new THREE.MeshStandardMaterial({
        color: faceMap ? 0xffffff : s.skinColor,
        map: faceMap,
        roughness: 0.72,
        metalness: 0.0,
      }),
      hairMat: new THREE.MeshStandardMaterial({
        color: s.hairColor,
        bumpMap: hairBump,
        bumpScale: 0.012,
        roughness: 0.62,
        metalness: 0.06,
      }),
      eyeMat: new THREE.MeshStandardMaterial({
        color: s.eyeColor,
        roughness: 0.24,
        metalness: 0.05,
      }),
      whiteMat: new THREE.MeshStandardMaterial({
        color: 0xf1ece3,
        bumpMap: clothBump,
        bumpScale: 0.01,
        roughness: 0.78,
        metalness: 0.02,
      }),
      tunicMat: new THREE.MeshStandardMaterial({
        color: s.tunicColor,
        bumpMap: s.metallicTorso ? metalBump : clothBump,
        bumpScale: s.metallicTorso ? 0.008 : 0.014,
        roughness: s.metallicTorso ? 0.3 : 0.82,
        metalness: s.metallicTorso ? 0.68 : 0.04,
      }),
      accentMat: new THREE.MeshStandardMaterial({
        color: s.accentColor,
        bumpMap: clothBump,
        bumpScale: 0.01,
        roughness: 0.6,
        metalness: 0.14,
      }),
      trouserMat: new THREE.MeshStandardMaterial({
        color: s.trouserColor,
        bumpMap: clothBump,
        bumpScale: 0.012,
        roughness: 0.86,
        metalness: 0.02,
      }),
      bootMat: new THREE.MeshStandardMaterial({
        color: s.bootColor,
        bumpMap: leatherBump,
        bumpScale: 0.014,
        roughness: 0.56,
        metalness: 0.08,
      }),
      beltMat: new THREE.MeshStandardMaterial({
        color: s.beltColor,
        bumpMap: leatherBump,
        bumpScale: 0.014,
        roughness: 0.54,
        metalness: 0.08,
      }),
      metalMat: new THREE.MeshStandardMaterial({
        color: s.metalColor,
        bumpMap: metalBump,
        bumpScale: 0.008,
        roughness: 0.28,
        metalness: 0.78,
      }),
      capeMat: new THREE.MeshStandardMaterial({
        color: s.capeColor,
        bumpMap: clothBump,
        bumpScale: 0.014,
        roughness: 0.86,
        metalness: 0.03,
        side: THREE.DoubleSide,
      }),
      darkClothMat: new THREE.MeshStandardMaterial({
        color: 0x202228,
        bumpMap: clothBump,
        bumpScale: 0.012,
        roughness: 0.82,
        metalness: 0.04,
      }),
      lensMat: new THREE.MeshStandardMaterial({
        color: 0x89d6eb,
        roughness: 0.14,
        metalness: 0.32,
        emissive: 0x163847,
        emissiveIntensity: 0.35,
      }),
    };

    applySubsurfaceScattering(materials.skinMat, 'skin', 1.0);
    applySubsurfaceScattering(materials.faceMat, 'skin', 0.9);

    const strawMat = new THREE.MeshStandardMaterial({
      color: 0xd9bc6c,
      bumpMap: clothBump,
      bumpScale: 0.018,
      roughness: 0.88,
      metalness: 0.01,
    });

    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffd56e,
      emissive: 0xffa834,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.1,
    });

    materialCache.set(profile.paletteKey, {
      materials,
      strawMat,
      lampMat,
      faceMap,
    });

    return { mats: materials, strawMat, lampMat };
  };

  return {
    shadowGeo,
    shadowMat,
    farLodGeo,
    roleMaterials,
    acquireGeometry,
    acquireProfileMaterials,
    dispose: () => {
      shadowGeo.dispose();
      shadowMat.dispose();
      farLodGeo.dispose();
      clothBump?.dispose();
      leatherBump?.dispose();
      hairBump?.dispose();
      metalBump?.dispose();
      geoCache.forEach((g) => g.dispose());
      geoCache.clear();
      materialCache.forEach((entry) => {
        Object.values(entry.materials).forEach((m) => m.dispose());
        entry.strawMat.dispose();
        entry.lampMat.dispose();
        entry.faceMap?.dispose();
      });
      materialCache.clear();
      Object.values(roleMaterials).forEach((m) => {
        m.tunic.dispose();
        m.accent.dispose();
      });
    },
  };
}

const ROLE_BADGE_COLORS: Record<NpcRole, string> = {
  villager: '#96c79a',
  merchant: '#f0bd5b',
  farmer: '#b6cf72',
  guard: '#8fb4dc',
  blacksmith: '#f28b50',
  hunter: '#6dc48c',
  woodcutter: '#d99962',
  fisherman: '#6ec7e0',
  healer: '#88e2a7',
  innkeeper: '#e390b2',
  carpenter: '#d1b07b',
  miner: '#94c5d9',
  elder: '#cdb2f2',
  traveling_merchant: '#67d1bc',
};

function drawNameplateCanvas(
  ctx: CanvasRenderingContext2D,
  name: string,
  roleLabel: string,
  role: NpcRole,
): void {
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(13, 23, 18, 0.84)';
  ctx.beginPath();
  ctx.roundRect(18, 10, 220, 44, 12);
  ctx.fill();

  ctx.strokeStyle = ROLE_BADGE_COLORS[role];
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f5f7f2';
  ctx.font = '600 19px "Noto Sans Arabic", Tahoma, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 27);

  ctx.fillStyle = ROLE_BADGE_COLORS[role];
  ctx.font = '600 12px "Noto Sans Arabic", Tahoma, system-ui, sans-serif';
  ctx.fillText(roleLabel, 128, 45);
}

function createNameplateSprite(
  name: string,
  role: NpcRole,
): {
  sprite: THREE.Sprite;
  updateText: (nextName: string, nextRoleLabel: string) => void;
  dispose: () => void;
} | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawNameplateCanvas(ctx, name, role.replace('_', ' ').toUpperCase(), role);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.set(0, 2.38, 0);
  sprite.scale.set(2.05, 0.52, 1);

  return {
    sprite,
    updateText: (nextName: string, nextRoleLabel: string) => {
      drawNameplateCanvas(ctx, nextName, nextRoleLabel, role);
      texture.needsUpdate = true;
    },
    dispose: () => {
      texture.dispose();
      mat.dispose();
    },
  };
}

function resolveNpcHatSafeHair(
  hairStyle: CharacterHairStyle,
  headgear: NpcExtraHeadgear,
): CharacterHairStyle | null {
  if (headgear === 'knight_helm' || headgear === 'miner_helm') {
    return null;
  }
  if (headgear === 'farmer_straw') {
    if (hairStyle === 'braids') return 'braids';
    if (hairStyle === 'bob') return 'bob';
    return null;
  }
  if (headgear === 'ranger_hood' || headgear === 'cowl' || headgear === 'desert_keffiyeh') {
    return null;
  }
  if (headgear === 'fur_hood') {
    return hairStyle === 'braids' ? 'braids' : 'short_crop';
  }
  return hairStyle;
}

export class NpcRig {
  public readonly root = new THREE.Group();
  public readonly nameplateSprite: THREE.Sprite | null = null;
  public readonly visualProfile: NpcVisualProfile;

  private readonly bodyPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly shadowMesh: THREE.Mesh;

  private walkPhase = 0;
  private idlePhase: number;
  private nameplateUpdate: ((name: string, roleLabel: string) => void) | null = null;
  private nameplateDispose: (() => void) | null = null;
  private readonly shadowCasters: THREE.Mesh[] = [];
  private readonly farLodMesh: THREE.Mesh;
  private lastCastShadow = true;
  private isFarLod = false;
  private isDeadState = false;

  constructor(
    name: string,
    role: NpcRole,
    assets: NpcSharedAssets,
    phaseOffset: number,
    npcId?: string,
  ) {
    this.idlePhase = phaseOffset;
    const profile = resolveNpcVisualProfile(npcId ?? name, name, role);
    this.visualProfile = profile;
    const spec = profile.spec;
    const { mats, strawMat, lampMat } = assets.acquireProfileMaterials(profile);

    this.root.add(this.bodyPivot);
    this.bodyPivot.scale.setScalar(spec.heightScale);

    this.farLodMesh = new THREE.Mesh(assets.farLodGeo, mats.tunicMat);
    this.farLodMesh.scale.setScalar(spec.heightScale);
    this.farLodMesh.visible = false;
    this.farLodMesh.castShadow = false;
    this.farLodMesh.receiveShadow = false;
    this.root.add(this.farLodMesh);

    const addShadowMesh = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      cast = true,
      receive = true,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = receive;
      if (cast) this.shadowCasters.push(m);
      parent.add(m);
      return m;
    };

    // 1. Sculpted Anatomical Torso, Hem, Collar, Belt & Role Overlays
    const torsoKey = `npc_torso_${spec.gender}_${spec.torsoTopRadius.toFixed(3)}_${spec.torsoBottomRadius.toFixed(3)}`;
    const torsoGeo = assets.acquireGeometry(torsoKey, () => buildSculptedTorsoGeometry(spec));
    addShadowMesh(this.bodyPivot, torsoGeo, mats.tunicMat);

    const collarKind =
      spec.outfitStyle === 'fur_mantle' || spec.outfitStyle === 'poncho' ? 'shawl' : 'collar';
    const collarGeo = assets.acquireGeometry(`npc_collar_${collarKind}`, () =>
      buildCollarShawlGeometry(collarKind),
    );
    const collarMat =
      spec.outfitStyle === 'fur_mantle'
        ? mats.whiteMat
        : spec.outfitStyle === 'poncho' || spec.outfitStyle === 'long_coat' || spec.outfitStyle === 'duelist_cape'
          ? mats.accentMat
          : mats.capeMat;
    addShadowMesh(this.bodyPivot, collarGeo, collarMat);

    const hemKey = `npc_hem_${spec.gender}_${spec.outfitStyle}_${spec.skirtFlare.toFixed(3)}`;
    const hemGeo = assets.acquireGeometry(hemKey, () => buildGarmentHemGeometry(spec));
    const hemMat = spec.outfitStyle === 'poncho' ? mats.accentMat : mats.tunicMat;
    addShadowMesh(this.bodyPivot, hemGeo, hemMat);

    const beltKey = `npc_belt_${spec.gender}_${spec.torsoBottomRadius.toFixed(3)}`;
    const beltGeo = assets.acquireGeometry(beltKey, () => buildWaistBeltGeometry(spec));
    addShadowMesh(this.bodyPivot, beltGeo, mats.beltMat, false, true);

    const buckleGeo = assets.acquireGeometry('npc_belt_buckle', () =>
      buildLoftedGeometry(
        [
          { y: -0.034, rx: 0.042, rzFront: 0.015, rzBack: 0.01, squircle: 3.2 },
          { y: 0, rx: 0.046, rzFront: 0.019, rzBack: 0.01, squircle: 3.2 },
          { y: 0.034, rx: 0.042, rzFront: 0.015, rzBack: 0.01, squircle: 3.2 },
        ],
        12,
        { capBottom: true, capTop: true },
      ),
    );
    const buckle = new THREE.Mesh(buckleGeo, mats.metalMat);
    buckle.position.set(0, 0.835, spec.gender === 'female' ? 0.173 : 0.185);
    this.bodyPivot.add(buckle);

    const overlayKey = `npc_overlay_${spec.gender}_${spec.outfitStyle}_${spec.torsoTopRadius.toFixed(3)}`;
    const overlayParts = buildOutfitOverlayParts(spec);
    if (overlayParts.chestFront) {
      const geo = assets.acquireGeometry(`${overlayKey}_chest`, () => overlayParts.chestFront!);
      if (geo !== overlayParts.chestFront) overlayParts.chestFront.dispose();
      addShadowMesh(this.bodyPivot, geo, mats.metalMat);
    }
    if (overlayParts.lapelLeft) {
      const geo = assets.acquireGeometry(`${overlayKey}_lapelL`, () => overlayParts.lapelLeft!);
      if (geo !== overlayParts.lapelLeft) overlayParts.lapelLeft.dispose();
      addShadowMesh(this.bodyPivot, geo, mats.accentMat);
    }
    if (overlayParts.lapelRight) {
      const geo = assets.acquireGeometry(`${overlayKey}_lapelR`, () => overlayParts.lapelRight!);
      if (geo !== overlayParts.lapelRight) overlayParts.lapelRight.dispose();
      addShadowMesh(this.bodyPivot, geo, mats.accentMat);
    }
    if (overlayParts.baldric) {
      const geo = assets.acquireGeometry(`${overlayKey}_baldric`, () => overlayParts.baldric!);
      if (geo !== overlayParts.baldric) overlayParts.baldric.dispose();
      const mat =
        spec.outfitStyle === 'apron_forge'
          ? role === 'blacksmith'
            ? mats.beltMat
            : mats.accentMat
          : spec.outfitStyle === 'plate_tabard'
            ? mats.accentMat
            : mats.beltMat;
      addShadowMesh(this.bodyPivot, geo, mat);
    }

    if (spec.shoulderPads !== 'none') {
      const padGeo = assets.acquireGeometry(`npc_pauldron_${spec.shoulderPads}`, () =>
        buildPauldronGeometry(spec.shoulderPads as 'steel' | 'leather' | 'fur' | 'cloth'),
      );
      const padMat =
        spec.shoulderPads === 'steel'
          ? mats.metalMat
          : spec.shoulderPads === 'fur'
            ? mats.whiteMat
            : spec.shoulderPads === 'leather'
              ? mats.beltMat
              : mats.accentMat;
      const padX = spec.gender === 'female' ? 0.264 : Math.max(0.292, spec.torsoTopRadius + 0.042);

      const pL = addShadowMesh(this.bodyPivot, padGeo, padMat);
      pL.position.set(-padX, 1.335, 0);
      pL.rotation.z = 0.28;

      const pR = addShadowMesh(this.bodyPivot, padGeo, padMat);
      pR.position.set(padX, 1.335, 0);
      pR.rotation.z = -0.28;
    }

    if (spec.backProp === 'cape_long' || spec.backProp === 'cape_short') {
      const capeGeo = assets.acquireGeometry(`npc_cape_${spec.backProp}`, () =>
        buildDrapedCapeGeometry(spec.backProp === 'cape_long'),
      );
      addShadowMesh(this.bodyPivot, capeGeo, mats.capeMat);
    } else if (spec.backProp !== 'none') {
      const bp = buildBackPropParts(spec.backProp, spec.torsoTopRadius, spec.torsoBottomRadius);
      const bpKey = `npc_bp_${spec.backProp}_${spec.torsoTopRadius.toFixed(2)}`;
      if (bp.main) {
        const geo = assets.acquireGeometry(`${bpKey}_m`, () => bp.main!);
        if (geo !== bp.main) bp.main.dispose();
        addShadowMesh(this.bodyPivot, geo, mats.beltMat);
      }
      if (bp.trim) {
        const geo = assets.acquireGeometry(`${bpKey}_t`, () => bp.trim!);
        if (geo !== bp.trim) bp.trim.dispose();
        const mat = spec.backProp === 'scroll_case' ? mats.metalMat : mats.capeMat;
        addShadowMesh(this.bodyPivot, geo, mat);
      }
      if (bp.detail) {
        const geo = assets.acquireGeometry(`${bpKey}_d`, () => bp.detail!);
        if (geo !== bp.detail) bp.detail.dispose();
        const mat = spec.backProp === 'elixir_pack' ? mats.lensMat : mats.accentMat;
        addShadowMesh(this.bodyPivot, geo, mat, true, false);
      }
    }

    // 2. Sculpted Head, Stylized Face Texture, Ears, Neck, Hair & Headgear
    this.headGroup.position.set(0, 1.44, 0);
    this.bodyPivot.add(this.headGroup);

    const headGeo = assets.acquireGeometry(`npc_head_${spec.gender}`, () =>
      buildSculptedHeadGeometry(spec.gender),
    );
    addShadowMesh(this.headGroup, headGeo, mats.faceMat);

    const earsCovered =
      profile.npcHeadgear === 'knight_helm' ||
      profile.npcHeadgear === 'ranger_hood' ||
      profile.npcHeadgear === 'cowl' ||
      profile.npcHeadgear === 'fur_hood' ||
      profile.npcHeadgear === 'desert_keffiyeh';
    if (!earsCovered) {
      const earGeo = assets.acquireGeometry('npc_ear_v1', () => buildSculptedEarGeometry());
      const earL = addShadowMesh(this.headGroup, earGeo, mats.skinMat, false, true);
      earL.position.set(-0.158, 0.202, -0.014);
      earL.rotation.z = 0.1;

      const earR = addShadowMesh(this.headGroup, earGeo, mats.skinMat, false, true);
      earR.position.set(0.158, 0.202, -0.014);
      earR.rotation.z = -0.1;
    }

    const neckGeo = assets.acquireGeometry(`npc_neck_${spec.gender}`, () =>
      buildSculptedNeckGeometry(spec.gender),
    );
    addShadowMesh(this.headGroup, neckGeo, mats.skinMat);

    const resolvedHair = resolveNpcHatSafeHair(spec.hairStyle, profile.npcHeadgear);
    if (resolvedHair) {
      const hairGeo = assets.acquireGeometry(`npc_hair_${resolvedHair}_${spec.gender}`, () =>
        buildHairStyleGeometry(resolvedHair, spec.gender),
      );
      addShadowMesh(this.headGroup, hairGeo, mats.hairMat);
    }

    if (
      spec.facialFeature === 'short_beard' ||
      spec.facialFeature === 'full_beard' ||
      spec.facialFeature === 'mustache'
    ) {
      const beardGeo = assets.acquireGeometry(`npc_facial_${spec.facialFeature}`, () =>
        buildFacialHairGeometry(spec.facialFeature)!,
      );
      addShadowMesh(this.headGroup, beardGeo, mats.hairMat);
    }

    if (spec.eyewear === 'glasses') {
      const rimGeo = assets.acquireGeometry('npc_glasses_rim', () => new THREE.TorusGeometry(0.036, 0.0055, 7, 16));
      const bridgeGeo = assets.acquireGeometry('npc_glasses_bridge', () => new THREE.CylinderGeometry(0.004, 0.004, 0.038, 6));
      const rL = new THREE.Mesh(rimGeo, mats.metalMat);
      rL.position.set(-0.06, 0.214, 0.184);
      const rR = new THREE.Mesh(rimGeo, mats.metalMat);
      rR.position.set(0.06, 0.214, 0.184);
      const bridge = new THREE.Mesh(bridgeGeo, mats.metalMat);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, 0.218, 0.188);
      this.headGroup.add(rL, rR, bridge);
    } else if (spec.eyewear === 'goggles') {
      const strapGeo = assets.acquireGeometry('npc_goggle_strap', () =>
        buildLoftedGeometry(
          [
            { y: 0.268, rx: 0.182, rzFront: 0.188, rzBack: 0.2, offsetZ: -0.008 },
            { y: 0.304, rx: 0.18, rzFront: 0.186, rzBack: 0.198, offsetZ: -0.009 },
          ],
          18,
          { capBottom: false, capTop: false },
        ),
      );
      const frameGeo = assets.acquireGeometry('npc_goggle_frame', () => new THREE.TorusGeometry(0.038, 0.011, 8, 14));
      const lensGeo = assets.acquireGeometry('npc_goggle_lens', () => new THREE.CylinderGeometry(0.032, 0.032, 0.018, 12));
      const strap = new THREE.Mesh(strapGeo, mats.beltMat);
      const fL = new THREE.Mesh(frameGeo, mats.metalMat);
      fL.position.set(-0.058, 0.285, 0.175);
      fL.rotation.y = -0.18;
      const fR = new THREE.Mesh(frameGeo, mats.metalMat);
      fR.position.set(0.058, 0.285, 0.175);
      fR.rotation.y = 0.18;
      const lL = new THREE.Mesh(lensGeo, mats.lensMat);
      lL.rotation.x = Math.PI / 2;
      lL.rotation.z = 0.18;
      lL.position.set(-0.058, 0.285, 0.178);
      const lR = new THREE.Mesh(lensGeo, mats.lensMat);
      lR.rotation.x = Math.PI / 2;
      lR.rotation.z = -0.18;
      lR.position.set(0.058, 0.285, 0.178);
      this.headGroup.add(strap, fL, fR, lL, lR);
    }

    if (profile.npcHeadgear === 'farmer_straw') {
      const brimGeo = assets.acquireGeometry('npc_straw_brim', () => buildSculptedStrawHatParts().brim);
      const bandGeo = assets.acquireGeometry('npc_straw_band', () => buildSculptedStrawHatParts().band);
      addShadowMesh(this.headGroup, brimGeo, strawMat);
      addShadowMesh(this.headGroup, bandGeo, mats.accentMat, false, true);
    } else if (profile.npcHeadgear === 'miner_helm') {
      const domeGeo = assets.acquireGeometry('npc_miner_dome', () => buildSculptedMinerHelmParts().dome);
      const mountGeo = assets.acquireGeometry('npc_miner_mount', () => buildSculptedMinerHelmParts().mount);
      const lampGeo = assets.acquireGeometry('npc_miner_lamp', () => buildSculptedMinerHelmParts().lamp);
      addShadowMesh(this.headGroup, domeGeo, mats.metalMat);
      addShadowMesh(this.headGroup, mountGeo, mats.beltMat, false, true);
      addShadowMesh(this.headGroup, lampGeo, lampMat, false, false);
    } else if (spec.headgear !== 'none') {
      const parts = buildHeadgearParts(spec.headgear);
      if (parts.primary) {
        const geo = assets.acquireGeometry(`npc_hg_p_${spec.headgear}`, () => parts.primary!);
        if (geo !== parts.primary) parts.primary.dispose();
        const mat =
          spec.headgear === 'knight_helm'
            ? mats.metalMat
            : spec.headgear === 'desert_keffiyeh'
              ? mats.whiteMat
              : spec.headgear === 'tricorne'
                ? mats.darkClothMat
                : spec.headgear === 'cowl' || spec.headgear === 'fur_hood'
                  ? mats.capeMat
                  : mats.tunicMat;
        addShadowMesh(this.headGroup, geo, mat);
      }
      if (parts.accent) {
        const geo = assets.acquireGeometry(`npc_hg_a_${spec.headgear}`, () => parts.accent!);
        if (geo !== parts.accent) parts.accent.dispose();
        const mat = spec.headgear === 'circlet' ? mats.metalMat : mats.accentMat;
        addShadowMesh(this.headGroup, geo, mat);
      }
      if (parts.detail) {
        const geo = assets.acquireGeometry(`npc_hg_d_${spec.headgear}`, () => parts.detail!);
        if (geo !== parts.detail) parts.detail.dispose();
        addShadowMesh(this.headGroup, geo, mats.whiteMat);
      }
    }

    // 3. Sculpted Arms, Bracers & Hands
    const leftArmGeo = assets.acquireGeometry(
      `npc_arm_L_${spec.gender}_${spec.armRadius.toFixed(3)}`,
      () => buildSculptedArmGeometry('left', spec.armRadius, spec.gender),
    );
    const rightArmGeo = assets.acquireGeometry(
      `npc_arm_R_${spec.gender}_${spec.armRadius.toFixed(3)}`,
      () => buildSculptedArmGeometry('right', spec.armRadius, spec.gender),
    );
    const bracerGeo = assets.acquireGeometry(`npc_bracer_${spec.armRadius.toFixed(3)}`, () =>
      buildArmBracerGeometry(spec.armRadius),
    );
    const leftHandGeo = assets.acquireGeometry(`npc_hand_L_${spec.armRadius.toFixed(3)}`, () =>
      buildSculptedHandGeometry('left', spec.armRadius),
    );
    const rightHandGeo = assets.acquireGeometry(`npc_hand_R_${spec.armRadius.toFixed(3)}`, () =>
      buildSculptedHandGeometry('right', spec.armRadius),
    );
    const bracerMat = spec.metallicTorso ? mats.metalMat : mats.beltMat;

    this.leftArmPivot.position.set(-0.32, 1.32, 0);
    addShadowMesh(this.leftArmPivot, leftArmGeo, mats.tunicMat);
    addShadowMesh(this.leftArmPivot, bracerGeo, bracerMat);
    const leftHand = addShadowMesh(this.leftArmPivot, leftHandGeo, mats.skinMat);
    leftHand.position.set(0, -0.432, 0.014);
    this.bodyPivot.add(this.leftArmPivot);

    this.rightArmPivot.position.set(0.32, 1.32, 0);
    addShadowMesh(this.rightArmPivot, rightArmGeo, mats.tunicMat);
    addShadowMesh(this.rightArmPivot, bracerGeo, bracerMat);
    const rightHand = addShadowMesh(this.rightArmPivot, rightHandGeo, mats.skinMat);
    rightHand.position.set(0, -0.432, 0.014);
    this.bodyPivot.add(this.rightArmPivot);

    // 4. Sculpted Legs & Boots (sole grounded at y = -0.72 -> world y = 0)
    const legGeo = assets.acquireGeometry(
      `npc_leg_${spec.gender}_${spec.legRadius.toFixed(3)}`,
      () => buildSculptedLegGeometry(spec.legRadius, spec.gender),
    );
    const bootGeo = assets.acquireGeometry(`npc_boot_${spec.legRadius.toFixed(3)}`, () =>
      buildSculptedBootGeometry(spec.legRadius),
    );

    this.leftLegPivot.position.set(-0.125, 0.72, 0);
    addShadowMesh(this.leftLegPivot, legGeo, mats.trouserMat);
    addShadowMesh(this.leftLegPivot, bootGeo, mats.bootMat);
    this.bodyPivot.add(this.leftLegPivot);

    this.rightLegPivot.position.set(0.125, 0.72, 0);
    addShadowMesh(this.rightLegPivot, legGeo, mats.trouserMat);
    addShadowMesh(this.rightLegPivot, bootGeo, mats.bootMat);
    this.bodyPivot.add(this.rightLegPivot);

    // 5. Contact Shadow & Nameplate
    this.shadowMesh = new THREE.Mesh(assets.shadowGeo, assets.shadowMat);
    this.shadowMesh.position.y = 0.03;
    this.root.add(this.shadowMesh);

    const np = createNameplateSprite(name, role);
    if (np) {
      this.nameplateSprite = np.sprite;
      this.nameplateUpdate = np.updateText;
      this.nameplateDispose = np.dispose;
      this.root.add(np.sprite);
    }
  }

  public setLodDetail(isFar: boolean): void {
    if (this.isFarLod === isFar) return;
    this.isFarLod = isFar;
    this.bodyPivot.visible = !isFar;
    this.farLodMesh.visible = isFar;
  }

  public setShadowCasting(enabled: boolean): void {
    if (this.lastCastShadow === enabled) return;
    this.lastCastShadow = enabled;
    for (let i = 0; i < this.shadowCasters.length; i++) {
      this.shadowCasters[i].castShadow = enabled;
    }
  }

  public updateNameplate(name: string, roleLabel: string): void {
    this.nameplateUpdate?.(name, roleLabel);
  }

  public setDead(dead: boolean): void {
    this.isDeadState = dead;
    if (dead) {
      this.shadowMesh.visible = false;
      if (this.nameplateSprite) {
        this.nameplateSprite.visible = false;
      }
    }
  }

  public updateAnimation(
    dt: number,
    behaviorState: NpcBehaviorState,
    horizontalSpeed: number,
  ): void {
    if (this.isFarLod) return;
    this.idlePhase += dt * 2.0;

    if (this.isDeadState) {
      this.shadowMesh.visible = false;
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -Math.PI * 0.49, 10, dt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0.2, 10, dt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0.16, 10, dt);
      this.bodyPivot.position.z = THREE.MathUtils.damp(this.bodyPivot.position.z, 0.68, 10, dt);
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0.14, 10, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -0.18, 10, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, 0.32, 10, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -0.26, 10, dt);
      return;
    }

    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 10, dt);

    if (behaviorState === 'sleeping') {
      this.shadowMesh.visible = false;
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -Math.PI * 0.48, 8, dt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0.34, 8, dt);
      this.bodyPivot.position.z = THREE.MathUtils.damp(this.bodyPivot.position.z, 0.72, 8, dt);
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0.05, 8, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -0.05, 8, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, 0.12, 8, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, 0.12, 8, dt);
      this.headGroup.rotation.y = Math.sin(this.idlePhase * 0.4) * 0.05;
      this.headGroup.rotation.x = 0;
      return;
    }

    this.shadowMesh.visible = true;
    this.bodyPivot.position.z = THREE.MathUtils.damp(this.bodyPivot.position.z, 0, 10, dt);

    if (
      (behaviorState === 'walking' || behaviorState === 'wandering') &&
      horizontalSpeed > 0.25
    ) {
      const speedRatio = THREE.MathUtils.clamp(horizontalSpeed / 2.4, 0.35, 1.3);
      this.walkPhase += dt * 7.6 * speedRatio;
      const swing = Math.sin(this.walkPhase) * 0.56 * Math.min(1, speedRatio);
      const bounce = Math.abs(Math.cos(this.walkPhase)) * 0.036;

      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, swing, 14, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -swing, 14, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -swing * 0.72, 14, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, swing * 0.72, 14, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.04, 12, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.04, 12, dt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, bounce, 14, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.045, 10, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, 0, 10, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, -0.03, 10, dt);
    } else if (behaviorState === 'talking') {
      const gesture = Math.sin(this.idlePhase * 1.9) * 0.22;
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0, 12, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, 0, 12, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -0.55 + gesture, 10, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.15 - gesture * 0.4, 10, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.06, 10, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.08, 10, dt);
      this.bodyPivot.position.y = Math.sin(this.idlePhase) * 0.012;
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0, 10, dt);
      this.headGroup.rotation.y = Math.sin(this.idlePhase * 0.8) * 0.09;
      this.headGroup.rotation.x = Math.sin(this.idlePhase * 1.3) * 0.05;
    } else if (behaviorState === 'working') {
      const workWave = Math.sin(this.idlePhase * 1.6);
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0.08, 10, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -0.08, 10, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.45 + workWave * 0.24, 10, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -0.45 - workWave * 0.24, 10, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.05, 10, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.05, 10, dt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0, 10, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.14 + Math.abs(workWave) * 0.06, 8, dt);
      this.headGroup.rotation.y = Math.sin(this.idlePhase * 0.6) * 0.14;
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, 0.08, 8, dt);
    } else {
      const breath = Math.sin(this.idlePhase) * 0.012;
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0, 12, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, 0, 12, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(
        this.leftArmPivot.rotation.x,
        Math.sin(this.idlePhase * 0.65) * 0.035,
        10,
        dt,
      );
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(
        this.rightArmPivot.rotation.x,
        -Math.sin(this.idlePhase * 0.65) * 0.035,
        10,
        dt,
      );
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.035, 10, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.035, 10, dt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, breath, 12, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0, 10, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(
        this.headGroup.rotation.y,
        Math.sin(this.idlePhase * 0.4) * 0.18,
        6,
        dt,
      );
      this.headGroup.rotation.x = THREE.MathUtils.damp(
        this.headGroup.rotation.x,
        Math.sin(this.idlePhase * 0.55) * 0.03,
        6,
        dt,
      );
    }
  }

  public dispose(): void {
    this.nameplateDispose?.();
    this.root.removeFromParent();
  }
}
