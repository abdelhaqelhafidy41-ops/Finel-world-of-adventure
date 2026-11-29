import packageMetadata from '../package.json';

/**
 * Minimum World of Adventure game version supported by the modern mod runtime.
 * Mods targeting versions below this boundary are rejected cleanly.
 */
export const MINIMUM_SUPPORTED_GAME_VERSION = '1.1.24';

function isValidVersionCore(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value.trim())
  );
}

/**
 * Resolves the authoritative application version from the project's single version
 * source (`package.json`, forwarded through Vite's `VITE_APP_VERSION` define).
 */
export function resolveAuthoritativeGameVersion(): string {
  const pkgVer =
    typeof (packageMetadata as { version?: unknown })?.version === 'string'
      ? (packageMetadata as { version: string }).version.trim().replace(/^v/i, '')
      : '';
  if (isValidVersionCore(pkgVer)) {
    return pkgVer;
  }

  try {
    const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const rawEnv = typeof viteEnv?.VITE_APP_VERSION === 'string' ? viteEnv.VITE_APP_VERSION.trim().replace(/^v/i, '') : '';
    if (isValidVersionCore(rawEnv)) {
      return rawEnv;
    }
  } catch {
    // Ignore non-ESM environments without import.meta.env
  }

  return MINIMUM_SUPPORTED_GAME_VERSION;
}

export const CURRENT_GAME_VERSION = resolveAuthoritativeGameVersion();

export function getCurrentGameVersion(): string {
  return resolveAuthoritativeGameVersion();
}
