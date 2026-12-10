import { ItemManager } from './ItemManager';
import {
  WEAPON_HOTBAR_SIZE,
  type CraftingIngredient,
  type EquipSlot,
  type EquippedItemStatTotals,
  type InventorySlotState,
  type InventorySlotView,
  type InventorySnapshot,
  type ItemDefinition,
  type ToolKind,
} from './inventoryTypes';
import type { SavedInventoryState } from '../save/saveTypes';

export type UseSlotResult =
  | { ok: false; reason: 'empty' | 'not_usable' | 'full_stats' }
  | {
      ok: true;
      action: 'consumed';
      definition: ItemDefinition;
      healthRestored: number;
      staminaRestored: number;
    }
  | {
      ok: true;
      action: 'equipped' | 'unequipped' | 'place_bed';
      definition: ItemDefinition;
    }
  | {
      ok: true;
      action: 'place_station';
      stationType: 'crafting_table' | 'furnace';
      definition: ItemDefinition;
    }
  | {
      ok: true;
      action: 'transport_gear';
      gearType: 'rope_lead' | 'saddle' | 'saddlebags';
      definition: ItemDefinition;
    }
  | {
      ok: true;
      action: 'deploy_cart';
      cartSize: 'small' | 'medium' | 'large';
      definition: ItemDefinition;
    }
  | {
      ok: true;
      action: 'deploy_tether_post';
      definition: ItemDefinition;
    }
  | {
      ok: true;
      action: 'enter_animal_naming';
      definition: ItemDefinition;
    };

export type DropSlotResult =
  | { ok: false; reason: 'empty' | 'not_droppable' }
  | {
      ok: true;
      itemId: string;
      count: number;
      definition: ItemDefinition;
    };

/**
 * Slot-based InventoryManager handling stackable items, consumables,
 * quest items, equipment slots, backpacks (dynamic capacity), gathering tools,
 * weapon/tool durability, item pickup, use, and drop.
 */
export class InventoryManager {
  public readonly itemManager: ItemManager;
  private readonly baseCapacity: number;
  private readonly maxCapacityLimit: number;
  private readonly slots: Array<InventorySlotState | null>;
  private readonly weaponHotbar: Array<number | null>;

  constructor(itemManager = new ItemManager(), capacity = 32) {
    this.itemManager = itemManager;
    this.baseCapacity = Math.max(1, capacity);
    this.maxCapacityLimit = Math.max(48, this.baseCapacity + 16);
    this.slots = new Array<InventorySlotState | null>(this.maxCapacityLimit).fill(null);
    this.weaponHotbar = new Array<number | null>(WEAPON_HOTBAR_SIZE).fill(null);
  }

  public get capacity(): number {
    return this.getEffectiveCapacity();
  }

  public getCapacityBonus(): number {
    let bonus = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot || !slot.equipped) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (def?.equipStats?.capacityBonus) {
        bonus += def.equipStats.capacityBonus;
      }
    }
    return bonus;
  }

  public getEffectiveCapacity(): number {
    return Math.min(this.maxCapacityLimit, this.baseCapacity + this.getCapacityBonus());
  }

  public getSlotItem(
    slotIndex: number,
  ): { itemId: string; count: number; definition: ItemDefinition | undefined } | null {
    if (slotIndex < 0 || slotIndex >= this.slots.length) return null;
    const slot = this.slots[slotIndex];
    if (!slot || slot.count <= 0) return null;
    return {
      itemId: slot.itemId,
      count: slot.count,
      definition: this.itemManager.getItem(slot.itemId),
    };
  }

  private getActiveScanLimit(): number {
    let highestOccupied = this.getEffectiveCapacity() - 1;
    for (let i = this.slots.length - 1; i > highestOccupied; i--) {
      if (this.slots[i] !== null) {
        highestOccupied = i;
        break;
      }
    }
    return Math.min(this.slots.length, highestOccupied + 1);
  }

  public addItem(
    itemId: string,
    count = 1,
    initialDurability?: number,
  ): { added: number; overflow: number } {
    const def = this.itemManager.getItem(itemId);
    if (!def || count <= 0) return { added: 0, overflow: Math.max(0, count) };

    const effectiveCap = this.getEffectiveCapacity();
    let remaining = count;

    // 1. Fill existing partial stacks first if stackable
    if (def.stackable && def.maxStack > 1) {
      for (let i = 0; i < effectiveCap && remaining > 0; i++) {
        const slot = this.slots[i];
        if (slot && slot.itemId === itemId && slot.count < def.maxStack) {
          const space = def.maxStack - slot.count;
          const add = Math.min(space, remaining);
          slot.count += add;
          remaining -= add;
        }
      }
    }

    // 2. Allocate empty slots for remaining count
    for (let i = 0; i < effectiveCap && remaining > 0; i++) {
      if (this.slots[i] === null) {
        const maxPerSlot = def.stackable ? Math.max(1, def.maxStack) : 1;
        const add = Math.min(maxPerSlot, remaining);
        const maxDur = def.maxDurability;
        const dur =
          maxDur !== undefined
            ? Math.max(0, Math.min(maxDur, initialDurability ?? maxDur))
            : undefined;
        this.slots[i] = {
          slotIndex: i,
          itemId,
          count: add,
          equipped: false,
          ...(maxDur !== undefined ? { durability: dur, maxDurability: maxDur } : {}),
        };
        if (def.category === 'weapon') {
          this.autoAssignWeaponSlotToHotbar(i);
        }
        remaining -= add;
      }
    }

    return { added: count - remaining, overflow: remaining };
  }

  public removeItem(itemId: string, count = 1): number {
    if (count <= 0) return 0;
    let remaining = count;

    for (let i = this.slots.length - 1; i >= 0 && remaining > 0; i--) {
      const slot = this.slots[i];
      if (!slot || slot.itemId !== itemId) continue;
      const take = Math.min(slot.count, remaining);
      slot.count -= take;
      remaining -= take;
      if (slot.count <= 0) {
        this.slots[i] = null;
      }
    }

    if (remaining < count) {
      this.sanitizeWeaponHotbar();
    }

    return count - remaining;
  }

  public getItemCount(itemId: string): number {
    let total = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (slot && slot.itemId === itemId) {
        total += slot.count;
      }
    }
    return total;
  }

  public hasIngredients(ingredients: CraftingIngredient[]): boolean {
    for (let i = 0; i < ingredients.length; i++) {
      const req = ingredients[i];
      if (this.getItemCount(req.itemId) < req.count) return false;
    }
    return true;
  }

  public consumeIngredients(ingredients: CraftingIngredient[]): boolean {
    if (!this.hasIngredients(ingredients)) return false;
    for (let i = 0; i < ingredients.length; i++) {
      const req = ingredients[i];
      this.removeItem(req.itemId, req.count);
    }
    return true;
  }

  public canAccept(itemId: string, count = 1): boolean {
    const def = this.itemManager.getItem(itemId);
    if (!def || count <= 0) return false;
    const effectiveCap = this.getEffectiveCapacity();
    let space = 0;
    if (def.stackable && def.maxStack > 1) {
      for (let i = 0; i < effectiveCap; i++) {
        const s = this.slots[i];
        if (s && s.itemId === itemId && s.count < def.maxStack) {
          space += def.maxStack - s.count;
        }
      }
    }
    const maxPerSlot = def.stackable ? Math.max(1, def.maxStack) : 1;
    for (let i = 0; i < effectiveCap; i++) {
      if (this.slots[i] === null) {
        space += maxPerSlot;
      }
    }
    return space >= count;
  }

  public getBestTool(
    toolKind: ToolKind,
  ): { slot: InventorySlotState; definition: ItemDefinition; tier: number } | null {
    let best: { slot: InventorySlotState; definition: ItemDefinition; tier: number } | null = null;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (!def || def.toolKind !== toolKind) continue;
      if (def.maxDurability !== undefined && (slot.durability ?? def.maxDurability) <= 0) {
        continue;
      }
      const tier = def.toolTier ?? 1;
      if (!best) {
        best = { slot, definition: def, tier };
      } else if (
        tier > best.tier ||
        (tier === best.tier &&
          (slot.durability ?? def.maxDurability ?? 999) >
            (best.slot.durability ?? best.definition.maxDurability ?? 999))
      ) {
        best = { slot, definition: def, tier };
      }
    }
    return best;
  }

  public hasTool(toolKind: ToolKind, minTier = 1): boolean {
    const best = this.getBestTool(toolKind);
    return Boolean(best && best.tier >= minTier);
  }

  public damageGatheringTool(
    toolKind: ToolKind,
    minTier = 1,
    amount = 1,
  ): {
    damaged: boolean;
    brokenItemId?: string;
    brokenItemName?: string;
    brokenItemNameAr?: string;
    durability?: number;
    maxDurability?: number;
  } {
    if (amount <= 0) return { damaged: false };
    const best = this.getBestTool(toolKind);
    if (!best || best.tier < minTier || !best.definition.maxDurability) {
      return { damaged: false };
    }

    const maxDur = best.slot.maxDurability ?? best.definition.maxDurability;
    const current = best.slot.durability ?? maxDur;
    const next = Math.max(0, current - amount);
    best.slot.durability = next;
    best.slot.maxDurability = maxDur;

    if (next <= 0) {
      this.slots[best.slot.slotIndex] = null;
      return {
        damaged: true,
        brokenItemId: best.definition.id,
        brokenItemName: best.definition.name,
        brokenItemNameAr: best.definition.nameAr,
        durability: 0,
        maxDurability: maxDur,
      };
    }

    return { damaged: true, durability: next, maxDurability: maxDur };
  }

  public useSlot(
    slotIndex: number,
    playerVitals: {
      health: number;
      maxHealth: number;
      stamina: number;
      maxStamina: number;
    },
  ): UseSlotResult {
    const slot = this.slots[slotIndex];
    if (!slot) return { ok: false, reason: 'empty' };

    const def = this.itemManager.getItem(slot.itemId);
    if (!def || !def.usable) {
      return { ok: false, reason: 'not_usable' };
    }

    // Placeable camp bed (actual consumption occurs once placed in world)
    if (def.id === 'bed') {
      return { ok: true, action: 'place_bed', definition: def };
    }

    // Placeable crafting stations
    if (def.id === 'crafting-table' || def.id === 'smelting-furnace') {
      return {
        ok: true,
        action: 'place_station',
        stationType: def.id === 'smelting-furnace' ? 'furnace' : 'crafting_table',
        definition: def,
      };
    }

    // Animal transport gear (rope lead, saddle, saddlebags)
    const transportGear = def.properties?.transportGear;
    if (
      transportGear === 'rope_lead' ||
      transportGear === 'saddle' ||
      transportGear === 'saddlebags'
    ) {
      return {
        ok: true,
        action: 'transport_gear',
        gearType: transportGear,
        definition: def,
      };
    }

    // Deployable carts & wagons
    const deployCartSize = def.properties?.deployCartSize;
    if (
      deployCartSize === 'small' ||
      deployCartSize === 'medium' ||
      deployCartSize === 'large'
    ) {
      return {
        ok: true,
        action: 'deploy_cart',
        cartSize: deployCartSize,
        definition: def,
      };
    }

    if (def.properties?.deployTetherPost) {
      return {
        ok: true,
        action: 'deploy_tether_post',
        definition: def,
      };
    }

    if (def.properties?.animalNameTag) {
      return {
        ok: true,
        action: 'enter_animal_naming',
        definition: def,
      };
    }

    // Equipment & Weapon toggle (modular equipSlot architecture)
    if (
      (def.category === 'equipment' || def.category === 'weapon') &&
      def.equipSlot
    ) {
      if (slot.equipped) {
        slot.equipped = false;
        return { ok: true, action: 'unequipped', definition: def };
      }

      // Unequip any other item currently occupying the same equipSlot
      for (let i = 0; i < this.slots.length; i++) {
        const other = this.slots[i];
        if (!other || !other.equipped || i === slotIndex) continue;
        const otherDef = this.itemManager.getItem(other.itemId);
        if (otherDef?.equipSlot === def.equipSlot) {
          other.equipped = false;
        }
      }

      slot.equipped = true;
      return { ok: true, action: 'equipped', definition: def };
    }

    // Consumable item
    if (def.category === 'consumable' && def.consumeEffect) {
      const hGain = def.consumeEffect.health ?? 0;
      const sGain = def.consumeEffect.stamina ?? 0;
      const healthNeeds = hGain > 0 && playerVitals.health < playerVitals.maxHealth;
      const staminaNeeds = sGain > 0 && playerVitals.stamina < playerVitals.maxStamina;

      if (!healthNeeds && !staminaNeeds) {
        return { ok: false, reason: 'full_stats' };
      }

      slot.count -= 1;
      if (slot.count <= 0) {
        this.slots[slotIndex] = null;
      }

      return {
        ok: true,
        action: 'consumed',
        definition: def,
        healthRestored: hGain,
        staminaRestored: sGain,
      };
    }

    return { ok: false, reason: 'not_usable' };
  }

  public useFirstMatchingItem(
    itemId: string,
    playerVitals: {
      health: number;
      maxHealth: number;
      stamina: number;
      maxStamina: number;
    },
  ): UseSlotResult {
    for (let i = 0; i < this.slots.length; i++) {
      if (this.slots[i]?.itemId === itemId) {
        return this.useSlot(i, playerVitals);
      }
    }
    return { ok: false, reason: 'empty' };
  }

  public dropSlot(slotIndex: number, count = 1): DropSlotResult {
    const slot = this.slots[slotIndex];
    if (!slot) return { ok: false, reason: 'empty' };

    const def = this.itemManager.getItem(slot.itemId);
    if (!def || !def.droppable) {
      return { ok: false, reason: 'not_droppable' };
    }

    const dropQty = Math.min(slot.count, Math.max(1, count));
    slot.count -= dropQty;
    if (slot.count <= 0) {
      this.slots[slotIndex] = null;
      this.sanitizeWeaponHotbar();
    } else if (slot.equipped && slot.count === 0) {
      slot.equipped = false;
    }

    return {
      ok: true,
      itemId: def.id,
      count: dropQty,
      definition: def,
    };
  }

  public getEquippedBonuses(): EquippedItemStatTotals {
    const totals: EquippedItemStatTotals = {
      maxHealthBonus: 0,
      maxStaminaBonus: 0,
      speedBonus: 0,
      damageReductionBonus: 0,
      capacityBonus: 0,
    };

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot || !slot.equipped) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (def?.equipStats) {
        totals.maxHealthBonus += def.equipStats.maxHealthBonus ?? 0;
        totals.maxStaminaBonus += def.equipStats.maxStaminaBonus ?? 0;
        totals.speedBonus += def.equipStats.speedBonus ?? 0;
        totals.damageReductionBonus += def.equipStats.damageReductionBonus ?? 0;
        totals.capacityBonus += def.equipStats.capacityBonus ?? 0;
      }
    }

    return totals;
  }

  public getDamageReductionBonus(): number {
    return Math.min(0.65, this.getEquippedBonuses().damageReductionBonus);
  }

  public getEquippedWeaponId(): string | null {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot || !slot.equipped) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (def?.category === 'weapon' && def.equipSlot === 'weapon') {
        return def.weaponId ?? def.id;
      }
    }
    return null;
  }

  public getEquippedWeaponSlot(): InventorySlotState | null {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot || !slot.equipped) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (def?.category === 'weapon' && def.equipSlot === 'weapon') {
        return slot;
      }
    }
    return null;
  }

  public damageEquippedWeapon(amount = 1): {
    damaged: boolean;
    brokenItemName?: string;
    durability?: number;
    maxDurability?: number;
  } {
    const slot = this.getEquippedWeaponSlot();
    if (!slot || amount <= 0) return { damaged: false };
    const def = this.itemManager.getItem(slot.itemId);
    if (!def?.maxDurability) return { damaged: false };

    const maxDur = slot.maxDurability ?? def.maxDurability;
    const current = slot.durability ?? maxDur;
    const next = Math.max(0, current - amount);
    slot.durability = next;
    slot.maxDurability = maxDur;

    if (next <= 0) {
      this.slots[slot.slotIndex] = null;
      this.sanitizeWeaponHotbar();
      return {
        damaged: true,
        brokenItemName: def.name,
        durability: 0,
        maxDurability: maxDur,
      };
    }

    return { damaged: true, durability: next, maxDurability: maxDur };
  }

  public repairAllWeapons(): number {
    let repaired = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (def?.maxDurability) {
        const current = slot.durability ?? def.maxDurability;
        if (current < def.maxDurability) {
          slot.durability = def.maxDurability;
          slot.maxDurability = def.maxDurability;
          repaired += 1;
        }
      }
    }
    return repaired;
  }

  public getOwnedWeaponSlots(): InventorySlotView[] {
    const result: InventorySlotView[] = [];
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (!def || def.category !== 'weapon') continue;
      result.push({
        slotIndex: slot.slotIndex,
        itemId: slot.itemId,
        count: slot.count,
        equipped: slot.equipped,
        durability: slot.durability ?? def.maxDurability,
        maxDurability: slot.maxDurability ?? def.maxDurability,
        definition: def,
      });
    }
    return result;
  }

  private isWeaponSlotIndex(slotIndex: number | null | undefined): slotIndex is number {
    if (
      typeof slotIndex !== 'number' ||
      !Number.isInteger(slotIndex) ||
      slotIndex < 0 ||
      slotIndex >= this.slots.length
    ) {
      return false;
    }
    const slot = this.slots[slotIndex];
    if (!slot || slot.count <= 0) return false;
    const def = this.itemManager.getItem(slot.itemId);
    return Boolean(def && def.category === 'weapon');
  }

  private sanitizeWeaponHotbar(): void {
    const seen = new Set<number>();
    for (let h = 0; h < WEAPON_HOTBAR_SIZE; h++) {
      const idx = this.weaponHotbar[h];
      if (this.isWeaponSlotIndex(idx) && !seen.has(idx)) {
        seen.add(idx);
        this.weaponHotbar[h] = idx;
      } else {
        this.weaponHotbar[h] = null;
      }
    }
  }

  private autoAssignWeaponSlotToHotbar(slotIndex: number): void {
    this.sanitizeWeaponHotbar();
    if (!this.isWeaponSlotIndex(slotIndex)) return;
    if (this.weaponHotbar.includes(slotIndex)) return;
    const emptyIdx = this.weaponHotbar.findIndex((entry) => entry === null);
    if (emptyIdx !== -1) {
      this.weaponHotbar[emptyIdx] = slotIndex;
    }
  }

  public getWeaponHotbarAssignments(): Array<number | null> {
    this.sanitizeWeaponHotbar();
    return [...this.weaponHotbar];
  }

  public getHotbarSlotForInventorySlot(slotIndex: number): number | null {
    this.sanitizeWeaponHotbar();
    const idx = this.weaponHotbar.indexOf(slotIndex);
    return idx >= 0 ? idx : null;
  }

  public getWeaponHotbarSlots(): Array<InventorySlotView | null> {
    this.sanitizeWeaponHotbar();
    return this.weaponHotbar.map((slotIndex) => {
      if (slotIndex === null) return null;
      const slot = this.slots[slotIndex];
      if (!slot) return null;
      const def = this.itemManager.getItem(slot.itemId);
      if (!def || def.category !== 'weapon') return null;
      return {
        slotIndex: slot.slotIndex,
        itemId: slot.itemId,
        count: slot.count,
        equipped: slot.equipped,
        durability: slot.durability ?? def.maxDurability,
        maxDurability: slot.maxDurability ?? def.maxDurability,
        definition: def,
      };
    });
  }

  public assignWeaponToHotbar(
    slotIndex: number,
    hotbarIndex: number,
  ): {
    ok: boolean;
    swappedFromHotbarIndex?: number | null;
    replacedSlotIndex?: number | null;
  } {
    if (
      !Number.isInteger(hotbarIndex) ||
      hotbarIndex < 0 ||
      hotbarIndex >= WEAPON_HOTBAR_SIZE
    ) {
      return { ok: false };
    }
    this.sanitizeWeaponHotbar();
    if (!this.isWeaponSlotIndex(slotIndex)) {
      return { ok: false };
    }

    const existingIdx = this.weaponHotbar.indexOf(slotIndex);
    if (existingIdx === hotbarIndex) {
      return { ok: true, swappedFromHotbarIndex: null, replacedSlotIndex: null };
    }

    const previousTarget = this.weaponHotbar[hotbarIndex];
    if (existingIdx !== -1) {
      this.weaponHotbar[existingIdx] = previousTarget;
      this.weaponHotbar[hotbarIndex] = slotIndex;
      return {
        ok: true,
        swappedFromHotbarIndex: existingIdx,
        replacedSlotIndex: previousTarget,
      };
    }

    this.weaponHotbar[hotbarIndex] = slotIndex;
    return {
      ok: true,
      swappedFromHotbarIndex: null,
      replacedSlotIndex: previousTarget,
    };
  }

  public swapWeaponHotbarSlots(fromIndex: number, toIndex: number): boolean {
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      fromIndex >= WEAPON_HOTBAR_SIZE ||
      toIndex < 0 ||
      toIndex >= WEAPON_HOTBAR_SIZE
    ) {
      return false;
    }
    this.sanitizeWeaponHotbar();
    if (fromIndex === toIndex) return true;
    const tmp = this.weaponHotbar[fromIndex];
    this.weaponHotbar[fromIndex] = this.weaponHotbar[toIndex];
    this.weaponHotbar[toIndex] = tmp;
    return true;
  }

  public removeWeaponFromHotbar(hotbarIndex: number): boolean {
    if (
      !Number.isInteger(hotbarIndex) ||
      hotbarIndex < 0 ||
      hotbarIndex >= WEAPON_HOTBAR_SIZE
    ) {
      return false;
    }
    this.sanitizeWeaponHotbar();
    if (this.weaponHotbar[hotbarIndex] === null) return false;
    this.weaponHotbar[hotbarIndex] = null;
    return true;
  }

  public equipItemById(itemId: string): UseSlotResult {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (slot && slot.itemId === itemId) {
        if (slot.equipped) {
          return {
            ok: true,
            action: 'equipped',
            definition: this.itemManager.getItem(slot.itemId)!,
          };
        }
        return this.useSlot(i, { health: 1, maxHealth: 1, stamina: 1, maxStamina: 1 });
      }
    }
    return { ok: false, reason: 'empty' };
  }

  public unequipSlotType(equipSlot: EquipSlot): ItemDefinition | null {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot || !slot.equipped) continue;
      const def = this.itemManager.getItem(slot.itemId);
      if (def?.equipSlot === equipSlot) {
        slot.equipped = false;
        return def;
      }
    }
    return null;
  }

  public getSnapshot(): InventorySnapshot {
    const equippedBySlot: Partial<Record<EquipSlot, InventorySlotView>> = {};
    let usedSlots = 0;
    const effectiveCap = this.getEffectiveCapacity();
    const scanLimit = this.getActiveScanLimit();

    const views: Array<InventorySlotView | null> = [];
    for (let i = 0; i < scanLimit; i++) {
      const slot = this.slots[i];
      if (!slot) {
        views.push(null);
        continue;
      }
      const def = this.itemManager.getItem(slot.itemId);
      if (!def) {
        views.push(null);
        continue;
      }
      usedSlots += 1;
      const view: InventorySlotView = {
        slotIndex: slot.slotIndex,
        itemId: slot.itemId,
        count: slot.count,
        equipped: slot.equipped,
        durability: slot.durability ?? def.maxDurability,
        maxDurability: slot.maxDurability ?? def.maxDurability,
        definition: def,
      };
      if (slot.equipped && def.equipSlot) {
        equippedBySlot[def.equipSlot] = view;
      }
      views.push(view);
    }

    return {
      capacity: effectiveCap,
      usedSlots,
      slots: views,
      equippedBySlot,
      bonuses: this.getEquippedBonuses(),
      weaponHotbar: this.getWeaponHotbarAssignments(),
    };
  }

  public exportState(): SavedInventoryState {
    const slots: SavedInventoryState['slots'] = [];
    const equippedBySlot: Partial<Record<EquipSlot, string>> = {};

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      slots.push({
        slotIndex: slot.slotIndex,
        itemId: slot.itemId,
        count: slot.count,
        equipped: slot.equipped,
        ...(slot.durability !== undefined ? { durability: slot.durability } : {}),
        ...(slot.maxDurability !== undefined
          ? { maxDurability: slot.maxDurability }
          : {}),
      });
      if (slot.equipped) {
        const def = this.itemManager.getItem(slot.itemId);
        if (def?.equipSlot) {
          equippedBySlot[def.equipSlot] = slot.itemId;
        }
      }
    }

    return {
      capacity: this.getEffectiveCapacity(),
      slots,
      equippedBySlot,
      weaponHotbar: this.getWeaponHotbarAssignments(),
    };
  }

  public restoreState(state: SavedInventoryState): void {
    for (let i = 0; i < this.slots.length; i++) {
      this.slots[i] = null;
    }
    this.weaponHotbar.fill(null);

    const equippedSlotsSeen = new Set<EquipSlot>();
    for (const saved of state.slots) {
      if (saved.slotIndex < 0 || saved.slotIndex >= this.maxCapacityLimit) continue;
      const def = this.itemManager.getItem(saved.itemId);
      if (!def) continue;

      let shouldEquip = Boolean(saved.equipped && def.equipSlot);
      if (shouldEquip && def.equipSlot) {
        if (equippedSlotsSeen.has(def.equipSlot)) {
          shouldEquip = false;
        } else {
          equippedSlotsSeen.add(def.equipSlot);
        }
      }

      const maxDur = saved.maxDurability ?? def.maxDurability;
      const dur =
        maxDur !== undefined
          ? Math.max(1, Math.min(maxDur, saved.durability ?? maxDur))
          : undefined;

      this.slots[saved.slotIndex] = {
        slotIndex: saved.slotIndex,
        itemId: saved.itemId,
        count: Math.max(1, saved.count),
        equipped: shouldEquip,
        ...(maxDur !== undefined ? { durability: dur, maxDurability: maxDur } : {}),
      };
    }

    if (Array.isArray(state.weaponHotbar)) {
      const seen = new Set<number>();
      for (let h = 0; h < WEAPON_HOTBAR_SIZE; h++) {
        const rawIdx = state.weaponHotbar[h];
        if (this.isWeaponSlotIndex(rawIdx) && !seen.has(rawIdx)) {
          seen.add(rawIdx);
          this.weaponHotbar[h] = rawIdx;
        } else {
          this.weaponHotbar[h] = null;
        }
      }
    } else {
      // Legacy saves without explicit hotbar assignments: populate up to 4 owned weapons
      const ownedWeapons = this.getOwnedWeaponSlots();
      const ordered = [...ownedWeapons].sort((a, b) => Number(b.equipped) - Number(a.equipped));
      for (let h = 0; h < Math.min(WEAPON_HOTBAR_SIZE, ordered.length); h++) {
        this.weaponHotbar[h] = ordered[h].slotIndex;
      }
    }
  }
}
