import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  DISMISSED_UPDATE_VERSIONS_KEY,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_LIST_API_URL,
  LAST_UPDATE_CHECK_TIMESTAMP_KEY,
  OFFICIAL_RELEASES_URL,
  UPDATE_CHECK_INTERVAL_MS,
  checkForAppUpdate,
  checkForManualAppUpdate,
  compareSemver,
  dismissUpdateVersion,
  formatGitHubReleaseSummary,
  getDismissedUpdateVersions,
  getInstalledAppVersion,
  getLastUpdateCheckTimestamp,
  getSessionShownUpdateVersion,
  markUpdateDialogShownForVersion,
  normalizeSemver,
  parseGitHubLatestRelease,
  parseSafeReleaseNotesBlocks,
  resetSessionUpdateDialogState,
  resolveGitHubReleaseUpdateUrl,
  sanitizeGitHubReleaseBody,
  sanitizeGitHubReleaseTitle,
  sanitizeTrustedGitHubUrl,
  selectLatestStableGitHubRelease,
  setLastUpdateCheckTimestamp,
  shouldPerformUpdateCheck,
  shouldShowUpdateNotification,
  type UpdateStorageAdapter,
} from './src/game/settings/AppUpdateService';
import { getCurrentGameVersion } from './shared/gameVersion';
import { UpdateNotificationModal } from './src/components/menu/UpdateNotificationModal';
import { SettingsScreen } from './src/components/menu/SettingsScreen';
import { UI_TEXT } from './src/game/i18n/translations';
import { DEFAULT_GRAPHICS_SETTINGS } from './src/game/engine/GraphicsQualityManager';
import { createDefaultExtendedSettings } from './src/game/settings/GameSettingsStore';
import { DEFAULT_MOBILE_SETTINGS } from './src/game/types';

function createMemoryStorage(initial: Record<string, string> = {}): UpdateStorageAdapter {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
  };
}

function createThrowingStorage(): UpdateStorageAdapter {
  return {
    getItem(): string | null {
      throw new Error('SecurityError: storage access denied');
    },
    setItem(): void {
      throw new Error('QuotaExceededError: storage blocked');
    },
  };
}

function makeGitHubReleaseJson(
  tagName: string,
  options?: {
    name?: string;
    draft?: boolean;
    prerelease?: boolean;
    htmlUrl?: string;
    body?: string;
    assets?: Array<{ name: string; browser_download_url: string }>;
  },
) {
  return {
    tag_name: tagName,
    name: options?.name !== undefined ? options.name : `World of Adventure ${tagName}`,
    draft: options?.draft ?? false,
    prerelease: options?.prerelease ?? false,
    html_url:
      options?.htmlUrl ??
      `https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/${tagName}`,
    body:
      options?.body ??
      `## New features\n- Improved animal riding & carts\n## Bug fixes\n- Stability fixes`,
    assets: options?.assets ?? [
      {
        name: `World-of-Adventure-${tagName}.apk`,
        browser_download_url: `https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/${tagName}/World-of-Adventure-${tagName}.apk`,
      },
      {
        name: `World-of-Adventure-${tagName}.aab`,
        browser_download_url: `https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/${tagName}/World-of-Adventure-${tagName}.aab`,
      },
      {
        name: `World-of-Adventure-${tagName}-Windows-Setup.exe`,
        browser_download_url: `https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/${tagName}/World-of-Adventure-${tagName}-Windows-Setup.exe`,
      },
      {
        name: `World-of-Adventure-${tagName}-Windows-Portable.exe`,
        browser_download_url: `https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/${tagName}/World-of-Adventure-${tagName}-Windows-Portable.exe`,
      },
    ],
  };
}

function createMockFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response> | Response,
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    return handler(url, init);
  }) as typeof fetch;
}

async function run(): Promise<void> {
  const BASE_TIME = Date.UTC(2026, 11, 1, 12, 0, 0);

  // Test 1: Official GitHub Releases URL verification
  assert.equal(
    GITHUB_RELEASES_API_URL,
    'https://api.github.com/repos/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest',
  );

  // Test 2 & 5: Semver parsing, "v"-prefix normalization, and numeric ordering
  assert.equal(normalizeSemver('v1.1.34'), '1.1.34');
  assert.equal(normalizeSemver('1.1.34'), '1.1.34');
  assert.equal(normalizeSemver('V1.2.0'), '1.2.0');
  assert.equal(normalizeSemver('invalid'), null);
  assert.equal(compareSemver('1.1.10', '1.1.9'), 1);
  assert.equal(compareSemver('1.1.9', '1.1.10'), -1);
  assert.equal(compareSemver('1.1.34', '1.1.33'), 1);
  assert.equal(compareSemver('1.2.0', '1.1.34'), 1);
  assert.equal(compareSemver('v1.1.34', '1.1.34'), 0);

  // Test 1 (Update available when GitHub release is newer)
  {
    resetSessionUpdateDialogState();
    const storage = createMemoryStorage();
    let fetchedUrl = '';
    const fetchFn = createMockFetch((url) => {
      fetchedUrl = url;
      return new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const res = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn,
    });

    assert.equal(fetchedUrl, GITHUB_RELEASES_API_URL);
    assert.equal(res.status, 'update_available');
    assert.equal(res.hasUpdate, true);
    assert.equal(res.updateInfo?.installedVersion, '1.1.33');
    assert.equal(res.updateInfo?.latestVersion, '1.1.34');
    assert.equal(getLastUpdateCheckTimestamp(storage), BASE_TIME);
  }

  // Test 2 & 3 (Up to date when equal or installed is newer)
  {
    const fetch134 = createMockFetch(() =>
      new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 }),
    );

    const equalRes = await checkForAppUpdate({
      installedVersion: '1.1.34',
      platform: 'web',
      storage: createMemoryStorage(),
      nowMs: BASE_TIME,
      fetchFn: fetch134,
    });
    assert.equal(equalRes.status, 'up_to_date');
    assert.equal(equalRes.hasUpdate, false);

    const newerLocalRes = await checkForAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      storage: createMemoryStorage(),
      nowMs: BASE_TIME,
      fetchFn: fetch134,
    });
    assert.equal(newerLocalRes.status, 'up_to_date');
    assert.equal(newerLocalRes.hasUpdate, false);
  }

  // Test 4: Dynamic future releases (v1.1.35, v1.2.0, v2.0.0) detected with zero code changes
  for (const futureTag of ['v1.1.35', 'v1.2.0', 'v2.0.0']) {
    const res = await checkForAppUpdate({
      installedVersion: '1.1.34',
      platform: 'web',
      storage: createMemoryStorage(),
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson(futureTag)), { status: 200 }),
      ),
    });
    assert.equal(res.status, 'update_available');
    assert.equal(res.updateInfo?.latestVersion, normalizeSemver(futureTag));
  }

  // Test 6, 7, 8: 6-hour check throttle persistence across restarts & concurrent check deduplication
  assert.equal(UPDATE_CHECK_INTERVAL_MS, 6 * 60 * 60 * 1000);
  {
    const storage = createMemoryStorage();
    let fetchCount = 0;
    const fetchFn = createMockFetch(() => {
      fetchCount += 1;
      return new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 });
    });

    assert.equal(shouldPerformUpdateCheck(BASE_TIME, storage), true);

    // First launch (no timestamp) -> fetches
    const first = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn,
    });
    assert.equal(first.status, 'update_available');
    assert.equal(fetchCount, 1);
    assert.equal(storage.getItem(LAST_UPDATE_CHECK_TIMESTAMP_KEY), String(BASE_TIME));

    // Relaunch 1 hour later (< 6h) -> throttled, zero network calls
    const oneHourLater = BASE_TIME + 1 * 60 * 60 * 1000;
    assert.equal(shouldPerformUpdateCheck(oneHourLater, storage), false);
    const throttled1h = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: oneHourLater,
      fetchFn,
    });
    assert.equal(throttled1h.status, 'throttled');
    assert.equal(throttled1h.hasUpdate, false);
    assert.equal(fetchCount, 1);

    // Multiple restarts within 6 hours (e.g. 3h and 5h 59m) -> still throttled, zero network calls
    const threeHoursLater = BASE_TIME + 3 * 60 * 60 * 1000;
    const fiveHours59MinLater = BASE_TIME + (5 * 60 + 59) * 60 * 1000;
    const almost6h = BASE_TIME + UPDATE_CHECK_INTERVAL_MS - 1;
    for (const ts of [threeHoursLater, fiveHours59MinLater, almost6h]) {
      assert.equal(shouldPerformUpdateCheck(ts, storage), false);
      const skipped = await checkForAppUpdate({
        installedVersion: '1.1.33',
        platform: 'web',
        storage,
        nowMs: ts,
        fetchFn,
      });
      assert.equal(skipped.status, 'throttled');
      assert.equal(skipped.hasUpdate, false);
    }
    assert.equal(fetchCount, 1);

    // Relaunch at exactly 6 hours -> runs again & updates timestamp
    const at6h = BASE_TIME + UPDATE_CHECK_INTERVAL_MS;
    assert.equal(shouldPerformUpdateCheck(at6h, storage), true);
    const second = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: at6h,
      fetchFn,
    });
    assert.equal(second.status, 'update_available');
    assert.equal(fetchCount, 2);
    assert.equal(getLastUpdateCheckTimestamp(storage), at6h);

    // Relaunch 12 hours after last check (>= 6h) -> runs once & updates timestamp
    const twelveHoursAfterSecond = at6h + 12 * 60 * 60 * 1000;
    assert.equal(shouldPerformUpdateCheck(twelveHoursAfterSecond, storage), true);
    const third = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: twelveHoursAfterSecond,
      fetchFn,
    });
    assert.equal(third.status, 'update_available');
    assert.equal(fetchCount, 3);
    assert.equal(getLastUpdateCheckTimestamp(storage), twelveHoursAfterSecond);

    // Immediate restart after 12h check -> throttled again for the next 6h
    const shortAfterThird = twelveHoursAfterSecond + 5 * 60 * 1000;
    const throttledAfterThird = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: shortAfterThird,
      fetchFn,
    });
    assert.equal(throttledAfterThird.status, 'throttled');
    assert.equal(fetchCount, 3);
  }

  // Test 8b: Concurrent in-flight automatic update checks must share one network request
  {
    resetSessionUpdateDialogState();
    const storage = createMemoryStorage();
    let fetchCount = 0;
    let resolveFetch!: (res: Response) => void;
    const pendingFetch = createMockFetch(() => {
      fetchCount += 1;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });

    const p1 = checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: pendingFetch,
    });
    const p2 = checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME + 100,
      fetchFn: pendingFetch,
    });

    assert.equal(fetchCount, 1);
    resolveFetch(
      new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 }),
    );
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(fetchCount, 1);
    assert.equal(r1.status, 'update_available');
    assert.equal(r2.status, 'update_available');
    assert.equal(getLastUpdateCheckTimestamp(storage), BASE_TIME);
  }

  // Test 9: Offline mode -> does NOT call fetch & does NOT update lastUpdateCheckTimestamp
  {
    const storage = createMemoryStorage();
    let fetchCalled = false;
    const res = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      online: false,
      storage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() => {
        fetchCalled = true;
        return new Response('{}', { status: 200 });
      }),
    });
    assert.equal(res.status, 'offline');
    assert.equal(res.hasUpdate, false);
    assert.equal(fetchCalled, false);
    assert.equal(getLastUpdateCheckTimestamp(storage), null);
  }

  // Test 10: Network timeout / AbortError -> silently unavailable & timestamp NOT updated
  {
    const storage = createMemoryStorage();
    const res = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      timeoutMs: 25,
      fetchFn: createMockFetch((_url, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      }),
    });
    assert.equal(res.status, 'unavailable');
    assert.equal(res.hasUpdate, false);
    assert.equal(getLastUpdateCheckTimestamp(storage), null);
  }

  // Test 11: HTTP 403 rate limit & HTTP 500 -> silently unavailable & timestamp NOT updated
  for (const status of [403, 404, 429, 500]) {
    const storage = createMemoryStorage();
    const res = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() => new Response('Rate limited or error', { status })),
    });
    assert.equal(res.status, 'unavailable');
    assert.equal(res.hasUpdate, false);
    assert.equal(getLastUpdateCheckTimestamp(storage), null);
  }

  // Test 12: Malformed JSON, missing tag_name, draft, prerelease -> ignored safely
  for (const rawBody of [
    'not-json{',
    JSON.stringify([]),
    JSON.stringify({}),
    JSON.stringify({ tag_name: 'nightly' }),
    JSON.stringify(makeGitHubReleaseJson('v1.1.34', { draft: true })),
    JSON.stringify(makeGitHubReleaseJson('v1.1.34-rc.1', { prerelease: true })),
  ]) {
    const storage = createMemoryStorage();
    const res = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() => new Response(rawBody, { status: 200 })),
    });
    assert.equal(res.status, 'unavailable');
    assert.equal(res.hasUpdate, false);
    assert.equal(getLastUpdateCheckTimestamp(storage), null);
  }

  // Test 13 & 14: Per-version dismissal ("Don't show this again") vs future release
  {
    const storage = createMemoryStorage();
    dismissUpdateVersion('1.1.34', storage);
    assert.deepEqual(getDismissedUpdateVersions(storage), ['1.1.34']);
    assert.equal(
      storage.getItem(DISMISSED_UPDATE_VERSIONS_KEY),
      JSON.stringify(['1.1.34']),
    );

    // Same release v1.1.34 even after 6h -> suppressed
    const suppressed134 = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 }),
      ),
    });
    assert.equal(suppressed134.status, 'suppressed');
    assert.equal(suppressed134.hasUpdate, false);

    // Newer release v1.1.35 after 6h -> MUST notify because only 1.1.34 was dismissed
    const laterTime = BASE_TIME + UPDATE_CHECK_INTERVAL_MS;
    const notify135 = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: laterTime,
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.35')), { status: 200 }),
      ),
    });
    assert.equal(notify135.status, 'update_available');
    assert.equal(notify135.hasUpdate, true);
    assert.equal(notify135.updateInfo?.latestVersion, '1.1.35');
  }

  // Test 15: Close without checking box -> session suppression only; notifies on next restart
  {
    resetSessionUpdateDialogState();
    const storage = createMemoryStorage();
    const fetch134 = createMockFetch(() =>
      new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 }),
    );

    const first = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: fetch134,
    });
    assert.equal(first.status, 'update_available');

    // User clicks Close without checking "Don't show this again"
    markUpdateDialogShownForVersion('1.1.34');
    assert.equal(getSessionShownUpdateVersion(), '1.1.34');
    assert.deepEqual(getDismissedUpdateVersions(storage), []);

    // Same session (even forced check) -> does not reopen
    const sameSession = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      force: true,
      fetchFn: fetch134,
    });
    assert.equal(sameSession.status, 'suppressed');

    // Simulated app restart (session reset) + 6h elapsed -> notifies again
    resetSessionUpdateDialogState();
    const nextRestart = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage,
      nowMs: BASE_TIME + UPDATE_CHECK_INTERVAL_MS,
      fetchFn: fetch134,
    });
    assert.equal(nextRestart.status, 'update_available');
    assert.equal(nextRestart.updateInfo?.latestVersion, '1.1.34');
  }

  // Test 16, 17, 18, 19, 20: Platform-aware asset selection + fallbacks
  {
    const fullRelease = parseGitHubLatestRelease(makeGitHubReleaseJson('v1.1.34'));
    assert.ok(fullRelease);
    assert.equal(
      resolveGitHubReleaseUpdateUrl(fullRelease, 'android'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/v1.1.34/World-of-Adventure-v1.1.34.apk',
    );
    assert.equal(
      resolveGitHubReleaseUpdateUrl(fullRelease, 'windows'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/v1.1.34/World-of-Adventure-v1.1.34-Windows-Setup.exe',
    );
    assert.equal(
      resolveGitHubReleaseUpdateUrl(fullRelease, 'web'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.34',
    );

    // Windows portable fallback when Setup EXE is missing
    const portableOnlyRelease = parseGitHubLatestRelease(
      makeGitHubReleaseJson('v1.1.34', {
        assets: [
          {
            name: 'World-of-Adventure-v1.1.34-Windows-Portable.exe',
            browser_download_url:
              'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/v1.1.34/World-of-Adventure-v1.1.34-Windows-Portable.exe',
          },
        ],
      }),
    );
    assert.ok(portableOnlyRelease);
    assert.equal(
      resolveGitHubReleaseUpdateUrl(portableOnlyRelease, 'windows'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/download/v1.1.34/World-of-Adventure-v1.1.34-Windows-Portable.exe',
    );

    // Missing assets -> falls back safely to official release page on both Android & Windows
    const noAssetRelease = parseGitHubLatestRelease(
      makeGitHubReleaseJson('v1.1.34', { assets: [] }),
    );
    assert.ok(noAssetRelease);
    assert.equal(
      resolveGitHubReleaseUpdateUrl(noAssetRelease, 'android'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.34',
    );
    assert.equal(
      resolveGitHubReleaseUpdateUrl(noAssetRelease, 'windows'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.34',
    );
  }

  // Test 21: Security URL validation & HTML sanitization
  {
    assert.equal(sanitizeTrustedGitHubUrl('https://evil.example.com/payload.apk'), null);
    assert.equal(sanitizeTrustedGitHubUrl('http://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest'), null);
    assert.equal(sanitizeTrustedGitHubUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeTrustedGitHubUrl('https://github.com/other-user/other-repo/releases/latest'), null);
    assert.equal(
      sanitizeTrustedGitHubUrl('https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.34'),
      'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.34',
    );
    assert.equal(
      sanitizeTrustedGitHubUrl('https://objects.githubusercontent.com/github-production-release-asset/12345'),
      'https://objects.githubusercontent.com/github-production-release-asset/12345',
    );

    const poisonedRelease = parseGitHubLatestRelease(
      makeGitHubReleaseJson('v1.1.34', {
        htmlUrl: 'https://evil.example.com/phishing',
        body: '<script>alert(1)</script>\n## New features\n- Added <b>cozy roofs</b>',
        assets: [
          {
            name: 'World-of-Adventure-v1.1.34.apk',
            browser_download_url: 'https://evil.example.com/malware.apk',
          },
        ],
      }),
    );
    assert.ok(poisonedRelease);
    assert.equal(poisonedRelease.htmlUrl, OFFICIAL_RELEASES_URL);
    assert.equal(resolveGitHubReleaseUpdateUrl(poisonedRelease, 'android'), OFFICIAL_RELEASES_URL);
    assert.ok(!poisonedRelease.releaseNotesSummary?.includes('<script>'));
    assert.ok(poisonedRelease.releaseNotesSummary?.includes('Added cozy roofs'));
    assert.equal(formatGitHubReleaseSummary('   '), null);
  }

  // Test 22: Restricted storage resilience + UI dialog rendering (RTL Arabic & LTR English)
  {
    const brokenStorage = createThrowingStorage();
    const res = await checkForAppUpdate({
      installedVersion: '1.1.33',
      platform: 'web',
      storage: brokenStorage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 }),
      ),
    });
    assert.equal(res.status, 'update_available');
    assert.ok(res.updateInfo);

    // Pure helper verification
    assert.equal(shouldShowUpdateNotification('1.1.33', '1.1.34', ['1.1.34'], null), false);
    assert.equal(shouldShowUpdateNotification('1.1.33', '1.1.35', ['1.1.34'], null), true);
    assert.equal(shouldShowUpdateNotification('1.1.33', '1.1.35', [], '1.1.35'), false);

    // Render Arabic (RTL) and English (LTR) modals safely
    const htmlAr = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'ar',
        updateInfo: res.updateInfo,
        onClose: () => {},
      }),
    );
    assert.ok(htmlAr.includes('dir="rtl"'));
    assert.ok(htmlAr.includes('v1.1.33'));
    assert.ok(htmlAr.includes('v1.1.34'));
    assert.ok(htmlAr.includes('type="checkbox"'));
    assert.ok(htmlAr.includes('تحديث جديد متوفر!'));

    const htmlEn = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'en',
        updateInfo: res.updateInfo,
        onClose: () => {},
      }),
    );
    assert.ok(htmlEn.includes('dir="ltr"'));
    assert.ok(htmlEn.includes('New update available!'));
    assert.ok(htmlEn.includes("Don&#x27;t show this again") || htmlEn.includes("Don't show this again"));
  }

  // Test 23 (Manual Check Test 1): Installed version == Latest GitHub release -> up_to_date, no dialog
  {
    const res = await checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'android',
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.35')), { status: 200 }),
      ),
    });
    assert.equal(res.status, 'up_to_date');
    assert.equal(res.hasUpdate, false);
    assert.equal(res.updateInfo, null);

    // Installed version > Latest release -> still up_to_date
    const aheadRes = await checkForManualAppUpdate({
      installedVersion: '1.1.36',
      platform: 'windows',
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.35')), { status: 200 }),
      ),
    });
    assert.equal(aheadRes.status, 'up_to_date');
    assert.equal(aheadRes.hasUpdate, false);
  }

  // Test 24 (Manual Check Test 2): Newer GitHub release -> immediately detected with dynamic versions & platform URL
  {
    for (const [platform, expectedSubstr] of [
      ['android', 'World-of-Adventure-v1.1.36.apk'],
      ['windows', 'World-of-Adventure-v1.1.36-Windows-Setup.exe'],
      ['web', '/releases/tag/v1.1.36'],
    ] as const) {
      const res = await checkForManualAppUpdate({
        installedVersion: '1.1.35',
        platform,
        fetchFn: createMockFetch(() =>
          new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.36')), { status: 200 }),
        ),
      });
      assert.equal(res.status, 'update_available');
      assert.equal(res.hasUpdate, true);
      assert.ok(res.updateInfo);
      assert.equal(res.updateInfo.installedVersion, '1.1.35');
      assert.equal(res.updateInfo.latestVersion, '1.1.36');
      assert.ok(res.updateInfo.updateUrl.includes(expectedSubstr));

      const modalAr = renderToStaticMarkup(
        React.createElement(UpdateNotificationModal, {
          lang: 'ar',
          updateInfo: res.updateInfo,
          onClose: () => {},
        }),
      );
      assert.ok(modalAr.includes('v1.1.35'));
      assert.ok(modalAr.includes('v1.1.36'));
    }
  }

  // Test 25 (Manual Check Test 3): Offline / HTTP error / timeout -> safe error result & retry succeeds
  {
    let fetchCalled = false;
    const offlineRes = await checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      online: false,
      fetchFn: createMockFetch(() => {
        fetchCalled = true;
        return new Response('{}', { status: 200 });
      }),
    });
    assert.equal(offlineRes.status, 'offline');
    assert.equal(offlineRes.hasUpdate, false);
    assert.equal(fetchCalled, false);

    const httpErrRes = await checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      fetchFn: createMockFetch(() => new Response('Server error', { status: 503 })),
    });
    assert.equal(httpErrRes.status, 'unavailable');
    assert.equal(httpErrRes.hasUpdate, false);

    const timeoutRes = await checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      timeoutMs: 25,
      fetchFn: createMockFetch((_url, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }),
    });
    assert.equal(timeoutRes.status, 'unavailable');
    assert.equal(timeoutRes.hasUpdate, false);

    // Retry immediately after failure succeeds cleanly
    const retryRes = await checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.36')), { status: 200 }),
      ),
    });
    assert.equal(retryRes.status, 'update_available');
    assert.equal(retryRes.updateInfo?.latestVersion, '1.1.36');
  }

  // Test 26 (Manual Check Test 4): Rapid repeated manual checks share 1 network request & produce single result
  {
    let fetchCount = 0;
    let resolveFetch!: (res: Response) => void;
    const pendingFetch = createMockFetch(() => {
      fetchCount += 1;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });

    const p1 = checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      fetchFn: pendingFetch,
    });
    const p2 = checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      fetchFn: pendingFetch,
    });
    const p3 = checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      fetchFn: pendingFetch,
    });

    assert.equal(fetchCount, 1);
    resolveFetch(
      new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.36')), { status: 200 }),
    );
    const results = await Promise.all([p1, p2, p3]);
    assert.equal(fetchCount, 1);
    for (const r of results) {
      assert.equal(r.status, 'update_available');
      assert.equal(r.updateInfo?.latestVersion, '1.1.36');
    }
  }

  // Test 27 (Manual Check Test 5 & 6): Bypasses 6h auto throttle & "Don't show again" without mutating auto timer or dismissals
  {
    resetSessionUpdateDialogState();
    const storage = createMemoryStorage();
    const oneMinuteAgo = BASE_TIME - 60 * 1000;
    setLastUpdateCheckTimestamp(oneMinuteAgo, storage);
    dismissUpdateVersion('1.1.36', storage);
    markUpdateDialogShownForVersion('1.1.36');

    let autoFetchCalled = false;
    const autoBefore = await checkForAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() => {
        autoFetchCalled = true;
        return new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.36')), { status: 200 });
      }),
    });
    assert.equal(autoBefore.status, 'throttled');
    assert.equal(autoFetchCalled, false);

    // Manual check ignores 6h throttle, ignores "Don't show again", ignores session shown flag
    let manualFetchCount = 0;
    const manualRes = await checkForManualAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      fetchFn: createMockFetch(() => {
        manualFetchCount += 1;
        return new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.36')), { status: 200 });
      }),
    });
    assert.equal(manualFetchCount, 1);
    assert.equal(manualRes.status, 'update_available');
    assert.equal(manualRes.updateInfo?.latestVersion, '1.1.36');

    // Automatic 6-hour timestamp and dismissal storage must NOT be modified
    assert.equal(getLastUpdateCheckTimestamp(storage), oneMinuteAgo);
    assert.deepEqual(getDismissedUpdateVersions(storage), ['1.1.36']);

    // Automatic check after < 6h is still throttled; after 6h is still suppressed for dismissed v1.1.36
    const autoStillThrottled = await checkForAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      storage,
      nowMs: BASE_TIME + 5 * 60 * 1000,
      fetchFn: createMockFetch(() => {
        throw new Error('Should remain throttled before 6h elapsed');
      }),
    });
    assert.equal(autoStillThrottled.status, 'throttled');

    const autoAfter6h = await checkForAppUpdate({
      installedVersion: '1.1.35',
      platform: 'web',
      storage,
      nowMs: oneMinuteAgo + UPDATE_CHECK_INTERVAL_MS,
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.36')), { status: 200 }),
      ),
    });
    assert.equal(autoAfter6h.status, 'suppressed');
  }

  // Test 28: SettingsScreen & localized strings render cleanly in English (LTR) and Arabic (RTL)
  {
    assert.equal(UI_TEXT.en.checkForUpdatesBtn, 'Check for Updates');
    assert.equal(UI_TEXT.ar.checkForUpdatesBtn, 'التحقق من وجود تحديثات');
    assert.equal(UI_TEXT.en.checkingForUpdatesText, 'Checking for updates...');
    assert.equal(UI_TEXT.ar.checkingForUpdatesText, 'جارٍ التحقق من وجود تحديثات...');
    assert.equal(UI_TEXT.en.updateUpToDateMessage, 'You are using the latest version.');
    assert.equal(UI_TEXT.ar.updateUpToDateMessage, 'أنت تستخدم أحدث إصدار.');
    assert.equal(
      UI_TEXT.en.updateCheckErrorMessage,
      'Unable to check for updates. Please check your internet connection and try again.',
    );
    assert.equal(
      UI_TEXT.ar.updateCheckErrorMessage,
      'تعذر التحقق من وجود تحديثات. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
    );

    const ext = createDefaultExtendedSettings();
    const settingsEn = renderToStaticMarkup(
      React.createElement(SettingsScreen, {
        lang: 'en',
        graphicsSettings: { ...DEFAULT_GRAPHICS_SETTINGS },
        extendedSettings: ext,
        gameSettings: { mouseSensitivity: 1, muted: false, invertY: false },
        mobileSettings: { ...DEFAULT_MOBILE_SETTINGS },
        showMobileControls: false,
        onApply: () => {},
        onResetAll: () => {},
        onOpenCustomizeControls: () => {},
        onBack: () => {},
      }),
    );
    assert.ok(settingsEn.includes('data-testid="settings-check-updates-btn"'));
    assert.ok(settingsEn.includes('Check for Updates'));

    const settingsAr = renderToStaticMarkup(
      React.createElement(SettingsScreen, {
        lang: 'ar',
        graphicsSettings: { ...DEFAULT_GRAPHICS_SETTINGS },
        extendedSettings: ext,
        gameSettings: { mouseSensitivity: 1, muted: false, invertY: false },
        mobileSettings: { ...DEFAULT_MOBILE_SETTINGS },
        showMobileControls: false,
        onApply: () => {},
        onResetAll: () => {},
        onOpenCustomizeControls: () => {},
        onBack: () => {},
      }),
    );
    assert.ok(settingsAr.includes('dir="rtl"'));
    assert.ok(settingsAr.includes('التحقق من وجود تحديثات'));
  }

  // Test 29: Release title + long structured markdown release notes render inside scrollable container
  {
    const longBody = [
      '## New Features',
      '- Added **Animal Name Tag** tool for tamed companions',
      '- Added *smooth* cart seating alignment across slopes',
      '',
      '## Improvements',
      '1. Improved `UpdateNotificationModal` layout and scrolling',
      '2. Reduced chunk hitching on mobile GPUs',
      '3. Enhanced collision response around village fences',
      '',
      '## Bug Fixes',
      ...Array.from({ length: 16 }, (_, idx) => `- Fixed gameplay edge case #${idx + 1}`),
      '',
      'Thank you for playing!',
      'See you in the wilderness.',
    ].join('\n');

    const res = await checkForManualAppUpdate({
      installedVersion: '1.1.34',
      platform: 'android',
      fetchFn: createMockFetch(() =>
        new Response(
          JSON.stringify(
            makeGitHubReleaseJson('v1.1.35', {
              name: 'World of Adventure 1.1.35 — Companions & Stability',
              body: longBody,
            }),
          ),
          { status: 200 },
        ),
      ),
    });

    assert.equal(res.status, 'update_available');
    assert.ok(res.updateInfo);
    assert.equal(
      res.updateInfo.releaseTitle,
      'World of Adventure 1.1.35 — Companions & Stability',
    );
    assert.ok(res.updateInfo.releaseNotesBody?.includes('Fixed gameplay edge case #16'));

    const blocks = parseSafeReleaseNotesBlocks(res.updateInfo.releaseNotesBody);
    assert.equal(blocks.some((b) => b.type === 'heading'), true);
    assert.equal(blocks.some((b) => b.type === 'bullet_list'), true);
    assert.equal(blocks.some((b) => b.type === 'ordered_list'), true);
    assert.equal(blocks.some((b) => b.type === 'paragraph'), true);

    const htmlEn = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'en',
        updateInfo: res.updateInfo,
        onClose: () => {},
      }),
    );

    assert.ok(htmlEn.includes('v1.1.34'));
    assert.ok(htmlEn.includes('v1.1.35'));
    assert.ok(htmlEn.includes('data-testid="update-release-title"'));
    assert.ok(htmlEn.includes('World of Adventure 1.1.35 — Companions &amp; Stability'));
    assert.ok(htmlEn.includes('What&#x27;s New') || htmlEn.includes("What's New"));
    assert.ok(htmlEn.includes('data-testid="update-release-notes-scroll"'));
    assert.ok(htmlEn.includes('hud-panel-scroll'));
    assert.ok(htmlEn.includes('overflow-y-auto'));
    assert.ok(htmlEn.includes('overflow-hidden'));
    assert.ok(htmlEn.includes('<h3'));
    assert.ok(htmlEn.includes('<ul'));
    assert.ok(htmlEn.includes('<ol'));
    assert.ok(htmlEn.includes('<strong'));
    assert.ok(htmlEn.includes('<em'));
    assert.ok(htmlEn.includes('<code'));
    assert.ok(htmlEn.includes('<br/>') || htmlEn.includes('<br />'));
    assert.ok(htmlEn.includes('Fixed gameplay edge case #16'));
    assert.ok(htmlEn.includes('data-testid="update-now-btn"'));
    assert.ok(htmlEn.includes('data-testid="update-close-btn"'));
  }

  // Test 30: Arabic RTL release notes & localized "ما الجديد؟" section
  {
    const arabicRelease = parseGitHubLatestRelease(
      makeGitHubReleaseJson('v1.1.35', {
        name: 'تحديث عالم المغامرة 1.1.35',
        body: '## ما الجديد\n- إضافة **بطاقة تسمية الحيوان**\n- تحسينات في الأداء وإصلاح الأخطاء',
      }),
    );
    assert.ok(arabicRelease);

    const htmlAr = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'ar',
        updateInfo: {
          installedVersion: '1.1.34',
          latestVersion: arabicRelease.version,
          platform: 'web',
          updateUrl: arabicRelease.htmlUrl,
          releasePageUrl: arabicRelease.htmlUrl,
          releaseTitle: arabicRelease.releaseTitle,
          releaseNotesSummary: arabicRelease.releaseNotesSummary,
          releaseNotesBody: arabicRelease.releaseNotesBody,
          releaseNotes: {
            ar: arabicRelease.releaseNotesSummary || '',
            en: arabicRelease.releaseNotesSummary || '',
          },
        },
        onClose: () => {},
      }),
    );
    assert.ok(htmlAr.includes('dir="rtl"'));
    assert.ok(htmlAr.includes('ما الجديد؟'));
    assert.ok(htmlAr.includes('تحديث عالم المغامرة 1.1.35'));
    assert.ok(htmlAr.includes('بطاقة تسمية الحيوان'));
    assert.ok(htmlAr.includes('data-testid="update-release-notes-scroll"'));
  }

  // Test 31: Empty / whitespace release body displays compact localized fallback instead of empty box
  {
    const res = await checkForManualAppUpdate({
      installedVersion: '1.1.34',
      platform: 'web',
      fetchFn: createMockFetch(() =>
        new Response(
          JSON.stringify(
            makeGitHubReleaseJson('v1.1.35', {
              name: 'v1.1.35',
              body: '   \n\n   ',
            }),
          ),
          { status: 200 },
        ),
      ),
    });
    assert.equal(res.status, 'update_available');
    assert.ok(res.updateInfo);
    assert.equal(res.updateInfo.releaseNotesBody, null);

    const htmlEn = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'en',
        updateInfo: res.updateInfo,
        onClose: () => {},
      }),
    );
    assert.ok(htmlEn.includes('data-testid="update-release-notes-empty"'));
    assert.ok(htmlEn.includes('No release notes are available for this update.'));
    assert.ok(!htmlEn.includes('data-testid="update-release-notes-scroll"'));

    const htmlAr = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'ar',
        updateInfo: res.updateInfo,
        onClose: () => {},
      }),
    );
    assert.ok(htmlAr.includes('data-testid="update-release-notes-empty"'));
    assert.ok(htmlAr.includes('لا توجد ملاحظات إصدار متاحة لهذا التحديث.'));
    assert.ok(!htmlAr.includes('data-testid="update-release-notes-scroll"'));
  }

  // Test 32: Sanitizer strips unsafe HTML/script tags and javascript: markdown links cleanly
  {
    assert.equal(
      sanitizeGitHubReleaseTitle('<b>Release</b><script>alert(1)</script> v1.1.35'),
      'Release v1.1.35',
    );
    const cleanedBody = sanitizeGitHubReleaseBody(
      '<script>alert("xss")</script>\n<img src="x" onerror="alert(2)">\n## Fixes\n- Safe [Click Here](javascript:alert(3)) item',
    );
    assert.ok(cleanedBody);
    assert.ok(!cleanedBody.includes('<script'));
    assert.ok(!cleanedBody.includes('<img'));
    assert.ok(!cleanedBody.includes('javascript:'));
    assert.ok(!cleanedBody.includes('alert('));
    assert.ok(cleanedBody.includes('Click Here'));
  }

  // Test 33: Manual check exact matrix (Cases A, B, C, D: numeric SemVer & leading 'v')
  {
    const cases: Array<{
      label: string;
      installed: string;
      githubTag: string;
      expectedStatus: 'update_available' | 'up_to_date';
    }> = [
      { label: 'Case A (1.1.34 vs v1.1.35)', installed: '1.1.34', githubTag: 'v1.1.35', expectedStatus: 'update_available' },
      { label: 'Case B (1.1.35 vs v1.1.35)', installed: '1.1.35', githubTag: 'v1.1.35', expectedStatus: 'up_to_date' },
      { label: 'Case C (1.1.35 vs v1.1.36)', installed: '1.1.35', githubTag: 'v1.1.36', expectedStatus: 'update_available' },
      { label: 'Case D (1.1.9 vs v1.1.35 numeric)', installed: '1.1.9', githubTag: 'v1.1.35', expectedStatus: 'update_available' },
    ];

    for (const c of cases) {
      const res = await checkForManualAppUpdate({
        installedVersion: c.installed,
        platform: 'web',
        fetchFn: createMockFetch(() =>
          new Response(JSON.stringify(makeGitHubReleaseJson(c.githubTag)), { status: 200 }),
        ),
      });
      assert.equal(res.status, c.expectedStatus, `${c.label} status mismatch`);
      if (c.expectedStatus === 'update_available') {
        assert.equal(res.hasUpdate, true, c.label);
        assert.equal(res.updateInfo?.installedVersion, c.installed, c.label);
        assert.equal(res.updateInfo?.latestVersion, normalizeSemver(c.githubTag), c.label);
      } else {
        assert.equal(res.hasUpdate, false, c.label);
        assert.equal(res.updateInfo, null, c.label);
      }
    }
  }

  // Test 34: Development versions (-dev) preserved and compared properly against stable releases
  {
    assert.equal(compareSemver('1.1.34-dev', 'v1.1.35'), -1);
    assert.equal(compareSemver('1.1.34-dev', 'v1.1.34'), -1);
    assert.equal(compareSemver('0.0.0-dev', 'v1.1.35'), -1);
    assert.equal(compareSemver('1.1.36-dev', 'v1.1.35'), 1);

    const devOlderPatch = await checkForManualAppUpdate({
      installedVersion: '1.1.34-dev',
      platform: 'windows',
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.35')), { status: 200 }),
      ),
    });
    assert.equal(devOlderPatch.status, 'update_available');
    assert.equal(devOlderPatch.hasUpdate, true);
    assert.equal(devOlderPatch.updateInfo?.installedVersion, '1.1.34-dev');
    assert.equal(devOlderPatch.updateInfo?.latestVersion, '1.1.35');

    const devSameCore = await checkForManualAppUpdate({
      installedVersion: '1.1.34-dev',
      platform: 'android',
      fetchFn: createMockFetch(() =>
        new Response(JSON.stringify(makeGitHubReleaseJson('v1.1.34')), { status: 200 }),
      ),
    });
    assert.equal(devSameCore.status, 'update_available');
    assert.equal(devSameCore.updateInfo?.installedVersion, '1.1.34-dev');
    assert.equal(devSameCore.updateInfo?.latestVersion, '1.1.34');
  }

  // Test 35: Case E - Failed/empty/invalid GitHub responses NEVER report up_to_date
  {
    for (const responseFactory of [
      () => new Response('Internal Server Error', { status: 500 }),
      () => new Response('[]', { status: 200 }),
      () => new Response('{}', { status: 200 }),
      () => new Response('not valid json', { status: 200 }),
      () => Promise.reject(new Error('Network down')),
    ]) {
      const res = await checkForManualAppUpdate({
        installedVersion: '1.1.35',
        platform: 'web',
        fetchFn: createMockFetch(() => responseFactory()),
      });
      assert.equal(res.status, 'unavailable');
      assert.equal(res.hasUpdate, false);
      assert.equal(res.updateInfo, null);
    }
  }

  // Test 36: Case F - Manual check performs fresh cache-busted request even < 6h after auto check
  {
    const storage = createMemoryStorage();
    setLastUpdateCheckTimestamp(BASE_TIME - 5 * 60 * 1000, storage); // 5 minutes ago (< 6h)

    const autoCheck = await checkForAppUpdate({
      installedVersion: '1.1.34',
      platform: 'web',
      storage,
      nowMs: BASE_TIME,
      fetchFn: createMockFetch(() => {
        throw new Error('Auto check must remain throttled within 6h');
      }),
    });
    assert.equal(autoCheck.status, 'throttled');

    let requestedUrl = '';
    let requestedCacheMode: RequestCache | undefined;
    const manualCheck = await checkForManualAppUpdate({
      installedVersion: '1.1.34',
      platform: 'web',
      fetchFn: createMockFetch((url, init) => {
        requestedUrl = url;
        requestedCacheMode = init?.cache;
        return new Response(
          JSON.stringify([
            makeGitHubReleaseJson('v1.1.37-draft', { draft: true }),
            makeGitHubReleaseJson('v1.1.36-rc.1', { prerelease: true }),
            makeGitHubReleaseJson('v1.1.36-beta.1'),
            makeGitHubReleaseJson('v1.1.34'),
            makeGitHubReleaseJson('v1.1.35', {
              name: 'World of Adventure 1.1.35',
              body: '## Highlights\n- Manual update detection fixed',
            }),
          ]),
          { status: 200 },
        );
      }),
    });

    assert.equal(requestedCacheMode, 'no-store');
    assert.ok(requestedUrl.includes('/repos/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases'));
    assert.ok(requestedUrl.includes('_t='));
    assert.equal(manualCheck.status, 'update_available');
    assert.equal(manualCheck.hasUpdate, true);
    assert.equal(manualCheck.updateInfo?.latestVersion, '1.1.35');
    assert.equal(manualCheck.updateInfo?.releaseTitle, 'World of Adventure 1.1.35');
    assert.ok(manualCheck.updateInfo?.releaseNotesBody?.includes('Manual update detection fixed'));
  }

  // Test 37: selectLatestStableGitHubRelease skips drafts/prereleases and picks highest numeric SemVer regardless of order
  {
    const selected = selectLatestStableGitHubRelease([
      makeGitHubReleaseJson('v1.1.9'),
      makeGitHubReleaseJson('v1.1.36-alpha.1'),
      makeGitHubReleaseJson('v1.1.35'),
      makeGitHubReleaseJson('v1.1.34'),
    ]);
    assert.ok(selected);
    assert.equal(selected.version, '1.1.35');
    assert.equal(selectLatestStableGitHubRelease([]), null);
  }

  // Test 38: Authoritative installed version + TitleScreen & App wiring verification
  {
    assert.equal(getInstalledAppVersion(), getCurrentGameVersion());
    assert.ok(
      GITHUB_RELEASES_LIST_API_URL.startsWith(
        'https://api.github.com/repos/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases',
      ),
    );

    const titleScreenSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/TitleScreen.tsx'),
      'utf8',
    );
    assert.ok(titleScreenSrc.includes('onCheckForUpdates?:'));
    assert.ok(titleScreenSrc.includes('onCheckForUpdates={onCheckForUpdates}'));

    const appSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/App.tsx'),
      'utf8',
    );
    assert.ok(appSrc.includes('updateCheckSeqRef'));
    assert.ok(appSrc.includes('onCheckForUpdates={handleManualCheckForUpdates}'));
  }

  // Test 39: Isolated scrollable release notes container structure (fixed header/versions/checkbox/buttons; scrollable What's New & notes)
  {
    const massiveBody = [
      '## What\'s New',
      '- New features',
      '- Improved world generation',
      '- Improved NPC behavior',
      '- Improved animal behavior',
      '- Multiplayer improvements',
      '- Performance improvements',
      '- Android improvements',
      '- Windows improvements',
      '- Bug fixes',
      '',
      '## New Features',
      'Long feature overview spanning new tools and exploration progression.',
      '',
      '## Improvements',
      'Long improvement notes covering touch controls, shaders, and UI clarity.',
      '',
      '## Bug Fixes',
      ...Array.from({ length: 24 }, (_, idx) => `- Additional release note item #${idx + 1}`),
    ].join('\n');

    const updateInfoLong = {
      installedVersion: '1.1.41',
      latestVersion: '1.1.42',
      platform: 'android' as const,
      updateUrl: 'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.42',
      releasePageUrl: 'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.42',
      releaseTitle: 'World of Adventure v1.1.42',
      releaseNotesSummary: massiveBody,
      releaseNotesBody: massiveBody,
      releaseNotes: { en: massiveBody, ar: massiveBody },
    };

    const htmlLongEn = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'en',
        updateInfo: updateInfoLong,
        onClose: () => {},
      }),
    );

    // Ensure release title, What's New, and final release note line sit INSIDE update-release-notes-scroll,
    // while header, version cards, checkbox, and Close / Update Now buttons stay OUTSIDE the scroll region.
    const scrollMarker = 'data-testid="update-release-notes-scroll"';
    const scrollIdx = htmlLongEn.indexOf(scrollMarker);
    const checkboxIdx = htmlLongEn.indexOf('data-testid="update-dont-show-again-checkbox"');
    const updateBtnIdx = htmlLongEn.indexOf('data-testid="update-now-btn"');
    const closeBtnIdx = htmlLongEn.indexOf('data-testid="update-close-btn"');
    const currentVerIdx = htmlLongEn.indexOf('data-testid="update-current-version"');
    const newVerIdx = htmlLongEn.indexOf('data-testid="update-new-version"');
    const releaseTitleIdx = htmlLongEn.indexOf('data-testid="update-release-title"');
    const lastLineIdx = htmlLongEn.indexOf('Additional release note item #24');

    assert.ok(scrollIdx > 0);
    assert.ok(currentVerIdx < scrollIdx && newVerIdx < scrollIdx, 'Version cards must remain fixed above scroll container');
    assert.ok(releaseTitleIdx > scrollIdx && releaseTitleIdx < checkboxIdx, 'Release title must sit inside scrollable release notes area');
    assert.ok(lastLineIdx > scrollIdx && lastLineIdx < checkboxIdx, 'All release notes must sit inside scrollable release notes area');
    assert.ok(checkboxIdx > scrollIdx && updateBtnIdx > checkboxIdx && closeBtnIdx > checkboxIdx, 'Checkbox and action buttons must stay fixed below scroll container');
    assert.ok(htmlLongEn.includes('update-dialog-panel'));
    assert.ok(htmlLongEn.includes('update-notes-scroll'));
    assert.ok(htmlLongEn.includes('modal-safe-padding'));
    assert.ok(htmlLongEn.includes('v1.1.41'));
    assert.ok(htmlLongEn.includes('v1.1.42'));

    // Short release notes still render cleanly with the same fixed structure
    const shortInfo = {
      ...updateInfoLong,
      releaseTitle: 'World of Adventure v1.1.42',
      releaseNotesSummary: '- Minor stability polish',
      releaseNotesBody: '- Minor stability polish',
      releaseNotes: { en: '- Minor stability polish', ar: '- تحسينات طفيفة في الاستقرار' },
    };
    const htmlShortEn = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'en',
        updateInfo: shortInfo,
        onClose: () => {},
      }),
    );
    assert.ok(htmlShortEn.includes('Minor stability polish'));
    assert.ok(htmlShortEn.includes('data-testid="update-now-btn"'));
    assert.ok(htmlShortEn.includes('data-testid="update-close-btn"'));
  }

  // Test 40: Arabic RTL update dialog + CSS touch-pan, visible scrollbar, and viewport cap verification
  {
    const arabicLongBody = [
      '## ما الجديد',
      '- مزايا جديدة في الاستكشاف',
      '- تحسينات في توليد العالم والأداء',
      '- تحسينات لأندرويد وويندوز والويب',
      ...Array.from({ length: 20 }, (_, idx) => `- إصلاح خطأ رقم ${idx + 1}`),
    ].join('\n');

    const htmlLongAr = renderToStaticMarkup(
      React.createElement(UpdateNotificationModal, {
        lang: 'ar',
        updateInfo: {
          installedVersion: '1.1.41',
          latestVersion: '1.1.42',
          platform: 'android',
          updateUrl: 'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.42',
          releasePageUrl: 'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/tag/v1.1.42',
          releaseTitle: 'عالم المغامرة v1.1.42',
          releaseNotesSummary: arabicLongBody,
          releaseNotesBody: arabicLongBody,
          releaseNotes: { en: arabicLongBody, ar: arabicLongBody },
        },
        onClose: () => {},
      }),
    );

    assert.ok(htmlLongAr.includes('dir="rtl"'));
    assert.ok(htmlLongAr.includes('تحديث الآن'));
    assert.ok(htmlLongAr.includes('إغلاق'));
    assert.ok(htmlLongAr.includes('لا تظهر هذه الرسالة مرة أخرى'));
    assert.ok(htmlLongAr.includes('إصلاح خطأ رقم 20'));

    const indexCss = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    assert.ok(indexCss.includes('.modal-safe-padding'));
    assert.ok(indexCss.includes('.update-dialog-panel'));
    assert.ok(indexCss.includes('max-height: min(86dvh, 100%)'));
    assert.ok(indexCss.includes('.update-notes-scroll'));
    assert.ok(indexCss.includes('overflow-y: auto'));
    assert.ok(indexCss.includes('overscroll-behavior-y: contain'));
    assert.ok(indexCss.includes('touch-action: pan-y'));
    assert.ok(indexCss.includes('.update-notes-scroll::-webkit-scrollbar'));
    assert.ok(indexCss.includes('.update-notes-scroll::-webkit-scrollbar-thumb'));
  }

  console.log('ALL 40 UPDATE SYSTEM VERIFICATION TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
