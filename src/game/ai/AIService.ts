import type { Language } from '../i18n/translations';
import { AIConnectionManager } from './AIConnectionManager';
import {
  AISettingsManager,
  getAISettingsManager,
  normalizeCustomEndpointUrl,
} from './AISettingsManager';
import { sanitizeAiReplyText } from './aiPromptBuilder';
import {
  getProviderAdapter,
  resolveModelForProvider,
  resolveServerAiEndpoint,
  type IAIProviderAdapter,
} from './providers/ProviderAdapters';
import {
  getSecureCredentialStorage,
  type SecureCredentialStorage,
} from './SecureCredentialStorage';
import { buildLocalFallbackReply } from './LocalDialogueFallback';
import type {
  AIAvailabilityStatus,
  AIErrorCode,
  AIHttpTransport,
  AIModelListResult,
  AIProviderId,
  AIProviderRequest,
  AIProviderResponse,
  AISettings,
  AITestConnectionResult,
  CredentialStoreStatus,
  IAIProvider,
  NpcChatTurn,
} from './aiTypes';

const NPC_HISTORY_STORAGE_KEY = 'woa_ai_npc_histories_v1';
const ABSOLUTE_MAX_STORED_NPCS = 40;

export function isStaticOfflineProtocol(): boolean {
  if (typeof window === 'undefined') return false;
  if (
    window.location?.protocol === 'file:' ||
    window.location?.protocol === 'app:'
  ) {
    return true;
  }
  if (
    window.Capacitor?.isNativePlatform?.() === true ||
    window.desktopApp?.isDesktop === true
  ) {
    return true;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  return false;
}

/**
 * Server-side Gemini proxy provider backed by /api/ai/* on server.ts.
 */
export class GeminiServerAIProvider implements IAIProvider {
  public readonly name = 'gemini-server';

  public async checkStatus(): Promise<{ available: boolean }> {
    const statusUrl = resolveServerAiEndpoint('api/ai/status');
    if (!statusUrl) {
      return { available: false };
    }
    const controller = new AbortController();
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 4500)
        : setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(statusUrl, {
        method: 'GET',
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('application/json')) {
        return { available: false };
      }
      const data = (await res.json()) as { available?: boolean };
      return { available: Boolean(data.available) };
    } catch {
      return { available: false };
    } finally {
      if (typeof window !== 'undefined') {
        window.clearTimeout(timer as number);
      } else {
        clearTimeout(timer);
      }
    }
  }

  public async generateNpcReply(
    request: AIProviderRequest,
  ): Promise<AIProviderResponse> {
    const dialogueUrl = resolveServerAiEndpoint('api/ai/npc-dialogue');
    if (!dialogueUrl) {
      return {
        ok: false,
        available: false,
        errorCode: 'network_offline',
        reason: 'offline_protocol',
      };
    }
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 15000)
        : setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(dialogueUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          npc: request.npc,
          playerMessage: request.playerMessage,
          history: request.history,
          worldContext: request.worldContext,
          language: request.language,
        }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        return {
          ok: false,
          available: false,
          errorCode: 'missing_key',
          reason: 'static_host',
        };
      }

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reply?: string;
        available?: boolean;
        errorCode?: AIErrorCode;
        reason?: string;
        model?: string;
      };

      if (!res.ok || !data.ok || !data.reply) {
        return {
          ok: false,
          available: data.available ?? (res.status !== 503 && res.status !== 404),
          errorCode:
            data.errorCode ??
            (res.status === 429
              ? 'rate_limited'
              : res.status === 503
                ? 'missing_key'
                : 'provider_error'),
          reason: data.reason ?? `http_${res.status}`,
        };
      }

      const cleanReply = sanitizeAiReplyText(data.reply);
      if (!cleanReply) {
        return {
          ok: false,
          available: true,
          errorCode: 'malformed_response',
          reason: 'malformed_response',
        };
      }

      return {
        ok: true,
        reply: cleanReply,
        available: true,
        provider: 'server',
        model: data.model,
      };
    } catch {
      return {
        ok: false,
        available: false,
        errorCode: request.signal?.aborted ? 'aborted' : 'network_offline',
        reason: request.signal?.aborted ? 'aborted' : 'network_error',
      };
    } finally {
      if (typeof window !== 'undefined') {
        window.clearTimeout(timer as number);
      } else {
        clearTimeout(timer);
      }
      request.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

export interface AIServiceOptions {
  settingsManager?: AISettingsManager;
  credentialStorage?: SecureCredentialStorage;
  serverProxy?: IAIProvider;
  transport?: AIHttpTransport;
  connectionManager?: AIConnectionManager;
  persistHistories?: boolean;
  /** Pure test-only override for BYOK transport simulation. Never set in game builds. */
  webApiKeyOverride?: string;
}

export class AIService {
  private readonly settingsManager: AISettingsManager;
  private readonly credentialStorage: SecureCredentialStorage;
  private readonly serverProxy: IAIProvider;
  private readonly hasCustomServerProxy: boolean;
  private readonly transport: AIHttpTransport;
  private readonly connectionManager: AIConnectionManager;
  private readonly persistHistories: boolean;
  private readonly webApiKeyOverride?: string;

  private readonly histories = new Map<string, NpcChatTurn[]>();
  private lastErrorCode: AIErrorCode = 'none';
  private lastAvailability: AIAvailabilityStatus = 'unknown';
  private serverProxyAvailable: boolean | null = null;
  private activeRequestController: AbortController | null = null;
  private statusProbePromise: Promise<AIAvailabilityStatus> | null = null;

  constructor(options: AIServiceOptions = {}) {
    this.settingsManager = options.settingsManager ?? getAISettingsManager();
    this.credentialStorage =
      options.credentialStorage ?? getSecureCredentialStorage();
    this.hasCustomServerProxy = Boolean(options.serverProxy);
    this.serverProxy = options.serverProxy ?? new GeminiServerAIProvider();
    this.transport =
      options.transport ??
      ((spec) => this.credentialStorage.executeAuthorizedHttp(spec));
    this.connectionManager =
      options.connectionManager ?? new AIConnectionManager();
    this.persistHistories = options.persistHistories ?? true;
    this.webApiKeyOverride = options.webApiKeyOverride;

    if (this.persistHistories) {
      this.loadPersistedHistories();
    }

    this.settingsManager.subscribe(() => {
      this.connectionManager.resetFailureState();
      this.lastErrorCode = 'none';
      this.lastAvailability = this.settingsManager.getSettings().enabled
        ? 'unknown'
        : 'disabled';
    });
  }

  private loadPersistedHistories(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(NPC_HISTORY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object') return;
      for (const [npcId, turns] of Object.entries(
        parsed as Record<string, unknown>,
      )) {
        if (!Array.isArray(turns)) continue;
        const cleanTurns: NpcChatTurn[] = [];
        for (const t of turns) {
          if (!t || typeof t !== 'object') continue;
          const obj = t as Record<string, unknown>;
          if (obj.role !== 'player' && obj.role !== 'npc') continue;
          if (typeof obj.text !== 'string' || !obj.text.trim()) continue;
          cleanTurns.push({
            id: typeof obj.id === 'string' ? obj.id : `h-${Date.now()}`,
            role: obj.role,
            text: obj.text.slice(0, 800),
            timestamp: typeof obj.timestamp === 'number' ? obj.timestamp : Date.now(),
            source:
              obj.source === 'gemini' ||
              obj.source === 'openai' ||
              obj.source === 'anthropic' ||
              obj.source === 'custom' ||
              obj.source === 'server' ||
              obj.source === 'fallback'
                ? obj.source
                : 'fallback',
            lang: obj.lang === 'ar' ? 'ar' : 'en',
            model: typeof obj.model === 'string' ? obj.model : undefined,
          });
        }
        if (cleanTurns.length > 0) {
          this.histories.set(npcId, cleanTurns);
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  private savePersistedHistories(): void {
    if (!this.persistHistories || typeof localStorage === 'undefined') return;
    try {
      if (this.histories.size === 0) {
        localStorage.removeItem(NPC_HISTORY_STORAGE_KEY);
        return;
      }
      const serialized: Record<string, NpcChatTurn[]> = {};
      const entries = Array.from(this.histories.entries()).slice(
        -ABSOLUTE_MAX_STORED_NPCS,
      );
      for (const [npcId, turns] of entries) {
        serialized[npcId] = turns;
      }
      localStorage.setItem(
        NPC_HISTORY_STORAGE_KEY,
        JSON.stringify(serialized),
      );
    } catch {
      // Ignore quota errors
    }
  }

  public getSettings(): AISettings {
    return this.settingsManager.getSettings();
  }

  public getActiveProviderId(): AIProviderId {
    return this.settingsManager.getSettings().provider;
  }

  public getActiveModelId(): string {
    return this.settingsManager.getActiveModel();
  }

  public isEnabled(): boolean {
    return this.settingsManager.getSettings().enabled;
  }

  public setEnabled(next: boolean): AIAvailabilityStatus {
    this.settingsManager.updateSettings({ enabled: next });
    if (!next) {
      this.cancelActiveRequest();
      this.lastErrorCode = 'disabled';
      this.lastAvailability = 'disabled';
      return 'disabled';
    }
    this.lastErrorCode = 'none';
    this.lastAvailability = 'unknown';
    return this.getStatus();
  }

  public getLastErrorCode(): AIErrorCode {
    return this.lastErrorCode;
  }

  public getStatus(): AIAvailabilityStatus {
    const settings = this.settingsManager.getSettings();
    if (!settings.enabled) return 'disabled';
    if (this.connectionManager.isNavigatorOffline()) return 'unavailable';
    if (this.lastAvailability !== 'unknown') return this.lastAvailability;
    return 'unknown';
  }

  public async getCredentialStatus(): Promise<CredentialStoreStatus> {
    return this.credentialStorage.getStatus();
  }

  public async checkAvailability(force = false): Promise<AIAvailabilityStatus> {
    const settings = this.settingsManager.getSettings();
    if (!settings.enabled) {
      this.lastErrorCode = 'disabled';
      this.lastAvailability = 'disabled';
      return 'disabled';
    }
    if (this.connectionManager.isNavigatorOffline()) {
      this.lastErrorCode = 'network_offline';
      this.lastAvailability = 'unavailable';
      return 'unavailable';
    }
    if (!force && this.statusProbePromise) {
      return this.statusProbePromise;
    }

    this.statusProbePromise = (async () => {
      // Gemini always executes server-side via /api/ai/* without client keys
      if (settings.provider === 'gemini') {
        if (force || this.serverProxyAvailable === null) {
          const proxyRes = await this.serverProxy.checkStatus();
          this.serverProxyAvailable = proxyRes.available;
        }
        if (this.serverProxyAvailable) {
          this.lastErrorCode = 'none';
          this.lastAvailability = this.connectionManager.isInOfflineCooldown()
            ? 'unavailable'
            : 'available';
          return this.lastAvailability;
        }
        this.lastErrorCode = resolveServerAiEndpoint('api/ai/status')
          ? 'missing_key'
          : 'network_offline';
        this.lastAvailability = 'unavailable';
        return 'unavailable';
      }

      const credStatus = await this.credentialStorage.getStatus();
      const hasByokKey =
        Boolean(this.webApiKeyOverride) ||
        Boolean(credStatus.providers[settings.provider]?.configured);
      const isCustomLocal =
        settings.provider === 'custom' &&
        normalizeCustomEndpointUrl(settings.customEndpoint).normalized.startsWith(
          'http://',
        );

      if (hasByokKey || isCustomLocal) {
        if (
          settings.provider === 'custom' &&
          !normalizeCustomEndpointUrl(settings.customEndpoint).valid
        ) {
          this.lastErrorCode = 'invalid_endpoint';
          this.lastAvailability = 'unavailable';
          return 'unavailable';
        }
        this.lastErrorCode = 'none';
        this.lastAvailability = this.connectionManager.isInOfflineCooldown()
          ? 'unavailable'
          : 'available';
        return this.lastAvailability;
      }

      if (settings.useServerProxyWhenAvailable && !isStaticOfflineProtocol()) {
        if (force || this.serverProxyAvailable === null) {
          const proxyRes = await this.serverProxy.checkStatus();
          this.serverProxyAvailable = proxyRes.available;
        }
        if (this.serverProxyAvailable) {
          this.lastErrorCode = 'none';
          this.lastAvailability = 'available';
          return 'available';
        }
      }

      this.lastErrorCode = 'missing_key';
      this.lastAvailability = 'unavailable';
      return 'unavailable';
    })().finally(() => {
      this.statusProbePromise = null;
    });

    return this.statusProbePromise;
  }

  public async fetchProviderModels(
    overrideSettings?: Partial<AISettings>,
    signal?: AbortSignal,
  ): Promise<AIModelListResult> {
    const settings = overrideSettings
      ? {
          ...this.settingsManager.getSettings(),
          ...overrideSettings,
          modelsByProvider: {
            ...this.settingsManager.getSettings().modelsByProvider,
            ...(overrideSettings.modelsByProvider ?? {}),
          },
        }
      : this.settingsManager.getSettings();
    const adapter: IAIProviderAdapter = getProviderAdapter(settings.provider);
    return adapter.listModels(
      {
        settings,
        transport: this.transport,
        webApiKeyOverride: this.webApiKeyOverride,
      },
      signal,
    );
  }

  public async testProviderConnection(
    overrideSettings?: Partial<AISettings>,
    signal?: AbortSignal,
  ): Promise<AITestConnectionResult> {
    const settings = overrideSettings
      ? {
          ...this.settingsManager.getSettings(),
          ...overrideSettings,
          modelsByProvider: {
            ...this.settingsManager.getSettings().modelsByProvider,
            ...(overrideSettings.modelsByProvider ?? {}),
          },
        }
      : this.settingsManager.getSettings();

    if (this.connectionManager.isNavigatorOffline()) {
      return {
        ok: false,
        provider: settings.provider,
        model: resolveModelForProvider(settings.provider, settings),
        errorCode: 'network_offline',
      };
    }

    const adapter = getProviderAdapter(settings.provider);
    const result = await adapter.testConnection(
      {
        settings,
        transport: this.transport,
        webApiKeyOverride: this.webApiKeyOverride,
      },
      signal,
    );
    if (result.ok) {
      this.connectionManager.recordSuccess();
      this.lastErrorCode = 'none';
      if (settings.enabled) {
        this.lastAvailability = 'available';
      }
    } else if (result.errorCode === 'network_offline') {
      this.connectionManager.recordNetworkFailure();
    }
    return result;
  }

  public cancelActiveRequest(): void {
    if (this.activeRequestController) {
      this.activeRequestController.abort();
      this.activeRequestController = null;
    }
  }

  public dispose(): void {
    this.cancelActiveRequest();
  }

  public getHistory(npcId: string): NpcChatTurn[] {
    return [...(this.histories.get(npcId) ?? [])];
  }

  public clearNpcMemory(npcId: string): void {
    this.histories.delete(npcId);
    this.savePersistedHistories();
  }

  public resetAllMemory(): void {
    this.histories.clear();
    this.savePersistedHistories();
  }

  private appendTurn(npcId: string, turn: NpcChatTurn): void {
    const settings = this.settingsManager.getSettings();
    const maxTurns = Math.max(4, Math.min(30, settings.maxHistoryTurns));
    const existing = this.histories.get(npcId) ?? [];
    const next = [...existing, turn];
    if (next.length > maxTurns) {
      next.splice(0, next.length - maxTurns);
    }
    this.histories.set(npcId, next);
    if (settings.historyEnabled) {
      this.savePersistedHistories();
    }
  }

  public async sendNpcMessage(params: {
    npc: AIProviderRequest['npc'];
    playerMessage: string;
    worldContext: AIProviderRequest['worldContext'];
    language: Language;
  }): Promise<{
    turn: NpcChatTurn;
    history: NpcChatTurn[];
    status: AIAvailabilityStatus;
    usedFallback: boolean;
    errorCode: AIErrorCode;
    canceled?: boolean;
  }> {
    const settings = this.settingsManager.getSettings();
    const cleanMessage = params.playerMessage.trim().slice(0, 400);
    const now = Date.now();

    // Cancel any stale prior request cleanly
    this.cancelActiveRequest();
    const controller = new AbortController();
    this.activeRequestController = controller;

    const priorTurns = settings.historyEnabled
      ? this.getHistory(params.npc.npcId)
          .slice(-settings.maxHistoryTurns)
          .map((t) => ({ role: t.role, text: t.text }))
      : [];

    const playerTurn: NpcChatTurn = {
      id: `p-${now}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'player',
      text: cleanMessage,
      timestamp: now,
      source: settings.provider,
      lang: params.language,
    };
    this.appendTurn(params.npc.npcId, playerTurn);

    let replyText = '';
    let source: NpcChatTurn['source'] = 'fallback';
    let usedModel: string | undefined;
    let errorCode: AIErrorCode = 'none';

    if (!settings.enabled) {
      errorCode = 'disabled';
      this.lastAvailability = 'disabled';
    } else if (this.connectionManager.isInOfflineCooldown()) {
      errorCode = 'network_offline';
      this.lastAvailability = 'unavailable';
    } else if (settings.provider === 'gemini') {
      // Gemini requests always execute on the server via /api/ai/npc-dialogue
      const response = this.hasCustomServerProxy
        ? await this.serverProxy.generateNpcReply({
            npc: params.npc,
            playerMessage: cleanMessage,
            history: priorTurns,
            worldContext: params.worldContext,
            language: params.language,
            signal: controller.signal,
          })
        : await getProviderAdapter('gemini').generateReply(
            {
              npc: params.npc,
              playerMessage: cleanMessage,
              history: priorTurns,
              worldContext: params.worldContext,
              language: params.language,
              signal: controller.signal,
            },
            {
              settings,
              transport: this.transport,
            },
          );

      if (controller.signal.aborted || response.errorCode === 'aborted') {
        if (this.activeRequestController === controller) {
          this.activeRequestController = null;
        }
        return {
          turn: playerTurn,
          history: this.getHistory(params.npc.npcId),
          status: this.getStatus(),
          usedFallback: false,
          errorCode: 'aborted',
          canceled: true,
        };
      }

      if (response.ok && response.reply) {
        replyText = response.reply;
        source = this.hasCustomServerProxy ? 'server' : 'gemini';
        usedModel = response.model;
        errorCode = 'none';
        this.serverProxyAvailable = true;
        this.connectionManager.recordSuccess();
        this.lastAvailability = 'available';
      } else {
        errorCode = response.errorCode ?? 'provider_error';
        if (errorCode === 'network_offline') {
          this.connectionManager.recordNetworkFailure();
        }
        if (response.available === false || errorCode === 'network_offline') {
          this.serverProxyAvailable = false;
          this.lastAvailability = 'unavailable';
        }
      }
    } else {
      const credStatus = await this.credentialStorage.getStatus();
      const hasByokKey =
        Boolean(this.webApiKeyOverride) ||
        Boolean(credStatus.providers[settings.provider]?.configured);
      const isCustomLocal =
        settings.provider === 'custom' &&
        normalizeCustomEndpointUrl(settings.customEndpoint).normalized.startsWith(
          'http://',
        );

      if (hasByokKey || isCustomLocal) {
        const adapter = getProviderAdapter(settings.provider);
        const response = await adapter.generateReply(
          {
            npc: params.npc,
            playerMessage: cleanMessage,
            history: priorTurns,
            worldContext: params.worldContext,
            language: params.language,
            signal: controller.signal,
          },
          {
            settings,
            transport: this.transport,
            webApiKeyOverride: this.webApiKeyOverride,
          },
        );

        if (controller.signal.aborted || response.errorCode === 'aborted') {
          if (this.activeRequestController === controller) {
            this.activeRequestController = null;
          }
          return {
            turn: playerTurn,
            history: this.getHistory(params.npc.npcId),
            status: this.getStatus(),
            usedFallback: false,
            errorCode: 'aborted',
            canceled: true,
          };
        }

        if (response.ok && response.reply) {
          replyText = response.reply;
          source = settings.provider;
          usedModel = response.model;
          errorCode = 'none';
          this.connectionManager.recordSuccess();
          this.lastAvailability = 'available';
        } else {
          errorCode = response.errorCode ?? 'provider_error';
          if (errorCode === 'network_offline') {
            this.connectionManager.recordNetworkFailure();
          }
          if (response.available === false || errorCode === 'network_offline') {
            this.lastAvailability = 'unavailable';
          }
        }
      } else if (
        settings.useServerProxyWhenAvailable &&
        !isStaticOfflineProtocol()
      ) {
        const proxyRes = await this.serverProxy.generateNpcReply({
          npc: params.npc,
          playerMessage: cleanMessage,
          history: priorTurns,
          worldContext: params.worldContext,
          language: params.language,
          signal: controller.signal,
        });

        if (controller.signal.aborted || proxyRes.errorCode === 'aborted') {
          if (this.activeRequestController === controller) {
            this.activeRequestController = null;
          }
          return {
            turn: playerTurn,
            history: this.getHistory(params.npc.npcId),
            status: this.getStatus(),
            usedFallback: false,
            errorCode: 'aborted',
            canceled: true,
          };
        }

        if (proxyRes.ok && proxyRes.reply) {
          replyText = proxyRes.reply;
          source = 'server';
          errorCode = 'none';
          this.serverProxyAvailable = true;
          this.connectionManager.recordSuccess();
          this.lastAvailability = 'available';
        } else {
          errorCode = proxyRes.errorCode ?? 'missing_key';
          if (proxyRes.available === false) {
            this.serverProxyAvailable = false;
            this.lastAvailability = 'unavailable';
          }
        }
      } else {
        errorCode = 'missing_key';
        this.lastAvailability = 'unavailable';
      }
    }

    if (this.activeRequestController === controller) {
      this.activeRequestController = null;
    }
    this.lastErrorCode = errorCode;

    if (!replyText) {
      source = 'fallback';
      const effectiveLang: Language =
        settings.responseLanguage === 'ar'
          ? 'ar'
          : settings.responseLanguage === 'en'
            ? 'en'
            : params.language;
      replyText = buildLocalFallbackReply(
        params.npc,
        cleanMessage,
        params.worldContext,
        effectiveLang,
        priorTurns.length,
      );
    }

    const npcTurn: NpcChatTurn = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'npc',
      text: replyText,
      timestamp: Date.now(),
      source,
      lang:
        settings.responseLanguage === 'ar'
          ? 'ar'
          : settings.responseLanguage === 'en'
            ? 'en'
            : params.language,
      model: usedModel,
    };
    this.appendTurn(params.npc.npcId, npcTurn);

    return {
      turn: npcTurn,
      history: this.getHistory(params.npc.npcId),
      status: this.getStatus(),
      usedFallback: source === 'fallback',
      errorCode,
    };
  }
}

let sharedAIService: AIService | null = null;

export function getSharedAIService(): AIService {
  if (!sharedAIService) {
    sharedAIService = new AIService();
  }
  return sharedAIService;
}
