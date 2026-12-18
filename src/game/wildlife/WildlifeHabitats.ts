import {
  WATER_LEVEL,
  getBiomeAt,
  getBiomeWeightsAt,
  getCoastlineZAt,
  getLakeDistanceFactor,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import { isWater } from '../world/WorldPlacementValidator';
import type { AnimalSpecies } from './wildlifeTypes';

export type EcologicalZone =
  | 'SnowAlpine'
  | 'Mountains'
  | 'Forest'
  | 'Plains'
  | 'Savanna'
  | 'Desert'
  | 'Beach'
  | 'WetlandShore'
  | 'Freshwater';

export interface SpeciesSpawnRule {
  species: AnimalSpecies;
  weight: number;
  minGroup: number;
  maxGroup: number;
  minPlayerClearance: number;
  preferWater?: 'aquatic' | 'shore' | 'land' | 'air';
  scaleMin: number;
  scaleMax: number;
}

/**
 * Matches WorldManager terrain vertex coloring snow mask:
 * snow appears on high non-desert alpine mountain peaks (`wy > 42`).
 */
export function getSnowCoverageAt(x: number, z: number, knownH?: number): number {
  const h = knownH ?? groundHeightAt(x, z);
  if (h <= 42) return 0;
  const w = getBiomeWeightsAt(x, z);
  if (w.desert > 0.28) return 0;
  const slope = groundSlopeAt(x, z, h);
  const t = Math.max(0, Math.min(1, (h - 42) / 20));
  const smooth = t * t * (3 - 2 * t);
  return Math.max(0, Math.min(0.92, smooth * (1 - slope * 0.7)));
}

export function isSnowHabitatAt(x: number, z: number, knownH?: number): boolean {
  const h = knownH ?? groundHeightAt(x, z);
  if (h <= 43) return false;
  const w = getBiomeWeightsAt(x, z);
  return w.desert < 0.22 && getSnowCoverageAt(x, z, h) >= 0.2;
}

export function getWaterDepthAt(x: number, z: number, knownH?: number): number {
  const h = knownH ?? groundHeightAt(x, z);
  if (!isWater(x, z, h) && h >= WATER_LEVEL) return 0;
  return Math.max(0, WATER_LEVEL - h);
}

/**
 * Warm lowland water corridors (main southern valley, Emerald Basin, Beach estuaries, Sunstone Oasis).
 * Excludes high cold northern mountains and snowy regions.
 */
export function isWarmWetlandAt(x: number, z: number, knownH?: number): boolean {
  const h = knownH ?? groundHeightAt(x, z);
  if (isSnowHabitatAt(x, z, h) || h > 22) return false;
  const w = getBiomeWeightsAt(x, z);
  if (w.mountains > 0.55) return false;
  return z > -360 || w.desert > 0.25 || w.beach > 0.25;
}

export function isNearShorelineAt(x: number, z: number, knownH?: number): boolean {
  const h = knownH ?? groundHeightAt(x, z);
  if (h >= WATER_LEVEL - 0.85 && h <= WATER_LEVEL + 2.3) {
    const lakeDist = getLakeDistanceFactor(x, z);
    const coastZ = getCoastlineZAt(x);
    if (lakeDist < 1.25 || z > coastZ - 35 || isWater(x, z, h)) return true;
    // Also detect riverbank band via rapid water dropoff within 6m
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const sx = x + Math.cos(ang) * 6;
      const sz = z + Math.sin(ang) * 6;
      const sh = groundHeightAt(sx, sz);
      if (isWater(sx, sz, sh)) return true;
    }
  }
  return false;
}

export function classifyEcologicalZoneAt(x: number, z: number, knownH?: number): EcologicalZone {
  const h = knownH ?? groundHeightAt(x, z);
  if (getWaterDepthAt(x, z, h) >= 0.65) {
    return 'Freshwater';
  }
  if (isSnowHabitatAt(x, z, h)) {
    return 'SnowAlpine';
  }
  if (isNearShorelineAt(x, z, h)) {
    return 'WetlandShore';
  }
  const biome = getBiomeAt(x, z);
  if (biome === 'Beach') return 'Beach';
  if (biome === 'Desert') return 'Desert';
  if (biome === 'Mountains') return 'Mountains';
  if (biome === 'Forest') return 'Forest';
  const w = getBiomeWeightsAt(x, z);
  if (w.desert > 0.04 || (z > -200 && w.mountains < 0.24 && x > 60)) {
    return 'Savanna';
  }
  return 'Plains';
}

export function isSuitableEcologicalSpot(
  species: AnimalSpecies,
  x: number,
  z: number,
  knownH?: number,
): boolean {
  const h = knownH ?? groundHeightAt(x, z);
  const biome = getBiomeAt(x, z);
  switch (species) {
    case 'polar_bear':
    case 'musk_ox':
      return isSnowHabitatAt(x, z, h);
    case 'reindeer':
      return isSnowHabitatAt(x, z, h) || (biome === 'Mountains' && h >= 34);
    case 'ibex':
      return biome === 'Mountains' && h >= 22;
    case 'camel':
    case 'dromedary':
    case 'scorpion':
      return biome === 'Desert';
    case 'snake':
    case 'lizard':
      return biome === 'Desert' || biome === 'Beach' || (biome === 'Plains' && h < 24);
    case 'crocodile':
    case 'hippopotamus':
    case 'water_buffalo':
      return isWarmWetlandAt(x, z, h);
    case 'zebra':
    case 'giraffe':
    case 'elephant':
    case 'rhinoceros':
    case 'antelope':
    case 'gazelle':
    case 'kangaroo':
      return !isSnowHabitatAt(x, z, h) && biome !== 'Mountains';
    default:
      return true;
  }
}

/**
 * Selects an ecologically consistent visual/anatomical variant index based on species and climate/habitat.
 * Horse supports 6 distinct coat colors/patterns (0..5); other species use 0..2.
 */
export function resolveHabitatVariant(
  species: AnimalSpecies,
  x: number,
  z: number,
  roll: number,
): number {
  const h = groundHeightAt(x, z);
  const snow = isSnowHabitatAt(x, z, h);
  const biome = getBiomeAt(x, z);

  switch (species) {
    case 'horse':
      return Math.floor(roll * 6) % 6;

    case 'hare':
      if (snow) return 1; // Snowshoe / Arctic Hare
      if (biome === 'Desert' || biome === 'Beach') return 2; // Desert Jackrabbit
      return 0; // Brown Meadow Hare

    case 'fox':
      if (snow) return 1; // Arctic Fox (white, compact rounded ears)
      if (biome === 'Desert') return 2; // Fennec Fox (sandy buff, oversized desert ears)
      return 0; // Red Fox (Forest / Plains / Mountains)

    case 'rabbit':
      if (snow) return 2; // Arctic Snow Hare (winter white)
      if (biome === 'Desert' || biome === 'Beach') return 1; // Desert / Dune Hare (warm sandy brown)
      return roll < 0.55 ? 0 : 1; // Woodland cottontail vs meadow brown

    case 'wolf':
      if (snow) return 2; // White Arctic Timber Wolf
      if (biome === 'Forest') return roll < 0.5 ? 1 : 0; // Black / Dark Forest vs Gray Timber
      return roll < 0.7 ? 0 : 1;

    case 'dog':
      if (biome === 'Forest') return roll < 0.5 ? 1 : 0; // Timber Hound or Shepherd Tawny
      return roll < 0.45 ? 0 : roll < 0.75 ? 2 : 1; // Shepherd Tawny, Golden Hound, or Timber Hound

    case 'bird':
      if (biome === 'Beach' || isNearShorelineAt(x, z, h)) return 2; // Coastal / Lake Gull
      if (biome === 'Forest') return roll < 0.55 ? 1 : 0; // Woodland Robin / Bluebird
      return roll < 0.5 ? 0 : 1;

    case 'duck':
      if (biome === 'Desert') return 1; // Oasis Mottled Hen Duck
      return roll < 0.45 ? 0 : roll < 0.8 ? 1 : 2; // Mallard Drake / Hen / White Lake Duck

    case 'goose':
      if (snow) return 1; // Snow Goose
      return roll < 0.65 ? 0 : 2; // Greylag / Canada-marked

    case 'swan':
      return roll < 0.75 ? 0 : roll < 0.9 ? 2 : 1; // Mute White / Whooper / Black Swan

    case 'goat':
      if (snow) return 0; // Snow-White Mountain Goat
      if (biome === 'Mountains') return roll < 0.45 ? 1 : roll < 0.75 ? 2 : 0; // Tawny Ibex / Pied / White
      return roll < 0.5 ? 2 : 0;

    case 'crocodile':
      if (biome === 'Desert') return 2; // Oasis Bronze Crocodile
      return roll < 0.55 ? 0 : 1; // Emerald Marsh vs Nile Olive

    case 'fish':
      if (biome === 'Desert') return 1; // Sunstone Oasis Golden Carp/Koi
      if (biome === 'Beach' || z > getCoastlineZAt(x) - 45) return 2; // Coastal Striped Bass
      return 0; // Silver River/Mountain Trout

    case 'eagle':
      if (biome === 'Beach' || isNearShorelineAt(x, z, h)) return 1; // Bald Sea/Fish Eagle
      return roll < 0.55 ? 0 : 2; // Golden Eagle / Crag Hawk

    case 'deer':
      return roll < 0.4 ? 0 : roll < 0.75 ? 1 : 2; // Antlered Stag (even) vs Doe / Spotted Fawn

    case 'reindeer':
      if (snow) return roll < 0.55 ? 1 : 0; // Pale Frost Reindeer / Tundra Caribou
      return roll < 0.5 ? 0 : 2;

    case 'bear':
      if (biome === 'Forest') return roll < 0.5 ? 0 : roll < 0.82 ? 1 : 2;
      return roll < 0.65 ? 0 : 2; // Grizzly Brown / Cinnamon in Mountains

    default:
      return Math.floor(roll * 3) % 3;
  }
}

export const ECOLOGICAL_SPAWN_TABLES: Record<EcologicalZone, SpeciesSpawnRule[]> = {
  Forest: [
    { species: 'deer', weight: 16, minGroup: 1, maxGroup: 2, minPlayerClearance: 20, scaleMin: 0.94, scaleMax: 1.14 },
    { species: 'elk', weight: 11, minGroup: 1, maxGroup: 2, minPlayerClearance: 22, scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'moose', weight: 6, minGroup: 1, maxGroup: 1, minPlayerClearance: 26, scaleMin: 0.96, scaleMax: 1.12 },
    { species: 'rabbit', weight: 14, minGroup: 1, maxGroup: 3, minPlayerClearance: 14, scaleMin: 0.88, scaleMax: 1.12 },
    { species: 'hare', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 14, scaleMin: 0.9, scaleMax: 1.1 },
    { species: 'fox', weight: 10, minGroup: 1, maxGroup: 1, minPlayerClearance: 20, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'boar', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 24, scaleMin: 0.92, scaleMax: 1.12 },
    { species: 'pig', weight: 6, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.1 },
    { species: 'squirrel', weight: 12, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, scaleMin: 0.9, scaleMax: 1.12 },
    { species: 'wolf', weight: 9, minGroup: 1, maxGroup: 2, minPlayerClearance: 34, scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'dog', weight: 7, minGroup: 1, maxGroup: 2, minPlayerClearance: 16, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'bear', weight: 5, minGroup: 1, maxGroup: 1, minPlayerClearance: 38, scaleMin: 0.95, scaleMax: 1.14 },
    { species: 'bird', weight: 12, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'air', scaleMin: 0.9, scaleMax: 1.15 },
  ],
  Plains: [
    { species: 'horse', weight: 16, minGroup: 2, maxGroup: 4, minPlayerClearance: 20, scaleMin: 0.95, scaleMax: 1.1 },
    { species: 'pony', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.06 },
    { species: 'donkey', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.94, scaleMax: 1.08 },
    { species: 'mule', weight: 5, minGroup: 1, maxGroup: 1, minPlayerClearance: 18, scaleMin: 0.95, scaleMax: 1.08 },
    { species: 'ox', weight: 6, minGroup: 1, maxGroup: 2, minPlayerClearance: 20, scaleMin: 0.95, scaleMax: 1.1 },
    { species: 'bull', weight: 5, minGroup: 1, maxGroup: 1, minPlayerClearance: 24, scaleMin: 0.96, scaleMax: 1.12 },
    { species: 'deer', weight: 12, minGroup: 1, maxGroup: 3, minPlayerClearance: 22, scaleMin: 0.92, scaleMax: 1.12 },
    { species: 'rabbit', weight: 12, minGroup: 1, maxGroup: 3, minPlayerClearance: 14, scaleMin: 0.88, scaleMax: 1.12 },
    { species: 'hare', weight: 7, minGroup: 1, maxGroup: 2, minPlayerClearance: 14, scaleMin: 0.9, scaleMax: 1.08 },
    { species: 'fox', weight: 7, minGroup: 1, maxGroup: 1, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'cow', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.95, scaleMax: 1.1 },
    { species: 'sheep', weight: 9, minGroup: 2, maxGroup: 3, minPlayerClearance: 18, scaleMin: 0.94, scaleMax: 1.08 },
    { species: 'pig', weight: 6, minGroup: 1, maxGroup: 2, minPlayerClearance: 16, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'chicken', weight: 7, minGroup: 2, maxGroup: 3, minPlayerClearance: 16, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'dog', weight: 9, minGroup: 1, maxGroup: 2, minPlayerClearance: 16, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'bird', weight: 11, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'air', scaleMin: 0.9, scaleMax: 1.15 },
  ],
  Savanna: [
    { species: 'zebra', weight: 18, minGroup: 2, maxGroup: 4, minPlayerClearance: 22, scaleMin: 0.95, scaleMax: 1.1 },
    { species: 'antelope', weight: 15, minGroup: 2, maxGroup: 3, minPlayerClearance: 20, scaleMin: 0.94, scaleMax: 1.1 },
    { species: 'gazelle', weight: 14, minGroup: 2, maxGroup: 3, minPlayerClearance: 18, scaleMin: 0.9, scaleMax: 1.08 },
    { species: 'giraffe', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 24, scaleMin: 0.96, scaleMax: 1.12 },
    { species: 'elephant', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 28, scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'rhinoceros', weight: 7, minGroup: 1, maxGroup: 1, minPlayerClearance: 28, scaleMin: 0.95, scaleMax: 1.1 },
    { species: 'kangaroo', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.1 },
    { species: 'horse', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 20, scaleMin: 0.95, scaleMax: 1.08 },
    { species: 'bird', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'air', scaleMin: 0.92, scaleMax: 1.12 },
  ],
  Mountains: [
    { species: 'goat', weight: 20, minGroup: 1, maxGroup: 3, minPlayerClearance: 20, scaleMin: 0.92, scaleMax: 1.14 },
    { species: 'ibex', weight: 16, minGroup: 1, maxGroup: 3, minPlayerClearance: 20, scaleMin: 0.94, scaleMax: 1.12 },
    { species: 'elk', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 22, scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'donkey', weight: 6, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.94, scaleMax: 1.08 },
    { species: 'wolf', weight: 14, minGroup: 1, maxGroup: 2, minPlayerClearance: 32, scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'bear', weight: 8, minGroup: 1, maxGroup: 1, minPlayerClearance: 36, scaleMin: 0.96, scaleMax: 1.16 },
    { species: 'eagle', weight: 16, minGroup: 1, maxGroup: 2, minPlayerClearance: 16, preferWater: 'air', scaleMin: 0.95, scaleMax: 1.18 },
    { species: 'deer', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 22, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'fox', weight: 8, minGroup: 1, maxGroup: 1, minPlayerClearance: 20, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'hare', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 15, scaleMin: 0.9, scaleMax: 1.1 },
  ],
  SnowAlpine: [
    { species: 'reindeer', weight: 22, minGroup: 1, maxGroup: 3, minPlayerClearance: 20, scaleMin: 0.96, scaleMax: 1.16 },
    { species: 'musk_ox', weight: 14, minGroup: 1, maxGroup: 3, minPlayerClearance: 24, scaleMin: 0.96, scaleMax: 1.12 },
    { species: 'moose', weight: 8, minGroup: 1, maxGroup: 1, minPlayerClearance: 26, scaleMin: 0.96, scaleMax: 1.12 },
    { species: 'polar_bear', weight: 12, minGroup: 1, maxGroup: 1, minPlayerClearance: 32, scaleMin: 0.98, scaleMax: 1.18 },
    { species: 'fox', weight: 14, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'wolf', weight: 13, minGroup: 1, maxGroup: 2, minPlayerClearance: 28, scaleMin: 0.96, scaleMax: 1.14 },
    { species: 'hare', weight: 12, minGroup: 1, maxGroup: 2, minPlayerClearance: 14, scaleMin: 0.9, scaleMax: 1.1 },
    { species: 'goat', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 20, scaleMin: 0.94, scaleMax: 1.12 },
    { species: 'eagle', weight: 9, minGroup: 1, maxGroup: 1, minPlayerClearance: 16, preferWater: 'air', scaleMin: 0.96, scaleMax: 1.15 },
  ],
  Desert: [
    { species: 'dromedary', weight: 20, minGroup: 1, maxGroup: 3, minPlayerClearance: 20, scaleMin: 0.96, scaleMax: 1.12 },
    { species: 'camel', weight: 16, minGroup: 1, maxGroup: 3, minPlayerClearance: 20, scaleMin: 0.96, scaleMax: 1.14 },
    { species: 'gazelle', weight: 10, minGroup: 1, maxGroup: 3, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.08 },
    { species: 'donkey', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.94, scaleMax: 1.08 },
    { species: 'scorpion', weight: 16, minGroup: 1, maxGroup: 2, minPlayerClearance: 16, scaleMin: 0.9, scaleMax: 1.2 },
    { species: 'snake', weight: 14, minGroup: 1, maxGroup: 2, minPlayerClearance: 18, scaleMin: 0.92, scaleMax: 1.16 },
    { species: 'lizard', weight: 16, minGroup: 1, maxGroup: 2, minPlayerClearance: 14, scaleMin: 0.9, scaleMax: 1.18 },
    { species: 'fox', weight: 10, minGroup: 1, maxGroup: 1, minPlayerClearance: 18, scaleMin: 0.85, scaleMax: 1.0 },
    { species: 'hare', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 15, scaleMin: 0.88, scaleMax: 1.06 },
    { species: 'eagle', weight: 8, minGroup: 1, maxGroup: 1, minPlayerClearance: 18, preferWater: 'air', scaleMin: 0.92, scaleMax: 1.12 },
  ],
  Beach: [
    { species: 'turtle', weight: 22, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.15 },
    { species: 'bird', weight: 24, minGroup: 1, maxGroup: 3, minPlayerClearance: 10, preferWater: 'air', scaleMin: 0.95, scaleMax: 1.15 },
    { species: 'goose', weight: 12, minGroup: 1, maxGroup: 3, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.12 },
    { species: 'lizard', weight: 14, minGroup: 1, maxGroup: 2, minPlayerClearance: 14, scaleMin: 0.9, scaleMax: 1.12 },
    { species: 'duck', weight: 14, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.1 },
    { species: 'crocodile', weight: 5, minGroup: 1, maxGroup: 1, minPlayerClearance: 24, preferWater: 'shore', scaleMin: 0.96, scaleMax: 1.15 },
  ],
  WetlandShore: [
    { species: 'duck', weight: 20, minGroup: 2, maxGroup: 3, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.12 },
    { species: 'goose', weight: 14, minGroup: 2, maxGroup: 3, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.94, scaleMax: 1.1 },
    { species: 'swan', weight: 11, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'water_buffalo', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 22, preferWater: 'shore', scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'hippopotamus', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 24, preferWater: 'shore', scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'frog', weight: 18, minGroup: 2, maxGroup: 3, minPlayerClearance: 10, preferWater: 'shore', scaleMin: 0.9, scaleMax: 1.2 },
    { species: 'turtle', weight: 16, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.15 },
    { species: 'crocodile', weight: 10, minGroup: 1, maxGroup: 1, minPlayerClearance: 24, preferWater: 'shore', scaleMin: 0.94, scaleMax: 1.14 },
    { species: 'bird', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'air', scaleMin: 0.92, scaleMax: 1.1 },
  ],
  Freshwater: [
    { species: 'fish', weight: 55, minGroup: 2, maxGroup: 4, minPlayerClearance: 8, preferWater: 'aquatic', scaleMin: 0.85, scaleMax: 1.25 },
    { species: 'duck', weight: 16, minGroup: 1, maxGroup: 2, minPlayerClearance: 10, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.1 },
    { species: 'swan', weight: 12, minGroup: 1, maxGroup: 2, minPlayerClearance: 10, preferWater: 'shore', scaleMin: 0.95, scaleMax: 1.12 },
    { species: 'goose', weight: 10, minGroup: 1, maxGroup: 2, minPlayerClearance: 10, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.1 },
    { species: 'turtle', weight: 8, minGroup: 1, maxGroup: 2, minPlayerClearance: 12, preferWater: 'shore', scaleMin: 0.92, scaleMax: 1.15 },
    { species: 'crocodile', weight: 5, minGroup: 1, maxGroup: 1, minPlayerClearance: 24, preferWater: 'shore', scaleMin: 0.95, scaleMax: 1.12 },
  ],
};
