import * as THREE from 'three';
import type { BossAttackState } from '../../../shared/multiplayerProtocol';
import type { EnemyArchetypeId, EnemyBehaviorState } from './combatTypes';
import {
  buildArmBracerGeometry,
  buildBackPropParts,
  buildCollarShawlGeometry,
  buildDrapedCapeGeometry,
  buildFacialHairGeometry,
  buildHairStyleGeometry,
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
  buildGarmentHemGeometry,
  buildWaistBeltGeometry,
} from '../characters/CharacterGeometrySculptor';
import {
  buildAncientGuardianGeometries,
  buildAncientMonsterGeometries,
  buildBanditBandanaMaskGeometry,
  buildBanditCaptainHatParts,
  buildBanditDesertWrapParts,
  buildBanditHoodCowlGeometry,
  buildBanditIronHelmParts,
  buildBanditSpikedBucklerParts,
  buildBanditWeaponParts,
  buildEnemyFarLodGeometry,
  buildStoneSentinelGeometries,
  buildThornStalkerGeometries,
  type AncientGuardianGeometries,
  type AncientMonsterGeometries,
  type StoneSentinelGeometries,
  type ThornStalkerGeometries,
} from './EnemyGeometrySculptor';
import {
  createBanditFaceTexture,
  createEnemyBumpTexture,
  createMineralDetailTexture,
} from './EnemyTextures';
import {
  resolveBanditVisualProfile,
  resolveMonsterPaletteProfile,
  type BanditVisualProfile,
  type EnemyVariantOptions,
  type MonsterPaletteProfile,
} from './EnemyVisualVariants';

interface BanditMaterialBundle {
  faceMap: THREE.CanvasTexture | null;
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  tunic: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  trousers: THREE.MeshStandardMaterial;
  boots: THREE.MeshStandardMaterial;
  belt: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  cape: THREE.MeshStandardMaterial;
  bandana: THREE.MeshStandardMaterial;
  quiverWood: THREE.MeshStandardMaterial;
}

interface MonsterMaterialBundle {
  detailMap: THREE.DataTexture | null;
  primary: THREE.MeshStandardMaterial;
  secondary: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  boneOrHorn: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
}

export interface EnemyAnimContext {
  attackState?: BossAttackState;
  bossPhase?: number;
}

export interface EnemySharedAssets {
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;
  hpBgGeo: THREE.PlaneGeometry;
  hpBgMat: THREE.MeshBasicMaterial;
  hpFillGeo: THREE.PlaneGeometry;
  hpFillMat: THREE.MeshBasicMaterial;
  hitFlashMat: THREE.MeshStandardMaterial;
  farLodGeos: Record<EnemyArchetypeId, THREE.BufferGeometry>;
  farLodMats: Record<EnemyArchetypeId, THREE.MeshStandardMaterial>;

  acquireGeometry: <T extends THREE.BufferGeometry>(
    key: string,
    factory: () => T,
  ) => T;
  acquireBanditMaterials: (profile: BanditVisualProfile) => BanditMaterialBundle;
  acquireMonsterMaterials: (
    archetype: Exclude<EnemyArchetypeId, 'bandit_scout'>,
    palette: MonsterPaletteProfile,
  ) => MonsterMaterialBundle;
  getStalkerGeometries: () => ThornStalkerGeometries;
  getSentinelGeometries: () => StoneSentinelGeometries;
  getMonsterGeometries: () => AncientMonsterGeometries;
  getGuardianGeometries: () => AncientGuardianGeometries;

  dispose: () => void;
}

export function createEnemySharedAssets(
  contactShadowMap: THREE.Texture,
): EnemySharedAssets {
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const texCache: THREE.Texture[] = [];
  const matCache: THREE.Material[] = [];

  const stoneBump = createEnemyBumpTexture('stone');
  const barkBump = createEnemyBumpTexture('bark');
  const chitinBump = createEnemyBumpTexture('chitin');
  const bronzeBump = createEnemyBumpTexture('bronze');
  const clothBump = createEnemyBumpTexture('cloth');
  const leatherBump = createEnemyBumpTexture('leather');
  const metalBump = createEnemyBumpTexture('metal');
  texCache.push(
    stoneBump,
    barkBump,
    chitinBump,
    bronzeBump,
    clothBump,
    leatherBump,
    metalBump,
  );

  const shadowGeo = new THREE.PlaneGeometry(1.4, 1.4);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.46,
  });

  const hpBgGeo = new THREE.PlaneGeometry(1.12, 0.14);
  const hpBgMat = new THREE.MeshBasicMaterial({
    color: 0x111915,
    transparent: true,
    opacity: 0.84,
    depthTest: true,
  });

  const hpFillGeo = new THREE.PlaneGeometry(1.04, 0.085);
  hpFillGeo.translate(0.52, 0, 0);
  const hpFillMat = new THREE.MeshBasicMaterial({
    color: 0xe05246,
    depthTest: true,
  });

  const hitFlashMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffa894,
    emissiveIntensity: 0.72,
    roughness: 0.45,
    metalness: 0.05,
  });

  const farLodGeos: Record<EnemyArchetypeId, THREE.BufferGeometry> = {
    bandit_scout: buildEnemyFarLodGeometry('bandit_scout'),
    thorn_stalker: buildEnemyFarLodGeometry('thorn_stalker'),
    stone_sentinel: buildEnemyFarLodGeometry('stone_sentinel'),
    ancient_monster: buildEnemyFarLodGeometry('ancient_monster'),
    ancient_guardian: buildEnemyFarLodGeometry('ancient_guardian'),
  };

  const farLodMats: Record<EnemyArchetypeId, THREE.MeshStandardMaterial> = {
    bandit_scout: new THREE.MeshStandardMaterial({ color: 0x6e2b25, roughness: 0.86 }),
    thorn_stalker: new THREE.MeshStandardMaterial({ color: 0x344a2f, roughness: 0.88 }),
    stone_sentinel: new THREE.MeshStandardMaterial({ color: 0x646a70, roughness: 0.92 }),
    ancient_monster: new THREE.MeshStandardMaterial({ color: 0x362842, roughness: 0.8 }),
    ancient_guardian: new THREE.MeshStandardMaterial({ color: 0x252834, roughness: 0.65, metalness: 0.35 }),
  };

  matCache.push(
    shadowMat,
    hpBgMat,
    hpFillMat,
    hitFlashMat,
    farLodMats.bandit_scout,
    farLodMats.thorn_stalker,
    farLodMats.stone_sentinel,
    farLodMats.ancient_monster,
    farLodMats.ancient_guardian,
  );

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

  const banditMatCache = new Map<string, BanditMaterialBundle>();
  const acquireBanditMaterials = (
    profile: BanditVisualProfile,
  ): BanditMaterialBundle => {
    const existing = banditMatCache.get(profile.variantKey);
    if (existing) return existing;

    const spec = profile.charSpec;
    const faceMap = createBanditFaceTexture({
      skinColor: spec.skinColor,
      eyeColor: spec.eyeColor,
      hairColor: spec.hairColor,
      hasScar: profile.hasScar,
      hasEyePatch: profile.hasEyePatch,
      hasStubble: profile.hasStubble,
      warPaintColor: profile.warPaintColor,
    });
    if (faceMap) texCache.push(faceMap);

    const skin = new THREE.MeshStandardMaterial({
      color: faceMap ? 0xffffff : spec.skinColor,
      map: faceMap ?? null,
      roughness: 0.72,
      metalness: 0.02,
    });
    const hair = new THREE.MeshStandardMaterial({
      color: spec.hairColor,
      roughness: 0.76,
      metalness: 0.04,
      bumpMap: clothBump,
      bumpScale: 0.008,
    });
    const tunic = new THREE.MeshStandardMaterial({
      color: spec.tunicColor,
      roughness: 0.84,
      metalness: 0.06,
      bumpMap: clothBump,
      bumpScale: 0.012,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      roughness: 0.78,
      metalness: 0.08,
      bumpMap: leatherBump,
      bumpScale: 0.012,
    });
    const trousers = new THREE.MeshStandardMaterial({
      color: spec.trouserColor,
      roughness: 0.86,
      metalness: 0.03,
      bumpMap: clothBump,
      bumpScale: 0.01,
    });
    const boots = new THREE.MeshStandardMaterial({
      color: spec.bootColor,
      roughness: 0.72,
      metalness: 0.08,
      bumpMap: leatherBump,
      bumpScale: 0.016,
    });
    const belt = new THREE.MeshStandardMaterial({
      color: spec.beltColor,
      roughness: 0.68,
      metalness: 0.12,
      bumpMap: leatherBump,
      bumpScale: 0.015,
    });
    const metal = new THREE.MeshStandardMaterial({
      color: spec.metalColor,
      roughness: 0.28,
      metalness: 0.84,
      bumpMap: metalBump,
      bumpScale: 0.008,
    });
    const cape = new THREE.MeshStandardMaterial({
      color: spec.capeColor,
      roughness: 0.86,
      metalness: 0.03,
      side: THREE.DoubleSide,
      bumpMap: clothBump,
      bumpScale: 0.014,
    });
    const bandana = new THREE.MeshStandardMaterial({
      color: profile.bandanaColor,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
      bumpMap: clothBump,
      bumpScale: 0.014,
    });
    const quiverWood = new THREE.MeshStandardMaterial({
      color: 0x5c3c24,
      roughness: 0.76,
      metalness: 0.06,
      bumpMap: leatherBump,
      bumpScale: 0.014,
    });

    matCache.push(
      skin,
      hair,
      tunic,
      accent,
      trousers,
      boots,
      belt,
      metal,
      cape,
      bandana,
      quiverWood,
    );
    const bundle: BanditMaterialBundle = {
      faceMap,
      skin,
      hair,
      tunic,
      accent,
      trousers,
      boots,
      belt,
      metal,
      cape,
      bandana,
      quiverWood,
    };
    banditMatCache.set(profile.variantKey, bundle);
    return bundle;
  };

  const monsterMatCache = new Map<string, MonsterMaterialBundle>();
  const acquireMonsterMaterials = (
    archetype: Exclude<EnemyArchetypeId, 'bandit_scout'>,
    palette: MonsterPaletteProfile,
  ): MonsterMaterialBundle => {
    const key = `${archetype}_${palette.variantKey}`;
    const existing = monsterMatCache.get(key);
    if (existing) return existing;

    let detailMap: THREE.DataTexture | null = null;
    if (archetype === 'stone_sentinel') {
      detailMap = createMineralDetailTexture(
        palette.primaryColor,
        palette.accentColor,
        palette.primaryColor & 0xff,
      );
      texCache.push(detailMap);
    }

    const primary = new THREE.MeshStandardMaterial({
      color: detailMap ? 0xffffff : palette.primaryColor,
      map: detailMap ?? null,
      roughness:
        archetype === 'stone_sentinel'
          ? 0.92
          : archetype === 'ancient_guardian'
            ? 0.42
            : archetype === 'ancient_monster'
              ? 0.68
              : 0.84,
      metalness:
        archetype === 'ancient_guardian'
          ? 0.72
          : archetype === 'ancient_monster'
            ? 0.18
            : 0.05,
      bumpMap:
        archetype === 'stone_sentinel'
          ? stoneBump
          : archetype === 'thorn_stalker'
            ? barkBump
            : chitinBump,
      bumpScale: archetype === 'stone_sentinel' ? 0.025 : 0.018,
    });

    const secondary = new THREE.MeshStandardMaterial({
      color: palette.secondaryColor,
      roughness: archetype === 'stone_sentinel' ? 0.92 : 0.82,
      metalness: archetype === 'ancient_guardian' ? 0.35 : 0.06,
      bumpMap:
        archetype === 'thorn_stalker'
          ? barkBump
          : archetype === 'stone_sentinel'
            ? clothBump
            : chitinBump,
      bumpScale: 0.018,
    });

    const accent = new THREE.MeshStandardMaterial({
      color: palette.accentColor,
      roughness: archetype === 'ancient_guardian' ? 0.84 : 0.75,
      metalness: archetype === 'ancient_guardian' ? 0.08 : 0.14,
      side: archetype === 'ancient_guardian' ? THREE.DoubleSide : THREE.FrontSide,
      bumpMap: archetype === 'ancient_guardian' ? clothBump : chitinBump,
      bumpScale: 0.014,
    });

    const boneOrHorn = new THREE.MeshStandardMaterial({
      color: palette.boneOrHornColor,
      roughness: archetype === 'ancient_guardian' ? 0.28 : 0.56,
      metalness: archetype === 'ancient_guardian' ? 0.84 : 0.12,
      bumpMap: archetype === 'ancient_guardian' ? bronzeBump : barkBump,
      bumpScale: archetype === 'ancient_guardian' ? 0.014 : 0.012,
    });

    const glow = new THREE.MeshStandardMaterial({
      color: palette.glowColor,
      emissive: palette.glowEmissive,
      emissiveIntensity: archetype === 'ancient_guardian' ? 1.55 : 1.32,
      roughness: 0.22,
      metalness: 0.12,
    });

    matCache.push(primary, secondary, accent, boneOrHorn, glow);
    const bundle: MonsterMaterialBundle = {
      detailMap,
      primary,
      secondary,
      accent,
      boneOrHorn,
      glow,
    };
    monsterMatCache.set(key, bundle);
    return bundle;
  };

  let stalkerGeos: ThornStalkerGeometries | null = null;
  let sentinelGeos: StoneSentinelGeometries | null = null;
  let monsterGeos: AncientMonsterGeometries | null = null;
  let guardianGeos: AncientGuardianGeometries | null = null;

  const registerRecordGeos = (rec: object) => {
    for (const val of Object.values(rec)) {
      if (val instanceof THREE.BufferGeometry) {
        geoCache.set(`__creature_${geoCache.size}`, val);
      }
    }
  };

  const getStalkerGeometries = (): ThornStalkerGeometries => {
    if (!stalkerGeos) {
      stalkerGeos = buildThornStalkerGeometries();
      registerRecordGeos(stalkerGeos);
    }
    return stalkerGeos;
  };

  const getSentinelGeometries = (): StoneSentinelGeometries => {
    if (!sentinelGeos) {
      sentinelGeos = buildStoneSentinelGeometries();
      registerRecordGeos(sentinelGeos);
    }
    return sentinelGeos;
  };

  const getMonsterGeometries = (): AncientMonsterGeometries => {
    if (!monsterGeos) {
      monsterGeos = buildAncientMonsterGeometries();
      registerRecordGeos(monsterGeos);
    }
    return monsterGeos;
  };

  const getGuardianGeometries = (): AncientGuardianGeometries => {
    if (!guardianGeos) {
      guardianGeos = buildAncientGuardianGeometries();
      registerRecordGeos(guardianGeos);
    }
    return guardianGeos;
  };

  return {
    shadowGeo,
    shadowMat,
    hpBgGeo,
    hpBgMat,
    hpFillGeo,
    hpFillMat,
    hitFlashMat,
    farLodGeos,
    farLodMats,
    acquireGeometry,
    acquireBanditMaterials,
    acquireMonsterMaterials,
    getStalkerGeometries,
    getSentinelGeometries,
    getMonsterGeometries,
    getGuardianGeometries,
    dispose: () => {
      shadowGeo.dispose();
      hpBgGeo.dispose();
      hpFillGeo.dispose();
      for (const geo of Object.values(farLodGeos)) geo.dispose();
      for (const geo of geoCache.values()) geo.dispose();
      geoCache.clear();
      for (let i = 0; i < texCache.length; i++) texCache[i].dispose();
      for (let i = 0; i < matCache.length; i++) matCache[i].dispose();
    },
  };
}

/**
 * Articulated sculpted 3D enemy rig supporting stylized bandit outlaw variants,
 * Thorn Stalker predators, Stone Sentinel golems, Ancient Monster fiends,
 * and the Ancient Guardian boss with zero-allocation procedural animation,
 * crisp hit-flash swapping, sculpted far-LOD proxies, and grounded pivots at y = 0.
 */
export class EnemyRig {
  public readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly jawPivot = new THREE.Group();
  private readonly tailPivot = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly leftForearmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly rightForearmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly healthBarGroup = new THREE.Group();
  private readonly healthFillMesh: THREE.Mesh;
  private readonly shadowMesh: THREE.Mesh;
  private readonly farLodMesh: THREE.Mesh;

  private readonly shadowCasters: THREE.Mesh[] = [];
  private readonly flashTargets: THREE.Mesh[] = [];
  private readonly pulseMeshes: THREE.Mesh[] = [];

  private readonly assets: EnemySharedAssets;
  private readonly archetype: EnemyArchetypeId;
  private readonly isSoftwareGl: boolean;
  private readonly phaseOffset: number;

  private walkPhase = 0;
  private hitFlashTimer = 0;
  private isFlashingMat = false;
  private spawnElapsed = 0;
  private barHeight = 2.25;
  private lastCastShadow: boolean;
  private isFarLod = false;
  private hasJaw = false;
  private hasTail = false;
  private hasForearms = false;

  constructor(
    archetype: EnemyArchetypeId,
    assets: EnemySharedAssets,
    isSoftwareGl: boolean,
    variantOpts?: EnemyVariantOptions,
  ) {
    this.archetype = archetype;
    this.assets = assets;
    this.isSoftwareGl = isSoftwareGl;
    this.phaseOffset = ((variantOpts?.seed ?? 7) % 97) * 0.13;
    const cast = !isSoftwareGl;
    this.lastCastShadow = cast;

    this.bodyPivot.add(this.torsoGroup);
    this.root.add(this.bodyPivot);

    this.shadowMesh = new THREE.Mesh(assets.shadowGeo, assets.shadowMat);
    this.shadowMesh.position.y = 0.03;
    this.root.add(this.shadowMesh);

    this.farLodMesh = new THREE.Mesh(
      assets.farLodGeos[archetype],
      assets.farLodMats[archetype],
    );
    this.farLodMesh.visible = false;
    this.farLodMesh.castShadow = false;
    this.farLodMesh.receiveShadow = false;
    this.root.add(this.farLodMesh);

    if (archetype === 'bandit_scout') {
      const profile = resolveBanditVisualProfile(variantOpts);
      this.buildBanditOutlaw(assets, cast, profile);
      this.barHeight = 2.22;
    } else if (archetype === 'thorn_stalker') {
      const palette = resolveMonsterPaletteProfile('thorn_stalker', variantOpts);
      this.buildThornStalker(assets, cast, palette);
      this.barHeight = 1.95;
    } else if (archetype === 'ancient_monster') {
      const palette = resolveMonsterPaletteProfile('ancient_monster', variantOpts);
      this.buildAncientMonster(assets, cast, palette);
      this.barHeight = 2.55;
    } else if (archetype === 'ancient_guardian') {
      const palette = resolveMonsterPaletteProfile('ancient_guardian', variantOpts);
      this.buildAncientGuardian(assets, cast, palette);
      this.barHeight = 3.78;
    } else {
      const palette = resolveMonsterPaletteProfile('stone_sentinel', variantOpts);
      this.buildStoneSentinel(assets, cast, palette);
      this.barHeight = 2.88;
    }

    this.bodyPivot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        if (mesh.castShadow) {
          this.shadowCasters.push(mesh);
        }
        if (mesh.userData.flashable) {
          mesh.userData.baseMat = mesh.material;
          this.flashTargets.push(mesh);
        }
      }
    });

    this.healthBarGroup.position.set(0, this.barHeight, 0);
    const bg = new THREE.Mesh(assets.hpBgGeo, assets.hpBgMat);
    this.healthFillMesh = new THREE.Mesh(assets.hpFillGeo, assets.hpFillMat);
    this.healthFillMesh.position.set(-0.52, 0, 0.01);
    this.healthBarGroup.add(bg, this.healthFillMesh);
    this.healthBarGroup.visible = false;
    this.root.add(this.healthBarGroup);
  }

  private addMesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    flashable = true,
    receiveShadow = true,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    if (flashable) {
      mesh.userData.flashable = true;
    }
    parent.add(mesh);
    return mesh;
  }

  public setLodDetail(isFar: boolean): void {
    if (this.isFarLod === isFar) return;
    this.isFarLod = isFar;
    if (isFar && this.isFlashingMat) {
      this.restoreBaseMaterials();
    }
    this.bodyPivot.visible = !isFar;
    this.farLodMesh.visible = isFar;
  }

  public setShadowCasting(enabled: boolean): void {
    const next = !this.isSoftwareGl && enabled;
    if (this.lastCastShadow === next) return;
    this.lastCastShadow = next;
    for (let i = 0; i < this.shadowCasters.length; i++) {
      this.shadowCasters[i].castShadow = next;
    }
  }

  private buildBanditOutlaw(
    assets: EnemySharedAssets,
    cast: boolean,
    profile: BanditVisualProfile,
  ): void {
    const spec = profile.charSpec;
    const mats = assets.acquireBanditMaterials(profile);
    this.shadowMesh.scale.setScalar(1.0);

    // Sculpted humanoid torso & tailored hem/belt/overlay matching player & NPC art style
    const torsoGeo = assets.acquireGeometry(
      `bandit_torso_${spec.torsoTopRadius}_${spec.torsoBottomRadius}`,
      () => buildSculptedTorsoGeometry(spec),
    );
    this.addMesh(this.torsoGroup, torsoGeo, mats.tunic, cast);

    const hemGeo = assets.acquireGeometry(
      `bandit_hem_${spec.outfitStyle}_${spec.skirtFlare}`,
      () => buildGarmentHemGeometry(spec),
    );
    this.addMesh(this.torsoGroup, hemGeo, mats.tunic, cast);

    const beltGeo = assets.acquireGeometry(
      `bandit_belt_${spec.torsoBottomRadius}`,
      () => buildWaistBeltGeometry(spec),
    );
    this.addMesh(this.torsoGroup, beltGeo, mats.belt, cast);

    const overlayParts = buildOutfitOverlayParts(spec);
    if (overlayParts.chestFront) {
      this.addMesh(this.torsoGroup, overlayParts.chestFront, mats.metal, cast);
    }
    if (overlayParts.baldric) {
      const ovMat =
        spec.outfitStyle === 'fur_mantle'
          ? mats.cape
          : spec.outfitStyle === 'leather_vest'
            ? mats.belt
            : mats.accent;
      this.addMesh(this.torsoGroup, overlayParts.baldric, ovMat, cast);
    }
    if (overlayParts.lapelLeft) {
      this.addMesh(this.torsoGroup, overlayParts.lapelLeft, mats.accent, cast);
    }
    if (overlayParts.lapelRight) {
      this.addMesh(this.torsoGroup, overlayParts.lapelRight, mats.accent, cast);
    }

    const collarGeo = assets.acquireGeometry(
      `bandit_collar_${profile.role}`,
      () => buildCollarShawlGeometry(profile.role === 'scout' ? 'shawl' : 'collar'),
    );
    this.addMesh(
      this.torsoGroup,
      collarGeo,
      profile.role === 'scout' ? mats.cape : mats.accent,
      cast,
    );

    if (profile.role === 'scout' || profile.role === 'captain') {
      const longCape = profile.role === 'captain';
      const capeGeo = assets.acquireGeometry(
        `bandit_cape_${longCape ? 'long' : 'short'}`,
        () => buildDrapedCapeGeometry(longCape),
      );
      this.addMesh(this.torsoGroup, capeGeo, mats.cape, cast);
    }

    if (profile.hasQuiver) {
      const quiverMain = assets.acquireGeometry(
        `bandit_quiver_main_${spec.torsoTopRadius}`,
        () => buildBackPropParts('quiver', spec.torsoTopRadius, spec.torsoBottomRadius).main!,
      );
      const quiverDetail = assets.acquireGeometry(
        `bandit_quiver_detail_${spec.torsoTopRadius}`,
        () => buildBackPropParts('quiver', spec.torsoTopRadius, spec.torsoBottomRadius).detail!,
      );
      this.addMesh(this.torsoGroup, quiverMain, mats.quiverWood, cast);
      this.addMesh(this.torsoGroup, quiverDetail, mats.accent, cast);
    }

    // Neck + sculpted head + ears + outlaw facial hair / mask / headgear
    this.headGroup.position.set(0, 1.44, 0);
    const neckGeo = assets.acquireGeometry('bandit_neck', () =>
      buildSculptedNeckGeometry(spec.gender),
    );
    this.addMesh(this.headGroup, neckGeo, mats.skin, cast);
    const headGeo = assets.acquireGeometry('bandit_head', () =>
      buildSculptedHeadGeometry(spec.gender),
    );
    this.addMesh(this.headGroup, headGeo, mats.skin, cast);

    const earGeo = assets.acquireGeometry('bandit_ear', () =>
      buildSculptedEarGeometry(),
    );
    const earL = new THREE.Mesh(earGeo, mats.skin);
    earL.position.set(-0.148, 0.145, -0.008);
    earL.rotation.y = -0.18;
    const earR = new THREE.Mesh(earGeo, mats.skin);
    earR.position.set(0.148, 0.145, -0.008);
    earR.scale.x = -1;
    earR.rotation.y = 0.18;
    this.headGroup.add(earL, earR);

    if (profile.hasBandanaMask) {
      const maskGeo = assets.acquireGeometry('bandit_bandana_mask', () =>
        buildBanditBandanaMaskGeometry(),
      );
      this.addMesh(this.headGroup, maskGeo, mats.bandana, cast);
    } else if (spec.facialFeature === 'short_beard' || spec.facialFeature === 'full_beard') {
      const beardGeo = assets.acquireGeometry(
        `bandit_beard_${spec.facialFeature}`,
        () => buildFacialHairGeometry(spec.facialFeature) ?? new THREE.BufferGeometry(),
      );
      if (beardGeo.getAttribute('position')) {
        this.addMesh(this.headGroup, beardGeo, mats.hair, cast);
      }
    }

    if (profile.headgearStyle === 'hood_cowl') {
      const hoodGeo = assets.acquireGeometry('bandit_hood_cowl', () =>
        buildBanditHoodCowlGeometry(),
      );
      this.addMesh(this.headGroup, hoodGeo, mats.cape, cast);
    } else if (profile.headgearStyle === 'desert_wrap') {
      const wrapGeo = assets.acquireGeometry('bandit_desert_wrap', () =>
        buildBanditDesertWrapParts().wrap,
      );
      const bandGeo = assets.acquireGeometry('bandit_desert_band', () =>
        buildBanditDesertWrapParts().band,
      );
      this.addMesh(this.headGroup, wrapGeo, mats.cape, cast);
      this.addMesh(this.headGroup, bandGeo, mats.belt, cast);
    } else if (profile.headgearStyle === 'iron_helm') {
      const shellGeo = assets.acquireGeometry('bandit_iron_helm_shell', () =>
        buildBanditIronHelmParts().shell,
      );
      const rimGeo = assets.acquireGeometry('bandit_iron_helm_rim', () =>
        buildBanditIronHelmParts().rim,
      );
      this.addMesh(this.headGroup, shellGeo, mats.metal, cast);
      this.addMesh(this.headGroup, rimGeo, mats.belt, cast);
    } else if (profile.headgearStyle === 'captain_hat') {
      const hatGeo = assets.acquireGeometry('bandit_captain_hat', () =>
        buildBanditCaptainHatParts().hat,
      );
      const hatBandGeo = assets.acquireGeometry('bandit_captain_band', () =>
        buildBanditCaptainHatParts().band,
      );
      const plumeGeo = assets.acquireGeometry('bandit_captain_plume', () =>
        buildBanditCaptainHatParts().plume,
      );
      this.addMesh(this.headGroup, hatGeo, mats.tunic, cast);
      this.addMesh(this.headGroup, hatBandGeo, mats.metal, cast);
      this.addMesh(this.headGroup, plumeGeo, mats.cape, cast);
      const hairGeo = assets.acquireGeometry(
        `bandit_hair_${spec.hairStyle}`,
        () => buildHairStyleGeometry(spec.hairStyle, spec.gender),
      );
      this.addMesh(this.headGroup, hairGeo, mats.hair, cast);
    } else {
      const hairGeo = assets.acquireGeometry(
        `bandit_hair_${spec.hairStyle}`,
        () => buildHairStyleGeometry(spec.hairStyle, spec.gender),
      );
      this.addMesh(this.headGroup, hairGeo, mats.hair, cast);
    }

    // Shoulders, sculpted arms, bracers, hands, buckler & weapon
    const shoulderX = spec.torsoTopRadius * 0.96 + 0.085;
    this.leftArmPivot.position.set(-shoulderX, 1.32, 0);
    this.rightArmPivot.position.set(shoulderX, 1.32, 0);

    const armGeoL = assets.acquireGeometry(
      `bandit_arm_L_${spec.armRadius}`,
      () => buildSculptedArmGeometry('left', spec.armRadius, 'male'),
    );
    const armGeoR = assets.acquireGeometry(
      `bandit_arm_R_${spec.armRadius}`,
      () => buildSculptedArmGeometry('right', spec.armRadius, 'male'),
    );
    const bracerGeo = assets.acquireGeometry(
      `bandit_bracer_${spec.armRadius}`,
      () => buildArmBracerGeometry(spec.armRadius),
    );
    const handGeoL = assets.acquireGeometry(
      `bandit_hand_L_${spec.armRadius}`,
      () => buildSculptedHandGeometry('left', spec.armRadius),
    );
    const handGeoR = assets.acquireGeometry(
      `bandit_hand_R_${spec.armRadius}`,
      () => buildSculptedHandGeometry('right', spec.armRadius),
    );

    const sleeveMat = profile.role === 'marauder' ? mats.skin : mats.tunic;
    this.addMesh(this.leftArmPivot, armGeoL, sleeveMat, cast);
    this.addMesh(this.leftArmPivot, bracerGeo, mats.belt, cast);
    const handL = this.addMesh(this.leftArmPivot, handGeoL, mats.skin, cast);
    handL.position.set(0, -0.44, 0.015);

    this.addMesh(this.rightArmPivot, armGeoR, sleeveMat, cast);
    this.addMesh(this.rightArmPivot, bracerGeo, mats.belt, cast);
    const handR = this.addMesh(this.rightArmPivot, handGeoR, mats.skin, cast);
    handR.position.set(0, -0.44, 0.015);

    if (spec.shoulderPads !== 'none') {
      const pauldronGeo = assets.acquireGeometry(
        `bandit_pauldron_${spec.shoulderPads}`,
        () => buildPauldronGeometry(spec.shoulderPads === 'none' ? 'leather' : spec.shoulderPads),
      );
      const pauldronMat =
        spec.shoulderPads === 'steel'
          ? mats.metal
          : spec.shoulderPads === 'fur'
            ? mats.cape
            : mats.accent;
      const pL = this.addMesh(this.leftArmPivot, pauldronGeo, pauldronMat, cast);
      pL.position.set(0.015, 0.025, 0);
      pL.rotation.z = 0.22;
      const pR = this.addMesh(this.rightArmPivot, pauldronGeo, pauldronMat, cast);
      pR.position.set(-0.015, 0.025, 0);
      pR.rotation.z = -0.22;
    }

    if (profile.hasShield) {
      const bucklerWood = assets.acquireGeometry('bandit_buckler_wood', () =>
        buildBanditSpikedBucklerParts().wood,
      );
      const bucklerRim = assets.acquireGeometry('bandit_buckler_rim', () =>
        buildBanditSpikedBucklerParts().rim,
      );
      const shieldMount = new THREE.Group();
      shieldMount.position.set(-spec.armRadius * 1.15, -0.31, 0.03);
      shieldMount.rotation.y = 0.25;
      this.addMesh(shieldMount, bucklerWood, mats.belt, cast);
      this.addMesh(shieldMount, bucklerRim, mats.metal, cast);
      this.leftArmPivot.add(shieldMount);
    }

    // Weapon in right hand
    const weaponGrip = assets.acquireGeometry(
      `bandit_weapon_grip_${profile.weaponKind}`,
      () => buildBanditWeaponParts(profile.weaponKind).grip,
    );
    const weaponMetal = assets.acquireGeometry(
      `bandit_weapon_metal_${profile.weaponKind}`,
      () => buildBanditWeaponParts(profile.weaponKind).metal,
    );
    const weaponMount = new THREE.Group();
    weaponMount.position.set(0, -0.46, 0.06);
    weaponMount.rotation.x = 0.12;
    this.addMesh(weaponMount, weaponGrip, mats.belt, cast);
    this.addMesh(weaponMount, weaponMetal, mats.metal, cast);
    this.rightArmPivot.add(weaponMount);

    // Legs + boots grounded exactly at y = 0 (pivot at y = 0.72, boot sole at -0.72)
    this.leftLegPivot.position.set(-0.095, 0.72, 0);
    this.rightLegPivot.position.set(0.095, 0.72, 0);

    const legGeo = assets.acquireGeometry(
      `bandit_leg_${spec.legRadius}`,
      () => buildSculptedLegGeometry(spec.legRadius, 'male'),
    );
    const bootGeo = assets.acquireGeometry(
      `bandit_boot_${spec.legRadius}`,
      () => buildSculptedBootGeometry(spec.legRadius),
    );
    this.addMesh(this.leftLegPivot, legGeo, mats.trousers, cast);
    this.addMesh(this.leftLegPivot, bootGeo, mats.boots, cast);
    this.addMesh(this.rightLegPivot, legGeo, mats.trousers, cast);
    this.addMesh(this.rightLegPivot, bootGeo, mats.boots, cast);

    this.bodyPivot.add(
      this.headGroup,
      this.leftArmPivot,
      this.rightArmPivot,
      this.leftLegPivot,
      this.rightLegPivot,
    );
  }

  private buildThornStalker(
    assets: EnemySharedAssets,
    cast: boolean,
    palette: MonsterPaletteProfile,
  ): void {
    this.shadowMesh.scale.setScalar(0.95);
    const geos = assets.getStalkerGeometries();
    const mats = assets.acquireMonsterMaterials('thorn_stalker', palette);
    this.hasJaw = true;
    this.hasTail = true;

    this.addMesh(this.torsoGroup, geos.torso, mats.primary, cast);
    this.addMesh(this.torsoGroup, geos.briarSpines, mats.secondary, cast);

    this.headGroup.position.set(0, 1.08, 0.24);
    this.addMesh(this.headGroup, geos.headUpper, mats.primary, cast);
    this.addMesh(this.headGroup, geos.horns, mats.boneOrHorn, cast);
    const eyes = this.addMesh(this.headGroup, geos.eyes, mats.glow, false, false, false);
    this.pulseMeshes.push(eyes);

    this.jawPivot.position.set(0, 0.025, 0.02);
    this.addMesh(this.jawPivot, geos.jaw, mats.primary, cast);
    this.headGroup.add(this.jawPivot);

    this.leftArmPivot.position.set(-0.26, 1.03, 0.12);
    this.addMesh(this.leftArmPivot, geos.armLeft, mats.primary, cast);
    this.addMesh(this.leftArmPivot, geos.clawsLeft, mats.boneOrHorn, cast);

    this.rightArmPivot.position.set(0.26, 1.03, 0.12);
    this.addMesh(this.rightArmPivot, geos.armRight, mats.primary, cast);
    this.addMesh(this.rightArmPivot, geos.clawsRight, mats.boneOrHorn, cast);

    this.leftLegPivot.position.set(-0.145, 0.62, -0.09);
    this.addMesh(this.leftLegPivot, geos.legLeft, mats.primary, cast);

    this.rightLegPivot.position.set(0.145, 0.62, -0.09);
    this.addMesh(this.rightLegPivot, geos.legRight, mats.primary, cast);

    this.tailPivot.position.set(0, 0.68, -0.25);
    this.addMesh(this.tailPivot, geos.tail, mats.secondary, cast);

    this.bodyPivot.add(
      this.headGroup,
      this.leftArmPivot,
      this.rightArmPivot,
      this.leftLegPivot,
      this.rightLegPivot,
      this.tailPivot,
    );
  }

  private buildStoneSentinel(
    assets: EnemySharedAssets,
    cast: boolean,
    palette: MonsterPaletteProfile,
  ): void {
    this.shadowMesh.scale.setScalar(1.48);
    const geos = assets.getSentinelGeometries();
    const mats = assets.acquireMonsterMaterials('stone_sentinel', palette);
    this.hasForearms = true;

    this.addMesh(this.torsoGroup, geos.torso, mats.primary, cast);
    this.addMesh(this.torsoGroup, geos.moss, mats.secondary, cast);
    const core = this.addMesh(this.torsoGroup, geos.core, mats.glow, false, false, false);
    this.pulseMeshes.push(core);

    this.headGroup.position.set(0, 1.98, 0.03);
    this.addMesh(this.headGroup, geos.head, mats.primary, cast);
    const visor = this.addMesh(this.headGroup, geos.visor, mats.glow, false, false, false);
    this.pulseMeshes.push(visor);

    this.leftArmPivot.position.set(-0.62, 1.78, 0);
    this.addMesh(this.leftArmPivot, geos.upperArmLeft, mats.primary, cast);
    this.leftForearmPivot.position.set(0, -0.42, 0);
    this.addMesh(this.leftForearmPivot, geos.forearmLeft, mats.primary, cast);
    this.addMesh(this.leftForearmPivot, geos.wristRunes, mats.glow, false, false, false);
    this.leftArmPivot.add(this.leftForearmPivot);

    this.rightArmPivot.position.set(0.62, 1.78, 0);
    this.addMesh(this.rightArmPivot, geos.upperArmRight, mats.primary, cast);
    this.rightForearmPivot.position.set(0, -0.42, 0);
    this.addMesh(this.rightForearmPivot, geos.forearmRight, mats.primary, cast);
    this.addMesh(this.rightForearmPivot, geos.wristRunes, mats.glow, false, false, false);
    this.rightArmPivot.add(this.rightForearmPivot);

    this.leftLegPivot.position.set(-0.24, 0.96, 0);
    this.addMesh(this.leftLegPivot, geos.legLeft, mats.primary, cast);

    this.rightLegPivot.position.set(0.24, 0.96, 0);
    this.addMesh(this.rightLegPivot, geos.legRight, mats.primary, cast);

    this.bodyPivot.add(
      this.headGroup,
      this.leftArmPivot,
      this.rightArmPivot,
      this.leftLegPivot,
      this.rightLegPivot,
    );
  }

  private buildAncientMonster(
    assets: EnemySharedAssets,
    cast: boolean,
    palette: MonsterPaletteProfile,
  ): void {
    this.shadowMesh.scale.setScalar(1.28);
    const geos = assets.getMonsterGeometries();
    const mats = assets.acquireMonsterMaterials('ancient_monster', palette);
    this.hasJaw = true;
    this.hasTail = true;

    this.addMesh(this.torsoGroup, geos.torso, mats.primary, cast);
    this.addMesh(this.torsoGroup, geos.dorsalSpikes, mats.secondary, cast);
    const core = this.addMesh(this.torsoGroup, geos.core, mats.glow, false, false, false);
    this.pulseMeshes.push(core);

    this.headGroup.position.set(0, 1.62, 0.1);
    this.addMesh(this.headGroup, geos.headUpper, mats.primary, cast);
    this.addMesh(this.headGroup, geos.horns, mats.boneOrHorn, cast);
    const eyes = this.addMesh(this.headGroup, geos.eyes, mats.glow, false, false, false);
    this.pulseMeshes.push(eyes);

    this.jawPivot.position.set(0, 0.025, 0.02);
    this.addMesh(this.jawPivot, geos.jaw, mats.primary, cast);
    this.headGroup.add(this.jawPivot);

    this.leftArmPivot.position.set(-0.41, 1.44, 0.04);
    this.addMesh(this.leftArmPivot, geos.armLeft, mats.primary, cast);
    this.addMesh(this.leftArmPivot, geos.clawsLeft, mats.boneOrHorn, cast);

    this.rightArmPivot.position.set(0.41, 1.44, 0.04);
    this.addMesh(this.rightArmPivot, geos.armRight, mats.primary, cast);
    this.addMesh(this.rightArmPivot, geos.clawsRight, mats.boneOrHorn, cast);

    this.leftLegPivot.position.set(-0.19, 0.82, -0.02);
    this.addMesh(this.leftLegPivot, geos.legLeft, mats.secondary, cast);

    this.rightLegPivot.position.set(0.19, 0.82, -0.02);
    this.addMesh(this.rightLegPivot, geos.legRight, mats.secondary, cast);

    this.tailPivot.position.set(0, 0.82, -0.17);
    this.addMesh(this.tailPivot, geos.tail, mats.secondary, cast);

    this.bodyPivot.add(
      this.headGroup,
      this.leftArmPivot,
      this.rightArmPivot,
      this.leftLegPivot,
      this.rightLegPivot,
      this.tailPivot,
    );
  }

  private buildAncientGuardian(
    assets: EnemySharedAssets,
    cast: boolean,
    palette: MonsterPaletteProfile,
  ): void {
    this.shadowMesh.scale.setScalar(2.15);
    const geos = assets.getGuardianGeometries();
    const mats = assets.acquireMonsterMaterials('ancient_guardian', palette);
    this.hasForearms = true;

    this.addMesh(this.torsoGroup, geos.torsoArmor, mats.primary, cast);
    this.addMesh(this.torsoGroup, geos.bronzeTrim, mats.boneOrHorn, cast);
    this.addMesh(this.torsoGroup, geos.cape, mats.accent, cast);
    const core = this.addMesh(this.torsoGroup, geos.core, mats.glow, false, false, false);
    this.pulseMeshes.push(core);

    this.headGroup.position.set(0, 2.62, 0.04);
    this.addMesh(this.headGroup, geos.headHelm, mats.primary, cast);
    this.addMesh(this.headGroup, geos.crownHorns, mats.boneOrHorn, cast);
    const visor = this.addMesh(this.headGroup, geos.visor, mats.glow, false, false, false);
    this.pulseMeshes.push(visor);

    this.leftArmPivot.position.set(-0.84, 2.38, 0);
    this.addMesh(this.leftArmPivot, geos.upperArmLeft, mats.primary, cast);
    this.leftForearmPivot.position.set(0, -0.5, 0);
    this.addMesh(this.leftForearmPivot, geos.forearmLeft, mats.primary, cast);
    this.addMesh(this.leftForearmPivot, geos.wardShield, mats.boneOrHorn, cast);
    this.leftArmPivot.add(this.leftForearmPivot);

    this.rightArmPivot.position.set(0.84, 2.38, 0);
    this.addMesh(this.rightArmPivot, geos.upperArmRight, mats.primary, cast);
    this.rightForearmPivot.position.set(0, -0.5, 0);
    this.addMesh(this.rightForearmPivot, geos.forearmRight, mats.primary, cast);
    this.addMesh(this.rightForearmPivot, geos.warbladeMetal, mats.boneOrHorn, cast);
    const bladeGlow = this.addMesh(
      this.rightForearmPivot,
      geos.warbladeGlow,
      mats.glow,
      false,
      false,
      false,
    );
    this.pulseMeshes.push(bladeGlow);
    this.rightArmPivot.add(this.rightForearmPivot);

    this.leftLegPivot.position.set(-0.32, 1.24, 0);
    this.addMesh(this.leftLegPivot, geos.legLeft, mats.primary, cast);

    this.rightLegPivot.position.set(0.32, 1.24, 0);
    this.addMesh(this.rightLegPivot, geos.legRight, mats.primary, cast);

    this.bodyPivot.add(
      this.headGroup,
      this.leftArmPivot,
      this.rightArmPivot,
      this.leftLegPivot,
      this.rightLegPivot,
    );
  }

  private applyFlashMaterials(): void {
    if (this.isFlashingMat) return;
    this.isFlashingMat = true;
    for (let i = 0; i < this.flashTargets.length; i++) {
      this.flashTargets[i].material = this.assets.hitFlashMat;
    }
  }

  private restoreBaseMaterials(): void {
    if (!this.isFlashingMat) return;
    this.isFlashingMat = false;
    for (let i = 0; i < this.flashTargets.length; i++) {
      const m = this.flashTargets[i];
      if (m.userData.baseMat) {
        m.material = m.userData.baseMat as THREE.Material;
      }
    }
  }

  public triggerHitFlash(): void {
    this.hitFlashTimer = 0.16;
  }

  public updateHealthBar(
    healthRatio: number,
    show: boolean,
    camera: THREE.Camera | null,
  ): void {
    this.healthBarGroup.visible = show && healthRatio > 0;
    if (!this.healthBarGroup.visible) return;
    this.healthFillMesh.scale.x = Math.max(0.01, Math.min(1, healthRatio));
    if (camera) {
      this.healthBarGroup.quaternion.copy(camera.quaternion);
    }
  }

  public updateAnimation(
    dt: number,
    elapsed: number,
    state: EnemyBehaviorState,
    horizontalSpeed: number,
    deathElapsed: number,
    animContext?: EnemyAnimContext,
  ): void {
    this.spawnElapsed = Math.min(0.32, this.spawnElapsed + dt);
    const spawnScale =
      this.spawnElapsed < 0.32
        ? 0.2 + 0.8 * Math.sin((this.spawnElapsed / 0.32) * Math.PI * 0.5)
        : 1;

    if (this.isFarLod) {
      this.shadowMesh.visible = state !== 'dead';
      return;
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      if (this.hitFlashTimer > 0.075 && state !== 'dead') {
        this.applyFlashMaterials();
      } else {
        this.restoreBaseMaterials();
      }
      const flashScale = 1 + (this.hitFlashTimer / 0.16) * 0.065;
      this.bodyPivot.scale.setScalar(flashScale * spawnScale);
    } else {
      this.restoreBaseMaterials();
      this.bodyPivot.scale.setScalar(spawnScale);
    }

    if (state === 'dead') {
      this.restoreBaseMaterials();
      this.healthBarGroup.visible = false;
      const t = Math.min(1, deathElapsed / 0.55);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(0, -Math.PI * 0.48, t);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(0, 0.14, t);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(0, 0.16, t);
      this.leftArmPivot.rotation.z = THREE.MathUtils.lerp(0, 0.35, t);
      this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(0, -0.35, t);
      if (deathElapsed > 1.3) {
        const sink = Math.min(1, (deathElapsed - 1.3) / 1.0);
        this.bodyPivot.position.y = 0.16 - sink * 1.45;
      }
      this.shadowMesh.visible = deathElapsed < 1.3;
      return;
    }

    this.shadowMesh.visible = true;
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 12, dt);

    // Subtle pulsing core/visor scale on monsters & enraged Phase-2 Boss
    if (this.pulseMeshes.length > 0) {
      const isEnraged = (animContext?.bossPhase ?? 1) >= 2;
      const freq = isEnraged ? 7.5 : state === 'attack_windup' ? 9.0 : 3.2;
      const amp = isEnraged ? 0.14 : state === 'attack_windup' ? 0.16 : 0.05;
      const pulse = 1 + Math.sin(elapsed * freq + this.phaseOffset) * amp;
      for (let i = 0; i < this.pulseMeshes.length; i++) {
        this.pulseMeshes[i].scale.setScalar(pulse);
      }
    }

    if (state === 'stagger') {
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -0.32, 16, dt);
      this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, 0.16, 14, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, -0.22, 14, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, 0.42, 14, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, 0.38, 14, dt);
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.24, 14, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.24, 14, dt);
      if (this.hasJaw) {
        this.jawPivot.rotation.x = THREE.MathUtils.damp(this.jawPivot.rotation.x, 0.36, 16, dt);
      }
      return;
    }

    const isHeavyArmSwinger =
      this.archetype === 'stone_sentinel' || this.archetype === 'ancient_guardian';
    const isSlam =
      animContext?.attackState === 'windup_slam' || this.archetype === 'stone_sentinel';

    if (state === 'attack_windup') {
      if (isHeavyArmSwinger && isSlam) {
        // Massive two-handed overhead slam windup
        this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -2.52, 13, dt);
        this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -2.42, 13, dt);
        this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.18, 12, dt);
        this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.18, 12, dt);
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -0.18, 12, dt);
        this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, 0, 10, dt);
        if (this.hasForearms) {
          this.rightForearmPivot.rotation.x = THREE.MathUtils.damp(this.rightForearmPivot.rotation.x, -0.35, 12, dt);
          this.leftForearmPivot.rotation.x = THREE.MathUtils.damp(this.leftForearmPivot.rotation.x, -0.35, 12, dt);
        }
      } else {
        // Coiled directional slash / beast lunge windup
        this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -2.18, 14, dt);
        this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.26, 12, dt);
        this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -0.78, 12, dt);
        this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.16, 12, dt);
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -0.12, 12, dt);
        this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, -0.42, 12, dt);
        if (this.hasForearms) {
          this.rightForearmPivot.rotation.x = THREE.MathUtils.damp(this.rightForearmPivot.rotation.x, -0.55, 12, dt);
          this.leftForearmPivot.rotation.x = THREE.MathUtils.damp(this.leftForearmPivot.rotation.x, -0.65, 12, dt);
        }
      }
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, -0.1, 12, dt);
      if (this.hasJaw) {
        this.jawPivot.rotation.x = THREE.MathUtils.damp(this.jawPivot.rotation.x, 0.52, 16, dt);
      }
      if (this.hasTail) {
        this.tailPivot.rotation.y = THREE.MathUtils.damp(this.tailPivot.rotation.y, 0.45, 10, dt);
      }
      return;
    }

    if (state === 'attack_recover') {
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, 0.72, 18, dt);
      this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, 0.14, 14, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(
        this.leftArmPivot.rotation.x,
        isHeavyArmSwinger && isSlam ? 0.68 : 0.15,
        15,
        dt,
      );
      this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.08, 12, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.24, 14, dt);
      this.bodyPivot.rotation.y = THREE.MathUtils.damp(
        this.bodyPivot.rotation.y,
        isHeavyArmSwinger && isSlam ? 0 : 0.3,
        14,
        dt,
      );
      if (this.hasForearms) {
        this.rightForearmPivot.rotation.x = THREE.MathUtils.damp(this.rightForearmPivot.rotation.x, -0.15, 16, dt);
        this.leftForearmPivot.rotation.x = THREE.MathUtils.damp(this.leftForearmPivot.rotation.x, -0.2, 16, dt);
      }
      if (this.hasJaw) {
        this.jawPivot.rotation.x = THREE.MathUtils.damp(this.jawPivot.rotation.x, 0.06, 18, dt);
      }
      return;
    }

    this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, 0, 12, dt);
    this.leftArmPivot.rotation.z = THREE.MathUtils.damp(this.leftArmPivot.rotation.z, 0.06, 10, dt);
    this.rightArmPivot.rotation.z = THREE.MathUtils.damp(this.rightArmPivot.rotation.z, -0.06, 10, dt);

    if (horizontalSpeed > 0.25) {
      const isChase = state === 'chase';
      const freq = isChase ? 10.6 : 6.4;
      this.walkPhase += dt * freq;
      const swing = Math.sin(this.walkPhase) * (isChase ? 0.72 : 0.44);
      const bounce = Math.abs(Math.cos(this.walkPhase)) * (isChase ? 0.055 : 0.032);

      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, swing, 14, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, -swing, 14, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, -swing * 0.85, 14, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(
        this.rightArmPivot.rotation.x,
        isChase ? Math.min(0.45, swing * 0.65 - 0.28) : swing * 0.85,
        14,
        dt,
      );
      if (this.hasForearms) {
        this.leftForearmPivot.rotation.x = THREE.MathUtils.damp(this.leftForearmPivot.rotation.x, isChase ? -0.45 : -0.25, 12, dt);
        this.rightForearmPivot.rotation.x = THREE.MathUtils.damp(this.rightForearmPivot.rotation.x, isChase ? -0.52 : -0.28, 12, dt);
      }
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, bounce, 12, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(
        this.bodyPivot.rotation.x,
        isChase ? 0.16 : 0.05,
        10,
        dt,
      );
      this.headGroup.rotation.x = THREE.MathUtils.damp(
        this.headGroup.rotation.x,
        isChase ? -0.1 : 0,
        10,
        dt,
      );
      this.headGroup.rotation.y = THREE.MathUtils.damp(
        this.headGroup.rotation.y,
        Math.sin(this.walkPhase * 0.5) * 0.05,
        10,
        dt,
      );
      if (this.hasJaw) {
        this.jawPivot.rotation.x = THREE.MathUtils.damp(
          this.jawPivot.rotation.x,
          isChase ? 0.2 + Math.abs(Math.sin(this.walkPhase)) * 0.12 : 0.05,
          12,
          dt,
        );
      }
      if (this.hasTail) {
        this.tailPivot.rotation.y = THREE.MathUtils.damp(
          this.tailPivot.rotation.y,
          Math.sin(this.walkPhase) * 0.28,
          10,
          dt,
        );
      }
    } else {
      const t = elapsed + this.phaseOffset;
      const breath = Math.sin(t * 2.3) * 0.025;
      const headLook = Math.sin(t * 0.85) * 0.11;
      this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0, 10, dt);
      this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, 0, 10, dt);
      this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, breath, 10, dt);
      this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -breath - 0.12, 10, dt);
      if (this.hasForearms) {
        this.leftForearmPivot.rotation.x = THREE.MathUtils.damp(this.leftForearmPivot.rotation.x, -0.22 + breath, 10, dt);
        this.rightForearmPivot.rotation.x = THREE.MathUtils.damp(this.rightForearmPivot.rotation.x, -0.28 - breath, 10, dt);
      }
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, breath * 0.55, 10, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0, 10, dt);
      this.headGroup.rotation.x = THREE.MathUtils.damp(this.headGroup.rotation.x, breath * 0.8, 10, dt);
      this.headGroup.rotation.y = THREE.MathUtils.damp(this.headGroup.rotation.y, headLook, 6, dt);
      if (this.hasJaw) {
        this.jawPivot.rotation.x = THREE.MathUtils.damp(
          this.jawPivot.rotation.x,
          0.06 + Math.max(0, breath) * 1.4,
          10,
          dt,
        );
      }
      if (this.hasTail) {
        this.tailPivot.rotation.y = THREE.MathUtils.damp(
          this.tailPivot.rotation.y,
          Math.sin(t * 1.7) * 0.16,
          8,
          dt,
        );
      }
    }
  }

  public dispose(): void {
    this.restoreBaseMaterials();
    this.root.removeFromParent();
  }
}
