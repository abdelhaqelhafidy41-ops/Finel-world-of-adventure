import React, { useEffect, useState } from 'react';
import {
  CloudRain,
  Compass,
  Flame,
  Hammer,
  Settings,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { UI_TEXT, type Language } from '../../game/i18n/translations';
import type {
  DifficultyLevel,
  SaveGameMeta,
  SaveSlotId,
  WorldType,
} from '../../game/save/saveTypes';
import {
  type LoadWorldSettingsResult,
  type PerWorldSettings,
  type SaveWorldSettingsResult,
} from '../../game/save/worldSettings';
import {
  STAMINA_BY_MODE,
  isInfiniteStaminaMode,
} from '../../game/player/staminaConfig';
import {
  MAX_DAY_DURATION_SECONDS,
  MIN_DAY_DURATION_SECONDS,
} from '../../game/world/TimeManager';
import {
  WEATHER_LABELS,
  WEATHER_STATES,
} from '../../game/world/WeatherManager';

interface WorldSettingsModalProps {
  world: SaveGameMeta;
  lang: Language;
  onLoadSettings: (slotId: SaveSlotId) => Promise<LoadWorldSettingsResult>;
  onSaveSettings: (
    slotId: SaveSlotId,
    settings: PerWorldSettings,
  ) => Promise<SaveWorldSettingsResult>;
  onClose: () => void;
}

export const WorldSettingsModal: React.FC<WorldSettingsModalProps> = ({
  world,
  lang,
  onLoadSettings,
  onSaveSettings,
  onClose,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<PerWorldSettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setDraft(null);
    void onLoadSettings(world.slotId).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok) {
        setDraft(res.settings);
      } else {
        setErrorMsg(res.error || t.loadFailedNotice);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onLoadSettings, t.loadFailedNotice, world.slotId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!saving) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, saving]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setErrorMsg(null);
    const res = await onSaveSettings(world.slotId, draft);
    setSaving(false);
    if (res.ok) {
      onClose();
    } else {
      setErrorMsg(res.error || t.worldSettingsSaveError);
    }
  };

  const worldTypes: Array<{
    id: WorldType;
    label: string;
    desc: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'normal',
      label: t.worldTypeNormal,
      desc: t.worldTypeNormalDesc,
      icon: <Compass className="w-4 h-4" />,
    },
    {
      id: 'adventure',
      label: t.worldTypeAdventure,
      desc: t.worldTypeAdventureDesc,
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: 'survival',
      label: t.worldTypeSurvival,
      desc: t.worldTypeSurvivalDesc,
      icon: <Flame className="w-4 h-4" />,
    },
    {
      id: 'creative',
      label: t.worldTypeCreative,
      desc: t.worldTypeCreativeDesc,
      icon: <Hammer className="w-4 h-4" />,
    },
  ];

  const difficulties: Array<{ id: DifficultyLevel; label: string }> = [
    { id: 'easy', label: t.diffEasy },
    { id: 'normal', label: t.diffNormal },
    { id: 'hard', label: t.diffHard },
  ];

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060d09]/82 backdrop-blur-sm p-3 sm:p-6 mobile-hud-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-settings-modal-title"
      data-testid="world-settings-modal"
    >
      <form
        onSubmit={handleSave}
        className="woa-surface w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl bg-[#101c16] border border-[#2b4436] text-[#f2f6ef] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#e5a93c] shrink-0" />
              <h3
                id="world-settings-modal-title"
                className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#f7faf5]"
              >
                {t.worldSettingsTitle}
              </h3>
            </div>
            <p
              data-testid="world-settings-world-name"
              className="text-sm font-semibold text-[#e5a93c] truncate mt-1"
            >
              {world.worldName}
            </p>
            <p className="woa-muted-text text-xs text-[#9db1a1] mt-0.5">
              {t.worldSettingsSubtitle} · {t.seedLabel}: {world.worldSeed}
            </p>
          </div>
          <button
            type="button"
            data-testid="world-settings-close-btn"
            aria-label={t.cancelBtn}
            disabled={saving}
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#182920] hover:bg-[#22392d] border border-white/12 inline-flex items-center justify-center text-[#dce5d8] cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {loading ? (
            <div
              data-testid="world-settings-loading"
              className="py-10 text-center text-sm text-[#a8bba9]"
            >
              {t.worldSettingsLoadingLabel}
            </div>
          ) : !draft ? (
            <div
              data-testid="world-settings-error"
              className="p-4 rounded-xl bg-[#3a1a1c] border border-[#e05a47]/50 text-xs sm:text-sm text-[#f7c5be]"
            >
              {errorMsg ?? t.loadFailedNotice}
            </div>
          ) : (
            <>
              {/* World Type / Game Mode */}
              <div>
                <div className="text-xs sm:text-sm font-semibold text-[#e6eee4] mb-2">
                  {t.worldTypeLabel}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {worldTypes.map((wt) => {
                    const selected = draft.worldType === wt.id;
                    const modeStamina = STAMINA_BY_MODE[wt.id];
                    const isInf = isInfiniteStaminaMode(wt.id);
                    const staminaBadge = isInf ? '∞' : String(modeStamina);
                    return (
                      <button
                        key={wt.id}
                        type="button"
                        data-testid={`world-settings-type-${wt.id}`}
                        aria-pressed={selected}
                        onClick={() =>
                          setDraft((prev) =>
                            prev ? { ...prev, worldType: wt.id } : prev,
                          )
                        }
                        className={`min-h-[60px] p-3 rounded-xl border text-start transition-colors cursor-pointer flex items-start gap-2.5 ${
                          selected
                            ? 'bg-[#20382b] border-[#e5a93c] text-[#ffffff]'
                            : 'bg-[#0c1712] hover:bg-[#15251d] border-[#294034] text-[#dce5d8]'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            selected
                              ? 'bg-[#e5a93c] text-[#111914]'
                              : 'bg-white/8 text-[#e5a93c]'
                          }`}
                        >
                          {wt.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="font-display font-bold text-sm leading-tight truncate">
                              {wt.label}
                            </span>
                            <span
                              dir="ltr"
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold shrink-0 ${
                                isInf
                                  ? 'bg-[#0c2734] border border-[#38bdf8]/45 text-[#7dd3fc]'
                                  : 'bg-[#17281e] border border-[#2f493b] text-[#e6b34d]'
                              }`}
                            >
                              {t.staminaModeBadge(staminaBadge)}
                            </span>
                          </span>
                          <span className="woa-muted-text block text-[11px] text-[#9cb0a0] mt-0.5 leading-snug">
                            {wt.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty */}
              <div>
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#e6eee4] mb-2">
                  <Shield className="w-4 h-4 text-[#7fe094]" />
                  <span>{t.difficultyLabel}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {difficulties.map((d) => {
                    const selected = draft.difficulty === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        data-testid={`world-settings-difficulty-${d.id}`}
                        aria-pressed={selected}
                        onClick={() =>
                          setDraft((prev) =>
                            prev ? { ...prev, difficulty: d.id } : prev,
                          )
                        }
                        className={`min-h-[44px] px-3 py-2 rounded-xl border font-display font-semibold text-xs sm:text-sm transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#20382b] border-[#e5a93c] text-[#ffffff]'
                            : 'bg-[#0c1712] hover:bg-[#15251d] border-[#294034] text-[#b9cbbd]'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Day & Night Cycle */}
              <div className="p-3.5 rounded-xl bg-[#0c1712] border border-[#294034] space-y-3.5">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#e6eee4]">
                  <Sun className="w-4 h-4 text-[#e5a93c]" />
                  <span>{t.worldSettingsCycleSection}</span>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#c7d7c9] mb-1.5">
                    <label htmlFor="world-settings-day-duration">
                      {t.dayLengthLabel}
                    </label>
                    <span className="font-mono-num font-semibold text-[#e5a93c]">
                      {draft.fullDayDurationSeconds} {t.secondsShort}
                    </span>
                  </div>
                  <input
                    id="world-settings-day-duration"
                    data-testid="world-settings-day-duration"
                    type="range"
                    min={MIN_DAY_DURATION_SECONDS}
                    max={MAX_DAY_DURATION_SECONDS}
                    step={30}
                    value={draft.fullDayDurationSeconds}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setDraft((prev) =>
                        prev ? { ...prev, fullDayDurationSeconds: val } : prev,
                      );
                    }}
                    className="w-full accent-[#e5a93c] cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#c7d7c9]">
                    {t.worldSettingsFreezeTimeLabel}
                  </span>
                  <button
                    type="button"
                    data-testid="world-settings-time-paused"
                    aria-pressed={draft.timePaused}
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? { ...prev, timePaused: !prev.timePaused } : prev,
                      )
                    }
                    className={`min-h-[38px] min-w-[78px] px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                      draft.timePaused
                        ? 'bg-[#20382b] border-[#e5a93c] text-[#ffffff]'
                        : 'bg-[#122119] border-[#294034] text-[#9cb0a0]'
                    }`}
                  >
                    {draft.timePaused ? t.audioToggleOn : t.audioToggleOff}
                  </button>
                </div>
              </div>

              {/* Weather Behavior */}
              <div className="p-3.5 rounded-xl bg-[#0c1712] border border-[#294034] space-y-3.5">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#e6eee4]">
                  <CloudRain className="w-4 h-4 text-[#7dd3fc]" />
                  <span>{t.worldSettingsWeatherSection}</span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#c7d7c9]">
                    {t.weatherDynamicLabel}
                  </span>
                  <button
                    type="button"
                    data-testid="world-settings-weather-dynamic"
                    aria-pressed={draft.weatherDynamicEnabled}
                    onClick={() =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              weatherDynamicEnabled: !prev.weatherDynamicEnabled,
                            }
                          : prev,
                      )
                    }
                    className={`min-h-[38px] min-w-[78px] px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                      draft.weatherDynamicEnabled
                        ? 'bg-[#20382b] border-[#e5a93c] text-[#ffffff]'
                        : 'bg-[#122119] border-[#294034] text-[#9cb0a0]'
                    }`}
                  >
                    {draft.weatherDynamicEnabled
                      ? t.audioToggleOn
                      : t.audioToggleOff}
                  </button>
                </div>

                <div>
                  <div className="text-xs text-[#c7d7c9] mb-1.5">
                    {t.worldSettingsWeatherConditionLabel}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {WEATHER_STATES.map((w) => {
                      const selected = draft.weatherState === w;
                      return (
                        <button
                          key={w}
                          type="button"
                          data-testid={`world-settings-weather-state-${w}`}
                          aria-pressed={selected}
                          onClick={() =>
                            setDraft((prev) =>
                              prev ? { ...prev, weatherState: w } : prev,
                            )
                          }
                          className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            selected
                              ? 'bg-[#20382b] border-[#e5a93c] text-[#ffffff]'
                              : 'bg-[#122119] hover:bg-[#182c21] border-[#294034] text-[#b9cbbd]'
                          }`}
                        >
                          {WEATHER_LABELS[lang][w]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#c7d7c9] mb-1.5">
                    <label htmlFor="world-settings-weather-transition">
                      {t.weatherTransitionLabel}
                    </label>
                    <span className="font-mono-num font-semibold text-[#e5a93c]">
                      {draft.weatherTransitionDurationSeconds} {t.secondsShort}
                    </span>
                  </div>
                  <input
                    id="world-settings-weather-transition"
                    data-testid="world-settings-weather-transition"
                    type="range"
                    min={2}
                    max={40}
                    step={2}
                    value={draft.weatherTransitionDurationSeconds}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setDraft((prev) =>
                        prev
                          ? { ...prev, weatherTransitionDurationSeconds: val }
                          : prev,
                      );
                    }}
                    className="w-full accent-[#e5a93c] cursor-pointer"
                  />
                </div>
              </div>

              {errorMsg && (
                <div
                  data-testid="world-settings-error"
                  className="p-3 rounded-xl bg-[#3a1a1c] border border-[#e05a47]/50 text-xs text-[#f7c5be]"
                >
                  {errorMsg}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-white/10 bg-[#0c1611]/90 flex flex-col sm:flex-row-reverse gap-2.5 shrink-0">
          <button
            type="submit"
            data-testid="world-settings-save-btn"
            disabled={loading || !draft || saving}
            className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-[#e5a93c] hover:bg-[#eeb750] disabled:opacity-50 text-[#111914] font-display font-bold text-sm sm:text-base transition-colors cursor-pointer"
          >
            {saving ? t.worldSettingsSavingLabel : t.worldSettingsSaveBtn}
          </button>
          <button
            type="button"
            data-testid="world-settings-cancel-btn"
            disabled={saving}
            onClick={onClose}
            className="sm:min-w-[120px] min-h-[48px] px-4 py-3 rounded-xl bg-[#182920] hover:bg-[#22382c] border border-[#2f493b] text-sm font-semibold text-[#e4ece1] transition-colors cursor-pointer disabled:opacity-50"
          >
            {t.cancelBtn}
          </button>
        </div>
      </form>
    </div>
  );
};
