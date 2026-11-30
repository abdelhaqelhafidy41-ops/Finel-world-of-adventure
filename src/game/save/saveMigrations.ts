import { DEFAULT_WORLD_SEED } from '../math/noise';
import type { BiomeType, CameraPerspective, NpcRoutinePeriod } from '../types';
import type { WeatherQuality, WeatherState } from '../world/WeatherManager';
import {
  CURRENT_SAVE_VERSION,
  type DifficultyLevel,
  type SaveGameData,
  type SaveSlotId,
  type SavedCameraState,
  type SavedCraftingState,
  type SavedDoorState,
  type SavedModSpawnInstanceState,
  type SavedModSpawnState,
  type SavedNpcState,
  type SavedPlacedStation,
  type WorldType,
} from './saveTypes';
import type {
  BuildingPermissionScope,
  SavedPlayerBuilding,
} from '../building/buildingTypes';
import type { SavedStoryState, StoryQuestRuntime, StoryQuestState } from '../story/storyTypes';
import type {
  SavedSideQuestState,
  SideQuestRuntime,
  SideQuestState,
} from '../sidequest/sideQuestTypes';
import {
  STAMINA_CONFIG_VERSION,
  getBaseMaxStaminaForMode,
  isInfiniteStaminaMode,
} from '../player/staminaConfig';
import type {
  ModMultiplayerCompatibility,
  WorldModMetadataEntry,
  WorldModMetadataSnapshot,
} from '../mods/modTypes';
import type { SavedWorldModEventState } from '../mods/ModEventConfig';
import type {
  PendingModRewardRecord,
  PlayerModAchievementRecord,
  SavedPlayerModEventState,
} from '../mods/ModPlayerEventStore';

const VALID_BIOMES = new Set<BiomeType>([
  'Plains',
  'Forest',
  'Mountains',
  'Desert',
  'Beach',
]);
const VALID_WEATHERS = new Set<WeatherState>([
  'clear',
  'cloudy',
  'rain',
  'storm',
  'fog',
]);
const VALID_QUALITIES = new Set<WeatherQuality>(['low', 'medium', 'high']);
const VALID_CAMERA_PERSPECTIVES = new Set<CameraPerspective>([
  'first-person',
  'second-person',
  'third-person',
]);
const VALID_WORLD_TYPES = new Set<WorldType>([
  'normal',
  'adventure',
  'survival',
  'creative',
]);
const VALID_DIFFICULTIES = new Set<DifficultyLevel>(['easy', 'normal', 'hard']);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asFiniteNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === 'string');
}

function inferDefaultWorldName(slotId: string): string {
  if (slotId === 'autosave') return 'Oakhollow Autosave';
  if (slotId === 'slot-1') return 'Oakhollow Valley';
  if (slotId === 'slot-2') return 'Explorer Chronicle II';
  if (slotId === 'slot-3') return 'Explorer Chronicle III';
  return 'Oakhollow World';
}

function sanitizeWorldModMetadata(raw: unknown): WorldModMetadataSnapshot | undefined {
  if (!isRecord(raw)) return undefined;
  const modsRaw = Array.isArray(raw.mods) ? raw.mods : [];
  const mods: WorldModMetadataEntry[] = [];
  for (const item of modsRaw) {
    if (!isRecord(item)) continue;
    const modId = asString(item.modId).trim();
    const version = asString(item.version).trim();
    if (!modId || !version) continue;
    const compatRaw = asString(item.multiplayerCompatibility).trim();
    const multiplayerCompatibility: ModMultiplayerCompatibility | undefined =
      compatRaw === 'required' || compatRaw === 'optional' || compatRaw === 'client_only'
        ? compatRaw
        : undefined;
    mods.push({
      modId,
      name: asString(item.name, modId),
      version,
      ...(typeof item.loadOrder === 'number' && Number.isFinite(item.loadOrder)
        ? { loadOrder: Math.trunc(item.loadOrder) }
        : {}),
      ...(typeof item.enabled === 'boolean' ? { enabled: item.enabled } : {}),
      ...(typeof item.supportedGameVersion === 'string' && item.supportedGameVersion.trim()
        ? { supportedGameVersion: item.supportedGameVersion.trim() }
        : {}),
      ...(typeof item.compatible === 'boolean' ? { compatible: item.compatible } : {}),
      ...(typeof item.modApiVersion === 'number' && Number.isFinite(item.modApiVersion)
        ? { modApiVersion: Math.trunc(item.modApiVersion) }
        : {}),
      ...(typeof item.schemaVersion === 'number' && Number.isFinite(item.schemaVersion)
        ? { schemaVersion: Math.trunc(item.schemaVersion) }
        : {}),
      ...(multiplayerCompatibility ? { multiplayerCompatibility } : {}),
    });
  }

  const selectionMode =
    raw.selectionMode === 'vanilla' || raw.selectionMode === 'custom'
      ? raw.selectionMode
      : undefined;

  return {
    modApiVersion: Math.max(1, Math.trunc(asFiniteNumber(raw.modApiVersion, 1))),
    schemaVersion: Math.max(1, Math.trunc(asFiniteNumber(raw.schemaVersion, 1))),
    savedAtGameVersion: asString(raw.savedAtGameVersion, '1.0.0'),
    ...(selectionMode ? { selectionMode } : {}),
    mods,
  };
}

function sanitizeNumberMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (k && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeBooleanMap(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (k && typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

function sanitizePendingModRewards(raw: unknown): PendingModRewardRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: PendingModRewardRecord[] = [];
  for (const entry of raw.slice(0, 128)) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id.trim()) continue;
    if (!Array.isArray(entry.items)) continue;
    const items: Array<{ itemId: string; count: number; equip?: boolean }> = [];
    for (const item of entry.items) {
      if (
        isRecord(item) &&
        typeof item.itemId === 'string' &&
        item.itemId.trim().length > 0 &&
        typeof item.count === 'number' &&
        Number.isFinite(item.count) &&
        item.count > 0
      ) {
        items.push({
          itemId: item.itemId,
          count: Math.max(1, Math.floor(item.count)),
          ...(typeof item.equip === 'boolean' ? { equip: item.equip } : {}),
        });
      }
    }
    if (items.length === 0) continue;
    out.push({
      id: entry.id,
      modId: asString(entry.modId),
      eventId: asString(entry.eventId),
      fullEventId: asString(entry.fullEventId),
      playerScopeId: asString(entry.playerScopeId),
      worldId: asString(entry.worldId),
      items,
      createdAt: asFiniteNumber(entry.createdAt, 0),
      attempts: Math.max(0, Math.floor(asFiniteNumber(entry.attempts, 0))),
    });
  }
  return out;
}

function sanitizeSavedModSpawnState(raw: unknown): SavedModSpawnState | undefined {
  if (!isRecord(raw)) return undefined;
  const instances: SavedModSpawnInstanceState[] = [];
  if (Array.isArray(raw.instances)) {
    for (const inst of raw.instances) {
      if (!isRecord(inst)) continue;
      const instanceId = asString(inst.instanceId).trim();
      const modId = asString(inst.modId).trim();
      const spawnId = asString(inst.spawnId).trim();
      const contentId = asString(inst.contentId).trim();
      if (!instanceId || !modId || !spawnId || !contentId) continue;
      if (
        typeof inst.x !== 'number' ||
        !Number.isFinite(inst.x) ||
        typeof inst.y !== 'number' ||
        !Number.isFinite(inst.y) ||
        typeof inst.z !== 'number' ||
        !Number.isFinite(inst.z)
      ) {
        continue;
      }
      instances.push({
        instanceId,
        modId,
        spawnId,
        contentId,
        contentType: asString(inst.contentType, 'object'),
        ...(typeof inst.worldId === 'string' ? { worldId: inst.worldId } : {}),
        ...(typeof inst.quantity === 'number' && Number.isFinite(inst.quantity)
          ? { quantity: inst.quantity }
          : {}),
        ...(typeof inst.count === 'number' && Number.isFinite(inst.count)
          ? { count: inst.count }
          : {}),
        x: inst.x,
        y: inst.y,
        z: inst.z,
        rotationX: asFiniteNumber(inst.rotationX, 0),
        rotationY: asFiniteNumber(inst.rotationY, 0),
        rotationZ: asFiniteNumber(inst.rotationZ, 0),
        scaleX: asFiniteNumber(inst.scaleX, 1) || 1,
        scaleY: asFiniteNumber(inst.scaleY, 1) || 1,
        scaleZ: asFiniteNumber(inst.scaleZ, 1) || 1,
        ...(typeof inst.collected === 'boolean' ? { collected: inst.collected } : {}),
        ...(typeof inst.defeated === 'boolean' ? { defeated: inst.defeated } : {}),
        ...(typeof inst.respawnAtElapsed === 'number' && Number.isFinite(inst.respawnAtElapsed)
          ? { respawnAtElapsed: inst.respawnAtElapsed }
          : {}),
        ...(typeof inst.yaw === 'number' && Number.isFinite(inst.yaw) ? { yaw: inst.yaw } : {}),
        ...(typeof inst.hp === 'number' && Number.isFinite(inst.hp) ? { hp: inst.hp } : {}),
        ...(typeof inst.maxHealth === 'number' && Number.isFinite(inst.maxHealth)
          ? { maxHealth: inst.maxHealth }
          : {}),
        ...(typeof inst.isDead === 'boolean' ? { isDead: inst.isDead } : {}),
        ...(inst.dialogueState === 'idle' || inst.dialogueState === 'talking'
          ? { dialogueState: inst.dialogueState }
          : {}),
        ...(typeof inst.questState === 'string' ? { questState: inst.questState } : {}),
        ...(typeof inst.health === 'number' && Number.isFinite(inst.health)
          ? { health: inst.health }
          : {}),
        ...(typeof inst.doorOpen === 'boolean' ? { doorOpen: inst.doorOpen } : {}),
      });
    }
  }
  return {
    collectedKeys: asStringArray(raw.collectedKeys),
    perPlayerCollectedKeys: asStringArray(raw.perPlayerCollectedKeys),
    oneTimeTriggeredKeys: asStringArray(raw.oneTimeTriggeredKeys),
    defeatedKeys: asStringArray(raw.defeatedKeys),
    respawnTimers: sanitizeNumberMap(raw.respawnTimers),
    instances,
  };
}

function sanitizeSavedWorldModEventState(raw: unknown): SavedWorldModEventState | undefined {
  if (!isRecord(raw)) return undefined;
  return {
    version: Math.max(1, Math.trunc(asFiniteNumber(raw.version, 1))),
    worldFlags: sanitizeBooleanMap(raw.worldFlags),
    executedWorldEvents: sanitizeNumberMap(raw.executedWorldEvents),
    executedPlayerWorldEvents: sanitizeNumberMap(raw.executedPlayerWorldEvents),
    executionCounts: sanitizeNumberMap(raw.executionCounts),
    cooldowns: sanitizeNumberMap(raw.cooldowns),
    processedInstanceIds: asStringArray(raw.processedInstanceIds),
    firstSpawnPlayers: asStringArray(raw.firstSpawnPlayers),
    pendingRewards: sanitizePendingModRewards(raw.pendingRewards),
  };
}

function sanitizeSavedPlayerModEventState(raw: unknown): SavedPlayerModEventState | undefined {
  if (!isRecord(raw)) return undefined;
  const unlockedAchievements: Record<string, PlayerModAchievementRecord> = {};
  if (isRecord(raw.unlockedAchievements)) {
    for (const [k, v] of Object.entries(raw.unlockedAchievements)) {
      if (!k || !isRecord(v)) continue;
      const achievementId = asString(v.achievementId, k).trim();
      const modId = asString(v.modId).trim();
      if (!achievementId || !modId) continue;
      unlockedAchievements[k] = {
        achievementId,
        modId,
        ...(typeof v.title === 'string' ? { title: v.title } : {}),
        ...(typeof v.description === 'string' ? { description: v.description } : {}),
        ...(typeof v.worldId === 'string' ? { worldId: v.worldId } : {}),
        unlockedAt: asFiniteNumber(v.unlockedAt, 0),
      };
    }
  }
  return {
    version: Math.max(1, Math.trunc(asFiniteNumber(raw.version, 1))),
    executedPlayerEvents: sanitizeNumberMap(raw.executedPlayerEvents),
    executedPlayerWorldEvents: sanitizeNumberMap(raw.executedPlayerWorldEvents),
    playerCooldowns: sanitizeNumberMap(raw.playerCooldowns),
    unlockedAchievements,
    pendingRewards: sanitizePendingModRewards(raw.pendingRewards),
  };
}

/**
 * Migrates raw parsed JSON from any prior save version (v1 -> v2 -> v3)
 * up to CURRENT_SAVE_VERSION, validating and sanitizing every field.
 */
export function migrateSaveData(
  raw: unknown,
): { data: SaveGameData; migratedFromVersion: number } | null {
  if (!isRecord(raw)) return null;

  const detectedVersion = Math.floor(asFiniteNumber(raw.version, 1));
  if (detectedVersion < 1 || detectedVersion > CURRENT_SAVE_VERSION) {
    return null;
  }

  let working: Record<string, unknown> = { ...raw };

  // v1 -> v2 migration
  if (detectedVersion < 2) {
    const rawWorld = isRecord(working.world) ? { ...working.world } : {};
    const rawPlayer = isRecord(working.player) ? { ...working.player } : {};
    const rawRot = isRecord(rawPlayer.rotation) ? { ...rawPlayer.rotation } : {};
    const rawInv = isRecord(working.inventory) ? { ...working.inventory } : {};
    const rawWeather = isRecord(working.weather) ? { ...working.weather } : {};
    const rawMeta = isRecord(working.meta) ? { ...working.meta } : {};

    const yaw = asFiniteNumber(rawRot.yaw, Math.PI);
    rawPlayer.rotation = {
      yaw,
      cameraYaw: asFiniteNumber(rawRot.cameraYaw, 0),
      cameraPitch: asFiniteNumber(rawRot.cameraPitch, 0.26),
    };

    rawWorld.droppedPickups = Array.isArray(rawWorld.droppedPickups)
      ? rawWorld.droppedPickups
      : [];
    rawWorld.dialogueFlags = Array.isArray(rawWorld.dialogueFlags)
      ? rawWorld.dialogueFlags
      : [];
    rawWorld.defeatedEnemyIds = Array.isArray(rawWorld.defeatedEnemyIds)
      ? rawWorld.defeatedEnemyIds
      : [];

    rawInv.equippedBySlot = isRecord(rawInv.equippedBySlot)
      ? rawInv.equippedBySlot
      : {};

    rawWeather.transitionProgress = asFiniteNumber(
      rawWeather.transitionProgress,
      1,
    );
    rawWeather.windAngleRad = asFiniteNumber(rawWeather.windAngleRad, 0.62);

    rawMeta.worldSeed = asFiniteNumber(
      rawMeta.worldSeed,
      asFiniteNumber(rawWorld.worldSeed, DEFAULT_WORLD_SEED),
    );

    working = {
      ...working,
      version: 2,
      meta: rawMeta,
      player: rawPlayer,
      inventory: rawInv,
      weather: rawWeather,
      world: rawWorld,
    };
  }

  // v2 -> v3 migration (multi-world metadata, worldType, difficulty, npcStates)
  if (detectedVersion < 3) {
    const rawMeta = isRecord(working.meta) ? { ...working.meta } : {};
    const rawWorld = isRecord(working.world) ? { ...working.world } : {};
    const fallbackSlot = asString(rawMeta.slotId, 'slot-1') || 'slot-1';

    const metaWorldType = asString(rawMeta.worldType, 'normal');
    const metaDifficulty = asString(rawMeta.difficulty, 'normal');

    rawMeta.worldId = asString(rawMeta.worldId, fallbackSlot) || fallbackSlot;
    rawMeta.worldName =
      asString(rawMeta.worldName, '') || inferDefaultWorldName(fallbackSlot);
    rawMeta.worldType = metaWorldType;
    rawMeta.difficulty = metaDifficulty;
    rawMeta.createdAtMs = asFiniteNumber(
      rawMeta.createdAtMs,
      asFiniteNumber(rawMeta.savedAtMs, Date.now()),
    );

    rawWorld.worldType = asString(rawWorld.worldType, metaWorldType);
    rawWorld.difficulty = asString(rawWorld.difficulty, metaDifficulty);

    working = {
      ...working,
      version: 3,
      meta: rawMeta,
      world: rawWorld,
    };
  }

  const metaRaw = isRecord(working.meta) ? working.meta : null;
  const playerRaw = isRecord(working.player) ? working.player : null;
  const invRaw = isRecord(working.inventory) ? working.inventory : null;
  const questsRaw = isRecord(working.quests) ? working.quests : null;
  const timeRaw = isRecord(working.time) ? working.time : null;
  const weatherRaw = isRecord(working.weather) ? working.weather : null;
  const worldRaw = isRecord(working.world) ? working.world : null;

  if (!playerRaw || !invRaw || !worldRaw) {
    return null;
  }

  const posRaw = isRecord(playerRaw.position) ? playerRaw.position : {};
  const rotRaw = isRecord(playerRaw.rotation) ? playerRaw.rotation : {};

  const worldSeed = Math.floor(
    asFiniteNumber(worldRaw.worldSeed, DEFAULT_WORLD_SEED),
  );

  const slotCandidate = asString(metaRaw?.slotId, '').trim();
  const slotId: SaveSlotId = slotCandidate || 'slot-1';
  const worldId = asString(metaRaw?.worldId, slotId).trim() || slotId;
  const worldName =
    asString(metaRaw?.worldName, '').trim() || inferDefaultWorldName(slotId);

  const worldTypeCandidate = asString(
    metaRaw?.worldType ?? worldRaw.worldType,
    'normal',
  ) as WorldType;
  const worldType: WorldType = VALID_WORLD_TYPES.has(worldTypeCandidate)
    ? worldTypeCandidate
    : 'normal';

  const diffCandidate = asString(
    metaRaw?.difficulty ?? worldRaw.difficulty,
    'normal',
  ) as DifficultyLevel;
  const difficulty: DifficultyLevel = VALID_DIFFICULTIES.has(diffCandidate)
    ? diffCandidate
    : 'normal';

  const biomeCandidate = asString(metaRaw?.biome, 'Plains') as BiomeType;
  const biome: BiomeType = VALID_BIOMES.has(biomeCandidate)
    ? biomeCandidate
    : 'Plains';

  const weatherCurrRaw = asString(weatherRaw?.currentState, 'clear') as WeatherState;
  const weatherCurr: WeatherState = VALID_WEATHERS.has(weatherCurrRaw)
    ? weatherCurrRaw
    : 'clear';
  const weatherTargetRaw = asString(
    weatherRaw?.targetState,
    weatherCurr,
  ) as WeatherState;
  const weatherTarget: WeatherState = VALID_WEATHERS.has(weatherTargetRaw)
    ? weatherTargetRaw
    : weatherCurr;
  const weatherQualRaw = asString(weatherRaw?.quality, 'medium') as WeatherQuality;
  const weatherQuality: WeatherQuality = VALID_QUALITIES.has(weatherQualRaw)
    ? weatherQualRaw
    : 'medium';

  const slotsArray = Array.isArray(invRaw.slots)
    ? invRaw.slots
        .filter((s): s is Record<string, unknown> => isRecord(s))
        .map((s) => ({
          slotIndex: Math.max(0, Math.floor(asFiniteNumber(s.slotIndex, 0))),
          itemId: asString(s.itemId, ''),
          count: Math.max(1, Math.floor(asFiniteNumber(s.count, 1))),
          equipped: Boolean(s.equipped),
          ...(typeof s.durability === 'number' && Number.isFinite(s.durability)
            ? { durability: Math.max(0, Math.floor(s.durability)) }
            : {}),
          ...(typeof s.maxDurability === 'number' && Number.isFinite(s.maxDurability)
            ? { maxDurability: Math.max(1, Math.floor(s.maxDurability)) }
            : {}),
        }))
        .filter((s) => s.itemId.length > 0)
    : [];

  const activeQuestsArray = Array.isArray(questsRaw?.active)
    ? questsRaw.active
        .filter((q): q is Record<string, unknown> => isRecord(q))
        .map((q) => {
          const talkedCounts: Record<string, number> = {};
          if (isRecord(q.talkedCounts)) {
            for (const [k, v] of Object.entries(q.talkedCounts)) {
              talkedCounts[k] = asFiniteNumber(v, 0);
            }
          }
          const killCounts: Record<string, number> = {};
          if (isRecord(q.killCounts)) {
            for (const [k, v] of Object.entries(q.killCounts)) {
              killCounts[k] = asFiniteNumber(v, 0);
            }
          }
          const craftCounts: Record<string, number> = {};
          if (isRecord(q.craftCounts)) {
            for (const [k, v] of Object.entries(q.craftCounts)) {
              craftCounts[k] = asFiniteNumber(v, 0);
            }
          }
          const sleepCounts: Record<string, number> = {};
          if (isRecord(q.sleepCounts)) {
            for (const [k, v] of Object.entries(q.sleepCounts)) {
              sleepCounts[k] = asFiniteNumber(v, 0);
            }
          }
          return {
            questId: asString(q.questId, ''),
            completedObjectiveIds: asStringArray(q.completedObjectiveIds),
            talkedCounts,
            killCounts,
            craftCounts,
            sleepCounts,
            reachedLocations: asStringArray(q.reachedLocations),
            exploredAreas: asStringArray(q.exploredAreas),
          };
        })
        .filter((q) => q.questId.length > 0)
    : [];

  const droppedPickupsArray = Array.isArray(worldRaw.droppedPickups)
    ? worldRaw.droppedPickups
        .filter((p): p is Record<string, unknown> => isRecord(p))
        .map((p) => ({
          id: asString(p.id, `pickup-${Math.random()}`),
          itemId: asString(p.itemId, ''),
          count: Math.max(1, Math.floor(asFiniteNumber(p.count, 1))),
          label: asString(p.label, 'Item'),
          x: asFiniteNumber(p.x, 0),
          z: asFiniteNumber(p.z, 0),
        }))
        .filter((p) => p.itemId.length > 0)
    : [];

  const placedBedsArray = Array.isArray(worldRaw.placedBeds)
    ? worldRaw.placedBeds
        .filter((b): b is Record<string, unknown> => isRecord(b))
        .map((b) => ({
          id: asString(b.id, `bed-${Math.random()}`),
          x: asFiniteNumber(b.x, 0),
          z: asFiniteNumber(b.z, 0),
          yaw: asFiniteNumber(b.yaw, 0),
        }))
    : [];

  const placedStationsArray: SavedPlacedStation[] = Array.isArray(worldRaw.placedStations)
    ? worldRaw.placedStations
        .filter((s): s is Record<string, unknown> => isRecord(s))
        .map((s) => ({
          id: asString(s.id, `station-${Math.random()}`),
          stationType: (s.stationType === 'furnace' ? 'furnace' : 'crafting_table') as SavedPlacedStation['stationType'],
          x: asFiniteNumber(s.x, 0),
          z: asFiniteNumber(s.z, 0),
          yaw: asFiniteNumber(s.yaw, 0),
        }))
    : [];

  const VALID_PERMS = new Set<BuildingPermissionScope>([
    'owner',
    'friends',
    'party',
    'everyone',
  ]);
  const playerBuildingsArray: SavedPlayerBuilding[] = Array.isArray(worldRaw.playerBuildings)
    ? worldRaw.playerBuildings
        .filter((b): b is Record<string, unknown> => isRecord(b))
        .map((b): SavedPlayerBuilding | null => {
          const id = asString(b.id, '');
          const blueprintId = asString(b.blueprintId, '');
          if (!id || !blueprintId) return null;
          const permRaw = asString(b.permission, 'owner') as BuildingPermissionScope;
          const permission: BuildingPermissionScope = VALID_PERMS.has(permRaw)
            ? permRaw
            : 'owner';
          const storageItems = Array.isArray(b.storageItems)
            ? b.storageItems
                .filter((it): it is Record<string, unknown> => isRecord(it))
                .map((it) => ({
                  itemId: asString(it.itemId, ''),
                  count: Math.max(1, Math.floor(asFiniteNumber(it.count, 1))),
                }))
                .filter((it) => it.itemId.length > 0)
            : undefined;
          const farmRaw = isRecord(b.farmState) ? b.farmState : null;
          const farmState = farmRaw
            ? {
                stage: Math.max(0, Math.min(3, Math.floor(asFiniteNumber(farmRaw.stage, 0)))) as 0 | 1 | 2 | 3,
                growthProgress: Math.max(0, Math.min(1, asFiniteNumber(farmRaw.growthProgress, 0))),
                plantedAtElapsed: Math.max(0, asFiniteNumber(farmRaw.plantedAtElapsed, 0)),
                ...(typeof farmRaw.soilPrepared === 'boolean' ? { soilPrepared: farmRaw.soilPrepared } : {}),
                ...(farmRaw.cropId === null || typeof farmRaw.cropId === 'string'
                  ? { cropId: farmRaw.cropId as string | null }
                  : {}),
                ...(typeof farmRaw.waterLevel === 'number' && Number.isFinite(farmRaw.waterLevel)
                  ? { waterLevel: Math.max(0, Math.min(1, farmRaw.waterLevel)) }
                  : {}),
                ...(farmRaw.plantedAtWorldHours === null ||
                (typeof farmRaw.plantedAtWorldHours === 'number' && Number.isFinite(farmRaw.plantedAtWorldHours))
                  ? { plantedAtWorldHours: farmRaw.plantedAtWorldHours as number | null }
                  : {}),
                ...(typeof farmRaw.lastUpdatedWorldHours === 'number' &&
                Number.isFinite(farmRaw.lastUpdatedWorldHours)
                  ? { lastUpdatedWorldHours: farmRaw.lastUpdatedWorldHours }
                  : {}),
              }
            : undefined;
          return {
            id,
            blueprintId,
            x: asFiniteNumber(b.x, 0),
            y: asFiniteNumber(b.y, 0),
            z: asFiniteNumber(b.z, 0),
            yaw: asFiniteNumber(b.yaw, 0),
            health: Math.max(1, Math.floor(asFiniteNumber(b.health, 100))),
            maxHealth: Math.max(1, Math.floor(asFiniteNumber(b.maxHealth, 100))),
            ownerId: asString(b.ownerId, 'local'),
            ownerName: asString(b.ownerName, 'Explorer'),
            permission,
            createdAtMs: Math.max(0, Math.floor(asFiniteNumber(b.createdAtMs, Date.now()))),
            ...(typeof b.doorOpen === 'boolean' ? { doorOpen: b.doorOpen } : {}),
            ...(storageItems ? { storageItems } : {}),
            ...(farmState ? { farmState } : {}),
          };
        })
        .filter((b): b is SavedPlayerBuilding => b !== null)
    : [];

  const depletedNodesArray = Array.isArray(worldRaw.depletedNodes)
    ? worldRaw.depletedNodes
        .filter((n): n is Record<string, unknown> => isRecord(n))
        .map((n) => ({
          id: asString(n.id, ''),
          usesRemaining: Math.max(0, Math.floor(asFiniteNumber(n.usesRemaining, 0))),
          regenAtElapsed: Math.max(0, asFiniteNumber(n.regenAtElapsed, 0)),
        }))
        .filter((n) => n.id.length > 0)
    : [];

  const VALID_PERIODS = new Set<NpcRoutinePeriod>([
    'morning',
    'midday',
    'evening',
    'night',
  ]);
  const VALID_SLEEP_STAGES = new Set<NonNullable<SavedNpcState['sleepStage']>>([
    'outdoor',
    'going_to_door',
    'entering_door',
    'going_to_bed',
    'sleeping',
    'exiting_door',
  ]);

  const npcStatesArray: SavedNpcState[] | undefined = Array.isArray(
    worldRaw.npcStates,
  )
    ? worldRaw.npcStates
        .filter((n): n is Record<string, unknown> => isRecord(n))
        .map((n) => {
          const entry: SavedNpcState = {
            id: asString(n.id, ''),
            x: asFiniteNumber(n.x, 0),
            z: asFiniteNumber(n.z, 0),
            yaw: asFiniteNumber(n.yaw, 0),
          };
          if (typeof n.hp === 'number' && Number.isFinite(n.hp)) {
            entry.hp = Math.max(0, n.hp);
          }
          if (typeof n.maxHealth === 'number' && Number.isFinite(n.maxHealth)) {
            entry.maxHealth = Math.max(1, n.maxHealth);
          }
          if (typeof n.isDead === 'boolean') {
            entry.isDead = n.isDead;
          }
          if (n.dialogueState === 'idle' || n.dialogueState === 'talking') {
            entry.dialogueState = n.dialogueState;
          }
          if (typeof n.questState === 'string') {
            entry.questState = n.questState;
          }
          if (
            typeof n.lastPeriod === 'string' &&
            VALID_PERIODS.has(n.lastPeriod as NpcRoutinePeriod)
          ) {
            entry.lastPeriod = n.lastPeriod as NpcRoutinePeriod;
          }
          if (
            typeof n.sleepStage === 'string' &&
            VALID_SLEEP_STAGES.has(
              n.sleepStage as NonNullable<SavedNpcState['sleepStage']>,
            )
          ) {
            entry.sleepStage =
              n.sleepStage as NonNullable<SavedNpcState['sleepStage']>;
          }
          return entry;
        })
        .filter((n) => n.id.length > 0)
    : undefined;

  const doorStatesArray: SavedDoorState[] | undefined = Array.isArray(
    worldRaw.doorStates,
  )
    ? worldRaw.doorStates
        .filter((d): d is Record<string, unknown> => isRecord(d))
        .map((d) => ({
          id: asString(d.id, ''),
          isOpen: Boolean(d.isOpen),
        }))
        .filter((d) => d.id.length > 0)
    : undefined;

  const customChangesArray = Array.isArray(worldRaw.customChanges)
    ? worldRaw.customChanges
        .filter((c): c is Record<string, unknown> => isRecord(c))
        .map((c) => ({
          id: asString(c.id, ''),
          data: isRecord(c.data) ? { ...c.data } : {},
        }))
        .filter((c) => c.id.length > 0)
    : [];

  const savedAtMs = asFiniteNumber(metaRaw?.savedAtMs, Date.now());
  const createdAtMs = asFiniteNumber(metaRaw?.createdAtMs, savedAtMs);
  const savedAtIso = asString(
    metaRaw?.savedAtIso,
    new Date(savedAtMs).toISOString(),
  );
  const thumbnailDataUrl =
    typeof metaRaw?.thumbnailDataUrl === 'string' &&
    metaRaw.thumbnailDataUrl.startsWith('data:image/')
      ? metaRaw.thumbnailDataUrl
      : undefined;

  const migratedModMetadata = sanitizeWorldModMetadata(working.modMetadata);
  const derivedModSummary = migratedModMetadata
    ? (() => {
        const enabledMods = migratedModMetadata.mods.filter((m) => m.enabled !== false);
        const selectionMode: 'vanilla' | 'custom' =
          migratedModMetadata.selectionMode === 'vanilla' && enabledMods.length === 0
            ? 'vanilla'
            : migratedModMetadata.selectionMode === 'custom' ||
                migratedModMetadata.mods.length > 0
              ? 'custom'
              : 'vanilla';
        return {
          selectionMode,
          enabledCount: enabledMods.length,
          modIds: enabledMods.map((m) => m.modId),
        };
      })()
    : isRecord(metaRaw?.modSummary)
      ? {
          selectionMode:
            metaRaw.modSummary.selectionMode === 'custom'
              ? ('custom' as const)
              : ('vanilla' as const),
          enabledCount: Math.max(
            0,
            Math.floor(asFiniteNumber(metaRaw.modSummary.enabledCount, 0)),
          ),
          modIds: asStringArray(metaRaw.modSummary.modIds),
        }
      : { selectionMode: 'vanilla' as const, enabledCount: 0, modIds: [] };

  const normalized: SaveGameData = {
    version: CURRENT_SAVE_VERSION,
    meta: {
      slotId,
      worldId,
      worldName,
      worldType,
      difficulty,
      version: CURRENT_SAVE_VERSION,
      createdAtMs,
      savedAtIso,
      savedAtMs,
      playTimeSeconds: Math.max(0, asFiniteNumber(metaRaw?.playTimeSeconds, 0)),
      biome,
      level: Math.max(1, Math.floor(asFiniteNumber(metaRaw?.level, 1))),
      timeLabel: asString(metaRaw?.timeLabel, '08:30'),
      weatherState: weatherCurr,
      completedQuestsCount: Math.max(
        0,
        Math.floor(asFiniteNumber(metaRaw?.completedQuestsCount, 0)),
      ),
      activeQuestsCount: Math.max(
        0,
        Math.floor(asFiniteNumber(metaRaw?.activeQuestsCount, 0)),
      ),
      worldSeed,
      thumbnailDataUrl,
      modSummary: derivedModSummary,
    },
    player: {
      position: {
        x: asFiniteNumber(posRaw.x, 0),
        y: asFiniteNumber(posRaw.y, 0),
        z: asFiniteNumber(posRaw.z, 4),
      },
      rotation: {
        yaw: asFiniteNumber(rotRaw.yaw, Math.PI),
        cameraYaw: asFiniteNumber(rotRaw.cameraYaw, 0),
        cameraPitch: asFiniteNumber(rotRaw.cameraPitch, 0.26),
      },
      health: Math.max(1, asFiniteNumber(playerRaw.health, 100)),
      stamina: (() => {
        if (isInfiniteStaminaMode(worldType)) {
          return Infinity;
        }
        const modeDefault = getBaseMaxStaminaForMode(worldType);
        const rawVal = playerRaw.stamina;
        if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
          return Math.max(0, rawVal);
        }
        return modeDefault;
      })(),
      staminaIsInfinite: isInfiniteStaminaMode(worldType),
      staminaConfigVersion: Math.max(
        1,
        Math.floor(
          asFiniteNumber(playerRaw.staminaConfigVersion, STAMINA_CONFIG_VERSION),
        ),
      ),
      level: Math.max(1, Math.floor(asFiniteNumber(playerRaw.level, 1))),
      xp: Math.max(0, Math.floor(asFiniteNumber(playerRaw.xp, 0))),
      coins: Math.max(0, Math.floor(asFiniteNumber(playerRaw.coins, 0))),
    },
    inventory: {
      capacity: Math.max(20, Math.floor(asFiniteNumber(invRaw.capacity, 32))),
      slots: slotsArray,
      equippedBySlot: isRecord(invRaw.equippedBySlot)
        ? (invRaw.equippedBySlot as SaveGameData['inventory']['equippedBySlot'])
        : {},
    },
    quests: {
      active: activeQuestsArray,
      completed: asStringArray(questsRaw?.completed),
      trackedQuestId:
        typeof questsRaw?.trackedQuestId === 'string'
          ? questsRaw.trackedQuestId
          : null,
    },
    ...(isRecord(working.story)
      ? {
          story: ((): SavedStoryState => {
            const sRaw = working.story as Record<string, unknown>;
            const validStoryStates = new Set<StoryQuestState>([
              'LOCKED',
              'AVAILABLE',
              'ACTIVE',
              'OBJECTIVE_COMPLETED',
              'COMPLETED',
              'FAILED',
            ]);
            const questsOut: Record<string, StoryQuestRuntime> = {};
            if (isRecord(sRaw.quests)) {
              for (const [qId, qVal] of Object.entries(sRaw.quests)) {
                if (!isRecord(qVal)) continue;
                const counts: Record<string, number> = {};
                if (isRecord(qVal.counts)) {
                  for (const [ck, cv] of Object.entries(qVal.counts)) {
                    counts[ck] = Math.max(0, Math.floor(asFiniteNumber(cv, 0)));
                  }
                }
                const stRaw = asString(qVal.state, 'LOCKED') as StoryQuestState;
                questsOut[qId] = {
                  questId: qId,
                  state: validStoryStates.has(stRaw) ? stRaw : 'LOCKED',
                  completedObjectiveIds: asStringArray(qVal.completedObjectiveIds),
                  counts,
                  creditedEntityIds: asStringArray(qVal.creditedEntityIds),
                };
              }
            }
            return {
              currentChapterId: asString(sRaw.currentChapterId, 'ch1') || 'ch1',
              trackedQuestId:
                typeof sRaw.trackedQuestId === 'string' ? sRaw.trackedQuestId : null,
              unlockedFlags: asStringArray(sRaw.unlockedFlags),
              quests: questsOut,
            };
          })(),
        }
      : {}),
    ...(isRecord(working.sideQuests)
      ? {
          sideQuests: ((): SavedSideQuestState => {
            const sqRaw = working.sideQuests as Record<string, unknown>;
            const validSideStates = new Set<SideQuestState>([
              'LOCKED',
              'AVAILABLE',
              'ACTIVE',
              'COMPLETED',
              'FAILED',
              'EXPIRED',
            ]);
            const questsOut: Record<string, SideQuestRuntime> = {};
            if (isRecord(sqRaw.quests)) {
              for (const [qId, qVal] of Object.entries(sqRaw.quests)) {
                if (!isRecord(qVal)) continue;
                const counts: Record<string, number> = {};
                if (isRecord(qVal.counts)) {
                  for (const [ck, cv] of Object.entries(qVal.counts)) {
                    counts[ck] = Math.max(0, Math.floor(asFiniteNumber(cv, 0)));
                  }
                }
                const stRaw = asString(qVal.state, 'LOCKED') as SideQuestState;
                questsOut[qId] = {
                  sideQuestId: qId,
                  state: validSideStates.has(stRaw) ? stRaw : 'LOCKED',
                  completedObjectiveIds: asStringArray(qVal.completedObjectiveIds),
                  counts,
                  creditedEntityIds: asStringArray(qVal.creditedEntityIds),
                  completedCount: Math.max(
                    0,
                    Math.floor(asFiniteNumber(qVal.completedCount, 0)),
                  ),
                  acceptedAtWorldHours:
                    typeof qVal.acceptedAtWorldHours === 'number' &&
                    Number.isFinite(qVal.acceptedAtWorldHours)
                      ? qVal.acceptedAtWorldHours
                      : null,
                  lastCompletedAtMs:
                    typeof qVal.lastCompletedAtMs === 'number' &&
                    Number.isFinite(qVal.lastCompletedAtMs)
                      ? qVal.lastCompletedAtMs
                      : null,
                  claimedCycleKeys: asStringArray(qVal.claimedCycleKeys),
                };
              }
            }
            return {
              trackedSideQuestId:
                typeof sqRaw.trackedSideQuestId === 'string'
                  ? sqRaw.trackedSideQuestId
                  : null,
              reputation: Math.max(0, Math.floor(asFiniteNumber(sqRaw.reputation, 0))),
              unlockedFlags: asStringArray(sqRaw.unlockedFlags),
              quests: questsOut,
            };
          })(),
        }
      : {}),
    ...(isRecord(working.crafting)
      ? {
          crafting: ((): SavedCraftingState => {
            const cRaw = working.crafting as Record<string, unknown>;
            return {
              craftedRecipeIds: asStringArray(cRaw.craftedRecipeIds),
              unlockedRecipeIds: asStringArray(cRaw.unlockedRecipeIds),
            };
          })(),
        }
      : {}),
    time: {
      worldHours: asFiniteNumber(timeRaw?.worldHours, 8.5),
      dayCount: Math.max(1, Math.floor(asFiniteNumber(timeRaw?.dayCount, 1))),
      fullDayDurationSeconds: Math.max(
        30,
        asFiniteNumber(timeRaw?.fullDayDurationSeconds, 360),
      ),
      timeScale: Math.max(0, asFiniteNumber(timeRaw?.timeScale, 1)),
      paused: Boolean(timeRaw?.paused),
    },
    weather: {
      currentState: weatherCurr,
      targetState: weatherTarget,
      transitionProgress: Math.max(
        0,
        Math.min(1, asFiniteNumber(weatherRaw?.transitionProgress, 1)),
      ),
      dynamicEnabled:
        typeof weatherRaw?.dynamicEnabled === 'boolean'
          ? weatherRaw.dynamicEnabled
          : true,
      transitionDurationSeconds: Math.max(
        2,
        asFiniteNumber(weatherRaw?.transitionDurationSeconds, 14),
      ),
      quality: weatherQuality,
      windAngleRad: asFiniteNumber(weatherRaw?.windAngleRad, 0.62),
      ...(typeof weatherRaw?.weatherStartTime === 'number' &&
      Number.isFinite(weatherRaw.weatherStartTime)
        ? { weatherStartTime: Math.max(0, weatherRaw.weatherStartTime) }
        : {}),
      ...(typeof weatherRaw?.weatherDuration === 'number' &&
      Number.isFinite(weatherRaw.weatherDuration)
        ? {
            weatherDuration: Math.max(
              30,
              Math.min(900, weatherRaw.weatherDuration),
            ),
          }
        : {}),
      ...(typeof weatherRaw?.weatherRemainingTime === 'number' &&
      Number.isFinite(weatherRaw.weatherRemainingTime)
        ? {
            weatherRemainingTime: Math.max(
              0,
              Math.min(900, weatherRaw.weatherRemainingTime),
            ),
          }
        : {}),
      ...(typeof weatherRaw?.maxStateDurationSeconds === 'number' &&
      Number.isFinite(weatherRaw.maxStateDurationSeconds)
        ? {
            maxStateDurationSeconds: Math.max(
              120,
              Math.min(900, weatherRaw.maxStateDurationSeconds),
            ),
          }
        : {}),
    },
    world: {
      worldSeed,
      worldType,
      difficulty,
      discoveredLandmarkIds: asStringArray(worldRaw.discoveredLandmarkIds),
      collectedInteractableIds: asStringArray(worldRaw.collectedInteractableIds),
      droppedPickups: droppedPickupsArray,
      dialogueFlags: asStringArray(worldRaw.dialogueFlags),
      defeatedEnemyIds: asStringArray(worldRaw.defeatedEnemyIds),
      npcStates: npcStatesArray,
      placedBeds: placedBedsArray,
      placedStations: placedStationsArray,
      ...(playerBuildingsArray.length > 0 ? { playerBuildings: playerBuildingsArray } : {}),
      depletedNodes: depletedNodesArray,
      openedChestIds: asStringArray(worldRaw.openedChestIds),
      ...(doorStatesArray ? { doorStates: doorStatesArray } : {}),
      destroyedIds: asStringArray(worldRaw.destroyedIds),
      ...(customChangesArray.length > 0
        ? { customChanges: customChangesArray }
        : {}),
      killedAnimalIds: asStringArray(worldRaw.killedAnimalIds),
      fogOfWar:
        isRecord(worldRaw.fogOfWar) &&
        typeof worldRaw.fogOfWar.gridSize === 'number' &&
        Number.isFinite(worldRaw.fogOfWar.gridSize) &&
        typeof worldRaw.fogOfWar.discoveredB64 === 'string' &&
        worldRaw.fogOfWar.discoveredB64.length > 0
          ? {
              gridSize: Math.floor(worldRaw.fogOfWar.gridSize),
              discoveredB64: worldRaw.fogOfWar.discoveredB64,
            }
          : undefined,
      waypoint:
        isRecord(worldRaw.waypoint) &&
        typeof worldRaw.waypoint.x === 'number' &&
        Number.isFinite(worldRaw.waypoint.x) &&
        typeof worldRaw.waypoint.z === 'number' &&
        Number.isFinite(worldRaw.waypoint.z)
          ? {
              x: worldRaw.waypoint.x,
              z: worldRaw.waypoint.z,
              ...(typeof worldRaw.waypoint.label === 'string' &&
              worldRaw.waypoint.label.trim().length > 0
                ? { label: worldRaw.waypoint.label.trim().slice(0, 48) }
                : {}),
            }
          : null,
      ...(() => {
        const modSpawnState = sanitizeSavedModSpawnState(worldRaw.modSpawnState);
        return modSpawnState ? { modSpawnState } : {};
      })(),
      ...(() => {
        const modEventState = sanitizeSavedWorldModEventState(worldRaw.modEventState);
        return modEventState ? { modEventState } : {};
      })(),
    },
    ...(isRecord(working.camera)
      ? {
          camera: ((): SavedCameraState => {
            const c = working.camera as Record<string, unknown>;
            const perspRaw = asString(
              c.perspective,
              'third-person',
            ) as CameraPerspective;
            return {
              perspective: VALID_CAMERA_PERSPECTIVES.has(perspRaw)
                ? perspRaw
                : 'third-person',
              sensitivity: Math.max(
                0.3,
                Math.min(2.5, asFiniteNumber(c.sensitivity, 1.0)),
              ),
              distance: Math.max(
                3.2,
                Math.min(11.0, asFiniteNumber(c.distance, 6.4)),
              ),
              height: Math.max(
                0.8,
                Math.min(2.6, asFiniteNumber(c.height, 1.55)),
              ),
              smoothing: Math.max(
                0.3,
                Math.min(2.0, asFiniteNumber(c.smoothing, 1.0)),
              ),
              invertY: Boolean(c.invertY),
              interactionIndicatorOffsetX: Math.max(
                -1.5,
                Math.min(1.5, asFiniteNumber(c.interactionIndicatorOffsetX, 0.55)),
              ),
              interactionIndicatorOffsetY: Math.max(
                -1.0,
                Math.min(1.0, asFiniteNumber(c.interactionIndicatorOffsetY, 0.15)),
              ),
              interactionIndicatorOffsetZ: Math.max(
                -1.5,
                Math.min(1.5, asFiniteNumber(c.interactionIndicatorOffsetZ, 0.0)),
              ),
            };
          })(),
        }
      : {}),
    ...(isRecord(working.villageDev) && isRecord(working.villageDev.villages)
      ? {
          villageDev: working.villageDev as unknown as SaveGameData['villageDev'],
        }
      : {}),
    ...(isRecord(working.audio) &&
    typeof working.audio.footstepVolume === 'number' &&
    Number.isFinite(working.audio.footstepVolume)
      ? {
          audio: {
            footstepVolume: Math.max(
              0,
              Math.min(1, working.audio.footstepVolume),
            ),
          },
        }
      : {}),
    ...(() => {
      const modMetadata = sanitizeWorldModMetadata(working.modMetadata);
      return modMetadata ? { modMetadata } : {};
    })(),
    ...(() => {
      const playerModEventState = sanitizeSavedPlayerModEventState(working.playerModEventState);
      return playerModEventState ? { playerModEventState } : {};
    })(),
  };

  return { data: normalized, migratedFromVersion: detectedVersion };
}
