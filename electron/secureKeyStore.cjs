const fs = require('node:fs');
const path = require('node:path');

const VALID_PROVIDERS = new Set(['gemini', 'openai', 'anthropic', 'custom']);
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

function maskApiKey(rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) return '';
  if (key.length <= 6) {
    return '••••';
  }
  const prefix = key.length >= 12 && /^[a-zA-Z0-9_-]{2,5}-/.test(key)
    ? key.slice(0, key.indexOf('-') + 1)
    : '';
  const suffix = key.slice(-4);
  return `${prefix}••••${suffix}`;
}

function isLocalOrLanHostname(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return false;
}

function validateProviderUrl(rawUrl, providerId) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.username || parsed.password) {
      return null;
    }
    const isHttps = parsed.protocol === 'https:';
    const isAllowedLocalCustomHttp =
      providerId === 'custom' &&
      parsed.protocol === 'http:' &&
      isLocalOrLanHostname(parsed.hostname);
    if (!isHttps && !isAllowedLocalCustomHttp) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeKeyInput(apiKey) {
  if (typeof apiKey !== 'string') return '';
  const trimmed = apiKey.trim();
  if (!trimmed || trimmed.length > 512) return '';
  if (/[\r\n\0]/.test(trimmed)) return '';
  return trimmed;
}

function createEmptyProviderStatus(providerId) {
  return {
    providerId,
    configured: false,
    maskedHint: '',
  };
}

function createSecureAiKeyStore({ getUserDataPath, safeStorage }) {
  function getStorePath() {
    return path.join(getUserDataPath(), 'ai-credentials.dat');
  }

  function isEncryptionAvailable() {
    try {
      return Boolean(safeStorage && safeStorage.isEncryptionAvailable());
    } catch {
      return false;
    }
  }

  function readStoreRaw() {
    const storePath = getStorePath();
    try {
      if (!fs.existsSync(storePath)) {
        return { version: 1, providers: {} };
      }
      const text = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || typeof parsed.providers !== 'object') {
        return { version: 1, providers: {} };
      }
      return { version: 1, providers: parsed.providers };
    } catch {
      return { version: 1, providers: {} };
    }
  }

  function writeStoreRaw(data) {
    const storePath = getStorePath();
    const dir = path.dirname(storePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${storePath}.tmp-${process.pid}-${Date.now()}`;
    const payload = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
  }

  function getStatus() {
    const encryptionAvailable = isEncryptionAvailable();
    const raw = readStoreRaw();
    const providers = {};
    for (const providerId of VALID_PROVIDERS) {
      const entry = raw.providers[providerId];
      if (
        encryptionAvailable &&
        entry &&
        typeof entry.cipherBase64 === 'string' &&
        entry.cipherBase64.length > 0
      ) {
        providers[providerId] = {
          providerId,
          configured: true,
          maskedHint: typeof entry.maskedHint === 'string' && entry.maskedHint
            ? entry.maskedHint
            : '••••',
          updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : undefined,
        };
      } else {
        providers[providerId] = createEmptyProviderStatus(providerId);
      }
    }
    return {
      ok: true,
      storageKind: 'windows_dpapi',
      encryptionAvailable,
      providers,
    };
  }

  function saveKey(providerId, apiKey) {
    if (!VALID_PROVIDERS.has(providerId)) {
      return { ok: false, error: 'INVALID_PROVIDER', status: getStatus() };
    }
    if (!isEncryptionAvailable()) {
      return { ok: false, error: 'ENCRYPTION_UNAVAILABLE', status: getStatus() };
    }
    const cleanKey = sanitizeKeyInput(apiKey);
    if (!cleanKey) {
      return { ok: false, error: 'EMPTY_KEY', status: getStatus() };
    }
    try {
      const encryptedBuf = safeStorage.encryptString(cleanKey);
      const raw = readStoreRaw();
      raw.providers[providerId] = {
        cipherBase64: encryptedBuf.toString('base64'),
        maskedHint: maskApiKey(cleanKey),
        updatedAt: Date.now(),
      };
      writeStoreRaw(raw);
      return { ok: true, status: getStatus() };
    } catch {
      return { ok: false, error: 'SAVE_FAILED', status: getStatus() };
    }
  }

  function deleteKey(providerId) {
    if (!VALID_PROVIDERS.has(providerId)) {
      return { ok: false, error: 'INVALID_PROVIDER', status: getStatus() };
    }
    try {
      const raw = readStoreRaw();
      if (raw.providers && Object.prototype.hasOwnProperty.call(raw.providers, providerId)) {
        delete raw.providers[providerId];
        writeStoreRaw(raw);
      }
      return { ok: true, status: getStatus() };
    } catch {
      return { ok: false, error: 'DELETE_FAILED', status: getStatus() };
    }
  }

  function clearAll() {
    try {
      const storePath = getStorePath();
      if (fs.existsSync(storePath)) {
        fs.unlinkSync(storePath);
      }
      return { ok: true, status: getStatus() };
    } catch {
      return { ok: false, error: 'CLEAR_FAILED', status: getStatus() };
    }
  }

  function readDecryptedKeyInternal(providerId) {
    if (!VALID_PROVIDERS.has(providerId) || !isEncryptionAvailable()) {
      return '';
    }
    const raw = readStoreRaw();
    const entry = raw.providers[providerId];
    if (!entry || typeof entry.cipherBase64 !== 'string' || !entry.cipherBase64) {
      return '';
    }
    try {
      const buf = Buffer.from(entry.cipherBase64, 'base64');
      const decrypted = safeStorage.decryptString(buf);
      return sanitizeKeyInput(decrypted);
    } catch {
      return '';
    }
  }

  async function performAuthorizedHttpRequest(spec) {
    if (!spec || typeof spec !== 'object') {
      return { ok: false, status: 0, bodyText: '', networkError: 'invalid_spec' };
    }
    const providerId = spec.providerId;
    if (!VALID_PROVIDERS.has(providerId)) {
      return { ok: false, status: 0, bodyText: '', networkError: 'invalid_provider' };
    }
    const validatedUrl = validateProviderUrl(spec.url, providerId);
    if (!validatedUrl) {
      return { ok: false, status: 0, bodyText: '', networkError: 'invalid_endpoint' };
    }

    const authScheme = typeof spec.authScheme === 'string' ? spec.authScheme : 'none';
    let secret = '';
    if (authScheme !== 'none') {
      secret = readDecryptedKeyInternal(providerId);
      if (!secret) {
        return { ok: false, status: 0, bodyText: '', networkError: 'missing_key' };
      }
    }

    const headers = {};
    if (spec.headers && typeof spec.headers === 'object') {
      for (const [k, v] of Object.entries(spec.headers)) {
        const lower = String(k).toLowerCase();
        // Never allow renderer to override authorization headers directly
        if (
          lower === 'authorization' ||
          lower === 'x-api-key' ||
          lower === 'x-goog-api-key'
        ) {
          continue;
        }
        if (typeof v === 'string' && !/[\r\n]/.test(v)) {
          headers[k] = v;
        }
      }
    }

    if (authScheme === 'gemini_header') {
      headers['x-goog-api-key'] = secret;
    } else if (authScheme === 'bearer') {
      headers['Authorization'] = `Bearer ${secret}`;
    } else if (authScheme === 'anthropic_header') {
      headers['x-api-key'] = secret;
    }

    const method = spec.method === 'GET' ? 'GET' : 'POST';
    const timeoutMs = Math.min(35000, Math.max(3000, Number(spec.timeoutMs) || 15000));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(validatedUrl, {
        method,
        headers,
        ...(method === 'POST' && typeof spec.body === 'string' ? { body: spec.body } : {}),
        redirect: 'error',
        signal: controller.signal,
      });

      const arrayBuf = await response.arrayBuffer();
      const limited = arrayBuf.byteLength > MAX_RESPONSE_BYTES
        ? arrayBuf.slice(0, MAX_RESPONSE_BYTES)
        : arrayBuf;
      const bodyText = Buffer.from(limited).toString('utf8');

      return {
        ok: response.ok,
        status: response.status,
        bodyText,
      };
    } catch (err) {
      const isAbort = err && (err.name === 'AbortError' || String(err).includes('aborted'));
      return {
        ok: false,
        status: 0,
        bodyText: '',
        timedOut: Boolean(isAbort),
        networkError: isAbort ? 'timeout' : 'network_error',
      };
    } finally {
      clearTimeout(timer);
      secret = '';
    }
  }

  return {
    getStatus,
    saveKey,
    deleteKey,
    clearAll,
    performAuthorizedHttpRequest,
  };
}

module.exports = {
  createSecureAiKeyStore,
  maskApiKey,
  validateProviderUrl,
};
