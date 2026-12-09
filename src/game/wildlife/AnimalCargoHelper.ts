import type { AnimalPackSlot } from './Animal';

const CATEGORY_UNIT_WEIGHT_KG: Record<string, number> = {
  resource: 1.8,
  material: 1.4,
  weapon: 3.2,
  tool: 2.0,
  armor: 3.5,
  consumable: 0.45,
  quest: 0.5,
  misc: 0.8,
};

const OVERRIDE_ITEM_WEIGHT_KG: Record<string, number> = {
  'iron-ore': 2.6,
  'copper-ore': 2.5,
  'stone': 2.8,
  'granite': 3.0,
  'wood-log': 2.2,
  'timber': 2.0,
  'animal-feed': 0.5,
  'wheat': 0.35,
  'carrot': 0.25,
  'sun-apple': 0.25,
  'meadow-herb': 0.15,
  'berries': 0.15,
  'rope-lead': 0.6,
  'tether-post': 3.5,
  'animal-name-tag': 0.25,
  'saddle': 4.5,
  'saddlebags': 2.8,
  'small-cart': 18.0,
  'medium-cart': 30.0,
  'large-wagon': 48.0,
};

export function estimateItemUnitWeightKg(itemId: string, category?: string): number {
  if (OVERRIDE_ITEM_WEIGHT_KG[itemId] !== undefined) {
    return OVERRIDE_ITEM_WEIGHT_KG[itemId];
  }
  if (category && CATEGORY_UNIT_WEIGHT_KG[category] !== undefined) {
    return CATEGORY_UNIT_WEIGHT_KG[category];
  }
  return 0.75;
}

export function computeCargoWeightKg(
  slots: ReadonlyArray<AnimalPackSlot | null>,
  getCategory?: (itemId: string) => string | undefined,
): number {
  let total = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s || !s.itemId || s.quantity <= 0) continue;
    const cat = getCategory?.(s.itemId);
    total += estimateItemUnitWeightKg(s.itemId, cat) * s.quantity;
  }
  return Math.round(total * 100) / 100;
}

export function countUsedCargoSlots(slots: ReadonlyArray<AnimalPackSlot | null>): number {
  let count = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s && s.itemId && s.quantity > 0) count++;
  }
  return count;
}

export function depositItemIntoCargoSlots(
  slots: Array<AnimalPackSlot | null>,
  itemId: string,
  quantity: number,
  maxCapacityKg: number,
  getCategory?: (id: string) => string | undefined,
): { deposited: number; reason?: 'overweight' | 'full' } {
  if (quantity <= 0) return { deposited: 0 };
  const unitWeight = estimateItemUnitWeightKg(itemId, getCategory?.(itemId));
  const currentWeight = computeCargoWeightKg(slots, getCategory);
  const remainingKg = Math.max(0, maxCapacityKg - currentWeight);
  const maxByWeight = unitWeight > 0 ? Math.floor((remainingKg + 0.001) / unitWeight) : quantity;

  if (maxByWeight <= 0) {
    return { deposited: 0, reason: 'overweight' };
  }

  let toStore = Math.min(quantity, maxByWeight);
  let deposited = 0;

  // Stack into matching slot first
  for (let i = 0; i < slots.length && toStore > 0; i++) {
    const slot = slots[i];
    if (slot && slot.itemId === itemId) {
      slot.quantity += toStore;
      deposited += toStore;
      toStore = 0;
    }
  }

  // Otherwise use first empty slot
  for (let i = 0; i < slots.length && toStore > 0; i++) {
    if (!slots[i] || slots[i]!.quantity <= 0) {
      slots[i] = { itemId, quantity: toStore };
      deposited += toStore;
      toStore = 0;
    }
  }

  if (deposited === 0 && toStore > 0) {
    return { deposited: 0, reason: 'full' };
  }
  return { deposited };
}

export function withdrawItemFromCargoSlots(
  slots: Array<AnimalPackSlot | null>,
  slotIndex: number,
  quantity: number,
): { itemId: string; withdrawn: number } | null {
  if (slotIndex < 0 || slotIndex >= slots.length || quantity <= 0) return null;
  const slot = slots[slotIndex];
  if (!slot || slot.quantity <= 0) return null;
  const take = Math.min(slot.quantity, quantity);
  const itemId = slot.itemId;
  slot.quantity -= take;
  if (slot.quantity <= 0) {
    slots[slotIndex] = null;
  }
  return { itemId, withdrawn: take };
}
