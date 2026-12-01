import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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

import * as THREE from 'three';
import {
  CURRENT_GAME_VERSION,
  MOD_API_VERSION,
  type ModAssetIndexEntry,
  type ModStateConfig,
} from './src/game/mods/modTypes';
import { parseWoamodZipDirectory, extractWoamodEntryBytes } from './src/game/mods/WoamodPackageValidator';
import { validateDiscoveredMods } from './src/game/mods/ModValidator';
import { ModManager } from './src/game/mods/ModManager';
import { ModWorldSpawner } from './src/game/mods/ModWorldSpawner';
import { ModEventManager, type ModEventBridge } from './src/game/mods/ModEventManager';
import { ModPlayerEventStore } from './src/game/mods/ModPlayerEventStore';
import {
  attachExternalModelByPath,
  buildGroupFromWoa3dModel,
  resolveExternalWoa3dModel,
  setExternalModAnimationProvider,
  setExternalModMaterialProvider,
  setExternalWoa3dAssetLogger,
} from './src/game/mods/Woa3dModelBuilder';
import { ItemManager } from './src/game/inventory/ItemManager';
import { BuildingManager } from './src/game/building/BuildingManager';
import { NPCManager } from './src/game/npc/NPCManager';
import { CombatManager } from './src/game/combat/CombatManager';
import { WildlifeManager } from './src/game/wildlife/WildlifeManager';
import { createProceduralTextures } from './src/game/world/textures';
import { worldToChunkCoords, toChunkKey } from './src/game/world/ChunkManager';
import { groundHeightAt } from './src/game/math/noise';
import { createInitialStartupDiagnostics } from './src/game/engine/StartupDiagnostics';
import { migrateSaveData } from './src/game/save/saveMigrations';
import type { SaveGameData } from './src/game/save/saveTypes';
import type { NpcRoutinePeriod, WeatherState } from './src/game/types';
import type { QuestStatus } from './src/game/quest/questTypes';
import type { WorldInteractable } from './src/game/world/WorldManager';
import type { RawDiscoveredModEntry, RawModAssetFile, RawModContentFile } from './src/utils/platformExit';

function buildStoredZip(files: Array<{ name: string; content: string | Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[i] = c >>> 0;
  }
  const crc32 = (bytes: Uint8Array): number => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = encoder.encode(f.name);
    const data = typeof f.content === 'string' ? encoder.encode(f.content) : f.content;
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length;
  }

  const centralSize = centrals.reduce((acc, b) => acc + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let cur = 0;
  for (const p of locals) {
    out.set(p, cur);
    cur += p.length;
  }
  for (const p of centrals) {
    out.set(p, cur);
    cur += p.length;
  }
  out.set(eocd, cur);
  return out;
}

const CONTENT_FOLDERS = new Set([
  'items',
  'weapons',
  'monsters',
  'decorations',
  'spawns',
  'events',
  'localization',
]);

async function rawEntryFromWoamodBytes(
  sourceId: string,
  bytes: Uint8Array,
): Promise<RawDiscoveredModEntry> {
  const { entries } = parseWoamodZipDirectory(bytes);
  const decoder = new TextDecoder('utf-8');
  const folderSet = new Set<string>();
  const contentFiles: RawModContentFile[] = [];
  const assetFiles: RawModAssetFile[] = [];
  let manifestRaw: string | null = null;

  for (const entry of entries) {
    if (entry.isDir) continue;
    const rel = entry.name;
    const parts = rel.split('/');
    const lowerParts = parts.map((p) => p.toLowerCase());
    const top = lowerParts[0];
    const extIdx = rel.lastIndexOf('.');
    const ext = extIdx >= 0 ? rel.slice(extIdx).toLowerCase() : '';
    if (parts.length > 1) folderSet.add(top);
    if (rel.toLowerCase() === 'mod.json') {
      manifestRaw = decoder.decode(await extractWoamodEntryBytes(bytes, entry));
      continue;
    }
    if (CONTENT_FOLDERS.has(top) && ext === '.json') {
      contentFiles.push({
        category: top,
        relativePath: rel,
        rawText: decoder.decode(await extractWoamodEntryBytes(bytes, entry)),
      });
    } else {
      const category = top === 'assets' && parts[1] ? parts[1].toLowerCase() : top;
      const asset: RawModAssetFile = {
        category,
        relativePath: rel,
        sizeBytes: entry.uncompressedSize,
      };
      if (ext === '.woa3d') {
        asset.rawText = decoder.decode(await extractWoamodEntryBytes(bytes, entry));
      }
      assetFiles.push(asset);
    }
  }

  return {
    sourceId,
    sourceType: 'archive',
    installKind: 'woamod',
    packageFileName: sourceId,
    sourcePath: `Mods/${sourceId}`,
    modifiedAtMs: Date.now(),
    manifestRaw,
    manifestError: manifestRaw ? null : 'MISSING_MOD_JSON',
    presentFolders: Array.from(folderSet),
    contentFiles,
    assetFiles,
    executableFiles: [],
    archiveCorrupt: false,
  };
}

function createRuntimeHarness(
  modManager: ModManager,
  opts?: { throwOnPickupSpawn?: boolean; throwOnNotification?: boolean },
) {
  const scene = new THREE.Scene();
  const textures = createProceduralTextures(1, 'low');
  const interactables: WorldInteractable[] = [];
  const seed = 424242;
  const buildings = new BuildingManager({
    scene,
    textures,
    registerCollider: () => {},
    unregisterColliders: () => {},
    interactables,
  });
  const contactShadowMap = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  const playerPos = new THREE.Vector3(0, groundHeightAt(0, 4), 4);
  const combat = new CombatManager({
    scene,
    contactShadowMap,
    isSoftwareGl: false,
    seed,
    playerMaxHealth: 100,
    playerPosition: playerPos,
    isVillageClearance: () => false,
    onPlayerDamaged: () => {},
    onPlayerDefeated: () => {},
  });
  const npcs = new NPCManager(scene, contactShadowMap, {
    centerX: 0,
    centerZ: 0,
    elevation: groundHeightAt(0, 0),
    clearanceRadius: 24,
  });
  const wildlife = new WildlifeManager(scene, contactShadowMap, false, seed, () => false);
  const itemManager = new ItemManager();
  const pickups = new Map<string, Parameters<ConstructorParameters<typeof ModWorldSpawner>[0]['spawnPickup']>[0]>();
  const activeChunks = new Set<string>();
  const notifications: string[] = [];

  const addChunkAt = (x: number, z: number) => {
    const c = worldToChunkCoords(x, z);
    activeChunks.add(toChunkKey(c.cx, c.cz));
  };

  const questStatuses = new Map<string, QuestStatus>();
  const dialogueFlags = new Set<string>();
  const worldHours = 9.0;
  const routinePeriod: NpcRoutinePeriod = 'morning';
  const weatherState: WeatherState = 'clear';

  const spawner = new ModWorldSpawner({
    modManager,
    itemManager,
    buildings,
    combat,
    npcs,
    wildlife,
    spawnPickup: (spawnOpts) => {
      if (opts?.throwOnPickupSpawn) {
        throw new Error('Simulated pickup spawn throw');
      }
      pickups.set(spawnOpts.id, spawnOpts);
      const group = new THREE.Group();
      group.position.set(spawnOpts.x, spawnOpts.y, spawnOpts.z);
      return {
        id: spawnOpts.id,
        kind: 'pickup',
        actionVerb: 'Pick up',
        message: spawnOpts.label,
        itemId: spawnOpts.itemId,
        count: spawnOpts.count,
        label: spawnOpts.label,
        x: spawnOpts.x,
        y: spawnOpts.y,
        z: spawnOpts.z,
        radius: 1.4,
        collected: false,
        meshGroup: group,
        chunkKey: spawnOpts.chunkKey ?? '0,0',
      } satisfies WorldInteractable;
    },
    removePickup: (id) => pickups.delete(id),
    restorePickup: (id) => pickups.has(id),
    getActiveChunkKeys: () => activeChunks,
    getLandmarks: () => [{ id: 'spawn-glade', name: 'Oakhollow Glade', kind: 'ruins', x: 0, z: 0, discovered: true }],
    getVillageAnchors: () => [{ id: 'oakhollow', name: 'Oakhollow', x: 12, y: 2, z: -8 }],
    getWorldSpawnPoint: () => ({ x: 0, y: 2, z: 4 }),
    getPlayerPosition: () => playerPos,
    getWorldHours: () => worldHours,
    getRoutinePeriod: () => routinePeriod,
    getWeatherState: () => weatherState,
    getQuestStatus: (qid) => questStatuses.get(qid) ?? 'available',
    hasDialogueFlag: (flag) => dialogueFlags.has(flag),
  });

  const eventBridge: ModEventBridge = {
    getWorldId: () => 'isolation-test-world',
    getPlayerPosition: () => ({ x: playerPos.x, y: playerPos.y, z: playerPos.z }),
    getPlayerLevel: () => 5,
    getPlayerHealth: () => ({ current: 100, max: 100 }),
    getBiomeAt: () => 'Plains',
    getTimeOfDay: () => ({ hour: worldHours, period: routinePeriod }),
    getWeather: () => weatherState,
    getItemCount: () => 1,
    getQuestStatus: (qid) => questStatuses.get(qid) ?? 'available',
    getLanguage: () => 'en',
    giveItem: () => ({ added: 1 }),
    spawnWorldPickup: () => true,
    giveXp: () => ({}),
    giveCurrency: () => true,
    giveReputation: () => true,
    unlockRecipe: () => true,
    startQuest: () => true,
    completeQuest: () => true,
    showNotification: (msg) => {
      if (opts?.throwOnNotification) {
        throw new Error('Simulated event notification failure');
      }
      notifications.push(msg);
    },
    playSound: () => true,
    spawnEntity: (spawnOpts) => spawner.spawnDynamicEntity(spawnOpts),
    startDialogue: () => true,
    applyStatusEffect: () => true,
  };

  const eventManager = new ModEventManager(modManager, new ModPlayerEventStore(), eventBridge);

  return {
    seed,
    scene,
    buildings,
    combat,
    itemManager,
    spawner,
    eventManager,
    pickups,
    notifications,
    questStatuses,
    dialogueFlags,
    playerPos,
    addChunkAt,
  };
}

function makeSkyreachModFiles(options: {
  modId: string;
  includeSpawns: boolean;
  spawnEnabled: boolean;
  withQuestCondition: boolean;
  includeAssets: boolean;
  omitMonsterModel?: boolean;
  includeBadAsset?: boolean;
  spawnX?: number;
  spawnY?: number;
  spawnZ?: number;
}): Array<{ name: string; content: string }> {
  const {
    modId,
    includeSpawns,
    spawnEnabled,
    withQuestCondition,
    includeAssets,
    omitMonsterModel = false,
    includeBadAsset = false,
    spawnX = 58,
    spawnY = -126,
    spawnZ = 132,
  } = options;

  const files: Array<{ name: string; content: string }> = [
    {
      name: 'mod.json',
      content: JSON.stringify({
        modId,
        name: 'Skyreach Relics',
        version: '1.2.0',
        author: 'Test Author',
        description: 'Skyreach Relics test package',
        supportedGameVersion: CURRENT_GAME_VERSION,
        modApiVersion: MOD_API_VERSION,
        schemaVersion: 2,
        multiplayerCompatibility: 'optional',
        modTypes: includeSpawns
          ? ['items', 'weapons', 'monsters', 'spawns', 'events']
          : ['items', 'weapons', 'monsters', 'events'],
        categories: includeSpawns
          ? ['items', 'weapons', 'monsters', 'spawns', 'events']
          : ['items', 'weapons', 'monsters', 'events'],
        dependencies: [],
        loadPriority: 10,
      }),
    },
    {
      name: 'items/relic_shard.json',
      content: JSON.stringify({
        id: 'relic_shard',
        name: 'Skyreach Shard',
        category: 'misc',
        stackSize: 16,
        description: 'A humming crystal shard.',
      }),
    },
    {
      name: 'weapons/ridge_blade.json',
      content: JSON.stringify({
        id: 'ridge_blade',
        name: 'Skyreach Blade',
        damage: 34,
        range: 2.8,
        cooldown: 0.42,
        ...(includeAssets ? { modelPath: `${modId}://assets/models/ridge_blade.woa3d` } : {}),
      }),
    },
    {
      name: 'monsters/ridge_sentinel.json',
      content: JSON.stringify({
        id: 'ridge_sentinel',
        name: 'Sentinel',
        archetype: 'stone_sentinel',
        maxHp: 220,
        damage: 24,
        speed: 3.1,
        ...(omitMonsterModel ? { modelPath: `${modId}://assets/models/missing_sentinel.woa3d` } : {}),
      }),
    },
    {
      name: 'events/ridge_arrival.json',
      content: JSON.stringify({
        id: 'ridge_arrival',
        trigger: { type: 'new_world_created' },
        executionMode: 'once_per_world',
        actions: [{ type: 'show_notification', message: 'Skyreach winds stir.' }],
      }),
    },
  ];

  if (includeSpawns) {
    files.push({
      name: 'spawns/sentinel_ridge_patrol.json',
      content: JSON.stringify({
        id: 'sentinel_ridge_patrol',
        enabled: spawnEnabled,
        contentType: 'monster',
        targetId: 'ridge_sentinel',
        spawnMode: 'fixed',
        count: 1,
        position: { x: spawnX, y: spawnY, z: spawnZ },
        ...(withQuestCondition
          ? {
              conditions: {
                questId: 'ridge_unlock_quest',
                questStatus: 'active',
              },
            }
          : {}),
      }),
    });
  }

  if (includeAssets && !omitMonsterModel) {
    files.push({
      name: 'assets/models/ridge_blade.woa3d',
      content: JSON.stringify({
        format: 'woa3d',
        version: 1,
        category: 'models',
        parts: [
          { type: 'box', size: [0.12, 0.9, 0.08], position: [0, 0.45, 0], color: '#7fc8f8' },
        ],
      }),
    });
  } else if (includeBadAsset) {
    files.push({
      name: 'assets/models/ridge_blade.woa3d',
      content: JSON.stringify({
        format: 'woa3d',
        version: 1,
        category: 'models',
        texture: `${modId}://assets/textures/nonexistent.png`,
        parts: [
          { type: 'box', size: [0.12, 0.9, 0.08], position: [0, 0.45, 0], color: '#7fc8f8' },
        ],
      }),
    });
  }

  return files;
}

function clearModRuntime(modManager: ModManager): void {
  modManager.getAssetResolver().clear();
  modManager.registry.unloadAll();
  (modManager as unknown as { runtimeErrorsByModId: Map<string, unknown[]> }).runtimeErrorsByModId.clear();
  const snapRef = modManager.getSnapshot() as unknown as {
    mods: unknown[];
    activeModIds: string[];
    loadOrder: string[];
    initialized: boolean;
  };
  snapRef.mods = [];
  snapRef.activeModIds = [];
  snapRef.loadOrder = [];
  snapRef.initialized = true;
}

async function activateSingleModFromArchive(
  modId: string,
  files: Array<{ name: string; content: string }>,
  enabled = true,
) {
  const bytes = buildStoredZip(files);
  const rawMod = await rawEntryFromWoamodBytes(`${modId}.woamod`, bytes);
  const cfg: ModStateConfig = {
    version: 1,
    enabledByModId: { [modId]: enabled },
    priorityByModId: { [modId]: 0 },
  };
  const disc = validateDiscoveredMods([rawMod], cfg, CURRENT_GAME_VERSION);
  assert.equal(disc.records.length, 1);
  assert.equal(
    disc.records[0].status,
    enabled ? 'ready' : 'disabled',
    `Discovery failed: ${JSON.stringify(disc.records[0].diagnostics)}`,
  );

  const modManager = ModManager.getInstance();
  clearModRuntime(modManager);

  const snapRef = modManager.getSnapshot() as unknown as {
    mods: typeof disc.records;
    activeModIds: string[];
    loadOrder: string[];
    initialized: boolean;
  };

  if (enabled) {
    const assets: ModAssetIndexEntry[] = disc.records[0].assets;
    modManager.getAssetResolver().setModAssets(modId, rawMod.sourceId, assets);
    const regRes = modManager.registry.loadMod({
      modId,
      sourceId: rawMod.sourceId,
      manifest: disc.records[0].manifest,
      files: disc.records[0].parsedContentFiles,
      assets,
    });
    assert.equal(regRes.ok, true, `Registry load failed: ${JSON.stringify(regRes.diagnostics)}`);
    disc.records[0].lifecycleState = 'ready';
    snapRef.mods = disc.records;
    snapRef.activeModIds = [modId];
    snapRef.loadOrder = [modId];
  } else {
    disc.records[0].enabled = false;
    disc.records[0].lifecycleState = 'discovered';
    snapRef.mods = disc.records;
    snapRef.activeModIds = [];
    snapRef.loadOrder = [];
  }
  snapRef.initialized = true;
  return modManager;
}

async function main() {
  const modManager = ModManager.getInstance();
  const gameEngineSrc = fs.readFileSync(path.resolve('src/game/engine/GameEngine.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

  // Test 1: New world with no mods — verify non-blocking init ordering & vanilla baseline
  {
    const initialDiag = createInitialStartupDiagnostics('vanilla', true);
    assert.equal(initialDiag.renderer, 'INITIALIZING');
    assert.equal(initialDiag.scene, 'INITIALIZING');
    assert.equal(initialDiag.camera, 'INITIALIZING');
    assert.equal(initialDiag.world, 'INITIALIZING');
    assert.equal(initialDiag.player, 'INITIALIZING');
    assert.equal(initialDiag.chunks, 'INITIALIZING');
    assert.equal(initialDiag.mods, 'PENDING');
    assert.equal(initialDiag.gameLoop, 'STOPPED');
    assert.equal(initialDiag.frameCount, 0);
    assert.equal(createInitialStartupDiagnostics('modded', true).mods, 'INITIALIZING');

    const ensureBody = gameEngineSrc.slice(
      gameEngineSrc.indexOf('private async ensureWorldRuntimeLoaded('),
      gameEngineSrc.indexOf('private reconcileLoadedSaveModContent('),
    );
    const asyncModBody = gameEngineSrc.slice(
      gameEngineSrc.indexOf('private scheduleAsyncModInitialization('),
      gameEngineSrc.indexOf('public unloadWorld('),
    );
    const ensureSteps = [
      'Step 1: Creating WebGL renderer',
      'Step 2: Creating 3D scene & lighting',
      'Step 3: Creating camera',
      'Step 4: Creating player character',
      'Step 5: Creating core world & spawn chunk',
      'Step 6: Rendering first frame',
      'Step 7: Starting game loop',
    ];
    let prevPos = -1;
    for (const marker of ensureSteps) {
      const idx = ensureBody.indexOf(marker);
      assert(idx > prevPos, `Startup step "${marker}" must appear in strict sequence in ensureWorldRuntimeLoaded`);
      prevPos = idx;
    }

    const asyncSteps = [
      'Step 9: Initializing mods asynchronously',
      'Step 10: Loading mod assets asynchronously',
      'Step 11: Processing mod entities & events',
      'Step 12: Processing mod spawns',
    ];
    prevPos = -1;
    for (const marker of asyncSteps) {
      const idx = asyncModBody.indexOf(marker);
      assert(idx > prevPos, `Startup step "${marker}" must appear in strict sequence in scheduleAsyncModInitialization`);
      prevPos = idx;
    }

    for (const entryName of ['loadFromSlot', 'createNewWorld', 'startMultiplayerWorld']) {
      const start = gameEngineSrc.indexOf(`public async ${entryName}(`);
      const nextPub = gameEngineSrc.indexOf('\n  public ', start + 30);
      const entryBody = gameEngineSrc.slice(start, nextPub > start ? nextPub : start + 12000);
      const iEnsure = entryBody.indexOf('this.ensureWorldRuntimeLoaded(');
      const iStep8 = entryBody.indexOf('Step 8: Playable world displayed');
      const iAsyncMod = entryBody.indexOf('this.scheduleAsyncModInitialization(');
      assert(
        iEnsure > 0 && iStep8 > iEnsure && iAsyncMod > iStep8,
        `${entryName} must complete Steps 1-7 -> Step 8 Playable world displayed -> scheduleAsyncModInitialization`,
      );
    }

    clearModRuntime(modManager);
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(0, 4);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test1', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-test1', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    h.combat.update(0.016, 0.016, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);
    assert.equal(h.spawner.getRuntimeDebugSummary().totalRules, 0);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Test 1] PASS: New world with no mods starts cleanly in strict step order with 0 errors');
  }

  // Test 2: Existing normal save world — save migration & malformed mod state sanitization
  {
    const corruptedSave = {
      version: 6,
      meta: {
        slotId: 'slot_1',
        worldName: 'Test Save',
        savedAt: Date.now(),
        playTimeSeconds: 120,
      },
      player: {
        position: { x: 0, y: 2, z: 4 },
        rotation: { yaw: 0, cameraYaw: 0, cameraPitch: 0.25 },
      },
      inventory: {
        capacity: 24,
        slots: [],
      },
      world: {
        worldSeed: 424242,
        modSpawnState: {
          collectedKeys: ['p_a', 123 as unknown as string],
          perPlayerCollectedKeys: [],
          oneTimeTriggeredKeys: ['r_1'],
          defeatedKeys: ['m_a', null as unknown as string],
          respawnTimers: { ok_rule: 120, bad_rule: Number.NaN, neg: -5 },
          instances: [
            {
              instanceId: 'inst_ok',
              modId: 'skyreach.relics',
              spawnId: 'sentinel_ridge_patrol',
              contentId: 'ridge_sentinel',
              contentType: 'monster',
              x: 58,
              y: -126,
              z: 132,
              scaleX: 1,
              scaleY: 1,
              scaleZ: 1,
            },
            {
              instanceId: 'inst_nan',
              modId: 'skyreach.relics',
              spawnId: 'bad_nan',
              contentId: 'ridge_sentinel',
              x: Number.NaN,
              y: 0,
              z: 0,
            },
          ],
        },
        modEventState: {
          version: 1,
          worldFlags: { flagA: true, flagBad: 'nope' as unknown as boolean },
          executedWorldEvents: { ev_1: 1, bad_ev: Number.NaN },
          executedPlayerWorldEvents: {},
          executionCounts: { ev_1: 1 },
          cooldowns: { ev_1: 1000, bad_cd: Number.POSITIVE_INFINITY },
          processedInstanceIds: ['inst_1', null as unknown as string],
          firstSpawnPlayers: ['p1'],
          pendingRewards: [
            {
              id: 'rew_ok',
              modId: 'skyreach.relics',
              eventId: 'ridge_arrival',
              fullEventId: 'skyreach.relics:ridge_arrival',
              playerScopeId: 'p1',
              worldId: 'w-save',
              items: [{ itemId: 'skyreach.relics:relic_shard', count: 2 }, { itemId: '', count: Number.NaN }],
              createdAt: 1234,
              attempts: 0,
            },
            { id: '', broken: true },
          ],
        },
      },
      playerModEventState: {
        version: 1,
        executedPlayerEvents: { ev_1: 1, bad: Number.NaN },
        executedPlayerWorldEvents: {},
        playerCooldowns: { cd_1: 500, bad: -1 },
        unlockedAchievements: {
          ach_ok: { achievementId: 'ach_ok', modId: 'skyreach.relics', unlockedAt: 100 },
          ach_bad: 'invalid',
        },
        pendingRewards: [],
      },
    } as unknown as SaveGameData;

    const migratedRes = migrateSaveData(corruptedSave);
    assert(migratedRes, 'migrateSaveData should return migrated save data');
    const migrated = migratedRes.data;
    assert.deepEqual(migrated.world.modSpawnState?.respawnTimers, { ok_rule: 120 });
    assert.deepEqual(migrated.world.modSpawnState?.collectedKeys, ['p_a']);
    assert.deepEqual(migrated.world.modSpawnState?.defeatedKeys, ['m_a']);
    assert.equal(migrated.world.modSpawnState?.instances.length, 1);
    assert.equal(migrated.world.modSpawnState?.instances[0].y, -126);
    assert.deepEqual(migrated.world.modEventState?.worldFlags, { flagA: true });
    assert.deepEqual(migrated.world.modEventState?.cooldowns, { ev_1: 1000 });
    assert.deepEqual(migrated.world.modEventState?.processedInstanceIds, ['inst_1']);
    assert.equal(migrated.world.modEventState?.pendingRewards.length, 1);
    assert.equal(migrated.world.modEventState?.pendingRewards[0].items.length, 1);
    assert.deepEqual(migrated.playerModEventState?.executedPlayerEvents, { ev_1: 1 });
    assert.equal(Object.keys(migrated.playerModEventState?.unlockedAchievements ?? {}).length, 1);

    clearModRuntime(modManager);
    const h = createRuntimeHarness(modManager);
    h.spawner.restoreSaveState(migrated.world.modSpawnState, migrated.world.worldSeed, 'w-save');
    h.spawner.initializeForWorld({ worldSeed: migrated.world.worldSeed, worldId: 'w-save', lifecycle: 'world_load', isRemoteClient: false });
    h.eventManager.initializeForWorld({
      worldId: 'w-save',
      lifecycle: 'world_load',
      localPlayerId: 'p1',
      isMultiplayer: false,
      isHost: true,
      savedWorldState: migrated.world.modEventState,
    });
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Test 2] PASS: Existing normal save world migrates & sanitizes malformed mod state safely');
  }

  // Test 3: Skyreach Relics installed, disabled (vanilla world mode)
  {
    const modId = 'skyreach.relics';
    await activateSingleModFromArchive(
      modId,
      makeSkyreachModFiles({
        modId,
        includeSpawns: true,
        spawnEnabled: true,
        withQuestCondition: true,
        includeAssets: true,
      }),
      false,
    );
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test3', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-test3', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    assert.equal(modManager.getSnapshot().activeModIds.length, 0);
    assert.equal(h.spawner.getRuntimeDebugSummary().totalRules, 0);
    assert.equal(h.notifications.length, 0);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Test 3] PASS: Skyreach Relics installed but disabled leaves world completely clean');
  }

  // Test 4: Skyreach Relics enabled — verify non-blocking GameEngine flow & full mod boot
  {
    const createNewWorldStart = gameEngineSrc.indexOf('public async createNewWorld(');
    const createNewWorldEnd = gameEngineSrc.indexOf('public async startMultiplayerWorld(', createNewWorldStart);
    const createNewWorldBody = gameEngineSrc.slice(createNewWorldStart, createNewWorldEnd);
    const ensureIdx = createNewWorldBody.indexOf('this.ensureWorldRuntimeLoaded(');
    const playingIdx = createNewWorldBody.indexOf("this.setPhase('playing')");
    const asyncModIdx = createNewWorldBody.indexOf('this.scheduleAsyncModInitialization(');
    assert(ensureIdx > 0 && playingIdx > ensureIdx && asyncModIdx > playingIdx,
      'createNewWorld must display playable world BEFORE calling scheduleAsyncModInitialization');

    const modId = 'skyreach.relics';
    await activateSingleModFromArchive(
      modId,
      makeSkyreachModFiles({
        modId,
        includeSpawns: true,
        spawnEnabled: true,
        withQuestCondition: true,
        includeAssets: true,
      }),
      true,
    );
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test4', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-test4', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    assert.equal(modManager.getSnapshot().activeModIds.includes(modId), true);
    assert.equal(h.notifications.includes('Skyreach winds stir.'), true);
    assert.equal(h.spawner.getRuntimeDebugSummary().totalRules, 1);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Test 4] PASS: Skyreach Relics enabled boots asynchronously after Step 8 playing state with 0 errors');
  }

  // Test 5: Skyreach Relics with spawns disabled
  {
    const modId = 'skyreach.relics';
    await activateSingleModFromArchive(
      modId,
      makeSkyreachModFiles({
        modId,
        includeSpawns: true,
        spawnEnabled: false,
        withQuestCondition: true,
        includeAssets: true,
      }),
      true,
    );
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test5', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-test5', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);

    const summary = h.spawner.getRuntimeDebugSummary();
    assert.equal(summary.totalRules, 1);
    assert.equal(summary.disabledCount, 1);
    assert.equal(summary.spawnedCount, 0);
    assert.equal(h.notifications.includes('Skyreach winds stir.'), true);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Test 5] PASS: Skyreach Relics with spawns disabled runs events cleanly & skips spawns');
  }

  // Test 6: Skyreach Relics registry-only (no 3D assets, no spawns)
  {
    const modId = 'skyreach.relics';
    await activateSingleModFromArchive(
      modId,
      makeSkyreachModFiles({
        modId,
        includeSpawns: false,
        spawnEnabled: false,
        withQuestCondition: false,
        includeAssets: false,
      }),
      true,
    );
    const h = createRuntimeHarness(modManager);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test6', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-test6', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    assert.equal(h.spawner.getRuntimeDebugSummary().totalRules, 0);
    assert.equal(modManager.getContentStore().getAllModItems().length >= 1, true);
    assert.equal(modManager.getContentStore().getAllModWeaponStats().length >= 1, true);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Test 6] PASS: Skyreach Relics registry-only registers items/weapons cleanly without assets or spawns');
  }

  // Test 7: Skyreach Relics with assets + cyclic material/animation parent guard + finite bounds
  {
    const loggedWarnings: string[] = [];
    setExternalWoa3dAssetLogger((msg) => loggedWarnings.push(msg));
    setExternalModMaterialProvider((ref) => {
      if (ref === 'cycle_mod:mat_a') {
        return { id: 'mat_a', color: '#88ccff', extends: 'cycle_mod:mat_b' } as unknown as ReturnType<NonNullable<Parameters<typeof setExternalModMaterialProvider>[0]>>;
      }
      if (ref === 'cycle_mod:mat_b') {
        return { id: 'mat_b', roughness: 0.4, parentMaterialId: 'cycle_mod:mat_a' } as unknown as ReturnType<NonNullable<Parameters<typeof setExternalModMaterialProvider>[0]>>;
      }
      return undefined;
    });
    setExternalModAnimationProvider((ref) => {
      if (ref === 'cycle_mod:anim_a') return { id: 'anim_a', extends: 'cycle_mod:anim_b' };
      if (ref === 'cycle_mod:anim_b') return { id: 'anim_b', parentAnimationId: 'cycle_mod:anim_a' };
      return undefined;
    });

    const cyclicBuild = buildGroupFromWoa3dModel(
      {
        id: 'cyclic_blade',
        modId: 'cycle_mod',
        canonicalRef: 'cycle_mod://assets/models/cyclic_blade.woa3d',
        relativePath: 'assets/models/cyclic_blade.woa3d',
        category: 'models',
        type: '3d-model',
        modCategory: 'models',
        canonicalCategory: 'models',
        schemaVersion: 2,
        name: 'Cyclic Blade',
        sizeBytes: 128,
        raw: {
          format: 'woa3d',
          version: 1,
          category: 'weapons',
          animation: 'cycle_mod:anim_a',
          parts: [
            {
              type: 'box',
              size: [0.2, 1.0, 0.1],
              position: [0, 0.5, 0],
              material: 'cycle_mod:mat_a',
            },
            {
              type: 'box',
              size: [0.2, 0.2, 0.2],
              position: [Number.NaN, 1, Number.POSITIVE_INFINITY],
              scale: [0, -2, Number.NaN],
            },
          ],
        },
      },
      { categoryHint: 'weapons' },
    );
    assert(cyclicBuild.group.children.length >= 1);
    for (const child of cyclicBuild.group.children) {
      assert(
        Number.isFinite(child.position.x) &&
          Number.isFinite(child.position.y) &&
          Number.isFinite(child.position.z) &&
          Number.isFinite(child.scale.x),
        'All built model meshes must have finite position and scale',
      );
    }
    assert(loggedWarnings.some((m) => m.includes('Cyclic material reference') || m.includes('Cyclic animation reference')),
      'Cycle guard must break recursive material/animation loop cleanly and log warning');

    const rootAttach = new THREE.Group();
    const disposables: Array<{ dispose: () => void }> = [];
    attachExternalModelByPath(rootAttach, 'cycle_mod://assets/models/missing.woa3d', disposables, {
      categoryHint: 'weapons',
    });
    assert(Number.isFinite(rootAttach.position.x) && Number.isFinite(rootAttach.scale.x));
    setExternalModMaterialProvider(null);
    setExternalModAnimationProvider(null);
    setExternalWoa3dAssetLogger(null);
    console.log('[Test 7] PASS: Assets, cyclic material/animation guards, and finite transform validation work safely');
  }

  // Test 8: Intentional invalid model & texture fail
  {
    const modId = 'skyreach.relics';
    await activateSingleModFromArchive(
      modId,
      makeSkyreachModFiles({
        modId,
        includeSpawns: true,
        spawnEnabled: true,
        withQuestCondition: false,
        includeAssets: true,
        omitMonsterModel: true,
        includeBadAsset: true,
      }),
      true,
    );
    const missingDesc = resolveExternalWoa3dModel(`${modId}://assets/models/missing_sentinel.woa3d`);
    assert.equal(missingDesc, undefined);
    const built = buildGroupFromWoa3dModel(missingDesc, { categoryHint: 'monsters' });
    assert(built.group.children.length >= 1, 'Missing model must generate visible procedural fallback group');

    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test8', lifecycle: 'new_world', isRemoteClient: false });
    h.spawner.update(0.016, 0.016);
    h.combat.update(0.016, 0.016, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);
    const summaryD = h.spawner.getRuntimeDebugSummary();
    assert.equal(summaryD.failedCount, 1);
    assert(summaryD.rules[0].error?.includes('missing_sentinel.woa3d'));
    console.log('[Test 8] PASS: Invalid model/texture isolated with fallback mesh while renderer/world continue');
  }

  // Test 9: Conditional spawn sentinel_ridge_patrol at X=58, Y=-126, Z=132
  {
    const modId = 'skyreach.relics';
    await activateSingleModFromArchive(
      modId,
      makeSkyreachModFiles({
        modId,
        includeSpawns: true,
        spawnEnabled: true,
        withQuestCondition: true,
        includeAssets: true,
        spawnX: 58,
        spawnY: -126,
        spawnZ: 132,
      }),
      true,
    );
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test9', lifecycle: 'new_world', isRemoteClient: false });
    h.spawner.update(0.016, 0.016);

    const pendingSummary = h.spawner.getRuntimeDebugSummary();
    assert.equal(pendingSummary.pendingConditionCount, 1);
    assert.equal(pendingSummary.rules[0].spawnId, 'sentinel_ridge_patrol');
    assert.equal(pendingSummary.rules[0].status, 'pending_condition');
    assert.deepEqual(pendingSummary.rules[0].coords, { x: 58, y: -126, z: 132 });

    const initialPlayerY = h.playerPos.y;
    h.questStatuses.set('ridge_unlock_quest', 'active');
    h.spawner.update(0.1, 0.1);

    const activeSummary = h.spawner.getRuntimeDebugSummary();
    assert.equal(activeSummary.spawnedCount, 1);
    const enemy = h.combat.enemies.find((e) => e.id === `${modId}:spawn_sentinel_ridge_patrol#0`);
    assert(enemy, 'sentinel_ridge_patrol should spawn in CombatManager on condition trigger');
    assert.equal(enemy.homePosition.x, 58);
    assert.equal(enemy.homePosition.z, 132);
    assert.equal(enemy.position.x, 58);
    assert.equal(enemy.position.y, -126);
    assert.equal(enemy.position.z, 132);

    h.combat.update(0.016, 0.1, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);
    assert(
      Number.isFinite(enemy.position.x) &&
        Number.isFinite(enemy.position.y) &&
        Number.isFinite(enemy.position.z) &&
        Number.isFinite(enemy.rig.root.scale.x),
    );
    assert.equal(h.playerPos.y, initialPlayerY);
    console.log('[Test 9] PASS: Conditional spawn sentinel_ridge_patrol at (58, -126, 132) materializes safely');
  }

  // Test 10: Failure isolation, PostProcessing bypass latch, WebGL context recovery, & Safe Mode UI
  {
    const modId = 'skyreach.relics';
    const files = makeSkyreachModFiles({
      modId,
      includeSpawns: true,
      spawnEnabled: true,
      withQuestCondition: false,
      includeAssets: true,
    });
    files.push({
      name: 'spawns/bad_pickup.json',
      content: JSON.stringify({
        id: 'bad_pickup',
        enabled: true,
        contentType: 'item',
        targetId: 'relic_shard',
        spawnMode: 'fixed',
        count: 1,
        position: { x: 4, y: 2, z: 4 },
      }),
    });
    await activateSingleModFromArchive(modId, files, true);
    const h = createRuntimeHarness(modManager, { throwOnPickupSpawn: true });
    h.addChunkAt(4, 4);
    h.addChunkAt(58, 132);

    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-test10', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-test10', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    h.combat.registerModEnemyBlueprint({
      id: `${modId}:nan_guard`,
      archetypeId: 'stone_sentinel',
      x: Number.NaN,
      y: Number.POSITIVE_INFINITY,
      z: 10,
      seed: 123,
      scaleX: Number.NaN,
    });
    h.combat.update(0.016, 0.016, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);

    const summary = h.spawner.getRuntimeDebugSummary();
    assert.equal(summary.rules.find((r) => r.spawnId === 'bad_pickup')?.status, 'failed');
    assert.equal(summary.rules.find((r) => r.spawnId === 'sentinel_ridge_patrol')?.status, 'spawned');
    assert(modManager.getRuntimeErrors(modId).length > 0);
    assert.equal(modManager.getSnapshot().mods[0].lifecycleState, 'partiallyReady');

    // Verify GameEngine recovery & isolation wiring
    assert(gameEngineSrc.includes('this.postProcessingDisabled = true'), 'PostProcessing failure must latch bypass');
    assert(gameEngineSrc.includes("addEventListener('webglcontextlost', this.handleContextLost)"), 'Must handle webglcontextlost');
    assert(gameEngineSrc.includes("addEventListener('webglcontextrestored', this.handleContextRestored)"), 'Must handle webglcontextrestored');
    assert(appSrc.includes('WorldLoadFailedOverlay'), 'App must render WorldLoadFailedOverlay recovery UI');
    assert(appSrc.includes('StartupDiagnosticsOverlay'), 'App must render StartupDiagnosticsOverlay');
    assert(appSrc.includes('handleLoadFailedWorldWithoutMods'), 'App must support safe-mode Start world without mods retry');
    console.log('[Test 10] PASS: Failure isolation, PostProcessing bypass, WebGL context recovery, & Safe Mode verified');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
