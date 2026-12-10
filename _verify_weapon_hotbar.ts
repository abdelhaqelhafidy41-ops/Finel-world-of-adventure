import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InventoryManager } from './src/game/inventory/InventoryManager';
import { WEAPON_HOTBAR_SIZE } from './src/game/inventory/inventoryTypes';
import { migrateSaveData } from './src/game/save/saveMigrations';
import { computeWeaponHudPlacement } from './src/game/input/WeaponHudLayout';
import { computeControlBox } from './src/game/input/MobileLayoutStore';
import { computeTransportHudPlacement, rectsOverlap } from './src/game/input/TransportHudLayout';
import {
  ALL_MOBILE_CONTROL_IDS,
  type SafeAreaRect,
} from './src/game/input/MobileLayoutStore';
import {
  DEFAULT_MOBILE_SETTINGS,
  type MobileControlId,
  type MobileControlSettings,
  type PlayerHudSnapshot,
  type WeaponSlotHudView,
} from './src/game/types';
import { HudOverlay } from './src/components/HudOverlay';
import { InventoryModal } from './src/components/InventoryModal';

const noop = () => {};

function makeWeaponView(slotIndex: number, itemId: string, equipped = false): WeaponSlotHudView {
  return {
    slotIndex,
    itemId,
    weaponId: itemId,
    name: itemId,
    nameAr: itemId,
    kind: itemId.includes('bow') ? 'bow' : itemId.includes('axe') ? 'axe' : 'sword',
    damage: 25,
    cooldown: 0.45,
    range: 2.8,
    isRanged: itemId.includes('bow'),
    equipped,
    durability: 90,
    maxDurability: 100,
  };
}

// ---------------------------------------------------------------------------
// 1. InventoryManager 4-slot strict cap, auto-fill, replace, swap, remove
// ---------------------------------------------------------------------------
{
  const inv = new InventoryManager();
  assert.equal(inv.getWeaponHotbarSlots().length, WEAPON_HOTBAR_SIZE);
  assert.deepEqual(inv.getWeaponHotbarAssignments(), [null, null, null, null]);

  // Add 8 different weapons sequentially
  const weapons = [
    'ranger-sword',
    'woodland-axe',
    'hunter-bow',
    'iron-sword',
    'steel-sword',
    'battle-axe',
    'spear',
    'crossbow',
  ];
  for (const w of weapons) {
    inv.addItem(w, 1);
  }

  assert.equal(inv.getOwnedWeaponSlots().length, 8);
  const hotbarAfter8 = inv.getWeaponHotbarSlots();
  assert.equal(hotbarAfter8.length, 4, 'Hotbar must never exceed 4 slots');
  assert.deepEqual(
    hotbarAfter8.map((s) => s?.itemId),
    ['ranger-sword', 'woodland-axe', 'hunter-bow', 'iron-sword'],
    'First 4 acquired weapons auto-fill empty slots; 5th-8th stay in inventory only',
  );

  // Replace slot 1 (woodland-axe) with steel-sword
  const steelSlot = inv.getOwnedWeaponSlots().find((s) => s.itemId === 'steel-sword')!;
  const replaceRes = inv.assignWeaponToHotbar(steelSlot.slotIndex, 1);
  assert.equal(replaceRes.ok, true);
  assert.equal(inv.getItemCount('woodland-axe'), 1, 'Replaced weapon must stay in inventory');
  assert.deepEqual(
    inv.getWeaponHotbarSlots().map((s) => s?.itemId),
    ['ranger-sword', 'steel-sword', 'hunter-bow', 'iron-sword'],
  );

  // Reorder/swap slot 0 (ranger-sword) with slot 2 (hunter-bow)
  const rangerSlot = inv.getOwnedWeaponSlots().find((s) => s.itemId === 'ranger-sword')!;
  const swapRes = inv.assignWeaponToHotbar(rangerSlot.slotIndex, 2);
  assert.equal(swapRes.ok, true);
  assert.deepEqual(
    inv.getWeaponHotbarSlots().map((s) => s?.itemId),
    ['hunter-bow', 'steel-sword', 'ranger-sword', 'iron-sword'],
  );

  // Remove slot 2 without deleting ranger-sword from inventory
  assert.equal(inv.removeWeaponFromHotbar(2), true);
  assert.equal(inv.getItemCount('ranger-sword'), 1, 'Removed hotbar weapon must remain in inventory');
  assert.deepEqual(
    inv.getWeaponHotbarSlots().map((s) => s?.itemId ?? null),
    ['hunter-bow', 'steel-sword', null, 'iron-sword'],
  );

  // Adding a 9th weapon auto-fills ONLY the single free slot (index 2)
  inv.addItem('hunter-knife', 1);
  assert.deepEqual(
    inv.getWeaponHotbarSlots().map((s) => s?.itemId ?? null),
    ['hunter-bow', 'steel-sword', 'hunter-knife', 'iron-sword'],
  );

  // Adding a 10th weapon when full does NOT change hotbar
  inv.addItem('copper-sword', 1);
  assert.deepEqual(
    inv.getWeaponHotbarSlots().map((s) => s?.itemId ?? null),
    ['hunter-bow', 'steel-sword', 'hunter-knife', 'iron-sword'],
  );

  // Dropping a weapon assigned to hotbar clears that slot cleanly without shifting others
  const knifeSlot = inv.getOwnedWeaponSlots().find((s) => s.itemId === 'hunter-knife')!;
  inv.dropSlot(knifeSlot.slotIndex, 1);
  assert.deepEqual(
    inv.getWeaponHotbarSlots().map((s) => s?.itemId ?? null),
    ['hunter-bow', 'steel-sword', null, 'iron-sword'],
  );

  // Persistence round-trip through exportState -> migrateSaveData -> restoreState
  const exported = inv.exportState();
  const migrated = migrateSaveData({
    version: 7,
    meta: { worldId: 'test', worldName: 'Test', slotId: 'autosave' },
    player: { position: { x: 0, y: 0, z: 0 }, rotation: { yaw: 0, cameraYaw: 0, cameraPitch: 0 }, health: 100, stamina: 100, level: 1, xp: 0, coins: 0 },
    inventory: exported,
    quests: { active: [], completed: [], trackedQuestId: null },
    time: { worldHours: 10, dayCount: 1, fullDayDurationSeconds: 600, timeScale: 1, paused: false },
    weather: { currentState: 'clear', targetState: 'clear', transitionProgress: 1, dynamicEnabled: true, transitionDurationSeconds: 20, quality: 'medium', windAngleRad: 0 },
    world: { worldSeed: 42, discoveredLandmarkIds: [], collectedInteractableIds: [], droppedPickups: [], dialogueFlags: {} },
  });
  assert.ok(migrated, 'Save migration must succeed');
  const invRestored = new InventoryManager();
  invRestored.restoreState(migrated.data.inventory);
  assert.deepEqual(
    invRestored.getWeaponHotbarSlots().map((s) => s?.itemId ?? null),
    ['hunter-bow', 'steel-sword', null, 'iron-sword'],
    'Save/Load must preserve exact 4-slot assignments including empty slot',
  );

  // Legacy save without weaponHotbar migrates cleanly to <= 4 slots
  const invLegacy = new InventoryManager();
  invLegacy.restoreState({
    capacity: exported.capacity,
    slots: exported.slots,
    equippedBySlot: exported.equippedBySlot,
  });
  assert.equal(invLegacy.getWeaponHotbarSlots().length, 4);
  assert.equal(invLegacy.getWeaponHotbarSlots().filter(Boolean).length, 4);
}

// ---------------------------------------------------------------------------
// 2. HudOverlay & InventoryModal SSR rendering checks (EN LTR + AR RTL)
// ---------------------------------------------------------------------------
{
  const eightWeapons = [
    makeWeaponView(0, 'ranger-sword', true),
    makeWeaponView(1, 'woodland-axe'),
    makeWeaponView(2, 'hunter-bow'),
    makeWeaponView(3, 'iron-sword'),
    makeWeaponView(4, 'steel-sword'),
    makeWeaponView(5, 'battle-axe'),
    makeWeaponView(6, 'spear'),
    makeWeaponView(7, 'crossbow'),
  ];
  const hudSnap: PlayerHudSnapshot = {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    x: 0,
    y: 0,
    z: 0,
    headingDeg: 0,
    grounded: true,
    sprinting: false,
    speed: 0,
    biome: 'Plains',
    inWater: false,
    movementState: 'idle',
    timeOfDayLabel: '12:00',
    nearbyInteractable: null,
    level: 1,
    xp: 0,
    xpToNextLevel: 100,
    coins: 0,
    trackedQuest: null,
    equippedWeapon: eightWeapons[0],
    ownedWeapons: eightWeapons,
    weaponHotbarSlots: [eightWeapons[0], eightWeapons[1], null, eightWeapons[3]],
  };

  for (const lang of ['en', 'ar'] as const) {
    for (const showMobileControls of [true, false]) {
      const html = renderToStaticMarkup(
        React.createElement(HudOverlay, {
          hud: hudSnap,
          pointerLocked: false,
          muted: false,
          showMobileControls,
          mobileSettings: DEFAULT_MOBILE_SETTINGS,
          worldNotice: null,
          lang,
          onToggleMute: noop,
          onPause: noop,
          onOpenInventory: noop,
          onOpenMap: noop,
          onOpenQuestJournal: noop,
          onSelectWeaponSlot: noop,
          onUnequipWeapon: noop,
        }),
      );
      assert.ok(html.includes('data-testid="weapon-hud"'));
      assert.ok(html.includes('data-testid="weapon-hotbar-grid"'));
      assert.ok(html.includes('data-testid="weapon-unequip-btn"'));
      assert.ok(html.includes('data-testid="weapon-hud-collapse-btn"'));
      // Verify strictly 4 slot elements inside weapon-hud (3 filled buttons + 1 empty div)
      const slotBtnMatches = html.match(/data-testid="weapon-slot-btn-/g) ?? [];
      const emptySlotMatches = html.match(/data-testid="weapon-hotbar-slot-/g) ?? [];
      assert.equal(slotBtnMatches.length + emptySlotMatches.length, 4);
      assert.ok(!html.includes('weapon-slot-btn-steel-sword'));
      assert.ok(!html.includes('weapon-slot-btn-crossbow'));
    }
  }

  // InventoryModal SSR with weapon selected
  const inv = new InventoryManager();
  inv.addItem('ranger-sword', 1);
  inv.addItem('iron-sword', 1);
  inv.addItem('steel-sword', 1);
  inv.addItem('battle-axe', 1);
  inv.addItem('spear', 1);
  const snap = inv.getSnapshot();
  for (const lang of ['en', 'ar'] as const) {
    const html = renderToStaticMarkup(
      React.createElement(InventoryModal, {
        snapshot: snap,
        lang,
        onUseSlot: noop,
        onDropSlot: noop,
        onAssignWeaponHotbar: noop,
        onRemoveWeaponHotbar: noop,
        onClose: noop,
      }),
    );
    assert.ok(html.includes('data-testid="inventory-hotbar-overview"'));
    assert.ok(html.includes('data-testid="inventory-weapon-hotbar-controls"'));
    assert.ok(html.includes('data-testid="hotbar-remove-0"'));
    assert.ok(html.includes('data-testid="hotbar-assign-1"'));
  }
}

// ---------------------------------------------------------------------------
// 3. Exhaustive Responsive Non-Overlap Verification (Portrait + Landscape)
// ---------------------------------------------------------------------------
{
  const portraitViewports = [
    [360, 640],
    [360, 780],
    [375, 667],
    [390, 844],
    [412, 915],
    [430, 932],
  ] as const;
  const landscapeViewports = [
    [568, 320],
    [640, 360],
    [844, 390],
    [915, 412],
    [1024, 768],
  ] as const;

  let checked = 0;
  for (const mode of ['joystick', 'dpad'] as const) {
    for (const controlSize of ['small', 'medium', 'large'] as const) {
      for (const collapsed of [false, true]) {
        const settings: MobileControlSettings = {
          ...DEFAULT_MOBILE_SETTINGS,
          movementControlMode: mode,
          controlSize,
          joystickSize: controlSize === 'large' ? 1.15 : controlSize === 'small' ? 0.85 : 1.0,
          buttonSize: controlSize === 'large' ? 1.15 : controlSize === 'small' ? 0.85 : 1.0,
        };

        const runCheck = (vw: number, vh: number, isPortrait: boolean) => {
          const safeRect: SafeAreaRect = {
            left: 8,
            top: 8,
            right: vw - 8,
            bottom: vh - 8,
            width: vw - 16,
            height: vh - 16,
            viewportWidth: vw,
            viewportHeight: vh,
            insets: { top: 0, right: 0, bottom: 0, left: 0 },
          };
          const placement = computeWeaponHudPlacement({
            viewportWidth: vw,
            viewportHeight: vh,
            safeRect,
            showMobileControls: true,
            isPortrait,
            mobileSettings: settings,
            collapsed,
            hasEquippedDurability: true,
            hasEquippedRangedArrows: true,
          });
          const box = placement.box;
          assert.ok(box.left >= 0 && box.right <= vw, `Horizontal out of bounds on ${vw}x${vh}`);
          assert.ok(box.top >= 0 && box.bottom <= vh, `Vertical out of bounds on ${vw}x${vh}`);

          const activeLayout = isPortrait ? settings.layouts.portrait : settings.layouts.landscape;
          for (const id of ALL_MOBILE_CONTROL_IDS as MobileControlId[]) {
            if (mode === 'joystick' && id === 'dpad') continue;
            if (mode === 'dpad' && (id === 'joystick' || id === 'sprint')) continue;
            const ctrl = computeControlBox(
              id,
              activeLayout[id],
              safeRect,
              settings.controlSize,
              settings.joystickSize,
              settings.buttonSize,
            );
            const ctrlRect = {
              left: ctrl.left,
              top: ctrl.top,
              right: ctrl.left + ctrl.width,
              bottom: ctrl.top + ctrl.height,
              width: ctrl.width,
              height: ctrl.height,
            };
            assert.equal(
              rectsOverlap(box, ctrlRect, 0),
              false,
              `Weapon HUD ${JSON.stringify(box)} overlapped ${id} ${JSON.stringify(ctrlRect)} on ${vw}x${vh} (${mode}, ${controlSize}, collapsed=${collapsed})`,
            );
          }

          // Also verify zero overlap with Transport HUD
          const transport = computeTransportHudPlacement({
            viewportWidth: vw,
            viewportHeight: vh,
            safeRect,
            showMobileControls: true,
            isPortrait,
            mobileSettings: settings,
            hudPanelCollapsed: true,
            isMultiplayer: false,
            hasControllerToggle: false,
          });
          assert.equal(
            rectsOverlap(box, transport.estimatedBox, 0),
            false,
            `Weapon HUD overlapped Transport HUD on ${vw}x${vh}`,
          );
          checked += 1;
        };

        for (const [vw, vh] of portraitViewports) runCheck(vw, vh, true);
        for (const [vw, vh] of landscapeViewports) runCheck(vw, vh, false);
      }
    }
  }
  console.log(`[PASS] Verified 4-slot Weapon Hotbar + Inventory + Persistence + ${checked} responsive mobile layout matrices with zero overlap.`);
}
