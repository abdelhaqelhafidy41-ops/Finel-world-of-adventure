import type { ModGenericEntityDescriptor, ModLootTableDescriptor } from './modTypes';

export interface RolledModDrop {
  itemId: string;
  quantity: number;
}

export interface ModLootProvider {
  getEntityDescriptor: (modContentId: string) => ModGenericEntityDescriptor | undefined;
  getLootTable: (tableId: string) => ModLootTableDescriptor | undefined;
  resolveItemId: (modId: string, itemRef: string) => string;
}

let externalLootProvider: ModLootProvider | null = null;

export function setExternalModLootProvider(provider: ModLootProvider | null): void {
  externalLootProvider = provider;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

interface RawInlineDrop {
  itemId: string;
  minCount: number;
  maxCount: number;
  chance: number;
  weight: number;
}

function parseInlineDrops(
  modId: string,
  rawDrops: unknown,
  resolveItemId: (modId: string, ref: string) => string,
): RawInlineDrop[] {
  if (!Array.isArray(rawDrops)) return [];
  const out: RawInlineDrop[] = [];
  for (const entry of rawDrops) {
    if (!isPlainRecord(entry)) continue;
    const rawItem =
      typeof entry.itemId === 'string'
        ? entry.itemId.trim()
        : typeof entry.item === 'string'
          ? entry.item.trim()
          : '';
    if (!rawItem) continue;
    const minRaw = Number(entry.minCount ?? entry.minQuantity ?? entry.count ?? entry.quantity ?? 1);
    const maxRaw = Number(entry.maxCount ?? entry.maxQuantity ?? entry.count ?? entry.quantity ?? minRaw);
    const minCount = Number.isFinite(minRaw) ? Math.max(1, Math.trunc(minRaw)) : 1;
    const maxCount = Number.isFinite(maxRaw) ? Math.max(minCount, Math.trunc(maxRaw)) : minCount;
    const chanceRaw = Number(entry.chance ?? entry.probability ?? 1);
    const chance = Number.isFinite(chanceRaw)
      ? Math.max(0, Math.min(1, chanceRaw > 1 ? chanceRaw / 100 : chanceRaw))
      : 1;
    const weightRaw = Number(entry.weight ?? 1);
    const weight = Number.isFinite(weightRaw) && weightRaw > 0 ? weightRaw : 1;
    out.push({
      itemId: resolveItemId(modId, rawItem),
      minCount,
      maxCount,
      chance,
      weight,
    });
  }
  return out;
}

function rollCount(minCount: number, maxCount: number, rng: () => number): number {
  if (maxCount <= minCount) return minCount;
  return minCount + Math.floor(rng() * (maxCount - minCount + 1));
}

function rollFromLootTable(
  table: ModLootTableDescriptor,
  rng: () => number,
): RolledModDrop[] {
  if (!table.entries || table.entries.length === 0) return [];
  const merged = new Map<string, number>();

  const rolls = Math.max(1, Math.trunc(table.rolls || 1));
  const useWeightedSelection =
    table.entries.length > 1 &&
    table.entries.some((e) => typeof e.weight === 'number' && e.weight !== 1);

  if (useWeightedSelection) {
    const totalWeight = table.entries.reduce((acc, e) => acc + Math.max(0.001, e.weight || 1), 0);
    for (let r = 0; r < rolls; r++) {
      let pick = rng() * totalWeight;
      let chosen = table.entries[table.entries.length - 1];
      for (const entry of table.entries) {
        pick -= Math.max(0.001, entry.weight || 1);
        if (pick <= 0) {
          chosen = entry;
          break;
        }
      }
      if (chosen && rng() <= chosen.chance) {
        const qty = rollCount(chosen.minCount, chosen.maxCount, rng);
        if (qty > 0) {
          merged.set(chosen.itemId, (merged.get(chosen.itemId) ?? 0) + qty);
        }
      }
    }
  } else {
    for (let r = 0; r < rolls; r++) {
      for (const entry of table.entries) {
        if (rng() <= entry.chance) {
          const qty = rollCount(entry.minCount, entry.maxCount, rng);
          if (qty > 0) {
            merged.set(entry.itemId, (merged.get(entry.itemId) ?? 0) + qty);
          }
        }
      }
    }
  }

  const drops: RolledModDrop[] = [];
  for (const [itemId, quantity] of merged.entries()) {
    drops.push({ itemId, quantity });
  }
  return drops;
}

/**
 * Resolves whether a mod entity defines explicit loot via `lootTableId` or inline `drops`,
 * and rolls resulting item drops.
 */
export function rollModEntityLoot(
  modContentId: string | undefined,
  modIdFallback?: string,
  rng: () => number = Math.random,
): { hasCustomLoot: boolean; includeSpeciesDrops: boolean; drops: RolledModDrop[] } {
  if (!modContentId || !externalLootProvider) {
    return { hasCustomLoot: false, includeSpeciesDrops: true, drops: [] };
  }
  const ent = externalLootProvider.getEntityDescriptor(modContentId);
  if (!ent) {
    return { hasCustomLoot: false, includeSpeciesDrops: true, drops: [] };
  }

  const effectiveModId = ent.modId || modIdFallback || '';
  const merged = new Map<string, number>();
  let hasCustomLoot = false;

  if (ent.lootTableId) {
    const table = externalLootProvider.getLootTable(ent.lootTableId);
    if (table) {
      hasCustomLoot = true;
      for (const d of rollFromLootTable(table, rng)) {
        merged.set(d.itemId, (merged.get(d.itemId) ?? 0) + d.quantity);
      }
    }
  }

  const inlineDrops = parseInlineDrops(
    effectiveModId,
    ent.raw?.drops ?? ent.raw?.lootDrops ?? ent.raw?.loot,
    externalLootProvider.resolveItemId,
  );
  if (inlineDrops.length > 0) {
    hasCustomLoot = true;
    for (const d of inlineDrops) {
      if (rng() <= d.chance) {
        const qty = rollCount(d.minCount, d.maxCount, rng);
        if (qty > 0) {
          merged.set(d.itemId, (merged.get(d.itemId) ?? 0) + qty);
        }
      }
    }
  }

  const drops: RolledModDrop[] = [];
  for (const [itemId, quantity] of merged.entries()) {
    drops.push({ itemId, quantity });
  }
  return {
    hasCustomLoot,
    includeSpeciesDrops: ent.raw?.includeSpeciesDrops === true,
    drops,
  };
}
