import type { RawDiscoveredModEntry } from '../../utils/platformExit';
import {
  CONTAINER_MOD_FOLDERS,
  MINIMUM_SUPPORTED_GAME_VERSION,
  MOD_API_VERSION,
  MOD_CONTENT_SCHEMA_VERSION,
  STANDARD_MOD_FOLDERS,
  SUPPORTED_MOD_SCHEMA_VERSIONS,
  getCurrentGameVersion,
  type IncompatibleModAsset,
  type ModAssetIndexEntry,
  type ModContentResolutionTrace,
  type ModDependency,
  type ModDiagnostic,
  type ModManifest,
  type ModMultiplayerCompatibility,
  type ModRecord,
  type ModStateConfig,
  type ModStructuredError,
  type ParsedModContentFile,
  type StandardModFolder,
} from './modTypes';
import {
  evaluateModCapabilities,
  isModCompatible,
  isValidSemverRangeSyntax,
  normalizeManifestCompatibilityMetadata,
  parseSemver,
  satisfiesSemverRange,
} from './modSemver';
import {
  extractModelReferenceFromContent,
  isWoa3dCompatibleWithContent,
  normalizeModRelativeAssetPathForLookup,
  parseAndValidateWoa3dText,
} from './woa3dMetadata';
import {
  extractTypedContentEntriesForValidation,
  resolveContentEntrySemanticCategory,
  resolveParsedModContentFiles,
} from './ModContentTypeResolver';

const MOD_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const MAX_MOD_ASSET_BYTES = 16 * 1024 * 1024;

const TEXTURE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.avif',
  '.bmp',
  '.gif',
  '.tga',
  '.ktx2',
  '.dds',
]);
const MODEL_EXTENSIONS = new Set(['.glb', '.gltf', '.obj', '.mtl', '.bin', '.woa3d', '.anim']);
const AUDIO_EXTENSIONS = new Set(['.ogg', '.mp3', '.wav', '.m4a', '.aac', '.flac', '.webm']);
const CONFIG_AND_TEXT_EXTENSIONS = new Set([
  '.json',
  '.txt',
  '.md',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.cfg',
  '.lang',
  '.po',
]);
const SHADER_EXTENSIONS = new Set(['.glsl', '.vert', '.frag', '.wgsl']);
const FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.woff', '.woff2']);
const GENERAL_SAFE_ASSET_EXTENSIONS = new Set([
  ...TEXTURE_EXTENSIONS,
  ...MODEL_EXTENSIONS,
  ...AUDIO_EXTENSIONS,
  ...CONFIG_AND_TEXT_EXTENSIONS,
  ...SHADER_EXTENSIONS,
  ...FONT_EXTENSIONS,
]);
const DATA_CATEGORY_FOLDERS = new Set([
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
  'animations',
  'effects',
  'shaders',
  'materials',
  'localization',
  'configuration',
  'spawns',
  'events',
]);

function getAssetExtension(relPath: string): string {
  const dot = relPath.lastIndexOf('.');
  return dot >= 0 ? relPath.slice(dot).toLowerCase() : '';
}

function classifyModAsset(
  category: string,
  relativePath: string,
  sizeBytes: number,
): IncompatibleModAsset | null {
  if (sizeBytes > MAX_MOD_ASSET_BYTES) {
    return {
      category,
      relativePath,
      sizeBytes,
      reason: 'too_large',
      detail: `Asset exceeds ${Math.round(MAX_MOD_ASSET_BYTES / (1024 * 1024))}MB size limit (${sizeBytes} bytes).`,
    };
  }

  const ext = getAssetExtension(relativePath);
  const cat = category.toLowerCase();

  if (!relativePath.includes('/')) {
    if (CONFIG_AND_TEXT_EXTENSIONS.has(ext) || TEXTURE_EXTENSIONS.has(ext)) {
      return null;
    }
    return {
      category,
      relativePath,
      sizeBytes,
      reason: 'unsupported_format',
      detail: `Unsupported root asset extension "${ext || '(none)'}" at "${relativePath}".`,
    };
  }

  if (cat === 'textures') {
    if (!TEXTURE_EXTENSIONS.has(ext)) {
      return {
        category,
        relativePath,
        sizeBytes,
        reason: 'wrong_category',
        detail: `Texture asset "${relativePath}" uses "${ext || '(none)'}" (expected image format like .png, .jpg, .webp, .tga, .ktx2, .dds).`,
      };
    }
    return null;
  }

  if (cat === 'models') {
    if (!MODEL_EXTENSIONS.has(ext) && !TEXTURE_EXTENSIONS.has(ext)) {
      return {
        category,
        relativePath,
        sizeBytes,
        reason: 'wrong_category',
        detail: `Model asset "${relativePath}" uses "${ext || '(none)'}" (expected .woa3d, .glb, .gltf, .obj, .mtl, .bin, or texture).`,
      };
    }
    return null;
  }

  if (cat === 'animations') {
    if (ext !== '.json' && ext !== '.anim' && ext !== '.woa3d') {
      return {
        category,
        relativePath,
        sizeBytes,
        reason: 'wrong_category',
        detail: `Animation asset "${relativePath}" uses "${ext || '(none)'}" (expected .json, .anim, or .woa3d).`,
      };
    }
    return null;
  }

  if (cat === 'shaders') {
    if (!SHADER_EXTENSIONS.has(ext) && ext !== '.json') {
      return {
        category,
        relativePath,
        sizeBytes,
        reason: 'wrong_category',
        detail: `Shader asset "${relativePath}" uses "${ext || '(none)'}" (expected .glsl, .vert, .frag, .wgsl, or .json).`,
      };
    }
    return null;
  }

  if (cat === 'sounds' || cat === 'music') {
    if (!AUDIO_EXTENSIONS.has(ext)) {
      return {
        category,
        relativePath,
        sizeBytes,
        reason: 'wrong_category',
        detail: `Audio asset "${relativePath}" uses "${ext || '(none)'}" (expected .ogg, .mp3, .wav, .m4a, .aac, .flac, or .webm).`,
      };
    }
    return null;
  }

  if (DATA_CATEGORY_FOLDERS.has(cat)) {
    if (
      !CONFIG_AND_TEXT_EXTENSIONS.has(ext) &&
      !TEXTURE_EXTENSIONS.has(ext) &&
      !MODEL_EXTENSIONS.has(ext)
    ) {
      return {
        category,
        relativePath,
        sizeBytes,
        reason: 'wrong_category',
        detail: `File "${relativePath}" in "${cat}/" uses unsupported extension "${ext || '(none)'}".`,
      };
    }
    return null;
  }

  if (!GENERAL_SAFE_ASSET_EXTENSIONS.has(ext)) {
    return {
      category,
      relativePath,
      sizeBytes,
      reason: 'unsupported_format',
      detail: `Unsupported asset extension "${ext || '(none)'}" for "${relativePath}".`,
    };
  }

  return null;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function normalizeDependencies(
  rawDeps: unknown,
  diagnostics: ModDiagnostic[],
): ModDependency[] {
  if (rawDeps === undefined || rawDeps === null) {
    return [];
  }

  const normalized: ModDependency[] = [];

  if (Array.isArray(rawDeps)) {
    for (let i = 0; i < rawDeps.length; i++) {
      const entry = rawDeps[i];
      if (typeof entry === 'string') {
        const modId = entry.trim();
        if (!modId || !MOD_ID_PATTERN.test(modId)) {
          diagnostics.push({
            code: 'INVALID_DEPENDENCY_ENTRY',
            severity: 'error',
            message: `Invalid dependency modId at dependencies[${i}].`,
          });
          continue;
        }
        normalized.push({ modId });
        continue;
      }

      if (isPlainRecord(entry)) {
        const modId =
          typeof entry.modId === 'string'
            ? entry.modId.trim()
            : typeof entry.id === 'string'
              ? entry.id.trim()
              : '';
        if (!modId || !MOD_ID_PATTERN.test(modId)) {
          diagnostics.push({
            code: 'INVALID_DEPENDENCY_ENTRY',
            severity: 'error',
            message: `Missing or invalid dependency modId at dependencies[${i}].`,
          });
          continue;
        }
        const versionRange =
          typeof entry.versionRange === 'string'
            ? entry.versionRange.trim()
            : typeof entry.version === 'string'
              ? entry.version.trim()
              : undefined;
        if (versionRange && !isValidSemverRangeSyntax(versionRange)) {
          diagnostics.push({
            code: 'INVALID_DEPENDENCY_VERSION',
            severity: 'error',
            message: `Invalid dependency version range "${versionRange}" for "${modId}".`,
          });
        }
        normalized.push({
          modId,
          versionRange,
          optional: entry.optional === true,
        });
        continue;
      }

      diagnostics.push({
        code: 'INVALID_DEPENDENCY_ENTRY',
        severity: 'error',
        message: `Invalid dependency value at dependencies[${i}].`,
      });
    }
    return normalized;
  }

  // Also allow map syntax: { "core-lib": "^1.0.0" }
  if (isPlainRecord(rawDeps)) {
    for (const [key, val] of Object.entries(rawDeps)) {
      const modId = key.trim();
      if (!modId || !MOD_ID_PATTERN.test(modId)) {
        diagnostics.push({
          code: 'INVALID_DEPENDENCY_ENTRY',
          severity: 'error',
          message: `Invalid dependency modId "${key}".`,
        });
        continue;
      }
      const versionRange = typeof val === 'string' ? val.trim() : undefined;
      if (versionRange && !isValidSemverRangeSyntax(versionRange)) {
        diagnostics.push({
          code: 'INVALID_DEPENDENCY_VERSION',
          severity: 'error',
          message: `Invalid dependency version range "${versionRange}" for "${modId}".`,
        });
      }
      normalized.push({ modId, versionRange });
    }
    return normalized;
  }

  diagnostics.push({
    code: 'INVALID_DEPENDENCIES_FIELD',
    severity: 'error',
    message: 'Field "dependencies" must be an array or dependency map.',
  });
  return normalized;
}

function normalizeStringArray(rawVal: unknown): string[] {
  if (!Array.isArray(rawVal)) return [];
  return rawVal
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
}

function buildFallbackManifest(sourceId: string): ModManifest {
  const cleanId = sourceId
    .replace(/\.(zip|woamod)$/i, '')
    .replace(/[^a-z0-9._-]+/gi, '_')
    .replace(/^[^a-z0-9]+/i, 'mod_')
    .slice(0, 64);

  return {
    modId: cleanId || 'invalid_mod',
    name: sourceId,
    version: '0.0.0',
    author: 'Unknown',
    description: '',
    supportedGameVersion: getCurrentGameVersion(),
    modTypes: [],
    categories: [],
    dependencies: [],
    loadPriority: 0,
  };
}

function parseManifest(
  rawEntry: RawDiscoveredModEntry,
): { manifest: ModManifest; hasValidManifest: boolean; diagnostics: ModDiagnostic[] } {
  const diagnostics: ModDiagnostic[] = [];
  const fallback = buildFallbackManifest(rawEntry.sourceId);

  if (rawEntry.archiveCorrupt) {
    diagnostics.push({
      code: 'CORRUPT_ARCHIVE',
      severity: 'error',
      message: 'Mod package archive is corrupted or unreadable.',
      detail: rawEntry.archiveError,
    });
    return { manifest: fallback, hasValidManifest: false, diagnostics };
  }

  if (rawEntry.manifestError || rawEntry.manifestRaw === null) {
    diagnostics.push({
      code: rawEntry.manifestError || 'MISSING_MOD_JSON',
      severity: 'error',
      message: 'Required mod.json manifest was not found or could not be read.',
      detail: rawEntry.manifestError ?? undefined,
    });
    return { manifest: fallback, hasValidManifest: false, diagnostics };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawEntry.manifestRaw);
  } catch (err) {
    diagnostics.push({
      code: 'INVALID_MOD_JSON_SYNTAX',
      severity: 'error',
      message: 'mod.json contains invalid JSON syntax.',
      detail: err instanceof Error ? err.message : undefined,
    });
    return { manifest: fallback, hasValidManifest: false, diagnostics };
  }

  if (!isPlainRecord(parsed)) {
    diagnostics.push({
      code: 'INVALID_MOD_JSON_ROOT',
      severity: 'error',
      message: 'mod.json root must be a JSON object.',
    });
    return { manifest: fallback, hasValidManifest: false, diagnostics };
  }

  const modId = typeof parsed.modId === 'string' ? parsed.modId.trim() : '';
  const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
  const version = typeof parsed.version === 'string' ? parsed.version.trim() : '';
  const author = typeof parsed.author === 'string' ? parsed.author.trim() : '';
  const description =
    typeof parsed.description === 'string' ? parsed.description.trim() : '';
  const compatMeta = normalizeManifestCompatibilityMetadata(parsed);
  const supportedGameVersion = compatMeta.supportedGameVersion;
  const targetGameVersion = compatMeta.targetGameVersion;

  if (!modId || !MOD_ID_PATTERN.test(modId)) {
    diagnostics.push({
      code: 'INVALID_MOD_ID',
      severity: 'error',
      message:
        'mod.json requires a valid "modId" (2-64 chars: letters, digits, ".", "_", "-").',
    });
  }
  if (!name) {
    diagnostics.push({
      code: 'MISSING_NAME',
      severity: 'error',
      message: 'mod.json requires a non-empty "name".',
    });
  }
  if (!version || !parseSemver(version)) {
    diagnostics.push({
      code: 'INVALID_VERSION',
      severity: 'error',
      message: `mod.json requires a valid semantic "version" (got "${version || 'missing'}").`,
    });
  }
  if (!author) {
    diagnostics.push({
      code: 'MISSING_AUTHOR',
      severity: 'error',
      message: 'mod.json requires a non-empty "author".',
    });
  }
  if (!description) {
    diagnostics.push({
      code: 'MISSING_DESCRIPTION',
      severity: 'warning',
      message: 'mod.json should include a "description".',
    });
  }
  if (!compatMeta.hasAnyGameVersionConstraint) {
    diagnostics.push({
      code: 'INVALID_SUPPORTED_GAME_VERSION',
      severity: 'error',
      message:
        'mod.json requires a valid game compatibility version ("supportedGameVersion", "targetGameVersion", "minGameVersion", or "minimumGameVersion").',
    });
  } else if (supportedGameVersion && !isValidSemverRangeSyntax(supportedGameVersion)) {
    diagnostics.push({
      code: 'INVALID_SUPPORTED_GAME_VERSION',
      severity: 'error',
      message: `mod.json requires a valid "supportedGameVersion" (got "${supportedGameVersion}").`,
    });
  }

  const modTypes = normalizeStringArray(parsed.modTypes);
  const categories = normalizeStringArray(parsed.categories);
  const effectiveTypes = modTypes.length > 0 ? modTypes : categories;
  const effectiveCategories = categories.length > 0 ? categories : modTypes;

  if (effectiveTypes.length === 0) {
    diagnostics.push({
      code: 'MISSING_MOD_CATEGORIES',
      severity: 'warning',
      message: 'mod.json does not declare "modTypes" or "categories".',
    });
  }

  const dependencies = normalizeDependencies(parsed.dependencies, diagnostics);
  const loadPriority =
    typeof parsed.loadPriority === 'number' && Number.isFinite(parsed.loadPriority)
      ? Math.trunc(parsed.loadPriority)
      : 0;

  const minGameVersion = compatMeta.minGameVersion;
  const maxGameVersion = compatMeta.maxGameVersion;

  if (targetGameVersion && !parseSemver(targetGameVersion)) {
    diagnostics.push({
      code: 'INCOMPATIBLE_GAME_VERSION',
      severity: 'error',
      message: `mod.json has invalid targetGameVersion "${targetGameVersion}".`,
    });
  }
  if (minGameVersion && !parseSemver(minGameVersion)) {
    diagnostics.push({
      code: 'INCOMPATIBLE_GAME_VERSION',
      severity: 'error',
      message: `mod.json has invalid minGameVersion "${minGameVersion}".`,
    });
  }
  if (maxGameVersion && !parseSemver(maxGameVersion)) {
    diagnostics.push({
      code: 'INCOMPATIBLE_GAME_VERSION',
      severity: 'error',
      message: `mod.json has invalid maxGameVersion "${maxGameVersion}".`,
    });
  }

  const compatibilityVersion =
    typeof parsed.compatibilityVersion === 'string' && parsed.compatibilityVersion.trim()
      ? parsed.compatibilityVersion.trim()
      : undefined;
  if (compatibilityVersion && !isValidSemverRangeSyntax(compatibilityVersion)) {
    diagnostics.push({
      code: 'INVALID_COMPATIBILITY_VERSION',
      severity: 'error',
      message: `mod.json has invalid "compatibilityVersion" range "${compatibilityVersion}".`,
    });
  }

  const modApiVersion =
    compatMeta.explicitModApiVersion !== undefined
      ? compatMeta.explicitModApiVersion
      : MOD_API_VERSION;
  const schemaVersion =
    compatMeta.explicitSchemaVersion !== undefined
      ? compatMeta.explicitSchemaVersion
      : 1;
  const mpCompatRaw =
    typeof parsed.multiplayerCompatibility === 'string'
      ? parsed.multiplayerCompatibility.trim()
      : '';
  const multiplayerCompatibility: ModMultiplayerCompatibility | undefined =
    mpCompatRaw === 'required' || mpCompatRaw === 'optional' || mpCompatRaw === 'client_only'
      ? mpCompatRaw
      : undefined;

  const modCreatorVersion =
    typeof parsed.modCreatorVersion === 'string' && parsed.modCreatorVersion.trim()
      ? parsed.modCreatorVersion.trim()
      : typeof parsed.creatorVersion === 'string' && parsed.creatorVersion.trim()
        ? parsed.creatorVersion.trim()
        : undefined;

  const requiredCapabilities = normalizeStringArray(parsed.requiredCapabilities);
  const features = normalizeStringArray(parsed.features);

  const manifest: ModManifest = {
    modId: modId || fallback.modId,
    name: name || fallback.name,
    version: version || fallback.version,
    author: author || fallback.author,
    description,
    supportedGameVersion: supportedGameVersion || '',
    ...(targetGameVersion ? { targetGameVersion } : {}),
    ...(compatibilityVersion ? { compatibilityVersion } : {}),
    ...(minGameVersion ? { minGameVersion } : {}),
    ...(maxGameVersion ? { maxGameVersion } : {}),
    ...(modCreatorVersion ? { modCreatorVersion } : {}),
    modApiVersion,
    schemaVersion,
    ...(requiredCapabilities.length > 0 ? { requiredCapabilities } : {}),
    ...(features.length > 0 ? { features } : {}),
    ...(multiplayerCompatibility ? { multiplayerCompatibility } : {}),
    modTypes: effectiveTypes,
    categories: effectiveCategories,
    dependencies,
    loadPriority,
    icon: typeof parsed.icon === 'string' ? parsed.icon.trim() : undefined,
  };

  const hasFatalManifestErrors = diagnostics.some((d) => d.severity === 'error');
  return {
    manifest,
    hasValidManifest: !hasFatalManifestErrors,
    diagnostics,
  };
}

export interface ValidationPipelineResult {
  records: ModRecord[];
  loadOrder: string[];
}

export interface ValidateDiscoveredModsOptions {
  availableCapabilities?: ReadonlySet<string>;
}

/**
 * Pure deterministic validator for all discovered mods:
 * 1. Parses manifests & JSON data files safely
 * 2. Detects executable / non-data content & corrupted archives
 * 3. Detects missing standard structure
 * 4. Detects duplicate modIds (keeps highest-version / priority valid entry as winner, marks others 'duplicate')
 * 5. Validates supportedGameVersion against getCurrentGameVersion()
 * 6. Resolves dependencies, missing/disabled dependencies, version ranges, and circular dependency cycles
 * 7. Computes deterministic dependency-first + loadPriority topological load order
 */
export function validateDiscoveredMods(
  rawEntries: RawDiscoveredModEntry[],
  state: ModStateConfig,
  gameVersion: string = getCurrentGameVersion(),
  options: ValidateDiscoveredModsOptions = {},
): ValidationPipelineResult {
  const initialRecords: ModRecord[] = [];

  for (const raw of rawEntries) {
    const parsedManifest = parseManifest(raw);
    const diagnostics: ModDiagnostic[] = [...parsedManifest.diagnostics];

    if (raw.executableFiles.length > 0) {
      diagnostics.push({
        code: 'UNSAFE_EXECUTABLE_CONTENT',
        severity: 'error',
        message: `Executable or script files are strictly forbidden in mods (${raw.executableFiles.slice(0, 3).join(', ')}).`,
        detail: raw.executableFiles.join(', '),
      });
    }

    const containerSet = new Set<string>(CONTAINER_MOD_FOLDERS);
    const presentSet = new Set(raw.presentFolders.map((f) => f.toLowerCase()));
    const presentFolders = STANDARD_MOD_FOLDERS.filter((f) => presentSet.has(f));
    const missingStandardFolders = STANDARD_MOD_FOLDERS.filter(
      (f): f is StandardModFolder => !presentSet.has(f) && !containerSet.has(f),
    );

    const modId = parsedManifest.manifest.modId;
    const savedEnabled = state.enabledByModId[modId];
    const enabled = savedEnabled !== undefined ? Boolean(savedEnabled) : true;
    const effectivePriority =
      typeof state.priorityByModId[modId] === 'number' &&
      Number.isFinite(state.priorityByModId[modId])
        ? Math.trunc(state.priorityByModId[modId])
        : parsedManifest.manifest.loadPriority;

    // Evaluate game-version & capability compatibility strictly BEFORE parsing or indexing content/assets
    const compatResult = isModCompatible(
      {
        modId,
        name: parsedManifest.manifest.name,
        supportedGameVersion: parsedManifest.hasValidManifest
          ? parsedManifest.manifest.supportedGameVersion
          : undefined,
        targetGameVersion: parsedManifest.hasValidManifest
          ? parsedManifest.manifest.targetGameVersion
          : undefined,
        minGameVersion: parsedManifest.manifest.minGameVersion,
        maxGameVersion: parsedManifest.manifest.maxGameVersion,
        modApiVersion: parsedManifest.manifest.modApiVersion,
        schemaVersion: parsedManifest.manifest.schemaVersion,
        requiredCapabilities: parsedManifest.manifest.requiredCapabilities,
        features: parsedManifest.manifest.features,
      },
      gameVersion,
      {
        minSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
        currentModApiVersion: MOD_API_VERSION,
        supportedSchemaVersions: SUPPORTED_MOD_SCHEMA_VERSIONS,
        ...(options.availableCapabilities
          ? { availableCapabilities: options.availableCapabilities }
          : {}),
      },
    );

    const gameCompatible = compatResult.compatible;
    if (!compatResult.compatible) {
      const diagCode =
        compatResult.reasonCode === 'UNSUPPORTED_MOD_API_VERSION'
          ? 'INCOMPATIBLE_MOD_API_VERSION'
          : compatResult.reasonCode === 'UNSUPPORTED_MOD_SCHEMA_VERSION'
            ? 'UNSUPPORTED_MOD_SCHEMA_VERSION'
            : compatResult.reasonCode === 'MISSING_RUNTIME_CAPABILITY'
              ? 'MISSING_RUNTIME_CAPABILITY'
              : 'INCOMPATIBLE_GAME_VERSION';
      diagnostics.push({
        code: diagCode,
        severity: 'error',
        message: compatResult.playerMessage,
        detail: compatResult.diagnosticMessage,
      });
    } else if (compatResult.compatibilityLevel === 'older_compatible') {
      diagnostics.push({
        code: 'COMPATIBLE_OLDER_GAME_VERSION',
        severity: 'info',
        message: compatResult.diagnosticMessage,
      });
    }

    const resolutionTraces: ModContentResolutionTrace[] = [];
    const structuredErrors: ModStructuredError[] = [];
    const parsedContentFiles: ParsedModContentFile[] = [];
    const assets: ModAssetIndexEntry[] = [];
    const incompatibleAssets: IncompatibleModAsset[] = [];

    if (compatResult.compatible) {
      const rawParsedContentFiles: ParsedModContentFile[] = [];

      for (const file of raw.contentFiles) {
        if (file.readError) {
          const errObj: ModStructuredError = {
            contentType: file.category,
            dataFile: file.relativePath,
            errorCode: 'CONTENT_FILE_UNREADABLE',
            message: `Failed reading ${file.relativePath}: ${file.readError}`,
          };
          structuredErrors.push(errObj);
          resolutionTraces.push({
            dataFile: file.relativePath,
            semanticContentType: file.category,
            handler: 'none',
            status: 'error',
            entryCount: 0,
            error: errObj,
          });
          diagnostics.push({
            code: 'CONTENT_FILE_UNREADABLE',
            severity: 'error',
            message: `Failed reading ${file.relativePath}: ${file.readError}`,
          });
          continue;
        }
        try {
          const jsonData: unknown = JSON.parse(file.rawText);
          rawParsedContentFiles.push({
            category: file.category,
            relativePath: file.relativePath,
            data: jsonData,
          });
        } catch (err) {
          const errMsg = `Invalid JSON in "${file.relativePath}".`;
          const errObj: ModStructuredError = {
            contentType: file.category,
            dataFile: file.relativePath,
            errorCode: 'CORRUPT_CONTENT_JSON',
            message: errMsg,
          };
          structuredErrors.push(errObj);
          resolutionTraces.push({
            dataFile: file.relativePath,
            semanticContentType: file.category,
            handler: 'none',
            status: 'error',
            entryCount: 0,
            error: errObj,
          });
          diagnostics.push({
            code: 'CORRUPT_CONTENT_JSON',
            severity: 'error',
            message: errMsg,
            detail: err instanceof Error ? err.message : undefined,
          });
        }
      }

      const resolvedBuckets = resolveParsedModContentFiles(rawParsedContentFiles);
      for (const bucket of resolvedBuckets) {
        if (bucket.error) {
          structuredErrors.push(bucket.error);
          resolutionTraces.push({
            dataFile: bucket.file.relativePath,
            semanticContentType: bucket.rawFileCategory,
            handler: 'none',
            status: 'skipped',
            entryCount: 0,
            error: bucket.error,
          });
          diagnostics.push({
            code: bucket.error.errorCode,
            severity: 'warning',
            message: bucket.error.message,
          });
          continue;
        }
        parsedContentFiles.push(bucket.file);
        resolutionTraces.push({
          dataFile: bucket.file.relativePath,
          semanticContentType: bucket.file.category,
          handler: bucket.file.category,
          status: 'registered',
          entryCount: bucket.entryCount,
        });
      }

      if (
        !raw.archiveCorrupt &&
        parsedManifest.hasValidManifest &&
        presentFolders.length === 0 &&
        parsedContentFiles.length === 0 &&
        raw.assetFiles.length === 0
      ) {
        diagnostics.push({
          code: 'INCOMPLETE_MOD_STRUCTURE',
          severity: 'error',
          message:
            'Mod contains no standard content or asset directories (data/, items/, weapons/, quests/, models/, textures/, etc.).',
        });
      } else if (missingStandardFolders.length > 0) {
        diagnostics.push({
          code: 'PARTIAL_STANDARD_FOLDERS',
          severity: 'info',
          message: `${presentFolders.length}/${STANDARD_MOD_FOLDERS.length} standard folders present.`,
        });
      }

      const woa3dByLookupPath = new Map<string, ModAssetIndexEntry>();

      for (const af of raw.assetFiles) {
        const issue = classifyModAsset(af.category, af.relativePath, af.sizeBytes);
        if (issue) {
          incompatibleAssets.push(issue);
          continue;
        }

        const ext = getAssetExtension(af.relativePath);
        if (ext === '.woa3d') {
          let woa3dMetadata: ModAssetIndexEntry['woa3dMetadata'];
          if (typeof af.rawText === 'string') {
            const woaCheck = parseAndValidateWoa3dText(af.rawText, SUPPORTED_MOD_SCHEMA_VERSIONS);
            if (!woaCheck.ok) {
              incompatibleAssets.push({
                category: af.category,
                relativePath: af.relativePath,
                sizeBytes: af.sizeBytes,
                reason:
                  woaCheck.reason === 'wrong_category'
                    ? 'wrong_category'
                    : 'unsupported_format',
                detail: woaCheck.message,
              });
              continue;
            }
            woa3dMetadata = woaCheck.metadata;
          }
          const entry: ModAssetIndexEntry = {
            modId,
            sourceId: raw.sourceId,
            category: af.category,
            relativePath: af.relativePath,
            sizeBytes: af.sizeBytes,
            ...(woa3dMetadata ? { woa3dMetadata } : {}),
            ...(typeof af.rawText === 'string' ? { rawText: af.rawText } : {}),
          };
          const lookupKey = normalizeModRelativeAssetPathForLookup(af.relativePath, modId);
          if (lookupKey) {
            woa3dByLookupPath.set(lookupKey, entry);
          }
          assets.push(entry);
          continue;
        }

        assets.push({
          modId,
          sourceId: raw.sourceId,
          category: af.category,
          relativePath: af.relativePath,
          sizeBytes: af.sizeBytes,
        });
      }

      if (woa3dByLookupPath.size > 0 && parsedContentFiles.length > 0) {
        const mismatchedWoa3dPaths = new Set<string>();
        const typedContentEntries = extractTypedContentEntriesForValidation(parsedContentFiles);
        for (const { category: contentCat, relativePath, entry: contentObj } of typedContentEntries) {
          const modelRef = extractModelReferenceFromContent(contentObj);
          if (!modelRef) continue;
          const lookupKey = normalizeModRelativeAssetPathForLookup(modelRef, modId);
          if (!lookupKey) continue;
          const woaAsset = woa3dByLookupPath.get(lookupKey);
          if (!woaAsset?.woa3dMetadata) continue;

          const entrySemanticCat = resolveContentEntrySemanticCategory(
            contentCat,
            relativePath,
            contentObj,
          );
          if (
            !isWoa3dCompatibleWithContent(
              woaAsset.woa3dMetadata.canonicalCategory,
              entrySemanticCat,
              contentObj,
            )
          ) {
            mismatchedWoa3dPaths.add(woaAsset.relativePath);
            incompatibleAssets.push({
              category: woaAsset.category,
              relativePath: woaAsset.relativePath,
              sizeBytes: woaAsset.sizeBytes,
              reason: 'wrong_category',
              detail: `Content "${relativePath}" (${entrySemanticCat}) referenced .woa3d with modCategory "${woaAsset.woa3dMetadata.modCategory}".`,
            });
            const errMsg = `Model "${woaAsset.relativePath}" has modCategory "${woaAsset.woa3dMetadata.modCategory}" which does not match "${entrySemanticCat}" in "${relativePath}".`;
            structuredErrors.push({
              contentId: typeof contentObj.id === 'string' ? contentObj.id : undefined,
              contentType: entrySemanticCat,
              dataFile: relativePath,
              assetPath: modelRef,
              errorCode: 'WOA3D_CATEGORY_MISMATCH',
              message: errMsg,
            });
            diagnostics.push({
              code: 'WOA3D_CATEGORY_MISMATCH',
              severity: 'warning',
              message: errMsg,
            });
          }
        }

        if (mismatchedWoa3dPaths.size > 0) {
          for (let i = assets.length - 1; i >= 0; i--) {
            if (mismatchedWoa3dPaths.has(assets[i].relativePath)) {
              assets.splice(i, 1);
            }
          }
        }
      }

      if (incompatibleAssets.length > 0) {
        const sample = incompatibleAssets
          .slice(0, 3)
          .map((a) => `${a.relativePath}${a.detail ? ` (${a.detail})` : ''}`)
          .join('; ');
        diagnostics.push({
          code: 'INCOMPATIBLE_ASSET',
          severity: 'warning',
          message: `Incompatible asset (${incompatibleAssets.length} file${incompatibleAssets.length > 1 ? 's' : ''} skipped): ${sample}`,
          detail: incompatibleAssets
            .map((a) => `${a.relativePath} [${a.reason}]${a.detail ? `: ${a.detail}` : ''}`)
            .join(' | '),
        });
      }
    }

    const finalCapabilityCheck = compatResult.compatible
      ? evaluateModCapabilities({
          modApiVersion: parsedManifest.manifest.modApiVersion,
          schemaVersion: parsedManifest.manifest.schemaVersion,
          requiredCapabilities: parsedManifest.manifest.requiredCapabilities,
          features: parsedManifest.manifest.features,
          presentFolders: [...presentFolders],
          contentCategories: parsedContentFiles.map((c) => c.category),
          hasSpawns: parsedContentFiles.some((c) => c.category === 'spawns'),
          hasEvents: parsedContentFiles.some((c) => c.category === 'events'),
          hasWoa3dModels: assets.some((a) => a.relativePath.toLowerCase().endsWith('.woa3d')),
          ...(options.availableCapabilities
            ? { availableCapabilities: options.availableCapabilities }
            : {}),
        })
      : compatResult.capabilityCheck;

    const declaredRange =
      parsedManifest.manifest.supportedGameVersion ||
      (parsedManifest.manifest.minGameVersion && parsedManifest.manifest.maxGameVersion
        ? `${parsedManifest.manifest.minGameVersion} - ${parsedManifest.manifest.maxGameVersion}`
        : parsedManifest.manifest.minGameVersion
          ? `>=${parsedManifest.manifest.minGameVersion}`
          : parsedManifest.manifest.maxGameVersion
            ? `<=${parsedManifest.manifest.maxGameVersion}`
            : '*');

    const installKind =
      raw.installKind ?? (raw.sourceType === 'archive' ? 'woamod' : 'development');
    const packageFileName =
      raw.packageFileName ??
      (raw.sourceType === 'archive' ? raw.sourceId : undefined);

    initialRecords.push({
      entryKey: `${raw.sourceType}:${raw.sourceId}`,
      sourceId: raw.sourceId,
      sourceType: raw.sourceType,
      installKind,
      packageFileName,
      installedAtMs: raw.installedAtMs,
      sourcePath: raw.sourcePath,
      modifiedAtMs: raw.modifiedAtMs,
      manifest: parsedManifest.manifest,
      hasValidManifest: parsedManifest.hasValidManifest,
      gameCompatible,
      compatibilityLevel: compatResult.compatibilityLevel,
      compatibilityMessage: compatResult.playerMessage,
      capabilityCheck: finalCapabilityCheck,
      diagnosticReport: {
        gameVersion: compatResult.currentGameVersion,
        minSupportedGameVersion: compatResult.minSupportedGameVersion,
        modId,
        modVersion: parsedManifest.manifest.version,
        declaredRange,
        ...(parsedManifest.manifest.targetGameVersion
          ? { targetGameVersion: parsedManifest.manifest.targetGameVersion }
          : {}),
        ...(parsedManifest.manifest.minGameVersion
          ? { minGameVersion: parsedManifest.manifest.minGameVersion }
          : {}),
        ...(parsedManifest.manifest.maxGameVersion
          ? { maxGameVersion: parsedManifest.manifest.maxGameVersion }
          : {}),
        modApiVersion: finalCapabilityCheck.modApiVersion,
        schemaVersion: finalCapabilityCheck.schemaVersion,
        compatibilityLevel: compatResult.compatibilityLevel,
        compatibilityMessage: compatResult.playerMessage,
        declaredCapabilities: finalCapabilityCheck.declaredCapabilities,
        inferredCapabilities: finalCapabilityCheck.inferredCapabilities,
        missingCapabilities: finalCapabilityCheck.missingCapabilities,
        skippedAssets: incompatibleAssets.map((a) => ({
          relativePath: a.relativePath,
          reason: a.reason,
          ...(a.detail ? { detail: a.detail } : {}),
        })),
        failedHandlers: structuredErrors.map((e) => ({
          category: e.contentType ?? 'unknown',
          code: e.errorCode,
          message: e.message,
        })),
        failedSpawns: [],
        failedEvents: [],
      },
      presentFolders: [...presentFolders],
      missingStandardFolders: [...missingStandardFolders],
      contentFileCount: compatResult.compatible ? raw.contentFiles.length : 0,
      assetFileCount: assets.length,
      loadedEntriesCount: 0,
      parsedContentFiles,
      assets,
      incompatibleAssets,
      enabled,
      loaded: false,
      effectivePriority,
      status: 'ready',
      diagnostics,
      resolutionTraces,
      structuredErrors,
      loadOrderIndex: null,
    });
  }

  // Assign base intrinsic status before duplicate/dependency pass
  for (const rec of initialRecords) {
    if (rec.diagnostics.some((d) => d.code === 'UNSAFE_EXECUTABLE_CONTENT')) {
      rec.status = 'unsafe';
    } else if (
      rec.diagnostics.some(
        (d) =>
          d.code === 'CORRUPT_ARCHIVE' ||
          d.code === 'MISSING_MOD_JSON' ||
          d.code === 'INVALID_MOD_JSON_SYNTAX' ||
          d.code === 'INVALID_MOD_JSON_ROOT' ||
          d.code === 'INVALID_MOD_ID' ||
          d.code === 'CORRUPT_CONTENT_JSON' ||
          d.code === 'CONTENT_FILE_UNREADABLE',
      ) ||
      !rec.hasValidManifest
    ) {
      rec.status = 'corrupted';
    } else if (rec.diagnostics.some((d) => d.code === 'INCOMPLETE_MOD_STRUCTURE')) {
      rec.status = 'incomplete';
    } else if (
      rec.diagnostics.some(
        (d) =>
          d.code === 'INCOMPATIBLE_GAME_VERSION' ||
          d.code === 'INCOMPATIBLE_MOD_API_VERSION' ||
          d.code === 'UNSUPPORTED_MOD_SCHEMA_VERSION' ||
          d.code === 'MISSING_RUNTIME_CAPABILITY',
      )
    ) {
      rec.status = 'incompatible';
    } else if (!rec.enabled) {
      rec.status = 'disabled';
    } else {
      rec.status = 'ready';
    }
  }

  // Detect duplicate modIds among entries that parsed a manifest ID
  const byModId = new Map<string, ModRecord[]>();
  for (const rec of initialRecords) {
    if (!rec.hasValidManifest) continue;
    const bucket = byModId.get(rec.manifest.modId) ?? [];
    bucket.push(rec);
    byModId.set(rec.manifest.modId, bucket);
  }

  const activeByModId = new Map<string, ModRecord>();
  for (const [modId, bucket] of byModId.entries()) {
    if (bucket.length === 1) {
      activeByModId.set(modId, bucket[0]);
      continue;
    }

    // Prefer ready/folder or newest/highest-priority entry, mark duplicates clearly
    const sorted = [...bucket].sort((a, b) => {
      if (a.sourceType !== b.sourceType) {
        return a.sourceType === 'folder' ? -1 : 1;
      }
      return a.sourceId.localeCompare(b.sourceId);
    });
    const winner = sorted[0];
    activeByModId.set(modId, winner);
    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      dup.diagnostics.push({
        code: 'DUPLICATE_MOD_ID',
        severity: 'error',
        message: `Duplicate modId "${modId}" conflicts with "${winner.sourceId}".`,
      });
      if (dup.status === 'ready' || dup.status === 'disabled') {
        dup.status = 'duplicate';
      }
    }
  }

  // Dependency resolution & iterative propagation among enabled 'ready' candidates
  let changed = true;
  while (changed) {
    changed = false;
    for (const rec of activeByModId.values()) {
      if (rec.status !== 'ready') continue;

      for (const dep of rec.manifest.dependencies) {
        if (dep.modId === rec.manifest.modId) {
          rec.diagnostics.push({
            code: 'SELF_DEPENDENCY',
            severity: 'error',
            message: `Mod "${rec.manifest.modId}" cannot depend on itself.`,
          });
          rec.status = 'circular_dependency';
          changed = true;
          break;
        }

        const target = activeByModId.get(dep.modId);
        if (!target) {
          if (!dep.optional) {
            rec.diagnostics.push({
              code: 'MISSING_DEPENDENCY',
              severity: 'error',
              message: `Missing required dependency "${dep.modId}"${dep.versionRange ? ` (${dep.versionRange})` : ''}.`,
            });
            rec.status = 'missing_dependency';
            changed = true;
            break;
          }
          continue;
        }

        if (dep.versionRange && !satisfiesSemverRange(target.manifest.version, dep.versionRange)) {
          if (!dep.optional) {
            rec.diagnostics.push({
              code: 'DEPENDENCY_VERSION_MISMATCH',
              severity: 'error',
              message: `Dependency "${dep.modId}" is version ${target.manifest.version}, requires ${dep.versionRange}.`,
            });
            rec.status = 'missing_dependency';
            changed = true;
            break;
          }
          continue;
        }

        if (target.status !== 'ready') {
          if (!dep.optional) {
            rec.diagnostics.push({
              code: 'DEPENDENCY_NOT_ACTIVE',
              severity: 'error',
              message: `Required dependency "${dep.modId}" is not active (${target.status}).`,
            });
            rec.status =
              target.status === 'disabled' ? 'dependency_disabled' : 'missing_dependency';
            changed = true;
            break;
          }
        }
      }
    }
  }

  // Cycle detection among remaining 'ready' candidates using Kahn's topological sort
  const readyMap = new Map<string, ModRecord>();
  for (const rec of activeByModId.values()) {
    if (rec.status === 'ready') {
      readyMap.set(rec.manifest.modId, rec);
    }
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const [id, rec] of readyMap.entries()) {
    inDegree.set(id, 0);
    dependents.set(id, []);
    void rec;
  }

  for (const [id, rec] of readyMap.entries()) {
    const seenDeps = new Set<string>();
    for (const dep of rec.manifest.dependencies) {
      if (!readyMap.has(dep.modId) || seenDeps.has(dep.modId)) continue;
      seenDeps.add(dep.modId);
      inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
      dependents.get(dep.modId)?.push(id);
    }
  }

  const compareReady = (aId: string, bId: string): number => {
    const a = readyMap.get(aId)!;
    const b = readyMap.get(bId)!;
    if (a.effectivePriority !== b.effectivePriority) {
      return a.effectivePriority - b.effectivePriority;
    }
    return aId.localeCompare(bId);
  };

  const queue = Array.from(inDegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort(compareReady);

  const loadOrder: string[] = [];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const rec = readyMap.get(currentId);
    if (!rec) continue;
    rec.loadOrderIndex = loadOrder.length;
    loadOrder.push(currentId);

    for (const nextId of dependents.get(currentId) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        queue.push(nextId);
        queue.sort(compareReady);
      }
    }
  }

  // Any remaining ready nodes could not be ordered due to a dependency cycle
  if (loadOrder.length < readyMap.size) {
    for (const [id, rec] of readyMap.entries()) {
      if (rec.loadOrderIndex !== null) continue;
      rec.status = 'circular_dependency';
      rec.diagnostics.push({
        code: 'CIRCULAR_DEPENDENCY',
        severity: 'error',
        message: `Circular dependency detected involving "${id}".`,
      });
    }
  }

  // Sort UI list deterministically: load order first, then disabled, then issues
  const statusRank: Record<ModRecord['status'], number> = {
    ready: 0,
    disabled: 1,
    dependency_disabled: 2,
    missing_dependency: 3,
    incompatible: 4,
    circular_dependency: 5,
    incomplete: 6,
    duplicate: 7,
    corrupted: 8,
    unsafe: 9,
  };

  initialRecords.sort((a, b) => {
    const rDiff = statusRank[a.status] - statusRank[b.status];
    if (rDiff !== 0) return rDiff;
    if (a.loadOrderIndex !== null && b.loadOrderIndex !== null) {
      return a.loadOrderIndex - b.loadOrderIndex;
    }
    if (a.effectivePriority !== b.effectivePriority) {
      return a.effectivePriority - b.effectivePriority;
    }
    return a.manifest.name.localeCompare(b.manifest.name);
  });

  return { records: initialRecords, loadOrder };
}
