import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import {
  CURRENT_GAME_VERSION,
  MINIMUM_SUPPORTED_GAME_VERSION,
  UNTAGGED_DEV_GAME_VERSION,
  getBuildVersionInfo,
  getCurrentGameVersion,
  isClientVersionOlderThanRoom,
  isDevelopmentBuildVersion,
  isExactGameVersionMatch,
  normalizeExactGameVersion,
  normalizeReleaseTag,
} from './shared/gameVersion';
import {
  areJsonValuesDeepEqual,
  createCanonicalVersionMetadata,
  findJsonDifferences,
  resolveBuildVersion,
  verifyDistVersionArtifacts,
  writeDistVersionFiles,
} from './scripts/generate-build-version.mjs';

async function run(): Promise<void> {
  // 1. Authoritative game version, build metadata & floor
  const buildMeta = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'shared/buildVersion.json'), 'utf-8'),
  ) as {
    gameVersion: string;
    minimumSupportedGameVersion: string;
    buildChannel: string;
    isReleaseBuild: boolean;
  };
  assert.equal(
    CURRENT_GAME_VERSION,
    getCurrentGameVersion(),
    'CURRENT_GAME_VERSION must equal getCurrentGameVersion()',
  );
  if (!process.env.GAME_VERSION) {
    assert.equal(
      CURRENT_GAME_VERSION,
      buildMeta.gameVersion,
      'CURRENT_GAME_VERSION must match shared/buildVersion.json',
    );
  }
  assert.equal(MINIMUM_SUPPORTED_GAME_VERSION, '1.1.24');
  assert.equal(buildMeta.minimumSupportedGameVersion, '1.1.24');
  assert.equal(getBuildVersionInfo().minimumSupportedGameVersion, '1.1.24');

  // 1b. Release tag normalization across 1.1.x, 1.2.0, 2.0.0, and invalid tags
  assert.equal(normalizeReleaseTag('v1.1.24'), '1.1.24');
  assert.equal(normalizeReleaseTag('v1.1.25'), '1.1.25');
  assert.equal(normalizeReleaseTag('v1.1.26'), '1.1.26');
  assert.equal(normalizeReleaseTag('v1.1.27'), '1.1.27');
  assert.equal(normalizeReleaseTag('v1.1.28'), '1.1.28');
  assert.equal(normalizeReleaseTag('v1.2.0'), '1.2.0');
  assert.equal(normalizeReleaseTag('v2.0.0'), '2.0.0');
  assert.equal(normalizeReleaseTag('1.1.27'), '1.1.27');
  assert.equal(normalizeReleaseTag('not-a-version'), null);
  assert.equal(normalizeReleaseTag('v1.2'), null);
  assert.equal(normalizeReleaseTag(''), null);

  // 1c. Git tag extraction & fail-safe release enforcement using temporary git repos
  const tmpGitRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-ver-test-'));
  const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 'WOA Test',
    GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'WOA Test',
    GIT_COMMITTER_EMAIL: 'test@example.com',
  };
  const runGitInTmp = (args: string[]) =>
    execFileSync('git', args, { cwd: tmpGitRoot, env: gitEnv, stdio: 'pipe' })
      .toString('utf8')
      .trim();

  try {
    runGitInTmp(['init']);
    fs.writeFileSync(path.join(tmpGitRoot, 'README.md'), 'init\n');
    runGitInTmp(['add', '.']);
    runGitInTmp(['commit', '-m', 'initial commit']);

    // Untagged repo -> dev build version 0.0.0-dev
    const untaggedDev = resolveBuildVersion({ rootDir: tmpGitRoot, env: {} });
    assert.equal(untaggedDev.gameVersion, UNTAGGED_DEV_GAME_VERSION);
    assert.equal(untaggedDev.buildChannel, 'development');
    assert.equal(untaggedDev.isReleaseBuild, false);
    assert.equal(untaggedDev.minimumSupportedGameVersion, '1.1.24');

    // Fail-safe: official release without any valid tag MUST throw
    assert.throws(
      () => resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} }),
      /Official release build requires a valid Git tag/i,
    );
    assert.throws(
      () =>
        resolveBuildVersion({
          rootDir: tmpGitRoot,
          env: { RELEASE_BUILD: 'true', GAME_VERSION: '0.0.0-dev' },
        }),
      /cannot use development version/i,
    );

    // Tagged HEAD v1.1.27 -> 1.1.27 release build
    runGitInTmp(['tag', 'v1.1.27']);
    const tag1127 = resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} });
    assert.equal(tag1127.gameVersion, '1.1.27');
    assert.equal(tag1127.buildChannel, 'release');
    assert.equal(tag1127.isReleaseBuild, true);
    assert.equal(tag1127.gitTag, 'v1.1.27');
    assert.equal(tag1127.minimumSupportedGameVersion, '1.1.24');

    // Commit on top of v1.1.27 without new tag -> 1.1.27-dev in dev, FAILS in release mode
    fs.writeFileSync(path.join(tmpGitRoot, 'CHANGELOG.md'), 'work in progress\n');
    runGitInTmp(['add', '.']);
    runGitInTmp(['commit', '-m', 'wip commit']);
    const afterTagDev = resolveBuildVersion({ rootDir: tmpGitRoot, env: {} });
    assert.equal(afterTagDev.gameVersion, '1.1.27-dev');
    assert.equal(afterTagDev.buildChannel, 'development');
    assert.equal(afterTagDev.isReleaseBuild, false);
    assert.equal(isDevelopmentBuildVersion(afterTagDev.gameVersion), true);

    assert.throws(
      () => resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} }),
      /Official release build requires a valid Git tag/i,
    );

    // Next release tag v1.2.0
    runGitInTmp(['tag', 'v1.2.0']);
    const tag120 = resolveBuildVersion({ rootDir: tmpGitRoot, release: true, env: {} });
    assert.equal(tag120.gameVersion, '1.2.0');
    assert.equal(tag120.isReleaseBuild, true);
    assert.equal(tag120.minimumSupportedGameVersion, '1.1.24');

    // GitHub Actions tag env extraction + conflict check
    const ghTag1128 = resolveBuildVersion({
      rootDir: tmpGitRoot,
      disableGitLookup: true,
      env: { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.1.28' },
    });
    assert.equal(ghTag1128.gameVersion, '1.1.28');
    assert.equal(ghTag1128.isReleaseBuild, true);
    assert.equal(ghTag1128.source, 'github-tag');

    assert.throws(
      () =>
        resolveBuildVersion({
          rootDir: tmpGitRoot,
          disableGitLookup: true,
          env: { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.1.28', GAME_VERSION: '1.1.27' },
        }),
      /Version mismatch/i,
    );
  } finally {
    fs.rmSync(tmpGitRoot, { recursive: true, force: true });
  }

  // 1d. Regression test for dist/version.json canonical generation, deep equality, and mutation detection
  const tmpDistRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-dist-ver-'));
  try {
    // Reproduce v1.1.28 GitHub release tag end-to-end
    const releaseEnv1128 = { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.1.28' };
    const resolved1128 = resolveBuildVersion({
      rootDir: tmpDistRoot,
      release: true,
      disableGitLookup: true,
      env: releaseEnv1128,
    });
    const canonical1128 = createCanonicalVersionMetadata(resolved1128);
    assert.equal(canonical1128.gameVersion, '1.1.28');
    assert.equal(canonical1128.latestVersion, '1.1.28');
    assert.equal(canonical1128.minimumSupportedGameVersion, '1.1.24');
    assert.equal(canonical1128.buildChannel, 'release');
    assert.equal(canonical1128.isReleaseBuild, true);
    assert.equal(canonical1128.gitTag, 'v1.1.28');

    const tmpDistDir = path.join(tmpDistRoot, 'dist');
    const { versionJsonPath } = writeDistVersionFiles(resolved1128, tmpDistDir);
    const parsedBack = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
    assert.equal(areJsonValuesDeepEqual(parsedBack, canonical1128), true);
    assert.deepEqual(findJsonDifferences(parsedBack, canonical1128), []);

    const verified1128 = verifyDistVersionArtifacts({
      rootDir: tmpDistRoot,
      distDir: tmpDistDir,
      release: true,
      disableGitLookup: true,
      env: releaseEnv1128,
    });
    assert.equal(verified1128.actualVersionMeta.gameVersion, '1.1.28');
    assert.equal(verified1128.actualVersionMeta.latestVersion, '1.1.28');

    // Reorder keys & change formatting -> deep JSON verification must still pass
    const reorderedVersionJson = JSON.stringify({
      releaseNotes: { en: canonical1128.releaseNotes.en, ar: canonical1128.releaseNotes.ar },
      platformUrls: {
        windows: canonical1128.platformUrls.windows,
        android: canonical1128.platformUrls.android,
        web: canonical1128.platformUrls.web,
      },
      updateUrl: canonical1128.updateUrl,
      gitTag: canonical1128.gitTag,
      isReleaseBuild: canonical1128.isReleaseBuild,
      buildChannel: canonical1128.buildChannel,
      supportedSchemaVersions: [...canonical1128.supportedSchemaVersions],
      modApiVersion: canonical1128.modApiVersion,
      minimumSupportedGameVersion: canonical1128.minimumSupportedGameVersion,
      gameVersion: canonical1128.gameVersion,
      latestVersion: canonical1128.latestVersion,
    });
    fs.writeFileSync(versionJsonPath, reorderedVersionJson, 'utf8');
    verifyDistVersionArtifacts({
      rootDir: tmpDistRoot,
      distDir: tmpDistDir,
      release: true,
      disableGitLookup: true,
      env: releaseEnv1128,
    });

    // Deliberate field mutations MUST fail verification (proving validation is active)
    const mutations: Array<[string, (obj: Record<string, unknown>) => void]> = [
      ['gameVersion', (o) => { o.gameVersion = '1.1.27'; }],
      ['latestVersion', (o) => { o.latestVersion = '1.1.27'; }],
      ['minimumSupportedGameVersion', (o) => { o.minimumSupportedGameVersion = '1.1.25'; }],
      ['buildChannel', (o) => { o.buildChannel = 'development'; }],
      ['isReleaseBuild', (o) => { o.isReleaseBuild = false; }],
      ['gitTag', (o) => { o.gitTag = 'v1.1.27'; }],
      ['updateUrl', (o) => { o.updateUrl = 'https://invalid.example.com/'; }],
      ['platformUrls.windows', (o) => {
        (o.platformUrls as Record<string, string>).windows = 'https://invalid.example.com/win';
      }],
      ['releaseNotes.en', (o) => {
        (o.releaseNotes as Record<string, string>).en = 'Tampered notes';
      }],
    ];
    for (const [label, mutate] of mutations) {
      const broken = JSON.parse(JSON.stringify(canonical1128)) as Record<string, unknown>;
      mutate(broken);
      fs.writeFileSync(versionJsonPath, JSON.stringify(broken, null, 2), 'utf8');
      assert.throws(
        () =>
          verifyDistVersionArtifacts({
            rootDir: tmpDistRoot,
            distDir: tmpDistDir,
            release: true,
            disableGitLookup: true,
            env: releaseEnv1128,
          }),
        /dist\/version\.json mismatch/i,
        `Mutation of "${label}" must fail dist/version.json verification`,
      );
    }

    // WOA_GAME_VERSION local dev default vs GitHub release precedence
    const localWoaDev = resolveBuildVersion({
      rootDir: tmpDistRoot,
      disableGitLookup: true,
      env: { WOA_GAME_VERSION: '1.1.28' },
    });
    assert.equal(localWoaDev.gameVersion, '1.1.28');
    assert.equal(localWoaDev.buildChannel, 'development');
    assert.equal(localWoaDev.isReleaseBuild, false);
    assert.equal(localWoaDev.source, 'env:WOA_GAME_VERSION');

    const releaseOverridesLocalWoa = resolveBuildVersion({
      rootDir: tmpDistRoot,
      release: true,
      disableGitLookup: true,
      env: {
        WOA_GAME_VERSION: '1.1.28',
        GITHUB_REF_TYPE: 'tag',
        GITHUB_REF_NAME: 'v1.1.29',
      },
    });
    assert.equal(releaseOverridesLocalWoa.gameVersion, '1.1.29');
    assert.equal(releaseOverridesLocalWoa.isReleaseBuild, true);
    assert.equal(releaseOverridesLocalWoa.gitTag, 'v1.1.29');

    // Future release simulations (v1.1.29, v1.1.30, v1.2.0, 2.0.0) without code changes
    for (const [tag, expectedVer] of [
      ['v1.1.28', '1.1.28'],
      ['v1.1.29', '1.1.29'],
      ['v1.1.30', '1.1.30'],
      ['v1.2.0', '1.2.0'],
      ['2.0.0', '2.0.0'],
    ] as const) {
      const simEnv = { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: tag };
      const simResolved = resolveBuildVersion({
        rootDir: tmpDistRoot,
        release: true,
        disableGitLookup: true,
        env: simEnv,
      });
      const simDist = path.join(tmpDistRoot, `dist-${expectedVer}`);
      writeDistVersionFiles(simResolved, simDist);
      const simVerified = verifyDistVersionArtifacts({
        rootDir: tmpDistRoot,
        distDir: simDist,
        release: true,
        disableGitLookup: true,
        env: simEnv,
      });
      assert.equal(simVerified.actualVersionMeta.gameVersion, expectedVer);
      assert.equal(simVerified.actualVersionMeta.latestVersion, expectedVer);
      assert.equal(simVerified.actualVersionMeta.gitTag, tag);
      assert.equal(simVerified.actualVersionMeta.minimumSupportedGameVersion, '1.1.24');
      assert.equal(simVerified.actualVersionMeta.isReleaseBuild, true);
      assert.equal(simVerified.actualVersionMeta.buildChannel, 'release');
    }
  } finally {
    fs.rmSync(tmpDistRoot, { recursive: true, force: true });
  }

  // 2. Electron LAN server authoritative game version sync & exact match helpers
  const req = createRequire(import.meta.url);
  const lanServer = req('./electron/lanServer.cjs') as {
    PACKAGE_GAME_VERSION: string;
    getCurrentGameVersion: () => string;
    MINIMUM_SUPPORTED_GAME_VERSION: string;
    isExactLanGameVersionMatch: (playerVersion: unknown, hostVersion: unknown) => boolean;
  };
  assert.equal(lanServer.getCurrentGameVersion(), CURRENT_GAME_VERSION);
  if (!process.env.GAME_VERSION) {
    assert.equal(lanServer.PACKAGE_GAME_VERSION, buildMeta.gameVersion);
  }
  assert.equal(lanServer.MINIMUM_SUPPORTED_GAME_VERSION, '1.1.24');

  // 3. Strict exact game version compatibility rules
  assert.equal(normalizeExactGameVersion(' 1.1.35 '), '1.1.35');
  assert.equal(normalizeExactGameVersion('v1.1.35'), '1.1.35');
  assert.equal(normalizeExactGameVersion('V1.1.35-dev'), '1.1.35-dev');
  assert.equal(normalizeExactGameVersion('1.1.35+build.7'), '1.1.35+build.7');
  assert.equal(normalizeExactGameVersion(''), null);
  assert.equal(normalizeExactGameVersion('1.1'), null);
  assert.equal(normalizeExactGameVersion('invalid'), null);

  assert.equal(isExactGameVersionMatch('1.1.35', '1.1.35'), true);
  assert.equal(isExactGameVersionMatch('v1.1.35', '1.1.35'), true);
  assert.equal(isExactGameVersionMatch(' 1.1.35 ', 'V1.1.35'), true);
  assert.equal(isExactGameVersionMatch('1.1.35-dev', '1.1.35-dev'), true);

  assert.equal(isExactGameVersionMatch('1.1.32', '1.1.35'), false);
  assert.equal(isExactGameVersionMatch('1.1.34', '1.1.35'), false);
  assert.equal(isExactGameVersionMatch('1.1.36', '1.1.35'), false);
  assert.equal(isExactGameVersionMatch('1.1.35-dev', '1.1.35'), false);
  assert.equal(isExactGameVersionMatch('1.1.35+2', '1.1.35'), false);
  assert.equal(isExactGameVersionMatch('', '1.1.35'), false);
  assert.equal(isExactGameVersionMatch(null, '1.1.35'), false);
  assert.equal(isExactGameVersionMatch(undefined, '1.1.35'), false);
  assert.equal(isExactGameVersionMatch('invalid', 'invalid'), false);

  assert.equal(lanServer.isExactLanGameVersionMatch('v1.1.35', '1.1.35'), true);
  assert.equal(lanServer.isExactLanGameVersionMatch('1.1.35-dev', '1.1.35'), false);
  assert.equal(lanServer.isExactLanGameVersionMatch('1.1.34', '1.1.35'), false);

  assert.equal(isClientVersionOlderThanRoom('1.1.32', '1.1.35'), true);
  assert.equal(isClientVersionOlderThanRoom('1.1.35', '1.1.35'), false);
  assert.equal(isClientVersionOlderThanRoom('1.1.36', '1.1.35'), false);
  assert.equal(isClientVersionOlderThanRoom('1.1.35-dev', '1.1.35'), true);
  assert.equal(isClientVersionOlderThanRoom('1.1.35', '1.1.35-dev'), false);

  // 4. Release tag checkout vs HEAD mismatch protection & v1.1.42 CLI simulation
  const tmpReleaseRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'woa-rel-tag-test-'));
  const relGitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 'WOA Release Test',
    GIT_AUTHOR_EMAIL: 'release-test@example.com',
    GIT_COMMITTER_NAME: 'WOA Release Test',
    GIT_COMMITTER_EMAIL: 'release-test@example.com',
  };
  const runGitInRel = (args: string[]) =>
    execFileSync('git', args, { cwd: tmpReleaseRepo, env: relGitEnv, stdio: 'pipe' })
      .toString('utf8')
      .trim();

  try {
    runGitInRel(['init']);
    fs.mkdirSync(path.join(tmpReleaseRepo, 'scripts'), { recursive: true });
    fs.copyFileSync(
      path.resolve(process.cwd(), 'scripts/generate-build-version.mjs'),
      path.join(tmpReleaseRepo, 'scripts/generate-build-version.mjs'),
    );
    fs.writeFileSync(path.join(tmpReleaseRepo, 'version.txt'), '1.1.41\n');
    runGitInRel(['add', '.']);
    runGitInRel(['commit', '-m', 'release 1.1.41']);
    runGitInRel(['tag', 'v1.1.41']);
    const commit1141 = runGitInRel(['rev-parse', 'HEAD']);

    fs.writeFileSync(path.join(tmpReleaseRepo, 'version.txt'), '1.1.42\n');
    runGitInRel(['add', '.']);
    runGitInRel(['commit', '-m', 'release 1.1.42']);
    runGitInRel(['tag', 'v1.1.42']);
    const commit1142 = runGitInRel(['rev-parse', 'HEAD']);
    assert.notEqual(commit1141, commit1142);

    // Mismatched checkout (HEAD on v1.1.41 while releasing v1.1.42) MUST still fail
    runGitInRel(['checkout', '--detach', commit1141]);
    assert.throws(
      () =>
        resolveBuildVersion({
          rootDir: tmpReleaseRepo,
          release: true,
          env: {
            GITHUB_REF_TYPE: 'tag',
            GITHUB_REF_NAME: 'v1.1.42',
            GAME_VERSION: '1.1.42',
            RELEASE_BUILD: 'true',
          },
        }),
      /Git ref tag "v1\.1\.42" conflicts with HEAD tag "v1\.1\.41"/,
    );

    // Exact tag checkout (HEAD on v1.1.42) MUST succeed cleanly with CLI --release --github-output
    runGitInRel(['checkout', '--detach', 'refs/tags/v1.1.42']);
    assert.equal(runGitInRel(['rev-parse', 'HEAD']), commit1142);
    assert.equal(runGitInRel(['rev-list', '-n', '1', 'refs/tags/v1.1.42']), commit1142);

    const ghOutputPath = path.join(tmpReleaseRepo, 'github_output.txt');
    fs.writeFileSync(ghOutputPath, '', 'utf8');
    execFileSync(
      'node',
      ['scripts/generate-build-version.mjs', '--release', '--github-output'],
      {
        cwd: tmpReleaseRepo,
        env: {
          ...relGitEnv,
          GITHUB_REF_TYPE: 'tag',
          GITHUB_REF_NAME: 'v1.1.42',
          GITHUB_REF: 'refs/tags/v1.1.42',
          GAME_VERSION: '1.1.42',
          RELEASE_BUILD: 'true',
          GITHUB_OUTPUT: ghOutputPath,
        },
        stdio: 'pipe',
      },
    );
    const ghOutput = fs.readFileSync(ghOutputPath, 'utf8');
    assert.ok(ghOutput.includes('game_version=1.1.42'));
    assert.ok(ghOutput.includes('is_release_build=true'));
    assert.ok(ghOutput.includes('git_tag=v1.1.42'));

    // Verify workflow YAML configurations enforce exact tag checkout & pre-build verification
    const releaseYml = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/release.yml'),
      'utf8',
    );
    const refMatches = releaseYml.match(/ref:\s*\$\{\{\s*github\.ref\s*\}\}/g) ?? [];
    assert.equal(
      refMatches.length,
      4,
      'release.yml must set ref: ${{ github.ref }} on all 4 checkout steps',
    );
    assert.ok(releaseYml.includes('fetch-tags: true'));
    assert.ok(releaseYml.includes('Verify release tag and checked-out commit'));
    assert.ok(releaseYml.includes('git rev-list -n 1 "refs/tags/${TAG}"'));

    const androidReleaseYml = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/android-release.yml'),
      'utf8',
    );
    assert.ok(/ref:\s*\$\{\{\s*github\.ref\s*\}\}/.test(androidReleaseYml));
    assert.ok(androidReleaseYml.includes('fetch-tags: true'));
    assert.ok(androidReleaseYml.includes('git checkout --detach "refs/tags/${TAG}"'));
    assert.ok(androidReleaseYml.includes('Verify and checkout exact release tag commit'));
  } finally {
    fs.rmSync(tmpReleaseRepo, { recursive: true, force: true });
  }

  console.log('ALL VERSION VERIFICATION CHECKS PASSED:', {
    currentGameVersion: CURRENT_GAME_VERSION,
    minSupportedGameVersion: MINIMUM_SUPPORTED_GAME_VERSION,
  });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
