import { detectRuntimePlatform } from '../../utils/platformExit';
import type {
  AIHttpRequestSpec,
  AIHttpResponseSpec,
  AIProviderId,
  AIStorageKind,
  CredentialStoreStatus,
  ProviderCredentialStatus,
} from './aiTypes';

const WEB_CRED_STORAGE_KEY = 'woa_ai_web_creds_v1';
const IDB_NAME = 'woa_ai_keystore_db';
const IDB_STORE = 'keys';
const IDB_KEY_ID = 'master_aes_gcm';

const ALL_PROVIDERS: readonly AIProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'custom',
];

function emptyProviderStatus(providerId: AIProviderId): ProviderCredentialStatus {
  return {
    providerId,
    configured: false,
    maskedHint: '',
  };
}

export function createEmptyCredentialStatus(
  storageKind: AIStorageKind = 'browser_encrypted_local',
  encryptionAvailable = true,
): CredentialStoreStatus {
  return {
    storageKind,
    encryptionAvailable,
    providers: {
      gemini: emptyProviderStatus('gemini'),
      openai: emptyProviderStatus('openai'),
      anthropic: emptyProviderStatus('anthropic'),
      custom: emptyProviderStatus('custom'),
    },
  };
}

export function maskApiKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key) return '';
  if (key.length <= 6) return '••••';
  const dashIdx = key.indexOf('-');
  const prefix =
    key.length >= 12 && dashIdx >= 2 && dashIdx <= 5
      ? key.slice(0, dashIdx + 1)
      : '';
  return `${prefix}••••${key.slice(-4)}`;
}

export function sanitizeRawApiKey(rawKey: string): string {
  if (typeof rawKey !== 'string') return '';
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.length > 512) return '';
  if (/[\r\n\0]/.test(trimmed)) return '';
  return trimmed;
}

function normalizeNativeStatusResponse(
  raw: unknown,
  defaultKind: AIStorageKind,
): CredentialStoreStatus {
  const empty = createEmptyCredentialStatus(defaultKind, false);
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Record<string, unknown>;
  const storageKind =
    obj.storageKind === 'android_keystore' ||
    obj.storageKind === 'windows_dpapi' ||
    obj.storageKind === 'browser_encrypted_local'
      ? obj.storageKind
      : defaultKind;
  const encryptionAvailable = Boolean(obj.encryptionAvailable);
  const out = createEmptyCredentialStatus(storageKind, encryptionAvailable);
  const providersObj =
    obj.providers && typeof obj.providers === 'object'
      ? (obj.providers as Record<string, unknown>)
      : {};
  for (const p of ALL_PROVIDERS) {
    const entry = providersObj[p];
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      out.providers[p] = {
        providerId: p,
        configured: Boolean(e.configured),
        maskedHint: typeof e.maskedHint === 'string' ? e.maskedHint : '',
        updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : undefined,
      };
    }
  }
  return out;
}

interface WebStoredRecord {
  cipherBase64: string;
  ivBase64: string;
  maskedHint: string;
  updatedAt: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function getOrCreateWebCryptoKey(): Promise<CryptoKey | null> {
  if (
    typeof window === 'undefined' ||
    !window.crypto?.subtle ||
    typeof window.indexedDB === 'undefined'
  ) {
    return null;
  }

  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onerror = () => resolve(null);
      req.onsuccess = async () => {
        const db = req.result;
        try {
          const readTx = db.transaction(IDB_STORE, 'readonly');
          const readStore = readTx.objectStore(IDB_STORE);
          const getReq = readStore.get(IDB_KEY_ID);
          getReq.onsuccess = async () => {
            const existing = getReq.result as CryptoKey | undefined;
            if (existing) {
              db.close();
              resolve(existing);
              return;
            }
            try {
              const created = await window.crypto.subtle.generateKey(
                { name: 'AES-GCM', length: 256 },
                false,
                ['encrypt', 'decrypt'],
              );
              const writeTx = db.transaction(IDB_STORE, 'readwrite');
              writeTx.objectStore(IDB_STORE).put(created, IDB_KEY_ID);
              writeTx.oncomplete = () => {
                db.close();
                resolve(created);
              };
              writeTx.onerror = () => {
                db.close();
                resolve(created);
              };
            } catch {
              db.close();
              resolve(null);
            }
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

function readWebStoreMap(): Partial<Record<AIProviderId, WebStoredRecord>> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(WEB_CRED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Partial<Record<AIProviderId, WebStoredRecord>>;
  } catch {
    return {};
  }
}

function writeWebStoreMap(
  map: Partial<Record<AIProviderId, WebStoredRecord>>,
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(WEB_CRED_STORAGE_KEY);
    } else {
      localStorage.setItem(WEB_CRED_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore quota issues
  }
}

const pendingAndroidHttp = new Map<
  string,
  (response: AIHttpResponseSpec) => void
>();
let androidListenerAttached = false;

function ensureAndroidHttpListener(): void {
  if (androidListenerAttached || typeof window === 'undefined') return;
  androidListenerAttached = true;
  window.__onAndroidAiHttpResponse = (
    requestId: string,
    responseJson: string,
  ) => {
    const resolver = pendingAndroidHttp.get(requestId);
    if (!resolver) return;
    pendingAndroidHttp.delete(requestId);
    try {
      const parsed = JSON.parse(responseJson) as Partial<AIHttpResponseSpec>;
      resolver({
        ok: Boolean(parsed.ok),
        status: typeof parsed.status === 'number' ? parsed.status : 0,
        bodyText: typeof parsed.bodyText === 'string' ? parsed.bodyText : '',
        networkError:
          typeof parsed.networkError === 'string'
            ? parsed.networkError
            : undefined,
        timedOut: Boolean(parsed.timedOut),
        aborted: Boolean(parsed.aborted),
      });
    } catch {
      resolver({
        ok: false,
        status: 0,
        bodyText: '',
        networkError: 'malformed_bridge_response',
      });
    }
  };
}

export class SecureCredentialStorage {
  private readonly ephemeralMemoryKeys = new Map<AIProviderId, string>();
  private cachedStatus: CredentialStoreStatus | null = null;
  private readonly listeners = new Set<(status: CredentialStoreStatus) => void>();

  private emitStatus(status: CredentialStoreStatus): void {
    this.cachedStatus = status;
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  public subscribe(
    listener: (status: CredentialStoreStatus) => void,
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getCachedStatus(): CredentialStoreStatus | null {
    return this.cachedStatus;
  }

  public async getStatus(): Promise<CredentialStoreStatus> {
    const platform = detectRuntimePlatform();

    if (platform === 'electron' && window.desktopApp?.aiCredentials) {
      try {
        const raw = await window.desktopApp.aiCredentials.getStatus();
        const status = normalizeNativeStatusResponse(raw, 'windows_dpapi');
        this.emitStatus(status);
        return status;
      } catch {
        const fallback = createEmptyCredentialStatus('windows_dpapi', false);
        this.emitStatus(fallback);
        return fallback;
      }
    }

    if (platform === 'android' && window.AndroidNativeBridge?.getAiSecretStatus) {
      try {
        const jsonStr = window.AndroidNativeBridge.getAiSecretStatus();
        const status = normalizeNativeStatusResponse(
          JSON.parse(jsonStr),
          'android_keystore',
        );
        this.emitStatus(status);
        return status;
      } catch {
        const fallback = createEmptyCredentialStatus('android_keystore', false);
        this.emitStatus(fallback);
        return fallback;
      }
    }

    // Web browser encrypted local store
    const hasWebCrypto = Boolean(
      typeof window !== 'undefined' &&
        window.crypto?.subtle &&
        typeof window.indexedDB !== 'undefined',
    );
    const out = createEmptyCredentialStatus(
      'browser_encrypted_local',
      hasWebCrypto,
    );
    const webMap = readWebStoreMap();
    for (const p of ALL_PROVIDERS) {
      const rec = webMap[p];
      if (rec && rec.cipherBase64 && rec.ivBase64) {
        out.providers[p] = {
          providerId: p,
          configured: true,
          maskedHint: rec.maskedHint || '••••',
          updatedAt: rec.updatedAt,
        };
      } else if (this.ephemeralMemoryKeys.has(p)) {
        const memKey = this.ephemeralMemoryKeys.get(p) ?? '';
        out.providers[p] = {
          providerId: p,
          configured: true,
          maskedHint: maskApiKey(memKey),
        };
      }
    }
    this.emitStatus(out);
    return out;
  }

  public async saveApiKey(
    providerId: AIProviderId,
    rawKey: string,
  ): Promise<{ ok: boolean; status: CredentialStoreStatus; error?: string }> {
    const cleanKey = sanitizeRawApiKey(rawKey);
    if (!cleanKey) {
      const status = await this.getStatus();
      return { ok: false, status, error: 'EMPTY_KEY' };
    }

    const platform = detectRuntimePlatform();

    if (platform === 'electron' && window.desktopApp?.aiCredentials) {
      try {
        const res = await window.desktopApp.aiCredentials.saveKey(
          providerId,
          cleanKey,
        );
        const status = normalizeNativeStatusResponse(
          res?.status,
          'windows_dpapi',
        );
        this.emitStatus(status);
        return {
          ok: Boolean(res?.ok),
          status,
          error: typeof res?.error === 'string' ? res.error : undefined,
        };
      } catch {
        const status = await this.getStatus();
        return { ok: false, status, error: 'SAVE_FAILED' };
      }
    }

    if (platform === 'android' && window.AndroidNativeBridge?.saveAiSecret) {
      try {
        const jsonStr = window.AndroidNativeBridge.saveAiSecret(
          providerId,
          cleanKey,
        );
        const res = JSON.parse(jsonStr) as Record<string, unknown>;
        const status = normalizeNativeStatusResponse(
          res?.status,
          'android_keystore',
        );
        this.emitStatus(status);
        return {
          ok: Boolean(res?.ok),
          status,
          error: typeof res?.error === 'string' ? res.error : undefined,
        };
      } catch {
        const status = await this.getStatus();
        return { ok: false, status, error: 'KEYSTORE_SAVE_FAILED' };
      }
    }

    // Web browser: encrypt with non-extractable Web Crypto AES-GCM key in IndexedDB.
    // Never write plaintext API key directly into localStorage JSON.
    const cryptoKey = await getOrCreateWebCryptoKey();
    if (cryptoKey && typeof window !== 'undefined' && window.crypto?.subtle) {
      try {
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const encoded = new TextEncoder().encode(cleanKey);
        const encrypted = await window.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          cryptoKey,
          encoded,
        );
        encoded.fill(0);
        const map = readWebStoreMap();
        map[providerId] = {
          cipherBase64: bytesToBase64(new Uint8Array(encrypted)),
          ivBase64: bytesToBase64(iv),
          maskedHint: maskApiKey(cleanKey),
          updatedAt: Date.now(),
        };
        writeWebStoreMap(map);
        this.ephemeralMemoryKeys.set(providerId, cleanKey);
        const status = await this.getStatus();
        return { ok: true, status };
      } catch {
        const status = await this.getStatus();
        return { ok: false, status, error: 'WEB_CRYPTO_FAILED' };
      }
    }

    // Non-IndexedDB fallback (memory only for active session; never written plaintext to localStorage)
    this.ephemeralMemoryKeys.set(providerId, cleanKey);
    const status = await this.getStatus();
    return { ok: true, status };
  }

  public async deleteApiKey(
    providerId: AIProviderId,
  ): Promise<CredentialStoreStatus> {
    this.ephemeralMemoryKeys.delete(providerId);
    const platform = detectRuntimePlatform();

    if (platform === 'electron' && window.desktopApp?.aiCredentials) {
      try {
        const res = await window.desktopApp.aiCredentials.deleteKey(providerId);
        const status = normalizeNativeStatusResponse(
          res?.status,
          'windows_dpapi',
        );
        this.emitStatus(status);
        return status;
      } catch {
        return this.getStatus();
      }
    }

    if (platform === 'android' && window.AndroidNativeBridge?.deleteAiSecret) {
      try {
        const res = JSON.parse(
          window.AndroidNativeBridge.deleteAiSecret(providerId),
        ) as Record<string, unknown>;
        const status = normalizeNativeStatusResponse(
          res?.status,
          'android_keystore',
        );
        this.emitStatus(status);
        return status;
      } catch {
        return this.getStatus();
      }
    }

    const map = readWebStoreMap();
    if (map[providerId]) {
      delete map[providerId];
      writeWebStoreMap(map);
    }
    return this.getStatus();
  }

  public async clearAllApiKeys(): Promise<CredentialStoreStatus> {
    this.ephemeralMemoryKeys.clear();
    const platform = detectRuntimePlatform();

    if (platform === 'electron' && window.desktopApp?.aiCredentials) {
      try {
        const res = await window.desktopApp.aiCredentials.clearAll();
        const status = normalizeNativeStatusResponse(
          res?.status,
          'windows_dpapi',
        );
        this.emitStatus(status);
        return status;
      } catch {
        return this.getStatus();
      }
    }

    if (platform === 'android' && window.AndroidNativeBridge?.clearAllAiSecrets) {
      try {
        const res = JSON.parse(
          window.AndroidNativeBridge.clearAllAiSecrets(),
        ) as Record<string, unknown>;
        const status = normalizeNativeStatusResponse(
          res?.status,
          'android_keystore',
        );
        this.emitStatus(status);
        return status;
      } catch {
        return this.getStatus();
      }
    }

    writeWebStoreMap({});
    return this.getStatus();
  }

  /**
   * Internal-only Web decryption for outgoing API fetch requests.
   * Never exposed to Settings UI state or logs.
   */
  private async readWebKeyForRequestInternal(
    providerId: AIProviderId,
  ): Promise<string> {
    const cached = this.ephemeralMemoryKeys.get(providerId);
    if (cached) return cached;

    const map = readWebStoreMap();
    const rec = map[providerId];
    if (!rec || !rec.cipherBase64 || !rec.ivBase64) return '';

    const cryptoKey = await getOrCreateWebCryptoKey();
    if (!cryptoKey || !window.crypto?.subtle) return '';
    try {
      const ivBytes = base64ToBytes(rec.ivBase64);
      const ivBuffer = new ArrayBuffer(ivBytes.byteLength);
      new Uint8Array(ivBuffer).set(ivBytes);

      const cipherBytes = base64ToBytes(rec.cipherBase64);
      const cipherBuffer = new ArrayBuffer(cipherBytes.byteLength);
      new Uint8Array(cipherBuffer).set(cipherBytes);

      const plainBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(ivBuffer) },
        cryptoKey,
        cipherBuffer,
      );
      const key = sanitizeRawApiKey(new TextDecoder().decode(plainBuf));
      if (key) {
        this.ephemeralMemoryKeys.set(providerId, key);
      }
      return key;
    } catch {
      return '';
    }
  }

  public async executeAuthorizedHttp(
    spec: AIHttpRequestSpec,
  ): Promise<AIHttpResponseSpec> {
    if (spec.signal?.aborted) {
      return {
        ok: false,
        status: 0,
        bodyText: '',
        aborted: true,
        networkError: 'aborted',
      };
    }

    const platform = detectRuntimePlatform();

    // Windows Desktop (Electron): key stays strictly in Node main process via Windows DPAPI
    if (platform === 'electron' && window.desktopApp?.aiProvider?.httpRequest) {
      let aborted = false;
      const onAbort = () => {
        aborted = true;
      };
      spec.signal?.addEventListener('abort', onAbort, { once: true });
      try {
        const res = await window.desktopApp.aiProvider.httpRequest({
          providerId: spec.providerId,
          url: spec.url,
          method: spec.method,
          authScheme: spec.authScheme,
          headers: spec.headers ?? {},
          body: spec.body,
          timeoutMs: spec.timeoutMs,
        });
        if (aborted) {
          return {
            ok: false,
            status: 0,
            bodyText: '',
            aborted: true,
            networkError: 'aborted',
          };
        }
        return {
          ok: Boolean(res?.ok),
          status: typeof res?.status === 'number' ? res.status : 0,
          bodyText: typeof res?.bodyText === 'string' ? res.bodyText : '',
          networkError:
            typeof res?.networkError === 'string'
              ? res.networkError
              : undefined,
          timedOut: Boolean(res?.timedOut),
          aborted: Boolean(res?.aborted),
        };
      } catch {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          networkError: aborted ? 'aborted' : 'network_error',
          aborted,
        };
      } finally {
        spec.signal?.removeEventListener('abort', onAbort);
      }
    }

    // Android APK: key stays strictly inside Java AndroidKeyStore and native HttpURLConnection
    if (
      platform === 'android' &&
      window.AndroidNativeBridge?.performAiHttpRequestAsync
    ) {
      ensureAndroidHttpListener();
      const requestId = `ai-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;

      return new Promise<AIHttpResponseSpec>((resolve) => {
        const onAbort = () => {
          pendingAndroidHttp.delete(requestId);
          try {
            window.AndroidNativeBridge?.abortAiHttpRequest?.(requestId);
          } catch {
            // Ignore bridge abort errors
          }
          resolve({
            ok: false,
            status: 0,
            bodyText: '',
            aborted: true,
            networkError: 'aborted',
          });
        };

        spec.signal?.addEventListener('abort', onAbort, { once: true });
        pendingAndroidHttp.set(requestId, (response) => {
          spec.signal?.removeEventListener('abort', onAbort);
          resolve(response);
        });

        try {
          window.AndroidNativeBridge!.performAiHttpRequestAsync!(
            requestId,
            JSON.stringify({
              providerId: spec.providerId,
              url: spec.url,
              method: spec.method,
              authScheme: spec.authScheme,
              headers: spec.headers ?? {},
              body: spec.body,
              timeoutMs: spec.timeoutMs,
            }),
          );
        } catch {
          pendingAndroidHttp.delete(requestId);
          spec.signal?.removeEventListener('abort', onAbort);
          resolve({
            ok: false,
            status: 0,
            bodyText: '',
            networkError: 'bridge_error',
          });
        }
      });
    }

    // Web Browser direct fetch
    let apiKey = spec.webApiKeyOverride ?? '';
    if (!apiKey && spec.authScheme !== 'none') {
      apiKey = await this.readWebKeyForRequestInternal(spec.providerId);
      if (!apiKey) {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          networkError: 'missing_key',
        };
      }
    }

    const headers: Record<string, string> = { ...(spec.headers ?? {}) };
    if (spec.authScheme === 'gemini_header') {
      headers['x-goog-api-key'] = apiKey;
    } else if (spec.authScheme === 'bearer') {
      headers['Authorization'] = `Bearer ${apiKey}`;
    } else if (spec.authScheme === 'anthropic_header') {
      headers['x-api-key'] = apiKey;
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    }
    apiKey = '';

    const controller = new AbortController();
    let timedOut = false;
    let userAborted = false;
    const onExternalAbort = () => {
      userAborted = true;
      controller.abort();
    };
    spec.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, spec.timeoutMs)
        : setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, spec.timeoutMs);

    try {
      const response = await fetch(spec.url, {
        method: spec.method,
        headers,
        ...(spec.method === 'POST' && spec.body ? { body: spec.body } : {}),
        signal: controller.signal,
      });
      const bodyText = await response.text();
      return {
        ok: response.ok,
        status: response.status,
        bodyText,
      };
    } catch (err) {
      if (userAborted) {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          aborted: true,
          networkError: 'aborted',
        };
      }
      if (timedOut) {
        return {
          ok: false,
          status: 0,
          bodyText: '',
          timedOut: true,
          networkError: 'timeout',
        };
      }
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const corsHint =
        msg.includes('cors') ||
        (typeof navigator !== 'undefined' && navigator.onLine !== false && msg.includes('failed to fetch'));
      return {
        ok: false,
        status: 0,
        bodyText: '',
        corsBlocked: corsHint && spec.providerId === 'anthropic',
        networkError: 'network_error',
      };
    } finally {
      if (typeof window !== 'undefined') {
        window.clearTimeout(timer as number);
      } else {
        clearTimeout(timer);
      }
      spec.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

let sharedCredStorage: SecureCredentialStorage | null = null;

export function getSecureCredentialStorage(): SecureCredentialStorage {
  if (!sharedCredStorage) {
    sharedCredStorage = new SecureCredentialStorage();
  }
  return sharedCredStorage;
}
