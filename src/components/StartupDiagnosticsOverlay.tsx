import React from 'react';
import { X } from 'lucide-react';
import { UI_TEXT, type Language } from '../game/i18n/translations';
import type {
  GameLoopStatus,
  StartupDiagnosticsSnapshot,
  SubsystemStatus,
} from '../game/engine/StartupDiagnostics';

interface StartupDiagnosticsOverlayProps {
  diagnostics: StartupDiagnosticsSnapshot;
  lang: Language;
  allowDismiss?: boolean;
  onDismiss?: () => void;
}

function getSubsystemColor(status: SubsystemStatus): string {
  if (status === 'READY') return 'text-[#76e08c]';
  if (status === 'FAILED') return 'text-[#ff7b72]';
  if (status === 'PARTIAL') return 'text-[#f2be57]';
  if (status === 'PENDING') return 'text-[#8ec5e8]';
  return 'text-[#f2be57]';
}

function getSubsystemLabel(
  status: SubsystemStatus,
  t: (typeof UI_TEXT)[Language],
): string {
  if (status === 'READY') return t.startupDiagStatusReady;
  if (status === 'FAILED') return t.startupDiagStatusFailed;
  if (status === 'PARTIAL') return t.startupDiagStatusPartial;
  if (status === 'PENDING') return t.startupDiagStatusPending;
  return t.startupDiagStatusInit;
}

function getLoopColor(status: GameLoopStatus): string {
  return status === 'RUNNING' ? 'text-[#76e08c]' : 'text-[#ff7b72]';
}

export const StartupDiagnosticsOverlay: React.FC<StartupDiagnosticsOverlayProps> = ({
  diagnostics,
  lang,
  allowDismiss = false,
  onDismiss,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';

  const coreStatus: SubsystemStatus = diagnostics.worldLoadFailed?.failed
    ? 'FAILED'
    : diagnostics.coreWorldReady
      ? 'READY'
      : 'INITIALIZING';

  const rows: Array<{ label: string; status: SubsystemStatus; testId: string }> = [
    { label: t.startupDiagRenderer, status: diagnostics.renderer, testId: 'diag-renderer' },
    { label: t.startupDiagScene, status: diagnostics.scene, testId: 'diag-scene' },
    { label: t.startupDiagCamera, status: diagnostics.camera, testId: 'diag-camera' },
    { label: t.startupDiagWorld, status: diagnostics.world, testId: 'diag-world' },
    { label: t.startupDiagPlayer, status: diagnostics.player, testId: 'diag-player' },
    { label: t.startupDiagChunks, status: diagnostics.chunks, testId: 'diag-chunks' },
    { label: t.startupDiagCoreWorld, status: coreStatus, testId: 'diag-core-world' },
    { label: t.startupDiagOptionalNpcs, status: diagnostics.optionalNpcs, testId: 'diag-optional-npcs' },
    { label: t.startupDiagMods, status: diagnostics.mods, testId: 'diag-mods' },
  ];

  return (
    <aside
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="startup-diagnostics-overlay"
      className="fixed top-3 left-3 z-[85] w-[min(92vw,360px)] rounded-lg bg-[#09120e]/95 border border-[#2a4736] p-3 text-[#e8f0e6] shadow-xl pointer-events-auto font-mono text-[11px] leading-snug"
    >
      <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
        <span className="font-display font-bold text-xs tracking-wide text-[#f2f6ef]">
          {t.startupDiagTitle}
        </span>
        {allowDismiss && onDismiss && (
          <button
            type="button"
            data-testid="startup-diagnostics-dismiss"
            onClick={onDismiss}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#16281f] hover:bg-[#20382b] border border-white/15 text-[10px] text-[#dce5d8] cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>{t.startupDiagHideBtn}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1">
        {rows.map((row) => (
          <div
            key={row.testId}
            data-testid={row.testId}
            className="flex items-center justify-between gap-1.5"
          >
            <span className="text-[#9cb1a2]">{row.label}:</span>
            <span className={`font-semibold ${getSubsystemColor(row.status)}`}>
              {getSubsystemLabel(row.status, t)}
            </span>
          </div>
        ))}

        <div
          data-testid="diag-game-loop"
          className="flex items-center justify-between gap-1.5"
        >
          <span className="text-[#9cb1a2]">{t.startupDiagGameLoop}:</span>
          <span className={`font-semibold ${getLoopColor(diagnostics.gameLoop)}`}>
            {diagnostics.gameLoop === 'RUNNING'
              ? t.startupDiagLoopRunning
              : t.startupDiagLoopStopped}
          </span>
        </div>

        <div
          data-testid="diag-frame-count"
          className="col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-white/10 tabular-nums"
        >
          <span className="text-[#9cb1a2]">{t.startupDiagFrame}:</span>
          <span dir="ltr" className="font-semibold text-[#f2be57]">
            {diagnostics.frameCount} (draws: {diagnostics.actualRenderCalls})
          </span>
        </div>

        <div
          data-testid="diag-render-details"
          className="col-span-2 grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-white/10 text-[10px] tabular-nums"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[#9cb1a2]">Canvas:</span>
            <span
              dir="ltr"
              className={
                diagnostics.canvasWidth > 0 && diagnostics.canvasHeight > 0
                  ? 'text-[#76e08c] font-semibold'
                  : 'text-[#ff7b72] font-semibold'
              }
            >
              {diagnostics.canvasWidth}x{diagnostics.canvasHeight}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[#9cb1a2]">WebGL:</span>
            <span
              className={
                diagnostics.webglContextValid
                  ? 'text-[#76e08c] font-semibold'
                  : 'text-[#ff7b72] font-semibold'
              }
            >
              {diagnostics.webglContextValid ? 'VALID' : 'INVALID'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[#9cb1a2]">Terrain:</span>
            <span
              dir="ltr"
              className={
                diagnostics.visibleTerrainCount > 0
                  ? 'text-[#76e08c] font-semibold'
                  : 'text-[#f2be57] font-semibold'
              }
            >
              {diagnostics.visibleTerrainCount} ({diagnostics.loadedChunksCount} chunks)
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[#9cb1a2]">PostFX:</span>
            <span dir="ltr" className="text-[#8ec5e8] font-semibold truncate max-w-[90px]">
              {diagnostics.postProcessingMode}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-white/10 space-y-1.5 text-[11px]">
        <div data-testid="diag-last-step">
          <div className="text-[#8ea394] text-[10px]">{t.startupDiagLastStep}:</div>
          <div className="text-[#eef5ec] break-words">{diagnostics.lastStep}</div>
        </div>
        <div data-testid="diag-last-error">
          <div className="text-[#8ea394] text-[10px]">{t.startupDiagLastError}:</div>
          <div
            className={`break-words ${
              diagnostics.lastError ? 'text-[#ff7b72] font-semibold' : 'text-[#9db1a1]'
            }`}
          >
            {diagnostics.lastError || t.startupDiagNone}
          </div>
        </div>
      </div>
    </aside>
  );
};
