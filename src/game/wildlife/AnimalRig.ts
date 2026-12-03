import * as THREE from 'three';
import {
  buildAnimalLodGeometry,
  buildBearGeometries,
  buildBirdGeometries,
  buildChickenGeometries,
  buildCowGeometries,
  buildDeerGeometries,
  buildRabbitGeometries,
  buildSheepGeometries,
  buildWolfGeometries,
  createAnimalCoatBumpTexture,
  createCowCoatPatternTexture,
  type BearGeometries,
  type BirdGeometries,
  type ChickenGeometries,
  type CowGeometries,
  type DeerGeometries,
  type RabbitGeometries,
  type SheepGeometries,
  type WolfGeometries,
} from './AnimalGeometrySculptor';
import type { AnimalBehaviorState, AnimalSpecies } from './wildlifeTypes';

export interface WildlifeSharedAssets {
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;

  furBumpTex: THREE.DataTexture;
  woolBumpTex: THREE.DataTexture;
  featherBumpTex: THREE.DataTexture;
  hideBumpTex: THREE.DataTexture;
  cowCoatTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];

  // Shared materials with varied PBR roughness & variant coats
  deerCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  deerBellyMat: THREE.MeshStandardMaterial;
  deerAntlerMat: THREE.MeshStandardMaterial;
  hoofDarkMat: THREE.MeshStandardMaterial;

  rabbitCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  rabbitEarMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  rabbitTailMat: THREE.MeshStandardMaterial;

  wolfCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  wolfRuffMat: THREE.MeshStandardMaterial;
  wolfEyeMat: THREE.MeshStandardMaterial;

  bearCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  bearSnoutMat: THREE.MeshStandardMaterial;

  birdSongMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  birdWingMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  birdBeakMat: THREE.MeshStandardMaterial;

  cowHideMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  cowHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  cowSwitchMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  cowUdderMat: THREE.MeshStandardMaterial;

  sheepWoolMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  sheepFaceMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  chickenFeatherMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  chickenCombMat: THREE.MeshStandardMaterial;

  // Sculpted anatomical geometries per species
  deerGeos: DeerGeometries;
  rabbitGeos: RabbitGeometries;
  wolfGeos: WolfGeometries;
  bearGeos: BearGeometries;
  birdGeos: BirdGeometries;
  cowGeos: CowGeometries;
  sheepGeos: SheepGeometries;
  chickenGeos: ChickenGeometries;

  // Simplified sculpted LOD geometries (for InstancedMesh mid-distance tier)
  lodGeos: Record<AnimalSpecies, THREE.BufferGeometry>;
  lodMats: Record<AnimalSpecies, THREE.MeshLambertMaterial>;

  dispose: () => void;
}

export function createWildlifeSharedAssets(
  contactShadowMap: THREE.Texture,
): WildlifeSharedAssets {
  const shadowGeo = new THREE.PlaneGeometry(1.1, 1.1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.36,
  });

  const furBumpTex = createAnimalCoatBumpTexture('fur');
  const woolBumpTex = createAnimalCoatBumpTexture('wool');
  const featherBumpTex = createAnimalCoatBumpTexture('feather');
  const hideBumpTex = createAnimalCoatBumpTexture('hide');

  const cowCoatTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createCowCoatPatternTexture(0xf2eee6, 0x302620, 101, 'holstein'),
    createCowCoatPatternTexture(0xf2ebe0, 0x995838, 202, 'dappled'),
    createCowCoatPatternTexture(0x4b3527, 0xede6d8, 303, 'belted'),
  ];

  const deerCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xa67449, bumpMap: furBumpTex, bumpScale: 0.012, roughness: 0.85, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x8f5e39, bumpMap: furBumpTex, bumpScale: 0.012, roughness: 0.86, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0xb98758, bumpMap: furBumpTex, bumpScale: 0.012, roughness: 0.84, metalness: 0.02 }),
  ];
  const deerBellyMat = new THREE.MeshStandardMaterial({ color: 0xe8ddc8, bumpMap: furBumpTex, bumpScale: 0.008, roughness: 0.9, metalness: 0.01 });
  const deerAntlerMat = new THREE.MeshStandardMaterial({ color: 0xcab89b, roughness: 0.54, metalness: 0.05 });
  const hoofDarkMat = new THREE.MeshStandardMaterial({ color: 0x221f1d, roughness: 0.36, metalness: 0.1 });

  const rabbitCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xc8bca8, bumpMap: furBumpTex, bumpScale: 0.014, roughness: 0.92, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x9e7d62, bumpMap: furBumpTex, bumpScale: 0.014, roughness: 0.9, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0xe3dcd0, bumpMap: furBumpTex, bumpScale: 0.014, roughness: 0.92, metalness: 0.0 }),
  ];
  const rabbitEarMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x997c62, roughness: 0.88, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x735640, roughness: 0.88, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0xc9b5a6, roughness: 0.88, metalness: 0.0 }),
  ];
  const rabbitTailMat = new THREE.MeshStandardMaterial({ color: 0xf4f2eb, roughness: 0.94, metalness: 0.0 });

  const wolfCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x6f757a, bumpMap: furBumpTex, bumpScale: 0.016, roughness: 0.84, metalness: 0.03 }),
    new THREE.MeshStandardMaterial({ color: 0x52585e, bumpMap: furBumpTex, bumpScale: 0.016, roughness: 0.84, metalness: 0.03 }),
    new THREE.MeshStandardMaterial({ color: 0x93989e, bumpMap: furBumpTex, bumpScale: 0.016, roughness: 0.85, metalness: 0.02 }),
  ];
  const wolfRuffMat = new THREE.MeshStandardMaterial({ color: 0xd0d3d5, bumpMap: furBumpTex, bumpScale: 0.015, roughness: 0.88, metalness: 0.02 });
  const wolfEyeMat = new THREE.MeshStandardMaterial({
    color: 0xe8b04b,
    emissive: 0x5c3e0a,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.1,
  });

  const bearCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x4f3624, bumpMap: furBumpTex, bumpScale: 0.018, roughness: 0.9, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x35261c, bumpMap: furBumpTex, bumpScale: 0.018, roughness: 0.9, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x6c4a31, bumpMap: furBumpTex, bumpScale: 0.018, roughness: 0.89, metalness: 0.02 }),
  ];
  const bearSnoutMat = new THREE.MeshStandardMaterial({ color: 0x96765a, roughness: 0.72, metalness: 0.02 });

  const birdSongMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x4e7aa6, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.72, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x9e5c40, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.74, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x64885e, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.74, metalness: 0.04 }),
  ];
  const birdWingMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x2b4057, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.78, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x4d342a, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.78, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x3b4d37, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.78, metalness: 0.04 }),
  ];
  const birdBeakMat = new THREE.MeshStandardMaterial({ color: 0xe2a83b, roughness: 0.42, metalness: 0.08 });

  const cowHideMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: cowCoatTex[0], bumpMap: hideBumpTex, bumpScale: 0.008, roughness: 0.84, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: cowCoatTex[1], bumpMap: hideBumpTex, bumpScale: 0.008, roughness: 0.84, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: cowCoatTex[2], bumpMap: hideBumpTex, bumpScale: 0.008, roughness: 0.84, metalness: 0.02 }),
  ];
  const cowHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xede7dc, bumpMap: hideBumpTex, bumpScale: 0.007, roughness: 0.84, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x995838, bumpMap: hideBumpTex, bumpScale: 0.007, roughness: 0.84, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x4b3527, bumpMap: hideBumpTex, bumpScale: 0.007, roughness: 0.84, metalness: 0.02 }),
  ];
  const cowSwitchMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x302620, roughness: 0.86, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x7a4228, roughness: 0.86, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x35251c, roughness: 0.86, metalness: 0.02 }),
  ];
  const cowUdderMat = new THREE.MeshStandardMaterial({ color: 0xe4b2b2, roughness: 0.74, metalness: 0.0 });

  const sheepWoolMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xf6f3ea, bumpMap: woolBumpTex, bumpScale: 0.022, roughness: 0.96, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0xe6dfd1, bumpMap: woolBumpTex, bumpScale: 0.022, roughness: 0.96, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x7d7872, bumpMap: woolBumpTex, bumpScale: 0.022, roughness: 0.96, metalness: 0.0 }),
  ];
  const sheepFaceMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x3f3a34, roughness: 0.82, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x624e3f, roughness: 0.82, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x2c2926, roughness: 0.82, metalness: 0.02 }),
  ];

  const chickenFeatherMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xe8ded1, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.86, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0xb86c3e, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.85, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x45413e, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.85, metalness: 0.02 }),
  ];
  const chickenCombMat = new THREE.MeshStandardMaterial({ color: 0xc93832, roughness: 0.54, metalness: 0.03 });

  const deerGeos = buildDeerGeometries();
  const rabbitGeos = buildRabbitGeometries();
  const wolfGeos = buildWolfGeometries();
  const bearGeos = buildBearGeometries();
  const birdGeos = buildBirdGeometries();
  const cowGeos = buildCowGeometries();
  const sheepGeos = buildSheepGeometries();
  const chickenGeos = buildChickenGeometries();

  const lodGeos: Record<AnimalSpecies, THREE.BufferGeometry> = {
    deer: buildAnimalLodGeometry('deer'),
    rabbit: buildAnimalLodGeometry('rabbit'),
    wolf: buildAnimalLodGeometry('wolf'),
    bear: buildAnimalLodGeometry('bear'),
    bird: buildAnimalLodGeometry('bird'),
    cow: buildAnimalLodGeometry('cow'),
    sheep: buildAnimalLodGeometry('sheep'),
    chicken: buildAnimalLodGeometry('chicken'),
  };

  const lodMats: Record<AnimalSpecies, THREE.MeshLambertMaterial> = {
    deer: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    rabbit: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    wolf: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    bear: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    bird: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    cow: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    sheep: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    chicken: new THREE.MeshLambertMaterial({ color: 0xffffff }),
  };

  const disposeGeoBag = (bag: Record<string, THREE.BufferGeometry>) => {
    for (const g of Object.values(bag)) g.dispose();
  };

  return {
    shadowGeo,
    shadowMat,
    furBumpTex,
    woolBumpTex,
    featherBumpTex,
    hideBumpTex,
    cowCoatTex,
    deerCoatMats,
    deerBellyMat,
    deerAntlerMat,
    hoofDarkMat,
    rabbitCoatMats,
    rabbitEarMats,
    rabbitTailMat,
    wolfCoatMats,
    wolfRuffMat,
    wolfEyeMat,
    bearCoatMats,
    bearSnoutMat,
    birdSongMats,
    birdWingMats,
    birdBeakMat,
    cowHideMats,
    cowHeadMats,
    cowSwitchMats,
    cowUdderMat,
    sheepWoolMats,
    sheepFaceMats,
    chickenFeatherMats,
    chickenCombMat,
    deerGeos,
    rabbitGeos,
    wolfGeos,
    bearGeos,
    birdGeos,
    cowGeos,
    sheepGeos,
    chickenGeos,
    lodGeos,
    lodMats,
    dispose: () => {
      shadowGeo.dispose();
      shadowMat.dispose();
      furBumpTex.dispose();
      woolBumpTex.dispose();
      featherBumpTex.dispose();
      hideBumpTex.dispose();
      cowCoatTex.forEach((t) => t.dispose());

      deerCoatMats.forEach((m) => m.dispose());
      deerBellyMat.dispose();
      deerAntlerMat.dispose();
      hoofDarkMat.dispose();

      rabbitCoatMats.forEach((m) => m.dispose());
      rabbitEarMats.forEach((m) => m.dispose());
      rabbitTailMat.dispose();

      wolfCoatMats.forEach((m) => m.dispose());
      wolfRuffMat.dispose();
      wolfEyeMat.dispose();

      bearCoatMats.forEach((m) => m.dispose());
      bearSnoutMat.dispose();

      birdSongMats.forEach((m) => m.dispose());
      birdWingMats.forEach((m) => m.dispose());
      birdBeakMat.dispose();

      cowHideMats.forEach((m) => m.dispose());
      cowHeadMats.forEach((m) => m.dispose());
      cowSwitchMats.forEach((m) => m.dispose());
      cowUdderMat.dispose();

      sheepWoolMats.forEach((m) => m.dispose());
      sheepFaceMats.forEach((m) => m.dispose());

      chickenFeatherMats.forEach((m) => m.dispose());
      chickenCombMat.dispose();

      disposeGeoBag(deerGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(rabbitGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(wolfGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(bearGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(birdGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(cowGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(sheepGeos as unknown as Record<string, THREE.BufferGeometry>);
      disposeGeoBag(chickenGeos as unknown as Record<string, THREE.BufferGeometry>);

      Object.values(lodGeos).forEach((g) => g.dispose());
      Object.values(lodMats).forEach((m) => m.dispose());
    },
  };
}

/**
 * Articulated composite 3D rig for all wildlife and livestock species.
 */
export class AnimalRig {
  public readonly species: AnimalSpecies;
  public readonly root = new THREE.Group();

  private readonly assets: WildlifeSharedAssets;
  private readonly bodyPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly tailPivot = new THREE.Group();
  private readonly legFL = new THREE.Group();
  private readonly legFR = new THREE.Group();
  private readonly legBL = new THREE.Group();
  private readonly legBR = new THREE.Group();
  private readonly wingL = new THREE.Group();
  private readonly wingR = new THREE.Group();
  private readonly antlersGroup = new THREE.Group();
  private readonly shadowMesh: THREE.Mesh;

  private readonly primaryCoatMeshes: THREE.Mesh[] = [];
  private readonly accentCoatMeshes: THREE.Mesh[] = [];
  private readonly secondaryAccentMeshes: THREE.Mesh[] = [];
  private readonly shadowCasters: THREE.Mesh[] = [];

  private phase = 0;
  private baseBodyY = 0;
  private baseHeadRotX = 0;
  private lastCastShadow: boolean;
  private currentVariant = 0;

  constructor(
    species: AnimalSpecies,
    assets: WildlifeSharedAssets,
    isSoftwareGl: boolean,
  ) {
    this.species = species;
    this.assets = assets;
    this.lastCastShadow = !isSoftwareGl;
    this.root.add(this.bodyPivot);

    this.shadowMesh = new THREE.Mesh(assets.shadowGeo, assets.shadowMat);
    this.shadowMesh.position.y = 0.03;
    this.root.add(this.shadowMesh);

    if (species === 'deer') {
      this.buildDeer(assets, isSoftwareGl);
    } else if (species === 'rabbit') {
      this.buildRabbit(assets, isSoftwareGl);
    } else if (species === 'wolf') {
      this.buildWolf(assets, isSoftwareGl);
    } else if (species === 'bear') {
      this.buildBear(assets, isSoftwareGl);
    } else if (species === 'cow') {
      this.buildCow(assets, isSoftwareGl);
    } else if (species === 'sheep') {
      this.buildSheep(assets, isSoftwareGl);
    } else if (species === 'chicken') {
      this.buildChicken(assets, isSoftwareGl);
    } else {
      this.buildBird(assets, isSoftwareGl);
    }

    if (!isSoftwareGl) {
      this.bodyPivot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).castShadow) {
          this.shadowCasters.push(obj as THREE.Mesh);
        }
      });
    }
  }

  public setShadowCasting(enabled: boolean): void {
    if (this.lastCastShadow === enabled) return;
    this.lastCastShadow = enabled;
    for (let i = 0; i < this.shadowCasters.length; i++) {
      this.shadowCasters[i].castShadow = enabled;
    }
  }

  public setVariant(variant: number): void {
    const v = ((variant % 3) + 3) % 3;
    this.currentVariant = v;

    if (this.species === 'deer') {
      this.antlersGroup.visible = variant % 2 === 0;
      const mat = this.assets.deerCoatMats[v];
      for (const m of this.primaryCoatMeshes) m.material = mat;
      return;
    }

    if (this.species === 'rabbit') {
      const coat = this.assets.rabbitCoatMats[v];
      const ear = this.assets.rabbitEarMats[v];
      for (const m of this.primaryCoatMeshes) m.material = coat;
      for (const m of this.accentCoatMeshes) m.material = ear;
      return;
    }

    if (this.species === 'wolf') {
      const coat = this.assets.wolfCoatMats[v];
      for (const m of this.primaryCoatMeshes) m.material = coat;
      return;
    }

    if (this.species === 'bear') {
      const coat = this.assets.bearCoatMats[v];
      for (const m of this.primaryCoatMeshes) m.material = coat;
      return;
    }

    if (this.species === 'bird') {
      const bodyMat = this.assets.birdSongMats[v];
      const wingMat = this.assets.birdWingMats[v];
      for (const m of this.primaryCoatMeshes) m.material = bodyMat;
      for (const m of this.accentCoatMeshes) m.material = wingMat;
      return;
    }

    if (this.species === 'cow') {
      const hideMat = this.assets.cowHideMats[v];
      const headMat = this.assets.cowHeadMats[v];
      const swMat = this.assets.cowSwitchMats[v];
      for (const m of this.primaryCoatMeshes) m.material = hideMat;
      for (const m of this.accentCoatMeshes) m.material = headMat;
      for (const m of this.secondaryAccentMeshes) m.material = swMat;
      return;
    }

    if (this.species === 'sheep') {
      const wool = this.assets.sheepWoolMats[v];
      const face = this.assets.sheepFaceMats[v];
      for (const m of this.primaryCoatMeshes) m.material = wool;
      for (const m of this.accentCoatMeshes) m.material = face;
      return;
    }

    if (this.species === 'chicken') {
      const feather = this.assets.chickenFeatherMats[v];
      for (const m of this.primaryCoatMeshes) m.material = feather;
    }
  }

  private buildDeer(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(1.3);
    this.baseBodyY = 0;

    const coatMat = assets.deerCoatMats[0];
    const torso = new THREE.Mesh(assets.deerGeos.torso, coatMat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const belly = new THREE.Mesh(assets.deerGeos.bellyPatch, assets.deerBellyMat);
    belly.receiveShadow = true;

    this.tailPivot.position.set(0, 0.96, -0.52);
    const tail = new THREE.Mesh(assets.deerGeos.tail, assets.deerBellyMat);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.95, 0.38);
    this.baseHeadRotX = 0;

    const neckAndHead = new THREE.Mesh(assets.deerGeos.neckAndHead, coatMat);
    neckAndHead.castShadow = cast;
    neckAndHead.receiveShadow = true;
    this.primaryCoatMeshes.push(neckAndHead);

    const nose = new THREE.Mesh(assets.deerGeos.nose, assets.hoofDarkMat);
    const eyes = new THREE.Mesh(assets.deerGeos.eyes, assets.hoofDarkMat);

    const antlersMesh = new THREE.Mesh(assets.deerGeos.antlers, assets.deerAntlerMat);
    antlersMesh.castShadow = cast;
    this.antlersGroup.add(antlersMesh);

    this.headPivot.add(neckAndHead, nose, eyes, this.antlersGroup);

    const legs: Array<[THREE.Group, number, number, boolean]> = [
      [this.legFL, -0.135, 0.3, true],
      [this.legFR, 0.135, 0.3, true],
      [this.legBL, -0.145, -0.34, false],
      [this.legBR, 0.145, -0.34, false],
    ];
    for (const [grp, lx, lz, isFront] of legs) {
      grp.position.set(lx, 0.78, lz);
      const legMesh = new THREE.Mesh(
        isFront ? assets.deerGeos.frontLeg : assets.deerGeos.hindLeg,
        coatMat,
      );
      legMesh.castShadow = cast;
      this.primaryCoatMeshes.push(legMesh);
      const hoof = new THREE.Mesh(assets.deerGeos.hoof, assets.hoofDarkMat);
      grp.add(legMesh, hoof);
      this.bodyPivot.add(grp);
    }

    this.bodyPivot.add(torso, belly, this.tailPivot, this.headPivot);
  }

  private buildRabbit(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(0.5);
    this.baseBodyY = 0;

    const coatMat = assets.rabbitCoatMats[0];
    const earMat = assets.rabbitEarMats[0];

    const torso = new THREE.Mesh(assets.rabbitGeos.torso, coatMat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const belly = new THREE.Mesh(assets.rabbitGeos.belly, assets.rabbitTailMat);

    this.tailPivot.position.set(0, 0.18, -0.2);
    const tail = new THREE.Mesh(assets.rabbitGeos.tail, assets.rabbitTailMat);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.25, 0.16);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.rabbitGeos.head, coatMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);

    const ears = new THREE.Mesh(assets.rabbitGeos.ears, earMat);
    ears.castShadow = cast;
    this.accentCoatMeshes.push(ears);

    const noseAndEyes = new THREE.Mesh(assets.rabbitGeos.noseAndEyes, assets.hoofDarkMat);
    this.headPivot.add(head, ears, noseAndEyes);

    this.legFL.position.set(-0.072, 0.14, 0.115);
    const fL = new THREE.Mesh(assets.rabbitGeos.foreLeg, coatMat);
    this.primaryCoatMeshes.push(fL);
    this.legFL.add(fL);

    this.legFR.position.set(0.072, 0.14, 0.115);
    const fR = new THREE.Mesh(assets.rabbitGeos.foreLeg, coatMat);
    this.primaryCoatMeshes.push(fR);
    this.legFR.add(fR);

    this.legBL.position.set(-0.105, 0.15, -0.1);
    const bL = new THREE.Mesh(assets.rabbitGeos.hindLeg, earMat);
    this.accentCoatMeshes.push(bL);
    this.legBL.add(bL);

    this.legBR.position.set(0.105, 0.15, -0.1);
    const bR = new THREE.Mesh(assets.rabbitGeos.hindLeg, earMat);
    this.accentCoatMeshes.push(bR);
    this.legBR.add(bR);

    this.bodyPivot.add(
      torso,
      belly,
      this.tailPivot,
      this.headPivot,
      this.legFL,
      this.legFR,
      this.legBL,
      this.legBR,
    );
  }

  private buildWolf(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(1.05);
    this.baseBodyY = 0;

    const coatMat = assets.wolfCoatMats[0];
    const torso = new THREE.Mesh(assets.wolfGeos.torso, coatMat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const ruff = new THREE.Mesh(assets.wolfGeos.ruff, assets.wolfRuffMat);
    ruff.castShadow = cast;

    this.tailPivot.position.set(0, 0.6, -0.45);
    const tail = new THREE.Mesh(assets.wolfGeos.tail, coatMat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.66, 0.35);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.wolfGeos.head, coatMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);

    const snout = new THREE.Mesh(assets.wolfGeos.snout, assets.wolfRuffMat);
    const nose = new THREE.Mesh(assets.wolfGeos.nose, assets.hoofDarkMat);
    const eyes = new THREE.Mesh(assets.wolfGeos.eyes, assets.wolfEyeMat);
    this.headPivot.add(head, snout, nose, eyes);

    const legs: Array<[THREE.Group, number, number, boolean]> = [
      [this.legFL, -0.115, 0.25, true],
      [this.legFR, 0.115, 0.25, true],
      [this.legBL, -0.12, -0.28, false],
      [this.legBR, 0.12, -0.28, false],
    ];
    for (const [grp, lx, lz, isFront] of legs) {
      grp.position.set(lx, 0.48, lz);
      const legMesh = new THREE.Mesh(
        isFront ? assets.wolfGeos.frontLeg : assets.wolfGeos.hindLeg,
        coatMat,
      );
      legMesh.castShadow = cast;
      this.primaryCoatMeshes.push(legMesh);
      const paw = new THREE.Mesh(assets.wolfGeos.paw, assets.wolfRuffMat);
      grp.add(legMesh, paw);
      this.bodyPivot.add(grp);
    }

    this.bodyPivot.add(torso, ruff, this.tailPivot, this.headPivot);
  }

  private buildBear(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(1.85);
    this.baseBodyY = 0;

    const coatMat = assets.bearCoatMats[0];
    const torso = new THREE.Mesh(assets.bearGeos.torso, coatMat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.82, -0.68);
    const tail = new THREE.Mesh(assets.bearGeos.tail, coatMat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.86, 0.54);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.bearGeos.head, coatMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);

    const snout = new THREE.Mesh(assets.bearGeos.snout, assets.bearSnoutMat);
    const noseAndEyes = new THREE.Mesh(assets.bearGeos.noseAndEyes, assets.hoofDarkMat);
    this.headPivot.add(head, snout, noseAndEyes);

    const legs: Array<[THREE.Group, number, number, boolean]> = [
      [this.legFL, -0.23, 0.34, true],
      [this.legFR, 0.23, 0.34, true],
      [this.legBL, -0.23, -0.38, false],
      [this.legBR, 0.23, -0.38, false],
    ];
    for (const [grp, lx, lz, isFront] of legs) {
      grp.position.set(lx, 0.56, lz);
      const legMesh = new THREE.Mesh(
        isFront ? assets.bearGeos.frontLeg : assets.bearGeos.hindLeg,
        coatMat,
      );
      legMesh.castShadow = cast;
      this.primaryCoatMeshes.push(legMesh);
      const claws = new THREE.Mesh(assets.bearGeos.claws, assets.deerAntlerMat);
      grp.add(legMesh, claws);
      this.bodyPivot.add(grp);
    }

    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildCow(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(1.7);
    this.baseBodyY = 0;

    const hideMat = assets.cowHideMats[0];
    const headMat = assets.cowHeadMats[0];
    const switchMat = assets.cowSwitchMats[0];

    const torso = new THREE.Mesh(assets.cowGeos.torso, hideMat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const udder = new THREE.Mesh(assets.cowGeos.udder, assets.cowUdderMat);

    this.tailPivot.position.set(0, 1.04, -0.66);
    const tail = new THREE.Mesh(assets.cowGeos.tail, headMat);
    this.accentCoatMeshes.push(tail);
    const tailSwitch = new THREE.Mesh(assets.cowGeos.tailSwitch, switchMat);
    this.secondaryAccentMeshes.push(tailSwitch);
    this.tailPivot.add(tail, tailSwitch);

    this.headPivot.position.set(0, 1.02, 0.58);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.cowGeos.head, headMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);

    const muzzle = new THREE.Mesh(assets.cowGeos.muzzle, assets.cowUdderMat);
    const horns = new THREE.Mesh(assets.cowGeos.horns, assets.deerAntlerMat);
    const eyes = new THREE.Mesh(assets.cowGeos.eyes, assets.hoofDarkMat);
    this.headPivot.add(head, muzzle, horns, eyes);

    const legs: Array<[THREE.Group, number, number, boolean]> = [
      [this.legFL, -0.19, 0.44, true],
      [this.legFR, 0.19, 0.44, true],
      [this.legBL, -0.19, -0.44, false],
      [this.legBR, 0.19, -0.44, false],
    ];
    for (const [grp, lx, lz, isFront] of legs) {
      grp.position.set(lx, 0.64, lz);
      const legMesh = new THREE.Mesh(
        isFront ? assets.cowGeos.frontLeg : assets.cowGeos.hindLeg,
        headMat,
      );
      legMesh.castShadow = cast;
      this.accentCoatMeshes.push(legMesh);
      const hoof = new THREE.Mesh(assets.cowGeos.hoof, assets.hoofDarkMat);
      grp.add(legMesh, hoof);
      this.bodyPivot.add(grp);
    }

    this.bodyPivot.add(torso, udder, this.tailPivot, this.headPivot);
  }

  private buildSheep(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(1.05);
    this.baseBodyY = 0;

    const woolMat = assets.sheepWoolMats[0];
    const faceMat = assets.sheepFaceMats[0];

    const fleece = new THREE.Mesh(assets.sheepGeos.fleece, woolMat);
    fleece.castShadow = cast;
    fleece.receiveShadow = true;
    this.primaryCoatMeshes.push(fleece);

    this.tailPivot.position.set(0, 0.6, -0.5);
    const tail = new THREE.Mesh(assets.sheepGeos.tail, woolMat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.73, 0.47);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.sheepGeos.head, faceMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);

    const woolCap = new THREE.Mesh(assets.sheepGeos.woolCap, woolMat);
    this.primaryCoatMeshes.push(woolCap);

    const eyes = new THREE.Mesh(assets.sheepGeos.eyes, assets.hoofDarkMat);
    this.headPivot.add(head, woolCap, eyes);

    const legs: Array<[THREE.Group, number, number]> = [
      [this.legFL, -0.14, 0.27],
      [this.legFR, 0.14, 0.27],
      [this.legBL, -0.14, -0.27],
      [this.legBR, 0.14, -0.27],
    ];
    for (const [grp, lx, lz] of legs) {
      grp.position.set(lx, 0.42, lz);
      const legMesh = new THREE.Mesh(assets.sheepGeos.leg, faceMat);
      legMesh.castShadow = cast;
      this.accentCoatMeshes.push(legMesh);
      const hoof = new THREE.Mesh(assets.sheepGeos.hoof, assets.hoofDarkMat);
      grp.add(legMesh, hoof);
      this.bodyPivot.add(grp);
    }

    this.bodyPivot.add(fleece, this.tailPivot, this.headPivot);
  }

  private buildChicken(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(0.45);
    this.baseBodyY = 0;

    const featherMat = assets.chickenFeatherMats[0];
    const body = new THREE.Mesh(assets.chickenGeos.body, featherMat);
    body.castShadow = cast;
    body.receiveShadow = true;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.34, 0.15);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.chickenGeos.head, featherMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);

    const comb = new THREE.Mesh(assets.chickenGeos.combAndWattles, assets.chickenCombMat);
    const beak = new THREE.Mesh(assets.chickenGeos.beak, assets.birdBeakMat);
    const eyes = new THREE.Mesh(assets.chickenGeos.eyes, assets.hoofDarkMat);
    this.headPivot.add(head, comb, beak, eyes);

    this.tailPivot.position.set(0, 0.31, -0.18);
    const tail = new THREE.Mesh(assets.chickenGeos.tail, featherMat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.wingL.position.set(-0.135, 0.26, -0.01);
    const wl = new THREE.Mesh(assets.chickenGeos.wingL, featherMat);
    this.primaryCoatMeshes.push(wl);
    this.wingL.add(wl);

    this.wingR.position.set(0.135, 0.26, -0.01);
    const wr = new THREE.Mesh(assets.chickenGeos.wingR, featherMat);
    this.primaryCoatMeshes.push(wr);
    this.wingR.add(wr);

    this.legFL.position.set(-0.055, 0.14, 0.01);
    const thighL = new THREE.Mesh(assets.chickenGeos.thigh, featherMat);
    this.primaryCoatMeshes.push(thighL);
    this.legFL.add(thighL, new THREE.Mesh(assets.chickenGeos.leg, assets.birdBeakMat));

    this.legFR.position.set(0.055, 0.14, 0.01);
    const thighR = new THREE.Mesh(assets.chickenGeos.thigh, featherMat);
    this.primaryCoatMeshes.push(thighR);
    this.legFR.add(thighR, new THREE.Mesh(assets.chickenGeos.leg, assets.birdBeakMat));

    this.bodyPivot.add(
      body,
      this.headPivot,
      this.tailPivot,
      this.wingL,
      this.wingR,
      this.legFL,
      this.legFR,
    );
  }

  private buildBird(assets: WildlifeSharedAssets, isSoftwareGl: boolean): void {
    const cast = !isSoftwareGl;
    this.shadowMesh.scale.setScalar(0.38);
    this.baseBodyY = 0;

    const bodyMat = assets.birdSongMats[0];
    const wingMat = assets.birdWingMats[0];

    const body = new THREE.Mesh(assets.birdGeos.body, bodyMat);
    body.castShadow = cast;
    body.receiveShadow = true;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.23, 0.11);
    this.baseHeadRotX = 0;

    const head = new THREE.Mesh(assets.birdGeos.head, bodyMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);

    const beak = new THREE.Mesh(assets.birdGeos.beak, assets.birdBeakMat);
    const eyes = new THREE.Mesh(assets.birdGeos.eyes, assets.hoofDarkMat);
    this.headPivot.add(head, beak, eyes);

    this.tailPivot.position.set(0, 0.165, -0.145);
    const tail = new THREE.Mesh(assets.birdGeos.tail, wingMat);
    this.accentCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.wingL.position.set(-0.082, 0.19, 0.02);
    const wlMesh = new THREE.Mesh(assets.birdGeos.wingL, wingMat);
    wlMesh.castShadow = cast;
    this.accentCoatMeshes.push(wlMesh);
    this.wingL.add(wlMesh);

    this.wingR.position.set(0.082, 0.19, 0.02);
    const wrMesh = new THREE.Mesh(assets.birdGeos.wingR, wingMat);
    wrMesh.castShadow = cast;
    this.accentCoatMeshes.push(wrMesh);
    this.wingR.add(wrMesh);

    this.legFL.position.set(-0.036, 0.1, 0);
    this.legFL.add(new THREE.Mesh(assets.birdGeos.leg, assets.birdBeakMat));

    this.legFR.position.set(0.036, 0.1, 0);
    this.legFR.add(new THREE.Mesh(assets.birdGeos.leg, assets.birdBeakMat));

    this.bodyPivot.add(
      body,
      this.headPivot,
      this.tailPivot,
      this.wingL,
      this.wingR,
      this.legFL,
      this.legFR,
    );
  }

  public updateAnimation(
    dt: number,
    elapsed: number,
    behaviorState: AnimalBehaviorState,
    speed: number,
    airborne: boolean,
    altitude: number,
    seedPhase: number,
  ): void {
    // Death collapse animation (topple sideways & stop all motion)
    if (behaviorState === 'dead') {
      const collapseY =
        this.species === 'cow' || this.species === 'deer' || this.species === 'bear'
          ? 0.34
          : this.species === 'wolf' || this.species === 'sheep'
            ? 0.24
            : 0.1;
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(
        this.bodyPivot.rotation.z,
        Math.PI * 0.48,
        10,
        dt,
      );
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.08, 10, dt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(
        this.bodyPivot.position.y,
        collapseY,
        10,
        dt,
      );
      this.shadowMesh.visible = false;
      return;
    }

    this.shadowMesh.visible = true;
    const t = elapsed + seedPhase;
    const isMoving =
      behaviorState === 'wander' ||
      behaviorState === 'flee' ||
      behaviorState === 'chase';

    if (this.species === 'bird') {
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 10, dt);
      const targetBodyY = airborne ? altitude : 0;
      this.bodyPivot.position.y = THREE.MathUtils.damp(
        this.bodyPivot.position.y,
        targetBodyY,
        10,
        dt,
      );
      this.shadowMesh.scale.setScalar(airborne ? Math.max(0.18, 0.4 - altitude * 0.018) : 0.38);

      if (airborne) {
        const flapFreq = behaviorState === 'flee' ? 20 : 14;
        const flap = Math.sin(t * flapFreq) * 0.72;
        this.wingL.rotation.y = THREE.MathUtils.damp(this.wingL.rotation.y, 0, 14, dt);
        this.wingR.rotation.y = THREE.MathUtils.damp(this.wingR.rotation.y, 0, 14, dt);
        this.wingL.rotation.z = flap;
        this.wingR.rotation.z = -flap;
        this.wingL.rotation.x = 0;
        this.wingR.rotation.x = 0;
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -0.08, 8, dt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, 0, 8, dt);
        this.tailPivot.rotation.x = Math.sin(t * 4) * 0.08;
      } else {
        this.wingL.rotation.y = THREE.MathUtils.damp(this.wingL.rotation.y, -1.28, 12, dt);
        this.wingR.rotation.y = THREE.MathUtils.damp(this.wingR.rotation.y, 1.28, 12, dt);
        this.wingL.rotation.z = THREE.MathUtils.damp(this.wingL.rotation.z, 0.18, 12, dt);
        this.wingR.rotation.z = THREE.MathUtils.damp(this.wingR.rotation.z, -0.18, 12, dt);
        if (behaviorState === 'eat') {
          const peck = Math.max(0, Math.sin(t * 6.5)) * 0.65;
          this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, peck, 14, dt);
          this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.25, 10, dt);
        } else if (behaviorState === 'sleep') {
          this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.05, 8, dt);
          this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, 0.35, 8, dt);
          this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, 0.5, 8, dt);
        } else {
          this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0, 10, dt);
          this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, 0, 10, dt);
          this.headPivot.rotation.y = THREE.MathUtils.damp(
            this.headPivot.rotation.y,
            Math.sin(t * 2.3) * 0.32,
            8,
            dt,
          );
        }
      }
      return;
    }

    if (this.species === 'chicken') {
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 10, dt);
      if (behaviorState === 'sleep') {
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.08, 8, dt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, 0.35, 8, dt);
        return;
      }
      if (behaviorState === 'eat') {
        const peck = Math.max(0, Math.sin(t * 7.5)) * 0.72;
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0, 10, dt);
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.32, 10, dt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, peck, 14, dt);
        return;
      }
      if (isMoving && speed > 0.2) {
        this.phase += dt * (behaviorState === 'flee' ? 16 : 9);
        const swing = Math.sin(this.phase) * 0.6;
        this.legFL.rotation.x = swing;
        this.legFR.rotation.x = -swing;
        this.bodyPivot.position.y = Math.abs(Math.cos(this.phase)) * 0.03;
        this.headPivot.rotation.z = Math.sin(this.phase) * 0.08;
        this.wingL.rotation.z = behaviorState === 'flee' ? Math.sin(t * 18) * 0.45 : 0;
        this.wingR.rotation.z = -this.wingL.rotation.z;
        return;
      }
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0, 10, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0, 10, dt);
      this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, 0, 10, dt);
      this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0, 10, dt);
      this.wingL.rotation.z = THREE.MathUtils.damp(this.wingL.rotation.z, 0, 10, dt);
      this.wingR.rotation.z = THREE.MathUtils.damp(this.wingR.rotation.z, 0, 10, dt);
      this.headPivot.rotation.y = THREE.MathUtils.damp(
        this.headPivot.rotation.y,
        Math.sin(t * 2.1) * 0.35,
        8,
        dt,
      );
      return;
    }

    // Quadrupeds (Deer, Rabbit, Wolf, Bear, Cow, Sheep)
    if (behaviorState === 'sleep') {
      const dropY =
        this.species === 'bear' || this.species === 'cow'
          ? -0.34
          : this.species === 'deer'
            ? -0.45
            : this.species === 'wolf' || this.species === 'sheep'
              ? -0.21
              : -0.08;
      const breath = Math.sin(t * 1.4) * 0.015;
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, dropY + breath, 6, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.06, 6, dt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 6, dt);
      this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, 0.48, 6, dt);
      this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, 0.45, 6, dt);
      this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, -1.05, 6, dt);
      this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, -1.05, 6, dt);
      this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, 1.0, 6, dt);
      this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, 1.0, 6, dt);
      return;
    }

    if (behaviorState === 'eat') {
      const dip =
        this.species === 'deer'
          ? 1.55
          : this.species === 'cow'
            ? 1.05
            : this.species === 'sheep'
              ? 0.9
              : this.species === 'bear'
                ? 0.78
                : this.species === 'wolf'
                  ? 0.72
                  : 0.35;
      const nibble = Math.sin(t * 6.0) * 0.14;
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, this.baseBodyY, 10, dt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.14, 8, dt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 8, dt);
      this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, dip + nibble, 12, dt);
      this.headPivot.rotation.y = THREE.MathUtils.damp(
        this.headPivot.rotation.y,
        Math.sin(t * 1.7) * 0.2,
        6,
        dt,
      );
      this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, -0.14, 8, dt);
      this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0.14, 8, dt);
      this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, 0, 8, dt);
      this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, 0, 8, dt);
      this.tailPivot.rotation.y = Math.sin(t * 3.5) * 0.18;
      return;
    }

    if (isMoving && speed > 0.25) {
      const gallop = behaviorState === 'flee' || behaviorState === 'chase';
      const freq = this.species === 'rabbit' ? 12 : gallop ? 12.5 : 6.4;
      this.phase += dt * freq;

      if (this.species === 'rabbit') {
        const hop = Math.abs(Math.sin(this.phase));
        const hopHeight = gallop ? 0.34 : 0.16;
        const pitch = Math.cos(this.phase) * (gallop ? 0.38 : 0.22);
        this.bodyPivot.position.y = hop * hopHeight;
        this.bodyPivot.rotation.x = pitch;
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 10, dt);
        this.legFL.rotation.x = Math.sin(this.phase) * 0.7;
        this.legFR.rotation.x = Math.sin(this.phase) * 0.7;
        this.legBL.rotation.x = -Math.sin(this.phase) * 0.85;
        this.legBR.rotation.x = -Math.sin(this.phase) * 0.85;
      } else {
        const amp = gallop ? 0.68 : 0.42;
        const swingA = Math.sin(this.phase) * amp;
        const swingB = gallop ? Math.sin(this.phase + 0.45) * amp : -swingA;
        this.legFL.rotation.x = swingA;
        this.legFR.rotation.x = gallop ? swingA * 0.9 : -swingA;
        this.legBL.rotation.x = gallop ? -swingB : -swingA;
        this.legBR.rotation.x = gallop ? -swingB * 0.9 : swingA;

        const bounceAmp = gallop ? 0.08 : 0.028;
        this.bodyPivot.position.y = Math.abs(Math.cos(this.phase)) * bounceAmp;
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(
          this.bodyPivot.rotation.x,
          gallop ? 0.06 : 0,
          10,
          dt,
        );
        this.bodyPivot.rotation.z =
          this.species === 'bear' || this.species === 'cow'
            ? Math.sin(this.phase) * 0.04
            : 0;
      }

      const headTargetX = behaviorState === 'chase' ? 0.22 : this.baseHeadRotX;
      this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, headTargetX, 10, dt);
      this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, 0, 10, dt);
      this.tailPivot.rotation.y = Math.sin(t * 7) * 0.22;
      return;
    }

    // Idle alert breathing & scan
    const breath = Math.sin(t * 2.1) * 0.015;
    this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, breath, 10, dt);
    this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0, 10, dt);
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 10, dt);
    this.headPivot.rotation.x = THREE.MathUtils.damp(
      this.headPivot.rotation.x,
      this.species === 'rabbit' ? -0.14 : 0,
      8,
      dt,
    );
    this.headPivot.rotation.y = THREE.MathUtils.damp(
      this.headPivot.rotation.y,
      Math.sin(t * 0.95) * 0.28,
      6,
      dt,
    );
    this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, 0, 10, dt);
    this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0, 10, dt);
    this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, 0, 10, dt);
    this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, 0, 10, dt);
    this.tailPivot.rotation.y = Math.sin(t * 2.4) * 0.12;
  }

  public dispose(): void {
    this.root.removeFromParent();
  }
}

export class AnimalRigPool {
  private readonly pools: Record<AnimalSpecies, AnimalRig[]> = {
    deer: [],
    rabbit: [],
    wolf: [],
    bear: [],
    bird: [],
    cow: [],
    sheep: [],
    chicken: [],
  };
  private readonly container: THREE.Group;
  private readonly assets: WildlifeSharedAssets;
  private readonly isSoftwareGl: boolean;

  constructor(
    container: THREE.Group,
    assets: WildlifeSharedAssets,
    isSoftwareGl: boolean,
  ) {
    this.container = container;
    this.assets = assets;
    this.isSoftwareGl = isSoftwareGl;
  }

  public claim(species: AnimalSpecies, variant: number): AnimalRig {
    const bucket = this.pools[species];
    let rig = bucket.pop();
    if (!rig) {
      rig = new AnimalRig(species, this.assets, this.isSoftwareGl);
      this.container.add(rig.root);
    }
    rig.setVariant(variant);
    rig.root.visible = true;
    return rig;
  }

  public release(rig: AnimalRig): void {
    rig.root.visible = false;
    this.pools[rig.species].push(rig);
  }

  public dispose(): void {
    (Object.keys(this.pools) as AnimalSpecies[]).forEach((sp) => {
      for (const rig of this.pools[sp]) {
        rig.dispose();
      }
      this.pools[sp].length = 0;
    });
  }
}
