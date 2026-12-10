import type React from 'react';
import {
  DEFAULT_MOBILE_SETTINGS,
  type MobileControlId,
  type MobileControlSettings,
} from '../types';
import {
  computeControlBox,
  type ResolvedControlBox,
  type SafeAreaRect,
} from './MobileLayoutStore';

export interface WeaponHudLayoutBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface WeaponHudPlacement {
  mode: 'desktop' | 'mobile-portrait' | 'mobile-landscape';
  widthPx: number;
  heightPx: number;
  compactSlots: boolean;
  forceCompactStats: boolean;
  box: WeaponHudLayoutBox;
  style: React.CSSProperties;
}

export interface WeaponHudPlacementParams {
  viewportWidth: number;
  viewportHeight: number;
  safeRect: SafeAreaRect;
  showMobileControls: boolean;
  isPortrait: boolean;
  mobileSettings?: MobileControlSettings;
  collapsed: boolean;
  hasEquippedDurability?: boolean;
  hasEquippedRangedArrows?: boolean;
}

function boxesOverlap(a: WeaponHudLayoutBox, b: WeaponHudLayoutBox, gap = 0): boolean {
  return !(
    a.right + gap <= b.left ||
    a.left >= b.right + gap ||
    a.bottom + gap <= b.top ||
    a.top >= b.bottom + gap
  );
}

function toBox(box: ResolvedControlBox): WeaponHudLayoutBox {
  return {
    left: box.left,
    top: box.top,
    right: box.left + box.width,
    bottom: box.top + box.height,
    width: box.width,
    height: box.height,
  };
}

function getVisibleMobileControlBoxes(
  safeRect: SafeAreaRect,
  isPortrait: boolean,
  mobileSettings?: MobileControlSettings,
): Partial<Record<MobileControlId, WeaponHudLayoutBox>> {
  const effSettings = mobileSettings ?? DEFAULT_MOBILE_SETTINGS;
  const activeLayout = isPortrait
    ? effSettings.layouts.portrait
    : effSettings.layouts.landscape;
  const movementMode = effSettings.movementControlMode ?? 'joystick';
  const activePadId: MobileControlId = movementMode === 'dpad' ? 'dpad' : 'joystick';

  const ids: MobileControlId[] = [activePadId];
  if (movementMode === 'joystick') ids.push('sprint');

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
      ids.push(id);
    }
  }

  const out: Partial<Record<MobileControlId, WeaponHudLayoutBox>> = {};
  for (const id of ids) {
    const item = activeLayout[id];
    if (!item || !item.visible) continue;
    out[id] = toBox(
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
  return out;
}

export function estimateWeaponHudHeight(params: {
  showMobileControls: boolean;
  collapsed: boolean;
  hasEquippedDurability?: boolean;
  hasEquippedRangedArrows?: boolean;
}): number {
  const {
    showMobileControls,
    collapsed,
    hasEquippedDurability = false,
    hasEquippedRangedArrows = false,
  } = params;
  if (collapsed) {
    return showMobileControls ? 62 : 68;
  }
  let h = showMobileControls ? 90 : 124;
  if (hasEquippedDurability) h += showMobileControls ? 10 : 14;
  if (hasEquippedRangedArrows) h += showMobileControls ? 12 : 14;
  return h;
}

export function computeWeaponHudPlacement(
  params: WeaponHudPlacementParams,
): WeaponHudPlacement {
  const {
    viewportWidth,
    viewportHeight,
    safeRect,
    showMobileControls,
    isPortrait,
    mobileSettings,
    collapsed,
    hasEquippedDurability = false,
    hasEquippedRangedArrows = false,
  } = params;

  const estHeight = estimateWeaponHudHeight({
    showMobileControls,
    collapsed,
    hasEquippedDurability,
    hasEquippedRangedArrows,
  });
  const compactHeight = estimateWeaponHudHeight({
    showMobileControls,
    collapsed: true,
    hasEquippedDurability: false,
    hasEquippedRangedArrows: false,
  });

  if (!showMobileControls) {
    const widthPx = 244;
    const rightGap = Math.max(14, Math.round(safeRect.insets.right));
    const bottomGap = Math.max(14, Math.round(safeRect.insets.bottom));
    const right = viewportWidth - rightGap;
    const left = right - widthPx;
    const bottom = viewportHeight - bottomGap;
    const top = bottom - estHeight;
    return {
      mode: 'desktop',
      widthPx,
      heightPx: estHeight,
      compactSlots: false,
      forceCompactStats: false,
      box: { left, top, right, bottom, width: widthPx, height: estHeight },
      style: {
        width: `${widthPx}px`,
        maxWidth: `${widthPx}px`,
        bottom: 'max(14px, env(safe-area-inset-bottom, 0px))',
        right: 'max(14px, env(safe-area-inset-right, 0px))',
      },
    };
  }

  const controlBoxes = getVisibleMobileControlBoxes(safeRect, isPortrait, mobileSettings);
  const allControlBoxes = Object.values(controlBoxes).filter(
    (b): b is WeaponHudLayoutBox => Boolean(b),
  );

  if (!isPortrait) {
    // Landscape: fixed compact 4-slot bar centered in the free bottom middle zone
    // between movement pad (left) and action buttons (right).
    const bottomGap = Math.max(10, Math.round(safeRect.insets.bottom));
    const bottom = viewportHeight - bottomGap;
    const top = bottom - estHeight;
    const padBox = controlBoxes.dpad ?? controlBoxes.joystick ?? null;

    let minRightBound = viewportWidth - Math.max(10, Math.round(safeRect.insets.right));
    let maxLeftBound = Math.max(10, Math.round(safeRect.insets.left));

    for (const box of allControlBoxes) {
      if (box.bottom < top - 8 || box.top > bottom + 8) continue;
      if (box === padBox || box.left + box.width * 0.5 < viewportWidth * 0.42) {
        maxLeftBound = Math.max(maxLeftBound, box.right + 8);
      } else {
        minRightBound = Math.min(minRightBound, box.left - 8);
      }
    }

    const freeSpan = Math.max(136, minRightBound - maxLeftBound);
    const widthPx = Math.max(140, Math.min(204, freeSpan));
    const idealLeft = Math.round(viewportWidth * 0.5 - widthPx * 0.5);
    const left = Math.round(
      Math.max(maxLeftBound, Math.min(minRightBound - widthPx, idealLeft)),
    );
    const right = left + widthPx;

    return {
      mode: 'mobile-landscape',
      widthPx,
      heightPx: estHeight,
      compactSlots: widthPx < 176,
      forceCompactStats: false,
      box: { left, top, right, bottom, width: widthPx, height: estHeight },
      style: {
        width: `${widthPx}px`,
        maxWidth: `${widthPx}px`,
        bottom: `${bottomGap}px`,
        left: `${left}px`,
      },
    };
  }

  // Portrait mobile
  const leftGap = Math.max(10, Math.round(safeRect.insets.left));
  const bottomGap = Math.max(10, Math.round(safeRect.insets.bottom));
  const bottomY = viewportHeight - bottomGap;

  const bottomRowIds: MobileControlId[] = [
    'camera',
    'quests',
    'inventory',
    'map',
    'pause',
  ];
  const bottomRowBoxes = bottomRowIds
    .map((id) => controlBoxes[id])
    .filter((b): b is WeaponHudLayoutBox => Boolean(b));

  const bottomStripBlockingLeft = bottomRowBoxes
    .filter((b) => b.bottom >= bottomY - estHeight - 4 && b.left > leftGap + 80)
    .reduce((minL, b) => Math.min(minL, b.left), viewportWidth - 10);

  const availBottomLeftWidth = Math.max(112, bottomStripBlockingLeft - 6 - leftGap);

  const makePortraitBox = (w: number, bY: number, h: number): WeaponHudLayoutBox => ({
    left: leftGap,
    top: bY - h,
    right: leftGap + w,
    bottom: bY,
    width: w,
    height: h,
  });

  // 1. Bottom-left beside utility row with full height (when width >= 144 and height clears pad)
  const candidateA = makePortraitBox(Math.min(168, availBottomLeftWidth), bottomY, estHeight);
  if (
    availBottomLeftWidth >= 144 &&
    !allControlBoxes.some((b) => boxesOverlap(candidateA, b, 4))
  ) {
    return {
      mode: 'mobile-portrait',
      widthPx: candidateA.width,
      heightPx: estHeight,
      compactSlots: candidateA.width < 156,
      forceCompactStats: false,
      box: candidateA,
      style: {
        width: `${candidateA.width}px`,
        maxWidth: `${candidateA.width}px`,
        bottom: `${bottomGap}px`,
        left: `${leftGap}px`,
      },
    };
  }

  // 2. Above bottom utility strip when height clears movement pad & actions cleanly
  if (bottomRowBoxes.length > 0) {
    const highestRowTop = bottomRowBoxes.reduce(
      (minT, b) => Math.min(minT, b.top),
      bottomY,
    );
    const aboveRowBottomY = Math.max(estHeight + 8, highestRowTop - 6);
    const candidateBWidth = Math.min(168, Math.max(136, viewportWidth - leftGap * 2));
    const candidateB = makePortraitBox(candidateBWidth, aboveRowBottomY, estHeight);
    if (!allControlBoxes.some((b) => boxesOverlap(candidateB, b, 4))) {
      return {
        mode: 'mobile-portrait',
        widthPx: candidateB.width,
        heightPx: estHeight,
        compactSlots: candidateB.width < 156,
        forceCompactStats: false,
        box: candidateB,
        style: {
          width: `${candidateB.width}px`,
          maxWidth: `${candidateB.width}px`,
          bottom: `${viewportHeight - aboveRowBottomY}px`,
          left: `${leftGap}px`,
        },
      };
    }
  }

  // 3. Narrow/short screen bottom-left at full height if it clears all controls
  const safeNarrowWidth = Math.min(168, availBottomLeftWidth);
  const candidateC = makePortraitBox(safeNarrowWidth, bottomY, estHeight);
  if (!allControlBoxes.some((b) => boxesOverlap(candidateC, b, 2))) {
    return {
      mode: 'mobile-portrait',
      widthPx: candidateC.width,
      heightPx: estHeight,
      compactSlots: true,
      forceCompactStats: false,
      box: candidateC,
      style: {
        width: `${candidateC.width}px`,
        maxWidth: `${candidateC.width}px`,
        bottom: `${bottomGap}px`,
        left: `${leftGap}px`,
      },
    };
  }

  // 4. Very tight short portrait screen (e.g. 360x640 with large D-Pad): use compact height
  const candidateCompact = makePortraitBox(safeNarrowWidth, bottomY, compactHeight);
  if (!allControlBoxes.some((b) => boxesOverlap(candidateCompact, b, 2))) {
    return {
      mode: 'mobile-portrait',
      widthPx: candidateCompact.width,
      heightPx: compactHeight,
      compactSlots: true,
      forceCompactStats: true,
      box: candidateCompact,
      style: {
        width: `${candidateCompact.width}px`,
        maxWidth: `${candidateCompact.width}px`,
        bottom: `${bottomGap}px`,
        left: `${leftGap}px`,
      },
    };
  }

  // 5. Extreme enlarged-pad fallback: sit directly above the movement pad on the left
  const padBox = controlBoxes.dpad ?? controlBoxes.joystick;
  const abovePadBottomY = padBox
    ? Math.max(compactHeight + 8, padBox.top - 6)
    : bottomY;
  const abovePadBox = makePortraitBox(168, abovePadBottomY, compactHeight);
  return {
    mode: 'mobile-portrait',
    widthPx: abovePadBox.width,
    heightPx: compactHeight,
    compactSlots: false,
    forceCompactStats: true,
    box: abovePadBox,
    style: {
      width: `${abovePadBox.width}px`,
      maxWidth: `${abovePadBox.width}px`,
      bottom: `${viewportHeight - abovePadBottomY}px`,
      left: `${leftGap}px`,
    },
  };
}
