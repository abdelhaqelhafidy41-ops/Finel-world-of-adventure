import type { Language } from '../i18n/translations';
import type { NpcRole, NpcRoutinePeriod } from '../types';

export type AIProviderId = 'gemini' | 'openai' | 'anthropic' | 'custom';

export type AIDialogueLanguage = 'auto' | 'en' | 'ar';

export type AIMaxLengthPreset = 'short' | 'medium' | 'detailed';

export type AIStorageKind =
  | 'android_keystore'
  | 'windows_dpapi'
  | 'browser_encrypted_local'
  | 'server_env'
  | 'none';

export type AIAvailabilityStatus =
  | 'unknown'
  | 'available'
  | 'unavailable'
  | 'disabled';

export type AIErrorCode =
  | 'none'
  | 'disabled'
  | 'missing_key'
  | 'invalid_key'
  | 'quota_exceeded'
  | 'rate_limited'
  | 'model_not_found'
  | 'invalid_endpoint'
  | 'cors_blocked'
  | 'network_offline'
  | 'timeout'
  | 'aborted'
  | 'malformed_response'
  | 'provider_error';

export interface AIModelOption {
  id: string;
  label: string;
  supportsTemperature?: boolean;
}

export interface AIProviderCapabilities {
  id: AIProviderId;
  nameEn: string;
  nameAr: string;
  keyManagementUrl: string;
  defaultModel: string;
  supportsTemperature: boolean;
  supportsModelListing: boolean;
  supportsCustomEndpoint: boolean;
  knownModels: AIModelOption[];
}

export interface ProviderCredentialStatus {
  providerId: AIProviderId;
  configured: boolean;
  maskedHint: string;
  updatedAt?: number;
}

export interface CredentialStoreStatus {
  storageKind: AIStorageKind;
  encryptionAvailable: boolean;
  providers: Record<AIProviderId, ProviderCredentialStatus>;
}

/**
 * Non-secret AI preferences stored separately from API keys, world saves,
 * world exports, cloud backups, and multiplayer packets.
 */
export interface AISettings {
  enabled: boolean;
  provider: AIProviderId;
  modelsByProvider: Record<AIProviderId, string>;
  customEndpoint: string;
  customKeyUrl: string;
  responseLanguage: AIDialogueLanguage;
  temperature: number;
  maxResponseLength: AIMaxLengthPreset;
  timeoutMs: number;
  historyEnabled: boolean;
  maxHistoryTurns: number;
  useServerProxyWhenAvailable: boolean;
}

export interface AINpcContext {
  npcId: string;
  name: string;
  role: NpcRole;
  title: string;
  location: string;
  personality: string;
  routineLabel: string;
  routinePeriod: NpcRoutinePeriod;
  settlementName?: string;
  isMerchant?: boolean;
  merchantOffers?: string[];
  npcQuests?: string[];
}

export interface AIWorldContext {
  biome: string;
  timeOfDay: string;
  weather: string;
  playerLevel: number;
  activeQuests: string[];
  completedQuests: string[];
  settlementName?: string;
}

export interface NpcChatTurn {
  id: string;
  role: 'player' | 'npc';
  text: string;
  timestamp: number;
  source: 'gemini' | AIProviderId | 'server' | 'fallback';
  lang: Language;
  model?: string;
}

export interface AIProviderRequest {
  npc: AINpcContext;
  playerMessage: string;
  history: Array<{ role: 'player' | 'npc'; text: string }>;
  worldContext: AIWorldContext;
  language: Language;
  signal?: AbortSignal;
}

export interface AIProviderResponse {
  ok: boolean;
  reply?: string;
  available?: boolean;
  reason?: string;
  errorCode?: AIErrorCode;
  provider?: AIProviderId | 'server';
  model?: string;
  latencyMs?: number;
}

export interface AITestConnectionResult {
  ok: boolean;
  provider: AIProviderId;
  model: string;
  errorCode: AIErrorCode;
  message?: string;
  latencyMs?: number;
}

export interface AIModelListResult {
  ok: boolean;
  models: AIModelOption[];
  errorCode: AIErrorCode;
  message?: string;
  fromFallback?: boolean;
}

export interface IAIProvider {
  readonly name: string;
  checkStatus(): Promise<{ available: boolean }>;
  generateNpcReply(request: AIProviderRequest): Promise<AIProviderResponse>;
}

export type AIAuthScheme =
  | 'gemini_header'
  | 'bearer'
  | 'anthropic_header'
  | 'none';

export interface AIHttpRequestSpec {
  providerId: AIProviderId;
  url: string;
  method: 'GET' | 'POST';
  authScheme: AIAuthScheme;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs: number;
  signal?: AbortSignal;
  /** Used ONLY in pure Web browser mode or unit tests; native bridges ignore it and read from OS secure storage. */
  webApiKeyOverride?: string;
}

export interface AIHttpResponseSpec {
  ok: boolean;
  status: number;
  bodyText: string;
  networkError?: string;
  timedOut?: boolean;
  aborted?: boolean;
  corsBlocked?: boolean;
}

export type AIHttpTransport = (
  spec: AIHttpRequestSpec,
) => Promise<AIHttpResponseSpec>;
