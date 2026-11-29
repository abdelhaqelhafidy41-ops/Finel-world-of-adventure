import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';

function createDummyCanvasContext(): Record<string, unknown> {
  const noop = () => {};
  const imageData = { data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 };
  const gradient = { addColorStop: noop };
  return new Proxy(
    {
      fillStyle: '#000',
      strokeStyle: '#000',
      font: '12px sans-serif',
      textAlign: 'left',
      textBaseline: 'top',
      lineWidth: 1,
      globalAlpha: 1,
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      createPattern: () => ({}),
      createImageData: () => imageData,
      getImageData: () => imageData,
      measureText: () => ({ width: 40 }),
    },
    {
      get(target, prop) {
        if (prop in target) return (target as Record<string | symbol, unknown>)[prop];
        return noop;
      },
    },
  );
}

if (typeof (globalThis as Record<string, unknown>).document === 'undefined') {
  (globalThis as Record<string, unknown>).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 64,
          height: 64,
          style: {},
          getContext: () => createDummyCanvasContext(),
          toDataURL: () => 'data:image/png;base64,',
        };
      }
      return { style: {}, appendChild: () => {}, setAttribute: () => {} };
    },
  };
}
if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  const memStorage = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    localStorage: {
      getItem: (k: string) => memStorage.get(k) ?? null,
      setItem: (k: string, v: string) => memStorage.set(k, v),
      removeItem: (k: string) => memStorage.delete(k),
    },
  };
}

import {
  CURRENT_GAME_VERSION,
  MINIMUM_SUPPORTED_GAME_VERSION,
  UNTAGGED_DEV_GAME_VERSION,
  getBuildVersionInfo,
  getCurrentGameVersion,
  isDevelopmentBuildVersion,
  normalizeReleaseTag,
} from './shared/gameVersion';
import {
  areJsonValuesDeepEqual,
  createCanonicalVersionMetadata,
  findJsonDifferences,
  resolveBuildVersion,
  verifyDistVersionArtifacts,
  writeDistVersionFiles,
} from './scripts/generate-build-version.mjs';
import {
  MOD_API_VERSION,
  SUPPORTED_MOD_SCHEMA_VERSIONS,
  compareSemver,
  isModCompatible,
  parseSemver,
  satisfiesSemverRange,
} from './shared/modCompatibility';
import { verifyMultiplayerModCompatibility } from './shared/multiplayerProtocol';
import type { ModAssetIndexEntry, ModStateConfig } from './src/game/mods/modTypes';
import { validateDiscoveredMods } from './src/game/mods/ModValidator';
import {
  extractWoamodEntryBytes,
  parseWoamodZipDirectory,
  validateWoamodArchiveBytes,
} from './src/game/mods/WoamodPackageValidator';
import { ModContentRegistry } from './src/game/mods/ModContentRegistry';
import { DefaultModContentStore } from './src/game/mods/handlers/defaultModHandlers';
import { ModManager } from './src/game/mods/ModManager';
import { ModWorldSpawner } from './src/game/mods/ModWorldSpawner';
import { toChunkKey, worldToChunkCoords } from './src/game/world/ChunkManager';
import { groundHeightAt } from './src/game/math/noise';
import { createProceduralTextures } from './src/game/world/textures';
import { BuildingManager } from './src/game/building/BuildingManager';
import { CombatManager } from './src/game/combat/CombatManager';
import { InventoryManager } from './src/game/inventory/InventoryManager';
import { ItemManager } from './src/game/inventory/ItemManager';
import { NPCManager } from './src/game/npc/NPCManager';
import { WildlifeManager } from './src/game/wildlife/WildlifeManager';
import type { RawDiscoveredModEntry, RawModAssetFile, RawModContentFile } from './src/utils/platformExit';

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(files: Record<string, string | Uint8Array>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const [rawPath, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(rawPath.replace(/\\/g, '/'));
    const dataBytes = typeof content === 'string' ? encoder.encode(content) : content;
    const sum = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const ldv = new DataView(local.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(6, 0, true);
    ldv.setUint16(8, 0, true);
    ldv.setUint16(10, 0, true);
    ldv.setUint16(12, 0, true);
    ldv.setUint32(14, sum, true);
    ldv.setUint32(18, dataBytes.length, true);
    ldv.setUint32(22, dataBytes.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(central.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0, true);
    cdv.setUint32(16, sum, true);
    cdv.setUint32(20, dataBytes.length, true);
    cdv.setUint32(24, dataBytes.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, Object.keys(files).length, true);
  edv.setUint16(10, Object.keys(files).length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const total = offset + centralSize + eocd.length;
  const archive = new Uint8Array(total);
  let cursor = 0;
  for (const p of localParts) {
    archive.set(p, cursor);
    cursor += p.length;
  }
  for (const c of centralParts) {
    archive.set(c, cursor);
    cursor += c.length;
  }
  archive.set(eocd, cursor);
  return archive;
}

const DATA_CONTENT_FOLDERS = new Set([
  'data',
  'items',
  'weapons',
  'armor',
  'tools',
  'consumables',
  'resources',
  'recipes',
  'characters',
  'animals',
  'creatures',
  'monsters',
  'npcs',
  'buildings',
  'structures',
  'decorations',
  'blocks',
  'biomes',
  'quests',
  'dialogues',
  'dialogue',
  'loot_tables',
  'world_rules',
  'shaders',
  'materials',
  'localization',
  'configuration',
  'spawns',
  'spawn_locations',
  'world_spawns',
  'spawn_points',
  'locations',
  'placements',
  'events',
]);

async function rawEntryFromWoamodBytes(
  fileName: string,
  bytes: Uint8Array,
): Promise<RawDiscoveredModEntry> {
  const { entries } = parseWoamodZipDirectory(bytes);
  let manifestRaw: string | null = null;
  const presentFolders = new Set<string>();
  const contentFiles: RawModContentFile[] = [];
  const assetFiles: RawModAssetFile[] = [];
  const executableFiles: string[] = [];

  for (const entry of entries) {
    if (entry.isDir) continue;
    const rel = entry.name.replace(/\\/g, '/');
    const parts = rel.split('/');
    const top = parts[0].toLowerCase();
    const sec = parts[1]?.toLowerCase() ?? null;
    if (parts.length > 1) presentFolders.add(top);
    if (sec && parts.length > 2 && (top === 'assets' || top === 'data')) {
      presentFolders.add(sec);
    }

    if (rel.toLowerCase() === 'mod.json') {
      const b = await extractWoamodEntryBytes(bytes, entry, 2 * 1024 * 1024);
      manifestRaw = new TextDecoder('utf-8').decode(b);
      continue;
    }

    const dot = rel.lastIndexOf('.');
    const ext = dot >= 0 ? rel.slice(dot).toLowerCase() : '';
    if (ext === '.js' || ext === '.exe' || ext === '.bat' || ext === '.sh' || ext === '.wasm') {
      executableFiles.push(rel);
      continue;
    }

    const cat = DATA_CONTENT_FOLDERS.has(top)
      ? top
      : sec && DATA_CONTENT_FOLDERS.has(sec) && parts.length > 2
        ? sec
        : top;

    if (ext === '.json' && DATA_CONTENT_FOLDERS.has(cat)) {
      const b = await extractWoamodEntryBytes(bytes, entry, 2 * 1024 * 1024);
      contentFiles.push({
        category: cat,
        relativePath: rel,
        rawText: new TextDecoder('utf-8').decode(b),
      });
    } else {
      let rawText: string | undefined;
      if (ext === '.woa3d') {
        const b = await extractWoamodEntryBytes(bytes, entry, 2 * 1024 * 1024);
        rawText = new TextDecoder('utf-8').decode(b);
      }
      assetFiles.push({
        category: sec && parts.length > 2 ? sec : top,
        relativePath: rel,
        sizeBytes: entry.uncompressedSize,
        ...(rawText ? { rawText } : {}),
      });
    }
  }

  return {
    sourceId: fileName,
    sourceType: 'archive',
    installKind: 'woamod',
    packageFileName: fileName,
    sourcePath: `test/${fileName}`,
    modifiedAtMs: Date.now(),
    manifestRaw,
    manifestError: manifestRaw ? null : 'MISSING_MOD_JSON',
    presentFolders: [...presentFolders],
    contentFiles,
    assetFiles,
    executableFiles,
    archiveCorrupt: false,
  };
}

function defaultStateConfig(): ModStateConfig {
  return { version: 1, enabledByModId: {}, priorityByModId: {} };
}

async function run(): Promise<void> {
  // 1. Authoritative game version, build metadata & floor
  const buildMeta = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'shared/buildVersion.json'), 'utf-8'),
  ) as { gameVersion: string; minimumSupportedGameVersion: string; buildChannel: string; isReleaseBuild: boolean };
  assert.equal(CURRENT_GAME_VERSION, getCurrentGameVersion(), 'CURRENT_GAME_VERSION must equal getCurrentGameVersion()');
  if (!process.env.GAME_VERSION) {
    assert.equal(CURRENT_GAME_VERSION, buildMeta.gameVersion, 'CURRENT_GAME_VERSION must match shared/buildVersion.json');
  }
  assert.equal(MINIMUM_SUPPORTED_GAME_VERSION, '1.1.24');
  assert.equal(buildMeta.minimumSupportedGameVersion, '1.1.24');
  assert.deepEqual([...SUPPORTED_MOD_SCHEMA_VERSIONS], [1, 2]);
  assert.equal(getBuildVersionInfo().minimumSupportedGameVersion, '1.1.24');

  // 1b. Release tag normalization across 1.1.x, 1.2.0, 2.0.0, and invalid tags
  assert.equal(normalizeReleaseTag('v1.1.24'), '1.1.24');
  assert.equal(normalizeReleaseTag('v1.1.25'), '1.1.25');
  assert.equal(normalizeReleaseTag('v1.1.26'), '1.1.26');
  assert.equal(normalizeReleaseTag('v1.1.27'), '1.1.27');
  assert.equal(normalizeReleaseTag('v1.1.28'), '1.1.28');
  assert.equal(normalizeReleaseTag('v1.2.0'), '1.2.0');
  assert.equal(normalizeReleaseTag('v2.0.0'), '2.0.0');
  assert.equal(normalizeReleaseTag('1.1.27'), '1.1.27');
  assert.equal(normalizeReleaseTag('not-a-version'), null);
  assert.equal(normalizeReleaseTag('v1.2'), null);
  assert.equal(normalizeReleaseTag(''), null);

  // 1c. Git tag extraction & fail-safe release enforcement using temporary git repos
  const tmpGitRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-ver-test-'));
  const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 'WOA Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'WOA Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const runGitInTmp = (args: string[]) =>
    execFileSync('git', args, { cwd: tmpGitRoot, env: gitEnv, stdio: 'pipe' }).toString('utf8').trim();

  try {
    runGitInTmp(['init']);
    fs.writeFileSync(path.join(tmpGitRoot, 'README.md'), 'init\n');
    runGitInTmp(['add', '.']);
    runGitInTmp(['commit', '-m', 'initial commit']);

    // Untagged repo -> dev build version 0.0.0-dev (never fake release or hardcoded 1.1.26)
    const untaggedDev = resolveBuildVersion({ rootDir: tmpGitRoot, env: {} });
    assert.equal(untaggedDev.gameVersion, UNTAGGED_DEV_GAME_VERSION);
    assert.equal(untaggedDev.buildChannel, 'development');
    assert.equal(untaggedDev.isReleaseBuild, false);
    assert.equal(untaggedDev.minimumSupportedGameVersion, '1.1.24');

    // Fail-safe: official release without any valid tag MUST throw
    assert.throws(
      () => resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} }),
      /Official release build requires a valid Git tag/i,
    );
    assert.throws(
      () =>
        resolveBuildVersion({
          rootDir: tmpGitRoot,
          env: { RELEASE_BUILD: 'true', GAME_VERSION: '0.0.0-dev' },
        }),
      /cannot use development version/i,
    );

    // Tagged HEAD v1.1.27 -> 1.1.27 release build
    runGitInTmp(['tag', 'v1.1.27']);
    const tag1127 = resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} });
    assert.equal(tag1127.gameVersion, '1.1.27');
    assert.equal(tag1127.buildChannel, 'release');
    assert.equal(tag1127.isReleaseBuild, true);
    assert.equal(tag1127.gitTag, 'v1.1.27');
    assert.equal(tag1127.minimumSupportedGameVersion, '1.1.24');

    // Commit on top of v1.1.27 without new tag -> 1.1.27-dev in dev, FAILS in release mode
    fs.writeFileSync(path.join(tmpGitRoot, 'CHANGELOG.md'), 'work in progress\n');
    runGitInTmp(['add', '.']);
    runGitInTmp(['commit', '-m', 'wip commit']);
    const afterTagDev = resolveBuildVersion({ rootDir: tmpGitRoot, env: {} });
    assert.equal(afterTagDev.gameVersion, '1.1.27-dev');
    assert.equal(afterTagDev.buildChannel, 'development');
    assert.equal(afterTagDev.isReleaseBuild, false);
    assert.equal(isDevelopmentBuildVersion(afterTagDev.gameVersion), true);

    assert.throws(
      () => resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} }),
      /Official release build requires a valid Git tag/i,
    );

    // Next release tag v1.2.0 & v2.0.0
    runGitInTmp(['tag', 'v1.2.0']);
    const tag120 = resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} });
    assert.equal(tag120.gameVersion, '1.2.0');
    assert.equal(tag120.isReleaseBuild, true);
    assert.equal(tag120.minimumSupportedGameVersion, '1.1.24');

    // GitHub Actions tag env extraction + conflict check
    const ghTag1128 = resolveBuildVersion({
      rootDir: tmpGitRoot,
      disableGitLookup: true,
      env: { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.1.28' },
    });
    assert.equal(ghTag1128.gameVersion, '1.1.28');
    assert.equal(ghTag1128.isReleaseBuild, true);
    assert.equal(ghTag1128.source, 'github-tag');

    assert.throws(
      () =>
        resolveBuildVersion({
          rootDir: tmpGitRoot,
          disableGitLookup: true,
          env: { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.1.28', GAME_VERSION: '1.1.27' },
        }),
      /Version mismatch/i,
    );
  } finally {
    fs.rmSync(tmpGitRoot, { recursive: true, force: true });
  }

  // 1d. Regression test for dist/version.json canonical generation, deep equality, and mutation detection
  const tmpDistRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-dist-ver-'));
  try {
    // Reproduce v1.1.28 GitHub release tag end-to-end
    const releaseEnv1128 = { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.1.28' };
    const resolved1128 = resolveBuildVersion({
      rootDir: tmpDistRoot,
      release: true,
      disableGitLookup: true,
      env: releaseEnv1128,
    });
    const canonical1128 = createCanonicalVersionMetadata(resolved1128);
    assert.equal(canonical1128.gameVersion, '1.1.28');
    assert.equal(canonical1128.latestVersion, '1.1.28');
    assert.equal(canonical1128.minimumSupportedGameVersion, '1.1.24');
    assert.equal(canonical1128.modApiVersion, 1);
    assert.deepEqual(canonical1128.supportedSchemaVersions, [1, 2]);
    assert.equal(canonical1128.buildChannel, 'release');
    assert.equal(canonical1128.isReleaseBuild, true);
    assert.equal(canonical1128.gitTag, 'v1.1.28');

    const tmpDistDir = path.join(tmpDistRoot, 'dist');
    const { versionJsonPath } = writeDistVersionFiles(resolved1128, tmpDistDir);
    const parsedBack = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
    assert.equal(areJsonValuesDeepEqual(parsedBack, canonical1128), true);
    assert.deepEqual(findJsonDifferences(parsedBack, canonical1128), []);

    const verified1128 = verifyDistVersionArtifacts({
      rootDir: tmpDistRoot,
      distDir: tmpDistDir,
      release: true,
      disableGitLookup: true,
      env: releaseEnv1128,
    });
    assert.equal(verified1128.actualVersionMeta.gameVersion, '1.1.28');
    assert.equal(verified1128.actualVersionMeta.latestVersion, '1.1.28');

    // Reorder keys & change formatting -> deep JSON verification must still pass
    const reorderedVersionJson = JSON.stringify({
      releaseNotes: { en: canonical1128.releaseNotes.en, ar: canonical1128.releaseNotes.ar },
      platformUrls: {
        windows: canonical1128.platformUrls.windows,
        android: canonical1128.platformUrls.android,
        web: canonical1128.platformUrls.web,
      },
      updateUrl: canonical1128.updateUrl,
      gitTag: canonical1128.gitTag,
      isReleaseBuild: canonical1128.isReleaseBuild,
      buildChannel: canonical1128.buildChannel,
      supportedSchemaVersions: [...canonical1128.supportedSchemaVersions],
      modApiVersion: canonical1128.modApiVersion,
      minimumSupportedGameVersion: canonical1128.minimumSupportedGameVersion,
      gameVersion: canonical1128.gameVersion,
      latestVersion: canonical1128.latestVersion,
    });
    fs.writeFileSync(versionJsonPath, reorderedVersionJson, 'utf8');
    verifyDistVersionArtifacts({
      rootDir: tmpDistRoot,
      distDir: tmpDistDir,
      release: true,
      disableGitLookup: true,
      env: releaseEnv1128,
    });

    // Deliberate field mutations MUST fail verification (proving validation is active)
    const mutations: Array<[string, (obj: Record<string, unknown>) => void]> = [
      ['gameVersion', (o) => { o.gameVersion = '1.1.27'; }],
      ['latestVersion', (o) => { o.latestVersion = '1.1.27'; }],
      ['minimumSupportedGameVersion', (o) => { o.minimumSupportedGameVersion = '1.1.25'; }],
      ['modApiVersion', (o) => { o.modApiVersion = 99; }],
      ['supportedSchemaVersions', (o) => { o.supportedSchemaVersions = [1]; }],
      ['buildChannel', (o) => { o.buildChannel = 'development'; }],
      ['isReleaseBuild', (o) => { o.isReleaseBuild = false; }],
      ['gitTag', (o) => { o.gitTag = 'v1.1.27'; }],
      ['updateUrl', (o) => { o.updateUrl = 'https://invalid.example.com/'; }],
      ['platformUrls.windows', (o) => {
        (o.platformUrls as Record<string, string>).windows = 'https://invalid.example.com/win';
      }],
      ['releaseNotes.en', (o) => {
        (o.releaseNotes as Record<string, string>).en = 'Tampered notes';
      }],
    ];
    for (const [label, mutate] of mutations) {
      const broken = JSON.parse(JSON.stringify(canonical1128)) as Record<string, unknown>;
      mutate(broken);
      fs.writeFileSync(versionJsonPath, JSON.stringify(broken, null, 2), 'utf8');
      assert.throws(
        () =>
          verifyDistVersionArtifacts({
            rootDir: tmpDistRoot,
            distDir: tmpDistDir,
            release: true,
            disableGitLookup: true,
            env: releaseEnv1128,
          }),
        /dist\/version\.json mismatch/i,
        `Mutation of "${label}" must fail dist/version.json verification`,
      );
    }

    // WOA_GAME_VERSION local dev default vs GitHub release precedence
    const localWoaDev = resolveBuildVersion({
      rootDir: tmpDistRoot,
      disableGitLookup: true,
      env: { WOA_GAME_VERSION: '1.1.28' },
    });
    assert.equal(localWoaDev.gameVersion, '1.1.28');
    assert.equal(localWoaDev.buildChannel, 'development');
    assert.equal(localWoaDev.isReleaseBuild, false);
    assert.equal(localWoaDev.source, 'env:WOA_GAME_VERSION');

    const releaseOverridesLocalWoa = resolveBuildVersion({
      rootDir: tmpDistRoot,
      release: true,
      disableGitLookup: true,
      env: {
        WOA_GAME_VERSION: '1.1.28',
        GITHUB_REF_TYPE: 'tag',
        GITHUB_REF_NAME: 'v1.1.29',
      },
    });
    assert.equal(releaseOverridesLocalWoa.gameVersion, '1.1.29');
    assert.equal(releaseOverridesLocalWoa.isReleaseBuild, true);
    assert.equal(releaseOverridesLocalWoa.gitTag, 'v1.1.29');

    // Future release simulations (v1.1.29, v1.1.30, v1.2.0, 2.0.0) without code changes
    for (const [tag, expectedVer] of [
      ['v1.1.28', '1.1.28'],
      ['v1.1.29', '1.1.29'],
      ['v1.1.30', '1.1.30'],
      ['v1.2.0', '1.2.0'],
      ['2.0.0', '2.0.0'],
    ] as const) {
      const simEnv = { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: tag };
      const simResolved = resolveBuildVersion({
        rootDir: tmpDistRoot,
        release: true,
        disableGitLookup: true,
        env: simEnv,
      });
      const simDist = path.join(tmpDistRoot, `dist-${expectedVer}`);
      writeDistVersionFiles(simResolved, simDist);
      const simVerified = verifyDistVersionArtifacts({
        rootDir: tmpDistRoot,
        distDir: simDist,
        release: true,
        disableGitLookup: true,
        env: simEnv,
      });
      assert.equal(simVerified.actualVersionMeta.gameVersion, expectedVer);
      assert.equal(simVerified.actualVersionMeta.latestVersion, expectedVer);
      assert.equal(simVerified.actualVersionMeta.gitTag, tag);
      assert.equal(simVerified.actualVersionMeta.minimumSupportedGameVersion, '1.1.24');
      assert.equal(simVerified.actualVersionMeta.isReleaseBuild, true);
      assert.equal(simVerified.actualVersionMeta.buildChannel, 'release');
    }

    // 1.1.28 accepts 1.1.24..1.1.28 and rejects 1.1.29; 1.1.29 accepts 1.1.29
    for (const oldVer of ['1.1.24', '1.1.25', '1.1.26', '1.1.27', '1.1.28']) {
      assert.equal(isModCompatible({ supportedGameVersion: oldVer }, '1.1.28').compatible, true);
    }
    assert.equal(isModCompatible({ supportedGameVersion: '1.1.29' }, '1.1.28').compatible, false);
    assert.equal(isModCompatible({ supportedGameVersion: '1.1.29' }, '1.1.29').compatible, true);
  } finally {
    fs.rmSync(tmpDistRoot, { recursive: true, force: true });
  }

  // 2. Numeric SemVer comparison & dynamic scaling across 1.1.26 -> 1.1.27 -> 1.1.28 -> 1.2.0 -> 2.0.0
  assert.equal(compareSemver('1.1.9', '1.1.10') < 0, true, '1.1.9 must be numerically < 1.1.10');
  assert.equal(compareSemver('1.1.26', '1.1.27') < 0, true, '1.1.26 must be numerically < 1.1.27');
  assert.equal(compareSemver('1.1.28', '1.2.0') < 0, true, '1.1.28 must be numerically < 1.2.0');
  assert.equal(compareSemver('1.2.0', '1.1.99') > 0, true, '1.2.0 must be numerically > 1.1.99');
  assert.equal(compareSemver('1.99.0', '2.0.0') < 0, true, '1.99.0 must be numerically < 2.0.0');
  assert.equal(compareSemver('1.1.25', '1.1.26') < 0, true);
  assert.equal(satisfiesSemverRange('1.1.25', '1.1.24'), false, 'Pure semver exact match remains strict');
  assert.equal(satisfiesSemverRange('1.1.26', '>=1.1.24'), true);

  // Verify dynamic compatibility matrix across future releases without code edits
  for (const [gameVer, acceptedOlder, rejectedFuture] of [
    ['1.1.26', ['1.1.24', '1.1.25'], ['1.1.27', '1.1.28', '1.2.0', '2.0.0']],
    ['1.1.27', ['1.1.24', '1.1.25', '1.1.26'], ['1.1.28', '1.2.0', '2.0.0']],
    ['1.1.28', ['1.1.24', '1.1.25', '1.1.26', '1.1.27'], ['1.2.0', '2.0.0']],
    ['1.2.0', ['1.1.24', '1.1.25', '1.1.26', '1.1.27', '1.1.28'], ['1.2.1', '2.0.0']],
    ['2.0.0', ['1.1.24', '1.1.26', '1.1.28', '1.2.0'], ['2.0.1', '3.0.0']],
  ] as const) {
    assert.equal(isModCompatible({ supportedGameVersion: '1.1.23' }, gameVer).compatible, false);
    for (const compatOlder of acceptedOlder) {
      const res = isModCompatible({ supportedGameVersion: compatOlder }, gameVer);
      assert.equal(res.compatible, true, `Mod targeting ${compatOlder} must load on ${gameVer}`);
      assert.equal(res.compatibilityLevel, 'older_compatible');
      assert.equal(res.minSupportedGameVersion, '1.1.24');
    }
    const exactRes = isModCompatible({ supportedGameVersion: gameVer }, gameVer);
    assert.equal(exactRes.compatible, true);
    assert.equal(exactRes.compatibilityLevel, 'exact');
    for (const tooNew of rejectedFuture) {
      const rej = isModCompatible({ supportedGameVersion: tooNew }, gameVer);
      assert.equal(rej.compatible, false, `Mod targeting ${tooNew} must be rejected on ${gameVer}`);
      assert.equal(rej.reasonCode, 'FUTURE_GAME_VERSION_REQUIRED');
    }
  }

  // Verify development builds honor floor & ancestor-dev bounds cleanly
  assert.equal(isModCompatible({ supportedGameVersion: '1.1.23' }, '0.0.0-dev').compatible, false);
  assert.equal(isModCompatible({ supportedGameVersion: '1.1.24' }, '0.0.0-dev').compatible, true);
  assert.equal(isModCompatible({ supportedGameVersion: '1.1.27' }, '0.0.0-dev').compatible, true);
  assert.equal(isModCompatible({ supportedGameVersion: '1.1.27' }, '1.1.27-dev').compatible, true);
  assert.equal(isModCompatible({ supportedGameVersion: '1.1.28' }, '1.1.27-dev').compatible, false);

  // 3. Full compatibility matrix against 1.1.26
  const ver1123 = isModCompatible({ supportedGameVersion: '1.1.23' }, '1.1.26');
  assert.equal(ver1123.compatible, false);
  assert.equal(ver1123.compatibilityLevel, 'incompatible');
  assert.equal(ver1123.reasonCode, 'BELOW_MIN_SUPPORTED_GAME_VERSION');

  for (const olderVer of ['1.1.24', '1.1.25']) {
    const res = isModCompatible({ supportedGameVersion: olderVer }, '1.1.26');
    assert.equal(res.compatible, true, `Mod targeting ${olderVer} must load on 1.1.26`);
    assert.equal(res.compatibilityLevel, 'older_compatible');
    assert.equal(
      res.playerMessage,
      'Compatible mod. This mod was created for an older compatible game version.',
    );
  }

  const verExact = isModCompatible({ supportedGameVersion: '1.1.26' }, '1.1.26');
  assert.equal(verExact.compatible, true);
  assert.equal(verExact.compatibilityLevel, 'exact');

  for (const futureVer of ['1.1.27', '1.1.28', '1.2.0']) {
    const res = isModCompatible({ supportedGameVersion: futureVer }, '1.1.26');
    assert.equal(res.compatible, false, `Mod targeting ${futureVer} must be rejected on 1.1.26`);
    assert.equal(res.compatibilityLevel, 'incompatible');
    assert.equal(res.reasonCode, 'FUTURE_GAME_VERSION_REQUIRED');
    assert.equal(
      res.playerMessage,
      `Mod requires World of Adventure ${futureVer} or newer.\nCurrent game version: 1.1.26.\nPlease update the game or install a compatible version of the mod.`,
    );
    assert.equal(
      res.diagnosticMessage,
      `Mod requires World of Adventure ${futureVer} or newer, but this game is 1.1.26.`,
    );
  }

  // 4. Explicit minGameVersion / minimumGameVersion / targetGameVersion / maxGameVersion / maximumGameVersion & contradictions
  const maxTooLow = isModCompatible(
    { supportedGameVersion: '1.1.25', maxGameVersion: '1.1.25' },
    '1.1.26',
  );
  assert.equal(maxTooLow.compatible, false);
  assert.equal(maxTooLow.reasonCode, 'ABOVE_MAX_GAME_VERSION');

  const explicitWindowOk = isModCompatible(
    { supportedGameVersion: '1.1.25', minGameVersion: '1.1.24', maxGameVersion: '1.1.27' },
    '1.1.26',
  );
  assert.equal(explicitWindowOk.compatible, true);
  assert.equal(explicitWindowOk.compatibilityLevel, 'older_compatible');

  const aliasWindowOk = isModCompatible(
    { minimumGameVersion: '1.1.24', targetGameVersion: '1.1.25', maximumGameVersion: '1.1.26' },
    '1.1.26',
  );
  assert.equal(aliasWindowOk.compatible, true);
  assert.equal(aliasWindowOk.compatibilityLevel, 'older_compatible');

  const aliasRangeOnlyOk = isModCompatible(
    { minimumGameVersion: '1.1.24', maximumGameVersion: '1.1.26' },
    '1.1.26',
  );
  assert.equal(aliasRangeOnlyOk.compatible, true);

  const aliasFutureReject = isModCompatible(
    { minimumGameVersion: '1.1.27', targetGameVersion: '1.1.27' },
    '1.1.26',
  );
  assert.equal(aliasFutureReject.compatible, false);
  assert.equal(aliasFutureReject.reasonCode, 'FUTURE_GAME_VERSION_REQUIRED');

  const contradictoryBounds = isModCompatible(
    { minGameVersion: '1.1.26', maxGameVersion: '1.1.24' },
    '1.1.26',
  );
  assert.equal(contradictoryBounds.compatible, false);
  assert.equal(contradictoryBounds.reasonCode, 'INVALID_SUPPORTED_GAME_VERSION');

  // 5. Capability, modApiVersion & schemaVersion checks
  const badApi = isModCompatible(
    { supportedGameVersion: '1.1.26', modApiVersion: MOD_API_VERSION + 1, schemaVersion: 2 },
    '1.1.26',
  );
  assert.equal(badApi.compatible, false);
  assert.equal(badApi.reasonCode, 'UNSUPPORTED_MOD_API_VERSION');

  const badSchema = isModCompatible(
    { supportedGameVersion: '1.1.26', modApiVersion: MOD_API_VERSION, schemaVersion: 3 },
    '1.1.26',
  );
  assert.equal(badSchema.compatible, false);
  assert.equal(badSchema.reasonCode, 'UNSUPPORTED_MOD_SCHEMA_VERSION');

  const missingCap = isModCompatible(
    {
      supportedGameVersion: '1.1.25',
      schemaVersion: 2,
      requiredCapabilities: ['non_existent_cap', 'weapons'],
    },
    '1.1.26',
  );
  assert.equal(missingCap.compatible, false);
  assert.equal(missingCap.reasonCode, 'MISSING_RUNTIME_CAPABILITY');
  assert.deepEqual(missingCap.capabilityCheck.missingCapabilities, ['non_existent_cap']);

  // Verify runtime validator populates diagnosticReport.missingCapabilities accurately
  const capZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: 'cap.missing_pack',
      name: 'Missing Cap Pack',
      version: '1.0.0',
      author: 'QA',
      description: 'Requires unsupported capability.',
      supportedGameVersion: '1.1.25',
      schemaVersion: 2,
      requiredCapabilities: ['non_existent_cap'],
      categories: ['items'],
    }),
    'items/basic.json': JSON.stringify({ items: [{ id: 'basic_gem', name: 'Basic Gem', icon: 'gem' }] }),
  });
  const rawCap = await rawEntryFromWoamodBytes('missing_cap.woamod', capZip);
  const capDisc = validateDiscoveredMods([rawCap], defaultStateConfig(), '1.1.26');
  assert.equal(capDisc.records[0].status, 'incompatible');
  assert(capDisc.records[0].diagnosticReport);
  assert.deepEqual(capDisc.records[0].diagnosticReport.missingCapabilities, ['non_existent_cap']);

  // 6. Zero "data" category leakage across nested containers & new handlers
  const nestedDataZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: 'nested.data_pack',
      name: 'Nested Data Pack',
      version: '1.0.0',
      author: 'QA',
      description: 'Nested data/ wrappers plus shaders, materials, and configuration.',
      supportedGameVersion: '1.1.25',
      schemaVersion: 2,
      modTypes: ['Weapon', 'Shader', 'Material', 'Configuration'],
      categories: ['weapons', 'shaders', 'materials', 'configuration', 'models'],
    }),
    'data/weapons.json': JSON.stringify({
      weapons: [
        {
          id: 'nested_blade',
          name: 'Nested Blade',
          weaponKind: 'sword',
          damage: 34,
          modelPath: 'assets/models/nested_blade.woa3d',
        },
      ],
    }),
    'data/registry.json': JSON.stringify({
      content: {
        items: [{ id: 'nested_relic', name: 'Nested Relic', icon: 'gem' }],
        definitions: {
          consumables: [{ id: 'nested_tonic', name: 'Nested Tonic', healAmount: 25 }],
        },
      },
    }),
    'data/config.json': JSON.stringify({
      configuration: [{ id: 'nested_cfg', spawnDensity: 1.15, debugMode: false }],
    }),
    'data/shaders.json': JSON.stringify({
      shaders: [{ id: 'nested_glow_shader', entry: 'assets/shaders/glow.glsl' }],
    }),
    'data/materials.json': JSON.stringify({
      materials: [{ id: 'nested_steel', color: '#cbd5e1', metalness: 0.85, roughness: 0.25 }],
    }),
    'assets/shaders/glow.glsl': 'void main() { gl_FragColor = vec4(1.0); }',
    'assets/models/nested_blade.woa3d': JSON.stringify({
      schemaVersion: 2,
      id: 'nested_blade_mesh',
      name: 'Nested Blade Mesh',
      type: '3d-model',
      category: '3d-model',
      modCategory: 'blade',
    }),
  });
  const nestedPkg = await validateWoamodArchiveBytes(nestedDataZip, 'nested_data_pack.woamod');
  assert.equal(nestedPkg.ok, true, `Nested package failed: ${nestedPkg.message}`);
  const rawNested = await rawEntryFromWoamodBytes('nested_data_pack.woamod', nestedDataZip);
  const nestedCfg = defaultStateConfig();
  nestedCfg.enabledByModId['nested.data_pack'] = true;
  const nestedDisc = validateDiscoveredMods([rawNested], nestedCfg, '1.1.26');
  const nestedRec = nestedDisc.records[0];
  assert.equal(nestedRec.status, 'ready');
  assert.equal(nestedRec.compatibilityLevel, 'older_compatible');
  assert.equal(
    nestedRec.diagnostics.some((d) => d.message.includes('category "data"') || d.code === 'UNHANDLED_MOD_CATEGORY'),
    false,
    `Must never emit "data" unhandled warning: ${JSON.stringify(nestedRec.diagnostics)}`,
  );

  const nestedStore = new DefaultModContentStore();
  const nestedRegistry = new ModContentRegistry();
  for (const h of nestedStore.createHandlers()) nestedRegistry.registerHandler(h);
  const nestedLoad = nestedRegistry.loadMod({
    modId: nestedRec.manifest.modId,
    sourceId: nestedRec.sourceId,
    manifest: nestedRec.manifest,
    files: nestedRec.parsedContentFiles,
    assets: nestedRec.assets,
  });
  assert.equal(nestedLoad.ok, true, `Nested load failed: ${JSON.stringify(nestedLoad.diagnostics)}`);
  assert.equal(
    nestedLoad.diagnostics.some((d) => d.code === 'UNHANDLED_MOD_CATEGORY' || d.message.includes('"data"')),
    false,
    `Registry load must not emit UNHANDLED_MOD_CATEGORY "data": ${JSON.stringify(nestedLoad.diagnostics)}`,
  );
  assert(nestedStore.getModWeaponStats('nested.data_pack:nested_blade'), 'Nested blade registered');
  assert(nestedStore.getRegistry('items').get('nested.data_pack:nested_relic'), 'Nested item registered');
  assert(
    nestedStore.getDescriptors('shaders').some((d) => d.id === 'nested.data_pack:nested_glow_shader'),
    'Shader registered',
  );
  assert(
    nestedStore.getDescriptors('materials').some((d) => d.id === 'nested.data_pack:nested_steel'),
    'Material registered',
  );
  assert(
    nestedStore.getDescriptors('configuration').some((d) => d.id === 'nested.data_pack:nested_cfg'),
    'Config registered',
  );

  // 7. Semantic .woa3d validation across aliases & nested bundles + genuine mismatch rejection
  const aliasWoaZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: 'woa3d.semantic_aliases',
      name: 'WOA3D Semantic Aliases',
      version: '1.0.0',
      author: 'QA',
      description: 'Tests Weapon/dagger, Creature/animals, NPC/characters, Building/structures.',
      supportedGameVersion: '1.1.25',
      schemaVersion: 2,
      categories: ['weapons', 'animals', 'characters', 'structures', 'models'],
    }),
    'data/bundle.json': JSON.stringify({
      content: {
        dagger: [{ id: 'alias_dagger', name: 'Alias Dagger', weaponKind: 'dagger', damage: 18, modelPath: 'assets/models/dagger.woa3d' }],
        animals: [{ id: 'alias_fox', name: 'Alias Fox', modelPath: 'assets/models/fox.woa3d' }],
        characters: [{ id: 'alias_sage', name: 'Alias Sage', modelPath: 'assets/models/sage.woa3d' }],
        structures: [{ id: 'alias_arch', nameEn: 'Alias Arch', modelPath: 'assets/models/arch.woa3d' }],
      },
    }),
    'assets/models/dagger.woa3d': JSON.stringify({
      schemaVersion: 2, id: 'm1', name: 'Dagger', type: '3d-model', category: '3d-model', modCategory: 'Weapon',
    }),
    'assets/models/fox.woa3d': JSON.stringify({
      schemaVersion: 2, id: 'm2', name: 'Fox', type: '3d-model', category: '3d-model', modCategory: 'Creature',
    }),
    'assets/models/sage.woa3d': JSON.stringify({
      schemaVersion: 2, id: 'm3', name: 'Sage', type: '3d-model', category: '3d-model', modCategory: 'NPC',
    }),
    'assets/models/arch.woa3d': JSON.stringify({
      schemaVersion: 2, id: 'm4', name: 'Arch', type: '3d-model', category: '3d-model', modCategory: 'Building',
    }),
  });
  const aliasVal = await validateWoamodArchiveBytes(aliasWoaZip, 'woa3d_aliases.woamod');
  assert.equal(aliasVal.ok, true, `Semantic aliases .woa3d failed: ${aliasVal.message}`);

  const badDecoZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: 'woa3d.bad_decor',
      name: 'Bad Decor WOA3D',
      version: '1.0.0',
      author: 'QA',
      description: 'Decorations referencing Weapon .woa3d must fail.',
      supportedGameVersion: '1.1.26',
      schemaVersion: 2,
      categories: ['decorations', 'models'],
    }),
    'decorations/table.json': JSON.stringify({
      decorations: [{ id: 'oak_table', nameEn: 'Oak Table', modelPath: 'assets/models/sword_mesh.woa3d' }],
    }),
    'assets/models/sword_mesh.woa3d': JSON.stringify({
      schemaVersion: 2, id: 'sw', name: 'Sword', type: '3d-model', category: '3d-model', modCategory: 'Weapon',
    }),
  });
  const badDecoVal = await validateWoamodArchiveBytes(badDecoZip, 'bad_decor.woamod');
  assert.equal(badDecoVal.ok, false);
  assert.equal(badDecoVal.errorCode, 'WOA3D_CATEGORY_MISMATCH');

  // 8. Multi-format asset whitelist, skipped unknown extension report, executable blocking
  const multiFormatZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: 'assets.multiformat',
      name: 'Multi Format Assets',
      version: '1.0.0',
      author: 'QA',
      description: 'Validates Mod Creator asset formats & exact skipped diagnostic paths.',
      supportedGameVersion: '1.1.25',
      schemaVersion: 2,
      categories: ['items', 'textures', 'sounds', 'models', 'shaders', 'fonts'],
    }),
    'items/scroll.json': JSON.stringify({ items: [{ id: 'rune_scroll', name: 'Rune Scroll', icon: 'paper' }] }),
    'textures/albedo.png': new Uint8Array([137, 80, 78, 71]),
    'textures/compressed.ktx2': new Uint8Array([0xab, 0x4b, 0x54, 0x58]),
    'textures/banner.webp': new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    'sounds/chime.ogg': new Uint8Array([0x4f, 0x67, 0x67, 0x53]),
    'sounds/theme.flac': new Uint8Array([0x66, 0x4c, 0x61, 0x43]),
    'models/crate.woa3d': JSON.stringify({ schemaVersion: 2, id: 'crate', name: 'Crate', type: '3d-model', category: '3d-model', modCategory: 'Decoration' }),
    'models/prop.glb': new Uint8Array([0x67, 0x6c, 0x54, 0x46]),
    'models/prop_alt.gltf': '{}',
    'models/prop_obj.obj': 'v 0 0 0\n',
    'shaders/foliage.glsl': 'void main() {}',
    'fonts/runes.ttf': new Uint8Array([0x00, 0x01, 0x00, 0x00]),
    'assets/misc/mystery.xyz': new Uint8Array([1, 2, 3, 4]),
  });
  const rawMulti = await rawEntryFromWoamodBytes('multiformat.woamod', multiFormatZip);
  const multiCfg = defaultStateConfig();
  multiCfg.enabledByModId['assets.multiformat'] = true;
  const multiDisc = validateDiscoveredMods([rawMulti], multiCfg, '1.1.26');
  const multiRec = multiDisc.records[0];
  assert.equal(multiRec.status, 'ready');
  assert.equal(multiRec.assetFileCount, 11, 'All 11 valid formats must register cleanly');
  assert.equal(multiRec.incompatibleAssets.length, 1);
  assert.equal(multiRec.incompatibleAssets[0].relativePath, 'assets/misc/mystery.xyz');
  assert.equal(multiRec.incompatibleAssets[0].reason, 'unsupported_format');
  assert(multiRec.diagnosticReport);
  assert.equal(multiRec.diagnosticReport.skippedAssets.length, 1);
  assert.equal(multiRec.diagnosticReport.skippedAssets[0].relativePath, 'assets/misc/mystery.xyz');

  for (const unsafeExt of ['.js', '.exe']) {
    const unsafeZip = buildZipArchive({
      'mod.json': JSON.stringify({
        modId: `unsafe.${unsafeExt.slice(1)}`,
        name: 'Unsafe Mod',
        version: '1.0.0',
        author: 'QA',
        description: 'Contains forbidden file',
        supportedGameVersion: '1.1.26',
        schemaVersion: 2,
        categories: ['items'],
      }),
      'items/a.json': JSON.stringify({ items: [{ id: 'a1', name: 'A1' }] }),
      [`payload/bad${unsafeExt}`]: 'malicious',
    });
    const pkgUnsafe = await validateWoamodArchiveBytes(unsafeZip, `bad${unsafeExt}.woamod`);
    assert.equal(pkgUnsafe.ok, false);
    assert.equal(pkgUnsafe.errorCode, 'UNSAFE_EXECUTABLE_CONTENT');

    const rawUnsafe = await rawEntryFromWoamodBytes(`bad${unsafeExt}.woamod`, unsafeZip);
    const unsafeDisc = validateDiscoveredMods([rawUnsafe], defaultStateConfig(), '1.1.26');
    assert.equal(unsafeDisc.records[0].status, 'unsafe');
  }

  // 9. Multiplayer compatibility + Electron LAN server compatibility
  const hostMetaOlder = {
    schemaVersion: 2,
    modApiVersion: MOD_API_VERSION,
    savedAtGameVersion: CURRENT_GAME_VERSION,
    mods: [
      {
        modId: 'shared.sword_mod',
        name: 'Shared Sword',
        version: '1.0.0',
        supportedGameVersion: '1.1.25',
        schemaVersion: 2,
        modApiVersion: MOD_API_VERSION,
        multiplayerCompatibility: 'required' as const,
        dependencies: [],
      },
    ],
  };
  const mpOk = verifyMultiplayerModCompatibility(hostMetaOlder, hostMetaOlder, CURRENT_GAME_VERSION);
  assert.equal(mpOk.compatible, true, `Older-compatible 1.1.25 mod should match host on ${CURRENT_GAME_VERSION}`);

  const hostMetaFuture = {
    schemaVersion: 2,
    modApiVersion: MOD_API_VERSION,
    savedAtGameVersion: '1.1.26',
    mods: [
      {
        modId: 'shared.future_mod',
        name: 'Future Mod',
        version: '1.0.0',
        supportedGameVersion: '1.1.27',
        schemaVersion: 2,
        modApiVersion: MOD_API_VERSION,
        multiplayerCompatibility: 'required' as const,
        dependencies: [],
      },
    ],
  };
  const mpFutureReject = verifyMultiplayerModCompatibility(hostMetaFuture, hostMetaFuture, '1.1.26');
  assert.equal(mpFutureReject.compatible, false, 'Future target 1.1.27 mod must fail multiplayer check on 1.1.26');

  const req = createRequire(import.meta.url);
  const lanServer = req('./electron/lanServer.cjs') as {
    PACKAGE_GAME_VERSION: string;
    getCurrentGameVersion: () => string;
    MINIMUM_SUPPORTED_GAME_VERSION: string;
    isLanModGameVersionCompatible: (
      modEntry: { supportedGameVersion?: string; minGameVersion?: string; maxGameVersion?: string },
      gameVer: string,
    ) => { compatible: boolean; message: string };
    verifyLanModCompatibility: (
      hostMeta: unknown,
      clientMeta: unknown,
      currentGameVersion?: string,
    ) => { compatible: boolean; issues: Array<{ code: string; message: string }> };
  };
  assert.equal(lanServer.getCurrentGameVersion(), CURRENT_GAME_VERSION);
  if (!process.env.GAME_VERSION) {
    assert.equal(lanServer.PACKAGE_GAME_VERSION, buildMeta.gameVersion);
  }
  assert.equal(lanServer.MINIMUM_SUPPORTED_GAME_VERSION, '1.1.24');
  assert.equal(lanServer.isLanModGameVersionCompatible({ supportedGameVersion: '1.1.25' }, CURRENT_GAME_VERSION).compatible, true);
  assert.equal(lanServer.isLanModGameVersionCompatible({ supportedGameVersion: '1.1.27' }, '1.1.26').compatible, false);
  assert.equal(lanServer.isLanModGameVersionCompatible({ supportedGameVersion: '1.1.27' }, '1.1.27').compatible, true);
  const lanOlderRes = lanServer.verifyLanModCompatibility(hostMetaOlder, hostMetaOlder, CURRENT_GAME_VERSION);
  assert.equal(lanOlderRes.compatible, true, `LAN older-compatible mod failed: ${JSON.stringify(lanOlderRes.issues)}`);
  const lanFutureRes = lanServer.verifyLanModCompatibility(hostMetaFuture, hostMetaFuture, '1.1.26');
  assert.equal(lanFutureRes.compatible, false, 'LAN must reject future mod targeting 1.1.27 on 1.1.26');

  // 10. End-to-end sword .woamod (supportedGameVersion: '1.1.25', data/weapons.json, assets/models/test_sword.woa3d, spawns/spawns.json)
  const e2eModId = 'e2e.compat_sword_pack';
  const e2eZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: e2eModId,
      name: 'E2E Compat Sword Pack',
      version: '1.0.0',
      author: 'QA',
      description: 'End-to-end older-compatible 1.1.25 sword spawn + pickup verification.',
      supportedGameVersion: '1.1.25',
      schemaVersion: 2,
      modTypes: ['Weapon'],
      categories: ['weapons', 'models', 'spawns'],
    }),
    'data/weapons.json': JSON.stringify({
      weapons: [
        {
          id: 'test_sword',
          name: 'Test Compat Sword',
          weaponKind: 'sword',
          damage: 44,
          cooldown: 0.4,
          range: 3.2,
          icon: 'sword',
          modelPath: 'assets/models/test_sword.woa3d',
        },
      ],
    }),
    'assets/models/test_sword.woa3d': JSON.stringify({
      schemaVersion: 2,
      id: 'test_sword_mesh',
      name: 'Test Sword 3D',
      type: '3d-model',
      category: '3d-model',
      modCategory: 'Weapon',
      meshes: [{ name: 'blade', vertices: [[0, 0, 0], [0.1, 1.4, 0], [-0.1, 1.4, 0]] }],
    }),
    'spawns/spawns.json': JSON.stringify({
      spawns: [
        {
          spawnId: 'test_sword_pedestal',
          contentType: 'weapon',
          contentId: 'test_sword',
          mode: 'absolute',
          coordinates: { x: 24.0, y: 12.0, z: -18.0 },
          quantity: 1,
          oneTime: true,
        },
      ],
    }),
  });

  const e2ePkgCheck = await validateWoamodArchiveBytes(e2eZip, 'e2e_sword.woamod');
  assert.equal(e2ePkgCheck.ok, true, `E2E package check failed: ${e2ePkgCheck.message}`);

  const rawE2E = await rawEntryFromWoamodBytes('e2e_sword.woamod', e2eZip);
  const e2eCfg = defaultStateConfig();
  e2eCfg.enabledByModId[e2eModId] = true;
  e2eCfg.priorityByModId[e2eModId] = 0;

  const e2eDisc = validateDiscoveredMods([rawE2E], e2eCfg, CURRENT_GAME_VERSION);
  assert.equal(e2eDisc.records.length, 1);
  const e2eRec = e2eDisc.records[0];
  assert.equal(e2eRec.status, 'ready');
  assert.equal(e2eRec.compatibilityLevel, 'older_compatible');
  assert.equal(
    e2eRec.compatibilityMessage,
    'Compatible mod. This mod was created for an older compatible game version.',
  );

  const modMgr = ModManager.getInstance();
  modMgr.getAssetResolver().clear();
  modMgr.registry.unloadAll();
  const assets: ModAssetIndexEntry[] = e2eRec.assets;
  modMgr.getAssetResolver().setModAssets(e2eModId, e2eRec.sourceId, assets);
  const loadRes = modMgr.registry.loadMod({
    modId: e2eModId,
    sourceId: e2eRec.sourceId,
    manifest: e2eRec.manifest,
    files: e2eRec.parsedContentFiles,
    assets,
  });
  assert.equal(loadRes.ok, true, `E2E loadMod failed: ${JSON.stringify(loadRes.diagnostics)}`);

  const snapRef = modMgr.getSnapshot() as unknown as {
    mods: typeof e2eDisc.records;
    activeModIds: string[];
    loadOrder: string[];
    initialized: boolean;
  };
  snapRef.mods = e2eDisc.records;
  snapRef.activeModIds = [e2eModId];
  snapRef.loadOrder = [e2eModId];
  snapRef.initialized = true;

  const itemMgr = new ItemManager();
  const registeredSword = itemMgr.getItem(`${e2eModId}:test_sword`);
  assert(registeredSword, 'Test Compat Sword must register in ItemManager');
  assert.equal(registeredSword.modelPath, `${e2eModId}://assets/models/test_sword.woa3d`);

  const scene = new THREE.Scene();
  const textures = createProceduralTextures(1, 'low');
  const shadow = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  const pickups = new Map<string, Parameters<ConstructorParameters<typeof ModWorldSpawner>[0]['spawnPickup']>[0]>();
  const activeChunks = new Set<string>();
  const chunk = worldToChunkCoords(24.0, -18.0, 120);
  activeChunks.add(toChunkKey(chunk.cx, chunk.cz));

  const inventory = new InventoryManager(itemMgr);
  const spawner = new ModWorldSpawner({
    modManager: modMgr,
    itemManager: itemMgr,
    buildings: new BuildingManager({
      scene,
      textures,
      registerCollider: () => {},
      unregisterColliders: () => {},
      interactables: [],
    }),
    combat: new CombatManager({
      scene,
      contactShadowMap: shadow,
      isSoftwareGl: false,
      seed: 1234,
      playerMaxHealth: 100,
      playerPosition: new THREE.Vector3(0, 10, 0),
      isVillageClearance: () => false,
      onPlayerDamaged: () => {},
      onPlayerDefeated: () => {},
    }),
    npcs: new NPCManager(scene, shadow, {
      centerX: 0,
      centerZ: 0,
      elevation: groundHeightAt(0, 0),
      clearanceRadius: 24,
    }),
    wildlife: new WildlifeManager(scene, shadow, false, 1234, () => false),
    spawnPickup: (opts) => {
      pickups.set(opts.id, { ...opts });
      return {
        id: opts.id,
        kind: 'pickup',
        actionVerb: 'Pick up',
        message: opts.label,
        x: opts.x,
        y: opts.y,
        z: opts.z,
        position: new THREE.Vector3(opts.x, opts.y, opts.z),
        radius: 2,
        label: opts.label,
        itemId: opts.itemId,
        count: opts.count,
        collected: false,
        mesh: new THREE.Group(),
        baseY: opts.y,
        hoverPhase: 0,
        chunkKey: opts.chunkKey ?? '0,0',
        modId: opts.modId,
        modSpawnId: opts.modSpawnId,
        hoverBob: false,
      };
    },
    removePickup: (id) => pickups.delete(id),
    restorePickup: () => false,
    getActiveChunkKeys: () => new Set(activeChunks),
    getLandmarks: () => [],
    getVillageAnchors: () => [],
    getWorldSpawnPoint: () => ({ x: 0, y: 10, z: 0 }),
    getWorldContext: () => ({ worldId: 'w_compat_e2e', worldName: 'Compat World', worldType: 'survival' }),
    getPlayerPosition: () => new THREE.Vector3(0, 10, 0),
    getWorldHours: () => 12,
    getRoutinePeriod: () => 'midday',
    getWeatherState: () => 'clear',
    getQuestStatus: () => 'available',
    hasDialogueFlag: () => false,
    getLocalPlayerId: () => 'compat-host',
  });

  spawner.initializeForWorld({ worldSeed: 1234, worldId: 'w_compat_e2e', lifecycle: 'new_world' });
  const spawnedPickup = pickups.get(`${e2eModId}:spawn_test_sword_pedestal#0`);
  assert(spawnedPickup, 'Sword spawn must materialize in world');
  assert.equal(spawnedPickup.x, 24.0);
  assert.equal(spawnedPickup.y, 12.0);
  assert.equal(spawnedPickup.z, -18.0);
  assert.equal(spawnedPickup.modelPath, `${e2eModId}://assets/models/test_sword.woa3d`);

  inventory.addItem(spawnedPickup.itemId, spawnedPickup.count);
  assert.equal(spawner.handlePickupCollected(spawnedPickup.id), true);
  assert.equal(inventory.getItemCount(`${e2eModId}:test_sword`), 1);

  // 11. Matrix test with real .woamod packages: 1.1.24, 1.1.25, 1.1.26 load cleanly; 1.1.27 is rejected with ZERO partial state
  for (const ver of ['1.1.24', '1.1.25', '1.1.26'] as const) {
    const tag = ver.replace(/\./g, '_');
    const modId = `matrix.mod_${tag}`;
    const itemId = `matrix_item_${tag}`;
    const manifestObj =
      ver === '1.1.24'
        ? {
            modId,
            name: `Matrix ${ver}`,
            version: '1.0.0',
            author: 'QA',
            description: `Targets ${ver} using minimumGameVersion/targetGameVersion aliases.`,
            minimumGameVersion: '1.1.24',
            targetGameVersion: '1.1.24',
            maximumGameVersion: '1.1.26',
            schemaVersion: 2,
            categories: ['items'],
          }
        : {
            modId,
            name: `Matrix ${ver}`,
            version: '1.0.0',
            author: 'QA',
            description: `Targets ${ver}.`,
            supportedGameVersion: ver,
            schemaVersion: 2,
            categories: ['items'],
          };
    const zip = buildZipArchive({
      'mod.json': JSON.stringify(manifestObj),
      'items/item.json': JSON.stringify({
        items: [{ id: itemId, name: `Relic ${ver}`, icon: 'gem' }],
      }),
    });
    const pkgRes = await validateWoamodArchiveBytes(zip, `matrix_${tag}.woamod`, {
      gameVersion: '1.1.26',
    });
    assert.equal(pkgRes.ok, true, `${ver} .woamod must pass package validation: ${pkgRes.message}`);
    const raw = await rawEntryFromWoamodBytes(`matrix_${tag}.woamod`, zip);
    const cfg = defaultStateConfig();
    cfg.enabledByModId[modId] = true;
    const disc = validateDiscoveredMods([raw], cfg, '1.1.26');
    const rec = disc.records[0];
    assert.equal(rec.status, 'ready');
    assert.equal(rec.diagnosticReport?.targetGameVersion, ver === '1.1.24' ? '1.1.24' : undefined);
    const lRes = modMgr.registry.loadMod({
      modId,
      sourceId: rec.sourceId,
      manifest: rec.manifest,
      files: rec.parsedContentFiles,
      assets: rec.assets,
    });
    assert.equal(lRes.ok, true, `${ver} loadMod must succeed`);
    assert(itemMgr.getItem(`${modId}:${itemId}`), `${ver} item must register into ItemManager`);
  }

  // Incompatible 1.1.27 .woamod must fail BEFORE parsing/registering items, weapons, NPCs, models, events, or spawns
  const futureModId = 'future.blocked_1127';
  const futureZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: futureModId,
      name: 'Future Blocked 1.1.27',
      version: '1.0.0',
      author: 'QA',
      description: 'Targets 1.1.27 and must register zero content on 1.1.26.',
      minimumGameVersion: '1.1.27',
      targetGameVersion: '1.1.27',
      schemaVersion: 2,
      categories: ['weapons', 'items', 'npcs', 'models', 'spawns', 'events'],
    }),
    'weapons/future_blade.json': JSON.stringify({
      weapons: [
        {
          id: 'blocked_blade',
          name: 'Blocked Blade',
          weaponKind: 'sword',
          damage: 99,
          modelPath: 'assets/models/blocked_blade.woa3d',
        },
      ],
    }),
    'items/future_gem.json': JSON.stringify({
      items: [{ id: 'blocked_gem', name: 'Blocked Gem', icon: 'gem' }],
    }),
    'npcs/future_npc.json': JSON.stringify({
      npcs: [{ id: 'blocked_elder', name: 'Blocked Elder' }],
    }),
    'assets/models/blocked_blade.woa3d': JSON.stringify({
      schemaVersion: 2,
      id: 'blocked_blade_mesh',
      name: 'Blocked Blade Mesh',
      type: '3d-model',
      category: '3d-model',
      modCategory: 'Weapon',
    }),
    'spawns/spawns.json': JSON.stringify({
      spawns: [
        {
          spawnId: 'blocked_spawn',
          contentType: 'weapon',
          contentId: 'blocked_blade',
          mode: 'absolute',
          coordinates: { x: 1, y: 10, z: 1 },
        },
      ],
    }),
    'events/events.json': JSON.stringify({
      events: [
        {
          id: 'blocked_evt',
          trigger: { type: 'onWorldStart' },
          actions: [{ type: 'showMessage', text: 'Should never fire' }],
        },
      ],
    }),
  });

  const futurePkgRes = await validateWoamodArchiveBytes(futureZip, 'future_1127.woamod', {
    gameVersion: '1.1.26',
  });
  assert.equal(futurePkgRes.ok, false);
  assert.equal(futurePkgRes.errorCode, 'UNSUPPORTED_GAME_VERSION');
  assert.equal(
    futurePkgRes.message,
    'Mod requires World of Adventure 1.1.27 or newer.\nCurrent game version: 1.1.26.\nPlease update the game or install a compatible version of the mod.',
  );

  const rawFutureDisc = await rawEntryFromWoamodBytes('future_1127.woamod', futureZip);
  const futureState = defaultStateConfig();
  futureState.enabledByModId[futureModId] = true;
  const futureDisc = validateDiscoveredMods([rawFutureDisc], futureState, '1.1.26');
  assert.equal(futureDisc.loadOrder.length, 0, 'Incompatible 1.1.27 mod must never enter loadOrder');
  const futureRec = futureDisc.records[0];
  assert.equal(futureRec.status, 'incompatible');
  assert.equal(futureRec.gameCompatible, false);
  assert.equal(futureRec.parsedContentFiles.length, 0, 'Incompatible mod must parse 0 content files');
  assert.equal(futureRec.assets.length, 0, 'Incompatible mod must index 0 assets');
  assert.equal(futureRec.contentFileCount, 0);
  assert.equal(futureRec.assetFileCount, 0);
  assert(futureRec.diagnosticReport);
  assert.equal(futureRec.diagnosticReport.gameVersion, '1.1.26');
  assert.equal(futureRec.diagnosticReport.minSupportedGameVersion, '1.1.24');
  assert.equal(futureRec.diagnosticReport.modId, futureModId);
  assert.equal(futureRec.diagnosticReport.modVersion, '1.0.0');
  assert.equal(futureRec.diagnosticReport.minGameVersion, '1.1.27');
  assert.equal(futureRec.diagnosticReport.targetGameVersion, '1.1.27');
  assert.equal(futureRec.diagnosticReport.modApiVersion, MOD_API_VERSION);
  assert.equal(futureRec.diagnosticReport.schemaVersion, 2);
  assert.equal(itemMgr.getItem(`${futureModId}:blocked_gem`), undefined, 'Blocked gem must not register');
  assert.equal(itemMgr.getItem(`${futureModId}:blocked_blade`), undefined, 'Blocked weapon must not register');
  assert.equal(modMgr.getModSpawnRules(futureModId).length, 0, 'Blocked spawn must not register');
  assert.equal(modMgr.getModEvents(futureModId).length, 0, 'Blocked event must not register');
  assert.equal(modMgr.getContentStore().getModModel(`${futureModId}://assets/models/blocked_blade.woa3d`), undefined, 'Blocked model must not register');
  assert.equal(modMgr.getContentStore().getEntityDescriptor('npcs', `${futureModId}:blocked_elder`), undefined, 'Blocked NPC must not register');

  console.log('ALL VERSION COMPATIBILITY & DIAGNOSTIC CHECKS PASSED:', {
    currentGameVersion: CURRENT_GAME_VERSION,
    minSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
    olderCompatibleLevel: e2eRec.compatibilityLevel,
    multiFormatAssetCount: multiRec.assetFileCount,
    skippedAssetPath: multiRec.diagnosticReport?.skippedAssets[0]?.relativePath,
    spawnedItemId: spawnedPickup.itemId,
  });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
