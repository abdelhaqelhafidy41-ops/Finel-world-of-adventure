import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ASAR_PATH = path.join(ROOT_DIR, 'release', 'win-unpacked', 'resources', 'app.asar');
const BUILDER_YML_PATH = path.join(ROOT_DIR, 'electron-builder.yml');

const REQUIRED_ASAR_ENTRIES = [
  '/package.json',
  '/shared/buildVersion.json',
  '/dist/index.html',
  '/dist/version.json',
  '/dist/build-version.json',
  '/electron/main.cjs',
  '/electron/preload.cjs',
  '/electron/lanServer.cjs',
  '/electron/windowsStorage.cjs',
  '/electron/secureKeyStore.cjs',
  '/electron/icon.ico',
  '/electron/icon.png',
];

function collectLocalCjsRequires(filePath, visited = new Set()) {
  const abs = path.resolve(filePath);
  if (visited.has(abs)) return [];
  visited.add(abs);

  const src = fs.readFileSync(abs, 'utf8');
  const results = [];
  const re = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  let match;
  while ((match = re.exec(src)) !== null) {
    const relTarget = match[1];
    const resolved = path.resolve(path.dirname(abs), relTarget);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Broken relative require('${relTarget}') in ${path.relative(ROOT_DIR, abs)}`);
    }
    const repoRel = path.relative(ROOT_DIR, resolved).replace(/\\/g, '/');
    results.push({ from: path.relative(ROOT_DIR, abs).replace(/\\/g, '/'), target: repoRel });
    if (resolved.endsWith('.cjs') || resolved.endsWith('.js')) {
      results.push(...collectLocalCjsRequires(resolved, visited));
    }
  }
  return results;
}

function verifyBuilderYmlAndRequires() {
  const builderYml = fs.readFileSync(BUILDER_YML_PATH, 'utf8');
  const mainPath = path.join(ROOT_DIR, 'electron', 'main.cjs');
  const deps = collectLocalCjsRequires(mainPath);

  for (const dep of deps) {
    const asarEntry = `/${dep.target}`;
    assert.ok(
      REQUIRED_ASAR_ENTRIES.includes(asarEntry) || builderYml.includes(dep.target),
      `Local Electron dependency '${dep.target}' (required by '${dep.from}') must be listed in electron-builder.yml`,
    );
  }
  for (const entry of REQUIRED_ASAR_ENTRIES) {
    if (entry.startsWith('/electron/') || entry === '/shared/buildVersion.json' || entry === '/package.json') {
      const rel = entry.slice(1);
      assert.ok(
        builderYml.includes(rel),
        `electron-builder.yml is missing required runtime entry '${rel}'`,
      );
    }
  }
}

async function verifyPackagedAsarRuntime() {
  assert.ok(fs.existsSync(ASAR_PATH), `Expected packaged app.asar at ${ASAR_PATH}`);

  const entries = new Set(asar.listPackage(ASAR_PATH).map((p) => p.replace(/\\/g, '/')));
  for (const requiredEntry of REQUIRED_ASAR_ENTRIES) {
    assert.ok(
      entries.has(requiredEntry),
      `Packaged app.asar is missing required entry: ${requiredEntry}`,
    );
  }

  // Extract packaged app.asar into an isolated temp directory (completely outside source repo)
  // and execute electron/main.cjs with a strict mock Electron runtime to verify module resolution,
  // CJS compatibility, IPC handlers, storage, and encrypted key store functionality.
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-asar-verify-'));
  const tmpUserData = path.join(tmpRoot, 'userData');
  const tmpDocs = path.join(tmpRoot, 'documents');
  const extractDir = path.join(tmpRoot, 'extracted-app');
  fs.mkdirSync(tmpUserData, { recursive: true });
  fs.mkdirSync(tmpDocs, { recursive: true });

  const Module = require('node:module');
  const origLoad = Module._load;

  try {
    asar.extractAll(ASAR_PATH, extractDir);

    for (const requiredEntry of REQUIRED_ASAR_ENTRIES) {
      const extractedFile = path.join(extractDir, requiredEntry.slice(1));
      assert.ok(fs.existsSync(extractedFile), `Missing extracted ASAR file: ${requiredEntry}`);
    }

    const ipcHandlers = new Map();
    const appEvents = new Map();
    const protocolSchemes = [];
    const loadedUrls = [];
    const createdWindows = [];

    class MockBrowserWindow {
      constructor(opts) {
        this.options = opts;
        this._fullScreen = false;
        this.webContents = {
          on: () => {},
          setWindowOpenHandler: () => {},
          executeJavaScript: async () => {},
        };
        createdWindows.push(this);
      }
      once(evt, cb) {
        if (evt === 'ready-to-show') this._readyCb = cb;
      }
      on() {}
      show() {}
      focus() {}
      isDestroyed() { return false; }
      isMinimized() { return false; }
      restore() {}
      isFullScreen() { return this._fullScreen; }
      setFullScreen(v) { this._fullScreen = Boolean(v); }
      setMenuBarVisibility() {}
      loadURL(url) {
        loadedUrls.push(url);
        return Promise.resolve();
      }
      static getAllWindows() { return createdWindows; }
    }

    const mockElectron = {
      app: {
        isPackaged: true,
        getPath: (name) => (name === 'documents' ? tmpDocs : tmpUserData),
        getVersion: () => '0.0.0-dev',
        setName: () => {},
        commandLine: { appendSwitch: () => {} },
        requestSingleInstanceLock: () => true,
        quit: () => {},
        on: (evt, cb) => appEvents.set(evt, cb),
        whenReady: () => Promise.resolve(),
      },
      BrowserWindow: MockBrowserWindow,
      Menu: { setApplicationMenu: () => {} },
      ipcMain: {
        handle: (channel, handler) => ipcHandlers.set(channel, handler),
      },
      net: {
        fetch: async () => ({ ok: true, status: 200 }),
      },
      protocol: {
        registerSchemesAsPrivileged: (schemes) => protocolSchemes.push(...schemes),
        handle: () => {},
      },
      safeStorage: {
        isEncryptionAvailable: () => true,
        encryptString: (plain) => Buffer.from(`DPAPI:${Buffer.from(plain, 'utf8').toString('base64')}`, 'utf8'),
        decryptString: (buf) => {
          const raw = buf.toString('utf8');
          assert.ok(raw.startsWith('DPAPI:'), 'Expected encrypted buffer format');
          return Buffer.from(raw.slice('DPAPI:'.length), 'base64').toString('utf8');
        },
      },
      session: {
        defaultSession: {
          setPermissionRequestHandler: () => {},
          setPermissionCheckHandler: () => {},
        },
      },
      shell: { openExternal: async () => {} },
    };

    const packagedMainPath = path.join(extractDir, 'electron', 'main.cjs');
    delete require.cache[packagedMainPath];
    Module._load = function patchedLoad(request, parent, isMain) {
      if (request === 'electron') {
        return mockElectron;
      }
      return origLoad.call(this, request, parent, isMain);
    };

    // Execute packaged main.cjs from the extracted ASAR layout
    require(packagedMainPath);

    // Wait one microtask tick for app.whenReady().then(...) to fire
    await new Promise((r) => setTimeout(r, 20));

    assert.ok(createdWindows.length === 1, 'Packaged main.cjs must create BrowserWindow');
    assert.equal(
      loadedUrls[0],
      'app://worldofadventure/index.html',
      'Packaged production app must load dist via app://worldofadventure/index.html',
    );
    assert.ok(
      createdWindows[0].options.webPreferences.preload.endsWith(
        path.join('electron', 'preload.cjs'),
      ),
      'BrowserWindow preload must point to packaged preload.cjs',
    );

    // Verify critical IPC channels exist
    for (const channel of [
      'desktop:get-version',
      'desktop:get-build-version-info',
      'worldStorage:listWorlds',
      'worldStorage:writeBundle',
      'worldStorage:readBundle',
      'aiCredentials:status',
      'aiCredentials:save',
      'aiCredentials:delete',
      'aiCredentials:clearAll',
      'aiProvider:httpRequest',
      'lan:get-status',
    ]) {
      assert.ok(ipcHandlers.has(channel), `Missing IPC handler: ${channel}`);
    }

    // Verify encrypted AI credential round-trip (must NOT store plaintext)
    const testSecret = 'AIzaSyTestSecretKey_1234567890';
    const saveRes = ipcHandlers.get('aiCredentials:save')(null, 'gemini', testSecret);
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.status.providers.gemini.configured, true);

    const credFile = path.join(tmpUserData, 'ai-credentials.dat');
    assert.ok(fs.existsSync(credFile), 'ai-credentials.dat must be created in userData');
    const rawCredFile = fs.readFileSync(credFile, 'utf8');
    assert.equal(
      rawCredFile.includes(testSecret),
      false,
      'Secure key store must NEVER persist API keys in plaintext',
    );

    const clearRes = ipcHandlers.get('aiCredentials:clearAll')(null);
    assert.equal(clearRes.ok, true);

    // Verify desktop world save/load still works from packaged main.cjs
    const writeRes = await ipcHandlers.get('worldStorage:writeBundle')(null, 'test-world-1', {
      worldData: { meta: { worldName: 'Test World', worldType: 'creative' } },
      settings: { worldType: 'creative', difficulty: 'normal' },
      playerData: { level: 1, health: 100 },
      worldState: { worldHours: 8, weather: 'clear' },
    });
    assert.equal(writeRes.ok, true);
    const readRes = await ipcHandlers.get('worldStorage:readBundle')(null, 'test-world-1');
    assert.equal(readRes.ok, true);
    assert.equal(readRes.bundle.worldData.meta.worldName, 'Test World');

    // Verify encryption-unavailable strictly blocks plaintext storage
    const packagedKeyStorePath = path.join(extractDir, 'electron', 'secureKeyStore.cjs');
    const { createSecureAiKeyStore } = require(packagedKeyStorePath);
    const unavailStore = createSecureAiKeyStore({
      getUserDataPath: () => tmpUserData,
      safeStorage: { isEncryptionAvailable: () => false },
    });
    const blockedSave = unavailStore.saveKey('gemini', testSecret);
    assert.equal(blockedSave.ok, false);
    assert.equal(blockedSave.error, 'ENCRYPTION_UNAVAILABLE');
  } finally {
    Module._load = origLoad;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

async function verifyDevModeMain() {
  const devMjsPath = path.join(ROOT_DIR, 'electron', 'dev.mjs');
  assert.ok(fs.existsSync(devMjsPath), 'Missing electron/dev.mjs');

  const Module = require('node:module');
  const origLoad = Module._load;
  const origStartUrl = process.env.ELECTRON_START_URL;
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-dev-verify-'));
  const tmpUserData = path.join(tmpRoot, 'userData');
  const tmpDocs = path.join(tmpRoot, 'documents');
  fs.mkdirSync(tmpUserData, { recursive: true });
  fs.mkdirSync(tmpDocs, { recursive: true });

  const loadedUrls = [];
  const ipcHandlers = new Map();

  class MockDevBrowserWindow {
    constructor(opts) {
      this.options = opts;
      this.webContents = {
        on: () => {},
        setWindowOpenHandler: () => {},
        executeJavaScript: async () => {},
      };
    }
    once() {}
    on() {}
    show() {}
    focus() {}
    isDestroyed() { return false; }
    isMinimized() { return false; }
    restore() {}
    isFullScreen() { return false; }
    setFullScreen() {}
    setMenuBarVisibility() {}
    loadURL(url) {
      loadedUrls.push(url);
      return Promise.resolve();
    }
    static getAllWindows() { return []; }
  }

  const devMainPath = path.join(ROOT_DIR, 'electron', 'main.cjs');
  try {
    process.env.ELECTRON_START_URL = 'http://127.0.0.1:5173';
    delete require.cache[devMainPath];
    for (const sub of ['lanServer.cjs', 'windowsStorage.cjs', 'secureKeyStore.cjs']) {
      delete require.cache[path.join(ROOT_DIR, 'electron', sub)];
    }
    Module._load = function patchedLoad(request, parent, isMain) {
      if (request === 'electron') {
        return {
          app: {
            isPackaged: false,
            getPath: (name) => (name === 'documents' ? tmpDocs : tmpUserData),
            getVersion: () => '0.0.0-dev',
            setName: () => {},
            commandLine: { appendSwitch: () => {} },
            requestSingleInstanceLock: () => true,
            quit: () => {},
            on: () => {},
            whenReady: () => Promise.resolve(),
          },
          BrowserWindow: MockDevBrowserWindow,
          Menu: { setApplicationMenu: () => {} },
          ipcMain: { handle: (ch, fn) => ipcHandlers.set(ch, fn) },
          net: { fetch: async () => ({ ok: true, status: 200 }) },
          protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
          safeStorage: {
            isEncryptionAvailable: () => true,
            encryptString: (p) => Buffer.from(p, 'utf8'),
            decryptString: (b) => b.toString('utf8'),
          },
          session: {
            defaultSession: {
              setPermissionRequestHandler: () => {},
              setPermissionCheckHandler: () => {},
            },
          },
          shell: { openExternal: async () => {} },
        };
      }
      return origLoad.call(this, request, parent, isMain);
    };

    require(devMainPath);
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(loadedUrls[0], 'http://127.0.0.1:5173', 'Dev mode must load Vite dev server URL');
    assert.ok(ipcHandlers.has('aiCredentials:status'), 'Dev mode must register secure key store IPC');
  } finally {
    Module._load = origLoad;
    if (origStartUrl === undefined) {
      delete process.env.ELECTRON_START_URL;
    } else {
      process.env.ELECTRON_START_URL = origStartUrl;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

await verifyBuilderYmlAndRequires();
await verifyDevModeMain();
await verifyPackagedAsarRuntime();
console.log('ELECTRON PACKAGING & ASAR RUNTIME VERIFICATION PASSED');
