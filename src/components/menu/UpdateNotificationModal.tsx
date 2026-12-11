import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, ExternalLink, X } from 'lucide-react';
import { UI_TEXT, type Language } from '../../game/i18n/translations';
import {
  parseSafeReleaseNotesBlocks,
  type AppUpdateInfo,
  type ReleaseNoteBlock,
  type ReleaseNoteInlineSegment,
} from '../../game/settings/AppUpdateService';
import { openSafeExternalUrl } from '../../utils/platformExit';

interface UpdateNotificationModalProps {
  lang: Language;
  updateInfo: AppUpdateInfo;
  onClose: (dontShowAgain: boolean) => void;
  onUpdate?: (dontShowAgain: boolean) => void;
  onOpenUrl?: (url: string) => Promise<boolean> | boolean;
}

interface ReleaseNotesScrollState {
  isScrollable: boolean;
  canScrollUp: boolean;
  canScrollDown: boolean;
}

function renderInlineSegments(
  segments: ReleaseNoteInlineSegment[],
  keyPrefix: string,
): React.ReactNode {
  return segments.map((seg, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (seg.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-[#f3f8f1]">
            {seg.text}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic text-[#dde9dc]">
            {seg.text}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded bg-[#0d1712] border border-[#263c30] px-1 py-0.5 font-mono text-[11px] text-[#e8c67a]"
          >
            {seg.text}
          </code>
        );
      default:
        return <React.Fragment key={key}>{seg.text}</React.Fragment>;
    }
  });
}

function renderReleaseNoteBlock(
  block: ReleaseNoteBlock,
  index: number,
): React.ReactNode {
  const key = `rn-block-${index}`;
  switch (block.type) {
    case 'heading': {
      const headingClass =
        block.level === 1
          ? 'text-xs sm:text-[13px] font-bold text-[#f5c76b] pt-0.5'
          : block.level === 2
            ? 'text-xs sm:text-[13px] font-semibold text-[#ebd294] pt-0.5'
            : 'text-[11px] sm:text-xs font-semibold text-[#cde0ce] pt-0.5';
      return (
        <h3 key={key} dir="auto" className={headingClass}>
          {renderInlineSegments(block.segments, key)}
        </h3>
      );
    }
    case 'bullet_list':
      return (
        <ul
          key={key}
          dir="auto"
          className="list-disc ps-5 space-y-1 text-xs sm:text-[13px] text-[#d5e2d5] leading-relaxed"
        >
          {block.items.map((itemSegments, itemIdx) => (
            <li key={`${key}-li-${itemIdx}`} dir="auto" className="break-words">
              {renderInlineSegments(itemSegments, `${key}-li-${itemIdx}`)}
            </li>
          ))}
        </ul>
      );
    case 'ordered_list':
      return (
        <ol
          key={key}
          dir="auto"
          className="list-decimal ps-5 space-y-1 text-xs sm:text-[13px] text-[#d5e2d5] leading-relaxed"
        >
          {block.items.map((itemSegments, itemIdx) => (
            <li key={`${key}-ol-${itemIdx}`} dir="auto" className="break-words">
              {renderInlineSegments(itemSegments, `${key}-ol-${itemIdx}`)}
            </li>
          ))}
        </ol>
      );
    case 'paragraph':
      return (
        <p
          key={key}
          dir="auto"
          className="text-xs sm:text-[13px] text-[#d5e2d5] leading-relaxed break-words"
        >
          {block.lines.map((lineSegments, lineIdx) => (
            <React.Fragment key={`${key}-line-${lineIdx}`}>
              {lineIdx > 0 && <br />}
              {renderInlineSegments(lineSegments, `${key}-line-${lineIdx}`)}
            </React.Fragment>
          ))}
        </p>
      );
  }
}

export const UpdateNotificationModal: React.FC<UpdateNotificationModalProps> = ({
  lang,
  updateInfo,
  onClose,
  onUpdate,
  onOpenUrl = openSafeExternalUrl,
}) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [scrollState, setScrollState] = useState<ReleaseNotesScrollState>({
    isScrollable: false,
    canScrollUp: false,
    canScrollDown: false,
  });
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';
  const releaseTitle = updateInfo.releaseTitle?.trim() || '';
  const rawReleaseNotes =
    updateInfo.releaseNotesBody !== undefined
      ? updateInfo.releaseNotesBody ?? ''
      : updateInfo.releaseNotesSummary ?? '';

  const releaseBlocks = useMemo(
    () => parseSafeReleaseNotesBlocks(rawReleaseNotes),
    [rawReleaseNotes],
  );

  const measureScrollState = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) {
      setScrollState((prev) =>
        !prev.isScrollable && !prev.canScrollUp && !prev.canScrollDown
          ? prev
          : { isScrollable: false, canScrollUp: false, canScrollDown: false },
      );
      return;
    }

    const overflowPx = el.scrollHeight - el.clientHeight;
    const isScrollable = overflowPx > 2;
    const canScrollUp = isScrollable && el.scrollTop > 4;
    const canScrollDown =
      isScrollable && el.scrollTop + el.clientHeight < el.scrollHeight - 4;

    setScrollState((prev) =>
      prev.isScrollable === isScrollable &&
      prev.canScrollUp === canScrollUp &&
      prev.canScrollDown === canScrollDown
        ? prev
        : { isScrollable, canScrollUp, canScrollDown },
    );
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = 0;
    }
    measureScrollState();

    const rafId =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame(measureScrollState)
        : null;

    if (typeof window === 'undefined') {
      return undefined;
    }

    window.addEventListener('resize', measureScrollState, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measureScrollState);
      resizeObserver.observe(el);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('resize', measureScrollState);
      resizeObserver?.disconnect();
    };
  }, [lang, measureScrollState, rawReleaseNotes, releaseBlocks.length]);

  const handleClose = () => {
    onClose(dontShowAgain);
  };

  const handleUpdateClick = async () => {
    await onOpenUrl(updateInfo.updateUrl);
    if (onUpdate) {
      onUpdate(dontShowAgain);
    } else {
      onClose(dontShowAgain);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070f0b]/72 backdrop-blur-sm modal-safe-padding pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-title"
      data-testid="update-notification-modal"
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="woa-surface w-full max-w-md update-dialog-panel flex flex-col overflow-hidden rounded-2xl bg-[#101c16] border border-[#2d4638] p-3.5 sm:p-5 text-[#f1f5ee] shadow-2xl"
      >
        {/* Fixed Header */}
        <div className="shrink-0 flex items-start justify-between gap-2.5 sm:gap-3">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#e5a93c]/15 border border-[#e5a93c]/40 flex items-center justify-center shrink-0 text-[#e5a93c]">
              <ArrowDownToLine className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 text-start">
              <h2
                id="app-update-title"
                className="font-display text-base sm:text-lg font-bold text-[#f7faf5] leading-snug"
              >
                {t.updateAvailableTitle}
              </h2>
              <p className="mt-0.5 text-xs sm:text-[13px] text-[#c4d5c4] leading-snug sm:leading-relaxed">
                {t.updateAvailableBody}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label={t.updateCloseBtn}
            data-testid="update-modal-close-x"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#192b22] hover:bg-[#233a2e] border border-[#2f493b] flex items-center justify-center shrink-0 text-[#c9d9ca] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Fixed Version Cards */}
        <div className="shrink-0 mt-2.5 sm:mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#15241c] border border-[#273d30] px-3 py-1.5 sm:py-2 text-start">
            <div className="text-[10px] sm:text-[11px] text-[#9cb0a0]">
              {t.updateCurrentVersionLabel}
            </div>
            <div
              dir="ltr"
              data-testid="update-current-version"
              className="mt-0.5 font-mono-num text-xs sm:text-sm font-semibold text-[#dce6dc] text-start"
            >
              v{updateInfo.installedVersion}
            </div>
          </div>
          <div className="rounded-xl bg-[#1f2c1c] border border-[#e5a93c]/45 px-3 py-1.5 sm:py-2 text-start">
            <div className="text-[10px] sm:text-[11px] text-[#e8c67a]">
              {t.updateNewVersionLabel}
            </div>
            <div
              dir="ltr"
              data-testid="update-new-version"
              className="mt-0.5 font-mono-num text-xs sm:text-sm font-bold text-[#f5c76b] text-start"
            >
              v{updateInfo.latestVersion}
            </div>
          </div>
        </div>

        {/* Dedicated Scrollable What's New & Release Notes Container */}
        {releaseBlocks.length > 0 ? (
          <div
            data-testid="update-release-notes"
            className="mt-2.5 sm:mt-3 flex flex-col min-h-0 flex-[0_1_auto] overflow-hidden rounded-xl bg-[#14221a] border border-[#253b2e] text-start"
          >
            <div
              ref={scrollContainerRef}
              onScroll={measureScrollState}
              data-testid="update-release-notes-scroll"
              dir={isRtl ? 'rtl' : 'ltr'}
              tabIndex={0}
              role="region"
              aria-label={t.updateReleaseNotesLabel}
              className={`hud-panel-scroll update-notes-scroll flex-[0_1_auto] min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-2.5 select-text ${
                scrollState.canScrollUp
                  ? 'shadow-[inset_0_10px_12px_-10px_rgba(229,169,60,0.45)]'
                  : ''
              }`}
            >
              <div className="border-b border-[#22372b] pb-2">
                <div className="text-xs sm:text-[13px] font-bold tracking-wide text-[#e8c67a]">
                  {t.updateReleaseNotesLabel}
                </div>
                {releaseTitle && (
                  <p
                    dir="auto"
                    data-testid="update-release-title"
                    className="mt-0.5 text-xs sm:text-[13px] font-semibold text-[#f5c76b] leading-snug break-words"
                  >
                    {releaseTitle}
                  </p>
                )}
              </div>
              {releaseBlocks.map((block, index) => renderReleaseNoteBlock(block, index))}
            </div>
            {scrollState.isScrollable && scrollState.canScrollDown && (
              <div
                aria-hidden="true"
                data-testid="update-release-notes-scroll-hint"
                className="shrink-0 flex items-center justify-center gap-1.5 border-t border-[#22372b] bg-[#122018] px-3 py-1 text-[11px] font-medium text-[#e8c67a] pointer-events-none select-none"
              >
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                <span>{t.updateScrollForMoreHint}</span>
              </div>
            )}
          </div>
        ) : (
          <div
            data-testid="update-release-notes"
            className="shrink-0 mt-2.5 sm:mt-3 rounded-xl bg-[#14221a] border border-[#253b2e] px-3.5 py-2.5 text-start"
          >
            <div className="text-xs sm:text-[13px] font-bold tracking-wide text-[#e8c67a]">
              {t.updateReleaseNotesLabel}
            </div>
            {releaseTitle && (
              <p
                dir="auto"
                data-testid="update-release-title"
                className="mt-0.5 text-xs sm:text-[13px] font-semibold text-[#f5c76b] leading-snug break-words"
              >
                {releaseTitle}
              </p>
            )}
            <p
              data-testid="update-release-notes-empty"
              className="mt-1 text-xs text-[#9eb5a3] leading-relaxed"
            >
              {t.updateNoReleaseNotesText}
            </p>
          </div>
        )}

        {/* Fixed Footer Controls */}
        <div className="shrink-0">
          <label
            htmlFor="update-dont-show-again-checkbox"
            className="mt-2.5 flex items-center gap-2.5 min-h-[40px] px-1 py-1 rounded-lg hover:bg-[#16261d]/70 cursor-pointer select-none"
          >
            <input
              id="update-dont-show-again-checkbox"
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              data-testid="update-dont-show-again-checkbox"
              className="w-4 h-4 rounded border-[#3d5e4b] bg-[#15241c] text-[#e5a93c] accent-[#e5a93c] cursor-pointer shrink-0"
            />
            <span className="text-xs sm:text-[13px] text-[#b9cbbd]">
              {t.updateDontShowAgainBtn}
            </span>
          </label>

          <div className="mt-2 flex flex-row flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleUpdateClick()}
              data-testid="update-now-btn"
              className="flex-1 min-w-[130px] min-h-[44px] px-4 py-2.5 rounded-xl bg-[#e5a93c] hover:bg-[#eeb750] active:scale-[0.98] text-[#111914] font-display font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-md transition-colors cursor-pointer"
            >
              <span>{t.updateNowBtn}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              data-testid="update-close-btn"
              className="shrink-0 min-w-[96px] sm:min-w-[112px] min-h-[44px] px-4 py-2.5 rounded-xl bg-[#192b22] hover:bg-[#233a2e] border border-[#2f493b] text-xs sm:text-sm font-medium text-[#e4ece1] transition-colors cursor-pointer"
            >
              {t.updateCloseBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
