import type React from 'react';
import {
  DEFAULT_MOBILE_SETTINGS,
  type MobileControlId,
  type MobileControlSettings,
  type TransportHudSnapshot,
} from '../types';
import {
  computeControlBox,
  type ResolvedControlBox,
  type SafeAreaRect,
} from './MobileLayoutStore';
import { computeWeaponHudPlacement } from './WeaponHudLayout';

export interface LayoutBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type TransportHudSlot =
  | 'desktop-bottom-left'
  | 'mobile-left-column'
  | 'mobile-upper-right';

export interface TransportHudPlacement {
  mode: 'desktop' | 'mobile-portrait' | 'mobile-landscape';
  slot: TransportHudSlot;
  compact: boolean;
  veryCompact: boolean;
  maxWidthPx: number;
  maxHeightPx: number;
  leftHudReservePx: number;
  estimatedBox: LayoutBox;
  style: React.CSSProperties;
}

export interface TransportHudPlacementParams {
  viewportWidth: number;
  viewportHeight: number;
  safeRect: SafeAreaRect;
  showMobileControls: boolean;
  isPortrait: boolean;
  mobileSettings?: MobileControlSettings;
  hudPanelCollapsed: boolean;
  isMultiplayer: boolean;
  hasControllerToggle: boolean;
  leftHudBottomPx?: number | null;
  leftHudLeftPx?: number | null;
  transport?: TransportHudSnapshot | null;
}

export function rectsOverlap(a: LayoutBox, b: LayoutBox, gap = 0): boolean {
  return !(
    a.right + gap <= b.left ||
    a.left >= b.right + gap ||
    a.bottom + gap <= b.top ||
    a.top >= b.bottom + gap
  );
}

function fromControlBox(box: ResolvedControlBox): LayoutBox {
  return {
    left: box.left,
    top: box.top,
    right: box.left + box.width,
    bottom: box.top + box.height,
    width: box.width,
    height: box.height,
  };
}

function estimateTransportCardHeight(
  transport: TransportHudSnapshot | null | undefined,
  compact: boolean,
  veryCompact = false,
): number {
  if (!transport) return compact ? 70 : 92;

  let h = veryCompact ? 10 : compact ? 12 : 16; // top + bottom padding & borders
  if (transport.mountedAnimal) {
    h += veryCompact ? 38 : compact ? 40 : 48;
  } else if (transport.drivenCart) {
    h += veryCompact ? 40 : compact ? 42 : 50;
  } else if (transport.nearbyTargetLabel) {
    h += veryCompact ? 17 : compact ? 19 : 24;
  }
  const leashedListCount = transport.leashedAnimals?.length ?? 0;
  if (leashedListCount > 0) {
    const headerH = veryCompact ? 16 : compact ? 18 : 20;
    const rowH = veryCompact ? 18 : compact ? 20 : 22;
    const shownRows = Math.min(leashedListCount, compact ? 3 : 4);
    h += headerH + shownRows * rowH;
  } else if (transport.leashedAnimal) {
    h += veryCompact ? 16 : compact ? 18 : 22;
  }
  const caravanCount = transport.caravanMembers?.length ?? 0;
  if (caravanCount > 1) {
    const headerH = veryCompact ? 16 : compact ? 18 : 20;
    const rowH = veryCompact ? 18 : compact ? 20 : 22;
    const shownRows = Math.min(caravanCount, compact ? 3 : 5);
    h += headerH + shownRows * rowH;
  }
  if (transport.companionDog) {
    h += veryCompact ? 56 : compact ? 64 : 74;
    if ((transport.ownedDogsCount ?? 0) > 1) {
      h += veryCompact ? 24 : compact ? 26 : 30;
    }
  }
  const actionCount = transport.actions?.length ?? 0;
  if (actionCount > 0) {
    const rows = actionCount > 3 ? 2 : 1;
    const btnH = veryCompact ? 26 : compact ? 28 : 32;
    h += rows * btnH + (rows > 1 ? 4 : 0);
  }
  const hasMultiRow =
    leashedListCount > 1 || caravanCount > 1 || Boolean(transport.companionDog);
  const maxCap = hasMultiRow ? (compact ? 196 : 264) : 128;
  return Math.max(52, Math.min(maxCap, h));
}

function getCenterGameplayExclusionZone(
  viewportWidth: number,
  viewportHeight: number,
  isPortrait: boolean,
): LayoutBox {
  if (isPortrait) {
    const left = Math.round(viewportWidth * 0.25);
    const right = Math.round(viewportWidth * 0.75);
    const top = Math.round(viewportHeight * 0.31);
    const bottom = Math.round(viewportHeight * 0.61);
    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  }
  const left = Math.round(viewportWidth * 0.34);
  const right = Math.round(viewportWidth * 0.66);
  const top = Math.round(viewportHeight * 0.26);
  const bottom = Math.round(viewportHeight * 0.74);
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

export function computeTransportHudPlacement(
  params: TransportHudPlacementParams,
): TransportHudPlacement {
  const {
    viewportWidth,
    viewportHeight,
    safeRect,
    showMobileControls,
    isPortrait,
    mobileSettings,
    hudPanelCollapsed,
    isMultiplayer,
    hasControllerToggle,
    leftHudBottomPx = null,
    leftHudLeftPx = null,
    transport = null,
  } = params;

  if (!showMobileControls) {
    const maxWidthPx = Math.min(Math.round(viewportWidth * 0.9), 352);
    const estH = estimateTransportCardHeight(transport, false);
    const left = Math.max(14, Math.round(safeRect.insets.left));
    const bottom = viewportHeight - Math.max(16, Math.round(safeRect.insets.bottom));
    return {
      mode: 'desktop',
      slot: 'desktop-bottom-left',
      compact: false,
      veryCompact: false,
      maxWidthPx,
      maxHeightPx: Math.max(140, Math.round(viewportHeight * 0.45)),
      leftHudReservePx: 0,
      estimatedBox: {
        left,
        top: bottom - estH,
        right: left + maxWidthPx,
        bottom,
        width: maxWidthPx,
        height: estH,
      },
      style: {
        bottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
        left: 'max(14px, env(safe-area-inset-left, 0px))',
        maxWidth: 'min(90vw, 22rem)',
      },
    };
  }

  const effSettings = mobileSettings ?? DEFAULT_MOBILE_SETTINGS;
  const activeLayout = isPortrait
    ? effSettings.layouts.portrait
    : effSettings.layouts.landscape;
  const movementMode = effSettings.movementControlMode ?? 'joystick';
  const activePadId: MobileControlId = movementMode === 'dpad' ? 'dpad' : 'joystick';

  const visibleControlIds: MobileControlId[] = [activePadId];
  if (movementMode === 'joystick') visibleControlIds.push('sprint');
  const buttonIds: MobileControlId[] = [
    'jump',
    'attack',
    'interact',
    'inventory',
    'map',
    'pause',
    'quests',
    'camera',
  ];
  for (const id of buttonIds) {
    if (
      activeLayout[id]?.visible &&
      effSettings.visibleButtons[id as keyof typeof effSettings.visibleButtons] !== false
    ) {
      visibleControlIds.push(id);
    }
  }

  const controlBoxes: Partial<Record<MobileControlId, LayoutBox>> = {};
  for (const id of visibleControlIds) {
    const item = activeLayout[id];
    if (!item || !item.visible) continue;
    controlBoxes[id] = fromControlBox(
      computeControlBox(
        id,
        item,
        safeRect,
        effSettings.controlSize,
        effSettings.joystickSize,
        effSettings.buttonSize,
      ),
    );
  }

  const padBox = controlBoxes[activePadId] ?? null;

  // Estimate Minimap card box
  const minimapBox: LayoutBox = isPortrait
    ? (() => {
        const rightGap = Math.max(10, Math.round(safeRect.insets.right));
        const top = Math.max(10, Math.round(safeRect.insets.top));
        const w = Math.round(Math.min(156, viewportWidth * 0.43));
        const h = 98;
        const right = viewportWidth - rightGap;
        return { left: right - w, top, right, bottom: top + h, width: w, height: h };
      })()
    : (() => {
        const rightGap = Math.max(10, Math.round(safeRect.insets.right));
        const top = Math.max(58, Math.round(safeRect.insets.top + 54));
        const w = 82;
        const h = 96;
        const right = viewportWidth - rightGap;
        return { left: right - w, top, right, bottom: top + h, width: w, height: h };
      })();

  // Compute exact Weapon HUD box using shared non-overlapping layout solver
  const weaponHudBox: LayoutBox = computeWeaponHudPlacement({
    viewportWidth,
    viewportHeight,
    safeRect,
    showMobileControls,
    isPortrait,
    mobileSettings: effSettings,
    collapsed: false,
    hasEquippedDurability: true,
    hasEquippedRangedArrows: false,
  }).box;

  const veryCompact = isPortrait ? viewportWidth < 380 : viewportHeight < 380 || viewportWidth < 680;
  const estHeight = estimateTransportCardHeight(transport, true, veryCompact);

  const leftAnchorPx = isPortrait
    ? Math.max(10, Math.round(safeRect.insets.left))
    : Math.max(10, Math.round(safeRect.insets.left + viewportWidth * 0.015));
  const topAnchorPx = isPortrait
    ? Math.max(10, Math.round(safeRect.insets.top))
    : Math.max(12, Math.round(safeRect.insets.top + viewportHeight * 0.015));

  const leftPx = leftHudLeftPx ?? leftAnchorPx;
  const centerZone = getCenterGameplayExclusionZone(viewportWidth, viewportHeight, isPortrait);

  // Max width for left-column transport card so it stays on the perimeter away from center & minimap
  const leftMaxWidthPx = isPortrait
    ? Math.max(
        152,
        Math.min(
          212,
          Math.round(viewportWidth * 0.53),
          minimapBox.left - 8 - leftPx,
        ),
      )
    : Math.max(
        164,
        Math.min(
          228,
          Math.round(safeRect.width * 0.32),
          Math.max(164, centerZone.left - 4 - leftPx),
        ),
      );

  // Floor of the left column (must remain cleanly above joystick/dpad, weapon HUD, and center gameplay zone)
  let leftColumnFloor = safeRect.bottom - 8;
  if (padBox) {
    const overlapsPadX =
      padBox.left < leftPx + leftMaxWidthPx + 10 && padBox.right > leftPx - 10;
    if (overlapsPadX && padBox.top > topAnchorPx + 56) {
      leftColumnFloor = Math.min(leftColumnFloor, padBox.top - 8);
    }
  }
  if (isPortrait) {
    const overlapsWeaponX =
      weaponHudBox.left < leftPx + leftMaxWidthPx + 8 && weaponHudBox.right > leftPx - 8;
    if (overlapsWeaponX) {
      leftColumnFloor = Math.min(leftColumnFloor, weaponHudBox.top - 8);
    }
  }
  const overlapsCenterX =
    leftPx + leftMaxWidthPx > centerZone.left && leftPx < centerZone.right;
  if (overlapsCenterX && centerZone.top > topAnchorPx + 56) {
    leftColumnFloor = Math.min(leftColumnFloor, centerZone.top - 2);
  }

  const totalLeftColumnSpan = Math.max(0, leftColumnFloor - topAnchorPx);
  const minComfortableVitalsPx = hudPanelCollapsed
    ? 48 + (isMultiplayer ? 38 : 0) + (hasControllerToggle ? 32 : 0)
    : 64 + (isMultiplayer ? 36 : 0) + (hasControllerToggle ? 30 : 0);

  const rawReservedVitalsCap = leftColumnFloor - (estHeight + 8);
  const defaultEstimatedLeftBottom = Math.min(
    hudPanelCollapsed ? leftColumnFloor : Math.max(topAnchorPx + minComfortableVitalsPx, rawReservedVitalsCap),
    topAnchorPx +
      (hudPanelCollapsed ? 48 : isPortrait ? 168 : 112) +
      (isMultiplayer ? 38 : 0) +
      (hasControllerToggle ? 30 : 0),
  );

  const effectiveLeftHudBottom =
    leftHudBottomPx !== null && Number.isFinite(leftHudBottomPx)
      ? Math.min(leftHudBottomPx, Math.max(topAnchorPx + minComfortableVitalsPx, rawReservedVitalsCap))
      : defaultEstimatedLeftBottom;

  const leftTopPx = Math.round(effectiveLeftHudBottom + 6);
  const leftAvailHeight = leftColumnFloor - leftTopPx;

  const leftCandidateBox: LayoutBox = {
    left: leftPx,
    top: leftTopPx,
    right: leftPx + leftMaxWidthPx,
    bottom: leftTopPx + Math.min(estHeight, Math.max(0, leftAvailHeight)),
    width: leftMaxWidthPx,
    height: Math.min(estHeight, Math.max(0, leftAvailHeight)),
  };

  const leftHitsControl = Object.values(controlBoxes).some(
    (b) => b && rectsOverlap(leftCandidateBox, b, 6),
  );
  const leftHitsCenter = rectsOverlap(leftCandidateBox, centerZone, 0);
  const leftFitsComfortably =
    !leftHitsControl &&
    !leftHitsCenter &&
    leftAvailHeight >= Math.min(62, estHeight) &&
    totalLeftColumnSpan >= minComfortableVitalsPx + Math.min(62, estHeight);

  // Upper-Right fallback slot (used only if left column is blocked by expanded HUD + MP + tiny height, or customized joystick)
  if (!leftFitsComfortably) {
    if (!isPortrait) {
      const upperRightGap = 8;
      const rightEdge = minimapBox.left - upperRightGap;
      const topRowIds: MobileControlId[] = ['camera', 'quests', 'inventory', 'map', 'pause'];
      const topRowBottom = Math.max(
        58,
        Math.round(safeRect.insets.top + 54),
        ...topRowIds.map((id) => controlBoxes[id]?.bottom ?? 0),
      );
      const topY = Math.round(topRowBottom + 8);
      const maxRightWidth = Math.max(
        164,
        Math.min(220, rightEdge - Math.max(centerZone.right + 4, Math.round(viewportWidth * 0.52))),
      );
      const upperRightLeft = rightEdge - maxRightWidth;
      const upperRightFloor = Math.min(
        safeRect.bottom - 10,
        weaponHudBox.top - 8,
      );
      const upperRightBox: LayoutBox = {
        left: upperRightLeft,
        top: topY,
        right: rightEdge,
        bottom: topY + estHeight,
        width: maxRightWidth,
        height: estHeight,
      };
      const hitsControlUpperRight = Object.values(controlBoxes).some(
        (b) => b && rectsOverlap(upperRightBox, b, 6),
      );
      const hitsCenterUpperRight = rectsOverlap(upperRightBox, centerZone, 4);

      if (!hitsControlUpperRight && !hitsCenterUpperRight && upperRightFloor - topY >= 64) {
        return {
          mode: 'mobile-landscape',
          slot: 'mobile-upper-right',
          compact: true,
          veryCompact,
          maxWidthPx: maxRightWidth,
          maxHeightPx: Math.max(68, upperRightFloor - topY),
          leftHudReservePx: 0,
          estimatedBox: upperRightBox,
          style: {
            top: `${topY}px`,
            right: `${Math.max(10, viewportWidth - rightEdge)}px`,
            maxWidth: `${maxRightWidth}px`,
            maxHeight: `${Math.max(68, upperRightFloor - topY)}px`,
          },
        };
      }
    } else {
      const topY = Math.max(170, Math.round(safeRect.insets.top + 166));
      const rightGap = Math.max(10, Math.round(safeRect.insets.right));
      const rightEdge = viewportWidth - rightGap;
      const maxRightWidth = Math.max(156, Math.min(198, Math.round(viewportWidth * 0.52)));
      const upperRightLeft = rightEdge - maxRightWidth;
      const floor = Math.min(
        safeRect.bottom - 10,
        controlBoxes.attack ? controlBoxes.attack.top - 8 : safeRect.bottom - 10,
      );
      const upperRightBox: LayoutBox = {
        left: upperRightLeft,
        top: topY,
        right: rightEdge,
        bottom: topY + estHeight,
        width: maxRightWidth,
        height: estHeight,
      };
      const hitsControlUpperRight = Object.values(controlBoxes).some(
        (b) => b && rectsOverlap(upperRightBox, b, 6),
      );
      if (!hitsControlUpperRight && floor - topY >= 64) {
        return {
          mode: 'mobile-portrait',
          slot: 'mobile-upper-right',
          compact: true,
          veryCompact,
          maxWidthPx: maxRightWidth,
          maxHeightPx: Math.max(68, floor - topY),
          leftHudReservePx: 0,
          estimatedBox: upperRightBox,
          style: {
            top: `${topY}px`,
            right: `${rightGap}px`,
            maxWidth: `${maxRightWidth}px`,
            maxHeight: `${Math.max(68, floor - topY)}px`,
          },
        };
      }
    }
  }

  // Primary clean perimeter slot: Left Column directly beneath Left HUD Vitals, strictly above Joystick/Weapon HUD
  const clampedTop = Math.max(topAnchorPx + 48, Math.min(leftTopPx, Math.max(topAnchorPx + 48, leftColumnFloor - 64)));
  const finalMaxHeight = Math.max(64, leftColumnFloor - clampedTop);
  const reservePx = hudPanelCollapsed
    ? 0
    : Math.min(estHeight + 8, Math.max(0, totalLeftColumnSpan - 72));

  return {
    mode: isPortrait ? 'mobile-portrait' : 'mobile-landscape',
    slot: 'mobile-left-column',
    compact: true,
    veryCompact,
    maxWidthPx: leftMaxWidthPx,
    maxHeightPx: finalMaxHeight,
    leftHudReservePx: reservePx,
    estimatedBox: {
      left: leftPx,
      top: clampedTop,
      right: leftPx + leftMaxWidthPx,
      bottom: clampedTop + Math.min(estHeight, finalMaxHeight),
      width: leftMaxWidthPx,
      height: Math.min(estHeight, finalMaxHeight),
    },
    style: {
      top: `${clampedTop}px`,
      left: `${leftPx}px`,
      maxWidth: `${leftMaxWidthPx}px`,
      maxHeight: `${finalMaxHeight}px`,
    },
  };
}
