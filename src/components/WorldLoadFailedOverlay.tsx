import React from 'react';
import { AlertTriangle, Home, RotateCcw, ShieldOff } from 'lucide-react';
import { UI_TEXT, type Language } from '../game/i18n/translations';
import type { WorldLoadFailureInfo } from '../game/engine/StartupDiagnostics';

interface WorldLoadFailedOverlayProps {
  failure: WorldLoadFailureInfo;
  lang: Language;
  onRetry: () => void;
  onLoadWithoutMods: () => void;
  onReturnToMenu: () => void;
}

export const WorldLoadFailedOverlay: React.FC<WorldLoadFailedOverlayProps> = ({
  failure,
  lang,
  onRetry,
  onLoadWithoutMods,
  onReturnToMenu,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="world-load-failed-overlay"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#080f0c]/94 text-[#edf3eb] pointer-events-auto"
    >
      <div className="w-[min(94vw,520px)] rounded-xl bg-[#101c16] border border-[#b45147]/70 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg bg-[#2a1615] border border-[#b45147]/60 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6 text-[#ff877c]" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display font-bold text-lg sm:text-xl tracking-wide text-[#ff9f96]">
              {t.worldLoadFailedTitle}
            </h2>
          </div>
        </div>

        <div className="space-y-3 rounded-lg bg-[#0a130f] border border-white/10 p-4 text-xs sm:text-sm">
          <div data-testid="world-load-failed-step">
            <div className="text-[11px] font-medium text-[#95a99b]">
              {t.worldLoadFailedStepLabel}
            </div>
            <div className="mt-0.5 font-mono text-[#eef5ec] break-words">
              {failure.lastStep}
            </div>
          </div>

          {failure.failedOperation && (
            <div className="pt-2 border-t border-white/10" data-testid="world-load-failed-operation">
              <div className="text-[11px] font-medium text-[#95a99b]">
                {t.worldLoadFailedOpLabel}
              </div>
              <div className="mt-0.5 font-mono text-[#f2be57] break-words">
                {failure.failedOperation}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-white/10" data-testid="world-load-failed-error">
            <div className="text-[11px] font-medium text-[#95a99b]">
              {t.worldLoadFailedErrorLabel}
            </div>
            <div className="mt-0.5 font-mono text-[#ff877c] break-words">
              {failure.error}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-testid="world-load-failed-retry"
            onClick={onRetry}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] font-display font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.worldLoadFailedRetryBtn}</span>
          </button>

          {failure.canSafeModeRetry && (
            <button
              type="button"
              data-testid="world-load-failed-no-mods"
              onClick={onLoadWithoutMods}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#193025] hover:bg-[#234233] border border-[#3c6950] text-[#edf5ec] font-display font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldOff className="w-4 h-4 text-[#e5a93c]" />
              <span>{t.worldLoadFailedNoModsBtn}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="world-load-failed-menu"
            onClick={onReturnToMenu}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#16241d] hover:bg-[#203329] border border-white/15 text-[#dbe4d7] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>{t.worldLoadFailedMenuBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
