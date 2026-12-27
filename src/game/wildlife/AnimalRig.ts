import * as THREE from 'three';
import { applySubsurfaceScattering } from '../world/SubsurfaceScattering';
import {
  buildAnimalLodGeometry,
  buildBearGeometries,
  buildBirdGeometries,
  buildChickenGeometries,
  buildCowGeometries,
  buildDeerGeometries,
  buildDogGeometries,
  buildGoatGeometries,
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
  type DogGeometries,
  type GoatGeometries,
  type RabbitGeometries,
  type SheepGeometries,
  type WolfGeometries,
} from './AnimalGeometrySculptor';
import {
  buildBoarGeometries,
  buildCamelGeometries,
  buildCrocodileGeometries,
  buildDuckGeometries,
  buildEagleGeometries,
  buildExpandedAnimalLodGeometry,
  buildFishGeometries,
  buildFoxGeometries,
  buildFrogGeometries,
  buildLizardGeometries,
  buildPolarBearGeometries,
  buildReindeerGeometries,
  buildScorpionGeometries,
  buildSnakeGeometries,
  buildSquirrelGeometries,
  buildTurtleGeometries,
  createFishScalePatternTexture,
  createReptileScaleBumpTexture,
  createSnakePatternTexture,
  createTurtleShellPatternTexture,
  type BoarGeometries,
  type CamelGeometries,
  type CrocodileGeometries,
  type DuckGeometries,
  type EagleGeometries,
  type FishGeometries,
  type FoxGeometries,
  type FrogGeometries,
  type LizardGeometries,
  type PolarBearGeometries,
  type ReindeerGeometries,
  type ScorpionGeometries,
  type SnakeGeometries,
  type SquirrelGeometries,
  type TurtleGeometries,
} from './ExpandedAnimalSculptor';
import {
  buildCervidHornedGeometries,
  buildDraftBovineGeometries,
  buildDromedaryGeometries,
  buildElephantGeometries,
  buildEquineGeometries,
  buildGiraffeGeometries,
  buildHippoGeometries,
  buildKangarooGeometries,
  buildPigGeometries,
  buildRhinoGeometries,
  buildTransportAnimalLodGeometry,
  buildTransportGearGeometries,
  buildWaterfowlGeometries,
  createGiraffePatternTexture,
  createHorseCoatTexture,
  createZebraStripeTexture,
  type CervidHornedGeometries,
  type DraftBovineGeometries,
  type DromedaryGeometries,
  type ElephantGeometries,
  type EquineGeometries,
  type GiraffeGeometries,
  type HippoGeometries,
  type KangarooGeometries,
  type PigGeometries,
  type RhinoGeometries,
  type TransportGearGeometries,
  type WaterfowlGeometries,
} from './TransportAnimalSculptor';
import {
  getAnimalCollisionProfile,
  getAnimalDefinition,
  getAnimalLocomotionProfile,
  getAnimalSeatLayout,
} from './AnimalDefinitions';
import { isDeveloperToolsEnabled } from '../engine/GraphicsQualityManager';
import type {
  AnimalBehaviorState,
  AnimalMotionTelemetry,
  AnimalSpecies,
} from './wildlifeTypes';

export interface WildlifeSharedAssets {
  shadowGeo: THREE.PlaneGeometry;
  shadowMat: THREE.MeshBasicMaterial;

  furBumpTex: THREE.DataTexture;
  woolBumpTex: THREE.DataTexture;
  featherBumpTex: THREE.DataTexture;
  hideBumpTex: THREE.DataTexture;
  scaleBumpTex: THREE.DataTexture;
  cowCoatTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];
  turtleShellTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];
  snakePatternTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];
  fishPatternTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];

  deerCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  deerBellyMat: THREE.MeshStandardMaterial;
  deerAntlerMat: THREE.MeshStandardMaterial;
  hoofDarkMat: THREE.MeshStandardMaterial;

  reindeerCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  reindeerRuffMat: THREE.MeshStandardMaterial;

  rabbitCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  rabbitEarMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  rabbitTailMat: THREE.MeshStandardMaterial;

  wolfCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  wolfRuffMat: THREE.MeshStandardMaterial;
  wolfEyeMat: THREE.MeshStandardMaterial;

  dogCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  dogChestMat: THREE.MeshStandardMaterial;
  dogEyeMat: THREE.MeshStandardMaterial;
  dogCollarMat: THREE.MeshStandardMaterial;

  bearCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  bearSnoutMat: THREE.MeshStandardMaterial;
  polarBearMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  foxCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  foxMaskMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  boarCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  boarSnoutMat: THREE.MeshStandardMaterial;

  goatCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  goatHornMat: THREE.MeshStandardMaterial;

  squirrelCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  birdSongMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  birdWingMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  birdBeakMat: THREE.MeshStandardMaterial;

  eagleBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  eagleHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  duckBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  duckHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  frogBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  frogBellyMat: THREE.MeshStandardMaterial;

  turtleShellMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  turtleSkinMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  crocBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  crocScuteMat: THREE.MeshStandardMaterial;

  camelCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  scorpionMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  snakeMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  lizardMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  fishBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  fishFinMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  cowHideMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  cowHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  cowSwitchMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  cowUdderMat: THREE.MeshStandardMaterial;

  sheepWoolMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  sheepFaceMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  chickenFeatherMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  chickenCombMat: THREE.MeshStandardMaterial;

  // Transport, savanna & expanded assets
  horseCoatTex: [THREE.DataTexture, THREE.DataTexture];
  zebraStripeTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];
  giraffeCoatTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture];

  horseCoatMats: THREE.MeshStandardMaterial[];
  horseManeMat: THREE.MeshStandardMaterial;
  ponyCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  donkeyCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  muleCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  dromedaryCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  oxCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  muskOxCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  bullCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  buffaloCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  elkCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  mooseCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  ibexCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  antelopeCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  gazelleCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  zebraCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  giraffeCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  elephantCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  rhinoCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  hippoCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  kangarooCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  hareCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  pigCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  gooseCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  swanCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  ivoryTuskMat: THREE.MeshStandardMaterial;
  saddleLeatherMat: THREE.MeshStandardMaterial;
  saddleMetalMat: THREE.MeshStandardMaterial;
  harnessWoodLeatherMat: THREE.MeshStandardMaterial;

  deerGeos: DeerGeometries;
  reindeerGeos: ReindeerGeometries;
  rabbitGeos: RabbitGeometries;
  wolfGeos: WolfGeometries;
  dogGeos: DogGeometries;
  bearGeos: BearGeometries;
  polarBearGeos: PolarBearGeometries;
  foxGeos: FoxGeometries;
  boarGeos: BoarGeometries;
  goatGeos: GoatGeometries;
  squirrelGeos: SquirrelGeometries;
  birdGeos: BirdGeometries;
  eagleGeos: EagleGeometries;
  duckGeos: DuckGeometries;
  frogGeos: FrogGeometries;
  turtleGeos: TurtleGeometries;
  crocGeos: CrocodileGeometries;
  camelGeos: CamelGeometries;
  dromedaryGeos: DromedaryGeometries;
  scorpionGeos: ScorpionGeometries;
  snakeGeos: SnakeGeometries;
  lizardGeos: LizardGeometries;
  fishGeos: FishGeometries;
  cowGeos: CowGeometries;
  sheepGeos: SheepGeometries;
  chickenGeos: ChickenGeometries;

  horseGeos: EquineGeometries;
  ponyGeos: EquineGeometries;
  donkeyGeos: EquineGeometries;
  muleGeos: EquineGeometries;
  zebraGeos: EquineGeometries;
  oxGeos: DraftBovineGeometries;
  muskOxGeos: DraftBovineGeometries;
  bullGeos: DraftBovineGeometries;
  buffaloGeos: DraftBovineGeometries;
  elkGeos: CervidHornedGeometries;
  mooseGeos: CervidHornedGeometries;
  ibexGeos: CervidHornedGeometries;
  antelopeGeos: CervidHornedGeometries;
  gazelleGeos: CervidHornedGeometries;
  elephantGeos: ElephantGeometries;
  giraffeGeos: GiraffeGeometries;
  rhinoGeos: RhinoGeometries;
  hippoGeos: HippoGeometries;
  kangarooGeos: KangarooGeometries;
  pigGeos: PigGeometries;
  gooseGeos: WaterfowlGeometries;
  swanGeos: WaterfowlGeometries;
  gearGeos: TransportGearGeometries;

  lodGeos: Record<AnimalSpecies, THREE.BufferGeometry>;
  lodMats: Record<AnimalSpecies, THREE.MeshLambertMaterial>;

  dispose: () => void;
}

const LEGACY_SPECIES = new Set<AnimalSpecies>([
  'deer',
  'rabbit',
  'wolf',
  'dog',
  'bear',
  'bird',
  'cow',
  'sheep',
  'chicken',
]);

const EXPANDED_SPECIES = new Set<AnimalSpecies>([
  'reindeer',
  'polar_bear',
  'fox',
  'boar',
  'goat',
  'squirrel',
  'eagle',
  'duck',
  'frog',
  'turtle',
  'crocodile',
  'camel',
  'scorpion',
  'snake',
  'lizard',
  'fish',
]);

const ALL_SPECIES: AnimalSpecies[] = [
  'deer',
  'reindeer',
  'rabbit',
  'wolf',
  'dog',
  'bear',
  'polar_bear',
  'fox',
  'boar',
  'goat',
  'squirrel',
  'bird',
  'eagle',
  'duck',
  'frog',
  'turtle',
  'crocodile',
  'camel',
  'dromedary',
  'scorpion',
  'snake',
  'lizard',
  'fish',
  'cow',
  'sheep',
  'chicken',
  'horse',
  'pony',
  'donkey',
  'mule',
  'ox',
  'musk_ox',
  'bull',
  'water_buffalo',
  'elk',
  'moose',
  'ibex',
  'antelope',
  'gazelle',
  'zebra',
  'giraffe',
  'elephant',
  'rhinoceros',
  'hippopotamus',
  'kangaroo',
  'hare',
  'pig',
  'goose',
  'swan',
];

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
  const scaleBumpTex = createReptileScaleBumpTexture();

  const cowCoatTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createCowCoatPatternTexture(0xf2eee6, 0x302620, 101, 'holstein'),
    createCowCoatPatternTexture(0xf2ebe0, 0x995838, 202, 'dappled'),
    createCowCoatPatternTexture(0x4b3527, 0xede6d8, 303, 'belted'),
  ];
  const turtleShellTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createTurtleShellPatternTexture(0x52643a, 0x2a331d, 401),
    createTurtleShellPatternTexture(0x6d5234, 0xd8a84e, 402),
    createTurtleShellPatternTexture(0x3b3830, 0x1d1a16, 403),
  ];
  const snakePatternTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createSnakePatternTexture(0xc79e65, 0x734a26, 501),
    createSnakePatternTexture(0xd8b173, 0x963222, 502),
    createSnakePatternTexture(0x7c7b53, 0x3e3e27, 503),
  ];
  const fishPatternTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createFishScalePatternTexture(0x466375, 0xdce4e8, 0xc77d70),
    createFishScalePatternTexture(0xd96828, 0xf2dfbd, 0x2b2520),
    createFishScalePatternTexture(0x3a6e7c, 0xcfdadd, 0xe0b24e),
  ];

  const furMat = (color: number, roughness = 0.86) => {
    const mat = new THREE.MeshStandardMaterial({ color, bumpMap: furBumpTex, bumpScale: 0.015, roughness, metalness: 0.02 });
    applySubsurfaceScattering(mat, 'fur', 0.9);
    return mat;
  };
  const scaleMat = (color: number, map?: THREE.DataTexture) =>
    new THREE.MeshStandardMaterial({
      color: map ? 0xffffff : color,
      ...(map ? { map } : {}),
      bumpMap: scaleBumpTex,
      bumpScale: 0.016,
      roughness: 0.56,
      metalness: 0.06,
    });

  const deerCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xa67449, 0.85),
    furMat(0x8f5e39, 0.86),
    furMat(0xb98758, 0.84),
  ];
  const deerBellyMat = new THREE.MeshStandardMaterial({ color: 0xe8ddc8, bumpMap: furBumpTex, bumpScale: 0.008, roughness: 0.9, metalness: 0.01 });
  const deerAntlerMat = new THREE.MeshStandardMaterial({ color: 0xcab89b, roughness: 0.54, metalness: 0.05 });
  const hoofDarkMat = new THREE.MeshStandardMaterial({ color: 0x221f1d, roughness: 0.36, metalness: 0.1 });

  const reindeerCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x7c6855, 0.88),
    furMat(0xc8c0b4, 0.9),
    furMat(0x5d554e, 0.88),
  ];
  const reindeerRuffMat = furMat(0xeee8dc, 0.92);

  const rabbitCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xc8bca8, 0.92),
    furMat(0xb79066, 0.9),
    furMat(0xf1f3f5, 0.92),
  ];
  const rabbitEarMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x997c62, roughness: 0.88, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x8e6b4a, roughness: 0.88, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0xd9dce0, roughness: 0.9, metalness: 0.0 }),
  ];
  rabbitEarMats.forEach((m) => applySubsurfaceScattering(m, 'ear', 1.0));
  const rabbitTailMat = new THREE.MeshStandardMaterial({ color: 0xf4f2eb, roughness: 0.94, metalness: 0.0 });

  const wolfCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x6f757a, 0.84),
    furMat(0x3f4348, 0.84),
    furMat(0xe1e6ec, 0.88),
  ];
  const wolfRuffMat = furMat(0xd0d3d5, 0.88);
  const wolfEyeMat = new THREE.MeshStandardMaterial({
    color: 0xe8b04b,
    emissive: 0x5c3e0a,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.1,
  });

  const dogCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x9e6b3b, 0.85), // Shepherd Tawny
    furMat(0x454b54, 0.84), // Timber Hound Charcoal
    furMat(0xd8a85c, 0.85), // Golden Hound
  ];
  const dogChestMat = furMat(0xebe1d0, 0.88);
  const dogEyeMat = new THREE.MeshStandardMaterial({
    color: 0x3b2618,
    roughness: 0.22,
    metalness: 0.08,
  });
  const dogCollarMat = new THREE.MeshStandardMaterial({
    color: 0x9b2c2c,
    roughness: 0.56,
    metalness: 0.06,
  });

  const bearCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x593a24, 0.9),
    furMat(0x2d241f, 0.9),
    furMat(0x7c5030, 0.89),
  ];
  const bearSnoutMat = new THREE.MeshStandardMaterial({ color: 0x96765a, roughness: 0.72, metalness: 0.02 });
  const polarBearMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xf4f3ee, 0.91),
    furMat(0xebe6d9, 0.91),
    furMat(0xe5edf2, 0.91),
  ];

  const foxCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xc45824, 0.86), // Red Fox
    furMat(0xf0f3f7, 0.9),  // Arctic Fox
    furMat(0xd9b382, 0.88), // Fennec Fox
  ];
  const foxMaskMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xf3eee6, 0.9),
    furMat(0xe4e9f0, 0.9),
    furMat(0xf4e8d2, 0.9),
  ];

  const boarCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x5c4230, 0.92),
    furMat(0x3a322e, 0.92),
    furMat(0x766457, 0.92),
  ];
  const boarSnoutMat = new THREE.MeshStandardMaterial({ color: 0x8d6c64, roughness: 0.65, metalness: 0.02 });

  const goatCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xf0ece3, 0.88),
    furMat(0x886c53, 0.88),
    furMat(0x524c47, 0.88),
  ];
  const goatHornMat = new THREE.MeshStandardMaterial({ color: 0x4b4238, roughness: 0.48, metalness: 0.06 });

  const squirrelCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xa65026, 0.86),
    furMat(0x868a8e, 0.86),
    furMat(0x513b2d, 0.86),
  ];

  const birdSongMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x4e7aa6, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.72, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x9e5c40, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.74, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0xf1f3f5, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.72, metalness: 0.04 }), // Gull white body
  ];
  const birdWingMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x2b4057, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.78, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x4d342a, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.78, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x7b8894, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.76, metalness: 0.04 }), // Gull slate wings
  ];
  const birdBeakMat = new THREE.MeshStandardMaterial({ color: 0xe2a83b, roughness: 0.42, metalness: 0.08 });

  const eagleBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x5c3e26, bumpMap: featherBumpTex, bumpScale: 0.014, roughness: 0.78, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x3a2b22, bumpMap: featherBumpTex, bumpScale: 0.014, roughness: 0.78, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0x626b75, bumpMap: featherBumpTex, bumpScale: 0.014, roughness: 0.76, metalness: 0.04 }),
  ];
  const eagleHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x7f5834, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.75, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0xf3f1ec, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.75, metalness: 0.04 }), // Bald eagle white head
    new THREE.MeshStandardMaterial({ color: 0x454e58, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.75, metalness: 0.04 }),
  ];

  const duckBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x8e7c6a, bumpMap: featherBumpTex, bumpScale: 0.011, roughness: 0.68, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x7d5d3f, bumpMap: featherBumpTex, bumpScale: 0.011, roughness: 0.72, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: 0xf1eee6, bumpMap: featherBumpTex, bumpScale: 0.011, roughness: 0.7, metalness: 0.04 }),
  ];
  const duckHeadMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x1e6645, roughness: 0.42, metalness: 0.16 }), // Iridescent Mallard drake green
    new THREE.MeshStandardMaterial({ color: 0x6b4e35, roughness: 0.74, metalness: 0.03 }),
    new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.7, metalness: 0.03 }),
  ];

  const frogBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x46883e, roughness: 0.36, metalness: 0.06 }),
    new THREE.MeshStandardMaterial({ color: 0x6b7042, roughness: 0.45, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x998736, roughness: 0.4, metalness: 0.06 }),
  ];
  const frogBellyMat = new THREE.MeshStandardMaterial({ color: 0xc9d29c, roughness: 0.46, metalness: 0.02 });

  const turtleShellMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    scaleMat(0xffffff, turtleShellTex[0]),
    scaleMat(0xffffff, turtleShellTex[1]),
    scaleMat(0xffffff, turtleShellTex[2]),
  ];
  const turtleSkinMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    scaleMat(0x556c3b),
    scaleMat(0x6e603f),
    scaleMat(0x413c35),
  ];

  const crocBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    scaleMat(0x3f5432),
    scaleMat(0x525836),
    scaleMat(0x695a3d),
  ];
  const crocScuteMat = scaleMat(0x283320);

  const camelCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xd1ab74, 0.88),
    furMat(0xe5cfa5, 0.88),
    furMat(0x8e613e, 0.88),
  ];
  const scorpionMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xb78436, roughness: 0.35, metalness: 0.14 }),
    new THREE.MeshStandardMaterial({ color: 0x2d2825, roughness: 0.3, metalness: 0.2 }),
    new THREE.MeshStandardMaterial({ color: 0x7d3f22, roughness: 0.36, metalness: 0.14 }),
  ];
  const snakeMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    scaleMat(0xffffff, snakePatternTex[0]),
    scaleMat(0xffffff, snakePatternTex[1]),
    scaleMat(0xffffff, snakePatternTex[2]),
  ];
  const lizardMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    scaleMat(0xb8763e),
    scaleMat(0xc4a265),
    scaleMat(0x4f8a4b),
  ];
  const fishBodyMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: fishPatternTex[0], roughness: 0.26, metalness: 0.24 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: fishPatternTex[1], roughness: 0.26, metalness: 0.2 }),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: fishPatternTex[2], roughness: 0.26, metalness: 0.24 }),
  ];
  const fishFinMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x9eb2ba, roughness: 0.35, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0xefa14d, roughness: 0.35, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0x7aa3ae, roughness: 0.35, metalness: 0.1 }),
  ];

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

  const horseCoatTex: [THREE.DataTexture, THREE.DataTexture] = [
    createHorseCoatTexture('dapple', 701),
    createHorseCoatTexture('pinto', 702),
  ];
  const zebraStripeTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createZebraStripeTexture(false, 801),
    createZebraStripeTexture(false, 802),
    createZebraStripeTexture(true, 803),
  ];
  const giraffeCoatTex: [THREE.DataTexture, THREE.DataTexture, THREE.DataTexture] = [
    createGiraffePatternTexture(0x9c5928, 0xebd3a2, 901),
    createGiraffePatternTexture(0x6e3b19, 0xdfbe84, 902),
    createGiraffePatternTexture(0xbd8146, 0xf2dfb4, 903),
  ];

  const hideMat = (color: number, roughness = 0.84) =>
    new THREE.MeshStandardMaterial({ color, bumpMap: hideBumpTex, bumpScale: 0.014, roughness, metalness: 0.02 });
  const texMat = (map: THREE.DataTexture, bump = hideBumpTex, roughness = 0.82) =>
    new THREE.MeshStandardMaterial({ color: 0xffffff, map, bumpMap: bump, bumpScale: 0.012, roughness, metalness: 0.02 });

  const horseCoatMats: THREE.MeshStandardMaterial[] = [
    hideMat(0x8b4a26, 0.78), // Chestnut
    hideMat(0x252326, 0.76), // Black
    hideMat(0xedeae2, 0.8),  // White
    hideMat(0x5c3a24, 0.79), // Brown
    texMat(horseCoatTex[0], hideBumpTex, 0.8), // Dappled Gray
    texMat(horseCoatTex[1], hideBumpTex, 0.8), // Spotted Pinto
  ];
  const horseManeMat = furMat(0x231e1b, 0.9);
  const ponyCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x995830, 0.86),
    furMat(0xd7b26d, 0.85),
    texMat(horseCoatTex[1], furBumpTex, 0.86),
  ];
  const donkeyCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x7b7d80, 0.88),
    furMat(0x7a5c44, 0.88),
    furMat(0x9b866d, 0.88),
  ];
  const muleCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x6b452b, 0.82),
    hideMat(0x8a6d4b, 0.82),
    hideMat(0x5c5b5a, 0.82),
  ];
  const dromedaryCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xdec295, 0.88),
    furMat(0x6f472a, 0.88),
    furMat(0xc99f68, 0.88),
  ];
  const oxCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x734427, 0.85),
    hideMat(0x2c2826, 0.84),
    texMat(cowCoatTex[2], hideBumpTex, 0.85),
  ];
  const muskOxCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x42332a, 0.94),
    furMat(0x6a635e, 0.94),
    furMat(0x5c3e2e, 0.94),
  ];
  const bullCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x201d1d, 0.78),
    hideMat(0x7b3322, 0.8),
    hideMat(0x544032, 0.82),
  ];
  const buffaloCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x3b3d42, 0.78),
    hideMat(0x5c4f44, 0.82),
    hideMat(0x8e8b88, 0.82),
  ];
  const elkCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x9b6b43, 0.86),
    furMat(0x6b472b, 0.86),
    furMat(0xb39a7d, 0.86),
  ];
  const mooseCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x453226, 0.9),
    furMat(0x2e221b, 0.9),
    furMat(0x6b5647, 0.9),
  ];
  const ibexCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x8d6e4c, 0.88),
    furMat(0x7b756c, 0.88),
    furMat(0xb38e5f, 0.88),
  ];
  const antelopeCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xc7894c, 0.82),
    furMat(0xa66535, 0.82),
    furMat(0xd9cbb8, 0.84),
  ];
  const gazelleCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xc99357, 0.8),
    furMat(0xd9be9c, 0.8),
    furMat(0xd6b078, 0.8),
  ];
  const zebraCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    texMat(zebraStripeTex[0], hideBumpTex, 0.8),
    texMat(zebraStripeTex[1], hideBumpTex, 0.8),
    texMat(zebraStripeTex[2], hideBumpTex, 0.82),
  ];
  const giraffeCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    texMat(giraffeCoatTex[0], hideBumpTex, 0.82),
    texMat(giraffeCoatTex[1], hideBumpTex, 0.82),
    texMat(giraffeCoatTex[2], hideBumpTex, 0.82),
  ];
  const elephantCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x7b7f82, 0.92),
    hideMat(0x5c6064, 0.92),
    hideMat(0x8a7d72, 0.92),
  ];
  const rhinoCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x6c6e72, 0.88),
    hideMat(0x4c4c4f, 0.88),
    hideMat(0x7e7267, 0.88),
  ];
  const hippoCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0x6c6166, 0.65),
    hideMat(0x56484e, 0.65),
    hideMat(0x887274, 0.65),
  ];
  const kangarooCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0xb8663a, 0.88),
    furMat(0x877e73, 0.88),
    furMat(0xc89a67, 0.88),
  ];
  const hareCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    furMat(0x9c7b56, 0.9),
    furMat(0xf0f2f5, 0.9),
    furMat(0x856e57, 0.9),
  ];
  const pigCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    hideMat(0xe5a49b, 0.78),
    texMat(cowCoatTex[1], hideBumpTex, 0.8),
    hideMat(0x9b5a42, 0.8),
  ];
  const gooseCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0x9d9488, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.86 }),
    new THREE.MeshStandardMaterial({ color: 0xf3f1eb, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x6f5843, bumpMap: featherBumpTex, bumpScale: 0.012, roughness: 0.86 }),
  ];
  const swanCoatMats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial] = [
    new THREE.MeshStandardMaterial({ color: 0xf7f7f5, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: 0x26282c, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.78 }),
    new THREE.MeshStandardMaterial({ color: 0xece8de, bumpMap: featherBumpTex, bumpScale: 0.01, roughness: 0.8 }),
  ];

  const ivoryTuskMat = new THREE.MeshStandardMaterial({ color: 0xf2ebd9, roughness: 0.42, metalness: 0.04 });
  const saddleLeatherMat = new THREE.MeshStandardMaterial({ color: 0x6a3b1f, bumpMap: hideBumpTex, bumpScale: 0.014, roughness: 0.68, metalness: 0.05 });
  const saddleMetalMat = new THREE.MeshStandardMaterial({ color: 0xc29e4c, roughness: 0.35, metalness: 0.72 });
  const harnessWoodLeatherMat = new THREE.MeshStandardMaterial({ color: 0x4b2f1c, roughness: 0.76, metalness: 0.08 });

  const deerGeos = buildDeerGeometries();
  const reindeerGeos = buildReindeerGeometries();
  const rabbitGeos = buildRabbitGeometries();
  const wolfGeos = buildWolfGeometries();
  const dogGeos = buildDogGeometries();
  const bearGeos = buildBearGeometries();
  const polarBearGeos = buildPolarBearGeometries();
  const foxGeos = buildFoxGeometries();
  const boarGeos = buildBoarGeometries();
  const goatGeos = buildGoatGeometries();
  const squirrelGeos = buildSquirrelGeometries();
  const birdGeos = buildBirdGeometries();
  const eagleGeos = buildEagleGeometries();
  const duckGeos = buildDuckGeometries();
  const frogGeos = buildFrogGeometries();
  const turtleGeos = buildTurtleGeometries();
  const crocGeos = buildCrocodileGeometries();
  const camelGeos = buildCamelGeometries();
  const dromedaryGeos = buildDromedaryGeometries();
  const scorpionGeos = buildScorpionGeometries();
  const snakeGeos = buildSnakeGeometries();
  const lizardGeos = buildLizardGeometries();
  const fishGeos = buildFishGeometries();
  const cowGeos = buildCowGeometries();
  const sheepGeos = buildSheepGeometries();
  const chickenGeos = buildChickenGeometries();

  const horseGeos = buildEquineGeometries('horse');
  const ponyGeos = buildEquineGeometries('pony');
  const donkeyGeos = buildEquineGeometries('donkey');
  const muleGeos = buildEquineGeometries('mule');
  const zebraGeos = buildEquineGeometries('zebra');
  const oxGeos = buildDraftBovineGeometries('ox');
  const muskOxGeos = buildDraftBovineGeometries('musk_ox');
  const bullGeos = buildDraftBovineGeometries('bull');
  const buffaloGeos = buildDraftBovineGeometries('water_buffalo');
  const elkGeos = buildCervidHornedGeometries('elk');
  const mooseGeos = buildCervidHornedGeometries('moose');
  const ibexGeos = buildCervidHornedGeometries('ibex');
  const antelopeGeos = buildCervidHornedGeometries('antelope');
  const gazelleGeos = buildCervidHornedGeometries('gazelle');
  const elephantGeos = buildElephantGeometries();
  const giraffeGeos = buildGiraffeGeometries();
  const rhinoGeos = buildRhinoGeometries();
  const hippoGeos = buildHippoGeometries();
  const kangarooGeos = buildKangarooGeometries();
  const pigGeos = buildPigGeometries();
  const gooseGeos = buildWaterfowlGeometries('goose');
  const swanGeos = buildWaterfowlGeometries('swan');
  const gearGeos = buildTransportGearGeometries();

  const lodGeos = {} as Record<AnimalSpecies, THREE.BufferGeometry>;
  const lodMats = {} as Record<AnimalSpecies, THREE.MeshLambertMaterial>;
  for (const sp of ALL_SPECIES) {
    lodGeos[sp] = LEGACY_SPECIES.has(sp)
      ? buildAnimalLodGeometry(sp)
      : EXPANDED_SPECIES.has(sp)
        ? buildExpandedAnimalLodGeometry(sp)
        : buildTransportAnimalLodGeometry(sp);
    lodMats[sp] = new THREE.MeshLambertMaterial({ color: 0xffffff });
  }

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
    scaleBumpTex,
    cowCoatTex,
    turtleShellTex,
    snakePatternTex,
    fishPatternTex,
    horseCoatTex,
    zebraStripeTex,
    giraffeCoatTex,
    deerCoatMats,
    deerBellyMat,
    deerAntlerMat,
    hoofDarkMat,
    reindeerCoatMats,
    reindeerRuffMat,
    rabbitCoatMats,
    rabbitEarMats,
    rabbitTailMat,
    wolfCoatMats,
    wolfRuffMat,
    wolfEyeMat,
    dogCoatMats,
    dogChestMat,
    dogEyeMat,
    dogCollarMat,
    bearCoatMats,
    bearSnoutMat,
    polarBearMats,
    foxCoatMats,
    foxMaskMats,
    boarCoatMats,
    boarSnoutMat,
    goatCoatMats,
    goatHornMat,
    squirrelCoatMats,
    birdSongMats,
    birdWingMats,
    birdBeakMat,
    eagleBodyMats,
    eagleHeadMats,
    duckBodyMats,
    duckHeadMats,
    frogBodyMats,
    frogBellyMat,
    turtleShellMats,
    turtleSkinMats,
    crocBodyMats,
    crocScuteMat,
    camelCoatMats,
    scorpionMats,
    snakeMats,
    lizardMats,
    fishBodyMats,
    fishFinMats,
    cowHideMats,
    cowHeadMats,
    cowSwitchMats,
    cowUdderMat,
    sheepWoolMats,
    sheepFaceMats,
    chickenFeatherMats,
    chickenCombMat,
    horseCoatMats,
    horseManeMat,
    ponyCoatMats,
    donkeyCoatMats,
    muleCoatMats,
    dromedaryCoatMats,
    oxCoatMats,
    muskOxCoatMats,
    bullCoatMats,
    buffaloCoatMats,
    elkCoatMats,
    mooseCoatMats,
    ibexCoatMats,
    antelopeCoatMats,
    gazelleCoatMats,
    zebraCoatMats,
    giraffeCoatMats,
    elephantCoatMats,
    rhinoCoatMats,
    hippoCoatMats,
    kangarooCoatMats,
    hareCoatMats,
    pigCoatMats,
    gooseCoatMats,
    swanCoatMats,
    ivoryTuskMat,
    saddleLeatherMat,
    saddleMetalMat,
    harnessWoodLeatherMat,
    deerGeos,
    reindeerGeos,
    rabbitGeos,
    wolfGeos,
    dogGeos,
    bearGeos,
    polarBearGeos,
    foxGeos,
    boarGeos,
    goatGeos,
    squirrelGeos,
    birdGeos,
    eagleGeos,
    duckGeos,
    frogGeos,
    turtleGeos,
    crocGeos,
    camelGeos,
    dromedaryGeos,
    scorpionGeos,
    snakeGeos,
    lizardGeos,
    fishGeos,
    cowGeos,
    sheepGeos,
    chickenGeos,
    horseGeos,
    ponyGeos,
    donkeyGeos,
    muleGeos,
    zebraGeos,
    oxGeos,
    muskOxGeos,
    bullGeos,
    buffaloGeos,
    elkGeos,
    mooseGeos,
    ibexGeos,
    antelopeGeos,
    gazelleGeos,
    elephantGeos,
    giraffeGeos,
    rhinoGeos,
    hippoGeos,
    kangarooGeos,
    pigGeos,
    gooseGeos,
    swanGeos,
    gearGeos,
    lodGeos,
    lodMats,
    dispose: () => {
      shadowGeo.dispose();
      shadowMat.dispose();
      furBumpTex.dispose();
      woolBumpTex.dispose();
      featherBumpTex.dispose();
      hideBumpTex.dispose();
      scaleBumpTex.dispose();
      cowCoatTex.forEach((t) => t.dispose());
      turtleShellTex.forEach((t) => t.dispose());
      snakePatternTex.forEach((t) => t.dispose());
      fishPatternTex.forEach((t) => t.dispose());
      horseCoatTex.forEach((t) => t.dispose());
      zebraStripeTex.forEach((t) => t.dispose());
      giraffeCoatTex.forEach((t) => t.dispose());

      const matLists = [
        deerCoatMats,
        reindeerCoatMats,
        rabbitCoatMats,
        rabbitEarMats,
        wolfCoatMats,
        dogCoatMats,
        bearCoatMats,
        polarBearMats,
        foxCoatMats,
        foxMaskMats,
        boarCoatMats,
        goatCoatMats,
        squirrelCoatMats,
        birdSongMats,
        birdWingMats,
        eagleBodyMats,
        eagleHeadMats,
        duckBodyMats,
        duckHeadMats,
        frogBodyMats,
        turtleShellMats,
        turtleSkinMats,
        crocBodyMats,
        camelCoatMats,
        scorpionMats,
        snakeMats,
        lizardMats,
        fishBodyMats,
        fishFinMats,
        cowHideMats,
        cowHeadMats,
        cowSwitchMats,
        sheepWoolMats,
        sheepFaceMats,
        chickenFeatherMats,
        horseCoatMats,
        ponyCoatMats,
        donkeyCoatMats,
        muleCoatMats,
        dromedaryCoatMats,
        oxCoatMats,
        muskOxCoatMats,
        bullCoatMats,
        buffaloCoatMats,
        elkCoatMats,
        mooseCoatMats,
        ibexCoatMats,
        antelopeCoatMats,
        gazelleCoatMats,
        zebraCoatMats,
        giraffeCoatMats,
        elephantCoatMats,
        rhinoCoatMats,
        hippoCoatMats,
        kangarooCoatMats,
        hareCoatMats,
        pigCoatMats,
        gooseCoatMats,
        swanCoatMats,
      ];
      matLists.forEach((arr) => arr.forEach((m) => m.dispose()));

      [
        deerBellyMat,
        deerAntlerMat,
        hoofDarkMat,
        reindeerRuffMat,
        rabbitTailMat,
        wolfRuffMat,
        wolfEyeMat,
        dogChestMat,
        dogEyeMat,
        dogCollarMat,
        bearSnoutMat,
        boarSnoutMat,
        goatHornMat,
        birdBeakMat,
        frogBellyMat,
        crocScuteMat,
        cowUdderMat,
        chickenCombMat,
        horseManeMat,
        ivoryTuskMat,
        saddleLeatherMat,
        saddleMetalMat,
        harnessWoodLeatherMat,
      ].forEach((m) => m.dispose());

      const bags = [
        deerGeos,
        reindeerGeos,
        rabbitGeos,
        wolfGeos,
        dogGeos,
        bearGeos,
        polarBearGeos,
        foxGeos,
        boarGeos,
        goatGeos,
        squirrelGeos,
        birdGeos,
        eagleGeos,
        duckGeos,
        frogGeos,
        turtleGeos,
        crocGeos,
        camelGeos,
        dromedaryGeos,
        scorpionGeos,
        snakeGeos,
        lizardGeos,
        fishGeos,
        cowGeos,
        sheepGeos,
        chickenGeos,
        horseGeos,
        ponyGeos,
        donkeyGeos,
        muleGeos,
        zebraGeos,
        oxGeos,
        muskOxGeos,
        bullGeos,
        buffaloGeos,
        elkGeos,
        mooseGeos,
        ibexGeos,
        antelopeGeos,
        gazelleGeos,
        elephantGeos,
        giraffeGeos,
        rhinoGeos,
        hippoGeos,
        kangarooGeos,
        pigGeos,
        gooseGeos,
        swanGeos,
        gearGeos,
      ];
      bags.forEach((b) => disposeGeoBag(b as unknown as Record<string, THREE.BufferGeometry>));

      Object.values(lodGeos).forEach((g) => g.dispose());
      Object.values(lodMats).forEach((m) => m.dispose());
    },
  };
}

/**
 * Articulated composite 3D rig for all 24 biome-aware wildlife and livestock species.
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
  private readonly altHornsGroup = new THREE.Group();
  private readonly extraGroups: THREE.Group[] = [];
  private readonly shadowMesh: THREE.Mesh;

  private readonly mountRoot = new THREE.Group();
  private readonly driverSeatAnchor = new THREE.Object3D();
  private readonly passengerSeatAnchor = new THREE.Object3D();
  private readonly mountAnchor = this.driverSeatAnchor;
  private readonly ropeAttachAnchor = new THREE.Object3D();
  private readonly rearRopeAttachAnchor = new THREE.Object3D();
  private readonly harnessRoot = new THREE.Group();
  private readonly harnessLeftAnchor = new THREE.Object3D();
  private readonly harnessRightAnchor = new THREE.Object3D();
  private readonly harnessAttachAnchor = this.harnessRoot;
  private readonly saddleGroup = new THREE.Group();
  private readonly saddlebagsGroup = new THREE.Group();
  private readonly halterGroup = new THREE.Group();
  private readonly harnessGroup = new THREE.Group();
  private readonly collarGroup = new THREE.Group();
  private debugGizmoGroup: THREE.Group | null = null;

  private readonly primaryCoatMeshes: THREE.Mesh[] = [];
  private readonly accentCoatMeshes: THREE.Mesh[] = [];
  private readonly secondaryAccentMeshes: THREE.Mesh[] = [];
  private readonly shadowCasters: THREE.Mesh[] = [];

  private phase = 0;
  private stepPhaseAccum = 0;
  private horseGalloping = false;
  private camelStepPhaseAccum = 0;
  private camelRunning = false;
  private pendingStepGait: 'walk' | 'run' | 'gallop' | null = null;
  private baseBodyY = 0;
  private baseHeadRotX = 0;
  private lastCastShadow: boolean;
  private saddledVisible = false;
  private saddlebagsVisible = false;
  private leashedVisible = false;
  private hitchedVisible = false;
  private collarVisible = false;

  // Persistent pose blend & smoothing state (reset in resetPose when pooled)
  private wSleep = 0;
  private wSit = 0;
  private wEat = 0;
  private wExhausted = 0;
  private wCart = 0;
  private wAlert = 0;
  private wHurt = 0;
  private wAttack = 0;
  private smoothedSpeed = 0;
  private smoothedTurnRate = 0;
  private smoothedBodyY = 0;
  private smoothedBodyPitch = 0;
  private smoothedBodyRoll = 0;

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

    const cast = !isSoftwareGl;
    switch (species) {
      case 'deer': this.buildDeer(assets, cast); break;
      case 'reindeer': this.buildReindeer(assets, cast); break;
      case 'rabbit': this.buildRabbit(assets, cast); break;
      case 'wolf': this.buildWolf(assets, cast); break;
      case 'dog': this.buildDog(assets, cast); break;
      case 'bear': this.buildBear(assets, cast); break;
      case 'polar_bear': this.buildPolarBear(assets, cast); break;
      case 'fox': this.buildFox(assets, cast); break;
      case 'boar': this.buildBoar(assets, cast); break;
      case 'goat': this.buildGoat(assets, cast); break;
      case 'squirrel': this.buildSquirrel(assets, cast); break;
      case 'cow': this.buildCow(assets, cast); break;
      case 'sheep': this.buildSheep(assets, cast); break;
      case 'chicken': this.buildChicken(assets, cast); break;
      case 'bird': this.buildBird(assets, cast); break;
      case 'eagle': this.buildEagle(assets, cast); break;
      case 'duck': this.buildDuck(assets, cast); break;
      case 'frog': this.buildFrog(assets, cast); break;
      case 'turtle': this.buildTurtle(assets, cast); break;
      case 'crocodile': this.buildCrocodile(assets, cast); break;
      case 'camel': this.buildCamel(assets, cast); break;
      case 'scorpion': this.buildScorpion(assets, cast); break;
      case 'snake': this.buildSnake(assets, cast); break;
      case 'lizard': this.buildLizard(assets, cast); break;
      case 'fish': this.buildFish(assets, cast); break;

      case 'horse': this.buildEquine(assets, cast, 'horse', assets.horseGeos); break;
      case 'pony': this.buildEquine(assets, cast, 'pony', assets.ponyGeos); break;
      case 'donkey': this.buildEquine(assets, cast, 'donkey', assets.donkeyGeos); break;
      case 'mule': this.buildEquine(assets, cast, 'mule', assets.muleGeos); break;
      case 'zebra': this.buildEquine(assets, cast, 'zebra', assets.zebraGeos); break;
      case 'dromedary': this.buildDromedary(assets, cast); break;
      case 'ox': this.buildDraftBovine(assets, cast, 'ox', assets.oxGeos); break;
      case 'musk_ox': this.buildDraftBovine(assets, cast, 'musk_ox', assets.muskOxGeos); break;
      case 'bull': this.buildDraftBovine(assets, cast, 'bull', assets.bullGeos); break;
      case 'water_buffalo': this.buildDraftBovine(assets, cast, 'water_buffalo', assets.buffaloGeos); break;
      case 'elk': this.buildCervidHorned(assets, cast, 'elk', assets.elkGeos); break;
      case 'moose': this.buildCervidHorned(assets, cast, 'moose', assets.mooseGeos); break;
      case 'ibex': this.buildCervidHorned(assets, cast, 'ibex', assets.ibexGeos); break;
      case 'antelope': this.buildCervidHorned(assets, cast, 'antelope', assets.antelopeGeos); break;
      case 'gazelle': this.buildCervidHorned(assets, cast, 'gazelle', assets.gazelleGeos); break;
      case 'elephant': this.buildElephant(assets, cast); break;
      case 'giraffe': this.buildGiraffe(assets, cast); break;
      case 'rhinoceros': this.buildRhino(assets, cast); break;
      case 'hippopotamus': this.buildHippo(assets, cast); break;
      case 'kangaroo': this.buildKangaroo(assets, cast); break;
      case 'hare': this.buildHare(assets, cast); break;
      case 'pig': this.buildPig(assets, cast); break;
      case 'goose': this.buildWaterfowl(assets, cast, 'goose', assets.gooseGeos); break;
      case 'swan': this.buildWaterfowl(assets, cast, 'swan', assets.swanGeos); break;
    }

    this.setupTransportGearAndAnchors(assets, cast);

    if (!isSoftwareGl) {
      this.bodyPivot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).castShadow) {
          this.shadowCasters.push(obj as THREE.Mesh);
        }
      });
    }
  }

  private setupTransportGearAndAnchors(assets: WildlifeSharedAssets, cast: boolean): void {
    const def = getAnimalDefinition(this.species);
    const driverSeat = getAnimalSeatLayout(this.species, 0);
    const passengerSeat = getAnimalSeatLayout(this.species, 1);

    this.mountRoot.name = 'MountRoot';
    this.mountRoot.position.set(0, 0, 0);
    this.driverSeatAnchor.name = 'DriverSeat';
    this.driverSeatAnchor.position.set(
      driverSeat.offset.x,
      driverSeat.offset.y,
      driverSeat.offset.z,
    );
    this.driverSeatAnchor.rotation.set(
      driverSeat.seatRotation.x,
      driverSeat.seatRotation.y,
      driverSeat.seatRotation.z,
    );
    this.mountRoot.add(this.driverSeatAnchor);

    this.passengerSeatAnchor.name = 'PassengerSeat';
    this.passengerSeatAnchor.position.set(
      passengerSeat.offset.x,
      passengerSeat.offset.y,
      passengerSeat.offset.z,
    );
    this.passengerSeatAnchor.rotation.set(
      passengerSeat.seatRotation.x,
      passengerSeat.seatRotation.y,
      passengerSeat.seatRotation.z,
    );
    this.mountRoot.add(this.passengerSeatAnchor);
    this.bodyPivot.add(this.mountRoot);

    this.ropeAttachAnchor.name = 'RopeAttachAnchor';
    this.ropeAttachAnchor.position.set(
      def.ropeAttachPoint.x,
      def.ropeAttachPoint.y,
      def.ropeAttachPoint.z,
    );
    this.bodyPivot.add(this.ropeAttachAnchor);

    const colProf = getAnimalCollisionProfile(this.species, 1);
    const rearAttachY = Math.max(
      0.34,
      def.capabilities.rideable || def.capabilities.packAnimal
        ? def.mountOffset.saddlePoint.y - 0.14
        : def.ropeAttachPoint.y - 0.08,
    );
    const rearAttachZ = Math.min(-0.18, colProf.rearOffset + 0.04);
    this.rearRopeAttachAnchor.name = 'RearRopeAttachAnchor';
    this.rearRopeAttachAnchor.position.set(0, rearAttachY, rearAttachZ);
    this.bodyPivot.add(this.rearRopeAttachAnchor);

    const gearScale =
      this.species === 'elephant'
        ? 1.5
        : this.species === 'rhinoceros' || this.species === 'hippopotamus'
          ? 1.28
          : this.species === 'ox' ||
              this.species === 'musk_ox' ||
              this.species === 'bull' ||
              this.species === 'water_buffalo' ||
              this.species === 'cow' ||
              this.species === 'moose' ||
              this.species === 'camel' ||
              this.species === 'dromedary' ||
              this.species === 'giraffe'
            ? 1.15
            : this.species === 'pony' || this.species === 'donkey' || this.species === 'goat' || this.species === 'sheep'
              ? 0.88
              : 1.0;

    this.harnessRoot.name = 'HarnessRoot';
    this.harnessRoot.position.set(
      def.harnessAttachPoint.x,
      def.harnessAttachPoint.y,
      def.harnessAttachPoint.z,
    );
    const defaultLat = Math.max(0.28, Math.abs(def.harnessLeftOffset?.x ?? 0.31 * gearScale));
    const leftPt = def.harnessLeftOffset ?? {
      x: -defaultLat,
      y: def.harnessAttachPoint.y,
      z: def.harnessAttachPoint.z - 0.08,
    };
    const rightPt = def.harnessRightOffset ?? {
      x: defaultLat,
      y: def.harnessAttachPoint.y,
      z: def.harnessAttachPoint.z - 0.08,
    };
    this.harnessLeftAnchor.name = 'LeftConnection';
    this.harnessLeftAnchor.position.set(
      leftPt.x - def.harnessAttachPoint.x,
      leftPt.y - def.harnessAttachPoint.y,
      leftPt.z - def.harnessAttachPoint.z,
    );
    this.harnessRightAnchor.name = 'RightConnection';
    this.harnessRightAnchor.position.set(
      rightPt.x - def.harnessAttachPoint.x,
      rightPt.y - def.harnessAttachPoint.y,
      rightPt.z - def.harnessAttachPoint.z,
    );
    this.harnessRoot.add(this.harnessLeftAnchor, this.harnessRightAnchor);
    this.bodyPivot.add(this.harnessRoot);

    if (def.capabilities.rideable || def.capabilities.packAnimal || def.capabilities.canCarryCargo) {
      const saddleMesh = new THREE.Mesh(assets.gearGeos.saddle, assets.saddleLeatherMat);
      saddleMesh.castShadow = cast;
      const metalMesh = new THREE.Mesh(assets.gearGeos.saddleMetal, assets.saddleMetalMat);
      this.saddleGroup.add(saddleMesh, metalMesh);
      this.saddleGroup.position.set(
        def.mountOffset.saddlePoint.x,
        def.mountOffset.saddlePoint.y - 0.03,
        def.mountOffset.saddlePoint.z,
      );
      this.saddleGroup.scale.setScalar(gearScale);
      this.saddleGroup.visible = false;
      this.bodyPivot.add(this.saddleGroup);

      const bagsMesh = new THREE.Mesh(assets.gearGeos.saddlebags, assets.saddleLeatherMat);
      bagsMesh.castShadow = cast;
      this.saddlebagsGroup.add(bagsMesh);
      this.saddlebagsGroup.position.set(
        def.mountOffset.saddlePoint.x,
        def.mountOffset.saddlePoint.y - 0.05,
        def.mountOffset.saddlePoint.z - 0.06,
      );
      this.saddlebagsGroup.scale.setScalar(gearScale);
      this.saddlebagsGroup.visible = false;
      this.bodyPivot.add(this.saddlebagsGroup);
    }

    if (def.capabilities.leashable) {
      const halterMesh = new THREE.Mesh(assets.gearGeos.halter, assets.saddleLeatherMat);
      this.halterGroup.add(halterMesh);
      this.halterGroup.position.set(
        def.ropeAttachPoint.x,
        def.ropeAttachPoint.y + 0.05,
        def.ropeAttachPoint.z,
      );
      this.halterGroup.scale.setScalar(Math.max(0.65, gearScale * 0.9));
      this.halterGroup.visible = false;
      this.bodyPivot.add(this.halterGroup);
    }

    if (def.capabilities.cartPulling) {
      const harnessMesh = new THREE.Mesh(assets.gearGeos.harness, assets.harnessWoodLeatherMat);
      harnessMesh.castShadow = cast;
      this.harnessGroup.add(harnessMesh);
      this.harnessGroup.position.set(
        def.harnessAttachPoint.x,
        def.harnessAttachPoint.y + 0.05,
        def.harnessAttachPoint.z + 0.14,
      );
      this.harnessGroup.scale.setScalar(gearScale);
      this.harnessGroup.visible = false;
      this.bodyPivot.add(this.harnessGroup);
    }
  }

  public setEquipmentState(state: {
    saddled?: boolean;
    hasSaddlebags?: boolean;
    leashed?: boolean;
    hitched?: boolean;
    tamed?: boolean;
  }): void {
    const saddled = Boolean(state.saddled);
    const bags = Boolean(state.hasSaddlebags);
    const leashed = Boolean(state.leashed);
    const hitched = Boolean(state.hitched);
    const tamed = Boolean(state.tamed) && this.species === 'dog';
    if (this.saddledVisible !== saddled) {
      this.saddledVisible = saddled;
      this.saddleGroup.visible = saddled;
    }
    if (this.saddlebagsVisible !== bags) {
      this.saddlebagsVisible = bags;
      this.saddlebagsGroup.visible = bags;
    }
    if (this.leashedVisible !== leashed) {
      this.leashedVisible = leashed;
      this.halterGroup.visible = leashed;
    }
    if (this.hitchedVisible !== hitched) {
      this.hitchedVisible = hitched;
      this.harnessGroup.visible = hitched;
    }
    if (this.collarVisible !== tamed) {
      this.collarVisible = tamed;
      this.collarGroup.visible = tamed;
    }
  }

  public getMountRoot(): THREE.Group {
    return this.mountRoot;
  }

  public getHarnessRoot(): THREE.Group {
    return this.harnessRoot;
  }

  public getWorldSaddlePoint(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.driverSeatAnchor.getWorldPosition(out);
  }

  public getWorldSeatPosition(seatIndex: number, out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    if (seatIndex > 0) {
      return this.passengerSeatAnchor.getWorldPosition(out);
    }
    return this.driverSeatAnchor.getWorldPosition(out);
  }

  public getWorldRopeAttachPoint(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.ropeAttachAnchor.getWorldPosition(out);
  }

  public getWorldRearRopeAttachPoint(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.rearRopeAttachAnchor.getWorldPosition(out);
  }

  public getWorldHarnessAttachPoint(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.harnessRoot.getWorldPosition(out);
  }

  public getWorldHarnessConnections(outLeft: THREE.Vector3, outRight: THREE.Vector3): void {
    this.root.updateMatrixWorld(true);
    this.harnessLeftAnchor.getWorldPosition(outLeft);
    this.harnessRightAnchor.getWorldPosition(outRight);
  }

  public setCalibrationDebugVisible(visible: boolean): void {
    if (!isDeveloperToolsEnabled()) {
      if (this.debugGizmoGroup) {
        this.debugGizmoGroup.visible = false;
      }
      return;
    }
    if (!visible) {
      if (this.debugGizmoGroup) {
        this.debugGizmoGroup.visible = false;
      }
      return;
    }
    if (!this.debugGizmoGroup) {
      const grp = new THREE.Group();
      grp.name = 'DevAnimalCalibrationGizmos';
      const mkMarker = (color: number, radius = 0.055): THREE.Mesh =>
        new THREE.Mesh(
          new THREE.SphereGeometry(radius, 8, 6),
          new THREE.MeshBasicMaterial({ color, wireframe: false, depthTest: false }),
        );
      const drv = mkMarker(0x22c55e, 0.065);
      drv.position.copy(this.driverSeatAnchor.position);
      const pax = mkMarker(0x38bdf8, 0.055);
      pax.position.copy(this.passengerSeatAnchor.position);
      const hL = mkMarker(0xf59e0b, 0.045);
      hL.position.copy(this.harnessRoot.position).add(this.harnessLeftAnchor.position);
      const hR = mkMarker(0xf59e0b, 0.045);
      hR.position.copy(this.harnessRoot.position).add(this.harnessRightAnchor.position);
      grp.add(drv, pax, hL, hR);
      this.bodyPivot.add(grp);
      this.debugGizmoGroup = grp;
    }
    this.debugGizmoGroup.visible = true;
  }

  public resetPose(): void {
    this.phase = 0;
    this.stepPhaseAccum = 0;
    this.horseGalloping = false;
    this.camelStepPhaseAccum = 0;
    this.camelRunning = false;
    this.pendingStepGait = null;
    this.wSleep = 0;
    this.wSit = 0;
    this.wEat = 0;
    this.wExhausted = 0;
    this.wCart = 0;
    this.wAlert = 0;
    this.wHurt = 0;
    this.wAttack = 0;
    this.smoothedSpeed = 0;
    this.smoothedTurnRate = 0;
    this.smoothedBodyY = this.baseBodyY;
    this.smoothedBodyPitch = 0;
    this.smoothedBodyRoll = 0;
    this.bodyPivot.position.set(0, this.baseBodyY, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(this.baseHeadRotX, 0, 0);
    this.tailPivot.rotation.set(0, 0, 0);
    this.legFL.rotation.set(0, 0, 0);
    this.legFR.rotation.set(0, 0, 0);
    this.legBL.rotation.set(0, 0, 0);
    this.legBR.rotation.set(0, 0, 0);
    this.wingL.rotation.set(0, 0, 0);
    this.wingR.rotation.set(0, 0, 0);
    for (let i = 0; i < this.extraGroups.length; i++) {
      this.extraGroups[i].rotation.set(0, 0, 0);
    }
    this.setEquipmentState({
      saddled: false,
      hasSaddlebags: false,
      leashed: false,
      hitched: false,
      tamed: false,
    });
    this.shadowMesh.visible = this.species !== 'fish';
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

    switch (this.species) {
      case 'deer':
        this.antlersGroup.visible = variant % 2 === 0;
        this.applyMat(this.primaryCoatMeshes, this.assets.deerCoatMats[v]);
        return;
      case 'reindeer':
        this.applyMat(this.primaryCoatMeshes, this.assets.reindeerCoatMats[v]);
        return;
      case 'rabbit':
        this.applyMat(this.primaryCoatMeshes, this.assets.rabbitCoatMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.rabbitEarMats[v]);
        return;
      case 'wolf':
        this.applyMat(this.primaryCoatMeshes, this.assets.wolfCoatMats[v]);
        return;
      case 'dog':
        this.applyMat(this.primaryCoatMeshes, this.assets.dogCoatMats[v]);
        return;
      case 'bear':
        this.applyMat(this.primaryCoatMeshes, this.assets.bearCoatMats[v]);
        return;
      case 'polar_bear':
        this.applyMat(this.primaryCoatMeshes, this.assets.polarBearMats[v]);
        return;
      case 'fox':
        this.applyMat(this.primaryCoatMeshes, this.assets.foxCoatMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.foxMaskMats[v]);
        this.antlersGroup.visible = v !== 2; // Red/Arctic regular ears
        this.altHornsGroup.visible = v === 2; // Oversized Fennec ears
        return;
      case 'boar':
        this.applyMat(this.primaryCoatMeshes, this.assets.boarCoatMats[v]);
        return;
      case 'goat':
        this.applyMat(this.primaryCoatMeshes, this.assets.goatCoatMats[v]);
        this.antlersGroup.visible = v === 0;
        this.altHornsGroup.visible = v !== 0; // Curved tall Ibex horns
        return;
      case 'squirrel':
        this.applyMat(this.primaryCoatMeshes, this.assets.squirrelCoatMats[v]);
        return;
      case 'bird':
        this.applyMat(this.primaryCoatMeshes, this.assets.birdSongMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.birdWingMats[v]);
        return;
      case 'eagle':
        this.applyMat(this.primaryCoatMeshes, this.assets.eagleBodyMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.eagleHeadMats[v]);
        return;
      case 'duck':
        this.applyMat(this.primaryCoatMeshes, this.assets.duckBodyMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.duckHeadMats[v]);
        return;
      case 'frog':
        this.applyMat(this.primaryCoatMeshes, this.assets.frogBodyMats[v]);
        return;
      case 'turtle':
        this.applyMat(this.primaryCoatMeshes, this.assets.turtleShellMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.turtleSkinMats[v]);
        return;
      case 'crocodile':
        this.applyMat(this.primaryCoatMeshes, this.assets.crocBodyMats[v]);
        return;
      case 'camel':
        this.applyMat(this.primaryCoatMeshes, this.assets.camelCoatMats[v]);
        return;
      case 'scorpion':
        this.applyMat(this.primaryCoatMeshes, this.assets.scorpionMats[v]);
        return;
      case 'snake':
        this.applyMat(this.primaryCoatMeshes, this.assets.snakeMats[v]);
        return;
      case 'lizard':
        this.applyMat(this.primaryCoatMeshes, this.assets.lizardMats[v]);
        return;
      case 'fish':
        this.applyMat(this.primaryCoatMeshes, this.assets.fishBodyMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.fishFinMats[v]);
        return;
      case 'cow':
        this.applyMat(this.primaryCoatMeshes, this.assets.cowHideMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.cowHeadMats[v]);
        this.applyMat(this.secondaryAccentMeshes, this.assets.cowSwitchMats[v]);
        return;
      case 'sheep':
        this.applyMat(this.primaryCoatMeshes, this.assets.sheepWoolMats[v]);
        this.applyMat(this.accentCoatMeshes, this.assets.sheepFaceMats[v]);
        return;
      case 'chicken':
        this.applyMat(this.primaryCoatMeshes, this.assets.chickenFeatherMats[v]);
        return;

      case 'horse': {
        const hv = ((variant % 6) + 6) % 6;
        this.applyMat(this.primaryCoatMeshes, this.assets.horseCoatMats[hv]);
        return;
      }
      case 'pony':
        this.applyMat(this.primaryCoatMeshes, this.assets.ponyCoatMats[v]);
        return;
      case 'donkey':
        this.applyMat(this.primaryCoatMeshes, this.assets.donkeyCoatMats[v]);
        return;
      case 'mule':
        this.applyMat(this.primaryCoatMeshes, this.assets.muleCoatMats[v]);
        return;
      case 'zebra':
        this.applyMat(this.primaryCoatMeshes, this.assets.zebraCoatMats[v]);
        return;
      case 'dromedary':
        this.applyMat(this.primaryCoatMeshes, this.assets.dromedaryCoatMats[v]);
        return;
      case 'ox':
        this.applyMat(this.primaryCoatMeshes, this.assets.oxCoatMats[v]);
        return;
      case 'musk_ox':
        this.applyMat(this.primaryCoatMeshes, this.assets.muskOxCoatMats[v]);
        return;
      case 'bull':
        this.applyMat(this.primaryCoatMeshes, this.assets.bullCoatMats[v]);
        return;
      case 'water_buffalo':
        this.applyMat(this.primaryCoatMeshes, this.assets.buffaloCoatMats[v]);
        return;
      case 'elk':
        this.applyMat(this.primaryCoatMeshes, this.assets.elkCoatMats[v]);
        return;
      case 'moose':
        this.applyMat(this.primaryCoatMeshes, this.assets.mooseCoatMats[v]);
        return;
      case 'ibex':
        this.applyMat(this.primaryCoatMeshes, this.assets.ibexCoatMats[v]);
        return;
      case 'antelope':
        this.applyMat(this.primaryCoatMeshes, this.assets.antelopeCoatMats[v]);
        return;
      case 'gazelle':
        this.applyMat(this.primaryCoatMeshes, this.assets.gazelleCoatMats[v]);
        return;
      case 'elephant':
        this.applyMat(this.primaryCoatMeshes, this.assets.elephantCoatMats[v]);
        return;
      case 'giraffe':
        this.applyMat(this.primaryCoatMeshes, this.assets.giraffeCoatMats[v]);
        return;
      case 'rhinoceros':
        this.applyMat(this.primaryCoatMeshes, this.assets.rhinoCoatMats[v]);
        return;
      case 'hippopotamus':
        this.applyMat(this.primaryCoatMeshes, this.assets.hippoCoatMats[v]);
        return;
      case 'kangaroo':
        this.applyMat(this.primaryCoatMeshes, this.assets.kangarooCoatMats[v]);
        return;
      case 'hare':
        this.applyMat(this.primaryCoatMeshes, this.assets.hareCoatMats[v]);
        return;
      case 'pig':
        this.applyMat(this.primaryCoatMeshes, this.assets.pigCoatMats[v]);
        return;
      case 'goose':
        this.applyMat(this.primaryCoatMeshes, this.assets.gooseCoatMats[v]);
        return;
      case 'swan':
        this.applyMat(this.primaryCoatMeshes, this.assets.swanCoatMats[v]);
        return;
    }
  }

  private applyMat(meshes: THREE.Mesh[], mat: THREE.Material): void {
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].material = mat;
    }
  }

  private buildQuadrupedLegs(
    frontGeo: THREE.BufferGeometry,
    hindGeo: THREE.BufferGeometry,
    footGeo: THREE.BufferGeometry | null,
    primaryMat: THREE.Material,
    footMat: THREE.Material | null,
    cast: boolean,
    xFront: number,
    zFront: number,
    xBack: number,
    zBack: number,
    hipY: number,
    pushPrimary = true,
  ): void {
    const legSpecs: Array<[THREE.Group, number, number, boolean]> = [
      [this.legFL, -xFront, zFront, true],
      [this.legFR, xFront, zFront, true],
      [this.legBL, -xBack, zBack, false],
      [this.legBR, xBack, zBack, false],
    ];
    for (const [grp, lx, lz, isFront] of legSpecs) {
      grp.position.set(lx, hipY, lz);
      const legMesh = new THREE.Mesh(isFront ? frontGeo : hindGeo, primaryMat);
      legMesh.castShadow = cast;
      if (pushPrimary) {
        this.primaryCoatMeshes.push(legMesh);
      } else {
        this.accentCoatMeshes.push(legMesh);
      }
      grp.add(legMesh);
      if (footGeo && footMat) {
        grp.add(new THREE.Mesh(footGeo, footMat));
      }
      this.bodyPivot.add(grp);
    }
  }

  private buildDeer(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.3);
    const mat = assets.deerCoatMats[0];
    const torso = new THREE.Mesh(assets.deerGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);
    const belly = new THREE.Mesh(assets.deerGeos.bellyPatch, assets.deerBellyMat);
    belly.receiveShadow = true;

    this.tailPivot.position.set(0, 0.96, -0.52);
    this.tailPivot.add(new THREE.Mesh(assets.deerGeos.tail, assets.deerBellyMat));

    this.headPivot.position.set(0, 0.95, 0.38);
    const neckAndHead = new THREE.Mesh(assets.deerGeos.neckAndHead, mat);
    neckAndHead.castShadow = cast;
    this.primaryCoatMeshes.push(neckAndHead);
    const antlersMesh = new THREE.Mesh(assets.deerGeos.antlers, assets.deerAntlerMat);
    antlersMesh.castShadow = cast;
    this.antlersGroup.add(antlersMesh);
    this.headPivot.add(
      neckAndHead,
      new THREE.Mesh(assets.deerGeos.nose, assets.hoofDarkMat),
      new THREE.Mesh(assets.deerGeos.eyes, assets.hoofDarkMat),
      this.antlersGroup,
    );

    this.buildQuadrupedLegs(
      assets.deerGeos.frontLeg,
      assets.deerGeos.hindLeg,
      assets.deerGeos.hoof,
      mat,
      assets.hoofDarkMat,
      cast,
      0.135,
      0.3,
      0.145,
      -0.34,
      0.78,
    );
    this.bodyPivot.add(torso, belly, this.tailPivot, this.headPivot);
  }

  private buildReindeer(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.55);
    const mat = assets.reindeerCoatMats[0];
    const torso = new THREE.Mesh(assets.reindeerGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const ruff = new THREE.Mesh(assets.reindeerGeos.ruff, assets.reindeerRuffMat);
    ruff.castShadow = cast;

    this.tailPivot.position.set(0, 0.98, -0.56);
    this.tailPivot.add(new THREE.Mesh(assets.reindeerGeos.tail, assets.reindeerRuffMat));

    this.headPivot.position.set(0, 1.02, 0.44);
    const nh = new THREE.Mesh(assets.reindeerGeos.neckAndHead, mat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    const ant = new THREE.Mesh(assets.reindeerGeos.antlers, assets.deerAntlerMat);
    ant.castShadow = cast;
    this.headPivot.add(
      nh,
      new THREE.Mesh(assets.reindeerGeos.noseAndEyes, assets.hoofDarkMat),
      ant,
    );

    this.buildQuadrupedLegs(
      assets.reindeerGeos.frontLeg,
      assets.reindeerGeos.hindLeg,
      assets.reindeerGeos.hoof,
      mat,
      assets.hoofDarkMat,
      cast,
      0.15,
      0.34,
      0.16,
      -0.35,
      0.8,
    );
    this.bodyPivot.add(torso, ruff, this.tailPivot, this.headPivot);
  }

  private buildRabbit(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.5);
    const coat = assets.rabbitCoatMats[0];
    const earMat = assets.rabbitEarMats[0];

    const torso = new THREE.Mesh(assets.rabbitGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);
    const belly = new THREE.Mesh(assets.rabbitGeos.belly, assets.rabbitTailMat);

    this.tailPivot.position.set(0, 0.18, -0.2);
    this.tailPivot.add(new THREE.Mesh(assets.rabbitGeos.tail, assets.rabbitTailMat));

    this.headPivot.position.set(0, 0.25, 0.16);
    const head = new THREE.Mesh(assets.rabbitGeos.head, coat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const ears = new THREE.Mesh(assets.rabbitGeos.ears, earMat);
    ears.castShadow = cast;
    this.accentCoatMeshes.push(ears);
    this.headPivot.add(head, ears, new THREE.Mesh(assets.rabbitGeos.noseAndEyes, assets.hoofDarkMat));

    this.legFL.position.set(-0.072, 0.14, 0.115);
    const fL = new THREE.Mesh(assets.rabbitGeos.foreLeg, coat);
    this.primaryCoatMeshes.push(fL);
    this.legFL.add(fL);
    this.legFR.position.set(0.072, 0.14, 0.115);
    const fR = new THREE.Mesh(assets.rabbitGeos.foreLeg, coat);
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

    this.bodyPivot.add(torso, belly, this.tailPivot, this.headPivot, this.legFL, this.legFR, this.legBL, this.legBR);
  }

  private buildWolf(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.05);
    const coat = assets.wolfCoatMats[0];
    const torso = new THREE.Mesh(assets.wolfGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);
    const ruff = new THREE.Mesh(assets.wolfGeos.ruff, assets.wolfRuffMat);
    ruff.castShadow = cast;

    this.tailPivot.position.set(0, 0.6, -0.45);
    const tail = new THREE.Mesh(assets.wolfGeos.tail, coat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.66, 0.35);
    const head = new THREE.Mesh(assets.wolfGeos.head, coat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.wolfGeos.snout, assets.wolfRuffMat),
      new THREE.Mesh(assets.wolfGeos.nose, assets.hoofDarkMat),
      new THREE.Mesh(assets.wolfGeos.eyes, assets.wolfEyeMat),
    );

    this.buildQuadrupedLegs(
      assets.wolfGeos.frontLeg,
      assets.wolfGeos.hindLeg,
      assets.wolfGeos.paw,
      coat,
      assets.wolfRuffMat,
      cast,
      0.115,
      0.25,
      0.12,
      -0.28,
      0.48,
    );
    this.bodyPivot.add(torso, ruff, this.tailPivot, this.headPivot);
  }

  private buildDog(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.92);
    const coat = assets.dogCoatMats[0];
    const torso = new THREE.Mesh(assets.dogGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const chestMark = new THREE.Mesh(assets.dogGeos.chestMark, assets.dogChestMat);
    chestMark.castShadow = cast;

    this.tailPivot.position.set(0, 0.54, -0.36);
    const tail = new THREE.Mesh(assets.dogGeos.tail, coat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.58, 0.31);
    const head = new THREE.Mesh(assets.dogGeos.head, coat);
    head.castShadow = cast;
    const ears = new THREE.Mesh(assets.dogGeos.ears, coat);
    ears.castShadow = cast;
    this.primaryCoatMeshes.push(head, ears);
    this.headPivot.add(
      head,
      ears,
      new THREE.Mesh(assets.dogGeos.snout, assets.dogChestMat),
      new THREE.Mesh(assets.dogGeos.nose, assets.hoofDarkMat),
      new THREE.Mesh(assets.dogGeos.eyes, assets.dogEyeMat),
    );

    const collarBand = new THREE.Mesh(assets.dogGeos.collarBand, assets.dogCollarMat);
    const collarTag = new THREE.Mesh(assets.dogGeos.collarTag, assets.saddleMetalMat);
    this.collarGroup.add(collarBand, collarTag);
    this.collarGroup.visible = false;

    this.buildQuadrupedLegs(
      assets.dogGeos.frontLeg,
      assets.dogGeos.hindLeg,
      assets.dogGeos.paw,
      coat,
      assets.dogChestMat,
      cast,
      0.105,
      0.23,
      0.11,
      -0.25,
      0.42,
    );
    this.bodyPivot.add(torso, chestMark, this.collarGroup, this.tailPivot, this.headPivot);
  }

  private buildBear(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.85);
    const coat = assets.bearCoatMats[0];
    const torso = new THREE.Mesh(assets.bearGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.82, -0.68);
    const tail = new THREE.Mesh(assets.bearGeos.tail, coat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.86, 0.54);
    const head = new THREE.Mesh(assets.bearGeos.head, coat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.bearGeos.snout, assets.bearSnoutMat),
      new THREE.Mesh(assets.bearGeos.noseAndEyes, assets.hoofDarkMat),
    );

    this.buildQuadrupedLegs(
      assets.bearGeos.frontLeg,
      assets.bearGeos.hindLeg,
      assets.bearGeos.claws,
      coat,
      assets.deerAntlerMat,
      cast,
      0.23,
      0.34,
      0.23,
      -0.38,
      0.56,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildPolarBear(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.95);
    const coat = assets.polarBearMats[0];
    const torso = new THREE.Mesh(assets.polarBearGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.84, -0.74);
    const tail = new THREE.Mesh(assets.polarBearGeos.tail, coat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.9, 0.58);
    const head = new THREE.Mesh(assets.polarBearGeos.head, coat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.polarBearGeos.noseAndEyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.polarBearGeos.frontLeg,
      assets.polarBearGeos.hindLeg,
      assets.polarBearGeos.claws,
      coat,
      assets.hoofDarkMat,
      cast,
      0.23,
      0.36,
      0.23,
      -0.39,
      0.58,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildFox(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.8);
    const coat = assets.foxCoatMats[0];
    const mask = assets.foxMaskMats[0];

    const torso = new THREE.Mesh(assets.foxGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const ruff = new THREE.Mesh(assets.foxGeos.chestRuff, mask);
    this.accentCoatMeshes.push(ruff);

    this.tailPivot.position.set(0, 0.35, -0.32);
    const tail = new THREE.Mesh(assets.foxGeos.tail, coat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    const tailTip = new THREE.Mesh(assets.foxGeos.tailTip, mask);
    this.accentCoatMeshes.push(tailTip);
    this.tailPivot.add(tail, tailTip);

    this.headPivot.position.set(0, 0.42, 0.25);
    const skull = new THREE.Mesh(assets.foxGeos.skull, coat);
    skull.castShadow = cast;
    this.primaryCoatMeshes.push(skull);

    const regEars = new THREE.Mesh(assets.foxGeos.regularEars, coat);
    this.primaryCoatMeshes.push(regEars);
    this.antlersGroup.add(regEars);

    const fenEars = new THREE.Mesh(assets.foxGeos.fennecEars, coat);
    this.primaryCoatMeshes.push(fenEars);
    this.altHornsGroup.add(fenEars);
    this.altHornsGroup.visible = false;

    const snoutMask = new THREE.Mesh(assets.foxGeos.snoutMask, mask);
    this.accentCoatMeshes.push(snoutMask);
    this.headPivot.add(
      skull,
      this.antlersGroup,
      this.altHornsGroup,
      snoutMask,
      new THREE.Mesh(assets.foxGeos.noseAndEyes, assets.hoofDarkMat),
    );

    this.buildQuadrupedLegs(
      assets.foxGeos.leg,
      assets.foxGeos.leg,
      assets.foxGeos.paw,
      coat,
      assets.hoofDarkMat,
      cast,
      0.082,
      0.18,
      0.085,
      -0.2,
      0.28,
    );
    this.bodyPivot.add(torso, ruff, this.tailPivot, this.headPivot);
  }

  private buildBoar(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.1);
    const coat = assets.boarCoatMats[0];
    const torso = new THREE.Mesh(assets.boarGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);
    const mane = new THREE.Mesh(assets.boarGeos.mane, assets.hoofDarkMat);
    mane.castShadow = cast;

    this.tailPivot.position.set(0, 0.48, -0.45);
    const tail = new THREE.Mesh(assets.boarGeos.tail, coat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.5, 0.44);
    const head = new THREE.Mesh(assets.boarGeos.head, coat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.boarGeos.snout, assets.boarSnoutMat),
      new THREE.Mesh(assets.boarGeos.tusks, assets.deerAntlerMat),
      new THREE.Mesh(assets.boarGeos.eyes, assets.hoofDarkMat),
    );

    this.buildQuadrupedLegs(
      assets.boarGeos.leg,
      assets.boarGeos.leg,
      assets.boarGeos.hoof,
      coat,
      assets.hoofDarkMat,
      cast,
      0.14,
      0.24,
      0.14,
      -0.25,
      0.32,
    );
    this.bodyPivot.add(torso, mane, this.tailPivot, this.headPivot);
  }

  private buildGoat(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.0);
    const coat = assets.goatCoatMats[0];
    const torso = new THREE.Mesh(assets.goatGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.62, -0.43);
    const tail = new THREE.Mesh(assets.goatGeos.tail, coat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.72, 0.36);
    const head = new THREE.Mesh(assets.goatGeos.head, coat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const beard = new THREE.Mesh(assets.goatGeos.beard, coat);
    this.primaryCoatMeshes.push(beard);

    const stdHorns = new THREE.Mesh(assets.goatGeos.horns, assets.goatHornMat);
    stdHorns.castShadow = cast;
    this.antlersGroup.add(stdHorns);
    const ibexHorns = new THREE.Mesh(assets.goatGeos.ibexHorns, assets.goatHornMat);
    ibexHorns.castShadow = cast;
    this.altHornsGroup.add(ibexHorns);
    this.altHornsGroup.visible = false;

    this.headPivot.add(
      head,
      beard,
      this.antlersGroup,
      this.altHornsGroup,
      new THREE.Mesh(assets.goatGeos.eyes, assets.hoofDarkMat),
    );

    this.buildQuadrupedLegs(
      assets.goatGeos.leg,
      assets.goatGeos.leg,
      assets.goatGeos.hoof,
      coat,
      assets.hoofDarkMat,
      cast,
      0.125,
      0.26,
      0.125,
      -0.26,
      0.44,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildSquirrel(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.36);
    const coat = assets.squirrelCoatMats[0];
    const torso = new THREE.Mesh(assets.squirrelGeos.torso, coat);
    torso.castShadow = cast;
    this.primaryCoatMeshes.push(torso);
    const belly = new THREE.Mesh(assets.squirrelGeos.belly, assets.deerBellyMat);

    this.tailPivot.position.set(0, 0.13, -0.15);
    const tail = new THREE.Mesh(assets.squirrelGeos.tail, coat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.16, 0.1);
    const head = new THREE.Mesh(assets.squirrelGeos.head, coat);
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.squirrelGeos.noseAndEyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.squirrelGeos.leg,
      assets.squirrelGeos.leg,
      null,
      coat,
      null,
      cast,
      0.045,
      0.075,
      0.055,
      -0.085,
      0.095,
    );
    this.bodyPivot.add(torso, belly, this.tailPivot, this.headPivot);
  }

  private buildCow(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.7);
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
    const head = new THREE.Mesh(assets.cowGeos.head, headMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.cowGeos.muzzle, assets.cowUdderMat),
      new THREE.Mesh(assets.cowGeos.horns, assets.deerAntlerMat),
      new THREE.Mesh(assets.cowGeos.eyes, assets.hoofDarkMat),
    );

    this.buildQuadrupedLegs(
      assets.cowGeos.frontLeg,
      assets.cowGeos.hindLeg,
      assets.cowGeos.hoof,
      headMat,
      assets.hoofDarkMat,
      cast,
      0.19,
      0.44,
      0.19,
      -0.44,
      0.64,
      false,
    );
    this.bodyPivot.add(torso, udder, this.tailPivot, this.headPivot);
  }

  private buildSheep(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.05);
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
    const head = new THREE.Mesh(assets.sheepGeos.head, faceMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);
    const woolCap = new THREE.Mesh(assets.sheepGeos.woolCap, woolMat);
    this.primaryCoatMeshes.push(woolCap);
    this.headPivot.add(head, woolCap, new THREE.Mesh(assets.sheepGeos.eyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.sheepGeos.leg,
      assets.sheepGeos.leg,
      assets.sheepGeos.hoof,
      faceMat,
      assets.hoofDarkMat,
      cast,
      0.14,
      0.27,
      0.14,
      -0.27,
      0.42,
      false,
    );
    this.bodyPivot.add(fleece, this.tailPivot, this.headPivot);
  }

  private buildChicken(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.45);
    const featherMat = assets.chickenFeatherMats[0];
    const body = new THREE.Mesh(assets.chickenGeos.body, featherMat);
    body.castShadow = cast;
    body.receiveShadow = true;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.34, 0.15);
    const head = new THREE.Mesh(assets.chickenGeos.head, featherMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.chickenGeos.combAndWattles, assets.chickenCombMat),
      new THREE.Mesh(assets.chickenGeos.beak, assets.birdBeakMat),
      new THREE.Mesh(assets.chickenGeos.eyes, assets.hoofDarkMat),
    );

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

    this.bodyPivot.add(body, this.headPivot, this.tailPivot, this.wingL, this.wingR, this.legFL, this.legFR);
  }

  private buildBird(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.38);
    const bodyMat = assets.birdSongMats[0];
    const wingMat = assets.birdWingMats[0];

    const body = new THREE.Mesh(assets.birdGeos.body, bodyMat);
    body.castShadow = cast;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.23, 0.11);
    const head = new THREE.Mesh(assets.birdGeos.head, bodyMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.birdGeos.beak, assets.birdBeakMat),
      new THREE.Mesh(assets.birdGeos.eyes, assets.hoofDarkMat),
    );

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

    this.bodyPivot.add(body, this.headPivot, this.tailPivot, this.wingL, this.wingR, this.legFL, this.legFR);
  }

  private buildEagle(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.95);
    const bodyMat = assets.eagleBodyMats[0];
    const headMat = assets.eagleHeadMats[0];

    const body = new THREE.Mesh(assets.eagleGeos.body, bodyMat);
    body.castShadow = cast;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.44, 0.24);
    const head = new THREE.Mesh(assets.eagleGeos.head, headMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.eagleGeos.beak, assets.birdBeakMat),
      new THREE.Mesh(assets.eagleGeos.eyes, assets.wolfEyeMat),
    );

    this.tailPivot.position.set(0, 0.28, -0.32);
    const tail = new THREE.Mesh(assets.eagleGeos.tail, headMat);
    this.accentCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.wingL.position.set(-0.13, 0.36, 0.08);
    const wl = new THREE.Mesh(assets.eagleGeos.wingL, bodyMat);
    wl.castShadow = cast;
    this.primaryCoatMeshes.push(wl);
    this.wingL.add(wl);

    this.wingR.position.set(0.13, 0.36, 0.08);
    const wr = new THREE.Mesh(assets.eagleGeos.wingR, bodyMat);
    wr.castShadow = cast;
    this.primaryCoatMeshes.push(wr);
    this.wingR.add(wr);

    this.legFL.position.set(-0.075, 0.23, -0.02);
    this.legFL.add(new THREE.Mesh(assets.eagleGeos.leg, assets.birdBeakMat));
    this.legFR.position.set(0.075, 0.23, -0.02);
    this.legFR.add(new THREE.Mesh(assets.eagleGeos.leg, assets.birdBeakMat));

    this.bodyPivot.add(body, this.headPivot, this.tailPivot, this.wingL, this.wingR, this.legFL, this.legFR);
  }

  private buildDuck(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.56);
    const bodyMat = assets.duckBodyMats[0];
    const headMat = assets.duckHeadMats[0];

    const body = new THREE.Mesh(assets.duckGeos.body, bodyMat);
    body.castShadow = cast;
    body.receiveShadow = true;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.22, 0.17);
    const head = new THREE.Mesh(assets.duckGeos.headAndNeck, headMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);
    this.headPivot.add(
      head,
      new THREE.Mesh(assets.duckGeos.bill, assets.birdBeakMat),
      new THREE.Mesh(assets.duckGeos.eyes, assets.hoofDarkMat),
    );

    this.tailPivot.position.set(0, 0.17, -0.25);
    const tail = new THREE.Mesh(assets.duckGeos.tail, bodyMat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.wingL.position.set(-0.14, 0.19, 0.04);
    const wl = new THREE.Mesh(assets.duckGeos.wingL, bodyMat);
    wl.castShadow = cast;
    this.primaryCoatMeshes.push(wl);
    this.wingL.add(wl);

    this.wingR.position.set(0.14, 0.19, 0.04);
    const wr = new THREE.Mesh(assets.duckGeos.wingR, bodyMat);
    wr.castShadow = cast;
    this.primaryCoatMeshes.push(wr);
    this.wingR.add(wr);

    this.legFL.position.set(-0.06, 0.09, 0);
    this.legFL.add(new THREE.Mesh(assets.duckGeos.leg, assets.birdBeakMat));
    this.legFR.position.set(0.06, 0.09, 0);
    this.legFR.add(new THREE.Mesh(assets.duckGeos.leg, assets.birdBeakMat));

    this.bodyPivot.add(body, this.headPivot, this.tailPivot, this.wingL, this.wingR, this.legFL, this.legFR);
  }

  private buildFrog(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.38);
    const bodyMat = assets.frogBodyMats[0];
    const body = new THREE.Mesh(assets.frogGeos.body, bodyMat);
    body.castShadow = cast;
    this.primaryCoatMeshes.push(body);
    const belly = new THREE.Mesh(assets.frogGeos.belly, assets.frogBellyMat);
    const eyes = new THREE.Mesh(assets.frogGeos.eyes, assets.wolfEyeMat);

    this.legFL.position.set(-0.085, 0.085, 0.09);
    const fl = new THREE.Mesh(assets.frogGeos.foreLeg, bodyMat);
    this.primaryCoatMeshes.push(fl);
    this.legFL.add(fl);
    this.legFR.position.set(0.085, 0.085, 0.09);
    const fr = new THREE.Mesh(assets.frogGeos.foreLeg, bodyMat);
    this.primaryCoatMeshes.push(fr);
    this.legFR.add(fr);

    this.legBL.position.set(-0.115, 0.085, -0.09);
    const bl = new THREE.Mesh(assets.frogGeos.hindLeg, bodyMat);
    this.primaryCoatMeshes.push(bl);
    this.legBL.add(bl);
    this.legBR.position.set(0.115, 0.085, -0.09);
    const br = new THREE.Mesh(assets.frogGeos.hindLeg, bodyMat);
    this.primaryCoatMeshes.push(br);
    this.legBR.add(br);

    this.bodyPivot.add(body, belly, eyes, this.legFL, this.legFR, this.legBL, this.legBR);
  }

  private buildTurtle(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.72);
    const shellMat = assets.turtleShellMats[0];
    const skinMat = assets.turtleSkinMats[0];

    const shell = new THREE.Mesh(assets.turtleGeos.shell, shellMat);
    shell.castShadow = cast;
    shell.receiveShadow = true;
    this.primaryCoatMeshes.push(shell);
    const plastron = new THREE.Mesh(assets.turtleGeos.plastron, assets.frogBellyMat);

    this.headPivot.position.set(0, 0.13, 0.27);
    const head = new THREE.Mesh(assets.turtleGeos.head, skinMat);
    head.castShadow = cast;
    this.accentCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.turtleGeos.eyes, assets.hoofDarkMat));

    this.tailPivot.position.set(0, 0.1, -0.29);
    const tail = new THREE.Mesh(assets.turtleGeos.tail, skinMat);
    this.accentCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.buildQuadrupedLegs(
      assets.turtleGeos.leg,
      assets.turtleGeos.leg,
      null,
      skinMat,
      null,
      cast,
      0.19,
      0.18,
      0.19,
      -0.18,
      0.09,
      false,
    );
    this.bodyPivot.add(shell, plastron, this.headPivot, this.tailPivot);
  }

  private buildCrocodile(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(2.1);
    const skinMat = assets.crocBodyMats[0];
    const torso = new THREE.Mesh(assets.crocGeos.torso, skinMat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);
    const scutes = new THREE.Mesh(assets.crocGeos.scutes, assets.crocScuteMat);
    scutes.castShadow = cast;

    this.headPivot.position.set(0, 0.23, 0.58);
    const head = new THREE.Mesh(assets.crocGeos.head, skinMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.crocGeos.teethAndEyes, assets.deerAntlerMat));

    this.tailPivot.position.set(0, 0.21, -0.66);
    const tailBase = new THREE.Mesh(assets.crocGeos.tailBase, skinMat);
    tailBase.castShadow = cast;
    this.primaryCoatMeshes.push(tailBase);
    const tailTipPivot = new THREE.Group();
    tailTipPivot.position.set(0, 0, -0.62);
    const tailTip = new THREE.Mesh(assets.crocGeos.tailTip, skinMat);
    tailTip.castShadow = cast;
    this.primaryCoatMeshes.push(tailTip);
    tailTipPivot.add(tailTip);
    this.extraGroups.push(tailTipPivot);
    this.tailPivot.add(tailBase, tailTipPivot);

    this.buildQuadrupedLegs(
      assets.crocGeos.leg,
      assets.crocGeos.leg,
      null,
      skinMat,
      null,
      cast,
      0.24,
      0.42,
      0.25,
      -0.42,
      0.18,
    );
    this.bodyPivot.add(torso, scutes, this.headPivot, this.tailPivot);
  }

  private buildCamel(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.9);
    const coat = assets.camelCoatMats[0];
    const torso = new THREE.Mesh(assets.camelGeos.torsoAndHump, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 1.24, -0.68);
    const tail = new THREE.Mesh(assets.camelGeos.tail, coat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 1.2, 0.62);
    const nh = new THREE.Mesh(assets.camelGeos.neckAndHead, coat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    this.headPivot.add(nh, new THREE.Mesh(assets.camelGeos.eyesAndNostrils, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.camelGeos.frontLeg,
      assets.camelGeos.hindLeg,
      assets.camelGeos.footPad,
      coat,
      assets.hoofDarkMat,
      cast,
      0.2,
      0.45,
      0.2,
      -0.46,
      1.06,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildScorpion(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.75);
    const mat = assets.scorpionMats[0];
    const body = new THREE.Mesh(assets.scorpionGeos.body, mat);
    body.castShadow = cast;
    this.primaryCoatMeshes.push(body);

    const pincersPivot = new THREE.Group();
    const pincers = new THREE.Mesh(assets.scorpionGeos.pincers, mat);
    pincers.castShadow = cast;
    this.primaryCoatMeshes.push(pincers);
    pincersPivot.add(pincers);
    this.extraGroups.push(pincersPivot);

    const legsL = new THREE.Mesh(assets.scorpionGeos.legsL, mat);
    this.primaryCoatMeshes.push(legsL);
    this.legFL.add(legsL);
    const legsR = new THREE.Mesh(assets.scorpionGeos.legsR, mat);
    this.primaryCoatMeshes.push(legsR);
    this.legFR.add(legsR);

    this.tailPivot.position.set(0, 0.12, -0.25);
    const tail = new THREE.Mesh(assets.scorpionGeos.tail, mat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    const stinger = new THREE.Mesh(assets.scorpionGeos.stinger, assets.hoofDarkMat);
    this.tailPivot.add(tail, stinger);

    this.bodyPivot.add(body, pincersPivot, this.legFL, this.legFR, this.tailPivot);
  }

  private buildSnake(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.85);
    const mat = assets.snakeMats[0];

    this.headPivot.position.set(0, 0, 0.35);
    const head = new THREE.Mesh(assets.snakeGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.snakeGeos.eyes, assets.wolfEyeMat));

    const segDefs: Array<[THREE.BufferGeometry, number]> = [
      [assets.snakeGeos.seg0, 0.34],
      [assets.snakeGeos.seg1, -0.26],
      [assets.snakeGeos.seg2, -0.28],
      [assets.snakeGeos.seg3, -0.28],
      [assets.snakeGeos.seg4, -0.26],
    ];
    let parentGroup = this.bodyPivot;
    for (let i = 0; i < segDefs.length; i++) {
      const segGroup = new THREE.Group();
      segGroup.position.set(0, 0, segDefs[i][1]);
      const segMesh = new THREE.Mesh(segDefs[i][0], mat);
      segMesh.castShadow = cast;
      this.primaryCoatMeshes.push(segMesh);
      segGroup.add(segMesh);
      parentGroup.add(segGroup);
      this.extraGroups.push(segGroup);
      parentGroup = segGroup;
    }

    this.bodyPivot.add(this.headPivot);
  }

  private buildLizard(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.62);
    const mat = assets.lizardMats[0];
    const torso = new THREE.Mesh(assets.lizardGeos.torso, mat);
    torso.castShadow = cast;
    this.primaryCoatMeshes.push(torso);

    this.headPivot.position.set(0, 0.1, 0.19);
    const head = new THREE.Mesh(assets.lizardGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.lizardGeos.eyes, assets.hoofDarkMat));

    this.tailPivot.position.set(0, 0.09, -0.21);
    const tail = new THREE.Mesh(assets.lizardGeos.tail, mat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.buildQuadrupedLegs(
      assets.lizardGeos.legL,
      assets.lizardGeos.legL,
      null,
      mat,
      null,
      cast,
      0.08,
      0.13,
      0.08,
      -0.14,
      0.085,
    );
    // Replace right legs with right-hand sprawl geometry
    this.legFR.clear();
    const fr = new THREE.Mesh(assets.lizardGeos.legR, mat);
    this.primaryCoatMeshes.push(fr);
    this.legFR.add(fr);
    this.legBR.clear();
    const br = new THREE.Mesh(assets.lizardGeos.legR, mat);
    this.primaryCoatMeshes.push(br);
    this.legBR.add(br);

    this.bodyPivot.add(torso, this.headPivot, this.tailPivot);
  }

  private buildFish(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.visible = false;
    const bodyMat = assets.fishBodyMats[0];
    const finMat = assets.fishFinMats[0];

    const body = new THREE.Mesh(assets.fishGeos.body, bodyMat);
    body.castShadow = cast;
    this.primaryCoatMeshes.push(body);

    const fins = new THREE.Mesh(assets.fishGeos.fins, finMat);
    this.accentCoatMeshes.push(fins);

    this.tailPivot.position.set(0, 0, -0.22);
    const tailFin = new THREE.Mesh(assets.fishGeos.tailFin, finMat);
    this.accentCoatMeshes.push(tailFin);
    this.tailPivot.add(tailFin);

    const eyes = new THREE.Mesh(assets.fishGeos.eyes, assets.hoofDarkMat);
    this.bodyPivot.add(body, fins, eyes, this.tailPivot);
  }

  private buildEquine(
    assets: WildlifeSharedAssets,
    cast: boolean,
    kind: 'horse' | 'pony' | 'donkey' | 'mule' | 'zebra',
    geos: EquineGeometries,
  ): void {
    const legHeight = kind === 'pony' ? 0.66 : kind === 'donkey' ? 0.68 : kind === 'zebra' ? 0.84 : kind === 'mule' ? 0.78 : 0.88;
    const bodyY = legHeight + 0.16;
    const mat =
      kind === 'horse'
        ? assets.horseCoatMats[0]
        : kind === 'pony'
          ? assets.ponyCoatMats[0]
          : kind === 'donkey'
            ? assets.donkeyCoatMats[0]
            : kind === 'mule'
              ? assets.muleCoatMats[0]
              : assets.zebraCoatMats[0];
    this.shadowMesh.scale.setScalar(kind === 'pony' ? 1.35 : 1.75);

    const torso = new THREE.Mesh(geos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, bodyY + 0.08, -0.74);
    const tail = new THREE.Mesh(geos.tail, kind === 'zebra' ? assets.hoofDarkMat : assets.horseManeMat);
    tail.castShadow = cast;
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, bodyY + 0.14, 0.58);
    const nh = new THREE.Mesh(geos.neckAndHead, mat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    const mane = new THREE.Mesh(geos.mane, assets.horseManeMat);
    mane.castShadow = cast;
    const muzzle = new THREE.Mesh(geos.muzzle, assets.hoofDarkMat);
    const eyes = new THREE.Mesh(geos.eyes, assets.hoofDarkMat);
    this.headPivot.add(nh, mane, muzzle, eyes);

    this.buildQuadrupedLegs(
      geos.frontLeg,
      geos.hindLeg,
      geos.hoof,
      mat,
      assets.hoofDarkMat,
      cast,
      0.16,
      0.48,
      0.165,
      -0.52,
      legHeight,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildDromedary(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.85);
    const coat = assets.dromedaryCoatMats[0];
    const torso = new THREE.Mesh(assets.dromedaryGeos.torso, coat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 1.24, -0.64);
    const tail = new THREE.Mesh(assets.dromedaryGeos.tail, coat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 1.22, 0.56);
    const nh = new THREE.Mesh(assets.dromedaryGeos.neckAndHead, coat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    this.headPivot.add(nh, new THREE.Mesh(assets.dromedaryGeos.noseAndEyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.dromedaryGeos.leg,
      assets.dromedaryGeos.leg,
      assets.dromedaryGeos.footPad,
      coat,
      assets.hoofDarkMat,
      cast,
      0.19,
      0.44,
      0.19,
      -0.44,
      1.08,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildDraftBovine(
    assets: WildlifeSharedAssets,
    cast: boolean,
    kind: 'ox' | 'musk_ox' | 'bull' | 'water_buffalo',
    geos: DraftBovineGeometries,
  ): void {
    const isMusk = kind === 'musk_ox';
    const mat =
      kind === 'ox'
        ? assets.oxCoatMats[0]
        : kind === 'musk_ox'
          ? assets.muskOxCoatMats[0]
          : kind === 'bull'
            ? assets.bullCoatMats[0]
            : assets.buffaloCoatMats[0];
    this.shadowMesh.scale.setScalar(1.78);

    const torso = new THREE.Mesh(geos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, isMusk ? 0.84 : 0.98, -0.68);
    const tail = new THREE.Mesh(geos.tail, mat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, isMusk ? 0.88 : 1.04, 0.62);
    const head = new THREE.Mesh(geos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const horns = new THREE.Mesh(
      geos.horns,
      kind === 'water_buffalo' || kind === 'musk_ox' ? assets.hoofDarkMat : assets.goatHornMat,
    );
    horns.castShadow = cast;
    this.headPivot.add(
      head,
      new THREE.Mesh(geos.muzzle, assets.hoofDarkMat),
      horns,
      new THREE.Mesh(geos.eyes, assets.hoofDarkMat),
    );

    const legHeight = isMusk ? 0.56 : 0.68;
    this.buildQuadrupedLegs(
      geos.frontLeg,
      geos.hindLeg,
      geos.hoof,
      mat,
      assets.hoofDarkMat,
      cast,
      0.22,
      0.46,
      0.22,
      -0.46,
      legHeight,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildCervidHorned(
    assets: WildlifeSharedAssets,
    cast: boolean,
    kind: 'elk' | 'moose' | 'ibex' | 'antelope' | 'gazelle',
    geos: CervidHornedGeometries,
  ): void {
    const legHeight = kind === 'moose' ? 1.05 : kind === 'elk' ? 0.92 : kind === 'ibex' ? 0.52 : kind === 'gazelle' ? 0.68 : 0.78;
    const bodyY = legHeight + 0.12;
    const lenScale = kind === 'moose' ? 1.25 : kind === 'elk' ? 1.15 : kind === 'ibex' ? 0.85 : kind === 'gazelle' ? 0.86 : 0.95;
    const mat =
      kind === 'elk'
        ? assets.elkCoatMats[0]
        : kind === 'moose'
          ? assets.mooseCoatMats[0]
          : kind === 'ibex'
            ? assets.ibexCoatMats[0]
            : kind === 'antelope'
              ? assets.antelopeCoatMats[0]
              : assets.gazelleCoatMats[0];
    this.shadowMesh.scale.setScalar(kind === 'moose' ? 1.95 : kind === 'elk' ? 1.65 : 1.2);

    const torso = new THREE.Mesh(geos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const patch = new THREE.Mesh(
      geos.ruffOrPatch,
      kind === 'moose' ? assets.hoofDarkMat : assets.deerBellyMat,
    );

    this.tailPivot.position.set(0, bodyY + 0.04, -0.6 * lenScale);
    this.tailPivot.add(new THREE.Mesh(geos.tail, assets.deerBellyMat));

    this.headPivot.position.set(0, bodyY + 0.08, 0.46 * lenScale);
    const nh = new THREE.Mesh(geos.neckAndHead, mat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    const horns = new THREE.Mesh(
      geos.hornsOrAntlers,
      kind === 'elk' || kind === 'moose' ? assets.deerAntlerMat : assets.hoofDarkMat,
    );
    horns.castShadow = cast;
    this.headPivot.add(
      nh,
      horns,
      new THREE.Mesh(geos.noseAndEyes, assets.hoofDarkMat),
    );

    this.buildQuadrupedLegs(
      geos.frontLeg,
      geos.hindLeg,
      geos.hoof,
      mat,
      assets.hoofDarkMat,
      cast,
      kind === 'moose' ? 0.19 : 0.145,
      0.38 * lenScale,
      kind === 'moose' ? 0.19 : 0.145,
      -0.4 * lenScale,
      legHeight,
    );
    this.bodyPivot.add(torso, patch, this.tailPivot, this.headPivot);
  }

  private buildElephant(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(2.85);
    const mat = assets.elephantCoatMats[0];
    const torso = new THREE.Mesh(assets.elephantGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 1.54, -1.14);
    const tail = new THREE.Mesh(assets.elephantGeos.tail, mat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 1.72, 0.88);
    const head = new THREE.Mesh(assets.elephantGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const ears = new THREE.Mesh(assets.elephantGeos.ears, mat);
    ears.castShadow = cast;
    this.primaryCoatMeshes.push(ears);

    const trunkPivot = new THREE.Group();
    const trunk = new THREE.Mesh(assets.elephantGeos.trunk, mat);
    trunk.castShadow = cast;
    this.primaryCoatMeshes.push(trunk);
    trunkPivot.add(trunk);
    this.extraGroups.push(trunkPivot);

    const tusks = new THREE.Mesh(assets.elephantGeos.tusks, assets.ivoryTuskMat);
    tusks.castShadow = cast;
    const eyes = new THREE.Mesh(assets.elephantGeos.eyes, assets.hoofDarkMat);
    this.headPivot.add(head, ears, trunkPivot, tusks, eyes);

    this.buildQuadrupedLegs(
      assets.elephantGeos.leg,
      assets.elephantGeos.leg,
      null,
      mat,
      null,
      cast,
      0.42,
      0.62,
      0.42,
      -0.7,
      1.16,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildGiraffe(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.85);
    const mat = assets.giraffeCoatMats[0];
    const torso = new THREE.Mesh(assets.giraffeGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 1.56, -0.7);
    const tail = new THREE.Mesh(assets.giraffeGeos.tail, mat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 1.86, 0.56);
    const nh = new THREE.Mesh(assets.giraffeGeos.neckAndHead, mat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    this.headPivot.add(nh, new THREE.Mesh(assets.giraffeGeos.ossiconesAndEyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.giraffeGeos.leg,
      assets.giraffeGeos.leg,
      assets.giraffeGeos.hoof,
      mat,
      assets.hoofDarkMat,
      cast,
      0.18,
      0.44,
      0.18,
      -0.48,
      1.48,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildRhino(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(2.35);
    const mat = assets.rhinoCoatMats[0];
    const torso = new THREE.Mesh(assets.rhinoGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.94, -0.9);
    const tail = new THREE.Mesh(assets.rhinoGeos.tail, mat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.98, 0.84);
    const head = new THREE.Mesh(assets.rhinoGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const horns = new THREE.Mesh(assets.rhinoGeos.horns, assets.goatHornMat);
    horns.castShadow = cast;
    this.headPivot.add(head, horns, new THREE.Mesh(assets.rhinoGeos.eyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.rhinoGeos.leg,
      assets.rhinoGeos.leg,
      null,
      mat,
      null,
      cast,
      0.3,
      0.56,
      0.3,
      -0.56,
      0.58,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildHippo(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(2.3);
    const mat = assets.hippoCoatMats[0];
    const torso = new THREE.Mesh(assets.hippoGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.72, -0.88);
    const tail = new THREE.Mesh(assets.hippoGeos.tail, mat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.74, 0.7);
    const head = new THREE.Mesh(assets.hippoGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.hippoGeos.eyesAndEars, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.hippoGeos.leg,
      assets.hippoGeos.leg,
      null,
      mat,
      null,
      cast,
      0.32,
      0.48,
      0.32,
      -0.52,
      0.44,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildKangaroo(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(1.05);
    const mat = assets.kangarooCoatMats[0];
    const torso = new THREE.Mesh(assets.kangarooGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    const belly = new THREE.Mesh(assets.kangarooGeos.bellyAndPouch, assets.deerBellyMat);

    this.tailPivot.position.set(0, 0.42, -0.2);
    const tail = new THREE.Mesh(assets.kangarooGeos.tail, mat);
    tail.castShadow = cast;
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 1.18, 0.2);
    const head = new THREE.Mesh(assets.kangarooGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    this.headPivot.add(head, new THREE.Mesh(assets.kangarooGeos.noseAndEyes, assets.hoofDarkMat));

    this.legFL.position.set(-0.12, 0.88, 0.16);
    const fl = new THREE.Mesh(assets.kangarooGeos.foreArm, mat);
    this.primaryCoatMeshes.push(fl);
    this.legFL.add(fl);
    this.legFR.position.set(0.12, 0.88, 0.16);
    const fr = new THREE.Mesh(assets.kangarooGeos.foreArm, mat);
    this.primaryCoatMeshes.push(fr);
    this.legFR.add(fr);

    this.legBL.position.set(-0.16, 0.42, -0.02);
    const bl = new THREE.Mesh(assets.kangarooGeos.hindLeg, mat);
    bl.castShadow = cast;
    this.primaryCoatMeshes.push(bl);
    this.legBL.add(bl);
    this.legBR.position.set(0.16, 0.42, -0.02);
    const br = new THREE.Mesh(assets.kangarooGeos.hindLeg, mat);
    br.castShadow = cast;
    this.primaryCoatMeshes.push(br);
    this.legBR.add(br);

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

  private buildHare(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.58);
    const bodyMat = assets.hareCoatMats[0];
    const torso = new THREE.Mesh(assets.rabbitGeos.torso, bodyMat);
    torso.scale.set(0.95, 1.12, 1.14);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.16, -0.26);
    this.tailPivot.add(new THREE.Mesh(assets.rabbitGeos.tail, assets.rabbitTailMat));

    this.headPivot.position.set(0, 0.24, 0.18);
    const head = new THREE.Mesh(assets.rabbitGeos.head, bodyMat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const ears = new THREE.Mesh(assets.rabbitGeos.ears, bodyMat);
    ears.scale.set(1, 1.22, 1);
    ears.castShadow = cast;
    this.primaryCoatMeshes.push(ears);
    this.headPivot.add(
      head,
      ears,
      new THREE.Mesh(assets.rabbitGeos.noseAndEyes, assets.hoofDarkMat),
    );

    this.legFL.position.set(-0.075, 0.14, 0.12);
    const fl = new THREE.Mesh(assets.rabbitGeos.foreLeg, bodyMat);
    fl.scale.set(1, 1.15, 1);
    this.primaryCoatMeshes.push(fl);
    this.legFL.add(fl);
    this.legFR.position.set(0.075, 0.14, 0.12);
    const fr = new THREE.Mesh(assets.rabbitGeos.foreLeg, bodyMat);
    fr.scale.set(1, 1.15, 1);
    this.primaryCoatMeshes.push(fr);
    this.legFR.add(fr);

    this.legBL.position.set(-0.095, 0.14, -0.14);
    const bl = new THREE.Mesh(assets.rabbitGeos.hindLeg, bodyMat);
    bl.scale.set(1, 1.15, 1.1);
    this.primaryCoatMeshes.push(bl);
    this.legBL.add(bl);
    this.legBR.position.set(0.095, 0.14, -0.14);
    const br = new THREE.Mesh(assets.rabbitGeos.hindLeg, bodyMat);
    br.scale.set(1, 1.15, 1.1);
    this.primaryCoatMeshes.push(br);
    this.legBR.add(br);

    this.bodyPivot.add(
      torso,
      this.tailPivot,
      this.headPivot,
      this.legFL,
      this.legFR,
      this.legBL,
      this.legBR,
    );
  }

  private buildPig(assets: WildlifeSharedAssets, cast: boolean): void {
    this.shadowMesh.scale.setScalar(0.95);
    const mat = assets.pigCoatMats[0];
    const torso = new THREE.Mesh(assets.pigGeos.torso, mat);
    torso.castShadow = cast;
    torso.receiveShadow = true;
    this.primaryCoatMeshes.push(torso);

    this.tailPivot.position.set(0, 0.39, -0.42);
    const tail = new THREE.Mesh(assets.pigGeos.tail, mat);
    this.primaryCoatMeshes.push(tail);
    this.tailPivot.add(tail);

    this.headPivot.position.set(0, 0.39, 0.38);
    const head = new THREE.Mesh(assets.pigGeos.head, mat);
    head.castShadow = cast;
    this.primaryCoatMeshes.push(head);
    const snout = new THREE.Mesh(assets.pigGeos.snout, assets.cowUdderMat);
    this.headPivot.add(head, snout, new THREE.Mesh(assets.pigGeos.eyes, assets.hoofDarkMat));

    this.buildQuadrupedLegs(
      assets.pigGeos.leg,
      assets.pigGeos.leg,
      null,
      mat,
      null,
      cast,
      0.13,
      0.24,
      0.13,
      -0.28,
      0.22,
    );
    this.bodyPivot.add(torso, this.tailPivot, this.headPivot);
  }

  private buildWaterfowl(
    assets: WildlifeSharedAssets,
    cast: boolean,
    kind: 'goose' | 'swan',
    geos: WaterfowlGeometries,
  ): void {
    const mat = kind === 'goose' ? assets.gooseCoatMats[0] : assets.swanCoatMats[0];
    this.shadowMesh.scale.setScalar(kind === 'swan' ? 0.72 : 0.64);

    const body = new THREE.Mesh(geos.body, mat);
    body.castShadow = cast;
    body.receiveShadow = true;
    this.primaryCoatMeshes.push(body);

    this.headPivot.position.set(0, 0.25, 0.24);
    const nh = new THREE.Mesh(geos.neckAndHead, mat);
    nh.castShadow = cast;
    this.primaryCoatMeshes.push(nh);
    this.headPivot.add(
      nh,
      new THREE.Mesh(geos.beak, assets.birdBeakMat),
      new THREE.Mesh(geos.eyes, assets.hoofDarkMat),
    );

    this.wingL.position.set(-0.16, 0.24, 0.04);
    const wl = new THREE.Mesh(geos.wingL, mat);
    wl.castShadow = cast;
    this.primaryCoatMeshes.push(wl);
    this.wingL.add(wl);

    this.wingR.position.set(0.16, 0.24, 0.04);
    const wr = new THREE.Mesh(geos.wingR, mat);
    wr.castShadow = cast;
    this.primaryCoatMeshes.push(wr);
    this.wingR.add(wr);

    this.legFL.position.set(-0.07, 0.14, 0);
    this.legFL.add(new THREE.Mesh(geos.leg, assets.birdBeakMat));
    this.legFR.position.set(0.07, 0.14, 0);
    this.legFR.add(new THREE.Mesh(geos.leg, assets.birdBeakMat));

    this.bodyPivot.add(body, this.headPivot, this.wingL, this.wingR, this.legFL, this.legFR);
  }

  public updateAnimation(
    dt: number,
    elapsed: number,
    behaviorState: AnimalBehaviorState,
    speed: number,
    airborne: boolean,
    altitude: number,
    seedPhase: number,
    inWater = false,
    turnRate = 0,
    motion?: AnimalMotionTelemetry,
  ): void {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const blendDt = safeDt > 0 ? safeDt : 0.0001;

    // Death collapse animation
    if (behaviorState === 'dead') {
      const collapseY =
        this.species === 'elephant' || this.species === 'giraffe'
          ? 0.56
          : this.species === 'cow' ||
              this.species === 'deer' ||
              this.species === 'reindeer' ||
              this.species === 'bear' ||
              this.species === 'polar_bear' ||
              this.species === 'camel' ||
              this.species === 'dromedary' ||
              this.species === 'horse' ||
              this.species === 'zebra' ||
              this.species === 'mule' ||
              this.species === 'ox' ||
              this.species === 'musk_ox' ||
              this.species === 'bull' ||
              this.species === 'water_buffalo' ||
              this.species === 'elk' ||
              this.species === 'moose' ||
              this.species === 'rhinoceros' ||
              this.species === 'hippopotamus'
            ? 0.36
            : this.species === 'wolf' ||
                this.species === 'dog' ||
                this.species === 'sheep' ||
                this.species === 'goat' ||
                this.species === 'boar' ||
                this.species === 'pony' ||
                this.species === 'donkey' ||
                this.species === 'ibex' ||
                this.species === 'antelope' ||
                this.species === 'gazelle' ||
                this.species === 'kangaroo' ||
                this.species === 'pig'
              ? 0.22
              : 0.08;
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, Math.PI * 0.48, 10, blendDt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, 0.08, 10, blendDt);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, collapseY, 10, blendDt);
      this.shadowMesh.visible = false;
      return;
    }

    const def = getAnimalDefinition(this.species);
    const profile = getAnimalLocomotionProfile(this.species);
    const gait = profile.gaitProfile;
    const t = elapsed + seedPhase;
    const isNearLod = !motion || motion.lodTier === 'near';

    this.smoothedSpeed = THREE.MathUtils.damp(this.smoothedSpeed, speed, 14, blendDt);
    this.smoothedTurnRate = THREE.MathUtils.damp(this.smoothedTurnRate, turnRate, 11, blendDt);
    const effSpeed = this.smoothedSpeed;
    const effTurn = this.smoothedTurnRate;

    const animState = motion?.animationState;
    const isTransportControlled =
      behaviorState === 'mounted' ||
      behaviorState === 'led' ||
      behaviorState === 'pulling_cart';
    const isMoving =
      behaviorState === 'wander' ||
      behaviorState === 'flee' ||
      behaviorState === 'chase' ||
      behaviorState === 'swim' ||
      effSpeed > 0.14 ||
      (isTransportControlled && effSpeed > 0.12);

    const terrainPitch = motion ? motion.terrainPitch : 0;
    const terrainRoll = motion ? motion.terrainRoll : 0;
    const landComp = motion ? motion.landingCompression : 0;
    const jumpPhase = motion ? motion.jumpPhase : airborne ? 'airborne' : 'none';
    const jumpProg = motion ? motion.jumpPhaseProgress : 0;

    // Keep horse phase bounded to an exact multiple of 2*PI to prevent float drift during multi-minute runs
    if (this.species === 'horse' && this.phase > Math.PI * 2000) {
      this.phase %= Math.PI * 2;
    }
    // Keep camel/dromedary phase bounded to an exact multiple of 2*PI to prevent float drift on long treks
    if ((this.species === 'camel' || this.species === 'dromedary') && this.phase > Math.PI * 2000) {
      this.phase %= Math.PI * 2;
    }
    // Speed-locked stride phase (prevents foot sliding when scale/speed changes)
    const prevPhase = this.phase;
    const scaleFactor = Math.max(0.45, this.root.scale.x || 1);
    const strideLen = Math.max(0.38, profile.strideLength * scaleFactor);
    const strideHz = effSpeed > 0.08 ? effSpeed / strideLen : 0;

    // Update continuous pose blend weights
    this.wSleep = THREE.MathUtils.damp(this.wSleep, behaviorState === 'sleep' ? 1 : 0, 5.5, blendDt);
    this.wSit = THREE.MathUtils.damp(
      this.wSit,
      (behaviorState === 'sit' || animState === 'SIT') && !isMoving && !inWater ? 1 : 0,
      7.5,
      blendDt,
    );
    this.wExhausted = THREE.MathUtils.damp(this.wExhausted, behaviorState === 'exhausted' ? 1 : 0, 7.0, blendDt);
    this.wEat = THREE.MathUtils.damp(
      this.wEat,
      behaviorState === 'eat' || behaviorState === 'drink'
        ? (motion ? Math.max(0.18, motion.eatPhase || 1) : 1)
        : 0,
      8.0,
      blendDt,
    );
    this.wCart = THREE.MathUtils.damp(
      this.wCart,
      behaviorState === 'pulling_cart' ? 0.55 + Math.min(0.45, (motion?.cartPullLoad ?? 0) * 0.45) : 0,
      7.0,
      blendDt,
    );
    this.wAlert = THREE.MathUtils.damp(
      this.wAlert,
      behaviorState === 'alert' || animState === 'LOOK_AROUND' ? 1 : 0,
      7.5,
      blendDt,
    );
    this.wHurt = THREE.MathUtils.damp(
      this.wHurt,
      motion && motion.hurtTimer > 0.02 ? 1 : 0,
      20,
      blendDt,
    );
    this.wAttack = THREE.MathUtils.damp(
      this.wAttack,
      motion && motion.attackTimer > 0.02 ? 1 : 0,
      18,
      blendDt,
    );

    // 1. Fish (exclusively submerged underwater)
    if (this.species === 'fish') {
      this.shadowMesh.visible = false;
      const swimFreq = behaviorState === 'flee' ? 14.5 : effSpeed > 0.25 ? Math.max(4.5, strideHz * Math.PI * 2) : 3.8;
      this.phase += safeDt * swimFreq;
      this.bodyPivot.position.y = Math.sin(t * 2.1) * 0.04;
      this.bodyPivot.rotation.y = Math.sin(this.phase) * 0.09 + THREE.MathUtils.clamp(-effTurn * 0.08, -0.25, 0.25);
      this.bodyPivot.rotation.z = Math.sin(this.phase * 0.5) * 0.06 + THREE.MathUtils.clamp(-effTurn * 0.14, -0.26, 0.26);
      this.tailPivot.rotation.y = Math.sin(this.phase - 0.7) * (behaviorState === 'flee' ? 0.56 : 0.36);
      return;
    }

    this.shadowMesh.visible = !inWater;

    // 2. Flying Avians (Songbird, Eagle)
    if (this.species === 'bird' || this.species === 'eagle') {
      const isEagle = this.species === 'eagle';
      const targetBodyY = airborne ? altitude : -landComp * 0.05;
      this.smoothedBodyY = THREE.MathUtils.damp(this.smoothedBodyY, targetBodyY, 10, blendDt);
      this.bodyPivot.position.y = this.smoothedBodyY;
      const bank = airborne ? THREE.MathUtils.clamp(-effTurn * gait.turnBankFactor, -0.45, 0.45) : terrainRoll * 0.5;
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, bank, 10, blendDt);
      const baseShadow = isEagle ? 0.95 : 0.38;
      this.shadowMesh.scale.setScalar(airborne ? Math.max(0.22, baseShadow - altitude * 0.02) : baseShadow);

      if (airborne) {
        const flapFreq = isEagle
          ? behaviorState === 'flee'
            ? 8.5
            : 4.5
          : behaviorState === 'flee'
            ? 20
            : 14;
        const glideEnvelope = isEagle ? Math.max(0.18, 0.55 + 0.45 * Math.sin(t * 0.65)) : 1.0;
        const flap = Math.sin(t * flapFreq) * (isEagle ? 0.54 * glideEnvelope : 0.72);
        this.wingL.rotation.y = THREE.MathUtils.damp(this.wingL.rotation.y, 0, 14, blendDt);
        this.wingR.rotation.y = THREE.MathUtils.damp(this.wingR.rotation.y, 0, 14, blendDt);
        this.wingL.rotation.z = flap;
        this.wingR.rotation.z = -flap;
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -0.08, 8, blendDt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, 0, 8, blendDt);
        this.tailPivot.rotation.x = Math.sin(t * 3.5) * 0.08;
      } else {
        this.wingL.rotation.y = THREE.MathUtils.damp(this.wingL.rotation.y, isEagle ? -1.12 : -1.28, 12, blendDt);
        this.wingR.rotation.y = THREE.MathUtils.damp(this.wingR.rotation.y, isEagle ? 1.12 : 1.28, 12, blendDt);
        this.wingL.rotation.z = THREE.MathUtils.damp(this.wingL.rotation.z, 0.22, 12, blendDt);
        this.wingR.rotation.z = THREE.MathUtils.damp(this.wingR.rotation.z, -0.22, 12, blendDt);
        const peck = this.wEat > 0.15 ? Math.max(0, Math.sin(t * 6.0)) * 0.62 * this.wEat : 0;
        const targetPitch = terrainPitch * (1 - this.wSleep) + this.wEat * 0.22;
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, targetPitch, 10, blendDt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(
          this.headPivot.rotation.x,
          peck + this.wSleep * 0.35 + this.wHurt * -0.25,
          12,
          blendDt,
        );
        this.headPivot.rotation.y = THREE.MathUtils.damp(
          this.headPivot.rotation.y,
          this.wSleep > 0.3 ? 0.5 * this.wSleep : Math.sin(t * 2.1) * 0.32,
          8,
          blendDt,
        );
      }
      return;
    }

    // 3. Duck, Goose & Swan (waterfowl swim, waddle, preen, and fly)
    if (this.species === 'duck' || this.species === 'goose' || this.species === 'swan') {
      const isLarge = this.species === 'goose' || this.species === 'swan';
      if (airborne) {
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, altitude, 10, blendDt);
        const flap = Math.sin(t * (isLarge ? 10.5 : 16)) * (isLarge ? 0.56 : 0.68);
        this.wingL.rotation.y = THREE.MathUtils.damp(this.wingL.rotation.y, 0, 14, blendDt);
        this.wingR.rotation.y = THREE.MathUtils.damp(this.wingR.rotation.y, 0, 14, blendDt);
        this.wingL.rotation.z = flap;
        this.wingR.rotation.z = -flap;
        this.bodyPivot.rotation.x = -0.08;
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, THREE.MathUtils.clamp(-effTurn * 0.18, -0.35, 0.35), 10, blendDt);
        this.legFL.rotation.x = 0.65;
        this.legFR.rotation.x = 0.65;
        return;
      }

      this.wingL.rotation.y = THREE.MathUtils.damp(this.wingL.rotation.y, -1.35, 12, blendDt);
      this.wingR.rotation.y = THREE.MathUtils.damp(this.wingR.rotation.y, 1.35, 12, blendDt);
      this.wingL.rotation.z = THREE.MathUtils.damp(this.wingL.rotation.z, 0.14, 12, blendDt);
      this.wingR.rotation.z = THREE.MathUtils.damp(this.wingR.rotation.z, -0.14, 12, blendDt);

      if (inWater || behaviorState === 'swim') {
        this.phase += safeDt * (effSpeed > 0.25 ? Math.max(3.5, strideHz * Math.PI * 2) : 2.5);
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.08 + Math.sin(t * 2.6) * 0.015, 10, blendDt);
        this.bodyPivot.rotation.x = Math.sin(t * 2.1) * 0.04;
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 10, blendDt);
        this.legFL.rotation.x = Math.sin(this.phase) * 0.5;
        this.legFR.rotation.x = -Math.sin(this.phase) * 0.5;
        this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, Math.sin(t * 1.4) * 0.25, 6, blendDt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(
          this.headPivot.rotation.x,
          this.wEat * (0.55 + Math.sin(t * 5) * 0.18),
          10,
          blendDt,
        );
        this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, true, airborne, behaviorState, false);
        return;
      }

      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -this.wSleep * 0.08, 10, blendDt);
      if (isMoving && effSpeed > 0.16) {
        this.phase += safeDt * Math.max(4.5, strideHz * Math.PI * 2);
        const waddleAmp = Math.min(1, effSpeed / Math.max(0.5, def.walkSpeed));
        this.legFL.rotation.x = Math.sin(this.phase) * 0.55 * waddleAmp;
        this.legFR.rotation.x = -Math.sin(this.phase) * 0.55 * waddleAmp;
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(
          this.bodyPivot.rotation.z,
          Math.sin(this.phase) * gait.swayAmplitude + terrainRoll * 0.6,
          12,
          blendDt,
        );
      } else {
        this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, 0, 10, blendDt);
        this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0, 10, blendDt);
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, terrainRoll * 0.6, 10, blendDt);
      }
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, terrainPitch * 0.75, 10, blendDt);
      this.headPivot.rotation.x = THREE.MathUtils.damp(
        this.headPivot.rotation.x,
        this.wEat * (0.58 + Math.sin(t * 6) * 0.15) + this.wSleep * 0.28,
        10,
        blendDt,
      );
      this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, Math.sin(t * 1.9) * 0.3, 8, blendDt);
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 4. Chicken
    if (this.species === 'chicken') {
      const moveWeight = isMoving && effSpeed > 0.16 ? Math.min(1, effSpeed / Math.max(0.5, def.walkSpeed)) : 0;
      if (moveWeight > 0.05) {
        this.phase += safeDt * Math.max(4.8, strideHz * Math.PI * 2);
      }
      const swing = Math.sin(this.phase) * 0.6 * moveWeight;
      this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, swing, 14, blendDt);
      this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, -swing, 14, blendDt);

      const targetY =
        Math.abs(Math.cos(this.phase)) * 0.03 * moveWeight -
        this.wSleep * 0.08 +
        Math.sin(t * 2.0) * 0.006 * (1 - moveWeight);
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, targetY, 12, blendDt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(
        this.bodyPivot.rotation.x,
        terrainPitch * 0.7 + this.wEat * 0.32,
        10,
        blendDt,
      );
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(
        this.bodyPivot.rotation.z,
        terrainRoll * 0.6 + Math.sin(this.phase) * 0.05 * moveWeight,
        10,
        blendDt,
      );
      const peck = this.wEat * Math.max(0, Math.sin(t * 7.5)) * 0.72;
      this.headPivot.rotation.x = THREE.MathUtils.damp(
        this.headPivot.rotation.x,
        peck + this.wSleep * 0.35 + (behaviorState === 'flee' ? -0.15 : 0),
        14,
        blendDt,
      );
      this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, Math.sin(t * 2.1) * 0.35, 8, blendDt);
      this.headPivot.rotation.z = THREE.MathUtils.damp(this.headPivot.rotation.z, Math.sin(this.phase) * 0.08 * moveWeight, 10, blendDt);
      const wingFlap = behaviorState === 'flee' ? Math.sin(t * 18) * 0.45 : 0;
      this.wingL.rotation.z = THREE.MathUtils.damp(this.wingL.rotation.z, wingFlap, 12, blendDt);
      this.wingR.rotation.z = -this.wingL.rotation.z;
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 5. Snake (sinusoidal multi-segment spinal undulation)
    if (this.species === 'snake') {
      const slitherFreq = effSpeed > 0.18 ? Math.max(4.0, strideHz * Math.PI * 2) : 1.8;
      const amp = behaviorState === 'sleep' ? 0.06 : effSpeed > 0.18 ? 0.42 : 0.14;
      this.phase += safeDt * slitherFreq;
      for (let i = 0; i < this.extraGroups.length; i++) {
        this.extraGroups[i].rotation.y = Math.sin(this.phase - i * 1.15) * amp;
      }
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, terrainPitch * 0.65, 10, blendDt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, terrainRoll * 0.5, 10, blendDt);
      this.headPivot.rotation.y = behaviorState === 'alert' ? Math.sin(t * 2) * 0.35 : -Math.sin(this.phase) * amp * 0.55;
      this.headPivot.rotation.x = behaviorState === 'alert' || behaviorState === 'chase' ? -0.32 : 0;
      return;
    }

    // 6. Scorpion (8-leg scutter + defensive overhead stinger raise & pincer clack)
    if (this.species === 'scorpion') {
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, terrainPitch * 0.6, 10, blendDt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, terrainRoll * 0.5, 10, blendDt);
      const aggressive = behaviorState === 'chase' || behaviorState === 'alert' || behaviorState === 'flee';
      if (isMoving && effSpeed > 0.12) {
        this.phase += safeDt * Math.max(6.5, strideHz * Math.PI * 2);
        this.legFL.rotation.x = Math.sin(this.phase) * 0.18;
        this.legFR.rotation.x = -Math.sin(this.phase) * 0.18;
        this.bodyPivot.position.y = Math.abs(Math.sin(this.phase)) * 0.015;
      } else {
        this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, 0, 10, blendDt);
        this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0, 10, blendDt);
        this.bodyPivot.position.y = 0;
      }
      this.tailPivot.rotation.x = aggressive ? 0.32 + Math.sin(t * 7) * 0.14 + this.wAttack * 0.38 : Math.sin(t * 2.2) * 0.06;
      if (this.extraGroups[0]) {
        this.extraGroups[0].rotation.x = aggressive ? -0.14 + Math.sin(t * 9) * 0.08 : Math.sin(t * 1.6) * 0.03;
      }
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 7. Frog (high springy hop on land + floating paddle in water)
    if (this.species === 'frog') {
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, terrainRoll * 0.5, 10, blendDt);
      if (inWater || behaviorState === 'swim') {
        this.phase += safeDt * 7;
        this.bodyPivot.position.y = -0.04 + Math.sin(t * 2.5) * 0.015;
        this.bodyPivot.rotation.x = -0.14;
        const kick = Math.max(0, Math.sin(this.phase)) * 0.7;
        this.legBL.rotation.x = kick;
        this.legBR.rotation.x = kick;
        return;
      }
      if (airborne || (isMoving && effSpeed > 0.12)) {
        this.phase += safeDt * Math.max(5.5, strideHz * Math.PI * 2);
        const hop = airborne ? 0.85 : Math.abs(Math.sin(this.phase));
        this.bodyPivot.position.y = airborne ? altitude : hop * (behaviorState === 'flee' ? 0.32 : 0.2);
        this.bodyPivot.rotation.x = airborne ? (jumpPhase === 'descent' ? 0.22 : -0.28) : Math.cos(this.phase) * 0.35 + terrainPitch * 0.5;
        this.legBL.rotation.x = hop * 0.9;
        this.legBR.rotation.x = hop * 0.9;
      } else {
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -landComp * 0.04, 12, blendDt);
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, terrainPitch * 0.6, 12, blendDt);
        this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, 0, 12, blendDt);
        this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, 0, 12, blendDt);
      }
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 8. Crocodile & Lizard (sprawling reptile gait + tail counter-wave + water glide)
    if (this.species === 'crocodile' || this.species === 'lizard') {
      const isCroc = this.species === 'crocodile';
      if (inWater && isCroc) {
        this.phase += safeDt * (effSpeed > 0.25 ? Math.max(4.0, strideHz * Math.PI * 2) : 2.2);
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.12, 8, blendDt);
        this.bodyPivot.rotation.x = 0.03;
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, 0, 8, blendDt);
        this.tailPivot.rotation.y = Math.sin(this.phase) * 0.34;
        if (this.extraGroups[0]) {
          this.extraGroups[0].rotation.y = Math.sin(this.phase - 0.8) * 0.42;
        }
        this.legFL.rotation.y = Math.sin(this.phase) * 0.3;
        this.legFR.rotation.y = -Math.sin(this.phase) * 0.3;
        return;
      }

      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -this.wSleep * 0.04, 10, blendDt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, terrainPitch * 0.75 + this.wAttack * -0.12, 10, blendDt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, terrainRoll * 0.65, 10, blendDt);
      if (isMoving && effSpeed > 0.14) {
        this.phase += safeDt * Math.max(4.5, strideHz * Math.PI * 2);
        const swing = Math.sin(this.phase) * 0.55 * Math.min(1, effSpeed / Math.max(0.4, def.walkSpeed));
        this.legFL.rotation.y = swing;
        this.legFR.rotation.y = swing;
        this.legBL.rotation.y = -swing;
        this.legBR.rotation.y = -swing;
        this.bodyPivot.rotation.y = Math.sin(this.phase) * 0.05;
        this.tailPivot.rotation.y = -Math.sin(this.phase) * 0.28;
        if (this.extraGroups[0]) {
          this.extraGroups[0].rotation.y = -Math.sin(this.phase - 0.7) * 0.32;
        }
      } else {
        this.legFL.rotation.y = THREE.MathUtils.damp(this.legFL.rotation.y, 0, 10, blendDt);
        this.legFR.rotation.y = THREE.MathUtils.damp(this.legFR.rotation.y, 0, 10, blendDt);
        this.legBL.rotation.y = THREE.MathUtils.damp(this.legBL.rotation.y, 0, 10, blendDt);
        this.legBR.rotation.y = THREE.MathUtils.damp(this.legBR.rotation.y, 0, 10, blendDt);
        this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, 0, 10, blendDt);
        this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, Math.sin(t * 1.4) * 0.22 * (1 - this.wSleep), 6, blendDt);
        this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, this.wSleep * 0.08 + this.wAttack * -0.18, 8, blendDt);
        if (isNearLod) this.tailPivot.rotation.y = Math.sin(t * 1.6) * 0.08;
      }
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 9. Turtle (slow crawl on land, graceful paddle in water)
    if (this.species === 'turtle') {
      if (inWater || behaviorState === 'swim') {
        this.phase += safeDt * Math.max(3.5, strideHz * Math.PI * 2);
        this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.08 + Math.sin(t * 2) * 0.015, 8, blendDt);
        this.bodyPivot.rotation.x = 0;
        this.bodyPivot.rotation.z = 0;
        const stroke = Math.sin(this.phase) * 0.55;
        this.legFL.rotation.y = stroke;
        this.legFR.rotation.y = -stroke;
        this.legBL.rotation.y = -stroke * 0.7;
        this.legBR.rotation.y = stroke * 0.7;
        return;
      }
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, 0, 8, blendDt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, terrainPitch * 0.7, 8, blendDt);
      if (isMoving && effSpeed > 0.08) {
        this.phase += safeDt * Math.max(3.2, strideHz * Math.PI * 2);
        this.legFL.rotation.x = Math.sin(this.phase) * 0.35;
        this.legFR.rotation.x = -Math.sin(this.phase) * 0.35;
        this.legBL.rotation.x = -Math.sin(this.phase) * 0.35;
        this.legBR.rotation.x = Math.sin(this.phase) * 0.35;
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, Math.sin(this.phase) * 0.04 + terrainRoll * 0.6, 8, blendDt);
      } else {
        this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, 0, 8, blendDt);
        this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0, 8, blendDt);
        this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, 0, 8, blendDt);
        this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, 0, 8, blendDt);
        this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, terrainRoll * 0.6, 8, blendDt);
        this.headPivot.rotation.y = Math.sin(t * 1.2) * 0.22;
      }
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 10. Kangaroo (upright bipedal bounding hop + heavy balancing tail swing)
    if (this.species === 'kangaroo') {
      const bank = THREE.MathUtils.clamp(-effTurn * gait.turnBankFactor * 0.5, -0.18, 0.18) + terrainRoll * 0.4;
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, bank * (1 - this.wSleep), 10, blendDt);
      if (airborne || (isMoving && effSpeed > 0.18)) {
        const fast = behaviorState === 'flee' || effSpeed > profile.fastWalkSpeed;
        this.phase += safeDt * Math.max(4.5, strideHz * Math.PI * 2);
        const hop = Math.abs(Math.sin(this.phase));
        this.bodyPivot.position.y = airborne ? altitude * 0.25 : hop * (fast ? 0.36 : 0.2);
        this.bodyPivot.rotation.x = 0.14 + Math.cos(this.phase) * 0.16 + terrainPitch * 0.5;
        this.legBL.rotation.x = -Math.sin(this.phase) * 0.58;
        this.legBR.rotation.x = -Math.sin(this.phase) * 0.58;
        this.legFL.rotation.x = -0.35;
        this.legFR.rotation.x = -0.35;
        this.tailPivot.rotation.x = Math.sin(this.phase) * 0.28;
      } else {
        const sleepDrop = -0.22 * this.wSleep;
        this.bodyPivot.position.y = THREE.MathUtils.damp(
          this.bodyPivot.position.y,
          sleepDrop - landComp * 0.08 + Math.sin(t * 2) * 0.015 * (1 - this.wSleep),
          10,
          blendDt,
        );
        this.bodyPivot.rotation.x = THREE.MathUtils.damp(
          this.bodyPivot.rotation.x,
          this.wSleep * 0.25 + this.wEat * 0.36 + terrainPitch * 0.5,
          8,
          blendDt,
        );
        this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, 0, 10, blendDt);
        this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, 0, 10, blendDt);
        this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, 0, 10, blendDt);
        this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, 0, 10, blendDt);
        this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, Math.sin(t * 1.4) * 0.28 * (1 - this.wSleep), 8, blendDt);
      }
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, false);
      return;
    }

    // 11. All Quadruped Mammals — unified continuous blended controller
    const sleepDropY =
      this.species === 'camel' || this.species === 'dromedary' || this.species === 'horse' || this.species === 'giraffe' || this.species === 'elephant'
        ? -0.58
        : this.species === 'bear' || this.species === 'polar_bear' || this.species === 'cow' || this.species === 'ox' || this.species === 'bull' || this.species === 'water_buffalo' || this.species === 'rhinoceros' || this.species === 'hippopotamus'
          ? -0.34
          : this.species === 'deer' || this.species === 'reindeer' || this.species === 'elk' || this.species === 'moose' || this.species === 'zebra' || this.species === 'mule' || this.species === 'antelope'
            ? -0.45
            : this.species === 'wolf' || this.species === 'dog' || this.species === 'sheep' || this.species === 'goat' || this.species === 'boar' || this.species === 'pony' || this.species === 'donkey' || this.species === 'ibex' || this.species === 'gazelle' || this.species === 'pig' || this.species === 'musk_ox'
              ? this.species === 'dog'
                ? -0.19
                : -0.21
              : -0.08;

    const eatDip =
      this.species === 'camel' || this.species === 'dromedary' || this.species === 'giraffe'
        ? 0.95
        : this.species === 'deer' || this.species === 'reindeer' || this.species === 'horse' || this.species === 'zebra' || this.species === 'elk' || this.species === 'moose'
          ? 1.38
          : this.species === 'cow' || this.species === 'ox' || this.species === 'bull' || this.species === 'water_buffalo' || this.species === 'donkey' || this.species === 'pony' || this.species === 'mule'
            ? 1.0
            : this.species === 'sheep' || this.species === 'goat' || this.species === 'ibex' || this.species === 'antelope' || this.species === 'gazelle'
              ? 0.88
              : this.species === 'bear' || this.species === 'polar_bear' || this.species === 'elephant' || this.species === 'rhinoceros' || this.species === 'hippopotamus'
                ? 0.65
                : this.species === 'wolf' || this.species === 'dog' || this.species === 'boar' || this.species === 'fox' || this.species === 'pig'
                  ? this.species === 'dog'
                    ? 0.62
                    : 0.68
                  : 0.35;

    // Swimmable quadruped paddle pose when in deep water
    if (inWater) {
      this.phase += safeDt * (effSpeed > 0.28 ? Math.max(3.8, strideHz * Math.PI * 2) : 2.6);
      const stroke = Math.sin(this.phase) * 0.45;
      this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, -0.22 + Math.sin(t * 2.4) * 0.025, 8, blendDt);
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, -0.05, 8, blendDt);
      this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, Math.sin(this.phase) * 0.03, 8, blendDt);
      this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, stroke, 12, blendDt);
      this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, -stroke, 12, blendDt);
      this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, -stroke * 0.85, 12, blendDt);
      this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, stroke * 0.85, 12, blendDt);
      this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, -0.18, 8, blendDt);
      this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, true, airborne, behaviorState, true);
      return;
    }

    // Advance phase proportionally to actual speed divided by species stride length
    if (effSpeed > 0.1 && !airborne) {
      this.phase += safeDt * Math.max(1.2, strideHz) * Math.PI * 2;
    } else if (airborne && (this.species === 'rabbit' || this.species === 'hare' || this.species === 'squirrel')) {
      this.phase += safeDt * 6.0;
    }

    const moveBlend = airborne ? 0 : Math.max(0, Math.min(1, (effSpeed - 0.1) / Math.max(0.4, def.walkSpeed * 0.75)));
    const isHopper = def.animationGait === 'hopper';
    const isPacer = def.animationGait === 'camel_pace';
    const isHeavy = def.animationGait === 'heavy_quadruped';

    const gallopFactor = Math.max(
      0,
      Math.min(1, (effSpeed - profile.fastWalkSpeed) / Math.max(0.5, def.runSpeed - profile.fastWalkSpeed)),
    );
    const trotFactor = Math.max(
      0,
      Math.min(1, (effSpeed - def.walkSpeed * 0.9) / Math.max(0.4, profile.fastWalkSpeed - def.walkSpeed * 0.9)),
    );

    // Base locomotion leg angles + body bob/pitch/roll
    let locoFL = 0;
    let locoFR = 0;
    let locoBL = 0;
    let locoBR = 0;
    let locoY = 0;
    let locoPitch = 0;
    let locoRoll = 0;

    if (moveBlend > 0.01) {
      const bankAngle = THREE.MathUtils.clamp(
        -effTurn * gait.turnBankFactor * (0.45 + 0.55 * gallopFactor),
        -0.22,
        0.22,
      );

      if (isHopper) {
        const hop = Math.abs(Math.sin(this.phase));
        const hopHeight =
          this.species === 'hare'
            ? 0.2 + gallopFactor * 0.2
            : this.species === 'rabbit'
              ? 0.16 + gallopFactor * 0.18
              : 0.11 + gallopFactor * 0.11;
        locoY = hop * hopHeight * moveBlend;
        locoPitch = Math.cos(this.phase) * (0.2 + gallopFactor * 0.18) * moveBlend;
        locoRoll = bankAngle * moveBlend;
        locoFL = Math.sin(this.phase) * 0.7 * moveBlend;
        locoFR = Math.sin(this.phase) * 0.7 * moveBlend;
        locoBL = -Math.sin(this.phase) * 0.85 * moveBlend;
        locoBR = -Math.sin(this.phase) * 0.85 * moveBlend;
      } else if (isPacer) {
        const amp = (0.36 + gallopFactor * 0.2) * moveBlend;
        const pace = Math.sin(this.phase) * amp + Math.sin(this.phase * 2) * amp * 0.12;
        locoFL = pace;
        locoBL = pace;
        locoFR = -pace;
        locoBR = -pace;
        locoY = Math.abs(Math.cos(this.phase)) * gait.bobAmplitude * moveBlend;
        locoRoll = (Math.sin(this.phase) * gait.swayAmplitude + bankAngle) * moveBlend;
        locoPitch = 0.02 * moveBlend;
      } else {
        const amp = (isHeavy ? 0.3 + gallopFactor * 0.15 : 0.38 + trotFactor * 0.14 + gallopFactor * 0.18) * moveBlend;
        // Blend smoothly between 4-beat walk (0), diagonal trot (1), and asymmetric gallop
        const walkFL = Math.sin(this.phase) + 0.14 * Math.sin(this.phase * 2);
        const walkFR = Math.sin(this.phase + Math.PI) + 0.14 * Math.sin((this.phase + Math.PI) * 2);
        const walkBL = Math.sin(this.phase + Math.PI * 1.45) + 0.14 * Math.sin((this.phase + Math.PI * 1.45) * 2);
        const walkBR = Math.sin(this.phase + Math.PI * 0.45) + 0.14 * Math.sin((this.phase + Math.PI * 0.45) * 2);

        const trotFL = Math.sin(this.phase);
        const trotFR = -trotFL;
        const trotBL = -trotFL;
        const trotBR = trotFL;

        const galFL = Math.sin(this.phase);
        const galFR = Math.sin(this.phase + 0.44) * 0.94;
        const galBL = -Math.sin(this.phase + 0.18);
        const galBR = -Math.sin(this.phase + 0.6) * 0.94;

        const fL1 = THREE.MathUtils.lerp(walkFL, trotFL, trotFactor);
        const fR1 = THREE.MathUtils.lerp(walkFR, trotFR, trotFactor);
        const bL1 = THREE.MathUtils.lerp(walkBL, trotBL, trotFactor);
        const bR1 = THREE.MathUtils.lerp(walkBR, trotBR, trotFactor);

        locoFL = THREE.MathUtils.lerp(fL1, galFL, gallopFactor) * amp;
        locoFR = THREE.MathUtils.lerp(fR1, galFR, gallopFactor) * amp;
        locoBL = THREE.MathUtils.lerp(bL1, galBL, gallopFactor) * amp;
        locoBR = THREE.MathUtils.lerp(bR1, galBR, gallopFactor) * amp;

        const bounceAmp = (gait.bobAmplitude * (0.55 + trotFactor * 0.45 + gallopFactor * 0.85)) * moveBlend;
        locoY = Math.abs(Math.cos(this.phase)) * bounceAmp;
        locoPitch =
          (gallopFactor * gait.spineFlexAmplitude * Math.sin(this.phase) +
            (motion?.isStopping ? -0.06 : motion?.isStarting ? 0.05 : 0)) *
          moveBlend;

        const waddle =
          this.species === 'bear' || this.species === 'polar_bear' || isHeavy || this.species === 'boar' || this.species === 'pig'
            ? Math.sin(this.phase) * gait.swayAmplitude
            : Math.sin(this.phase) * gait.swayAmplitude * 0.35;
        locoRoll = (waddle + bankAngle) * moveBlend;
      }
    }

    // 6-Phase Jump Pose Overlay
    let jumpFL = 0;
    let jumpFR = 0;
    let jumpBL = 0;
    let jumpBR = 0;
    let jumpY = 0;
    let jumpPitch = 0;
    let jumpWeight = 0;

    if (jumpPhase === 'preparation') {
      jumpWeight = 0.75 * jumpProg;
      jumpY = -0.1 * jumpProg;
      jumpPitch = 0.12 * jumpProg;
      jumpFL = 0.25 * jumpProg;
      jumpFR = 0.25 * jumpProg;
      jumpBL = -0.45 * jumpProg;
      jumpBR = -0.45 * jumpProg;
    } else if (jumpPhase === 'takeoff' || jumpPhase === 'airborne') {
      jumpWeight = 1;
      jumpY = 0.04;
      jumpPitch = -0.18;
      jumpFL = -0.68;
      jumpFR = -0.6;
      jumpBL = 0.65;
      jumpBR = 0.58;
    } else if (jumpPhase === 'descent') {
      jumpWeight = 1;
      jumpY = 0.02;
      jumpPitch = 0.14;
      jumpFL = -0.48;
      jumpFR = -0.42;
      jumpBL = 0.28;
      jumpBR = 0.22;
    } else if (jumpPhase === 'landing' || jumpPhase === 'recovery') {
      jumpWeight = landComp * 0.8;
      jumpY = -0.14 * landComp;
      jumpPitch = 0.08 * landComp;
      jumpFL = 0.22 * landComp;
      jumpFR = 0.22 * landComp;
      jumpBL = -0.22 * landComp;
      jumpBR = -0.22 * landComp;
    }

    // Idle & subtle weight-shift / breathing / look-around
    const breathAmp = 0.013 + this.wExhausted * 0.012;
    const breathSpeed = 2.0 + this.wExhausted * 3.2;
    const breathY = Math.sin(t * breathSpeed) * breathAmp;
    const idleWeight = Math.max(0, 1 - moveBlend) * (1 - this.wSleep);
    const subIdle = motion?.idleSubBehavior ?? 'breathe';
    const shiftRoll = subIdle === 'weight_shift' ? Math.sin(t * 1.4) * 0.028 * idleWeight : 0;

    // Combine body vertical height, pitch, and roll cleanly
    const unmountedJumpLift =
      behaviorState !== 'mounted' && airborne && altitude > 0
        ? Math.min(2.2, altitude)
        : 0;
    const baseBodyHeight =
      THREE.MathUtils.lerp(locoY + breathY + jumpY, sleepDropY + breathY * 0.8, this.wSleep) -
      this.wExhausted * 0.05 -
      landComp * 0.08;
    const targetBodyY =
      this.baseBodyY +
      unmountedJumpLift +
      THREE.MathUtils.lerp(baseBodyHeight, -0.08 + breathY * 0.85, this.wSit);

    const standingBodyPitch =
      terrainPitch * (1 - this.wSleep * 0.85) * (1 - jumpWeight * 0.8) +
      locoPitch * (1 - this.wSleep) +
      jumpPitch * jumpWeight +
      this.wSleep * 0.06 +
      this.wEat * 0.13 +
      this.wExhausted * 0.08 +
      this.wCart * 0.09 +
      this.wAttack * -0.16 +
      this.wHurt * 0.12;
    const targetBodyPitch = THREE.MathUtils.lerp(
      standingBodyPitch,
      terrainPitch * 0.65 - 0.50,
      this.wSit,
    );

    const targetBodyRoll =
      (terrainRoll + locoRoll + shiftRoll) * (1 - Math.max(this.wSleep, this.wSit) * 0.9);

    this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, targetBodyY, 12, blendDt);
    this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, targetBodyPitch, 11, blendDt);
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, targetBodyRoll, 11, blendDt);

    // Combine legs across walk/run, jump, eat stance, sleep fold, and sit pose
    const standOrLocoFL = THREE.MathUtils.lerp(locoFL, jumpFL, jumpWeight) + this.wEat * -0.12 * (1 - moveBlend);
    const standOrLocoFR = THREE.MathUtils.lerp(locoFR, jumpFR, jumpWeight) + this.wEat * 0.12 * (1 - moveBlend);
    const standOrLocoBL = THREE.MathUtils.lerp(locoBL, jumpBL, jumpWeight);
    const standOrLocoBR = THREE.MathUtils.lerp(locoBR, jumpBR, jumpWeight);

    const flTarget = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standOrLocoFL, -1.05, this.wSleep), 0.58, this.wSit);
    const frTarget = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standOrLocoFR, -1.05, this.wSleep), 0.58, this.wSit);
    const blTarget = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standOrLocoBL, 1.0, this.wSleep), -0.78, this.wSit);
    const brTarget = THREE.MathUtils.lerp(THREE.MathUtils.lerp(standOrLocoBR, 1.0, this.wSleep), -0.78, this.wSit);

    this.legFL.rotation.x = THREE.MathUtils.damp(this.legFL.rotation.x, flTarget, 12, blendDt);
    this.legFR.rotation.x = THREE.MathUtils.damp(this.legFR.rotation.x, frTarget, 12, blendDt);
    this.legBL.rotation.x = THREE.MathUtils.damp(this.legBL.rotation.x, blTarget, 12, blendDt);
    this.legBR.rotation.x = THREE.MathUtils.damp(this.legBR.rotation.x, brTarget, 12, blendDt);

    // Procedural head & neck: gait counter-nod, turn lead, eat/drink dip, sleep tuck, sit poise, alert scan
    const nibble = this.wEat > 0.15 ? Math.sin(t * 5.8) * 0.14 * this.wEat : 0;
    const gaitCounterNod = moveBlend * Math.sin(this.phase) * gait.headCounterNod;
    const basePostureHeadX =
      this.species === 'rabbit' || this.species === 'hare' || this.species === 'squirrel'
        ? -0.14 * idleWeight
        : this.baseHeadRotX;
    const targetHeadX =
      basePostureHeadX +
      gaitCounterNod +
      this.wEat * (eatDip + nibble) +
      this.wSleep * 0.48 +
      this.wSit * 0.42 +
      this.wExhausted * (0.52 + Math.sin(t * 4.5) * 0.05) +
      this.wCart * 0.15 +
      (behaviorState === 'chase' ? 0.2 : 0) +
      (jumpPhase === 'airborne' ? 0.12 : 0) +
      this.wAlert * -0.14 +
      this.wAttack * 0.26 +
      this.wHurt * -0.28;

    const turnHeadLead = THREE.MathUtils.clamp(effTurn * 0.14, -0.35, 0.35);
    let scanYaw = 0;
    if (behaviorState === 'mounted') {
      scanYaw = turnHeadLead;
    } else if (this.wSleep > 0.3) {
      scanYaw = 0.45 * this.wSleep;
    } else if (this.wEat > 0.2) {
      scanYaw = Math.sin(t * 1.6) * 0.2 * this.wEat;
    } else if (this.wAlert > 0.15) {
      scanYaw = Math.sin(t * 2.4) * 0.42 * this.wAlert;
    } else if (subIdle === 'look_around' && idleWeight > 0.2) {
      scanYaw = Math.sin(t * 1.15) * 0.36 * idleWeight;
    } else if (isNearLod && idleWeight > 0.2) {
      scanYaw = Math.sin(t * 0.85) * 0.18 * idleWeight;
    } else {
      scanYaw = turnHeadLead;
    }

    const headTiltZ =
      ((subIdle === 'head_tilt' || this.wSit > 0.35) && idleWeight > 0.2
        ? Math.sin(t * 1.4) * 0.12 * idleWeight
        : 0) + this.wHurt * 0.18;

    this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, targetHeadX, 11, blendDt);
    this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, scanYaw, 8, blendDt);
    this.headPivot.rotation.z = THREE.MathUtils.damp(this.headPivot.rotation.z, headTiltZ, 9, blendDt);

    // Elephant trunk & subtle tail swish (skip tiny tail micro-twitches at medium LOD)
    if (this.species === 'elephant' && this.extraGroups[0]) {
      this.extraGroups[0].rotation.x = Math.sin(t * (isMoving ? 2.2 : 1.4)) * (isMoving ? 0.14 : 0.08);
    }
    this.tailPivot.rotation.x = THREE.MathUtils.damp(this.tailPivot.rotation.x, 0.35 * this.wSit, 10, blendDt);
    if (isNearLod) {
      const dogHappyWag = this.species === 'dog' && (this.wSit > 0.25 || this.wAlert > 0.25 || !isMoving);
      const tailAmp =
        this.wSleep > 0.5
          ? 0.02
          : isMoving
            ? 0.24
            : dogHappyWag
              ? 0.34
              : subIdle === 'tail_swish'
                ? 0.28
                : 0.1;
      const tailFreq = isMoving ? 6.8 : dogHappyWag ? 5.2 : subIdle === 'tail_swish' ? 4.4 : 2.1;
      this.tailPivot.rotation.y = THREE.MathUtils.damp(
        this.tailPivot.rotation.y,
        Math.sin(t * tailFreq) * tailAmp,
        10,
        blendDt,
      );
    }

    this.recordStepContact(prevPhase, effSpeed, def.walkSpeed, def.runSpeed, profile.fastWalkSpeed, inWater, airborne, behaviorState, true);
  }

  public consumePendingStepEvent(): 'walk' | 'run' | 'gallop' | null {
    const ev = this.pendingStepGait;
    this.pendingStepGait = null;
    return ev;
  }

  private recordStepContact(
    prevPhase: number,
    effSpeed: number,
    walkSpeed: number,
    runSpeed: number,
    fastWalkSpeed: number,
    inWater: boolean,
    airborne: boolean,
    behaviorState: AnimalBehaviorState,
    isQuadruped: boolean,
  ): void {
    if (
      airborne ||
      this.phase <= prevPhase ||
      behaviorState === 'dead' ||
      behaviorState === 'sleep' ||
      behaviorState === 'sit' ||
      behaviorState === 'eat' ||
      behaviorState === 'drink' ||
      behaviorState === 'idle' ||
      behaviorState === 'alert' ||
      behaviorState === 'exhausted' ||
      (behaviorState === 'mounted' &&
        this.species !== 'horse' &&
        this.species !== 'camel' &&
        this.species !== 'dromedary')
    ) {
      return;
    }

    if (this.species === 'horse') {
      const horseMinSpeed = Math.max(0.25, walkSpeed * 0.22);
      if (effSpeed <= horseMinSpeed) {
        this.horseGalloping = false;
        this.stepPhaseAccum = 0;
        return;
      }
      if (inWater) {
        this.horseGalloping = false;
      } else if (!this.horseGalloping) {
        if (effSpeed >= 6.6 || (behaviorState === 'flee' && effSpeed >= 5.2)) {
          this.horseGalloping = true;
        }
      } else if (effSpeed < 6.0 && behaviorState !== 'flee') {
        this.horseGalloping = false;
      }
      const strideSpan = Math.PI * 2;
      this.stepPhaseAccum += this.phase - prevPhase;
      if (this.stepPhaseAccum >= strideSpan) {
        this.stepPhaseAccum %= strideSpan;
        this.pendingStepGait = this.horseGalloping ? 'gallop' : 'walk';
      }
      return;
    }

    if (this.species === 'camel' || this.species === 'dromedary') {
      const camelMinSpeed = 0.3;
      if (effSpeed <= camelMinSpeed) {
        this.camelRunning = false;
        this.camelStepPhaseAccum = 0;
        return;
      }
      if (inWater) {
        this.camelRunning = false;
      } else if (!this.camelRunning) {
        if (effSpeed >= 5.8 || (behaviorState === 'flee' && effSpeed >= 4.8)) {
          this.camelRunning = true;
        }
      } else if (effSpeed < 5.2 && behaviorState !== 'flee') {
        this.camelRunning = false;
      }
      const strideSpan = Math.PI;
      this.camelStepPhaseAccum += this.phase - prevPhase;
      if (this.camelStepPhaseAccum >= strideSpan) {
        this.camelStepPhaseAccum %= strideSpan;
        this.pendingStepGait = this.camelRunning ? 'run' : 'walk';
      }
      return;
    }

    const minSpeed = Math.max(0.22, walkSpeed * 0.28);
    if (effSpeed <= minSpeed) return;

    const isEquine =
      this.species === 'pony' ||
      this.species === 'zebra';
    const isGallop =
      isEquine &&
      !inWater &&
      (effSpeed >= runSpeed * 0.72 ||
        (behaviorState === 'flee' && effSpeed >= fastWalkSpeed * 0.92));
    const isRun =
      !isGallop &&
      (effSpeed >= fastWalkSpeed * 0.88 ||
        behaviorState === 'flee' ||
        (behaviorState === 'chase' && effSpeed >= walkSpeed * 1.15));

    const stepInterval = isGallop || (inWater && !isQuadruped) ? Math.PI * 2 : Math.PI;
    const prevCycle = Math.floor(prevPhase / stepInterval);
    const currCycle = Math.floor(this.phase / stepInterval);
    if (currCycle > prevCycle) {
      this.pendingStepGait = isGallop ? 'gallop' : isRun ? 'run' : 'walk';
    }
  }

  public dispose(): void {
    this.root.removeFromParent();
  }
}

export class AnimalRigPool {
  private readonly pools: Record<AnimalSpecies, AnimalRig[]>;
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
    this.pools = {} as Record<AnimalSpecies, AnimalRig[]>;
    for (const sp of ALL_SPECIES) {
      this.pools[sp] = [];
    }
  }

  public claim(species: AnimalSpecies, variant: number): AnimalRig {
    const bucket = this.pools[species];
    let rig = bucket.pop();
    if (!rig) {
      rig = new AnimalRig(species, this.assets, this.isSoftwareGl);
      this.container.add(rig.root);
    }
    rig.resetPose();
    rig.setVariant(variant);
    rig.root.visible = true;
    return rig;
  }

  public release(rig: AnimalRig): void {
    rig.root.visible = false;
    this.pools[rig.species].push(rig);
  }

  public dispose(): void {
    for (const sp of ALL_SPECIES) {
      for (const rig of this.pools[sp]) {
        rig.dispose();
      }
      this.pools[sp].length = 0;
    }
  }
}
