import assert from 'node:assert/strict';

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
import { buildGroupFromWoa3dModel, resolveExternalWoa3dModel } from './src/game/mods/Woa3dModelBuilder';
import { ItemManager } from './src/game/inventory/ItemManager';
import { BuildingManager } from './src/game/building/BuildingManager';
import { NPCManager } from './src/game/npc/NPCManager';
import { CombatManager } from './src/game/combat/CombatManager';
import { WildlifeManager } from './src/game/wildlife/WildlifeManager';
import { createProceduralTextures } from './src/game/world/textures';
import { worldToChunkCoords, toChunkKey } from './src/game/world/ChunkManager';
import { groundHeightAt } from './src/game/math/noise';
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
  opts?: { throwOnPickupSpawn?: boolean },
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
    showNotification: () => {
      if (opts?.throwOnPickupSpawn) {
        throw new Error('Simulated event notification failure');
      }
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
    spawner,
    eventManager,
    pickups,
    questStatuses,
    dialogueFlags,
    playerPos,
    addChunkAt,
  };
}

function makeTestModFiles(options: {
  modId: string;
  spawnEnabled: boolean;
  withQuestCondition: boolean;
  omitMonsterModel?: boolean;
  includeBadAsset?: boolean;
  spawnX?: number;
  spawnY?: number;
  spawnZ?: number;
}): Array<{ name: string; content: string }> {
  const {
    modId,
    spawnEnabled,
    withQuestCondition,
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
        name: 'Aether Ridge Relics',
        version: '1.0.0',
        author: 'Test Author',
        description: 'Verification mod covering negative-Y spawns, pending conditions, and models',
        supportedGameVersion: CURRENT_GAME_VERSION,
        modApiVersion: MOD_API_VERSION,
        schemaVersion: 2,
        multiplayerCompatibility: 'optional',
        modTypes: ['items', 'weapons', 'monsters', 'spawns', 'events'],
        categories: ['items', 'weapons', 'monsters', 'spawns', 'events'],
        dependencies: [],
        loadPriority: 10,
      }),
    },
    {
      name: 'items/relic_shard.json',
      content: JSON.stringify({
        id: 'relic_shard',
        name: 'Aether Shard',
        category: 'misc',
        stackSize: 16,
        description: 'A humming crystal shard.',
      }),
    },
    {
      name: 'weapons/ridge_blade.json',
      content: JSON.stringify({
        id: 'ridge_blade',
        name: 'Ridge Blade',
        damage: 34,
        range: 2.8,
        cooldown: 0.42,
        modelPath: `${modId}://assets/models/ridge_blade.woa3d`,
      }),
    },
    {
      name: 'monsters/ridge_sentinel.json',
      content: JSON.stringify({
        id: 'ridge_sentinel',
        name: 'Ridge Sentinel',
        archetype: 'stone_sentinel',
        maxHp: 220,
        damage: 24,
        speed: 3.1,
        ...(omitMonsterModel ? { modelPath: `${modId}://assets/models/missing_sentinel.woa3d` } : {}),
      }),
    },
    {
      name: 'spawns/ridge_patrol.json',
      content: JSON.stringify({
        id: 'ridge_patrol',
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
    },
    {
      name: 'events/ridge_arrival.json',
      content: JSON.stringify({
        id: 'ridge_arrival',
        trigger: { type: 'world_enter' },
        executionMode: 'once_per_world',
        actions: [{ type: 'show_notification', message: 'Aether winds stir.' }],
      }),
    },
  ];

  if (!omitMonsterModel) {
    files.push({
      name: 'assets/models/ridge_blade.woa3d',
      content: JSON.stringify({
        format: 'woa3d',
        version: 1,
        category: 'weapons',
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
        category: 'weapons',
        texture: `${modId}://assets/textures/nonexistent.png`,
        parts: [
          { type: 'box', size: [0.12, 0.9, 0.08], position: [0, 0.45, 0], color: '#7fc8f8' },
        ],
      }),
    });
  }

  return files;
}

async function activateSingleModFromArchive(modId: string, files: Array<{ name: string; content: string }>) {
  const bytes = buildStoredZip(files);
  const rawMod = await rawEntryFromWoamodBytes(`${modId}.woamod`, bytes);
  const cfg: ModStateConfig = {
    version: 1,
    enabledByModId: { [modId]: true },
    priorityByModId: { [modId]: 0 },
  };
  const disc = validateDiscoveredMods([rawMod], cfg, CURRENT_GAME_VERSION);
  assert.equal(disc.records.length, 1);
  assert.equal(disc.records[0].status, 'ready', `Discovery failed: ${JSON.stringify(disc.records[0].diagnostics)}`);

  const modManager = ModManager.getInstance();
  modManager.getAssetResolver().clear();
  modManager.registry.unloadAll();
  (modManager as unknown as { runtimeErrorsByModId: Map<string, unknown[]> }).runtimeErrorsByModId.clear();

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

  const snapRef = modManager.getSnapshot() as unknown as {
    mods: typeof disc.records;
    activeModIds: string[];
    loadOrder: string[];
    initialized: boolean;
  };
  disc.records[0].lifecycleState = 'ready';
  snapRef.mods = disc.records;
  snapRef.activeModIds = [modId];
  snapRef.loadOrder = [modId];
  snapRef.initialized = true;
  return modManager;
}

async function main() {
  const modManager = ModManager.getInstance();

  // Scenario A: Vanilla world (no mods)
  {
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

    const h = createRuntimeHarness(modManager);
    h.addChunkAt(0, 4);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-a', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-a', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    h.combat.update(0.016, 0.016, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);
    assert.equal(h.spawner.getRuntimeDebugSummary().totalRules, 0);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Scenario A] PASS: Vanilla world initialized cleanly with 0 mod errors');
  }

  // Scenario B: Valid .woamod with pending_condition spawn at x=58, y=-126, z=132
  {
    const modId = 'test.aether_relics_b';
    await activateSingleModFromArchive(
      modId,
      makeTestModFiles({ modId, spawnEnabled: true, withQuestCondition: true, spawnX: 58, spawnY: -126, spawnZ: 132 }),
    );
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-b', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-b', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
    h.spawner.update(0.016, 0.016);
    h.combat.update(0.016, 0.016, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);

    const summary = h.spawner.getRuntimeDebugSummary();
    assert.equal(summary.totalRules, 1);
    assert.equal(summary.pendingConditionCount, 1);
    assert.equal(summary.failedCount, 0);
    assert.equal(summary.rules[0].status, 'pending_condition');
    assert.deepEqual(summary.rules[0].coords, { x: 58, y: -126, z: 132 });
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Scenario B] PASS: pending_condition spawn at (58, -126, 132) isolated cleanly with 0 errors');
  }

  // Scenario C: Mod enabled, optional spawn disabled
  {
    const modId = 'test.aether_relics_c';
    await activateSingleModFromArchive(
      modId,
      makeTestModFiles({ modId, spawnEnabled: false, withQuestCondition: true }),
    );
    const h = createRuntimeHarness(modManager);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-c', lifecycle: 'new_world', isRemoteClient: false });
    h.spawner.update(0.016, 0.016);

    const summary = h.spawner.getRuntimeDebugSummary();
    assert.equal(summary.totalRules, 1);
    assert.equal(summary.disabledCount, 1);
    assert.equal(summary.spawnedCount, 0);
    assert.equal(modManager.getRuntimeErrors().length, 0);
    console.log('[Scenario C] PASS: Mod with disabled optional spawn initialized cleanly');
  }

  // Scenario D: Missing monster model & broken texture -> fallback group & no uncaught throw
  {
    const modId = 'test.aether_relics_d';
    await activateSingleModFromArchive(
      modId,
      makeTestModFiles({
        modId,
        spawnEnabled: true,
        withQuestCondition: false,
        omitMonsterModel: true,
        includeBadAsset: true,
      }),
    );
    const missingDesc = resolveExternalWoa3dModel(`${modId}://assets/models/missing_sentinel.woa3d`);
    assert.equal(missingDesc, undefined);
    const built = buildGroupFromWoa3dModel(missingDesc, { categoryHint: 'monsters' });
    assert(built.group.children.length >= 1, 'Missing model must generate visible procedural fallback group');

    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-d', lifecycle: 'new_world', isRemoteClient: false });
    h.spawner.update(0.016, 0.016);
    h.combat.update(0.016, 0.016, h.playerPos, new THREE.PerspectiveCamera(), () => [], () => false);
    const summaryD = h.spawner.getRuntimeDebugSummary();
    assert.equal(summaryD.failedCount, 1);
    assert(summaryD.rules[0].error?.includes('missing_sentinel.woa3d'));
    console.log('[Scenario D] PASS: Missing model isolated to spawn rule & world simulation stayed alive');
  }

  // Scenario E: Active negative-Y spawn (x=58, y=-126, z=132) materializes safely & stays finite
  {
    const modId = 'test.aether_relics_e';
    await activateSingleModFromArchive(
      modId,
      makeTestModFiles({
        modId,
        spawnEnabled: true,
        withQuestCondition: true,
        spawnX: 58,
        spawnY: -126,
        spawnZ: 132,
      }),
    );
    const h = createRuntimeHarness(modManager);
    h.addChunkAt(58, 132);
    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-e', lifecycle: 'new_world', isRemoteClient: false });
    assert.equal(h.spawner.getRuntimeDebugSummary().pendingConditionCount, 1);

    h.questStatuses.set('ridge_unlock_quest', 'active');
    h.spawner.update(0.1, 0.1);

    const summary = h.spawner.getRuntimeDebugSummary();
    assert.equal(summary.spawnedCount, 1);
    assert.deepEqual(summary.rules[0].coords, { x: 58, y: -126, z: 132 });
    const enemy = h.combat.enemies.find((e) => e.id === `${modId}:spawn_ridge_patrol#0`);
    assert(enemy, 'Spawned monster should exist in CombatManager');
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
        Number.isFinite(enemy.rig.root.scale.x) &&
        Number.isFinite(h.playerPos.y),
    );
    console.log('[Scenario E] PASS: Active negative-Y (58, -126, 132) spawn materialized with finite transforms');
  }

  // Scenario F: Mod spawner/combat exception isolation preserves base runtime
  {
    const modId = 'test.aether_relics_f';
    const files = makeTestModFiles({
      modId,
      spawnEnabled: true,
      withQuestCondition: false,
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
    await activateSingleModFromArchive(modId, files);
    const h = createRuntimeHarness(modManager, { throwOnPickupSpawn: true });
    h.addChunkAt(4, 4);
    h.addChunkAt(58, 132);

    h.spawner.initializeForWorld({ worldSeed: h.seed, worldId: 'w-f', lifecycle: 'new_world', isRemoteClient: false });
    h.eventManager.initializeForWorld({ worldId: 'w-f', lifecycle: 'new_world', localPlayerId: 'p1', isMultiplayer: false, isHost: true });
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
    const badRule = summary.rules.find((r) => r.spawnId === 'bad_pickup');
    const goodRule = summary.rules.find((r) => r.spawnId === 'ridge_patrol');
    assert.equal(badRule?.status, 'failed');
    assert.equal(goodRule?.status, 'spawned');
    assert(modManager.getRuntimeErrors(modId).length > 0, 'Runtime error should be recorded on failing mod');
    assert.equal(modManager.getSnapshot().mods[0].lifecycleState, 'partiallyReady');
    console.log('[Scenario F] PASS: Runtime exceptions isolated per-rule & per-entity without crashing simulation');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
