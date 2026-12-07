import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  computeControlBox,
  type SafeAreaRect,
} from './src/game/input/MobileLayoutStore';
import {
  computeTransportHudPlacement,
  rectsOverlap,
  type LayoutBox,
} from './src/game/input/TransportHudLayout';
import {
  DEFAULT_MOBILE_SETTINGS,
  type MobileControlId,
  type MobileControlSettings,
  type PlayerHudSnapshot,
  type TransportHudSnapshot,
} from './src/game/types';
import { HudOverlay } from './src/components/HudOverlay';
import { MobileControlsOverlay } from './src/components/MobileControlsOverlay';

function makeSafeRect(
  vw: number,
  vh: number,
  insets = { top: 0, right: 0, bottom: 0, left: 0 },
): SafeAreaRect {
  const margin = 8;
  const left = Math.round(insets.left + margin);
  const top = Math.round(insets.top + margin);
  const right = Math.round(Math.max(left + 160, vw - insets.right - margin));
  const bottom = Math.round(Math.max(top + 160, vh - insets.bottom - margin));
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(160, right - left),
    height: Math.max(160, bottom - top),
    viewportWidth: vw,
    viewportHeight: vh,
    insets,
  };
}

function getControlBoxes(
  settings: MobileControlSettings,
  safeRect: SafeAreaRect,
  isPortrait: boolean,
): Record<string, LayoutBox> {
  const layout = isPortrait ? settings.layouts.portrait : settings.layouts.landscape;
  const movementMode = settings.movementControlMode ?? 'joystick';
  const ids: MobileControlId[] = [
    movementMode === 'dpad' ? 'dpad' : 'joystick',
    ...(movementMode === 'joystick' ? (['sprint'] as MobileControlId[]) : []),
    'jump',
    'attack',
    'interact',
    'inventory',
    'map',
    'pause',
    'quests',
    'camera',
  ];
  const out: Record<string, LayoutBox> = {};
  for (const id of ids) {
    const item = layout[id];
    if (!item?.visible) continue;
    const b = computeControlBox(
      id,
      item,
      safeRect,
      settings.controlSize,
      settings.joystickSize,
      settings.buttonSize,
    );
    out[id] = {
      left: b.left,
      top: b.top,
      right: b.left + b.width,
      bottom: b.top + b.height,
      width: b.width,
      height: b.height,
    };
  }
  return out;
}

function getWeaponHudBox(
  vw: number,
  vh: number,
  safeRect: SafeAreaRect,
  isPortrait: boolean,
): LayoutBox {
  if (isPortrait) {
    const left = Math.max(10, Math.round(safeRect.insets.left));
    const bottom = vh - Math.max(10, Math.round(safeRect.insets.bottom));
    const w = Math.round(Math.min(164, vw * 0.46));
    const h = 90;
    return { left, top: bottom - h, right: left + w, bottom, width: w, height: h };
  }
  const bottom = vh - Math.max(12, Math.round(safeRect.insets.bottom));
  const w = 196;
  const h = 88;
  const left = Math.round(vw * 0.5 - w * 0.5);
  return { left, top: bottom - h, right: left + w, bottom, width: w, height: h };
}

function getMinimapBox(
  vw: number,
  safeRect: SafeAreaRect,
  isPortrait: boolean,
): LayoutBox {
  const rightGap = Math.max(10, Math.round(safeRect.insets.right));
  const right = vw - rightGap;
  if (isPortrait) {
    const top = Math.max(10, Math.round(safeRect.insets.top));
    const w = Math.round(Math.min(156, vw * 0.43));
    const h = 98;
    return { left: right - w, top, right, bottom: top + h, width: w, height: h };
  }
  const top = Math.max(58, Math.round(safeRect.insets.top + 54));
  const w = 82;
  const h = 96;
  return { left: right - w, top, right, bottom: top + h, width: w, height: h };
}

function getCenterExclusionZone(vw: number, vh: number, isPortrait: boolean): LayoutBox {
  if (isPortrait) {
    const left = Math.round(vw * 0.25);
    const right = Math.round(vw * 0.75);
    const top = Math.round(vh * 0.31);
    const bottom = Math.round(vh * 0.61);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }
  const left = Math.round(vw * 0.34);
  const right = Math.round(vw * 0.66);
  const top = Math.round(vh * 0.26);
  const bottom = Math.round(vh * 0.74);
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

const HORSE_DRIVER_TRANSPORT: TransportHudSnapshot = {
  mountedAnimal: {
    id: 'horse-1',
    species: 'horse',
    label: 'Chestnut Horse',
    labelAr: 'حصان كستنائي',
    stamina: 88,
    maxStamina: 100,
    exhausted: false,
    hasSaddle: true,
    hasSaddlebags: true,
    cargoUsed: 2,
    cargoSlots: 8,
    seatIndex: 0,
    seatRole: 'driver',
    seatOccupiedCount: 1,
    seatCapacity: 2,
  },
  leashedAnimal: null,
  drivenCart: null,
  nearbyTargetLabel: null,
  nearbyTargetLabelAr: null,
  nearbyTargetMeta: null,
  actions: [
    { action: 'dismount', label: 'Dismount', labelAr: 'نزول', primary: true },
    { action: 'open_cargo', label: 'Cargo', labelAr: 'الحمولة' },
    { action: 'feed', label: 'Feed', labelAr: 'إطعام' },
  ],
};

const CAMEL_PASSENGER_TRANSPORT: TransportHudSnapshot = {
  mountedAnimal: {
    id: 'camel-1',
    species: 'camel',
    label: 'Desert Camel',
    labelAr: 'جمل صحراوي',
    stamina: 74,
    maxStamina: 120,
    exhausted: false,
    hasSaddle: true,
    hasSaddlebags: true,
    cargoUsed: 1,
    cargoSlots: 10,
    seatIndex: 1,
    seatRole: 'passenger',
    seatOccupiedCount: 2,
    seatCapacity: 2,
  },
  leashedAnimal: null,
  drivenCart: null,
  nearbyTargetLabel: null,
  nearbyTargetLabelAr: null,
  nearbyTargetMeta: null,
  actions: [
    { action: 'dismount', label: 'Dismount', labelAr: 'نزول', primary: true },
    { action: 'open_cargo', label: 'Cargo', labelAr: 'الحمولة' },
  ],
};

const CART_DRIVER_TRANSPORT: TransportHudSnapshot = {
  mountedAnimal: null,
  leashedAnimal: null,
  drivenCart: {
    id: 'cart-1',
    sizeClass: 'large',
    label: 'Expedition Wagon',
    labelAr: 'عربة الرحلات',
    teamCount: 2,
    teamStaminaPct: 82,
    cargoWeightKg: 42.5,
    maxCarryWeightKg: 280,
    overloaded: false,
    usedSlots: 4,
    totalSlots: 16,
    seatIndex: 0,
    seatRole: 'driver',
    seatOccupiedCount: 2,
    seatCapacity: 4,
  },
  nearbyTargetLabel: null,
  nearbyTargetLabelAr: null,
  nearbyTargetMeta: null,
  actions: [
    { action: 'exit_cart', label: 'Exit Cart', labelAr: 'مغادرة العربة', primary: true },
    { action: 'open_cargo', label: 'Cart Cargo', labelAr: 'حمولة العربة' },
  ],
};

const CART_PASSENGER_TRANSPORT: TransportHudSnapshot = {
  ...CART_DRIVER_TRANSPORT,
  drivenCart: {
    ...CART_DRIVER_TRANSPORT.drivenCart!,
    seatIndex: 2,
    seatRole: 'passenger',
    seatOccupiedCount: 3,
    seatCapacity: 4,
  },
};

const DISMOUNTED_NEARBY_TRANSPORT: TransportHudSnapshot = {
  mountedAnimal: null,
  leashedAnimal: null,
  drivenCart: null,
  nearbyTargetLabel: 'Steppe Ox',
  nearbyTargetLabelAr: 'ثور السهوب',
  nearbyTargetMeta: '100%',
  nearbySeatOccupied: 1,
  nearbySeatCapacity: 2,
  nearbyTargetFull: false,
  actions: [
    { action: 'mount', label: 'Ride Passenger', labelAr: 'ركوب كراكب', primary: true },
    { action: 'feed', label: 'Feed', labelAr: 'إطعام' },
    { action: 'open_cargo', label: 'Cargo', labelAr: 'الحمولة' },
    { action: 'lead', label: 'Lead', labelAr: 'قيادة بالحبل' },
  ],
};

const TRANSPORT_CASES: Array<[string, TransportHudSnapshot]> = [
  ['horse-driver', HORSE_DRIVER_TRANSPORT],
  ['camel-passenger', CAMEL_PASSENGER_TRANSPORT],
  ['cart-driver', CART_DRIVER_TRANSPORT],
  ['cart-passenger', CART_PASSENGER_TRANSPORT],
  ['dismounted-nearby', DISMOUNTED_NEARBY_TRANSPORT],
];

const VIEWPORTS = [
  {
    name: 'android-portrait-small',
    vw: 360,
    vh: 640,
    isPortrait: true,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  },
  {
    name: 'android-portrait-large-notch',
    vw: 430,
    vh: 932,
    isPortrait: true,
    insets: { top: 48, right: 0, bottom: 24, left: 0 },
  },
  {
    name: 'android-landscape-small',
    vw: 640,
    vh: 360,
    isPortrait: false,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  },
  {
    name: 'android-landscape-large-cutout',
    vw: 932,
    vh: 430,
    isPortrait: false,
    insets: { top: 0, right: 16, bottom: 20, left: 48 },
  },
];

let verifiedLayouts = 0;

for (const vp of VIEWPORTS) {
  const safeRect = makeSafeRect(vp.vw, vp.vh, vp.insets);
  const centerZone = getCenterExclusionZone(vp.vw, vp.vh, vp.isPortrait);
  const minimapBox = getMinimapBox(vp.vw, safeRect, vp.isPortrait);
  const weaponBox = getWeaponHudBox(vp.vw, vp.vh, safeRect, vp.isPortrait);

  for (const movementControlMode of ['joystick', 'dpad'] as const) {
    const settings: MobileControlSettings = {
      ...DEFAULT_MOBILE_SETTINGS,
      movementControlMode,
    };
    const controls = getControlBoxes(settings, safeRect, vp.isPortrait);

    for (const hudPanelCollapsed of [true, false]) {
      for (const isMultiplayer of [false, true]) {
        for (const [tName, transport] of TRANSPORT_CASES) {
          const placement = computeTransportHudPlacement({
            viewportWidth: vp.vw,
            viewportHeight: vp.vh,
            safeRect,
            showMobileControls: true,
            isPortrait: vp.isPortrait,
            mobileSettings: settings,
            hudPanelCollapsed,
            isMultiplayer,
            hasControllerToggle: false,
            transport,
          });

          const box = placement.estimatedBox;
          const label = `${vp.name}/${movementControlMode}/collapsed=${hudPanelCollapsed}/mp=${isMultiplayer}/${tName} (slot=${placement.slot})`;

          // 1. Must never use centered 50% overlay positioning on mobile
          assert.equal(
            placement.style.transform,
            undefined,
            `${label}: must not center-transform transport bar`,
          );
          assert.notEqual(
            placement.style.left,
            '50%',
            `${label}: must not anchor at left 50%`,
          );

          // 2. Must stay completely inside viewport safe bounds
          assert.ok(box.left >= safeRect.insets.left, `${label}: left ${box.left} clipped by left safe inset`);
          assert.ok(box.top >= safeRect.insets.top, `${label}: top ${box.top} clipped by top safe inset`);
          assert.ok(
            box.right <= vp.vw - safeRect.insets.right + 1,
            `${label}: right ${box.right} exceeds safe right`,
          );
          assert.ok(
            box.bottom <= vp.vh - safeRect.insets.bottom + 1,
            `${label}: bottom ${box.bottom} exceeds safe bottom`,
          );

          // 3. Must never overlap center gameplay exclusion zone
          assert.equal(
            rectsOverlap(box, centerZone),
            false,
            `${label}: transport box ${JSON.stringify(box)} overlaps center zone ${JSON.stringify(centerZone)}`,
          );

          // 4. Must never overlap joystick/dpad, sprint, attack, jump, interact, camera, quests, inventory, map, pause
          for (const [ctrlId, ctrlBox] of Object.entries(controls)) {
            assert.equal(
              rectsOverlap(box, ctrlBox),
              false,
              `${label}: transport box ${JSON.stringify(box)} overlaps control ${ctrlId} ${JSON.stringify(ctrlBox)}`,
            );
          }

          // 5. Must never overlap minimap or weapon HUD
          assert.equal(
            rectsOverlap(box, minimapBox),
            false,
            `${label}: transport box ${JSON.stringify(box)} overlaps minimap ${JSON.stringify(minimapBox)}`,
          );
          assert.equal(
            rectsOverlap(box, weaponBox),
            false,
            `${label}: transport box ${JSON.stringify(box)} overlaps weapon HUD ${JSON.stringify(weaponBox)}`,
          );

          verifiedLayouts++;
        }
      }
    }
  }
}

// Edge case: User dragged joystick to top-left in Customize Controls on Landscape
{
  const vp = VIEWPORTS[3]; // 932x430 landscape
  const safeRect = makeSafeRect(vp.vw, vp.vh, vp.insets);
  const customSettings: MobileControlSettings = {
    ...DEFAULT_MOBILE_SETTINGS,
    layouts: {
      ...DEFAULT_MOBILE_SETTINGS.layouts,
      landscape: {
        ...DEFAULT_MOBILE_SETTINGS.layouts.landscape,
        joystick: {
          ...DEFAULT_MOBILE_SETTINGS.layouts.landscape.joystick,
          x: 0.12,
          y: 0.28,
        },
      },
    },
  };
  const customPlacement = computeTransportHudPlacement({
    viewportWidth: vp.vw,
    viewportHeight: vp.vh,
    safeRect,
    showMobileControls: true,
    isPortrait: false,
    mobileSettings: customSettings,
    hudPanelCollapsed: true,
    isMultiplayer: false,
    hasControllerToggle: false,
    transport: HORSE_DRIVER_TRANSPORT,
  });
  assert.equal(
    customPlacement.slot,
    'mobile-upper-right',
    'Expected automatic fallback to mobile-upper-right when top-left joystick occupies left column',
  );
  const customControls = getControlBoxes(customSettings, safeRect, false);
  for (const [ctrlId, ctrlBox] of Object.entries(customControls)) {
    assert.equal(
      rectsOverlap(customPlacement.estimatedBox, ctrlBox),
      false,
      `Custom fallback overlaps ${ctrlId}`,
    );
  }
}

// Desktop regression check
{
  const safeRect = makeSafeRect(1280, 720);
  const desktopPlacement = computeTransportHudPlacement({
    viewportWidth: 1280,
    viewportHeight: 720,
    safeRect,
    showMobileControls: false,
    isPortrait: false,
    hudPanelCollapsed: false,
    isMultiplayer: false,
    hasControllerToggle: false,
    transport: CART_DRIVER_TRANSPORT,
  });
  assert.equal(desktopPlacement.slot, 'desktop-bottom-left');
  assert.equal(desktopPlacement.compact, false);
  assert.equal(desktopPlacement.style.left, 'max(14px, env(safe-area-inset-left, 0px))');
  assert.equal(desktopPlacement.style.bottom, 'max(16px, env(safe-area-inset-bottom, 0px))');
}

// SSR DOM markup verification across Desktop, Mobile, Driver, Passenger, Cart, LTR (en), RTL (ar)
function makeHudSnapshot(transport: TransportHudSnapshot | null): PlayerHudSnapshot {
  return {
    health: 95,
    maxHealth: 100,
    stamina: 80,
    maxStamina: 100,
    x: 12,
    y: 4,
    z: -18,
    headingDeg: 90,
    grounded: true,
    sprinting: false,
    speed: 4.5,
    biome: 'Plains',
    inWater: false,
    movementState: 'idle',
    timeOfDayLabel: '10:00 · Morning',
    nearbyInteractable: null,
    level: 3,
    xp: 40,
    xpToNextLevel: 100,
    coins: 25,
    trackedQuest: null,
    transport,
  };
}

const noop = () => {};

function renderHudMarkup(opts: {
  lang: 'en' | 'ar';
  showMobileControls: boolean;
  transport: TransportHudSnapshot | null;
}) {
  return renderToStaticMarkup(
    React.createElement(HudOverlay, {
      hud: makeHudSnapshot(opts.transport),
      pointerLocked: false,
      muted: false,
      showMobileControls: opts.showMobileControls,
      mobileSettings: DEFAULT_MOBILE_SETTINGS,
      worldNotice: null,
      lang: opts.lang,
      onToggleMute: noop,
      onPause: noop,
      onOpenInventory: noop,
      onOpenMap: noop,
      onOpenQuestJournal: noop,
      onTransportAction: noop,
    }),
  );
}

// 1. Mobile mounted horse driver (EN LTR)
{
  const html = renderHudMarkup({
    lang: 'en',
    showMobileControls: true,
    transport: HORSE_DRIVER_TRANSPORT,
  });
  assert.ok(html.includes('data-testid="hud-transport-bar"'));
  assert.ok(html.includes('data-transport-mode="mounted"'));
  assert.ok(html.includes('data-seat-role="driver"'));
  assert.ok(html.includes('data-testid="transport-mount-panel"'));
  assert.ok(html.includes('data-testid="transport-seat-count-badge"'));
  assert.ok(html.includes('1/2'));
  assert.ok(html.includes('data-testid="transport-action-dismount"'));
  assert.ok(!html.includes('translateX(-50%)') || !html.match(/hud-transport-bar[^>]*translateX\(-50%\)/));
}

// 2. Mobile mounted camel passenger (AR RTL)
{
  const html = renderHudMarkup({
    lang: 'ar',
    showMobileControls: true,
    transport: CAMEL_PASSENGER_TRANSPORT,
  });
  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('data-seat-role="passenger"'));
  assert.ok(html.includes('جمل صحراوي'));
  assert.ok(html.includes('راكب'));
  assert.ok(html.includes('2/2'));
  assert.ok(!html.includes('مسرج'), 'Passenger mobile view should hide driver-only saddle tag');
}

// 3. Mobile 4-seat cart driver & passenger (EN + AR)
{
  const driverHtml = renderHudMarkup({
    lang: 'en',
    showMobileControls: true,
    transport: CART_DRIVER_TRANSPORT,
  });
  assert.ok(driverHtml.includes('data-transport-mode="cart"'));
  assert.ok(driverHtml.includes('data-testid="transport-cart-panel"'));
  assert.ok(driverHtml.includes('2/4'));
  assert.ok(driverHtml.includes('43/280kg') || driverHtml.includes('42/280kg'));
  assert.ok(driverHtml.includes('data-testid="transport-action-exit_cart"'));

  const passHtml = renderHudMarkup({
    lang: 'ar',
    showMobileControls: true,
    transport: CART_PASSENGER_TRANSPORT,
  });
  assert.ok(passHtml.includes('data-seat-role="passenger"'));
  assert.ok(passHtml.includes('3/4'));
  assert.ok(!passHtml.includes('280kg'), 'Cart passenger compact mobile view omits driver weight limit clutter');
}

// 4. Desktop preserves full labels & bottom-left dock
{
  const desktopHtml = renderHudMarkup({
    lang: 'en',
    showMobileControls: false,
    transport: HORSE_DRIVER_TRANSPORT,
  });
  assert.ok(desktopHtml.includes('data-transport-slot="desktop-bottom-left"'));
  assert.ok(desktopHtml.includes('Mount Stamina'));
  assert.ok(desktopHtml.includes('Saddled'));
}

// 4B. Dismounted player with no nearby mount/cart renders no transport overlay
{
  const clearHtml = renderHudMarkup({
    lang: 'en',
    showMobileControls: true,
    transport: null,
  });
  assert.ok(!clearHtml.includes('data-testid="hud-transport-bar"'));
}

// 4C. Measured leftHudBottomPx keeps transport bar anchored cleanly below measured left HUD
{
  const vp = VIEWPORTS[2]; // 640x360 landscape
  const safeRect = makeSafeRect(vp.vw, vp.vh, vp.insets);
  const measuredPlacement = computeTransportHudPlacement({
    viewportWidth: vp.vw,
    viewportHeight: vp.vh,
    safeRect,
    showMobileControls: true,
    isPortrait: false,
    mobileSettings: DEFAULT_MOBILE_SETTINGS,
    hudPanelCollapsed: true,
    isMultiplayer: false,
    hasControllerToggle: false,
    leftHudBottomPx: 60,
    leftHudLeftPx: 20,
    transport: HORSE_DRIVER_TRANSPORT,
  });
  assert.equal(measuredPlacement.slot, 'mobile-left-column');
  assert.equal(measuredPlacement.estimatedBox.top, 66);
  assert.equal(measuredPlacement.estimatedBox.left, 20);
}

// 5. MobileControlsOverlay no longer renders duplicate mobile-transport-btn-* buttons
{
  const mobileOverlayHtml = renderToStaticMarkup(
    React.createElement(MobileControlsOverlay, {
      mobileInput: null,
      settings: DEFAULT_MOBILE_SETTINGS,
      grounded: true,
      nearbyInteractable: null,
      lang: 'en',
      customizeMode: false,
      onUpdateSettings: noop,
      onExitCustomize: noop,
      onPause: noop,
      onOpenInventory: noop,
      onOpenMap: noop,
      onOpenQuestJournal: noop,
      onToggleBuildMode: noop,
      transportActions: HORSE_DRIVER_TRANSPORT.actions,
      onTransportAction: noop,
    }),
  );
  assert.ok(!mobileOverlayHtml.includes('mobile-transport-btn-'));
  assert.ok(mobileOverlayHtml.includes('data-testid="mobile-btn-build"'));
}

console.log(
  `[PASS] Verified ${verifiedLayouts} responsive mobile transport layout combinations + edge cases + RTL/LTR + desktop + SSR markup assertions.`,
);
