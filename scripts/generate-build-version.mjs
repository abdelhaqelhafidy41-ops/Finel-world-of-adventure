import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');

export const MINIMUM_SUPPORTED_GAME_VERSION = '1.1.24';
export const MOD_API_VERSION = 1;
export const SUPPORTED_MOD_SCHEMA_VERSIONS = [1, 2];
export const UNTAGGED_DEV_VERSION = '0.0.0-dev';

const STRICT_SEMVER_PATTERN =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/i;

/**
 * Normalizes a Git tag or version string (strips optional leading "v").
 * Returns null if the input is not a valid SemVer string.
 */
export function normalizeReleaseTag(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = STRICT_SEMVER_PATTERN.exec(trimmed);
  if (!match) return null;
  const pre = match[4] ? `-${match[4]}` : '';
  const build = match[5] ? `+${match[5]}` : '';
  return `${match[1]}.${match[2]}.${match[3]}${pre}${build}`;
}

export function isDevelopmentBuildVersionString(version) {
  if (typeof version !== 'string') return false;
  const clean = version.trim().replace(/^v/i, '').toLowerCase();
  return (
    clean === '0.0.0' ||
    clean === UNTAGGED_DEV_VERSION ||
    clean.startsWith('0.0.0-') ||
    /(?:^|[.-])dev(?:$|[.+])/i.test(clean)
  );
}

function runGit(rootDir, args) {
  try {
    const out = execFileSync('git', args, {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    });
    return typeof out === 'string' ? out.trim() : '';
  } catch {
    return '';
  }
}

export const DEFAULT_UPDATE_URL =
  'https://abdelhaqelhafidy41-ops.github.io/Finel-world-of-adventure/';
export const DEFAULT_PLATFORM_URLS = Object.freeze({
  web: DEFAULT_UPDATE_URL,
  android:
    'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest',
  windows:
    'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest',
});
export const DEFAULT_RELEASE_NOTES = Object.freeze({
  ar: 'قم بتحديث اللعبة للاستمتاع بالمزايا الجديدة وإصلاح الأخطاء وتحسين تجربة اللعب.',
  en: 'Update the game to enjoy the new features, bug fixes, and an improved gameplay experience.',
});

export function resolveBuildVersion(options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT_DIR;
  const env = options.env ?? process.env;
  const disableGitLookup = options.disableGitLookup === true;

  const isTagRef = env.GITHUB_REF_TYPE === 'tag' && Boolean(env.GITHUB_REF_NAME?.trim());
  const isReleaseRequested = Boolean(
    options.release === true ||
      env.RELEASE_BUILD === 'true' ||
      env.REQUIRE_RELEASE_VERSION === 'true' ||
      isTagRef,
  );

  const rawRefTag = isTagRef ? env.GITHUB_REF_NAME.trim() : '';
  const normalizedRefTag = rawRefTag ? normalizeReleaseTag(rawRefTag) : null;
  if (isTagRef && !normalizedRefTag) {
    throw new Error(
      `[build-version] Invalid Git release tag "${rawRefTag}". Expected semantic version tag such as v1.1.27 or v1.2.0.`,
    );
  }

  const rawEnvGameVersion = typeof env.GAME_VERSION === 'string' ? env.GAME_VERSION.trim() : '';
  const normalizedEnvGameVersion = rawEnvGameVersion
    ? normalizeReleaseTag(rawEnvGameVersion)
    : null;
  if (rawEnvGameVersion && !normalizedEnvGameVersion) {
    throw new Error(
      `[build-version] Invalid GAME_VERSION "${rawEnvGameVersion}". Expected semantic version such as 1.1.27.`,
    );
  }

  if (normalizedRefTag && normalizedEnvGameVersion && normalizedRefTag !== normalizedEnvGameVersion) {
    throw new Error(
      `[build-version] Version mismatch: Git tag "${rawRefTag}" (${normalizedRefTag}) conflicts with GAME_VERSION "${rawEnvGameVersion}" (${normalizedEnvGameVersion}).`,
    );
  }

  const rawEnvAndroidVersion =
    typeof env.ANDROID_VERSION_NAME === 'string' ? env.ANDROID_VERSION_NAME.trim() : '';
  const normalizedEnvAndroidVersion = rawEnvAndroidVersion
    ? normalizeReleaseTag(rawEnvAndroidVersion)
    : null;
  if (rawEnvAndroidVersion && !normalizedEnvAndroidVersion) {
    throw new Error(
      `[build-version] Invalid ANDROID_VERSION_NAME "${rawEnvAndroidVersion}". Expected semantic version such as 1.1.27.`,
    );
  }

  if (
    normalizedEnvGameVersion &&
    normalizedEnvAndroidVersion &&
    normalizedEnvGameVersion !== normalizedEnvAndroidVersion
  ) {
    throw new Error(
      `[build-version] Version mismatch: GAME_VERSION "${rawEnvGameVersion}" conflicts with ANDROID_VERSION_NAME "${rawEnvAndroidVersion}".`,
    );
  }

  const exactGitTagRaw = disableGitLookup
    ? ''
    : runGit(rootDir, ['describe', '--tags', '--exact-match', 'HEAD']);
  const normalizedExactGitTag = exactGitTagRaw ? normalizeReleaseTag(exactGitTagRaw) : null;
  if (exactGitTagRaw && !normalizedExactGitTag && isReleaseRequested) {
    throw new Error(
      `[build-version] Invalid exact Git tag "${exactGitTagRaw}" on HEAD. Expected semantic version tag such as v1.1.27.`,
    );
  }

  if (
    normalizedRefTag &&
    normalizedExactGitTag &&
    normalizedRefTag !== normalizedExactGitTag
  ) {
    throw new Error(
      `[build-version] Git ref tag "${rawRefTag}" conflicts with HEAD tag "${exactGitTagRaw}".`,
    );
  }

  const rawWoaDevVersion =
    !isReleaseRequested && typeof env.WOA_GAME_VERSION === 'string'
      ? env.WOA_GAME_VERSION.trim()
      : '';
  const normalizedWoaDevVersion = rawWoaDevVersion
    ? normalizeReleaseTag(rawWoaDevVersion)
    : null;
  if (rawWoaDevVersion && !normalizedWoaDevVersion) {
    throw new Error(
      `[build-version] Invalid WOA_GAME_VERSION "${rawWoaDevVersion}". Expected semantic version such as 1.1.28.`,
    );
  }

  const explicitVersion =
    normalizedRefTag ||
    normalizedEnvGameVersion ||
    normalizedExactGitTag ||
    normalizedEnvAndroidVersion ||
    null;

  if (explicitVersion) {
    const looksLikeDevVersion = isDevelopmentBuildVersionString(explicitVersion);
    if (isReleaseRequested && looksLikeDevVersion) {
      throw new Error(
        `[build-version] Official release build cannot use development version "${explicitVersion}". Provide a release Git tag (e.g. v1.1.27) or release GAME_VERSION.`,
      );
    }

    const isReleaseBuild = !looksLikeDevVersion;
    const buildChannel = isReleaseBuild ? 'release' : 'development';
    const gitTag =
      rawRefTag ||
      exactGitTagRaw ||
      (isReleaseBuild ? `v${explicitVersion}` : null);
    const source = normalizedRefTag
      ? 'github-tag'
      : normalizedEnvGameVersion
        ? 'env:GAME_VERSION'
        : normalizedExactGitTag
          ? 'git-exact-tag'
          : 'env:ANDROID_VERSION_NAME';

    return {
      gameVersion: explicitVersion,
      minimumSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
      modApiVersion: MOD_API_VERSION,
      supportedSchemaVersions: [...SUPPORTED_MOD_SCHEMA_VERSIONS],
      buildChannel,
      isReleaseBuild,
      gitTag,
      source,
    };
  }

  if (isReleaseRequested) {
    throw new Error(
      '[build-version] Official release build requires a valid Git tag (e.g. v1.1.27) or GAME_VERSION environment variable. Refusing to fall back to a hardcoded or development version.',
    );
  }

  if (normalizedWoaDevVersion) {
    return {
      gameVersion: normalizedWoaDevVersion,
      minimumSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
      modApiVersion: MOD_API_VERSION,
      supportedSchemaVersions: [...SUPPORTED_MOD_SCHEMA_VERSIONS],
      buildChannel: 'development',
      isReleaseBuild: false,
      gitTag: null,
      source: 'env:WOA_GAME_VERSION',
    };
  }

  // Local / untagged development build: check nearest ancestor Git tag first, otherwise 0.0.0-dev.
  const ancestorGitTagRaw = disableGitLookup
    ? ''
    : runGit(rootDir, ['describe', '--tags', '--abbrev=0']);
  const normalizedAncestorTag = ancestorGitTagRaw
    ? normalizeReleaseTag(ancestorGitTagRaw)
    : null;

  if (normalizedAncestorTag) {
    const baseCore = normalizedAncestorTag.split('-')[0].split('+')[0];
    return {
      gameVersion: `${baseCore}-dev`,
      minimumSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
      modApiVersion: MOD_API_VERSION,
      supportedSchemaVersions: [...SUPPORTED_MOD_SCHEMA_VERSIONS],
      buildChannel: 'development',
      isReleaseBuild: false,
      gitTag: ancestorGitTagRaw,
      source: 'git-ancestor-tag-dev',
    };
  }

  return {
    gameVersion: UNTAGGED_DEV_VERSION,
    minimumSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
    modApiVersion: MOD_API_VERSION,
    supportedSchemaVersions: [...SUPPORTED_MOD_SCHEMA_VERSIONS],
    buildChannel: 'development',
    isReleaseBuild: false,
    gitTag: null,
    source: 'untagged-dev',
  };
}

/**
 * Builds the single canonical `version.json` metadata object directly from
 * a resolved build version (never constructed independently in multiple places).
 */
export function createCanonicalVersionMetadata(versionInfoOrOptions = {}) {
  const isResolvedBuildInfo =
    versionInfoOrOptions &&
    typeof versionInfoOrOptions === 'object' &&
    typeof versionInfoOrOptions.gameVersion === 'string' &&
    typeof versionInfoOrOptions.buildChannel === 'string';

  const versionInfo = isResolvedBuildInfo
    ? versionInfoOrOptions
    : resolveBuildVersion(versionInfoOrOptions);

  return {
    latestVersion: versionInfo.gameVersion,
    gameVersion: versionInfo.gameVersion,
    minimumSupportedGameVersion: versionInfo.minimumSupportedGameVersion,
    modApiVersion: versionInfo.modApiVersion,
    supportedSchemaVersions: [...versionInfo.supportedSchemaVersions],
    buildChannel: versionInfo.buildChannel,
    isReleaseBuild: versionInfo.isReleaseBuild,
    gitTag: versionInfo.gitTag,
    updateUrl: DEFAULT_UPDATE_URL,
    platformUrls: {
      web: DEFAULT_PLATFORM_URLS.web,
      android: DEFAULT_PLATFORM_URLS.android,
      windows: DEFAULT_PLATFORM_URLS.windows,
    },
    releaseNotes: {
      ar: DEFAULT_RELEASE_NOTES.ar,
      en: DEFAULT_RELEASE_NOTES.en,
    },
  };
}

/**
 * Recursive, key-order-independent JSON comparison.
 * Ignores object property ordering, indentation, whitespace, and newlines,
 * while strictly validating every field name and value.
 */
export function findJsonDifferences(actual, expected, pathPrefix = '$') {
  if (Object.is(actual, expected)) {
    return [];
  }
  if (actual === null || expected === null || typeof actual !== typeof expected) {
    return [`${pathPrefix}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
  }
  if (typeof actual !== 'object') {
    return [`${pathPrefix}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
  }

  const actualIsArray = Array.isArray(actual);
  const expectedIsArray = Array.isArray(expected);
  if (actualIsArray !== expectedIsArray) {
    return [`${pathPrefix}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];
  }

  if (actualIsArray && expectedIsArray) {
    const diffs = [];
    if (actual.length !== expected.length) {
      diffs.push(`${pathPrefix}: expected array length ${expected.length}, got ${actual.length}`);
    }
    const maxLen = Math.max(actual.length, expected.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (i >= actual.length) {
        diffs.push(`${pathPrefix}[${i}]: missing element ${JSON.stringify(expected[i])}`);
      } else if (i >= expected.length) {
        diffs.push(`${pathPrefix}[${i}]: unexpected element ${JSON.stringify(actual[i])}`);
      } else {
        diffs.push(...findJsonDifferences(actual[i], expected[i], `${pathPrefix}[${i}]`));
      }
    }
    return diffs;
  }

  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  const keySet = new Set([...actualKeys, ...expectedKeys]);
  const diffs = [];
  for (const key of Array.from(keySet).sort()) {
    const hasActual = Object.prototype.hasOwnProperty.call(actual, key);
    const hasExpected = Object.prototype.hasOwnProperty.call(expected, key);
    if (!hasExpected) {
      diffs.push(`${pathPrefix}.${key}: unexpected property (${JSON.stringify(actual[key])})`);
    } else if (!hasActual) {
      diffs.push(`${pathPrefix}.${key}: missing property (expected ${JSON.stringify(expected[key])})`);
    } else {
      diffs.push(...findJsonDifferences(actual[key], expected[key], `${pathPrefix}.${key}`));
    }
  }
  return diffs;
}

export function areJsonValuesDeepEqual(actual, expected) {
  return findJsonDifferences(actual, expected).length === 0;
}

export function writeDistVersionFiles(versionInfo, distDir = path.join(DEFAULT_ROOT_DIR, 'dist')) {
  const versionJsonPath = path.join(distDir, 'version.json');
  const buildVersionJsonPath = path.join(distDir, 'build-version.json');
  const canonicalVersionMeta = createCanonicalVersionMetadata(versionInfo);

  writeFileIfChanged(versionJsonPath, `${JSON.stringify(canonicalVersionMeta, null, 2)}\n`);
  writeFileIfChanged(buildVersionJsonPath, `${JSON.stringify(versionInfo, null, 2)}\n`);

  return { versionJsonPath, buildVersionJsonPath, canonicalVersionMeta };
}

export function verifyDistVersionArtifacts(options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT_DIR;
  const distDir = options.distDir ?? path.join(rootDir, 'dist');
  const expectedBuildMeta = options.versionInfo ?? resolveBuildVersion({
    rootDir,
    release: options.release,
    env: options.env,
    disableGitLookup: options.disableGitLookup,
  });
  const expectedVersionMeta = createCanonicalVersionMetadata(expectedBuildMeta);

  const buildVersionPath = path.join(distDir, 'build-version.json');
  const versionPath = path.join(distDir, 'version.json');

  if (!fs.existsSync(buildVersionPath)) {
    throw new Error(`Missing build metadata artifact: ${buildVersionPath}`);
  }
  if (!fs.existsSync(versionPath)) {
    throw new Error(`Missing version metadata artifact: ${versionPath}`);
  }

  let actualBuildMeta;
  let actualVersionMeta;
  try {
    actualBuildMeta = JSON.parse(fs.readFileSync(buildVersionPath, 'utf8'));
  } catch (err) {
    throw new Error(
      `Invalid JSON in dist/build-version.json: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  try {
    actualVersionMeta = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  } catch (err) {
    throw new Error(
      `Invalid JSON in dist/version.json: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const buildDiffs = findJsonDifferences(actualBuildMeta, expectedBuildMeta);
  if (buildDiffs.length > 0) {
    throw new Error(
      `dist/build-version.json mismatch (${buildDiffs.join('; ')}): ${JSON.stringify(actualBuildMeta)}`,
    );
  }

  const versionDiffs = findJsonDifferences(actualVersionMeta, expectedVersionMeta);
  if (versionDiffs.length > 0) {
    throw new Error(
      `dist/version.json mismatch (${versionDiffs.join('; ')}): ${JSON.stringify(actualVersionMeta)}`,
    );
  }

  return {
    expectedBuildMeta,
    expectedVersionMeta,
    actualBuildMeta,
    actualVersionMeta,
  };
}

function writeFileIfChanged(filePath, nextContent) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const prevContent = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
  if (prevContent !== nextContent) {
    fs.writeFileSync(filePath, nextContent, 'utf8');
  }
}

export function writeGeneratedBuildFiles(versionInfo, rootDir = DEFAULT_ROOT_DIR) {
  const tsPath = path.join(rootDir, 'shared', 'generatedBuildVersion.ts');
  const jsonPath = path.join(rootDir, 'shared', 'buildVersion.json');

  const tsContent = [
    '// Auto-generated by scripts/generate-build-version.mjs. Do not hardcode release versions here.',
    `export const GENERATED_GAME_VERSION = ${JSON.stringify(versionInfo.gameVersion)};`,
    `export const GENERATED_BUILD_CHANNEL: 'release' | 'development' = ${JSON.stringify(versionInfo.buildChannel)};`,
    `export const GENERATED_IS_RELEASE_BUILD = ${JSON.stringify(versionInfo.isReleaseBuild)};`,
    `export const GENERATED_GIT_TAG: string | null = ${JSON.stringify(versionInfo.gitTag)};`,
    `export const GENERATED_VERSION_SOURCE = ${JSON.stringify(versionInfo.source)};`,
    '',
  ].join('\n');

  const jsonContent = `${JSON.stringify(versionInfo, null, 2)}\n`;

  writeFileIfChanged(tsPath, tsContent);
  writeFileIfChanged(jsonPath, jsonContent);
  return { tsPath, jsonPath };
}

function runCli() {
  const rawArgs = process.argv.slice(2);
  const args = new Set(rawArgs);
  const release = args.has('--release');
  const checkOnly = args.has('--check');
  const verifyDist = args.has('--verify-dist');
  const printVersion = args.has('--print-version');
  const printGithubOutput = args.has('--github-output');
  const distDirArg = rawArgs.find((a) => a.startsWith('--dist-dir='));
  const distDir = distDirArg
    ? path.resolve(process.cwd(), distDirArg.slice('--dist-dir='.length))
    : undefined;

  if (verifyDist) {
    const result = verifyDistVersionArtifacts({ release, distDir });
    process.stdout.write(`${JSON.stringify(result.actualVersionMeta)}\n`);
    return;
  }

  const info = resolveBuildVersion({ release });
  if (!checkOnly) {
    writeGeneratedBuildFiles(info);
  }

  if (printGithubOutput && process.env.GITHUB_OUTPUT) {
    const lines = [
      `game_version=${info.gameVersion}`,
      `build_channel=${info.buildChannel}`,
      `is_release_build=${String(info.isReleaseBuild)}`,
      `git_tag=${info.gitTag ?? ''}`,
    ].join('\n');
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines}\n`, 'utf8');
  }

  if (printVersion) {
    process.stdout.write(`${info.gameVersion}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(info)}\n`);
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isEntrypoint) {
  try {
    runCli();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(msg);
    process.exit(1);
  }
}
