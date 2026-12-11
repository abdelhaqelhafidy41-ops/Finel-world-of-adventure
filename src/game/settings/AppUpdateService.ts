import {
  getCurrentGameVersion,
  isDevelopmentBuildVersion,
  normalizeExactGameVersion,
} from '../../../shared/gameVersion';

export type AppPlatform = 'android' | 'windows' | 'web';

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  content_type?: string;
  size?: number;
}

export interface GitHubReleasePayload {
  tag_name?: unknown;
  name?: unknown;
  html_url?: unknown;
  body?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: unknown;
}

export interface ReleaseNoteInlineSegment {
  type: 'text' | 'bold' | 'italic' | 'code';
  text: string;
}

export type ReleaseNoteBlock =
  | {
      type: 'heading';
      level: 1 | 2 | 3;
      segments: ReleaseNoteInlineSegment[];
    }
  | {
      type: 'paragraph';
      lines: ReleaseNoteInlineSegment[][];
    }
  | {
      type: 'bullet_list';
      items: ReleaseNoteInlineSegment[][];
    }
  | {
      type: 'ordered_list';
      items: ReleaseNoteInlineSegment[][];
    };

export interface ParsedGitHubRelease {
  version: string;
  tagName: string;
  releaseTitle?: string | null;
  htmlUrl: string;
  assets: GitHubReleaseAsset[];
  releaseNotesSummary: string | null;
  releaseNotesBody?: string | null;
}

export interface AppUpdateInfo {
  installedVersion: string;
  latestVersion: string;
  platform: AppPlatform;
  updateUrl: string;
  releasePageUrl: string;
  releaseTitle?: string | null;
  releaseNotesSummary: string | null;
  releaseNotesBody?: string | null;
  releaseNotes: {
    ar: string;
    en: string;
  };
}

export type AppUpdateCheckStatus =
  | 'update_available'
  | 'up_to_date'
  | 'suppressed'
  | 'throttled'
  | 'offline'
  | 'unavailable';

export interface AppUpdateCheckResult {
  status: AppUpdateCheckStatus;
  hasUpdate: boolean;
  updateInfo: AppUpdateInfo | null;
}

export interface UpdateStorageAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export const OFFICIAL_REPO_OWNER = 'abdelhaqelhafidy41-ops';
export const OFFICIAL_REPO_NAME = 'Finel-world-of-adventure';
export const GITHUB_RELEASES_API_URL =
  'https://api.github.com/repos/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest';
export const GITHUB_RELEASES_LIST_API_URL =
  'https://api.github.com/repos/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases?per_page=30';
export const OFFICIAL_RELEASES_URL =
  'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest';
export const OFFICIAL_WEB_APP_URL =
  'https://abdelhaqelhafidy41-ops.github.io/Finel-world-of-adventure/';

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_UPDATE_FETCH_TIMEOUT_MS = 5000;

export const PORTRAIT_TIP_DISMISSED_KEY = 'woa_portrait_tip_dismissed_v1';
export const LAST_UPDATE_CHECK_TIMESTAMP_KEY = 'woa_last_update_check_timestamp_v1';
export const DISMISSED_UPDATE_VERSIONS_KEY = 'woa_dismissed_update_versions_v1';
const LEGACY_SUPPRESSED_UPDATE_VERSION_KEY = 'woa_suppressed_update_version_v1';

const DEFAULT_UPDATE_BODY_AR =
  'قم بتحديث اللعبة للاستمتاع بالمزايا الجديدة وإصلاح الأخطاء وتحسين تجربة اللعب.';
const DEFAULT_UPDATE_BODY_EN =
  'Update the game to enjoy the new features, bug fixes, and an improved gameplay experience.';

const TRUSTED_GITHUB_ASSET_HOSTS = new Set([
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

const memoryStorageFallback = new Map<string, string>();
const inFlightAutoChecks = new WeakMap<UpdateStorageAdapter, Promise<AppUpdateCheckResult>>();
let inFlightManualCheck: Promise<AppUpdateCheckResult> | null = null;
let sessionShownUpdateVersion: string | null = null;

function createSafeDefaultStorage(): UpdateStorageAdapter {
  return {
    getItem(key: string): string | null {
      try {
        if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
          const val = globalThis.localStorage.getItem(key);
          if (val !== null) return val;
        }
      } catch {
        // Fallback cleanly when localStorage is disabled or restricted
      }
      return memoryStorageFallback.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      memoryStorageFallback.set(key, value);
      try {
        if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
          globalThis.localStorage.setItem(key, value);
        }
      } catch {
        // Fallback cleanly when localStorage is disabled, private, or full
      }
    },
  };
}

const defaultUpdateStorage = createSafeDefaultStorage();

/**
 * Returns the installed app version from the single authoritative game version source.
 */
export function getInstalledAppVersion(): string {
  return getCurrentGameVersion();
}

interface ParsedSemverDetails {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

function parseSemverDetails(raw: unknown): ParsedSemverDetails | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^v/i, '');
  if (!trimmed) return null;
  const withoutBuild = trimmed.split('+')[0];
  const dashIdx = withoutBuild.indexOf('-');
  const core = dashIdx >= 0 ? withoutBuild.slice(0, dashIdx) : withoutBuild;
  const prerelease =
    dashIdx >= 0 ? withoutBuild.slice(dashIdx + 1).trim() || null : null;
  const match = /^(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\.(0|[1-9]\d*))?$/.exec(core);
  if (!match) return null;
  const major = Number.parseInt(match[1], 10);
  const minor = match[2] !== undefined ? Number.parseInt(match[2], 10) : 0;
  const patch = match[3] !== undefined ? Number.parseInt(match[3], 10) : 0;
  if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
    return null;
  }
  return { major, minor, patch, prerelease };
}

function comparePrereleaseIdentifiers(a: string, b: string): -1 | 0 | 1 {
  const partsA = a.split('.');
  const partsB = b.split('.');
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const segA = partsA[i];
    const segB = partsB[i];
    if (segA === undefined) return -1;
    if (segB === undefined) return 1;
    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);
    if (isNumA && isNumB) {
      const numA = Number.parseInt(segA, 10);
      const numB = Number.parseInt(segB, 10);
      if (numA < numB) return -1;
      if (numA > numB) return 1;
    } else if (isNumA !== isNumB) {
      return isNumA ? -1 : 1;
    } else {
      const lowerA = segA.toLowerCase();
      const lowerB = segB.toLowerCase();
      if (lowerA < lowerB) return -1;
      if (lowerA > lowerB) return 1;
    }
  }
  return 0;
}

/**
 * Parses a semantic version string (e.g. "1.0.2", "v1.1.34", "v1.10.3-beta.1")
 * into numeric [major, minor, patch]. Returns null if invalid.
 */
export function parseSemver(raw: unknown): [number, number, number] | null {
  const details = parseSemverDetails(raw);
  if (!details) return null;
  return [details.major, details.minor, details.patch];
}

/**
 * Compares two semantic versions numerically, including SemVer prerelease precedence
 * (e.g., "1.1.34-dev" < "1.1.34" < "1.1.35", and "1.1.9" < "1.1.35").
 * Returns -1 if a < b, 0 if a === b, 1 if a > b.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemverDetails(a);
  const pb = parseSemverDetails(b);
  if (!pa || !pb) return 0;

  const coreA = [pa.major, pa.minor, pa.patch];
  const coreB = [pb.major, pb.minor, pb.patch];
  for (let i = 0; i < 3; i += 1) {
    if (coreA[i] < coreB[i]) return -1;
    if (coreA[i] > coreB[i]) return 1;
  }

  if (pa.prerelease && !pb.prerelease) return -1;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && pb.prerelease) {
    return comparePrereleaseIdentifiers(pa.prerelease, pb.prerelease);
  }
  return 0;
}

export function normalizeSemver(raw: unknown): string | null {
  const parsed = parseSemver(raw);
  if (!parsed) return null;
  return `${parsed[0]}.${parsed[1]}.${parsed[2]}`;
}

/**
 * Detects the active runtime platform without relying on fragile assumptions.
 */
export function detectAppPlatform(): AppPlatform {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    desktopApp?: { isDesktop?: boolean };
    AndroidNativeBridge?: { openExternalUrl?: (url: string) => boolean };
  };

  if (win.desktopApp?.isDesktop) {
    return 'windows';
  }
  if (typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent || '')) {
    return 'windows';
  }
  if (
    win.AndroidNativeBridge ||
    (win.Capacitor &&
      typeof win.Capacitor.isNativePlatform === 'function' &&
      win.Capacitor.isNativePlatform())
  ) {
    return 'android';
  }
  return 'web';
}

/**
 * Returns true ONLY on mobile phones (Android/iOS/Capacitor mobile or mobile phone browsers).
 * Explicitly returns false on Desktop, Laptop, Windows EXE, and desktop browsers.
 */
export function isMobilePhoneDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const win = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    desktopApp?: { isDesktop?: boolean };
  };

  if (win.desktopApp?.isDesktop) return false;
  const ua = navigator.userAgent || '';
  if (/Electron/i.test(ua)) return false;

  if (
    win.Capacitor &&
    typeof win.Capacitor.isNativePlatform === 'function' &&
    win.Capacitor.isNativePlatform()
  ) {
    const capPlatform = win.Capacitor.getPlatform?.();
    if (capPlatform === 'android' || capPlatform === 'ios') {
      return true;
    }
  }

  if (/(Windows NT|Macintosh|X11|CrOS)/i.test(ua) && !/Mobile|Android|iPhone|iPod/i.test(ua)) {
    return false;
  }

  const isPhoneUa =
    /iPhone|iPod|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua) ||
    (/Android/i.test(ua) && /Mobile/i.test(ua));
  if (isPhoneUa) {
    return true;
  }

  const hasCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
  const minDim = Math.min(window.innerWidth || 9999, window.innerHeight || 9999);

  return hasCoarsePointer && hasTouch && minDim <= 540;
}

export function isPortraitTipDismissed(): boolean {
  try {
    return defaultUpdateStorage.getItem(PORTRAIT_TIP_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function dismissPortraitTip(): void {
  try {
    defaultUpdateStorage.setItem(PORTRAIT_TIP_DISMISSED_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

export function getLastUpdateCheckTimestamp(
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): number | null {
  try {
    const raw = storage.getItem(LAST_UPDATE_CHECK_TIMESTAMP_KEY);
    if (!raw) return null;
    const parsed = Number(raw.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setLastUpdateCheckTimestamp(
  timestampMs: number,
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): void {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return;
  try {
    storage.setItem(LAST_UPDATE_CHECK_TIMESTAMP_KEY, String(Math.floor(timestampMs)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Returns true if no valid check timestamp exists, the clock jumped earlier than stored time,
 * or >= 6 hours have elapsed since the last successful update check.
 */
export function shouldPerformUpdateCheck(
  nowMs: number = Date.now(),
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): boolean {
  if (!Number.isFinite(nowMs) || nowMs <= 0) return true;
  const lastCheckMs = getLastUpdateCheckTimestamp(storage);
  if (lastCheckMs === null) return true;
  if (nowMs < lastCheckMs) return true;
  return nowMs - lastCheckMs >= UPDATE_CHECK_INTERVAL_MS;
}

export function getDismissedUpdateVersions(
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): string[] {
  const seen = new Set<string>();
  try {
    const rawArray = storage.getItem(DISMISSED_UPDATE_VERSIONS_KEY);
    if (rawArray) {
      const parsed: unknown = JSON.parse(rawArray);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const norm = normalizeSemver(item);
          if (norm) seen.add(norm);
        }
      }
    }
  } catch {
    // ignore malformed storage JSON
  }

  try {
    const legacy = normalizeSemver(storage.getItem(LEGACY_SUPPRESSED_UPDATE_VERSION_KEY));
    if (legacy) {
      seen.add(legacy);
    }
  } catch {
    // ignore storage errors
  }

  return Array.from(seen);
}

export function dismissUpdateVersion(
  version: string,
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): string[] {
  const normalized = normalizeSemver(version);
  const current = getDismissedUpdateVersions(storage);
  if (!normalized) return current;
  if (!current.includes(normalized)) {
    const next = [...current, normalized];
    try {
      storage.setItem(DISMISSED_UPDATE_VERSIONS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    return next;
  }
  return current;
}

export function getSuppressedUpdateVersion(
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): string | null {
  const all = getDismissedUpdateVersions(storage);
  return all.length > 0 ? all[all.length - 1] : null;
}

export function suppressUpdateVersion(
  version: string,
  storage: UpdateStorageAdapter = defaultUpdateStorage,
): void {
  dismissUpdateVersion(version, storage);
}

export function getSessionShownUpdateVersion(): string | null {
  return sessionShownUpdateVersion;
}

export function markUpdateDialogShownForVersion(version: string): void {
  const normalized = normalizeSemver(version);
  if (normalized) {
    sessionShownUpdateVersion = normalized;
  }
}

export function resetSessionUpdateDialogState(): void {
  sessionShownUpdateVersion = null;
}

/**
 * Pure helper determining whether an update notification should be displayed.
 */
export function shouldShowUpdateNotification(
  installedVersion: string,
  latestVersion: string,
  dismissedVersions: string[] | string | null = [],
  sessionShownVersion: string | null = null,
): boolean {
  const installedExact = normalizeExactGameVersion(installedVersion);
  const latestExact = normalizeExactGameVersion(latestVersion);
  const latestCore = normalizeSemver(latestVersion);
  if (!installedExact || !latestExact || !latestCore) return false;
  if (compareSemver(installedExact, latestExact) >= 0) return false;

  const dismissedList = Array.isArray(dismissedVersions)
    ? dismissedVersions
    : dismissedVersions
      ? [dismissedVersions]
      : [];

  for (const dismissed of dismissedList) {
    const normDismissed = normalizeSemver(dismissed);
    if (normDismissed && compareSemver(normDismissed, latestCore) === 0) {
      return false;
    }
  }

  const normSession = sessionShownVersion ? normalizeSemver(sessionShownVersion) : null;
  if (normSession && compareSemver(normSession, latestCore) === 0) {
    return false;
  }

  return true;
}

/**
 * Validates that a URL points strictly to HTTPS official GitHub repository release pages
 * or GitHub's official release asset CDN with no embedded credentials.
 */
export function sanitizeTrustedGitHubUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'github.com' || host === 'www.github.com') {
      const repoReleasesPrefix =
        `/${OFFICIAL_REPO_OWNER}/${OFFICIAL_REPO_NAME}/releases`.toLowerCase();
      if (!parsed.pathname.toLowerCase().startsWith(repoReleasesPrefix)) {
        return null;
      }
      return parsed.toString();
    }
    if (TRUSTED_GITHUB_ASSET_HOSTS.has(host)) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function stripUnsafeHtmlAndScripts(input: string): string {
  return input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Sanitizes a GitHub release title into clean plain text without HTML or control characters.
 */
export function sanitizeGitHubReleaseTitle(name: unknown, maxLength = 140): string | null {
  if (typeof name !== 'string') return null;
  const cleaned = stripUnsafeHtmlAndScripts(name)
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/^#+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(16, maxLength - 3)).trimEnd()}...`;
}

/**
 * Sanitizes a GitHub release markdown body for safe structured rendering while preserving
 * line breaks, headings, lists, and emphasis. Strips raw HTML, scripts, and unsafe URLs.
 */
export function sanitizeGitHubReleaseBody(body: unknown, maxLength = 12000): string | null {
  if (typeof body !== 'string') return null;
  const normalized = stripUnsafeHtmlAndScripts(body.replace(/\r\n?/g, '\n'))
    // Convert markdown images ![alt](url) to alt text only
    .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, '$1')
    // Convert markdown links [label](url) to label text only (prevents javascript:/data: links)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    // Strip any stray unsafe pseudo-protocol strings
    .replace(/(?:javascript|vbscript|data)\s*:/gi, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return null;
  if (normalized.length <= maxLength) return normalized;
  const slice = normalized.slice(0, Math.max(40, maxLength - 3));
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf(' '));
  const cut = lastBreak > maxLength * 0.7 ? slice.slice(0, lastBreak) : slice;
  return `${cut.trimEnd()}...`;
}

/**
 * Parses inline emphasis (**bold**, __bold__, *italic*, `code`) safely without HTML/JS.
 */
export function parseSafeReleaseNotesInline(text: string): ReleaseNoteInlineSegment[] {
  if (!text) return [];
  const segments: ReleaseNoteInlineSegment[] = [];
  const pattern =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|(?<!\w)_([^_\n]+)_(?!\w)/g;
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, idx) });
    }
    if (match[1] !== undefined) {
      segments.push({ type: 'code', text: match[1] });
    } else if (match[2] !== undefined || match[3] !== undefined) {
      segments.push({ type: 'bold', text: match[2] ?? match[3] });
    } else if (match[4] !== undefined || match[5] !== undefined) {
      segments.push({ type: 'italic', text: match[4] ?? match[5] });
    }
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text }];
}

/**
 * Parses a GitHub release markdown body into safe structured React-ready blocks.
 */
export function parseSafeReleaseNotesBlocks(body: unknown): ReleaseNoteBlock[] {
  const sanitized = sanitizeGitHubReleaseBody(body);
  if (!sanitized) return [];

  const blocks: ReleaseNoteBlock[] = [];
  let paragraphLines: ReleaseNoteInlineSegment[][] = [];
  let listType: 'bullet_list' | 'ordered_list' | null = null;
  let listItems: ReleaseNoteInlineSegment[][] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paragraphLines });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (listType && listItems.length > 0) {
      blocks.push({ type: listType, items: listItems });
    }
    listType = null;
    listItems = [];
  };

  for (const rawLine of sanitized.split('\n')) {
    const trimmed = rawLine.trim();

    if (!trimmed || /^([-*_])\1{2,}$/.test(trimmed)) {
      flushParagraph();
      flushList();
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        segments: parseSafeReleaseNotesInline(headingMatch[2].trim()),
      });
      continue;
    }

    const bulletMatch = /^\s*(?:[-*+•])\s+(.+)$/.exec(rawLine);
    if (bulletMatch) {
      flushParagraph();
      if (listType !== 'bullet_list') {
        flushList();
        listType = 'bullet_list';
      }
      listItems.push(parseSafeReleaseNotesInline(bulletMatch[1].trim()));
      continue;
    }

    const orderedMatch = /^\s*\d+[.)]\s+(.+)$/.exec(rawLine);
    if (orderedMatch) {
      flushParagraph();
      if (listType !== 'ordered_list') {
        flushList();
        listType = 'ordered_list';
      }
      listItems.push(parseSafeReleaseNotesInline(orderedMatch[1].trim()));
      continue;
    }

    flushList();
    const quoteStripped = trimmed.replace(/^>\s*/, '').trim();
    if (quoteStripped) {
      paragraphLines.push(parseSafeReleaseNotesInline(quoteStripped));
    }
  }

  flushParagraph();
  flushList();

  return blocks;
}

/**
 * Extracts clean plain-text release notes summary from a GitHub release markdown body.
 * Strips HTML tags and markdown syntax; safe for plain React text rendering.
 */
export function formatGitHubReleaseSummary(body: unknown, maxLength = 240): string | null {
  if (typeof body !== 'string') return null;
  const raw = stripUnsafeHtmlAndScripts(body.replace(/\r\n/g, '\n')).trim();
  if (!raw) return null;

  const lines = raw.split('\n');
  const highlightLines: string[] = [];
  const fallbackLines: string[] = [];
  let currentSection = '';

  for (const rawLine of lines) {
    let line = rawLine
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .trim();

    if (!line) continue;

    const headingMatch = /^#{1,6}\s+(.+)$/.exec(line);
    if (headingMatch) {
      currentSection = headingMatch[1].trim().toLowerCase();
      continue;
    }

    line = line.replace(/^[-•+]\s+/, '').trim();
    if (!line) continue;

    // Skip verbose artifact/SHA boilerplate lines when concise highlights exist
    const lowerLine = line.toLowerCase();
    const isBoilerplate =
      currentSection === 'version' ||
      currentSection === 'downloads' ||
      currentSection === 'known issues' ||
      /sha-256|smartscreen|world-of-adventure-v/i.test(lowerLine);

    if (isBoilerplate) {
      fallbackLines.push(line);
    } else {
      highlightLines.push(line);
    }
  }

  const chosen = highlightLines.length > 0 ? highlightLines : fallbackLines;
  if (chosen.length === 0) return null;

  const joined = chosen.join(' • ').replace(/\s+/g, ' ').trim();
  if (!joined) return null;
  if (joined.length <= maxLength) return joined;
  return `${joined.slice(0, Math.max(20, maxLength - 3)).trimEnd()}...`;
}

function isPrereleaseTagString(rawTag: string): boolean {
  const details = parseSemverDetails(rawTag);
  if (!details || !details.prerelease) return false;
  return /(?:^|[.-])(?:dev|alpha|beta|rc|pre|preview|canary|nightly)(?:$|[.-]|\d)/i.test(
    details.prerelease,
  );
}

/**
 * Validates and normalizes an untrusted GitHub Releases latest API JSON payload.
 */
export function parseGitHubLatestRelease(raw: unknown): ParsedGitHubRelease | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const payload = raw as GitHubReleasePayload;
  if (payload.draft === true || payload.prerelease === true) {
    return null;
  }

  const rawTag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : '';
  if (isPrereleaseTagString(rawTag)) {
    return null;
  }
  const version = normalizeSemver(rawTag);
  if (!version) {
    return null;
  }

  const htmlUrl = sanitizeTrustedGitHubUrl(payload.html_url) ?? OFFICIAL_RELEASES_URL;
  const assets: GitHubReleaseAsset[] = [];

  if (Array.isArray(payload.assets)) {
    for (const item of payload.assets) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const candidate = item as Record<string, unknown>;
      const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
      const trustedUrl = sanitizeTrustedGitHubUrl(candidate.browser_download_url);
      if (!name || !trustedUrl) continue;
      assets.push({
        name,
        browser_download_url: trustedUrl,
        content_type:
          typeof candidate.content_type === 'string' ? candidate.content_type : undefined,
        size: typeof candidate.size === 'number' ? candidate.size : undefined,
      });
    }
  }

  return {
    version,
    tagName: rawTag.startsWith('v') || rawTag.startsWith('V') ? rawTag : `v${version}`,
    releaseTitle: sanitizeGitHubReleaseTitle(payload.name),
    htmlUrl,
    assets,
    releaseNotesSummary: formatGitHubReleaseSummary(payload.body),
    releaseNotesBody: sanitizeGitHubReleaseBody(payload.body),
  };
}

/**
 * Selects the highest numeric SemVer published stable release from either a single
 * release payload (/releases/latest) or an array of releases (/releases?per_page=30).
 * Never blindly picks index 0, drafts, prereleases, or invalid tags.
 */
export function selectLatestStableGitHubRelease(raw: unknown): ParsedGitHubRelease | null {
  if (Array.isArray(raw)) {
    let best: ParsedGitHubRelease | null = null;
    for (const entry of raw) {
      const candidate = parseGitHubLatestRelease(entry);
      if (!candidate) continue;
      if (!best || compareSemver(candidate.version, best.version) > 0) {
        best = candidate;
      }
    }
    return best;
  }
  return parseGitHubLatestRelease(raw);
}

/**
 * Resolves the appropriate update URL for the current platform from GitHub Release assets.
 */
export function resolveGitHubReleaseUpdateUrl(
  release: ParsedGitHubRelease,
  platform: AppPlatform,
): string {
  const releasePageUrl = sanitizeTrustedGitHubUrl(release.htmlUrl) ?? OFFICIAL_RELEASES_URL;

  if (platform === 'android') {
    const apkAssets = release.assets.filter((asset) =>
      /\.apk$/i.test(asset.name),
    );
    const preferredApk =
      apkAssets.find((asset) => /^world-of-adventure/i.test(asset.name)) ?? apkAssets[0];
    return preferredApk?.browser_download_url ?? releasePageUrl;
  }

  if (platform === 'windows') {
    const exeAssets = release.assets.filter((asset) =>
      /\.exe$/i.test(asset.name),
    );
    const setupExe =
      exeAssets.find((asset) => /windows[-_.\s]*setup\.exe$/i.test(asset.name)) ??
      exeAssets.find((asset) => /setup/i.test(asset.name));
    if (setupExe) {
      return setupExe.browser_download_url;
    }

    const portableExe =
      exeAssets.find((asset) => /windows[-_.\s]*portable\.exe$/i.test(asset.name)) ??
      exeAssets.find((asset) => /portable/i.test(asset.name));
    if (portableExe) {
      return portableExe.browser_download_url;
    }

    if (exeAssets[0]) {
      return exeAssets[0].browser_download_url;
    }

    return releasePageUrl;
  }

  return releasePageUrl;
}

function appendCacheBustQueryParam(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('_t', String(Date.now()));
    return parsed.toString();
  } catch {
    return url;
  }
}

function logUpdateCheckDiagnostics(params: {
  requestMode: string;
  installedVersion: string;
  normalizedInstalled: string;
  latestTag?: string | null;
  normalizedLatest?: string | null;
  result: string;
}): void {
  try {
    console.info(
      `[UpdateCheck] Request: ${params.requestMode}\n` +
        `[UpdateCheck] Installed version: ${params.installedVersion}\n` +
        `[UpdateCheck] Latest release tag: ${params.latestTag ?? 'none'}\n` +
        `[UpdateCheck] Normalized installed: ${params.normalizedInstalled}\n` +
        `[UpdateCheck] Normalized latest: ${params.normalizedLatest ?? 'none'}\n` +
        `[UpdateCheck] Result: ${params.result}`,
    );
  } catch {
    // Ignore console restrictions
  }
}

async function fetchGitHubReleaseWithTimeout(
  url: string,
  timeoutMs: number,
  fetchFn: typeof fetch,
): Promise<ParsedGitHubRelease | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && typeof setTimeout !== 'undefined'
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    const res = await fetchFn(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { accept: 'application/vnd.github+json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return selectLatestStableGitHubRelease(data);
  } catch {
    return null;
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * Performs a non-blocking, offline-safe, 6-hour-throttled update check against
 * official GitHub Releases for abdelhaqelhafidy41-ops/Finel-world-of-adventure.
 */
export async function checkForAppUpdate(options?: {
  installedVersion?: string;
  dismissedVersions?: string[];
  suppressedVersion?: string | null;
  sessionShownVersion?: string | null;
  platform?: AppPlatform;
  timeoutMs?: number;
  endpoint?: string;
  fetchFn?: typeof fetch;
  storage?: UpdateStorageAdapter;
  nowMs?: number;
  force?: boolean;
  online?: boolean;
}): Promise<AppUpdateCheckResult> {
  const isOffline =
    options?.online === false ||
    (options?.online === undefined &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false);
  if (isOffline) {
    return { status: 'offline', hasUpdate: false, updateInfo: null };
  }

  const activeVersion = options?.installedVersion ?? getInstalledAppVersion();
  if (!options?.installedVersion && isDevelopmentBuildVersion(activeVersion)) {
    return { status: 'up_to_date', hasUpdate: false, updateInfo: null };
  }

  const installedVersion = normalizeExactGameVersion(activeVersion);
  const normalizedInstalled = normalizeSemver(activeVersion);
  if (!installedVersion || !normalizedInstalled) {
    return { status: 'up_to_date', hasUpdate: false, updateInfo: null };
  }

  const storage = options?.storage ?? defaultUpdateStorage;
  const nowMs = options?.nowMs ?? Date.now();
  if (!options?.force) {
    const inFlight = inFlightAutoChecks.get(storage);
    if (inFlight) {
      return inFlight;
    }
    if (!shouldPerformUpdateCheck(nowMs, storage)) {
      logUpdateCheckDiagnostics({
        requestMode: 'cached (auto 6h throttle)',
        installedVersion,
        normalizedInstalled,
        result: 'THROTTLED',
      });
      return { status: 'throttled', hasUpdate: false, updateInfo: null };
    }
  }

  const fetchFn = options?.fetchFn ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) {
    return { status: 'unavailable', hasUpdate: false, updateInfo: null };
  }

  const endpoint = options?.endpoint ?? GITHUB_RELEASES_API_URL;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_UPDATE_FETCH_TIMEOUT_MS;

  const runCheck = async (): Promise<AppUpdateCheckResult> => {
    const parsedRelease = await fetchGitHubReleaseWithTimeout(endpoint, timeoutMs, fetchFn);

    // Only record lastUpdateCheckTimestamp when a valid GitHub release response succeeded.
    if (!parsedRelease) {
      logUpdateCheckDiagnostics({
        requestMode: 'fresh (auto)',
        installedVersion,
        normalizedInstalled,
        result: 'UNAVAILABLE',
      });
      return { status: 'unavailable', hasUpdate: false, updateInfo: null };
    }

    setLastUpdateCheckTimestamp(nowMs, storage);

    const latestVersion = parsedRelease.version;
    const cmp = compareSemver(installedVersion, latestVersion);
    if (cmp >= 0) {
      logUpdateCheckDiagnostics({
        requestMode: 'fresh (auto)',
        installedVersion,
        normalizedInstalled,
        latestTag: parsedRelease.tagName,
        normalizedLatest: latestVersion,
        result: 'UP_TO_DATE',
      });
      return { status: 'up_to_date', hasUpdate: false, updateInfo: null };
    }

    const dismissedVersions =
      options?.dismissedVersions ??
      (options?.suppressedVersion
        ? [options.suppressedVersion]
        : getDismissedUpdateVersions(storage));

    const sessionShown =
      options?.sessionShownVersion !== undefined
        ? options.sessionShownVersion
        : sessionShownUpdateVersion;

    if (
      !shouldShowUpdateNotification(
        installedVersion,
        latestVersion,
        dismissedVersions,
        sessionShown,
      )
    ) {
      logUpdateCheckDiagnostics({
        requestMode: 'fresh (auto)',
        installedVersion,
        normalizedInstalled,
        latestTag: parsedRelease.tagName,
        normalizedLatest: latestVersion,
        result: 'SUPPRESSED',
      });
      return { status: 'suppressed', hasUpdate: false, updateInfo: null };
    }

    logUpdateCheckDiagnostics({
      requestMode: 'fresh (auto)',
      installedVersion,
      normalizedInstalled,
      latestTag: parsedRelease.tagName,
      normalizedLatest: latestVersion,
      result: 'UPDATE_AVAILABLE',
    });

    const platform = options?.platform ?? detectAppPlatform();
    const updateUrl = resolveGitHubReleaseUpdateUrl(parsedRelease, platform);

    const updateInfo: AppUpdateInfo = {
      installedVersion,
      latestVersion,
      platform,
      updateUrl,
      releasePageUrl: parsedRelease.htmlUrl,
      releaseTitle: parsedRelease.releaseTitle ?? null,
      releaseNotesSummary: parsedRelease.releaseNotesSummary,
      releaseNotesBody: parsedRelease.releaseNotesBody ?? null,
      releaseNotes: {
        ar: parsedRelease.releaseNotesSummary || DEFAULT_UPDATE_BODY_AR,
        en: parsedRelease.releaseNotesSummary || DEFAULT_UPDATE_BODY_EN,
      },
    };

    return {
      status: 'update_available',
      hasUpdate: true,
      updateInfo,
    };
  };

  if (options?.force) {
    return runCheck();
  }

  const pendingCheck = runCheck().finally(() => {
    if (inFlightAutoChecks.get(storage) === pendingCheck) {
      inFlightAutoChecks.delete(storage);
    }
  });
  inFlightAutoChecks.set(storage, pendingCheck);
  return pendingCheck;
}

/**
 * Performs an immediate, user-initiated check against official GitHub Releases.
 * - Bypasses the automatic 6-hour interval without modifying lastUpdateCheckTimestamp.
 * - Bypasses HTTP caches via cache-busting and cache: 'no-store'.
 * - Selects the highest published stable release (never drafts, prereleases, or stale cached tags).
 * - Bypasses automatic "Don't show this again" / session suppression filters without deleting stored dismissals.
 * - Deduplicates concurrent rapid clicks into a single in-flight network request.
 */
export async function checkForManualAppUpdate(options?: {
  installedVersion?: string;
  platform?: AppPlatform;
  timeoutMs?: number;
  endpoint?: string;
  fetchFn?: typeof fetch;
  online?: boolean;
}): Promise<AppUpdateCheckResult> {
  if (inFlightManualCheck) {
    return inFlightManualCheck;
  }

  const isOffline =
    options?.online === false ||
    (options?.online === undefined &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false);
  if (isOffline) {
    return { status: 'offline', hasUpdate: false, updateInfo: null };
  }

  const activeVersion = options?.installedVersion ?? getInstalledAppVersion();
  const installedVersion = normalizeExactGameVersion(activeVersion);
  const normalizedInstalled = normalizeSemver(activeVersion);
  if (!installedVersion || !normalizedInstalled) {
    return { status: 'unavailable', hasUpdate: false, updateInfo: null };
  }

  const fetchFn = options?.fetchFn ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) {
    return { status: 'unavailable', hasUpdate: false, updateInfo: null };
  }

  const endpoint =
    options?.endpoint ?? appendCacheBustQueryParam(GITHUB_RELEASES_LIST_API_URL);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_UPDATE_FETCH_TIMEOUT_MS;

  const runManualCheck = async (): Promise<AppUpdateCheckResult> => {
    const parsedRelease = await fetchGitHubReleaseWithTimeout(
      endpoint,
      timeoutMs,
      fetchFn,
    );
    if (!parsedRelease) {
      logUpdateCheckDiagnostics({
        requestMode: 'fresh (manual)',
        installedVersion,
        normalizedInstalled,
        result: 'UNAVAILABLE',
      });
      return { status: 'unavailable', hasUpdate: false, updateInfo: null };
    }

    const latestVersion = parsedRelease.version;
    const cmp = compareSemver(installedVersion, latestVersion);
    if (cmp >= 0) {
      logUpdateCheckDiagnostics({
        requestMode: 'fresh (manual)',
        installedVersion,
        normalizedInstalled,
        latestTag: parsedRelease.tagName,
        normalizedLatest: latestVersion,
        result: 'UP_TO_DATE',
      });
      return { status: 'up_to_date', hasUpdate: false, updateInfo: null };
    }

    logUpdateCheckDiagnostics({
      requestMode: 'fresh (manual)',
      installedVersion,
      normalizedInstalled,
      latestTag: parsedRelease.tagName,
      normalizedLatest: latestVersion,
      result: 'UPDATE_AVAILABLE',
    });

    const platform = options?.platform ?? detectAppPlatform();
    const updateUrl = resolveGitHubReleaseUpdateUrl(parsedRelease, platform);

    const updateInfo: AppUpdateInfo = {
      installedVersion,
      latestVersion,
      platform,
      updateUrl,
      releasePageUrl: parsedRelease.htmlUrl,
      releaseTitle: parsedRelease.releaseTitle ?? null,
      releaseNotesSummary: parsedRelease.releaseNotesSummary,
      releaseNotesBody: parsedRelease.releaseNotesBody ?? null,
      releaseNotes: {
        ar: parsedRelease.releaseNotesSummary || DEFAULT_UPDATE_BODY_AR,
        en: parsedRelease.releaseNotesSummary || DEFAULT_UPDATE_BODY_EN,
      },
    };

    return {
      status: 'update_available',
      hasUpdate: true,
      updateInfo,
    };
  };

  const pendingManualCheck = runManualCheck().finally(() => {
    if (inFlightManualCheck === pendingManualCheck) {
      inFlightManualCheck = null;
    }
  });
  inFlightManualCheck = pendingManualCheck;
  return pendingManualCheck;
}

