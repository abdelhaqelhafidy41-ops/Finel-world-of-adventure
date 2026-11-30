import React from 'react';
import { X } from 'lucide-react';
import type { DebugPerformanceSnapshot } from '../game/engine/GraphicsQualityManager';
import { UI_TEXT, type Language } from '../game/i18n/translations';
import { getCurrentGameVersion, isReleaseBuildVersion } from '../game/mods';

interface DebugPerformanceOverlayProps {
  snapshot: DebugPerformanceSnapshot;
  lang: Language;
  onClose: () => void;
}

export const DebugPerformanceOverlay: React.FC<DebugPerformanceOverlayProps> = ({
  snapshot,
  lang,
  onClose,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';

  const fpsColor =
    snapshot.fps >= 48
      ? 'text-[#7fe094]'
      : snapshot.fps >= 26
        ? 'text-[#e5a93c]'
        : 'text-[#f07167]';

  const formatNumber = (n: number): string =>
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(2)}M`
      : n >= 10_000
        ? `${(n / 1000).toFixed(1)}k`
        : String(n);

  const presetSuffix =
    snapshot.preset === 'auto'
      ? `auto → ${snapshot.effectiveTier}${
          snapshot.dynamicLevelOffset !== 0 ? ` (${snapshot.dynamicLevelOffset})` : ''
        }`
      : snapshot.effectiveTier;

  return (
    <aside
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="debug-performance-overlay"
      className="fixed z-50 w-[238px] sm:w-[264px] rounded-xl bg-[#0b1510]/88 border border-[#2f493b] text-[#e6efe4] shadow-2xl p-2.5 sm:p-3 pointer-events-none select-none"
      style={{
        top: 'max(0.75rem, env(safe-area-inset-top))',
        left: 'max(0.75rem, env(safe-area-inset-left))',
      }}
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[#24382d]">
        <div className="min-w-0">
          <div className="text-[11px] font-bold tracking-wide text-[#e5a93c] uppercase truncate">
            {t.debugPerfTitle}
          </div>
          <div className="text-[10px] text-[#9cb0a0] truncate">
            {t.debugPerfCloseHint}
          </div>
        </div>
        <button
          type="button"
          data-testid="close-debug-overlay-btn"
          onClick={onClose}
          className="pointer-events-auto p-1 rounded bg-[#182920] hover:bg-[#22392d] border border-[#2f493b] text-[#cddacb] cursor-pointer"
          aria-label={t.closeBtn}
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-2.5 gap-y-1 text-[11px] font-mono-num" dir="ltr">
        <div className="flex items-center justify-between col-span-2 bg-[#122019] rounded px-2 py-1">
          <span className="text-[#a8bca9]">{t.debugFps}</span>
          <span className={`font-bold ${fpsColor}`} data-testid="debug-fps-value">
            {Math.round(snapshot.fps)} / {snapshot.effectiveFpsLimit} (min {Math.round(snapshot.minFps)})
          </span>
        </div>

        <MetricRow
          label={t.debugFrameTime}
          value={`${snapshot.frameTimeMs.toFixed(1)} ms`}
        />
        <MetricRow
          label={t.debugRenderScale}
          value={`${Math.round(snapshot.renderScale * 100)}% (${snapshot.pixelRatio.toFixed(2)}x)`}
        />

        <MetricRow
          label={t.debugDrawCalls}
          value={String(snapshot.drawCalls)}
          testId="debug-draw-calls"
        />
        <MetricRow
          label={t.debugTriangles}
          value={formatNumber(snapshot.triangles)}
          testId="debug-triangles"
        />

        <MetricRow label={t.debugGeometries} value={String(snapshot.geometries)} />
        <MetricRow label={t.debugTextures} value={String(snapshot.textures)} />

        <MetricRow
          label={t.debugHeap}
          value={snapshot.jsHeapMb !== null ? `${snapshot.jsHeapMb} MB` : 'N/A'}
        />
        <MetricRow label={t.debugObjects} value={String(snapshot.activeObjects)} />

        <MetricRow label={t.debugNpcs} value={String(snapshot.activeNpcs)} />
        <MetricRow label={t.debugAnimals} value={String(snapshot.activeAnimals)} />

        <MetricRow label="Particles" value={formatNumber(snapshot.activeParticles)} />
        <MetricRow label="Net/s" value={`${snapshot.networkUpdatesPerSec}/s`} />

        <MetricRow
          label={t.debugChunks}
          value={`${snapshot.activeChunks}/${snapshot.loadedChunks}`}
        />
        <MetricRow
          label={t.debugMode}
          value={snapshot.graphicsMode}
        />

        <div className="col-span-2 flex items-center justify-between pt-1 mt-0.5 border-t border-[#24382d] text-[10px]">
          <span className="text-[#9cb0a0]">{t.debugQuality}</span>
          <span className="text-[#f5d282] font-semibold truncate max-w-[165px]">
            {presetSuffix}
          </span>
        </div>

        <div className="col-span-2 flex items-center justify-between text-[10px] text-[#9cb0a0]">
          <span>{snapshot.deviceClass}</span>
          <span className="truncate max-w-[175px]" title={snapshot.gpuName}>
            {snapshot.gpuName}
          </span>
        </div>

        <div
          data-testid="debug-game-version"
          className="col-span-2 flex items-center justify-between text-[10px] text-[#9cb0a0]"
        >
          <span>{t.gameVersionLabel}</span>
          <span className="text-[#d3e2d3] font-semibold">
            v{getCurrentGameVersion()}
            {!isReleaseBuildVersion() ? ` (${t.buildDevBadge})` : ''}
          </span>
        </div>

        {snapshot.runtimeDebug && (
          <div
            data-testid="debug-runtime-mod-section"
            className="col-span-2 mt-1 pt-1.5 border-t border-[#24382d] flex flex-col gap-1 text-[10px]"
          >
            <div className="flex items-center justify-between text-[#e5a93c] font-bold uppercase tracking-wide">
              <span>Runtime &amp; Mods</span>
              <span className="text-[#9cb0a0] font-normal">
                {snapshot.runtimeDebug.worldLifecycleState}/{snapshot.runtimeDebug.phase}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#9cb0a0]">
              <span>Renderer</span>
              <span className={snapshot.runtimeDebug.rendererReady ? 'text-[#7fe094]' : 'text-[#f07167]'}>
                {snapshot.runtimeDebug.rendererReady ? 'ready' : 'not-ready'} ({snapshot.runtimeDebug.canvasWidth}x{snapshot.runtimeDebug.canvasHeight})
              </span>
            </div>
            <div className="flex items-center justify-between text-[#9cb0a0]">
              <span>Camera</span>
              <span className={snapshot.runtimeDebug.cameraValid ? 'text-[#d3e2d3]' : 'text-[#f07167]'}>
                {snapshot.runtimeDebug.cameraPosition
                  ? `${snapshot.runtimeDebug.cameraPosition.x.toFixed(1)}, ${snapshot.runtimeDebug.cameraPosition.y.toFixed(1)}, ${snapshot.runtimeDebug.cameraPosition.z.toFixed(1)}`
                  : 'null'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#9cb0a0]">
              <span>Player</span>
              <span className={snapshot.runtimeDebug.playerValid ? 'text-[#d3e2d3]' : 'text-[#f07167]'}>
                {snapshot.runtimeDebug.playerPosition
                  ? `${snapshot.runtimeDebug.playerPosition.x.toFixed(1)}, ${snapshot.runtimeDebug.playerPosition.y.toFixed(1)}, ${snapshot.runtimeDebug.playerPosition.z.toFixed(1)}`
                  : 'null'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[#9cb0a0]">
              <span>Active Mods</span>
              <span className="text-[#d3e2d3]">
                {snapshot.runtimeDebug.mods.length} (err: {snapshot.runtimeDebug.runtimeErrors.length})
              </span>
            </div>
            {snapshot.runtimeDebug.mods.length > 0 && (
              <div className="max-h-[72px] overflow-y-auto space-y-0.5 bg-[#0e1b14] rounded p-1 border border-[#1f3227]">
                {snapshot.runtimeDebug.mods.map((m) => (
                  <div key={m.modId} className="flex items-center justify-between gap-1 text-[9px]">
                    <span className="truncate text-[#d3e2d3]" title={m.modId}>
                      {m.name || m.modId}
                    </span>
                    <span
                      className={
                        m.lifecycleState === 'failed'
                          ? 'text-[#f07167] shrink-0'
                          : m.lifecycleState === 'partiallyReady'
                            ? 'text-[#e5a93c] shrink-0'
                            : 'text-[#7fe094] shrink-0'
                      }
                    >
                      {m.lifecycleState}
                      {m.runtimeErrorCount > 0 ? ` (${m.runtimeErrorCount})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {snapshot.runtimeDebug.spawns.length > 0 && (
              <div className="max-h-[72px] overflow-y-auto space-y-0.5 bg-[#0e1b14] rounded p-1 border border-[#1f3227]">
                {snapshot.runtimeDebug.spawns.slice(0, 8).map((s) => (
                  <div
                    key={`${s.modId}:${s.spawnId}`}
                    className="flex items-center justify-between gap-1 text-[9px]"
                  >
                    <span className="truncate text-[#b8cbb9]" title={`${s.modId}:${s.spawnId} (${s.coords.x}, ${s.coords.y ?? 'ground'}, ${s.coords.z})`}>
                      {s.spawnId} [{s.coords.x}, {s.coords.y ?? 'G'}, {s.coords.z}]
                    </span>
                    <span
                      className={
                        s.status === 'failed'
                          ? 'text-[#f07167] shrink-0'
                          : s.status === 'pending_condition' || s.status === 'pending_chunk'
                            ? 'text-[#e5a93c] shrink-0'
                            : 'text-[#7fe094] shrink-0'
                      }
                    >
                      {s.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {snapshot.runtimeDebug.runtimeErrors.length > 0 && (
              <div className="max-h-[60px] overflow-y-auto space-y-0.5 bg-[#201212] rounded p-1 border border-[#522828] text-[9px] text-[#f4a29e]">
                {snapshot.runtimeDebug.runtimeErrors.slice(0, 4).map((e, idx) => (
                  <div key={`${e.modId}:${e.errorCode}:${idx}`} className="truncate" title={e.message}>
                    [{e.modId}] {e.errorCode}: {e.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

const MetricRow: React.FC<{
  label: string;
  value: string;
  testId?: string;
}> = ({ label, value, testId }) => (
  <div className="flex items-center justify-between gap-1 min-w-0">
    <span className="text-[#9cb0a0] truncate">{label}</span>
    <span className="text-[#eef5ec] font-medium shrink-0" data-testid={testId}>
      {value}
    </span>
  </div>
);
