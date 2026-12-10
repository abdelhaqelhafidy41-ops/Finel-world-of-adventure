import {
  GENERATED_BUILD_CHANNEL,
  GENERATED_GAME_VERSION,
  GENERATED_GIT_TAG,
  GENERATED_IS_RELEASE_BUILD,
  GENERATED_VERSION_SOURCE,
} from './generatedBuildVersion.ts';

/**
 * Minimum World of Adventure game version supported by the modern mod runtime.
 * This is an independent compatibility boundary and must NOT follow the Git release tag.
 */
export const MINIMUM_SUPPORTED_GAME_VERSION = '1.1.24';
export const UNTAGGED_DEV_GAME_VERSION = '0.0.0-dev';

export type BuildChannel = 'release' | 'development';

export interface BuildVersionInfo {
  gameVersion: string;
  minimumSupportedGameVersion: string;
  buildChannel: BuildChannel;
  isReleaseBuild: boolean;
  gitTag: string | null;
  source: string;
}

const STRICT_SEMVER_CORE_REGEX =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/i;

export function normalizeReleaseTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = STRICT_SEMVER_CORE_REGEX.exec(trimmed);
  if (!match) return null;
  const pre = match[4] ? `-${match[4]}` : '';
  const build = match[5] ? `+${match[5]}` : '';
  return `${match[1]}.${match[2]}.${match[3]}${pre}${build}`;
}

/**
 * Normalizes a game version string for STRICT EXACT multiplayer compatibility.
 * Strips only whitespace and an optional leading "v"/"V" prefix.
 * Preserves pre-release suffixes (e.g. "-dev", "-beta") and build metadata verbatim.
 * Returns null if missing, empty, or malformed.
 */
export function normalizeExactGameVersion(raw: unknown): string | null {
  return normalizeReleaseTag(raw);
}

/**
 * Strict multiplayer version match:
 * Players may share a room ONLY if both versions are valid and canonically identical.
 * Never uses compatibility ranges or strips "-dev" / "-beta" suffixes.
 */
export function isExactGameVersionMatch(
  playerVersion: unknown,
  roomVersion: unknown,
): boolean {
  const normalizedPlayer = normalizeExactGameVersion(playerVersion);
  const normalizedRoom = normalizeExactGameVersion(roomVersion);
  return (
    normalizedPlayer !== null &&
    normalizedRoom !== null &&
    normalizedPlayer === normalizedRoom
  );
}

/**
 * Helper used ONLY to decide whether to offer an optional "Update Game" link
 * when a join is rejected due to VERSION_MISMATCH. Never used for room compatibility.
 */
export function isClientVersionOlderThanRoom(
  clientVersion: unknown,
  roomVersion: unknown,
): boolean {
  const a = normalizeExactGameVersion(clientVersion);
  const b = normalizeExactGameVersion(roomVersion);
  if (!a || !b) return false;
  const ma = STRICT_SEMVER_CORE_REGEX.exec(a);
  const mb = STRICT_SEMVER_CORE_REGEX.exec(b);
  if (!ma || !mb) return false;
  for (let i = 1; i <= 3; i += 1) {
    const na = Number.parseInt(ma[i], 10);
    const nb = Number.parseInt(mb[i], 10);
    if (na < nb) return true;
    if (na > nb) return false;
  }
  // If core numeric versions match and client is a pre-release while room is stable release
  return Boolean(ma[4]) && !mb[4];
}

function isValidVersionCore(value: unknown): value is string {
  return normalizeReleaseTag(value) !== null;
}

export function isDevelopmentBuildVersion(version: string = getCurrentGameVersion()): boolean {
  const clean = version.trim().replace(/^v/i, '').toLowerCase();
  return (
    clean === '0.0.0' ||
    clean === UNTAGGED_DEV_GAME_VERSION ||
    clean.startsWith('0.0.0-') ||
    /(?:^|[.-])dev(?:$|[.+])/i.test(clean)
  );
}

export function isUnboundDevBuildVersion(version: string = getCurrentGameVersion()): boolean {
  const clean = version.trim().replace(/^v/i, '').toLowerCase();
  return clean === UNTAGGED_DEV_GAME_VERSION || clean === '0.0.0';
}

function readRuntimeEnvGameVersion(): {
  gameVersion: string;
  buildChannel: BuildChannel;
  isReleaseBuild: boolean;
  gitTag: string | null;
  source: string;
} | null {
  // 1. Node/CLI/SSR explicit release tag / GAME_VERSION / local WOA_GAME_VERSION override
  try {
    const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
    const procEnv = proc && typeof proc.env === 'object' ? proc.env : undefined;
    const isTagRef = procEnv?.GITHUB_REF_TYPE === 'tag' && Boolean(procEnv?.GITHUB_REF_NAME?.trim());
    const normTagVer = isTagRef ? normalizeReleaseTag(procEnv?.GITHUB_REF_NAME) : null;
    const isReleaseMode = isTagRef || procEnv?.RELEASE_BUILD === 'true';

    const rawGameVer = normTagVer || procEnv?.GAME_VERSION;
    const normGameVer = normalizeReleaseTag(rawGameVer);
    if (normGameVer) {
      const isDev = isDevelopmentBuildVersion(normGameVer);
      return {
        gameVersion: normGameVer,
        buildChannel: isDev ? 'development' : 'release',
        isReleaseBuild: !isDev,
        gitTag: isTagRef && procEnv?.GITHUB_REF_NAME
          ? procEnv.GITHUB_REF_NAME.trim()
          : isDev
            ? null
            : `v${normGameVer}`,
        source: normTagVer ? 'github-tag' : 'env:GAME_VERSION',
      };
    }

    if (!isReleaseMode && procEnv?.WOA_GAME_VERSION) {
      const normWoaVer = normalizeReleaseTag(procEnv.WOA_GAME_VERSION);
      if (normWoaVer) {
        return {
          gameVersion: normWoaVer,
          buildChannel: 'development',
          isReleaseBuild: false,
          gitTag: null,
          source: 'env:WOA_GAME_VERSION',
        };
      }
    }
  } catch {
    // Ignore restricted runtimes without process.env
  }

  // 2. Vite build-time injected metadata (import.meta.env.VITE_GAME_VERSION / VITE_APP_VERSION)
  try {
    const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const rawViteVer = viteEnv?.VITE_GAME_VERSION || viteEnv?.VITE_APP_VERSION;
    const normViteVer = normalizeReleaseTag(rawViteVer);
    if (normViteVer) {
      const explicitChannel = viteEnv?.VITE_BUILD_CHANNEL;
      const isDev =
        explicitChannel === 'development' || isDevelopmentBuildVersion(normViteVer);
      const isRelease =
        viteEnv?.VITE_IS_RELEASE_BUILD === 'true'
          ? true
          : viteEnv?.VITE_IS_RELEASE_BUILD === 'false'
            ? false
            : !isDev;
      return {
        gameVersion: normViteVer,
        buildChannel: isRelease ? 'release' : 'development',
        isReleaseBuild: isRelease,
        gitTag: viteEnv?.VITE_GIT_TAG?.trim() || (isRelease ? `v${normViteVer}` : null),
        source: 'vite:env',
      };
    }
  } catch {
    // Ignore environments without import.meta.env
  }

  // 3. Generated build metadata (created from Git tag / GAME_VERSION by scripts/generate-build-version.mjs)
  if (isValidVersionCore(GENERATED_GAME_VERSION)) {
    const normalized = normalizeReleaseTag(GENERATED_GAME_VERSION)!;
    const isRelease =
      typeof GENERATED_IS_RELEASE_BUILD === 'boolean'
        ? GENERATED_IS_RELEASE_BUILD
        : !isDevelopmentBuildVersion(normalized);
    return {
      gameVersion: normalized,
      buildChannel:
        GENERATED_BUILD_CHANNEL === 'release' || GENERATED_BUILD_CHANNEL === 'development'
          ? GENERATED_BUILD_CHANNEL
          : isRelease
            ? 'release'
            : 'development',
      isReleaseBuild: isRelease,
      gitTag: GENERATED_GIT_TAG ?? null,
      source: GENERATED_VERSION_SOURCE || 'generated-build-version',
    };
  }

  return null;
}

/**
 * Resolves the authoritative runtime game version.
 * Never returns a hardcoded release version such as "1.1.26".
 */
export function resolveAuthoritativeGameVersion(): string {
  const resolved = readRuntimeEnvGameVersion();
  if (resolved) {
    return resolved.gameVersion;
  }
  return UNTAGGED_DEV_GAME_VERSION;
}

export function getBuildVersionInfo(): BuildVersionInfo {
  const resolved = readRuntimeEnvGameVersion();
  if (resolved) {
    return {
      gameVersion: resolved.gameVersion,
      minimumSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
      buildChannel: resolved.buildChannel,
      isReleaseBuild: resolved.isReleaseBuild,
      gitTag: resolved.gitTag,
      source: resolved.source,
    };
  }
  return {
    gameVersion: UNTAGGED_DEV_GAME_VERSION,
    minimumSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
    buildChannel: 'development',
    isReleaseBuild: false,
    gitTag: null,
    source: 'untagged-dev',
  };
}

export function isReleaseBuildVersion(): boolean {
  return getBuildVersionInfo().isReleaseBuild;
}

export const CURRENT_GAME_VERSION = resolveAuthoritativeGameVersion();

export function getCurrentGameVersion(): string {
  return resolveAuthoritativeGameVersion();
}
