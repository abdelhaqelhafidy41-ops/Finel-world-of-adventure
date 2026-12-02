package com.worldofadventure.game;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.hardware.input.InputManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity implements InputManager.InputDeviceListener {

    private LanMultiplayerServer lanServer;
    private AndroidExternalStorageManager storageManager;
    private InputManager inputManager;
    private final Map<Integer, NativeGamepadState> nativeGamepads = new ConcurrentHashMap<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private long lastControllerDispatchMs = 0L;
    private boolean controllerPushScheduled = false;
    private final ExecutorService modInstallExecutor = Executors.newSingleThreadExecutor();

    private static final class NativeGamepadState {
        int deviceId;
        int controllerNumber;
        String name;
        String descriptor;
        int vendorId;
        int productId;
        boolean isExternal;
        String transport;
        boolean supportsVibration;
        final float[] buttons = new float[18];
        final float[] axes = new float[6];
        boolean keyL2Down = false;
        boolean keyR2Down = false;
        boolean dpadKeyUp = false;
        boolean dpadKeyDown = false;
        boolean dpadKeyLeft = false;
        boolean dpadKeyRight = false;
    }

    private ActivityResultLauncher<String[]> runtimePermissionLauncher;
    private ActivityResultLauncher<Intent> allFilesSettingsLauncher;
    private ActivityResultLauncher<Intent> safFolderLauncher;
    private ActivityResultLauncher<String[]> modImportLauncher;

    private void notifyWebModInstallProgress(String progressJson) {
        if (getBridge() == null) return;
        runOnUiThread(() -> {
            if (getBridge() != null) {
                getBridge().eval(
                    "window.__onAndroidModInstallProgress && window.__onAndroidModInstallProgress(" +
                    JSONObject.quote(progressJson) +
                    ");",
                    null
                );
            }
        });
    }

    private void notifyWebModImported(String resultJson) {
        if (getBridge() == null) return;
        runOnUiThread(() -> {
            if (getBridge() != null) {
                getBridge().eval(
                    "window.__onAndroidModImported && window.__onAndroidModImported(" +
                    JSONObject.quote(resultJson) +
                    ");",
                    null
                );
            }
        });
    }

    private void launchModPackagePicker() {
        try {
            modImportLauncher.launch(new String[] { "application/octet-stream", "application/zip", "*/*" });
        } catch (Exception e) {
            notifyWebModImported("{\"ok\":false,\"error\":\"FILE_PICKER_UNAVAILABLE\"}");
        }
    }

    private void notifyWebStorageStatusChanged() {
        if (getBridge() == null || storageManager == null) return;
        final String statusJson = storageManager.getStorageStatusJson();
        runOnUiThread(() -> {
            if (getBridge() != null) {
                getBridge().eval(
                    "window.__onAndroidStorageStatusChanged && window.__onAndroidStorageStatusChanged(" +
                    JSONObject.quote(statusJson) +
                    ");",
                    null
                );
            }
        });
    }

    private void notifyWebViewportChanged() {
        if (getBridge() == null) return;
        final Runnable dispatch = () -> {
            if (getBridge() != null) {
                getBridge().eval(
                    "window.__onAndroidViewportChanged && window.__onAndroidViewportChanged();",
                    null
                );
            }
        };
        runOnUiThread(dispatch);
        mainHandler.postDelayed(dispatch, 120L);
    }

    private void launchSafFolderPicker() {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
            );
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Uri initialUri = DocumentsContract.buildRootUri(
                    "com.android.externalstorage.documents",
                    "primary"
                );
                intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
            }
            safFolderLauncher.launch(intent);
        } catch (Exception ignored) {
            notifyWebStorageStatusChanged();
        }
    }

    private void requestStoragePermissionInternal(boolean autoLaunchFallbackSaf) {
        if (storageManager == null) return;
        if (storageManager.hasDirectSharedStoragePermission() || storageManager.getPersistedSafTreeUri() != null) {
            storageManager.ensureInitialized();
            notifyWebStorageStatusChanged();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (!Environment.isExternalStorageManager()) {
                try {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                    allFilesSettingsLauncher.launch(intent);
                    return;
                } catch (Exception e) {
                    try {
                        Intent fallbackIntent = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                        allFilesSettingsLauncher.launch(fallbackIntent);
                        return;
                    } catch (Exception ignored) {
                        if (autoLaunchFallbackSaf) {
                            launchSafFolderPicker();
                            return;
                        }
                    }
                }
            }
        } else {
            runtimePermissionLauncher.launch(
                new String[] {
                    Manifest.permission.READ_EXTERNAL_STORAGE,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE,
                }
            );
            return;
        }

        if (autoLaunchFallbackSaf) {
            launchSafFolderPicker();
        }
    }

    private class AndroidNativeBridge {
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    finishAndRemoveTask();
                } else {
                    finish();
                }
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text, String url) {
            runOnUiThread(() -> {
                String body = (text != null && !text.isEmpty() ? text + "\n" : "") + (url != null ? url : "");
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                if (title != null && !title.isEmpty()) {
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                }
                sendIntent.putExtra(Intent.EXTRA_TEXT, body.trim());
                Intent chooser = Intent.createChooser(sendIntent, title != null && !title.isEmpty() ? title : "Share");
                startActivity(chooser);
            });
        }

        @JavascriptInterface
        public String listSavedWorldIds() {
            return storageManager != null
                ? storageManager.listSavedWorldIdsJson()
                : "{\"ok\":false,\"worldIds\":[]}";
        }

        @JavascriptInterface
        public String readWorldBundle(String worldId) {
            return storageManager != null
                ? storageManager.readWorldBundleJson(worldId)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String writeWorldBundle(String worldId, String bundleJson) {
            return storageManager != null
                ? storageManager.writeWorldBundleJson(worldId, bundleJson)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String deleteWorldBundle(String worldId) {
            return storageManager != null
                ? storageManager.deleteWorldBundleJson(worldId)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String getStorageStatus() {
            return storageManager != null
                ? storageManager.getStorageStatusJson()
                : "{\"ok\":false,\"platform\":\"android\",\"state\":\"not_accessible\"}";
        }

        @JavascriptInterface
        public void requestStoragePermission() {
            runOnUiThread(() -> requestStoragePermissionInternal(true));
        }

        @JavascriptInterface
        public void requestSafFolderAccess() {
            runOnUiThread(() -> launchSafFolderPicker());
        }

        @JavascriptInterface
        public String readAllSettings() {
            return storageManager != null
                ? storageManager.readAllSettingsJson()
                : "{\"ok\":false,\"writable\":false,\"hasAny\":false,\"settings\":{}}";
        }

        @JavascriptInterface
        public String writeSettingFile(String settingKey, String jsonContent) {
            return storageManager != null
                ? storageManager.writeSettingFileJson(settingKey, jsonContent)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String writeProfileFile(String jsonContent) {
            return storageManager != null
                ? storageManager.writeProfileFileJson(jsonContent)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String readProfileFile() {
            return storageManager != null
                ? storageManager.readProfileFileJson()
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String getModsInfo() {
            return storageManager != null
                ? storageManager.getModsInfoJson()
                : "{\"ok\":false,\"platform\":\"android\",\"modsDir\":\"/storage/emulated/0/World of Adventure/Mods/\",\"writable\":false}";
        }

        @JavascriptInterface
        public String listLocalMods() {
            return storageManager != null
                ? storageManager.listLocalModsJson()
                : "{\"ok\":false,\"writable\":false,\"modsDir\":\"/storage/emulated/0/World of Adventure/Mods/\",\"entries\":[]}";
        }

        @JavascriptInterface
        public String readModState() {
            return storageManager != null
                ? storageManager.readModStateJson()
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String writeModState(String stateJson) {
            return storageManager != null
                ? storageManager.writeModStateJson(stateJson)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String readModAsset(String sourceId, String relativePath) {
            return storageManager != null
                ? storageManager.readModAssetJson(sourceId, relativePath)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String deleteLocalMod(String sourceId) {
            return storageManager != null
                ? storageManager.deleteLocalModJson(sourceId)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public String importModPackage(String fileName, String base64Content) {
            return storageManager != null
                ? storageManager.importModPackageJson(fileName, base64Content)
                : "{\"ok\":false,\"error\":\"NOT_READY\"}";
        }

        @JavascriptInterface
        public void requestImportModPackage() {
            runOnUiThread(() -> launchModPackagePicker());
        }

        @JavascriptInterface
        public String startLanHost(int port, String roomOptionsJson) {
            if (lanServer == null) {
                lanServer = new LanMultiplayerServer(MainActivity.this);
            }
            return lanServer.startHostJson(port, roomOptionsJson);
        }

        @JavascriptInterface
        public String stopLanHost() {
            if (lanServer == null) return "{\"ok\":true}";
            return lanServer.stopHostJson();
        }

        @JavascriptInterface
        public String getLanStatus() {
            if (lanServer == null) {
                lanServer = new LanMultiplayerServer(MainActivity.this);
            }
            return lanServer.getStatusJson();
        }

        @JavascriptInterface
        public String getLocalIp() {
            return LanMultiplayerServer.getPrimaryLanIp();
        }

        @JavascriptInterface
        public String discoverLanHosts(int timeoutMs) {
            if (lanServer == null) {
                lanServer = new LanMultiplayerServer(MainActivity.this);
            }
            return lanServer.discoverLanHostsJson(timeoutMs);
        }

        @JavascriptInterface
        public void setOrientation(String mode) {
            runOnUiThread(() -> {
                if ("landscape".equalsIgnoreCase(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equalsIgnoreCase(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
                }
                hideSystemBars();
            });
        }

        @JavascriptInterface
        public String getOrientation() {
            int current = getResources().getConfiguration().orientation;
            return current == Configuration.ORIENTATION_LANDSCAPE ? "landscape" : "portrait";
        }

        @JavascriptInterface
        public String getControllersSnapshotJson() {
            return buildControllersSnapshotJson();
        }

        @JavascriptInterface
        public void vibrateController(int deviceId, int durationMs, double strong, double weak) {
            triggerDeviceVibration(deviceId, durationMs, strong, weak);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        runtimePermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(),
            result -> {
                if (storageManager != null) {
                    storageManager.ensureInitialized();
                }
                notifyWebStorageStatusChanged();
            }
        );

        allFilesSettingsLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (storageManager != null) {
                    storageManager.ensureInitialized();
                }
                notifyWebStorageStatusChanged();
            }
        );

        safFolderLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (result != null && result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Uri treeUri = result.getData().getData();
                    if (treeUri != null) {
                        int takeFlags = result.getData().getFlags() &
                            (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                        if (takeFlags == 0) {
                            takeFlags =
                                Intent.FLAG_GRANT_READ_URI_PERMISSION |
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                        }
                        try {
                            getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
                        } catch (Exception ignored) {
                        }
                        if (storageManager != null) {
                            storageManager.saveSafTreeUri(treeUri);
                        }
                    }
                }
                notifyWebStorageStatusChanged();
            }
        );

        modImportLauncher = registerForActivityResult(
            new ActivityResultContracts.OpenDocument(),
            uri -> {
                if (uri == null || storageManager == null) {
                    notifyWebModImported("{\"ok\":false,\"error\":\"IMPORT_CANCELLED\"}");
                    return;
                }
                modInstallExecutor.execute(() -> {
                    final String resultJson = storageManager.importModPackageFromUriJson(
                        uri,
                        null,
                        this::notifyWebModInstallProgress
                    );
                    notifyWebModImported(resultJson);
                });
            }
        );

        super.onCreate(savedInstanceState);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR);
        lanServer = new LanMultiplayerServer(this);
        storageManager = new AndroidExternalStorageManager(this);
        storageManager.ensureInitialized();

        configureFullscreen();
        configureWebView();
        registerBackButtonHandler();
        initControllerTracking();
        handleJoinIntent(getIntent());

        if (
            !storageManager.hasDirectSharedStoragePermission() &&
            storageManager.getPersistedSafTreeUri() == null &&
            !storageManager.hasAskedInitialPermission()
        ) {
            storageManager.markAskedInitialPermission();
            new Handler(Looper.getMainLooper()).postDelayed(
                () -> {
                    if (!isFinishing() && !isDestroyed()) {
                        requestStoragePermissionInternal(false);
                    }
                },
                650
            );
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (storageManager != null) {
            storageManager.ensureInitialized();
            notifyWebStorageStatusChanged();
        }
        refreshAllConnectedGamepads(true);
        notifyWebViewportChanged();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        hideSystemBars();
        notifyWebViewportChanged();
    }

    @Override
    public void onDestroy() {
        if (inputManager != null) {
            try {
                inputManager.unregisterInputDeviceListener(this);
            } catch (Exception ignored) {
            }
        }
        if (lanServer != null) {
            lanServer.stopHostJson();
        }
        modInstallExecutor.shutdownNow();
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleJoinIntent(intent);
    }

    private void handleJoinIntent(Intent intent) {
        if (intent == null || getBridge() == null) {
            return;
        }
        Uri data = intent.getData();
        if (data == null) {
            return;
        }
        String urlStr = data.toString();
        if (!urlStr.contains("/join/") && !urlStr.contains("join=")) {
            return;
        }
        String quoted = JSONObject.quote(urlStr);
        getBridge().eval(
            "window.__handleMultiplayerJoinLink && window.__handleMultiplayerJoinLink(" + quoted + ");",
            null
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
            notifyWebViewportChanged();
        }
    }

    private void configureFullscreen() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }
        hideSystemBars();
    }

    private void hideSystemBars() {
        Window window = getWindow();
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void configureWebView() {
        if (getBridge() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        if (webView == null) {
            return;
        }
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setBackgroundColor(Color.parseColor("#0d1712"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);
        webView.addJavascriptInterface(new AndroidNativeBridge(), "AndroidNativeBridge");

        webView.addOnLayoutChangeListener((v, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            if ((right - left) != (oldRight - oldLeft) || (bottom - top) != (oldBottom - oldTop)) {
                notifyWebViewportChanged();
            }
        });
        ViewCompat.setOnApplyWindowInsetsListener(webView, (v, insets) -> {
            notifyWebViewportChanged();
            return insets;
        });

        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    }

    private void registerBackButtonHandler() {
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (getBridge() == null) {
                        moveTaskToBack(true);
                        return;
                    }
                    getBridge().eval(
                        "window.__handleAndroidBack ? Boolean(window.__handleAndroidBack()) : false",
                        result -> {
                            if (!"true".equals(result)) {
                                runOnUiThread(() -> moveTaskToBack(true));
                            }
                        }
                    );
                }
            }
        );
    }

    private void initControllerTracking() {
        try {
            inputManager = (InputManager) getSystemService(Context.INPUT_SERVICE);
            if (inputManager != null) {
                inputManager.registerInputDeviceListener(this, mainHandler);
            }
            refreshAllConnectedGamepads(true);
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onInputDeviceAdded(int deviceId) {
        InputDevice dev = InputDevice.getDevice(deviceId);
        if (isGamepadDevice(dev)) {
            upsertGamepadDevice(dev);
            pushControllersSnapshotToWeb(true);
        }
    }

    @Override
    public void onInputDeviceChanged(int deviceId) {
        InputDevice dev = InputDevice.getDevice(deviceId);
        if (isGamepadDevice(dev)) {
            upsertGamepadDevice(dev);
            pushControllersSnapshotToWeb(true);
        } else if (nativeGamepads.remove(deviceId) != null) {
            pushControllersSnapshotToWeb(true);
        }
    }

    @Override
    public void onInputDeviceRemoved(int deviceId) {
        if (nativeGamepads.remove(deviceId) != null) {
            pushControllersSnapshotToWeb(true);
        }
    }

    private boolean isGamepadDevice(InputDevice dev) {
        if (dev == null) return false;
        int sources = dev.getSources();
        boolean hasGamepadFlag =
            (sources & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
            (sources & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
        if (!hasGamepadFlag) return false;

        String lowerName = dev.getName() != null ? dev.getName().toLowerCase(Locale.ROOT) : "";
        if (lowerName.contains("uinput-fpc") || lowerName.contains("fingerprint") || lowerName.contains("touchscreen")) {
            return false;
        }
        boolean hasMotion =
            dev.getMotionRange(MotionEvent.AXIS_X) != null ||
            dev.getMotionRange(MotionEvent.AXIS_Z) != null ||
            dev.getMotionRange(MotionEvent.AXIS_HAT_X) != null;
        boolean[] keys = dev.hasKeys(
            KeyEvent.KEYCODE_BUTTON_A,
            KeyEvent.KEYCODE_BUTTON_B,
            KeyEvent.KEYCODE_BUTTON_X,
            KeyEvent.KEYCODE_BUTTON_Y,
            KeyEvent.KEYCODE_BUTTON_START,
            KeyEvent.KEYCODE_DPAD_UP
        );
        boolean hasAnyKey = false;
        for (boolean k : keys) {
            if (k) {
                hasAnyKey = true;
                break;
            }
        }
        return hasMotion || hasAnyKey;
    }

    private boolean supportsDeviceVibration(InputDevice dev) {
        if (dev == null) return false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = dev.getVibratorManager();
                return vm != null && vm.getVibratorIds().length > 0;
            }
            @SuppressWarnings("deprecation")
            Vibrator vib = dev.getVibrator();
            return vib != null && vib.hasVibrator();
        } catch (Exception ignored) {
            return false;
        }
    }

    private String inferTransport(InputDevice dev) {
        if (dev == null) return "unknown";
        String name = dev.getName() != null ? dev.getName().toLowerCase(Locale.ROOT) : "";
        String desc = dev.getDescriptor() != null ? dev.getDescriptor().toLowerCase(Locale.ROOT) : "";
        if (desc.contains("usb") || name.contains("usb")) {
            return "usb";
        }
        if (
            desc.contains("bluetooth") ||
            desc.contains("bt") ||
            name.contains("wireless controller") ||
            name.contains("bluetooth")
        ) {
            return "bluetooth";
        }
        return "unknown";
    }

    private NativeGamepadState upsertGamepadDevice(InputDevice dev) {
        int id = dev.getId();
        NativeGamepadState existing = nativeGamepads.get(id);
        NativeGamepadState state = existing != null ? existing : new NativeGamepadState();
        state.deviceId = id;
        state.controllerNumber = dev.getControllerNumber();
        state.name = dev.getName() != null ? dev.getName() : "Game Controller";
        state.descriptor = dev.getDescriptor() != null ? dev.getDescriptor() : "";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            state.vendorId = dev.getVendorId();
            state.productId = dev.getProductId();
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            state.isExternal = dev.isExternal();
        } else {
            state.isExternal = true;
        }
        state.transport = inferTransport(dev);
        state.supportsVibration = supportsDeviceVibration(dev);
        nativeGamepads.put(id, state);
        return state;
    }

    private void refreshAllConnectedGamepads(boolean pushToWeb) {
        int[] ids = InputDevice.getDeviceIds();
        Map<Integer, NativeGamepadState> active = new ConcurrentHashMap<>();
        for (int id : ids) {
            InputDevice dev = InputDevice.getDevice(id);
            if (isGamepadDevice(dev)) {
                NativeGamepadState prev = nativeGamepads.get(id);
                NativeGamepadState updated = upsertGamepadDevice(dev);
                if (prev != null) {
                    System.arraycopy(prev.buttons, 0, updated.buttons, 0, updated.buttons.length);
                    System.arraycopy(prev.axes, 0, updated.axes, 0, updated.axes.length);
                }
                active.put(id, updated);
            }
        }
        nativeGamepads.clear();
        nativeGamepads.putAll(active);
        if (pushToWeb) {
            pushControllersSnapshotToWeb(true);
        }
    }

    private void triggerDeviceVibration(int deviceId, int durationMs, double strong, double weak) {
        try {
            InputDevice dev = InputDevice.getDevice(deviceId);
            if (dev == null) return;
            long ms = Math.max(10L, Math.min(800L, durationMs));
            int amp = Math.max(1, Math.min(255, (int) Math.round(Math.max(strong, weak * 0.8) * 255.0)));

            Vibrator vibrator = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = dev.getVibratorManager();
                if (vm != null && vm.getVibratorIds().length > 0) {
                    vibrator = vm.getDefaultVibrator();
                }
            } else {
                @SuppressWarnings("deprecation")
                Vibrator legacyVib = dev.getVibrator();
                vibrator = legacyVib;
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(ms, amp));
            } else {
                @SuppressWarnings("deprecation")
                long legacyMs = ms;
                vibrator.vibrate(legacyMs);
            }
        } catch (Exception ignored) {
        }
    }

    private String buildControllersSnapshotJson() {
        try {
            JSONArray arr = new JSONArray();
            for (NativeGamepadState s : nativeGamepads.values()) {
                JSONObject obj = new JSONObject();
                obj.put("deviceId", s.deviceId);
                obj.put("controllerNumber", s.controllerNumber);
                obj.put("name", s.name);
                obj.put("descriptor", s.descriptor);
                obj.put("vendorId", s.vendorId);
                obj.put("productId", s.productId);
                obj.put("isExternal", s.isExternal);
                obj.put("transport", s.transport);
                obj.put("supportsVibration", s.supportsVibration);

                JSONArray btns = new JSONArray();
                for (float b : s.buttons) {
                    btns.put(Math.round(b * 1000.0) / 1000.0);
                }
                obj.put("buttons", btns);

                JSONArray axs = new JSONArray();
                for (float a : s.axes) {
                    axs.put(Math.round(a * 1000.0) / 1000.0);
                }
                obj.put("axes", axs);
                arr.put(obj);
            }
            return arr.toString();
        } catch (Exception ignored) {
            return "[]";
        }
    }

    private void pushControllersSnapshotToWeb(boolean immediate) {
        if (getBridge() == null) return;
        long now = System.currentTimeMillis();
        if (!immediate && now - lastControllerDispatchMs < 14L) {
            if (!controllerPushScheduled) {
                controllerPushScheduled = true;
                mainHandler.postDelayed(() -> {
                    controllerPushScheduled = false;
                    pushControllersSnapshotToWeb(true);
                }, 16L);
            }
            return;
        }
        lastControllerDispatchMs = now;
        final String payload = buildControllersSnapshotJson();
        runOnUiThread(() -> {
            if (getBridge() != null) {
                getBridge().eval(
                    "window.__onAndroidControllerUpdate && window.__onAndroidControllerUpdate(" +
                    JSONObject.quote(payload) +
                    ");",
                    null
                );
            }
        });
    }

    private int mapKeyCodeToStandardIndex(int keyCode, int sources) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_BUTTON_A:
                return 0;
            case KeyEvent.KEYCODE_BUTTON_B:
                return 1;
            case KeyEvent.KEYCODE_BUTTON_X:
                return 2;
            case KeyEvent.KEYCODE_BUTTON_Y:
                return 3;
            case KeyEvent.KEYCODE_BUTTON_L1:
                return 4;
            case KeyEvent.KEYCODE_BUTTON_R1:
                return 5;
            case KeyEvent.KEYCODE_BUTTON_L2:
                return 6;
            case KeyEvent.KEYCODE_BUTTON_R2:
                return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT:
                return 8;
            case KeyEvent.KEYCODE_BUTTON_START:
                return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL:
                return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR:
                return 11;
            case KeyEvent.KEYCODE_DPAD_UP:
                return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN:
                return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT:
                return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE:
                return 16;
            case KeyEvent.KEYCODE_BACK:
                return (sources & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ? 1 : -1;
            default:
                return -1;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event != null) {
            int sources = event.getSource();
            boolean fromController =
                (sources & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
                (sources & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
            if (fromController && event.getDeviceId() > 0) {
                int idx = mapKeyCodeToStandardIndex(event.getKeyCode(), sources);
                if (idx >= 0) {
                    InputDevice dev = event.getDevice();
                    if (isGamepadDevice(dev)) {
                        NativeGamepadState state = upsertGamepadDevice(dev);
                        boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
                        if (event.getAction() == KeyEvent.ACTION_DOWN || event.getAction() == KeyEvent.ACTION_UP) {
                            float val = down ? 1.0f : 0.0f;
                            state.buttons[idx] = val;
                            if (idx == 6) state.keyL2Down = down;
                            if (idx == 7) state.keyR2Down = down;
                            if (idx == 12) state.dpadKeyUp = down;
                            if (idx == 13) state.dpadKeyDown = down;
                            if (idx == 14) state.dpadKeyLeft = down;
                            if (idx == 15) state.dpadKeyRight = down;
                            pushControllersSnapshotToWeb(false);
                        }
                        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                            return true;
                        }
                    }
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private float readCenteredAxis(MotionEvent event, InputDevice dev, int axis, int historyPos) {
        InputDevice.MotionRange range = dev.getMotionRange(axis, event.getSource());
        if (range == null) return 0f;
        float val = historyPos < 0 ? event.getAxisValue(axis) : event.getHistoricalAxisValue(axis, historyPos);
        if (Math.abs(val) > range.getFlat()) {
            return Math.max(-1f, Math.min(1f, val));
        }
        return 0f;
    }

    private float readTriggerAxis(MotionEvent event, InputDevice dev, int axis) {
        InputDevice.MotionRange range = dev.getMotionRange(axis, event.getSource());
        if (range == null) return 0f;
        float val = event.getAxisValue(axis);
        if (val < 0f && range.getMin() < 0f) {
            val = (val - range.getMin()) / Math.max(0.0001f, range.getMax() - range.getMin());
        }
        return Math.max(0f, Math.min(1f, val));
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        if (
            event != null &&
            (event.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK &&
            event.getAction() == MotionEvent.ACTION_MOVE
        ) {
            InputDevice dev = event.getDevice();
            if (isGamepadDevice(dev)) {
                NativeGamepadState state = upsertGamepadDevice(dev);
                state.axes[0] = readCenteredAxis(event, dev, MotionEvent.AXIS_X, -1);
                state.axes[1] = readCenteredAxis(event, dev, MotionEvent.AXIS_Y, -1);

                float rx = dev.getMotionRange(MotionEvent.AXIS_Z, event.getSource()) != null
                    ? readCenteredAxis(event, dev, MotionEvent.AXIS_Z, -1)
                    : readCenteredAxis(event, dev, MotionEvent.AXIS_RX, -1);
                float ry = dev.getMotionRange(MotionEvent.AXIS_RZ, event.getSource()) != null
                    ? readCenteredAxis(event, dev, MotionEvent.AXIS_RZ, -1)
                    : readCenteredAxis(event, dev, MotionEvent.AXIS_RY, -1);
                state.axes[2] = rx;
                state.axes[3] = ry;

                float lTrig = Math.max(
                    readTriggerAxis(event, dev, MotionEvent.AXIS_LTRIGGER),
                    readTriggerAxis(event, dev, MotionEvent.AXIS_BRAKE)
                );
                float rTrig = Math.max(
                    readTriggerAxis(event, dev, MotionEvent.AXIS_RTRIGGER),
                    readTriggerAxis(event, dev, MotionEvent.AXIS_GAS)
                );
                state.axes[4] = lTrig;
                state.axes[5] = rTrig;
                state.buttons[6] = state.keyL2Down ? 1.0f : lTrig;
                state.buttons[7] = state.keyR2Down ? 1.0f : rTrig;

                float hatX = readCenteredAxis(event, dev, MotionEvent.AXIS_HAT_X, -1);
                float hatY = readCenteredAxis(event, dev, MotionEvent.AXIS_HAT_Y, -1);
                state.buttons[12] = state.dpadKeyUp ? 1.0f : (hatY < -0.5f ? 1.0f : 0.0f);
                state.buttons[13] = state.dpadKeyDown ? 1.0f : (hatY > 0.5f ? 1.0f : 0.0f);
                state.buttons[14] = state.dpadKeyLeft ? 1.0f : (hatX < -0.5f ? 1.0f : 0.0f);
                state.buttons[15] = state.dpadKeyRight ? 1.0f : (hatX > 0.5f ? 1.0f : 0.0f);

                pushControllersSnapshotToWeb(false);
            }
        }
        return super.dispatchGenericMotionEvent(event);
    }
}
