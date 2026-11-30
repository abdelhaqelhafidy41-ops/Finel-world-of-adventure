import {
  CURRENT_GAME_VERSION,
  MINIMUM_SUPPORTED_GAME_VERSION,
  getBuildVersionInfo,
  getCurrentGameVersion,
  isDevelopmentBuildVersion,
  isReleaseBuildVersion,
} from '../../../shared/gameVersion';
import {
  MOD_API_VERSION,
  SUPPORTED_MOD_SCHEMA_VERSIONS,
  type ModCapabilityEvaluationResult,
  type ModCompatibilityLevel,
} from '../../../shared/modCompatibility';
import type { ModSoundCueMap } from '../inventory/inventoryTypes';

export {
  CURRENT_GAME_VERSION,
  MINIMUM_SUPPORTED_GAME_VERSION,
  MOD_API_VERSION,
  SUPPORTED_MOD_SCHEMA_VERSIONS,
  getBuildVersionInfo,
  getCurrentGameVersion,
  isDevelopmentBuildVersion,
  isReleaseBuildVersion,
};
export const MOD_CONTENT_SCHEMA_VERSION = 2;
export const MOD_PACKAGE_EXTENSION = '.woamod';

export type ModInstallKind = 'development' | 'woamod';
export type ModMultiplayerCompatibility = 'required' | 'optional' | 'client_only';

export const CONTAINER_MOD_FOLDERS = [
  'data',
  'content',
  'definitions',
  'registry',
] as const;

export type ContainerModFolder = (typeof CONTAINER_MOD_FOLDERS)[number];

export const MOD_CONTENT_TYPES = [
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
  'loot_tables',
  'world_rules',
  'sounds',
  'music',
  'textures',
  'models',
  'animations',
  'effects',
  'shaders',
  'materials',
  'localization',
  'configuration',
  'spawns',
  'events',
] as const;

export type ModContentType = (typeof MOD_CONTENT_TYPES)[number];

export const STANDARD_MOD_FOLDERS = [
  'assets',
  'data',
  'models',
  'textures',
  'sounds',
  'music',
  'animations',
  'effects',
  'shaders',
  'materials',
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
  'loot_tables',
  'world_rules',
  'localization',
  'configuration',
  'spawns',
  'events',
] as const;

export type StandardModFolder = (typeof STANDARD_MOD_FOLDERS)[number];

export type ModCategory = StandardModFolder | 'gameplay' | 'world' | 'ui' | 'other';

export interface ModDependency {
  modId: string;
  versionRange?: string;
  optional?: boolean;
}

export interface ModManifest {
  modId: string;
  name: string;
  version: string;
  author: string;
  description: string;
  supportedGameVersion: string;
  targetGameVersion?: string;
  compatibilityVersion?: string;
  minGameVersion?: string;
  minimumGameVersion?: string;
  maxGameVersion?: string;
  maximumGameVersion?: string;
  modCreatorVersion?: string;
  modApiVersion?: number;
  schemaVersion?: number;
  requiredCapabilities?: string[];
  features?: string[];
  multiplayerCompatibility?: ModMultiplayerCompatibility;
  modTypes: string[];
  categories: string[];
  dependencies: ModDependency[];
  loadPriority: number;
  icon?: string;
}

export type ModValidationStatus =
  | 'ready'
  | 'disabled'
  | 'incompatible'
  | 'missing_dependency'
  | 'dependency_disabled'
  | 'circular_dependency'
  | 'duplicate'
  | 'corrupted'
  | 'incomplete'
  | 'unsafe';

export type ModLifecycleState =
  | 'discovered'
  | 'manifestValidated'
  | 'registryLoaded'
  | 'assetsIndexLoaded'
  | 'initializing'
  | 'ready'
  | 'partiallyReady'
  | 'failed';

export type ModDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface ModDiagnostic {
  code: string;
  severity: ModDiagnosticSeverity;
  message: string;
  detail?: string;
}

export interface Woa3dAssetMetadata {
  schemaVersion: number;
  type: '3d-model';
  category: string;
  modCategory: string;
  canonicalCategory: string;
  id?: string;
  name?: string;
}

export interface ModAssetIndexEntry {
  modId: string;
  sourceId: string;
  category: string;
  relativePath: string;
  sizeBytes: number;
  woa3dMetadata?: Woa3dAssetMetadata;
  rawText?: string;
}

export interface IncompatibleModAsset {
  category: string;
  relativePath: string;
  sizeBytes: number;
  reason: 'unsupported_format' | 'wrong_category' | 'too_large';
  detail?: string;
}

export interface ParsedModContentFile {
  category: string;
  relativePath: string;
  data: unknown;
}

export interface ModStructuredError {
  modId?: string;
  contentId?: string;
  contentType?: string;
  dataFile?: string;
  assetPath?: string;
  errorCode: string;
  message: string;
}

export interface ModContentResolutionTrace {
  dataFile: string;
  semanticContentType: string;
  handler: string;
  status: 'registered' | 'skipped' | 'error';
  entryCount: number;
  error?: ModStructuredError;
}

export interface ModDiagnosticReport {
  gameVersion: string;
  minSupportedGameVersion: string;
  modId: string;
  modVersion: string;
  declaredRange: string;
  targetGameVersion?: string;
  minGameVersion?: string;
  maxGameVersion?: string;
  modApiVersion: number;
  schemaVersion: number;
  compatibilityLevel: ModCompatibilityLevel;
  compatibilityMessage: string;
  declaredCapabilities: string[];
  inferredCapabilities: string[];
  missingCapabilities: string[];
  skippedAssets: Array<{
    relativePath: string;
    reason: string;
    detail?: string;
  }>;
  failedHandlers: Array<{
    category: string;
    code: string;
    message: string;
  }>;
  failedSpawns: Array<{
    spawnId?: string;
    contentId?: string;
    message: string;
  }>;
  failedEvents: Array<{
    eventId?: string;
    message: string;
  }>;
}

export interface ModRecord {
  /** Deterministic key for UI rendering (unique even across duplicate modIds) */
  entryKey: string;
  /** Folder name or archive file name inside Mods/ */
  sourceId: string;
  sourceType: 'folder' | 'archive';
  installKind: ModInstallKind;
  packageFileName?: string;
  installedAtMs?: number;
  sourcePath: string;
  modifiedAtMs: number;
  /** Parsed manifest (partial/synthesized if mod.json was invalid/missing) */
  manifest: ModManifest;
  hasValidManifest: boolean;
  gameCompatible: boolean;
  compatibilityLevel?: ModCompatibilityLevel;
  compatibilityMessage?: string;
  capabilityCheck?: ModCapabilityEvaluationResult;
  diagnosticReport?: ModDiagnosticReport;
  presentFolders: string[];
  missingStandardFolders: StandardModFolder[];
  contentFileCount: number;
  assetFileCount: number;
  loadedEntriesCount: number;
  parsedContentFiles: ParsedModContentFile[];
  assets: ModAssetIndexEntry[];
  incompatibleAssets: IncompatibleModAsset[];
  enabled: boolean;
  loaded: boolean;
  effectivePriority: number;
  status: ModValidationStatus;
  lifecycleState?: ModLifecycleState;
  diagnostics: ModDiagnostic[];
  resolutionTraces?: ModContentResolutionTrace[];
  structuredErrors?: ModStructuredError[];
  runtimeErrors?: ModStructuredError[];
  loadOrderIndex: number | null;
}

export interface ModStateConfig {
  version: number;
  enabledByModId: Record<string, boolean>;
  priorityByModId: Record<string, number>;
  updatedAtMs?: number;
}

export type ModLogLevel = 'info' | 'warn' | 'error';

export interface ModLogEntry {
  id: string;
  timestampMs: number;
  level: ModLogLevel;
  modId?: string;
  sourceId?: string;
  message: string;
}

export interface ModLoadContext {
  modId: string;
  sourceId: string;
  manifest: ModManifest;
  files: ParsedModContentFile[];
  assets: ModAssetIndexEntry[];
}

export interface ModContentHandlerResult {
  loadedCount: number;
  diagnostics: ModDiagnostic[];
}

export interface ModContentHandler {
  /** Logical content category handled (e.g. 'items', 'weapons', 'recipes', 'quests', etc.) */
  readonly contentType: string;
  validateAndLoad(context: ModLoadContext): ModContentHandlerResult;
  unloadMod(modId: string): void;
  clearAll(): void;
}

export type ModInstallStage =
  | 'reading'
  | 'validating'
  | 'extracting'
  | 'finalizing'
  | 'cleaning_up'
  | 'completed'
  | 'failed';

export interface ModInstallProgress {
  active: boolean;
  fileName: string;
  stage: ModInstallStage;
  percent: number;
  processedBytes: number;
  totalBytes: number;
  entriesDone?: number;
  entriesTotal?: number;
  currentEntry?: string;
  message?: string;
}

export interface WorldModSelectionEntry {
  modId: string;
  enabled: boolean;
  loadOrder: number;
}

export interface WorldModMetadataEntry {
  modId: string;
  name: string;
  version: string;
  loadOrder?: number;
  enabled?: boolean;
  supportedGameVersion?: string;
  targetGameVersion?: string;
  compatibilityVersion?: string;
  minGameVersion?: string;
  maxGameVersion?: string;
  dependencies?: ModDependency[];
  compatible?: boolean;
  modApiVersion?: number;
  schemaVersion?: number;
  multiplayerCompatibility?: ModMultiplayerCompatibility;
}

export interface WorldModMetadataSnapshot {
  modApiVersion: number;
  schemaVersion: number;
  savedAtGameVersion: string;
  selectionMode?: 'vanilla' | 'custom';
  mods: WorldModMetadataEntry[];
}

export interface ModCompatibilityIssue {
  modId: string;
  modName?: string;
  code:
    | 'missing_mod'
    | 'disabled_mod'
    | 'version_mismatch'
    | 'missing_dependency'
    | 'unsupported_mod'
    | 'api_version_mismatch'
    | 'schema_version_mismatch'
    | 'extra_active_mod';
  severity: 'error' | 'warning' | 'info';
  expectedVersion?: string;
  actualVersion?: string;
  dependencyModId?: string;
  message: string;
}

export interface ModCompatibilityEvaluation {
  compatible: boolean;
  hasWarnings: boolean;
  issues: ModCompatibilityIssue[];
}

export type WorldSaveModInspectStatus =
  | 'ready'
  | 'missing'
  | 'incompatible'
  | 'version_changed'
  | 'disabled_globally'
  | 'disabled_world';

export interface WorldSaveModInspectEntry {
  modId: string;
  name: string;
  savedVersion: string;
  installedVersion?: string;
  savedEnabled: boolean;
  status: WorldSaveModInspectStatus;
  diagnosticMessages: string[];
}

export interface OrphanedModContentSummary {
  unknownItemIds: string[];
  unknownQuestIds: string[];
  unknownBuildingIds: string[];
  unknownRecipeIds: string[];
  totalUnknownReferences: number;
}

export interface WorldModInspectionResult {
  evaluation: ModCompatibilityEvaluation;
  entries: WorldSaveModInspectEntry[];
  requiresWarningBeforeLoad: boolean;
  orphanedContent: OrphanedModContentSummary;
}

export interface ModsSnapshot {
  initialized: boolean;
  scanning: boolean;
  modsDir: string;
  writable: boolean;
  platform: 'electron' | 'android' | 'web';
  gameVersion: string;
  minSupportedGameVersion?: string;
  modApiVersion: number;
  schemaVersion: number;
  mods: ModRecord[];
  activeModIds: string[];
  loadOrder: string[];
  logs: ModLogEntry[];
  lastScanAtMs: number | null;
  reloadedAtMs: number | null;
  lastError: string | null;
  installProgress: ModInstallProgress | null;
}

export interface ModLootDropEntry {
  itemId: string;
  minCount: number;
  maxCount: number;
  chance: number;
  weight?: number;
}

export interface ModLootTableDescriptor {
  id: string;
  modId: string;
  sourceFile: string;
  rolls: number;
  entries: ModLootDropEntry[];
}

export interface ModContentMetadataRecord {
  fullId: string;
  modId: string;
  canonicalType: string;
  sourceFile: string;
  assetReferences: string[];
  runtimeMetadata?: Record<string, unknown>;
}

export interface ModSoundDescriptor {
  id: string;
  modId: string;
  sourceFile: string;
  audioPath: string;
  bus: 'effects' | 'ambient' | 'ui' | 'voice' | 'music';
  volume: number;
  pitchVariance: number;
  minIntervalMs: number;
  refDistance?: number;
  maxDistance: number;
  rolloff?: number;
  looping: boolean;
}

export interface ModMusicDescriptor {
  id: string;
  modId: string;
  sourceFile: string;
  audioPath: string;
  title: string;
  titleAr: string;
  context: 'menu' | 'explore' | 'combat' | 'village' | 'night' | 'boss';
  biome?: string;
  volume: number;
  loop: boolean;
  fadeSeconds: number;
}

export interface ModTextureDescriptor {
  id: string;
  modId: string;
  sourceFile: string;
  texturePath: string;
  targetCategory: string;
  targetId?: string;
  repeatX: number;
  repeatY: number;
}

export interface ModGenericEntityDescriptor {
  id: string;
  modId: string;
  category: ModContentType;
  sourceFile: string;
  name: string;
  nameAr: string;
  texturePath?: string;
  modelPath?: string;
  sounds?: ModSoundCueMap;
  lootTableId?: string;
  raw: Record<string, unknown>;
}

export interface Woa3dModelDescriptor {
  id: string;
  modId: string;
  relativePath: string;
  canonicalRef: string;
  category: string;
  type: '3d-model';
  modCategory: string;
  canonicalCategory: string;
  schemaVersion: number;
  name: string;
  sizeBytes: number;
  raw?: Record<string, unknown>;
}
