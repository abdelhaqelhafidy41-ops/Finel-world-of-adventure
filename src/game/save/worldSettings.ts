import { detectRuntimePlatform } from '../../utils/platformExit';
import { getBaseMaxStaminaForMode, isInfiniteStaminaMode, STAMINA_CONFIG_VERSION } from '../player/staminaConfig';
import { MAX_DAY_DURATION_SECONDS, MIN_DAY_DURATION_SECONDS } from '../world/TimeManager';
import type { WeatherState } from '../world/WeatherManager';
import {
  persistWorldBundle,
  readPersistentWorldBundle,
} from './LocalWorldStorage';
import { getSaveStorageKey, SaveManager } from './SaveManager';
import { migrateSaveData } from './saveMigrations';
import type {
  DifficultyLevel,
  SaveGameData,
  SaveGameMeta,
  SaveSlotId,
  WorldType,
} from './saveTypes';

export interface PerWorldSettings {
  worldType: WorldType;
  difficulty: DifficultyLevel;
  fullDayDurationSeconds: number;
  timePaused: boolean;
  weatherDynamicEnabled: boolean;
  weatherState: WeatherState;
  weatherTransitionDurationSeconds: number;
}

export type LoadWorldSettingsResult =
  | { ok: true; meta: SaveGameMeta; settings: PerWorldSettings }
  | { ok: false; error: string };

export type SaveWorldSettingsResult =
  | { ok: true; meta: SaveGameMeta; settings: PerWorldSettings }
  | { ok: false; error: string };

const VALID_WORLD_TYPES = new Set<WorldType>([
  'normal',
  'adventure',
  'survival',
  'creative',
]);
const VALID_DIFFICULTIES = new Set<DifficultyLevel>(['easy', 'normal', 'hard']);
const VALID_WEATHER_STATES = new Set<WeatherState>([
  'clear',
  'cloudy',
  'rain',
  'storm',
  'fog',
]);

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizePerWorldSettings(
  input: Partial<PerWorldSettings>,
): PerWorldSettings {
  const worldType: WorldType =
    input.worldType && VALID_WORLD_TYPES.has(input.worldType)
      ? input.worldType
      : 'normal';
  const difficulty: DifficultyLevel =
    input.difficulty && VALID_DIFFICULTIES.has(input.difficulty)
      ? input.difficulty
      : 'normal';
  const fullDayDurationSeconds = Math.round(
    clampNumber(
      input.fullDayDurationSeconds,
      360,
      MIN_DAY_DURATION_SECONDS,
      MAX_DAY_DURATION_SECONDS,
    ),
  );
  const timePaused = Boolean(input.timePaused);
  const weatherDynamicEnabled =
    typeof input.weatherDynamicEnabled === 'boolean'
      ? input.weatherDynamicEnabled
      : true;
  const weatherState: WeatherState =
    input.weatherState && VALID_WEATHER_STATES.has(input.weatherState)
      ? input.weatherState
      : 'clear';
  const weatherTransitionDurationSeconds = Math.round(
    clampNumber(input.weatherTransitionDurationSeconds, 14, 2, 40),
  );

  return {
    worldType,
    difficulty,
    fullDayDurationSeconds,
    timePaused,
    weatherDynamicEnabled,
    weatherState,
    weatherTransitionDurationSeconds,
  };
}

export function extractPerWorldSettings(data: SaveGameData): PerWorldSettings {
  return normalizePerWorldSettings({
    worldType: data.meta.worldType ?? data.world.worldType,
    difficulty: data.meta.difficulty ?? data.world.difficulty,
    fullDayDurationSeconds: data.time.fullDayDurationSeconds,
    timePaused: data.time.paused,
    weatherDynamicEnabled: data.weather.dynamicEnabled,
    weatherState: data.weather.currentState ?? data.meta.weatherState,
    weatherTransitionDurationSeconds: data.weather.transitionDurationSeconds,
  });
}

export function applyPerWorldSettingsToSaveData(
  source: SaveGameData,
  nextRaw: PerWorldSettings,
  nowMs = Date.now(),
): SaveGameData {
  const next = normalizePerWorldSettings(nextRaw);
  const infinite = isInfiniteStaminaMode(next.worldType);
  const prevFiniteStamina =
    typeof source.player.stamina === 'number' && Number.isFinite(source.player.stamina)
      ? source.player.stamina
      : null;
  const nextStamina = infinite
    ? Infinity
    : prevFiniteStamina !== null && !source.player.staminaIsInfinite
      ? prevFiniteStamina
      : getBaseMaxStaminaForMode(next.worldType);

  const weatherStateChanged =
    next.weatherState !== source.weather.currentState ||
    next.weatherState !== source.weather.targetState;

  return {
    ...source,
    meta: {
      ...source.meta,
      worldType: next.worldType,
      difficulty: next.difficulty,
      weatherState: next.weatherState,
      savedAtMs: nowMs,
      savedAtIso: new Date(nowMs).toISOString(),
    },
    player: {
      ...source.player,
      stamina: nextStamina,
      staminaIsInfinite: infinite,
      staminaConfigVersion: STAMINA_CONFIG_VERSION,
    },
    time: {
      ...source.time,
      fullDayDurationSeconds: next.fullDayDurationSeconds,
      paused: next.timePaused,
    },
    weather: {
      ...source.weather,
      dynamicEnabled: next.weatherDynamicEnabled,
      transitionDurationSeconds: next.weatherTransitionDurationSeconds,
      ...(weatherStateChanged
        ? {
            currentState: next.weatherState,
            targetState: next.weatherState,
            transitionProgress: 1,
          }
        : {}),
    },
    world: {
      ...source.world,
      worldType: next.worldType,
      difficulty: next.difficulty,
    },
  };
}

function readLocalStorageSave(slotId: SaveSlotId): SaveGameData | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getSaveStorageKey(slotId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const migrated = migrateSaveData(parsed);
    if (!migrated) return null;
    migrated.data.meta.slotId = slotId;
    migrated.data.meta.worldId = migrated.data.meta.worldId || slotId;
    return migrated.data;
  } catch {
    return null;
  }
}

function writeLocalStorageMirror(slotId: SaveSlotId, data: SaveGameData): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(getSaveStorageKey(slotId), JSON.stringify(data));
    return true;
  } catch {
    try {
      const lean: SaveGameData = {
        ...data,
        meta: { ...data.meta, thumbnailDataUrl: undefined },
      };
      localStorage.setItem(getSaveStorageKey(slotId), JSON.stringify(lean));
      return true;
    } catch {
      return false;
    }
  }
}

async function resolveAuthoritativeWorldSave(
  slotId: SaveSlotId,
): Promise<SaveGameData | null> {
  const [diskData, localData] = await Promise.all([
    readPersistentWorldBundle(slotId).catch(() => null),
    Promise.resolve(readLocalStorageSave(slotId)),
  ]);

  if (diskData && localData) {
    // Prefer persistent per-world disk/IndexedDB copy when newer or equal,
    // and preserve thumbnail if localStorage copy lacked it.
    if (diskData.meta.savedAtMs >= localData.meta.savedAtMs) {
      return diskData;
    }
    return {
      ...localData,
      meta: {
        ...localData.meta,
        thumbnailDataUrl:
          localData.meta.thumbnailDataUrl ?? diskData.meta.thumbnailDataUrl,
      },
    };
  }

  return diskData ?? localData ?? null;
}

export async function loadPerWorldSettings(
  slotId: SaveSlotId,
): Promise<LoadWorldSettingsResult> {
  try {
    const data = await resolveAuthoritativeWorldSave(slotId);
    if (!data) {
      return { ok: false, error: 'World save data could not be loaded.' };
    }
    return {
      ok: true,
      meta: data.meta,
      settings: extractPerWorldSettings(data),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load world settings.',
    };
  }
}

export async function savePerWorldSettings(
  slotId: SaveSlotId,
  nextSettings: PerWorldSettings,
): Promise<SaveWorldSettingsResult> {
  try {
    const existing = await resolveAuthoritativeWorldSave(slotId);
    if (!existing) {
      return { ok: false, error: 'Selected world save data could not be found.' };
    }

    const updated = applyPerWorldSettingsToSaveData(existing, nextSettings);
    const validated = migrateSaveData(updated);
    if (!validated) {
      return { ok: false, error: 'Updated world settings failed validation.' };
    }

    validated.data.meta.slotId = slotId;
    validated.data.meta.worldId = validated.data.meta.worldId || slotId;

    const bundlePersisted = await persistWorldBundle(slotId, validated.data);
    const mirrorSaved = writeLocalStorageMirror(slotId, validated.data);

    const hasPrimaryBundleStorage =
      detectRuntimePlatform() !== 'web' || typeof indexedDB !== 'undefined';

    if (!bundlePersisted && (hasPrimaryBundleStorage || !mirrorSaved)) {
      return {
        ok: false,
        error: 'Failed to write updated settings to the world save files.',
      };
    }

    SaveManager.notifyCloudSave(slotId);

    return {
      ok: true,
      meta: validated.data.meta,
      settings: extractPerWorldSettings(validated.data),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save world settings.',
    };
  }
}
