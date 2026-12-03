import type {
  AIDialogueLanguage,
  AIMaxLengthPreset,
  AIProviderCapabilities,
  AIProviderId,
  AISettings,
} from './aiTypes';

const AI_SETTINGS_STORAGE_KEY = 'woa_ai_settings_v1';
const LEGACY_AI_ENABLED_STORAGE_KEY = 'woa_ai_dialogue_enabled_v1';

export const OFFICIAL_KEY_URLS: Record<AIProviderId, string> = {
  gemini: '',
  openai: 'https://platform.openai.com/api-keys',
  anthropic: 'https://console.anthropic.com/settings/keys',
  custom: '',
};

export const AI_PROVIDER_CATALOG: Record<AIProviderId, AIProviderCapabilities> = {
  gemini: {
    id: 'gemini',
    nameEn: 'Google Gemini',
    nameAr: 'جوجل جيميناي (Google Gemini)',
    keyManagementUrl: '',
    defaultModel: 'gemini-4-hydrogen',
    supportsTemperature: false,
    supportsModelListing: true,
    supportsCustomEndpoint: false,
    knownModels: [
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended)', supportsTemperature: false },
      { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', supportsTemperature: false },
    ],
  },
  openai: {
    id: 'openai',
    nameEn: 'OpenAI',
    nameAr: 'أوبن إيه آي (OpenAI)',
    keyManagementUrl: OFFICIAL_KEY_URLS.openai,
    defaultModel: 'gpt-4o-mini',
    supportsTemperature: true,
    supportsModelListing: true,
    supportsCustomEndpoint: false,
    knownModels: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini (Recommended)', supportsTemperature: true },
      { id: 'gpt-4o', label: 'GPT-4o', supportsTemperature: true },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', supportsTemperature: true },
      { id: 'o4-mini', label: 'o4-mini (Reasoning)', supportsTemperature: false },
    ],
  },
  anthropic: {
    id: 'anthropic',
    nameEn: 'Anthropic Claude',
    nameAr: 'أنثروبيك كلود (Anthropic Claude)',
    keyManagementUrl: OFFICIAL_KEY_URLS.anthropic,
    defaultModel: 'claude-sonnet-4-20250514',
    supportsTemperature: true,
    supportsModelListing: true,
    supportsCustomEndpoint: false,
    knownModels: [
      { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4 (Recommended)', supportsTemperature: true },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', supportsTemperature: true },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', supportsTemperature: true },
    ],
  },
  custom: {
    id: 'custom',
    nameEn: 'Custom OpenAI-Compatible',
    nameAr: 'مزود مخصص (متوافق مع OpenAI)',
    keyManagementUrl: '',
    defaultModel: '',
    supportsTemperature: true,
    supportsModelListing: true,
    supportsCustomEndpoint: true,
    knownModels: [],
  },
};

export function createDefaultAISettings(): AISettings {
  return {
    enabled: true,
    provider: 'gemini',
    modelsByProvider: {
      gemini: AI_PROVIDER_CATALOG.gemini.defaultModel,
      openai: AI_PROVIDER_CATALOG.openai.defaultModel,
      anthropic: AI_PROVIDER_CATALOG.anthropic.defaultModel,
      custom: AI_PROVIDER_CATALOG.custom.defaultModel,
    },
    customEndpoint: '',
    customKeyUrl: '',
    responseLanguage: 'auto',
    temperature: 0.7,
    maxResponseLength: 'medium',
    timeoutMs: 15000,
    historyEnabled: true,
    maxHistoryTurns: 16,
    useServerProxyWhenAvailable: true,
  };
}

export function isLocalOrLanHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return false;
}

/**
 * Validates and normalizes custom OpenAI-compatible base URLs.
 * - Requires HTTPS for remote hosts (blocks cleartext remote URLs, query params, fragments, or embedded credentials).
 * - Permits HTTP strictly for explicit localhost or RFC1918 LAN endpoints (e.g., local Ollama/LM Studio).
 */
export function normalizeCustomEndpointUrl(raw: string): {
  valid: boolean;
  normalized: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      return { valid: false, normalized: '' };
    }
    const isHttps = parsed.protocol === 'https:';
    const isAllowedLocalHttp =
      parsed.protocol === 'http:' && isLocalOrLanHostname(parsed.hostname);
    if (!isHttps && !isAllowedLocalHttp) {
      return { valid: false, normalized: '' };
    }
    // Never retain query strings or fragments where secrets might accidentally be pasted
    parsed.search = '';
    parsed.hash = '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const normalized = `${parsed.origin}${cleanPath}`;
    return { valid: true, normalized };
  } catch {
    return { valid: false, normalized: '' };
  }
}

export function normalizeHttpsUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function doesModelSupportTemperature(
  provider: AIProviderId,
  modelId: string,
): boolean {
  const caps = AI_PROVIDER_CATALOG[provider];
  if (!caps.supportsTemperature) return false;
  const known = caps.knownModels.find((m) => m.id === modelId);
  if (known && typeof known.supportsTemperature === 'boolean') {
    return known.supportsTemperature;
  }
  const lower = modelId.trim().toLowerCase();
  if (
    provider === 'openai' &&
    (/^o[134](?:-|$)/.test(lower) || /^gpt-5(?:-|$)/.test(lower))
  ) {
    return false;
  }
  return true;
}

export function maxTokensForPreset(preset: AIMaxLengthPreset): number {
  switch (preset) {
    case 'short':
      return 160;
    case 'detailed':
      return 420;
    case 'medium':
    default:
      return 260;
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function sanitizeModelId(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 120);
  if (!trimmed) return fallback;
  // Reject whitespace/newlines in model identifiers
  if (/[\r\n\t]/.test(trimmed)) return fallback;
  return trimmed;
}

function sanitizeGeminiModelId(value: unknown, fallback: string): string {
  const clean = sanitizeModelId(value, fallback).replace(/^models\//, '').toLowerCase();
  if (clean === 'gemini-3.1-flash-lite' || clean === 'gemini-4-hydrogen') {
    return clean;
  }
  return fallback;
}

function sanitizeAISettings(raw: unknown): AISettings {
  const defaults = createDefaultAISettings();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;

  const provider: AIProviderId =
    obj.provider === 'gemini' ||
    obj.provider === 'openai' ||
    obj.provider === 'anthropic' ||
    obj.provider === 'custom'
      ? obj.provider
      : defaults.provider;

  const rawModels =
    obj.modelsByProvider && typeof obj.modelsByProvider === 'object'
      ? (obj.modelsByProvider as Record<string, unknown>)
      : {};

  const modelsByProvider: Record<AIProviderId, string> = {
    gemini: sanitizeGeminiModelId(rawModels.gemini, defaults.modelsByProvider.gemini),
    openai: sanitizeModelId(rawModels.openai, defaults.modelsByProvider.openai),
    anthropic: sanitizeModelId(
      rawModels.anthropic,
      defaults.modelsByProvider.anthropic,
    ),
    custom: sanitizeModelId(rawModels.custom, defaults.modelsByProvider.custom),
  };

  const responseLanguage: AIDialogueLanguage =
    obj.responseLanguage === 'auto' ||
    obj.responseLanguage === 'en' ||
    obj.responseLanguage === 'ar'
      ? obj.responseLanguage
      : defaults.responseLanguage;

  const maxResponseLength: AIMaxLengthPreset =
    obj.maxResponseLength === 'short' ||
    obj.maxResponseLength === 'medium' ||
    obj.maxResponseLength === 'detailed'
      ? obj.maxResponseLength
      : defaults.maxResponseLength;

  const rawEndpoint = typeof obj.customEndpoint === 'string' ? obj.customEndpoint : '';
  const endpointCheck = normalizeCustomEndpointUrl(rawEndpoint);

  const customKeyUrl =
    typeof obj.customKeyUrl === 'string'
      ? normalizeHttpsUrl(obj.customKeyUrl)
      : '';

  return {
    enabled:
      typeof obj.enabled === 'boolean' ? obj.enabled : defaults.enabled,
    provider,
    modelsByProvider,
    customEndpoint: endpointCheck.valid ? endpointCheck.normalized : '',
    customKeyUrl,
    responseLanguage,
    temperature: Number(
      clampNumber(obj.temperature, 0, 1.2, defaults.temperature).toFixed(2),
    ),
    maxResponseLength,
    timeoutMs: Math.round(
      clampNumber(obj.timeoutMs, 5000, 30000, defaults.timeoutMs),
    ),
    historyEnabled:
      typeof obj.historyEnabled === 'boolean'
        ? obj.historyEnabled
        : defaults.historyEnabled,
    maxHistoryTurns: Math.round(
      clampNumber(obj.maxHistoryTurns, 4, 30, defaults.maxHistoryTurns),
    ),
    useServerProxyWhenAvailable:
      typeof obj.useServerProxyWhenAvailable === 'boolean'
        ? obj.useServerProxyWhenAvailable
        : defaults.useServerProxyWhenAvailable,
  };
}

export class AISettingsManager {
  private settings: AISettings;
  private readonly listeners = new Set<(settings: AISettings) => void>();

  constructor() {
    this.settings = this.loadFromStorage();
  }

  private loadFromStorage(): AISettings {
    if (typeof localStorage === 'undefined') {
      return createDefaultAISettings();
    }
    try {
      const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
      if (raw) {
        return sanitizeAISettings(JSON.parse(raw));
      }
      const legacyEnabled = localStorage.getItem(LEGACY_AI_ENABLED_STORAGE_KEY);
      const defaults = createDefaultAISettings();
      if (legacyEnabled === 'false') {
        defaults.enabled = false;
      }
      return defaults;
    } catch {
      return createDefaultAISettings();
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        AI_SETTINGS_STORAGE_KEY,
        JSON.stringify(this.settings),
      );
      localStorage.setItem(
        LEGACY_AI_ENABLED_STORAGE_KEY,
        this.settings.enabled ? 'true' : 'false',
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  private emit(): void {
    const snap = this.getSettings();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  public getSettings(): AISettings {
    return {
      ...this.settings,
      modelsByProvider: { ...this.settings.modelsByProvider },
    };
  }

  public getActiveModel(settings: AISettings = this.settings): string {
    const configured = settings.modelsByProvider[settings.provider]?.trim();
    if (configured) return configured;
    return AI_PROVIDER_CATALOG[settings.provider].defaultModel;
  }

  public updateSettings(patch: Partial<AISettings>): AISettings {
    const merged: AISettings = {
      ...this.settings,
      ...patch,
      modelsByProvider: {
        ...this.settings.modelsByProvider,
        ...(patch.modelsByProvider ?? {}),
      },
    };
    // Preserve customEndpoint string during editing only if valid, otherwise allow explicit clear
    const next = sanitizeAISettings(merged);
    if (
      typeof patch.customEndpoint === 'string' &&
      patch.customEndpoint.trim() === ''
    ) {
      next.customEndpoint = '';
    }
    this.settings = next;
    this.persist();
    this.emit();
    return this.getSettings();
  }

  public resetPreferencesKeepKeys(): AISettings {
    this.settings = createDefaultAISettings();
    this.persist();
    this.emit();
    return this.getSettings();
  }

  public subscribe(listener: (settings: AISettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

let sharedAISettingsManager: AISettingsManager | null = null;

export function getAISettingsManager(): AISettingsManager {
  if (!sharedAISettingsManager) {
    sharedAISettingsManager = new AISettingsManager();
  }
  return sharedAISettingsManager;
}
