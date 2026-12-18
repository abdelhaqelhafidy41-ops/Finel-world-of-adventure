import type {
  AnimalAgeStage,
  AnimalCapability,
  AnimalCollisionProfile,
  AnimalFearResponse,
  AnimalGaitProfile,
  AnimalGender,
  AnimalLocomotionProfile,
  AnimalMountingSide,
  AnimalSpecies,
  CartSizeClass,
} from './wildlifeTypes';
import { ANIMAL_SPECIES_INFO } from './wildlifeTypes';

export interface AnimalPlayerBodyOffset {
  x: number;
  y: number;
  z: number;
  lateralHipSpread: number;
}

export interface AnimalPassengerSeatOffset {
  seatIndex: number;
  /** Local-space offset relative to animal root (before animal scale) */
  offset: { x: number; y: number; z: number };
  seatRotation?: { x: number; y: number; z: number };
  playerBodyOffset?: AnimalPlayerBodyOffset;
  straddleAngle?: number;
  riderHipPitch?: number;
  riderKneePitch?: number;
  riderSpineLean?: number;
  firstPersonEyeLift?: number;
  cameraDistanceFactor?: number;
}

export interface AnimalMountOffset {
  /** Local-space saddle point relative to animal root (before animal scale) */
  saddlePoint: { x: number; y: number; z: number };
  /** Explicit driver seat offset (mirrors saddlePoint when omitted) */
  driverSeatOffset?: { x: number; y: number; z: number };
  /** Ordered passenger seat offsets relative to animal root (before animal scale) */
  passengerSeatOffsets?: AnimalPassengerSeatOffset[];
  /** Optional local rotation offset of rider seat anchor */
  seatRotation?: { x: number; y: number; z: number };
  /** Optional rider hip/pelvis clearance offsets */
  playerBodyOffset?: AnimalPlayerBodyOffset;
  /** Hip straddle spread angle in radians (per leg) */
  straddleAngle: number;
  /** Knee/hip forward bend angle in radians while seated */
  riderHipPitch: number;
  /** Knee backward flex angle in radians while mounted */
  riderKneePitch?: number;
  /** Subtle spine lean forward/back while riding */
  riderSpineLean: number;
  /** Vertical eye height adjustment when riding in first-person */
  firstPersonEyeLift: number;
  /** Extra third-person camera distance multiplier */
  cameraDistanceFactor: number;
  /** Lateral offset when dismounting */
  dismountSideOffset: number;
}

export interface AnimalPoint3 {
  x: number;
  y: number;
  z: number;
}

export interface AnimalVariantSpec {
  id: number;
  name: string;
  nameAr: string;
  colorHex: number;
}

export type AnimalAnimationGait =
  | 'quadruped'
  | 'camel_pace'
  | 'hopper'
  | 'heavy_quadruped'
  | 'avian'
  | 'waterfowl'
  | 'poultry'
  | 'reptile'
  | 'frog'
  | 'turtle'
  | 'snake'
  | 'scorpion'
  | 'fish';

export interface AnimalDefinition {
  species: AnimalSpecies;
  capabilities: Record<AnimalCapability, boolean>;
  variants: AnimalVariantSpec[];
  supportedGenders: AnimalGender[];
  defaultSize: number;
  youngName: string;
  youngNameAr: string;
  youngScale: number;
  maturityHours: number;

  // Movement & locomotion
  walkSpeed: number;
  runSpeed: number;
  sprintSpeed: number;
  acceleration: number;
  turnSpeed: number;
  swimSpeedMultiplier: number;
  canJump: boolean;
  jumpStrength: number;
  maxSlope: number;

  // Independent animal stamina
  maxStamina: number;
  staminaRegenIdle: number;
  staminaRegenWalk: number;
  sprintDrainPerSec: number;
  cartPullDrainPerSec: number;
  exhaustedRecoveryFraction: number;

  // Ecology & taming
  terrainPreferences: string[];
  biomePreferences: string[];
  preferredFood: string[];
  tameable: boolean;
  tameFeedsRequired: number;
  temperament: 'passive' | 'neutral' | 'predator';
  defaultDomestic?: boolean;

  // Transport & rigging
  riderCapacity: number;
  driverSeat?: number;
  passengerSeats?: number[];
  cargoCapacityKg: number;
  cargoSlots: number;
  cartCompatibility: CartSizeClass[];
  maxLeashDistance: number;
  pullStrength: number;
  mountOffset: AnimalMountOffset;
  ropeAttachPoint: AnimalPoint3;
  harnessAttachPoint: AnimalPoint3;
  harnessLeftOffset?: AnimalPoint3;
  harnessRightOffset?: AnimalPoint3;
  animationGait: AnimalAnimationGait;
  locomotion?: AnimalLocomotionProfile;
  collisionProfile?: AnimalCollisionProfile;
}

const NONE_CAPS: Record<AnimalCapability, boolean> = {
  rideable: false,
  cartPulling: false,
  leashable: false,
  packAnimal: false,
  swimmable: false,
  flying: false,
  canCarryPlayer: false,
  canCarryCargo: false,
  canEat: false,
  canDrink: false,
  canGraze: false,
  canBeFed: false,
  canRide: false,
  canCarryPassenger: false,
  canPullCart: false,
  canBeLed: false,
  canFollow: false,
  canFlee: false,
  canJump: false,
  canAttack: false,
  canSleep: false,
  canInteract: false,
};

function caps(overrides: Partial<Record<AnimalCapability, boolean>>): Record<AnimalCapability, boolean> {
  return { ...NONE_CAPS, ...overrides };
}

function defaultMountOffset(
  y = 1.05,
  z = 0.02,
  straddle = 0.42,
  camDist = 1.15,
  kneePitch = 0.78,
): AnimalMountOffset {
  return {
    saddlePoint: { x: 0, y, z },
    straddleAngle: straddle,
    riderHipPitch: -0.92,
    riderKneePitch: kneePitch,
    riderSpineLean: 0.08,
    firstPersonEyeLift: y + 0.65,
    cameraDistanceFactor: camDist,
    dismountSideOffset: 1.35,
  };
}

function makeVariants(
  a: [string, string, number],
  b: [string, string, number],
  c: [string, string, number],
): AnimalVariantSpec[] {
  return [
    { id: 0, name: a[0], nameAr: a[1], colorHex: a[2] },
    { id: 1, name: b[0], nameAr: b[1], colorHex: b[2] },
    { id: 2, name: c[0], nameAr: c[1], colorHex: c[2] },
  ];
}

export const ANIMAL_DEFINITIONS: Record<AnimalSpecies, AnimalDefinition> = {
  horse: {
    species: 'horse',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: [
      { id: 0, name: 'Chestnut', nameAr: 'كستنائي', colorHex: 0x8b4a26 },
      { id: 1, name: 'Black', nameAr: 'أدهم أسود', colorHex: 0x242224 },
      { id: 2, name: 'White', nameAr: 'أشهب أبيض', colorHex: 0xedeae2 },
      { id: 3, name: 'Brown', nameAr: 'بني داكن', colorHex: 0x5c3a24 },
      { id: 4, name: 'Gray', nameAr: 'رمادي مرقط', colorHex: 0x9aa0a6 },
      { id: 5, name: 'Spotted', nameAr: 'أبلق مرقط', colorHex: 0xd9cbb8 },
    ],
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Foal',
    youngNameAr: 'مهر',
    youngScale: 0.56,
    maturityHours: 48,
    walkSpeed: 5.5,
    runSpeed: 8.0,
    sprintSpeed: 12.0,
    acceleration: 14.0,
    turnSpeed: 3.8,
    swimSpeedMultiplier: 0.48,
    canJump: true,
    jumpStrength: 8.6,
    maxSlope: 0.44,
    maxStamina: 420,
    staminaRegenIdle: 34,
    staminaRegenWalk: 15,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 3.2,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['grass', 'dirt', 'meadow', 'savanna'],
    biomePreferences: ['Plains', 'Savanna', 'Forest'],
    preferredFood: ['sun-apple', 'carrot', 'wheat', 'animal-feed', 'farm-grain'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 110,
    cargoSlots: 8,
    cartCompatibility: ['small', 'medium', 'large'],
    maxLeashDistance: 8.5,
    pullStrength: 1.15,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.32, z: 0.04 },
      driverSeatOffset: { x: 0, y: 1.32, z: 0.04 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 1.36, z: -0.46 },
          straddleAngle: 0.45,
          riderHipPitch: -0.9,
          riderKneePitch: 0.8,
          riderSpineLean: 0.05,
          firstPersonEyeLift: 2.0,
          cameraDistanceFactor: 1.3,
        },
      ],
      straddleAngle: 0.42,
      riderHipPitch: -0.95,
      riderKneePitch: 0.82,
      riderSpineLean: 0.1,
      firstPersonEyeLift: 1.98,
      cameraDistanceFactor: 1.25,
      dismountSideOffset: 1.45,
    },
    ropeAttachPoint: { x: 0, y: 1.42, z: 0.92 },
    harnessAttachPoint: { x: 0, y: 1.06, z: 0.58 },
    animationGait: 'quadruped',
  },

  pony: {
    species: 'pony',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Chestnut Pony', 'مهر كستنائي', 0x995830],
      ['Palomino Pony', 'مهر ذهبي', 0xd7b26d],
      ['Spotted Pony', 'مهر أبلق', 0xd8cfc2],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.86,
    youngName: 'Foal',
    youngNameAr: 'مهر صغير',
    youngScale: 0.58,
    maturityHours: 36,
    walkSpeed: 4.5,
    runSpeed: 7.0,
    sprintSpeed: 9.0,
    acceleration: 15.0,
    turnSpeed: 4.4,
    swimSpeedMultiplier: 0.45,
    canJump: true,
    jumpStrength: 7.4,
    maxSlope: 0.46,
    maxStamina: 340,
    staminaRegenIdle: 32,
    staminaRegenWalk: 15,
    sprintDrainPerSec: 8.8,
    cartPullDrainPerSec: 3.8,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'meadow', 'dirt'],
    biomePreferences: ['Plains', 'Forest'],
    preferredFood: ['carrot', 'sun-apple', 'wheat', 'animal-feed'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 75,
    cargoSlots: 6,
    cartCompatibility: ['small', 'medium'],
    maxLeashDistance: 8.0,
    pullStrength: 0.85,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.09, z: 0.03 },
      driverSeatOffset: { x: 0, y: 1.09, z: 0.03 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 1.13, z: -0.40 },
          straddleAngle: 0.44,
          riderHipPitch: -0.86,
          riderKneePitch: 0.72,
          riderSpineLean: 0.05,
          firstPersonEyeLift: 1.72,
          cameraDistanceFactor: 1.2,
        },
      ],
      straddleAngle: 0.44,
      riderHipPitch: -0.88,
      riderKneePitch: 0.72,
      riderSpineLean: 0.08,
      firstPersonEyeLift: 1.72,
      cameraDistanceFactor: 1.15,
      dismountSideOffset: 1.3,
    },
    ropeAttachPoint: { x: 0, y: 1.16, z: 0.78 },
    harnessAttachPoint: { x: 0, y: 0.88, z: 0.48 },
    animationGait: 'quadruped',
  },

  donkey: {
    species: 'donkey',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Gray Donkey', 'حمار رمادي', 0x7b7d80],
      ['Brown Donkey', 'حمار بني', 0x7a5c44],
      ['Dun Donkey', 'حمار رملي', 0x9b866d],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.9,
    youngName: 'Foal',
    youngNameAr: 'جحش',
    youngScale: 0.56,
    maturityHours: 36,
    walkSpeed: 4.0,
    runSpeed: 6.5,
    sprintSpeed: 8.0,
    acceleration: 12.0,
    turnSpeed: 4.0,
    swimSpeedMultiplier: 0.42,
    canJump: true,
    jumpStrength: 6.8,
    maxSlope: 0.52,
    maxStamina: 420,
    staminaRegenIdle: 32,
    staminaRegenWalk: 16,
    sprintDrainPerSec: 7.6,
    cartPullDrainPerSec: 2.6,
    exhaustedRecoveryFraction: 0.2,
    terrainPreferences: ['dirt', 'rock', 'hills', 'desert'],
    biomePreferences: ['Plains', 'Mountains', 'Desert'],
    preferredFood: ['carrot', 'wheat', 'animal-feed', 'corn', 'sun-apple'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 150,
    cargoSlots: 12,
    cartCompatibility: ['small', 'medium'],
    maxLeashDistance: 8.5,
    pullStrength: 1.05,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.11, z: 0.02 },
      driverSeatOffset: { x: 0, y: 1.11, z: 0.02 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 1.15, z: -0.40 },
          straddleAngle: 0.42,
          riderHipPitch: -0.86,
          riderKneePitch: 0.74,
          riderSpineLean: 0.04,
          firstPersonEyeLift: 1.74,
          cameraDistanceFactor: 1.2,
        },
      ],
      straddleAngle: 0.42,
      riderHipPitch: -0.88,
      riderKneePitch: 0.74,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 1.74,
      cameraDistanceFactor: 1.15,
      dismountSideOffset: 1.3,
    },
    ropeAttachPoint: { x: 0, y: 1.16, z: 0.78 },
    harnessAttachPoint: { x: 0, y: 0.88, z: 0.48 },
    animationGait: 'quadruped',
  },

  mule: {
    species: 'mule',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Bay Mule', 'بغل كميت', 0x6b452b],
      ['Dun Mule', 'بغل أصفر داكن', 0x8a6d4b],
      ['Slate Mule', 'بغل رمادي', 0x5c5b5a],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.96,
    youngName: 'Foal',
    youngNameAr: 'مهر صغير',
    youngScale: 0.56,
    maturityHours: 42,
    walkSpeed: 4.5,
    runSpeed: 7.0,
    sprintSpeed: 9.0,
    acceleration: 12.5,
    turnSpeed: 3.9,
    swimSpeedMultiplier: 0.44,
    canJump: true,
    jumpStrength: 7.2,
    maxSlope: 0.54,
    maxStamina: 460,
    staminaRegenIdle: 34,
    staminaRegenWalk: 17,
    sprintDrainPerSec: 8.0,
    cartPullDrainPerSec: 2.5,
    exhaustedRecoveryFraction: 0.2,
    terrainPreferences: ['rock', 'dirt', 'mountain_trail'],
    biomePreferences: ['Mountains', 'Plains', 'Desert'],
    preferredFood: ['carrot', 'wheat', 'animal-feed', 'sun-apple'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    defaultDomestic: true,
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 175,
    cargoSlots: 14,
    cartCompatibility: ['small', 'medium', 'large'],
    maxLeashDistance: 8.5,
    pullStrength: 1.25,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.21, z: 0.02 },
      driverSeatOffset: { x: 0, y: 1.21, z: 0.02 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 1.25, z: -0.40 },
          straddleAngle: 0.43,
          riderHipPitch: -0.9,
          riderKneePitch: 0.78,
          riderSpineLean: 0.05,
          firstPersonEyeLift: 1.88,
          cameraDistanceFactor: 1.25,
        },
      ],
      straddleAngle: 0.42,
      riderHipPitch: -0.92,
      riderKneePitch: 0.78,
      riderSpineLean: 0.07,
      firstPersonEyeLift: 1.86,
      cameraDistanceFactor: 1.2,
      dismountSideOffset: 1.38,
    },
    ropeAttachPoint: { x: 0, y: 1.28, z: 0.86 },
    harnessAttachPoint: { x: 0, y: 0.96, z: 0.54 },
    animationGait: 'quadruped',
  },

  camel: {
    species: 'camel',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Light Desert', 'جملي فاتح', 0xd1ab74],
      ['Dark Brown', 'جملي بني داكن', 0x7e5435],
      ['Sand-Colored', 'رملي صحراوي', 0xe5cfa5],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Calf',
    youngNameAr: 'حوار',
    youngScale: 0.55,
    maturityHours: 54,
    walkSpeed: 4.5,
    runSpeed: 7.0,
    sprintSpeed: 9.0,
    acceleration: 10.5,
    turnSpeed: 3.1,
    swimSpeedMultiplier: 0.38,
    canJump: true,
    jumpStrength: 6.2,
    maxSlope: 0.44,
    maxStamina: 500,
    staminaRegenIdle: 32,
    staminaRegenWalk: 18,
    sprintDrainPerSec: 7.2,
    cartPullDrainPerSec: 2.7,
    exhaustedRecoveryFraction: 0.2,
    terrainPreferences: ['sand', 'dune', 'gravel'],
    biomePreferences: ['Desert', 'Savanna'],
    preferredFood: ['cactus', 'desert-plant', 'wheat', 'animal-feed', 'carrot'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 210,
    cargoSlots: 16,
    cartCompatibility: ['small', 'medium', 'large'],
    maxLeashDistance: 9.5,
    pullStrength: 1.3,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.92, z: -0.04 },
      driverSeatOffset: { x: 0, y: 1.92, z: -0.04 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 1.65, z: -0.39 },
          straddleAngle: 0.48,
          riderHipPitch: -0.88,
          riderKneePitch: 0.74,
          riderSpineLean: 0.04,
          firstPersonEyeLift: 2.3,
          cameraDistanceFactor: 1.42,
        },
      ],
      straddleAngle: 0.5,
      riderHipPitch: -0.9,
      riderKneePitch: 0.76,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 2.56,
      cameraDistanceFactor: 1.38,
      dismountSideOffset: 1.55,
    },
    ropeAttachPoint: { x: 0, y: 1.82, z: 1.15 },
    harnessAttachPoint: { x: 0, y: 1.2, z: 0.65 },
    animationGait: 'camel_pace',
  },

  dromedary: {
    species: 'dromedary',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Light Desert Arabian', 'جمل عربي فاتح', 0xdec295],
      ['Dark Brown Arabian', 'جمل عربي أدكن', 0x6f472a],
      ['Sand Arabian', 'جمل عربي رملي', 0xc99f68],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Calf',
    youngNameAr: 'حوار',
    youngScale: 0.55,
    maturityHours: 52,
    walkSpeed: 4.8,
    runSpeed: 7.4,
    sprintSpeed: 9.4,
    acceleration: 11.0,
    turnSpeed: 3.3,
    swimSpeedMultiplier: 0.38,
    canJump: true,
    jumpStrength: 6.4,
    maxSlope: 0.45,
    maxStamina: 520,
    staminaRegenIdle: 34,
    staminaRegenWalk: 20,
    sprintDrainPerSec: 7.0,
    cartPullDrainPerSec: 2.6,
    exhaustedRecoveryFraction: 0.2,
    terrainPreferences: ['sand', 'dune', 'oasis'],
    biomePreferences: ['Desert'],
    preferredFood: ['cactus', 'desert-plant', 'wheat', 'animal-feed', 'sun-apple'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 200,
    cargoSlots: 16,
    cartCompatibility: ['small', 'medium', 'large'],
    maxLeashDistance: 9.5,
    pullStrength: 1.25,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.93, z: 0.02 },
      driverSeatOffset: { x: 0, y: 1.93, z: 0.02 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 1.65, z: -0.37 },
          straddleAngle: 0.48,
          riderHipPitch: -0.88,
          riderKneePitch: 0.74,
          riderSpineLean: 0.04,
          firstPersonEyeLift: 2.3,
          cameraDistanceFactor: 1.42,
        },
      ],
      straddleAngle: 0.49,
      riderHipPitch: -0.9,
      riderKneePitch: 0.76,
      riderSpineLean: 0.05,
      firstPersonEyeLift: 2.58,
      cameraDistanceFactor: 1.38,
      dismountSideOffset: 1.55,
    },
    ropeAttachPoint: { x: 0, y: 1.84, z: 1.15 },
    harnessAttachPoint: { x: 0, y: 1.2, z: 0.65 },
    animationGait: 'camel_pace',
  },

  ox: {
    species: 'ox',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Chestnut Draft Ox', 'ثور بني', 0x734427],
      ['Black Draft Ox', 'ثور أسود', 0x2c2826],
      ['Pied Work Ox', 'ثور أبلق', 0xd8d0c4],
    ),
    supportedGenders: ['male'],
    defaultSize: 1.1,
    youngName: 'Calf',
    youngNameAr: 'عجل',
    youngScale: 0.55,
    maturityHours: 54,
    walkSpeed: 3.6,
    runSpeed: 5.5,
    sprintSpeed: 6.8,
    acceleration: 9.0,
    turnSpeed: 2.7,
    swimSpeedMultiplier: 0.46,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.38,
    maxStamina: 540,
    staminaRegenIdle: 35,
    staminaRegenWalk: 19,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 1.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'dirt', 'farm'],
    biomePreferences: ['Plains', 'Forest'],
    preferredFood: ['wheat', 'corn', 'animal-feed', 'farm-grain'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    defaultDomestic: true,
    riderCapacity: 1,
    cargoCapacityKg: 240,
    cargoSlots: 14,
    cartCompatibility: ['small', 'medium', 'large'],
    maxLeashDistance: 8.0,
    pullStrength: 1.85,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.35, z: 0.06 },
      straddleAngle: 0.56,
      riderHipPitch: -0.94,
      riderKneePitch: 0.76,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 2.0,
      cameraDistanceFactor: 1.32,
      dismountSideOffset: 1.55,
    },
    ropeAttachPoint: { x: 0, y: 1.24, z: 1.02 },
    harnessAttachPoint: { x: 0, y: 1.05, z: 0.72 },
    animationGait: 'heavy_quadruped',
  },

  musk_ox: {
    species: 'musk_ox',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Shaggy Brown', 'ثور المسك الداكن', 0x42332a],
      ['Frost Mantle', 'ثور المسك الصقيعي', 0x6a635e],
      ['Russet Wool', 'ثور المسك البني', 0x5c3e2e],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.05,
    youngName: 'Calf',
    youngNameAr: 'عجل المسك',
    youngScale: 0.54,
    maturityHours: 54,
    walkSpeed: 3.4,
    runSpeed: 5.8,
    sprintSpeed: 7.0,
    acceleration: 9.5,
    turnSpeed: 2.8,
    swimSpeedMultiplier: 0.42,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.42,
    maxStamina: 490,
    staminaRegenIdle: 33,
    staminaRegenWalk: 16,
    sprintDrainPerSec: 9.4,
    cartPullDrainPerSec: 1.8,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['snow', 'tundra', 'rock'],
    biomePreferences: ['SnowAlpine', 'Mountains'],
    preferredFood: ['wheat', 'animal-feed', 'meadow-herb'],
    tameable: true,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 180,
    cargoSlots: 12,
    cartCompatibility: ['medium', 'large'],
    maxLeashDistance: 8.0,
    pullStrength: 1.65,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.19, z: 0.04 },
      straddleAngle: 0.56,
      riderHipPitch: -0.92,
      riderKneePitch: 0.74,
      riderSpineLean: 0.07,
      firstPersonEyeLift: 1.84,
      cameraDistanceFactor: 1.3,
      dismountSideOffset: 1.45,
    },
    ropeAttachPoint: { x: 0, y: 1.08, z: 0.94 },
    harnessAttachPoint: { x: 0, y: 0.95, z: 0.65 },
    animationGait: 'heavy_quadruped',
  },

  bull: {
    species: 'bull',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: false,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: false,
    }),
    variants: makeVariants(
      ['Obsidian Bull', 'ثور أسود', 0x201d1d],
      ['Red Bull', 'ثور أحمر', 0x7b3322],
      ['Brindle Bull', 'ثور مرقط', 0x544032],
    ),
    supportedGenders: ['male'],
    defaultSize: 1.08,
    youngName: 'Calf',
    youngNameAr: 'عجل',
    youngScale: 0.54,
    maturityHours: 52,
    walkSpeed: 4.0,
    runSpeed: 7.4,
    sprintSpeed: 9.2,
    acceleration: 13.0,
    turnSpeed: 3.2,
    swimSpeedMultiplier: 0.46,
    canJump: true,
    jumpStrength: 5.5,
    maxSlope: 0.4,
    maxStamina: 440,
    staminaRegenIdle: 31,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 10.5,
    cartPullDrainPerSec: 1.9,
    exhaustedRecoveryFraction: 0.25,
    terrainPreferences: ['grass', 'dirt', 'savanna'],
    biomePreferences: ['Plains', 'Savanna'],
    preferredFood: ['corn', 'wheat', 'animal-feed', 'sun-apple'],
    tameable: true,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 60,
    cargoSlots: 4,
    cartCompatibility: ['medium', 'large'],
    maxLeashDistance: 8.5,
    pullStrength: 1.75,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.35, z: 0.08 },
      straddleAngle: 0.54,
      riderHipPitch: -0.94,
      riderKneePitch: 0.78,
      riderSpineLean: 0.1,
      firstPersonEyeLift: 1.99,
      cameraDistanceFactor: 1.32,
      dismountSideOffset: 1.5,
    },
    ropeAttachPoint: { x: 0, y: 1.22, z: 1.02 },
    harnessAttachPoint: { x: 0, y: 1.02, z: 0.72 },
    animationGait: 'heavy_quadruped',
  },

  water_buffalo: {
    species: 'water_buffalo',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['River Slate', 'جاموس أردوازي', 0x3b3d42],
      ['Mud Brown', 'جاموس طيني', 0x5c4f44],
      ['Pale Swamp', 'جاموس رمادي فاتح', 0x8e8b88],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.08,
    youngName: 'Calf',
    youngNameAr: 'عجل الجاموس',
    youngScale: 0.55,
    maturityHours: 50,
    walkSpeed: 3.8,
    runSpeed: 6.2,
    sprintSpeed: 7.4,
    acceleration: 10.0,
    turnSpeed: 3.0,
    swimSpeedMultiplier: 0.85,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.4,
    maxStamina: 510,
    staminaRegenIdle: 34,
    staminaRegenWalk: 18,
    sprintDrainPerSec: 8.6,
    cartPullDrainPerSec: 1.7,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['marsh', 'shore', 'water', 'grass'],
    biomePreferences: ['WetlandShore', 'Plains', 'Savanna'],
    preferredFood: ['wheat', 'corn', 'animal-feed', 'meadow-herb'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 210,
    cargoSlots: 14,
    cartCompatibility: ['small', 'medium', 'large'],
    maxLeashDistance: 8.5,
    pullStrength: 1.75,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.34, z: 0.06 },
      straddleAngle: 0.55,
      riderHipPitch: -0.92,
      riderKneePitch: 0.78,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 1.98,
      cameraDistanceFactor: 1.32,
      dismountSideOffset: 1.5,
    },
    ropeAttachPoint: { x: 0, y: 1.18, z: 0.98 },
    harnessAttachPoint: { x: 0, y: 1.0, z: 0.68 },
    animationGait: 'heavy_quadruped',
  },

  reindeer: {
    species: 'reindeer',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Tundra Caribou', 'رنة التندرا', 0x8d7660],
      ['Frost Reindeer', 'رنة بيضاء', 0xdcd4c8],
      ['Dark Alpine', 'رنة جبلية', 0x61554c],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Fawn',
    youngNameAr: 'خشيف الرنة',
    youngScale: 0.55,
    maturityHours: 44,
    walkSpeed: 5.0,
    runSpeed: 8.0,
    sprintSpeed: 11.0,
    acceleration: 13.5,
    turnSpeed: 3.9,
    swimSpeedMultiplier: 0.65,
    canJump: true,
    jumpStrength: 8.2,
    maxSlope: 0.48,
    maxStamina: 440,
    staminaRegenIdle: 33,
    staminaRegenWalk: 16,
    sprintDrainPerSec: 8.5,
    cartPullDrainPerSec: 2.8,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['snow', 'tundra', 'mountain'],
    biomePreferences: ['SnowAlpine', 'Mountains'],
    preferredFood: ['meadow-herb', 'berries', 'carrot', 'animal-feed', 'wheat'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'passive',
    riderCapacity: 1,
    cargoCapacityKg: 115,
    cargoSlots: 8,
    cartCompatibility: ['small', 'medium'],
    maxLeashDistance: 8.5,
    pullStrength: 1.1,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.2, z: 0.04 },
      straddleAngle: 0.4,
      riderHipPitch: -0.92,
      riderKneePitch: 0.8,
      riderSpineLean: 0.08,
      firstPersonEyeLift: 1.86,
      cameraDistanceFactor: 1.24,
      dismountSideOffset: 1.4,
    },
    ropeAttachPoint: { x: 0, y: 1.24, z: 0.85 },
    harnessAttachPoint: { x: 0, y: 0.96, z: 0.56 },
    animationGait: 'quadruped',
  },

  elk: {
    species: 'elk',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Woodland Elk', 'أيل الغابة', 0x9b6b43],
      ['Roosevelt Elk', 'أيل داكن', 0x6b472b],
      ['Silver Stag', 'أيل فضي', 0xb39a7d],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.12,
    youngName: 'Calf',
    youngNameAr: 'خشيف الأيل',
    youngScale: 0.54,
    maturityHours: 48,
    walkSpeed: 4.8,
    runSpeed: 8.2,
    sprintSpeed: 11.2,
    acceleration: 13.0,
    turnSpeed: 3.7,
    swimSpeedMultiplier: 0.62,
    canJump: true,
    jumpStrength: 8.5,
    maxSlope: 0.48,
    maxStamina: 420,
    staminaRegenIdle: 32,
    staminaRegenWalk: 15,
    sprintDrainPerSec: 9.0,
    cartPullDrainPerSec: 3.0,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['forest', 'meadow', 'mountain'],
    biomePreferences: ['Forest', 'Mountains', 'Plains'],
    preferredFood: ['sun-apple', 'berries', 'meadow-herb', 'wheat', 'carrot'],
    tameable: true,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 115,
    cargoSlots: 8,
    cartCompatibility: ['small', 'medium'],
    maxLeashDistance: 8.5,
    pullStrength: 1.15,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.31, z: 0.02 },
      straddleAngle: 0.41,
      riderHipPitch: -0.92,
      riderKneePitch: 0.82,
      riderSpineLean: 0.08,
      firstPersonEyeLift: 1.98,
      cameraDistanceFactor: 1.28,
      dismountSideOffset: 1.45,
    },
    ropeAttachPoint: { x: 0, y: 1.44, z: 0.92 },
    harnessAttachPoint: { x: 0, y: 1.05, z: 0.6 },
    animationGait: 'quadruped',
  },

  moose: {
    species: 'moose',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Boreal Moose', 'موظ شمالي', 0x453226],
      ['Dusky Moose', 'موظ داكن', 0x2e221b],
      ['Frost Bull Moose', 'موظ شتوي', 0x6b5647],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.2,
    youngName: 'Calf',
    youngNameAr: 'عجل الموظ',
    youngScale: 0.52,
    maturityHours: 56,
    walkSpeed: 4.4,
    runSpeed: 7.6,
    sprintSpeed: 9.8,
    acceleration: 11.5,
    turnSpeed: 3.1,
    swimSpeedMultiplier: 0.78,
    canJump: true,
    jumpStrength: 7.4,
    maxSlope: 0.44,
    maxStamina: 460,
    staminaRegenIdle: 32,
    staminaRegenWalk: 16,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 2.4,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['forest', 'wetland', 'snow'],
    biomePreferences: ['SnowAlpine', 'Forest', 'WetlandShore'],
    preferredFood: ['meadow-herb', 'berries', 'sun-apple', 'wheat'],
    tameable: true,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 170,
    cargoSlots: 10,
    cartCompatibility: ['medium', 'large'],
    maxLeashDistance: 9.0,
    pullStrength: 1.45,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.52, z: 0.06 },
      straddleAngle: 0.46,
      riderHipPitch: -0.94,
      riderKneePitch: 0.82,
      riderSpineLean: 0.08,
      firstPersonEyeLift: 2.2,
      cameraDistanceFactor: 1.36,
      dismountSideOffset: 1.55,
    },
    ropeAttachPoint: { x: 0, y: 1.58, z: 1.05 },
    harnessAttachPoint: { x: 0, y: 1.18, z: 0.68 },
    animationGait: 'heavy_quadruped',
  },

  elephant: {
    species: 'elephant',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Savanna Gray', 'فيل السافانا', 0x7b7f82],
      ['Dusky Tusker', 'فيل رمادي داكن', 0x5c6064],
      ['Warm Clay', 'فيل ترابي', 0x8a7d72],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.18,
    youngName: 'Calf',
    youngNameAr: 'دغفل',
    youngScale: 0.5,
    maturityHours: 72,
    walkSpeed: 3.5,
    runSpeed: 6.0,
    sprintSpeed: 7.0,
    acceleration: 7.5,
    turnSpeed: 2.2,
    swimSpeedMultiplier: 0.62,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.35,
    maxStamina: 680,
    staminaRegenIdle: 38,
    staminaRegenWalk: 21,
    sprintDrainPerSec: 8.2,
    cartPullDrainPerSec: 1.1,
    exhaustedRecoveryFraction: 0.2,
    terrainPreferences: ['savanna', 'plains', 'shore'],
    biomePreferences: ['Savanna', 'Plains'],
    preferredFood: ['sun-apple', 'corn', 'wheat', 'carrot', 'animal-feed'],
    tameable: true,
    tameFeedsRequired: 4,
    temperament: 'neutral',
    riderCapacity: 2,
    driverSeat: 0,
    passengerSeats: [1],
    cargoCapacityKg: 380,
    cargoSlots: 20,
    cartCompatibility: ['medium', 'large'],
    maxLeashDistance: 10.0,
    pullStrength: 2.6,
    mountOffset: {
      saddlePoint: { x: 0, y: 2.32, z: 0.16 },
      driverSeatOffset: { x: 0, y: 2.32, z: 0.16 },
      passengerSeatOffsets: [
        {
          seatIndex: 1,
          offset: { x: 0, y: 2.25, z: -0.48 },
          straddleAngle: 0.68,
          riderHipPitch: -0.94,
          riderKneePitch: 0.72,
          riderSpineLean: 0.03,
          firstPersonEyeLift: 2.94,
          cameraDistanceFactor: 1.78,
        },
      ],
      straddleAngle: 0.68,
      riderHipPitch: -0.96,
      riderKneePitch: 0.74,
      riderSpineLean: 0.04,
      firstPersonEyeLift: 3.0,
      cameraDistanceFactor: 1.72,
      dismountSideOffset: 2.15,
    },
    ropeAttachPoint: { x: 0, y: 1.9, z: 1.45 },
    harnessAttachPoint: { x: 0, y: 1.45, z: 0.95 },
    harnessLeftOffset: { x: -0.64, y: 1.45, z: 0.84 },
    harnessRightOffset: { x: 0.64, y: 1.45, z: 0.84 },
    animationGait: 'heavy_quadruped',
  },

  zebra: {
    species: 'zebra',
    capabilities: caps({
      rideable: true,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Plains Zebra', 'حمار وحشي سهل', 0xeae8e3],
      ['Grevy Zebra', 'حمار وحشي مخطط', 0xf3f1ec],
      ['Golden Stripe', 'حمار وحشي رملي', 0xdcd2be],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.98,
    youngName: 'Foal',
    youngNameAr: 'مهر وحشي',
    youngScale: 0.56,
    maturityHours: 46,
    walkSpeed: 5.2,
    runSpeed: 8.2,
    sprintSpeed: 11.4,
    acceleration: 14.0,
    turnSpeed: 3.9,
    swimSpeedMultiplier: 0.48,
    canJump: true,
    jumpStrength: 8.0,
    maxSlope: 0.44,
    maxStamina: 410,
    staminaRegenIdle: 32,
    staminaRegenWalk: 14.5,
    sprintDrainPerSec: 9.0,
    cartPullDrainPerSec: 3.3,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['savanna', 'grass'],
    biomePreferences: ['Savanna', 'Plains'],
    preferredFood: ['wheat', 'sun-apple', 'carrot', 'animal-feed'],
    tameable: true,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 100,
    cargoSlots: 8,
    cartCompatibility: ['small', 'medium'],
    maxLeashDistance: 8.5,
    pullStrength: 1.05,
    mountOffset: {
      saddlePoint: { x: 0, y: 1.27, z: 0.03 },
      straddleAngle: 0.42,
      riderHipPitch: -0.92,
      riderKneePitch: 0.8,
      riderSpineLean: 0.08,
      firstPersonEyeLift: 1.93,
      cameraDistanceFactor: 1.22,
      dismountSideOffset: 1.4,
    },
    ropeAttachPoint: { x: 0, y: 1.36, z: 0.88 },
    harnessAttachPoint: { x: 0, y: 1.0, z: 0.56 },
    animationGait: 'quadruped',
  },

  giraffe: {
    species: 'giraffe',
    capabilities: caps({
      rideable: true,
      cartPulling: false,
      leashable: true,
      packAnimal: false,
      swimmable: false,
      canCarryPlayer: true,
      canCarryCargo: false,
    }),
    variants: makeVariants(
      ['Reticulated', 'زرافة شبكية', 0xd8a862],
      ['Masai', 'زرافة الماساي', 0xc99450],
      ['Pale Kordofan', 'زرافة فاتحة', 0xe6c88e],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.05,
    youngName: 'Calf',
    youngNameAr: 'خيلف الزرافة',
    youngScale: 0.52,
    maturityHours: 64,
    walkSpeed: 4.5,
    runSpeed: 7.8,
    sprintSpeed: 10.2,
    acceleration: 10.0,
    turnSpeed: 2.9,
    swimSpeedMultiplier: 0.25,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.34,
    maxStamina: 410,
    staminaRegenIdle: 30,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 9.0,
    cartPullDrainPerSec: 6.0,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['savanna', 'plains'],
    biomePreferences: ['Savanna'],
    preferredFood: ['sun-apple', 'meadow-herb', 'berries', 'wheat'],
    tameable: true,
    tameFeedsRequired: 3,
    temperament: 'passive',
    riderCapacity: 1,
    cargoCapacityKg: 50,
    cargoSlots: 4,
    cartCompatibility: [],
    maxLeashDistance: 10.5,
    pullStrength: 0.8,
    mountOffset: {
      saddlePoint: { x: 0, y: 2.02, z: -0.02 },
      straddleAngle: 0.44,
      riderHipPitch: -0.92,
      riderKneePitch: 0.8,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 2.7,
      cameraDistanceFactor: 1.58,
      dismountSideOffset: 1.7,
    },
    ropeAttachPoint: { x: 0, y: 2.4, z: 0.95 },
    harnessAttachPoint: { x: 0, y: 1.5, z: 0.55 },
    animationGait: 'camel_pace',
  },

  cow: {
    species: 'cow',
    capabilities: caps({
      rideable: false,
      cartPulling: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: false,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Holstein', 'بقرة هولشتاين', 0xebe5da],
      ['Highland', 'بقرة مرقطة', 0x995838],
      ['Belted', 'بقرة محزمة', 0x4b3527],
    ),
    supportedGenders: ['female'],
    defaultSize: 1.0,
    youngName: 'Calf',
    youngNameAr: 'عجل',
    youngScale: 0.55,
    maturityHours: 48,
    walkSpeed: 3.1,
    runSpeed: 5.2,
    sprintSpeed: 6.2,
    acceleration: 8.5,
    turnSpeed: 2.8,
    swimSpeedMultiplier: 0.42,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.36,
    maxStamina: 380,
    staminaRegenIdle: 30,
    staminaRegenWalk: 15,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 2.4,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'meadow', 'farm'],
    biomePreferences: ['Plains'],
    preferredFood: ['wheat', 'animal-feed', 'corn', 'carrot'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 0,
    cargoCapacityKg: 130,
    cargoSlots: 8,
    cartCompatibility: ['small', 'medium'],
    maxLeashDistance: 8.0,
    pullStrength: 1.35,
    mountOffset: defaultMountOffset(1.18, 0.02, 0.5, 1.25),
    ropeAttachPoint: { x: 0, y: 1.05, z: 0.92 },
    harnessAttachPoint: { x: 0, y: 0.9, z: 0.62 },
    animationGait: 'heavy_quadruped',
  },

  sheep: {
    species: 'sheep',
    capabilities: caps({
      leashable: true,
      swimmable: true,
    }),
    variants: makeVariants(
      ['White Fleece', 'خروف أبيض', 0xf6f3ea],
      ['Cream Wool', 'خروف كريمي', 0xe6dfd1],
      ['Charcoal Wool', 'خروف داكن', 0x7d7872],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Lamb',
    youngNameAr: 'حمل',
    youngScale: 0.56,
    maturityHours: 32,
    walkSpeed: 2.7,
    runSpeed: 5.5,
    sprintSpeed: 6.4,
    acceleration: 10.0,
    turnSpeed: 4.0,
    swimSpeedMultiplier: 0.38,
    canJump: true,
    jumpStrength: 5.2,
    maxSlope: 0.42,
    maxStamina: 240,
    staminaRegenIdle: 26,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'meadow'],
    biomePreferences: ['Plains'],
    preferredFood: ['wheat', 'animal-feed', 'meadow-herb'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.5,
    pullStrength: 0.25,
    mountOffset: defaultMountOffset(0.75, 0, 0.35, 1.0),
    ropeAttachPoint: { x: 0, y: 0.65, z: 0.48 },
    harnessAttachPoint: { x: 0, y: 0.55, z: 0.35 },
    animationGait: 'quadruped',
  },

  goat: {
    species: 'goat',
    capabilities: caps({
      rideable: true,
      leashable: true,
      packAnimal: true,
      swimmable: true,
      canCarryPlayer: true,
      canCarryCargo: true,
    }),
    variants: makeVariants(
      ['Alpine White', 'ماعز أبيض', 0xf2efe8],
      ['Tawny Crag', 'ماعز أسمر', 0xa88f70],
      ['Slate Pied', 'ماعز رمادي', 0x70655c],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Kid',
    youngNameAr: 'جدي',
    youngScale: 0.56,
    maturityHours: 32,
    walkSpeed: 3.4,
    runSpeed: 6.8,
    sprintSpeed: 7.8,
    acceleration: 12.0,
    turnSpeed: 4.8,
    swimSpeedMultiplier: 0.4,
    canJump: true,
    jumpStrength: 7.2,
    maxSlope: 0.62,
    maxStamina: 310,
    staminaRegenIdle: 30,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 8.8,
    cartPullDrainPerSec: 5.0,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['rock', 'cliff', 'hills'],
    biomePreferences: ['Mountains', 'SnowAlpine', 'Plains'],
    preferredFood: ['wheat', 'carrot', 'sun-apple', 'animal-feed', 'meadow-herb'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 1,
    cargoCapacityKg: 45,
    cargoSlots: 4,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 0.45,
    mountOffset: {
      saddlePoint: { x: 0, y: 0.79, z: 0.03 },
      straddleAngle: 0.42,
      riderHipPitch: -0.84,
      riderKneePitch: 0.64,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 1.44,
      cameraDistanceFactor: 1.08,
      dismountSideOffset: 1.25,
    },
    ropeAttachPoint: { x: 0, y: 0.72, z: 0.5 },
    harnessAttachPoint: { x: 0, y: 0.58, z: 0.35 },
    animationGait: 'quadruped',
  },

  ibex: {
    species: 'ibex',
    capabilities: caps({
      rideable: true,
      leashable: true,
      swimmable: true,
      canCarryPlayer: true,
    }),
    variants: makeVariants(
      ['Crag Brown', 'وعل صخري', 0x8d6e4c],
      ['Silver Slate', 'وعل رمادي', 0x7b756c],
      ['Sandstone', 'وعل صحراوي', 0xb38e5f],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.05,
    youngName: 'Kid',
    youngNameAr: 'جدي الوعل',
    youngScale: 0.55,
    maturityHours: 36,
    walkSpeed: 3.8,
    runSpeed: 7.6,
    sprintSpeed: 9.0,
    acceleration: 13.0,
    turnSpeed: 4.8,
    swimSpeedMultiplier: 0.42,
    canJump: true,
    jumpStrength: 8.4,
    maxSlope: 0.66,
    maxStamina: 360,
    staminaRegenIdle: 33,
    staminaRegenWalk: 16,
    sprintDrainPerSec: 8.6,
    cartPullDrainPerSec: 5.0,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['cliff', 'rock', 'mountain'],
    biomePreferences: ['Mountains', 'SnowAlpine'],
    preferredFood: ['meadow-herb', 'wheat', 'carrot'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    riderCapacity: 1,
    cargoCapacityKg: 40,
    cargoSlots: 4,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 0.5,
    mountOffset: {
      saddlePoint: { x: 0, y: 0.91, z: 0.02 },
      straddleAngle: 0.42,
      riderHipPitch: -0.86,
      riderKneePitch: 0.7,
      riderSpineLean: 0.06,
      firstPersonEyeLift: 1.56,
      cameraDistanceFactor: 1.12,
      dismountSideOffset: 1.3,
    },
    ropeAttachPoint: { x: 0, y: 0.78, z: 0.54 },
    harnessAttachPoint: { x: 0, y: 0.62, z: 0.38 },
    animationGait: 'quadruped',
  },

  pig: {
    species: 'pig',
    capabilities: caps({
      leashable: true,
      swimmable: true,
    }),
    variants: makeVariants(
      ['Rosy Pink', 'خنزير وردي', 0xe5a49b],
      ['Spotted Berkshire', 'خنزير مرقط', 0xc99c8e],
      ['Duroc Russet', 'خنزير بني محمر', 0x9b5a42],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.95,
    youngName: 'Piglet',
    youngNameAr: 'خنوص',
    youngScale: 0.54,
    maturityHours: 28,
    walkSpeed: 2.9,
    runSpeed: 5.6,
    sprintSpeed: 6.6,
    acceleration: 10.5,
    turnSpeed: 3.8,
    swimSpeedMultiplier: 0.45,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.38,
    maxStamina: 245,
    staminaRegenIdle: 26,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['dirt', 'grass', 'farm'],
    biomePreferences: ['Plains', 'Forest'],
    preferredFood: ['carrot', 'potato', 'corn', 'animal-feed', 'sun-apple'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.0,
    pullStrength: 0.25,
    mountOffset: defaultMountOffset(0.65, 0, 0.35, 1.0),
    ropeAttachPoint: { x: 0, y: 0.52, z: 0.5 },
    harnessAttachPoint: { x: 0, y: 0.45, z: 0.38 },
    animationGait: 'quadruped',
  },

  deer: {
    species: 'deer',
    capabilities: caps({ leashable: true, swimmable: true }),
    variants: makeVariants(
      ['Woodland Stag', 'أيل بني', 0xa67449],
      ['Dark Fallow', 'أيل داكن', 0x8f5e39],
      ['Golden Doe', 'ظبية ذهبية', 0xb98758],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Fawn',
    youngNameAr: 'خشيف',
    youngScale: 0.56,
    maturityHours: 38,
    walkSpeed: 3.4,
    runSpeed: 9.2,
    sprintSpeed: 10.5,
    acceleration: 14.0,
    turnSpeed: 4.5,
    swimSpeedMultiplier: 0.55,
    canJump: true,
    jumpStrength: 8.2,
    maxSlope: 0.48,
    maxStamina: 340,
    staminaRegenIdle: 30,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['forest', 'meadow'],
    biomePreferences: ['Forest', 'Plains', 'Mountains'],
    preferredFood: ['sun-apple', 'berries', 'meadow-herb', 'carrot'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 0.45,
    mountOffset: defaultMountOffset(1.05, 0, 0.38, 1.15),
    ropeAttachPoint: { x: 0, y: 1.15, z: 0.65 },
    harnessAttachPoint: { x: 0, y: 0.88, z: 0.42 },
    animationGait: 'quadruped',
  },

  antelope: {
    species: 'antelope',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['Golden Impalla', 'ظبي ذهبي', 0xc7894c],
      ['Copper Buck', 'ظبي نحاسي', 0xa66535],
      ['Pale Oryx', 'مها فاتح', 0xd9cbb8],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Fawn',
    youngNameAr: 'خشيف الظبي',
    youngScale: 0.55,
    maturityHours: 36,
    walkSpeed: 4.0,
    runSpeed: 9.8,
    sprintSpeed: 12.2,
    acceleration: 15.0,
    turnSpeed: 4.6,
    swimSpeedMultiplier: 0.45,
    canJump: true,
    jumpStrength: 8.8,
    maxSlope: 0.46,
    maxStamina: 380,
    staminaRegenIdle: 31,
    staminaRegenWalk: 14.5,
    sprintDrainPerSec: 9.0,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['savanna', 'plains'],
    biomePreferences: ['Savanna', 'Plains'],
    preferredFood: ['meadow-herb', 'wheat', 'berries'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 0.4,
    mountOffset: defaultMountOffset(1.05, 0, 0.36, 1.15),
    ropeAttachPoint: { x: 0, y: 1.12, z: 0.65 },
    harnessAttachPoint: { x: 0, y: 0.86, z: 0.42 },
    animationGait: 'quadruped',
  },

  gazelle: {
    species: 'gazelle',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['Thomson Gazelle', 'غزال السافانا', 0xc99357],
      ['Dama Gazelle', 'غزال أبيض الردف', 0xd9be9c],
      ['Dorcas Desert', 'غزال الصحراء', 0xd6b078],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.9,
    youngName: 'Fawn',
    youngNameAr: 'غزال صغير',
    youngScale: 0.55,
    maturityHours: 32,
    walkSpeed: 4.2,
    runSpeed: 10.6,
    sprintSpeed: 13.0,
    acceleration: 17.0,
    turnSpeed: 5.0,
    swimSpeedMultiplier: 0.45,
    canJump: true,
    jumpStrength: 9.0,
    maxSlope: 0.48,
    maxStamina: 370,
    staminaRegenIdle: 31,
    staminaRegenWalk: 14.5,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['savanna', 'sand', 'grass'],
    biomePreferences: ['Savanna', 'Desert', 'Plains'],
    preferredFood: ['meadow-herb', 'desert-plant', 'wheat'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.5,
    pullStrength: 0.3,
    mountOffset: defaultMountOffset(0.95, 0, 0.34, 1.1),
    ropeAttachPoint: { x: 0, y: 1.0, z: 0.58 },
    harnessAttachPoint: { x: 0, y: 0.78, z: 0.36 },
    animationGait: 'quadruped',
  },

  rhinoceros: {
    species: 'rhinoceros',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['Gray Rhino', 'وحيد قرن رمادي', 0x6c6e72],
      ['Black Savanna', 'وحيد قرن داكن', 0x4c4c4f],
      ['Clay Dusted', 'وحيد قرن ترابي', 0x7e7267],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.1,
    youngName: 'Calf',
    youngNameAr: 'صغير وحيد القرن',
    youngScale: 0.52,
    maturityHours: 64,
    walkSpeed: 3.4,
    runSpeed: 7.8,
    sprintSpeed: 9.2,
    acceleration: 8.5,
    turnSpeed: 2.3,
    swimSpeedMultiplier: 0.45,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.35,
    maxStamina: 430,
    staminaRegenIdle: 29,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 10.5,
    cartPullDrainPerSec: 3.2,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['savanna', 'dirt'],
    biomePreferences: ['Savanna'],
    preferredFood: ['meadow-herb', 'corn'],
    tameable: false,
    tameFeedsRequired: 4,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 2.0,
    mountOffset: defaultMountOffset(1.42, 0.05, 0.56, 1.45),
    ropeAttachPoint: { x: 0, y: 1.08, z: 1.15 },
    harnessAttachPoint: { x: 0, y: 0.95, z: 0.8 },
    animationGait: 'heavy_quadruped',
  },

  hippopotamus: {
    species: 'hippopotamus',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['River Slate', 'فرس نهر رمادي', 0x6c6166],
      ['Muddy Plum', 'فرس نهر داكن', 0x56484e],
      ['Warm Rosy', 'فرس نهر وردي', 0x887274],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.08,
    youngName: 'Calf',
    youngNameAr: 'صغير فرس النهر',
    youngScale: 0.52,
    maturityHours: 60,
    walkSpeed: 3.2,
    runSpeed: 7.0,
    sprintSpeed: 8.2,
    acceleration: 9.0,
    turnSpeed: 2.5,
    swimSpeedMultiplier: 1.05,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.35,
    maxStamina: 410,
    staminaRegenIdle: 29,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 10.2,
    cartPullDrainPerSec: 3.8,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['water', 'shore', 'marsh'],
    biomePreferences: ['WetlandShore', 'Savanna'],
    preferredFood: ['meadow-herb', 'wheat'],
    tameable: false,
    tameFeedsRequired: 4,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 1.6,
    mountOffset: defaultMountOffset(1.22, 0, 0.58, 1.4),
    ropeAttachPoint: { x: 0, y: 0.95, z: 1.12 },
    harnessAttachPoint: { x: 0, y: 0.85, z: 0.78 },
    animationGait: 'heavy_quadruped',
  },

  kangaroo: {
    species: 'kangaroo',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['Red Kangaroo', 'كنغر أحمر', 0xb8663a],
      ['Eastern Gray', 'كنغر رمادي', 0x877e73],
      ['Desert Sand', 'كنغر صحراوي', 0xc89a67],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Joey',
    youngNameAr: 'صغير الكنغر',
    youngScale: 0.52,
    maturityHours: 36,
    walkSpeed: 4.0,
    runSpeed: 9.4,
    sprintSpeed: 11.4,
    acceleration: 14.0,
    turnSpeed: 4.5,
    swimSpeedMultiplier: 0.4,
    canJump: true,
    jumpStrength: 9.2,
    maxSlope: 0.45,
    maxStamina: 360,
    staminaRegenIdle: 30,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 9.0,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['savanna', 'plains', 'sand'],
    biomePreferences: ['Savanna', 'Plains', 'Desert'],
    preferredFood: ['meadow-herb', 'wheat', 'carrot'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.5,
    pullStrength: 0.4,
    mountOffset: defaultMountOffset(1.0, 0, 0.34, 1.1),
    ropeAttachPoint: { x: 0, y: 1.05, z: 0.35 },
    harnessAttachPoint: { x: 0, y: 0.78, z: 0.25 },
    animationGait: 'hopper',
  },

  hare: {
    species: 'hare',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['Brown Field Hare', 'أرنب بري بني', 0x9c7b56],
      ['Arctic White Hare', 'أرنب قطبي أبيض', 0xf0f2f5],
      ['Mountain Russet', 'أرنب جبلي', 0x856e57],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.05,
    youngName: 'Leveret',
    youngNameAr: 'خرنق',
    youngScale: 0.56,
    maturityHours: 20,
    walkSpeed: 3.4,
    runSpeed: 8.6,
    sprintSpeed: 10.2,
    acceleration: 16.0,
    turnSpeed: 5.5,
    swimSpeedMultiplier: 0.35,
    canJump: true,
    jumpStrength: 7.8,
    maxSlope: 0.48,
    maxStamina: 260,
    staminaRegenIdle: 28,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'snow', 'forest'],
    biomePreferences: ['Plains', 'Forest', 'SnowAlpine'],
    preferredFood: ['carrot', 'meadow-herb', 'berries'],
    tameable: false,
    tameFeedsRequired: 2,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.0,
    pullStrength: 0.1,
    mountOffset: defaultMountOffset(0.45, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.32, z: 0.22 },
    harnessAttachPoint: { x: 0, y: 0.24, z: 0.16 },
    animationGait: 'hopper',
  },

  goose: {
    species: 'goose',
    capabilities: caps({ leashable: true, swimmable: true, flying: true }),
    variants: makeVariants(
      ['Greylag Goose', 'إوزة رمادية', 0x9d9488],
      ['Snow White Goose', 'إوزة بيضاء', 0xf3f1eb],
      ['Canada Goose', 'إوزة كندية', 0x6f5843],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Gosling',
    youngNameAr: 'فرخ إوز',
    youngScale: 0.52,
    maturityHours: 24,
    walkSpeed: 2.3,
    runSpeed: 4.8,
    sprintSpeed: 6.5,
    acceleration: 11.0,
    turnSpeed: 4.5,
    swimSpeedMultiplier: 1.15,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.38,
    maxStamina: 250,
    staminaRegenIdle: 26,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 8.6,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['shore', 'water', 'grass'],
    biomePreferences: ['WetlandShore', 'Plains', 'Freshwater'],
    preferredFood: ['wheat', 'farm-grain', 'animal-feed'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.5,
    pullStrength: 0.1,
    mountOffset: defaultMountOffset(0.55, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.45, z: 0.28 },
    harnessAttachPoint: { x: 0, y: 0.32, z: 0.2 },
    animationGait: 'waterfowl',
  },

  swan: {
    species: 'swan',
    capabilities: caps({ swimmable: true, flying: true }),
    variants: makeVariants(
      ['Mute White Swan', 'بجعة بيضاء', 0xf7f7f5],
      ['Black Swan', 'بجعة سوداء', 0x26282c],
      ['Trumpeter Cream', 'بجعة كريمية', 0xece8de],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.05,
    youngName: 'Cygnet',
    youngNameAr: 'فرخ البجعة',
    youngScale: 0.54,
    maturityHours: 28,
    walkSpeed: 2.1,
    runSpeed: 4.2,
    sprintSpeed: 6.2,
    acceleration: 10.0,
    turnSpeed: 4.0,
    swimSpeedMultiplier: 1.25,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.35,
    maxStamina: 270,
    staminaRegenIdle: 27,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 8.5,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['water', 'lake', 'shore'],
    biomePreferences: ['Freshwater', 'WetlandShore'],
    preferredFood: ['farm-grain', 'wheat', 'meadow-herb'],
    tameable: false,
    tameFeedsRequired: 2,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.5,
    pullStrength: 0.1,
    mountOffset: defaultMountOffset(0.6, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.52, z: 0.32 },
    harnessAttachPoint: { x: 0, y: 0.36, z: 0.22 },
    animationGait: 'waterfowl',
  },

  // Remaining existing species cleanly integrated
  wolf: {
    species: 'wolf',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Timber Gray', 'ذئب رمادي', 0x6f757a], ['Black Forest', 'ذئب أسود', 0x3b4046], ['Arctic White', 'ذئب قطبي', 0xd8dde2]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Cub',
    youngNameAr: 'جرو الذئب',
    youngScale: 0.56,
    maturityHours: 40,
    walkSpeed: 3.1,
    runSpeed: 7.4,
    sprintSpeed: 8.8,
    acceleration: 14,
    turnSpeed: 4.5,
    swimSpeedMultiplier: 0.45,
    canJump: true,
    jumpStrength: 6.5,
    maxSlope: 0.46,
    maxStamina: 350,
    staminaRegenIdle: 30,
    staminaRegenWalk: 14,
    sprintDrainPerSec: 8.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['forest', 'snow', 'mountain'],
    biomePreferences: ['Forest', 'Mountains', 'SnowAlpine'],
    preferredFood: ['meat', 'cooked-meat'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'predator',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.0,
    pullStrength: 0.35,
    mountOffset: defaultMountOffset(0.8, 0, 0.3, 1.05),
    ropeAttachPoint: { x: 0, y: 0.72, z: 0.52 },
    harnessAttachPoint: { x: 0, y: 0.56, z: 0.36 },
    animationGait: 'quadruped',
  },

  dog: {
    species: 'dog',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(
      ['Shepherd Tawny', 'كلب راعٍ أصهب', 0x9e6b3b],
      ['Timber Hound', 'كلب صيد رمادي', 0x454b54],
      ['Golden Hound', 'كلب ذهبي', 0xd8a85c],
    ),
    supportedGenders: ['male', 'female'],
    defaultSize: 0.96,
    youngName: 'Puppy',
    youngNameAr: 'جرو',
    youngScale: 0.54,
    maturityHours: 28,
    walkSpeed: 3.2,
    runSpeed: 8.6,
    sprintSpeed: 10.4,
    acceleration: 16,
    turnSpeed: 5.4,
    swimSpeedMultiplier: 0.52,
    canJump: true,
    jumpStrength: 6.4,
    maxSlope: 0.5,
    maxStamina: 420,
    staminaRegenIdle: 38,
    staminaRegenWalk: 20,
    sprintDrainPerSec: 6.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.18,
    terrainPreferences: ['grass', 'forest', 'plains', 'village'],
    biomePreferences: ['Plains', 'Forest'],
    preferredFood: ['meat', 'cooked-meat', 'animal-feed'],
    tameable: true,
    tameFeedsRequired: 2,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.0,
    pullStrength: 0.35,
    mountOffset: defaultMountOffset(0.7, 0, 0.25, 0.95),
    ropeAttachPoint: { x: 0, y: 0.56, z: 0.38 },
    harnessAttachPoint: { x: 0, y: 0.48, z: 0.28 },
    animationGait: 'quadruped',
  },

  bear: {
    species: 'bear',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Grizzly Brown', 'دب بني', 0x4f3624], ['Black Bear', 'دب أسود', 0x32251d], ['Cinnamon Bear', 'دب كستنائي', 0x73492c]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Cub',
    youngNameAr: 'ديسم',
    youngScale: 0.52,
    maturityHours: 54,
    walkSpeed: 2.6,
    runSpeed: 6.6,
    sprintSpeed: 7.8,
    acceleration: 10,
    turnSpeed: 3.0,
    swimSpeedMultiplier: 0.55,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.42,
    maxStamina: 390,
    staminaRegenIdle: 28,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 3.8,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['forest', 'mountain'],
    biomePreferences: ['Forest', 'Mountains'],
    preferredFood: ['berries', 'meat', 'sun-apple'],
    tameable: false,
    tameFeedsRequired: 4,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 1.2,
    mountOffset: defaultMountOffset(1.15, 0, 0.5, 1.25),
    ropeAttachPoint: { x: 0, y: 0.92, z: 0.75 },
    harnessAttachPoint: { x: 0, y: 0.76, z: 0.55 },
    animationGait: 'heavy_quadruped',
  },

  polar_bear: {
    species: 'polar_bear',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Glacier White', 'دب قطبي', 0xf3f5f8], ['Ice Cream', 'دب جليدي', 0xe4e8ec], ['Snow Peak', 'دب ثلجي', 0xf8f9fb]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Cub',
    youngNameAr: 'ديسم قطبي',
    youngScale: 0.52,
    maturityHours: 54,
    walkSpeed: 2.8,
    runSpeed: 6.8,
    sprintSpeed: 8.0,
    acceleration: 10,
    turnSpeed: 3.0,
    swimSpeedMultiplier: 0.78,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.42,
    maxStamina: 420,
    staminaRegenIdle: 28,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 3.8,
    exhaustedRecoveryFraction: 0.24,
    terrainPreferences: ['snow', 'ice', 'water'],
    biomePreferences: ['SnowAlpine'],
    preferredFood: ['meat'],
    tameable: false,
    tameFeedsRequired: 4,
    temperament: 'predator',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 8.0,
    pullStrength: 1.3,
    mountOffset: defaultMountOffset(1.2, 0, 0.52, 1.28),
    ropeAttachPoint: { x: 0, y: 0.96, z: 0.82 },
    harnessAttachPoint: { x: 0, y: 0.8, z: 0.58 },
    animationGait: 'heavy_quadruped',
  },

  fox: {
    species: 'fox',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Red Fox', 'ثعلب أحمر', 0xc95f28], ['Arctic Fox', 'ثعلب قطبي', 0xf1f3f6], ['Fennec Fox', 'ثعلب فنك', 0xd8bc8e]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Kit',
    youngNameAr: 'جرو الثعلب',
    youngScale: 0.55,
    maturityHours: 24,
    walkSpeed: 3.1,
    runSpeed: 8.4,
    sprintSpeed: 9.8,
    acceleration: 15,
    turnSpeed: 5.0,
    swimSpeedMultiplier: 0.4,
    canJump: true,
    jumpStrength: 6.5,
    maxSlope: 0.48,
    maxStamina: 280,
    staminaRegenIdle: 28,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['forest', 'plains', 'desert', 'snow'],
    biomePreferences: ['Forest', 'Plains', 'Desert', 'SnowAlpine'],
    preferredFood: ['berries', 'meat'],
    tameable: false,
    tameFeedsRequired: 2,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.5,
    pullStrength: 0.15,
    mountOffset: defaultMountOffset(0.55, 0, 0.25, 1.0),
    ropeAttachPoint: { x: 0, y: 0.44, z: 0.36 },
    harnessAttachPoint: { x: 0, y: 0.36, z: 0.25 },
    animationGait: 'quadruped',
  },

  boar: {
    species: 'boar',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Forest Boar', 'خنزير بري', 0x4b3c34], ['Russet Boar', 'خنزير أسمر', 0x624d3d], ['Bristle Dark', 'خنزير داكن', 0x362d2a]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Piglet',
    youngNameAr: 'خنوص بري',
    youngScale: 0.54,
    maturityHours: 34,
    walkSpeed: 2.6,
    runSpeed: 6.4,
    sprintSpeed: 7.8,
    acceleration: 12,
    turnSpeed: 3.8,
    swimSpeedMultiplier: 0.45,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.44,
    maxStamina: 300,
    staminaRegenIdle: 28,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 9.6,
    cartPullDrainPerSec: 5.0,
    exhaustedRecoveryFraction: 0.23,
    terrainPreferences: ['forest', 'dirt'],
    biomePreferences: ['Forest', 'Plains'],
    preferredFood: ['mushroom', 'berries', 'carrot', 'potato'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.0,
    pullStrength: 0.5,
    mountOffset: defaultMountOffset(0.7, 0, 0.35, 1.0),
    ropeAttachPoint: { x: 0, y: 0.52, z: 0.52 },
    harnessAttachPoint: { x: 0, y: 0.45, z: 0.38 },
    animationGait: 'quadruped',
  },

  rabbit: {
    species: 'rabbit',
    capabilities: caps({}),
    variants: makeVariants(['Cottontail', 'أرنب رمادي', 0xc8bca8], ['Meadow Brown', 'أرنب بني', 0x9e7d62], ['Snow Rabbit', 'أرنب أبيض', 0xe8e5df]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Bunny',
    youngNameAr: 'أرنب صغير',
    youngScale: 0.58,
    maturityHours: 16,
    walkSpeed: 2.1,
    runSpeed: 6.8,
    sprintSpeed: 8.2,
    acceleration: 15,
    turnSpeed: 5.5,
    swimSpeedMultiplier: 0.25,
    canJump: true,
    jumpStrength: 7.0,
    maxSlope: 0.45,
    maxStamina: 210,
    staminaRegenIdle: 26,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'forest'],
    biomePreferences: ['Plains', 'Forest', 'Desert', 'SnowAlpine'],
    preferredFood: ['carrot', 'meadow-herb'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.5,
    pullStrength: 0.05,
    mountOffset: defaultMountOffset(0.35, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.25, z: 0.2 },
    harnessAttachPoint: { x: 0, y: 0.2, z: 0.14 },
    animationGait: 'hopper',
  },

  squirrel: {
    species: 'squirrel',
    capabilities: caps({}),
    variants: makeVariants(['Red Squirrel', 'سنجاب أحمر', 0xa65128], ['Gray Squirrel', 'سنجاب رمادي', 0x7f7d7a], ['Dark Pine', 'سنجاب داكن', 0x453b35]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Kit',
    youngNameAr: 'سنجاب صغير',
    youngScale: 0.58,
    maturityHours: 16,
    walkSpeed: 2.4,
    runSpeed: 6.2,
    sprintSpeed: 7.6,
    acceleration: 16,
    turnSpeed: 6.0,
    swimSpeedMultiplier: 0.25,
    canJump: true,
    jumpStrength: 7.0,
    maxSlope: 0.55,
    maxStamina: 200,
    staminaRegenIdle: 26,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['forest'],
    biomePreferences: ['Forest'],
    preferredFood: ['berries', 'sun-apple'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.0,
    pullStrength: 0.05,
    mountOffset: defaultMountOffset(0.3, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.22, z: 0.16 },
    harnessAttachPoint: { x: 0, y: 0.18, z: 0.12 },
    animationGait: 'hopper',
  },

  bird: {
    species: 'bird',
    capabilities: caps({ flying: true }),
    variants: makeVariants(['Bluebird', 'طائر أزرق', 0x4e7aa6], ['Woodland Robin', 'أبو الحناء', 0x9e5c40], ['Coastal Gull', 'نورس الساحل', 0xe3e7eb]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Chick',
    youngNameAr: 'فرخ',
    youngScale: 0.56,
    maturityHours: 14,
    walkSpeed: 1.8,
    runSpeed: 7.6,
    sprintSpeed: 9.4,
    acceleration: 12,
    turnSpeed: 5.0,
    swimSpeedMultiplier: 0.2,
    canJump: true,
    jumpStrength: 6.0,
    maxSlope: 0.5,
    maxStamina: 240,
    staminaRegenIdle: 28,
    staminaRegenWalk: 15,
    sprintDrainPerSec: 7.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['air', 'forest', 'coast'],
    biomePreferences: ['Forest', 'Plains', 'Beach', 'WetlandShore'],
    preferredFood: ['farm-grain', 'berries'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.0,
    pullStrength: 0.02,
    mountOffset: defaultMountOffset(0.3, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.2, z: 0.12 },
    harnessAttachPoint: { x: 0, y: 0.15, z: 0.1 },
    animationGait: 'avian',
  },

  eagle: {
    species: 'eagle',
    capabilities: caps({ flying: true }),
    variants: makeVariants(['Golden Eagle', 'نسر ذهبي', 0x593d28], ['Sea Eagle', 'نسر البحر', 0x483222], ['Crag Hawk', 'صقر الجبال', 0x735b46]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Eaglet',
    youngNameAr: 'فرخ النسر',
    youngScale: 0.56,
    maturityHours: 24,
    walkSpeed: 2.2,
    runSpeed: 10.6,
    sprintSpeed: 13.0,
    acceleration: 14,
    turnSpeed: 4.5,
    swimSpeedMultiplier: 0.1,
    canJump: true,
    jumpStrength: 7.0,
    maxSlope: 0.6,
    maxStamina: 360,
    staminaRegenIdle: 32,
    staminaRegenWalk: 17,
    sprintDrainPerSec: 7.5,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['air', 'mountain'],
    biomePreferences: ['Mountains', 'SnowAlpine', 'Desert'],
    preferredFood: ['meat'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'predator',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.0,
    pullStrength: 0.05,
    mountOffset: defaultMountOffset(0.45, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.35, z: 0.2 },
    harnessAttachPoint: { x: 0, y: 0.28, z: 0.15 },
    animationGait: 'avian',
  },

  duck: {
    species: 'duck',
    capabilities: caps({ leashable: true, swimmable: true, flying: true }),
    variants: makeVariants(['Mallard Drake', 'بطة خضراء', 0x3d6c4d], ['Mottled Hen', 'بطة مرقطة', 0x8a6d4f], ['White Duck', 'بطة بيضاء', 0xf2f0eb]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Duckling',
    youngNameAr: 'فرخ بطة',
    youngScale: 0.54,
    maturityHours: 18,
    walkSpeed: 1.8,
    runSpeed: 4.6,
    sprintSpeed: 6.2,
    acceleration: 11,
    turnSpeed: 4.5,
    swimSpeedMultiplier: 1.15,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.35,
    maxStamina: 220,
    staminaRegenIdle: 26,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 8.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['water', 'shore'],
    biomePreferences: ['WetlandShore', 'Freshwater', 'Beach'],
    preferredFood: ['farm-grain', 'wheat', 'animal-feed'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.0,
    pullStrength: 0.05,
    mountOffset: defaultMountOffset(0.4, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.32, z: 0.2 },
    harnessAttachPoint: { x: 0, y: 0.24, z: 0.14 },
    animationGait: 'waterfowl',
  },

  chicken: {
    species: 'chicken',
    capabilities: caps({ leashable: true }),
    variants: makeVariants(['White Hen', 'دجاجة بيضاء', 0xe8ded1], ['Rhode Red', 'دجاجة بنية', 0xb86c3e], ['Black Hen', 'دجاجة سوداء', 0x45413e]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Chick',
    youngNameAr: 'كتكوت',
    youngScale: 0.52,
    maturityHours: 16,
    walkSpeed: 1.6,
    runSpeed: 4.2,
    sprintSpeed: 5.0,
    acceleration: 12,
    turnSpeed: 5.5,
    swimSpeedMultiplier: 0.25,
    canJump: true,
    jumpStrength: 4.2,
    maxSlope: 0.35,
    maxStamina: 180,
    staminaRegenIdle: 24,
    staminaRegenWalk: 11,
    sprintDrainPerSec: 9.5,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['grass', 'farm'],
    biomePreferences: ['Plains'],
    preferredFood: ['farm-grain', 'wheat', 'animal-feed'],
    tameable: true,
    tameFeedsRequired: 1,
    temperament: 'passive',
    defaultDomestic: true,
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 6.0,
    pullStrength: 0.02,
    mountOffset: defaultMountOffset(0.35, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.28, z: 0.16 },
    harnessAttachPoint: { x: 0, y: 0.22, z: 0.12 },
    animationGait: 'poultry',
  },

  frog: {
    species: 'frog',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Marsh Green', 'ضفدع أخضر', 0x52803a], ['Olive Toad', 'ضفدع زيتوني', 0x6b7c32], ['River Teal', 'ضفدع نهري', 0x3f6e62]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Tadpole',
    youngNameAr: 'ضفدع صغير',
    youngScale: 0.58,
    maturityHours: 14,
    walkSpeed: 1.6,
    runSpeed: 4.0,
    sprintSpeed: 4.8,
    acceleration: 14,
    turnSpeed: 5.5,
    swimSpeedMultiplier: 1.15,
    canJump: true,
    jumpStrength: 6.8,
    maxSlope: 0.4,
    maxStamina: 185,
    staminaRegenIdle: 25,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 8.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['shore', 'water'],
    biomePreferences: ['WetlandShore'],
    preferredFood: ['meadow-herb'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.0,
    pullStrength: 0.01,
    mountOffset: defaultMountOffset(0.2, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.15, z: 0.1 },
    harnessAttachPoint: { x: 0, y: 0.1, z: 0.08 },
    animationGait: 'frog',
  },

  turtle: {
    species: 'turtle',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['River Olive', 'سلحفاة نهرية', 0x556c3b], ['Sun Amber', 'سلحفاة كهرمانية', 0x7a6539], ['Slate Snapper', 'سلحفاة صخرية', 0x433f37]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Hatchling',
    youngNameAr: 'سلحفاة صغيرة',
    youngScale: 0.55,
    maturityHours: 36,
    walkSpeed: 0.85,
    runSpeed: 1.9,
    sprintSpeed: 2.4,
    acceleration: 6,
    turnSpeed: 2.5,
    swimSpeedMultiplier: 1.6,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.3,
    maxStamina: 290,
    staminaRegenIdle: 25,
    staminaRegenWalk: 13,
    sprintDrainPerSec: 6.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['shore', 'water', 'sand'],
    biomePreferences: ['Beach', 'WetlandShore', 'Freshwater'],
    preferredFood: ['meadow-herb', 'berries'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.5,
    pullStrength: 0.1,
    mountOffset: defaultMountOffset(0.3, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.2, z: 0.26 },
    harnessAttachPoint: { x: 0, y: 0.18, z: 0.2 },
    animationGait: 'turtle',
  },

  crocodile: {
    species: 'crocodile',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Marsh Emerald', 'تمساح المستنقع', 0x3f5432], ['Nile Olive', 'تمساح النيل', 0x525836], ['Oasis Bronze', 'تمساح الواحة', 0x695a3d]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Hatchling',
    youngNameAr: 'تمساح صغير',
    youngScale: 0.52,
    maturityHours: 48,
    walkSpeed: 1.65,
    runSpeed: 4.5,
    sprintSpeed: 5.5,
    acceleration: 10,
    turnSpeed: 2.8,
    swimSpeedMultiplier: 1.25,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.34,
    maxStamina: 340,
    staminaRegenIdle: 26,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.23,
    terrainPreferences: ['water', 'shore'],
    biomePreferences: ['WetlandShore', 'Freshwater', 'Beach'],
    preferredFood: ['meat'],
    tameable: false,
    tameFeedsRequired: 4,
    temperament: 'predator',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 7.5,
    pullStrength: 0.7,
    mountOffset: defaultMountOffset(0.45, 0, 0.35, 1.15),
    ropeAttachPoint: { x: 0, y: 0.32, z: 0.9 },
    harnessAttachPoint: { x: 0, y: 0.26, z: 0.6 },
    animationGait: 'reptile',
  },

  scorpion: {
    species: 'scorpion',
    capabilities: caps({}),
    variants: makeVariants(['Desert Gold', 'عقرب ذهبي', 0xb78436], ['Obsidian Bark', 'عقرب أسود', 0x2d2825], ['Red Dune', 'عقرب أحمر', 0x7d3f22]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Scorpling',
    youngNameAr: 'عقرب صغير',
    youngScale: 0.56,
    maturityHours: 20,
    walkSpeed: 1.4,
    runSpeed: 4.2,
    sprintSpeed: 5.0,
    acceleration: 14,
    turnSpeed: 5.0,
    swimSpeedMultiplier: 0.1,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.5,
    maxStamina: 210,
    staminaRegenIdle: 25,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['sand', 'rock'],
    biomePreferences: ['Desert'],
    preferredFood: ['meat'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'predator',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 4.5,
    pullStrength: 0.01,
    mountOffset: defaultMountOffset(0.25, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.16, z: 0.16 },
    harnessAttachPoint: { x: 0, y: 0.12, z: 0.12 },
    animationGait: 'scorpion',
  },

  snake: {
    species: 'snake',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['Sand Viper', 'أفعى الرمال', 0xc79e65], ['Red Adder', 'أفعى حمراء', 0xc7774e], ['Olive Cobra', 'أفعى زيتونية', 0x6c6b47]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Hatchling',
    youngNameAr: 'أفعى صغيرة',
    youngScale: 0.55,
    maturityHours: 24,
    walkSpeed: 1.6,
    runSpeed: 4.4,
    sprintSpeed: 5.4,
    acceleration: 12,
    turnSpeed: 5.0,
    swimSpeedMultiplier: 0.9,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.45,
    maxStamina: 235,
    staminaRegenIdle: 25,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 8.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['sand', 'grass'],
    biomePreferences: ['Desert', 'Beach', 'Plains'],
    preferredFood: ['meat'],
    tameable: false,
    tameFeedsRequired: 3,
    temperament: 'neutral',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.0,
    pullStrength: 0.02,
    mountOffset: defaultMountOffset(0.2, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.1, z: 0.35 },
    harnessAttachPoint: { x: 0, y: 0.08, z: 0.25 },
    animationGait: 'snake',
  },

  lizard: {
    species: 'lizard',
    capabilities: caps({}),
    variants: makeVariants(['Amber Gecko', 'سحلية ذهبية', 0xb8763e], ['Dune Agama', 'سحلية الرمال', 0xc4a265], ['Green Iguana', 'إغوانا خضراء', 0x4f8a4b]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Hatchling',
    youngNameAr: 'سحلية صغيرة',
    youngScale: 0.56,
    maturityHours: 20,
    walkSpeed: 2.0,
    runSpeed: 5.5,
    sprintSpeed: 6.5,
    acceleration: 14,
    turnSpeed: 5.2,
    swimSpeedMultiplier: 0.4,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.55,
    maxStamina: 210,
    staminaRegenIdle: 25,
    staminaRegenWalk: 12,
    sprintDrainPerSec: 9.2,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['sand', 'rock', 'beach'],
    biomePreferences: ['Desert', 'Beach', 'Plains'],
    preferredFood: ['berries', 'meadow-herb'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.0,
    pullStrength: 0.02,
    mountOffset: defaultMountOffset(0.2, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.14, z: 0.22 },
    harnessAttachPoint: { x: 0, y: 0.1, z: 0.15 },
    animationGait: 'reptile',
  },

  fish: {
    species: 'fish',
    capabilities: caps({ swimmable: true }),
    variants: makeVariants(['River Trout', 'سمك سلمون نهري', 0x6c8e9e], ['Oasis Koi', 'سمك الكوي الذهبي', 0xd96828], ['Striped Bass', 'سمك باس مخطط', 0x4a7a88]),
    supportedGenders: ['male', 'female'],
    defaultSize: 1.0,
    youngName: 'Fry',
    youngNameAr: 'سمك صغير',
    youngScale: 0.56,
    maturityHours: 16,
    walkSpeed: 1.9,
    runSpeed: 4.8,
    sprintSpeed: 6.2,
    acceleration: 12,
    turnSpeed: 5.0,
    swimSpeedMultiplier: 1.0,
    canJump: false,
    jumpStrength: 0,
    maxSlope: 0.3,
    maxStamina: 240,
    staminaRegenIdle: 28,
    staminaRegenWalk: 15,
    sprintDrainPerSec: 7.8,
    cartPullDrainPerSec: 6.5,
    exhaustedRecoveryFraction: 0.22,
    terrainPreferences: ['water'],
    biomePreferences: ['Freshwater'],
    preferredFood: ['meadow-herb'],
    tameable: false,
    tameFeedsRequired: 1,
    temperament: 'passive',
    riderCapacity: 0,
    cargoCapacityKg: 0,
    cargoSlots: 0,
    cartCompatibility: [],
    maxLeashDistance: 5.0,
    pullStrength: 0.01,
    mountOffset: defaultMountOffset(0.2, 0, 0.2, 1.0),
    ropeAttachPoint: { x: 0, y: 0.1, z: 0.2 },
    harnessAttachPoint: { x: 0, y: 0.1, z: 0.15 },
    animationGait: 'fish',
  },
};

export function getAnimalDefinition(species: AnimalSpecies): AnimalDefinition {
  return ANIMAL_DEFINITIONS[species];
}

export function getAnimalRiderCapacity(species: AnimalSpecies): number {
  const def = ANIMAL_DEFINITIONS[species];
  if (!def || !def.capabilities.rideable || !def.capabilities.canCarryPlayer) {
    return 0;
  }
  return Math.max(0, Math.floor(def.riderCapacity));
}

export function getAnimalDriverSeatIndex(species: AnimalSpecies): number {
  const def = ANIMAL_DEFINITIONS[species];
  return typeof def?.driverSeat === 'number' ? def.driverSeat : 0;
}

export function getAnimalPassengerSeatIndices(species: AnimalSpecies): number[] {
  const def = ANIMAL_DEFINITIONS[species];
  if (!def) return [];
  if (Array.isArray(def.passengerSeats)) return def.passengerSeats;
  const cap = getAnimalRiderCapacity(species);
  const out: number[] = [];
  for (let i = 1; i < cap; i++) out.push(i);
  return out;
}

export interface ResolvedAnimalSeatLayout {
  seatIndex: number;
  role: 'driver' | 'passenger';
  offset: AnimalPoint3;
  seatRotation: AnimalPoint3;
  playerBodyOffset: AnimalPlayerBodyOffset;
  straddleAngle: number;
  riderHipPitch: number;
  riderKneePitch: number;
  riderSpineLean: number;
  firstPersonEyeLift: number;
  cameraDistanceFactor: number;
}

const SPECIES_LATERAL_HIP_SPREAD: Partial<Record<AnimalSpecies, number>> = {
  elephant: 0.42,
  water_buffalo: 0.22,
  musk_ox: 0.23,
  moose: 0.22,
  giraffe: 0.21,
  ox: 0.22,
  camel: 0.2,
  bull: 0.22,
  dromedary: 0.2,
  elk: 0.17,
  horse: 0.16,
  zebra: 0.16,
  mule: 0.15,
  donkey: 0.14,
  reindeer: 0.13,
  pony: 0.14,
  ibex: 0.09,
  goat: 0.09,
  cow: 0.18,
};

function defaultLateralHipSpread(species: AnimalSpecies, straddleAngle: number): number {
  return (
    SPECIES_LATERAL_HIP_SPREAD[species] ??
    Math.max(0.08, Number((straddleAngle * 0.42).toFixed(3)))
  );
}

export function getAnimalSeatLayout(
  species: AnimalSpecies,
  seatIndex: number,
): ResolvedAnimalSeatLayout {
  const def = ANIMAL_DEFINITIONS[species];
  const m = def.mountOffset;
  const driverPt = m.driverSeatOffset ?? m.saddlePoint;
  const driverRotation = m.seatRotation ?? { x: 0, y: 0, z: 0 };
  const driverBodyOffset: AnimalPlayerBodyOffset = m.playerBodyOffset ?? {
    x: 0,
    y: 0,
    z: 0,
    lateralHipSpread: defaultLateralHipSpread(species, m.straddleAngle),
  };
  const driverKneePitch = m.riderKneePitch ?? 0.78;

  if (seatIndex <= 0) {
    return {
      seatIndex: 0,
      role: 'driver',
      offset: driverPt,
      seatRotation: driverRotation,
      playerBodyOffset: driverBodyOffset,
      straddleAngle: m.straddleAngle,
      riderHipPitch: m.riderHipPitch,
      riderKneePitch: driverKneePitch,
      riderSpineLean: m.riderSpineLean,
      firstPersonEyeLift: m.firstPersonEyeLift,
      cameraDistanceFactor: m.cameraDistanceFactor,
    };
  }
  const explicit = m.passengerSeatOffsets?.find((s) => s.seatIndex === seatIndex) ??
    m.passengerSeatOffsets?.[seatIndex - 1];
  if (explicit) {
    const paxStraddle = explicit.straddleAngle ?? m.straddleAngle;
    return {
      seatIndex,
      role: 'passenger',
      offset: explicit.offset,
      seatRotation: explicit.seatRotation ?? driverRotation,
      playerBodyOffset: explicit.playerBodyOffset ?? {
        x: 0,
        y: 0,
        z: 0,
        lateralHipSpread: defaultLateralHipSpread(species, paxStraddle),
      },
      straddleAngle: paxStraddle,
      riderHipPitch: explicit.riderHipPitch ?? m.riderHipPitch,
      riderKneePitch: explicit.riderKneePitch ?? driverKneePitch,
      riderSpineLean: explicit.riderSpineLean ?? Math.max(0.02, m.riderSpineLean * 0.5),
      firstPersonEyeLift: explicit.firstPersonEyeLift ?? m.firstPersonEyeLift,
      cameraDistanceFactor: explicit.cameraDistanceFactor ?? m.cameraDistanceFactor + 0.06,
    };
  }
  // Fallback data-driven spacing behind driver seat for any multi-seat species
  const stepBack = 0.42 * seatIndex;
  return {
    seatIndex,
    role: 'passenger',
    offset: { x: driverPt.x, y: driverPt.y - 0.02, z: driverPt.z - stepBack },
    seatRotation: driverRotation,
    playerBodyOffset: driverBodyOffset,
    straddleAngle: m.straddleAngle,
    riderHipPitch: m.riderHipPitch,
    riderKneePitch: driverKneePitch,
    riderSpineLean: Math.max(0.02, m.riderSpineLean * 0.5),
    firstPersonEyeLift: m.firstPersonEyeLift,
    cameraDistanceFactor: m.cameraDistanceFactor + 0.06,
  };
}

const GAIT_BASE_PROFILES: Record<AnimalAnimationGait, AnimalGaitProfile> = {
  quadruped: {
    walkDutyFactor: 0.65,
    runDutyFactor: 0.36,
    bobAmplitude: 0.042,
    swayAmplitude: 0.032,
    headCounterNod: 0.075,
    spineFlexAmplitude: 0.065,
    turnBankFactor: 0.16,
    uphillFactor: 0.78,
    downhillFactor: 1.05,
    stanceLift: 0.14,
  },
  camel_pace: {
    walkDutyFactor: 0.68,
    runDutyFactor: 0.42,
    bobAmplitude: 0.052,
    swayAmplitude: 0.058,
    headCounterNod: 0.11,
    spineFlexAmplitude: 0.045,
    turnBankFactor: 0.11,
    uphillFactor: 0.76,
    downhillFactor: 0.94,
    stanceLift: 0.15,
  },
  hopper: {
    walkDutyFactor: 0.48,
    runDutyFactor: 0.28,
    bobAmplitude: 0.11,
    swayAmplitude: 0.018,
    headCounterNod: 0.05,
    spineFlexAmplitude: 0.14,
    turnBankFactor: 0.2,
    uphillFactor: 0.85,
    downhillFactor: 1.08,
    stanceLift: 0.18,
  },
  heavy_quadruped: {
    walkDutyFactor: 0.74,
    runDutyFactor: 0.48,
    bobAmplitude: 0.03,
    swayAmplitude: 0.046,
    headCounterNod: 0.045,
    spineFlexAmplitude: 0.025,
    turnBankFactor: 0.06,
    uphillFactor: 0.68,
    downhillFactor: 0.86,
    stanceLift: 0.11,
  },
  avian: {
    walkDutyFactor: 0.6,
    runDutyFactor: 0.22,
    bobAmplitude: 0.038,
    swayAmplitude: 0.028,
    headCounterNod: 0.06,
    spineFlexAmplitude: 0.04,
    turnBankFactor: 0.34,
    uphillFactor: 0.96,
    downhillFactor: 1.08,
    stanceLift: 0.09,
  },
  waterfowl: {
    walkDutyFactor: 0.68,
    runDutyFactor: 0.38,
    bobAmplitude: 0.026,
    swayAmplitude: 0.072,
    headCounterNod: 0.065,
    spineFlexAmplitude: 0.03,
    turnBankFactor: 0.14,
    uphillFactor: 0.8,
    downhillFactor: 1.0,
    stanceLift: 0.08,
  },
  poultry: {
    walkDutyFactor: 0.62,
    runDutyFactor: 0.34,
    bobAmplitude: 0.034,
    swayAmplitude: 0.052,
    headCounterNod: 0.14,
    spineFlexAmplitude: 0.03,
    turnBankFactor: 0.16,
    uphillFactor: 0.84,
    downhillFactor: 1.04,
    stanceLift: 0.1,
  },
  reptile: {
    walkDutyFactor: 0.72,
    runDutyFactor: 0.46,
    bobAmplitude: 0.015,
    swayAmplitude: 0.085,
    headCounterNod: 0.025,
    spineFlexAmplitude: 0.09,
    turnBankFactor: 0.08,
    uphillFactor: 0.74,
    downhillFactor: 0.96,
    stanceLift: 0.07,
  },
  frog: {
    walkDutyFactor: 0.45,
    runDutyFactor: 0.25,
    bobAmplitude: 0.09,
    swayAmplitude: 0.02,
    headCounterNod: 0.04,
    spineFlexAmplitude: 0.11,
    turnBankFactor: 0.12,
    uphillFactor: 0.85,
    downhillFactor: 1.05,
    stanceLift: 0.12,
  },
  turtle: {
    walkDutyFactor: 0.78,
    runDutyFactor: 0.62,
    bobAmplitude: 0.01,
    swayAmplitude: 0.042,
    headCounterNod: 0.02,
    spineFlexAmplitude: 0.01,
    turnBankFactor: 0.03,
    uphillFactor: 0.65,
    downhillFactor: 0.9,
    stanceLift: 0.05,
  },
  snake: {
    walkDutyFactor: 0.85,
    runDutyFactor: 0.75,
    bobAmplitude: 0.008,
    swayAmplitude: 0.12,
    headCounterNod: 0.015,
    spineFlexAmplitude: 0.16,
    turnBankFactor: 0.05,
    uphillFactor: 0.82,
    downhillFactor: 1.02,
    stanceLift: 0.02,
  },
  scorpion: {
    walkDutyFactor: 0.72,
    runDutyFactor: 0.48,
    bobAmplitude: 0.012,
    swayAmplitude: 0.035,
    headCounterNod: 0.02,
    spineFlexAmplitude: 0.04,
    turnBankFactor: 0.06,
    uphillFactor: 0.86,
    downhillFactor: 1.0,
    stanceLift: 0.06,
  },
  fish: {
    walkDutyFactor: 0.8,
    runDutyFactor: 0.65,
    bobAmplitude: 0.012,
    swayAmplitude: 0.11,
    headCounterNod: 0.015,
    spineFlexAmplitude: 0.15,
    turnBankFactor: 0.24,
    uphillFactor: 1.0,
    downhillFactor: 1.0,
    stanceLift: 0.02,
  },
};

const SPECIES_LOCOMOTION_OVERRIDES: Partial<Record<AnimalSpecies, Partial<AnimalLocomotionProfile>>> = {
  horse: {
    fastWalkSpeed: 5.0,
    strideLength: 2.35,
    turnRadius: 2.2,
    jumpPreparationTime: 0.14,
    jumpDuration: 0.74,
    jumpRecoveryTime: 0.18,
    jumpCooldown: 1.15,
    fearResponse: 'cautious',
    mountingSide: 'left',
    idleVariation: 0.85,
  },
  pony: {
    fastWalkSpeed: 4.3,
    strideLength: 1.75,
    turnRadius: 1.7,
    jumpPreparationTime: 0.13,
    jumpDuration: 0.66,
    jumpRecoveryTime: 0.16,
    jumpCooldown: 1.1,
    fearResponse: 'cautious',
    mountingSide: 'left',
  },
  donkey: {
    fastWalkSpeed: 3.6,
    strideLength: 1.55,
    turnRadius: 1.5,
    jumpPreparationTime: 0.15,
    jumpDuration: 0.6,
    jumpRecoveryTime: 0.18,
    jumpCooldown: 1.35,
    fearResponse: 'bold',
    mountingSide: 'left',
  },
  mule: {
    fastWalkSpeed: 4.0,
    strideLength: 1.85,
    turnRadius: 1.75,
    jumpPreparationTime: 0.14,
    jumpDuration: 0.65,
    jumpRecoveryTime: 0.17,
    jumpCooldown: 1.2,
    fearResponse: 'bold',
    mountingSide: 'left',
  },
  zebra: {
    fastWalkSpeed: 5.1,
    strideLength: 2.25,
    turnRadius: 2.1,
    jumpPreparationTime: 0.12,
    jumpDuration: 0.72,
    jumpRecoveryTime: 0.16,
    jumpCooldown: 1.05,
    fearResponse: 'flighty',
    mountingSide: 'either',
  },
  camel: {
    fastWalkSpeed: 4.3,
    strideLength: 2.4,
    turnRadius: 2.5,
    jumpDuration: 0.62,
    jumpCooldown: 1.6,
    fearResponse: 'cautious',
    mountingSide: 'left',
    eatDuration: 5.5,
    drinkDuration: 6.5,
  },
  dromedary: {
    fastWalkSpeed: 4.5,
    strideLength: 2.45,
    turnRadius: 2.4,
    jumpDuration: 0.64,
    jumpCooldown: 1.55,
    fearResponse: 'cautious',
    mountingSide: 'left',
    eatDuration: 5.5,
    drinkDuration: 6.5,
  },
  ox: {
    fastWalkSpeed: 3.1,
    strideLength: 1.95,
    turnRadius: 2.8,
    jumpDuration: 0.52,
    jumpCooldown: 2.1,
    fearResponse: 'bold',
    mountingSide: 'either',
    eatDuration: 7.0,
  },
  bull: {
    fastWalkSpeed: 3.6,
    strideLength: 2.0,
    turnRadius: 2.6,
    jumpDuration: 0.56,
    jumpCooldown: 1.9,
    fearResponse: 'territorial',
    mountingSide: 'either',
  },
  musk_ox: {
    fastWalkSpeed: 3.2,
    strideLength: 1.85,
    turnRadius: 2.7,
    fearResponse: 'territorial',
  },
  water_buffalo: {
    fastWalkSpeed: 3.3,
    strideLength: 2.05,
    turnRadius: 2.75,
    fearResponse: 'territorial',
    drinkDuration: 6.0,
  },
  cow: {
    fastWalkSpeed: 2.8,
    strideLength: 1.8,
    turnRadius: 2.4,
    fearResponse: 'cautious',
    eatDuration: 7.5,
  },
  deer: {
    fastWalkSpeed: 4.6,
    strideLength: 1.95,
    turnRadius: 1.4,
    jumpPreparationTime: 0.09,
    jumpDuration: 0.84,
    jumpRecoveryTime: 0.14,
    jumpCooldown: 0.85,
    fearResponse: 'flighty',
  },
  reindeer: {
    fastWalkSpeed: 4.4,
    strideLength: 2.0,
    turnRadius: 1.75,
    jumpPreparationTime: 0.11,
    jumpDuration: 0.78,
    jumpRecoveryTime: 0.16,
    jumpCooldown: 1.05,
    fearResponse: 'cautious',
    mountingSide: 'left',
  },
  elk: {
    fastWalkSpeed: 4.5,
    strideLength: 2.25,
    turnRadius: 2.0,
    jumpDuration: 0.78,
    jumpCooldown: 1.1,
    fearResponse: 'cautious',
  },
  moose: {
    fastWalkSpeed: 4.3,
    strideLength: 2.55,
    turnRadius: 2.65,
    jumpDuration: 0.72,
    jumpCooldown: 1.4,
    fearResponse: 'territorial',
    drinkDuration: 6.0,
  },
  gazelle: {
    fastWalkSpeed: 5.4,
    strideLength: 1.85,
    turnRadius: 1.15,
    jumpPreparationTime: 0.08,
    jumpDuration: 0.86,
    jumpRecoveryTime: 0.12,
    jumpCooldown: 0.75,
    fearResponse: 'flighty',
  },
  antelope: {
    fastWalkSpeed: 5.1,
    strideLength: 1.95,
    turnRadius: 1.35,
    jumpPreparationTime: 0.09,
    jumpDuration: 0.82,
    jumpRecoveryTime: 0.14,
    jumpCooldown: 0.85,
    fearResponse: 'flighty',
  },
  ibex: {
    fastWalkSpeed: 3.8,
    strideLength: 1.45,
    turnRadius: 1.1,
    jumpPreparationTime: 0.1,
    jumpDuration: 0.76,
    jumpCooldown: 0.9,
    fearResponse: 'cautious',
  },
  goat: {
    fastWalkSpeed: 3.3,
    strideLength: 1.25,
    turnRadius: 1.0,
    jumpDuration: 0.68,
    jumpCooldown: 1.0,
    fearResponse: 'cautious',
  },
  sheep: {
    fastWalkSpeed: 2.9,
    strideLength: 1.15,
    turnRadius: 1.2,
    fearResponse: 'flighty',
    eatDuration: 6.5,
  },
  pig: {
    fastWalkSpeed: 3.1,
    strideLength: 1.05,
    turnRadius: 1.25,
    fearResponse: 'cautious',
    eatDuration: 5.8,
  },
  boar: {
    fastWalkSpeed: 3.8,
    strideLength: 1.3,
    turnRadius: 1.35,
    fearResponse: 'territorial',
  },
  wolf: {
    fastWalkSpeed: 4.8,
    strideLength: 1.65,
    turnRadius: 1.25,
    jumpDuration: 0.64,
    jumpCooldown: 1.0,
    fearResponse: 'territorial',
  },
  dog: {
    fastWalkSpeed: 5.2,
    strideLength: 1.48,
    turnRadius: 0.95,
    jumpDuration: 0.58,
    jumpCooldown: 0.85,
    fearResponse: 'bold',
  },
  fox: {
    fastWalkSpeed: 4.3,
    strideLength: 1.25,
    turnRadius: 0.9,
    jumpDuration: 0.62,
    jumpCooldown: 0.95,
    fearResponse: 'flighty',
  },
  bear: {
    fastWalkSpeed: 3.8,
    strideLength: 1.95,
    turnRadius: 2.05,
    fearResponse: 'territorial',
  },
  polar_bear: {
    fastWalkSpeed: 4.0,
    strideLength: 2.1,
    turnRadius: 2.15,
    fearResponse: 'territorial',
  },
  elephant: {
    fastWalkSpeed: 3.5,
    strideLength: 2.95,
    turnRadius: 4.2,
    deceleration: 5.5,
    fearResponse: 'bold',
    mountingSide: 'left',
    eatDuration: 7.5,
    drinkDuration: 7.0,
  },
  rhinoceros: {
    fastWalkSpeed: 3.8,
    strideLength: 2.35,
    turnRadius: 3.2,
    deceleration: 7.0,
    fearResponse: 'territorial',
  },
  hippopotamus: {
    fastWalkSpeed: 3.3,
    strideLength: 2.2,
    turnRadius: 3.0,
    fearResponse: 'territorial',
    drinkDuration: 6.5,
  },
  giraffe: {
    fastWalkSpeed: 4.6,
    strideLength: 3.2,
    turnRadius: 3.1,
    fearResponse: 'cautious',
    eatDuration: 6.8,
    drinkDuration: 6.5,
  },
  rabbit: {
    fastWalkSpeed: 3.2,
    strideLength: 0.72,
    turnRadius: 0.55,
    jumpDuration: 0.46,
    jumpCooldown: 0.55,
    fearResponse: 'flighty',
  },
  hare: {
    fastWalkSpeed: 4.0,
    strideLength: 0.95,
    turnRadius: 0.7,
    jumpDuration: 0.52,
    jumpCooldown: 0.55,
    fearResponse: 'flighty',
  },
  kangaroo: {
    fastWalkSpeed: 4.6,
    strideLength: 1.9,
    turnRadius: 1.35,
    jumpDuration: 0.72,
    jumpCooldown: 0.65,
    fearResponse: 'cautious',
  },
  squirrel: {
    fastWalkSpeed: 3.0,
    strideLength: 0.55,
    turnRadius: 0.45,
    jumpDuration: 0.44,
    jumpCooldown: 0.5,
    fearResponse: 'flighty',
  },
  frog: {
    fastWalkSpeed: 2.0,
    strideLength: 0.48,
    turnRadius: 0.4,
    jumpDuration: 0.45,
    jumpCooldown: 0.7,
    fearResponse: 'flighty',
  },
  crocodile: {
    fastWalkSpeed: 2.7,
    strideLength: 1.45,
    turnRadius: 2.2,
    fearResponse: 'territorial',
  },
  turtle: {
    fastWalkSpeed: 1.1,
    strideLength: 0.55,
    turnRadius: 1.1,
    fearResponse: 'cautious',
  },
  duck: {
    fastWalkSpeed: 2.2,
    strideLength: 0.58,
    turnRadius: 0.7,
    fearResponse: 'flighty',
  },
  goose: {
    fastWalkSpeed: 2.6,
    strideLength: 0.78,
    turnRadius: 0.95,
    fearResponse: 'territorial',
  },
  swan: {
    fastWalkSpeed: 2.5,
    strideLength: 0.85,
    turnRadius: 1.15,
    fearResponse: 'cautious',
  },
  chicken: {
    fastWalkSpeed: 2.2,
    strideLength: 0.55,
    turnRadius: 0.55,
    fearResponse: 'flighty',
  },
  bird: {
    fastWalkSpeed: 4.2,
    strideLength: 0.65,
    turnRadius: 0.7,
    fearResponse: 'flighty',
  },
  eagle: {
    fastWalkSpeed: 5.5,
    strideLength: 1.15,
    turnRadius: 1.4,
    fearResponse: 'bold',
  },
  snake: {
    fastWalkSpeed: 2.6,
    strideLength: 0.9,
    turnRadius: 0.65,
    fearResponse: 'cautious',
  },
  lizard: {
    fastWalkSpeed: 3.2,
    strideLength: 0.75,
    turnRadius: 0.55,
    fearResponse: 'flighty',
  },
  scorpion: {
    fastWalkSpeed: 2.4,
    strideLength: 0.55,
    turnRadius: 0.5,
    fearResponse: 'territorial',
  },
  fish: {
    fastWalkSpeed: 2.8,
    strideLength: 0.65,
    turnRadius: 0.6,
    fearResponse: 'flighty',
  },
};

export function getAnimalLocomotionProfile(species: AnimalSpecies): AnimalLocomotionProfile {
  const def = ANIMAL_DEFINITIONS[species];
  const baseGait = GAIT_BASE_PROFILES[def.animationGait] ?? GAIT_BASE_PROFILES.quadruped;
  const ov = SPECIES_LOCOMOTION_OVERRIDES[species];
  const defaultFear: AnimalFearResponse =
    def.temperament === 'predator'
      ? 'territorial'
      : def.temperament === 'neutral'
        ? 'bold'
        : 'cautious';
  const defaultMountSide: AnimalMountingSide = def.capabilities.rideable ? 'left' : 'either';

  const walk = Math.max(0.4, def.walkSpeed);
  const run = Math.max(walk + 0.5, def.runSpeed);
  const derivedFastWalk = ov?.fastWalkSpeed ?? walk + (run - walk) * 0.42;
  const derivedStride =
    ov?.strideLength ??
    Math.max(
      0.45,
      Math.min(3.4, def.mountOffset.saddlePoint.y * 1.65 + (def.defaultSize - 1) * 0.4),
    );
  const derivedTurnRadius =
    ov?.turnRadius ?? Math.max(0.45, Math.min(4.5, run / Math.max(1.2, def.turnSpeed)));

  return {
    fastWalkSpeed: derivedFastWalk,
    deceleration: ov?.deceleration ?? Math.max(6.5, def.acceleration * 1.18),
    turnRadius: derivedTurnRadius,
    strideLength: derivedStride,
    bodyHeight: ov?.bodyHeight ?? Math.max(0.2, def.mountOffset.saddlePoint.y),
    jumpDuration:
      ov?.jumpDuration ?? (def.canJump ? Math.max(0.42, 0.45 + def.jumpStrength * 0.03) : 0.45),
    jumpCooldown: ov?.jumpCooldown ?? (def.canJump ? 1.15 : 2.0),
    jumpPreparationTime: ov?.jumpPreparationTime ?? 0.11,
    jumpRecoveryTime: ov?.jumpRecoveryTime ?? 0.16,
    eatDuration: ov?.eatDuration ?? 5.5,
    drinkDuration: ov?.drinkDuration ?? 4.8,
    idleVariation: ov?.idleVariation ?? 0.75,
    fearResponse: ov?.fearResponse ?? defaultFear,
    mountingSide: ov?.mountingSide ?? defaultMountSide,
    gaitProfile: ov?.gaitProfile ? { ...baseGait, ...ov.gaitProfile } : { ...baseGait },
  };
}

const NON_GRAZING_SPECIES = new Set<AnimalSpecies>([
  'wolf',
  'dog',
  'polar_bear',
  'eagle',
  'crocodile',
  'scorpion',
  'snake',
  'frog',
  'fish',
]);

const DEFENSIVE_OR_ATTACKING_SPECIES = new Set<AnimalSpecies>([
  'dog',
  'bull',
  'boar',
  'bear',
  'crocodile',
  'scorpion',
  'snake',
  'rhinoceros',
  'hippopotamus',
  'goose',
  'camel',
  'dromedary',
  'mule',
  'ox',
  'musk_ox',
  'water_buffalo',
  'elk',
  'moose',
  'ibex',
  'zebra',
  'elephant',
  'kangaroo',
]);

// Ensure every animal definition exposes normalized capabilities, driverSeat / passengerSeats, and locomotion metadata
for (const def of Object.values(ANIMAL_DEFINITIONS)) {
  if (def.capabilities.rideable && def.riderCapacity < 1) {
    def.riderCapacity = 1;
  }
  if (def.riderCapacity > 2) {
    def.riderCapacity = 2;
  }
  if (!def.capabilities.rideable) {
    def.riderCapacity = 0;
  }

  def.capabilities.canRide = Boolean(
    def.capabilities.rideable && def.capabilities.canCarryPlayer && def.riderCapacity >= 1,
  );
  def.capabilities.canCarryPassenger = Boolean(
    def.capabilities.rideable && def.capabilities.canCarryPlayer && def.riderCapacity >= 2,
  );
  def.capabilities.canPullCart = Boolean(
    def.capabilities.cartPulling && def.cartCompatibility.length > 0,
  );
  def.capabilities.canBeLed = Boolean(def.capabilities.leashable);
  def.capabilities.canFollow = Boolean(
    def.capabilities.leashable || def.defaultDomestic || def.tameable,
  );
  def.capabilities.canJump = Boolean(
    def.canJump && def.jumpStrength > 0 && !def.capabilities.flying,
  );
  def.capabilities.canEat = true;
  def.capabilities.canDrink = def.species !== 'fish';
  def.capabilities.canGraze = !NON_GRAZING_SPECIES.has(def.species);
  def.capabilities.canBeFed = def.species !== 'fish' && def.preferredFood.length > 0;
  def.capabilities.canFlee = def.temperament !== 'predator' || def.capabilities.flying;
  def.capabilities.canSleep = def.species !== 'fish';
  def.capabilities.canInteract = def.species !== 'fish';
  def.capabilities.canAttack =
    def.temperament === 'predator' || DEFENSIVE_OR_ATTACKING_SPECIES.has(def.species);

  if (def.driverSeat === undefined) def.driverSeat = 0;
  if (def.passengerSeats === undefined) {
    const out: number[] = [];
    for (let i = 1; i < Math.max(0, Math.floor(def.riderCapacity)); i++) {
      out.push(i);
    }
    def.passengerSeats = out;
  }
  if (!def.locomotion) {
    def.locomotion = getAnimalLocomotionProfile(def.species);
  }
}

export function hasAnimalCapability(
  species: AnimalSpecies,
  capability: AnimalCapability,
  ageStage: AnimalAgeStage = 'adult',
): boolean {
  const def = ANIMAL_DEFINITIONS[species];
  if (!def) return false;
  if (ageStage === 'young') {
    if (
      capability === 'rideable' ||
      capability === 'canRide' ||
      capability === 'canCarryPassenger' ||
      capability === 'cartPulling' ||
      capability === 'canPullCart' ||
      capability === 'packAnimal' ||
      capability === 'canCarryPlayer' ||
      capability === 'canCarryCargo'
    ) {
      return false;
    }
  }
  return Boolean(def.capabilities[capability]);
}

export function getAnimalCapabilities(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
): Record<AnimalCapability, boolean> {
  const def = ANIMAL_DEFINITIONS[species];
  if (!def) return { ...NONE_CAPS };
  const result = { ...def.capabilities };
  if (ageStage === 'young') {
    result.rideable = false;
    result.canRide = false;
    result.canCarryPassenger = false;
    result.cartPulling = false;
    result.canPullCart = false;
    result.packAnimal = false;
    result.canCarryPlayer = false;
    result.canCarryCargo = false;
  }
  return result;
}

export function canAnimalBeRidden(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
  ownershipState?: string,
): boolean {
  if (
    !hasAnimalCapability(species, 'rideable', ageStage) ||
    !hasAnimalCapability(species, 'canCarryPlayer', ageStage) ||
    !hasAnimalCapability(species, 'canRide', ageStage)
  ) {
    return false;
  }
  if (ownershipState === 'wild') return false;
  return true;
}

export function canAnimalCarryPassenger(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
): boolean {
  return hasAnimalCapability(species, 'canCarryPassenger', ageStage);
}

export function canAnimalBeFed(species: AnimalSpecies): boolean {
  return hasAnimalCapability(species, 'canBeFed', 'adult');
}

export function isFoodCompatibleForAnimal(
  species: AnimalSpecies,
  itemId: string,
): boolean {
  if (!canAnimalBeFed(species)) return false;
  if (!itemId) return false;
  const def = ANIMAL_DEFINITIONS[species];
  if (!def) return false;
  return def.preferredFood.includes(itemId) || itemId === 'animal-feed';
}

export function canAnimalPullCart(
  species: AnimalSpecies,
  cartSize?: CartSizeClass,
  ageStage: AnimalAgeStage = 'adult',
): boolean {
  if (!hasAnimalCapability(species, 'canPullCart', ageStage)) return false;
  const def = ANIMAL_DEFINITIONS[species];
  if (!def) return false;
  if (cartSize) return def.cartCompatibility.includes(cartSize);
  return def.cartCompatibility.length > 0;
}

export function canAnimalBeLed(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
): boolean {
  return hasAnimalCapability(species, 'canBeLed', ageStage);
}

export function canAnimalJoinCaravan(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
): boolean {
  if (species === 'dog') return false;
  return canAnimalBeLed(species, ageStage);
}

export function canAnimalBeCaravanLead(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
  ownershipState?: string,
  requireRideable = true,
): boolean {
  if (!canAnimalBeLed(species, ageStage)) return false;
  if (requireRideable) {
    return canAnimalBeRidden(species, ageStage, ownershipState);
  }
  return ownershipState !== 'wild';
}

export function canAnimalInteract(species: AnimalSpecies): boolean {
  return hasAnimalCapability(species, 'canInteract', 'adult');
}

export function validateAllAnimalDefinitions(): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const infoKeys = Object.keys(ANIMAL_SPECIES_INFO) as AnimalSpecies[];
  const defKeys = Object.keys(ANIMAL_DEFINITIONS) as AnimalSpecies[];

  if (infoKeys.length !== defKeys.length) {
    errors.push(`Species count mismatch: INFO=${infoKeys.length}, DEFINITIONS=${defKeys.length}`);
  }

  const isFinitePt = (p: AnimalPoint3 | undefined): boolean =>
    Boolean(p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));

  for (const sp of infoKeys) {
    const def = ANIMAL_DEFINITIONS[sp];
    if (!def) {
      errors.push(`Missing definition for species "${sp}"`);
      continue;
    }
    if (def.species !== sp) {
      errors.push(`Species key mismatch for "${sp}": def.species="${def.species}"`);
    }
    if (def.riderCapacity < 0 || def.riderCapacity > 2) {
      errors.push(`"${sp}" invalid riderCapacity=${def.riderCapacity} (must be 0..2)`);
    }
    if (def.capabilities.rideable) {
      if (!def.capabilities.canCarryPlayer || !def.capabilities.canRide || def.riderCapacity < 1) {
        errors.push(`"${sp}" marked rideable but canCarryPlayer/canRide/riderCapacity incomplete`);
      }
      if (!isFinitePt(def.mountOffset?.saddlePoint)) {
        errors.push(`"${sp}" rideable but invalid saddlePoint`);
      }
    } else if (def.riderCapacity !== 0) {
      errors.push(`"${sp}" not rideable but riderCapacity=${def.riderCapacity}`);
    }
    if (def.capabilities.cartPulling && def.cartCompatibility.length === 0) {
      errors.push(`"${sp}" marked cartPulling with empty cartCompatibility`);
    }
    if (def.capabilities.canBeFed && def.preferredFood.length === 0) {
      errors.push(`"${sp}" marked canBeFed with empty preferredFood`);
    }
    if (def.walkSpeed <= 0 || def.runSpeed < def.walkSpeed || def.sprintSpeed < def.runSpeed) {
      errors.push(`"${sp}" invalid speed curve walk=${def.walkSpeed}, run=${def.runSpeed}, sprint=${def.sprintSpeed}`);
    }
    if (def.maxSlope < 0 || !Number.isFinite(def.maxSlope)) {
      errors.push(`"${sp}" invalid maxSlope=${def.maxSlope}`);
    }
    if (def.maxStamina <= 0 || !Number.isFinite(def.maxStamina)) {
      errors.push(`"${sp}" invalid maxStamina=${def.maxStamina}`);
    }
    if (def.canJump && def.jumpStrength <= 0) {
      errors.push(`"${sp}" canJump=true but jumpStrength=${def.jumpStrength}`);
    }
    if (!isFinitePt(def.ropeAttachPoint) || !isFinitePt(def.harnessAttachPoint)) {
      errors.push(`"${sp}" invalid ropeAttachPoint/harnessAttachPoint`);
    }
    const colProf = getAnimalCollisionProfile(sp, 1);
    if (
      !(colProf.bodyRadius > 0) ||
      !(colProf.halfLength >= colProf.bodyRadius * 0.5) ||
      !(colProf.bodyHeight > 0.2) ||
      !(colProf.harnessClearanceZ > 0.1)
    ) {
      errors.push(`"${sp}" invalid collisionProfile`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function getAnimalDisplayName(
  species: AnimalSpecies,
  ageStage: AnimalAgeStage = 'adult',
  lang: 'en' | 'ar' = 'en',
): string {
  const def = ANIMAL_DEFINITIONS[species];
  if (ageStage === 'young' && def) {
    return lang === 'ar' ? def.youngNameAr : def.youngName;
  }
  const info = ANIMAL_SPECIES_INFO[species];
  if (!info) return species;
  return lang === 'ar' ? info.nameAr : info.name;
}

export function getAnimalVariantCount(species: AnimalSpecies): number {
  return ANIMAL_DEFINITIONS[species]?.variants.length ?? 3;
}

export function getAnimalVariantLabel(
  species: AnimalSpecies,
  variant: number,
  lang: 'en' | 'ar' = 'en',
): string {
  const def = ANIMAL_DEFINITIONS[species];
  if (!def || def.variants.length === 0) return '';
  const idx = ((Math.floor(variant) % def.variants.length) + def.variants.length) % def.variants.length;
  const spec = def.variants[idx];
  return lang === 'ar' ? spec.nameAr : spec.name;
}

export function getAllAnimalSpeciesList(): AnimalSpecies[] {
  return Object.keys(ANIMAL_DEFINITIONS) as AnimalSpecies[];
}

/**
 * Calibrated local model height (in meters at scale=1.0) representing the top
 * of each species' head / antlers / horns / ossicones so floating nameplates
 * sit cleanly above the animal without clipping geometry.
 */
export const ANIMAL_NAMEPLATE_HEIGHT_OFFSETS: Partial<Record<AnimalSpecies, number>> = {
  giraffe: 4.15,
  elephant: 2.52,
  camel: 2.15,
  dromedary: 2.12,
  moose: 2.22,
  elk: 1.98,
  horse: 2.04,
  zebra: 1.92,
  mule: 1.88,
  donkey: 1.74,
  pony: 1.66,
  reindeer: 1.9,
  deer: 1.72,
  ox: 1.54,
  bull: 1.52,
  water_buffalo: 1.52,
  cow: 1.48,
  musk_ox: 1.42,
  ibex: 1.5,
  goat: 1.24,
  sheep: 1.02,
  pig: 0.84,
  goose: 0.82,
  chicken: 0.68,
  antelope: 1.72,
  gazelle: 1.52,
  rhinoceros: 1.56,
  hippopotamus: 1.38,
  kangaroo: 1.55,
  hare: 0.62,
  swan: 0.92,
  wolf: 1.08,
  dog: 0.88,
  bear: 1.42,
  polar_bear: 1.48,
  fox: 0.78,
  boar: 0.9,
  rabbit: 0.5,
  squirrel: 0.45,
  bird: 0.42,
  eagle: 0.65,
  duck: 0.58,
  frog: 0.34,
  turtle: 0.44,
  crocodile: 0.56,
  scorpion: 0.36,
  snake: 0.34,
  lizard: 0.34,
  fish: 0.34,
};

/**
 * Computes world Y offset above animal root `(position.y + altitude)` for a floating nameplate.
 * Accounts for animal scale (including young animals) and rider clearance when mounted.
 */
export function getAnimalNameAnchorOffsetY(
  species: AnimalSpecies,
  scale = 1,
  isMounted = false,
): number {
  const safeScale = Number.isFinite(scale) && scale > 0.1 ? scale : 1;
  const def = ANIMAL_DEFINITIONS[species];
  const calibratedTop =
    ANIMAL_NAMEPLATE_HEIGHT_OFFSETS[species] ??
    Math.max(
      (def?.ropeAttachPoint?.y ?? 0.6) + 0.25,
      (def?.mountOffset?.saddlePoint?.y ?? 0.6) + 0.35,
      0.6,
    );
  const headClearanceY = calibratedTop * safeScale + 0.34;
  if (!isMounted) {
    return headClearanceY;
  }
  const saddleY = (def?.mountOffset?.saddlePoint?.y ?? 1.0) * safeScale;
  return Math.max(headClearanceY, saddleY + 1.68);
}

/**
 * Calibrated unscaled physical collision footprint profiles for every species.
 * Values represent true 3D torso width/length capsule approximations so elongated
 * quadrupeds stop accurately at nose & rump against walls, rocks, buildings, and carts.
 */
const SPECIES_COLLISION_PROFILES: Partial<Record<AnimalSpecies, AnimalCollisionProfile>> = {
  horse: {
    bodyRadius: 0.42,
    halfLength: 0.86,
    frontOffset: 0.56,
    rearOffset: -0.52,
    bodyHeight: 1.68,
    harnessClearanceZ: 0.94,
  },
  pony: {
    bodyRadius: 0.36,
    halfLength: 0.72,
    frontOffset: 0.44,
    rearOffset: -0.42,
    bodyHeight: 1.38,
    harnessClearanceZ: 0.80,
  },
  donkey: {
    bodyRadius: 0.36,
    halfLength: 0.75,
    frontOffset: 0.46,
    rearOffset: -0.44,
    bodyHeight: 1.40,
    harnessClearanceZ: 0.82,
  },
  mule: {
    bodyRadius: 0.38,
    halfLength: 0.80,
    frontOffset: 0.50,
    rearOffset: -0.46,
    bodyHeight: 1.54,
    harnessClearanceZ: 0.88,
  },
  zebra: {
    bodyRadius: 0.40,
    halfLength: 0.82,
    frontOffset: 0.52,
    rearOffset: -0.48,
    bodyHeight: 1.58,
    harnessClearanceZ: 0.88,
  },
  ox: {
    bodyRadius: 0.48,
    halfLength: 0.92,
    frontOffset: 0.56,
    rearOffset: -0.54,
    bodyHeight: 1.56,
    harnessClearanceZ: 0.98,
  },
  musk_ox: {
    bodyRadius: 0.48,
    halfLength: 0.88,
    frontOffset: 0.52,
    rearOffset: -0.50,
    bodyHeight: 1.46,
    harnessClearanceZ: 0.94,
  },
  bull: {
    bodyRadius: 0.46,
    halfLength: 0.90,
    frontOffset: 0.56,
    rearOffset: -0.52,
    bodyHeight: 1.54,
    harnessClearanceZ: 0.96,
  },
  water_buffalo: {
    bodyRadius: 0.50,
    halfLength: 0.94,
    frontOffset: 0.56,
    rearOffset: -0.54,
    bodyHeight: 1.54,
    harnessClearanceZ: 0.98,
  },
  cow: {
    bodyRadius: 0.44,
    halfLength: 0.86,
    frontOffset: 0.50,
    rearOffset: -0.48,
    bodyHeight: 1.48,
    harnessClearanceZ: 0.90,
  },
  camel: {
    bodyRadius: 0.46,
    halfLength: 0.94,
    frontOffset: 0.56,
    rearOffset: -0.54,
    bodyHeight: 2.05,
    harnessClearanceZ: 0.98,
  },
  dromedary: {
    bodyRadius: 0.45,
    halfLength: 0.92,
    frontOffset: 0.56,
    rearOffset: -0.52,
    bodyHeight: 2.02,
    harnessClearanceZ: 0.96,
  },
  elephant: {
    bodyRadius: 0.86,
    halfLength: 1.42,
    frontOffset: 0.78,
    rearOffset: -0.72,
    bodyHeight: 2.45,
    harnessClearanceZ: 1.48,
  },
  rhinoceros: {
    bodyRadius: 0.68,
    halfLength: 1.18,
    frontOffset: 0.68,
    rearOffset: -0.62,
    bodyHeight: 1.56,
    harnessClearanceZ: 1.22,
  },
  hippopotamus: {
    bodyRadius: 0.68,
    halfLength: 1.16,
    frontOffset: 0.62,
    rearOffset: -0.60,
    bodyHeight: 1.38,
    harnessClearanceZ: 1.20,
  },
  giraffe: {
    bodyRadius: 0.50,
    halfLength: 0.96,
    frontOffset: 0.52,
    rearOffset: -0.52,
    bodyHeight: 3.1,
    harnessClearanceZ: 0.98,
  },
  moose: {
    bodyRadius: 0.48,
    halfLength: 0.94,
    frontOffset: 0.56,
    rearOffset: -0.52,
    bodyHeight: 1.95,
    harnessClearanceZ: 0.98,
  },
  elk: {
    bodyRadius: 0.42,
    halfLength: 0.84,
    frontOffset: 0.48,
    rearOffset: -0.46,
    bodyHeight: 1.78,
    harnessClearanceZ: 0.88,
  },
  reindeer: {
    bodyRadius: 0.38,
    halfLength: 0.74,
    frontOffset: 0.42,
    rearOffset: -0.40,
    bodyHeight: 1.56,
    harnessClearanceZ: 0.78,
  },
  deer: {
    bodyRadius: 0.34,
    halfLength: 0.68,
    frontOffset: 0.38,
    rearOffset: -0.36,
    bodyHeight: 1.44,
    harnessClearanceZ: 0.70,
  },
  antelope: {
    bodyRadius: 0.34,
    halfLength: 0.66,
    frontOffset: 0.38,
    rearOffset: -0.34,
    bodyHeight: 1.44,
    harnessClearanceZ: 0.68,
  },
  gazelle: {
    bodyRadius: 0.30,
    halfLength: 0.58,
    frontOffset: 0.32,
    rearOffset: -0.30,
    bodyHeight: 1.28,
    harnessClearanceZ: 0.60,
  },
  ibex: {
    bodyRadius: 0.32,
    halfLength: 0.58,
    frontOffset: 0.30,
    rearOffset: -0.28,
    bodyHeight: 1.22,
    harnessClearanceZ: 0.58,
  },
  bear: {
    bodyRadius: 0.52,
    halfLength: 0.88,
    frontOffset: 0.42,
    rearOffset: -0.40,
    bodyHeight: 1.42,
    harnessClearanceZ: 0.88,
  },
  polar_bear: {
    bodyRadius: 0.54,
    halfLength: 0.92,
    frontOffset: 0.44,
    rearOffset: -0.42,
    bodyHeight: 1.48,
    harnessClearanceZ: 0.92,
  },
  wolf: {
    bodyRadius: 0.32,
    halfLength: 0.62,
    frontOffset: 0.34,
    rearOffset: -0.32,
    bodyHeight: 0.98,
    harnessClearanceZ: 0.64,
  },
  dog: {
    bodyRadius: 0.26,
    halfLength: 0.48,
    frontOffset: 0.24,
    rearOffset: -0.24,
    bodyHeight: 0.86,
    harnessClearanceZ: 0.50,
  },
  crocodile: {
    bodyRadius: 0.38,
    halfLength: 1.05,
    frontOffset: 0.64,
    rearOffset: -0.62,
    bodyHeight: 0.56,
    harnessClearanceZ: 1.05,
  },
  boar: {
    bodyRadius: 0.34,
    halfLength: 0.60,
    frontOffset: 0.30,
    rearOffset: -0.28,
    bodyHeight: 0.86,
    harnessClearanceZ: 0.60,
  },
  pig: {
    bodyRadius: 0.30,
    halfLength: 0.52,
    frontOffset: 0.24,
    rearOffset: -0.24,
    bodyHeight: 0.80,
    harnessClearanceZ: 0.52,
  },
  goat: {
    bodyRadius: 0.28,
    halfLength: 0.50,
    frontOffset: 0.24,
    rearOffset: -0.24,
    bodyHeight: 1.05,
    harnessClearanceZ: 0.50,
  },
  sheep: {
    bodyRadius: 0.30,
    halfLength: 0.50,
    frontOffset: 0.22,
    rearOffset: -0.22,
    bodyHeight: 0.96,
    harnessClearanceZ: 0.50,
  },
  kangaroo: {
    bodyRadius: 0.32,
    halfLength: 0.52,
    frontOffset: 0.22,
    rearOffset: -0.24,
    bodyHeight: 1.45,
    harnessClearanceZ: 0.54,
  },
  fox: {
    bodyRadius: 0.24,
    halfLength: 0.44,
    frontOffset: 0.22,
    rearOffset: -0.22,
    bodyHeight: 0.74,
    harnessClearanceZ: 0.45,
  },
};

export function getAnimalCollisionProfile(
  species: AnimalSpecies,
  scale = 1,
  out?: AnimalCollisionProfile,
): AnimalCollisionProfile {
  const safeScale = Number.isFinite(scale) && scale > 0.1 ? scale : 1;
  const def = ANIMAL_DEFINITIONS[species];
  const explicit = def?.collisionProfile ?? SPECIES_COLLISION_PROFILES[species];
  const target = out ?? {
    bodyRadius: 0.3,
    halfLength: 0.4,
    frontOffset: 0.15,
    rearOffset: -0.15,
    bodyHeight: 0.9,
    harnessClearanceZ: 0.45,
  };

  if (explicit) {
    target.bodyRadius = explicit.bodyRadius * safeScale;
    target.halfLength = explicit.halfLength * safeScale;
    target.frontOffset = explicit.frontOffset * safeScale;
    target.rearOffset = explicit.rearOffset * safeScale;
    target.bodyHeight = explicit.bodyHeight * safeScale;
    target.harnessClearanceZ = explicit.harnessClearanceZ * safeScale;
    return target;
  }

  // Fallback derived cleanly from calibrated dimensions for compact/avian/aquatic critters
  const baseHeight = Math.max(0.34, ANIMAL_NAMEPLATE_HEIGHT_OFFSETS[species] ?? 0.68);
  const harnessZ = Math.max(0.28, Math.abs(def?.harnessAttachPoint?.z ?? 0.35));
  const baseRadius = Math.max(0.18, Math.min(0.45, baseHeight * 0.34));
  const halfLen = Math.max(baseRadius * 1.15, harnessZ + 0.12);
  const offset = halfLen > baseRadius * 1.35 ? halfLen * 0.45 : 0;

  target.bodyRadius = baseRadius * safeScale;
  target.halfLength = halfLen * safeScale;
  target.frontOffset = offset * safeScale;
  target.rearOffset = -offset * safeScale;
  target.bodyHeight = baseHeight * safeScale;
  target.harnessClearanceZ = Math.max(halfLen, baseRadius + 0.1) * safeScale;
  return target;
}

