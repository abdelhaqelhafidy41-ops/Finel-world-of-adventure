import {
  DEFAULT_CONTROLLER_MAPPINGS,
} from './ControllerProfiles';
import {
  CONTROLLER_BUTTON_IDS,
  CONTROLLER_LOGICAL_ACTIONS,
  type ActiveInputDevice,
  type ControllerAnalogSettings,
  type ControllerFamily,
  type ControllerProfileSelection,
  type ControllerSettings,
  type ControllerSlotIndex,
  type ControllerVibrationSettings,
  type CustomControllerMappings,
  type PreferredInputMode,
} from './ControllerTypes';
import { syncControllerSettingsToAndroid } from '../settings/AndroidSettingsSync';
import { syncControllerSettingsToWindows } from '../settings/WindowsSettingsSync';

export const CONTROLLER_SETTINGS_STORAGE_KEY = 'woa_controller_settings_v1';

const VALID_FAMILIES = new Set<ControllerFamily>([
  'ps3',
  'ps4',
  'xbox',
  'generic',
]);

const VALID_PROFILE_SELECTIONS = new Set<ControllerProfileSelection>([
  'auto',
  'ps3',
  'ps4',
  'xbox',
  'generic',
]);

const VALID_PREFERRED_INPUTS = new Set<PreferredInputMode>([
  'auto',
  'controller',
  'keyboard_mouse',
  'touch',
]);

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function createDefaultControllerSettings(): ControllerSettings {
  return {
    version: 1,
    preferredInputDevice: 'auto',
    hideTouchControlsWhenControllerConnected: false,
    activePlayerSlot: 0,
    profileOverride: 'auto',
    analog: {
      deadZone: 0.16,
      moveSensitivity: 1.0,
      cameraSensitivity: 1.15,
      invertY: false,
      invertX: false,
    },
    vibration: {
      enabled: true,
      intensity: 0.85,
    },
    customMappings: {},
  };
}

function sanitizeCustomMappings(raw: unknown): CustomControllerMappings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: CustomControllerMappings = {};
  for (const family of VALID_FAMILIES) {
    const rawFamilyMap = (raw as Record<string, unknown>)[family];
    if (!rawFamilyMap || typeof rawFamilyMap !== 'object' || Array.isArray(rawFamilyMap)) {
      continue;
    }
    const cleanFamilyMap: CustomControllerMappings[ControllerFamily] = {};
    for (const action of CONTROLLER_LOGICAL_ACTIONS) {
      const btn = (rawFamilyMap as Record<string, unknown>)[action];
      if (
        typeof btn === 'string' &&
        (CONTROLLER_BUTTON_IDS as readonly string[]).includes(btn) &&
        btn !== DEFAULT_CONTROLLER_MAPPINGS[action]
      ) {
        cleanFamilyMap[action] = btn as (typeof CONTROLLER_BUTTON_IDS)[number];
      }
    }
    if (Object.keys(cleanFamilyMap).length > 0) {
      out[family] = cleanFamilyMap;
    }
  }
  return out;
}

export function sanitizeControllerSettings(
  raw: unknown,
): ControllerSettings {
  const def = createDefaultControllerSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return def;
  }
  const src = raw as Partial<ControllerSettings>;
  const rawAnalog: Partial<ControllerAnalogSettings> = src.analog ?? {};
  const rawVib: Partial<ControllerVibrationSettings> = src.vibration ?? {};

  const slotCandidate =
    typeof src.activePlayerSlot === 'number' ? Math.round(src.activePlayerSlot) : 0;
  const activePlayerSlot: ControllerSlotIndex =
    slotCandidate === 1 || slotCandidate === 2 || slotCandidate === 3
      ? slotCandidate
      : 0;

  return {
    version: 1,
    preferredInputDevice:
      src.preferredInputDevice &&
      VALID_PREFERRED_INPUTS.has(src.preferredInputDevice)
        ? src.preferredInputDevice
        : def.preferredInputDevice,
    hideTouchControlsWhenControllerConnected: Boolean(
      src.hideTouchControlsWhenControllerConnected,
    ),
    activePlayerSlot,
    profileOverride:
      src.profileOverride && VALID_PROFILE_SELECTIONS.has(src.profileOverride)
        ? src.profileOverride
        : def.profileOverride,
    analog: {
      deadZone: Number(
        clampNumber(rawAnalog.deadZone, def.analog.deadZone, 0.04, 0.42).toFixed(2),
      ),
      moveSensitivity: Number(
        clampNumber(
          rawAnalog.moveSensitivity,
          def.analog.moveSensitivity,
          0.5,
          1.8,
        ).toFixed(2),
      ),
      cameraSensitivity: Number(
        clampNumber(
          rawAnalog.cameraSensitivity,
          def.analog.cameraSensitivity,
          0.3,
          2.6,
        ).toFixed(2),
      ),
      invertY:
        typeof rawAnalog.invertY === 'boolean'
          ? rawAnalog.invertY
          : def.analog.invertY,
      invertX:
        typeof rawAnalog.invertX === 'boolean'
          ? rawAnalog.invertX
          : def.analog.invertX,
    },
    vibration: {
      enabled:
        typeof rawVib.enabled === 'boolean'
          ? rawVib.enabled
          : def.vibration.enabled,
      intensity: Number(
        clampNumber(rawVib.intensity, def.vibration.intensity, 0.1, 1.0).toFixed(
          2,
        ),
      ),
    },
    customMappings: sanitizeCustomMappings(src.customMappings),
  };
}

export function loadControllerSettings(): ControllerSettings {
  if (typeof localStorage === 'undefined') {
    return createDefaultControllerSettings();
  }
  try {
    const raw = localStorage.getItem(CONTROLLER_SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultControllerSettings();
    return sanitizeControllerSettings(JSON.parse(raw));
  } catch {
    return createDefaultControllerSettings();
  }
}

export function saveControllerSettings(
  settings: ControllerSettings,
): ControllerSettings {
  const clean = sanitizeControllerSettings(settings);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CONTROLLER_SETTINGS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota errors
    }
  }
  syncControllerSettingsToAndroid(clean);
  syncControllerSettingsToWindows(clean);
  return clean;
}

export function shouldShowTouchControlsWithController(opts: {
  baseShowMobileControls: boolean;
  anyControllerConnected: boolean;
  controllerSettings: ControllerSettings;
  customizeMode?: boolean;
  activeInputDevice?: ActiveInputDevice;
}): boolean {
  if (opts.customizeMode) return true;
  if (!opts.baseShowMobileControls) return false;
  if (
    opts.anyControllerConnected &&
    opts.controllerSettings.hideTouchControlsWhenControllerConnected
  ) {
    return false;
  }
  return true;
}
