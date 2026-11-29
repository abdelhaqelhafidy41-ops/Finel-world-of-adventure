import {
  CONTAINER_MOD_FOLDERS,
  type ModContentType,
  type ModStructuredError,
  type ParsedModContentFile,
} from './modTypes';

const CONTAINER_FOLDER_SET = new Set<string>(CONTAINER_MOD_FOLDERS);

const SEMANTIC_TYPE_ALIAS_MAP: Record<string, ModContentType> = {
  item: 'items',
  items: 'items',
  relic: 'items',
  relics: 'items',
  artifact: 'items',
  artifacts: 'items',
  misc: 'items',

  weapon: 'weapons',
  weapons: 'weapons',
  sword: 'weapons',
  axe: 'weapons',
  bow: 'weapons',
  spear: 'weapons',
  crossbow: 'weapons',
  knife: 'weapons',
  dagger: 'weapons',
  staff: 'weapons',
  wand: 'weapons',
  mace: 'weapons',
  blade: 'weapons',
  blades: 'weapons',

  armor: 'armor',
  armors: 'armor',
  armour: 'armor',
  equipment: 'armor',
  helmet: 'armor',
  chestplate: 'armor',
  shield: 'armor',
  boots: 'armor',
  greaves: 'armor',

  tool: 'tools',
  tools: 'tools',
  pickaxe: 'tools',
  hatchet: 'tools',
  shovel: 'tools',
  hammer: 'tools',

  consumable: 'consumables',
  consumables: 'consumables',
  food: 'consumables',
  foods: 'consumables',
  potion: 'consumables',
  potions: 'consumables',
  elixir: 'consumables',

  resource: 'resources',
  resources: 'resources',
  ore: 'resources',
  ores: 'resources',
  mineral: 'resources',
  minerals: 'resources',
  ingot: 'resources',
  ingots: 'resources',
  material_resource: 'resources',

  shader: 'shaders',
  shaders: 'shaders',
  glsl: 'shaders',
  wgsl: 'shaders',
  vfx_shader: 'shaders',

  material: 'materials',
  materials: 'materials',
  pbr: 'materials',
  surface: 'materials',
  surfaces: 'materials',

  config: 'configuration',
  cfg: 'configuration',
  setting: 'configuration',
  settings: 'configuration',
  mod_config: 'configuration',
  modconfig: 'configuration',
  configuration: 'configuration',
  options: 'configuration',

  recipe: 'recipes',
  recipes: 'recipes',
  crafting: 'recipes',

  character: 'characters',
  characters: 'characters',

  animal: 'animals',
  animals: 'animals',
  wildlife: 'animals',

  creature: 'creatures',
  creatures: 'creatures',

  monster: 'monsters',
  monsters: 'monsters',
  enemy: 'monsters',
  enemies: 'monsters',
  boss: 'monsters',
  bosses: 'monsters',
  mob: 'monsters',
  mobs: 'monsters',

  npc: 'npcs',
  npcs: 'npcs',
  villager: 'npcs',
  villagers: 'npcs',
  merchant: 'npcs',
  merchants: 'npcs',
  trader: 'npcs',
  traders: 'npcs',

  building: 'buildings',
  buildings: 'buildings',
  house: 'buildings',
  houses: 'buildings',

  structure: 'structures',
  structures: 'structures',
  ruin: 'structures',
  ruins: 'structures',
  shrine: 'structures',
  shrines: 'structures',
  monument: 'structures',
  monuments: 'structures',
  tower: 'structures',
  towers: 'structures',

  decoration: 'decorations',
  decorations: 'decorations',
  decor: 'decorations',
  furniture: 'decorations',
  prop: 'decorations',
  props: 'decorations',
  ornament: 'decorations',

  block: 'blocks',
  blocks: 'blocks',
  tile: 'blocks',
  tiles: 'blocks',
  voxel: 'blocks',
  voxels: 'blocks',

  biome: 'biomes',
  biomes: 'biomes',

  quest: 'quests',
  quests: 'quests',
  mission: 'quests',
  missions: 'quests',

  dialogue: 'dialogues',
  dialogues: 'dialogues',
  conversation: 'dialogues',
  conversations: 'dialogues',

  loot_table: 'loot_tables',
  loot_tables: 'loot_tables',
  loottable: 'loot_tables',
  loottables: 'loot_tables',
  loot: 'loot_tables',
  drops: 'loot_tables',

  world_rule: 'world_rules',
  world_rules: 'world_rules',
  worldrule: 'world_rules',
  worldrules: 'world_rules',
  rule: 'world_rules',
  rules: 'world_rules',
  gamerule: 'world_rules',
  gamerules: 'world_rules',

  sound: 'sounds',
  sounds: 'sounds',
  sfx: 'sounds',
  audio: 'sounds',

  music: 'music',
  bgm: 'music',
  track: 'music',
  tracks: 'music',
  soundtrack: 'music',

  texture: 'textures',
  textures: 'textures',

  model: 'models',
  models: 'models',
  '3d-model': 'models',
  '3d_model': 'models',
  model3d: 'models',

  animation: 'animations',
  animations: 'animations',
  anim: 'animations',
  anims: 'animations',

  effect: 'effects',
  effects: 'effects',
  vfx: 'effects',
  particle: 'effects',
  particles: 'effects',
  status_effect: 'effects',
  status_effects: 'effects',

  localization: 'localization',
  localizations: 'localization',
  lang: 'localization',
  locale: 'localization',
  locales: 'localization',
  translations: 'localization',
  i18n: 'localization',

  spawn: 'spawns',
  spawns: 'spawns',
  spawn_location: 'spawns',
  spawn_locations: 'spawns',
  world_spawns: 'spawns',
  world_spawn: 'spawns',
  spawn_point: 'spawns',
  spawn_points: 'spawns',
  location: 'spawns',
  locations: 'spawns',
  placement: 'spawns',
  placements: 'spawns',

  event: 'events',
  events: 'events',
  mod_event: 'events',
  mod_events: 'events',
  trigger: 'events',
  triggers: 'events',
};

const GENERIC_WRAPPER_KEYS = new Set([
  'entries',
  'objects',
  'records',
  'definitions',
  'content',
  'data',
  'registry',
  'registries',
  'bundle',
  'modcontent',
  'list',
  'rows',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function isContainerFolderName(name: string | undefined | null): boolean {
  if (!name) return false;
  return CONTAINER_FOLDER_SET.has(name.trim().toLowerCase());
}

export function normalizeSemanticContentType(
  raw: unknown,
): ModContentType | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!cleaned || isContainerFolderName(cleaned)) return null;
  if (SEMANTIC_TYPE_ALIAS_MAP[cleaned]) {
    return SEMANTIC_TYPE_ALIAS_MAP[cleaned];
  }
  // Check hyphenated variant (e.g. 3d-model)
  const rawLower = raw.trim().toLowerCase();
  if (SEMANTIC_TYPE_ALIAS_MAP[rawLower]) {
    return SEMANTIC_TYPE_ALIAS_MAP[rawLower];
  }
  return null;
}

/**
 * Infers a semantic content type from a relative path such as:
 * - "data/weapons.json" -> "weapons"
 * - "data/weapons/fire_sword.json" -> "weapons"
 * - "data/spawn_locations/temple.json" -> "spawns"
 * - "weapons/swords.json" -> "weapons"
 * Never returns "data" or another container folder name.
 */
export function inferSemanticTypeFromPath(relativePath: string): ModContentType | null {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const segments = relativePath
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) return null;

  const fileName = segments[segments.length - 1] ?? '';
  const dirSegments = segments.slice(0, -1);

  // Check directory segments first (skipping assets/ and container folders like data/)
  for (const seg of dirSegments) {
    const low = seg.toLowerCase();
    if (low === 'assets' || isContainerFolderName(low)) continue;
    const norm = normalizeSemanticContentType(low);
    if (norm && norm !== 'models') return norm;
  }

  // Fallback to filename stem (e.g., data/weapons.json, data/npc_list.json, data/mod_events.json)
  const stem = fileName.replace(/\.[^.]+$/, '').toLowerCase();
  if (!stem) return null;
  const directStem = normalizeSemanticContentType(stem);
  if (directStem) return directStem;

  // Tokenized filename prefix/suffix (e.g., "weapon_definitions", "custom_npcs", "world_spawns_v2")
  const tokens = stem.split(/[^a-z0-9]+/).filter(Boolean);
  for (const tok of tokens) {
    const tNorm = normalizeSemanticContentType(tok);
    if (tNorm && tNorm !== 'models' && tNorm !== 'items') return tNorm;
  }
  if (tokens.includes('item') || tokens.includes('items')) return 'items';
  return null;
}

/**
 * Infers semantic content type of a single mod JSON definition object by inspecting
 * explicit schema fields first, then structural signatures, then pathHint.
 */
export function inferSemanticTypeFromRecord(
  obj: Record<string, unknown>,
  pathHint?: ModContentType | null,
): ModContentType | null {
  // 1. Explicit semantic fields (contentType / semanticType / entityType / objectType / modCategory)
  const highPriorityFields = [
    obj.semanticType,
    obj.contentType,
    obj.entityType,
    obj.objectType,
    obj.modCategory,
  ];
  for (const candidate of highPriorityFields) {
    const norm = normalizeSemanticContentType(candidate);
    if (norm) {
      // Distinguish models vs content referencing a model:
      // a content object with coordinates or spawnMode is a spawn, not a model asset.
      if (norm === 'models' && (obj.coordinates || obj.position || obj.spawnId)) {
        return 'spawns';
      }
      // In spawns, `contentType` identifies WHAT to spawn while `coordinates`/`spawnId`/`mode` identifies the record as a spawn!
      if (
        (obj.spawnId !== undefined || obj.coordinates !== undefined || obj.position !== undefined || obj.spawnMode !== undefined) &&
        (obj.contentId !== undefined || obj.targetId !== undefined)
      ) {
        return 'spawns';
      }
      if (norm !== 'models') return norm;
    }
  }

  // 2. Spawn signatures must take precedence so `spawns` entries aren't confused with items/weapons
  if (
    (obj.spawnId !== undefined ||
      obj.coordinates !== undefined ||
      obj.position !== undefined ||
      obj.spawnMode !== undefined) &&
    (obj.contentId !== undefined ||
      obj.targetId !== undefined ||
      obj.contentType !== undefined)
  ) {
    return 'spawns';
  }

  // 3. Unambiguous structural signatures before generic `category` tags
  //    (e.g. recipes with `category: 'weapon'`, buildings with `category: 'furniture'`, loot_tables with `items: [...]`)
  if (Array.isArray(obj.ingredients) && (obj.resultItemId !== undefined || obj.result !== undefined || obj.output !== undefined)) {
    return 'recipes';
  }
  if (
    (obj.trigger !== undefined || obj.triggerType !== undefined || obj.eventType !== undefined) &&
    (Array.isArray(obj.actions) || Array.isArray(obj.rewards) || obj.action !== undefined)
  ) {
    return 'events';
  }
  if (isPlainRecord(obj.nodes) && (typeof obj.root === 'string' || typeof obj.startNode === 'string' || typeof obj.startNodeId === 'string')) {
    return 'dialogues';
  }
  if (Array.isArray(obj.stages) || Array.isArray(obj.objectives)) {
    return 'quests';
  }
  if (
    (Array.isArray(obj.entries) || Array.isArray(obj.items) || Array.isArray(obj.drops)) &&
    (obj.rolls !== undefined || pathHint === 'loot_tables') &&
    obj.species === undefined &&
    obj.maxHealth === undefined
  ) {
    return 'loot_tables';
  }
  if (
    (pathHint === 'buildings' || pathHint === 'structures' || pathHint === 'decorations') &&
    typeof obj.width === 'number' &&
    typeof obj.depth === 'number'
  ) {
    return pathHint;
  }

  // 4. Explicit type / kind / category fields
  const secondaryFields = [obj.type, obj.kind, obj.category];
  for (const candidate of secondaryFields) {
    const norm = normalizeSemanticContentType(candidate);
    if (norm) {
      if (norm === 'models') {
        if (String(obj.type ?? '').toLowerCase() === '3d-model') return 'models';
        continue;
      }
      // If a generic item category was marked 'items' or 'misc' inside weapons/tools/etc., check weapon/tool fields below first
      if (norm === 'items') {
        if (
          obj.weaponStats !== undefined ||
          obj.weaponKind !== undefined ||
          (typeof obj.damage === 'number' &&
            (obj.range !== undefined ||
              obj.cooldown !== undefined ||
              obj.attackSpeed !== undefined ||
              obj.isRanged !== undefined))
        ) {
          return 'weapons';
        }
        if (obj.toolKind !== undefined || obj.toolTier !== undefined) return 'tools';
        if (
          obj.armorRating !== undefined ||
          obj.damageReductionBonus !== undefined ||
          obj.equipSlot === 'armor'
        ) {
          return 'armor';
        }
      }
      if (norm === 'materials') {
        const isSurfaceMaterial =
          obj.roughness !== undefined ||
          obj.metalness !== undefined ||
          obj.metallic !== undefined ||
          obj.normalMap !== undefined ||
          obj.emissiveMap !== undefined ||
          obj.albedo !== undefined ||
          obj.shader !== undefined ||
          isPlainRecord(obj.uniforms);
        if (isSurfaceMaterial) {
          return 'materials';
        }
        const looksLikeInventoryItem =
          pathHint === 'items' ||
          pathHint === 'resources' ||
          obj.stackable !== undefined ||
          obj.maxStack !== undefined ||
          obj.icon !== undefined ||
          obj.buyValue !== undefined ||
          obj.sellValue !== undefined ||
          obj.rarity !== undefined ||
          obj.craftable !== undefined;
        if (looksLikeInventoryItem) {
          return pathHint === 'resources' ? 'resources' : 'items';
        }
        if (pathHint === 'materials') {
          return 'materials';
        }
      }
      return norm;
    }
  }

  // 5. Remaining structural property inference (for objects exported without explicit `type` tag)
  if (
    obj.greeting !== undefined ||
    obj.greetings !== undefined ||
    obj.dialogue !== undefined ||
    obj.dialogueId !== undefined ||
    obj.dialogueTree !== undefined ||
    obj.dialogues !== undefined ||
    obj.shopItems !== undefined ||
    (obj.role !== undefined && obj.hostile !== true && obj.archetype === undefined)
  ) {
    return 'npcs';
  }
  if (
    obj.weaponKind !== undefined ||
    isPlainRecord(obj.weaponStats) ||
    (typeof obj.damage === 'number' &&
      obj.hostile !== true &&
      obj.archetype === undefined &&
      (obj.range !== undefined ||
        obj.cooldown !== undefined ||
        obj.attackSpeed !== undefined ||
        obj.isRanged !== undefined))
  ) {
    return 'weapons';
  }
  if (
    obj.armorRating !== undefined ||
    obj.defense !== undefined ||
    obj.damageReductionBonus !== undefined ||
    obj.equipSlot === 'armor'
  ) {
    return 'armor';
  }
  if (obj.toolKind !== undefined || obj.toolTier !== undefined || obj.miningPower !== undefined) {
    return 'tools';
  }
  if (
    obj.consumeEffect !== undefined ||
    obj.healAmount !== undefined ||
    obj.healthRestore !== undefined ||
    obj.staminaRestore !== undefined
  ) {
    return 'consumables';
  }
  if (
    obj.archetype !== undefined ||
    obj.hostile === true ||
    obj.isBoss === true ||
    obj.aggroRange !== undefined
  ) {
    return 'monsters';
  }
  if (obj.species !== undefined || obj.tameable !== undefined || obj.habitat !== undefined) {
    return pathHint === 'creatures' ? 'creatures' : 'animals';
  }
  if (
    obj.width !== undefined &&
    obj.depth !== undefined &&
    (obj.wallHeight !== undefined ||
      obj.roofHeight !== undefined ||
      obj.hasDoor !== undefined ||
      obj.cost !== undefined ||
      obj.costs !== undefined ||
      obj.blueprint !== undefined ||
      obj.isHouse !== undefined)
  ) {
    if (pathHint === 'decorations' || obj.isDecorative === true) return 'decorations';
    if (pathHint === 'structures') return 'structures';
    return 'buildings';
  }
  if (
    obj.hardness !== undefined ||
    obj.harvestTool !== undefined ||
    obj.blockId !== undefined ||
    obj.dropItemId !== undefined
  ) {
    return 'blocks';
  }
  if (
    obj.biomeId !== undefined ||
    (obj.temperature !== undefined && obj.humidity !== undefined) ||
    obj.skyColor !== undefined ||
    obj.fogColor !== undefined
  ) {
    return 'biomes';
  }
  if (
    obj.worldRules !== undefined ||
    obj.dayLength !== undefined ||
    obj.difficultyMultiplier !== undefined ||
    obj.ruleName !== undefined
  ) {
    return 'world_rules';
  }
  if (
    Array.isArray(obj.keyframes) ||
    isPlainRecord(obj.bones) ||
    (obj.duration !== undefined && obj.fps !== undefined)
  ) {
    return 'animations';
  }
  if (
    obj.emissionRate !== undefined ||
    obj.particleCount !== undefined ||
    obj.effectType !== undefined
  ) {
    return 'effects';
  }
  if (obj.audioPath !== undefined || obj.soundPath !== undefined) {
    if (obj.context !== undefined || obj.fadeSeconds !== undefined) return 'music';
    return 'sounds';
  }
  if (
    obj.vertexShader !== undefined ||
    obj.fragmentShader !== undefined ||
    obj.shaderPath !== undefined ||
    obj.shaderSource !== undefined ||
    isPlainRecord(obj.uniforms)
  ) {
    return 'shaders';
  }
  if (
    obj.roughness !== undefined ||
    obj.metalness !== undefined ||
    obj.normalMap !== undefined ||
    obj.emissiveMap !== undefined ||
    obj.albedo !== undefined ||
    obj.shader !== undefined
  ) {
    return 'materials';
  }
  if (pathHint === 'materials' && (obj.value !== undefined || obj.stackable !== undefined || obj.rarity !== undefined || obj.icon !== undefined)) {
    return 'resources';
  }
  if (
    obj.texturePath !== undefined &&
    obj.id !== undefined &&
    obj.damage === undefined
  ) {
    return pathHint ?? 'textures';
  }
  if (pathHint === 'configuration') {
    return 'configuration';
  }

  return pathHint ?? null;
}

export function resolveContentEntrySemanticCategory(
  fileCategory: string,
  relativePath: string,
  contentEntry: Record<string, unknown>,
): string {
  const pathHint = inferSemanticTypeFromPath(relativePath);
  const directCat = normalizeSemanticContentType(fileCategory);
  const effectiveHint =
    directCat && !isContainerFolderName(directCat) ? directCat : pathHint;
  return inferSemanticTypeFromRecord(contentEntry, effectiveHint) ?? effectiveHint ?? 'items';
}

function isLocalizationPayload(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length === 0) return false;
  const langKeyCount = keys.filter((k) =>
    /^(en|ar|fr|de|es|pt|ru|ja|zh|ko)(-[a-z0-9]+)?$/i.test(k) &&
    isPlainRecord(obj[k]),
  ).length;
  if (langKeyCount > 0 && langKeyCount === keys.filter((k) => isPlainRecord(obj[k])).length) {
    // Make sure sub-objects are flat string maps (e.g. en: { key: "value" })
    const sampleLang = keys.find((k) => isPlainRecord(obj[k]));
    if (sampleLang) {
      const sub = obj[sampleLang] as Record<string, unknown>;
      const vals = Object.values(sub);
      if (vals.length === 0 || vals.every((v) => typeof v === 'string')) {
        return true;
      }
    }
  }
  return false;
}

export interface ResolvedContentBucket {
  file: ParsedModContentFile;
  rawFileCategory: string;
  resolvedCategory: ModContentType | null;
  entryCount: number;
  error?: ModStructuredError;
}

/**
 * Resolves any ParsedModContentFile (including files inside `data/`, `content/`,
 * nested wrapper objects like `{ registry: { weapons: [...] } }`, config files,
 * multi-category bundle JSONs, arrays, and single-object definitions) into clean
 * semantic `ParsedModContentFile` chunks with zero `"data"` category leakage.
 */
export function resolveParsedModContentFiles(
  rawFiles: ParsedModContentFile[],
): ResolvedContentBucket[] {
  const out: ResolvedContentBucket[] = [];

  const resolveSinglePayload = (
    rawFileCategory: string,
    relativePath: string,
    payloadData: unknown,
    fileSemanticHint: ModContentType | null,
    depth: number,
  ) => {
    const rawCatLower = rawFileCategory.trim().toLowerCase();

    const pushBucket = (
      category: ModContentType,
      payload: unknown,
      entryCount: number,
    ) => {
      out.push({
        file: {
          category,
          relativePath,
          data: payload,
        },
        rawFileCategory,
        resolvedCategory: category,
        entryCount,
      });
    };

    if (depth > 4) {
      if (fileSemanticHint) {
        pushBucket(fileSemanticHint, payloadData, 1);
      } else {
        pushBucket('configuration', payloadData, 1);
      }
      return;
    }

    if (Array.isArray(payloadData)) {
      if (payloadData.length === 0) {
        if (fileSemanticHint) {
          pushBucket(fileSemanticHint, { [fileSemanticHint]: [] }, 0);
        } else if (isContainerFolderName(rawCatLower)) {
          pushBucket('configuration', { entries: [] }, 0);
        } else {
          out.push({
            file: { category: 'items', relativePath, data: payloadData },
            rawFileCategory,
            resolvedCategory: null,
            entryCount: 0,
          });
        }
        return;
      }

      const byCat = new Map<ModContentType, Record<string, unknown>[]>();
      for (const item of payloadData) {
        if (!isPlainRecord(item)) continue;
        const cat = inferSemanticTypeFromRecord(item, fileSemanticHint) ?? 'items';
        const list = byCat.get(cat) ?? [];
        list.push(item);
        byCat.set(cat, list);
      }

      if (byCat.size === 0) {
        out.push({
          file: { category: fileSemanticHint ?? 'items', relativePath, data: payloadData },
          rawFileCategory,
          resolvedCategory: null,
          entryCount: 0,
          error: {
            contentType: rawCatLower,
            dataFile: relativePath,
            errorCode: 'UNRECOGNIZED_CONTENT_ARRAY',
            message: `Content array in "${relativePath}" contains no recognizable definition objects.`,
          },
        });
        return;
      }

      for (const [cat, entries] of byCat.entries()) {
        pushBucket(cat, { [cat]: entries }, entries.length);
      }
      return;
    }

    if (!isPlainRecord(payloadData)) {
      out.push({
        file: {
          category: fileSemanticHint ?? 'configuration',
          relativePath,
          data: payloadData,
        },
        rawFileCategory,
        resolvedCategory: null,
        entryCount: 0,
        error: {
          contentType: rawCatLower,
          dataFile: relativePath,
          errorCode: 'INVALID_CONTENT_ROOT',
          message: `Content file "${relativePath}" must contain a JSON object or array.`,
        },
      });
      return;
    }

    const obj = payloadData;

    // Localization maps (`{ en: { ... }, ar: { ... } }` or `{ translations: { en: { ... } } }`)
    if (fileSemanticHint === 'localization' || isLocalizationPayload(obj)) {
      pushBucket('localization', obj, Object.keys(obj).length);
      return;
    }

    // Explicit configuration files (`data/config.json`, `data/settings.json`) without entity collections
    if (fileSemanticHint === 'configuration') {
      const hasAnyEntityArray = Object.entries(obj).some(([k, v]) => {
        const sem = normalizeSemanticContentType(k);
        return Boolean(sem && sem !== 'configuration' && Array.isArray(v));
      });
      if (!hasAnyEntityArray) {
        pushBucket('configuration', obj, Object.keys(obj).length > 0 ? 1 : 0);
        return;
      }
    }

    // Single definition object (`{ id: "...", drops: [...], ... }` or `{ id: "...", rolls: 1, items: [...] }`)
    const looksLikeSingleEntityDef =
      typeof obj.id === 'string' ||
      typeof obj.spawnId === 'string' ||
      obj.trigger !== undefined ||
      Array.isArray(obj.ingredients) ||
      isPlainRecord(obj.nodes) ||
      Array.isArray(obj.stages) ||
      Array.isArray(obj.objectives) ||
      typeof obj.rolls === 'number';
    if (looksLikeSingleEntityDef) {
      const inferredSingleDef = inferSemanticTypeFromRecord(obj, fileSemanticHint);
      if (inferredSingleDef) {
        pushBucket(inferredSingleDef, { [inferredSingleDef]: [obj] }, 1);
        return;
      }
    }

    // Recursively unwrap nested container wrapper objects (`{ registry: { weapons: [...] } }`, `{ content: { ... } }`)
    const groupedBySemanticKey = new Map<ModContentType, unknown[]>();
    const nonCollectionKeys: string[] = [];
    let matchedExplicitSemanticContainer = false;

    for (const [key, val] of Object.entries(obj)) {
      const keyLow = key.trim().toLowerCase();
      const semanticFromKey = normalizeSemanticContentType(keyLow);

      if (semanticFromKey && Array.isArray(val)) {
        matchedExplicitSemanticContainer = true;
        for (const el of val) {
          if (isPlainRecord(el)) {
            const elSemantic =
              keyLow === 'items' && fileSemanticHint && fileSemanticHint !== 'items'
                ? inferSemanticTypeFromRecord(el, fileSemanticHint) ?? semanticFromKey
                : semanticFromKey === 'items'
                  ? inferSemanticTypeFromRecord(el, 'items') ?? 'items'
                  : semanticFromKey === 'materials'
                    ? inferSemanticTypeFromRecord(el, 'materials') ?? 'resources'
                    : semanticFromKey;
            const list = groupedBySemanticKey.get(elSemantic) ?? [];
            list.push(el);
            groupedBySemanticKey.set(elSemantic, list);
          } else {
            const list = groupedBySemanticKey.get(semanticFromKey) ?? [];
            list.push(el);
            groupedBySemanticKey.set(semanticFromKey, list);
          }
        }
        continue;
      }

      if (semanticFromKey && isPlainRecord(val) && semanticFromKey === 'localization') {
        matchedExplicitSemanticContainer = true;
        pushBucket('localization', { [key]: val }, Object.keys(val).length);
        continue;
      }

      if (semanticFromKey && isPlainRecord(val) && semanticFromKey === 'configuration') {
        matchedExplicitSemanticContainer = true;
        pushBucket('configuration', val, Object.keys(val).length > 0 ? 1 : 0);
        continue;
      }

      if ((GENERIC_WRAPPER_KEYS.has(keyLow) || isContainerFolderName(keyLow)) && Array.isArray(val)) {
        matchedExplicitSemanticContainer = true;
        for (const el of val) {
          if (!isPlainRecord(el)) continue;
          const cat = inferSemanticTypeFromRecord(el, fileSemanticHint) ?? 'items';
          const list = groupedBySemanticKey.get(cat) ?? [];
          list.push(el);
          groupedBySemanticKey.set(cat, list);
        }
        continue;
      }

      if ((GENERIC_WRAPPER_KEYS.has(keyLow) || isContainerFolderName(keyLow)) && isPlainRecord(val)) {
        matchedExplicitSemanticContainer = true;
        resolveSinglePayload(rawFileCategory, relativePath, val, fileSemanticHint, depth + 1);
        continue;
      }

      nonCollectionKeys.push(key);
    }

    if (matchedExplicitSemanticContainer) {
      if (groupedBySemanticKey.size > 0) {
        for (const [cat, entries] of groupedBySemanticKey.entries()) {
          pushBucket(cat, { [cat]: entries }, entries.length);
        }
      } else if (fileSemanticHint && out.every((b) => b.file.relativePath !== relativePath)) {
        pushBucket(fileSemanticHint, { [fileSemanticHint]: [] }, 0);
      }
      return;
    }

    // Handle package/index metadata manifests inside data/ (e.g., data/index.json listing files)
    if (
      isContainerFolderName(rawCatLower) &&
      Array.isArray(obj.files) &&
      obj.id === undefined &&
      obj.name === undefined
    ) {
      pushBucket('configuration', obj, obj.files.length);
      return;
    }

    // Single definition object (`{ id: "...", name: "...", ... }`)
    const inferredSingle = inferSemanticTypeFromRecord(obj, fileSemanticHint);
    if (
      inferredSingle &&
      (obj.id !== undefined ||
        obj.spawnId !== undefined ||
        obj.trigger !== undefined ||
        obj.name !== undefined ||
        obj.nameEn !== undefined ||
        obj.ingredients !== undefined ||
        obj.stages !== undefined ||
        obj.entries !== undefined)
    ) {
      pushBucket(inferredSingle, { [inferredSingle]: [obj] }, 1);
      return;
    }

    // Check if object is a dictionary of `{ someId: { id: ... } }` or semantic sub-dictionaries
    const recordValues = nonCollectionKeys
      .map((k) => [k, obj[k]] as const)
      .filter(([, v]) => isPlainRecord(v));
    if (recordValues.length > 0 && obj.id === undefined) {
      const mapByCat = new Map<ModContentType, Record<string, unknown>[]>();
      for (const [entryKey, recVal] of recordValues) {
        const rec = recVal as Record<string, unknown>;
        const recKeySem = normalizeSemanticContentType(entryKey);
        if (recKeySem && Object.values(rec).some((sub) => Array.isArray(sub) || isPlainRecord(sub))) {
          resolveSinglePayload(rawFileCategory, relativePath, { [entryKey]: rec }, recKeySem, depth + 1);
          continue;
        }
        const withId = rec.id !== undefined ? rec : { id: entryKey, ...rec };
        const cat = inferSemanticTypeFromRecord(withId, fileSemanticHint) ?? 'items';
        const list = mapByCat.get(cat) ?? [];
        list.push(withId);
        mapByCat.set(cat, list);
      }
      for (const [cat, entries] of mapByCat.entries()) {
        pushBucket(cat, { [cat]: entries }, entries.length);
      }
      if (mapByCat.size > 0 || out.some((b) => b.file.relativePath === relativePath)) {
        return;
      }
    }

    if (fileSemanticHint) {
      pushBucket(fileSemanticHint, obj, Object.keys(obj).length > 0 ? 1 : 0);
      return;
    }

    // Container files with structured settings/metadata fall back to safe `configuration` handler instead of failing with "Unsupported mod category 'data'"
    if (isContainerFolderName(rawCatLower)) {
      pushBucket('configuration', obj, Object.keys(obj).length > 0 ? 1 : 0);
      return;
    }

    out.push({
      file: { category: rawCatLower || 'items', relativePath, data: payloadData },
      rawFileCategory,
      resolvedCategory: null,
      entryCount: 0,
      error: {
        contentType: rawCatLower,
        dataFile: relativePath,
        errorCode: 'UNKNOWN_MOD_CONTENT_TYPE',
        message: `Could not determine semantic content type for "${relativePath}" (folder category "${rawFileCategory}").`,
      },
    });
  };

  for (const file of rawFiles) {
    const rawCatLower = file.category.trim().toLowerCase();
    const pathHint = inferSemanticTypeFromPath(file.relativePath);
    const directSemantic = normalizeSemanticContentType(rawCatLower);
    const fileSemanticHint: ModContentType | null = directSemantic ?? pathHint;
    resolveSinglePayload(file.category, file.relativePath, file.data, fileSemanticHint, 0);
  }

  return out;
}

/**
 * Extracts flattened typed records for cross-referencing (e.g. .woa3d validation)
 * using the exact same recursive semantic resolver used by the runtime loader.
 */
export function extractTypedContentEntriesForValidation(
  rawFiles: ParsedModContentFile[],
): Array<{ category: string; relativePath: string; entry: Record<string, unknown> }> {
  const resolved = resolveParsedModContentFiles(rawFiles);
  const out: Array<{ category: string; relativePath: string; entry: Record<string, unknown> }> = [];

  for (const bucket of resolved) {
    if (!bucket.resolvedCategory) continue;
    const category = bucket.resolvedCategory;
    const data = bucket.file.data;
    if (Array.isArray(data)) {
      for (const item of data) {
        if (isPlainRecord(item)) {
          out.push({ category, relativePath: bucket.file.relativePath, entry: item });
        }
      }
    } else if (isPlainRecord(data)) {
      let pushed = false;
      for (const val of Object.values(data)) {
        if (Array.isArray(val)) {
          for (const item of val) {
            if (isPlainRecord(item)) {
              out.push({ category, relativePath: bucket.file.relativePath, entry: item });
              pushed = true;
            }
          }
        }
      }
      if (!pushed) {
        out.push({ category, relativePath: bucket.file.relativePath, entry: data });
      }
    }
  }

  return out;
}
