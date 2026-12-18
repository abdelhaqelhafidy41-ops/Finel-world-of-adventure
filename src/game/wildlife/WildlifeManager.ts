import * as THREE from 'three';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  seededRandom,
} from '../math/noise';
import {
  findNearestValidLand,
  findValidQuestTargetPoint,
  isPointBlockedByColliders,
  isValidAnimalSpawnLocation,
} from '../world/WorldPlacementValidator';
import { resolveChunkIdAt } from '../world/WorldEntityRegistry';
import type { WorldCollider } from '../types';
import {
  CollisionLayer,
  type DynamicBoxObstacle,
  type DynamicCircleObstacle,
} from '../physics/CollisionWorld';
import type { ResolvedGraphicsProfile } from '../engine/GraphicsQualityManager';
import type {
  SyncedEntityDelta,
  WorldEntitySnapshot,
} from '../../../shared/multiplayerProtocol';
import {
  AntelopeAnimal,
  BearAnimal,
  BirdAnimal,
  BoarAnimal,
  BullAnimal,
  CamelAnimal,
  ChickenAnimal,
  CowAnimal,
  CrocodileAnimal,
  DeerAnimal,
  DogAnimal,
  DonkeyAnimal,
  DromedaryAnimal,
  DuckAnimal,
  EagleAnimal,
  ElephantAnimal,
  ElkAnimal,
  FishAnimal,
  FoxAnimal,
  FrogAnimal,
  GazelleAnimal,
  GiraffeAnimal,
  GoatAnimal,
  GooseAnimal,
  HareAnimal,
  HippopotamusAnimal,
  HorseAnimal,
  IbexAnimal,
  KangarooAnimal,
  LizardAnimal,
  MooseAnimal,
  MuleAnimal,
  MuskOxAnimal,
  OxAnimal,
  PigAnimal,
  PolarBearAnimal,
  PonyAnimal,
  RabbitAnimal,
  ReindeerAnimal,
  RhinocerosAnimal,
  ScorpionAnimal,
  SheepAnimal,
  SnakeAnimal,
  SquirrelAnimal,
  SwanAnimal,
  TurtleAnimal,
  WaterBuffaloAnimal,
  WolfAnimal,
  ZebraAnimal,
  type Animal,
  type AnimalPackSlot,
} from './Animal';
import {
  canAnimalBeFed,
  canAnimalInteract,
  getAnimalDefinition,
} from './AnimalDefinitions';
import {
  createInitialAnimalStamina,
  syncAnimalStaminaForMode,
  type AnimalStaminaState,
} from './AnimalStaminaSystem';
import {
  AnimalRigPool,
  createWildlifeSharedAssets,
  type WildlifeSharedAssets,
} from './AnimalRig';
import {
  AnimalNameplateRenderer,
  type AnimalNameplateRenderOptions,
} from './AnimalNameplateRenderer';
import {
  ECOLOGICAL_SPAWN_TABLES,
  classifyEcologicalZoneAt,
  isNearShorelineAt,
  isSuitableEcologicalSpot,
  isWarmWetlandAt,
  resolveHabitatVariant,
  type EcologicalZone,
  type SpeciesSpawnRule,
} from './WildlifeHabitats';
import {
  ANIMAL_DROP_TABLES,
  ANIMAL_SPECIES_INFO,
  type AnimalAgeStage,
  type AnimalBehaviorState,
  type AnimalConfig,
  type AnimalGender,
  type AnimalLootDrop,
  type AnimalOwnershipState,
  type AnimalSpecies,
  type CompanionCommandMode,
  type CompanionEnemyTargetInfo,
  type CompanionGuardAnchor,
  type CompanionOwnerPosInfo,
  type CompanionPriorCommand,
  type CompanionTargetKind,
  type NearbyAnimalEntry,
  type RemoteWildlifePlayerTarget,
  type WildlifeTickContext,
} from './wildlifeTypes';

export interface RestorableTamedAnimalSnapshot {
  id: string;
  species: AnimalSpecies;
  x: number;
  y: number;
  z: number;
  yaw: number;
  variant: number;
  scale?: number;
  hp: number;
  ownershipState: AnimalOwnershipState;
  ownerPlayerId: string | null;
  ageStage: AnimalAgeStage;
  gender: AnimalGender;
  maturityProgressHours: number;
  tameProgress: number;
  hasSaddle: boolean;
  hasSaddlebags: boolean;
  hasHalter: boolean;
  hasHarness: boolean;
  stamina?: number;
  exhausted?: boolean;
  packInventory?: Array<AnimalPackSlot | null>;
  customName?: string;
  companionCommand?: CompanionCommandMode;
  priorCompanionCommand?: CompanionPriorCommand;
  guardAnchor?: CompanionGuardAnchor | null;
  guardTargetAnimalId?: string | null;
}

const CELL_SIZE = 32;
const NEAR_RIG_DIST = 80;
const NEAR_RIG_DIST_SQ = NEAR_RIG_DIST * NEAR_RIG_DIST;
const RIG_SHADOW_DIST_SQ = 52 * 52;
const MID_LOD_DIST = 240;
const MID_LOD_DIST_SQ = MID_LOD_DIST * MID_LOD_DIST;
const MAX_ACTIVE_RIGS = 44;
const CORPSE_DESPAWN_SECONDS = 12;
const VOCALIZE_GLOBAL_COOLDOWN_SEC = 1.65;
const ANIMAL_STEP_GLOBAL_COOLDOWN_SEC = 0.08;
const ANIMAL_EAT_GLOBAL_COOLDOWN_SEC = 0.55;
const ANIMAL_STEP_AUDIO_DIST_SQ = 32 * 32;
const ANIMAL_JUMP_LAND_AUDIO_DIST_SQ = 30 * 30;
const ANIMAL_EAT_AUDIO_DIST_SQ = 26 * 26;

const SPECIES_LIST: AnimalSpecies[] = [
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

const HERD_YOUNG_ELIGIBLE_SPECIES = new Set<AnimalSpecies>([
  'deer',
  'reindeer',
  'cow',
  'sheep',
  'goat',
  'horse',
  'pony',
  'donkey',
  'mule',
  'ox',
  'musk_ox',
  'water_buffalo',
  'elk',
  'moose',
  'ibex',
  'antelope',
  'gazelle',
  'zebra',
  'giraffe',
  'elephant',
  'pig',
  'camel',
  'dromedary',
  'kangaroo',
]);

const SPECIES_LOD_CAPACITY: Record<AnimalSpecies, number> = {
  deer: 90,
  reindeer: 60,
  rabbit: 110,
  wolf: 55,
  dog: 56,
  bear: 36,
  polar_bear: 32,
  fox: 56,
  boar: 56,
  goat: 68,
  squirrel: 72,
  bird: 130,
  eagle: 48,
  duck: 76,
  frog: 72,
  turtle: 64,
  crocodile: 32,
  camel: 54,
  dromedary: 48,
  scorpion: 60,
  snake: 52,
  lizard: 64,
  fish: 120,
  cow: 48,
  sheep: 64,
  chicken: 72,
  horse: 68,
  pony: 48,
  donkey: 48,
  mule: 36,
  ox: 42,
  musk_ox: 36,
  bull: 32,
  water_buffalo: 36,
  elk: 48,
  moose: 36,
  ibex: 48,
  antelope: 64,
  gazelle: 64,
  zebra: 56,
  giraffe: 36,
  elephant: 28,
  rhinoceros: 26,
  hippopotamus: 28,
  kangaroo: 48,
  hare: 72,
  pig: 52,
  goose: 60,
  swan: 48,
};

const SPECIES_COLOR_PALETTES: Record<AnimalSpecies, number[]> = {
  deer: [0xa67449, 0x8f5e39, 0xb98758],
  reindeer: [0x927c68, 0xdbd3c7, 0x715f50],
  rabbit: [0xc8bca8, 0x9e7d62, 0xe8e5df],
  wolf: [0x6f757a, 0x3b4046, 0xd8dde2],
  dog: [0x9e6b3b, 0x454b54, 0xd8a85c],
  bear: [0x4f3624, 0x32251d, 0x73492c],
  polar_bear: [0xf3f5f8, 0xe4e8ec, 0xf8f9fb],
  fox: [0xc95f28, 0xf1f3f6, 0xd8bc8e],
  boar: [0x4b3c34, 0x624d3d, 0x362d2a],
  goat: [0xf2efe8, 0xa88f70, 0x70655c],
  squirrel: [0xa65128, 0x7f7d7a, 0x453b35],
  bird: [0x4e7aa6, 0x9e5c40, 0xe3e7eb],
  eagle: [0x593d28, 0x483222, 0x735b46],
  duck: [0x3d6c4d, 0x8a6d4f, 0xf2f0eb],
  frog: [0x52803a, 0x6b7c32, 0x3f6e62],
  turtle: [0x556c3b, 0x7a6539, 0x433f37],
  crocodile: [0x3f5432, 0x525836, 0x695a3d],
  camel: [0xd1ab74, 0xe5cfa5, 0x8e613e],
  dromedary: [0xd6b47e, 0xead8b5, 0x9c6e44],
  scorpion: [0xb78436, 0x2d2825, 0x7d3f22],
  snake: [0xc79e65, 0xc7774e, 0x6c6b47],
  lizard: [0xb8763e, 0xc4a265, 0x4f8a4b],
  fish: [0x6c8e9e, 0xd96828, 0x4a7a88],
  cow: [0xebe5da, 0x995838, 0x4b3527],
  sheep: [0xf6f3ea, 0xe6dfd1, 0x7d7872],
  chicken: [0xe8ded1, 0xb86c3e, 0x45413e],
  horse: [0x6b3a22, 0x1f1e22, 0xebeae6, 0x8c4727, 0xc8b9a6, 0xc7954b],
  pony: [0x8b522f, 0xd5c5ae, 0x42332a],
  donkey: [0x807e7a, 0x5c534c, 0xa89f96],
  mule: [0x6a5140, 0x4a3b31, 0x8a6d56],
  ox: [0x5e412e, 0x8e6446, 0x3c3430],
  musk_ox: [0x3d3028, 0x564438, 0x2a221d],
  bull: [0x292524, 0x633322, 0x48382f],
  water_buffalo: [0x3c4147, 0x50545b, 0x2d3035],
  elk: [0x7e5a3e, 0x966e4e, 0x60432d],
  moose: [0x4c372a, 0x35261e, 0x614838],
  ibex: [0x927c62, 0xb6a288, 0x6f5c48],
  antelope: [0xc78d56, 0xa86b3a, 0xd8a878],
  gazelle: [0xd39c62, 0xe0b580, 0xb97c45],
  zebra: [0xf0eee9, 0xe2dfd8, 0xf7f6f2],
  giraffe: [0xdeaa54, 0xcf9442, 0xe7bd70],
  elephant: [0x787b7f, 0x8d8882, 0x63666a],
  rhinoceros: [0x6b6d70, 0x807e7b, 0x585a5e],
  hippopotamus: [0x6e5d66, 0x5b4c54, 0x7d6d74],
  kangaroo: [0xb4683b, 0x997053, 0xc97b49],
  hare: [0xa68964, 0xc2aa88, 0xdce0e5],
  pig: [0xe6a59e, 0xcf8980, 0xb27b73],
  goose: [0xf4f2ec, 0x9a958d, 0xdedad2],
  swan: [0xfaf9f5, 0x292a2e, 0xf1efe8],
};

function createEmptyLodCounts(): Record<AnimalSpecies, number> {
  return {
    deer: 0,
    reindeer: 0,
    rabbit: 0,
    wolf: 0,
    dog: 0,
    bear: 0,
    polar_bear: 0,
    fox: 0,
    boar: 0,
    goat: 0,
    squirrel: 0,
    bird: 0,
    eagle: 0,
    duck: 0,
    frog: 0,
    turtle: 0,
    crocodile: 0,
    camel: 0,
    dromedary: 0,
    scorpion: 0,
    snake: 0,
    lizard: 0,
    fish: 0,
    cow: 0,
    sheep: 0,
    chicken: 0,
    horse: 0,
    pony: 0,
    donkey: 0,
    mule: 0,
    ox: 0,
    musk_ox: 0,
    bull: 0,
    water_buffalo: 0,
    elk: 0,
    moose: 0,
    ibex: 0,
    antelope: 0,
    gazelle: 0,
    zebra: 0,
    giraffe: 0,
    elephant: 0,
    rhinoceros: 0,
    hippopotamus: 0,
    kangaroo: 0,
    hare: 0,
    pig: 0,
    goose: 0,
    swan: 0,
  };
}

export function createAnimalBySpecies(
  species: AnimalSpecies,
  config: Omit<AnimalConfig, 'species'>,
): Animal {
  switch (species) {
    case 'deer':
      return new DeerAnimal(config);
    case 'reindeer':
      return new ReindeerAnimal(config);
    case 'rabbit':
      return new RabbitAnimal(config);
    case 'wolf':
      return new WolfAnimal(config);
    case 'dog':
      return new DogAnimal(config);
    case 'bear':
      return new BearAnimal(config);
    case 'polar_bear':
      return new PolarBearAnimal(config);
    case 'fox':
      return new FoxAnimal(config);
    case 'boar':
      return new BoarAnimal(config);
    case 'goat':
      return new GoatAnimal(config);
    case 'squirrel':
      return new SquirrelAnimal(config);
    case 'bird':
      return new BirdAnimal(config);
    case 'eagle':
      return new EagleAnimal(config);
    case 'duck':
      return new DuckAnimal(config);
    case 'frog':
      return new FrogAnimal(config);
    case 'turtle':
      return new TurtleAnimal(config);
    case 'crocodile':
      return new CrocodileAnimal(config);
    case 'camel':
      return new CamelAnimal(config);
    case 'dromedary':
      return new DromedaryAnimal(config);
    case 'scorpion':
      return new ScorpionAnimal(config);
    case 'snake':
      return new SnakeAnimal(config);
    case 'lizard':
      return new LizardAnimal(config);
    case 'fish':
      return new FishAnimal(config);
    case 'cow':
      return new CowAnimal(config);
    case 'sheep':
      return new SheepAnimal(config);
    case 'chicken':
      return new ChickenAnimal(config);
    case 'horse':
      return new HorseAnimal(config);
    case 'pony':
      return new PonyAnimal(config);
    case 'donkey':
      return new DonkeyAnimal(config);
    case 'mule':
      return new MuleAnimal(config);
    case 'ox':
      return new OxAnimal(config);
    case 'musk_ox':
      return new MuskOxAnimal(config);
    case 'bull':
      return new BullAnimal(config);
    case 'water_buffalo':
      return new WaterBuffaloAnimal(config);
    case 'elk':
      return new ElkAnimal(config);
    case 'moose':
      return new MooseAnimal(config);
    case 'ibex':
      return new IbexAnimal(config);
    case 'antelope':
      return new AntelopeAnimal(config);
    case 'gazelle':
      return new GazelleAnimal(config);
    case 'zebra':
      return new ZebraAnimal(config);
    case 'giraffe':
      return new GiraffeAnimal(config);
    case 'elephant':
      return new ElephantAnimal(config);
    case 'rhinoceros':
      return new RhinocerosAnimal(config);
    case 'hippopotamus':
      return new HippopotamusAnimal(config);
    case 'kangaroo':
      return new KangarooAnimal(config);
    case 'hare':
      return new HareAnimal(config);
    case 'pig':
      return new PigAnimal(config);
    case 'goose':
      return new GooseAnimal(config);
    case 'swan':
      return new SwanAnimal(config);
  }
}

const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();

export interface AnimalKillMetadata {
  killerSourceId?: string;
  weaponId?: string;
  causedByPlayer: boolean;
  isEnvironmentalDeath: boolean;
}

export interface WildlifeCallbacks {
  onAnimalKilled?: (
    animalId: string,
    species: AnimalSpecies,
    position: THREE.Vector3,
    drops: AnimalLootDrop[],
    killMeta?: AnimalKillMetadata,
  ) => void;
  onAnimalRemovedOrDied?: (animalId: string) => void;
  onPredatorHitPlayer?: (
    animalId: string,
    species: AnimalSpecies,
    damage: number,
  ) => void;
  onAnimalVocalize?: (
    animalId: string,
    species: AnimalSpecies,
    behaviorState: AnimalBehaviorState,
    x: number,
    y: number,
    z: number,
  ) => void;
  onAnimalStep?: (
    animalId: string,
    species: AnimalSpecies,
    gait: 'walk' | 'run' | 'gallop',
    x: number,
    y: number,
    z: number,
    inWater: boolean,
  ) => void;
  onAnimalJump?: (
    animalId: string,
    species: AnimalSpecies,
    x: number,
    y: number,
    z: number,
  ) => void;
  onAnimalLand?: (
    animalId: string,
    species: AnimalSpecies,
    x: number,
    y: number,
    z: number,
    inWater: boolean,
    impactStrength: number,
  ) => void;
  onAnimalEat?: (
    animalId: string,
    species: AnimalSpecies,
    x: number,
    y: number,
    z: number,
  ) => void;
  onCompanionDamaged?: (
    animalId: string,
    species: AnimalSpecies,
    damage: number,
    hp: number,
    maxHp: number,
    killed: boolean,
    x: number,
    y: number,
    z: number,
    attackerId?: string,
  ) => void;
}

export interface AnimalStrikeMatch {
  animal: Animal;
  distSq: number;
}

/**
 * Manages open-world biome-aware wildlife & livestock across 24 species:
 * - Spatial hash grid & staggered distance-tiered updates
 * - Pooled articulated 3D rigs near player + InstancedMesh LODs mid-distance
 * - Ecological biome/climate/hydrology chunk spawning & habitat variants
 * - Player melee & projectile combat targeting, death collapse, loot drops, audio, and persistence
 */
export class WildlifeManager {
  public readonly animals: Animal[] = [];

  private readonly rootGroup = new THREE.Group();
  private readonly rigContainer = new THREE.Group();
  private readonly assets: WildlifeSharedAssets;
  private readonly rigPool: AnimalRigPool;

  private readonly spatialBuckets = new Map<number, Animal[]>();
  private readonly bucketPool: Animal[][] = [];
  private activeBuckets: Animal[][] = [];

  private readonly lodMeshes: Record<AnimalSpecies, THREE.InstancedMesh>;
  private readonly lodCounts: Record<AnimalSpecies, number> = createEmptyLodCounts();

  private readonly nearCandidates: Animal[] = [];
  private readonly nearbyEntryPool: NearbyAnimalEntry[] = [];
  private readonly dynamicAnimalPool: DynamicCircleObstacle[] = [];
  private readonly dynamicAnimalActive: DynamicCircleObstacle[] = [];
  private queryCollidersFn: ((x: number, z: number) => WorldCollider[]) | null = null;
  private getDynamicCartObstaclesFn: (() => readonly DynamicBoxObstacle[]) | null = null;
  private readonly animalsByChunk = new Map<string, Animal[]>();
  private readonly killedAnimalIds = new Set<string>();
  private readonly isSoftwareGl: boolean;
  private readonly tickCtx: WildlifeTickContext;
  private callbacks: WildlifeCallbacks = {};
  private frameCounter = 0;
  private lastVocalizeElapsed = -99;
  private lastAnimalStepElapsed = -99;
  private lastAnimalEatElapsed = -99;

  private nearRigDistSq = NEAR_RIG_DIST_SQ;
  private shadowDistSq = RIG_SHADOW_DIST_SQ;
  private midLodDistSq = MID_LOD_DIST_SQ;
  private maxActiveRigs = MAX_ACTIVE_RIGS;
  private shadowsEnabled = true;
  private farPause = false;
  private infiniteStamina = false;
  private visibleAnimalCount = 0;
  private networkRemoteControlled = false;
  private remoteTargets: RemoteWildlifePlayerTarget[] = [];
  private readonly nameplateRenderer: AnimalNameplateRenderer;
  private nameplateOptions: AnimalNameplateRenderOptions = { language: 'en' };
  private readonly lastSyncSnapshot = new Map<
    string,
    {
      x: number;
      y: number;
      z: number;
      yaw: number;
      state: string;
      hp: number;
      isDead: boolean;
      grounded: boolean;
      animState: string;
      customName: string | null;
      ownershipState: string;
      companionCommand?: string;
      guardTargetAnimalId?: string | null;
    }
  >();
  private externalAttackAnimalHandler?: WildlifeTickContext['onCompanionAttackAnimal'];

  constructor(
    scene: THREE.Scene,
    contactShadowMap: THREE.Texture,
    isSoftwareGl: boolean,
    _seed: number,
    isVillageClearance: (x: number, z: number) => boolean,
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.assets = createWildlifeSharedAssets(contactShadowMap);
    this.rigContainer.name = 'WildlifeRigContainer';
    this.rootGroup.add(this.rigContainer);

    this.rigPool = new AnimalRigPool(this.rigContainer, this.assets, isSoftwareGl);
    this.nameplateRenderer = new AnimalNameplateRenderer(this.rootGroup);

    this.lodMeshes = {} as Record<AnimalSpecies, THREE.InstancedMesh>;
    for (let i = 0; i < SPECIES_LIST.length; i++) {
      const sp = SPECIES_LIST[i];
      const mesh = this.createSpeciesLodMesh(sp, SPECIES_LOD_CAPACITY[sp]);
      this.lodMeshes[sp] = mesh;
      this.rootGroup.add(mesh);
    }

    this.tickCtx = {
      dt: 0,
      elapsed: 0,
      worldHours: 8.5,
      playerPos: new THREE.Vector3(),
      isNearPlayer: false,
      queryCollidersNear: (x, z) => (this.queryCollidersFn ? this.queryCollidersFn(x, z) : []),
      queryNearbyAnimals: this.queryNearbyAnimals,
      getDynamicCartObstacles: () =>
        this.getDynamicCartObstaclesFn ? this.getDynamicCartObstaclesFn() : [],
      getDynamicAnimalObstacles: this.getDynamicAnimalObstacles,
      isVillageClearance,
      onPredatorHitPlayer: (animalId, species, damage) => {
        this.callbacks.onPredatorHitPlayer?.(animalId, species, damage);
      },
      onAnimalVocalize: (animalId, species, behaviorState, x, y, z) => {
        if (!this.callbacks.onAnimalVocalize) return;
        if (species === 'dog') {
          this.callbacks.onAnimalVocalize(animalId, species, behaviorState, x, y, z);
          return;
        }
        if (this.tickCtx.elapsed - this.lastVocalizeElapsed < VOCALIZE_GLOBAL_COOLDOWN_SEC) {
          return;
        }
        this.lastVocalizeElapsed = this.tickCtx.elapsed;
        this.callbacks.onAnimalVocalize(animalId, species, behaviorState, x, y, z);
      },
      onAnimalStep: (animalId, species, gait, x, y, z, inWater) => {
        if (!this.callbacks.onAnimalStep) return;
        const p = this.tickCtx.playerPos;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz > ANIMAL_STEP_AUDIO_DIST_SQ) return;
        if (species !== 'horse' && species !== 'camel' && species !== 'dromedary') {
          const now = this.tickCtx.elapsed;
          if (now < this.lastAnimalStepElapsed) this.lastAnimalStepElapsed = -99;
          if (now - this.lastAnimalStepElapsed < ANIMAL_STEP_GLOBAL_COOLDOWN_SEC) return;
          this.lastAnimalStepElapsed = now;
        }
        this.callbacks.onAnimalStep(animalId, species, gait, x, y, z, inWater);
      },
      onAnimalJump: (animalId, species, x, y, z) => {
        if (!this.callbacks.onAnimalJump) return;
        const p = this.tickCtx.playerPos;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz > ANIMAL_JUMP_LAND_AUDIO_DIST_SQ) return;
        this.callbacks.onAnimalJump(animalId, species, x, y, z);
      },
      onAnimalLand: (animalId, species, x, y, z, inWater, impactStrength) => {
        if (!this.callbacks.onAnimalLand) return;
        const p = this.tickCtx.playerPos;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz > ANIMAL_JUMP_LAND_AUDIO_DIST_SQ) return;
        this.callbacks.onAnimalLand(animalId, species, x, y, z, inWater, impactStrength);
      },
      onAnimalEat: (animalId, species, x, y, z) => {
        if (!this.callbacks.onAnimalEat) return;
        const p = this.tickCtx.playerPos;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz > ANIMAL_EAT_AUDIO_DIST_SQ) return;
        const now = this.tickCtx.elapsed;
        if (now < this.lastAnimalEatElapsed) this.lastAnimalEatElapsed = -99;
        if (now - this.lastAnimalEatElapsed < ANIMAL_EAT_GLOBAL_COOLDOWN_SEC) return;
        this.lastAnimalEatElapsed = now;
        this.callbacks.onAnimalEat(animalId, species, x, y, z);
      },
      getOwnedFollowSlot: (animalId, ownerPlayerId) =>
        this.getOwnedFollowSlot(animalId, ownerPlayerId),
      getCompanionAnimalInfoById: (animalId) => {
        const a = this.getAnimalById(animalId);
        if (!a) return null;
        return {
          id: a.id,
          species: a.species,
          x: a.position.x,
          y: a.position.y,
          z: a.position.z,
          bodyRadius: a.traits.bodyRadius,
          isDead: a.isDead,
          airborne: a.blackboard.airborne,
          ownershipState: a.ownershipState,
          temperament: a.traits.temperament,
        };
      },
      getGuardedLivestockAnchor: (ownerPlayerId, preferredAnimalId) =>
        this.computeGuardedLivestockAnchor(ownerPlayerId, preferredAnimalId),
      onCompanionAttackAnimal: (attackerAnimalId, ownerPlayerId, targetAnimalId, damage) => {
        const attacker = this.getAnimalById(attackerAnimalId);
        const target = this.getAnimalById(targetAnimalId);
        if (!attacker || attacker.isDead || !target || target.isDead) return false;
        // Safety invariant: companion dogs NEVER damage owned/tamed animals
        if (attacker.species === 'dog' && target.isTamedOrOwned()) {
          return false;
        }
        if (this.externalAttackAnimalHandler) {
          return this.externalAttackAnimalHandler(
            attackerAnimalId,
            ownerPlayerId,
            targetAnimalId,
            damage,
          );
        }
        const res = this.damageAnimal(
          targetAnimalId,
          damage,
          attacker.position.x,
          attacker.position.z,
          `animal:${attackerAnimalId}`,
        );
        return res.hit;
      },
    };

    scene.add(this.rootGroup);
  }

  public setCompanionContextProviders(providers: {
    resolveCompanionOwnerPos?: (ownerPlayerId: string) => CompanionOwnerPosInfo | null;
    queryHostileEnemies?: (x: number, z: number, radius: number) => CompanionEnemyTargetInfo[];
    getEnemyTargetById?: (enemyId: string) => CompanionEnemyTargetInfo | null;
    onCompanionAttackEnemy?: WildlifeTickContext['onCompanionAttackEnemy'];
    onCompanionAttackAnimal?: WildlifeTickContext['onCompanionAttackAnimal'];
  }): void {
    this.tickCtx.resolveCompanionOwnerPos = providers.resolveCompanionOwnerPos;
    this.tickCtx.queryHostileEnemies = providers.queryHostileEnemies;
    this.tickCtx.getEnemyTargetById = providers.getEnemyTargetById;
    this.tickCtx.onCompanionAttackEnemy = providers.onCompanionAttackEnemy;
    this.externalAttackAnimalHandler = providers.onCompanionAttackAnimal;
  }

  public getOwnedDogs(ownerPlayerId?: string | null): Animal[] {
    const out: Animal[] = [];
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead || a.species !== 'dog' || !a.isTamedOrOwned()) continue;
      if (ownerPlayerId && a.ownerPlayerId !== ownerPlayerId) continue;
      out.push(a);
    }
    out.sort((a, b) => a.id.localeCompare(b.id));
    return out;
  }

  public getOwnedFollowSlot(
    animalId: string,
    ownerPlayerId: string,
  ): { index: number; total: number } {
    const dogs = this.getOwnedDogs(ownerPlayerId);
    const followers: Animal[] = [];
    for (let i = 0; i < dogs.length; i++) {
      const d = dogs[i];
      if (d.companionCommand === 'follow' || d.companionCommand === 'none') {
        followers.push(d);
      }
    }
    const idx = followers.findIndex((d) => d.id === animalId);
    if (idx === -1) {
      return { index: 0, total: Math.max(1, followers.length) };
    }
    return { index: idx, total: followers.length };
  }

  private computeGuardedLivestockAnchor(
    ownerPlayerId: string | null,
    preferredAnimalId: string | null,
  ): CompanionGuardAnchor | null {
    if (preferredAnimalId) {
      const pref = this.getAnimalById(preferredAnimalId);
      if (pref && !pref.isDead && pref.species !== 'dog' && pref.isTamedOrOwned()) {
        return { x: pref.position.x, y: pref.position.y, z: pref.position.z, radius: 16 };
      }
    }
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let count = 0;
    let maxDist = 8;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead || a.species === 'dog' || !a.isTamedOrOwned()) continue;
      if (ownerPlayerId && a.ownerPlayerId && a.ownerPlayerId !== ownerPlayerId) continue;
      sumX += a.position.x;
      sumY += a.position.y;
      sumZ += a.position.z;
      count++;
    }
    if (count === 0) return null;
    const cx = sumX / count;
    const cy = sumY / count;
    const cz = sumZ / count;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead || a.species === 'dog' || !a.isTamedOrOwned()) continue;
      if (ownerPlayerId && a.ownerPlayerId && a.ownerPlayerId !== ownerPlayerId) continue;
      const d = Math.hypot(a.position.x - cx, a.position.z - cz);
      if (d + 8 > maxDist) maxDist = Math.min(28, d + 8);
    }
    return { x: cx, y: cy, z: cz, radius: maxDist };
  }

  public issueDogCommand(
    dogId: string,
    ownerPlayerId: string,
    mode: CompanionCommandMode | 'stop_attacking' | 'return_to_owner',
    opts?: {
      guardAnchor?: CompanionGuardAnchor | null;
      guardTargetAnimalId?: string | null;
      targetKind?: CompanionTargetKind | null;
      targetId?: string | null;
    },
  ): boolean {
    const dog = this.getAnimalById(dogId);
    if (!dog || dog.isDead || dog.species !== 'dog' || !dog.isTamedOrOwned()) return false;
    if (dog.ownerPlayerId && dog.ownerPlayerId !== ownerPlayerId) return false;

    if (mode === 'stop_attacking') {
      dog.stopCompanionAttack();
      return true;
    }
    if (mode === 'return_to_owner') {
      dog.returnCompanionToOwner();
      return true;
    }
    if (mode === 'attack_target') {
      if (!opts?.targetKind || !opts?.targetId) return false;
      if (opts.targetKind === 'animal') {
        const target = this.getAnimalById(opts.targetId);
        if (!target || target.isDead || target.id === dog.id || target.isTamedOrOwned()) {
          return false;
        }
      }
    }
    dog.setCompanionCommand(mode, opts);
    return true;
  }

  public issueAllDogsCommand(
    ownerPlayerId: string,
    mode: 'follow' | 'sit' | 'stay',
  ): number {
    const dogs = this.getOwnedDogs(ownerPlayerId);
    let updated = 0;
    for (let i = 0; i < dogs.length; i++) {
      dogs[i].setCompanionCommand(mode);
      updated++;
    }
    return updated;
  }

  public getCompanionTargetsForEnemies(
    x: number,
    z: number,
    radius: number,
  ): Array<{ id: string; x: number; y: number; z: number; hitRadius: number }> {
    const out: Array<{ id: string; x: number; y: number; z: number; hitRadius: number }> = [];
    const rSq = radius * radius;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead || a.species !== 'dog' || !a.isTamedOrOwned()) continue;
      const dx = a.position.x - x;
      const dz = a.position.z - z;
      if (dx * dx + dz * dz <= rSq) {
        out.push({
          id: a.id,
          x: a.position.x,
          y: a.position.y,
          z: a.position.z,
          hitRadius: a.traits.bodyRadius,
        });
      }
    }
    return out;
  }

  public setColliderQuery(fn: (x: number, z: number) => WorldCollider[]): void {
    this.queryCollidersFn = fn;
  }

  public setDynamicCartObstacleProvider(fn: () => readonly DynamicBoxObstacle[]): void {
    this.getDynamicCartObstaclesFn = fn;
  }

  public getDynamicAnimalObstacles = (): readonly DynamicCircleObstacle[] => {
    return this.dynamicAnimalActive;
  };

  public setCallbacks(callbacks: WildlifeCallbacks): void {
    this.callbacks = callbacks;
  }

  public setNameplateOptions(options: AnimalNameplateRenderOptions): void {
    this.nameplateOptions = { ...this.nameplateOptions, ...options };
  }

  public setNameplatesEnabled(enabled: boolean): void {
    this.nameplateRenderer.setEnabled(enabled);
  }

  public setNameplateVisibilityDistance(maxDist: number, fadeStartDist?: number): void {
    this.nameplateRenderer.setVisibilityDistance(maxDist, fadeStartDist);
  }

  public releaseNameplate(animalId: string): void {
    this.nameplateRenderer.releaseForAnimal(animalId);
  }

  public setNetworkRemoteControlled(remote: boolean): void {
    if (this.networkRemoteControlled === remote) return;
    this.networkRemoteControlled = remote;
    for (let i = 0; i < this.animals.length; i++) {
      this.animals[i].setNetworkRemoteControlled(remote);
    }
  }

  public setMultiplayerTargets(
    localPlayerId: string | undefined,
    remoteTargets: RemoteWildlifePlayerTarget[],
    onPredatorHitRemotePlayer?: (
      animalId: string,
      species: AnimalSpecies,
      damage: number,
      targetPlayerId: string,
    ) => void,
  ): void {
    this.remoteTargets = remoteTargets;
    this.tickCtx.localPlayerId = localPlayerId;
    this.tickCtx.remoteTargets = remoteTargets;
    this.tickCtx.onPredatorHitRemotePlayer = onPredatorHitRemotePlayer;
  }

  public exportKilledAnimalIds(): string[] {
    return Array.from(this.killedAnimalIds);
  }

  public restoreKilledAnimalIds(ids: string[]): void {
    this.killedAnimalIds.clear();
    for (const id of ids) {
      this.killedAnimalIds.add(id);
    }
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (this.killedAnimalIds.has(a.id)) {
        this.callbacks.onAnimalRemovedOrDied?.(a.id);
        if (a.rig) {
          this.rigPool.release(a.rig);
          a.rig = null;
        }
        this.animals.splice(i, 1);
      }
    }
  }

  private createSpeciesLodMesh(
    species: AnimalSpecies,
    maxCount: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
      this.assets.lodGeos[species],
      this.assets.lodMats[species],
      maxCount,
    );
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.name = `WildlifeLOD_${species}`;
    return mesh;
  }

  /**
   * Deterministically spawns biome-, snow-, and hydrology-matched wildlife & livestock inside an active chunk.
   */
  public spawnChunkWildlife(
    chunkKey: string,
    cx: number,
    cz: number,
    chunkSeed: number,
    chunkSize: number,
    isVillageClearance: (x: number, z: number) => boolean,
  ): void {
    if (this.animalsByChunk.has(chunkKey)) return;

    const centerX = cx * chunkSize;
    const centerZ = cz * chunkSize;
    if (Math.hypot(centerX, centerZ) > PLAYABLE_RADIUS + chunkSize * 0.75) {
      this.animalsByChunk.set(chunkKey, []);
      return;
    }

    const nextR = seededRandom((chunkSeed ^ 0x9e3779b9) >>> 0);
    const spawned: Animal[] = [];
    const halfSpan = chunkSize * 0.44;
    let seq = 0;

    const addAnimal = (animal: Animal) => {
      if (this.killedAnimalIds.has(animal.id)) return;
      animal.setNetworkRemoteControlled(this.networkRemoteControlled);
      if (this.queryCollidersFn) {
        animal.ensureSpawnClearance(
          this.queryCollidersFn,
          this.getDynamicCartObstaclesFn?.(),
        );
      }
      spawned.push(animal);
      this.animals.push(animal);
    };

    const pickValidSpot = (
      species: AnimalSpecies,
      anchorX: number,
      anchorZ: number,
      spread: number,
      minPlayerClearance: number,
      preferMode: SpeciesSpawnRule['preferWater'],
      allowNearVillage = false,
      attempts = 20,
    ): { x: number; z: number } | null => {
      for (let attempt = 0; attempt < attempts; attempt++) {
        const x = anchorX + (nextR() - 0.5) * 2 * spread;
        const z = anchorZ + (nextR() - 0.5) * 2 * spread;
        if (Math.hypot(x, z) > PLAYABLE_RADIUS - 18) continue;
        if (minPlayerClearance > 0 && Math.hypot(x, z - 4) < minPlayerClearance) continue;
        if (preferMode !== 'air' && !allowNearVillage && isVillageClearance(x, z)) continue;
        const h = groundHeightAt(x, z);
        if (!isSuitableEcologicalSpot(species, x, z, h)) continue;

        if (preferMode === 'shore') {
          if (h > WATER_LEVEL + 2.4 && !isNearShorelineAt(x, z, h)) continue;
        } else if (preferMode === 'aquatic') {
          if (h > WATER_LEVEL - 0.65) continue;
        }

        if (!isValidAnimalSpawnLocation(x, z, species)) continue;
        return { x, z };
      }
      return null;
    };

    const isOriginChunk = cx === 0 && cz === 0;

    if (isOriginChunk) {
      // Friendly Oakhollow valley starter fauna & pasture livestock (zero aggressive predators at spawn)
      const pickOriginSpot = (
        species: AnimalSpecies,
        minPlayerClearance: number,
        preferMode: SpeciesSpawnRule['preferWater'] = 'land',
      ) => pickValidSpot(species, centerX, centerZ, halfSpan, minPlayerClearance, preferMode, false, 24);

      for (let i = 0; i < 3; i++) {
        const spot = pickOriginSpot('deer', 20) ?? {
          x: Math.cos(i * 2.1 + 0.5) * (28 + nextR() * 12),
          z: 4 + Math.sin(i * 2.1 + 0.5) * (28 + nextR() * 12),
        };
        if (!isVillageClearance(spot.x, spot.z) && isValidAnimalSpawnLocation(spot.x, spot.z, 'deer')) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies('deer', {
              id: `chunk-${chunkKey}-deer-${idNum}`,
              home: spot,
              scale: 0.92 + nextR() * 0.2,
              seed: chunkSeed + idNum * 31 + 101,
              variant: resolveHabitatVariant('deer', spot.x, spot.z, nextR()),
            }),
          );
        }
      }

      for (let i = 0; i < 3; i++) {
        const spot = pickOriginSpot('rabbit', 15);
        if (spot) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies('rabbit', {
              id: `chunk-${chunkKey}-rabbit-${idNum}`,
              home: spot,
              scale: 0.88 + nextR() * 0.22,
              seed: chunkSeed + idNum * 37 + 202,
              variant: resolveHabitatVariant('rabbit', spot.x, spot.z, nextR()),
            }),
          );
        }
      }

      for (let i = 0; i < 2; i++) {
        const spot = pickOriginSpot('squirrel', 14);
        if (spot) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies('squirrel', {
              id: `chunk-${chunkKey}-squirrel-${idNum}`,
              home: spot,
              scale: 0.92 + nextR() * 0.18,
              seed: chunkSeed + idNum * 43 + 255,
              variant: Math.floor(nextR() * 3) % 3,
            }),
          );
        }
      }

      const originFoxSpot = pickOriginSpot('fox', 22);
      if (originFoxSpot) {
        const idNum = seq++;
        addAnimal(
          createAnimalBySpecies('fox', {
            id: `chunk-${chunkKey}-fox-${idNum}`,
            home: originFoxSpot,
            scale: 0.92 + nextR() * 0.14,
            seed: chunkSeed + idNum * 41 + 311,
            variant: resolveHabitatVariant('fox', originFoxSpot.x, originFoxSpot.z, nextR()),
          }),
        );
      }

      // Livestock near Oakhollow pasture fringe
      const safePasture = findNearestValidLand(72, -34, 4, 0.32, 40);
      const pastureAnchorX = safePasture.x;
      const pastureAnchorZ = safePasture.z;
      for (let i = 0; i < 2; i++) {
        const idNum = seq++;
        const cowSpot = findNearestValidLand(pastureAnchorX + i * 7, pastureAnchorZ + i * 3, 3.5, 0.34, 24);
        addAnimal(
          createAnimalBySpecies('cow', {
            id: `chunk-${chunkKey}-cow-${idNum}`,
            home: { x: cowSpot.x, z: cowSpot.z },
            scale: 0.95 + nextR() * 0.14,
            seed: chunkSeed + idNum * 53 + 601,
            variant: idNum % 3,
          }),
        );
      }
      for (let i = 0; i < 3; i++) {
        const idNum = seq++;
        const sheepSpot = findNearestValidLand(pastureAnchorX - 10 + i * 5, pastureAnchorZ + 8, 3.5, 0.34, 24);
        addAnimal(
          createAnimalBySpecies('sheep', {
            id: `chunk-${chunkKey}-sheep-${idNum}`,
            home: { x: sheepSpot.x, z: sheepSpot.z },
            scale: 0.94 + nextR() * 0.14,
            seed: chunkSeed + idNum * 59 + 701,
            variant: idNum % 3,
          }),
        );
      }
      for (let i = 0; i < 3; i++) {
        const idNum = seq++;
        const chickenSpot = findNearestValidLand(46 + i * 3.5, -26 + i * 2.5, 3.5, 0.34, 24);
        addAnimal(
          createAnimalBySpecies('chicken', {
            id: `chunk-${chunkKey}-chicken-${idNum}`,
            home: { x: chickenSpot.x, z: chickenSpot.z },
            scale: 0.92 + nextR() * 0.16,
            seed: chunkSeed + idNum * 61 + 801,
            variant: idNum % 3,
          }),
        );
      }

      // Starter transport & pasture animals near Oakhollow meadows (horses, ponies, donkeys, pigs)
      for (let i = 0; i < 3; i++) {
        const idNum = seq++;
        const horseSpot = findNearestValidLand(
          pastureAnchorX - 18 + i * 6.5,
          pastureAnchorZ - 12 + i * 4.5,
          3.8,
          0.34,
          28,
        );
        const ageStage: AnimalAgeStage = i === 2 ? 'young' : 'adult';
        addAnimal(
          createAnimalBySpecies('horse', {
            id: `chunk-${chunkKey}-horse-${idNum}`,
            home: { x: horseSpot.x, z: horseSpot.z },
            scale: 0.96 + nextR() * 0.12,
            seed: chunkSeed + idNum * 73 + 841,
            variant: (chunkSeed + i * 2) % 6,
            ageStage,
            gender: i % 2 === 0 ? 'male' : 'female',
          }),
        );
      }
      {
        const idNum = seq++;
        const donkeySpot = findNearestValidLand(pastureAnchorX + 14, pastureAnchorZ + 6, 3.8, 0.34, 28);
        addAnimal(
          createAnimalBySpecies('donkey', {
            id: `chunk-${chunkKey}-donkey-${idNum}`,
            home: { x: donkeySpot.x, z: donkeySpot.z },
            scale: 0.95 + nextR() * 0.1,
            seed: chunkSeed + idNum * 79 + 863,
            variant: 0,
            ageStage: 'adult',
            gender: 'male',
          }),
        );
      }
      {
        const idNum = seq++;
        const ponySpot = findNearestValidLand(pastureAnchorX - 6, pastureAnchorZ - 18, 3.8, 0.34, 28);
        addAnimal(
          createAnimalBySpecies('pony', {
            id: `chunk-${chunkKey}-pony-${idNum}`,
            home: { x: ponySpot.x, z: ponySpot.z },
            scale: 0.96 + nextR() * 0.1,
            seed: chunkSeed + idNum * 83 + 881,
            variant: 1,
            ageStage: 'adult',
            gender: 'female',
          }),
        );
      }
      for (let i = 0; i < 2; i++) {
        const idNum = seq++;
        const pigSpot = findNearestValidLand(52 + i * 4.2, -32 + i * 3.0, 3.5, 0.34, 24);
        addAnimal(
          createAnimalBySpecies('pig', {
            id: `chunk-${chunkKey}-pig-${idNum}`,
            home: { x: pigSpot.x, z: pigSpot.z },
            scale: 0.94 + nextR() * 0.12,
            seed: chunkSeed + idNum * 89 + 899,
            variant: i % 3,
          }),
        );
      }
      for (let i = 0; i < 2; i++) {
        const idNum = seq++;
        const dogSpot = findNearestValidLand(24 + i * 11, -18 + i * 9, 3.0, 0.34, 24);
        addAnimal(
          createAnimalBySpecies('dog', {
            id: `chunk-${chunkKey}-dog-${idNum}`,
            home: { x: dogSpot.x, z: dogSpot.z },
            scale: 0.95 + nextR() * 0.1,
            seed: chunkSeed + idNum * 97 + 919,
            variant: i % 3,
          }),
        );
      }
      for (let i = 0; i < 4; i++) {
        const spot = pickOriginSpot('bird', 12, 'air');
        if (spot) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies('bird', {
              id: `chunk-${chunkKey}-bird-${idNum}`,
              home: spot,
              scale: 0.9 + nextR() * 0.24,
              seed: chunkSeed + idNum * 47 + 505,
              variant: resolveHabitatVariant('bird', spot.x, spot.z, nextR()),
            }),
          );
        }
      }

      // Any river or pond overlapping the origin chunk gets gentle waterfowl / fish / frogs
      for (let i = 0; i < 2; i++) {
        const duckSpot = pickOriginSpot('duck', 14, 'shore');
        if (duckSpot) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies('duck', {
              id: `chunk-${chunkKey}-duck-${idNum}`,
              home: duckSpot,
              scale: 0.94 + nextR() * 0.14,
              seed: chunkSeed + idNum * 67 + 909,
              variant: resolveHabitatVariant('duck', duckSpot.x, duckSpot.z, nextR()),
            }),
          );
        }
      }
      for (let i = 0; i < 3; i++) {
        const fishSpot = pickOriginSpot('fish', 10, 'aquatic');
        if (fishSpot) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies('fish', {
              id: `chunk-${chunkKey}-fish-${idNum}`,
              home: fishSpot,
              scale: 0.9 + nextR() * 0.28,
              seed: chunkSeed + idNum * 71 + 977,
              variant: resolveHabitatVariant('fish', fishSpot.x, fishSpot.z, nextR()),
            }),
          );
        }
      }
    } else {
      // Sample distinct ecological pockets across this chunk so rivers, shorelines, peaks, and clearings
      // all contribute authentic wildlife even inside heterogeneous chunks.
      const samplePts: Array<{ x: number; z: number; zone: EcologicalZone }> = [];
      const probeOffsets = [
        [0, 0],
        [-halfSpan * 0.62, -halfSpan * 0.62],
        [halfSpan * 0.62, -halfSpan * 0.62],
        [-halfSpan * 0.62, halfSpan * 0.62],
        [halfSpan * 0.62, halfSpan * 0.62],
        [0, -halfSpan * 0.72],
        [halfSpan * 0.72, 0],
      ];
      for (let p = 0; p < probeOffsets.length; p++) {
        const px = centerX + probeOffsets[p][0] + (nextR() - 0.5) * 14;
        const pz = centerZ + probeOffsets[p][1] + (nextR() - 0.5) * 14;
        if (Math.hypot(px, pz) > PLAYABLE_RADIUS - 20) continue;
        samplePts.push({ x: px, z: pz, zone: classifyEcologicalZoneAt(px, pz) });
      }

      // Deduplicate dominant zones plus reserve slots so we spawn 3–5 ecological groups per chunk
      const usedZones = new Set<EcologicalZone>();
      const chosenProbes: Array<{ x: number; z: number; zone: EcologicalZone }> = [];
      for (let p = 0; p < samplePts.length; p++) {
        if (!usedZones.has(samplePts[p].zone)) {
          usedZones.add(samplePts[p].zone);
          chosenProbes.push(samplePts[p]);
        }
      }
      // Guarantee up to 4 ecological rolls by topping up with remaining primary zone probes
      while (chosenProbes.length < 4 && samplePts.length > 0) {
        const extra = samplePts[Math.floor(nextR() * samplePts.length)];
        chosenProbes.push(extra);
      }

      const maxPerChunk = 11;
      for (let g = 0; g < chosenProbes.length && spawned.length < maxPerChunk; g++) {
        const probe = chosenProbes[g];
        const rules = ECOLOGICAL_SPAWN_TABLES[probe.zone];
        if (!rules || rules.length === 0) continue;

        let totalWeight = 0;
        for (let r = 0; r < rules.length; r++) {
          if (rules[r].species === 'crocodile' && !isWarmWetlandAt(probe.x, probe.z)) continue;
          totalWeight += rules[r].weight;
        }
        if (totalWeight <= 0) continue;

        let roll = nextR() * totalWeight;
        let selected: SpeciesSpawnRule = rules[0];
        for (let r = 0; r < rules.length; r++) {
          if (rules[r].species === 'crocodile' && !isWarmWetlandAt(probe.x, probe.z)) continue;
          roll -= rules[r].weight;
          if (roll <= 0) {
            selected = rules[r];
            break;
          }
        }

        const countSpan = Math.max(0, selected.maxGroup - selected.minGroup);
        const targetGroupSize = selected.minGroup + Math.floor(nextR() * (countSpan + 0.99));
        const allowDomesticVillage =
          selected.species === 'cow' ||
          selected.species === 'sheep' ||
          selected.species === 'chicken' ||
          selected.species === 'horse' ||
          selected.species === 'pony' ||
          selected.species === 'donkey' ||
          selected.species === 'mule' ||
          selected.species === 'ox' ||
          selected.species === 'pig';
        const preferMode = selected.preferWater ?? 'land';

        const anchor = pickValidSpot(
          selected.species,
          probe.x,
          probe.z,
          preferMode === 'aquatic' || preferMode === 'shore' ? 28 : 34,
          selected.minPlayerClearance,
          preferMode,
          allowDomesticVillage,
          18,
        );
        if (!anchor) continue;

        const herdYoungEligible = HERD_YOUNG_ELIGIBLE_SPECIES.has(selected.species);
        const genders = getAnimalDefinition(selected.species).supportedGenders;

        for (let k = 0; k < targetGroupSize && spawned.length < maxPerChunk; k++) {
          const spot =
            k === 0
              ? anchor
              : pickValidSpot(
                  selected.species,
                  anchor.x,
                  anchor.z,
                  preferMode === 'aquatic' ? 9 : 11,
                  selected.minPlayerClearance,
                  preferMode,
                  allowDomesticVillage,
                  10,
                );
          if (!spot) continue;

          const idNum = seq++;
          const scale =
            selected.scaleMin + nextR() * Math.max(0.01, selected.scaleMax - selected.scaleMin);
          const variant = resolveHabitatVariant(selected.species, spot.x, spot.z, nextR());
          const ageStage: AnimalAgeStage =
            k > 0 && herdYoungEligible && nextR() < 0.25 ? 'young' : 'adult';
          const gender: AnimalGender =
            genders.length > 1 && nextR() < 0.5 ? genders[1] : genders[0];
          addAnimal(
            createAnimalBySpecies(selected.species, {
              id: `chunk-${chunkKey}-${selected.species}-${idNum}`,
              home: spot,
              scale,
              seed: chunkSeed + idNum * 47 + 131,
              variant,
              ageStage,
              gender,
            }),
          );
        }
      }

      // Ensure ambient songbirds/eagles occasionally patrol chunks where aquatic probes dominated
      const hasAvian = spawned.some((a) => a.traits.canFly);
      if (!hasAvian && spawned.length < maxPerChunk && nextR() < 0.72) {
        const centerZone = classifyEcologicalZoneAt(centerX, centerZ);
        const skySpecies: AnimalSpecies =
          centerZone === 'Mountains' || centerZone === 'SnowAlpine' ? 'eagle' : 'bird';
        const skySpot = pickValidSpot(skySpecies, centerX, centerZ, halfSpan, 14, 'air', true, 12);
        if (skySpot) {
          const idNum = seq++;
          addAnimal(
            createAnimalBySpecies(skySpecies, {
              id: `chunk-${chunkKey}-${skySpecies}-${idNum}`,
              home: skySpot,
              scale: 0.92 + nextR() * 0.22,
              seed: chunkSeed + idNum * 53 + 505,
              variant: resolveHabitatVariant(skySpecies, skySpot.x, skySpot.z, nextR()),
            }),
          );
        }
      }
    }

    this.animalsByChunk.set(chunkKey, spawned);
  }

  public unloadChunkWildlife(chunkKey: string): void {
    const list = this.animalsByChunk.get(chunkKey);
    if (!list) return;

    if (list.length > 0) {
      const removeSet = new Set(list);
      for (let i = this.animals.length - 1; i >= 0; i--) {
        const a = this.animals[i];
        if (!removeSet.has(a)) continue;
        // Never unload tamed, owned, mounted, led, tethered, or hitched animals across chunk boundaries
        if (
          a.isTamedOrOwned() ||
          a.riderPlayerId !== null ||
          a.leaderPlayerId !== null ||
          a.caravanLeaderAnimalId !== null ||
          a.hasCaravanFollowers ||
          a.tetherAnchorId !== null ||
          a.cartId !== null
        ) {
          continue;
        }
        this.nameplateRenderer.releaseForAnimal(a.id);
        this.callbacks.onAnimalRemovedOrDied?.(a.id);
        if (a.rig) {
          this.rigPool.release(a.rig);
          a.rig = null;
        }
        this.animals.splice(i, 1);
      }
    }

    this.animalsByChunk.delete(chunkKey);
  }

  public getMidLodDistSq(): number {
    return this.midLodDistSq;
  }

  public resetQuestAnimalsForQuest(questId: string): void {
    const prefix = `qanimal:${questId}:`;
    for (const id of Array.from(this.killedAnimalIds)) {
      if (id.startsWith(prefix)) {
        this.killedAnimalIds.delete(id);
      }
    }
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (!a.id.startsWith(prefix)) continue;
      if (
        a.isTamedOrOwned() ||
        a.riderPlayerId !== null ||
        a.leaderPlayerId !== null ||
        a.caravanLeaderAnimalId !== null ||
        a.hasCaravanFollowers ||
        a.tetherAnchorId !== null ||
        a.cartId !== null
      ) {
        continue;
      }
      this.nameplateRenderer.releaseForAnimal(a.id);
      if (a.rig) {
        this.rigPool.release(a.rig);
        a.rig = null;
      }
      this.animals.splice(i, 1);
    }
  }

  /**
   * Ensures active `animal:*` hunting objectives have enough valid alive non-bird
   * animals near the quest/player area, spawning deterministic `qanimal:` targets
   * in valid habitat if world spawns are depleted or unloaded.
   */
  public ensureQuestAnimals(
    objectives: ReadonlyArray<{
      questId: string;
      objectiveId: string;
      enemyType: string;
      remainingCount: number;
      requiredCount?: number;
      targetX?: number;
      targetZ?: number;
    }>,
    opts: {
      playerPos: THREE.Vector3;
      isVillageClearance: (x: number, z: number) => boolean;
      queryCollidersNear?: (x: number, z: number) => WorldCollider[];
    },
  ): void {
    const activeQuestObjPrefixes = new Set<string>();
    for (let i = 0; i < objectives.length; i++) {
      const o = objectives[i];
      if (o.enemyType.startsWith('animal:') && o.remainingCount > 0) {
        activeQuestObjPrefixes.add(`qanimal:${o.questId}:${o.objectiveId}:`);
      }
    }

    // Clean up temporary qanimal spawns belonging to completed, failed, or cancelled quests
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (!a.id.startsWith('qanimal:')) continue;
      let ownedByActive = false;
      for (const activePrefix of activeQuestObjPrefixes) {
        if (a.id.startsWith(activePrefix)) {
          ownedByActive = true;
          break;
        }
      }
      if (ownedByActive) continue;
      if (
        a.isTamedOrOwned() ||
        a.riderPlayerId !== null ||
        a.leaderPlayerId !== null ||
        a.tetherAnchorId !== null ||
        a.cartId !== null
      ) {
        continue;
      }
      if (!a.isDead || a.rig === null) {
        this.nameplateRenderer.releaseForAnimal(a.id);
        this.callbacks.onAnimalRemovedOrDied?.(a.id);
        if (a.rig) {
          this.rigPool.release(a.rig);
          a.rig = null;
        }
        this.animals.splice(i, 1);
      }
    }

    const QUEST_ANIMAL_AREA_RADIUS = 85;
    const QUEST_ANIMAL_RECOVER_RADIUS = 98;
    const PLAYER_HUNT_SEARCH_RADIUS = 220;

    for (let i = 0; i < objectives.length; i++) {
      const obj = objectives[i];
      if (!obj.enemyType.startsWith('animal:') || obj.remainingCount <= 0) continue;

      const speciesSpec = obj.enemyType.slice('animal:'.length).toLowerCase();
      const resolvedSpecies: AnimalSpecies = (SPECIES_LIST as ReadonlyArray<string>).includes(
        speciesSpec,
      )
        ? (speciesSpec as AnimalSpecies)
        : 'deer';

      const hasExplicitAnchor =
        typeof obj.targetX === 'number' &&
        Number.isFinite(obj.targetX) &&
        typeof obj.targetZ === 'number' &&
        Number.isFinite(obj.targetZ);
      const anchorX = hasExplicitAnchor ? obj.targetX! : opts.playerPos.x;
      const anchorZ = hasExplicitAnchor ? obj.targetZ! : opts.playerPos.z;

      let matchingAliveCount = 0;
      const existingSlotIds = new Set<string>();
      const prefix = `qanimal:${obj.questId}:${obj.objectiveId}:`;

      for (let aIdx = 0; aIdx < this.animals.length; aIdx++) {
        const a = this.animals[aIdx];
        const isQuestSlot = a.id.startsWith(prefix);
        if (isQuestSlot) existingSlotIds.add(a.id);
        if (a.isDead || a.species === 'bird') continue;
        if (speciesSpec !== 'any' && a.species !== speciesSpec) continue;
        if (!isQuestSlot && a.isTamedOrOwned()) continue;

        if (isQuestSlot && resolvedSpecies !== 'fish') {
          const distFromAnchor = Math.hypot(a.position.x - anchorX, a.position.z - anchorZ);
          const drifted = hasExplicitAnchor && distFromAnchor > QUEST_ANIMAL_RECOVER_RADIUS;
          const h = groundHeightAt(a.position.x, a.position.z);
          const inWater = h < WATER_LEVEL + 0.35;
          const blockedByCol =
            opts.queryCollidersNear !== undefined &&
            isPointBlockedByColliders(a.position.x, a.position.z, 0.7, opts.queryCollidersNear(a.position.x, a.position.z), {
              y: a.position.y,
            });
          if (drifted || inWater || blockedByCol) {
            const reloc = findValidQuestTargetPoint(
              drifted ? anchorX : a.position.x,
              drifted ? anchorZ : a.position.z,
              {
                radius: 0.7,
                minHeightAboveWater: 0.65,
                waterBuffer: 2.5,
                maxSlope: 0.38,
                outsideVillage: true,
                isVillageClearance: opts.isVillageClearance,
                queryCollidersNear: opts.queryCollidersNear,
                minRadius: drifted ? 6 : 0,
                maxRadius: drifted ? 48 : 32,
              },
            );
            const ry = groundHeightAt(reloc.x, reloc.z);
            a.position.set(reloc.x, ry, reloc.z);
            if (a.rig) {
              a.rig.root.position.copy(a.position);
            }
          }
        }

        const dist = Math.hypot(a.position.x - anchorX, a.position.z - anchorZ);
        if (hasExplicitAnchor) {
          if (isQuestSlot || dist <= QUEST_ANIMAL_AREA_RADIUS) {
            matchingAliveCount++;
          }
        } else if (dist <= PLAYER_HUNT_SEARCH_RADIUS) {
          matchingAliveCount++;
        }
      }

      if (matchingAliveCount >= obj.remainingCount) continue;

      const needed = obj.remainingCount - matchingAliveCount;
      let nextSlot = 0;

      for (let s = 0; s < needed; s++) {
        while (
          existingSlotIds.has(`${prefix}${nextSlot}`) ||
          this.killedAnimalIds.has(`${prefix}${nextSlot}`)
        ) {
          nextSlot++;
        }
        const id = `${prefix}${nextSlot}`;
        existingSlotIds.add(id);
        nextSlot++;

        const ang = s * 2.39996 + 0.5;
        const rad = hasExplicitAnchor ? 10 + s * 8 : 26 + s * 10;
        const picked = findValidQuestTargetPoint(
          anchorX + Math.cos(ang) * rad,
          anchorZ + Math.sin(ang) * rad,
          {
            radius: 0.7,
            minHeightAboveWater: resolvedSpecies === 'fish' ? -8 : 0.65,
            waterBuffer: resolvedSpecies === 'fish' ? 0 : 2.8,
            maxSlope: 0.36,
            outsideVillage: true,
            isVillageClearance: opts.isVillageClearance,
            queryCollidersNear: opts.queryCollidersNear,
            allowedBiomes: hasExplicitAnchor
              ? undefined
              : resolvedSpecies === 'camel' ||
                  resolvedSpecies === 'scorpion' ||
                  resolvedSpecies === 'snake' ||
                  resolvedSpecies === 'lizard'
                ? ['Desert', 'Plains']
                : ['Plains', 'Forest', 'Mountains'],
            minRadius: hasExplicitAnchor ? 6 : 12,
            maxRadius: hasExplicitAnchor ? 48 : 135,
          },
        );

        const home = { x: picked.x, z: picked.z };
        const seed = Math.abs(Math.round(picked.x * 23 + picked.z * 37 + nextSlot * 67)) + 2029;
        const variant = resolveHabitatVariant(resolvedSpecies, home.x, home.z, (nextSlot % 3) / 3);
        const animal = createAnimalBySpecies(resolvedSpecies, {
          id,
          home,
          scale: resolvedSpecies === 'rabbit' ? 0.95 : 1.0,
          seed,
          variant,
        });
        animal.setNetworkRemoteControlled(this.networkRemoteControlled);
        this.animals.push(animal);
      }
    }
  }

  /**
   * Finds living animals within player melee strike arc.
   */
  public findAnimalsInStrikeArc(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    range: number,
    minCos: number,
  ): AnimalStrikeMatch[] {
    const results: AnimalStrikeMatch[] = [];
    const maxRangeSq = (range + 1.1) * (range + 1.1);
    const fLen = Math.hypot(forwardDir.x, forwardDir.z) || 1;
    const fx = forwardDir.x / fLen;
    const fz = forwardDir.z / fLen;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead) continue;
      if (a.distSqToPlayer > maxRangeSq) continue;

      const dx = a.position.x - origin.x;
      const dz = a.position.z - origin.z;
      const horizDist = Math.hypot(dx, dz);
      const effectiveReach = range + a.traits.bodyRadius;
      if (horizDist > effectiveReach) continue;

      const dy = Math.abs(a.position.y + a.altitude - origin.y);
      if (dy > 2.6) continue;

      if (horizDist > 0.35) {
        const dot = (dx / horizDist) * fx + (dz / horizDist) * fz;
        if (dot < minCos) continue;
      }

      results.push({ animal: a, distSq: dx * dx + dz * dz });
    }

    results.sort((a, b) => a.distSq - b.distSq);
    return results;
  }

  /**
   * Swept sphere test along a projectile segment [prevPos -> nextPos] against living animals.
   */
  public rayTestProjectile(
    prevPos: THREE.Vector3,
    nextPos: THREE.Vector3,
    hitPadding = 0.35,
  ): Animal | null {
    let best: Animal | null = null;
    let bestT = Infinity;

    const segX = nextPos.x - prevPos.x;
    const segY = nextPos.y - prevPos.y;
    const segZ = nextPos.z - prevPos.z;
    const segLenSq = segX * segX + segY * segY + segZ * segZ;
    if (segLenSq < 0.00001) return null;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead || a.distSqToPlayer > 95 * 95) continue;

      const cx = a.position.x;
      const cy = a.position.y + a.altitude + a.traits.bodyRadius * 0.85;
      const cz = a.position.z;
      const rad = a.traits.bodyRadius + hitPadding;

      const t = Math.max(
        0,
        Math.min(
          1,
          ((cx - prevPos.x) * segX + (cy - prevPos.y) * segY + (cz - prevPos.z) * segZ) /
            segLenSq,
        ),
      );
      const px = prevPos.x + segX * t - cx;
      const py = prevPos.y + segY * t - cy;
      const pz = prevPos.z + segZ * t - cz;
      const dSq = px * px + py * py + pz * pz;

      if (dSq <= rad * rad && t < bestT) {
        bestT = t;
        best = a;
      }
    }

    return best;
  }

  /**
   * Applies damage to an animal by ID, triggering death collapse & drop table on 0 HP.
   */
  public damageAnimal(
    animalId: string,
    amount: number,
    attackerX: number,
    attackerZ: number,
    attackerId?: string,
  ): { hit: boolean; killed: boolean; species?: AnimalSpecies; drops?: AnimalLootDrop[] } {
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.id !== animalId) continue;

      const res = a.takeDamage(amount, attackerX, attackerZ, attackerId);
      if (!res.damaged) return { hit: false, killed: false };

      if (a.species === 'dog' && a.isTamedOrOwned()) {
        this.callbacks.onCompanionDamaged?.(
          a.id,
          a.species,
          amount,
          a.hp,
          a.maxHp,
          res.killed,
          a.position.x,
          a.position.y,
          a.position.z,
          attackerId,
        );
      }

      if (res.killed) {
        this.killedAnimalIds.add(a.id);
        this.nameplateRenderer.releaseForAnimal(a.id);
        this.callbacks.onAnimalRemovedOrDied?.(a.id);
        const drops = (ANIMAL_DROP_TABLES[a.species] ?? []).map((d) => ({ ...d }));
        const causedByPlayer = Boolean(
          attackerId && (attackerId === 'player' || attackerId.startsWith('player:')),
        );
        const weaponId =
          attackerId && attackerId.startsWith('player:')
            ? attackerId.slice('player:'.length)
            : undefined;
        const isEnvironmentalDeath = Boolean(
          !causedByPlayer &&
            attackerId &&
            (attackerId.startsWith('env') ||
              attackerId === 'environment' ||
              attackerId === 'fall' ||
              attackerId === 'water'),
        );
        this.callbacks.onAnimalKilled?.(a.id, a.species, a.position.clone(), drops, {
          killerSourceId: attackerId,
          weaponId,
          causedByPlayer,
          isEnvironmentalDeath,
        });
        return { hit: true, killed: true, species: a.species, drops };
      }

      return { hit: true, killed: false, species: a.species };
    }
    return { hit: false, killed: false };
  }

  public applyAuthoritativeDamage(
    animalId: string,
    hp: number,
    maxHp: number,
    killed: boolean,
    spawnDrops: boolean,
    attackerX?: number,
    attackerZ?: number,
    attackerId?: string,
  ): { hit: boolean; killed: boolean; justKilled: boolean; species?: AnimalSpecies; drops?: AnimalLootDrop[] } {
    const a = this.animals.find((item) => item.id === animalId);
    if (!a) {
      if (killed) {
        this.killedAnimalIds.add(animalId);
      }
      return { hit: false, killed, justKilled: false };
    }

    const justKilled = a.applyAuthoritativeHealth(
      hp,
      maxHp,
      killed,
      attackerX,
      attackerZ,
      attackerId,
    );
    if (killed || justKilled) {
      this.killedAnimalIds.add(a.id);
      this.nameplateRenderer.releaseForAnimal(a.id);
      this.callbacks.onAnimalRemovedOrDied?.(a.id);
    }

    if (justKilled) {
      const drops = (ANIMAL_DROP_TABLES[a.species] ?? []).map((d) => ({ ...d }));
      if (spawnDrops) {
        const weaponId =
          attackerId && attackerId.startsWith('player:')
            ? attackerId.slice('player:'.length)
            : undefined;
        this.callbacks.onAnimalKilled?.(a.id, a.species, a.position.clone(), drops, {
          killerSourceId: attackerId,
          weaponId,
          causedByPlayer: Boolean(attackerId),
          isEnvironmentalDeath: false,
        });
      }
      return { hit: true, killed: true, justKilled: true, species: a.species, drops };
    }

    return { hit: true, killed: a.isDead, justKilled: false, species: a.species };
  }

  public exportSyncDeltas(
    centers: Array<{ x: number; z: number }>,
    maxCount = 8,
    maxRadius = 75,
  ): SyncedEntityDelta[] {
    if (this.networkRemoteControlled || centers.length === 0) return [];
    const rSq = maxRadius * maxRadius;
    const deltas: SyncedEntityDelta[] = [];

    for (let i = 0; i < this.animals.length && deltas.length < maxCount; i++) {
      const a = this.animals[i];
      let near = false;
      for (let c = 0; c < centers.length; c++) {
        const dx = a.position.x - centers[c].x;
        const dz = a.position.z - centers[c].z;
        if (dx * dx + dz * dz <= rSq) {
          near = true;
          break;
        }
      }
      if (!near) continue;

      const yWorld = a.position.y + a.altitude;
      const grounded = !a.blackboard.airborne;
      const animState = a.motion.animationState;
      const prev = this.lastSyncSnapshot.get(a.id);
      if (a.isDead && prev?.isDead) {
        continue;
      }

      const normalizedName = a.customName?.trim() || null;
      const isCompanionDog = a.species === 'dog' && a.isTamedOrOwned();
      const moved =
        !prev ||
        Math.abs(a.position.x - prev.x) > 0.1 ||
        Math.abs(yWorld - prev.y) > 0.1 ||
        Math.abs(a.position.z - prev.z) > 0.1 ||
        Math.abs(a.yaw - prev.yaw) > 0.08 ||
        prev.state !== a.behaviorState ||
        prev.hp !== a.hp ||
        prev.isDead !== a.isDead ||
        prev.grounded !== grounded ||
        prev.animState !== animState ||
        prev.customName !== normalizedName ||
        prev.ownershipState !== a.ownershipState ||
        (isCompanionDog &&
          (prev.companionCommand !== a.companionCommand ||
            prev.guardTargetAnimalId !== a.guardTargetAnimalId));

      if (!moved) continue;

      const x = Math.round(a.position.x * 100) / 100;
      const y = Math.round(yWorld * 100) / 100;
      const z = Math.round(a.position.z * 100) / 100;
      const yaw = Math.round(a.yaw * 1000) / 1000;
      const vx = Math.round(a.velocity.x * 100) / 100;
      const vz = Math.round(a.velocity.z * 100) / 100;

      this.lastSyncSnapshot.set(a.id, {
        x,
        y,
        z,
        yaw,
        state: a.behaviorState,
        hp: a.hp,
        isDead: a.isDead,
        grounded,
        animState,
        customName: normalizedName,
        ownershipState: a.ownershipState,
        companionCommand: isCompanionDog ? a.companionCommand : undefined,
        guardTargetAnimalId: isCompanionDog ? a.guardTargetAnimalId : undefined,
      });

      deltas.push({
        id: a.id,
        kind: 'animal',
        archetype: a.species,
        worldId: 'world-main',
        chunkId: resolveChunkIdAt(x, z),
        x,
        y,
        z,
        yaw,
        vx,
        vz,
        animState,
        grounded,
        state: a.behaviorState,
        hp: a.hp,
        maxHp: a.maxHp,
        alive: !a.isDead,
        loaded: a.rig !== null || a.distSqToPlayer <= this.midLodDistSq,
        isDead: a.isDead,
        customName: normalizedName,
        ownershipState: a.ownershipState,
        ownerPlayerId: a.ownerPlayerId,
        targetPlayerId: a.getChasingPlayerId(),
        ...(isCompanionDog
          ? {
              companionCommand: a.companionCommand,
              priorCompanionCommand: a.priorCompanionCommand,
              guardAnchor: a.guardAnchor,
              guardTargetAnimalId: a.guardTargetAnimalId,
            }
          : {}),
      });
    }

    return deltas;
  }

  public applySyncDeltas(deltas: SyncedEntityDelta[]): void {
    for (let i = 0; i < deltas.length; i++) {
      const d = deltas[i];
      if (d.kind !== 'animal') continue;
      if (d.isDead) {
        this.killedAnimalIds.add(d.id);
      }
      const a = this.animals.find((item) => item.id === d.id);
      if (a) {
        a.applyRemoteSync(d);
      }
    }
  }

  public restoreEntitySnapshots(snaps: WorldEntitySnapshot[]): void {
    for (let i = 0; i < snaps.length; i++) {
      const s = snaps[i];
      if (s.kind !== 'animal') continue;
      if (s.isDead || s.hp <= 0) {
        this.killedAnimalIds.add(s.id);
      }
      const a = this.animals.find((item) => item.id === s.id);
      if (a) {
        a.applyPersistedSnapshot(s);
        if (!a.isDead && this.queryCollidersFn) {
          a.ensureSpawnClearance(
            this.queryCollidersFn,
            this.getDynamicCartObstaclesFn?.(),
          );
        }
      }
    }
  }

  private hashCell(gx: number, gz: number): number {
    return ((gx + 512) << 12) | (gz + 512);
  }

  private rebuildSpatialGrid(): void {
    this.spatialBuckets.clear();
    for (let i = 0; i < this.activeBuckets.length; i++) {
      this.activeBuckets[i].length = 0;
      this.bucketPool.push(this.activeBuckets[i]);
    }
    this.activeBuckets.length = 0;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead) continue;
      const gx = Math.floor(a.position.x / CELL_SIZE);
      const gz = Math.floor(a.position.z / CELL_SIZE);
      const key = this.hashCell(gx, gz);
      let bucket = this.spatialBuckets.get(key);
      if (!bucket) {
        bucket = this.bucketPool.pop() ?? [];
        this.spatialBuckets.set(key, bucket);
        this.activeBuckets.push(bucket);
      }
      bucket.push(a);
    }
  }

  public queryNearbyAnimals = (
    x: number,
    z: number,
    radius: number,
    out: NearbyAnimalEntry[],
  ): NearbyAnimalEntry[] => {
    out.length = 0;
    const cellSpan = Math.max(1, Math.ceil(radius / CELL_SIZE));
    const gx = Math.floor(x / CELL_SIZE);
    const gz = Math.floor(z / CELL_SIZE);
    const rSq = radius * radius;

    for (let dz = -cellSpan; dz <= cellSpan; dz++) {
      for (let dx = -cellSpan; dx <= cellSpan; dx++) {
        const bucket = this.spatialBuckets.get(this.hashCell(gx + dx, gz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const a = bucket[i];
          const adx = a.position.x - x;
          const adz = a.position.z - z;
          if (adx * adx + adz * adz <= rSq) {
            const writeIdx = out.length;
            let entry = this.nearbyEntryPool[writeIdx];
            if (!entry) {
              entry = {
                id: a.id,
                species: a.species,
                diet: a.diet,
                temperament: a.traits.temperament,
                habitat: a.traits.habitat,
                x: a.position.x,
                z: a.position.z,
                behaviorState: a.behaviorState,
                airborne: a.blackboard.airborne,
                inWater: a.blackboard.inWater,
                isDead: a.isDead,
                ownershipState: a.ownershipState,
                bodyRadius: a.traits.bodyRadius,
              };
              this.nearbyEntryPool[writeIdx] = entry;
            } else {
              entry.id = a.id;
              entry.species = a.species;
              entry.diet = a.diet;
              entry.temperament = a.traits.temperament;
              entry.habitat = a.traits.habitat;
              entry.x = a.position.x;
              entry.z = a.position.z;
              entry.behaviorState = a.behaviorState;
              entry.airborne = a.blackboard.airborne;
              entry.inWater = a.blackboard.inWater;
              entry.isDead = a.isDead;
              entry.ownershipState = a.ownershipState;
              entry.bodyRadius = a.traits.bodyRadius;
            }
            out.push(entry);
          }
        }
      }
    }
    return out;
  };

  public alertAt(x: number, z: number, radius: number): void {
    const cellSpan = Math.max(1, Math.ceil(radius / CELL_SIZE));
    const gx = Math.floor(x / CELL_SIZE);
    const gz = Math.floor(z / CELL_SIZE);
    const rSq = radius * radius;

    for (let dz = -cellSpan; dz <= cellSpan; dz++) {
      for (let dx = -cellSpan; dx <= cellSpan; dx++) {
        const bucket = this.spatialBuckets.get(this.hashCell(gx + dx, gz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const a = bucket[i];
          const adx = a.position.x - x;
          const adz = a.position.z - z;
          if (adx * adx + adz * adz <= rSq) {
            a.alertFrom(x, z, 4.5);
          }
        }
      }
    }
  }

  private simThrottleScale = 1;

  public applyGraphicsProfile(profile: ResolvedGraphicsProfile): void {
    this.nearRigDistSq = profile.wildlifeNearDist * profile.wildlifeNearDist;
    this.midLodDistSq = profile.wildlifeMidDist * profile.wildlifeMidDist;
    this.shadowDistSq = profile.entityShadowDist * profile.entityShadowDist;
    this.maxActiveRigs = profile.wildlifeMaxRigs;
    this.shadowsEnabled = profile.shadowEnabled && !this.isSoftwareGl;
    this.farPause = profile.wildlifeFarPause;
    this.simThrottleScale = profile.simThrottleScale;
  }

  public setInfiniteStamina(infinite: boolean): void {
    this.infiniteStamina = infinite;
    this.tickCtx.infiniteStamina = infinite;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead) continue;
      syncAnimalStaminaForMode(a.staminaState, a.species, infinite);
      if (infinite && a.behaviorState === 'exhausted') {
        a.behaviorState =
          a.getOccupiedSeatCount() > 0 || a.riderPlayerId !== null
            ? 'mounted'
            : a.cartId !== null
              ? 'pulling_cart'
              : a.leaderPlayerId !== null
                ? 'led'
                : 'idle';
      }
    }
  }

  public getAnimalById(id: string): Animal | undefined {
    for (let i = 0; i < this.animals.length; i++) {
      if (this.animals[i].id === id) return this.animals[i];
    }
    return undefined;
  }

  public getAnimals(): readonly Animal[] {
    return this.animals;
  }

  public findNearestInteractableAnimal(
    pos: THREE.Vector3,
    maxDist = 3.8,
  ): Animal | null {
    let best: Animal | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead) continue;
      if (!canAnimalInteract(a.species) && !a.isTamedOrOwned()) {
        continue;
      }
      const def = getAnimalDefinition(a.species);
      const isTransportOrFeedable =
        def.tameable ||
        def.capabilities.canRide ||
        def.capabilities.canBeLed ||
        def.capabilities.canPullCart ||
        def.capabilities.packAnimal ||
        canAnimalBeFed(a.species) ||
        a.isTamedOrOwned();
      if (!isTransportOrFeedable) continue;

      const dx = a.position.x - pos.x;
      const dz = a.position.z - pos.z;
      const dy = Math.abs(a.position.y - pos.y);
      if (dy > 3.2) continue;
      const effectiveDistSq = dx * dx + dz * dz;
      const reachPad = a.traits.bodyRadius * 0.7;
      const maxReach = maxDist + reachPad;
      if (effectiveDistSq > maxReach * maxReach) continue;

      // Slight tie-break preference for owned or ride/transport animals when side-by-side with small critters
      const dist = Math.sqrt(effectiveDistSq);
      const priorityBias =
        a.isTamedOrOwned() || def.capabilities.canRide || def.capabilities.canPullCart
          ? -0.35
          : 0;
      const score = dist + priorityBias;
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  }

  public spawnOrRestoreTamedAnimal(snap: RestorableTamedAnimalSnapshot): Animal {
    let safeX = Number.isFinite(snap.x) ? snap.x : 0;
    let safeZ = Number.isFinite(snap.z) ? snap.z : 4;
    const radial = Math.hypot(safeX, safeZ);
    if (radial > PLAYABLE_RADIUS - 3) {
      const clampScale = (PLAYABLE_RADIUS - 3) / radial;
      safeX *= clampScale;
      safeZ *= clampScale;
    }
    const groundY = groundHeightAt(safeX, safeZ);
    const defInit = getAnimalDefinition(snap.species);
    const isAquaticOrSwim =
      defInit.capabilities.swimmable ||
      ANIMAL_SPECIES_INFO[snap.species]?.habitat === 'aquatic';
    const minSafeY = isAquaticOrSwim
      ? groundY - 0.15
      : Math.max(groundY - 0.15, WATER_LEVEL - 0.65);
    const safeY =
      Number.isFinite(snap.y) && snap.y >= minSafeY && snap.y <= groundY + 120
        ? snap.y
        : Math.max(groundY, minSafeY);
    const safeYaw = Number.isFinite(snap.yaw) ? snap.yaw : 0;

    let animal = this.getAnimalById(snap.id);
    if (!animal) {
      const baseSeed = Math.abs(Math.round(safeX * 17 + safeZ * 31)) + 9001;
      animal = createAnimalBySpecies(snap.species, {
        id: snap.id,
        home: { x: safeX, z: safeZ },
        y: safeY,
        rotationY: safeYaw,
        scale: snap.scale ?? 1.0,
        seed: baseSeed,
        variant: snap.variant ?? 0,
        ageStage: snap.ageStage ?? 'adult',
        gender: snap.gender ?? 'male',
      });
      animal.setNetworkRemoteControlled(this.networkRemoteControlled);
      this.animals.push(animal);
    }

    animal.position.set(safeX, safeY, safeZ);
    animal.yaw = safeYaw;
    animal.velocity.set(0, 0, 0);
    animal.turnRate = 0;
    animal.altitude = 0;
    animal.blackboard.airborne = false;
    animal.locomotionCtrl.jumpPhase = 'none';
    animal.locomotionCtrl.landingCompression = 0;
    animal.locomotionCtrl.smoothedSpeed = 0;
    animal.hp = Math.max(1, Math.min(animal.maxHp, Number.isFinite(snap.hp) ? snap.hp : animal.maxHp));
    animal.isDead = false;
    animal.ownershipState = snap.ownershipState;
    animal.ownerPlayerId = snap.ownerPlayerId;
    animal.ageStage = snap.ageStage;
    animal.gender = snap.gender;
    animal.maturityProgressHours = snap.maturityProgressHours;
    animal.tameProgress = snap.tameProgress;
    animal.hasSaddle = snap.hasSaddle;
    animal.hasSaddlebags = snap.hasSaddlebags;
    animal.hasHalter = snap.hasHalter;
    animal.hasHarness = snap.hasHarness;
    animal.customName = snap.customName;
    if (snap.species === 'dog' && animal.isTamedOrOwned()) {
      const cmd = snap.companionCommand && snap.companionCommand !== 'attack_target' && snap.companionCommand !== 'none'
        ? snap.companionCommand
        : snap.priorCompanionCommand ?? 'follow';
      animal.priorCompanionCommand = snap.priorCompanionCommand ?? (cmd === 'follow' || cmd === 'stay' || cmd === 'sit' || cmd === 'guard_location' || cmd === 'guard_animals' ? cmd : 'follow');
      animal.setCompanionCommand(cmd, {
        guardAnchor: snap.guardAnchor ?? undefined,
        guardTargetAnimalId: snap.guardTargetAnimalId ?? undefined,
      });
    }

    const def = getAnimalDefinition(snap.species);
    animal.scale =
      animal.ageStage === 'young'
        ? animal.baseScale *
          THREE.MathUtils.lerp(
            def.youngScale,
            1.0,
            Math.max(0, Math.min(1, snap.maturityProgressHours / Math.max(1, def.maturityHours))),
          )
        : animal.baseScale;

    const baseStamina: AnimalStaminaState = createInitialAnimalStamina(snap.species);
    animal.staminaState = {
      ...baseStamina,
      stamina:
        this.infiniteStamina
          ? baseStamina.maxStamina
          : typeof snap.stamina === 'number' && Number.isFinite(snap.stamina)
            ? Math.max(0, Math.min(baseStamina.maxStamina, snap.stamina))
            : baseStamina.maxStamina,
      exhausted: this.infiniteStamina ? false : Boolean(snap.exhausted),
    };

    if (Array.isArray(snap.packInventory) && animal.packInventory.length > 0) {
      for (let i = 0; i < animal.packInventory.length; i++) {
        const slot = snap.packInventory[i];
        animal.packInventory[i] =
          slot && slot.itemId && slot.quantity > 0
            ? { itemId: slot.itemId, quantity: slot.quantity }
            : null;
      }
    }

    if (this.queryCollidersFn) {
      animal.ensureSpawnClearance(
        this.queryCollidersFn,
        this.getDynamicCartObstaclesFn?.(),
      );
    }
    animal.syncEquipmentToRig();
    return animal;
  }

  public getAnimalCount(): number {
    return this.animals.length;
  }

  public getVisibleAnimalCount(): number {
    return this.visibleAnimalCount;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    worldHours: number,
    queryCollidersNear: (x: number, z: number) => WorldCollider[],
    isVillageClearance: (x: number, z: number) => boolean,
    totalWorldHours?: number,
  ): void {
    if (dt <= 0) return;
    const clampedDt = Math.min(dt, 0.1);
    this.frameCounter++;

    // Remove decayed corpses smoothly after CORPSE_DESPAWN_SECONDS
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (a.isDead && a.deathAge >= CORPSE_DESPAWN_SECONDS) {
        this.nameplateRenderer.releaseForAnimal(a.id);
        this.callbacks.onAnimalRemovedOrDied?.(a.id);
        if (a.rig) {
          this.rigPool.release(a.rig);
          a.rig = null;
        }
        this.animals.splice(i, 1);
      }
    }

    // Throttle spatial grid rebuilds on VERY_LOW (every 3 frames) and LOW (every 2 frames)
    const gridStride = this.simThrottleScale >= 2 ? 3 : this.simThrottleScale > 1 ? 2 : 1;
    if (gridStride === 1 || this.frameCounter % gridStride === 0) {
      this.rebuildSpatialGrid();
    }

    const ctx = this.tickCtx;
    this.queryCollidersFn = queryCollidersNear;
    ctx.dt = clampedDt;
    ctx.elapsed = elapsed;
    ctx.worldHours = worldHours;
    ctx.totalWorldHours = totalWorldHours;
    ctx.infiniteStamina = this.infiniteStamina;
    ctx.playerPos = playerPos;
    ctx.isNearPlayer = false;
    ctx.queryCollidersNear = queryCollidersNear;
    ctx.isVillageClearance = isVillageClearance;

    // Refresh zero-GC dynamic animal obstacle buffer for near-player non-flying entities
    this.dynamicAnimalActive.length = 0;
    const dynLimitSq = 72 * 72;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      if (a.isDead || a.traits.canFly || a.traits.aquaticOnly) continue;
      const adx = a.position.x - playerPos.x;
      const adz = a.position.z - playerPos.z;
      if (adx * adx + adz * adz > dynLimitSq) continue;
      const prof = a.getCollisionProfile();
      const idx = this.dynamicAnimalActive.length;
      let entry = this.dynamicAnimalPool[idx];
      if (!entry) {
        entry = {
          id: a.id,
          layer: a.hasCapability('canRide')
            ? CollisionLayer.RIDEABLE_ANIMAL
            : CollisionLayer.ANIMAL,
          x: a.position.x,
          y: a.position.y,
          z: a.position.z,
          radius: prof.bodyRadius,
          height: prof.bodyHeight,
          compliance: 0.42,
        };
        this.dynamicAnimalPool[idx] = entry;
      } else {
        entry.id = a.id;
        entry.layer = a.hasCapability('canRide')
          ? CollisionLayer.RIDEABLE_ANIMAL
          : CollisionLayer.ANIMAL;
        entry.x = a.position.x;
        entry.y = a.position.y;
        entry.z = a.position.z;
        entry.radius = prof.bodyRadius;
        entry.height = prof.bodyHeight;
        entry.compliance = 0.42;
      }
      this.dynamicAnimalActive.push(entry);
    }

    // Pass 1: Compute player distances & collect near-rig candidates (prioritizing active transport/tamed animals)
    this.nearCandidates.length = 0;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      const dx = a.position.x - playerPos.x;
      const dz = a.position.z - playerPos.z;
      a.distSqToPlayer = dx * dx + dz * dz;
      const isActiveCompanion =
        a.species === 'dog' &&
        a.isTamedOrOwned() &&
        a.companionCommand !== 'sit' &&
        a.companionCommand !== 'stay';
      const isActiveTransport =
        a.riderPlayerId !== null ||
        a.leaderPlayerId !== null ||
        a.caravanLeaderAnimalId !== null ||
        a.hasCaravanFollowers ||
        a.tetherAnchorId !== null ||
        a.cartId !== null ||
        isActiveCompanion;
      if (isActiveTransport || a.distSqToPlayer <= this.nearRigDistSq) {
        this.nearCandidates.push(a);
      } else if (a.rig) {
        this.rigPool.release(a.rig);
        a.rig = null;
      }
    }

    if (this.nearCandidates.length > this.maxActiveRigs) {
      this.nearCandidates.sort((a, b) => {
        const activeA =
          a.riderPlayerId !== null ||
          a.leaderPlayerId !== null ||
          a.caravanLeaderAnimalId !== null ||
          a.hasCaravanFollowers ||
          a.tetherAnchorId !== null ||
          a.cartId !== null ||
          a.isTamedOrOwned();
        const activeB =
          b.riderPlayerId !== null ||
          b.leaderPlayerId !== null ||
          b.caravanLeaderAnimalId !== null ||
          b.hasCaravanFollowers ||
          b.tetherAnchorId !== null ||
          b.cartId !== null ||
          b.isTamedOrOwned();
        if (activeA !== activeB) return activeA ? -1 : 1;
        return a.distSqToPlayer - b.distSqToPlayer;
      });
      for (let i = this.maxActiveRigs; i < this.nearCandidates.length; i++) {
        const overflow = this.nearCandidates[i];
        if (overflow.rig) {
          this.rigPool.release(overflow.rig);
          overflow.rig = null;
        }
      }
      this.nearCandidates.length = this.maxActiveRigs;
    }

    for (let i = 0; i < this.nearCandidates.length; i++) {
      const a = this.nearCandidates[i];
      if (!a.rig) {
        a.rig = this.rigPool.claim(a.species, a.variant);
        a.syncEquipmentToRig();
      }
      a.rig.setShadowCasting(
        this.shadowsEnabled && !a.isDead && a.distSqToPlayer <= this.shadowDistSq,
      );
    }

    // Reset mid-tier LOD instance counts
    for (let s = 0; s < SPECIES_LIST.length; s++) {
      this.lodCounts[SPECIES_LIST[s]] = 0;
    }

    // Pass 2: Distance-tiered staggered AI + kinematics + InstancedMesh packing
    // 0-40m: full (or halved animation stride on VERY_LOW), 40-100m: reduced, 100-200m: low-freq, 200m+: sleeping
    const sleepDistSq = 200 * 200;
    const nearBehaviorMask = this.simThrottleScale >= 2 ? 7 : 3;
    const nearBehaviorMult = nearBehaviorMask + 1;
    const midStride = this.simThrottleScale >= 2 ? 10 : 6;

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i];
      const hasRig = a.rig !== null;

      let nearRemote = false;
      if (!this.networkRemoteControlled && !hasRig && !a.isDead && this.remoteTargets.length > 0) {
        for (let r = 0; r < this.remoteTargets.length; r++) {
          const rt = this.remoteTargets[r];
          if (!rt.isAlive) continue;
          const rdx = a.position.x - rt.position.x;
          const rdz = a.position.z - rt.position.z;
          if (rdx * rdx + rdz * rdz <= this.midLodDistSq) {
            nearRemote = true;
            break;
          }
        }
      }

      if (hasRig) {
        ctx.isNearPlayer = true;
        if (
          !this.networkRemoteControlled &&
          !a.isDead &&
          (i & nearBehaviorMask) === (this.frameCounter & nearBehaviorMask)
        ) {
          a.decideBehavior(clampedDt * nearBehaviorMult, ctx);
        }
        if (this.simThrottleScale >= 2 && a.distSqToPlayer > 18 * 18) {
          if (((i + this.frameCounter) & 1) === 0) {
            a.stepKinematics(clampedDt * 2, elapsed, ctx);
          }
        } else {
          a.stepKinematics(clampedDt, elapsed, ctx);
        }
      } else if (a.distSqToPlayer <= this.midLodDistSq && !a.isDead) {
        ctx.isNearPlayer = false;
        if (!this.networkRemoteControlled && i % midStride === this.frameCounter % midStride) {
          const stepDt = clampedDt * midStride;
          a.decideBehavior(stepDt, ctx);
          a.stepKinematics(stepDt, elapsed, ctx);
        } else if (this.networkRemoteControlled) {
          a.stepKinematics(clampedDt, elapsed, ctx);
        }

        const idx = this.lodCounts[a.species];
        const mesh = this.lodMeshes[a.species];
        if (idx < SPECIES_LOD_CAPACITY[a.species]) {
          _dummy.position.set(
            a.position.x,
            a.position.y + a.altitude,
            a.position.z,
          );
          _dummy.rotation.order = 'YXZ';
          _dummy.rotation.set(
            a.motion.terrainPitch * 0.75,
            a.yaw,
            a.motion.terrainRoll * 0.75,
          );
          _dummy.scale.setScalar(a.scale);
          _dummy.updateMatrix();
          mesh.setMatrixAt(idx, _dummy.matrix);

          const palette = SPECIES_COLOR_PALETTES[a.species];
          _tempColor.setHex(palette[a.variant % palette.length]);
          mesh.setColorAt(idx, _tempColor);
          this.lodCounts[a.species] = idx + 1;
        }
      } else if (nearRemote && !a.isDead) {
        ctx.isNearPlayer = false;
        if (i % midStride === this.frameCounter % midStride) {
          const stepDt = clampedDt * midStride;
          a.decideBehavior(stepDt, ctx);
          a.stepKinematics(stepDt, elapsed, ctx);
        }
      } else if (!this.farPause && !a.isDead && a.distSqToPlayer <= sleepDistSq) {
        ctx.isNearPlayer = false;
        if (!this.networkRemoteControlled && i % 24 === this.frameCounter % 24) {
          const stepDt = clampedDt * 24;
          a.decideBehavior(stepDt, ctx);
          a.stepKinematics(stepDt, elapsed, ctx);
        }
      } else if (a.isDead) {
        a.deathAge += clampedDt;
      }
    }

    let totalLodCount = 0;
    for (let s = 0; s < SPECIES_LIST.length; s++) {
      const sp = SPECIES_LIST[s];
      const mesh = this.lodMeshes[sp];
      const count = this.lodCounts[sp];
      mesh.count = count;
      mesh.visible = count > 0;
      totalLodCount += count;
      if (count > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.needsUpdate = true;
        }
      }
    }
    this.visibleAnimalCount = this.nearCandidates.length + totalLodCount;
    this.nameplateRenderer.sync(this.animals, playerPos, this.nameplateOptions);
  }

  public dispose(): void {
    this.nameplateRenderer.dispose();
    for (let i = 0; i < this.animals.length; i++) {
      if (this.animals[i].rig) {
        this.rigPool.release(this.animals[i].rig!);
        this.animals[i].rig = null;
      }
    }
    this.animals.length = 0;
    this.animalsByChunk.clear();
    this.killedAnimalIds.clear();
    this.rigPool.dispose();
    for (let s = 0; s < SPECIES_LIST.length; s++) {
      this.lodMeshes[SPECIES_LIST[s]].dispose();
    }
    this.assets.dispose();
    this.rootGroup.removeFromParent();
  }
}
