import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Tag, Trash2, X } from 'lucide-react';
import { sanitizeAndValidateAnimalName } from '../../shared/animalNaming';
import type { AnimalNameModalSnapshot } from '../game/types';
import { UI_TEXT, type Language } from '../game/i18n/translations';
import { ModAwareItemIcon } from './ModAwareItemIcon';

interface AnimalNameModalProps {
  snapshot: AnimalNameModalSnapshot;
  lang: Language;
  onConfirm: (animalId: string, rawName: string) => {
    ok: boolean;
    errorReason?: string;
  };
  onRemoveName: (animalId: string) => void;
  onCancel: () => void;
}

export const AnimalNameModal: React.FC<AnimalNameModalProps> = ({
  snapshot,
  lang,
  onConfirm,
  onRemoveName,
  onCancel,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';
  const [value, setValue] = useState<string>(snapshot.currentName);
  const [touchedError, setTouchedError] = useState<boolean>(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setValue(snapshot.currentName);
    setTouchedError(false);
    setServerError(null);
    const id = window.setTimeout(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    }, 10);
    return () => window.clearTimeout(id);
  }, [snapshot.animalId, snapshot.currentName]);

  const liveValidation = useMemo(
    () => sanitizeAndValidateAnimalName(value, snapshot.maxLength),
    [value, snapshot.maxLength],
  );

  const visibleError =
    serverError ??
    (touchedError && !liveValidation.ok ? t.animalNameInvalidNotice : null);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setTouchedError(true);
    if (!liveValidation.ok) {
      setServerError(t.animalNameInvalidNotice);
      return;
    }
    const res = onConfirm(snapshot.animalId, value);
    if (!res.ok) {
      if (res.errorReason === 'wild') {
        setServerError(t.animalNameWildBlockedNotice);
      } else if (res.errorReason === 'not_owner') {
        setServerError(t.animalNameNotOwnerNotice);
      } else if (res.errorReason === 'missing_tag') {
        setServerError(t.animalNamingMissingTagNotice);
      } else {
        setServerError(t.animalNameInvalidNotice);
      }
    }
  };

  const hasExistingName =
    snapshot.isRename || snapshot.currentName.trim().length > 0;
  const charCount = Array.from(value.trim()).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09110d]/78 p-3 sm:p-4 mobile-hud-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="animal-naming-modal-title"
      data-testid="animal-naming-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <form
        onSubmit={handleSubmit}
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full max-w-md rounded-2xl bg-[#101c16] border border-[#2a3f33] p-4 sm:p-5 text-[#f1f5ee] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#182c21] border border-[#e5a93c]/40 flex items-center justify-center shrink-0">
              <ModAwareItemIcon icon="nametag" className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="animal-naming-modal-title"
                className="font-display text-base sm:text-lg font-bold leading-tight truncate"
              >
                {hasExistingName
                  ? t.animalNameModalRenameTitle
                  : t.animalNameModalTitle}
              </h2>
              <p className="text-xs text-[#9cb0a0] truncate flex items-center gap-1.5 mt-0.5">
                <Tag className="w-3 h-3 text-[#e5a93c] shrink-0" />
                <span>
                  {isRtl ? snapshot.speciesLabelAr : snapshot.speciesLabel}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            data-testid="animal-naming-close-btn"
            aria-label={t.animalNameCancelBtn}
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#192a21] hover:bg-[#22392d] border border-[#2f493b] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Name Input */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-[11px] text-[#9cb0a0] mb-1.5">
            <span>{t.animalNameTagTitle}</span>
            <span
              dir="ltr"
              className={`font-mono-num ${
                charCount > snapshot.maxLength
                  ? 'text-[#f87171]'
                  : 'text-[#9cb0a0]'
              }`}
            >
              {charCount}/{snapshot.maxLength}
            </span>
          </div>

          <input
            ref={inputRef}
            type="text"
            dir="auto"
            maxLength={snapshot.maxLength + 6}
            value={value}
            data-testid="animal-naming-input"
            placeholder={t.animalNameInputPlaceholder}
            onChange={(e) => {
              setValue(e.target.value);
              setServerError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onCancel();
                return;
              }
              e.stopPropagation();
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b1410] border border-[#2c4637] focus:border-[#e5a93c] focus:outline-none text-sm sm:text-base text-[#f5f8f2] placeholder-[#6e8575]"
          />

          {visibleError && (
            <p
              data-testid="animal-naming-error"
              className="mt-1.5 text-xs font-medium text-[#f87171]"
            >
              {visibleError}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {hasExistingName ? (
            <button
              type="button"
              data-testid="animal-naming-remove-btn"
              onClick={() => onRemoveName(snapshot.animalId)}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#2c1a18] hover:bg-[#3b221f] border border-[#e05a47]/45 text-xs font-semibold text-[#fca5a5] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.animalNameRemoveBtn}</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 ms-auto">
            <button
              type="button"
              data-testid="animal-naming-cancel-btn"
              onClick={onCancel}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#182920] hover:bg-[#22392d] border border-white/14 text-xs sm:text-sm font-semibold text-[#dce8dc] cursor-pointer"
            >
              {t.animalNameCancelBtn}
            </button>

            <button
              type="submit"
              data-testid="animal-naming-confirm-btn"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#e5a93c] hover:bg-[#eeb750] border border-[#ffe394]/60 text-xs sm:text-sm font-bold text-[#111914] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{t.animalNameConfirmBtn}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
