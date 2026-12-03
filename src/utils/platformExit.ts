export type RuntimePlatform = 'electron' | 'android' | 'web';

export interface DesktopLanBridgeApi {
  startHost: (options?: {
    port?: number;
    roomOptions?: Record<string, unknown>;
  }) => Promise<Record<string, unknown>>;
  stopHost: () => Promise<Record<string, unknown>>;
  getStatus: () => Promise<Record<string, unknown>>;
  getLocalIp: () => Promise<{ ok: boolean; ip: string | null }>;
  discover: (timeoutMs?: number) => Promise<{
    ok: boolean;
    hosts?: Array<Record<string, unknown>>;
    error?: string;
  }>;
}

export interface DesktopWorldStorageApi {
  listWorlds: () => Promise<{ ok: boolean; worldIds?: string[]; error?: string }>;
  readBundle: (worldId: string) => Promise<{
    ok: boolean;
    bundle?: Record<string, unknown>;
    error?: string;
  }>;
  writeBundle: (
    worldId: string,
    bundle: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteWorld: (worldId: string) => Promise<{ ok: boolean; error?: string }>;
}

export interface DesktopSettingsStorageApi {
  readAll: () => Promise<{
    ok: boolean;
    enabled?: boolean;
    hasAny?: boolean;
    rootPath?: string;
    settings?: Record<string, Record<string, unknown>>;
    error?: string;
  }>;
  writeSetting: (
    settingKey: 'game' | 'graphics' | 'audio' | 'controls' | 'controller' | 'language',
    payload: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string }>;
  readProfile: () => Promise<{
    ok: boolean;
    profile?: Record<string, unknown>;
    error?: string;
  }>;
  writeProfile: (
    payload: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string }>;
}

interface DesktopAppApi {
  isDesktop?: boolean;
  platform?: string;
  toggleFullscreen?: () => Promise<boolean>;
  isFullscreen?: () => Promise<boolean>;
  quitApp?: () => Promise<void>;
  getAppVersion?: () => Promise<string>;
  getBuildVersionInfo?: () => Promise<{
    gameVersion: string;
    minimumSupportedGameVersion: string;
    buildChannel: 'release' | 'development';
    isReleaseBuild: boolean;
    gitTag: string | null;
    source: string;
  }>;
  lan?: DesktopLanBridgeApi;
  worldStorage?: DesktopWorldStorageApi;
  settingsStorage?: DesktopSettingsStorageApi;
  openExternalUrl?: (url: string) => Promise<{ ok: boolean; error?: string }>;
  aiCredentials?: {
    getStatus: () => Promise<Record<string, unknown>>;
    saveKey: (providerId: string, apiKey: string) => Promise<Record<string, unknown>>;
    deleteKey: (providerId: string) => Promise<Record<string, unknown>>;
    clearAll: () => Promise<Record<string, unknown>>;
  };
  aiProvider?: {
    httpRequest: (spec: Record<string, unknown>) => Promise<Record<string, unknown>>;
  };
}

export type AndroidStorageState =
  | 'initialized'
  | 'available'
  | 'permission_required'
  | 'not_accessible';

export interface AndroidStorageStatus {
  ok: boolean;
  platform: 'android';
  state: AndroidStorageState;
  mode: 'direct' | 'saf' | 'none';
  path: string;
  writable: boolean;
  initialized: boolean;
  sdkInt?: number;
  canRequestAllFiles?: boolean;
  hasSafGrant?: boolean;
  migratedWorldsCount?: number;
  lastError?: string;
}

interface AndroidNativeBridgeApi {
  exitApp?: () => void;
  shareText?: (title: string, text: string, url: string) => void;
  startLanHost?: (port: number, roomOptionsJson: string) => string;
  stopLanHost?: () => string;
  getLanStatus?: () => string;
  getLocalIp?: () => string;
  discoverLanHosts?: (timeoutMs: number) => string;
  listSavedWorldIds?: () => string;
  readWorldBundle?: (worldId: string) => string;
  writeWorldBundle?: (worldId: string, bundleJson: string) => string;
  deleteWorldBundle?: (worldId: string) => string;
  getStorageStatus?: () => string;
  requestStoragePermission?: () => void;
  requestSafFolderAccess?: () => void;
  readAllSettings?: () => string;
  writeSettingFile?: (settingKey: string, jsonContent: string) => string;
  writeProfileFile?: (jsonContent: string) => string;
  readProfileFile?: () => string;
  setOrientation?: (mode: string) => void;
  getOrientation?: () => string;
  getControllersSnapshotJson?: () => string;
  vibrateController?: (
    deviceId: number,
    durationMs: number,
    strongMagnitude: number,
    weakMagnitude: number,
  ) => boolean;
  openExternalUrl?: (url: string) => boolean;
  getAiSecretStatus?: () => string;
  saveAiSecret?: (providerId: string, apiKey: string) => string;
  deleteAiSecret?: (providerId: string) => string;
  clearAllAiSecrets?: () => string;
  performAiHttpRequestAsync?: (requestId: string, specJson: string) => void;
  abortAiHttpRequest?: (requestId: string) => void;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

declare global {
  interface Window {
    desktopApp?: DesktopAppApi;
    AndroidNativeBridge?: AndroidNativeBridgeApi;
    Capacitor?: CapacitorGlobal;
    __onAndroidStorageStatusChanged?: (statusJson: string) => void;
    __onAndroidControllerUpdate?: (payloadJson: string) => void;
    __onAndroidAiHttpResponse?: (requestId: string, responseJson: string) => void;
  }
}

export function detectRuntimePlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'web';
  if (window.desktopApp?.isDesktop) {
    return 'electron';
  }
  if (
    window.AndroidNativeBridge?.exitApp ||
    (window.Capacitor?.isNativePlatform?.() &&
      window.Capacitor?.getPlatform?.() === 'android')
  ) {
    return 'android';
  }
  return 'web';
}

export async function performPlatformExit(): Promise<{
  exited: boolean;
  platform: RuntimePlatform;
}> {
  const platform = detectRuntimePlatform();

  if (platform === 'electron' && window.desktopApp?.quitApp) {
    try {
      await window.desktopApp.quitApp();
      return { exited: true, platform };
    } catch {
      return { exited: false, platform };
    }
  }

  if (platform === 'android' && window.AndroidNativeBridge?.exitApp) {
    try {
      window.AndroidNativeBridge.exitApp();
      return { exited: true, platform };
    } catch {
      return { exited: false, platform };
    }
  }

  // Web browsers cannot safely close arbitrary tabs via script;
  // callers should show an informational notice instead of window.close().
  return { exited: false, platform: 'web' };
}

/**
 * Opens an external provider URL safely without using window.open or appending secrets.
 * Validates strictly HTTPS URLs with no embedded credentials.
 */
export async function openSafeExternalUrl(rawUrl: string): Promise<boolean> {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  let safeUrl = '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    safeUrl = parsed.toString();
  } catch {
    return false;
  }

  const platform = detectRuntimePlatform();
  if (platform === 'electron' && window.desktopApp?.openExternalUrl) {
    try {
      const res = await window.desktopApp.openExternalUrl(safeUrl);
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }
  if (platform === 'android' && window.AndroidNativeBridge?.openExternalUrl) {
    try {
      return Boolean(window.AndroidNativeBridge.openExternalUrl(safeUrl));
    } catch {
      return false;
    }
  }
  if (typeof document !== 'undefined') {
    const anchor = document.createElement('a');
    anchor.href = safeUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return true;
  }
  return false;
}
