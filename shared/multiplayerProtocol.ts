import { migrateAvatarConfig, type AvatarConfig } from './profileTypes';
import { isValidCharacterId } from './characters';
import { sanitizePersistedAnimalName } from './animalNaming';

export type MultiplayerWorldType = 'normal' | 'adventure' | 'survival' | 'creative';
export type MultiplayerDifficultyLevel = 'easy' | 'normal' | 'hard';
export type WorldType = MultiplayerWorldType;
export type DifficultyLevel = MultiplayerDifficultyLevel;

export const MULTIPLAYER_PROTOCOL_VERSION = 1 as const;
export const WS_CLOSE_VERSION_MISMATCH = 4009 as const;
export const MAX_WS_MESSAGE_BYTES = 4096;
export const MAX_PLAYERS_PER_ROOM = 32;
export const ALLOWED_MAX_PLAYER_COUNTS = [2, 4, 8, 16, 32] as const;
export const MIN_PLAYERS_PER_ROOM = 2;
export const MAX_ROOM_NAME_LENGTH = 36;
export const MAX_PLAYER_NAME_LENGTH = 24;
export const MAX_GAME_EVENT_NAME_LENGTH = 48;
export const MAX_CHAT_MESSAGE_LENGTH = 240;
export const CHAT_RATE_COOLDOWN_MS = 900;
export const CHAT_HISTORY_LIMIT = 40;
export const PLAYER_REPORT_DETAILS_MAX_LENGTH = 200;
export const MAX_PLAYABLE_COORD = 3600;
export const HEARTBEAT_INTERVAL_MS = 15_000;
export const HEARTBEAT_TIMEOUT_MS = 45_000;
export const HOST_DISCONNECT_GRACE_MS = 12_000;
export const PLAYER_RECONNECT_GRACE_MS = 45_000;
export const MAX_RECONNECT_ATTEMPTS = 6;
export const ROOM_INACTIVE_TIMEOUT_MS = 72 * 60 * 60 * 1000;
export const MAX_WEATHER_DURATION_MS = 900_000;
export const MAX_PLAYER_COINS = 1_000_000;
export const MAX_PLAYER_LEVEL = 100;
export const MAX_AMMO_COUNT = 240;
export const MAX_ITEM_STACK_CAP = 200;
export const MAX_REPAIR_COST_COINS = 500;

export type RoomPrivacy = 'public' | 'friends' | 'private';
export type RoomStatus = 'waiting' | 'starting' | 'in-game' | 'closed';
export type ConnectionQuality = 'excellent' | 'good' | 'poor' | 'disconnected';
export type WorldSettingsPermission = 'HOST_ONLY' | 'ALL_PLAYERS';
export type WorldTimePreset = 'sunrise' | 'noon' | 'sunset' | 'midnight';
export type WorldWeatherState = 'clear' | 'cloudy' | 'overcast' | 'rain' | 'storm' | 'fog';

export const AVATAR_PALETTE = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#ef4444',
  '#84cc16',
] as const;

export function pickAvatarColor(seedText: string): string {
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function getConnectionQuality(
  pingMs: number | null | undefined,
  isConnected = true,
): ConnectionQuality {
  if (!isConnected) return 'disconnected';
  if (pingMs === null || pingMs === undefined || !Number.isFinite(pingMs) || pingMs < 0) {
    return 'good';
  }
  if (pingMs < 80) return 'excellent';
  if (pingMs < 180) return 'good';
  return 'poor';
}

export type SyncedEntityKind = 'npc' | 'animal' | 'enemy';

export interface ServerWeaponSpec {
  id: string;
  baseDamage: number;
  minDamage?: number;
  maxDamage?: number;
  range: number;
  cooldownMs: number;
  isRanged: boolean;
  critMult: number;
  critChance: number;
  headshotMult?: number;
  minSpeed?: number;
  maxSpeed?: number;
  gravity?: number;
}

export const SERVER_WEAPON_SPECS: Record<string, ServerWeaponSpec> = {
  unarmed: {
    id: 'unarmed',
    baseDamage: 9,
    range: 2.1,
    cooldownMs: 300,
    isRanged: false,
    critMult: 1.0,
    critChance: 0,
  },
  'ranger-sword': {
    id: 'ranger-sword',
    baseDamage: 26,
    range: 2.85,
    cooldownMs: 340,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.18,
  },
  'wooden-sword': {
    id: 'wooden-sword',
    baseDamage: 16,
    range: 2.6,
    cooldownMs: 320,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.12,
  },
  'iron-sword': {
    id: 'iron-sword',
    baseDamage: 34,
    range: 2.95,
    cooldownMs: 360,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.2,
  },
  'steel-sword': {
    id: 'steel-sword',
    baseDamage: 44,
    range: 3.05,
    cooldownMs: 320,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.26,
  },
  'woodland-axe': {
    id: 'woodland-axe',
    baseDamage: 42,
    range: 2.95,
    cooldownMs: 580,
    isRanged: false,
    critMult: 1.75,
    critChance: 0.15,
  },
  'battle-axe': {
    id: 'battle-axe',
    baseDamage: 52,
    range: 3.1,
    cooldownMs: 620,
    isRanged: false,
    critMult: 1.75,
    critChance: 0.18,
  },
  'hunter-knife': {
    id: 'hunter-knife',
    baseDamage: 22,
    range: 2.25,
    cooldownMs: 210,
    isRanged: false,
    critMult: 1.75,
    critChance: 0.34,
  },
  spear: {
    id: 'spear',
    baseDamage: 36,
    range: 3.85,
    cooldownMs: 440,
    isRanged: false,
    critMult: 1.6,
    critChance: 0.22,
  },
  'hunter-bow': {
    id: 'hunter-bow',
    baseDamage: 32,
    minDamage: 10,
    maxDamage: 50,
    range: 52,
    cooldownMs: 360,
    isRanged: true,
    critMult: 1.65,
    critChance: 0.24,
    headshotMult: 2.0,
    minSpeed: 15,
    maxSpeed: 45,
    gravity: 9.8,
  },
  crossbow: {
    id: 'crossbow',
    baseDamage: 46,
    minDamage: 16,
    maxDamage: 66,
    range: 58,
    cooldownMs: 560,
    isRanged: true,
    critMult: 1.65,
    critChance: 0.28,
    headshotMult: 2.0,
    minSpeed: 22,
    maxSpeed: 56,
    gravity: 6.2,
  },
  'stone-club': {
    id: 'stone-club',
    baseDamage: 22,
    range: 2.65,
    cooldownMs: 620,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.12,
  },
  'copper-sword': {
    id: 'copper-sword',
    baseDamage: 24,
    range: 2.8,
    cooldownMs: 410,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.17,
  },
  'bronze-spear': {
    id: 'bronze-spear',
    baseDamage: 30,
    range: 3.7,
    cooldownMs: 520,
    isRanged: false,
    critMult: 1.6,
    critChance: 0.2,
  },
  'silver-sword': {
    id: 'silver-sword',
    baseDamage: 40,
    range: 3.0,
    cooldownMs: 390,
    isRanged: false,
    critMult: 1.5,
    critChance: 0.24,
  },
};

export const SERVER_ENEMY_MAX_HP: Record<string, number> = {
  bandit_scout: 65,
  thorn_stalker: 50,
  stone_sentinel: 120,
  ancient_monster: 95,
  ancient_guardian: 420,
};

export const SERVER_ENEMY_ATTACK_MAX_DAMAGE: Record<string, number> = {
  bandit_scout: 18,
  thorn_stalker: 16,
  stone_sentinel: 32,
  ancient_monster: 30,
  ancient_guardian: 58,
  wolf: 15,
  bear: 28,
  default: 30,
};

export type QuestScope = 'personal' | 'cooperative';
export type LootDistributionMode = 'personal' | 'shared' | 'world_drop';
export type BossAttackState =
  | 'idle'
  | 'windup_strike'
  | 'windup_slam'
  | 'enraged_roar'
  | 'recover';

export interface LootItemDropSpec {
  itemId: string;
  count: number;
  label?: string;
  chance?: number;
}

export interface EnemyLootTableSpec {
  archetype: string;
  isBoss?: boolean;
  personal: {
    xp: number;
    coins: number;
    items?: LootItemDropSpec[];
  };
  shared?: {
    xpPool: number;
    coinsPool: number;
    items?: LootItemDropSpec[];
  };
  worldDrops?: LootItemDropSpec[];
}

export const ENEMY_LOOT_TABLES: Record<string, EnemyLootTableSpec> = {
  bandit_scout: {
    archetype: 'bandit_scout',
    personal: {
      xp: 28,
      coins: 14,
      items: [{ itemId: 'arrow', count: 3, chance: 0.7 }],
    },
    worldDrops: [
      { itemId: 'hearth-loaf', count: 1, label: 'Sunstone Hearth Loaf', chance: 0.45 },
    ],
  },
  thorn_stalker: {
    archetype: 'thorn_stalker',
    personal: {
      xp: 24,
      coins: 10,
      items: [{ itemId: 'meadow-herb', count: 1, chance: 0.65 }],
    },
    worldDrops: [
      { itemId: 'mushroom', count: 1, label: 'Forest Mushroom', chance: 0.5 },
    ],
  },
  stone_sentinel: {
    archetype: 'stone_sentinel',
    personal: {
      xp: 48,
      coins: 28,
      items: [{ itemId: 'iron-ore', count: 2, chance: 0.85 }],
    },
    shared: {
      xpPool: 24,
      coinsPool: 16,
      items: [{ itemId: 'coal', count: 2 }],
    },
    worldDrops: [
      { itemId: 'rare-mineral', count: 1, label: 'Sunstone Crystal', chance: 0.65 },
    ],
  },
  ancient_monster: {
    archetype: 'ancient_monster',
    personal: {
      xp: 42,
      coins: 22,
      items: [{ itemId: 'iron-ore', count: 1, chance: 0.75 }],
    },
    shared: {
      xpPool: 20,
      coinsPool: 14,
    },
    worldDrops: [
      { itemId: 'apothecary-tonic', count: 1, label: 'Apothecary Vitality Tonic', chance: 0.4 },
    ],
  },
  ancient_guardian: {
    archetype: 'ancient_guardian',
    isBoss: true,
    personal: {
      xp: 180,
      coins: 95,
      items: [{ itemId: 'apothecary-tonic', count: 1, chance: 1 }],
    },
    shared: {
      xpPool: 120,
      coinsPool: 80,
      items: [{ itemId: 'rare-mineral', count: 2 }],
    },
    worldDrops: [
      { itemId: 'gold-ore', count: 3, label: 'Gold Ore Cache', chance: 1 },
      { itemId: 'steel-sword', count: 1, label: 'Tempered Steel Blade', chance: 0.5 },
    ],
  },
};

export interface QuestServerRewardSpec {
  questId: string;
  scope: QuestScope;
  xp: number;
  coins: number;
  items?: Array<{ itemId: string; count: number }>;
  requiredCount?: number;
  targetEnemyType?: string;
}

export const QUEST_SERVER_REWARDS: Record<string, QuestServerRewardSpec> = {
  'quest-help-village': { questId: 'quest-help-village', scope: 'personal', xp: 100, coins: 50 },
  'quest-herbalist-tonic': {
    questId: 'quest-herbalist-tonic',
    scope: 'personal',
    xp: 75,
    coins: 30,
    items: [{ itemId: 'apothecary-tonic', count: 1 }],
  },
  'quest-bakery-delivery': {
    questId: 'quest-bakery-delivery',
    scope: 'personal',
    xp: 60,
    coins: 25,
    items: [{ itemId: 'hearth-loaf', count: 1 }],
  },
  'quest-valley-survey': {
    questId: 'quest-valley-survey',
    scope: 'personal',
    xp: 90,
    coins: 40,
    items: [{ itemId: 'chronicler-seal', count: 1 }],
  },
  'quest-ridge-scouting': { questId: 'quest-ridge-scouting', scope: 'personal', xp: 85, coins: 35 },
  'quest-desert-expedition': { questId: 'quest-desert-expedition', scope: 'personal', xp: 80, coins: 45 },
  'quest-build-shelter': {
    questId: 'quest-build-shelter',
    scope: 'personal',
    xp: 95,
    coins: 40,
    items: [{ itemId: 'hearth-loaf', count: 1 }],
  },
  'quest-first-night': { questId: 'quest-first-night', scope: 'personal', xp: 100, coins: 50 },
  'quest-the-village': { questId: 'quest-the-village', scope: 'personal', xp: 150, coins: 90 },
  'quest-the-blacksmith': {
    questId: 'quest-the-blacksmith',
    scope: 'personal',
    xp: 125,
    coins: 65,
    items: [{ itemId: 'coal', count: 4 }],
  },
  'quest-the-hunter': {
    questId: 'quest-the-hunter',
    scope: 'personal',
    xp: 130,
    coins: 70,
    items: [{ itemId: 'arrow', count: 10 }],
  },
  'quest-into-the-wild': { questId: 'quest-into-the-wild', scope: 'personal', xp: 160, coins: 95 },
  'quest-the-merchant': {
    questId: 'quest-the-merchant',
    scope: 'personal',
    xp: 110,
    coins: 75,
    items: [{ itemId: 'cooked-meat', count: 2 }],
  },
  'quest-coop-ancient-monster': {
    questId: 'quest-coop-ancient-monster',
    scope: 'cooperative',
    xp: 140,
    coins: 80,
    items: [{ itemId: 'apothecary-tonic', count: 1 }],
    requiredCount: 5,
    targetEnemyType: 'ancient_monster',
  },
  'quest-coop-ancient-guardian': {
    questId: 'quest-coop-ancient-guardian',
    scope: 'cooperative',
    xp: 240,
    coins: 150,
    items: [{ itemId: 'rare-mineral', count: 2 }],
    requiredCount: 1,
    targetEnemyType: 'ancient_guardian',
  },
  'quest-coop-sanctuary-watch': {
    questId: 'quest-coop-sanctuary-watch',
    scope: 'cooperative',
    xp: 115,
    coins: 65,
    items: [{ itemId: 'arrow', count: 12 }],
    requiredCount: 4,
    targetEnemyType: 'bandit_scout',
  },
};

export interface SideQuestServerRewardSpec {
  sideQuestId: string;
  xp: number;
  coins: number;
  items?: Array<{ itemId: string; count: number }>;
  repeatable: boolean;
  cooldownMs: number;
}

export const SIDE_QUEST_SERVER_REWARDS: Record<string, SideQuestServerRewardSpec> = {
  'sq-missing-merchant': {
    sideQuestId: 'sq-missing-merchant',
    xp: 140,
    coins: 85,
    items: [{ itemId: 'hearth-loaf', count: 2 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-merchant-secret': {
    sideQuestId: 'sq-merchant-secret',
    xp: 125,
    coins: 75,
    items: [{ itemId: 'apothecary-tonic', count: 1 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-hidden-warehouse': {
    sideQuestId: 'sq-hidden-warehouse',
    xp: 165,
    coins: 110,
    items: [{ itemId: 'steel-sword', count: 1 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-old-debt': {
    sideQuestId: 'sq-old-debt',
    xp: 200,
    coins: 150,
    items: [{ itemId: 'frontier-badge-cloak', count: 1 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-bakery-rush': {
    sideQuestId: 'sq-bakery-rush',
    xp: 95,
    coins: 55,
    items: [{ itemId: 'sun-apple', count: 3 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-herbalist-moonlight': {
    sideQuestId: 'sq-herbalist-moonlight',
    xp: 110,
    coins: 50,
    items: [{ itemId: 'nightshade-vial', count: 2 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-barn-timber-repair': {
    sideQuestId: 'sq-barn-timber-repair',
    xp: 70,
    coins: 40,
    items: [{ itemId: 'wheat', count: 4 }],
    repeatable: true,
    cooldownMs: 240_000,
  },
  'sq-iron-forge-order': {
    sideQuestId: 'sq-iron-forge-order',
    xp: 120,
    coins: 70,
    items: [{ itemId: 'iron-sword', count: 1 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-wolves-at-pasture': {
    sideQuestId: 'sq-wolves-at-pasture',
    xp: 95,
    coins: 60,
    items: [{ itemId: 'cooked-meat', count: 2 }],
    repeatable: true,
    cooldownMs: 180_000,
  },
  'sq-bandit-bounty': {
    sideQuestId: 'sq-bandit-bounty',
    xp: 135,
    coins: 95,
    items: [{ itemId: 'arrow', count: 14 }],
    repeatable: true,
    cooldownMs: 300_000,
  },
  'sq-starlight-beacon': {
    sideQuestId: 'sq-starlight-beacon',
    xp: 120,
    coins: 65,
    items: [{ itemId: 'trail-boots', count: 1 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-echoes-in-cavern': {
    sideQuestId: 'sq-echoes-in-cavern',
    xp: 185,
    coins: 120,
    items: [{ itemId: 'crossbow', count: 1 }],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-rescue-herbal-scout': {
    sideQuestId: 'sq-rescue-herbal-scout',
    xp: 115,
    coins: 60,
    items: [
      { itemId: 'apothecary-tonic', count: 2 },
      { itemId: 'meadow-herb', count: 3 },
    ],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-oakhollow-homestead': {
    sideQuestId: 'sq-oakhollow-homestead',
    xp: 125,
    coins: 75,
    items: [
      { itemId: 'planks', count: 8 },
      { itemId: 'wheat', count: 5 },
    ],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-frontier-workshop': {
    sideQuestId: 'sq-frontier-workshop',
    xp: 140,
    coins: 85,
    items: [
      { itemId: 'iron-ingot', count: 4 },
      { itemId: 'stone-brick', count: 6 },
    ],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-oakhollow-seeds': {
    sideQuestId: 'sq-oakhollow-seeds',
    xp: 95,
    coins: 50,
    items: [
      { itemId: 'watering-can', count: 1 },
      { itemId: 'corn-seeds', count: 3 },
    ],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-farm-livestock': {
    sideQuestId: 'sq-farm-livestock',
    xp: 115,
    coins: 65,
    items: [
      { itemId: 'animal-feed', count: 4 },
      { itemId: 'cheese', count: 2 },
    ],
    repeatable: false,
    cooldownMs: 0,
  },
  'sq-village-revival': {
    sideQuestId: 'sq-village-revival',
    xp: 145,
    coins: 95,
    items: [
      { itemId: 'tomato-seeds', count: 3 },
      { itemId: 'potato-seeds', count: 3 },
    ],
    repeatable: false,
    cooldownMs: 0,
  },
};

const SERVER_ENEMY_ALIAS_MAP: Record<string, string> = {
  thief: 'bandit_scout',
  thieves: 'bandit_scout',
  bandit: 'bandit_scout',
  bandits: 'bandit_scout',
  bandit_scout: 'bandit_scout',
  raider: 'bandit_scout',
  raiders: 'bandit_scout',
  stalker: 'thorn_stalker',
  thorn_stalker: 'thorn_stalker',
  sentinel: 'stone_sentinel',
  golem: 'stone_sentinel',
  stone_sentinel: 'stone_sentinel',
  monster: 'ancient_monster',
  monsters: 'ancient_monster',
  ancient_monster: 'ancient_monster',
  boss: 'ancient_guardian',
  guardian: 'ancient_guardian',
  ancient_guardian: 'ancient_guardian',
};

export function normalizeServerEnemyAlias(rawType: string): string {
  const clean = rawType.trim().toLowerCase();
  if (!clean) return 'any';
  if (clean === 'any' || clean.startsWith('animal:')) return clean;
  return SERVER_ENEMY_ALIAS_MAP[clean] ?? clean;
}

export function serverEnemyTypeMatches(expectedType: string, actualType: string): boolean {
  const expected = normalizeServerEnemyAlias(expectedType);
  if (expected === 'any') return true;
  if (expected === 'animal:any') {
    return actualType.trim().toLowerCase().startsWith('animal:');
  }
  return expected === normalizeServerEnemyAlias(actualType);
}

export const SERVER_ANIMAL_MAX_HP: Record<string, number> = {
  deer: 55,
  rabbit: 22,
  wolf: 68,
  dog: 72,
  bear: 135,
  bird: 14,
  cow: 80,
  sheep: 45,
  chicken: 16,
};

export const SERVER_NPC_MAX_HP: Record<string, number> = {
  guard: 140,
  default: 100,
};

export type TransportSeatRole = 'driver' | 'passenger';

export interface TransportSeatAssignment {
  seatIndex: number;
  playerId: string;
  role: TransportSeatRole;
}

export const ANIMAL_SEAT_CAPACITIES: Record<string, number> = {
  horse: 2,
  pony: 2,
  donkey: 2,
  mule: 2,
  camel: 2,
  dromedary: 2,
  elephant: 2,
  ox: 1,
  musk_ox: 1,
  bull: 1,
  water_buffalo: 1,
  reindeer: 1,
  elk: 1,
  moose: 1,
  goat: 1,
  ibex: 1,
  zebra: 1,
  giraffe: 1,
};

export function getAuthoritativeAnimalCapacity(species: string): number {
  const clean = species.trim().toLowerCase();
  const cap = ANIMAL_SEAT_CAPACITIES[clean];
  return typeof cap === 'number' && cap > 0 ? cap : 0;
}

export function isAuthoritativeAnimalRideable(species: string): boolean {
  return getAuthoritativeAnimalCapacity(species) > 0;
}

export interface AuthoritativeCartSpec {
  sizeClass: 'small' | 'medium' | 'large';
  seatCapacity: number;
  minPullers: number;
  maxPullers: number;
  requiredAnimalCount: number;
}

export const CART_SEAT_CAPACITIES: Record<'small' | 'medium' | 'large', AuthoritativeCartSpec> = {
  small: { sizeClass: 'small', seatCapacity: 4, minPullers: 1, maxPullers: 1, requiredAnimalCount: 1 },
  medium: { sizeClass: 'medium', seatCapacity: 4, minPullers: 1, maxPullers: 2, requiredAnimalCount: 1 },
  large: { sizeClass: 'large', seatCapacity: 4, minPullers: 2, maxPullers: 4, requiredAnimalCount: 2 },
};

export function getAuthoritativeCartSpec(sizeClass: string): AuthoritativeCartSpec {
  if (sizeClass === 'large') return CART_SEAT_CAPACITIES.large;
  if (sizeClass === 'medium') return CART_SEAT_CAPACITIES.medium;
  return CART_SEAT_CAPACITIES.small;
}

export interface ServerItemSpec {
  id: string;
  maxStack: number;
  usable: boolean;
  droppable: boolean;
  isWeapon?: boolean;
  forbidStaticPickup?: boolean;
}

export const SERVER_ITEM_CATALOG: Record<string, ServerItemSpec> = {
  compass: { id: 'compass', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  journal: { id: 'journal', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'meadow-herb': { id: 'meadow-herb', maxStack: 60, usable: true, droppable: true },
  herb: { id: 'herb', maxStack: 60, usable: true, droppable: true },
  'sun-apple': { id: 'sun-apple', maxStack: 60, usable: true, droppable: true },
  apple: { id: 'apple', maxStack: 60, usable: true, droppable: true },
  'hearth-loaf': { id: 'hearth-loaf', maxStack: 40, usable: true, droppable: true },
  'apothecary-tonic': { id: 'apothecary-tonic', maxStack: 40, usable: true, droppable: true },
  'farm-grain': { id: 'farm-grain', maxStack: 10, usable: false, droppable: false, forbidStaticPickup: true },
  'chronicler-seal': { id: 'chronicler-seal', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'trail-boots': { id: 'trail-boots', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'warden-cloak': { id: 'warden-cloak', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'leather-armor': { id: 'leather-armor', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'ranger-sword': { id: 'ranger-sword', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'woodland-axe': { id: 'woodland-axe', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'hunter-bow': { id: 'hunter-bow', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'wooden-sword': { id: 'wooden-sword', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'iron-sword': { id: 'iron-sword', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'steel-sword': { id: 'steel-sword', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'battle-axe': { id: 'battle-axe', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  spear: { id: 'spear', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  crossbow: { id: 'crossbow', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'hunter-knife': { id: 'hunter-knife', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  wood: { id: 'wood', maxStack: 200, usable: false, droppable: true },
  stone: { id: 'stone', maxStack: 200, usable: false, droppable: true },
  'iron-ore': { id: 'iron-ore', maxStack: 160, usable: false, droppable: true },
  coal: { id: 'coal', maxStack: 160, usable: false, droppable: true },
  fiber: { id: 'fiber', maxStack: 200, usable: false, droppable: true },
  hide: { id: 'hide', maxStack: 120, usable: false, droppable: true },
  leather: { id: 'leather', maxStack: 120, usable: false, droppable: true },
  wool: { id: 'wool', maxStack: 120, usable: false, droppable: true },
  feathers: { id: 'feathers', maxStack: 160, usable: false, droppable: true },
  fur: { id: 'fur', maxStack: 120, usable: false, droppable: true },
  arrow: { id: 'arrow', maxStack: MAX_AMMO_COUNT, usable: false, droppable: true },
  meat: { id: 'meat', maxStack: 80, usable: true, droppable: true },
  'cooked-meat': { id: 'cooked-meat', maxStack: 80, usable: true, droppable: true },
  torch: { id: 'torch', maxStack: 40, usable: false, droppable: true },
  bed: { id: 'bed', maxStack: 10, usable: true, droppable: true },
  mushroom: { id: 'mushroom', maxStack: 120, usable: true, droppable: true },
  berries: { id: 'berries', maxStack: 120, usable: true, droppable: true },
  flower: { id: 'flower', maxStack: 160, usable: false, droppable: true },
  sand: { id: 'sand', maxStack: 200, usable: false, droppable: true },
  cactus: { id: 'cactus', maxStack: 120, usable: true, droppable: true },
  'desert-plant': { id: 'desert-plant', maxStack: 160, usable: false, droppable: true },
  shell: { id: 'shell', maxStack: 160, usable: false, droppable: true },
  driftwood: { id: 'driftwood', maxStack: 200, usable: false, droppable: true },
  'rare-mineral': { id: 'rare-mineral', maxStack: 100, usable: false, droppable: true },
  'gold-ore': { id: 'gold-ore', maxStack: 160, usable: false, droppable: true },
  clay: { id: 'clay', maxStack: 200, usable: false, droppable: true },
  wheat: { id: 'wheat', maxStack: 200, usable: false, droppable: true },
  'traveler-satchel': { id: 'traveler-satchel', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'sunstone-tablet': { id: 'sunstone-tablet', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'shadow-sigil': { id: 'shadow-sigil', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'sunstone-key': { id: 'sunstone-key', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'oakhollow-champion-cloak': { id: 'oakhollow-champion-cloak', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'stolen-merchant-crate': { id: 'stolen-merchant-crate', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'sealed-trade-ledger': { id: 'sealed-trade-ledger', maxStack: 1, usable: false, droppable: false, forbidStaticPickup: true },
  'nightshade-vial': { id: 'nightshade-vial', maxStack: 20, usable: true, droppable: true },
  'frontier-badge-cloak': { id: 'frontier-badge-cloak', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'copper-ore': { id: 'copper-ore', maxStack: 160, usable: false, droppable: true },
  'silver-ore': { id: 'silver-ore', maxStack: 160, usable: false, droppable: true },
  gravel: { id: 'gravel', maxStack: 200, usable: false, droppable: true },
  'medicinal-herb': { id: 'medicinal-herb', maxStack: 160, usable: false, droppable: true },
  'copper-ingot': { id: 'copper-ingot', maxStack: 160, usable: false, droppable: true },
  'iron-ingot': { id: 'iron-ingot', maxStack: 160, usable: false, droppable: true },
  'silver-ingot': { id: 'silver-ingot', maxStack: 160, usable: false, droppable: true },
  'gold-ingot': { id: 'gold-ingot', maxStack: 160, usable: false, droppable: true },
  planks: { id: 'planks', maxStack: 200, usable: false, droppable: true },
  'timber-beam': { id: 'timber-beam', maxStack: 200, usable: false, droppable: true },
  'stone-brick': { id: 'stone-brick', maxStack: 200, usable: false, droppable: true },
  cloth: { id: 'cloth', maxStack: 200, usable: false, droppable: true },
  'stone-axe': { id: 'stone-axe', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'iron-axe': { id: 'iron-axe', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'stone-pickaxe': { id: 'stone-pickaxe', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'iron-pickaxe': { id: 'iron-pickaxe', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'steel-pickaxe': { id: 'steel-pickaxe', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'wooden-shovel': { id: 'wooden-shovel', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'iron-shovel': { id: 'iron-shovel', maxStack: 4, usable: false, droppable: true, forbidStaticPickup: true },
  'stone-club': { id: 'stone-club', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'copper-sword': { id: 'copper-sword', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'bronze-spear': { id: 'bronze-spear', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'silver-sword': { id: 'silver-sword', maxStack: 4, usable: true, droppable: true, isWeapon: true, forbidStaticPickup: true },
  'linen-shirt': { id: 'linen-shirt', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'traveler-trousers': { id: 'traveler-trousers', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'leather-gloves': { id: 'leather-gloves', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'hunter-cap': { id: 'hunter-cap', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'iron-helm': { id: 'iron-helm', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'fur-winter-coat': { id: 'fur-winter-coat', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'explorer-backpack': { id: 'explorer-backpack', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'expedition-pack': { id: 'expedition-pack', maxStack: 2, usable: true, droppable: true, forbidStaticPickup: true },
  'medicinal-salve': { id: 'medicinal-salve', maxStack: 40, usable: true, droppable: true },
  'crafting-table': { id: 'crafting-table', maxStack: 10, usable: true, droppable: true },
  'smelting-furnace': { id: 'smelting-furnace', maxStack: 10, usable: true, droppable: true },
  'wheat-seeds': { id: 'wheat-seeds', maxStack: 60, usable: false, droppable: true },
  'corn-seeds': { id: 'corn-seeds', maxStack: 60, usable: false, droppable: true },
  'potato-seeds': { id: 'potato-seeds', maxStack: 60, usable: false, droppable: true },
  'carrot-seeds': { id: 'carrot-seeds', maxStack: 60, usable: false, droppable: true },
  'tomato-seeds': { id: 'tomato-seeds', maxStack: 60, usable: false, droppable: true },
  'herb-seeds': { id: 'herb-seeds', maxStack: 60, usable: false, droppable: true },
  'berry-seeds': { id: 'berry-seeds', maxStack: 60, usable: false, droppable: true },
  corn: { id: 'corn', maxStack: 40, usable: true, droppable: true },
  potato: { id: 'potato', maxStack: 40, usable: true, droppable: true },
  carrot: { id: 'carrot', maxStack: 40, usable: true, droppable: true },
  tomato: { id: 'tomato', maxStack: 40, usable: true, droppable: true },
  egg: { id: 'egg', maxStack: 40, usable: false, droppable: true },
  milk: { id: 'milk', maxStack: 25, usable: true, droppable: true },
  cheese: { id: 'cheese', maxStack: 20, usable: true, droppable: true },
  cornbread: { id: 'cornbread', maxStack: 20, usable: true, droppable: true },
  'farmstead-stew': { id: 'farmstead-stew', maxStack: 20, usable: true, droppable: true },
  'animal-feed': { id: 'animal-feed', maxStack: 50, usable: false, droppable: true },
  'watering-can': { id: 'watering-can', maxStack: 1, usable: false, droppable: true, forbidStaticPickup: true },
  'wooden-hoe': { id: 'wooden-hoe', maxStack: 1, usable: false, droppable: true, forbidStaticPickup: true },
  'rope-lead': { id: 'rope-lead', maxStack: 8, usable: true, droppable: true },
  'tether-post': { id: 'tether-post', maxStack: 8, usable: true, droppable: true },
  saddle: { id: 'saddle', maxStack: 4, usable: true, droppable: true },
  saddlebags: { id: 'saddlebags', maxStack: 4, usable: true, droppable: true },
  'small-cart': { id: 'small-cart', maxStack: 2, usable: true, droppable: true },
  'medium-cart': { id: 'medium-cart', maxStack: 2, usable: true, droppable: true },
  'large-wagon': { id: 'large-wagon', maxStack: 1, usable: true, droppable: true },
  'animal-name-tag': { id: 'animal-name-tag', maxStack: 16, usable: true, droppable: true },
};

export const SERVER_CRAFTABLE_YIELDS: Record<
  string,
  { itemId: string; count: number }
> = {
  'recipe-bed': { itemId: 'bed', count: 1 },
  'recipe-wooden-sword': { itemId: 'wooden-sword', count: 1 },
  'recipe-hunter-knife': { itemId: 'hunter-knife', count: 1 },
  'recipe-spear': { itemId: 'spear', count: 1 },
  'recipe-iron-sword': { itemId: 'iron-sword', count: 1 },
  'recipe-steel-sword': { itemId: 'steel-sword', count: 1 },
  'recipe-battle-axe': { itemId: 'battle-axe', count: 1 },
  'recipe-hunter-bow': { itemId: 'hunter-bow', count: 1 },
  'recipe-crossbow': { itemId: 'crossbow', count: 1 },
  'recipe-arrow': { itemId: 'arrow', count: 8 },
  'recipe-driftwood-arrows': { itemId: 'arrow', count: 6 },
  'recipe-leather-armor': { itemId: 'leather-armor', count: 1 },
  'recipe-cooked-meat': { itemId: 'cooked-meat', count: 1 },
  'recipe-torch': { itemId: 'torch', count: 2 },
  'recipe-berry-tonic': { itemId: 'apothecary-tonic', count: 1 },
  'recipe-desert-tonic': { itemId: 'apothecary-tonic', count: 1 },
  'recipe-hearth-loaf': { itemId: 'hearth-loaf', count: 1 },
  'recipe-stone-axe': { itemId: 'stone-axe', count: 1 },
  'recipe-stone-pickaxe': { itemId: 'stone-pickaxe', count: 1 },
  'recipe-wooden-shovel': { itemId: 'wooden-shovel', count: 1 },
  'recipe-stone-club': { itemId: 'stone-club', count: 1 },
  'recipe-planks': { itemId: 'planks', count: 4 },
  'recipe-stone-brick': { itemId: 'stone-brick', count: 2 },
  'recipe-cloth': { itemId: 'cloth', count: 2 },
  'recipe-crafting-table': { itemId: 'crafting-table', count: 1 },
  'recipe-smelting-furnace': { itemId: 'smelting-furnace', count: 1 },
  'recipe-medicinal-salve': { itemId: 'medicinal-salve', count: 1 },
  'recipe-timber-beam': { itemId: 'timber-beam', count: 2 },
  'recipe-copper-ingot': { itemId: 'copper-ingot', count: 1 },
  'recipe-iron-ingot': { itemId: 'iron-ingot', count: 1 },
  'recipe-silver-ingot': { itemId: 'silver-ingot', count: 1 },
  'recipe-gold-ingot': { itemId: 'gold-ingot', count: 1 },
  'recipe-iron-axe': { itemId: 'iron-axe', count: 1 },
  'recipe-iron-pickaxe': { itemId: 'iron-pickaxe', count: 1 },
  'recipe-steel-pickaxe': { itemId: 'steel-pickaxe', count: 1 },
  'recipe-iron-shovel': { itemId: 'iron-shovel', count: 1 },
  'recipe-copper-sword': { itemId: 'copper-sword', count: 1 },
  'recipe-bronze-spear': { itemId: 'bronze-spear', count: 1 },
  'recipe-silver-sword': { itemId: 'silver-sword', count: 1 },
  'recipe-linen-shirt': { itemId: 'linen-shirt', count: 1 },
  'recipe-traveler-trousers': { itemId: 'traveler-trousers', count: 1 },
  'recipe-leather-gloves': { itemId: 'leather-gloves', count: 1 },
  'recipe-hunter-cap': { itemId: 'hunter-cap', count: 1 },
  'recipe-iron-helm': { itemId: 'iron-helm', count: 1 },
  'recipe-fur-winter-coat': { itemId: 'fur-winter-coat', count: 1 },
  'recipe-explorer-backpack': { itemId: 'explorer-backpack', count: 1 },
  'recipe-expedition-pack': { itemId: 'expedition-pack', count: 1 },
  'recipe-wooden-hoe': { itemId: 'wooden-hoe', count: 1 },
  'recipe-watering-can': { itemId: 'watering-can', count: 1 },
  'recipe-animal-feed': { itemId: 'animal-feed', count: 3 },
  'recipe-cornbread': { itemId: 'cornbread', count: 1 },
  'recipe-farmstead-stew': { itemId: 'farmstead-stew', count: 1 },
  'recipe-artisan-cheese': { itemId: 'cheese', count: 1 },
  'recipe-rope-lead': { itemId: 'rope-lead', count: 1 },
  'recipe-tether-post': { itemId: 'tether-post', count: 1 },
  'recipe-saddle': { itemId: 'saddle', count: 1 },
  'recipe-saddlebags': { itemId: 'saddlebags', count: 1 },
  'recipe-small-cart': { itemId: 'small-cart', count: 1 },
  'recipe-medium-cart': { itemId: 'medium-cart', count: 1 },
  'recipe-large-wagon': { itemId: 'large-wagon', count: 1 },
  'recipe-animal-name-tag': { itemId: 'animal-name-tag', count: 1 },
};

export interface SyncedEntityDelta {
  id: string;
  kind: SyncedEntityKind;
  archetype: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: string;
  vx?: number;
  vz?: number;
  animState?: string;
  grounded?: boolean;
  hp?: number;
  maxHp?: number;
  isDead?: boolean;
  tx?: number;
  tz?: number;
  targetPlayerId?: string;
  isBoss?: boolean;
  bossPhase?: number;
  attackState?: string;
  dialogueState?: 'idle' | 'talking';
  dialoguePlayerId?: string;
  questState?: string;
  schedulePeriod?: string;
  worldId?: string;
  chunkId?: string;
  alive?: boolean;
  loaded?: boolean;
  customName?: string | null;
  ownershipState?: string;
  ownerPlayerId?: string | null;
  companionCommand?: string;
  priorCompanionCommand?: string;
  guardAnchor?: { x: number; y: number; z: number; radius: number } | null;
  guardTargetAnimalId?: string | null;
  questTarget?: {
    questId: string;
    objectiveId: string;
    enemyType?: string;
    lifecycle: string;
  };
}

export interface EntitySyncBatchPayload {
  entities: SyncedEntityDelta[];
  worldHours?: number;
  weather?: string;
}

export interface AuthoritativeWorldTimeState {
  worldHours: number;
  dayCount: number;
  timeScale: number;
  paused: boolean;
  fullDayDurationSeconds: number;
  anchorServerMs: number;
}

export interface AuthoritativeWorldWeatherState {
  currentState: WorldWeatherState;
  targetState: WorldWeatherState;
  intensity: number;
  dynamicEnabled: boolean;
  transitionDurationSeconds: number;
  startMs: number;
  durationMs: number;
  endMs: number;
}

export interface AuthoritativeProgressionState {
  playerId: string;
  coins: number;
  xp: number;
  level: number;
  xpToNextLevel: number;
  reason?: string;
}

export interface WorldSettingsUpdatePayload {
  worldSettingsPermission?: WorldSettingsPermission;
  preset?: WorldTimePreset;
  worldHours?: number;
  dayCount?: number;
  timeScale?: number;
  paused?: boolean;
  fullDayDurationSeconds?: number;
  weatherState?: WorldWeatherState;
  targetWeatherState?: WorldWeatherState;
  weatherIntensity?: number;
  dynamicEnabled?: boolean;
  transitionDurationSeconds?: number;
  durationMs?: number;
  triggerLightning?: boolean;
  friendlyFire?: boolean;
}

export interface EnemyAttackPlayerPayload {
  targetPlayerId: string;
  sourceKind: 'enemy' | 'animal';
  sourceId: string;
  archetype?: string;
  damage: number;
  x?: number;
  z?: number;
}

export interface RepairWeaponsPayload {
  costCoins: number;
}

export interface WorldEntitySnapshot {
  id: string;
  kind: SyncedEntityKind;
  archetype: string;
  hp: number;
  maxHp: number;
  isDead: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: string;
  targetPlayerId?: string;
  isBoss?: boolean;
  bossPhase?: number;
  attackState?: string;
  dialogueState?: 'idle' | 'talking';
  dialoguePlayerId?: string;
  questState?: string;
  schedulePeriod?: string;
  worldId?: string;
  chunkId?: string;
  alive?: boolean;
  loaded?: boolean;
  companionCommand?: string;
  priorCompanionCommand?: string;
  guardAnchor?: { x: number; y: number; z: number; radius: number } | null;
  guardTargetAnimalId?: string | null;
  questTarget?: {
    questId: string;
    objectiveId: string;
    enemyType?: string;
    lifecycle: string;
  };
}

export interface BossEncounterState {
  bossId: string;
  archetype: string;
  hp: number;
  maxHp: number;
  isDead: boolean;
  state: string;
  attackState: BossAttackState;
  phase: number;
  targetPlayerId: string | null;
  damageByPlayer: Record<string, number>;
  x: number;
  y: number;
  z: number;
  yaw: number;
  killSeq: number;
  updatedAtMs: number;
}

export interface CoopQuestStateRecord {
  questId: string;
  partyId: string | null;
  objectiveId: string;
  title: string;
  status: 'active' | 'completed';
  progress: number;
  targetCount: number;
  targetEnemyType?: string;
  startedByPlayerId: string;
  startedAtMs: number;
  completedAtMs?: number | null;
  cycle: number;
  contributors: Record<string, number>;
  completedByPlayerIds: string[];
  countedTargetIds?: string[];
}

export interface LootGrantItem {
  itemId: string;
  count: number;
}

export interface LootGrantPayload {
  grantId: string;
  playerId: string;
  mode: LootDistributionMode;
  sourceKind: 'enemy' | 'boss' | 'quest' | 'coop_quest';
  sourceId: string;
  archetype?: string;
  xp: number;
  coins: number;
  items: LootGrantItem[];
  reason: string;
  timestamp: number;
}

export interface RoomContainerState {
  id: string;
  isOpen: boolean;
  items: Array<{ itemId: string; count: number }>;
  updatedBy?: string;
  updatedAtMs: number;
}

export interface RoomBuildingState {
  id: string;
  kind: string;
  state: string;
  health?: number;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  scale?: { x: number; y: number; z: number };
  gridWidth?: number;
  gridDepth?: number;
  structuralConnections?: string[];
  updatedBy?: string;
  updatedAtMs: number;
}

export interface RoomQuestObjectState {
  id: string;
  questId: string;
  state: string;
  updatedBy: string;
  updatedAtMs: number;
}

export interface PlayerStatisticsRecord {
  damageDealt: number;
  enemiesDefeated: number;
  animalsDefeated: number;
  resourcesCollected: number;
  questsCompleted: number;
  chestsOpened: number;
  bedsUsed: number;
  itemsCrafted: number;
}

export const PARTY_PALETTE_COLORS = [
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#f43f5e',
  '#84cc16',
  '#fb923c',
  '#e879f9',
  '#22d3ee',
] as const;

export const COOP_OBJECTIVE_TYPES = [
  'kill_boss',
  'protect_village',
  'collect_resources',
  'escort_npc',
  'explore_location',
  'open_dungeon',
] as const;

export type CoopObjectiveType = (typeof COOP_OBJECTIVE_TYPES)[number];

export function isValidCoopObjectiveType(value: unknown): value is CoopObjectiveType {
  return (
    typeof value === 'string' &&
    (COOP_OBJECTIVE_TYPES as readonly string[]).includes(value)
  );
}

export type CoopObjectiveStatus = 'active' | 'completed' | 'failed' | 'cancelled';

export interface CoopObjectiveContribution {
  playerId: string;
  displayName: string;
  amount: number;
  rewardXp?: number;
  rewardCoins?: number;
}

export interface CoopObjectiveRewardEntry {
  xp: number;
  coins: number;
  bonusReason: string;
}

export interface CoopObjectiveState {
  objectiveId: string;
  partyId: string;
  type: CoopObjectiveType;
  title: string;
  description: string;
  status: CoopObjectiveStatus;
  progress: number;
  targetCount: number;
  targetX?: number;
  targetZ?: number;
  targetRadius?: number;
  targetId?: string;
  startedByPlayerId: string;
  startedAt: number;
  expiresAt?: number | null;
  completedAt?: number | null;
  contributions: Record<string, CoopObjectiveContribution>;
  rewardsByPlayer: Record<string, CoopObjectiveRewardEntry>;
}

export interface PartyMemberRecord {
  playerId: string;
  publicProfileId?: string;
  displayName: string;
  playerTag?: string;
  avatar?: AvatarConfig;
  avatarColor: string;
  level: number;
  health: number;
  maxHealth: number;
  isDead: boolean;
  online: boolean;
  isReady: boolean;
  joinedAt: number;
  markerIndex: number;
  markerColor: string;
}

export interface PartyRecord {
  partyId: string;
  roomId: string;
  leaderPlayerId: string;
  members: PartyMemberRecord[];
  maxMembers: number;
  createdAt: number;
  activeObjective: CoopObjectiveState | null;
}

export interface PartyInviteRecord {
  inviteId: string;
  partyId: string;
  roomId: string;
  fromPlayerId: string;
  fromPlayerName: string;
  fromPlayerTag?: string;
  toPlayerId: string;
  toPublicProfileId?: string;
  toPlayerName: string;
  createdAt: number;
  status: 'pending' | 'accepted' | 'declined';
}

export interface PartyStateSnapshot {
  party: PartyRecord | null;
  pendingInvites: PartyInviteRecord[];
  outgoingInvites: PartyInviteRecord[];
}

export type ServerBuildingCollisionCategory =
  | 'foundation'
  | 'floor'
  | 'wall'
  | 'pillar'
  | 'roof'
  | 'roof_accessory'
  | 'stairs'
  | 'house'
  | 'farm'
  | 'furniture'
  | 'prop';

export type ServerRoofAssemblyRole =
  | 'full'
  | 'half_a'
  | 'half_b'
  | 'ridge'
  | 'end'
  | 'accessory';

export interface ServerBuildingSpec {
  id: string;
  maxHp: number;
  width?: number;
  depth?: number;
  height?: number;
  gridWidth?: number;
  gridDepth?: number;
  collisionCategory?: ServerBuildingCollisionCategory;
  roofAssemblyRole?: ServerRoofAssemblyRole;
  upgradeToId?: string;
  storageCapacity?: number;
  hasDoor?: boolean;
  isFarm?: boolean;
  farmYieldCount?: number;
}

export const SERVER_BUILDING_SPECS: Record<string, ServerBuildingSpec> = {
  'wood-foundation': { id: 'wood-foundation', maxHp: 240, width: 3.6, depth: 3.6, height: 0.45, gridWidth: 1, gridDepth: 1, collisionCategory: 'foundation', upgradeToId: 'stone-foundation' },
  'stone-foundation': { id: 'stone-foundation', maxHp: 420, width: 3.6, depth: 3.6, height: 0.45, gridWidth: 1, gridDepth: 1, collisionCategory: 'foundation' },
  'wood-floor': { id: 'wood-floor', maxHp: 180, width: 3.6, depth: 3.6, height: 0.24, gridWidth: 1, gridDepth: 1, collisionCategory: 'floor' },
  'wood-wall': { id: 'wood-wall', maxHp: 220, width: 3.6, depth: 0.34, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall', upgradeToId: 'stone-wall' },
  'stone-wall': { id: 'stone-wall', maxHp: 440, width: 3.6, depth: 0.42, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall', upgradeToId: 'reinforced-wall' },
  'reinforced-wall': { id: 'reinforced-wall', maxHp: 760, width: 3.6, depth: 0.46, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall' },
  'wood-half-wall': { id: 'wood-half-wall', maxHp: 150, width: 3.6, depth: 0.3, height: 1.5, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall' },
  'timber-pillar': { id: 'timber-pillar', maxHp: 200, width: 0.45, depth: 0.45, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'pillar' },
  'pitched-roof': { id: 'pitched-roof', maxHp: 240, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'stone-gable-roof': { id: 'stone-gable-roof', maxHp: 420, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'wood-flat-roof': { id: 'wood-flat-roof', maxHp: 220, width: 3.6, depth: 3.6, height: 0.28, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'stone-flat-roof': { id: 'stone-flat-roof', maxHp: 400, width: 3.6, depth: 3.6, height: 0.32, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'wood-sloped-roof': { id: 'wood-sloped-roof', maxHp: 240, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'tile-sloped-roof': { id: 'tile-sloped-roof', maxHp: 360, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'corner-roof': { id: 'corner-roof', maxHp: 240, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'stone-corner-roof': { id: 'stone-corner-roof', maxHp: 390, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'hip-roof': { id: 'hip-roof', maxHp: 260, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'stone-hip-roof': { id: 'stone-hip-roof', maxHp: 430, width: 3.6, depth: 3.6, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'small-roof': { id: 'small-roof', maxHp: 160, width: 1.8, depth: 1.8, height: 0.9, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'large-roof': { id: 'large-roof', maxHp: 620, width: 7.2, depth: 7.2, height: 2.2, gridWidth: 2, gridDepth: 2, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'large-gable-roof-2x2': { id: 'large-gable-roof-2x2', maxHp: 660, width: 7.2, depth: 7.2, height: 2.8, gridWidth: 2, gridDepth: 2, collisionCategory: 'roof', roofAssemblyRole: 'full' },
  'large-gable-roof-half-a': { id: 'large-gable-roof-half-a', maxHp: 340, width: 3.6, depth: 7.2, height: 2.8, gridWidth: 1, gridDepth: 2, collisionCategory: 'roof', roofAssemblyRole: 'half_a' },
  'large-gable-roof-half-b': { id: 'large-gable-roof-half-b', maxHp: 340, width: 3.6, depth: 7.2, height: 2.8, gridWidth: 1, gridDepth: 2, collisionCategory: 'roof', roofAssemblyRole: 'half_b' },
  'large-roof-ridge-2x2': { id: 'large-roof-ridge-2x2', maxHp: 280, width: 0.78, depth: 7.2, height: 0.52, gridWidth: 1, gridDepth: 2, collisionCategory: 'roof_accessory', roofAssemblyRole: 'ridge' },
  'large-roof-end-2x2': { id: 'large-roof-end-2x2', maxHp: 310, width: 7.2, depth: 0.44, height: 2.8, gridWidth: 2, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'end' },
  'roof-ridge': { id: 'roof-ridge', maxHp: 180, width: 0.65, depth: 3.6, height: 0.45, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'ridge' },
  'roof-edge': { id: 'roof-edge', maxHp: 150, width: 3.6, depth: 0.45, height: 0.4, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'accessory' },
  'roof-cap': { id: 'roof-cap', maxHp: 180, width: 3.6, depth: 0.36, height: 1.6, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'end' },
  'roof-beam': { id: 'roof-beam', maxHp: 240, width: 3.6, depth: 0.4, height: 0.65, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'accessory' },
  'roof-overhang': { id: 'roof-overhang', maxHp: 190, width: 3.6, depth: 1.4, height: 0.75, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'accessory' },
  'roof-trim': { id: 'roof-trim', maxHp: 220, width: 3.6, depth: 0.42, height: 0.55, gridWidth: 1, gridDepth: 1, collisionCategory: 'roof_accessory', roofAssemblyRole: 'accessory' },
  'wood-stairs': { id: 'wood-stairs', maxHp: 220, width: 3.6, depth: 3.6, height: 3.15, gridWidth: 1, gridDepth: 1, collisionCategory: 'stairs' },
  'wide-wood-stairs': { id: 'wide-wood-stairs', maxHp: 280, width: 3.6, depth: 3.6, height: 3.15, gridWidth: 1, gridDepth: 1, collisionCategory: 'stairs' },
  'narrow-wood-stairs': { id: 'narrow-wood-stairs', maxHp: 180, width: 1.8, depth: 3.6, height: 3.15, gridWidth: 1, gridDepth: 1, collisionCategory: 'stairs' },
  'stone-stairs': { id: 'stone-stairs', maxHp: 450, width: 3.6, depth: 3.6, height: 3.15, gridWidth: 1, gridDepth: 1, collisionCategory: 'stairs' },
  'corner-stairs': { id: 'corner-stairs', maxHp: 260, width: 3.6, depth: 3.6, height: 3.15, gridWidth: 1, gridDepth: 1, collisionCategory: 'stairs' },
  'short-stairs': { id: 'short-stairs', maxHp: 160, width: 3.6, depth: 1.8, height: 1.45, gridWidth: 1, gridDepth: 1, collisionCategory: 'stairs' },
  'stair-railing': { id: 'stair-railing', maxHp: 140, width: 0.25, depth: 3.6, height: 1.15, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall' },
  'small-house': { id: 'small-house', maxHp: 520, width: 6.2, depth: 5.6, height: 5.2, collisionCategory: 'house', hasDoor: true, upgradeToId: 'medium-house' },
  'medium-house': { id: 'medium-house', maxHp: 850, width: 8.4, depth: 7.4, height: 6.2, collisionCategory: 'house', hasDoor: true, upgradeToId: 'large-house' },
  'large-house': { id: 'large-house', maxHp: 1350, width: 10.6, depth: 8.8, height: 7.4, collisionCategory: 'house', hasDoor: true },
  'log-cabin': { id: 'log-cabin', maxHp: 640, width: 6.8, depth: 6.2, height: 5.4, collisionCategory: 'house', hasDoor: true },
  'storage-building': { id: 'storage-building', maxHp: 620, width: 6.6, depth: 5.4, height: 5.0, collisionCategory: 'house', hasDoor: true, storageCapacity: 20 },
  'craft-workshop': { id: 'craft-workshop', maxHp: 780, width: 7.4, depth: 6.0, height: 5.4, collisionCategory: 'house', hasDoor: true },
  'defensive-wall': { id: 'defensive-wall', maxHp: 680, width: 4.4, depth: 1.1, height: 3.6, collisionCategory: 'wall' },
  watchtower: { id: 'watchtower', maxHp: 980, width: 4.2, depth: 4.2, height: 7.4, collisionCategory: 'prop' },
  'wooden-door': { id: 'wooden-door', maxHp: 220, width: 3.6, depth: 0.36, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall', hasDoor: true, upgradeToId: 'reinforced-door' },
  'reinforced-door': { id: 'reinforced-door', maxHp: 540, width: 3.6, depth: 0.44, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall', hasDoor: true },
  'framed-window': { id: 'framed-window', maxHp: 200, width: 3.6, depth: 0.36, height: 3.0, gridWidth: 1, gridDepth: 1, collisionCategory: 'wall' },
  'timber-gate': { id: 'timber-gate', maxHp: 360, width: 4.2, depth: 0.5, height: 2.9, collisionCategory: 'wall', hasDoor: true },
  'wooden-chest': { id: 'wooden-chest', maxHp: 220, width: 1.35, depth: 0.85, height: 0.85, collisionCategory: 'furniture', storageCapacity: 12, upgradeToId: 'reinforced-storage-box' },
  'reinforced-storage-box': { id: 'reinforced-storage-box', maxHp: 480, width: 1.45, depth: 0.9, height: 0.92, collisionCategory: 'furniture', storageCapacity: 20 },
  'build-workbench': { id: 'build-workbench', maxHp: 240, width: 2.0, depth: 1.0, height: 1.05, collisionCategory: 'furniture' },
  'build-crafting-table': { id: 'build-crafting-table', maxHp: 280, width: 1.7, depth: 0.95, height: 1.05, collisionCategory: 'furniture' },
  'build-forge': { id: 'build-forge', maxHp: 520, width: 2.4, depth: 1.7, height: 2.0, collisionCategory: 'furniture' },
  'build-furnace': { id: 'build-furnace', maxHp: 460, width: 1.8, depth: 1.8, height: 2.4, collisionCategory: 'furniture' },
  'small-farm-plot': { id: 'small-farm-plot', maxHp: 160, width: 2.6, depth: 2.6, height: 0.35, collisionCategory: 'farm', isFarm: true, farmYieldCount: 3 },
  'large-farm-field': { id: 'large-farm-field', maxHp: 240, width: 4.8, depth: 3.6, height: 0.35, collisionCategory: 'farm', isFarm: true, farmYieldCount: 6 },
  'farm-water-trough': { id: 'farm-water-trough', maxHp: 220, width: 2.0, depth: 1.3, height: 1.25, collisionCategory: 'furniture' },
  'farm-chicken-coop': { id: 'farm-chicken-coop', maxHp: 280, width: 2.8, depth: 2.2, height: 1.9, collisionCategory: 'farm' },
  'farm-animal-pen': { id: 'farm-animal-pen', maxHp: 340, width: 5.4, depth: 4.8, height: 2.2, collisionCategory: 'farm' },
  'farm-silo-shed': { id: 'farm-silo-shed', maxHp: 440, width: 3.6, depth: 3.6, height: 2.5, collisionCategory: 'farm', storageCapacity: 16 },
  'wooden-fence': { id: 'wooden-fence', maxHp: 150, width: 3.4, depth: 0.34, height: 1.18, collisionCategory: 'wall' },
  'oak-bed': { id: 'oak-bed', maxHp: 180, width: 1.3, depth: 2.1, height: 0.9, collisionCategory: 'furniture' },
  'dining-table': { id: 'dining-table', maxHp: 150, width: 1.9, depth: 1.05, height: 0.85, collisionCategory: 'furniture' },
  'wooden-chair': { id: 'wooden-chair', maxHp: 120, width: 0.65, depth: 0.65, height: 1.0, collisionCategory: 'furniture' },
  'lantern-post': { id: 'lantern-post', maxHp: 180, width: 0.65, depth: 0.65, height: 2.9, collisionCategory: 'furniture' },
  'storage-shelf': { id: 'storage-shelf', maxHp: 160, width: 1.6, depth: 0.6, height: 2.05, collisionCategory: 'furniture' },
  'stone-fireplace': { id: 'stone-fireplace', maxHp: 400, width: 2.1, depth: 1.15, height: 2.9, collisionCategory: 'furniture' },
};

function serverBoxesOverlap2D(
  ax: number,
  az: number,
  ahw: number,
  ahd: number,
  ayaw: number,
  bx: number,
  bz: number,
  bhw: number,
  bhd: number,
  byaw: number,
): boolean {
  if (ahw <= 0 || ahd <= 0 || bhw <= 0 || bhd <= 0) return false;
  const dx = bx - ax;
  const dz = bz - az;
  const ac = Math.cos(ayaw);
  const as = Math.sin(ayaw);
  const bc = Math.cos(byaw);
  const bs = Math.sin(byaw);
  const axes: ReadonlyArray<readonly [number, number]> = [
    [ac, -as],
    [as, ac],
    [bc, -bs],
    [bs, bc],
  ];
  for (let i = 0; i < axes.length; i++) {
    const ux = axes[i][0];
    const uz = axes[i][1];
    const dist = Math.abs(dx * ux + dz * uz);
    const projA = ahw * Math.abs(ac * ux - as * uz) + ahd * Math.abs(as * ux + ac * uz);
    const projB = bhw * Math.abs(bc * ux - bs * uz) + bhd * Math.abs(bs * ux + bc * uz);
    if (dist >= projA + projB) return false;
  }
  return true;
}

export function doServerBuildingsConflict(
  specA: ServerBuildingSpec,
  ax: number,
  ay: number,
  az: number,
  ayaw: number,
  specB: ServerBuildingSpec,
  b: Pick<PlayerBuiltStructureSnapshot, 'x' | 'y' | 'z' | 'yaw' | 'scale'>,
): boolean {
  const catA = specA.collisionCategory ?? 'prop';
  const catB = specB.collisionCategory ?? 'prop';
  const bScaleX = b.scale?.x && b.scale.x > 0 ? b.scale.x : 1;
  const bScaleY = b.scale?.y && b.scale.y > 0 ? b.scale.y : 1;
  const bScaleZ = b.scale?.z && b.scale.z > 0 ? b.scale.z : 1;

  const wA = specA.width ?? 2;
  const dA = specA.depth ?? 2;
  const hA = specA.height ?? 1.5;
  const wB = (specB.width ?? 2) * bScaleX;
  const dB = (specB.depth ?? 2) * bScaleZ;
  const hB = (specB.height ?? 1.5) * bScaleY;

  const sameSpotSq = (ax - b.x) * (ax - b.x) + (ay - b.y) * (ay - b.y) + (az - b.z) * (az - b.z);
  const restingOnTopOfB =
    (catB === 'foundation' || catB === 'floor' || catB === 'house' || specB.id === 'wood-flat-roof' || specB.id === 'stone-flat-roof') &&
    Math.abs(ay - (b.y + (catB === 'house' ? 0.42 : hB))) <= 0.24;

  if (!restingOnTopOfB && sameSpotSq < 0.28 * 0.28) {
    if (
      catA === 'roof_accessory' &&
      catB === 'roof_accessory' &&
      specA.id !== specB.id &&
      specA.roofAssemblyRole !== specB.roofAssemblyRole
    ) {
      return false;
    }
    return true;
  }

  const aMinY = ay + 0.08;
  const aMaxY = ay + Math.max(0.24, hA) - 0.08;
  const bMinY = b.y + 0.08;
  const bMaxY = b.y + Math.max(0.24, hB) - 0.08;
  if (aMaxY <= bMinY + 0.06 || aMinY >= bMaxY - 0.06) {
    return false;
  }

  const hwA = wA * 0.5;
  const hdA = dA * 0.5;
  const hwB = wB * 0.5;
  const hdB = dB * 0.5;

  if (catA === 'roof_accessory') {
    if (catB === 'wall' || catB === 'pillar' || catB === 'floor' || catB === 'foundation' || catB === 'roof') {
      return false;
    }
    if (catB === 'roof_accessory') {
      if (specA.roofAssemblyRole && specB.roofAssemblyRole && specA.roofAssemblyRole !== specB.roofAssemblyRole) {
        return false;
      }
      return serverBoxesOverlap2D(ax, az, Math.max(0.15, hwA - 0.2), Math.max(0.15, hdA - 0.2), ayaw, b.x, b.z, Math.max(0.15, hwB - 0.2), Math.max(0.15, hdB - 0.2), b.yaw);
    }
  }
  if (catB === 'roof_accessory') {
    if (catA === 'roof' || catA === 'wall' || catA === 'pillar' || catA === 'floor' || catA === 'foundation') {
      return false;
    }
  }

  if (catA === 'roof') {
    if (catB === 'wall' || catB === 'pillar') {
      return ay < b.y + hB - 0.65 && serverBoxesOverlap2D(ax, az, Math.max(0.2, hwA - 0.22), Math.max(0.2, hdA - 0.22), ayaw, b.x, b.z, hwB, hdB, b.yaw);
    }
    if (catB === 'floor' || catB === 'foundation') {
      return ay < b.y + hB - 0.22 && serverBoxesOverlap2D(ax, az, Math.max(0.2, hwA - 0.22), Math.max(0.2, hdA - 0.22), ayaw, b.x, b.z, Math.max(0.2, hwB - 0.22), Math.max(0.2, hdB - 0.22), b.yaw);
    }
    if (catB === 'roof') {
      return serverBoxesOverlap2D(ax, az, Math.max(0.2, hwA - 0.24), Math.max(0.2, hdA - 0.24), ayaw, b.x, b.z, Math.max(0.2, hwB - 0.24), Math.max(0.2, hdB - 0.24), b.yaw);
    }
  }

  if (catA === 'wall') {
    if (catB === 'floor' || catB === 'foundation') return ay < b.y + hB - 0.22;
    if (catB === 'roof') {
      return ay + hA > b.y + 0.65 && serverBoxesOverlap2D(ax, az, Math.max(0.15, hwA - 0.12), Math.max(0.08, hdA), ayaw, b.x, b.z, Math.max(0.2, hwB - 0.22), Math.max(0.2, hdB - 0.22), b.yaw);
    }
    if (catB === 'pillar') {
      const cos = Math.cos(ayaw);
      const sin = Math.sin(ayaw);
      const lx = (b.x - ax) * cos - (b.z - az) * sin;
      if (Math.abs(lx) >= Math.max(0.9, hwA - 0.45)) return false;
    }
    if (catB === 'wall') {
      const dirDot = Math.abs(Math.cos(ayaw - b.yaw));
      if (dirDot < 0.35) {
        const ca = Math.cos(ayaw);
        const sa = Math.sin(ayaw);
        const cb = Math.cos(b.yaw);
        const sb = Math.sin(b.yaw);
        const lxOther = (b.x - ax) * ca - (b.z - az) * sa;
        const lxSelf = (ax - b.x) * cb - (az - b.z) * sb;
        if (Math.abs(lxOther) >= Math.max(0.95, hwA - 0.48) || Math.abs(lxSelf) >= Math.max(0.95, hwB - 0.48)) {
          return false;
        }
      }
      return serverBoxesOverlap2D(ax, az, Math.max(0.18, hwA - 0.22), Math.max(0.1, hdA - 0.04), ayaw, b.x, b.z, Math.max(0.18, hwB - 0.22), Math.max(0.1, hdB - 0.04), b.yaw);
    }
  }

  if (catA === 'pillar') {
    if (catB === 'floor' || catB === 'foundation') return ay < b.y + hB - 0.22;
    if (catB === 'wall') {
      const cos = Math.cos(b.yaw);
      const sin = Math.sin(b.yaw);
      const lx = (ax - b.x) * cos - (az - b.z) * sin;
      if (Math.abs(lx) >= Math.max(0.9, hwB - 0.45)) return false;
    }
    if (catB === 'roof') return ay + hA > b.y + 0.65;
  }

  if (catA === 'foundation' || catA === 'floor') {
    if (catB === 'wall' || catB === 'pillar') {
      return ay + hA > b.y + 0.22 && ay < b.y + hB - 0.22 ? Math.hypot(ax - b.x, az - b.z) < 1.2 : false;
    }
    if (catB === 'roof' || catB === 'foundation' || catB === 'floor') {
      return serverBoxesOverlap2D(ax, az, Math.max(0.2, hwA - 0.24), Math.max(0.2, hdA - 0.24), ayaw, b.x, b.z, Math.max(0.2, hwB - 0.24), Math.max(0.2, hdB - 0.24), b.yaw);
    }
  }

  if ((catA === 'stairs' && (catB === 'foundation' || catB === 'floor')) || (catB === 'stairs' && (catA === 'foundation' || catA === 'floor'))) {
    return false;
  }

  if (catA === 'furniture' && (catB === 'foundation' || catB === 'floor' || catB === 'house')) {
    return ay < b.y + (catB === 'house' ? 0.42 : hB) - 0.2;
  }
  if (catB === 'furniture' && (catA === 'foundation' || catA === 'floor' || catA === 'house')) {
    return b.y < ay + (catA === 'house' ? 0.42 : hA) - 0.2;
  }

  return serverBoxesOverlap2D(
    ax,
    az,
    Math.max(0.15, hwA - 0.16),
    Math.max(0.15, hdA - 0.16),
    ayaw,
    b.x,
    b.z,
    Math.max(0.15, hwB - 0.16),
    Math.max(0.15, hdB - 0.16),
    b.yaw,
  );
}

export const SERVER_CROP_SPECS: Record<
  string,
  { seedItemId: string; harvestItemId: string; baseYield: number; seedReturn: number; growthHours: number }
> = {
  wheat: { seedItemId: 'wheat-seeds', harvestItemId: 'wheat', baseYield: 3, seedReturn: 1, growthHours: 6 },
  corn: { seedItemId: 'corn-seeds', harvestItemId: 'corn', baseYield: 3, seedReturn: 1, growthHours: 8 },
  potato: { seedItemId: 'potato-seeds', harvestItemId: 'potato', baseYield: 3, seedReturn: 1, growthHours: 7 },
  carrot: { seedItemId: 'carrot-seeds', harvestItemId: 'carrot', baseYield: 4, seedReturn: 1, growthHours: 5.5 },
  tomato: { seedItemId: 'tomato-seeds', harvestItemId: 'tomato', baseYield: 3, seedReturn: 1, growthHours: 8.5 },
  herb: { seedItemId: 'herb-seeds', harvestItemId: 'medicinal-herb', baseYield: 3, seedReturn: 1, growthHours: 6.5 },
  berry: { seedItemId: 'berry-seeds', harvestItemId: 'berries', baseYield: 4, seedReturn: 1, growthHours: 9 },
};

export interface ServerVillageRepairSpec {
  id: string;
  costs: Array<{ itemId: string; count: number }>;
  xpGain: number;
  reputationGain: number;
  coinsReward: number;
}

export const SERVER_VILLAGE_REPAIRS: Record<string, ServerVillageRepairSpec> = {
  repair_storehouse: {
    id: 'repair_storehouse',
    costs: [
      { itemId: 'wood', count: 8 },
      { itemId: 'stone', count: 4 },
    ],
    xpGain: 75,
    reputationGain: 40,
    coinsReward: 25,
  },
  repair_fence: {
    id: 'repair_fence',
    costs: [
      { itemId: 'wood', count: 6 },
      { itemId: 'fiber', count: 4 },
    ],
    xpGain: 60,
    reputationGain: 30,
    coinsReward: 18,
  },
};

export interface ServerVillageProjectSpec {
  id: string;
  minVillageLevel: number;
  costs: Array<{ itemId: string; count: number }>;
  xpGain: number;
  reputationGain: number;
}

export const SERVER_VILLAGE_PROJECTS: Record<string, ServerVillageProjectSpec> = {
  proj_granary: {
    id: 'proj_granary',
    minVillageLevel: 1,
    costs: [
      { itemId: 'wood', count: 10 },
      { itemId: 'planks', count: 4 },
      { itemId: 'stone', count: 4 },
    ],
    xpGain: 95,
    reputationGain: 50,
  },
  proj_plaza_lanterns: {
    id: 'proj_plaza_lanterns',
    minVillageLevel: 2,
    costs: [
      { itemId: 'wood', count: 6 },
      { itemId: 'iron-ingot', count: 2 },
      { itemId: 'coal', count: 2 },
    ],
    xpGain: 90,
    reputationGain: 45,
  },
  proj_workshop: {
    id: 'proj_workshop',
    minVillageLevel: 2,
    costs: [
      { itemId: 'planks', count: 6 },
      { itemId: 'timber-beam', count: 2 },
      { itemId: 'stone', count: 6 },
    ],
    xpGain: 120,
    reputationGain: 60,
  },
  proj_watchtower: {
    id: 'proj_watchtower',
    minVillageLevel: 3,
    costs: [
      { itemId: 'wood', count: 12 },
      { itemId: 'stone', count: 10 },
      { itemId: 'iron-ingot', count: 3 },
    ],
    xpGain: 155,
    reputationGain: 75,
  },
};

export interface ServerMerchantOfferSpec {
  id: string;
  kind: 'item' | 'animal';
  itemId: string;
  count: number;
  basePriceCoins: number;
  minVillageLevel: number;
}

export const SERVER_MERCHANT_OFFERS: Record<string, ServerMerchantOfferSpec> = {
  'offer-wheat-seeds': { id: 'offer-wheat-seeds', kind: 'item', itemId: 'wheat-seeds', count: 3, basePriceCoins: 10, minVillageLevel: 1 },
  'offer-carrot-seeds': { id: 'offer-carrot-seeds', kind: 'item', itemId: 'carrot-seeds', count: 3, basePriceCoins: 12, minVillageLevel: 1 },
  'offer-potato-seeds': { id: 'offer-potato-seeds', kind: 'item', itemId: 'potato-seeds', count: 3, basePriceCoins: 14, minVillageLevel: 1 },
  'offer-wooden-hoe': { id: 'offer-wooden-hoe', kind: 'item', itemId: 'wooden-hoe', count: 1, basePriceCoins: 18, minVillageLevel: 1 },
  'offer-watering-can': { id: 'offer-watering-can', kind: 'item', itemId: 'watering-can', count: 1, basePriceCoins: 22, minVillageLevel: 1 },
  'offer-animal-feed': { id: 'offer-animal-feed', kind: 'item', itemId: 'animal-feed', count: 4, basePriceCoins: 14, minVillageLevel: 1 },
  'offer-buy-chicken': { id: 'offer-buy-chicken', kind: 'animal', itemId: 'egg', count: 1, basePriceCoins: 42, minVillageLevel: 1 },
  'offer-corn-seeds': { id: 'offer-corn-seeds', kind: 'item', itemId: 'corn-seeds', count: 3, basePriceCoins: 18, minVillageLevel: 2 },
  'offer-tomato-seeds': { id: 'offer-tomato-seeds', kind: 'item', itemId: 'tomato-seeds', count: 3, basePriceCoins: 18, minVillageLevel: 2 },
  'offer-herb-seeds': { id: 'offer-herb-seeds', kind: 'item', itemId: 'herb-seeds', count: 2, basePriceCoins: 22, minVillageLevel: 2 },
  'offer-buy-sheep': { id: 'offer-buy-sheep', kind: 'animal', itemId: 'wool', count: 1, basePriceCoins: 68, minVillageLevel: 2 },
  'offer-hearth-loaf': { id: 'offer-hearth-loaf', kind: 'item', itemId: 'hearth-loaf', count: 2, basePriceCoins: 16, minVillageLevel: 2 },
  'offer-berry-seeds': { id: 'offer-berry-seeds', kind: 'item', itemId: 'berry-seeds', count: 2, basePriceCoins: 24, minVillageLevel: 3 },
  'offer-buy-goat': { id: 'offer-buy-goat', kind: 'animal', itemId: 'milk', count: 1, basePriceCoins: 76, minVillageLevel: 3 },
  'offer-tonic': { id: 'offer-tonic', kind: 'item', itemId: 'apothecary-tonic', count: 1, basePriceCoins: 28, minVillageLevel: 3 },
  'offer-buy-cow': { id: 'offer-buy-cow', kind: 'animal', itemId: 'milk', count: 1, basePriceCoins: 95, minVillageLevel: 4 },
  'offer-iron-ingot': { id: 'offer-iron-ingot', kind: 'item', itemId: 'iron-ingot', count: 2, basePriceCoins: 34, minVillageLevel: 4 },
  'offer-timber-beam': { id: 'offer-timber-beam', kind: 'item', itemId: 'timber-beam', count: 3, basePriceCoins: 28, minVillageLevel: 5 },
  'offer-rope-lead': { id: 'offer-rope-lead', kind: 'item', itemId: 'rope-lead', count: 1, basePriceCoins: 16, minVillageLevel: 1 },
  'offer-saddle': { id: 'offer-saddle', kind: 'item', itemId: 'saddle', count: 1, basePriceCoins: 55, minVillageLevel: 1 },
  'offer-saddlebags': { id: 'offer-saddlebags', kind: 'item', itemId: 'saddlebags', count: 1, basePriceCoins: 52, minVillageLevel: 2 },
  'offer-small-cart': { id: 'offer-small-cart', kind: 'item', itemId: 'small-cart', count: 1, basePriceCoins: 75, minVillageLevel: 2 },
  'offer-medium-cart': { id: 'offer-medium-cart', kind: 'item', itemId: 'medium-cart', count: 1, basePriceCoins: 130, minVillageLevel: 3 },
  'offer-large-wagon': { id: 'offer-large-wagon', kind: 'item', itemId: 'large-wagon', count: 1, basePriceCoins: 210, minVillageLevel: 4 },
  'offer-animal-name-tag': { id: 'offer-animal-name-tag', kind: 'item', itemId: 'animal-name-tag', count: 1, basePriceCoins: 14, minVillageLevel: 1 },
};

export const SERVER_ITEM_SELL_VALUES: Record<string, number> = {
  wheat: 6,
  corn: 8,
  potato: 7,
  carrot: 6,
  tomato: 9,
  berries: 6,
  'medicinal-herb': 8,
  'meadow-herb': 6,
  egg: 8,
  milk: 12,
  cheese: 32,
  wool: 11,
  feathers: 5,
  cornbread: 24,
  'farmstead-stew': 38,
  'hearth-loaf': 14,
  'sun-apple': 5,
  'cooked-meat': 12,
  leather: 14,
  hide: 9,
  wood: 3,
  stone: 4,
};

export interface VillageDevelopmentSyncRecord {
  villageId: string;
  level: number;
  progressXp: number;
  reputationPoints: number;
  completedRepairIds: string[];
  completedProjectIds: string[];
  cropsHarvestedCount: number;
  tradesCompletedCount: number;
  defensesWonCount: number;
}

export interface PlayerBuiltStructureSnapshot {
  id: string;
  blueprintId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale?: { x: number; y: number; z: number };
  gridWidth?: number;
  gridDepth?: number;
  structuralConnections?: string[];
  structureHp: number;
  maxStructureHp: number;
  ownerId: string;
  ownerName: string;
  permissionScope: 'owner' | 'friends' | 'party' | 'everyone';
  createdAtMs: number;
  doorOpen?: boolean;
  storageItems?: Array<{ itemId: string; count: number }>;
  farmStage?: number;
  farmProgress?: number;
  farmSoilPrepared?: boolean;
  farmCropId?: string | null;
  farmWaterLevel?: number;
  farmPlantedAtHours?: number;
}

export interface SyncedTamedAnimalState {
  id: string;
  species: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  variant?: number;
  scale?: number;
  hp: number;
  ownershipState: string;
  ownerPlayerId: string | null;
  riderPlayerId: string | null;
  capacity?: number;
  driverPlayerId?: string | null;
  passengerPlayerIds?: string[];
  seatAssignments?: TransportSeatAssignment[];
  leaderPlayerId: string | null;
  cartId: string | null;
  ageStage: 'young' | 'adult';
  gender: 'male' | 'female';
  maturityProgressHours: number;
  tameProgress: number;
  hasSaddle: boolean;
  hasSaddlebags: boolean;
  hasHalter: boolean;
  hasHarness: boolean;
  stamina?: number;
  exhausted?: boolean;
  packInventory?: Array<{ itemId: string; quantity: number } | null>;
  customName?: string;
  companionCommand?: string;
  priorCompanionCommand?: string;
  guardAnchor?: { x: number; y: number; z: number; radius: number } | null;
  guardTargetAnimalId?: string | null;
}

export interface SyncedCartState {
  id: string;
  sizeClass: 'small' | 'medium' | 'large';
  x: number;
  y: number;
  z: number;
  yaw: number;
  ownerPlayerId: string | null;
  driverPlayerId: string | null;
  capacity?: number;
  passengerPlayerIds?: string[];
  seatAssignments?: TransportSeatAssignment[];
  hitchedAnimalIds: string[];
  inventory: Array<{ itemId: string; quantity: number } | null>;
}

export interface SyncedTetherPostState {
  postId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  ownerPlayerId: string;
  maxAnimals: number;
  createdAt?: number;
}

export interface SyncedWorldLeashState {
  leashId: string;
  animalId: string;
  sourceType: 'PLAYER' | 'ANIMAL' | 'TREE' | 'POST' | 'FENCE' | 'OTHER_VALID_WORLD_ANCHOR';
  sourceEntityId: string;
  attachmentPoint: {
    x: number;
    y: number;
    z: number;
    normalX?: number;
    normalZ?: number;
  };
  ropeLength: number;
  ownerPlayerId: string;
  createdAt: number;
  anchorRadius?: number;
  anchorLabel?: string;
  anchorLabelAr?: string;
}

export interface RoomWorldSnapshotPayload {
  openedChests: string[];
  collectedPickups: string[];
  depletedResources: Array<{ id: string; usesRemaining: number; regenAtMs: number }>;
  doors: Array<{ id: string; isOpen: boolean }>;
  placedBeds: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    ownerId: string;
  }>;
  placedStations?: Array<{
    id: string;
    stationType: 'crafting_table' | 'furnace';
    x: number;
    y: number;
    z: number;
    yaw: number;
    ownerId: string;
  }>;
  playerBuildings?: PlayerBuiltStructureSnapshot[];
  villagesDev?: VillageDevelopmentSyncRecord[];
  tamedAnimals?: SyncedTamedAnimalState[];
  carts?: SyncedCartState[];
  tetherPosts?: SyncedTetherPostState[];
  activeLeashes?: SyncedWorldLeashState[];
  droppedItems: Array<{
    id: string;
    itemId: string;
    count: number;
    label: string;
    x: number;
    y: number;
    z: number;
    droppedBy: string;
  }>;
  quests: Array<{
    questId: string;
    status: string;
    stepIndex: number;
    updatedBy: string;
    scope?: QuestScope;
  }>;
  coopQuests?: CoopQuestStateRecord[];
  bossEncounters?: BossEncounterState[];
  discoveredLandmarks: string[];
  deadEntities: Array<{ id: string; kind: SyncedEntityKind }>;
  entityStates?: WorldEntitySnapshot[];
  containers?: RoomContainerState[];
  buildingStates?: RoomBuildingState[];
  questObjects?: RoomQuestObjectState[];
  worldHours?: number;
  dayCount?: number;
  weather?: string;
  worldTime?: AuthoritativeWorldTimeState;
  worldWeather?: AuthoritativeWorldWeatherState;
  worldSettings?: AuthoritativeWorldSettings;
  worldSettingsPermission?: WorldSettingsPermission;
  serverTimestamp?: number;
  playerPosition?: { x: number; y: number; z: number; yaw: number };
  playerVitals?: AuthoritativePlayerVitals;
  playerStatistics?: PlayerStatisticsRecord;
  ammoCount?: number;
  coins?: number;
  xp?: number;
  level?: number;
  xpToNextLevel?: number;
  inventoryItemIds?: string[];
  itemCounts?: Record<string, number>;
  equippedWeaponId?: string | null;
  partyState?: PartyStateSnapshot;
}

/**
 * Core multiplayer message types required across client WebSocket & Durable Object room server.
 */
export const CLIENT_MESSAGE_TYPES = [
  'CONNECT',
  'DISCONNECT',
  'PING',
  'PONG',
  'JOIN_ROOM',
  'LEAVE_ROOM',
  'PLAYER_STATE',
  'GAME_EVENT',
  'ENTITY_SYNC',
  'ROOM_CHAT',
  'PLAYER_REPORT',
  'READY',
  'START_GAME',
  'KICK_PLAYER',
  'TRANSFER_HOST',
  'UPDATE_ROOM_SETTINGS',
  'WORLD_SETTINGS_UPDATE',
  'ENEMY_ATTACK_PLAYER',
  'REPAIR_WEAPONS',
  'CLOSE_ROOM',
  'PARTY_CREATE',
  'PARTY_INVITE',
  'PARTY_ACCEPT_INVITE',
  'PARTY_DECLINE_INVITE',
  'PARTY_LEAVE',
  'PARTY_KICK',
  'PARTY_TRANSFER_LEADER',
  'PARTY_SET_READY',
  'PARTY_START_OBJECTIVE',
  'PARTY_CANCEL_OBJECTIVE',
  'COOP_QUEST_START',
  'COOP_QUEST_COMPLETE',
] as const;

export type ClientMessageType = (typeof CLIENT_MESSAGE_TYPES)[number];

export const ALLOWED_WEAPON_IDS = new Set<string>([
  'ranger-sword',
  'wooden-sword',
  'iron-sword',
  'steel-sword',
  'copper-sword',
  'silver-sword',
  'stone-club',
  'woodland-axe',
  'battle-axe',
  'hunter-bow',
  'crossbow',
  'spear',
  'bronze-spear',
  'hunter-knife',
]);

export function isAllowedMultiplayerWeaponId(weaponId: string): boolean {
  return ALLOWED_WEAPON_IDS.has(weaponId);
}

export const ALLOWED_ATTACK_ANIM_TYPES = new Set<string>([
  'melee_slash',
  'heavy_chop',
  'bow_shot',
  'spear_thrust',
  'knife_slash',
  'unarmed_punch',
]);

export function generateNetworkEntityId(playerId: string): string {
  return `ent_${playerId}`;
}

export const SERVER_MESSAGE_TYPES = [
  'CONNECT',
  'DISCONNECT',
  'PING',
  'PONG',
  'JOIN_ROOM',
  'LEAVE_ROOM',
  'PLAYER_STATE',
  'PLAYER_VITALS',
  'PROGRESSION_UPDATED',
  'POSITION_CORRECTION',
  'GAME_EVENT',
  'ENTITY_SYNC',
  'WORLD_SNAPSHOT',
  'WORLD_TIME_CHANGED',
  'WORLD_DAY_CHANGED',
  'WORLD_TIME_SCALE_CHANGED',
  'WORLD_WEATHER_CHANGED',
  'WORLD_WEATHER_INTENSITY_CHANGED',
  'WORLD_SETTINGS_UPDATED',
  'ROOM_CHAT',
  'CHAT_HISTORY',
  'REPORT_ACK',
  'READY',
  'START_GAME',
  'KICK_PLAYER',
  'TRANSFER_HOST',
  'UPDATE_ROOM_SETTINGS',
  'CLOSE_ROOM',
  'ROOM_STATE',
  'HOST_TRANSFERRED',
  'PLAYER_KICKED',
  'ROOM_CLOSED',
  'PARTY_STATE',
  'PARTY_INVITE_RECEIVED',
  'PARTY_OBJECTIVE_UPDATED',
  'PARTY_OBJECTIVE_COMPLETED',
  'COOP_QUEST_UPDATED',
  'BOSS_STATE_UPDATED',
  'LOOT_GRANTED',
  'ERROR',
] as const;

export type ServerMessageType = (typeof SERVER_MESSAGE_TYPES)[number];

export interface PlayerNetworkState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  aimYaw?: number;
  pitch?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  movementState?: 'idle' | 'walking' | 'running' | 'jumping' | 'falling';
  animState?: string;
  sprinting?: boolean;
  jumping?: boolean;
  crouching?: boolean;
  grounded?: boolean;
  weaponId?: string | null;
  bowCharging?: boolean;
  bowCharge?: number;
  shooting?: boolean;
  reloading?: boolean;
  characterId?: string;
  mountedAnimalId?: string | null;
  mountPose?: 'riding' | 'cart' | null;
  drivenCartId?: string | null;
  mountSeatIndex?: number | null;
  mountRole?: TransportSeatRole | null;
  seq?: number;
  // Server-stamped authoritative fields (stripped/rejected if sent by clients)
  networkEntityId?: string;
  health?: number;
  maxHealth?: number;
  isDead?: boolean;
  serverTime?: number;
}

export interface AuthoritativePlayerVitals {
  playerId: string;
  networkEntityId: string;
  health: number;
  maxHealth: number;
  isDead: boolean;
  reviveAtMs?: number | null;
}

export interface PositionCorrectionPayload {
  x: number;
  y: number;
  z: number;
  yaw: number;
  seq?: number;
  reason: string;
}

export interface NetworkPlayerRecord {
  playerId: string;
  publicProfileId?: string;
  networkEntityId?: string;
  displayName: string;
  playerTag?: string;
  avatarColor?: string;
  avatar?: AvatarConfig;
  characterId?: string;
  isHost: boolean;
  isReady: boolean;
  pingMs?: number | null;
  connectionQuality?: ConnectionQuality;
  joinedAt: number;
  lastSeenAt: number;
  disconnectedAt?: number | null;
  level?: number;
  partyId?: string | null;
  health?: number;
  maxHealth?: number;
  isDead?: boolean;
  state?: PlayerNetworkState;
}

export interface AuthoritativeWorldSettings {
  worldType: WorldType;
  difficulty: DifficultyLevel;
  pvpEnabled: boolean;
  friendlyFire?: boolean;
  staminaUnlimited: boolean;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
}

export interface RoomGameState {
  seed: number;
  worldName: string;
  worldType: WorldType;
  difficulty: DifficultyLevel;
  privacy: RoomPrivacy;
  isPrivate: boolean;
  allowFriends: boolean;
  requireAllReady: boolean;
  worldSettingsPermission?: WorldSettingsPermission;
  worldSettings?: AuthoritativeWorldSettings;
  locked: boolean;
  hasPassword: boolean;
  startedAt: number | null;
  tick: number;
}

export interface AuthoritativeRoomSnapshot {
  roomId: string;
  roomCode: string;
  roomName: string;
  gameVersion?: string;
  hostId: string;
  hostName: string;
  players: NetworkPlayerRecord[];
  maxPlayers: number;
  status: RoomStatus;
  hasEnteredWorld?: boolean;
  gameState: RoomGameState;
  createdAt: number;
  lastActivityAt?: number;
  lastPlayerJoinedAt?: number | null;
  lastPlayerLeftAt?: number | null;
  expiresAt?: number;
  worldTime?: AuthoritativeWorldTimeState;
  worldWeather?: AuthoritativeWorldWeatherState;
  serverTimestamp?: number;
}

export interface NetworkEnvelope<
  TPayload = unknown,
  TType extends string = ServerMessageType | ClientMessageType,
> {
  v: number;
  type: TType;
  roomId: string;
  playerId: string;
  timestamp: number;
  seq?: number;
  payload?: TPayload;
}

export interface JoinRoomPayload {
  displayName: string;
  characterId?: string;
  gameVersion?: string;
  token?: string;
}

export interface ReadyPayload {
  ready: boolean;
}

export interface KickPlayerPayload {
  targetPlayerId: string;
}

export interface TransferHostPayload {
  targetPlayerId: string;
}

export interface UpdateRoomSettingsPayload {
  requireAllReady?: boolean;
  friendlyFire?: boolean;
}

export interface HostTransferredPayload {
  previousHostId: string;
  newHostId: string;
  newHostName: string;
}

export interface PlayerKickedPayload {
  targetPlayerId: string;
  targetDisplayName: string;
  kickedBy: string;
}

export interface RoomClosedPayload {
  reason: string;
  closedBy: string;
}

export interface MultiplayerInviteRecord {
  inviteId: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  gameVersion?: string;
  partyId?: string;
  fromPlayerId: string;
  fromPublicProfileId?: string;
  fromPlayerName: string;
  fromPlayerTag?: string;
  fromAvatar?: AvatarConfig;
  toPublicProfileId?: string;
  toPlayerName: string;
  worldType: WorldType;
  playerCount: number;
  maxPlayers: number;
  sentAt: number;
}

export interface GameEventPayload {
  event: string;
  data?: Record<string, string | number | boolean | null>;
}

export interface RoomChatMessage {
  id: string;
  playerId: string;
  publicProfileId?: string;
  playerName: string;
  playerTag?: string;
  avatar?: AvatarConfig;
  message: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface RoomChatSendPayload {
  message: string;
}

export interface ChatHistoryPayload {
  messages: RoomChatMessage[];
}

export const ALLOWED_REPORT_REASONS = [
  'spam',
  'harassment',
  'cheating',
  'inappropriate_name',
  'inappropriate_profile',
  'other',
] as const;

export type PlayerReportReason = (typeof ALLOWED_REPORT_REASONS)[number];

export interface PlayerReportPayload {
  targetPlayerId: string;
  reason: PlayerReportReason;
  details?: string;
}

export interface ReportAckPayload {
  reportId: string;
  targetPlayerId: string;
  reason: PlayerReportReason;
  timestamp: number;
}

export interface ErrorPayload {
  code: string;
  message: string;
  hostVersion?: string;
  clientVersion?: string;
}

export const CLIENT_COORDINATE_EVENTS = new Set<string>([
  'COMBAT_HIT',
  'ARROW_FIRED',
  'PROJECTILE_HIT',
  'PLAYER_COLLECTED_RESOURCE',
  'ITEM_DROPPED',
  'ITEM_PICKED_UP',
  'DOOR_OPENED',
  'DOOR_CLOSED',
  'CHEST_OPENED',
  'BED_PLACED',
  'BED_USED',
  'STATION_PLACED',
  'QUEST_UPDATED',
  'CONTAINER_UPDATED',
  'BUILDING_UPDATED',
  'QUEST_OBJECT_UPDATED',
  'COOP_OBJECTIVE_PROGRESS',
  'WORLD_EVENT',
  'PLAYER_BUILD_PLACE',
  'PLAYER_BUILD_UPGRADE',
  'PLAYER_BUILD_REPAIR',
  'PLAYER_BUILD_DEMOLISH',
  'PLAYER_BUILD_PERMS',
  'PLAYER_STORAGE_TRANSFER',
  'PLAYER_FARM_TILL',
  'PLAYER_FARM_PLANT',
  'PLAYER_FARM_WATER',
  'PLAYER_FARM_HARVEST',
  'VILLAGE_REPAIR',
  'VILLAGE_PROJECT',
  'VILLAGE_DEFENSE_WON',
  'MERCHANT_BUY',
  'MERCHANT_SELL',
  'ANIMAL_CLAIM',
  'ANIMAL_FEED',
  'ANIMAL_RENAME',
  'ANIMAL_MOUNT_LOCK',
  'ANIMAL_LEASH_LOCK',
  'ANIMAL_TETHER_ANCHOR',
  'ANIMAL_CARAVAN_LINK',
  'ANIMAL_CARAVAN_DISBAND',
  'ANIMAL_UNLEASH_ONE',
  'ANIMAL_RELEASE_ALL',
  'TETHER_POST_PLACE',
  'TETHER_POST_REMOVE',
  'ANIMAL_EQUIP_GEAR',
  'CART_DEPLOY',
  'CART_PACK',
  'CART_HITCH',
  'CART_DRIVER_LOCK',
  'TRANSPORT_CARGO_TRANSFER',
  'MOUNT_REQUEST',
  'DISMOUNT_REQUEST',
  'CART_ENTER_REQUEST',
  'CART_EXIT_REQUEST',
  'TRANSPORT_VEHICLE_SYNC',
  'DOG_COMMAND',
  'COMPANION_COMBAT_HIT',
  'COMPANION_DAMAGED',
]);

export const SERVER_ONLY_GAME_EVENTS = new Set<string>([
  'NPC_DAMAGED',
  'NPC_DIED',
  'ANIMAL_DAMAGED',
  'ANIMAL_DIED',
  'ENEMY_DAMAGED',
  'ENEMY_DIED',
  'PLAYER_DIED',
  'LOOT_GRANTED',
  'BOSS_STATE_UPDATED',
  'COOP_QUEST_UPDATED',
  'MOUNT_ACCEPTED',
  'MOUNT_REJECTED',
  'ANIMAL_RENAME_REJECTED',
  'DRIVER_CHANGED',
  'PASSENGER_JOINED',
  'PASSENGER_LEFT',
  'CART_ENTERED',
  'CART_EXITED',
  'CART_DRIVER_CHANGED',
  'CART_ATTACHMENT_CHANGED',
]);

export const ALLOWED_GAME_EVENTS = new Set<string>([
  'player:emote',
  'player:chat',
  'player:attack',
  'player:shoot',
  'player:damage-taken',
  'player:respawn',
  'player:interact',
  'player:character',
  'world:ping-marker',
  'world:time-sync-request',
  'ITEM_USED',
  'NPC_DIALOGUE_STATE',
  ...CLIENT_COORDINATE_EVENTS,
  ...SERVER_ONLY_GAME_EVENTS,
]);

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const ROOM_CODE_RE = /^[A-Z0-9-]{4,16}$/;
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{6,64}$/;

export function isValidRoomId(value: unknown): value is string {
  return typeof value === 'string' && ROOM_ID_RE.test(value);
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === 'string' && ROOM_CODE_RE.test(value.trim().toUpperCase());
}

export function isValidPlayerId(value: unknown): value is string {
  return typeof value === 'string' && PLAYER_ID_RE.test(value);
}

export function sanitizeDisplayName(value: unknown, fallback = 'Adventurer'): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, MAX_PLAYER_NAME_LENGTH) : fallback;
}

export function sanitizeRoomName(value: unknown, fallback = 'Adventure Room'): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, MAX_ROOM_NAME_LENGTH) : fallback;
}

export function isValidClientMessageType(value: unknown): value is ClientMessageType {
  return (
    typeof value === 'string' &&
    (CLIENT_MESSAGE_TYPES as readonly string[]).includes(value)
  );
}

export const FORBIDDEN_CLIENT_AUTHORITY_KEYS = new Set<string>([
  'health',
  'maxHealth',
  'isDead',
  'reviveAtMs',
  'networkEntityId',
  'serverTime',
  'inventory',
  'inventoryItemIds',
  'itemCounts',
  'ammoCount',
  'equippedWeaponId',
  'claimedRewardIds',
  'items',
  'coins',
  'currency',
  'gold',
  'balance',
  'damage',
  'seed',
  'worldSeed',
  'worldType',
  'gameMode',
  'difficulty',
  'worldSettings',
  'pvpEnabled',
  'staminaUnlimited',
  'isHost',
  'hostId',
  'hostPlayerId',
  'coHostIds',
  'isCoHost',
  'role',
  'roles',
  'permissions',
  'xp',
  'level',
  'xpToNextLevel',
]);

export function findForbiddenAuthorityKey(
  obj: unknown,
  allowedKeys?: ReadonlySet<string>,
): string | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (allowedKeys?.has(key)) continue;
    if (FORBIDDEN_CLIENT_AUTHORITY_KEYS.has(key)) {
      return key;
    }
  }
  return null;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseCorePlayerMotionFields(
  obj: Record<string, unknown>,
): { ok: true; state: PlayerNetworkState } | { ok: false; reason: string } {
  const { x, y, z, yaw } = obj;
  if (
    typeof x !== 'number' ||
    !Number.isFinite(x) ||
    typeof y !== 'number' ||
    !Number.isFinite(y) ||
    typeof z !== 'number' ||
    !Number.isFinite(z) ||
    typeof yaw !== 'number' ||
    !Number.isFinite(yaw)
  ) {
    return { ok: false, reason: 'PLAYER_STATE requires finite numeric x, y, z, yaw.' };
  }

  if (Math.abs(x) > MAX_PLAYABLE_COORD || Math.abs(z) > MAX_PLAYABLE_COORD) {
    return { ok: false, reason: 'PLAYER_STATE coordinates exceed world bounds.' };
  }
  if (y < -200 || y > 1200) {
    return { ok: false, reason: 'PLAYER_STATE elevation exceeds world bounds.' };
  }

  const state: PlayerNetworkState = {
    x: round3(x),
    y: round3(y),
    z: round3(z),
    yaw: round3(yaw),
  };

  if (typeof obj.aimYaw === 'number' && Number.isFinite(obj.aimYaw)) {
    state.aimYaw = round3(Math.max(-Math.PI * 2, Math.min(Math.PI * 2, obj.aimYaw)));
  }
  if (typeof obj.pitch === 'number' && Number.isFinite(obj.pitch)) {
    state.pitch = round3(Math.max(-Math.PI, Math.min(Math.PI, obj.pitch)));
  }
  if (typeof obj.vx === 'number' && Number.isFinite(obj.vx)) {
    state.vx = round2(Math.max(-60, Math.min(60, obj.vx)));
  }
  if (typeof obj.vy === 'number' && Number.isFinite(obj.vy)) {
    state.vy = round2(Math.max(-80, Math.min(80, obj.vy)));
  }
  if (typeof obj.vz === 'number' && Number.isFinite(obj.vz)) {
    state.vz = round2(Math.max(-60, Math.min(60, obj.vz)));
  }
  if (
    obj.movementState === 'idle' ||
    obj.movementState === 'walking' ||
    obj.movementState === 'running' ||
    obj.movementState === 'jumping' ||
    obj.movementState === 'falling'
  ) {
    state.movementState = obj.movementState;
  }
  if (typeof obj.animState === 'string' && ALLOWED_ATTACK_ANIM_TYPES.has(obj.animState)) {
    state.animState = obj.animState;
  }
  if (typeof obj.sprinting === 'boolean') {
    state.sprinting = obj.sprinting;
  }
  if (typeof obj.jumping === 'boolean') {
    state.jumping = obj.jumping;
  }
  if (typeof obj.crouching === 'boolean') {
    state.crouching = obj.crouching;
  }
  if (typeof obj.grounded === 'boolean') {
    state.grounded = obj.grounded;
  }
  if (obj.weaponId === null) {
    state.weaponId = null;
  } else if (typeof obj.weaponId === 'string') {
    if (!isAllowedMultiplayerWeaponId(obj.weaponId)) {
      return { ok: false, reason: `Unknown weaponId "${obj.weaponId}".` };
    }
    state.weaponId = obj.weaponId;
  }
  if (typeof obj.bowCharging === 'boolean') {
    state.bowCharging = obj.bowCharging;
  }
  if (typeof obj.bowCharge === 'number' && Number.isFinite(obj.bowCharge)) {
    state.bowCharge = round2(Math.max(0, Math.min(1, obj.bowCharge)));
  }
  if (typeof obj.shooting === 'boolean') {
    state.shooting = obj.shooting;
  }
  if (typeof obj.reloading === 'boolean') {
    state.reloading = obj.reloading;
  }
  if (obj.characterId !== undefined) {
    if (!isValidCharacterId(obj.characterId)) {
      return { ok: false, reason: 'Unknown characterId.' };
    }
    state.characterId = obj.characterId;
  }
  if (obj.mountedAnimalId === null) {
    state.mountedAnimalId = null;
  } else if (typeof obj.mountedAnimalId === 'string') {
    const cleanMount = obj.mountedAnimalId.trim().slice(0, 80);
    if (cleanMount.length > 0) {
      state.mountedAnimalId = cleanMount;
    }
  }
  if (obj.mountPose === null || obj.mountPose === 'riding' || obj.mountPose === 'cart') {
    state.mountPose = obj.mountPose;
  }
  if (obj.drivenCartId === null) {
    state.drivenCartId = null;
  } else if (typeof obj.drivenCartId === 'string') {
    const cleanCart = obj.drivenCartId.trim().slice(0, 80);
    if (cleanCart.length > 0) {
      state.drivenCartId = cleanCart;
    }
  }
  if (obj.mountSeatIndex === null) {
    state.mountSeatIndex = null;
  } else if (
    typeof obj.mountSeatIndex === 'number' &&
    Number.isInteger(obj.mountSeatIndex) &&
    obj.mountSeatIndex >= 0 &&
    obj.mountSeatIndex <= 7
  ) {
    state.mountSeatIndex = obj.mountSeatIndex;
  }
  if (
    obj.mountRole === null ||
    obj.mountRole === 'driver' ||
    obj.mountRole === 'passenger'
  ) {
    state.mountRole = obj.mountRole;
  }
  if (typeof obj.seq === 'number' && Number.isInteger(obj.seq) && obj.seq >= 0) {
    state.seq = obj.seq;
  }

  return { ok: true, state };
}

/**
 * Validates an untrusted client-sent PLAYER_STATE payload.
 * Rejects any forbidden server-authoritative fields.
 */
export function validatePlayerStatePayload(
  raw: unknown,
): { ok: true; state: PlayerNetworkState } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'PLAYER_STATE payload must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_CLIENT_AUTHORITY_KEYS.has(key)) {
      return {
        ok: false,
        reason: `Client cannot modify authoritative field "${key}".`,
      };
    }
  }
  return parseCorePlayerMotionFields(obj);
}

/**
 * Parses a server-relayed PLAYER_STATE payload on the receiving client,
 * preserving server-stamped authoritative vitals & entity identity.
 */
export function parseRelayedPlayerStatePayload(
  raw: unknown,
): { ok: true; state: PlayerNetworkState } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'PLAYER_STATE payload must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  const core = parseCorePlayerMotionFields(obj);
  if (!core.ok) return core;

  if (typeof obj.networkEntityId === 'string' && obj.networkEntityId.length > 0) {
    core.state.networkEntityId = obj.networkEntityId;
  }
  if (typeof obj.health === 'number' && Number.isFinite(obj.health)) {
    core.state.health = Math.max(0, Math.round(obj.health));
  }
  if (typeof obj.maxHealth === 'number' && Number.isFinite(obj.maxHealth)) {
    core.state.maxHealth = Math.max(1, Math.round(obj.maxHealth));
  }
  if (typeof obj.isDead === 'boolean') {
    core.state.isDead = obj.isDead;
  }
  if (typeof obj.serverTime === 'number' && Number.isFinite(obj.serverTime)) {
    core.state.serverTime = obj.serverTime;
  }
  return core;
}

const COORDINATE_DATA_KEYS = new Set<string>([
  'x',
  'y',
  'z',
  'originX',
  'originY',
  'originZ',
  'dirX',
  'dirY',
  'dirZ',
  'yaw',
]);

export function validateGameEventPayload(
  raw: unknown,
  allowServerBroadcastFields = false,
): { ok: true; payload: GameEventPayload } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'GAME_EVENT payload must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.event !== 'string' ||
    obj.event.length === 0 ||
    obj.event.length > MAX_GAME_EVENT_NAME_LENGTH ||
    !ALLOWED_GAME_EVENTS.has(obj.event)
  ) {
    return { ok: false, reason: 'Unsupported or invalid GAME_EVENT name.' };
  }

  if (!allowServerBroadcastFields && SERVER_ONLY_GAME_EVENTS.has(obj.event)) {
    return {
      ok: false,
      reason: `Event "${obj.event}" is server-authoritative and cannot be emitted directly by clients.`,
    };
  }

  const allowsCoords = allowServerBroadcastFields || CLIENT_COORDINATE_EVENTS.has(obj.event);
  const sanitizedData: Record<string, string | number | boolean | null> = {};
  if (obj.data !== undefined) {
    if (!obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) {
      return { ok: false, reason: 'GAME_EVENT data must be a flat record.' };
    }
    const maxEntries = allowServerBroadcastFields ? 24 : 18;
    const maxStringLen = allowServerBroadcastFields ? 1024 : 160;
    const entries = Object.entries(obj.data as Record<string, unknown>).slice(0, maxEntries);
    for (const [key, val] of entries) {
      if (key.length === 0 || key.length > 32) continue;
      if (!allowServerBroadcastFields) {
        const allowBuildingHealth = obj.event === 'BUILDING_UPDATED' && key === 'health';
        if (!allowBuildingHealth && (FORBIDDEN_CLIENT_AUTHORITY_KEYS.has(key) || key === 'position')) {
          return {
            ok: false,
            reason: `Client cannot supply authoritative gameplay field "${key}" in GAME_EVENT.`,
          };
        }
        if (!allowsCoords && COORDINATE_DATA_KEYS.has(key)) {
          return {
            ok: false,
            reason: `Client cannot supply coordinate field "${key}" in "${obj.event}".`,
          };
        }
      }
      if (typeof val === 'string') {
        sanitizedData[key] = val.slice(0, maxStringLen);
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        if (
          (key === 'x' || key === 'z' || key === 'originX' || key === 'originZ') &&
          Math.abs(val) > MAX_PLAYABLE_COORD
        ) {
          return {
            ok: false,
            reason: `Coordinate "${key}" exceeds world bounds.`,
          };
        }
        if ((key === 'y' || key === 'originY') && (val < -200 || val > 1200)) {
          return {
            ok: false,
            reason: `Elevation "${key}" exceeds world bounds.`,
          };
        }
        sanitizedData[key] = round3(val);
      } else if (typeof val === 'boolean' || val === null) {
        sanitizedData[key] = val;
      }
    }
  }

  if (obj.event === 'player:character' && !isValidCharacterId(sanitizedData.characterId)) {
    return {
      ok: false,
      reason: 'player:character requires a valid characterId.',
    };
  }

  return {
    ok: true,
    payload: {
      event: obj.event,
      data: sanitizedData,
    },
  };
}

export function validateEntitySyncBatchPayload(
  raw: unknown,
): { ok: true; payload: EntitySyncBatchPayload } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'ENTITY_SYNC payload must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.entities)) {
    return { ok: false, reason: 'ENTITY_SYNC requires an entities array.' };
  }
  if (obj.entities.length > 22) {
    return { ok: false, reason: 'ENTITY_SYNC batch exceeds maximum entity count (22).' };
  }

  const sanitized: SyncedEntityDelta[] = [];
  for (const item of obj.entities) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      rec.id.length === 0 ||
      rec.id.length > 64 ||
      (rec.kind !== 'npc' && rec.kind !== 'animal' && rec.kind !== 'enemy') ||
      typeof rec.archetype !== 'string' ||
      rec.archetype.length === 0 ||
      rec.archetype.length > 32 ||
      typeof rec.x !== 'number' ||
      !Number.isFinite(rec.x) ||
      typeof rec.y !== 'number' ||
      !Number.isFinite(rec.y) ||
      typeof rec.z !== 'number' ||
      !Number.isFinite(rec.z) ||
      typeof rec.yaw !== 'number' ||
      !Number.isFinite(rec.yaw) ||
      typeof rec.state !== 'string' ||
      rec.state.length === 0 ||
      rec.state.length > 24
    ) {
      return { ok: false, reason: 'Invalid entity delta entry in ENTITY_SYNC.' };
    }
    if (
      Math.abs(rec.x) > MAX_PLAYABLE_COORD ||
      Math.abs(rec.z) > MAX_PLAYABLE_COORD ||
      rec.y < -200 ||
      rec.y > 1200
    ) {
      continue;
    }

    const delta: SyncedEntityDelta = {
      id: rec.id,
      kind: rec.kind,
      archetype: rec.archetype,
      x: round2(rec.x),
      y: round2(rec.y),
      z: round2(rec.z),
      yaw: round2(rec.yaw),
      state: rec.state,
    };
    if (typeof rec.tx === 'number' && Number.isFinite(rec.tx)) {
      delta.tx = round2(rec.tx);
    }
    if (typeof rec.tz === 'number' && Number.isFinite(rec.tz)) {
      delta.tz = round2(rec.tz);
    }
    if (typeof rec.vx === 'number' && Number.isFinite(rec.vx)) {
      delta.vx = Math.max(-60, Math.min(60, round2(rec.vx)));
    }
    if (typeof rec.vz === 'number' && Number.isFinite(rec.vz)) {
      delta.vz = Math.max(-60, Math.min(60, round2(rec.vz)));
    }
    if (typeof rec.animState === 'string' && rec.animState.length > 0 && rec.animState.length <= 24) {
      delta.animState = rec.animState;
    }
    if (typeof rec.grounded === 'boolean') {
      delta.grounded = rec.grounded;
    }
    if (typeof rec.hp === 'number' && Number.isFinite(rec.hp)) {
      delta.hp = Math.max(0, Math.round(rec.hp));
    }
    if (typeof rec.maxHp === 'number' && Number.isFinite(rec.maxHp)) {
      delta.maxHp = Math.max(1, Math.round(rec.maxHp));
    }
    if (typeof rec.isDead === 'boolean') {
      delta.isDead = rec.isDead;
    }
    if (typeof rec.targetPlayerId === 'string' && isValidPlayerId(rec.targetPlayerId)) {
      delta.targetPlayerId = rec.targetPlayerId;
    }
    if (typeof rec.isBoss === 'boolean') {
      delta.isBoss = rec.isBoss;
    }
    if (typeof rec.bossPhase === 'number' && Number.isFinite(rec.bossPhase)) {
      delta.bossPhase = Math.max(1, Math.min(4, Math.round(rec.bossPhase)));
    }
    if (typeof rec.attackState === 'string' && rec.attackState.length > 0 && rec.attackState.length <= 24) {
      delta.attackState = rec.attackState;
    }
    if (rec.dialogueState === 'idle' || rec.dialogueState === 'talking') {
      delta.dialogueState = rec.dialogueState;
    }
    if (typeof rec.dialoguePlayerId === 'string' && isValidPlayerId(rec.dialoguePlayerId)) {
      delta.dialoguePlayerId = rec.dialoguePlayerId;
    }
    if (typeof rec.questState === 'string' && rec.questState.length > 0 && rec.questState.length <= 24) {
      delta.questState = rec.questState;
    }
    if (typeof rec.schedulePeriod === 'string' && rec.schedulePeriod.length > 0 && rec.schedulePeriod.length <= 16) {
      delta.schedulePeriod = rec.schedulePeriod;
    }
    if (typeof rec.worldId === 'string' && rec.worldId.length > 0 && rec.worldId.length <= 32) {
      delta.worldId = rec.worldId;
    }
    if (typeof rec.chunkId === 'string' && rec.chunkId.length > 0 && rec.chunkId.length <= 32) {
      delta.chunkId = rec.chunkId;
    }
    if (typeof rec.alive === 'boolean') {
      delta.alive = rec.alive;
    }
    if (typeof rec.loaded === 'boolean') {
      delta.loaded = rec.loaded;
    }
    if (rec.customName === null) {
      delta.customName = null;
    } else if (typeof rec.customName === 'string') {
      const cleanName = sanitizePersistedAnimalName(rec.customName);
      if (cleanName) {
        delta.customName = cleanName;
      }
    }
    if (
      rec.ownershipState === 'wild' ||
      rec.ownershipState === 'tamed' ||
      rec.ownershipState === 'owned' ||
      rec.ownershipState === 'being_led' ||
      rec.ownershipState === 'mounted' ||
      rec.ownershipState === 'pulling_cart'
    ) {
      delta.ownershipState = rec.ownershipState;
    }
    if (rec.ownerPlayerId === null) {
      delta.ownerPlayerId = null;
    } else if (typeof rec.ownerPlayerId === 'string' && isValidPlayerId(rec.ownerPlayerId)) {
      delta.ownerPlayerId = rec.ownerPlayerId;
    }
    if (
      rec.companionCommand === 'none' ||
      rec.companionCommand === 'follow' ||
      rec.companionCommand === 'stay' ||
      rec.companionCommand === 'sit' ||
      rec.companionCommand === 'guard_location' ||
      rec.companionCommand === 'guard_animals' ||
      rec.companionCommand === 'attack_target'
    ) {
      delta.companionCommand = rec.companionCommand;
    }
    if (
      rec.priorCompanionCommand === 'follow' ||
      rec.priorCompanionCommand === 'stay' ||
      rec.priorCompanionCommand === 'sit' ||
      rec.priorCompanionCommand === 'guard_location' ||
      rec.priorCompanionCommand === 'guard_animals'
    ) {
      delta.priorCompanionCommand = rec.priorCompanionCommand;
    }
    if (rec.guardAnchor === null) {
      delta.guardAnchor = null;
    } else if (rec.guardAnchor && typeof rec.guardAnchor === 'object' && !Array.isArray(rec.guardAnchor)) {
      const ga = rec.guardAnchor as Record<string, unknown>;
      if (
        typeof ga.x === 'number' &&
        Number.isFinite(ga.x) &&
        typeof ga.y === 'number' &&
        Number.isFinite(ga.y) &&
        typeof ga.z === 'number' &&
        Number.isFinite(ga.z) &&
        typeof ga.radius === 'number' &&
        Number.isFinite(ga.radius)
      ) {
        delta.guardAnchor = {
          x: round2(ga.x),
          y: round2(ga.y),
          z: round2(ga.z),
          radius: Math.max(4, Math.min(40, round2(ga.radius))),
        };
      }
    }
    if (rec.guardTargetAnimalId === null) {
      delta.guardTargetAnimalId = null;
    } else if (
      typeof rec.guardTargetAnimalId === 'string' &&
      rec.guardTargetAnimalId.length > 0 &&
      rec.guardTargetAnimalId.length <= 64
    ) {
      delta.guardTargetAnimalId = rec.guardTargetAnimalId;
    }
    if (rec.questTarget && typeof rec.questTarget === 'object' && !Array.isArray(rec.questTarget)) {
      const qt = rec.questTarget as Record<string, unknown>;
      if (
        typeof qt.questId === 'string' &&
        qt.questId.length > 0 &&
        qt.questId.length <= 64 &&
        typeof qt.objectiveId === 'string' &&
        qt.objectiveId.length > 0 &&
        qt.objectiveId.length <= 64 &&
        typeof qt.lifecycle === 'string' &&
        qt.lifecycle.length > 0 &&
        qt.lifecycle.length <= 32
      ) {
        delta.questTarget = {
          questId: qt.questId,
          objectiveId: qt.objectiveId,
          lifecycle: qt.lifecycle,
          ...(typeof qt.enemyType === 'string' && qt.enemyType.length > 0 && qt.enemyType.length <= 32
            ? { enemyType: qt.enemyType }
            : {}),
        };
      }
    }
    sanitized.push(delta);
  }

  const out: EntitySyncBatchPayload = { entities: sanitized };
  if (typeof obj.worldHours === 'number' && Number.isFinite(obj.worldHours)) {
    out.worldHours = round3(((obj.worldHours % 24) + 24) % 24);
  }
  if (typeof obj.weather === 'string' && obj.weather.length <= 24) {
    out.weather = obj.weather;
  }
  return { ok: true, payload: out };
}

export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\r\n?/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateChatMessageInput(
  raw: unknown,
): { ok: true; message: string } | { ok: false; code: string; reason: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'INVALID_CHAT_PAYLOAD',
      reason: 'ROOM_CHAT payload must be an object.',
    };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.message !== 'string') {
    return {
      ok: false,
      code: 'INVALID_CHAT_PAYLOAD',
      reason: 'ROOM_CHAT requires a string message.',
    };
  }
  const cleaned = sanitizeChatText(obj.message);
  if (cleaned.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_CHAT_MESSAGE',
      reason: 'Chat message cannot be empty.',
    };
  }
  if (cleaned.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      ok: false,
      code: 'CHAT_TOO_LONG',
      reason: `Chat message exceeds ${MAX_CHAT_MESSAGE_LENGTH} characters.`,
    };
  }
  return { ok: true, message: cleaned };
}

export function parseRelayedChatMessage(raw: unknown): RoomChatMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    obj.id.length === 0 ||
    typeof obj.playerId !== 'string' ||
    typeof obj.playerName !== 'string' ||
    typeof obj.message !== 'string' ||
    typeof obj.timestamp !== 'number' ||
    !Number.isFinite(obj.timestamp)
  ) {
    return null;
  }
  const cleanedMsg = sanitizeChatText(obj.message).slice(0, MAX_CHAT_MESSAGE_LENGTH);
  if (!cleanedMsg) return null;
  return {
    id: obj.id.slice(0, 64),
    playerId: obj.playerId.slice(0, 64),
    ...(typeof obj.publicProfileId === 'string' && obj.publicProfileId.length > 0
      ? { publicProfileId: obj.publicProfileId.slice(0, 32) }
      : {}),
    playerName: sanitizeDisplayName(obj.playerName),
    ...(typeof obj.playerTag === 'string' && /^\d{4}$/.test(obj.playerTag)
      ? { playerTag: obj.playerTag }
      : {}),
    ...(obj.avatar && typeof obj.avatar === 'object'
      ? { avatar: migrateAvatarConfig(obj.avatar as AvatarConfig).avatar }
      : {}),
    message: cleanedMsg,
    timestamp: Math.round(obj.timestamp),
    ...(obj.isSystem === true ? { isSystem: true } : {}),
  };
}

export function validatePlayerReportPayload(
  raw: unknown,
  reporterPlayerId: string,
): { ok: true; payload: PlayerReportPayload } | { ok: false; code: string; reason: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'INVALID_REPORT_PAYLOAD',
      reason: 'PLAYER_REPORT payload must be an object.',
    };
  }
  const obj = raw as Record<string, unknown>;
  if (!isValidPlayerId(obj.targetPlayerId)) {
    return {
      ok: false,
      code: 'INVALID_TARGET_PLAYER',
      reason: 'PLAYER_REPORT requires a valid targetPlayerId.',
    };
  }
  if (obj.targetPlayerId === reporterPlayerId) {
    return {
      ok: false,
      code: 'CANNOT_REPORT_SELF',
      reason: 'You cannot report yourself.',
    };
  }
  if (
    typeof obj.reason !== 'string' ||
    !(ALLOWED_REPORT_REASONS as readonly string[]).includes(obj.reason)
  ) {
    return {
      ok: false,
      code: 'INVALID_REPORT_REASON',
      reason: 'PLAYER_REPORT requires a valid report reason.',
    };
  }
  let details: string | undefined;
  if (typeof obj.details === 'string') {
    const cleanedDetails = sanitizeChatText(obj.details).slice(
      0,
      PLAYER_REPORT_DETAILS_MAX_LENGTH,
    );
    if (cleanedDetails.length > 0) {
      details = cleanedDetails;
    }
  }
  return {
    ok: true,
    payload: {
      targetPlayerId: obj.targetPlayerId,
      reason: obj.reason as PlayerReportReason,
      ...(details ? { details } : {}),
    },
  };
}

export const SERVER_PLAYABLE_RADIUS = 3350;

export interface AuthoritativeTransportValidationInput {
  targetKind: 'animal' | 'cart';
  targetId: string;
  sizeClass?: 'small' | 'medium' | 'large';
  prevX: number;
  prevY: number;
  prevZ: number;
  prevSyncAtMs: number;
  nextX: number;
  nextY: number;
  nextZ: number;
  nowMs: number;
  playerBuildings?:
    | Readonly<Record<string, PlayerBuiltStructureSnapshot>>
    | Iterable<PlayerBuiltStructureSnapshot>;
  placedBeds?:
    | Readonly<Record<string, { id: string; x: number; y: number; z: number }>>
    | Iterable<{ id: string; x: number; y: number; z: number }>;
  tetherPosts?:
    | Readonly<Record<string, SyncedTetherPostState>>
    | Iterable<SyncedTetherPostState>;
  otherCarts?:
    | Readonly<Record<string, SyncedCartState>>
    | Iterable<SyncedCartState>;
}

export interface AuthoritativeTransportValidationResult {
  x: number;
  y: number;
  z: number;
  corrected: boolean;
  reason?: string;
}

function iterateCollection<T>(
  col: Readonly<Record<string, T>> | Iterable<T> | undefined,
): Iterable<T> {
  if (!col) return [];
  if (typeof (col as Iterable<T>)[Symbol.iterator] === 'function') {
    return col as Iterable<T>;
  }
  return Object.values(col as Record<string, T>);
}

function pushCircleOutOfObb2D(
  pos: { x: number; z: number },
  rad: number,
  bx: number,
  bz: number,
  halfW: number,
  halfD: number,
  yaw: number,
): boolean {
  const dx = pos.x - bx;
  const dz = pos.z - bz;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  if (Math.abs(lx) >= halfW + rad || Math.abs(lz) >= halfD + rad) {
    return false;
  }
  const cx = Math.max(-halfW, Math.min(halfW, lx));
  const cz = Math.max(-halfD, Math.min(halfD, lz));
  const ox = lx - cx;
  const oz = lz - cz;
  const dSq = ox * ox + oz * oz;
  if (dSq >= rad * rad) return false;

  let plx = 0;
  let plz = 0;
  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    const push = rad - d + 0.02;
    plx = (ox / d) * push;
    plz = (oz / d) * push;
  } else {
    const gapX = halfW - Math.abs(lx);
    const gapZ = halfD - Math.abs(lz);
    if (gapX < gapZ) {
      plx = (lx >= 0 ? 1 : -1) * (gapX + rad + 0.02);
    } else {
      plz = (lz >= 0 ? 1 : -1) * (gapZ + rad + 0.02);
    }
  }
  pos.x += plx * cos + plz * sin;
  pos.z += -plx * sin + plz * cos;
  return true;
}

function pushCircleOutOfCircle2D(
  pos: { x: number; z: number },
  rad: number,
  cx: number,
  cz: number,
  cRad: number,
): boolean {
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const minSep = rad + cRad;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minSep * minSep) return false;
  let nx = 0;
  let nz = 1;
  let d = 0;
  if (dSq > 1e-8) {
    d = Math.sqrt(dSq);
    nx = dx / d;
    nz = dz / d;
  }
  const push = minSep - d + 0.02;
  pos.x += nx * push;
  pos.z += nz * push;
  return true;
}

export function validateAuthoritativeTransportSync(
  input: AuthoritativeTransportValidationInput,
): AuthoritativeTransportValidationResult {
  const pos = { x: input.nextX, z: input.nextZ };
  let y = Math.max(-40, Math.min(260, input.nextY));
  let corrected = y !== input.nextY;
  let reason: string | undefined = corrected ? 'vertical_bounds' : undefined;

  // 1. Playable world boundary clamp
  const maxR = SERVER_PLAYABLE_RADIUS - 2;
  const distOrig = Math.hypot(pos.x, pos.z);
  if (distOrig > maxR) {
    const sc = maxR / distOrig;
    pos.x *= sc;
    pos.z *= sc;
    corrected = true;
    reason = 'out_of_bounds';
  }

  // 2. Timestamped anti-tunneling / speed cap check
  if (input.prevSyncAtMs > 0) {
    const dtSec = Math.max(0.05, Math.min(2.5, (input.nowMs - input.prevSyncAtMs) / 1000));
    const maxSpeed = input.targetKind === 'cart' ? 16.5 : 19.5;
    const maxStep = Math.max(4.5, maxSpeed * dtSec + 3.0);
    const stepDist = Math.hypot(pos.x - input.prevX, pos.z - input.prevZ);
    if (stepDist > maxStep) {
      const ratio = maxStep / stepDist;
      pos.x = input.prevX + (pos.x - input.prevX) * ratio;
      pos.z = input.prevZ + (pos.z - input.prevZ) * ratio;
      y = input.prevY + (y - input.prevY) * ratio;
      corrected = true;
      reason = 'speed_clamp';
    }
  }

  const rad =
    input.targetKind === 'cart'
      ? input.sizeClass === 'large'
        ? 0.95
        : input.sizeClass === 'medium'
          ? 0.8
          : 0.64
      : 0.54;
  const entityHeight = 1.65;

  // 3. Solid structure, bed, tether post, and cart-to-cart separation (2 passes)
  for (let pass = 0; pass < 2; pass++) {
    let hitAny = false;
    for (const b of iterateCollection(input.playerBuildings)) {
      const spec = SERVER_BUILDING_SPECS[b.blueprintId];
      if (!spec) continue;
      if (
        spec.collisionCategory !== 'wall' &&
        spec.collisionCategory !== 'pillar' &&
        spec.collisionCategory !== 'prop' &&
        spec.collisionCategory !== 'furniture'
      ) {
        continue;
      }
      if (spec.hasDoor && b.doorOpen) continue;
      const sx = b.scale?.x ?? 1;
      const sy = b.scale?.y ?? 1;
      const sz = b.scale?.z ?? 1;
      const specW = spec.width ?? 1.2;
      const specD = spec.depth ?? 1.2;
      const specH = spec.height ?? 2.2;
      const bMaxY = b.y + specH * sy;
      if (y >= bMaxY - 0.1 || y + entityHeight <= b.y + 0.05) continue;
      if (
        pushCircleOutOfObb2D(
          pos,
          rad,
          b.x,
          b.z,
          specW * 0.5 * sx,
          specD * 0.5 * sz,
          b.yaw || 0,
        )
      ) {
        hitAny = true;
        corrected = true;
        reason = reason ?? 'building_clip';
      }
    }

    for (const tp of iterateCollection(input.tetherPosts)) {
      if (y >= tp.y + 1.6 || y + entityHeight <= tp.y - 0.2) continue;
      if (pushCircleOutOfCircle2D(pos, rad, tp.x, tp.z, 0.36)) {
        hitAny = true;
        corrected = true;
        reason = reason ?? 'tether_post_clip';
      }
    }

    for (const bed of iterateCollection(input.placedBeds)) {
      if (y >= bed.y + 0.95 || y + entityHeight <= bed.y - 0.1) continue;
      if (pushCircleOutOfCircle2D(pos, rad, bed.x, bed.z, 0.85)) {
        hitAny = true;
        corrected = true;
        reason = reason ?? 'bed_clip';
      }
    }

    for (const oc of iterateCollection(input.otherCarts)) {
      if (oc.id === input.targetId) continue;
      // Do not separate pulling animal from another cart if already hitched to it
      if (
        input.targetKind === 'animal' &&
        Array.isArray(oc.hitchedAnimalIds) &&
        oc.hitchedAnimalIds.includes(input.targetId)
      ) {
        continue;
      }
      if (y >= oc.y + 1.55 || y + entityHeight <= oc.y - 0.15) continue;
      const hw = oc.sizeClass === 'large' ? 0.95 : oc.sizeClass === 'medium' ? 0.8 : 0.64;
      const hd = oc.sizeClass === 'large' ? 1.58 : oc.sizeClass === 'medium' ? 1.13 : 0.78;
      if (pushCircleOutOfObb2D(pos, rad, oc.x, oc.z, hw, hd, oc.yaw || 0)) {
        hitAny = true;
        corrected = true;
        reason = reason ?? 'cart_overlap';
      }
    }

    if (!hitAny) break;
  }

  return {
    x: Math.round(pos.x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    z: Math.round(pos.z * 1000) / 1000,
    corrected,
    reason,
  };
}

export function validateAuthoritativeExitPosition(
  pos: { x: number; y: number; z: number },
  playerBuildings?:
    | Readonly<Record<string, PlayerBuiltStructureSnapshot>>
    | Iterable<PlayerBuiltStructureSnapshot>,
  carts?: Readonly<Record<string, SyncedCartState>> | Iterable<SyncedCartState>,
  tetherPosts?:
    | Readonly<Record<string, SyncedTetherPostState>>
    | Iterable<SyncedTetherPostState>,
): boolean {
  const res = validateAuthoritativeTransportSync({
    targetKind: 'animal',
    targetId: '__exit_player__',
    prevX: pos.x,
    prevY: pos.y,
    prevZ: pos.z,
    prevSyncAtMs: 0,
    nextX: pos.x,
    nextY: pos.y,
    nextZ: pos.z,
    nowMs: Date.now(),
    playerBuildings,
    otherCarts: carts,
    tetherPosts,
  });
  if (res.corrected) {
    pos.x = res.x;
    pos.y = res.y;
    pos.z = res.z;
  }
  return res.corrected;
}





