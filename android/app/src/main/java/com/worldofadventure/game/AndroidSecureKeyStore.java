package com.worldofadventure.game;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/**
 * Hardware/OS-backed AI credential storage using AndroidKeyStore AES-256-GCM
 * persisted exclusively in Context.MODE_PRIVATE app-internal SharedPreferences.
 * Plaintext keys are never written to shared external storage or settings JSON,
 * and once saved are never returned back over the WebView bridge.
 */
public final class AndroidSecureKeyStore {

    private static final String KEY_ALIAS = "woa_ai_cred_aes_v1";
    private static final String PREFS_NAME = "woa_secure_ai_creds_v1";
    private static final String KEY_PROVIDERS_JSON = "providers_enc_v1";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private static final Set<String> VALID_PROVIDERS = new HashSet<>(
        Arrays.asList("gemini", "openai", "anthropic", "custom")
    );

    private final Context appContext;
    private final Map<String, HttpURLConnection> activeConnections = new ConcurrentHashMap<>();

    public AndroidSecureKeyStore(Context context) {
        this.appContext = context.getApplicationContext();
    }

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
        if (entry instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        }
        KeyGenerator keyGen = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        );
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build();
        keyGen.init(spec);
        return keyGen.generateKey();
    }

    private boolean isKeystoreAvailable() {
        try {
            return getOrCreateSecretKey() != null;
        } catch (Exception ignored) {
            return false;
        }
    }

    private SharedPreferences prefs() {
        return appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private JSONObject readAllEncryptedRecords() {
        try {
            String raw = prefs().getString(KEY_PROVIDERS_JSON, "{}");
            if (raw == null || raw.isEmpty()) return new JSONObject();
            return new JSONObject(raw);
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    private void writeAllEncryptedRecords(JSONObject root) {
        prefs().edit().putString(KEY_PROVIDERS_JSON, root.toString()).apply();
    }

    private static String sanitizeKeyInput(String raw) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        if (trimmed.isEmpty() || trimmed.length() > 512) return "";
        if (trimmed.indexOf('\n') >= 0 || trimmed.indexOf('\r') >= 0 || trimmed.indexOf('\0') >= 0) {
            return "";
        }
        return trimmed;
    }

    private static String maskKey(String key) {
        if (key == null || key.isEmpty()) return "";
        if (key.length() <= 6) return "••••";
        String prefix = "";
        int dashIdx = key.indexOf('-');
        if (key.length() >= 12 && dashIdx >= 2 && dashIdx <= 5) {
            prefix = key.substring(0, dashIdx + 1);
        }
        String suffix = key.substring(key.length() - 4);
        return prefix + "••••" + suffix;
    }

    private static boolean isLocalOrLanHost(String host) {
        if (host == null) return false;
        String lower = host.toLowerCase(Locale.ROOT);
        if ("localhost".equals(lower) || "127.0.0.1".equals(lower) || "::1".equals(lower)) {
            return true;
        }
        try {
            InetAddress addr = InetAddress.getByName(lower);
            return addr.isLoopbackAddress() || addr.isSiteLocalAddress();
        } catch (Exception ignored) {
            return false;
        }
    }

    private static URL validateProviderUrl(String rawUrl, String providerId) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return null;
        try {
            URL parsed = new URL(rawUrl.trim());
            if (parsed.getUserInfo() != null && !parsed.getUserInfo().isEmpty()) {
                return null;
            }
            String protocol = parsed.getProtocol() != null ? parsed.getProtocol().toLowerCase(Locale.ROOT) : "";
            if ("https".equals(protocol)) {
                return parsed;
            }
            if ("custom".equals(providerId) && "http".equals(protocol) && isLocalOrLanHost(parsed.getHost())) {
                return parsed;
            }
            return null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private String decryptProviderKeyInternal(String providerId) {
        if (!VALID_PROVIDERS.contains(providerId)) return "";
        try {
            JSONObject root = readAllEncryptedRecords();
            JSONObject rec = root.optJSONObject(providerId);
            if (rec == null) return "";
            String cipherB64 = rec.optString("cipher", "");
            String ivB64 = rec.optString("iv", "");
            if (cipherB64.isEmpty() || ivB64.isEmpty()) return "";
            byte[] cipherBytes = Base64.decode(cipherB64, Base64.NO_WRAP);
            byte[] ivBytes = Base64.decode(ivB64, Base64.NO_WRAP);
            SecretKey key = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, ivBytes));
            byte[] plain = cipher.doFinal(cipherBytes);
            String result = sanitizeKeyInput(new String(plain, StandardCharsets.UTF_8));
            Arrays.fill(plain, (byte) 0);
            return result;
        } catch (Exception ignored) {
            return "";
        }
    }

    public JSONObject getStatusObject() {
        JSONObject out = new JSONObject();
        JSONObject providersObj = new JSONObject();
        boolean available = isKeystoreAvailable();
        JSONObject records = readAllEncryptedRecords();

        try {
            for (String p : VALID_PROVIDERS) {
                JSONObject rec = records.optJSONObject(p);
                JSONObject item = new JSONObject();
                boolean configured =
                    available &&
                    rec != null &&
                    !rec.optString("cipher", "").isEmpty() &&
                    !rec.optString("iv", "").isEmpty();
                item.put("providerId", p);
                item.put("configured", configured);
                item.put("maskedHint", configured ? rec.optString("maskedHint", "••••") : "");
                if (configured && rec.has("updatedAt")) {
                    item.put("updatedAt", rec.optLong("updatedAt", 0L));
                }
                providersObj.put(p, item);
            }
            out.put("ok", true);
            out.put("storageKind", "android_keystore");
            out.put("encryptionAvailable", available);
            out.put("providers", providersObj);
        } catch (Exception ignored) {
        }
        return out;
    }

    public String getStatusJson() {
        return getStatusObject().toString();
    }

    public String saveKeyJson(String providerId, String rawKey) {
        JSONObject res = new JSONObject();
        try {
            if (!VALID_PROVIDERS.contains(providerId)) {
                res.put("ok", false);
                res.put("error", "INVALID_PROVIDER");
                res.put("status", getStatusObject());
                return res.toString();
            }
            String cleanKey = sanitizeKeyInput(rawKey);
            if (cleanKey.isEmpty()) {
                res.put("ok", false);
                res.put("error", "EMPTY_KEY");
                res.put("status", getStatusObject());
                return res.toString();
            }

            SecretKey secretKey = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, secretKey);
            byte[] plainBytes = cleanKey.getBytes(StandardCharsets.UTF_8);
            byte[] encryptedBytes = cipher.doFinal(plainBytes);
            Arrays.fill(plainBytes, (byte) 0);
            byte[] iv = cipher.getIV();

            JSONObject rec = new JSONObject();
            rec.put("cipher", Base64.encodeToString(encryptedBytes, Base64.NO_WRAP));
            rec.put("iv", Base64.encodeToString(iv, Base64.NO_WRAP));
            rec.put("maskedHint", maskKey(cleanKey));
            rec.put("updatedAt", System.currentTimeMillis());

            JSONObject root = readAllEncryptedRecords();
            root.put(providerId, rec);
            writeAllEncryptedRecords(root);

            res.put("ok", true);
            res.put("status", getStatusObject());
            return res.toString();
        } catch (Exception ignored) {
            try {
                res.put("ok", false);
                res.put("error", "KEYSTORE_SAVE_FAILED");
                res.put("status", getStatusObject());
            } catch (Exception ignored2) {
            }
            return res.toString();
        }
    }

    public String deleteKeyJson(String providerId) {
        JSONObject res = new JSONObject();
        try {
            if (VALID_PROVIDERS.contains(providerId)) {
                JSONObject root = readAllEncryptedRecords();
                root.remove(providerId);
                writeAllEncryptedRecords(root);
            }
            res.put("ok", true);
            res.put("status", getStatusObject());
        } catch (Exception ignored) {
            try {
                res.put("ok", false);
                res.put("error", "DELETE_FAILED");
            } catch (Exception ignored2) {
            }
        }
        return res.toString();
    }

    public String clearAllJson() {
        JSONObject res = new JSONObject();
        try {
            prefs().edit().remove(KEY_PROVIDERS_JSON).apply();
            res.put("ok", true);
            res.put("status", getStatusObject());
        } catch (Exception ignored) {
            try {
                res.put("ok", false);
                res.put("error", "CLEAR_FAILED");
            } catch (Exception ignored2) {
            }
        }
        return res.toString();
    }

    public void abortRequest(String requestId) {
        if (requestId == null) return;
        HttpURLConnection conn = activeConnections.remove(requestId);
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
            }
        }
    }

    public String performAuthorizedHttpRequestJson(String requestId, String specJson) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            JSONObject spec = new JSONObject(specJson != null ? specJson : "{}");
            String providerId = spec.optString("providerId", "");
            if (!VALID_PROVIDERS.contains(providerId)) {
                result.put("ok", false);
                result.put("status", 0);
                result.put("bodyText", "");
                result.put("networkError", "invalid_provider");
                return result.toString();
            }

            URL url = validateProviderUrl(spec.optString("url", ""), providerId);
            if (url == null) {
                result.put("ok", false);
                result.put("status", 0);
                result.put("bodyText", "");
                result.put("networkError", "invalid_endpoint");
                return result.toString();
            }

            String authScheme = spec.optString("authScheme", "none");
            String secret = "";
            if (!"none".equals(authScheme)) {
                secret = decryptProviderKeyInternal(providerId);
                if (secret.isEmpty()) {
                    result.put("ok", false);
                    result.put("status", 0);
                    result.put("bodyText", "");
                    result.put("networkError", "missing_key");
                    return result.toString();
                }
            }

            String method = "GET".equalsIgnoreCase(spec.optString("method", "POST")) ? "GET" : "POST";
            int timeoutMs = Math.min(35000, Math.max(3000, spec.optInt("timeoutMs", 15000)));

            conn = (HttpURLConnection) url.openConnection();
            if (requestId != null && !requestId.isEmpty()) {
                activeConnections.put(requestId, conn);
            }
            conn.setRequestMethod(method);
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);

            JSONObject headersObj = spec.optJSONObject("headers");
            if (headersObj != null) {
                Iterator<String> keys = headersObj.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String lower = k.toLowerCase(Locale.ROOT);
                    if (
                        "authorization".equals(lower) ||
                        "x-api-key".equals(lower) ||
                        "x-goog-api-key".equals(lower)
                    ) {
                        continue;
                    }
                    String v = headersObj.optString(k, "");
                    if (!v.isEmpty() && v.indexOf('\r') < 0 && v.indexOf('\n') < 0) {
                        conn.setRequestProperty(k, v);
                    }
                }
            }

            if ("gemini_header".equals(authScheme)) {
                conn.setRequestProperty("x-goog-api-key", secret);
            } else if ("bearer".equals(authScheme)) {
                conn.setRequestProperty("Authorization", "Bearer " + secret);
            } else if ("anthropic_header".equals(authScheme)) {
                conn.setRequestProperty("x-api-key", secret);
            }
            secret = "";

            if ("POST".equals(method)) {
                conn.setDoOutput(true);
                String body = spec.optString("body", "");
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                    os.flush();
                }
            }

            int status = conn.getResponseCode();
            InputStream stream = status >= 200 && status < 400
                ? conn.getInputStream()
                : conn.getErrorStream();
            String bodyText = "";
            if (stream != null) {
                try (InputStream is = stream; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[4096];
                    int total = 0;
                    int read;
                    while ((read = is.read(chunk)) != -1) {
                        int remaining = MAX_RESPONSE_BYTES - total;
                        if (remaining <= 0) break;
                        int toWrite = Math.min(read, remaining);
                        buffer.write(chunk, 0, toWrite);
                        total += toWrite;
                    }
                    bodyText = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
                }
            }

            result.put("ok", status >= 200 && status < 300);
            result.put("status", status);
            result.put("bodyText", bodyText);
            return result.toString();
        } catch (java.net.SocketTimeoutException timeoutEx) {
            try {
                result.put("ok", false);
                result.put("status", 0);
                result.put("bodyText", "");
                result.put("timedOut", true);
                result.put("networkError", "timeout");
            } catch (Exception ignored) {
            }
            return result.toString();
        } catch (Exception ex) {
            try {
                boolean wasAborted = requestId != null && !activeConnections.containsKey(requestId);
                result.put("ok", false);
                result.put("status", 0);
                result.put("bodyText", "");
                result.put("aborted", wasAborted);
                result.put("networkError", wasAborted ? "aborted" : "network_error");
            } catch (Exception ignored) {
            }
            return result.toString();
        } finally {
            if (requestId != null) {
                activeConnections.remove(requestId);
            }
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {
                }
            }
        }
    }
}
