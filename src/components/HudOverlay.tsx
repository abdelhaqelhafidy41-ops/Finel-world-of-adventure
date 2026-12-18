import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Coins,
  Crown,
  Gamepad2,
  Hammer,
  Map as MapIcon,
  MessageSquare,
  Moon,
  Pause,
  Play,
  ScrollText,
  Sun,
  Sunrise,
  Sunset,
  Tag,
  Target,
  Users,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { PartyStateSnapshot } from '../../shared/multiplayerProtocol';
import {
  DEFAULT_MOBILE_SETTINGS,
  type MobileControlSettings,
  type PlayerHudSnapshot,
  type TransportActionKind,
  type WeaponSlotHudView,
} from '../game/types';
import {
  computeControlBox,
  measureSafeAreaRect,
} from '../game/input/MobileLayoutStore';
import { computeTransportHudPlacement } from '../game/input/TransportHudLayout';
import { computeWeaponHudPlacement } from '../game/input/WeaponHudLayout';
import { WEAPON_HOTBAR_SIZE } from '../game/inventory/inventoryTypes';
import {
  formatActionHint,
  formatInteractPromptParts,
} from '../game/input/ControllerPromptHelper';
import type {
  ControllerManagerSnapshot,
  ControllerSettings,
} from '../game/input/ControllerTypes';
import {
  DAY_PHASE_LABELS,
  type TimePreset,
} from '../game/world/TimeManager';
import {
  WEATHER_LABELS,
  WEATHER_STATES,
  type WeatherQuality,
  type WeatherState,
} from '../game/world/WeatherManager';
import {
  MapManager,
  type MapWaypoint,
  type MapWorldData,
} from '../game/world/MapManager';
import { MiniMapWidget } from './MiniMapWidget';
import { ModAwareItemIcon } from './ModAwareItemIcon';
import { useOrientation } from '../hooks/useOrientation';
import {
  BIOME_LABELS,
  CARDINAL_LABELS,
  MOVEMENT_LABELS,
  UI_TEXT,
  type Language,
  translateInteractableVerb,
} from '../game/i18n/translations';

interface HudOverlayProps {
  hud: PlayerHudSnapshot;
  pointerLocked: boolean;
  muted: boolean;
  showMobileControls: boolean;
  mobileSettings?: MobileControlSettings;
  customizeMode?: boolean;
  worldNotice: string | null;
  lang: Language;
  showHud?: boolean;
  showFps?: boolean;
  showBiomeDebug?: boolean;
  fps?: number;
  mapManager?: MapManager | null;
  mapData?: MapWorldData | null;
  waypoint?: MapWaypoint | null;
  miniMapRotate?: boolean;
  showPartyMembersOnMap?: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onOpenInventory: () => void;
  onOpenMap: () => void;
  onOpenQuestJournal: () => void;
  onSelectWeaponSlot?: (slotIndex: number) => void;
  onUnequipWeapon?: () => void;
  onJumpToTimePreset?: (preset: TimePreset) => void;
  onSetDayDuration?: (seconds: number) => void;
  onSetTimeScale?: (scale: number) => void;
  onToggleTimePaused?: (paused: boolean) => void;
  onSetWeatherState?: (state: WeatherState) => void;
  onSetWeatherDynamic?: (enabled: boolean) => void;
  onSetWeatherTransitionDuration?: (seconds: number) => void;
  onSetWeatherQuality?: (quality: WeatherQuality) => void;
  onTriggerLightning?: () => void;
  onCycleCameraPerspective?: () => void;
  isMultiplayer?: boolean;
  unreadChatCount?: number;
  onOpenChat?: () => void;
  partyState?: PartyStateSnapshot | null;
  onOpenParty?: () => void;
  onToggleBuildMode?: () => void;
  onOpenStructureManage?: () => void;
  controllerSnapshot?: ControllerManagerSnapshot;
  controllerSettings?: ControllerSettings;
  canToggleTouchControlsWithController?: boolean;
  hideTouchWithController?: boolean;
  onToggleHideTouchWithController?: () => void;
  onTransportAction?: (action: TransportActionKind, targetId?: string) => void;
  onOpenTargetAnimalNaming?: () => void;
  onOpenAnimalNamingForId?: (animalId: string) => void;
  onExitAnimalNamingMode?: () => void;
}

function getCardinalDirection(deg: number, lang: Language): string {
  const dirs = CARDINAL_LABELS[lang];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  pointerLocked,
  muted,
  showMobileControls,
  mobileSettings,
  customizeMode = false,
  worldNotice,
  lang,
  showHud = true,
  showFps = false,
  showBiomeDebug = false,
  fps = 60,
  mapManager = null,
  mapData = null,
  waypoint = null,
  miniMapRotate = false,
  showPartyMembersOnMap = true,
  onToggleMute,
  onPause,
  onOpenInventory,
  onOpenMap,
  onOpenQuestJournal,
  onSelectWeaponSlot,
  onUnequipWeapon,
  onJumpToTimePreset,
  onSetDayDuration,
  onSetTimeScale,
  onToggleTimePaused,
  onSetWeatherState,
  onSetWeatherDynamic,
  onSetWeatherTransitionDuration,
  onSetWeatherQuality,
  onTriggerLightning,
  onCycleCameraPerspective,
  isMultiplayer = false,
  unreadChatCount = 0,
  onOpenChat,
  partyState = null,
  onOpenParty,
  onToggleBuildMode,
  onOpenStructureManage,
  controllerSnapshot,
  controllerSettings,
  canToggleTouchControlsWithController = false,
  hideTouchWithController = false,
  onToggleHideTouchWithController,
  onTransportAction,
  onOpenTargetAnimalNaming,
  onOpenAnimalNamingForId,
  onExitAnimalNamingMode,
}) => {
  const { isPortrait, orientation, width: vpWidth, height: vpHeight } = useOrientation();
  const isPortraitMobile = showMobileControls && isPortrait;
  const [timeMenuOpen, setTimeMenuOpen] = useState(false);
  const [weatherMenuOpen, setWeatherMenuOpen] = useState(false);
  const [hudPanelCollapsed, setHudPanelCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('woa_hud_left_panel_collapsed_v1');
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {
      // Ignore storage access errors
    }
    return true;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'woa_hud_left_panel_collapsed_v1',
        hudPanelCollapsed ? 'true' : 'false',
      );
    } catch {
      // Ignore storage access errors
    }
  }, [hudPanelCollapsed]);

  const [weaponPanelCollapsed, setWeaponPanelCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem('woa_weapon_hud_collapsed_v1');
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {
      // Ignore storage access errors
    }
    return false;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'woa_weapon_hud_collapsed_v1',
        weaponPanelCollapsed ? 'true' : 'false',
      );
    } catch {
      // Ignore storage access errors
    }
  }, [weaponPanelCollapsed]);

  const toggleWeaponPanelCollapsed = () => {
    setWeaponPanelCollapsed((prev) => !prev);
  };

  const toggleHudPanelCollapsed = () => {
    setHudPanelCollapsed((prev) => !prev);
  };

  const leftContainerRef = useRef<HTMLDivElement | null>(null);
  const [leftHudMetrics, setLeftHudMetrics] = useState<{ bottom: number; left: number } | null>(
    null,
  );

  const hasTransportBar = Boolean(
    !hud.buildMode?.active &&
      hud.transport &&
      (hud.transport.mountedAnimal ||
        hud.transport.drivenCart ||
        hud.transport.leashedAnimal ||
        hud.transport.companionDog ||
        (hud.transport.ownedDogsCount ?? 0) > 0 ||
        hud.transport.actions.length > 0),
  );
  const hasControllerToggle = Boolean(
    showMobileControls &&
      controllerSnapshot?.anyControllerConnected &&
      onToggleHideTouchWithController,
  );

  const weaponHudPlacement = useMemo(() => {
    const safeRect = measureSafeAreaRect();
    return computeWeaponHudPlacement({
      viewportWidth: vpWidth,
      viewportHeight: vpHeight,
      safeRect,
      showMobileControls,
      isPortrait,
      mobileSettings,
      collapsed: weaponPanelCollapsed,
      hasEquippedDurability: Boolean(
        hud.equippedWeapon?.maxDurability &&
          hud.equippedWeapon.durability !== undefined,
      ),
      hasEquippedRangedArrows: Boolean(hud.equippedWeapon?.isRanged),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    vpWidth,
    vpHeight,
    orientation,
    isPortrait,
    showMobileControls,
    mobileSettings,
    weaponPanelCollapsed,
    hud.equippedWeapon?.maxDurability,
    hud.equippedWeapon?.durability,
    hud.equippedWeapon?.isRanged,
  ]);

  const fixedWeaponHotbarSlots = useMemo<Array<WeaponSlotHudView | null>>(() => {
    const source = hud.weaponHotbarSlots
      ? hud.weaponHotbarSlots
      : (hud.ownedWeapons ?? []).slice(0, WEAPON_HOTBAR_SIZE);
    return Array.from({ length: WEAPON_HOTBAR_SIZE }, (_, idx) => source[idx] ?? null);
  }, [hud.weaponHotbarSlots, hud.ownedWeapons]);

  const transportPlacement = useMemo(() => {
    const safeRect = measureSafeAreaRect();
    return computeTransportHudPlacement({
      viewportWidth: vpWidth,
      viewportHeight: vpHeight,
      safeRect,
      showMobileControls,
      isPortrait,
      mobileSettings,
      hudPanelCollapsed,
      isMultiplayer,
      hasControllerToggle,
      leftHudBottomPx: leftHudMetrics?.bottom ?? null,
      leftHudLeftPx: leftHudMetrics?.left ?? null,
      transport: hud.transport,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    vpWidth,
    vpHeight,
    orientation,
    isPortrait,
    showMobileControls,
    mobileSettings,
    hudPanelCollapsed,
    isMultiplayer,
    hasControllerToggle,
    leftHudMetrics,
    hud.transport,
  ]);

  useLayoutEffect(() => {
    if (!showMobileControls || !showHud) {
      setLeftHudMetrics(null);
      return;
    }
    const el = leftContainerRef.current;
    if (!el) return;

    const updateMetrics = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) return;
      const nextBottom = Math.round(rect.bottom);
      const nextLeft = Math.round(rect.left);
      setLeftHudMetrics((prev) =>
        prev && prev.bottom === nextBottom && prev.left === nextLeft
          ? prev
          : { bottom: nextBottom, left: nextLeft },
      );
    };

    updateMetrics();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateMetrics);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [
    showMobileControls,
    showHud,
    hudPanelCollapsed,
    isMultiplayer,
    hasControllerToggle,
    vpWidth,
    vpHeight,
    orientation,
    hud.trackedQuest?.id,
    partyState?.party?.members.length,
  ]);

  // Compute the exact vertical clearance above the mobile joystick / D-Pad
  // so the left HUD panel NEVER overlaps or blocks movement controls.
  const leftHudMobileBounds = useMemo(() => {
    if (!showMobileControls) return null;
    const safeRect = measureSafeAreaRect();
    const effSettings = mobileSettings ?? DEFAULT_MOBILE_SETTINGS;
    const activeLayout = isPortrait
      ? effSettings.layouts.portrait
      : effSettings.layouts.landscape;
    const activePadId =
      (effSettings.movementControlMode ?? 'joystick') === 'dpad'
        ? 'dpad'
        : 'joystick';
    const padItem = activeLayout[activePadId];

    const panelTopPx = isPortrait
      ? Math.max(10, Math.round(safeRect.insets.top))
      : Math.max(12, Math.round(safeRect.insets.top + vpHeight * 0.015));

    const panelLeftPx = isPortrait
      ? Math.max(10, Math.round(safeRect.insets.left))
      : Math.max(10, Math.round(safeRect.insets.left + vpWidth * 0.015));

    const expandedWidthPx = isPortrait
      ? Math.round(Math.min(204, vpWidth * 0.5))
      : Math.round(Math.min(220, vpWidth * 0.42));

    let maxBottomPx = safeRect.bottom - 12;

    if (padItem && padItem.visible) {
      const padBox = computeControlBox(
        activePadId,
        padItem,
        safeRect,
        effSettings.controlSize,
        effSettings.joystickSize,
        effSettings.buttonSize,
      );
      const panelRightEdge = panelLeftPx + expandedWidthPx;
      const padLeftEdge = padBox.left;
      const padRightEdge = padBox.left + padBox.width;
      const overlapsHorizontally =
        padLeftEdge < panelRightEdge + 12 && padRightEdge > panelLeftPx - 12;

      if (overlapsHorizontally && padBox.top > panelTopPx + 56) {
        maxBottomPx = Math.min(maxBottomPx, padBox.top - 10);
      }
    }

    if (
      hasTransportBar &&
      transportPlacement.slot === 'mobile-left-column' &&
      transportPlacement.leftHudReservePx > 0
    ) {
      maxBottomPx -= transportPlacement.leftHudReservePx;
    }

    const maxHeightPx = Math.max(68, Math.floor(maxBottomPx - panelTopPx));
    return {
      maxHeightPx,
      expandedWidthPx,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    showMobileControls,
    mobileSettings,
    isPortrait,
    orientation,
    vpWidth,
    vpHeight,
    hasTransportBar,
    transportPlacement.slot,
    transportPlacement.leftHudReservePx,
  ]);

  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';
  const isMobileMinimized = showMobileControls && hudPanelCollapsed;
  const hudToggleLabel = isRtl ? 'الحالة' : 'HUD';
  const hudExpandAria = isRtl ? 'توسيع لوحة الحالة' : 'Expand HUD panel';
  const hudCollapseAria = isRtl ? 'تصغير لوحة الحالة' : 'Minimize HUD panel';
  const healthPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const isInfiniteStamina =
    !Number.isFinite(hud.maxStamina) ||
    !Number.isFinite(hud.stamina) ||
    hud.worldType === 'creative';
  const staminaPct = isInfiniteStamina
    ? 100
    : Math.max(0, Math.min(100, (hud.stamina / Math.max(1, hud.maxStamina)) * 100));
  const cardinal = getCardinalDirection(hud.headingDeg, lang);
  const moveLabel = MOVEMENT_LABELS[lang][hud.movementState];
  const biomeLabel = BIOME_LABELS[lang][hud.biome];
  const ts = hud.timeSnapshot;
  const formattedClock = ts?.formattedTime ?? hud.timeOfDayLabel.split(' · ')[0] ?? '08:30';
  const phaseText = ts
    ? DAY_PHASE_LABELS[lang][ts.phase]
    : hud.timeOfDayLabel.split(' · ')[1] ?? '';
  const isNightClock = ts ? ts.sunElevation < 0 : false;
  const dayCount = ts?.dayCount ?? 1;
  const dayDurationSec = ts?.fullDayDurationSeconds ?? 360;
  const timeScale = ts?.timeScale ?? 1;
  const timePaused = ts?.paused ?? false;

  const ws = hud.weatherSnapshot;
  const weatherState: WeatherState = ws?.currentState ?? 'clear';
  const weatherTarget: WeatherState = ws?.targetState ?? weatherState;
  const weatherTransitioning = ws ? ws.transitionProgress < 0.99 : false;
  const weatherLabel = WEATHER_LABELS[lang][weatherState];
  const weatherTargetLabel = WEATHER_LABELS[lang][weatherTarget];
  const windSpeedKmh = ws?.windSpeedKmh ?? 14;
  const weatherDynamic = ws?.dynamicEnabled ?? true;
  const weatherTransitionSec = ws?.transitionDurationSeconds ?? 14;
  const weatherQuality: WeatherQuality = ws?.quality ?? 'medium';

  if (!showHud) {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none mobile-hud-safe">
        {showFps && (
          <div
            data-testid="hud-fps-counter"
            dir="ltr"
            className="absolute px-2.5 py-1 rounded-lg bg-[#0d1712]/80 border border-white/12 font-mono-num text-[11px] font-semibold text-[#9ee8ae]"
            style={{
              top: 'max(12px, env(safe-area-inset-top, 0px))',
              left: 'max(12px, env(safe-area-inset-left, 0px))',
            }}
          >
            {Math.round(fps)} FPS
          </div>
        )}
        {showBiomeDebug && (
          <div
            data-testid="hud-biome-debug"
            dir={isRtl ? 'rtl' : 'ltr'}
            className="absolute px-3 py-1 rounded-lg bg-[#0d1712]/88 border border-[#e5a93c]/45 font-mono-num text-[11px] font-semibold text-[#f5ecd3] whitespace-nowrap"
            style={{
              top: 'max(12px, env(safe-area-inset-top, 0px))',
              left: '50%',
              transform: 'translateX(-50%)',
            }}
          >
            {t.biomeDebugPrefix}: {biomeLabel.toUpperCase()} · {hud.biomeMaterialId ?? 'unknown'}
          </div>
        )}
        {!showMobileControls && (
          <button
            type="button"
            onClick={onPause}
            aria-label={t.controlsPause}
            className="pointer-events-auto absolute p-2.5 rounded-xl bg-[#0d1712]/78 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] cursor-pointer"
            style={{
              top: 'max(14px, env(safe-area-inset-top, 0px))',
              right: 'max(14px, env(safe-area-inset-right, 0px))',
            }}
          >
            <Pause className="w-4 h-4" />
          </button>
        )}
        {worldNotice && (
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#0d1712]/90 border border-[#e5a93c]/45 text-xs sm:text-sm font-medium text-[#f6f3e8] text-center max-w-[84vw] shadow-lg"
            style={{ top: 'max(68px, calc(env(safe-area-inset-top, 0px) + 8.5vh))' }}
            role="status"
          >
            {worldNotice}
          </div>
        )}
        {hud.isSleeping && (
          <div
            data-testid="sleep-transition-overlay"
            className="fixed inset-0 z-50 bg-[#040705] flex items-center justify-center pointer-events-auto"
            style={{
              opacity: Math.min(
                1,
                Math.sin(Math.max(0, Math.min(1, hud.sleepProgress ?? 0)) * Math.PI) * 1.45,
              ),
            }}
          >
            <div dir={isRtl ? 'rtl' : 'ltr'} className="px-6 py-3 text-center select-none">
              <Moon className="w-8 h-8 text-[#92b4ed] mx-auto mb-3 animate-pulse" />
              <p className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#eef3ed]">
                {t.sleepTransitionLabel}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-20 pointer-events-none mobile-hud-safe transition-opacity duration-150 ${
        customizeMode ? 'opacity-30 [&_*]:!pointer-events-none' : 'opacity-100'
      }`}
    >
      {showFps && (
        <div
          data-testid="hud-fps-counter"
          dir="ltr"
          className="absolute px-2.5 py-1 rounded-lg bg-[#0d1712]/80 border border-white/12 font-mono-num text-[11px] font-semibold text-[#9ee8ae]"
          style={{
            top: 'max(12px, env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
          }}
        >
          {Math.round(fps)} FPS
        </div>
      )}
      {showBiomeDebug && (
        <div
          data-testid="hud-biome-debug"
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute px-3 py-1 rounded-lg bg-[#0d1712]/88 border border-[#e5a93c]/45 font-mono-num text-[11px] font-semibold text-[#f5ecd3] whitespace-nowrap"
          style={{
            top: showFps
              ? 'max(42px, calc(env(safe-area-inset-top, 0px) + 30px))'
              : 'max(12px, env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
          }}
        >
          {t.biomeDebugPrefix}: {biomeLabel.toUpperCase()} · {hud.biomeMaterialId ?? 'unknown'}
        </div>
      )}
      {/* Top-Left Shared Container: Left HUD Panel + Attached Room Chat & Team Buttons */}
      <div
        ref={leftContainerRef}
        data-testid="hud-left-container"
        className="absolute flex flex-col items-start gap-2 pointer-events-none"
        style={{
          top: isPortraitMobile
            ? 'max(10px, env(safe-area-inset-top, 0px))'
            : 'max(12px, calc(env(safe-area-inset-top, 0px) + 1.5vh))',
          left: isPortraitMobile
            ? 'max(10px, env(safe-area-inset-left, 0px))'
            : showMobileControls
              ? 'max(10px, calc(env(safe-area-inset-left, 0px) + 1.5vw))'
              : 'max(12px, calc(env(safe-area-inset-left, 0px) + 2vw))',
          maxHeight: showMobileControls && leftHudMobileBounds
            ? `${leftHudMobileBounds.maxHeightPx}px`
            : 'calc(100vh - 32px)',
        }}
      >
      {/* Top-Left: Health & Stamina Cluster (+ Compact Quest & Level) */}
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        data-testid="hud-vitals-card"
        onPointerDown={showMobileControls ? (e) => e.stopPropagation() : undefined}
        onTouchStart={showMobileControls ? (e) => e.stopPropagation() : undefined}
        onTouchMove={showMobileControls ? (e) => e.stopPropagation() : undefined}
        className={`mobile-top-hud-card min-h-0 flex flex-col overflow-hidden transition-[max-height,width] duration-150 ease-out ${
          showMobileControls
            ? isMobileMinimized
              ? 'pointer-events-auto shrink-0 gap-1 px-2.5 py-1.5 w-[min(168px,46vw)]'
              : isPortraitMobile
                ? 'pointer-events-auto gap-1 p-2 w-[min(204px,50vw)]'
                : 'pointer-events-auto gap-1.5 p-2.5 w-[min(220px,42vw)]'
            : 'gap-1.5 sm:gap-2 p-2.5 sm:p-3.5 w-40 sm:w-60'
        } rounded-xl bg-[#0d1712]/82 border border-white/12`}
      >
        {/* Mobile Compact / Expand Toggle Header */}
        {showMobileControls && isMobileMinimized && (
          <button
            type="button"
            data-testid="hud-panel-toggle"
            onClick={toggleHudPanelCollapsed}
            aria-expanded={false}
            aria-label={hudExpandAria}
            className="w-full text-start flex flex-col gap-1 cursor-pointer select-none focus:outline-none"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-display font-bold tracking-wide text-[#cfe0d2]">
              <span>{hudToggleLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num font-semibold text-[#f5f8f2]">
              <span className="inline-flex items-center gap-1">
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M8 14s-5.5-3.4-5.5-7.4C2.5 4.4 4.1 3 5.9 3c1 0 1.7.5 2.1 1.1C8.4 3.5 9.1 3 10.1 3c1.8 0 3.4 1.4 3.4 3.6C13.5 10.6 8 14 8 14Z"
                    fill="#e05a47"
                  />
                </svg>
                {hud.health}
              </span>
              <span
                className={`inline-flex items-center gap-1 ${
                  isInfiniteStamina ? 'text-[#7dd3fc]' : 'text-[#f5f8f2]'
                }`}
                dir="ltr"
              >
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M9.2 1.5L3.5 9h4.2l-.9 5.5L12.5 7H8.3l.9-5.5Z"
                    fill={isInfiniteStamina ? '#38bdf8' : '#e6b34d'}
                  />
                </svg>
                {isInfiniteStamina ? '∞' : hud.stamina}
              </span>
            </div>
          </button>
        )}

        {showMobileControls && !isMobileMinimized && (
          <button
            type="button"
            data-testid="hud-panel-toggle"
            onClick={toggleHudPanelCollapsed}
            aria-expanded={true}
            aria-label={hudCollapseAria}
            className="shrink-0 w-full flex items-center justify-between gap-2 pb-1 mb-0.5 border-b border-white/10 text-[10px] font-display font-bold tracking-wide text-[#cfe0d2] cursor-pointer select-none focus:outline-none"
          >
            <span>{hudToggleLabel}</span>
            <ChevronUp className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
          </button>
        )}

        {/* Full HUD Content (Always shown on Desktop; Scrollable inside joystick-safe bounds when expanded on Mobile) */}
        {(!showMobileControls || !isMobileMinimized) && (
          <div
            data-testid="hud-vitals-scroll"
            className={`hud-panel-scroll flex-1 min-h-0 flex flex-col ${
              isPortraitMobile
                ? 'gap-1'
                : showMobileControls
                  ? 'gap-1.5 pe-0.5'
                  : 'gap-1.5 sm:gap-2'
            }`}
          >
        {/* Health */}
        <div>
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-[#e9efe6] mb-0.5 sm:mb-1">
            <span className="inline-flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 14s-5.5-3.4-5.5-7.4C2.5 4.4 4.1 3 5.9 3c1 0 1.7.5 2.1 1.1C8.4 3.5 9.1 3 10.1 3c1.8 0 3.4 1.4 3.4 3.6C13.5 10.6 8 14 8 14Z"
                  fill="#e05a47"
                />
              </svg>
              {t.health}
            </span>
            <span className="font-mono-num text-[#f5f8f2]">
              {hud.health}/{hud.maxHealth}
            </span>
          </div>
          <div className="h-1.5 sm:h-2 rounded-full bg-[#1a2a21] overflow-hidden">
            <div
              className="h-full bg-[#df5c48] transition-[width] duration-150 ease-out"
              style={{ width: `${healthPct}%` }}
            />
          </div>
        </div>

        {/* Stamina */}
        <div>
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-[#e9efe6] mb-0.5 sm:mb-1">
            <span className="inline-flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M9.2 1.5L3.5 9h4.2l-.9 5.5L12.5 7H8.3l.9-5.5Z"
                  fill={isInfiniteStamina ? '#38bdf8' : '#e6b34d'}
                />
              </svg>
              {t.stamina}
            </span>
            <span
              data-testid="hud-stamina-value"
              className={`font-mono-num ${
                isInfiniteStamina ? 'text-[#7dd3fc] font-bold text-xs sm:text-sm leading-none' : 'text-[#f5f8f2]'
              }`}
              dir="ltr"
            >
              {isInfiniteStamina ? '∞' : `${hud.stamina} / ${hud.maxStamina}`}
            </span>
          </div>
          <div className="h-1.5 sm:h-2 rounded-full bg-[#1a2a21] overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ease-out ${
                isInfiniteStamina
                  ? 'bg-gradient-to-r from-[#e6b34d] via-[#7fe094] to-[#38bdf8]'
                  : 'bg-[#e6b34d]'
              }`}
              style={{ width: `${staminaPct}%` }}
            />
          </div>
        </div>

        {/* Movement state indicator (Landscape / Desktop; Portrait keeps top-left compact for Mini-Map space) */}
        {!isPortraitMobile && (
          <div className="pt-1 border-t border-white/10 text-[10px] sm:text-[11px] text-[#c5d4c1] flex items-center justify-between gap-2">
            <span className="capitalize font-medium text-[#e9efe6]">
              {hud.inWater ? `${moveLabel} · ${t.waterSuffix}` : moveLabel}
            </span>
            {showMobileControls ? (
              <span className="font-mono-num" dir="ltr">
                {hud.x.toFixed(0)}, {hud.y.toFixed(0)}, {hud.z.toFixed(0)}
              </span>
            ) : (
              <span className="font-mono-num text-[#a3b7a7]" dir="ltr">
                {hud.speed.toFixed(1)} m/s
              </span>
            )}
          </div>
        )}

        {/* Landscape Mobile Biome, Clock & Weather Strip (Portrait shows these cleanly inside Top-Right Mini-Map card) */}
        {showMobileControls && !isPortrait && (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              data-testid="clock-hud-mobile"
              onClick={() => {
                setWeatherMenuOpen(false);
                setTimeMenuOpen((o) => !o);
              }}
              className="pointer-events-auto text-start text-[10px] text-[#dce7dd] leading-tight truncate flex items-center gap-1 cursor-pointer"
            >
              {isNightClock ? (
                <Moon className="w-3 h-3 text-[#92b4ed] shrink-0" />
              ) : (
                <Sun className="w-3 h-3 text-[#f2c464] shrink-0" />
              )}
              <span className="font-mono-num font-semibold">{formattedClock}</span>
              <span className="text-[#a3b7a7] truncate">
                · {t.dayLabel} {dayCount} · {biomeLabel}
              </span>
            </button>

            <button
              type="button"
              data-testid="weather-hud-mobile"
              onClick={() => {
                setTimeMenuOpen(false);
                setWeatherMenuOpen((o) => !o);
              }}
              className="pointer-events-auto text-start text-[10px] text-[#dce7dd] leading-tight truncate flex items-center gap-1 cursor-pointer"
            >
              <WeatherGlyph state={weatherState} className="w-3 h-3 shrink-0" />
              <span className="font-semibold">{weatherLabel}</span>
              <span className="text-[#a3b7a7] font-mono-num truncate">
                · {windSpeedKmh} km/h
              </span>
            </button>
          </div>
        )}

        {/* Compact Level / Coins Strip */}
        <div className="pt-1 border-t border-white/10 text-[10px] sm:text-[11px] text-[#dce7dd] flex items-center justify-between gap-2">
          <span className="font-semibold truncate">
            {t.levelShort}
            {hud.level}{' '}
            {!isPortraitMobile && (
              <span className="font-mono-num text-[#a3b7a7]">
                ({hud.xp}/{hud.xpToNextLevel} {t.xpShort})
              </span>
            )}
          </span>
          <span className="inline-flex items-center gap-1 font-mono-num text-[#f2c464] shrink-0">
            <Coins className="w-3 h-3" />
            {hud.coins}
          </span>
        </div>

        {/* Tracked Quest HUD */}
        {hud.trackedQuest && (
          <button
            type="button"
            onClick={onOpenQuestJournal}
            data-testid="quest-tracker-hud"
            className="pointer-events-auto mt-0.5 pt-1 border-t border-white/12 text-start hover:opacity-95 cursor-pointer"
            title={t.questJournal}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold text-[#e5a93c]">
              <span className="inline-flex items-center gap-1 truncate">
                <ScrollText className="w-3 h-3 shrink-0" />
                <span className="truncate">{hud.trackedQuest.title}</span>
              </span>
              {hud.trackedQuest.status === 'ready' && (
                <CheckCircle2 className="w-3 h-3 text-[#7fe094] shrink-0" />
              )}
            </div>
            <p
              className={`mobile-quest-objective text-[10px] sm:text-[11px] text-[#dde7dd] mt-0.5 leading-snug ${
                isPortraitMobile ? 'line-clamp-1' : ''
              }`}
            >
              {hud.trackedQuest.currentObjectiveText}
            </p>
          </button>
        )}

        {/* Multiplayer Party & Active Co-op Objective Strip */}
        {isMultiplayer && partyState?.party && (
          <button
            type="button"
            onClick={onOpenParty}
            data-testid="hud-party-strip"
            className="pointer-events-auto mt-0.5 pt-1.5 border-t border-white/12 text-start hover:opacity-95 cursor-pointer space-y-1"
            title={t.partyTitle}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[#9ef0b0]">
              <span className="inline-flex items-center gap-1 truncate">
                <Users className="w-3 h-3 shrink-0" />
                <span>{t.partyBtnLabel}</span>
              </span>
              <span dir="ltr" className="font-mono-num text-[#c7d6c8]">
                {partyState.party.members.length}/{partyState.party.maxMembers}
              </span>
            </div>

            <div className="space-y-1">
              {partyState.party.members.slice(0, 4).map((member) => {
                const pin = mapData?.players?.find((pl) => pl.id === member.playerId);
                const maxHp = Math.max(1, member.maxHealth || 100);
                const hpPct = Math.max(0, Math.min(100, (member.health / maxHp) * 100));
                return (
                  <div key={member.playerId} className="flex items-center gap-1.5 text-[10px]">
                    <span
                      dir="ltr"
                      className="px-1 rounded text-[8px] font-mono-num font-extrabold text-[#0b130e] shrink-0"
                      style={{ backgroundColor: member.markerColor }}
                    >
                      P{member.markerIndex + 1}
                    </span>
                    <span className="truncate text-[#f1f5ee] flex-1">
                      {member.displayName}
                    </span>
                    {!isPortraitMobile && (
                      <div className="w-10 h-1 rounded-full bg-[#1a2a21] overflow-hidden shrink-0">
                        <div
                          className="h-full bg-[#e05a47]"
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                    )}
                    {pin && typeof pin.distanceMeters === 'number' && (
                      <span dir="ltr" className="font-mono-num text-[9px] text-[#7dd3fc] shrink-0">
                        {Math.round(pin.distanceMeters)}m
                        {pin.directionLabel ? ` ${pin.directionLabel}` : ''}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {partyState.party.activeObjective?.status === 'active' && (
              <div
                data-testid="hud-coop-objective"
                className="pt-1 border-t border-white/10 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[#e5a93c]">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Target className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {partyState.party.activeObjective.title}
                    </span>
                  </span>
                  <span dir="ltr" className="font-mono-num text-[#9ef0b0] shrink-0">
                    {partyState.party.activeObjective.progress}/
                    {partyState.party.activeObjective.targetCount}
                  </span>
                </div>
                <div className="h-1 rounded-full bg-[#1a2a21] overflow-hidden">
                  <div
                    className="h-full bg-[#7fe094]"
                    style={{
                      width: `${Math.min(
                        100,
                        (partyState.party.activeObjective.progress /
                          Math.max(1, partyState.party.activeObjective.targetCount)) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </button>
        )}
          </div>
        )}
      </div>

      {/* Compact Mobile Multiplayer Chat & Party Buttons (Directly below Left HUD Panel) */}
      {isMultiplayer && showMobileControls && (onOpenChat || onOpenParty) && (
        <div
          data-testid="hud-left-social-buttons"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="pointer-events-auto shrink-0 flex items-center gap-1.5"
        >
          {onOpenChat && (
            <button
              type="button"
              onClick={onOpenChat}
              data-testid="mobile-btn-chat"
              className="px-3 py-2 rounded-xl bg-[#0d1712]/88 border border-[#e5a93c]/45 text-[#f2f6ef] inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              aria-label={t.mpRoomChatOpenBtn}
            >
              <MessageSquare className="w-4 h-4 text-[#e5a93c]" />
              <span className="text-[11px] font-display font-bold">{t.mpRoomChatTitle}</span>
              {unreadChatCount > 0 && (
                <span
                  dir="ltr"
                  className="min-w-[16px] h-4 px-1 rounded-full bg-[#e5a93c] text-[#111914] font-mono-num text-[10px] font-bold flex items-center justify-center"
                >
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </button>
          )}
          {onOpenParty && (
            <button
              type="button"
              onClick={onOpenParty}
              data-testid="mobile-btn-party"
              className="px-3 py-2 rounded-xl bg-[#0d1712]/88 border border-[#7fe094]/45 text-[#f2f6ef] inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              aria-label={t.partyTitle}
            >
              <Users className="w-4 h-4 text-[#7fe094]" />
              <span className="text-[11px] font-display font-bold">{t.partyBtnLabel}</span>
              {(partyState?.pendingInvites.length ?? 0) > 0 && (
                <span
                  dir="ltr"
                  className="min-w-[16px] h-4 px-1 rounded-full bg-[#e5a93c] text-[#111914] font-mono-num text-[10px] font-bold flex items-center justify-center"
                >
                  {partyState!.pendingInvites.length}
                </span>
              )}
            </button>
          )}
        </div>
      )}

      {/* Compact Controller <-> Touch Controls Quick Toggle on Mobile HUD */}
      {showMobileControls &&
        controllerSnapshot?.anyControllerConnected &&
        onToggleHideTouchWithController && (
          <button
            type="button"
            data-testid="hud-toggle-touch-controls"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={onToggleHideTouchWithController}
            className="pointer-events-auto self-start px-2.5 py-1.5 rounded-xl bg-[#0d1712]/88 hover:bg-[#192a21] border border-[#e5a93c]/50 text-[#f3f7f0] inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
            aria-label={t.hideTouchControlsBtn}
            title={t.hideTouchControlsBtn}
          >
            <Gamepad2 className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
            <span className="text-[11px] font-semibold whitespace-nowrap">
              {t.hideTouchControlsBtn}
            </span>
          </button>
        )}
      </div>

      {/* Top-Right Portrait Mini-Map + Biome/Clock/Weather Card */}
      {isPortraitMobile && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          data-testid="portrait-minimap-card"
          className="absolute w-[min(156px,43vw)] p-2 rounded-xl bg-[#0d1712]/84 border border-white/14 shadow-lg flex flex-col gap-1.5"
          style={{
            top: 'max(10px, env(safe-area-inset-top, 0px))',
            right: 'max(10px, env(safe-area-inset-right, 0px))',
          }}
        >
          <div className="flex items-center gap-2">
            <MiniMapWidget
              playerX={hud.x}
              playerZ={hud.z}
              headingDeg={hud.headingDeg}
              mapManager={mapManager}
              mapData={mapData}
              waypoint={waypoint}
              rotateWithPlayer={miniMapRotate}
              showPartyMembersOnMap={showPartyMembersOnMap}
              lang={lang}
              sizePx={52}
              radiusMeters={190}
              circular
              showWaypointPill={false}
              testId="portrait-minimap"
              onOpenMap={onOpenMap}
            />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold text-[#f3f7f0] truncate">
                {cardinal} · {biomeLabel}
              </div>
              <div
                dir="ltr"
                className="font-mono-num text-[9px] text-[#a3b7a7] truncate"
              >
                {hud.x.toFixed(0)}, {hud.z.toFixed(0)}
              </div>
              <div className="text-[9px] font-medium text-[#e5a93c] capitalize truncate">
                {hud.inWater ? `${moveLabel} · ${t.waterSuffix}` : moveLabel}
              </div>
              {waypoint && (
                <div
                  dir="ltr"
                  className="text-[9px] font-mono-num text-[#7dd3fc] truncate"
                >
                  ◆ {Math.round(Math.hypot(waypoint.x - hud.x, waypoint.z - hud.z))}m
                </div>
              )}
            </div>
          </div>

          <div className="pt-1 border-t border-white/10 flex items-center justify-between gap-1 text-[10px]">
            <button
              type="button"
              data-testid="clock-hud-mobile"
              onClick={() => {
                setWeatherMenuOpen(false);
                setTimeMenuOpen((o) => !o);
              }}
              className="pointer-events-auto inline-flex items-center gap-1 text-[#dce7dd] truncate cursor-pointer"
            >
              {isNightClock ? (
                <Moon className="w-3 h-3 text-[#92b4ed] shrink-0" />
              ) : (
                <Sun className="w-3 h-3 text-[#f2c464] shrink-0" />
              )}
              <span className="font-mono-num font-semibold">{formattedClock}</span>
            </button>

            <button
              type="button"
              data-testid="weather-hud-mobile"
              onClick={() => {
                setTimeMenuOpen(false);
                setWeatherMenuOpen((o) => !o);
              }}
              className="pointer-events-auto inline-flex items-center gap-1 text-[#dce7dd] truncate cursor-pointer"
            >
              <WeatherGlyph state={weatherState} className="w-3 h-3 shrink-0" />
              <span className="truncate">{weatherLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Landscape Mobile Mini-Map (Below top-right utility buttons, safely above Interact/Action cluster) */}
      {showMobileControls && !isPortrait && (
        <div
          className="absolute"
          style={{
            top: 'max(58px, calc(env(safe-area-inset-top, 0px) + 54px))',
            right: 'max(10px, env(safe-area-inset-right, 0px))',
          }}
        >
          <MiniMapWidget
            playerX={hud.x}
            playerZ={hud.z}
            headingDeg={hud.headingDeg}
            mapManager={mapManager}
            mapData={mapData}
            waypoint={waypoint}
            rotateWithPlayer={miniMapRotate}
            showPartyMembersOnMap={showPartyMembersOnMap}
            lang={lang}
            sizePx={80}
            radiusMeters={195}
            testId="landscape-minimap"
            onOpenMap={onOpenMap}
          />
        </div>
      )}

      {/* Top-Right Desktop Clock, Coordinates & Quick Controls */}
      {!showMobileControls && (
        <div
          className="absolute flex flex-col items-end gap-2"
          style={{
            top: 'max(14px, env(safe-area-inset-top, 0px))',
            right: 'max(14px, env(safe-area-inset-right, 0px))',
          }}
        >
          <div className="flex items-start gap-2">
            {/* Weather UI Button */}
            <button
              type="button"
              data-testid="weather-hud"
              onClick={() => {
                setTimeMenuOpen(false);
                setWeatherMenuOpen((o) => !o);
              }}
              dir={isRtl ? 'rtl' : 'ltr'}
              className="pointer-events-auto px-3 py-2 rounded-xl bg-[#0d1712]/84 hover:bg-[#15241c] border border-white/14 text-start transition-colors cursor-pointer"
              title={t.weatherControlsTitle}
            >
              <div className="flex items-center gap-2">
                <WeatherGlyph state={weatherState} className="w-4 h-4 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold text-[#f3f7f0] leading-none whitespace-nowrap">
                  {weatherLabel}
                </span>
              </div>
              <div className="mt-1 text-[10px] text-[#a3b7a7] whitespace-nowrap flex items-center gap-1">
                <Wind className="w-2.5 h-2.5 shrink-0" />
                <span className="font-mono-num" dir="ltr">
                  {windSpeedKmh} km/h
                </span>
                {weatherTransitioning && weatherTarget !== weatherState && (
                  <span className="text-[#e5a93c]">→ {weatherTargetLabel}</span>
                )}
              </div>
            </button>

            {/* Clock UI Button */}
            <button
              type="button"
              data-testid="clock-hud"
              onClick={() => {
                setWeatherMenuOpen(false);
                setTimeMenuOpen((o) => !o);
              }}
              dir={isRtl ? 'rtl' : 'ltr'}
              className="pointer-events-auto px-3 py-2 rounded-xl bg-[#0d1712]/84 hover:bg-[#15241c] border border-white/14 text-start transition-colors cursor-pointer"
              title={t.timeControlsTitle}
            >
              <div className="flex items-center gap-2">
                {isNightClock ? (
                  <Moon className="w-4 h-4 text-[#92b4ed] shrink-0" />
                ) : (
                  <Sun className="w-4 h-4 text-[#f2c464] shrink-0" />
                )}
                <span className="font-mono-num text-sm font-bold text-[#f3f7f0] leading-none">
                  {formattedClock}
                </span>
                {timePaused && (
                  <span className="text-[10px] font-medium text-[#e5a93c]">
                    {t.pausedTag}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[10px] text-[#a3b7a7] whitespace-nowrap">
                {t.dayLabel} {dayCount} · {phaseText}
              </div>
            </button>

            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              className="px-3.5 py-2 rounded-xl bg-[#0d1712]/82 border border-white/12 text-end"
            >
              <div className="text-[11px] font-medium text-[#a3b7a7] mb-0.5">
                {biomeLabel} · {cardinal} ({hud.headingDeg}°)
              </div>
              <div
                dir="ltr"
                className="font-mono-num text-xs sm:text-sm font-semibold text-[#f3f7f0] flex items-center justify-end gap-2.5"
              >
                <span>X {hud.x.toFixed(1)}</span>
                <span className="text-white/25">/</span>
                <span>Y {hud.y.toFixed(1)}</span>
                <span className="text-white/25">/</span>
                <span>Z {hud.z.toFixed(1)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenQuestJournal}
              className="pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
              aria-label={t.questJournal}
              title={t.questJournal}
              data-testid="desktop-btn-quests"
            >
              <ScrollText className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenInventory}
              className="pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
              aria-label={t.explorerPack}
              title={t.explorerPack}
            >
              <Backpack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenMap}
              className="pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
              aria-label={t.worldMap}
              title={t.worldMap}
            >
              <MapIcon className="w-4 h-4" />
            </button>

            {onToggleBuildMode && (
              <button
                type="button"
                onClick={onToggleBuildMode}
                data-testid="desktop-btn-build"
                className={`pointer-events-auto px-2.5 py-2.5 rounded-xl border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  hud.buildMode?.active
                    ? 'bg-[#253b2c] border-[#e5a93c]/85 text-[#f6d37a]'
                    : 'bg-[#0d1712]/82 border-white/12 text-[#e8efe5] hover:bg-[#192a21]'
                }`}
                aria-label={t.buildModeBtn}
                title={`${t.buildModeBtn} (B)`}
              >
                <Hammer className="w-4 h-4 text-[#e5a93c]" />
                <span className="text-[11px] font-semibold hidden lg:inline">
                  {t.buildModeBtn}
                </span>
              </button>
            )}

            {onOpenStructureManage && hud.nearbyPlayerStructureId && !hud.buildMode?.active && (
              <button
                type="button"
                onClick={onOpenStructureManage}
                data-testid="desktop-btn-manage-structure"
                className="pointer-events-auto px-2.5 py-2.5 rounded-xl bg-[#16271e]/90 border border-[#7fe094]/50 text-[#d9f7e3] hover:bg-[#20382b] transition-colors cursor-pointer inline-flex items-center gap-1.5"
                aria-label={t.buildManageBtn}
                title={`${t.buildManageBtn} (G)`}
              >
                <Wrench className="w-4 h-4 text-[#7fe094]" />
                <span className="text-[11px] font-semibold hidden lg:inline">
                  {t.buildManageBtn}
                </span>
              </button>
            )}

            {isMultiplayer && onOpenParty && (
              <button
                type="button"
                onClick={onOpenParty}
                data-testid="hud-party-btn"
                className="relative pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-[#7fe094]/35 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
                aria-label={t.partyTitle}
                title={`${t.partyTitle} (O)`}
              >
                <Users className="w-4 h-4 text-[#7fe094]" />
                {(partyState?.pendingInvites.length ?? 0) > 0 && (
                  <span
                    data-testid="hud-party-invite-badge"
                    dir="ltr"
                    className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e5a93c] text-[#111914] font-mono-num text-[10px] font-bold flex items-center justify-center"
                  >
                    {partyState!.pendingInvites.length}
                  </span>
                )}
              </button>
            )}

            {isMultiplayer && onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                data-testid="desktop-btn-chat"
                className="relative pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-[#e5a93c]/35 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
                aria-label={t.mpRoomChatOpenBtn}
                title={t.mpRoomChatOpenBtn}
              >
                <MessageSquare className="w-4 h-4 text-[#e5a93c]" />
                {unreadChatCount > 0 && (
                  <span
                    data-testid="hud-chat-unread-badge"
                    dir="ltr"
                    className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e5a93c] text-[#111914] font-mono-num text-[10px] font-bold flex items-center justify-center"
                  >
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}

            {onCycleCameraPerspective && (
              <button
                type="button"
                onClick={onCycleCameraPerspective}
                className="pointer-events-auto px-2.5 py-2.5 rounded-xl bg-[#0d1712]/82 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer inline-flex items-center gap-1"
                aria-label={t.btnCameraLabel}
                title={`${t.btnCameraLabel} (V)`}
                data-testid="desktop-btn-camera"
              >
                <Camera className="w-4 h-4 text-[#e5a93c]" />
                <span className="font-mono-num text-[11px] font-bold leading-none">
                  {hud.cameraPerspective === 'first-person'
                    ? t.perspectiveShort1p
                    : hud.cameraPerspective === 'second-person'
                      ? t.perspectiveShort2p
                      : t.perspectiveShort3p}
                </span>
              </button>
            )}

            {controllerSnapshot?.anyControllerConnected &&
              canToggleTouchControlsWithController &&
              onToggleHideTouchWithController && (
                <button
                  type="button"
                  data-testid="hud-toggle-touch-controls"
                  onClick={onToggleHideTouchWithController}
                  className="pointer-events-auto px-2.5 py-2.5 rounded-xl bg-[#0d1712]/82 border border-[#e5a93c]/45 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer inline-flex items-center gap-1.5"
                  aria-label={
                    hideTouchWithController
                      ? t.showTouchControlsBtn
                      : t.hideTouchControlsBtn
                  }
                  title={
                    hideTouchWithController
                      ? t.showTouchControlsBtn
                      : t.hideTouchControlsBtn
                  }
                >
                  <Gamepad2 className="w-4 h-4 text-[#e5a93c]" />
                  <span className="text-[11px] font-semibold hidden xl:inline whitespace-nowrap">
                    {hideTouchWithController
                      ? t.showTouchControlsBtn
                      : t.hideTouchControlsBtn}
                  </span>
                </button>
              )}

            <button
              type="button"
              onClick={onToggleMute}
              className="pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
              aria-label={muted ? t.soundOff : t.soundOn}
              title={muted ? t.soundOff : t.soundOn}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onPause}
              className="pointer-events-auto p-2.5 rounded-xl bg-[#0d1712]/82 border border-white/12 text-[#e8efe5] hover:bg-[#192a21] transition-colors cursor-pointer"
              aria-label={t.controlsPause}
              title={t.controlsPause}
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Desktop Interactive Mini-Map */}
          <MiniMapWidget
            playerX={hud.x}
            playerZ={hud.z}
            headingDeg={hud.headingDeg}
            mapManager={mapManager}
            mapData={mapData}
            waypoint={waypoint}
            rotateWithPlayer={miniMapRotate}
            showPartyMembersOnMap={showPartyMembersOnMap}
            lang={lang}
            sizePx={116}
            radiusMeters={210}
            testId="desktop-minimap"
            onOpenMap={onOpenMap}
          />
        </div>
      )}

      {/* Configurable Day/Night Cycle Time Popover */}
      {timeMenuOpen && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          data-testid="time-controls-popover"
          className="pointer-events-auto z-30 absolute w-72 max-w-[calc(100vw-24px)] p-3.5 rounded-xl bg-[#0d1712]/94 border border-white/16 shadow-2xl text-[#f1f5ee]"
          style={
            isPortraitMobile
              ? {
                  top: 'max(116px, calc(env(safe-area-inset-top, 0px) + 108px))',
                  right: 'max(10px, env(safe-area-inset-right, 0px))',
                }
              : showMobileControls
                ? {
                    top: 'max(96px, calc(env(safe-area-inset-top, 0px) + 12vh))',
                    left: 'max(12px, env(safe-area-inset-left, 0px))',
                  }
                : {
                    top: 'max(74px, calc(env(safe-area-inset-top, 0px) + 64px))',
                    right: 'max(14px, env(safe-area-inset-right, 0px))',
                  }
          }
        >
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold text-[#f3f7f0]">
              {t.timeControlsTitle}
            </span>
            <button
              type="button"
              data-testid="time-pause-toggle"
              onClick={() => onToggleTimePaused?.(!timePaused)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#18281f] hover:bg-[#21362a] border border-white/12 text-[11px] font-medium text-[#e5a93c] cursor-pointer"
            >
              {timePaused ? (
                <>
                  <Play className="w-3 h-3" />
                  <span>{t.resumeTimeLabel}</span>
                </>
              ) : (
                <>
                  <Pause className="w-3 h-3" />
                  <span>{t.pauseTimeLabel}</span>
                </>
              )}
            </button>
          </div>

          {/* Key Time Presets */}
          <div className="grid grid-cols-2 gap-1.5 mb-3">
            <button
              type="button"
              data-testid="time-preset-sunrise"
              onClick={() => onJumpToTimePreset?.('sunrise')}
              className="px-2 py-1.5 rounded-lg bg-[#15241c] hover:bg-[#1f3429] border border-white/10 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Sunrise className="w-3.5 h-3.5 text-[#f29f66] shrink-0" />
              <span className="truncate">{t.presetSunrise}</span>
            </button>
            <button
              type="button"
              data-testid="time-preset-noon"
              onClick={() => onJumpToTimePreset?.('noon')}
              className="px-2 py-1.5 rounded-lg bg-[#15241c] hover:bg-[#1f3429] border border-white/10 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5 text-[#f2c464] shrink-0" />
              <span className="truncate">{t.presetNoon}</span>
            </button>
            <button
              type="button"
              data-testid="time-preset-sunset"
              onClick={() => onJumpToTimePreset?.('sunset')}
              className="px-2 py-1.5 rounded-lg bg-[#15241c] hover:bg-[#1f3429] border border-white/10 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Sunset className="w-3.5 h-3.5 text-[#eb7844] shrink-0" />
              <span className="truncate">{t.presetSunset}</span>
            </button>
            <button
              type="button"
              data-testid="time-preset-midnight"
              onClick={() => onJumpToTimePreset?.('midnight')}
              className="px-2 py-1.5 rounded-lg bg-[#15241c] hover:bg-[#1f3429] border border-white/10 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Moon className="w-3.5 h-3.5 text-[#92b4ed] shrink-0" />
              <span className="truncate">{t.presetMidnight}</span>
            </button>
          </div>

          {/* Time Speed */}
          <div className="mb-3">
            <div className="text-[11px] text-[#a3b7a7] mb-1">{t.timeSpeedLabel}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[1, 5, 20].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onSetTimeScale?.(spd)}
                  className={`py-1 rounded-md border text-[11px] font-mono-num font-semibold cursor-pointer ${
                    timeScale === spd
                      ? 'bg-[#22392c] border-[#e5a93c]/80 text-[#ffffff]'
                      : 'bg-[#14221a] border-white/10 text-[#b7c8b8] hover:bg-[#1b2e23]'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          {/* Configurable Full Day Duration */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#cddacb] mb-1">
              <span>{t.dayLengthLabel}</span>
              <span className="font-mono-num text-[#f3f7f0]" dir="ltr">
                {dayDurationSec >= 120
                  ? `${Math.round(dayDurationSec / 60)}${t.minutesShort}`
                  : `${dayDurationSec}${t.secondsShort}`}
              </span>
            </div>
            <input
              type="range"
              min={60}
              max={1200}
              step={30}
              value={dayDurationSec}
              onChange={(e) => onSetDayDuration?.(parseInt(e.target.value, 10))}
              className="w-full accent-[#e5a93c] cursor-pointer"
              data-testid="hud-day-duration-slider"
            />
          </div>
        </div>
      )}

      {/* Configurable Dynamic Weather Popover */}
      {weatherMenuOpen && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          data-testid="weather-controls-popover"
          className="pointer-events-auto z-30 absolute w-76 max-w-[calc(100vw-24px)] p-3.5 rounded-xl bg-[#0d1712]/94 border border-white/16 shadow-2xl text-[#f1f5ee]"
          style={
            isPortraitMobile
              ? {
                  top: 'max(116px, calc(env(safe-area-inset-top, 0px) + 108px))',
                  right: 'max(10px, env(safe-area-inset-right, 0px))',
                }
              : showMobileControls
                ? {
                    top: 'max(116px, calc(env(safe-area-inset-top, 0px) + 14vh))',
                    left: 'max(12px, env(safe-area-inset-left, 0px))',
                  }
                : {
                    top: 'max(74px, calc(env(safe-area-inset-top, 0px) + 64px))',
                    right: 'max(14px, env(safe-area-inset-right, 0px))',
                  }
          }
        >
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold text-[#f3f7f0]">
              {t.weatherControlsTitle}
            </span>
            <button
              type="button"
              data-testid="weather-auto-toggle"
              onClick={() => onSetWeatherDynamic?.(!weatherDynamic)}
              className={`px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                weatherDynamic
                  ? 'bg-[#1c3226] border-[#7fe094]/45 text-[#9ee8ae]'
                  : 'bg-[#18281f] border-white/12 text-[#e5a93c]'
              }`}
            >
              {weatherDynamic ? t.weatherAutoOn : t.weatherAutoOff}
            </button>
          </div>

          {/* 5 Weather States */}
          <div className="grid grid-cols-3 gap-1.5 mb-3">
            {WEATHER_STATES.map((state) => {
              const active = weatherTarget === state;
              return (
                <button
                  key={state}
                  type="button"
                  data-testid={`weather-btn-${state}`}
                  onClick={() => onSetWeatherState?.(state)}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#22392c] border-[#e5a93c]/85 text-[#ffffff]'
                      : 'bg-[#15241c] hover:bg-[#1f3429] border-white/10 text-[#cddacb]'
                  }`}
                >
                  <WeatherGlyph state={state} className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{WEATHER_LABELS[lang][state]}</span>
                </button>
              );
            })}
          </div>

          {weatherTransitioning && (
            <div className="mb-2.5 text-[10px] text-[#e5a93c]">
              {t.weatherTransitioningTo(weatherTargetLabel)}
            </div>
          )}

          {/* Rain Density / Performance Quality */}
          <div className="mb-3">
            <div className="text-[11px] text-[#a3b7a7] mb-1">
              {t.weatherQualityLabel}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['low', 'medium', 'high'] as WeatherQuality[]).map((q) => {
                const label =
                  q === 'low'
                    ? t.weatherQualityLow
                    : q === 'high'
                      ? t.weatherQualityHigh
                      : t.weatherQualityMedium;
                return (
                  <button
                    key={q}
                    type="button"
                    data-testid={`weather-quality-${q}`}
                    onClick={() => onSetWeatherQuality?.(q)}
                    className={`py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                      weatherQuality === q
                        ? 'bg-[#22392c] border-[#e5a93c]/80 text-[#ffffff]'
                        : 'bg-[#14221a] border-white/10 text-[#b7c8b8] hover:bg-[#1b2e23]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Configurable Weather Transition Speed */}
          <div className="mb-3">
            <div className="flex items-center justify-between text-[11px] text-[#cddacb] mb-1">
              <span>{t.weatherTransitionLabel}</span>
              <span className="font-mono-num text-[#f3f7f0]" dir="ltr">
                {weatherTransitionSec}
                {t.secondsShort}
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={40}
              step={2}
              value={weatherTransitionSec}
              onChange={(e) =>
                onSetWeatherTransitionDuration?.(parseInt(e.target.value, 10))
              }
              className="w-full accent-[#e5a93c] cursor-pointer"
              data-testid="hud-weather-transition-slider"
            />
          </div>

          {/* Manual Lightning & Thunder Trigger */}
          <button
            type="button"
            data-testid="weather-lightning-btn"
            onClick={() => onTriggerLightning?.()}
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#192b22] hover:bg-[#22392c] border border-[#92b4ed]/35 text-[11px] font-medium text-[#dce8fa] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-[#92b4ed]" />
            <span>{t.weatherLightningBtn}</span>
          </button>
        </div>
      )}

      {/* Shared Multiplayer Boss Encounter Bar */}
      {hud.activeBoss && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute left-1/2 -translate-x-1/2 w-[min(90vw,26rem)] px-3.5 py-2.5 rounded-xl bg-[#160e10]/92 border border-[#e5a93c]/60 shadow-xl"
          style={
            isPortraitMobile
              ? { top: 'max(136px, calc(env(safe-area-inset-top, 0px) + 130px))' }
              : { top: 'max(14px, env(safe-area-inset-top, 0px))' }
          }
          data-testid="boss-health-hud"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <Crown className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
              <span className="truncate font-display text-xs sm:text-sm font-bold text-[#fef3c7]">
                {isRtl ? hud.activeBoss.nameAr : hud.activeBoss.name}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#3b1c1c] border border-[#e05a47]/50 text-[10px] font-bold text-[#fca5a5] shrink-0">
                {t.bossPhaseLabel(hud.activeBoss.bossPhase ?? 1)}
              </span>
            </div>
            <span dir="ltr" className="font-mono-num text-[11px] font-bold text-[#fde68a] shrink-0">
              {hud.activeBoss.health}/{hud.activeBoss.maxHealth}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#241315] overflow-hidden mb-1.5">
            <div
              className="h-full bg-gradient-to-r from-[#dc2626] via-[#e05a47] to-[#e5a93c] transition-[width] duration-100 ease-out"
              style={{
                width: `${Math.max(
                  0,
                  Math.min(100, (hud.activeBoss.health / Math.max(1, hud.activeBoss.maxHealth)) * 100),
                )}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#f3d6c4]">
            <span>{t.bossStateLabel(hud.activeBoss.attackState ?? 'idle')}</span>
            {hud.activeBoss.targetPlayerName && (
              <span className="font-semibold text-[#93c5fd] truncate">
                {t.bossTargetLabel(hud.activeBoss.targetPlayerName)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Active Combat Enemy Target Bar */}
      {hud.combatTarget && hud.combatTarget.id !== hud.activeBoss?.id && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute left-1/2 -translate-x-1/2 w-48 sm:w-64 px-3 py-2 rounded-xl bg-[#0d1712]/88 border border-[#e05a47]/45 shadow-lg"
          style={
            hud.activeBoss
              ? isPortraitMobile
                ? { top: 'max(204px, calc(env(safe-area-inset-top, 0px) + 198px))' }
                : { top: 'max(82px, calc(env(safe-area-inset-top, 0px) + 68px))' }
              : isPortraitMobile
                ? { top: 'max(138px, calc(env(safe-area-inset-top, 0px) + 132px))' }
                : { top: 'max(14px, env(safe-area-inset-top, 0px))' }
          }
          data-testid="combat-target-hud"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-semibold text-[#f5f0ec] mb-1">
            <span className="truncate">
              {isRtl ? hud.combatTarget.nameAr : hud.combatTarget.name}
            </span>
            <span className="font-mono-num text-[10px] sm:text-[11px] text-[#f3b6ad]">
              {hud.combatTarget.health}/{hud.combatTarget.maxHealth}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#241616] overflow-hidden">
            <div
              className="h-full bg-[#e05a47] transition-[width] duration-100 ease-out"
              style={{
                width: `${Math.max(
                  0,
                  Math.min(100, (hud.combatTarget.health / hud.combatTarget.maxHealth) * 100),
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* World Notice Toast */}
      {worldNotice && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#0d1712]/90 border border-[#e5a93c]/45 text-xs sm:text-sm font-medium text-[#f6f3e8] text-center max-w-[84vw] shadow-lg"
          style={{
            top: isPortraitMobile
              ? 'max(140px, calc(env(safe-area-inset-top, 0px) + 134px))'
              : 'max(68px, calc(env(safe-area-inset-top, 0px) + 8.5vh))',
          }}
          role="status"
        >
          {worldNotice}
        </div>
      )}

      {/* Animal Naming Mode Banner */}
      {hud.animalNaming?.active && !hud.buildMode?.active && (() => {
        const an = hud.animalNaming;
        const targetText =
          an.targetStatus === 'valid'
            ? `${isRtl ? (an.targetNameAr ?? an.targetName ?? '') : (an.targetName ?? '')} · ${t.animalNameTapPrompt}`
            : an.targetStatus === 'wild'
              ? t.animalNameWildBlockedNotice
              : an.targetStatus === 'not_owner'
                ? t.animalNameNotOwnerNotice
                : t.animalNamingModeBanner;

        const bannerTone =
          an.targetStatus === 'valid'
            ? 'border-[#48b874]/75 bg-[#0f2419]/92'
            : an.targetStatus === 'wild'
              ? 'border-[#e5a93c]/70 bg-[#231b0e]/92'
              : an.targetStatus === 'not_owner'
                ? 'border-[#e05a47]/70 bg-[#261210]/92'
                : 'border-[#e5a93c]/55 bg-[#0d1712]/90';

        const topOffset = hud.activeBoss || hud.combatTarget
          ? isPortraitMobile
            ? 'max(206px, calc(env(safe-area-inset-top, 0px) + 200px))'
            : 'max(86px, calc(env(safe-area-inset-top, 0px) + 72px))'
          : isPortraitMobile
            ? 'max(142px, calc(env(safe-area-inset-top, 0px) + 136px))'
            : showFps || showBiomeDebug
              ? 'max(48px, calc(env(safe-area-inset-top, 0px) + 38px))'
              : 'max(14px, env(safe-area-inset-top, 0px))';

        return (
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            data-testid="hud-animal-naming-banner"
            onPointerDown={showMobileControls ? (e) => e.stopPropagation() : undefined}
            onTouchStart={showMobileControls ? (e) => e.stopPropagation() : undefined}
            style={{ top: topOffset }}
            className={`${
              customizeMode ? 'pointer-events-none' : 'pointer-events-auto'
            } absolute left-1/2 -translate-x-1/2 max-w-[90vw] px-3 py-1.5 rounded-xl border shadow-lg flex items-center gap-2 text-xs`}
          >
            <div className={`flex items-center gap-2 min-w-0 px-2 py-0.5 rounded-lg border ${bannerTone}`}>
              <Tag className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" />
              <div className="min-w-0 leading-tight">
                <div className="text-[10px] font-bold uppercase tracking-wide text-[#e5a93c]">
                  {t.animalNameTagTitle}
                </div>
                <div
                  data-testid="hud-animal-naming-status"
                  className="text-[11px] sm:text-xs font-medium text-[#f5f8f2] truncate"
                >
                  {targetText}
                </div>
              </div>
              {an.targetStatus === 'valid' && onOpenTargetAnimalNaming && (
                <button
                  type="button"
                  data-testid="hud-animal-naming-open-btn"
                  onClick={onOpenTargetAnimalNaming}
                  className="ms-1 px-2.5 py-1 rounded-lg bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] font-bold text-[11px] shrink-0 cursor-pointer"
                >
                  {t.animalNamingQuickBtn}
                </button>
              )}
              {onExitAnimalNamingMode && (
                <button
                  type="button"
                  data-testid="hud-animal-naming-exit-btn"
                  onClick={onExitAnimalNamingMode}
                  aria-label={t.animalNamingModeExitBtn}
                  title={t.animalNamingModeExitBtn}
                  className="ms-0.5 p-1 rounded-md bg-[#182920] hover:bg-[#22392d] border border-white/14 text-[#dce8dc] shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Dynamic Perspective-Aware Crosshair / Interaction Indicator + Compact BOW POWER Meter */}
      <div
        data-testid="hud-crosshair-indicator"
        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-[left,top] duration-75 ease-out"
        style={{
          left: `${hud.indicatorX ?? 50}%`,
          top: `${hud.indicatorY ?? 50}%`,
        }}
        aria-hidden="true"
      >
        {(() => {
          const charging = Boolean(hud.isChargingBow);
          const pct = Math.max(0, Math.min(1, hud.bowChargeProgress ?? 0));
          const maxCharge = Boolean(hud.bowMaxCharge);
          const targetKind = hud.bowTargetType ?? 'none';
          const isHostileOrPrey = targetKind === 'enemy' || targetKind === 'animal';
          const isNpcTarget = targetKind === 'npc';

          // Crosshair arms tighten from spread=3.4 down to 1.4 as charge approaches 1.0
          const outerPos = charging ? 3.5 + (1 - pct) * 2.2 : 4;
          const innerPos = outerPos + 3.4;
          const strokeColor = !charging
            ? 'rgba(255,255,255,0.78)'
            : isHostileOrPrey
              ? 'rgba(248,113,113,0.96)'
              : isNpcTarget
                ? 'rgba(125,211,252,0.94)'
                : maxCharge
                  ? 'rgba(245,193,78,0.98)'
                  : 'rgba(134,239,172,0.92)';
          const dotColor = !charging
            ? 'rgba(255,255,255,0.92)'
            : isHostileOrPrey
              ? 'rgba(248,113,113,1)'
              : isNpcTarget
                ? 'rgba(125,211,252,0.98)'
                : maxCharge
                  ? 'rgba(245,193,78,1)'
                  : 'rgba(255,255,255,0.96)';

          return (
            <svg
              width={charging ? '28' : '24'}
              height={charging ? '28' : '24'}
              viewBox="0 0 24 24"
              fill="none"
            >
              {charging && isHostileOrPrey && (
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                  stroke="rgba(248,113,113,0.45)"
                  strokeWidth="1"
                  strokeDasharray="3 2"
                />
              )}
              <circle
                cx="12"
                cy="12"
                r={charging ? (maxCharge ? '2.4' : '2.1') : '2'}
                fill={dotColor}
              />
              <path
                d={`M12 ${outerPos}V${innerPos}M12 ${24 - innerPos}V${24 - outerPos}M${outerPos} 12H${innerPos}M${24 - innerPos} 12H${24 - outerPos}`}
                stroke={strokeColor}
                strokeWidth={charging ? '1.75' : '1.5'}
                strokeLinecap="round"
              />
              <circle
                cx="12"
                cy="12"
                r="2.1"
                stroke="rgba(13,23,18,0.68)"
                strokeWidth="0.75"
              />
            </svg>
          );
        })()}

        {hud.isChargingBow && (() => {
          const pctNum = Math.max(
            0,
            Math.min(100, Math.round((hud.bowChargeProgress ?? 0) * 100)),
          );
          const tierLabel =
            pctNum >= 75
              ? t.bowTierMaximum
              : pctNum >= 50
                ? t.bowTierStrong
                : pctNum >= 25
                  ? t.bowTierLow
                  : t.bowTierWeak;
          const isCreative = hud.worldType === 'creative';
          const arrowText = isCreative ? '∞' : `${hud.arrowCount ?? 0}`;

          return (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              data-testid="bow-charge-hud"
              className={`mt-2 w-36 sm:w-44 px-2.5 py-1.5 rounded-xl bg-[#0d1712]/90 border shadow-lg ${
                hud.bowMaxCharge
                  ? 'border-[#e5a93c]/95 shadow-[0_0_14px_rgba(229,169,60,0.42)]'
                  : 'border-[#7ee0a0]/55'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold leading-none mb-1">
                <span
                  className={
                    hud.bowMaxCharge ? 'text-[#f6d37a]' : 'text-[#dceee0]'
                  }
                >
                  {t.bowPowerTitle}
                </span>
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                    pctNum >= 75
                      ? 'bg-[#e5a93c]/25 text-[#f6d37a]'
                      : pctNum >= 50
                        ? 'bg-[#4ade80]/20 text-[#9bf0b8]'
                        : pctNum >= 25
                          ? 'bg-[#38bdf8]/18 text-[#93d9fa]'
                          : 'bg-white/10 text-[#b7c8b8]'
                  }`}
                >
                  {tierLabel}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="h-2 flex-1 rounded-full bg-[#1a2920] overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-75 ease-out ${
                      hud.bowMaxCharge
                        ? 'bg-gradient-to-r from-[#e5a93c] to-[#ffe28a]'
                        : pctNum >= 50
                          ? 'bg-gradient-to-r from-[#3fb876] to-[#91f0b5]'
                          : 'bg-gradient-to-r from-[#5a8f7b] to-[#8fd3b8]'
                    }`}
                    style={{
                      width: `${Math.max(4, pctNum)}%`,
                    }}
                  />
                </div>
                <span
                  className="font-mono-num text-[10px] font-bold text-[#eef6ee] w-8 text-right shrink-0"
                  dir="ltr"
                >
                  {pctNum}%
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between text-[9px] text-[#9fb5a3]">
                <span>
                  {t.arrowsLabel}:{' '}
                  <strong className="font-mono-num text-[#e6f0e6]" dir="ltr">
                    {arrowText}
                  </strong>
                </span>
                {!showMobileControls && (
                  <span className="truncate max-w-[115px] text-[#8aa18e]">
                    {controllerSnapshot?.activeInputDevice === 'controller'
                      ? formatActionHint({
                          action: 'crouch',
                          verbEn: 'Cancel',
                          verbAr: 'إلغاء',
                          lang,
                          activeInputDevice: controllerSnapshot.activeInputDevice,
                          controllerProfile: controllerSnapshot.activeProfile,
                          customMappings: controllerSettings?.customMappings,
                        })
                      : t.bowCancelHint}
                  </span>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Contextual Interaction Prompt (adapts dynamically to Controller / Keyboard / Touch) */}
      {!showMobileControls && !hud.buildMode?.active && (() => {
        if (hud.nearbyInteractable) {
          const isNamingTarget =
            hud.animalNaming?.active &&
            hud.animalNaming.targetStatus === 'valid' &&
            hud.nearbyInteractable.actionVerb === 'Name Animal';
          const promptParts = formatInteractPromptParts({
            actionVerb: isNamingTarget
              ? t.animalNameTapPrompt
              : translateInteractableVerb(hud.nearbyInteractable.actionVerb, lang),
            targetLabel: hud.nearbyInteractable.label,
            lang,
            activeInputDevice: controllerSnapshot?.activeInputDevice ?? 'keyboard_mouse',
            controllerProfile: controllerSnapshot?.activeProfile ?? 'generic',
            customMappings: controllerSettings?.customMappings,
          });
          return (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              data-testid="hud-interact-prompt"
              className="absolute bottom-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#0d1712]/88 border border-[#e5a93c]/50 text-xs sm:text-sm font-medium text-[#f5f8f2] whitespace-nowrap shadow-md"
            >
              {promptParts.prefix}{' '}
              <span className="font-mono-num font-bold text-[#e5a93c]">
                {promptParts.glyph}
              </span>{' '}
              {promptParts.middle} {promptParts.actionText}
            </div>
          );
        }
        if (
          hud.animalNaming?.active &&
          (hud.animalNaming.targetStatus === 'wild' ||
            hud.animalNaming.targetStatus === 'not_owner')
        ) {
          return (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              data-testid="hud-interact-prompt"
              className="absolute bottom-14 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl bg-[#241412]/90 border border-[#e05a47]/55 text-xs sm:text-sm font-medium text-[#fca5a5] whitespace-nowrap shadow-md"
            >
              {hud.animalNaming.targetStatus === 'wild'
                ? t.animalNameWildBlockedNotice
                : t.animalNameNotOwnerNotice}
            </div>
          );
        }
        return null;
      })()}



      {/* Animal Transport / Mount / Cart Status & Quick Actions */}
      {hasTransportBar &&
        hud.transport && (() => {
          const tr = hud.transport;
          const isPassengerRole =
            (tr.drivenCart?.seatRole ?? tr.mountedAnimal?.seatRole) === 'passenger';
          const transportMode = tr.drivenCart
            ? 'cart'
            : tr.mountedAnimal
              ? 'mounted'
              : tr.leashedAnimal || (tr.leashedAnimals && tr.leashedAnimals.length > 0)
                ? 'leashed'
                : 'nearby';
          const isCompact = transportPlacement.compact;
          const isVeryCompact = transportPlacement.veryCompact;

          return (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              data-testid="hud-transport-bar"
              data-transport-slot={transportPlacement.slot}
              data-transport-mode={transportMode}
              data-seat-role={
                tr.drivenCart?.seatRole ?? tr.mountedAnimal?.seatRole ?? 'none'
              }
              onPointerDown={showMobileControls ? (e) => e.stopPropagation() : undefined}
              onPointerUp={showMobileControls ? (e) => e.stopPropagation() : undefined}
              onTouchStart={showMobileControls ? (e) => e.stopPropagation() : undefined}
              onTouchMove={showMobileControls ? (e) => e.stopPropagation() : undefined}
              className={`${
                customizeMode ? 'pointer-events-none' : 'pointer-events-auto'
              } absolute rounded-xl bg-[#0d1712]/88 shadow-lg hud-panel-scroll ${
                isPassengerRole
                  ? 'border border-[#38bdf8]/45'
                  : 'border border-[#e5a93c]/38'
              } ${
                isCompact
                  ? isVeryCompact
                    ? 'px-2 py-1.5'
                    : 'px-2.5 py-1.5'
                  : 'px-3 py-2'
              }`}
              style={transportPlacement.style}
            >
              {tr.mountedAnimal && (() => {
                const m = tr.mountedAnimal;
                const pct = isInfiniteStamina
                  ? 100
                  : Math.max(0, Math.min(100, (m.stamina / Math.max(1, m.maxStamina)) * 100));
                const showSeats = typeof m.seatCapacity === 'number' && m.seatCapacity > 1;
                const seatsFull =
                  showSeats && (m.seatOccupiedCount ?? 1) >= (m.seatCapacity ?? 1);
                const isPassenger = m.seatRole === 'passenger';
                return (
                  <div
                    data-testid="transport-mount-panel"
                    className={isCompact ? 'mb-1' : 'mb-1.5'}
                  >
                    <div
                      className={`flex items-center justify-between gap-1.5 font-semibold text-[#f5f8f2] ${
                        isCompact ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      <span className="truncate">
                        {isRtl ? m.labelAr : m.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.seatRole && (
                          <span
                            data-testid="transport-seat-role-badge"
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                              isPassenger
                                ? 'bg-[#1f313d] text-[#93d9fa]'
                                : 'bg-[#2a331d] text-[#f5d388]'
                            }`}
                          >
                            {isPassenger ? t.transportPassengerRoleTag : t.transportDriverRoleTag}
                          </span>
                        )}
                        {showSeats && (
                          <span
                            dir="ltr"
                            data-testid="transport-seat-count-badge"
                            className={`px-1.5 py-0.5 rounded font-mono-num text-[9px] ${
                              seatsFull
                                ? 'bg-[#3a2618] text-[#fcd34d]'
                                : 'bg-[#1a2b22] text-[#dce8dc]'
                            }`}
                          >
                            {m.seatOccupiedCount ?? 1}/{m.seatCapacity}
                          </span>
                        )}
                        {!isCompact && m.hasSaddle && (
                          <span className="px-1.5 py-0.5 rounded bg-[#21382a] text-[9px] text-[#9be8b0]">
                            {t.mountSaddleTag}
                          </span>
                        )}
                        {(!isCompact || !isPassenger) && m.hasSaddlebags && (
                          <span className="px-1.5 py-0.5 rounded bg-[#21323b] text-[9px] text-[#93d9fa]">
                            {isCompact
                              ? `${m.cargoUsed}/${m.cargoSlots}`
                              : `${t.mountBagsTag} ${m.cargoUsed}/${m.cargoSlots}`}
                          </span>
                        )}
                        {!isInfiniteStamina && m.exhausted && (
                          <span className="px-1.5 py-0.5 rounded bg-[#4a201b] text-[9px] text-[#fca5a5]">
                            {t.mountExhaustedTag}
                          </span>
                        )}
                        {(m.isCaravanLead || m.isCaravanFollower) && (
                          <span
                            data-testid="transport-mount-caravan-badge"
                            className="px-1.5 py-0.5 rounded bg-[#2c2516] text-[9px] font-semibold text-[#f5d388]"
                          >
                            {m.isCaravanFollower ? t.caravanFollowingTag : t.caravanLabel}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className={`${isCompact ? 'mt-1' : 'mt-1'} flex items-center gap-1.5`}>
                      {!isCompact && (
                        <span className="text-[10px] text-[#9cb0a0] shrink-0">
                          {t.mountStaminaLabel}
                        </span>
                      )}
                      <div className="h-1.5 flex-1 rounded-full bg-[#1a2b22] overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-100 ${
                            isInfiniteStamina
                              ? 'bg-[#48b874]'
                              : m.exhausted
                                ? 'bg-[#e05a47]'
                                : pct < 30
                                  ? 'bg-[#e5a93c]'
                                  : 'bg-[#48b874]'
                          }`}
                          style={{ width: `${Math.round(pct)}%` }}
                        />
                      </div>
                      <span
                        dir="ltr"
                        className={`font-mono-num text-[#dce5d8] shrink-0 ${
                          isCompact ? 'text-[9px]' : 'text-[10px]'
                        }`}
                      >
                        {isInfiniteStamina ? '∞' : `${Math.round(m.stamina)}/${Math.round(m.maxStamina)}`}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {tr.drivenCart && (() => {
                const c = tr.drivenCart;
                const isPassenger = c.seatRole === 'passenger';
                const showSeats = typeof c.seatCapacity === 'number' && c.seatCapacity > 1;
                const seatsFull =
                  showSeats && (c.seatOccupiedCount ?? 1) >= (c.seatCapacity ?? 1);
                return (
                  <div
                    data-testid="transport-cart-panel"
                    className={isCompact ? 'mb-1' : 'mb-1.5'}
                  >
                    <div
                      className={`flex items-center justify-between gap-1.5 font-semibold text-[#f5f8f2] ${
                        isCompact ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      <span className="truncate">
                        {isCompact
                          ? (isRtl ? c.labelAr : c.label)
                          : `${isPassenger ? t.transportCartPassengerLabel : t.cartDrivingLabel}: ${isRtl ? c.labelAr : c.label}`}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {c.seatRole && (
                          <span
                            data-testid="transport-seat-role-badge"
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                              isPassenger
                                ? 'bg-[#1f313d] text-[#93d9fa]'
                                : 'bg-[#2a331d] text-[#f5d388]'
                            }`}
                          >
                            {isPassenger ? t.transportPassengerRoleTag : t.transportDriverRoleTag}
                          </span>
                        )}
                        {typeof c.seatCapacity === 'number' && (
                          <span
                            dir="ltr"
                            data-testid="transport-seat-count-badge"
                            className={`px-1.5 py-0.5 rounded font-mono-num text-[9px] ${
                              seatsFull
                                ? 'bg-[#3a2618] text-[#fcd34d]'
                                : 'bg-[#1a2b22] text-[#dce8dc]'
                            }`}
                          >
                            {c.seatOccupiedCount ?? 1}/{c.seatCapacity}
                          </span>
                        )}
                        {!isCompact && (
                          <span
                            dir="ltr"
                            className={`font-mono-num text-[10px] ${
                              c.overloaded ? 'text-[#f87171]' : 'text-[#e5a93c]'
                            }`}
                          >
                            {c.cargoWeightKg.toFixed(1)}/{Math.round(c.maxCarryWeightKg)} kg
                          </span>
                        )}
                      </div>
                    </div>
                    <div
                      className={`mt-1 flex items-center gap-1.5 text-[#9cb0a0] ${
                        isCompact ? 'text-[9px]' : 'text-[10px]'
                      }`}
                    >
                      {(!isCompact || !isPassenger) && (
                        <span className="shrink-0">
                          {isCompact ? `×${c.teamCount}` : `${t.animalCargoTeamLabel}: ${c.teamCount}`}
                        </span>
                      )}
                      <div className="h-1.5 flex-1 rounded-full bg-[#1a2b22] overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-100 ${
                            isInfiniteStamina
                              ? 'bg-[#48b874]'
                              : c.teamStaminaPct < 25
                                ? 'bg-[#e05a47]'
                                : 'bg-[#e5a93c]'
                          }`}
                          style={{
                            width: `${isInfiniteStamina ? 100 : Math.round(Math.max(0, Math.min(100, c.teamStaminaPct)))}%`,
                          }}
                        />
                      </div>
                      {isCompact && !isPassenger && (
                        <span
                          dir="ltr"
                          className={`font-mono-num shrink-0 ${
                            c.overloaded ? 'text-[#f87171]' : 'text-[#e5a93c]'
                          }`}
                        >
                          {Math.round(c.cargoWeightKg)}/{Math.round(c.maxCarryWeightKg)}kg
                        </span>
                      )}
                      <span dir="ltr" className="font-mono-num text-[#dce5d8] shrink-0">
                        {c.usedSlots}/{c.totalSlots}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {tr.leashedAnimals && tr.leashedAnimals.length > 0 ? (
                <div
                  data-testid="transport-leashed-list"
                  className={isCompact ? 'mb-1' : 'mb-1.5'}
                >
                  <div
                    className={`flex items-center justify-between gap-1.5 ${
                      isCompact ? 'mb-0.5 text-[10px]' : 'mb-1 text-[11px]'
                    } text-[#dce8dc]`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-[#f5d388] truncate">
                        {t.leashCountLabel}
                      </span>
                      <span
                        dir="ltr"
                        data-testid="transport-leash-count-badge"
                        className="px-1.5 py-0.5 rounded bg-[#1a2b22] font-mono-num text-[9px] text-[#dce8dc] shrink-0"
                      >
                        {tr.heldLeashCount ?? 0}/{tr.maxPlayerLeashes ?? 4}
                      </span>
                    </div>
                    {tr.nearbyLeashAnchor && (
                      <span className="px-1.5 py-0.5 rounded bg-[#21382a] text-[9px] text-[#9be8b0] truncate max-w-[130px]">
                        {isRtl ? tr.nearbyLeashAnchor.labelAr : tr.nearbyLeashAnchor.label}{' '}
                        <span dir="ltr" className="font-mono-num">
                          {tr.nearbyLeashAnchor.attachedCount}/{tr.nearbyLeashAnchor.maxCapacity}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {tr.leashedAnimals.map((entry) => {
                      const statusText =
                        entry.statusKind === 'player'
                          ? t.leashHeldStatusLabel
                          : entry.statusKind === 'tree'
                            ? t.leashTiedTreeStatusLabel
                            : entry.statusKind === 'post'
                              ? t.leashTiedPostStatusLabel
                              : t.leashTiedAnchorStatusLabel;
                      const statusColors =
                        entry.statusKind === 'player'
                          ? 'bg-[#2a331d] text-[#f5d388]'
                          : 'bg-[#1a2e25] text-[#9be8b0]';
                      return (
                        <div
                          key={entry.leashId}
                          data-testid={`transport-leashed-row-${entry.animalId}`}
                          className={`flex items-center justify-between gap-1.5 rounded-md bg-[#111f17]/75 border border-white/8 px-1.5 py-0.5 ${
                            isCompact ? 'text-[9.5px]' : 'text-[10.5px]'
                          }`}
                        >
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-semibold text-[#f5f8f2] truncate">
                              {isRtl ? entry.labelAr : entry.label}
                            </span>
                            <span className={`px-1 py-0.2 rounded text-[8.5px] shrink-0 ${statusColors}`}>
                              {statusText}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!isVeryCompact && (
                              <span dir="ltr" className="font-mono-num text-[9px] text-[#9cb0a0]">
                                {isInfiniteStamina
                                  ? '∞'
                                  : `${Math.round(entry.stamina)}/${Math.round(entry.maxStamina)}`}
                              </span>
                            )}
                            {onTransportAction && (
                              <button
                                type="button"
                                data-testid={`transport-unleash-${entry.animalId}`}
                                onClick={() => onTransportAction('unleash_one', entry.animalId)}
                                className="px-1.5 py-0.5 rounded bg-[#27382e] hover:bg-[#344b3d] border border-white/15 text-[9px] font-semibold text-[#eef3eb] cursor-pointer"
                              >
                                {t.leashUnleashOneBtn}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                tr.leashedAnimal && (
                  <div
                    className={`${
                      isCompact ? 'mb-1 text-[10px]' : 'mb-1.5 text-[11px]'
                    } flex items-center justify-between gap-2 text-[#dce8dc]`}
                  >
                    <span className="truncate">
                      {t.leashedCompanionLabel}:{' '}
                      <strong className="text-[#f5d388]">
                        {isRtl ? tr.leashedAnimal.labelAr : tr.leashedAnimal.label}
                      </strong>
                    </span>
                    <span dir="ltr" className="font-mono-num text-[9.5px] text-[#9cb0a0] shrink-0">
                      {isInfiniteStamina
                        ? '∞'
                        : `${Math.round(tr.leashedAnimal.stamina)}/${Math.round(tr.leashedAnimal.maxStamina)}`}
                    </span>
                  </div>
                )
              )}

              {tr.caravanMembers && tr.caravanMembers.length > 1 && (
                <div
                  data-testid="transport-caravan-list"
                  className={isCompact ? 'mb-1' : 'mb-1.5'}
                >
                  <div
                    className={`flex items-center justify-between gap-1.5 ${
                      isCompact ? 'mb-0.5 text-[10px]' : 'mb-1 text-[11px]'
                    } text-[#dce8dc]`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-semibold text-[#f5d388] truncate">
                        {t.caravanLabel}
                      </span>
                      <span
                        dir="ltr"
                        data-testid="transport-caravan-count-badge"
                        className="px-1.5 py-0.5 rounded bg-[#1a2b22] font-mono-num text-[9px] text-[#dce8dc] shrink-0"
                      >
                        {tr.caravanCount ?? tr.caravanMembers.length}/{tr.maxCaravanLength ?? 8}
                      </span>
                    </div>
                    {onTransportAction && (
                      <button
                        type="button"
                        data-testid="transport-caravan-disband"
                        onClick={() =>
                          onTransportAction('disband_caravan', tr.caravanMembers![0].animalId)
                        }
                        className="px-1.5 py-0.5 rounded bg-[#3a211d] hover:bg-[#4d2b25] border border-white/14 text-[9px] font-semibold text-[#fca5a5] cursor-pointer shrink-0"
                      >
                        {t.caravanDisbandBtn}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5 max-h-[110px] overflow-y-auto">
                    {tr.caravanMembers.map((member) => (
                      <div
                        key={member.animalId}
                        data-testid={`transport-caravan-row-${member.animalId}`}
                        className={`flex items-center justify-between gap-1.5 rounded-md bg-[#111f17]/75 border border-white/8 px-1.5 py-0.5 ${
                          isCompact ? 'text-[9.5px]' : 'text-[10.5px]'
                        }`}
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            dir="ltr"
                            className="font-mono-num text-[9px] text-[#9cb0a0] shrink-0"
                          >
                            {member.index + 1}.
                          </span>
                          <span className="font-semibold text-[#f5f8f2] truncate">
                            {isRtl ? member.labelAr : member.label}
                          </span>
                          {member.isLead && (
                            <span className="px-1 py-0.2 rounded bg-[#2a331d] text-[8.5px] font-semibold text-[#f5d388] shrink-0">
                              {t.caravanLeadBadge}
                            </span>
                          )}
                          {member.isMounted && (
                            <span className="px-1 py-0.2 rounded bg-[#1f313d] text-[8.5px] text-[#93d9fa] shrink-0">
                              {t.transportDriverRoleTag}
                            </span>
                          )}
                        </div>
                        {onTransportAction && !member.isLead && (
                          <button
                            type="button"
                            data-testid={`transport-caravan-detach-${member.animalId}`}
                            onClick={() => onTransportAction('detach_caravan', member.animalId)}
                            className="px-1.5 py-0.5 rounded bg-[#27382e] hover:bg-[#344b3d] border border-white/15 text-[9px] font-semibold text-[#eef3eb] cursor-pointer shrink-0"
                          >
                            {t.caravanDetachBtn}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tr.nearbyTargetLabel &&
                !tr.mountedAnimal &&
                !tr.drivenCart && (
                  <div
                    className={`${
                      isCompact ? 'mb-1 text-[10.5px]' : 'mb-1.5 text-[11px]'
                    } flex items-center justify-between gap-1.5 text-[#e6efe7]`}
                  >
                    <span className="font-semibold truncate">
                      {isRtl
                        ? (tr.nearbyTargetLabelAr ?? tr.nearbyTargetLabel)
                        : tr.nearbyTargetLabel}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {typeof tr.nearbySeatCapacity === 'number' &&
                        tr.nearbySeatCapacity > 1 && (
                          <span
                            dir="ltr"
                            data-testid="transport-nearby-seat-badge"
                            className={`px-1.5 py-0.5 rounded font-mono-num text-[9px] ${
                              tr.nearbyTargetFull
                                ? 'bg-[#4a201b] text-[#fca5a5]'
                                : 'bg-[#1a2b22] text-[#dce8dc]'
                            }`}
                          >
                            {tr.nearbySeatOccupied ?? 0}/{tr.nearbySeatCapacity}
                          </span>
                        )}
                      {tr.nearbyTargetMeta && (
                        <span className="text-[9.5px] text-[#9cb0a0]">
                          {tr.nearbyTargetMeta}
                        </span>
                      )}
                    </div>
                  </div>
                )}

              {tr.companionDog && (() => {
                const dog = tr.companionDog;
                const hpPct = Math.round(
                  Math.max(0, Math.min(100, (dog.hp / Math.max(1, dog.maxHp)) * 100)),
                );
                const modeLabel =
                  dog.command === 'sit'
                    ? t.dogModeSitLabel
                    : dog.command === 'stay'
                      ? t.dogModeStayLabel
                      : dog.command === 'guard_location'
                        ? t.dogModeGuardAreaLabel
                        : dog.command === 'guard_animals'
                          ? t.dogModeGuardAnimalsLabel
                          : dog.command === 'attack_target'
                            ? t.dogModeAttackLabel
                            : t.dogModeFollowLabel;
                const totalDogs = tr.ownedDogsCount ?? 1;
                const dogIdx = (tr.ownedDogsActiveIndex ?? 0) + 1;
                const cmdBtnClass = (active: boolean) =>
                  `${
                    isCompact
                      ? isVeryCompact
                        ? 'min-h-[22px] px-1.5 py-0.5 text-[9.5px]'
                        : 'min-h-[24px] px-1.5 py-0.5 text-[10px]'
                      : 'min-h-[26px] px-2 py-0.5 text-[10.5px]'
                  } rounded-md border font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#e5a93c] border-[#ffe394]/65 text-[#111914]'
                      : 'bg-[#17281e] hover:bg-[#21392b] border-white/14 text-[#e8f0e7]'
                  }`;
                return (
                  <div
                    data-testid="transport-companion-dog-panel"
                    className={`${isCompact ? 'mb-1' : 'mb-1.5'} rounded-lg bg-[#101c15]/85 border border-white/10 p-1.5`}
                  >
                    <div
                      className={`flex items-center justify-between gap-1.5 font-semibold text-[#f5f8f2] ${
                        isCompact ? 'text-[10.5px]' : 'text-[11.5px]'
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="truncate">
                          {isRtl ? dog.labelAr : dog.label}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[8.5px] font-semibold shrink-0 ${
                            dog.command === 'attack_target' || dog.isInCombat
                              ? 'bg-[#4b1f1b] text-[#fca5a5]'
                              : dog.command === 'sit'
                                ? 'bg-[#1f313d] text-[#93d9fa]'
                                : 'bg-[#21382a] text-[#9be8b0]'
                          }`}
                        >
                          {modeLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {totalDogs > 1 && onTransportAction && (
                          <button
                            type="button"
                            data-testid="transport-dog-cycle-next"
                            onClick={() => onTransportAction('dog_cycle_next')}
                            className="px-1.5 py-0.5 rounded bg-[#1a2b22] hover:bg-[#264032] border border-white/15 font-mono-num text-[9px] text-[#f5d388] cursor-pointer"
                            title={t.dogNextBtn}
                          >
                            {dogIdx}/{totalDogs} ↻
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 flex items-center gap-1.5">
                      <div className="h-1.5 flex-1 rounded-full bg-[#1a2b22] overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-100 ${
                            hpPct < 30 ? 'bg-[#e05a47]' : 'bg-[#48b874]'
                          }`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                      <span
                        dir="ltr"
                        className={`font-mono-num text-[#dce5d8] shrink-0 ${
                          isCompact ? 'text-[9px]' : 'text-[9.5px]'
                        }`}
                      >
                        {Math.round(dog.hp)}/{Math.round(dog.maxHp)}
                      </span>
                    </div>

                    {onTransportAction && (
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          data-testid="transport-dog-follow"
                          onClick={() => onTransportAction('dog_follow', dog.id)}
                          className={cmdBtnClass(dog.command === 'follow' || dog.command === 'none')}
                        >
                          {t.dogFollowBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="transport-dog-sit"
                          onClick={() => onTransportAction('dog_sit', dog.id)}
                          className={cmdBtnClass(dog.command === 'sit')}
                        >
                          {t.dogSitBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="transport-dog-stay"
                          onClick={() => onTransportAction('dog_stay', dog.id)}
                          className={cmdBtnClass(dog.command === 'stay')}
                        >
                          {t.dogStayBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="transport-dog-guard-area"
                          onClick={() => onTransportAction('dog_guard_area', dog.id)}
                          className={cmdBtnClass(dog.command === 'guard_location')}
                        >
                          {t.dogGuardAreaBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="transport-dog-guard-animals"
                          onClick={() => onTransportAction('dog_guard_animals', dog.id)}
                          className={cmdBtnClass(dog.command === 'guard_animals')}
                        >
                          {t.dogGuardAnimalsBtn}
                        </button>
                        {tr.companionAimedTarget && (
                          <button
                            type="button"
                            data-testid="transport-dog-attack"
                            onClick={() => onTransportAction('dog_attack_target', dog.id)}
                            className={`${
                              isCompact
                                ? isVeryCompact
                                  ? 'min-h-[22px] px-1.5 py-0.5 text-[9.5px]'
                                  : 'min-h-[24px] px-1.5 py-0.5 text-[10px]'
                                : 'min-h-[26px] px-2 py-0.5 text-[10.5px]'
                            } rounded-md border font-semibold cursor-pointer transition-colors bg-[#6b241d] hover:bg-[#822d24] border-[#fca5a5]/45 text-[#fee2e2]`}
                          >
                            {t.dogAttackBtn}: {isRtl ? tr.companionAimedTarget.labelAr : tr.companionAimedTarget.label}
                          </button>
                        )}
                        {(dog.command === 'attack_target' || dog.isInCombat) && (
                          <>
                            <button
                              type="button"
                              data-testid="transport-dog-stop-attack"
                              onClick={() => onTransportAction('dog_stop_attack', dog.id)}
                              className={cmdBtnClass(false)}
                            >
                              {t.dogStopAttackBtn}
                            </button>
                            <button
                              type="button"
                              data-testid="transport-dog-return"
                              onClick={() => onTransportAction('dog_return', dog.id)}
                              className={cmdBtnClass(false)}
                            >
                              {t.dogReturnBtn}
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {totalDogs > 1 && onTransportAction && (
                      <div className="mt-1 pt-1 border-t border-white/8 flex flex-wrap items-center gap-1">
                        <span className="text-[9px] font-semibold text-[#9cb0a0] shrink-0">
                          {t.dogPackCountLabel(totalDogs)}:
                        </span>
                        <button
                          type="button"
                          data-testid="transport-dogs-all-follow"
                          onClick={() => onTransportAction('dogs_all_follow')}
                          className={cmdBtnClass(false)}
                        >
                          {t.dogsAllFollowBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="transport-dogs-all-sit"
                          onClick={() => onTransportAction('dogs_all_sit')}
                          className={cmdBtnClass(false)}
                        >
                          {t.dogsAllSitBtn}
                        </button>
                        <button
                          type="button"
                          data-testid="transport-dogs-all-stay"
                          onClick={() => onTransportAction('dogs_all_stay')}
                          className={cmdBtnClass(false)}
                        >
                          {t.dogsAllStayBtn}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {((tr.actions.length > 0 && onTransportAction) ||
                (onOpenAnimalNamingForId &&
                  !isPassengerRole &&
                  ((hud.animalNaming?.itemCount ?? 0) > 0 || hud.worldType === 'creative') &&
                  Boolean(tr.mountedAnimal?.id || tr.companionDog?.id))) && (
                <div className="flex flex-wrap items-center gap-1">
                  {onTransportAction &&
                    tr.actions.map((btn) => (
                      <button
                        key={btn.action}
                        type="button"
                        data-testid={`transport-action-${btn.action}`}
                        onClick={() => onTransportAction(btn.action)}
                        className={`${
                          isCompact
                            ? isVeryCompact
                              ? 'min-h-[26px] px-1.5 py-0.5 text-[10px]'
                              : 'min-h-[28px] px-2 py-1 text-[10.5px]'
                            : 'min-h-[30px] px-2.5 py-1 text-[11px]'
                        } rounded-lg border font-semibold cursor-pointer transition-colors ${
                          btn.primary
                            ? 'bg-[#e5a93c] hover:bg-[#eeb750] border-[#ffe394]/60 text-[#111914]'
                            : 'bg-[#17281e] hover:bg-[#21392b] border-white/14 text-[#e8f0e7]'
                        }`}
                      >
                        {isRtl ? btn.labelAr : btn.label}
                      </button>
                    ))}
                  {onOpenAnimalNamingForId &&
                    !isPassengerRole &&
                    ((hud.animalNaming?.itemCount ?? 0) > 0 || hud.worldType === 'creative') &&
                    (tr.mountedAnimal?.id || tr.companionDog?.id) && (
                      <button
                        type="button"
                        data-testid="transport-action-name-animal"
                        onClick={() =>
                          onOpenAnimalNamingForId((tr.mountedAnimal?.id ?? tr.companionDog?.id)!)
                        }
                        className={`${
                          isCompact
                            ? isVeryCompact
                              ? 'min-h-[26px] px-1.5 py-0.5 text-[10px]'
                              : 'min-h-[28px] px-2 py-1 text-[10.5px]'
                            : 'min-h-[30px] px-2.5 py-1 text-[11px]'
                        } rounded-lg border bg-[#17281e] hover:bg-[#21392b] border-[#e5a93c]/40 text-[#f5d388] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors`}
                      >
                        <Tag className="w-3 h-3 shrink-0" />
                        <span>{t.animalNamingQuickBtn}</span>
                      </button>
                    )}
                </div>
              )}
            </div>
          );
        })()}

      {/* Desktop Pointer-Lock / Camera Hint */}
      {!showMobileControls && !pointerLocked && !hud.buildMode?.active && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-lg bg-[#0d1712]/78 border border-white/10 text-xs text-[#dce5d8] whitespace-nowrap"
        >
          {t.desktopHint}
        </div>
      )}

      {/* Fixed 4-Slot Weapon Loadout & Cooldown HUD */}
      {!hud.buildMode?.active && (() => {
        const isWeaponHudCompact =
          weaponPanelCollapsed || weaponHudPlacement.forceCompactStats;
        return (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          data-testid="weapon-hud"
          data-collapsed={isWeaponHudCompact ? 'true' : 'false'}
          className={`${
            customizeMode ? 'pointer-events-none' : 'pointer-events-auto'
          } absolute rounded-xl bg-[#0d1712]/88 border border-white/14 shadow-lg overflow-hidden ${
            isWeaponHudCompact
              ? showMobileControls
                ? 'px-1.5 py-1'
                : 'px-2.5 py-1.5'
              : isPortraitMobile
                ? 'px-2 py-1.5'
                : showMobileControls
                  ? 'px-2 py-1.5'
                  : 'px-3 py-2.5'
          }`}
          style={weaponHudPlacement.style}
        >
          {/* Header Row: Weapon Info + Remove + Collapse/Expand Toggle */}
          <div
            className={`flex items-center justify-between gap-1.5 ${
              isWeaponHudCompact ? 'mb-1' : 'mb-1.5'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div
                className={`${
                  isWeaponHudCompact ? 'text-[11px]' : 'text-xs'
                } font-semibold text-[#f3f7f0] truncate`}
              >
                {hud.equippedWeapon
                  ? isRtl
                    ? hud.equippedWeapon.nameAr
                    : hud.equippedWeapon.name
                  : t.unarmedLabel}
              </div>

              {!isWeaponHudCompact && (
                <>
                  <div className="text-[10px] font-mono-num text-[#a8bca9] truncate">
                    {hud.equippedWeapon
                      ? `${hud.equippedWeapon.damage} ${t.damageShort} · ${hud.equippedWeapon.cooldown.toFixed(2)}s ${t.cooldownShort}`
                      : `9 ${t.damageShort} · 0.38s ${t.cooldownShort}`}
                  </div>
                  {hud.equippedWeapon?.isRanged && (
                    <div
                      data-testid="weapon-arrow-count"
                      className={`text-[10px] font-medium mt-0.5 truncate ${
                        hud.worldType !== 'creative' && (hud.arrowCount ?? 0) <= 0
                          ? 'text-[#f87171]'
                          : 'text-[#d9e7d6]'
                      }`}
                    >
                      {hud.worldType !== 'creative' && (hud.arrowCount ?? 0) <= 0
                        ? t.bowNoArrowsShort
                        : `${t.arrowsLabel}: ${hud.worldType === 'creative' ? '∞' : (hud.arrowCount ?? 0)}`}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {hud.equippedWeapon && onUnequipWeapon && (
                <button
                  type="button"
                  data-testid="weapon-unequip-btn"
                  onClick={onUnequipWeapon}
                  className={`${
                    isWeaponHudCompact ? 'px-1.5 py-0.5' : 'px-2 py-1'
                  } rounded-md bg-[#1a2921] hover:bg-[#24392e] border border-white/12 text-[10px] font-medium text-[#d7e2d5] cursor-pointer shrink-0`}
                  title={t.unequipItem}
                >
                  {t.unequipShort}
                </button>
              )}

              <button
                type="button"
                data-testid="weapon-hud-collapse-btn"
                onClick={toggleWeaponPanelCollapsed}
                aria-expanded={!weaponPanelCollapsed}
                aria-label={
                  weaponPanelCollapsed ? t.expandWeaponBar : t.collapseWeaponBar
                }
                title={
                  weaponPanelCollapsed ? t.expandWeaponBar : t.collapseWeaponBar
                }
                className="p-1 rounded-md bg-[#1a2921] hover:bg-[#24392e] border border-white/12 text-[#d7e2d5] flex items-center justify-center cursor-pointer shrink-0"
              >
                {weaponPanelCollapsed ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Attack Cooldown Bar (Expanded only) */}
          {!isWeaponHudCompact && (
            <div className="h-1 rounded-full bg-[#1a2a21] overflow-hidden mb-1.5">
              <div
                className="h-full bg-[#e5a93c] transition-[width] duration-75 ease-linear"
                style={{
                  width: `${Math.round((1 - (hud.weaponCooldownRatio ?? 0)) * 100)}%`,
                }}
              />
            </div>
          )}

          {/* Equipped Weapon Durability (Expanded only) */}
          {!isWeaponHudCompact &&
            hud.equippedWeapon?.maxDurability &&
            hud.equippedWeapon.durability !== undefined && (
              <div className="flex items-center gap-2 mb-1.5">
                <div className="flex-1 h-1 rounded-full bg-[#1a2a21] overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-150 ${
                      hud.equippedWeapon.durability / hud.equippedWeapon.maxDurability < 0.25
                        ? 'bg-[#e05a47]'
                        : 'bg-[#7cd6b8]'
                    }`}
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          (hud.equippedWeapon.durability /
                            hud.equippedWeapon.maxDurability) *
                            100,
                        ),
                      )}%`,
                    }}
                  />
                </div>
                <span className="font-mono-num text-[9px] text-[#9fb5a3]">
                  {hud.equippedWeapon.durability}/{hud.equippedWeapon.maxDurability}
                </span>
              </div>
            )}

          {/* Strict Fixed 4-Slot Weapon Hotbar */}
          <div
            data-testid="weapon-hotbar-grid"
            className="grid grid-cols-4 gap-1"
          >
            {fixedWeaponHotbarSlots.map((weapon, idx) => {
              const slotHeightClass = isWeaponHudCompact
                ? 'h-8'
                : showMobileControls
                  ? weaponHudPlacement.compactSlots
                    ? 'h-8'
                    : 'h-9'
                  : 'h-10';

              if (!weapon) {
                return (
                  <div
                    key={`hotbar-empty-${idx}`}
                    data-testid={`weapon-hotbar-slot-${idx}`}
                    aria-label={t.weaponHotbarSlotLabel(idx + 1)}
                    className={`${slotHeightClass} min-w-0 rounded-lg border border-dashed border-white/12 bg-[#0a140f]/75 flex items-center justify-center text-[10px] font-mono-num text-[#58705e] select-none`}
                  >
                    {idx + 1}
                  </div>
                );
              }

              const active = weapon.equipped;
              return (
                <button
                  key={`hotbar-slot-${idx}`}
                  type="button"
                  data-testid={`weapon-slot-btn-${weapon.itemId}`}
                  data-hotbar-slot={idx}
                  onClick={() => {
                    if (!weapon.equipped) {
                      onSelectWeaponSlot?.(weapon.slotIndex);
                    }
                  }}
                  aria-pressed={active}
                  title={isRtl ? weapon.nameAr : weapon.name}
                  className={`${slotHeightClass} min-w-0 px-1 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#22392c] border-[#e5a93c]/85 text-[#ffffff] shadow-[0_0_0_1px_rgba(229,169,60,0.3)]'
                      : 'bg-[#121f18] border-white/12 text-[#b7c8b8] hover:bg-[#192b21]'
                  }`}
                >
                  {!showMobileControls && (
                    <span className="font-mono-num text-[10px] text-[#e5a93c] shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <ModAwareItemIcon
                    itemId={weapon.itemId}
                    className="w-4 h-4 shrink-0"
                    fallback={<WeaponMiniGlyph kind={weapon.kind} />}
                  />
                </button>
              );
            })}
          </div>

          {!isWeaponHudCompact && !showMobileControls && (
            <div className="mt-1.5 text-[10px] text-[#8fa593] text-center">
              {t.weaponSwitchKeyHint}
            </div>
          )}
        </div>
        );
      })()}

      {/* Exact 5.0-Second Sleep Fade-To-Black Overlay */}
      {hud.isSleeping && (
        <div
          data-testid="sleep-transition-overlay"
          className="fixed inset-0 z-50 bg-[#040705] flex items-center justify-center pointer-events-auto"
          style={{
            opacity: Math.min(
              1,
              Math.sin(Math.max(0, Math.min(1, hud.sleepProgress ?? 0)) * Math.PI) * 1.45,
            ),
          }}
        >
          <div dir={isRtl ? 'rtl' : 'ltr'} className="px-6 py-3 text-center select-none">
            <Moon className="w-8 h-8 text-[#92b4ed] mx-auto mb-3 animate-pulse" />
            <p className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#eef3ed]">
              {t.sleepTransitionLabel}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

const WeaponMiniGlyph: React.FC<{ kind: WeaponSlotHudView['kind'] }> = ({ kind }) => {
  if (kind === 'axe') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 19 16 8" />
        <path d="M12.5 5.5c2.8-1 5.8.2 6.8 3-.7 2.1-2.5 3.6-4.7 3.9L12.5 5.5Z" />
      </svg>
    );
  }
  if (kind === 'bow') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 18C13.5 18 18 13.5 18 6" />
        <path d="M6 18 18 6" strokeOpacity="0.6" />
        <path d="M9 15 19.5 4.5" />
      </svg>
    );
  }
  if (kind === 'spear') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4.5 19.5 17 7" />
        <path d="m14.5 5 4.5-.5-.5 4.5-2.5 1-2.5-2.5 1-2.5Z" />
      </svg>
    );
  }
  if (kind === 'crossbow') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12h14" />
        <path d="M14 5c3.2 2.4 3.2 11.6 0 14" />
      </svg>
    );
  }
  if (kind === 'knife') {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5.5 18.5 10 14" />
        <path d="m10 14 7.5-7.5c.8 1.8.4 4.2-1.2 5.8L12 16.5 10 14Z" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19.5 4.5 9 15" />
      <path d="m6.5 12.5 5 5" />
      <path d="m4.5 19.5 3-3" />
    </svg>
  );
};


const WeatherGlyph: React.FC<{ state: WeatherState; className?: string }> = ({
  state,
  className = 'w-4 h-4',
}) => {
  switch (state) {
    case 'cloudy':
      return <Cloud className={`${className} text-[#c5d4e2]`} />;
    case 'rain':
      return <CloudRain className={`${className} text-[#7fb7eb]`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-[#92b4ed]`} />;
    case 'fog':
      return <CloudFog className={`${className} text-[#b7c8ce]`} />;
    case 'clear':
    default:
      return <Sun className={`${className} text-[#f2c464]`} />;
  }
};
