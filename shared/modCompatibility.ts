import {
  MINIMUM_SUPPORTED_GAME_VERSION,
  getCurrentGameVersion,
  isDevelopmentBuildVersion,
  isUnboundDevBuildVersion,
} from './gameVersion.ts';

export const MOD_API_VERSION = 1;
export const SUPPORTED_MOD_SCHEMA_VERSIONS = [1, 2] as const;

export const RUNTIME_CAPABILITIES = [
  'content.core',
  'content.schema.v1',
  'content.schema.v2',
  'world.spawning',
  'events.engine',
  'audio.spatial',
  'triggers',
  'events',
  'spawn_rules',
  'spawns',
  'npcs',
  'weapons',
  'items',
  'armor',
  'tools',
  'consumables',
  'resources',
  'recipes',
  'characters',
  'animals',
  'creatures',
  'monsters',
  'woa3d_models',
  'models_3d',
  'models',
  'animations',
  'sounds',
  'music',
  'particles',
  'effects',
  'shaders',
  'materials',
  'blocks',
  'structures',
  'buildings',
  'decorations',
  'biomes',
  'quests',
  'dialogues',
  'dialogs',
  'loot_tables',
  'world_rules',
  'localization',
  'configuration',
] as const;

export type RuntimeCapability = (typeof RUNTIME_CAPABILITIES)[number];

const CAPABILITY_ALIASES: Record<string, RuntimeCapability> = {
  content_core: 'content.core',
  'content.core': 'content.core',
  schema_v1: 'content.schema.v1',
  'content.schema.v1': 'content.schema.v1',
  schema_v2: 'content.schema.v2',
  'content.schema.v2': 'content.schema.v2',
  world_spawning: 'world.spawning',
  'world.spawning': 'world.spawning',
  events_engine: 'events.engine',
  'events.engine': 'events.engine',
  spatial_audio: 'audio.spatial',
  audio_spatial: 'audio.spatial',
  'audio.spatial': 'audio.spatial',
  trigger: 'triggers',
  event: 'events',
  world_events: 'events',
  mod_events: 'events',
  spawn: 'spawn_rules',
  spawns: 'spawns',
  spawn_rule: 'spawn_rules',
  spawn_rules: 'spawn_rules',
  spawn_locations: 'spawn_rules',
  world_spawns: 'spawn_rules',
  npc: 'npcs',
  weapon: 'weapons',
  item: 'items',
  armour: 'armor',
  tool: 'tools',
  consumable: 'consumables',
  resource: 'resources',
  recipe: 'recipes',
  character: 'characters',
  animal: 'animals',
  creature: 'creatures',
  monster: 'monsters',
  woa3d: 'woa3d_models',
  woa3d_model: 'woa3d_models',
  model_3d: 'models_3d',
  '3d_model': 'models_3d',
  '3d_models': 'models_3d',
  model: 'models',
  animation: 'animations',
  sound: 'sounds',
  audio: 'sounds',
  sfx: 'sounds',
  particle: 'particles',
  vfx: 'effects',
  effect: 'effects',
  shader: 'shaders',
  material: 'materials',
  block: 'blocks',
  structure: 'structures',
  building: 'buildings',
  decoration: 'decorations',
  biome: 'biomes',
  quest: 'quests',
  dialogue: 'dialogues',
  dialog: 'dialogs',
  dialogs: 'dialogs',
  npc_dialogue: 'dialogues',
  loot: 'loot_tables',
  loot_table: 'loot_tables',
  world_rule: 'world_rules',
  worldrules: 'world_rules',
  loottables: 'loot_tables',
  rules: 'world_rules',
  i18n: 'localization',
  lang: 'localization',
  config: 'configuration',
  settings: 'configuration',
};

export const RUNTIME_CAPABILITY_SET = new Set<string>(RUNTIME_CAPABILITIES);

export function normalizeCapabilityName(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return CAPABILITY_ALIASES[clean] ?? clean;
}

export interface DynamicRuntimeCapabilitiesInput {
  registeredHandlers?: Iterable<string>;
  supportsSpatialAudio?: boolean;
  supports3dModels?: boolean;
  supportsAnimations?: boolean;
  supportsSpawning?: boolean;
  supportsEvents?: boolean;
  supportedSchemaVersions?: readonly number[];
}

export function buildDynamicRuntimeCapabilities(
  input: DynamicRuntimeCapabilitiesInput = {},
): Set<string> {
  const caps = new Set<string>(['content.core']);
  const schemas = input.supportedSchemaVersions ?? SUPPORTED_MOD_SCHEMA_VERSIONS;
  for (const s of schemas) {
    caps.add(`content.schema.v${s}`);
  }

  if (input.registeredHandlers) {
    for (const rawHandler of input.registeredHandlers) {
      const clean = normalizeCapabilityName(rawHandler);
      if (clean) caps.add(clean);
      if (clean === 'dialogues') caps.add('dialogs');
      if (clean === 'spawns' || clean === 'spawn_rules') {
        caps.add('spawns');
        caps.add('spawn_rules');
        caps.add('world.spawning');
      }
      if (clean === 'events' || clean === 'triggers') {
        caps.add('events');
        caps.add('triggers');
        caps.add('events.engine');
      }
      if (clean === 'models') {
        caps.add('woa3d_models');
        caps.add('models_3d');
      }
    }
  } else {
    for (const c of RUNTIME_CAPABILITIES) {
      caps.add(c);
    }
  }

  if (input.supportsSpatialAudio !== false) {
    caps.add('audio.spatial');
  }
  if (input.supports3dModels !== false) {
    caps.add('woa3d_models');
    caps.add('models_3d');
    caps.add('models');
  }
  if (input.supportsAnimations !== false) {
    caps.add('animations');
  }
  if (input.supportsSpawning !== false) {
    caps.add('world.spawning');
    caps.add('spawns');
    caps.add('spawn_rules');
  }
  if (input.supportsEvents !== false) {
    caps.add('events.engine');
    caps.add('events');
    caps.add('triggers');
  }

  return caps;
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  preRelease: string | null;
}

const EXACT_SEMVER_REGEX =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/i;

export function isBareSemverVersion(raw: string): boolean {
  return typeof raw === 'string' && EXACT_SEMVER_REGEX.test(raw.trim());
}

export function normalizeBareSemverString(raw: string): string {
  return raw.trim().replace(/^v/i, '').split('+')[0];
}

export function parseSemver(version: string): ParsedSemver | null {
  if (typeof version !== 'string') return null;
  const match = EXACT_SEMVER_REGEX.exec(version.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    preRelease: match[4] ?? null,
  };
}

function comparePreRelease(a: string | null, b: string | null): -1 | 0 | 1 {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;

  const aParts = a.split('.');
  const bParts = b.split('.');
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const ap = aParts[i];
    const bp = bParts[i];
    if (ap === undefined) return -1;
    if (bp === undefined) return 1;
    const aNum = /^\d+$/.test(ap) ? Number(ap) : null;
    const bNum = /^\d+$/.test(bp) ? Number(bp) : null;
    if (aNum !== null && bNum !== null) {
      if (aNum !== bNum) return aNum < bNum ? -1 : 1;
    } else if (aNum !== null && bNum === null) {
      return -1;
    } else if (aNum === null && bNum !== null) {
      return 1;
    } else if (ap !== bp) {
      return ap < bp ? -1 : 1;
    }
  }
  return 0;
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid semantic version comparison: "${a}" vs "${b}"`);
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  return comparePreRelease(pa.preRelease, pb.preRelease);
}

interface PartialVersion {
  major: number | 'x';
  minor: number | 'x';
  patch: number | 'x';
  preRelease: string | null;
}

function parsePartialVersion(raw: string): PartialVersion | null {
  const cleaned = raw.trim().replace(/^v/i, '').split('+')[0];
  if (!cleaned) return null;
  if (cleaned === '*' || cleaned.toLowerCase() === 'x') {
    return { major: 'x', minor: 'x', patch: 'x', preRelease: null };
  }
  const [corePart, prePart] = cleaned.split('-', 2);
  const segs = corePart.split('.');
  if (segs.length === 0 || segs.length > 3) return null;

  const parseSeg = (s: string | undefined): number | 'x' | null => {
    if (s === undefined || s === '*' || s.toLowerCase() === 'x') return 'x';
    if (!/^(0|[1-9]\d*)$/.test(s)) return null;
    return Number(s);
  };

  const maj = parseSeg(segs[0]);
  if (maj === null) return null;
  if (maj === 'x') return { major: 'x', minor: 'x', patch: 'x', preRelease: null };

  const min = segs.length >= 2 ? parseSeg(segs[1]) : 'x';
  if (min === null) return null;
  const pat = segs.length === 3 ? parseSeg(segs[2]) : 'x';
  if (pat === null) return null;

  return {
    major: maj,
    minor: min,
    patch: min === 'x' ? 'x' : pat,
    preRelease: prePart ?? null,
  };
}

function partialToLowerBound(pv: PartialVersion): ParsedSemver {
  return {
    major: pv.major === 'x' ? 0 : pv.major,
    minor: pv.minor === 'x' ? 0 : pv.minor,
    patch: pv.patch === 'x' ? 0 : pv.patch,
    preRelease: pv.preRelease,
  };
}

function compareParsed(a: ParsedSemver, b: ParsedSemver): -1 | 0 | 1 {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return comparePreRelease(a.preRelease, b.preRelease);
}

function satisfiesToken(ver: ParsedSemver, token: string): boolean {
  const t = token.trim();
  if (!t || t === '*' || t.toLowerCase() === 'x') return true;

  if (t.startsWith('^')) {
    const pv = parsePartialVersion(t.slice(1));
    if (!pv || pv.major === 'x') return false;
    const min = partialToLowerBound(pv);
    if (compareParsed(ver, min) < 0) return false;
    let maxExclusive: ParsedSemver;
    if (pv.major > 0) {
      maxExclusive = { major: pv.major + 1, minor: 0, patch: 0, preRelease: null };
    } else if (pv.minor !== 'x' && pv.minor > 0) {
      maxExclusive = { major: 0, minor: pv.minor + 1, patch: 0, preRelease: null };
    } else if (pv.patch !== 'x') {
      maxExclusive = { major: 0, minor: 0, patch: pv.patch + 1, preRelease: null };
    } else {
      return true;
    }
    return compareParsed(ver, maxExclusive) < 0;
  }

  if (t.startsWith('~')) {
    const pv = parsePartialVersion(t.slice(1));
    if (!pv || pv.major === 'x') return false;
    const min = partialToLowerBound(pv);
    if (compareParsed(ver, min) < 0) return false;
    if (pv.minor === 'x') {
      return compareParsed(ver, { major: pv.major + 1, minor: 0, patch: 0, preRelease: null }) < 0;
    }
    return (
      compareParsed(ver, {
        major: pv.major,
        minor: pv.minor + 1,
        patch: 0,
        preRelease: null,
      }) < 0
    );
  }

  let op: '>=' | '<=' | '>' | '<' | '=' | null = null;
  let rest = t;
  for (const candidate of ['>=', '<=', '>', '<', '='] as const) {
    if (t.startsWith(candidate)) {
      op = candidate;
      rest = t.slice(candidate.length).trim();
      break;
    }
  }

  const pv = parsePartialVersion(rest);
  if (!pv) return false;

  if (op === null) {
    if (pv.major !== 'x' && ver.major !== pv.major) return false;
    if (pv.minor !== 'x' && ver.minor !== pv.minor) return false;
    if (pv.patch !== 'x' && ver.patch !== pv.patch) return false;
    if (pv.preRelease !== null && ver.preRelease !== pv.preRelease) return false;
    if (pv.preRelease === null && ver.preRelease !== null && pv.patch !== 'x') return false;
    return true;
  }

  if (pv.major === 'x' || pv.minor === 'x' || pv.patch === 'x') {
    const low = partialToLowerBound(pv);
    if (op === '>=') return compareParsed(ver, low) >= 0;
    if (op === '>') {
      if (pv.major === 'x') return true;
      const bump =
        pv.minor === 'x'
          ? { major: pv.major + 1, minor: 0, patch: 0, preRelease: null }
          : { major: pv.major, minor: pv.minor + 1, patch: 0, preRelease: null };
      return compareParsed(ver, bump) >= 0;
    }
    if (op === '<') return compareParsed(ver, low) < 0;
    if (op === '<=') {
      if (pv.major === 'x') return true;
      const bump =
        pv.minor === 'x'
          ? { major: pv.major + 1, minor: 0, patch: 0, preRelease: null }
          : { major: pv.major, minor: pv.minor + 1, patch: 0, preRelease: null };
      return compareParsed(ver, bump) < 0;
    }
    return satisfiesToken(ver, rest);
  }

  const target: ParsedSemver = {
    major: pv.major,
    minor: pv.minor,
    patch: pv.patch,
    preRelease: pv.preRelease,
  };
  const cmp = compareParsed(ver, target);
  switch (op) {
    case '>=':
      return cmp >= 0;
    case '<=':
      return cmp <= 0;
    case '>':
      return cmp > 0;
    case '<':
      return cmp < 0;
    case '=':
      return cmp === 0;
  }
}

function parseBranchTokens(branch: string): string[] {
  const hyphenMatch = /^\s*([^\s]+)\s+-\s+([^\s]+)\s*$/.exec(branch);
  if (hyphenMatch) {
    return [`>=${hyphenMatch[1]}`, `<=${hyphenMatch[2]}`];
  }
  return branch.trim().split(/\s+/).filter(Boolean);
}

/**
 * Pure SemVer range matching (e.g. "^1.1.24", ">=1.1.24 <=1.1.26", "1.1.24 - 1.1.26", "=1.1.25").
 */
export function satisfiesSemverRange(version: string, rangeExpr: string): boolean {
  const parsed = parseSemver(version);
  if (!parsed) return false;
  if (typeof rangeExpr !== 'string' || !rangeExpr.trim()) return false;

  const orBranches = rangeExpr.split('||').map((s) => s.trim()).filter(Boolean);
  if (orBranches.length === 0) return false;

  return orBranches.some((branch) => {
    const tokens = parseBranchTokens(branch);
    if (tokens.length === 0) return false;
    return tokens.every((tok) => satisfiesToken(parsed, tok));
  });
}

export function isValidSemverRangeSyntax(rangeExpr: string): boolean {
  if (typeof rangeExpr !== 'string' || !rangeExpr.trim()) return false;
  const branches = rangeExpr.split('||').map((s) => s.trim()).filter(Boolean);
  if (branches.length === 0) return false;
  const dummy: ParsedSemver = { major: 1, minor: 0, patch: 0, preRelease: null };
  return branches.every((branch) => {
    const tokens = parseBranchTokens(branch);
    if (tokens.length === 0) return false;
    return tokens.every((t) => {
      const stripped = t.replace(/^(>=|<=|>|<|=|\^|~)/, '').trim();
      if (!stripped && (t === '*' || t.toLowerCase() === 'x')) return true;
      const pv = parsePartialVersion(stripped);
      if (!pv) return false;
      void satisfiesToken(dummy, t);
      return true;
    });
  });
}

export interface ModCapabilityEvaluationResult {
  ok: boolean;
  modApiVersion: number;
  schemaVersion: number;
  declaredCapabilities: string[];
  inferredCapabilities: string[];
  missingCapabilities: string[];
  reason?: string;
}

export function evaluateModCapabilities(input: {
  modApiVersion?: number;
  schemaVersion?: number;
  requiredCapabilities?: unknown;
  features?: unknown;
  presentFolders?: string[];
  contentCategories?: string[];
  hasSpawns?: boolean;
  hasEvents?: boolean;
  hasWoa3dModels?: boolean;
  currentModApiVersion?: number;
  supportedSchemaVersions?: readonly number[];
  availableCapabilities?: ReadonlySet<string>;
}): ModCapabilityEvaluationResult {
  const currentApi = input.currentModApiVersion ?? MOD_API_VERSION;
  const supportedSchemas = input.supportedSchemaVersions ?? SUPPORTED_MOD_SCHEMA_VERSIONS;
  const availableCaps = input.availableCapabilities ?? RUNTIME_CAPABILITY_SET;
  const modApiVersion =
    input.modApiVersion === undefined || input.modApiVersion === null
      ? 1
      : typeof input.modApiVersion === 'number' && Number.isFinite(input.modApiVersion)
        ? Math.trunc(input.modApiVersion)
        : -1;
  const schemaVersion =
    input.schemaVersion === undefined || input.schemaVersion === null
      ? 1
      : typeof input.schemaVersion === 'number' && Number.isFinite(input.schemaVersion)
        ? Math.trunc(input.schemaVersion)
        : -1;

  const declaredCapabilities: string[] = [];
  const collectCaps = (rawList: unknown) => {
    if (!Array.isArray(rawList)) return;
    for (const entry of rawList) {
      if (typeof entry !== 'string' || !entry.trim()) continue;
      const norm = normalizeCapabilityName(entry);
      if (!declaredCapabilities.includes(norm)) {
        declaredCapabilities.push(norm);
      }
    }
  };
  collectCaps(input.requiredCapabilities);
  collectCaps(input.features);

  const inferredCapabilities: string[] = [];
  const addInferred = (cap: string) => {
    const norm = normalizeCapabilityName(cap);
    if (!inferredCapabilities.includes(norm)) {
      inferredCapabilities.push(norm);
    }
  };

  for (const folder of input.presentFolders ?? []) {
    if (folder === 'assets' || folder === 'data') continue;
    addInferred(folder);
  }
  for (const cat of input.contentCategories ?? []) {
    if (cat === 'data' || cat === 'assets') continue;
    addInferred(cat);
  }
  if (input.hasSpawns) addInferred('spawn_rules');
  if (input.hasEvents) addInferred('triggers');
  if (input.hasWoa3dModels) {
    addInferred('woa3d_models');
    addInferred('models_3d');
  }

  const missingCapabilities = declaredCapabilities.filter((cap) => !availableCaps.has(cap));

  if (modApiVersion < 1 || modApiVersion > currentApi) {
    return {
      ok: false,
      modApiVersion,
      schemaVersion,
      declaredCapabilities,
      inferredCapabilities,
      missingCapabilities,
      reason: `Mod requires modApiVersion v${modApiVersion}, but runtime supports up to v${currentApi}.`,
    };
  }

  if (!supportedSchemas.includes(schemaVersion)) {
    return {
      ok: false,
      modApiVersion,
      schemaVersion,
      declaredCapabilities,
      inferredCapabilities,
      missingCapabilities,
      reason: `Mod requires schemaVersion v${schemaVersion}, but runtime supports ${supportedSchemas.map((v) => `v${v}`).join(', ')}.`,
    };
  }

  if (missingCapabilities.length > 0) {
    return {
      ok: false,
      modApiVersion,
      schemaVersion,
      declaredCapabilities,
      inferredCapabilities,
      missingCapabilities,
      reason: `Mod requires unsupported runtime capabilities: ${missingCapabilities.join(', ')}.`,
    };
  }

  return {
    ok: true,
    modApiVersion,
    schemaVersion,
    declaredCapabilities,
    inferredCapabilities,
    missingCapabilities: [],
  };
}

export type ModCompatibilityLevel = 'exact' | 'older_compatible' | 'incompatible';

export type ModCompatibilityReasonCode =
  | 'COMPATIBLE_EXACT'
  | 'COMPATIBLE_OLDER_VERSION'
  | 'FUTURE_GAME_VERSION_REQUIRED'
  | 'BELOW_MIN_SUPPORTED_GAME_VERSION'
  | 'ABOVE_MAX_GAME_VERSION'
  | 'UNSUPPORTED_GAME_VERSION_RANGE'
  | 'INVALID_GAME_VERSION'
  | 'INVALID_SUPPORTED_GAME_VERSION'
  | 'UNSUPPORTED_MOD_API_VERSION'
  | 'UNSUPPORTED_MOD_SCHEMA_VERSION'
  | 'MISSING_RUNTIME_CAPABILITY';

export interface ModCompatibilityMetadataInput {
  modId?: string;
  name?: string;
  supportedGameVersion?: string;
  targetGameVersion?: string;
  minGameVersion?: string;
  minimumGameVersion?: string;
  maxGameVersion?: string;
  maximumGameVersion?: string;
  modApiVersion?: number;
  schemaVersion?: number;
  requiredCapabilities?: string[];
  features?: string[];
}

export interface NormalizedManifestCompatibilityMetadata {
  supportedGameVersion: string;
  targetGameVersion?: string;
  minGameVersion?: string;
  maxGameVersion?: string;
  explicitModApiVersion?: number;
  explicitSchemaVersion?: number;
  hasAnyGameVersionConstraint: boolean;
}

export function normalizeManifestCompatibilityMetadata(
  raw: Record<string, unknown>,
): NormalizedManifestCompatibilityMetadata {
  const compatObj =
    raw.compatibility &&
    typeof raw.compatibility === 'object' &&
    !Array.isArray(raw.compatibility)
      ? (raw.compatibility as Record<string, unknown>)
      : null;

  const pickStr = (val: unknown): string | undefined =>
    typeof val === 'string' && val.trim() ? val.trim() : undefined;

  const pickIntOrNaN = (val: unknown): number | undefined => {
    if (val === undefined || val === null) return undefined;
    if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val);
    return Number.NaN;
  };

  const targetGameVersion =
    pickStr(raw.targetGameVersion) ?? pickStr(compatObj?.targetGameVersion);
  const minGameVersion =
    pickStr(raw.minGameVersion) ??
    pickStr(raw.minimumGameVersion) ??
    pickStr(compatObj?.minGameVersion) ??
    pickStr(compatObj?.minimumGameVersion);
  const maxGameVersion =
    pickStr(raw.maxGameVersion) ??
    pickStr(raw.maximumGameVersion) ??
    pickStr(compatObj?.maxGameVersion) ??
    pickStr(compatObj?.maximumGameVersion);
  const explicitSupported =
    pickStr(raw.supportedGameVersion) ??
    pickStr(compatObj?.supportedGameVersion) ??
    pickStr(raw.gameVersion) ??
    pickStr(compatObj?.gameVersion);
  const supportedGameVersion = explicitSupported ?? targetGameVersion ?? '';

  const explicitModApiVersion =
    pickIntOrNaN(raw.modApiVersion) ??
    pickIntOrNaN(raw.apiVersion) ??
    pickIntOrNaN(compatObj?.modApiVersion) ??
    pickIntOrNaN(compatObj?.apiVersion);

  const explicitSchemaVersion =
    pickIntOrNaN(raw.schemaVersion) ??
    pickIntOrNaN(raw.contentSchemaVersion) ??
    pickIntOrNaN(raw.modSchemaVersion) ??
    pickIntOrNaN(compatObj?.schemaVersion) ??
    pickIntOrNaN(compatObj?.contentSchemaVersion) ??
    pickIntOrNaN(compatObj?.modSchemaVersion);

  return {
    supportedGameVersion,
    ...(targetGameVersion ? { targetGameVersion } : {}),
    ...(minGameVersion ? { minGameVersion } : {}),
    ...(maxGameVersion ? { maxGameVersion } : {}),
    ...(explicitModApiVersion !== undefined ? { explicitModApiVersion } : {}),
    ...(explicitSchemaVersion !== undefined ? { explicitSchemaVersion } : {}),
    hasAnyGameVersionConstraint: Boolean(
      supportedGameVersion || targetGameVersion || minGameVersion || maxGameVersion,
    ),
  };
}

export interface ModCompatibilityCheckOptions {
  minSupportedGameVersion?: string;
  currentModApiVersion?: number;
  supportedSchemaVersions?: readonly number[];
  availableCapabilities?: ReadonlySet<string>;
}

export interface ModCompatibilityResult {
  compatible: boolean;
  compatibilityLevel: ModCompatibilityLevel;
  reasonCode: ModCompatibilityReasonCode;
  currentGameVersion: string;
  minSupportedGameVersion: string;
  requiredVersion?: string;
  minVersion?: string;
  maxVersion?: string;
  playerMessage: string;
  diagnosticMessage: string;
  capabilityCheck: ModCapabilityEvaluationResult;
}

function extractMinimumLowerBoundFromRange(rangeExpr: string): string | null {
  const branches = rangeExpr.split('||').map((s) => s.trim()).filter(Boolean);
  let lowest: string | null = null;
  for (const branch of branches) {
    const tokens = parseBranchTokens(branch);
    for (const tok of tokens) {
      const m = /^(?:>=|\^|~|=|>)?\s*(v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?)$/i.exec(
        tok,
      );
      if (!m) continue;
      if (tok.startsWith('<')) continue;
      const clean = normalizeBareSemverString(m[1]);
      if (parseSemver(clean)) {
        if (!lowest || compareSemver(clean, lowest) < 0) {
          lowest = clean;
        }
      }
    }
  }
  return lowest;
}

function buildFutureVersionMessages(required: string, current: string): {
  playerMessage: string;
  diagnosticMessage: string;
} {
  return {
    playerMessage:
      `Mod requires World of Adventure ${required} or newer.\n` +
      `Current game version: ${current}.\n` +
      `Please update the game or install a compatible version of the mod.`,
    diagnosticMessage: `Mod requires World of Adventure ${required} or newer, but this game is ${current}.`,
  };
}

/**
 * Centralized World of Adventure mod version & capability compatibility evaluator.
 *
 * Rules:
 * - Numeric major.minor.patch comparison (never string comparison).
 * - Bare `supportedGameVersion` (e.g. "1.1.24", "1.1.25", "1.1.26") means minimum target version (`>= target`):
 *   - Rejected if target > currentGameVersion (requires a newer game release).
 *   - Rejected if target < MINIMUM_SUPPORTED_GAME_VERSION (1.1.24).
 *   - Loaded with `compatibilityLevel: 'older_compatible'` if `floor <= target < currentGameVersion`.
 *   - Loaded with `compatibilityLevel: 'exact'` if `target === currentGameVersion`.
 * - Explicit `minGameVersion`, `maxGameVersion`, and SemVer range expressions (`>=`, `<=`, `^`, `~`, `=`, `x`, `a - b`)
 *   are strictly checked numerically against `currentGameVersion` and the compatibility floor.
 */
export function isModCompatible(
  modMetadata: ModCompatibilityMetadataInput,
  currentGameVersion: string = getCurrentGameVersion(),
  options: ModCompatibilityCheckOptions = {},
): ModCompatibilityResult {
  const current = parseSemver(currentGameVersion)
    ? normalizeBareSemverString(currentGameVersion)
    : getCurrentGameVersion();
  const floorRaw = options.minSupportedGameVersion ?? MINIMUM_SUPPORTED_GAME_VERSION;
  const floor = parseSemver(floorRaw)
    ? normalizeBareSemverString(floorRaw)
    : MINIMUM_SUPPORTED_GAME_VERSION;

  const capabilityCheck = evaluateModCapabilities({
    modApiVersion: modMetadata.modApiVersion,
    schemaVersion: modMetadata.schemaVersion,
    requiredCapabilities: modMetadata.requiredCapabilities,
    features: modMetadata.features,
    currentModApiVersion: options.currentModApiVersion,
    supportedSchemaVersions: options.supportedSchemaVersions,
    availableCapabilities: options.availableCapabilities,
  });

  const makeFailure = (
    reasonCode: ModCompatibilityReasonCode,
    playerMessage: string,
    diagnosticMessage: string,
    extra?: { requiredVersion?: string; minVersion?: string; maxVersion?: string },
  ): ModCompatibilityResult => ({
    compatible: false,
    compatibilityLevel: 'incompatible',
    reasonCode,
    currentGameVersion: current,
    minSupportedGameVersion: floor,
    requiredVersion: extra?.requiredVersion,
    minVersion: extra?.minVersion,
    maxVersion: extra?.maxVersion,
    playerMessage,
    diagnosticMessage,
    capabilityCheck,
  });

  if (!parseSemver(current)) {
    return makeFailure(
      'INVALID_GAME_VERSION',
      `Invalid game version "${currentGameVersion}".`,
      `Invalid current game version "${currentGameVersion}".`,
    );
  }

  if (!capabilityCheck.ok) {
    const capReason: ModCompatibilityReasonCode =
      capabilityCheck.missingCapabilities.length > 0
        ? 'MISSING_RUNTIME_CAPABILITY'
        : capabilityCheck.modApiVersion < 1 ||
            capabilityCheck.modApiVersion > (options.currentModApiVersion ?? MOD_API_VERSION)
          ? 'UNSUPPORTED_MOD_API_VERSION'
          : 'UNSUPPORTED_MOD_SCHEMA_VERSION';
    const msg = capabilityCheck.reason ?? 'Unsupported mod runtime requirement.';
    return makeFailure(capReason, msg, msg);
  }

  const rawTarget =
    typeof modMetadata.targetGameVersion === 'string'
      ? modMetadata.targetGameVersion.trim()
      : '';
  const rawSupported =
    typeof modMetadata.supportedGameVersion === 'string' && modMetadata.supportedGameVersion.trim()
      ? modMetadata.supportedGameVersion.trim()
      : rawTarget;
  const rawMin =
    typeof modMetadata.minGameVersion === 'string' && modMetadata.minGameVersion.trim()
      ? modMetadata.minGameVersion.trim()
      : typeof modMetadata.minimumGameVersion === 'string'
        ? modMetadata.minimumGameVersion.trim()
        : '';
  const rawMax =
    typeof modMetadata.maxGameVersion === 'string' && modMetadata.maxGameVersion.trim()
      ? modMetadata.maxGameVersion.trim()
      : typeof modMetadata.maximumGameVersion === 'string'
        ? modMetadata.maximumGameVersion.trim()
        : '';

  if (rawMin && !parseSemver(rawMin)) {
    return makeFailure(
      'INVALID_SUPPORTED_GAME_VERSION',
      `Invalid minimum game version "${rawMin}".`,
      `Invalid minGameVersion "${rawMin}".`,
    );
  }
  if (rawMax && !parseSemver(rawMax)) {
    return makeFailure(
      'INVALID_SUPPORTED_GAME_VERSION',
      `Invalid maximum game version "${rawMax}".`,
      `Invalid maxGameVersion "${rawMax}".`,
    );
  }
  if (rawTarget && !parseSemver(rawTarget)) {
    return makeFailure(
      'INVALID_SUPPORTED_GAME_VERSION',
      `Invalid target game version "${rawTarget}".`,
      `Invalid targetGameVersion "${rawTarget}".`,
    );
  }

  const minClean = rawMin ? normalizeBareSemverString(rawMin) : undefined;
  const maxClean = rawMax ? normalizeBareSemverString(rawMax) : undefined;

  if (minClean && maxClean && compareSemver(minClean, maxClean) > 0) {
    return makeFailure(
      'INVALID_SUPPORTED_GAME_VERSION',
      `Invalid game version bounds: minimum (${minClean}) exceeds maximum (${maxClean}).`,
      `Contradictory game version bounds: minGameVersion ${minClean} > maxGameVersion ${maxClean}.`,
      { minVersion: minClean, maxVersion: maxClean },
    );
  }

  if (rawSupported && !isValidSemverRangeSyntax(rawSupported)) {
    return makeFailure(
      'INVALID_SUPPORTED_GAME_VERSION',
      `Invalid supported game version expression "${rawSupported}".`,
      `Invalid supportedGameVersion "${rawSupported}".`,
      { minVersion: minClean, maxVersion: maxClean },
    );
  }

  const isUnboundDev = isUnboundDevBuildVersion(current);
  const parsedCurrent = parseSemver(current);
  const evalCurrent =
    !isUnboundDev && isDevelopmentBuildVersion(current) && parsedCurrent
      ? `${parsedCurrent.major}.${parsedCurrent.minor}.${parsedCurrent.patch}`
      : current;

  if (!isUnboundDev) {
    // 1. Check explicit minGameVersion against evalCurrent
    if (minClean && compareSemver(evalCurrent, minClean) < 0) {
      const msgs = buildFutureVersionMessages(minClean, current);
      return makeFailure('FUTURE_GAME_VERSION_REQUIRED', msgs.playerMessage, msgs.diagnosticMessage, {
        requiredVersion: minClean,
        minVersion: minClean,
        maxVersion: maxClean,
      });
    }

    // 2. Check explicit maxGameVersion against floor & evalCurrent
    if (maxClean) {
      if (compareSemver(maxClean, floor) < 0) {
        const msg = `Mod supports up to World of Adventure ${maxClean}, which is below minimum supported version ${floor} (game is ${current}).`;
        return makeFailure(
          'BELOW_MIN_SUPPORTED_GAME_VERSION',
          `Unsupported mod version.\n${msg}`,
          msg,
          { requiredVersion: maxClean, minVersion: minClean, maxVersion: maxClean },
        );
      }
      if (compareSemver(evalCurrent, maxClean) > 0) {
        return makeFailure(
          'ABOVE_MAX_GAME_VERSION',
          `Unsupported mod version.\nThis mod supports World of Adventure up to ${maxClean}.\nYour game version is ${current}.`,
          `Mod maxGameVersion ${maxClean} is older than current game version ${current}.`,
          { requiredVersion: maxClean, minVersion: minClean, maxVersion: maxClean },
        );
      }
    }
  } else {
    // Untagged local development build (e.g. 0.0.0-dev without git tags):
    // Still enforce minimum supported game version floor on explicit bounds.
    if (maxClean && compareSemver(maxClean, floor) < 0) {
      const msg = `Mod supports up to World of Adventure ${maxClean}, which is below minimum supported version ${floor} (game is ${current}).`;
      return makeFailure(
        'BELOW_MIN_SUPPORTED_GAME_VERSION',
        `Unsupported mod version.\n${msg}`,
        msg,
        { requiredVersion: maxClean, minVersion: minClean, maxVersion: maxClean },
      );
    }
  }

  // 3. Evaluate supportedGameVersion
  let olderCompatible = false;

  if (rawSupported) {
    if (isBareSemverVersion(rawSupported)) {
      const targetClean = normalizeBareSemverString(rawSupported);

      if (isUnboundDev) {
        if (!isUnboundDevBuildVersion(targetClean)) {
          if (compareSemver(targetClean, floor) < 0) {
            const diag = `Mod targets World of Adventure ${targetClean}, which is below minimum supported game version ${floor} (game is ${current}).`;
            return makeFailure(
              'BELOW_MIN_SUPPORTED_GAME_VERSION',
              `Unsupported mod version.\nThis mod targets World of Adventure ${targetClean} (minimum supported: ${floor}).\nYour game version is ${current}.`,
              diag,
              {
                requiredVersion: targetClean,
                minVersion: minClean ?? targetClean,
                maxVersion: maxClean,
              },
            );
          }
          olderCompatible = true;
        }
      } else {
        const cmpCurrent = compareSemver(targetClean, evalCurrent);
        if (cmpCurrent > 0) {
          const msgs = buildFutureVersionMessages(targetClean, current);
          return makeFailure(
            'FUTURE_GAME_VERSION_REQUIRED',
            msgs.playerMessage,
            msgs.diagnosticMessage,
            {
              requiredVersion: targetClean,
              minVersion: minClean ?? targetClean,
              maxVersion: maxClean,
            },
          );
        }

        if (compareSemver(targetClean, floor) < 0) {
          const diag = `Mod targets World of Adventure ${targetClean}, which is below minimum supported game version ${floor} (game is ${current}).`;
          return makeFailure(
            'BELOW_MIN_SUPPORTED_GAME_VERSION',
            `Unsupported mod version.\nThis mod targets World of Adventure ${targetClean} (minimum supported: ${floor}).\nYour game version is ${current}.`,
            diag,
            {
              requiredVersion: targetClean,
              minVersion: minClean ?? targetClean,
              maxVersion: maxClean,
            },
          );
        }

        if (cmpCurrent < 0) {
          olderCompatible = true;
        }
      }
    } else {
      // SemVer range expression (e.g. ">=1.1.24", "^1.1.24", "=1.1.25", "1.1.24 - 1.1.26")
      if (isUnboundDev) {
        const devProbeVersions = [floor, '1.1.24', '1.1.25', '1.1.26', '1.1.27', '1.2.0', '2.0.0'];
        const matchesCompatibleRange = devProbeVersions.some(
          (probe) => compareSemver(probe, floor) >= 0 && satisfiesSemverRange(probe, rawSupported),
        );
        if (!matchesCompatibleRange) {
          const lower = extractMinimumLowerBoundFromRange(rawSupported);
          return makeFailure(
            'UNSUPPORTED_GAME_VERSION_RANGE',
            `Unsupported mod version.\nThis mod requires World of Adventure ${rawSupported}.\nYour game version is ${current}.`,
            `Mod requires game version "${rawSupported}", current game version is ${current}.`,
            { requiredVersion: lower ?? rawSupported, minVersion: minClean, maxVersion: maxClean },
          );
        }
      } else if (!satisfiesSemverRange(evalCurrent, rawSupported)) {
        const lower = extractMinimumLowerBoundFromRange(rawSupported);
        if (lower && compareSemver(lower, evalCurrent) > 0) {
          const msgs = buildFutureVersionMessages(lower, current);
          return makeFailure(
            'FUTURE_GAME_VERSION_REQUIRED',
            msgs.playerMessage,
            msgs.diagnosticMessage,
            { requiredVersion: lower, minVersion: minClean ?? lower, maxVersion: maxClean },
          );
        }
        return makeFailure(
          'UNSUPPORTED_GAME_VERSION_RANGE',
          `Unsupported mod version.\nThis mod requires World of Adventure ${rawSupported}.\nYour game version is ${current}.`,
          `Mod requires game version "${rawSupported}", current game version is ${current}.`,
          { requiredVersion: lower ?? rawSupported, minVersion: minClean, maxVersion: maxClean },
        );
      }
    }
  } else if (minClean && compareSemver(minClean, floor) < 0) {
    const diag = `Mod requires minimum game version ${minClean}, which is below minimum supported game version ${floor}.`;
    return makeFailure(
      'BELOW_MIN_SUPPORTED_GAME_VERSION',
      `Unsupported mod version.\n${diag}\nYour game version is ${current}.`,
      diag,
      { requiredVersion: minClean, minVersion: minClean, maxVersion: maxClean },
    );
  }

  if (olderCompatible) {
    return {
      compatible: true,
      compatibilityLevel: 'older_compatible',
      reasonCode: 'COMPATIBLE_OLDER_VERSION',
      currentGameVersion: current,
      minSupportedGameVersion: floor,
      requiredVersion: rawSupported ? normalizeBareSemverString(rawSupported) : minClean,
      minVersion: minClean,
      maxVersion: maxClean,
      playerMessage: 'Compatible mod. This mod was created for an older compatible game version.',
      diagnosticMessage: 'Compatible mod. This mod was created for an older compatible game version.',
      capabilityCheck,
    };
  }

  return {
    compatible: true,
    compatibilityLevel: 'exact',
    reasonCode: 'COMPATIBLE_EXACT',
    currentGameVersion: current,
    minSupportedGameVersion: floor,
    requiredVersion: rawSupported || minClean || current,
    minVersion: minClean,
    maxVersion: maxClean,
    playerMessage: 'Compatible with current game version.',
    diagnosticMessage: 'Compatible with current game version.',
    capabilityCheck,
  };
}
