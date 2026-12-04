import type * as THREE from 'three';
import type { WorldCollider } from '../types';

export type AnimalSpecies =
  | 'deer'
  | 'reindeer'
  | 'rabbit'
  | 'wolf'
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
  | 'scorpion'
  | 'snake'
  | 'lizard'
  | 'fish'
  | 'cow'
  | 'sheep'
  | 'chicken';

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
  | 'dead';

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
  scorpion: { name: 'Scorpion', nameAr: 'عقرب صحراوي', habitat: 'terrestrial', temperament: 'predator' },
  snake: { name: 'Desert Viper', nameAr: 'أفعى الصحراء', habitat: 'terrestrial', temperament: 'neutral' },
  lizard: { name: 'Desert Lizard', nameAr: 'سحلية الصحراء', habitat: 'terrestrial', temperament: 'passive' },
  fish: { name: 'River Fish', nameAr: 'سمك', habitat: 'aquatic', temperament: 'passive' },
  cow: { name: 'Cow', nameAr: 'بقرة', habitat: 'terrestrial', temperament: 'passive' },
  sheep: { name: 'Sheep', nameAr: 'خروف', habitat: 'terrestrial', temperament: 'passive' },
  chicken: { name: 'Chicken', nameAr: 'دجاجة', habitat: 'terrestrial', temperament: 'passive' },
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
  frog: [
    { itemId: 'meat', quantity: 1 },
  ],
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
  scorpion: [
    { itemId: 'hide', quantity: 1 },
  ],
  snake: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'hide', quantity: 1 },
  ],
  lizard: [
    { itemId: 'meat', quantity: 1 },
    { itemId: 'hide', quantity: 1 },
  ],
  fish: [
    { itemId: 'meat', quantity: 1 },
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
}

export interface RemoteWildlifePlayerTarget {
  playerId: string;
  position: THREE.Vector3;
  isAlive: boolean;
}

export interface WildlifeTickContext {
  dt: number;
  elapsed: number;
  worldHours: number;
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
}
