import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import {
  resolveBuildVersion,
  writeGeneratedBuildFiles,
} from './scripts/generate-build-version.mjs';

function emitBuildVersionAssetsPlugin(versionInfo: ReturnType<typeof resolveBuildVersion>): Plugin {
  return {
    name: 'woa-emit-build-version-assets',
    apply: 'build',
    generateBundle() {
      const versionPayload = {
        latestVersion: versionInfo.gameVersion,
        gameVersion: versionInfo.gameVersion,
        minimumSupportedGameVersion: versionInfo.minimumSupportedGameVersion,
        modApiVersion: versionInfo.modApiVersion,
        supportedSchemaVersions: versionInfo.supportedSchemaVersions,
        buildChannel: versionInfo.buildChannel,
        isReleaseBuild: versionInfo.isReleaseBuild,
        gitTag: versionInfo.gitTag,
        updateUrl: 'https://abdelhaqelhafidy41-ops.github.io/Finel-world-of-adventure/',
        platformUrls: {
          web: 'https://abdelhaqelhafidy41-ops.github.io/Finel-world-of-adventure/',
          android:
            'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest',
          windows:
            'https://github.com/abdelhaqelhafidy41-ops/Finel-world-of-adventure/releases/latest',
        },
        releaseNotes: {
          ar: 'قم بتحديث اللعبة للاستمتاع بالمزايا الجديدة وإصلاح الأخطاء وتحسين تجربة اللعب.',
          en: 'Update the game to enjoy the new features, bug fixes, and an improved gameplay experience.',
        },
      };

      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify(versionPayload, null, 2)}\n`,
      });

      this.emitFile({
        type: 'asset',
        fileName: 'build-version.json',
        source: `${JSON.stringify(versionInfo, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const versionInfo = resolveBuildVersion({ rootDir: import.meta.dirname });
  writeGeneratedBuildFiles(versionInfo, import.meta.dirname);

  const publicAppUrl =
    process.env.VITE_PUBLIC_APP_URL ||
    process.env.PUBLIC_APP_URL ||
    env.VITE_PUBLIC_APP_URL ||
    env.PUBLIC_APP_URL ||
    '';

  return {
    base: process.env.VITE_BASE_PATH || './',
    plugins: [react(), tailwindcss(), emitBuildVersionAssetsPlugin(versionInfo)],
    define: {
      'import.meta.env.PUBLIC_APP_URL': JSON.stringify(publicAppUrl),
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(versionInfo.gameVersion),
      'import.meta.env.VITE_GAME_VERSION': JSON.stringify(versionInfo.gameVersion),
      'import.meta.env.VITE_BUILD_CHANNEL': JSON.stringify(versionInfo.buildChannel),
      'import.meta.env.VITE_IS_RELEASE_BUILD': JSON.stringify(String(versionInfo.isReleaseBuild)),
      'import.meta.env.VITE_GIT_TAG': JSON.stringify(versionInfo.gitTag ?? ''),
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/three')) {
              return 'three-vendor';
            }
            if (
              id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/lucide-react') ||
              id.includes('node_modules/motion')
            ) {
              return 'ui-vendor';
            }
          },
        },
      },
    },
    preview: {
      port: 4173,
      strictPort: false,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
