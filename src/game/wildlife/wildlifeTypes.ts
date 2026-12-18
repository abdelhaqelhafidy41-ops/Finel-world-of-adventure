import type * as THREE from 'three';
import type { WorldCollider } from '../types';
import type {
  BodyFootprintProfile,
  DynamicBoxObstacle,
  DynamicCircleObstacle,
} from '../physics/CollisionWorld';

export type AnimalSpecies =
  | 'deer'
  | 'reindeer'
  | 'rabbit'
  | 'wolf'
  | 'dog'
  | 'bear'
  | 'polar_bear'
  | 'fox'
  | 'boar'
  | 'goat'
  | 'squirrel'
  | 'bird'
  | 'eagle'
  | 'duck'
  | 'frog'
  | 'turtle'
  | 'crocodile'
  | 'camel'
  | 'dromedary'
  | 'scorpion'
  | 'snake'
  | 'lizard'
  | 'fish'
  | 'cow'
  | 'sheep'
  | 'chicken'
  // Transport & domestic expansion
  | 'horse'
  | 'pony'
  | 'donkey'
  | 'mule'
  | 'ox'
  | 'musk_ox'
  | 'bull'
  | 'water_buffalo'
  // Wild / savanna / alpine / small & water expansion
  | 'elk'
  | 'moose'
  | 'ibex'
  | 'antelope'
  | 'gazelle'
  | 'zebra'
  | 'giraffe'
  | 'elephant'
  | 'rhinoceros'
  | 'hippopotamus'
  | 'kangaroo'
  | 'hare'
  | 'pig'
  | 'goose'
  | 'swan';

export type AnimalCapability =
  | 'rideable'
  | 'cartPulling'
  | 'leashable'
  | 'packAnimal'
  | 'swimmable'
  | 'flying'
  | 'canCarryPlayer'
  | 'canCarryCargo'
  | 'canEat'
  | 'canDrink'
  | 'canGraze'
  | 'canBeFed'
  | 'canRide'
  | 'canCarryPassenger'
  | 'canPullCart'
  | 'canBeLed'
  | 'canFollow'
  | 'canFlee'
  | 'canJump'
  | 'canAttack'
  | 'canSleep'
  | 'canInteract';

export type AnimalAgeStage = 'adult' | 'young';

export type AnimalGender = 'male' | 'female';

export type AnimalOwnershipState =
  | 'wild'
  | 'tamed'
  | 'owned'
  | 'being_led'
  | 'mounted'
  | 'pulling_cart';

export type CartSizeClass = 'small' | 'medium' | 'large';

export type LeashSourceType =
  | 'PLAYER'
  | 'ANIMAL'
  | 'ANCHOR'
  | 'POST'
  | 'TREE'
  | 'FENCE'
  | 'OTHER_VALID_WORLD_ANCHOR';

export type LeashPhysicsState = 'slack' | 'taut' | 'pulling';

export interface LeashAttachmentPoint {
  x: number;
  y: number;
  z: number;
  normalX?: number;
  normalZ?: number;
}

export interface LeashConnection {
  leashId: string;
  animalId: string;
  sourceType: LeashSourceType;
  sourceEntityId: string;
  targetEntityId: string;
  attachmentPoint: LeashAttachmentPoint;
  ropeLength: number;
  currentLength: number;
  maximumLength: number;
  tension: number;
  state: LeashPhysicsState;
  ownerPlayerId: string;
  createdAt: number;
  handSide?: 'left' | 'right';
  handSlotIndex?: number;
  anchorRadius?: number;
  anchorLabel?: string;
  anchorLabelAr?: string;
}

export interface TetherAnchorDescriptor {
  anchorId: string;
  sourceType: Exclude<LeashSourceType, 'PLAYER' | 'ANIMAL'>;
  x: number;
  y: number;
  z: number;
  radius: number;
  tieHeight: number;
  maxAnimals: number;
  label: string;
  labelAr: string;
  ownerPlayerId?: string;
}

export type AnimalDiet = 'herbivore' | 'neutral' | 'predator' | 'avian' | 'aquatic';

export type AnimalTemperament = 'passive' | 'neutral' | 'predator';

export type AnimalHabitatType = 'terrestrial' | 'avian' | 'aquatic' | 'amphibious';

export type AnimalBehaviorState =
  | 'idle'
  | 'wander'
  | 'flee'
  | 'chase'
  | 'sleep'
  | 'eat'
  | 'swim'
  | 'drink'
  | 'alert'
  | 'sit'
  | 'mounted'
  | 'led'
  | 'pulling_cart'
  | 'exhausted'
  | 'dead';

export type AnimalAnimationState =
  | 'IDLE'
  | 'LOOK_AROUND'
  | 'REST'
  | 'SLEEP'
  | 'SIT'
  | 'EAT'
  | 'GRAZE'
  | 'DRINK'
  | 'START_MOVING'
  | 'WALK'
  | 'FAST_WALK'
  | 'RUN'
  | 'SPRINT'
  | 'STOPPING'
  | 'TURNING'
  | 'JUMP_START'
  | 'JUMP_AIR'
  | 'JUMP_LAND'
  | 'FLEE'
  | 'ATTACK'
  | 'HURT'
  | 'DEATH'
  | 'SWIM'
  | 'MOUNTED'
  | 'PULLING_CART'
  | 'PULLING_CART_WALK'
  | 'PULLING_CART_RUN'
  | 'PULLING_CART_TURN'
  | 'PULLING_CART_STOP'
  | 'ANIMAL_FOLLOW'
  | 'ANIMAL_WANDER';

export type AnimalIdleSubBehavior =
  | 'stand'
  | 'breathe'
  | 'look_around'
  | 'head_tilt'
  | 'ear_twitch'
  | 'tail_swish'
  | 'weight_shift'
  | 'grazing_step'
  | 'rest';

export type AnimalJumpPhase =
  | 'none'
  | 'preparation'
  | 'takeoff'
  | 'airborne'
  | 'descent'
  | 'landing'
  | 'recovery';

export type AnimalFearResponse = 'flighty' | 'cautious' | 'bold' | 'territorial';

export type AnimalMountingSide = 'left' | 'right' | 'either';

export type AnimalAnimationLodTier = 'near' | 'medium' | 'far' | 'very_far';

export interface AnimalGaitProfile {
  /** Fraction of cycle each foot contacts ground during walk (0.5..0.8) */
  walkDutyFactor: number;
  /** Fraction of cycle each foot contacts ground during run (0.25..0.55) */
  runDutyFactor: number;
  /** Vertical body oscillation amplitude in meters */
  bobAmplitude: number;
  /** Lateral hip/shoulder sway amplitude in radians */
  swayAmplitude: number;
  /** Head/neck counter-nodding factor matched to gait cycle */
  headCounterNod: number;
  /** Spine pitch flexibility during gallop/leap */
  spineFlexAmplitude: number;
  /** Banking angle factor when turning at speed */
  turnBankFactor: number;
  /** Speed multiplier when climbing steep slopes */
  uphillFactor: number;
  /** Speed multiplier when descending slopes */
  downhillFactor: number;
  /** Asymmetry between stance push and swing lift */
  stanceLift: number;
}

export interface AnimalLocomotionProfile {
  fastWalkSpeed: number;
  deceleration: number;
  turnRadius: number;
  strideLength: number;
  bodyHeight: number;
  jumpDuration: number;
  jumpCooldown: number;
  jumpPreparationTime: number;
  jumpRecoveryTime: number;
  eatDuration: number;
  drinkDuration: number;
  idleVariation: number;
  fearResponse: AnimalFearResponse;
  mountingSide: AnimalMountingSide;
  gaitProfile: AnimalGaitProfile;
}

export interface AnimalMotionTelemetry {
  animationState: AnimalAnimationState;
  idleSubBehavior: AnimalIdleSubBehavior;
  jumpPhase: AnimalJumpPhase;
  jumpPhaseProgress: number;
  landingCompression: number;
  terrainPitch: number;
  terrainRoll: number;
  turnRate: number;
  normalizedSpeed: number;
  isStopping: boolean;
  isStarting: boolean;
  eatPhase: number;
  hurtTimer: number;
  attackTimer: number;
  cartPullLoad: number;
  lodTier: AnimalAnimationLodTier;
}

export interface AnimalPoint2D {
  x: number;
  z: number;
}

export interface AnimalLootDrop {
  itemId: string;
  quantity: number;
}

export interface AnimalSpeciesMetadata {
  name: string;
  nameAr: string;
  habitat: AnimalHabitatType;
  temperament: AnimalTemperament;
}

export const ANIMAL_SPECIES_INFO: Record<AnimalSpecies, AnimalSpeciesMetadata> = {
  deer: { name: 'Deer', nameAr: 'غزال', habitat: 'terrestrial', temperament: 'passive' },
  reindeer: { name: 'Reindeer', nameAr: 'رنة', habitat: 'terrestrial', temperament: 'passive' },
  rabbit: { name: 'Rabbit', nameAr: 'أرنب', habitat: 'terrestrial', temperament: 'passive' },
  wolf: { name: 'Wolf', nameAr: 'ذئب', habitat: 'terrestrial', temperament: 'predator' },
  dog: { name: 'Dog', nameAr: 'كلب', habitat: 'terrestrial', temperament: 'neutral' },
  bear: { name: 'Brown Bear', nameAr: 'دب بني', habitat: 'terrestrial', temperament: 'neutral' },
  polar_bear: { name: 'Polar Bear', nameAr: 'دب قطبي', habitat: 'terrestrial', temperament: 'predator' },
  fox: { name: 'Fox', nameAr: 'ثعلب', habitat: 'terrestrial', temperament: 'passive' },
  boar: { name: 'Wild Boar', nameAr: 'خنزير بري', habitat: 'terrestrial', temperament: 'neutral' },
  goat: { name: 'Mountain Goat', nameAr: 'ماعز جبلي', habitat: 'terrestrial', temperament: 'passive' },
  squirrel: { name: 'Squirrel', nameAr: 'سنجاب', habitat: 'terrestrial', temperament: 'passive' },
  bird: { name: 'Songbird', nameAr: 'طائر بري', habitat: 'avian', temperament: 'passive' },
  eagle: { name: 'Mountain Eagle', nameAr: 'نسر جبلي', habitat: 'avian', temperament: 'predator' },
  duck: { name: 'River Duck', nameAr: 'بطة', habitat: 'amphibious', temperament: 'passive' },
  frog: { name: 'Pond Frog', nameAr: 'ضفدع', habitat: 'amphibious', temperament: 'passive' },
  turtle: { name: 'River Turtle', nameAr: 'سلحفاة نهرية', habitat: 'amphibious', temperament: 'passive' },
  crocodile: { name: 'Crocodile', nameAr: 'تمساح', habitat: 'amphibious', temperament: 'predator' },
  camel: { name: 'Desert Camel', nameAr: 'جمل صحراوي', habitat: 'terrestrial', temperament: 'neutral' },
  dromedary: { name: 'Arabian Camel', nameAr: 'جمل عربي', habitat: 'terrestrial', temperament: 'neutral' },
  scorpion: { name: 'Scorpion', nameAr: 'عقرب صحراوي', habitat: 'terrestrial', temperament: 'predator' },
  snake: { name: 'Desert Viper', nameAr: 'أفعى الصحراء', habitat: 'terrestrial', temperament: 'neutral' },
  lizard: { name: 'Desert Lizard', nameAr: 'سحلية الصحراء', habitat: 'terrestrial', temperament: 'passive' },
  fish: { name: 'River Fish', nameAr: 'سمك', habitat: 'aquatic', temperament: 'passive' },
  cow: { name: 'Cow', nameAr: 'بقرة', habitat: 'terrestrial', temperament: 'passive' },
  sheep: { name: 'Sheep', nameAr: 'خروف', habitat: 'terrestrial', temperament: 'passive' },
  chicken: { name: 'Chicken', nameAr: 'دجاجة', habitat: 'terrestrial', temperament: 'passive' },
  horse: { name: 'Horse', nameAr: 'حصان', habitat: 'terrestrial', temperament: 'passive' },
  pony: { name: 'Pony', nameAr: 'مهر قزم', habitat: 'terrestrial', temperament: 'passive' },
  donkey: { name: 'Donkey', nameAr: 'حمار', habitat: 'terrestrial', temperament: 'passive' },
  mule: { name: 'Mule', nameAr: 'بغل', habitat: 'terrestrial', temperament: 'neutral' },
  ox: { name: 'Ox', nameAr: 'ثور حراثة', habitat: 'terrestrial', temperament: 'neutral' },
  musk_ox: { name: 'Musk Ox', nameAr: 'ثور المسك', habitat: 'terrestrial', temperament: 'neutral' },
  bull: { name: 'Bull', nameAr: 'ثور هائج', habitat: 'terrestrial', temperament: 'neutral' },
  water_buffalo: { name: 'Water Buffalo', nameAr: 'جاموس الماء', habitat: 'amphibious', temperament: 'neutral' },
  elk: { name: 'Elk', nameAr: 'أيل ضخم', habitat: 'terrestrial', temperament: 'neutral' },
  moose: { name: 'Moose', nameAr: 'موظ', habitat: 'amphibious', temperament: 'neutral' },
  ibex: { name: 'Alpine Ibex', nameAr: 'وعل جبلي', habitat: 'terrestrial', temperament: 'neutral' },
  antelope: { name: 'Antelope', nameAr: 'ظبي', habitat: 'terrestrial', temperament: 'passive' },
  gazelle: { name: 'Gazelle', nameAr: 'غزال السهول', habitat: 'terrestrial', temperament: 'passive' },
  zebra: { name: 'Zebra', nameAr: 'حمار وحشي', habitat: 'terrestrial', temperament: 'neutral' },
  giraffe: { name: 'Giraffe', nameAr: 'زرافة', habitat: 'terrestrial', temperament: 'passive' },
  elephant: { name: 'Elephant', nameAr: 'فيل', habitat: 'terrestrial', temperament: 'neutral' },
  rhinoceros: { name: 'Rhinoceros', nameAr: 'وحيد القرن', habitat: 'terrestrial', temperament: 'neutral' },
  hippopotamus: { name: 'Hippopotamus', nameAr: 'فرس النهر', habitat: 'amphibious', temperament: 'neutral' },
  kangaroo: { name: 'Kangaroo', nameAr: 'كنغر', habitat: 'terrestrial', temperament: 'neutral' },
  hare: { name: 'Wild Hare', nameAr: 'أرنب بري', habitat: 'terrestrial', temperament: 'passive' },
  pig: { name: 'Farm Pig', nameAr: 'خنزير مزرعة', habitat: 'terrestrial', temperament: 'passive' },
  goose: { name: 'Goose', nameAr: 'إوزة', habitat: 'amphibious', temperament: 'neutral' },
  swan: { name: 'Swan', nameAr: 'بجعة', habitat: 'amphibious', temperament: 'passive' },
};

export const ANIMAL_DROP_TABLES: Record<AnimalSpecies, AnimalLootDrop[]> = {
  deer: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'hide', quantity: 2 },
  ],
  reindeer: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'fur', quantity: 2 },
    { itemId: 'hide', quantity: 1 },
  ],
  cow: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'leather', quantity: 2 },
  ],
  sheep: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'wool', quantity: 2 },
  ],
  chicken: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'feathers', quantity: 3 },
  ],
  wolf: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'fur', quantity: 2 },
  ],
  dog: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'fur', quantity: 1 },
  ],
  bear: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'fur', quantity: 2 },
    { itemId: 'leather', quantity: 1 },
  ],
  polar_bear: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'fur', quantity: 3 },
    { itemId: 'hide', quantity: 1 },
  ],
  fox: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'fur', quantity: 1 },
  ],
  boar: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'hide', quantity: 2 },
  ],
  goat: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'hide', quantity: 1 },
    { itemId: 'wool', quantity: 1 },
  ],
  squirrel: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'fur', quantity: 1 },
  ],
  rabbit: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'hide', quantity: 1 },
  ],
  bird: [
    { itemId: 'feathers', quantity: 2 },
    { itemId: 'meat', quantity: 1 },
  ],
  eagle: [
    { itemId: 'feathers', quantity: 4 },
    { itemId: 'meat', quantity: 1 },
  ],
  duck: [
    { itemId: 'feathers', quantity: 2 },
    { itemId: 'meat', quantity: 1 },
  ],
  frog: [{ itemId: 'meat', quantity: 1 }],
  turtle: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'hide', quantity: 1 },
  ],
  crocodile: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'leather', quantity: 2 },
  ],
  camel: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'hide', quantity: 2 },
    { itemId: 'wool', quantity: 1 },
  ],
  dromedary: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'hide', quantity: 2 },
    { itemId: 'wool', quantity: 1 },
  ],
  scorpion: [{ itemId: 'hide', quantity: 1 }],
  snake: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'hide', quantity: 1 },
  ],
  lizard: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'hide', quantity: 1 },
  ],
  fish: [{ itemId: 'meat', quantity: 1 }],
  horse: [
    { itemId: 'leather', quantity: 3 },
    { itemId: 'meat', quantity: 2 },
  ],
  pony: [
    { itemId: 'leather', quantity: 2 },
    { itemId: 'meat', quantity: 2 },
  ],
  donkey: [
    { itemId: 'leather', quantity: 2 },
    { itemId: 'meat', quantity: 2 },
  ],
  mule: [
    { itemId: 'leather', quantity: 2 },
    { itemId: 'meat', quantity: 2 },
  ],
  ox: [
    { itemId: 'meat', quantity: 4 },
    { itemId: 'leather', quantity: 3 },
  ],
  musk_ox: [
    { itemId: 'meat', quantity: 4 },
    { itemId: 'fur', quantity: 3 },
    { itemId: 'hide', quantity: 2 },
  ],
  bull: [
    { itemId: 'meat', quantity: 4 },
    { itemId: 'leather', quantity: 3 },
  ],
  water_buffalo: [
    { itemId: 'meat', quantity: 4 },
    { itemId: 'leather', quantity: 3 },
  ],
  elk: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'hide', quantity: 2 },
    { itemId: 'leather', quantity: 1 },
  ],
  moose: [
    { itemId: 'meat', quantity: 4 },
    { itemId: 'hide', quantity: 3 },
  ],
  ibex: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'hide', quantity: 2 },
  ],
  antelope: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'hide', quantity: 2 },
  ],
  gazelle: [
    { itemId: 'meat', quantity: 2 },
    { itemId: 'hide', quantity: 1 },
  ],
  zebra: [
    { itemId: 'hide', quantity: 3 },
    { itemId: 'meat', quantity: 2 },
  ],
  giraffe: [
    { itemId: 'hide', quantity: 4 },
    { itemId: 'meat', quantity: 3 },
  ],
  elephant: [
    { itemId: 'hide', quantity: 6 },
    { itemId: 'meat', quantity: 6 },
  ],
  rhinoceros: [
    { itemId: 'hide', quantity: 5 },
    { itemId: 'meat', quantity: 4 },
  ],
  hippopotamus: [
    { itemId: 'hide', quantity: 4 },
    { itemId: 'meat', quantity: 4 },
  ],
  kangaroo: [
    { itemId: 'leather', quantity: 2 },
    { itemId: 'meat', quantity: 2 },
  ],
  hare: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'fur', quantity: 1 },
  ],
  pig: [
    { itemId: 'meat', quantity: 3 },
    { itemId: 'hide', quantity: 1 },
  ],
  goose: [
    { itemId: 'feathers', quantity: 3 },
    { itemId: 'meat', quantity: 2 },
  ],
  swan: [
    { itemId: 'feathers', quantity: 4 },
    { itemId: 'meat', quantity: 2 },
  ],
};

export interface AnimalTraits {
  species: AnimalSpecies;
  diet: AnimalDiet;
  temperament: AnimalTemperament;
  habitat: AnimalHabitatType;
  maxHp: number;
  attackDamage: number;
  walkSpeed: number;
  runSpeed: number;
  sprintSpeed?: number;
  alertRadius: number;
  predatorDetectRadius: number;
  wanderRadius: number;
  bodyRadius: number;
  canFly: boolean;
  canSwim?: boolean;
  aquaticOnly?: boolean;
  nocturnal: boolean;
  domestic?: boolean;
  maxSlope?: number;
  territorialRadius?: number;
}

export interface AnimalConfig {
  id: string;
  species: AnimalSpecies;
  home: AnimalPoint2D;
  y?: number;
  rotationY?: number;
  scale?: number;
  seed: number;
  variant?: number;
  ageStage?: AnimalAgeStage;
  gender?: AnimalGender;
  dead?: boolean;
}

export interface AnimalBlackboard {
  targetX: number;
  targetZ: number;
  hasTarget: boolean;
  stateTimer: number;
  decisionCooldown: number;
  stuckTimer: number;
  lastDistToTarget: number;
  chaseTargetId: string | null;
  threatX: number;
  threatZ: number;
  hunger: number;
  fatigue: number;
  airborne: boolean;
  targetAltitude: number;
  inWater: boolean;
  swimDepth: number;
}

export interface NearbyAnimalEntry {
  id: string;
  species: AnimalSpecies;
  diet: AnimalDiet;
  temperament: AnimalTemperament;
  habitat: AnimalHabitatType;
  x: number;
  z: number;
  behaviorState: AnimalBehaviorState;
  airborne: boolean;
  inWater: boolean;
  isDead: boolean;
  ownershipState?: AnimalOwnershipState;
  bodyRadius?: number;
}

export interface RemoteWildlifePlayerTarget {
  playerId: string;
  position: THREE.Vector3;
  isAlive: boolean;
}

export interface AnimalCollisionProfile extends BodyFootprintProfile {
  /** Longitudinal distance from animal origin to hindquarters/tail tip for cart hitch clearance */
  harnessClearanceZ: number;
}

export type CompanionCommandMode =
  | 'none'
  | 'follow'
  | 'stay'
  | 'sit'
  | 'guard_location'
  | 'guard_animals'
  | 'attack_target';

export type CompanionPriorCommand =
  | 'follow'
  | 'stay'
  | 'sit'
  | 'guard_location'
  | 'guard_animals';

export type CompanionTargetKind = 'enemy' | 'animal';

export interface CompanionGuardAnchor {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface CompanionEnemyTargetInfo {
  id: string;
  x: number;
  y: number;
  z: number;
  hitRadius: number;
  isDead: boolean;
  archetypeId?: string;
}

export interface CompanionOwnerPosInfo {
  x: number;
  y: number;
  z: number;
  yaw: number;
  isAlive: boolean;
}

export interface WildlifeTickContext {
  dt: number;
  elapsed: number;
  worldHours: number;
  totalWorldHours?: number;
  infiniteStamina?: boolean;
  playerPos: THREE.Vector3;
  localPlayerId?: string;
  remoteTargets?: RemoteWildlifePlayerTarget[];
  isNearPlayer: boolean;
  queryCollidersNear: (x: number, z: number) => WorldCollider[];
  queryNearbyAnimals: (
    x: number,
    z: number,
    radius: number,
    out: NearbyAnimalEntry[],
  ) => NearbyAnimalEntry[];
  getDynamicCartObstacles?: () => readonly DynamicBoxObstacle[];
  getDynamicAnimalObstacles?: () => readonly DynamicCircleObstacle[];
  isVillageClearance: (x: number, z: number) => boolean;
  onPredatorHitPlayer?: (animalId: string, species: AnimalSpecies, damage: number) => void;
  onPredatorHitRemotePlayer?: (
    animalId: string,
    species: AnimalSpecies,
    damage: number,
    targetPlayerId: string,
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
  resolveCompanionOwnerPos?: (ownerPlayerId: string) => CompanionOwnerPosInfo | null;
  getOwnedFollowSlot?: (animalId: string, ownerPlayerId: string) => { index: number; total: number };
  queryHostileEnemies?: (x: number, z: number, radius: number) => CompanionEnemyTargetInfo[];
  getEnemyTargetById?: (enemyId: string) => CompanionEnemyTargetInfo | null;
  getCompanionAnimalInfoById?: (animalId: string) => {
    id: string;
    species: AnimalSpecies;
    x: number;
    y: number;
    z: number;
    bodyRadius: number;
    isDead: boolean;
    airborne: boolean;
    ownershipState: AnimalOwnershipState;
    temperament: AnimalTemperament;
  } | null;
  getGuardedLivestockAnchor?: (
    ownerPlayerId: string | null,
    preferredAnimalId: string | null,
  ) => CompanionGuardAnchor | null;
  onCompanionAttackEnemy?: (
    animalId: string,
    ownerPlayerId: string | null,
    enemyId: string,
    damage: number,
  ) => boolean;
  onCompanionAttackAnimal?: (
    attackerAnimalId: string,
    ownerPlayerId: string | null,
    targetAnimalId: string,
    damage: number,
  ) => boolean;
}

