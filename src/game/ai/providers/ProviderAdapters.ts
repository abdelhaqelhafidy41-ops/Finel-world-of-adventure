import type { Language } from '../../i18n/translations';
import {
  AI_PROVIDER_CATALOG,
  doesModelSupportTemperature,
  maxTokensForPreset,
  normalizeCustomEndpointUrl,
} from '../AISettingsManager';
import {
  buildNpcSystemPrompt,
  resolveEffectiveLanguage,
  sanitizeAiReplyText,
} from '../aiPromptBuilder';
import type {
  AIErrorCode,
  AIHttpRequestSpec,
  AIHttpResponseSpec,
  AIHttpTransport,
  AIModelListResult,
  AIModelOption,
  AIProviderCapabilities,
  AIProviderId,
  AIProviderRequest,
  AIProviderResponse,
  AISettings,
  AITestConnectionResult,
} from '../aiTypes';

export interface ProviderExecutionContext {
  settings: AISettings;
  transport: AIHttpTransport;
  /** Only provided when simulating/testing in pure Web/unit-test environments without native storage. */
  webApiKeyOverride?: string;
}

export interface IAIProviderAdapter {
  readonly id: AIProviderId;
  readonly capabilities: AIProviderCapabilities;
  listModels(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AIModelListResult>;
  testConnection(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AITestConnectionResult>;
  generateReply(
    request: AIProviderRequest,
    ctx: ProviderExecutionContext,
  ): Promise<AIProviderResponse>;
}

/**
 * Normalizes HTTP/network failures into safe, user-facing error codes.
 * Never embeds API keys, Authorization headers, or raw request payloads.
 */
export function classifyHttpFailure(
  res: AIHttpResponseSpec,
): { errorCode: AIErrorCode; detail?: string } {
  if (res.aborted || res.networkError === 'aborted') {
    return { errorCode: 'aborted' };
  }
  if (res.timedOut || res.networkError === 'timeout') {
    return { errorCode: 'timeout' };
  }
  if (res.networkError === 'missing_key') {
    return { errorCode: 'missing_key' };
  }
  if (res.networkError === 'invalid_endpoint') {
    return { errorCode: 'invalid_endpoint' };
  }
  if (res.corsBlocked) {
    return { errorCode: 'cors_blocked' };
  }
  if (res.status === 0) {
    const offline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    return { errorCode: offline ? 'network_offline' : 'network_offline' };
  }

  let bodyLower = '';
  let apiMessage = '';
  try {
    const parsed = JSON.parse(res.bodyText) as {
      error?: { message?: string; code?: string; status?: string; type?: string };
      message?: string;
    };
    apiMessage =
      parsed?.error?.message ??
      parsed?.message ??
      '';
    bodyLower = `${apiMessage} ${parsed?.error?.code ?? ''} ${parsed?.error?.status ?? ''} ${parsed?.error?.type ?? ''}`.toLowerCase();
  } catch {
    bodyLower = res.bodyText.slice(0, 400).toLowerCase();
  }

  if (
    res.status === 401 ||
    res.status === 403 ||
    bodyLower.includes('api key not valid') ||
    bodyLower.includes('invalid api key') ||
    bodyLower.includes('invalid x-api-key') ||
    bodyLower.includes('authentication') ||
    bodyLower.includes('incorrect api key')
  ) {
    return { errorCode: 'invalid_key', detail: safeShortMessage(apiMessage) };
  }

  if (
    res.status === 402 ||
    bodyLower.includes('insufficient_quota') ||
    bodyLower.includes('credit balance is too low') ||
    bodyLower.includes('billing') ||
    bodyLower.includes('quota exceeded')
  ) {
    return { errorCode: 'quota_exceeded', detail: safeShortMessage(apiMessage) };
  }

  if (res.status === 429 || bodyLower.includes('rate limit') || bodyLower.includes('resource_exhausted')) {
    return { errorCode: 'rate_limited', detail: safeShortMessage(apiMessage) };
  }

  if (
    res.status === 404 ||
    bodyLower.includes('model_not_found') ||
    bodyLower.includes('is not found for api version') ||
    bodyLower.includes('does not exist')
  ) {
    return { errorCode: 'model_not_found', detail: safeShortMessage(apiMessage) };
  }

  return {
    errorCode: 'provider_error',
    detail: safeShortMessage(apiMessage) || `HTTP ${res.status}`,
  };
}

function safeShortMessage(msg: string): string {
  if (!msg) return '';
  // Strip anything resembling an API key token before surfacing error messages
  return msg
    .replace(/\b(AIza[0-9A-Za-z_-]{10,}|sk-[0-9A-Za-z_-]{10,}|Bearer\s+\S+)\b/gi, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

export function resolveModelForProvider(
  providerId: AIProviderId,
  settings: AISettings,
): string {
  const configured = settings.modelsByProvider[providerId]?.trim();
  if (configured) return configured;
  return AI_PROVIDER_CATALOG[providerId].defaultModel;
}

export function preparePromptParts(
  request: AIProviderRequest,
  settings: AISettings,
): {
  effectiveLang: Language;
  systemPrompt: string;
  history: Array<{ role: 'player' | 'npc'; text: string }>;
  playerMessage: string;
  maxTokens: number;
} {
  const effectiveLang = resolveEffectiveLanguage(
    settings.responseLanguage,
    request.language,
  );
  const systemPrompt = buildNpcSystemPrompt(
    request.npc,
    request.worldContext,
    effectiveLang,
    settings.maxResponseLength,
  );
  const limit = settings.historyEnabled
    ? Math.max(0, Math.min(30, settings.maxHistoryTurns))
    : 0;
  const history = limit > 0 ? request.history.slice(-limit) : [];
  const playerMessage = request.playerMessage.trim().slice(0, 400);
  const maxTokens = maxTokensForPreset(settings.maxResponseLength);
  return { effectiveLang, systemPrompt, history, playerMessage, maxTokens };
}

/* ============================================================================
 * 1. Google Gemini Adapter (Server-Side Proxy via /api/ai/*)
 * ========================================================================== */
function normalizeConfiguredServerOrigin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolveServerAiEndpoint(relativePath: string): string | null {
  const clean = relativePath.replace(/^\/+/, '');
  if (typeof window === 'undefined' || !window.location) {
    return `./${clean}`;
  }

  const isNativeDesktopOrMobile =
    window.location.protocol === 'file:' ||
    window.location.protocol === 'app:' ||
    window.Capacitor?.isNativePlatform?.() === true ||
    window.desktopApp?.isDesktop === true;

  if (!isNativeDesktopOrMobile) {
    try {
      return new URL(clean, window.location.href).toString();
    } catch {
      return `./${clean}`;
    }
  }

  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const configured =
      normalizeConfiguredServerOrigin(import.meta.env.VITE_PUBLIC_APP_URL) ??
      normalizeConfiguredServerOrigin(import.meta.env.PUBLIC_APP_URL) ??
      normalizeConfiguredServerOrigin(import.meta.env.VITE_APP_URL);
    if (configured) {
      return `${configured}/${clean}`;
    }
  }

  return null;
}

const VALID_SERVER_ERROR_CODES = new Set<AIErrorCode>([
  'none',
  'disabled',
  'missing_key',
  'invalid_key',
  'quota_exceeded',
  'rate_limited',
  'model_not_found',
  'invalid_endpoint',
  'cors_blocked',
  'network_offline',
  'timeout',
  'aborted',
  'malformed_response',
  'provider_error',
]);

function parseServerFailure(res: AIHttpResponseSpec): {
  errorCode: AIErrorCode;
  detail?: string;
  available?: boolean;
} {
  if (res.ok) {
    return { errorCode: 'none', available: true };
  }
  try {
    const parsed = JSON.parse(res.bodyText) as {
      errorCode?: string;
      message?: string;
      available?: boolean;
    };
    const code = parsed.errorCode as AIErrorCode | undefined;
    if (code && VALID_SERVER_ERROR_CODES.has(code) && code !== 'none') {
      return {
        errorCode: code,
        detail: parsed.message ? safeShortMessage(parsed.message) : undefined,
        available: parsed.available,
      };
    }
  } catch {
    // Fall through to generic HTTP classifier
  }
  return classifyHttpFailure(res);
}

export class GeminiProviderAdapter implements IAIProviderAdapter {
  public readonly id: AIProviderId = 'gemini';
  public readonly capabilities = AI_PROVIDER_CATALOG.gemini;

  public async listModels(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AIModelListResult> {
    const url = resolveServerAiEndpoint('api/ai/models');
    if (!url) {
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: 'network_offline',
        fromFallback: true,
      };
    }

    const res = await ctx.transport({
      providerId: 'gemini',
      url,
      method: 'GET',
      authScheme: 'none',
      timeoutMs: ctx.settings.timeoutMs,
      signal,
    });

    if (!res.ok) {
      const classified = parseServerFailure(res);
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: classified.errorCode,
        message: classified.detail,
        fromFallback: true,
      };
    }

    try {
      const data = JSON.parse(res.bodyText) as {
        ok?: boolean;
        models?: Array<{
          id?: string;
          label?: string;
          supportsTemperature?: boolean;
        }>;
      };
      const models: AIModelOption[] = [];
      for (const item of data.models ?? []) {
        const id = (item.id ?? '').trim();
        if (!id) continue;
        models.push({
          id,
          label: item.label ? item.label : id,
          supportsTemperature: false,
        });
      }
      if (models.length === 0) {
        return {
          ok: true,
          models: [...this.capabilities.knownModels],
          errorCode: 'none',
          fromFallback: true,
        };
      }
      return { ok: true, models, errorCode: 'none' };
    } catch {
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: 'malformed_response',
        fromFallback: true,
      };
    }
  }

  public async testConnection(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AITestConnectionResult> {
    const model = resolveModelForProvider('gemini', ctx.settings);
    const url = resolveServerAiEndpoint('api/ai/test');
    if (!url) {
      return {
        ok: false,
        provider: 'gemini',
        model,
        errorCode: 'network_offline',
      };
    }

    const start = Date.now();
    const spec: AIHttpRequestSpec = {
      providerId: 'gemini',
      url,
      method: 'POST',
      authScheme: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model }),
      timeoutMs: ctx.settings.timeoutMs,
      signal,
    };
    const res = await ctx.transport(spec);
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const classified = parseServerFailure(res);
      return {
        ok: false,
        provider: 'gemini',
        model,
        errorCode: classified.errorCode,
        message: classified.detail,
        latencyMs,
      };
    }

    try {
      const parsed = JSON.parse(res.bodyText) as {
        ok?: boolean;
        model?: string;
        latencyMs?: number;
        errorCode?: AIErrorCode;
        message?: string;
      };
      if (!parsed.ok) {
        return {
          ok: false,
          provider: 'gemini',
          model: parsed.model ?? model,
          errorCode: parsed.errorCode ?? 'provider_error',
          message: parsed.message ? safeShortMessage(parsed.message) : undefined,
          latencyMs: parsed.latencyMs ?? latencyMs,
        };
      }
      return {
        ok: true,
        provider: 'gemini',
        model: parsed.model ?? model,
        errorCode: 'none',
        latencyMs: parsed.latencyMs ?? latencyMs,
      };
    } catch {
      return {
        ok: false,
        provider: 'gemini',
        model,
        errorCode: 'malformed_response',
        latencyMs,
      };
    }
  }

  public async generateReply(
    request: AIProviderRequest,
    ctx: ProviderExecutionContext,
  ): Promise<AIProviderResponse> {
    const model = resolveModelForProvider('gemini', ctx.settings);
    const url = resolveServerAiEndpoint('api/ai/npc-dialogue');
    if (!url) {
      return {
        ok: false,
        available: false,
        errorCode: 'network_offline',
        reason: 'network_offline',
        provider: 'gemini',
        model,
      };
    }

    const { effectiveLang, history, playerMessage } = preparePromptParts(
      request,
      ctx.settings,
    );
    const start = Date.now();

    const res = await ctx.transport({
      providerId: 'gemini',
      url,
      method: 'POST',
      authScheme: 'none',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        npc: request.npc,
        playerMessage,
        history,
        worldContext: request.worldContext,
        language: effectiveLang,
        maxResponseLength: ctx.settings.maxResponseLength,
        model,
      }),
      timeoutMs: ctx.settings.timeoutMs,
      signal: request.signal,
    });

    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const classified = parseServerFailure(res);
      return {
        ok: false,
        available:
          classified.available ??
          (classified.errorCode !== 'missing_key' && classified.errorCode !== 'invalid_key'),
        errorCode: classified.errorCode,
        reason: classified.detail ?? classified.errorCode,
        provider: 'gemini',
        model,
        latencyMs,
      };
    }

    try {
      const data = JSON.parse(res.bodyText) as {
        ok?: boolean;
        reply?: string;
        available?: boolean;
        errorCode?: AIErrorCode;
        reason?: string;
        model?: string;
      };
      if (!data.ok || !data.reply) {
        return {
          ok: false,
          available: data.available ?? true,
          errorCode: data.errorCode ?? 'malformed_response',
          reason: data.reason ?? 'malformed_response',
          provider: 'gemini',
          model: data.model ?? model,
          latencyMs,
        };
      }
      const reply = sanitizeAiReplyText(data.reply);
      if (!reply) {
        return {
          ok: false,
          available: true,
          errorCode: 'malformed_response',
          reason: 'malformed_response',
          provider: 'gemini',
          model: data.model ?? model,
          latencyMs,
        };
      }
      return {
        ok: true,
        available: true,
        reply,
        provider: 'gemini',
        model: data.model ?? model,
        latencyMs,
      };
    } catch {
      return {
        ok: false,
        available: true,
        errorCode: 'malformed_response',
        reason: 'malformed_response',
        provider: 'gemini',
        model,
        latencyMs,
      };
    }
  }
}

/* ============================================================================
 * 2. OpenAI Adapter
 * ========================================================================== */
function buildChatCompletionsPayload(
  model: string,
  providerId: AIProviderId,
  request: AIProviderRequest,
  settings: AISettings,
): Record<string, unknown> {
  const { systemPrompt, history, playerMessage, maxTokens } = preparePromptParts(
    request,
    settings,
  );
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map((t) => ({
      role: t.role === 'npc' ? 'assistant' : 'user',
      content: t.text.slice(0, 400),
    })),
    { role: 'user', content: playerMessage },
  ];

  const payload: Record<string, unknown> = {
    model,
    messages,
  };

  if (providerId === 'openai') {
    payload.max_completion_tokens = maxTokens;
  } else {
    payload.max_tokens = maxTokens;
  }

  if (doesModelSupportTemperature(providerId, model)) {
    payload.temperature = settings.temperature;
  }
  return payload;
}

function parseOpenAICompatibleReply(bodyText: string): string {
  const data = JSON.parse(bodyText) as {
    choices?: Array<{
      message?: { content?: string | Array<{ text?: string; type?: string }> };
    }>;
  };
  const msgContent = data.choices?.[0]?.message?.content;
  const raw =
    typeof msgContent === 'string'
      ? msgContent
      : Array.isArray(msgContent)
        ? msgContent.map((part) => part.text ?? '').join(' ')
        : '';
  return sanitizeAiReplyText(raw);
}

export class OpenAIProviderAdapter implements IAIProviderAdapter {
  public readonly id: AIProviderId = 'openai';
  public readonly capabilities = AI_PROVIDER_CATALOG.openai;

  public async listModels(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AIModelListResult> {
    const res = await ctx.transport({
      providerId: 'openai',
      url: 'https://api.openai.com/v1/models',
      method: 'GET',
      authScheme: 'bearer',
      timeoutMs: ctx.settings.timeoutMs,
      signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: classified.errorCode,
        message: classified.detail,
        fromFallback: true,
      };
    }

    try {
      const parsed = JSON.parse(res.bodyText) as {
        data?: Array<{ id?: string }>;
      };
      const models: AIModelOption[] = [];
      for (const m of parsed.data ?? []) {
        const id = (m.id ?? '').trim();
        if (!id) continue;
        if (
          !/^(gpt-|o1|o3|o4|chatgpt-)/i.test(id) ||
          /whisper|tts|dall-e|embedding|moderation|realtime|audio|transcribe|search/i.test(id)
        ) {
          continue;
        }
        models.push({
          id,
          label: id,
          supportsTemperature: doesModelSupportTemperature('openai', id),
        });
      }
      models.sort((a, b) => a.id.localeCompare(b.id));
      if (models.length === 0) {
        return {
          ok: true,
          models: [...this.capabilities.knownModels],
          errorCode: 'none',
          fromFallback: true,
        };
      }
      return { ok: true, models, errorCode: 'none' };
    } catch {
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: 'malformed_response',
        fromFallback: true,
      };
    }
  }

  public async testConnection(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AITestConnectionResult> {
    const model = resolveModelForProvider('openai', ctx.settings);
    const start = Date.now();
    const res = await ctx.transport({
      providerId: 'openai',
      url: 'https://api.openai.com/v1/chat/completions',
      method: 'POST',
      authScheme: 'bearer',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_completion_tokens: 10,
      }),
      timeoutMs: ctx.settings.timeoutMs,
      signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        provider: 'openai',
        model,
        errorCode: classified.errorCode,
        message: classified.detail,
        latencyMs,
      };
    }

    try {
      const reply = parseOpenAICompatibleReply(res.bodyText);
      if (!reply) {
        return {
          ok: false,
          provider: 'openai',
          model,
          errorCode: 'malformed_response',
          latencyMs,
        };
      }
      return { ok: true, provider: 'openai', model, errorCode: 'none', latencyMs };
    } catch {
      return {
        ok: false,
        provider: 'openai',
        model,
        errorCode: 'malformed_response',
        latencyMs,
      };
    }
  }

  public async generateReply(
    request: AIProviderRequest,
    ctx: ProviderExecutionContext,
  ): Promise<AIProviderResponse> {
    const model = resolveModelForProvider('openai', ctx.settings);
    const start = Date.now();
    const res = await ctx.transport({
      providerId: 'openai',
      url: 'https://api.openai.com/v1/chat/completions',
      method: 'POST',
      authScheme: 'bearer',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        buildChatCompletionsPayload(model, 'openai', request, ctx.settings),
      ),
      timeoutMs: ctx.settings.timeoutMs,
      signal: request.signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        available: classified.errorCode !== 'missing_key' && classified.errorCode !== 'invalid_key',
        errorCode: classified.errorCode,
        reason: classified.detail ?? classified.errorCode,
        provider: 'openai',
        model,
        latencyMs,
      };
    }

    try {
      const reply = parseOpenAICompatibleReply(res.bodyText);
      if (!reply) {
        return {
          ok: false,
          available: true,
          errorCode: 'malformed_response',
          reason: 'malformed_response',
          provider: 'openai',
          model,
          latencyMs,
        };
      }
      return {
        ok: true,
        available: true,
        reply,
        provider: 'openai',
        model,
        latencyMs,
      };
    } catch {
      return {
        ok: false,
        available: true,
        errorCode: 'malformed_response',
        reason: 'malformed_response',
        provider: 'openai',
        model,
        latencyMs,
      };
    }
  }
}

/* ============================================================================
 * 3. Anthropic Claude Adapter
 * ========================================================================== */
const ANTHROPIC_VERSION_HEADER = '2023-06-01';

function buildAnthropicMessages(
  history: Array<{ role: 'player' | 'npc'; text: string }>,
  playerMessage: string,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  // Anthropic requires strict alternating user/assistant turns starting with 'user'
  const merged: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const turn of history) {
    const role: 'user' | 'assistant' = turn.role === 'npc' ? 'assistant' : 'user';
    const text = turn.text.trim().slice(0, 400);
    if (!text) continue;
    if (merged.length === 0 && role === 'assistant') {
      continue;
    }
    const prev = merged[merged.length - 1];
    if (prev && prev.role === role) {
      prev.content = `${prev.content}\n${text}`;
    } else {
      merged.push({ role, content: text });
    }
  }
  const prev = merged[merged.length - 1];
  if (prev && prev.role === 'user') {
    prev.content = `${prev.content}\n${playerMessage}`;
  } else {
    merged.push({ role: 'user', content: playerMessage });
  }
  return merged;
}

export class AnthropicProviderAdapter implements IAIProviderAdapter {
  public readonly id: AIProviderId = 'anthropic';
  public readonly capabilities = AI_PROVIDER_CATALOG.anthropic;

  public async listModels(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AIModelListResult> {
    const res = await ctx.transport({
      providerId: 'anthropic',
      url: 'https://api.anthropic.com/v1/models',
      method: 'GET',
      authScheme: 'anthropic_header',
      headers: { 'anthropic-version': ANTHROPIC_VERSION_HEADER },
      timeoutMs: ctx.settings.timeoutMs,
      signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: classified.errorCode,
        message: classified.detail,
        fromFallback: true,
      };
    }

    try {
      const parsed = JSON.parse(res.bodyText) as {
        data?: Array<{ id?: string; display_name?: string }>;
      };
      const models: AIModelOption[] = (parsed.data ?? [])
        .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
        .map((m) => ({
          id: m.id!.trim(),
          label: m.display_name ? `${m.display_name} (${m.id})` : m.id!.trim(),
          supportsTemperature: true,
        }));
      if (models.length === 0) {
        return {
          ok: true,
          models: [...this.capabilities.knownModels],
          errorCode: 'none',
          fromFallback: true,
        };
      }
      return { ok: true, models, errorCode: 'none' };
    } catch {
      return {
        ok: false,
        models: [...this.capabilities.knownModels],
        errorCode: 'malformed_response',
        fromFallback: true,
      };
    }
  }

  public async testConnection(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AITestConnectionResult> {
    const model = resolveModelForProvider('anthropic', ctx.settings);
    const start = Date.now();
    const res = await ctx.transport({
      providerId: 'anthropic',
      url: 'https://api.anthropic.com/v1/messages',
      method: 'POST',
      authScheme: 'anthropic_header',
      headers: {
        'Content-Type': 'application/json',
        'anthropic-version': ANTHROPIC_VERSION_HEADER,
      },
      body: JSON.stringify({
        model,
        max_tokens: 12,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      }),
      timeoutMs: ctx.settings.timeoutMs,
      signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        provider: 'anthropic',
        model,
        errorCode: classified.errorCode,
        message: classified.detail,
        latencyMs,
      };
    }

    try {
      const parsed = JSON.parse(res.bodyText) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (parsed.content ?? [])
        .map((b) => b.text ?? '')
        .join('')
        .trim();
      if (!text) {
        return {
          ok: false,
          provider: 'anthropic',
          model,
          errorCode: 'malformed_response',
          latencyMs,
        };
      }
      return {
        ok: true,
        provider: 'anthropic',
        model,
        errorCode: 'none',
        latencyMs,
      };
    } catch {
      return {
        ok: false,
        provider: 'anthropic',
        model,
        errorCode: 'malformed_response',
        latencyMs,
      };
    }
  }

  public async generateReply(
    request: AIProviderRequest,
    ctx: ProviderExecutionContext,
  ): Promise<AIProviderResponse> {
    const model = resolveModelForProvider('anthropic', ctx.settings);
    const { systemPrompt, history, playerMessage, maxTokens } = preparePromptParts(
      request,
      ctx.settings,
    );
    const start = Date.now();

    const bodyObj: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: buildAnthropicMessages(history, playerMessage),
    };
    if (doesModelSupportTemperature('anthropic', model)) {
      bodyObj.temperature = ctx.settings.temperature;
    }

    const res = await ctx.transport({
      providerId: 'anthropic',
      url: 'https://api.anthropic.com/v1/messages',
      method: 'POST',
      authScheme: 'anthropic_header',
      headers: {
        'Content-Type': 'application/json',
        'anthropic-version': ANTHROPIC_VERSION_HEADER,
      },
      body: JSON.stringify(bodyObj),
      timeoutMs: ctx.settings.timeoutMs,
      signal: request.signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        available: classified.errorCode !== 'missing_key' && classified.errorCode !== 'invalid_key',
        errorCode: classified.errorCode,
        reason: classified.detail ?? classified.errorCode,
        provider: 'anthropic',
        model,
        latencyMs,
      };
    }

    try {
      const parsed = JSON.parse(res.bodyText) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const rawReply = (parsed.content ?? [])
        .map((b) => (b.type === 'text' || b.text ? b.text ?? '' : ''))
        .join(' ');
      const reply = sanitizeAiReplyText(rawReply);
      if (!reply) {
        return {
          ok: false,
          available: true,
          errorCode: 'malformed_response',
          reason: 'malformed_response',
          provider: 'anthropic',
          model,
          latencyMs,
        };
      }
      return {
        ok: true,
        available: true,
        reply,
        provider: 'anthropic',
        model,
        latencyMs,
      };
    } catch {
      return {
        ok: false,
        available: true,
        errorCode: 'malformed_response',
        reason: 'malformed_response',
        provider: 'anthropic',
        model,
        latencyMs,
      };
    }
  }
}

/* ============================================================================
 * 4. Custom OpenAI-Compatible Adapter
 * ========================================================================== */
function resolveCustomEndpoints(baseRaw: string): {
  valid: boolean;
  modelsUrl: string;
  chatUrl: string;
  isLocalHttp: boolean;
} {
  const check = normalizeCustomEndpointUrl(baseRaw);
  if (!check.valid) {
    return { valid: false, modelsUrl: '', chatUrl: '', isLocalHttp: false };
  }
  const normalized = check.normalized;
  const isLocalHttp = normalized.startsWith('http://');
  if (normalized.endsWith('/chat/completions')) {
    const base = normalized.replace(/\/chat\/completions$/, '');
    return {
      valid: true,
      modelsUrl: `${base}/models`,
      chatUrl: normalized,
      isLocalHttp,
    };
  }
  if (/\/v\d+(?:alpha|beta)?$/i.test(normalized)) {
    return {
      valid: true,
      modelsUrl: `${normalized}/models`,
      chatUrl: `${normalized}/chat/completions`,
      isLocalHttp,
    };
  }
  return {
    valid: true,
    modelsUrl: `${normalized}/v1/models`,
    chatUrl: `${normalized}/v1/chat/completions`,
    isLocalHttp,
  };
}

export class CustomProviderAdapter implements IAIProviderAdapter {
  public readonly id: AIProviderId = 'custom';
  public readonly capabilities = AI_PROVIDER_CATALOG.custom;

  public async listModels(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AIModelListResult> {
    const endpoints = resolveCustomEndpoints(ctx.settings.customEndpoint);
    if (!endpoints.valid) {
      return {
        ok: false,
        models: [],
        errorCode: 'invalid_endpoint',
      };
    }

    let res = await ctx.transport({
      providerId: 'custom',
      url: endpoints.modelsUrl,
      method: 'GET',
      authScheme: 'bearer',
      timeoutMs: ctx.settings.timeoutMs,
      signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });

    // Local self-hosted endpoints (Ollama / LM Studio) may not require an API key
    if (!res.ok && res.networkError === 'missing_key' && endpoints.isLocalHttp) {
      res = await ctx.transport({
        providerId: 'custom',
        url: endpoints.modelsUrl,
        method: 'GET',
        authScheme: 'none',
        timeoutMs: ctx.settings.timeoutMs,
        signal,
      });
    }

    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        models: [],
        errorCode: classified.errorCode,
        message: classified.detail,
      };
    }

    try {
      const parsed = JSON.parse(res.bodyText) as {
        data?: Array<{ id?: string }>;
        models?: Array<{ id?: string; name?: string }>;
      };
      const rawList = parsed.data ?? parsed.models ?? [];
      const models: AIModelOption[] = [];
      for (const item of rawList) {
        const id = (item.id ?? (item as { name?: string }).name ?? '').trim();
        if (id) {
          models.push({ id, label: id, supportsTemperature: true });
        }
      }
      return { ok: true, models, errorCode: 'none' };
    } catch {
      return {
        ok: false,
        models: [],
        errorCode: 'malformed_response',
      };
    }
  }

  public async testConnection(
    ctx: ProviderExecutionContext,
    signal?: AbortSignal,
  ): Promise<AITestConnectionResult> {
    const endpoints = resolveCustomEndpoints(ctx.settings.customEndpoint);
    const model = resolveModelForProvider('custom', ctx.settings);
    if (!endpoints.valid) {
      return {
        ok: false,
        provider: 'custom',
        model,
        errorCode: 'invalid_endpoint',
      };
    }
    if (!model) {
      return {
        ok: false,
        provider: 'custom',
        model: '',
        errorCode: 'model_not_found',
        message: 'Model ID is required.',
      };
    }

    const start = Date.now();
    let res = await ctx.transport({
      providerId: 'custom',
      url: endpoints.chatUrl,
      method: 'POST',
      authScheme: 'bearer',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        max_tokens: 12,
      }),
      timeoutMs: ctx.settings.timeoutMs,
      signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });

    if (!res.ok && res.networkError === 'missing_key' && endpoints.isLocalHttp) {
      res = await ctx.transport({
        providerId: 'custom',
        url: endpoints.chatUrl,
        method: 'POST',
        authScheme: 'none',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          max_tokens: 12,
        }),
        timeoutMs: ctx.settings.timeoutMs,
        signal,
      });
    }

    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        provider: 'custom',
        model,
        errorCode: classified.errorCode,
        message: classified.detail,
        latencyMs,
      };
    }

    try {
      const reply = parseOpenAICompatibleReply(res.bodyText);
      if (!reply) {
        return {
          ok: false,
          provider: 'custom',
          model,
          errorCode: 'malformed_response',
          latencyMs,
        };
      }
      return {
        ok: true,
        provider: 'custom',
        model,
        errorCode: 'none',
        latencyMs,
      };
    } catch {
      return {
        ok: false,
        provider: 'custom',
        model,
        errorCode: 'malformed_response',
        latencyMs,
      };
    }
  }

  public async generateReply(
    request: AIProviderRequest,
    ctx: ProviderExecutionContext,
  ): Promise<AIProviderResponse> {
    const endpoints = resolveCustomEndpoints(ctx.settings.customEndpoint);
    const model = resolveModelForProvider('custom', ctx.settings);
    if (!endpoints.valid) {
      return {
        ok: false,
        available: false,
        errorCode: 'invalid_endpoint',
        reason: 'invalid_endpoint',
        provider: 'custom',
        model,
      };
    }
    if (!model) {
      return {
        ok: false,
        available: false,
        errorCode: 'model_not_found',
        reason: 'missing_model',
        provider: 'custom',
        model: '',
      };
    }

    const start = Date.now();
    const payload = buildChatCompletionsPayload(
      model,
      'custom',
      request,
      ctx.settings,
    );
    let res = await ctx.transport({
      providerId: 'custom',
      url: endpoints.chatUrl,
      method: 'POST',
      authScheme: 'bearer',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: ctx.settings.timeoutMs,
      signal: request.signal,
      webApiKeyOverride: ctx.webApiKeyOverride,
    });

    if (!res.ok && res.networkError === 'missing_key' && endpoints.isLocalHttp) {
      res = await ctx.transport({
        providerId: 'custom',
        url: endpoints.chatUrl,
        method: 'POST',
        authScheme: 'none',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        timeoutMs: ctx.settings.timeoutMs,
        signal: request.signal,
      });
    }

    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const classified = classifyHttpFailure(res);
      return {
        ok: false,
        available: classified.errorCode !== 'missing_key' && classified.errorCode !== 'invalid_key',
        errorCode: classified.errorCode,
        reason: classified.detail ?? classified.errorCode,
        provider: 'custom',
        model,
        latencyMs,
      };
    }

    try {
      const reply = parseOpenAICompatibleReply(res.bodyText);
      if (!reply) {
        return {
          ok: false,
          available: true,
          errorCode: 'malformed_response',
          reason: 'malformed_response',
          provider: 'custom',
          model,
          latencyMs,
        };
      }
      return {
        ok: true,
        available: true,
        reply,
        provider: 'custom',
        model,
        latencyMs,
      };
    } catch {
      return {
        ok: false,
        available: true,
        errorCode: 'malformed_response',
        reason: 'malformed_response',
        provider: 'custom',
        model,
        latencyMs,
      };
    }
  }
}

export const AI_PROVIDER_ADAPTERS: Record<AIProviderId, IAIProviderAdapter> = {
  gemini: new GeminiProviderAdapter(),
  openai: new OpenAIProviderAdapter(),
  anthropic: new AnthropicProviderAdapter(),
  custom: new CustomProviderAdapter(),
};

export function getProviderAdapter(providerId: AIProviderId): IAIProviderAdapter {
  return AI_PROVIDER_ADAPTERS[providerId] ?? AI_PROVIDER_ADAPTERS.gemini;
}
