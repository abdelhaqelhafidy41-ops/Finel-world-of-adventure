import React, { useEffect, useMemo, useState } from 'react';
import { Bluetooth, Cable, Gamepad2, RotateCcw, Vibrate } from 'lucide-react';
import { getControllerManager } from '../../game/input/ControllerManager';
import {
  DEFAULT_CONTROLLER_MAPPINGS,
  findMappingConflict,
  getButtonMeta,
  resolveProfileMappings,
} from '../../game/input/ControllerProfiles';
import { createDefaultControllerSettings } from '../../game/input/ControllerSettingsStore';
import {
  CONTROLLER_LOGICAL_ACTIONS,
  ESSENTIAL_CONTROLLER_ACTIONS,
  type ControllerButtonId,
  type ControllerFamily,
  type ControllerLogicalAction,
  type ControllerManagerSnapshot,
  type ControllerProfileSelection,
  type ControllerSettings,
  type ControllerSlotIndex,
} from '../../game/input/ControllerTypes';
import type { Language, UiStrings } from '../../game/i18n/translations';
import { ControllerDiagram } from './ControllerDiagram';

interface ControllersSettingsSectionProps {
  lang: Language;
  t: UiStrings;
  draftController: ControllerSettings;
  onChangeDraft: React.Dispatch<React.SetStateAction<ControllerSettings>>;
  onNotice?: (message: string) => void;
}

export const ControllersSettingsSection: React.FC<
  ControllersSettingsSectionProps
> = ({ lang, t, draftController, onChangeDraft, onNotice }) => {
  const manager = getControllerManager();
  const [snapshot, setSnapshot] = useState<ControllerManagerSnapshot>(() =>
    manager.getSnapshot(),
  );
  const [selectedButton, setSelectedButton] = useState<ControllerButtonId | null>(
    'face_bottom',
  );
  const [capturingAction, setCapturingAction] =
    useState<ControllerLogicalAction | null>(null);
  const [pressedPreview, setPressedPreview] = useState<ControllerButtonId[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsubSnap = manager.subscribe((next) => {
      setSnapshot(next);
    });
    return () => {
      unsubSnap();
      if (manager.isCapturingButton()) {
        manager.cancelButtonCapture();
      }
    };
  }, [manager]);

  // Live poll raw pressed buttons for visual diagram feedback while inspecting Settings
  useEffect(() => {
    const id = window.setInterval(() => {
      manager.pollDevices(false);
      if (manager.isCapturingButton()) {
        manager.pollButtonCapture();
      }
      const preview = manager.getControllerRawPreview();
      setPressedPreview(preview?.buttons ?? []);
    }, 55);
    return () => window.clearInterval(id);
  }, [manager]);

  const activeProfile: ControllerFamily = useMemo(() => {
    if (draftController.profileOverride !== 'auto') {
      return draftController.profileOverride;
    }
    return snapshot.primaryController?.family ?? snapshot.activeProfile ?? 'generic';
  }, [draftController.profileOverride, snapshot]);

  const resolvedMappings = useMemo(
    () => resolveProfileMappings(activeProfile, draftController.customMappings),
    [activeProfile, draftController.customMappings],
  );

  const remappedButtons = useMemo(() => {
    const set = new Set<ControllerButtonId>();
    const familyOverrides = draftController.customMappings[activeProfile];
    if (!familyOverrides) return set;
    for (const action of CONTROLLER_LOGICAL_ACTIONS) {
      const customBtn = familyOverrides[action];
      if (customBtn && customBtn !== DEFAULT_CONTROLLER_MAPPINGS[action]) {
        set.add(customBtn);
      }
    }
    return set;
  }, [activeProfile, draftController.customMappings]);

  const primaryController = snapshot.primaryController;

  const familyBadgeLabel = (fam: ControllerFamily) => {
    switch (fam) {
      case 'ps3':
        return t.controllerFamilyPs3;
      case 'ps4':
        return t.controllerFamilyPs4;
      case 'xbox':
        return t.controllerFamilyXbox;
      default:
        return t.controllerFamilyGeneric;
    }
  };

  const transportBadgeLabel = (
    transport: 'usb' | 'bluetooth' | 'unknown',
  ): string => {
    if (transport === 'usb') return t.controllerTransportUsb;
    if (transport === 'bluetooth') return t.controllerTransportBluetooth;
    return t.controllerTransportUnknown;
  };

  const handleStartCapture = (action: ControllerLogicalAction) => {
    setCapturingAction(action);
    setStatusMessage(null);
    manager.startButtonCapture((buttonId) => {
      setCapturingAction(null);
      setSelectedButton(buttonId);
      setDraftControllerSafely(action, buttonId);
    });
  };

  const setDraftControllerSafely = (
    action: ControllerLogicalAction,
    newButtonId: ControllerButtonId,
  ) => {
    onChangeDraft((prev) => {
      const currentMappings = resolveProfileMappings(
        activeProfile,
        prev.customMappings,
      );
      const oldButtonId = currentMappings[action];
      const conflictAction = findMappingConflict(
        currentMappings,
        action,
        newButtonId,
      );

      if (
        conflictAction &&
        ESSENTIAL_CONTROLLER_ACTIONS.has(conflictAction) &&
        !oldButtonId
      ) {
        const msg = t.controllerEssentialWarningNotice;
        setStatusMessage(msg);
        onNotice?.(msg);
        return prev;
      }

      const nextFamily = { ...(prev.customMappings[activeProfile] ?? {}) };
      nextFamily[action] = newButtonId;

      if (conflictAction && conflictAction !== action) {
        nextFamily[conflictAction] = oldButtonId;
        const btnMeta = getButtonMeta(activeProfile, newButtonId);
        const btnName = lang === 'ar' ? btnMeta.nameAr : btnMeta.nameEn;
        const msg = t.controllerConflictSwappedNotice(
          btnName,
          t.controllerActionLabels[conflictAction],
        );
        setStatusMessage(msg);
        onNotice?.(msg);
      } else {
        setStatusMessage(null);
      }

      // Remove entries matching default cleanly
      for (const act of CONTROLLER_LOGICAL_ACTIONS) {
        if (nextFamily[act] === DEFAULT_CONTROLLER_MAPPINGS[act]) {
          delete nextFamily[act];
        }
      }

      const nextCustom = { ...prev.customMappings };
      if (Object.keys(nextFamily).length === 0) {
        delete nextCustom[activeProfile];
      } else {
        nextCustom[activeProfile] = nextFamily;
      }

      return {
        ...prev,
        customMappings: nextCustom,
      };
    });
  };

  const handleCancelCapture = () => {
    manager.cancelButtonCapture();
    setCapturingAction(null);
  };

  const handleResetControllerDefaults = () => {
    manager.cancelButtonCapture();
    setCapturingAction(null);
    const defs = createDefaultControllerSettings();
    onChangeDraft(defs);
    setStatusMessage(t.controllerResetDoneNotice);
    onNotice?.(t.controllerResetDoneNotice);
  };

  const profileOptions: Array<{ id: ControllerProfileSelection; label: string }> = [
    { id: 'auto', label: t.controllerFamilyAuto },
    { id: 'ps3', label: t.controllerFamilyPs3 },
    { id: 'ps4', label: t.controllerFamilyPs4 },
    { id: 'xbox', label: t.controllerFamilyXbox },
    { id: 'generic', label: t.controllerFamilyGeneric },
  ];

  const isVibrationDisabled = Boolean(
    primaryController && !primaryController.supportsVibration,
  );

  return (
    <div
      id="controllers-settings-section"
      data-testid="settings-controllers-section"
      className="pt-3 border-t border-white/10 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-display font-bold text-[#f2f6ef] flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-[#e5a93c]" />
            <span>{t.controllersSectionTitle}</span>
          </div>
          <p className="text-[11px] text-[#9cb2a0] mt-0.5">
            {t.controllersSectionSubtitle}
          </p>
        </div>

        <button
          type="button"
          data-testid="controller-reset-defaults-btn"
          onClick={handleResetControllerDefaults}
          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#16261d] hover:bg-[#1f3428] border border-white/15 text-xs font-semibold text-[#e6eee4] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#e5a93c]" />
          <span>{t.controllerResetDefaultsBtn}</span>
        </button>
      </div>

      {/* Connected Controller Status Card */}
      <div
        data-testid="controller-status-card"
        className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-2.5"
      >
        {primaryController ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-[#8fa794]">
                  {t.controllerConnectedLabel}
                </div>
                <div
                  data-testid="controller-detected-name"
                  className="text-sm font-display font-bold text-[#ffffff] truncate"
                >
                  {primaryController.displayName}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <span className="px-2 py-0.5 rounded-md bg-[#20362a] border border-[#e5a93c]/50 text-[11px] font-bold text-[#f6d37a]">
                  {familyBadgeLabel(primaryController.family)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#122019] border border-white/15 text-[11px] text-[#cfe0d1] inline-flex items-center gap-1">
                  {primaryController.connectionType === 'bluetooth' ? (
                    <Bluetooth className="w-3 h-3 text-[#7cc4fa]" />
                  ) : (
                    <Cable className="w-3 h-3 text-[#7fe094]" />
                  )}
                  {transportBadgeLabel(primaryController.connectionType)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9eb5a3] pt-1 border-t border-white/10">
              <span className="inline-flex items-center gap-1.5">
                <Vibrate className="w-3.5 h-3.5 text-[#e5a93c]" />
                {primaryController.supportsVibration
                  ? t.controllerVibrationSupported
                  : t.controllerVibrationUnsupported}
              </span>

              {snapshot.connectedControllers.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <span>{t.controllerSlotLabel}:</span>
                  {snapshot.connectedControllers.map((ctrl) => {
                    const selected =
                      draftController.activePlayerSlot === ctrl.slotIndex;
                    return (
                      <button
                        key={ctrl.uid}
                        type="button"
                        onClick={() =>
                          onChangeDraft((prev) => ({
                            ...prev,
                            activePlayerSlot: ctrl.slotIndex as ControllerSlotIndex,
                          }))
                        }
                        className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-bold cursor-pointer ${
                          selected
                            ? 'bg-[#e5a93c] text-[#111914]'
                            : 'bg-[#17281f] text-[#c7d7c8]'
                        }`}
                      >
                        {t.controllerSlotN(ctrl.slotIndex + 1)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-start gap-2.5">
            <Gamepad2 className="w-5 h-5 text-[#7f9785] shrink-0 mt-0.5" />
            <div>
              <div className="text-xs sm:text-sm font-semibold text-[#dce5d8]">
                {t.controllerNoDeviceTitle}
              </div>
              <div className="text-[11px] text-[#8ea493] mt-0.5">
                {t.controllerNoDeviceHint}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Hide Touch Controls While Controller Connected */}
      <label className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0c1712] border border-white/10 flex items-center justify-between gap-3 cursor-pointer">
        <span className="text-xs sm:text-sm font-medium text-[#e4ece1]">
          {t.hideTouchControlsToggleLabel}
        </span>
        <input
          type="checkbox"
          data-testid="toggle-hide-touch-controller"
          checked={draftController.hideTouchControlsWhenControllerConnected}
          onChange={(e) =>
            onChangeDraft((prev) => ({
              ...prev,
              hideTouchControlsWhenControllerConnected: e.target.checked,
            }))
          }
          className="w-5 h-5 accent-[#e5a93c] rounded cursor-pointer shrink-0"
        />
      </label>

      {/* Manual Profile Override */}
      <div>
        <div className="text-xs font-semibold text-[#e6eee4] mb-2">
          {t.controllerProfileLabel}
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {profileOptions.map((opt) => {
            const active = draftController.profileOverride === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                data-testid={`controller-profile-${opt.id}`}
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    profileOverride: opt.id,
                  }))
                }
                className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer truncate ${
                  active
                    ? 'bg-[#21382b] border-[#e5a93c] text-[#ffffff]'
                    : 'bg-[#0c1712] border-white/10 text-[#b7c8b8] hover:bg-[#15251d]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Controller Diagram */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#e6eee4]">
            {t.controllerDiagramTitle}
          </div>
          <span className="text-[11px] text-[#8ea493] hidden sm:inline">
            {t.controllerDiagramHint}
          </span>
        </div>
        <ControllerDiagram
          profile={activeProfile}
          mappings={resolvedMappings}
          selectedButton={selectedButton}
          pressedButtons={pressedPreview}
          remappedButtons={remappedButtons}
          actionLabels={t.controllerActionLabels}
          onSelectButton={(btn) => setSelectedButton(btn)}
        />
      </div>

      {/* Capture / Conflict Notice Banner */}
      {(capturingAction || statusMessage) && (
        <div
          role="status"
          data-testid="controller-remap-status-banner"
          className={`px-3.5 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs font-semibold ${
            capturingAction
              ? 'bg-[#25361d] border-[#e5a93c] text-[#f9df91]'
              : 'bg-[#17281e] border-[#7fe094]/50 text-[#c9f4d5]'
          }`}
        >
          <span>
            {capturingAction
              ? t.controllerPressDesiredPrompt(
                  t.controllerActionLabels[capturingAction],
                )
              : statusMessage}
          </span>
          {capturingAction && (
            <button
              type="button"
              data-testid="controller-cancel-capture-btn"
              onClick={handleCancelCapture}
              className="px-2.5 py-1 rounded-lg bg-[#0c1712] border border-white/20 text-[#f2f6ef] hover:bg-[#16251d] cursor-pointer"
            >
              {t.controllerCancelCaptureBtn}
            </button>
          )}
        </div>
      )}

      {/* Full Button Remapping List */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#e6eee4]">
          {t.controllerBindingsTitle}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {CONTROLLER_LOGICAL_ACTIONS.map((action) => {
            const btnId = resolvedMappings[action];
            const btnMeta = getButtonMeta(activeProfile, btnId);
            const isHighlighted = selectedButton === btnId;
            const isCapturingThis = capturingAction === action;
            const isCustom =
              Boolean(draftController.customMappings[activeProfile]?.[action]) &&
              btnId !== DEFAULT_CONTROLLER_MAPPINGS[action];

            return (
              <div
                key={action}
                data-testid={`binding-row-${action}`}
                onClick={() => setSelectedButton(btnId)}
                className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                  isCapturingThis
                    ? 'bg-[#2a331d] border-[#e5a93c]'
                    : isHighlighted
                      ? 'bg-[#192b21] border-[#e5a93c]/70'
                      : 'bg-[#0c1712] border-white/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#eef5ec] truncate flex items-center gap-1.5">
                    <span>{t.controllerActionLabels[action]}</span>
                    {isCustom && (
                      <span className="px-1.5 py-0.5 rounded bg-[#e5a93c]/20 text-[#f6d37a] text-[10px] font-bold">
                        {t.controllerCustomRemappedBadge}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#9eb5a3] mt-0.5 flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#14221a] border border-white/15 font-mono-num font-bold text-[#f6d37a]">
                      {btnMeta.shortLabel}
                    </span>
                    <span className="truncate">
                      {lang === 'ar' ? btnMeta.nameAr : btnMeta.nameEn}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`remap-btn-${action}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isCapturingThis) {
                      handleCancelCapture();
                    } else {
                      handleStartCapture(action);
                    }
                  }}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${
                    isCapturingThis
                      ? 'bg-[#e5a93c] text-[#111914]'
                      : 'bg-[#16271e] hover:bg-[#223b2d] border border-white/15 text-[#eef5ec]'
                  }`}
                >
                  {isCapturingThis
                    ? t.controllerCancelCaptureBtn
                    : t.controllerChangeBtn}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Analog Tuning */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl bg-[#0c1712] border border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-[#e4ece1] mb-1.5">
            <label htmlFor="ctrl-deadzone">{t.controllerDeadZoneLabel}</label>
            <span className="font-mono-num text-[#e5a93c]" dir="ltr">
              {Math.round(draftController.analog.deadZone * 100)}%
            </span>
          </div>
          <input
            id="ctrl-deadzone"
            data-testid="slider-controller-deadzone"
            type="range"
            min={0.04}
            max={0.42}
            step={0.02}
            value={draftController.analog.deadZone}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                analog: {
                  ...prev.analog,
                  deadZone: parseFloat(e.target.value),
                },
              }))
            }
            className="w-full h-7 accent-[#e5a93c] cursor-pointer"
          />
        </div>

        <div className="p-3 rounded-xl bg-[#0c1712] border border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-[#e4ece1] mb-1.5">
            <label htmlFor="ctrl-move-sens">{t.controllerMoveSensitivityLabel}</label>
            <span className="font-mono-num text-[#e5a93c]" dir="ltr">
              {draftController.analog.moveSensitivity.toFixed(2)}x
            </span>
          </div>
          <input
            id="ctrl-move-sens"
            data-testid="slider-controller-move-sens"
            type="range"
            min={0.5}
            max={1.8}
            step={0.05}
            value={draftController.analog.moveSensitivity}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                analog: {
                  ...prev.analog,
                  moveSensitivity: parseFloat(e.target.value),
                },
              }))
            }
            className="w-full h-7 accent-[#e5a93c] cursor-pointer"
          />
        </div>

        <div className="p-3 rounded-xl bg-[#0c1712] border border-white/10">
          <div className="flex items-center justify-between text-xs font-medium text-[#e4ece1] mb-1.5">
            <label htmlFor="ctrl-cam-sens">{t.controllerCameraSensitivityLabel}</label>
            <span className="font-mono-num text-[#e5a93c]" dir="ltr">
              {draftController.analog.cameraSensitivity.toFixed(2)}x
            </span>
          </div>
          <input
            id="ctrl-cam-sens"
            data-testid="slider-controller-cam-sens"
            type="range"
            min={0.3}
            max={2.6}
            step={0.05}
            value={draftController.analog.cameraSensitivity}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                analog: {
                  ...prev.analog,
                  cameraSensitivity: parseFloat(e.target.value),
                },
              }))
            }
            className="w-full h-7 accent-[#e5a93c] cursor-pointer"
          />
        </div>

        <div className="space-y-2">
          <label className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0c1712] border border-white/10 flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-[#e4ece1]">
              {t.controllerInvertYLabel}
            </span>
            <input
              type="checkbox"
              data-testid="toggle-controller-invert-y"
              checked={draftController.analog.invertY}
              onChange={(e) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  analog: { ...prev.analog, invertY: e.target.checked },
                }))
              }
              className="w-5 h-5 accent-[#e5a93c] rounded cursor-pointer shrink-0"
            />
          </label>
          <label className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0c1712] border border-white/10 flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-[#e4ece1]">
              {t.controllerInvertXLabel}
            </span>
            <input
              type="checkbox"
              data-testid="toggle-controller-invert-x"
              checked={draftController.analog.invertX}
              onChange={(e) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  analog: { ...prev.analog, invertX: e.target.checked },
                }))
              }
              className="w-5 h-5 accent-[#e5a93c] rounded cursor-pointer shrink-0"
            />
          </label>
        </div>
      </div>

      {/* Vibration Settings */}
      <div className="p-3.5 rounded-xl bg-[#0c1712] border border-white/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs sm:text-sm font-medium text-[#e4ece1]">
              {t.controllerVibrationLabel}
            </div>
            {isVibrationDisabled && (
              <div className="text-[11px] text-[#8fa694] mt-0.5">
                {t.controllerVibrationUnsupported}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={t.controllerVibrationLabel}
              className="inline-flex items-center rounded-lg bg-[#08100c] border border-white/10 p-0.5"
            >
              <button
                type="button"
                disabled={isVibrationDisabled}
                aria-pressed={draftController.vibration.enabled}
                data-testid="controller-vibration-on"
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    vibration: { ...prev.vibration, enabled: true },
                  }))
                }
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-display font-bold cursor-pointer disabled:opacity-45 ${
                  draftController.vibration.enabled
                    ? 'bg-[#e5a93c] text-[#111914]'
                    : 'text-[#9db1a1]'
                }`}
              >
                {t.controllerVibrationOn}
              </button>
              <button
                type="button"
                disabled={isVibrationDisabled}
                aria-pressed={!draftController.vibration.enabled}
                data-testid="controller-vibration-off"
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    vibration: { ...prev.vibration, enabled: false },
                  }))
                }
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-display font-bold cursor-pointer disabled:opacity-45 ${
                  !draftController.vibration.enabled
                    ? 'bg-[#2a3f33] text-[#f2f6ef] border border-white/15'
                    : 'text-[#9db1a1]'
                }`}
              >
                {t.controllerVibrationOff}
              </button>
            </div>

            <button
              type="button"
              disabled={isVibrationDisabled || !draftController.vibration.enabled}
              data-testid="controller-test-rumble-btn"
              onClick={() => {
                manager.updateSettings(draftController);
                manager.triggerHaptic('heavy_hit', 1.0);
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#16271e] hover:bg-[#223b2d] border border-white/15 text-[11px] font-semibold text-[#eef5ec] cursor-pointer disabled:opacity-45"
            >
              {t.controllerTestRumbleBtn}
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs font-medium text-[#e4ece1] mb-1">
            <label htmlFor="ctrl-vib-intensity">
              {t.controllerVibrationIntensityLabel}
            </label>
            <span className="font-mono-num text-[#e5a93c]" dir="ltr">
              {Math.round(draftController.vibration.intensity * 100)}%
            </span>
          </div>
          <input
            id="ctrl-vib-intensity"
            data-testid="slider-controller-vibration-intensity"
            type="range"
            min={0.1}
            max={1.0}
            step={0.05}
            disabled={isVibrationDisabled || !draftController.vibration.enabled}
            value={draftController.vibration.intensity}
            onChange={(e) =>
              onChangeDraft((prev) => ({
                ...prev,
                vibration: {
                  ...prev.vibration,
                  intensity: parseFloat(e.target.value),
                },
              }))
            }
            className="w-full h-7 accent-[#e5a93c] cursor-pointer disabled:opacity-45"
          />
        </div>
      </div>
    </div>
  );
};
