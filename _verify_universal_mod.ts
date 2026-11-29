import assert from 'node:assert/strict';
import * as THREE from 'three';

// ---------- Minimal headless browser/Three.js shims ----------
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
    addEventListener: () => {},
    removeEventListener: () => {},
    visibilityState: 'visible',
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
    addEventListener: () => {},
    removeEventListener: () => {},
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
  MOD_API_VERSION,
  type ModStateConfig,
} from './src/game/mods/modTypes';
import {
  extractWoamodEntryBytes,
  parseWoamodZipDirectory,
  validateWoamodArchiveBytes,
} from './src/game/mods/WoamodPackageValidator';
import { ModManager } from './src/game/mods/ModManager';
import { ModEventManager, type ModEventBridge } from './src/game/mods/ModEventManager';
import { ModPlayerEventStore } from './src/game/mods/ModPlayerEventStore';
import { ModWorldSpawner } from './src/game/mods/ModWorldSpawner';
import {
  buildGroupFromWoa3dModel,
  resolveExternalWoa3dModel,
  updateModModelAnimations,
} from './src/game/mods/Woa3dModelBuilder';
import { sanitizeModEventDefinition } from './src/game/mods/ModEventConfig';
import type { ModDiagnostic } from './src/game/mods/modTypes';
import { rollModEntityLoot } from './src/game/mods/modLootRoller';
import { ItemManager } from './src/game/inventory/ItemManager';
import { InventoryManager } from './src/game/inventory/InventoryManager';
import { CraftingManager } from './src/game/inventory/CraftingManager';
import { CombatManager } from './src/game/combat/CombatManager';
import { ModDataWeapon } from './src/game/combat/weapons/WeaponRegistry';
import { WildlifeManager } from './src/game/wildlife/WildlifeManager';
import { NPCManager } from './src/game/npc/NPCManager';
import { BUILDING_BLUEPRINTS, getBlueprintById } from './src/game/building/buildingCatalog';
import { BuildingManager } from './src/game/building/BuildingManager';
import { AudioManager } from './src/game/audio/AudioManager';
import { createProceduralTextures } from './src/game/world/textures';
import { worldToChunkCoords, toChunkKey } from './src/game/world/ChunkManager';
import { groundHeightAt } from './src/game/math/noise';
import type { RawDiscoveredModEntry, RawModAssetFile, RawModContentFile } from './src/utils/platformExit';
import type { BiomeType, NpcRoutinePeriod, WeatherState } from './src/game/types';
import type { WorldInteractable } from './src/game/world/WorldManager';
import type { QuestStatus } from './src/game/quest/questTypes';

// ---------- Store-method ZIP builder ----------
const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(files: Record<string, string | Uint8Array>): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  const entries = Object.entries(files);
  for (const [rawPath, content] of entries) {
    const name = enc.encode(rawPath.replace(/\\/g, '/'));
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const sum = crc32(data);

    const lh = new Uint8Array(30 + name.length + data.length);
    const ldv = new DataView(lh.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint32(14, sum, true);
    ldv.setUint32(18, data.length, true);
    ldv.setUint32(22, data.length, true);
    ldv.setUint16(26, name.length, true);
    lh.set(name, 30);
    lh.set(data, 30 + name.length);
    locals.push(lh);

    const ch = new Uint8Array(46 + name.length);
    const cdv = new DataView(ch.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint32(16, sum, true);
    cdv.setUint32(20, data.length, true);
    cdv.setUint32(24, data.length, true);
    cdv.setUint16(28, name.length, true);
    cdv.setUint32(42, offset, true);
    ch.set(name, 46);
    centrals.push(ch);

    offset += lh.length;
  }

  const cdSize = centrals.reduce((acc, c) => acc + c.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, cdSize, true);
  edv.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + eocd.length);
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

const TINY_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
  0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

const TINY_WAV = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x26, 0x00, 0x00, 0x00,
  0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20,
  0x10, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
  0x44, 0xac, 0x00, 0x00, 0x88, 0x58, 0x01, 0x00,
  0x02, 0x00, 0x10, 0x00, 0x64, 0x61, 0x74, 0x61,
  0x02, 0x00, 0x00, 0x00, 0x00, 0x00,
]);

const MOD_CONTENT_FOLDERS = new Set([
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
  'decorations',
  'spawns',
  'quests',
  'dialogues',
  'dialogue',
  'loot_tables',
  'sounds',
  'music',
  'textures',
  'materials',
  'animations',
  'biomes',
  'magic_spells',
  'localization',
  'events',
]);

async function rawEntryFromWoamodBytes(
  sourceId: string,
  bytes: Uint8Array,
): Promise<{
  entry: RawDiscoveredModEntry;
  assetsMap: Map<string, Uint8Array>;
}> {
  const { entries } = parseWoamodZipDirectory(bytes);
  const decoder = new TextDecoder('utf-8');
  const folderSet = new Set<string>();
  const contentFiles: RawModContentFile[] = [];
  const assetFiles: RawModAssetFile[] = [];
  const assetsMap = new Map<string, Uint8Array>();
  let manifestRaw: string | null = null;

  for (const entry of entries) {
    if (entry.isDir) continue;
    const rel = entry.name.replace(/^\/+/, '');
    const parts = rel.split('/');
    const top = parts[0].toLowerCase();
    const second = top === 'assets' && parts[1] ? parts[1].toLowerCase() : null;
    const extIdx = rel.lastIndexOf('.');
    const ext = extIdx >= 0 ? rel.slice(extIdx).toLowerCase() : '';
    if (parts.length > 1) folderSet.add(top);
    if (second) folderSet.add(second);

    if (rel === 'mod.json') {
      manifestRaw = decoder.decode(await extractWoamodEntryBytes(bytes, entry));
      continue;
    }

    const contentCat = MOD_CONTENT_FOLDERS.has(top)
      ? top
      : second && MOD_CONTENT_FOLDERS.has(second)
        ? second
        : ext === '.json' && second && second !== 'models'
          ? second
          : ext === '.json' && parts.length > 1 && top !== 'assets' && top !== 'models'
            ? top
            : null;

    const extracted = await extractWoamodEntryBytes(bytes, entry);
    if (contentCat && ext === '.json') {
      contentFiles.push({
        category: contentCat,
        relativePath: rel,
        rawText: decoder.decode(extracted),
      });
    } else {
      const category = second ?? top;
      const asset: RawModAssetFile = {
        category,
        relativePath: rel,
        sizeBytes: entry.uncompressedSize,
      };
      if (ext === '.woa3d') {
        asset.rawText = decoder.decode(extracted);
      }
      assetFiles.push(asset);
      assetsMap.set(rel, extracted);
    }
  }

  return {
    entry: {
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
    },
    assetsMap,
  };
}

function createDesktopBridge(
  entries: RawDiscoveredModEntry[],
  assetsBySource: Map<string, Map<string, Uint8Array>>,
) {
  let state: ModStateConfig = {
    version: 1,
    enabledByModId: {},
    priorityByModId: {},
  };
  (globalThis.window as unknown as Record<string, unknown>).desktopApp = {
    isDesktop: true,
    platform: 'win32',
    modStorage: {
      getInfo: async () => ({
        ok: true,
        modsDir: 'Mods',
        writable: true,
      }),
      discoverMods: async () => ({
        ok: true,
        modsDir: 'Mods',
        entries,
      }),
      readState: async () => ({ ok: true, state }),
      writeState: async (next: ModStateConfig) => {
        state = next;
        return { ok: true };
      },
      readAsset: async (sourceId: string, relativePath: string) => {
        const buf = assetsBySource.get(sourceId)?.get(relativePath);
        if (!buf) return { ok: false, error: 'ASSET_NOT_FOUND' };
        const ext = relativePath.slice(relativePath.lastIndexOf('.')).toLowerCase();
        const mimeType =
          ext === '.png'
            ? 'image/png'
            : ext === '.wav'
              ? 'audio/wav'
              : 'application/octet-stream';
        return {
          ok: true,
          mimeType,
          base64: Buffer.from(buf).toString('base64'),
          sizeBytes: buf.length,
        };
      },
      deleteMod: async () => ({ ok: true }),
      importPackage: async () => ({ ok: true }),
      openModsFolder: async () => ({ ok: true }),
    },
  };
}

async function run(): Promise<void> {
  console.log('--- Verifying Universal Runtime Mod Pipeline ---');

  // 1. Build a comprehensive universal mod (.woamod)
  const modId = 'uvm_test';
  const universalZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId,
      name: 'Universal Runtime Pack',
      version: '1.2.0',
      author: 'QA Suite',
      description: 'Exercises all universal mod categories and runtime systems.',
      supportedGameVersion: CURRENT_GAME_VERSION,
      minGameVersion: '1.1.24',
      modApiVersion: MOD_API_VERSION,
      schemaVersion: 2,
      multiplayerCompatibility: 'required',
      categories: ['weapons', 'items', 'armor', 'tools', 'consumables', 'quests', 'npcs', 'monsters', 'animals', 'events'],
    }),
    'items/arcane_crystal.json': JSON.stringify({
      id: 'arcane_crystal',
      name: 'Arcane Crystal',
      nameAr: 'بلورة سحرية',
      description: 'Shimmering mana shard.',
      descriptionAr: 'شظية سحرية متلألئة.',
      category: 'material',
      icon: 'crystal',
      iconTexture: 'textures/arcane_icon.png',
      stackable: true,
      maxStack: 50,
      abilities: ['mana_pulse'],
      particles: { trail: 'sparkle' },
      customShader: 'shader_x',
    }),
    'armor/starlight_helm.json': JSON.stringify({
      id: 'starlight_helm',
      name: 'Starlight Helm',
      nameAr: 'خوذة ضوء النجوم',
      description: 'Protects against dark strikes.',
      descriptionAr: 'تحمي من الضربات المظلمة.',
      equipSlot: 'head',
      equipStats: { defense: 14, armorRating: 10 },
      maxDurability: 180,
    }),
    'tools/astral_pickaxe.json': JSON.stringify({
      id: 'astral_pickaxe',
      name: 'Astral Pickaxe',
      nameAr: 'معول نجمي',
      toolKind: 'pickaxe',
      maxDurability: 220,
      miningPower: 3,
      damage: 11,
    }),
    'consumables/moonberry_elixir.json': JSON.stringify({
      id: 'moonberry_elixir',
      name: 'Moonberry Elixir',
      nameAr: 'إكسير توت القمر',
      usable: true,
      healAmount: 35,
      staminaRestore: 40,
      hungerRestore: 15,
    }),
    'weapons/celestial_wand.json': JSON.stringify({
      id: 'celestial_wand',
      name: 'Celestial Wand',
      nameAr: 'عصا سماوية',
      kind: 'bow',
      isRanged: true,
      damage: 28,
      range: 48,
      projectileSpeed: 42,
      chargeDuration: 0.4,
      minChargeDuration: 0.08,
      gravity: 6.5,
      knockback: 4.5,
      requiresAmmo: false,
      critChance: 0.25,
      critMultiplier: 1.8,
      model: 'models/celestial_wand.woa3d',
    }),
    'weapons/ember_blade.json': JSON.stringify({
      id: 'ember_blade',
      name: 'Ember Blade',
      nameAr: 'نصل الجمر',
      kind: 'sword',
      damage: 24,
      range: 3.1,
      cooldown: 0.35,
    }),
    'recipes/craft_wand.json': JSON.stringify({
      id: 'craft_wand',
      resultItemId: 'celestial_wand',
      resultCount: 1,
      category: 'weapon',
      requiredStation: 'hand',
      ingredients: [
        { itemId: 'arcane_crystal', count: 2 },
        { itemId: 'wood', count: 1 },
      ],
    }),
    'buildings/sun_shrine.json': JSON.stringify({
      id: 'sun_shrine',
      name: 'Sun Shrine',
      nameAr: 'معبد الشمس',
      category: 'furniture',
      width: 2,
      depth: 2,
      height: 2,
      maxHealth: 240,
      model: 'models/crystal_altar.woa3d',
      costs: [{ itemId: 'arcane_crystal', count: 1 }],
    }),
    'assets/models/celestial_wand.woa3d': JSON.stringify({
      format: 'woa3d',
      version: 2,
      type: '3d-model',
      category: '3d-model',
      modCategory: 'Weapon',
      name: 'Celestial Wand 3D',
      parts: [
        {
          shape: 'cylinder',
          size: [0.04, 0.04, 0.8],
          position: [0, 0, 0.4],
          color: '#6ec3ff',
          texture: 'textures/wand_tex.png',
        },
      ],
    }),
    'assets/models/crystal_altar.woa3d': JSON.stringify({
      format: 'woa3d',
      version: 2,
      type: '3d-model',
      category: '3d-model',
      modCategory: 'Decoration',
      name: 'Crystal Altar 3D',
      material: 'crystal_pbr',
      collider: {
        shape: 'box',
        size: [2.4, 3.0, 2.4],
        center: [0, 1.5, 0],
        enabled: true,
      },
      animations: [
        {
          name: 'hover_spin',
          duration: 2.0,
          tracks: [
            {
              target: 'CrystalCore',
              property: 'rotation.y',
              times: [0, 1, 2],
              values: [0, Math.PI, Math.PI * 2],
            },
          ],
        },
      ],
      parts: [
        {
          name: 'CrystalCore',
          shape: 'box',
          size: [1, 1.5, 1],
          position: [0, 0.75, 0],
          color: '#a382ff',
          texture: 'textures/missing_altar.png',
        },
      ],
    }),
    'assets/models/legacy_lantern.woa3d': JSON.stringify({
      format: 'woa3d',
      version: 1,
      name: 'Legacy Lantern Without Type',
      parts: [
        {
          shape: 'cylinder',
          size: [0.2, 0.2, 0.6],
          position: [0, 0.3, 0],
          color: '#ffd166',
        },
      ],
    }),
    'materials/crystal_pbr.json': JSON.stringify({
      id: 'crystal_pbr',
      color: '#b79cff',
      roughness: 0.35,
      metalness: 0.45,
      map: 'textures/wand_tex.png',
      normalMap: 'textures/wand_tex.png',
      roughnessMap: 'textures/wand_tex.png',
    }),
    'textures/arcane_icon.png': TINY_PNG,
    'textures/wand_tex.png': TINY_PNG,
    'sounds/wand_cast.wav': TINY_WAV,
    'sounds/wand_sounds.json': JSON.stringify({
      id: 'wand_cast_sfx',
      file: 'sounds/wand_cast.wav',
      category: 'sfx',
      volume: 0.8,
      loop: false,
    }),
    'loot_tables/drake_loot.json': JSON.stringify({
      id: 'drake_loot',
      rolls: 1,
      items: [{ itemId: 'arcane_crystal', minCount: 2, maxCount: 2, chance: 1, weight: 1 }],
    }),
    'monsters/frost_drake.json': JSON.stringify({
      id: 'frost_drake',
      name: 'Frost Drake',
      nameAr: 'تنين الصقيع',
      archetype: 'ancient_monster',
      maxHealth: 40,
      damage: 10,
      lootTable: 'drake_loot',
      includeSpeciesDrops: false,
    }),
    'animals/snow_fox.json': JSON.stringify({
      id: 'snow_fox',
      name: 'Snow Fox',
      species: 'wolf',
      maxHealth: 25,
      includeSpeciesDrops: false,
      drops: [{ itemId: 'arcane_crystal', count: 1, chance: 1 }],
    }),
    'quests/crystal_hunt.json': JSON.stringify({
      id: 'crystal_hunt',
      title: 'Crystal Hunt',
      titleAr: 'رحلة البلورة',
      description: 'Collect arcane crystals.',
      descriptionAr: 'اجمع البلورات السحرية.',
      giverNpcId: 'archivist',
      objectives: [
        { id: 'gather_crystals', type: 'collect', targetItemId: 'arcane_crystal', requiredCount: 2 },
      ],
      rewards: { xp: 120, coins: 40 },
    }),
    'dialogues/archivist_talk.json': JSON.stringify({
      id: 'archivist_talk',
      startNodeId: 'root',
      nodes: {
        root: {
          id: 'root',
          speaker: 'Archivist Lyra',
          speakerAr: 'الأمينة ليرا',
          text: 'Take this crystal and seek the Frost Drake.',
          textAr: 'خذ هذه البلورة وابحث عن تنين الصقيع.',
          choices: [
            {
              id: 'accept',
              text: 'I will help.',
              textAr: 'سأساعدك.',
              nextNodeId: 'done',
              effects: [
                { type: 'giveItem', itemId: 'arcane_crystal', count: 1 },
                { type: 'startQuest', questId: 'crystal_hunt' },
              ],
            },
          ],
        },
        done: {
          id: 'done',
          speaker: 'Archivist Lyra',
          speakerAr: 'الأمينة ليرا',
          text: 'May starlight guide you.',
          textAr: 'ليحفظك ضوء النجوم.',
          isEnd: true,
        },
      },
    }),
    'npcs/archivist.json': JSON.stringify({
      id: 'archivist',
      name: 'Archivist Lyra',
      nameAr: 'الأمينة ليرا',
      role: 'villager',
      dialogueId: 'archivist_talk',
      stationary: true,
    }),
    'localization/ar.json': JSON.stringify({
      'item.uvm_test:arcane_crystal.name': 'بلورة السحر الفائق',
    }),
    'localization/en.json': JSON.stringify({
      'item.uvm_test:arcane_crystal.name': 'Arcane Crystal (Localized)',
    }),
    'spawns/world_spawns.json': JSON.stringify({
      spawns: [
        {
          id: 'spawn_archivist',
          contentId: 'archivist',
          contentType: 'npc',
          x: 6.5,
          y: groundHeightAt(6.5, 4.5),
          z: 4.5,
          rotation: { x: 0, y: 1.2, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
        },
        {
          id: 'spawn_drake',
          contentId: 'frost_drake',
          contentType: 'monster',
          x: 0,
          y: groundHeightAt(0, 14),
          z: 14,
        },
        {
          id: 'spawn_fox',
          contentId: 'snow_fox',
          contentType: 'animal',
          x: -5,
          y: groundHeightAt(-5, 6),
          z: 6,
        },
      ],
    }),
    'events/shrine_events.json': JSON.stringify({
      events: [
        {
          id: 'shrine_blessing',
          trigger: {
            type: 'player_enter_area',
            x: 10,
            z: 10,
            radius: 4,
            repeatable: true,
            cooldownSeconds: 0,
          },
          actions: [
            { type: 'give_currency', amount: 15 },
            { type: 'play_sound', soundId: 'wand_cast_sfx' },
          ],
        },
      ],
    }),
    'biomes/crystal_tundra.json': JSON.stringify({
      id: 'crystal_tundra',
      temperature: -10,
    }),
  });

  // Diagnostic mod testing valid .glb alongside an actual unsupported .fbx format and unhandled category
  const glbZip = buildZipArchive({
    'mod.json': JSON.stringify({
      modId: 'glb_diag_mod',
      name: 'GLB Diagnostic Mod',
      version: '1.0.0',
      author: 'QA Suite',
      supportedGameVersion: CURRENT_GAME_VERSION,
      schemaVersion: 2,
      modApiVersion: 1,
      requiredCapabilities: ['content.core', 'world.spawning', 'events.engine', 'audio.spatial'],
    }),
    'assets/models/relic.glb': Uint8Array.from([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]),
    'assets/models/unsupported.fbx': Uint8Array.from([0x4b, 0x61, 0x79, 0x64, 0x61, 0x72, 0x61]),
    'items/relic.json': JSON.stringify({
      id: 'relic',
      name: 'Relic',
      model: 'models/relic.glb',
    }),
    'items/bad_relic.json': JSON.stringify({
      id: 'bad_relic',
      name: 'Bad Relic',
      model: 'models/unsupported.fbx',
    }),
    'magic_spells/fireball.json': JSON.stringify({
      id: 'fireball',
      manaCost: 20,
    }),
  });

  // Step A: Package validation of .woamod archives
  const v1 = await validateWoamodArchiveBytes(universalZip, 'universal_test.woamod', {
    gameVersion: CURRENT_GAME_VERSION,
    existingMods: [],
  });
  assert.equal(v1.ok, true, `Universal .woamod failed package validation: ${v1.message}`);
  const v2 = await validateWoamodArchiveBytes(glbZip, 'glb_diag_mod.woamod', {
    gameVersion: CURRENT_GAME_VERSION,
    existingMods: [],
  });
  assert.equal(v2.ok, true, `GLB diagnostic .woamod failed validation: ${v2.message}`);
  console.log('PASS [1]: .woamod archive validation passed for universal & diagnostic packages');

  // Step B: Discover & load via ModManager
  const uvmRaw = await rawEntryFromWoamodBytes('universal_test.woamod', universalZip);
  const glbRaw = await rawEntryFromWoamodBytes('glb_diag_mod.woamod', glbZip);
  const assetsBySource = new Map<string, Map<string, Uint8Array>>([
    ['universal_test.woamod', uvmRaw.assetsMap],
    ['glb_diag_mod.woamod', glbRaw.assetsMap],
  ]);
  createDesktopBridge([uvmRaw.entry, glbRaw.entry], assetsBySource);

  const modManager = ModManager.getInstance();
  await modManager.initialize();
  const snap = await modManager.refreshMods();
  assert.ok(
    snap.activeModIds.includes(modId),
    `Universal mod should be active. Status/diagnostics: ${JSON.stringify(snap.mods.map((m) => ({ id: m.manifest.modId, status: m.status, diags: m.diagnostics })))}`,
  );
  assert.ok(snap.activeModIds.includes('glb_diag_mod'), 'Diagnostic mod should be active');

  // Verify explicit diagnostics: supported biomes/.glb do NOT emit errors, while unhandled category/unsupported .fbx/missing texture/unknown field emit diagnostics
  const allDiags = snap.mods.flatMap((m) => m.diagnostics.map((d) => `${d.code}:${d.message}`));
  assert.ok(
    !allDiags.some((s) => s.includes('UNHANDLED_MOD_CATEGORY') && s.includes('biomes')),
    `Supported biomes category should NOT trigger UNHANDLED_MOD_CATEGORY, got: ${JSON.stringify(allDiags)}`,
  );
  assert.ok(
    modManager.getContentStore().getAllModBiomes().some((b) => b.id === 'uvm_test:crystal_tundra'),
    'crystal_tundra biome should be registered in ModManager content store',
  );
  assert.ok(
    allDiags.some(
      (s) =>
        (s.includes('UNKNOWN_MOD_CONTENT_TYPE') || s.includes('UNHANDLED_MOD_CATEGORY')) &&
        s.includes('magic_spells'),
    ),
    `Expected [ModLoader] UNKNOWN_MOD_CONTENT_TYPE or UNHANDLED_MOD_CATEGORY for magic_spells, got: ${JSON.stringify(allDiags)}`,
  );
  assert.ok(
    allDiags.some((s) => s.includes('UNSUPPORTED_MOD_FIELD') && s.includes('customShader')),
    `Expected [ModLoader] UNSUPPORTED_MOD_FIELD for customShader, got: ${JSON.stringify(allDiags)}`,
  );
  assert.ok(
    allDiags.some((s) => s.includes('MISSING_MOD_ASSET') && s.includes('missing_altar.png')),
    `Expected [ModAsset] MISSING_MOD_ASSET for missing_altar.png, got: ${JSON.stringify(allDiags)}`,
  );
  assert.ok(
    !allDiags.some((s) => s.includes('MISSING_MOD_ASSET') && (s.includes('celestial_wand.woa3d') || s.includes('crystal_altar.woa3d'))),
    `Valid assets/models/*.woa3d should NOT trigger false MISSING_MOD_ASSET warnings, got: ${JSON.stringify(allDiags)}`,
  );
  assert.ok(
    !allDiags.some((s) => s.includes('UNSUPPORTED_3D_MODEL_FORMAT') && s.includes('relic.glb')),
    `Supported .glb model should NOT trigger UNSUPPORTED_3D_MODEL_FORMAT, got: ${JSON.stringify(allDiags)}`,
  );
  assert.ok(
    allDiags.some((s) => s.includes('UNSUPPORTED_3D_MODEL_FORMAT') && s.includes('unsupported.fbx')),
    `Expected [ModAsset] UNSUPPORTED_3D_MODEL_FORMAT for unsupported.fbx, got: ${JSON.stringify(allDiags)}`,
  );
  console.log('PASS [2]: Supported biomes/.glb accepted cleanly; unhandled categories, unsupported fields, missing textures, and .fbx emit explicit diagnostics');

  // Step C: Items, Armor, Tools, Consumables, Crafting, Localization, Assets, Audio
  const itemMgr = new ItemManager();
  const crystal = itemMgr.getItem('uvm_test:arcane_crystal');
  const helm = itemMgr.getItem('uvm_test:starlight_helm');
  const pick = itemMgr.getItem('uvm_test:astral_pickaxe');
  const elixir = itemMgr.getItem('uvm_test:moonberry_elixir');
  const wandItem = itemMgr.getItem('uvm_test:celestial_wand');
  assert.ok(crystal && helm && pick && elixir && wandItem, 'All mod items registered');
  assert.equal(crystal.iconTexture, 'uvm_test://textures/arcane_icon.png');
  assert.equal(helm.equipSlot, 'head');
  assert.equal(helm.equipStats?.defense, 14);
  assert.equal(pick.toolKind, 'pickaxe');
  assert.equal(pick.maxDurability, 220);
  assert.equal(elixir.consumeEffect?.health, 35);
  assert.equal(elixir.consumeEffect?.stamina, 40);
  assert.equal(itemMgr.getName('uvm_test:arcane_crystal', 'en'), 'Arcane Crystal (Localized)');
  assert.equal(itemMgr.getName('uvm_test:arcane_crystal', 'ar'), 'بلورة السحر الفائق');

  const iconUrl = await modManager.resolveAssetDataUrl(crystal.iconTexture!);
  assert.ok(iconUrl && iconUrl.startsWith('data:image/png;base64,'), 'Icon PNG resolved to data URL');

  const crafting = new CraftingManager();
  const inv = new InventoryManager(itemMgr, 20);
  inv.addItem('uvm_test:arcane_crystal', 3);
  inv.addItem('wood', 2);
  const craftRes = crafting.craft('uvm_test:craft_wand', inv, {
    nearbyStations: ['hand'],
    playerLevel: 1,
  });
  assert.equal(craftRes.ok, true, `Crafting mod wand failed: ${craftRes.ok ? '' : craftRes.reason}`);
  assert.equal(inv.getItemCount('uvm_test:celestial_wand'), 1);

  // Audio category level & mute behavior
  const audio = new AudioManager({
    masterVolume: 0.5,
    effectsVolume: 0.4,
    soundEffectsEnabled: true,
    muted: false,
  });
  const sfxDesc = audio.getModSoundDescriptor('uvm_test:wand_cast_sfx');
  assert.ok(sfxDesc, 'Mod sound descriptor resolved');
  const effLevels = audio.getEffectiveCategoryLevels();
  assert.ok(Math.abs(effLevels.sfx - 0.2) < 1e-6, `Expected sfx level 0.2, got ${effLevels.sfx}`);
  audio.setMuted(true);
  assert.equal(audio.getEffectiveCategoryLevels().sfx, 0, 'Mute zeroes effective sfx level');

  // Building catalog & .woa3d model build
  const shrineBp = getBlueprintById('uvm_test:sun_shrine');
  assert.ok(shrineBp, 'Mod building blueprint registered in buildingCatalog');
  assert.ok(BUILDING_BLUEPRINTS.length > 0);
  const wandWoa3d = resolveExternalWoa3dModel('uvm_test://models/celestial_wand.woa3d');
  assert.ok(wandWoa3d, 'Weapon .woa3d model resolved');
  const builtModel = buildGroupFromWoa3dModel(wandWoa3d, { categoryHint: 'weapons' });
  assert.ok(builtModel.group.children.length > 0, '3D model group built with meshes');
  for (const d of builtModel.disposables) d.dispose();
  console.log('PASS [3]: Items, armor, tools, consumables, crafting, EN/AR localization, icon/sound assets, and 3D models verified');

  // Step D: Ranged Mod Weapon & Projectile Combat + Monster & Animal Loot Tables
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const playerPos = new THREE.Vector3(0, groundHeightAt(0, 0), 0);
  const combat = new CombatManager({
    scene,
    contactShadowMap: dummyTex,
    isSoftwareGl: true,
    seed: 1337,
    playerMaxHealth: 100,
    playerPosition: playerPos,
    isVillageClearance: () => false,
    onPlayerDamaged: () => {},
    onPlayerDefeated: () => {},
  });
  const modWeapon = combat.weaponRegistry.getOrCreate('uvm_test:celestial_wand');
  assert.ok(modWeapon instanceof ModDataWeapon, 'Mod ranged weapon creates ModDataWeapon');
  assert.equal(modWeapon.stats.isRanged, true);
  assert.equal(modWeapon.stats.requiresAmmo, false);
  assert.equal(modWeapon.stats.range, 48);
  assert.equal(modWeapon.stats.projectileSpeed, 42);
  combat.equipWeapon('uvm_test:celestial_wand');
  const shotParams = combat.computeEquippedRangedShot(1.0);
  assert.ok(shotParams && Math.abs(shotParams.speed - 42) < 1e-6 && Math.abs(shotParams.gravity - 6.5) < 1e-6);
  assert.equal(shotParams.maxRange, 48);

  // Set up wildlife, NPCs, buildings, and ModWorldSpawner
  const textures = createProceduralTextures(1, 'low');
  const interactables: WorldInteractable[] = [];
  const buildingMgr = new BuildingManager({
    scene,
    textures,
    registerCollider: () => {},
    unregisterColliders: () => {},
    interactables,
  });
  const npcMgr = new NPCManager(scene, dummyTex, {
    centerX: 0,
    centerZ: 0,
    elevation: groundHeightAt(0, 0),
    clearanceRadius: 24,
  });
  let killedAnimalDrops: Array<{ itemId: string; count: number }> = [];
  const wildlifeMgr = new WildlifeManager(
    scene,
    dummyTex,
    true,
    1337,
    () => false,
  );
  wildlifeMgr.setCallbacks({
    onAnimalKilled: (_id, _species, _pos, drops) => {
      killedAnimalDrops = drops.map((d) => ({ itemId: d.itemId, count: d.quantity }));
    },
  });

  const playerChunk = worldToChunkCoords(playerPos.x, playerPos.z, 120);
  const activeChunks = new Set<string>([toChunkKey(playerChunk.cx, playerChunk.cz)]);
  const spawner = new ModWorldSpawner({
    modManager,
    itemManager: itemMgr,
    combat,
    npcs: npcMgr,
    wildlife: wildlifeMgr,
    buildings: buildingMgr,
    spawnPickup: (opts) => ({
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
    }),
    removePickup: () => {},
    restorePickup: () => false,
    getActiveChunkKeys: () => activeChunks,
    getLandmarks: () => [],
    getVillageAnchors: () => [],
    getWorldSpawnPoint: () => ({ x: 0, y: playerPos.y, z: 0 }),
    getPlayerPosition: () => playerPos,
    getWorldHours: () => 12,
    getRoutinePeriod: () => 'midday',
    getWeatherState: () => 'clear',
    getQuestStatus: () => 'available',
    hasDialogueFlag: () => false,
    getWorldContext: () => ({ worldId: 'world-uvm', worldName: 'UVM World', worldType: 'standard' }),
  });
  spawner.initializeForWorld({ worldSeed: 1337, worldId: 'world-uvm', lifecycle: 'new_world', isRemoteClient: false });
  spawner.update(0.1, 0.1);

  // Check spawned monster & animal + fire ranged projectile at monster
  const drake = combat.enemies.find((e) => e.modContentId === 'uvm_test:frost_drake');
  assert.ok(
    drake,
    `Mod monster frost_drake spawned in CombatManager. Enemies=${JSON.stringify(combat.enemies.map((e) => ({ id: e.id, modContentId: e.modContentId })))}, Diags=${JSON.stringify(modManager.getSpawnDiagnostics(modId))}`,
  );
  drake.position.set(0, groundHeightAt(0, 6), 6);

  assert.equal(combat.beginBowCharge(), true, 'Ranged mod weapon starts charging');
  combat.updateBowCharge(0.45);
  const launchOrigin = new THREE.Vector3(0, playerPos.y + 1.35, 0);
  const aimTarget = new THREE.Vector3(0, drake.position.y + 1.1, drake.position.z);
  const rel = combat.releaseBowCharge(playerPos, 0, launchOrigin, aimTarget);
  assert.equal(rel.fired, true, 'Ranged mod weapon fired projectile');

  // Step combat simulation so projectile hits the drake
  for (let i = 0; i < 20; i++) {
    combat.update(0.05, 0.1 + i * 0.05, playerPos, null, () => [], () => false);
  }
  assert.ok(drake.health.getCurrentHealth() < 40, 'Mod ranged projectile damaged Frost Drake');

  // Finish off Frost Drake and verify loot table roll
  drake.applyAuthoritativeHealth(0, 40, true, 0, 0, 'player:uvm_test:celestial_wand');
  const drakeRoll = rollModEntityLoot(drake.modContentId, drake.modId);
  assert.ok(drakeRoll && drakeRoll.hasCustomLoot, 'Frost Drake loot table resolved');
  assert.equal(drakeRoll.drops.length, 1);
  assert.equal(drakeRoll.drops[0].itemId, 'uvm_test:arcane_crystal');
  assert.equal(drakeRoll.drops[0].quantity, 2);

  // Kill Snow Fox and verify inline animal drops
  const fox = wildlifeMgr.animals.find((a) => a.modContentId === 'uvm_test:snow_fox');
  assert.ok(fox, 'Mod animal snow_fox spawned in WildlifeManager');
  const dmgRes = wildlifeMgr.damageAnimal(fox.id, 100, 0, 0, 'player:uvm_test:ember_blade');
  assert.equal(dmgRes.killed, true);
  assert.equal(killedAnimalDrops.length, 1);
  assert.equal(killedAnimalDrops[0].itemId, 'uvm_test:arcane_crystal');
  assert.equal(killedAnimalDrops[0].count, 1);
  console.log('PASS [4]: Ranged mod weapon projectile collision + monster loot_tables + animal inline drops verified');

  // Step E: Standalone dialogues/ NPC tree + Multiplayer compatibility manifest
  const modNpcs = npcMgr.npcs.filter((n) => n.isModSpawn);
  const archivist = modNpcs.find((n) => n.name === 'Archivist Lyra');
  assert.ok(archivist, 'Mod NPC Archivist Lyra spawned');
  assert.ok(archivist.customDialogueTree, 'Standalone dialogues/*.json attached to NPC customDialogueTree');
  assert.equal(archivist.customDialogueTree?.nodes['root']?.speaker, 'Archivist Lyra');

  const mpManifest = modManager.getActiveWorldModMetadata();
  assert.ok(
    mpManifest.mods.some((m) => m.modId === modId && m.multiplayerCompatibility === 'required'),
    'Multiplayer manifest exposes safe metadata for required mod without transmitting files',
  );
  console.log('PASS [5]: Standalone dialogues/ NPC tree and safe multiplayer metadata manifest verified');

  // Step F: Repeatable spatial event + save/restore persistence
  const store = new ModPlayerEventStore();
  let coins = 0;
  let played: string[] = [];
  let pos = { x: 10, y: 1, z: 10 };
  const bridge: ModEventBridge = {
    getWorldId: () => 'world-uvm',
    getPlayerPosition: () => ({ ...pos }),
    getPlayerLevel: () => 5,
    getPlayerHealth: () => ({ current: 100, max: 100 }),
    getBiomeAt: () => 'Plains' as BiomeType,
    getTimeOfDay: () => ({ hour: 12, period: 'midday' as NpcRoutinePeriod }),
    getWeather: () => 'clear' as WeatherState,
    getItemCount: (id) => inv.getItemCount(id),
    getQuestStatus: (): QuestStatus => 'available',
    getLanguage: () => 'en',
    resolveLocalization: (key) => modManager.resolveLocalizationOverride('en', key),
    giveItem: () => ({ added: 0 }),
    spawnWorldPickup: () => true,
    giveXp: () => ({ leveledUp: false, newLevel: 5 }),
    giveCurrency: (amt) => {
      coins += amt;
      return true;
    },
    giveReputation: () => true,
    unlockRecipe: () => true,
    startQuest: () => true,
    completeQuest: () => true,
    showNotification: () => {},
    playSound: (id) => {
      if (!audio.getModSoundDescriptor(id)) return false;
      played.push(id);
      return true;
    },
    applyStatusEffect: () => true,
    spawnEntity: () => true,
    startDialogue: () => true,
  };

  const eventMgr = new ModEventManager(modManager, store, bridge);
  eventMgr.initializeForWorld({
    worldId: 'world-uvm',
    lifecycle: 'new_world',
    localPlayerId: 'local_player',
    isMultiplayer: false,
    isHost: true,
  });
  eventMgr.updatePlayerPosition(pos.x, pos.y, pos.z, true);
  eventMgr.update(0.1);
  assert.equal(coins, 15);
  assert.deepEqual(played, ['uvm_test:wand_cast_sfx']);
  // Same-tick exit and re-entry
  pos = { x: 30, y: 1, z: 30 };
  eventMgr.updatePlayerPosition(pos.x, pos.y, pos.z);
  eventMgr.update(0.1);
  pos = { x: 10, y: 1, z: 10 };
  eventMgr.updatePlayerPosition(pos.x, pos.y, pos.z);
  eventMgr.update(0.1);
  assert.equal(coins, 30, 'Same-millisecond re-entry triggers repeatable event cleanly');
  console.log('PASS [6]: Repeatable spatial events + mod sound playback verified');

  // Step G: Architectural repairs verification (Capabilities, Registry Metadata, PBR/Animations/Colliders, Spatial Audio, Strict Conditions)
  const runtimeCaps = modManager.getRuntimeCapabilities();
  for (const cap of ['content.core', 'world.spawning', 'events.engine', 'audio.spatial', 'materials', 'animations', 'biomes']) {
    assert.ok(runtimeCaps.has(cap), `Dynamic runtime capability missing: ${cap}`);
  }

  const centralRecords = modManager.registry.getAllContentMetadataRecords();
  assert.ok(
    centralRecords.some((r) => r.fullId === 'uvm_test:celestial_wand' && r.canonicalType === 'weapons'),
    'Central metadata registry tracks weapons',
  );
  assert.ok(
    centralRecords.some((r) => r.fullId === 'uvm_test:crystal_pbr' && r.canonicalType === 'materials'),
    'Central metadata registry tracks materials',
  );
  assert.ok(
    centralRecords.some((r) => r.fullId === 'uvm_test:crystal_tundra' && r.canonicalType === 'biomes'),
    'Central metadata registry tracks biomes',
  );

  // Legacy .woa3d without `type` infers `3d-model` cleanly
  const legacyLantern = resolveExternalWoa3dModel('uvm_test://models/legacy_lantern.woa3d');
  assert.ok(legacyLantern, 'Legacy .woa3d without explicit type resolved');
  const legacyBuilt = buildGroupFromWoa3dModel(legacyLantern, { categoryHint: 'decorations' });
  assert.ok(legacyBuilt.group.children.length > 0, 'Legacy .woa3d built geometry cleanly');
  for (const d of legacyBuilt.disposables) d.dispose();

  // Animated + PBR + Collider .woa3d model
  const altarWoa3d = resolveExternalWoa3dModel('uvm_test://models/crystal_altar.woa3d');
  assert.ok(altarWoa3d, 'Crystal Altar .woa3d resolved');
  const altarBuilt = buildGroupFromWoa3dModel(altarWoa3d, { categoryHint: 'buildings' });
  const modCollider = altarBuilt.group.userData.modCollider as
    | { shape: string; size: number[]; center: number[]; enabled: boolean }
    | undefined;
  assert.ok(modCollider && modCollider.enabled && modCollider.size[0] === 2.4 && modCollider.size[1] === 3.0, 'Parsed modCollider attached to group.userData');
  const coreChild = altarBuilt.group.getObjectByName('CrystalCore');
  assert.ok(coreChild, 'Named child mesh CrystalCore exists');
  const initialRotY = coreChild.rotation.y;
  updateModModelAnimations(altarBuilt.group, 0.25);
  assert.ok(Math.abs(coreChild.rotation.y - initialRotY) > 0.1, 'AnimationMixer updated CrystalCore rotation.y');
  for (const d of altarBuilt.disposables) d.dispose();

  // Spatial audio cutoff enforcement (muted=false, listener at 0,0,0)
  audio.setMuted(false);
  audio.sfx.updateListener({ x: 0, y: 0, z: 0 }, 0);
  const nearPlayed = audio.playModSoundRefOrId('uvm_test:wand_cast_sfx', {
    position: { x: 2, y: 0, z: 2 },
  });
  assert.equal(nearPlayed, true, 'Spatial mod sound within maxDistance initiates playback');
  const farPlayed = audio.playModSoundRefOrId('uvm_test:wand_cast_sfx', {
    position: { x: 500, y: 0, z: 500 },
  });
  assert.equal(farPlayed, false, 'Spatial mod sound beyond maxDistance is skipped by cutoff');

  // Strict condition rejection & inventory policy aliases
  const strictDiags: ModDiagnostic[] = [];
  const badCondEvt = sanitizeModEventDefinition(
    modId,
    {
      id: 'strict_bad_cond',
      trigger: { type: 'world_loaded' },
      condition: { biome: 'Plains', unsupportedExtraKey: true },
      actions: [{ type: 'give_currency', amount: 5 }],
    },
    'events/strict_check.json',
    strictDiags,
  );
  const policyEvt = sanitizeModEventDefinition(
    modId,
    {
      id: 'policy_alias_evt',
      trigger: { type: 'world_loaded' },
      actions: [
        { type: 'give_item', itemId: 'arcane_crystal', count: 1, inventoryFullPolicy: 'pending_reward' },
        { type: 'give_item', itemId: 'arcane_crystal', count: 1, inventoryFullPolicy: 'drop_in_world' },
        { type: 'give_item', itemId: 'arcane_crystal', count: 1, inventoryFullPolicy: 'fail_notify' },
      ],
    },
    'events/strict_check.json',
    strictDiags,
  );
  assert.ok(
    badCondEvt &&
      badCondEvt.validationError?.code === 'INVALID_EVENT_CONDITION' &&
      badCondEvt.condition?.kind === 'invalid',
    'Event with unknown condition key must fail validation with INVALID_EVENT_CONDITION',
  );
  assert.ok(
    strictDiags.some((d) => d.message.includes('unsupportedExtraKey')),
    `Expected diagnostic naming unknown condition key, got: ${JSON.stringify(strictDiags)}`,
  );
  assert.ok(policyEvt, 'Event with policy aliases parsed cleanly');
  assert.equal((policyEvt.actions[0] as { inventoryFullPolicy?: string }).inventoryFullPolicy, 'pending');
  assert.equal((policyEvt.actions[1] as { inventoryFullPolicy?: string }).inventoryFullPolicy, 'spawn_pickup');
  assert.equal((policyEvt.actions[2] as { inventoryFullPolicy?: string }).inventoryFullPolicy, 'fail');
  console.log('PASS [7]: Capabilities, central metadata, legacy .woa3d, PBR/animations/colliders, spatial audio cutoff, and strict event validation verified');

  console.log('ALL UNIVERSAL MOD RUNTIME VERIFICATION CHECKS PASSED.');
}

void run().catch((err) => {
  console.error('UNIVERSAL MOD VERIFICATION FAILED:', err);
  process.exit(1);
});
