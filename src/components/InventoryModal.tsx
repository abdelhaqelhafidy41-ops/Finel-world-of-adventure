import React, { useEffect, useMemo, useState } from 'react';
import {
  Backpack,
  Hammer,
  Lock,
  ScrollText,
  Shield,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import {
  WEAPON_HOTBAR_SIZE,
  type CraftingLockReason,
  CraftingRecipe,
  CraftingRecipeView,
  CraftingStationType,
  EquipSlot,
  InventorySlotView,
  InventorySnapshot,
  ItemCategory,
} from '../game/inventory/inventoryTypes';
import type { QuestView } from '../game/quest/questTypes';
import { ModAwareItemIcon } from './ModAwareItemIcon';
import {
  EQUIP_SLOT_LABELS,
  ITEM_CATEGORY_LABELS,
  QUEST_STATUS_LABELS,
  UI_TEXT,
  type Language,
} from '../game/i18n/translations';

interface InventoryModalProps {
  snapshot: InventorySnapshot;
  quests?: QuestView[];
  craftRecipes?: CraftingRecipeView[];
  nearbyStations?: CraftingStationType[];
  playerLevel?: number;
  initialTab?: 'pack' | 'craft';
  lang: Language;
  onUseSlot: (slotIndex: number) => void;
  onDropSlot: (slotIndex: number, count?: number) => void;
  onAssignWeaponHotbar?: (slotIndex: number, hotbarIndex: number) => void;
  onRemoveWeaponHotbar?: (hotbarIndex: number) => void;
  onCraftRecipe?: (recipeId: string) => void;
  onClose: () => void;
}

const CATEGORY_TABS: Array<ItemCategory | 'all'> = [
  'all',
  'weapon',
  'equipment',
  'consumable',
  'material',
  'quest',
  'tool',
];

const CRAFT_CATEGORIES: Array<CraftingRecipe['category'] | 'all'> = [
  'all',
  'camp',
  'weapon',
  'tool',
  'armor',
  'clothing',
  'building',
  'material',
  'provisions',
];

const EQUIP_SLOTS_ORDER: EquipSlot[] = [
  'weapon',
  'head',
  'body',
  'legs',
  'hands',
  'boots',
  'backpack',
  'accessory',
];

export const InventoryModal: React.FC<InventoryModalProps> = ({
  snapshot,
  quests = [],
  craftRecipes = [],
  nearbyStations = ['hand'],
  playerLevel = 1,
  initialTab = 'pack',
  lang,
  onUseSlot,
  onDropSlot,
  onAssignWeaponHotbar,
  onRemoveWeaponHotbar,
  onCraftRecipe,
  onClose,
}) => {
  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';
  const [activeTab, setActiveTab] = useState<'pack' | 'craft'>(initialTab);
  const [category, setCategory] = useState<ItemCategory | 'all'>('all');
  const [craftCategory, setCraftCategory] = useState<CraftingRecipe['category'] | 'all'>('all');
  const [justCraftedId, setJustCraftedId] = useState<string | null>(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(() => {
    const first = snapshot.slots.find((s) => s !== null);
    return first ? first.slotIndex : 0;
  });

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const filteredIndices = useMemo(() => {
    const result: number[] = [];
    for (let i = 0; i < snapshot.slots.length; i++) {
      const slot = snapshot.slots[i];
      if (category === 'all') {
        result.push(i);
      } else if (slot && slot.definition.category === category) {
        result.push(i);
      }
    }
    return result;
  }, [snapshot.slots, category]);

  const filteredRecipes = useMemo(() => {
    if (craftCategory === 'all') return craftRecipes;
    return craftRecipes.filter((r) => r.recipe.category === craftCategory);
  }, [craftRecipes, craftCategory]);

  const selectedSlot: InventorySlotView | null =
    snapshot.slots[selectedSlotIdx] ??
    snapshot.slots.find((s) => s !== null) ??
    null;

  const weaponHotbar = useMemo<Array<number | null>>(() => {
    const raw = snapshot.weaponHotbar ?? [];
    return Array.from({ length: WEAPON_HOTBAR_SIZE }, (_, h) => {
      const idx = raw[h];
      if (typeof idx === 'number' && snapshot.slots[idx]?.definition.category === 'weapon') {
        return idx;
      }
      return null;
    });
  }, [snapshot.weaponHotbar, snapshot.slots]);

  const hotbarByInventorySlot = useMemo(() => {
    const map = new Map<number, number>();
    weaponHotbar.forEach((invSlotIdx, hIdx) => {
      if (invSlotIdx !== null && !map.has(invSlotIdx)) {
        map.set(invSlotIdx, hIdx);
      }
    });
    return map;
  }, [weaponHotbar]);

  const getItemName = (slot: InventorySlotView) =>
    isRtl ? slot.definition.nameAr : slot.definition.name;

  const getItemDesc = (slot: InventorySlotView) =>
    isRtl ? slot.definition.descriptionAr : slot.definition.description;

  const getCraftCategoryLabel = (cat: CraftingRecipe['category'] | 'all') => {
    switch (cat) {
      case 'camp':
        return t.craftCategoryCamp;
      case 'weapon':
        return t.craftCategoryWeapon;
      case 'tool':
        return t.craftCategoryTools;
      case 'armor':
        return t.craftCategoryArmor;
      case 'clothing':
        return t.craftCategoryClothing;
      case 'building':
        return t.craftCategoryBuilding;
      case 'material':
        return t.craftCategoryMaterial;
      case 'provisions':
        return t.craftCategoryProvisions;
      default:
        return t.craftCategoryAll;
    }
  };

  const getStationLabel = (st: CraftingStationType) => {
    switch (st) {
      case 'crafting_table':
        return t.craftStationTable;
      case 'forge':
        return t.craftStationForge;
      case 'furnace':
        return t.craftStationFurnace;
      case 'workbench':
        return t.craftStationWorkbench;
      default:
        return t.craftStationHand;
    }
  };

  const getLockReasonText = (entry: CraftingRecipeView, reason?: CraftingLockReason): string => {
    switch (reason) {
      case 'station':
        return t.craftLockStation(getStationLabel(entry.requiredStation ?? 'hand'));
      case 'level':
        return t.craftLockLevel(entry.requiredLevel ?? 2);
      case 'tool': {
        const toolName =
          entry.requiredTool === 'pickaxe'
            ? t.toolPickaxeName
            : entry.requiredTool === 'shovel'
              ? t.toolShovelName
              : t.toolAxeName;
        return t.craftLockTool(
          `${toolName} (${t.toolTierLabel(entry.requiredToolTier ?? 1)})`,
        );
      }
      case 'prerequisite':
        return t.craftLockPrereq(
          (isRtl ? entry.prerequisiteNameAr : entry.prerequisiteName) ??
            entry.prerequisiteRecipeId ??
            '',
        );
      case 'story':
        return t.craftLockStory;
      default:
        return t.craftStatusLocked;
    }
  };

  const activeStationsList: CraftingStationType[] = useMemo(() => {
    const s = new Set<CraftingStationType>(nearbyStations);
    s.add('hand');
    return Array.from(s);
  }, [nearbyStations]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#09110d]/72 p-2.5 sm:p-4 mobile-hud-safe"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-title"
      data-testid="inventory-modal"
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-2xl bg-[#101c16] border border-[#2a3f33] p-3.5 sm:p-6 text-[#f1f5ee] shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeTab === 'craft' ? (
              <Hammer className="w-5 h-5 text-[#e5a93c] shrink-0" />
            ) : (
              <Backpack className="w-5 h-5 text-[#e5a93c] shrink-0" />
            )}
            <div className="min-w-0">
              <h2 id="inventory-title" className="font-display text-lg sm:text-xl font-bold leading-tight truncate">
                {activeTab === 'craft' ? t.craftTab : t.explorerPack}
              </h2>
              <p className="text-xs text-[#9cb0a0] font-mono-num">
                {snapshot.usedSlots}/{snapshot.capacity} {t.slotsUsed}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {craftRecipes.length > 0 && (
              <div className="flex rounded-lg bg-[#15241c] border border-[#283e31] p-0.5">
                <button
                  type="button"
                  data-testid="inventory-tab-pack"
                  onClick={() => setActiveTab('pack')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    activeTab === 'pack'
                      ? 'bg-[#22392c] text-[#ffffff]'
                      : 'text-[#9fb5a3] hover:text-[#eef4eb]'
                  }`}
                >
                  <Backpack className="w-3.5 h-3.5" />
                  <span>{t.explorerPack}</span>
                </button>
                <button
                  type="button"
                  data-testid="inventory-tab-craft"
                  onClick={() => setActiveTab('craft')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    activeTab === 'craft'
                      ? 'bg-[#22392c] text-[#e5a93c]'
                      : 'text-[#9fb5a3] hover:text-[#eef4eb]'
                  }`}
                >
                  <Hammer className="w-3.5 h-3.5" />
                  <span>{t.craftTab}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] rounded-lg bg-[#192a21] hover:bg-[#22392d] border border-[#2f493b] flex items-center justify-center cursor-pointer"
              aria-label={t.closeBtn}
              data-testid="inventory-close-btn"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {activeTab === 'craft' ? (
          <div>
            {/* Nearby Crafting Stations Strip */}
            <div className="mb-3 p-2.5 rounded-xl bg-[#14231b] border border-[#263c2f] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#9cb2a1] me-1">
                  {t.availableStationsLabel}:
                </span>
                {activeStationsList.map((st) => (
                  <span
                    key={st}
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                      st === 'hand'
                        ? 'bg-[#1a2c22] border-[#314c3c] text-[#cce0d0]'
                        : 'bg-[#1f3929] border-[#e5a93c]/60 text-[#f5d384]'
                    }`}
                  >
                    {getStationLabel(st)}
                  </span>
                ))}
              </div>
              <span className="text-[11px] font-mono-num text-[#9cb2a1]">
                {t.levelShort}{playerLevel}
              </span>
            </div>

            {/* Craft Category Filter Tabs */}
            <div className="flex flex-wrap gap-1.5 mb-3.5">
              {CRAFT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCraftCategory(cat)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    craftCategory === cat
                      ? 'bg-[#21382c] border-[#e5a93c]/75 text-[#ffffff]'
                      : 'bg-[#15241c] border-[#263c2f] text-[#9fb5a3] hover:bg-[#1b2e24]'
                  }`}
                >
                  {getCraftCategoryLabel(cat)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="crafting-recipe-list">
              {filteredRecipes.map((entry) => {
                const resName = isRtl ? entry.resultItem.nameAr : entry.resultItem.name;
                const resDesc = isRtl
                  ? entry.resultItem.descriptionAr
                  : entry.resultItem.description;
                const reqStation = entry.requiredStation ?? 'hand';
                const statusBadgeText =
                  entry.status === 'available'
                    ? t.craftStatusAvailable
                    : entry.status === 'locked'
                      ? t.craftStatusLocked
                      : t.craftStatusMissing;
                const statusBadgeClass =
                  entry.status === 'available'
                    ? 'bg-[#1b3a28] border-[#3d7a53] text-[#98eba8]'
                    : entry.status === 'locked'
                      ? 'bg-[#26231a] border-[#6b5a34] text-[#ebc978]'
                      : 'bg-[#2a1c19] border-[#5c352f] text-[#f2a89d]';
                const isJustCrafted = justCraftedId === entry.recipe.id;

                return (
                  <div
                    key={entry.recipe.id}
                    data-testid={`craft-recipe-${entry.recipe.id}`}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                      isJustCrafted
                        ? 'bg-[#203c2a] border-[#98eba8]'
                        : entry.canCraft
                          ? 'bg-[#17281f] border-[#e5a93c]/55'
                          : 'bg-[#132019] border-[#24392d]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-[#1d3126] border border-[#324f3e] flex items-center justify-center shrink-0">
                            <ModAwareItemIcon
                              icon={entry.resultItem.icon}
                              className="w-5 h-5"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-sm font-bold text-[#f4f7f1] truncate">
                              {resName}
                              {entry.recipe.resultCount > 1
                                ? ` ×${entry.recipe.resultCount}`
                                : ''}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#99af9d] mt-0.5">
                              <span>{getCraftCategoryLabel(entry.recipe.category)}</span>
                              {reqStation !== 'hand' && (
                                <span className="px-1.5 py-0.5 rounded bg-[#1b2e24] border border-[#2f4b3b] text-[#d9c48c]">
                                  {getStationLabel(reqStation)}
                                </span>
                              )}
                              {entry.requiredLevel && entry.requiredLevel > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#1b2e24] border border-[#2f4b3b] font-mono-num">
                                  Lv.{entry.requiredLevel}
                                </span>
                              )}
                              <span className="font-mono-num text-[#7fa088]">
                                · {t.craftDurationSec(entry.craftingTimeSec)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-bold tracking-wide shrink-0 ${statusBadgeClass}`}
                        >
                          {statusBadgeText}
                        </span>
                      </div>

                      <p className="text-[11px] text-[#b9cbbd] leading-relaxed mb-2.5">
                        {resDesc}
                      </p>

                      {entry.status === 'locked' && (
                        <div className="mb-2 px-2 py-1 rounded-md bg-[#231f16] border border-[#5e4c26] text-[11px] text-[#f2ce78] flex items-center gap-1.5">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>{getLockReasonText(entry, entry.lockReason)}</span>
                        </div>
                      )}

                      <div className="text-[10px] font-semibold text-[#94aa98] mb-1">
                        {t.craftMaterialsNeeded}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {entry.ingredients.map((ing) => {
                          const ingName = isRtl
                            ? ing.definition.nameAr
                            : ing.definition.name;
                          const isUnlimited = Boolean(entry.unlimitedResources);
                          const ok = isUnlimited || ing.owned >= ing.required;
                          return (
                            <span
                              key={ing.itemId}
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-mono-num inline-flex items-center gap-1 ${
                                ok
                                  ? 'bg-[#1a3324] border-[#3d6b4c] text-[#9ee8ae]'
                                  : 'bg-[#2a1b19] border-[#5c352f] text-[#f2a89d]'
                              }`}
                            >
                              <span>{ingName}</span>
                              <span>
                                {isUnlimited ? '∞' : ing.owned}/{ing.required}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!entry.canCraft}
                      data-testid={`craft-btn-${entry.recipe.id}`}
                      onClick={() => {
                        onCraftRecipe?.(entry.recipe.id);
                        setJustCraftedId(entry.recipe.id);
                        window.setTimeout(() => {
                          setJustCraftedId((prev) =>
                            prev === entry.recipe.id ? null : prev,
                          );
                        }, 360);
                      }}
                      className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg font-display font-bold text-xs transition-colors ${
                        entry.canCraft
                          ? 'bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] cursor-pointer'
                          : 'bg-[#1a2921] text-[#6d8274] border border-[#283d31] cursor-not-allowed'
                      }`}
                    >
                      {t.craftBtn}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {/* Equipped Gear Summary Strip */}
            <div className="mb-4 p-3 rounded-xl bg-[#14231b] border border-[#263c2f]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-[#e6efe4]">{t.equippedGear}</span>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-num text-[#9ed6a9]">
                  {snapshot.bonuses.maxHealthBonus > 0 && (
                    <span>+{snapshot.bonuses.maxHealthBonus} {t.bonusMaxHp}</span>
                  )}
                  {snapshot.bonuses.maxStaminaBonus > 0 && (
                    <span>+{snapshot.bonuses.maxStaminaBonus} {t.bonusMaxStam}</span>
                  )}
                  {snapshot.bonuses.speedBonus > 0 && (
                    <span>+{snapshot.bonuses.speedBonus.toFixed(1)} {t.bonusSpeed}</span>
                  )}
                  {snapshot.bonuses.damageReductionBonus > 0 && (
                    <span>
                      +{Math.round(snapshot.bonuses.damageReductionBonus * 100)}%{' '}
                      {t.damageReductionLabel}
                    </span>
                  )}
                  {snapshot.bonuses.capacityBonus > 0 && (
                    <span>+{snapshot.bonuses.capacityBonus} {t.bonusCapacity}</span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EQUIP_SLOTS_ORDER.map((eqSlot) => {
                  const equipped = snapshot.equippedBySlot[eqSlot];
                  return (
                    <button
                      key={eqSlot}
                      type="button"
                      onClick={() => equipped && setSelectedSlotIdx(equipped.slotIndex)}
                      className={`px-2.5 py-2 rounded-lg border text-start flex items-center gap-2 transition-colors ${
                        equipped
                          ? 'bg-[#1c3226] border-[#e5a93c]/55 hover:bg-[#233e30] cursor-pointer'
                          : 'bg-[#111e17] border-[#22362a] text-[#6d8274] cursor-default'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-md bg-[#0f1b15] border border-white/10 flex items-center justify-center shrink-0">
                        {equipped
                          ? (
                            <ModAwareItemIcon
                              icon={equipped.definition.icon}
                              className="w-3.5 h-3.5"
                            />
                          )
                          : <Shield className="w-3.5 h-3.5 opacity-30" />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] text-[#8fa695]">
                          {EQUIP_SLOT_LABELS[lang][eqSlot]}
                        </div>
                        <div className="text-[11px] font-medium truncate text-[#eef4eb]">
                          {equipped ? getItemName(equipped) : t.noEquippedSlot}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4-Slot Weapon Hotbar Overview */}
            <div
              className="mb-4 p-3 rounded-xl bg-[#14231b] border border-[#263c2f]"
              data-testid="inventory-hotbar-overview"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-[#e5a93c]" />
                  <span className="text-xs font-semibold text-[#e6efe4]">
                    {t.weaponHotbarTitle}
                  </span>
                </div>
                <span className="text-[10px] text-[#9cb0a0]">
                  {t.weaponHotbarManageHint}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {weaponHotbar.map((invSlotIdx, hIdx) => {
                  const occupant =
                    invSlotIdx !== null ? snapshot.slots[invSlotIdx] ?? null : null;
                  return (
                    <div
                      key={`hotbar-overview-${hIdx}`}
                      data-testid={`inventory-hotbar-slot-${hIdx}`}
                      className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1.5 transition-colors ${
                        occupant
                          ? occupant.equipped
                            ? 'bg-[#21382b] border-[#e5a93c]/75'
                            : 'bg-[#1a2f23] border-[#325140]'
                          : 'bg-[#111e17] border-dashed border-[#24392d] text-[#6d8274]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (occupant) setSelectedSlotIdx(occupant.slotIndex);
                        }}
                        disabled={!occupant}
                        className={`flex items-center gap-2 min-w-0 flex-1 text-start ${
                          occupant ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <span className="font-mono-num text-[10px] font-bold text-[#e5a93c] shrink-0">
                          {hIdx + 1}
                        </span>
                        <div className="w-6 h-6 rounded-md bg-[#0f1b15] border border-white/10 flex items-center justify-center shrink-0">
                          {occupant ? (
                            <ModAwareItemIcon
                              icon={occupant.definition.icon}
                              className="w-3.5 h-3.5"
                            />
                          ) : (
                            <Swords className="w-3 h-3 opacity-25" />
                          )}
                        </div>
                        <span className="text-[11px] font-medium truncate text-[#eef4eb]">
                          {occupant ? getItemName(occupant) : t.weaponHotbarEmpty}
                        </span>
                      </button>
                      {occupant && onRemoveWeaponHotbar && (
                        <button
                          type="button"
                          data-testid={`inventory-hotbar-overview-remove-${hIdx}`}
                          onClick={() => onRemoveWeaponHotbar(hIdx)}
                          aria-label={t.removeFromHotbar}
                          title={t.removeFromHotbar}
                          className="p-1 rounded bg-[#271b19] hover:bg-[#3a2421] border border-[#5e3731] text-[#f2b3aa] cursor-pointer shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div className="flex flex-wrap gap-1.5 mb-3.5">
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    category === cat
                      ? 'bg-[#21382c] border-[#e5a93c]/75 text-[#ffffff]'
                      : 'bg-[#15241c] border-[#263c2f] text-[#9fb5a3] hover:bg-[#1b2e24]'
                  }`}
                >
                  {ITEM_CATEGORY_LABELS[lang][cat]}
                </button>
              ))}
            </div>

            {/* Main Body: Slot Grid + Selected Item Inspector */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Slot Grid */}
              <div className="md:col-span-7">
                {filteredIndices.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#15241c] border border-[#253b2e] text-center text-xs text-[#9cb0a0]">
                    {t.emptyCategory}
                  </div>
                ) : (
                  <div
                    className="grid grid-cols-3 min-[390px]:grid-cols-4 md:grid-cols-5 gap-2"
                    data-testid="inventory-slot-grid"
                  >
                    {filteredIndices.map((slotIdx) => {
                      const slot = snapshot.slots[slotIdx];
                      const isSelected = selectedSlot?.slotIndex === slotIdx;
                      const isQuest = slot?.definition.category === 'quest';
                      const assignedHotbarIdx = slot
                        ? hotbarByInventorySlot.get(slot.slotIndex)
                        : undefined;
                      const durPct =
                        slot?.maxDurability && slot.durability !== undefined
                          ? Math.max(0, Math.min(100, (slot.durability / slot.maxDurability) * 100))
                          : null;

                      return (
                        <button
                          key={slotIdx}
                          type="button"
                          onClick={() => setSelectedSlotIdx(slotIdx)}
                          data-testid={`inventory-slot-${slotIdx}`}
                          aria-label={slot ? getItemName(slot) : `Empty slot ${slotIdx + 1}`}
                          className={`relative aspect-square rounded-xl border flex flex-col items-center justify-center p-1.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#233a2d] border-[#e5a93c] shadow-md'
                              : slot
                                ? isQuest
                                  ? 'bg-[#1a2b22] border-[#b98a3b]/55 hover:bg-[#21362a]'
                                  : 'bg-[#16261d] border-[#284032] hover:bg-[#1e3227]'
                                : 'bg-[#121f18] border-[#1f3227] opacity-65'
                          }`}
                        >
                          {slot && (
                            <>
                              <ModAwareItemIcon
                                icon={slot.definition.icon}
                                className="w-6 h-6"
                              />
                              <span className="mt-1 text-[10px] leading-tight text-[#dce6da] truncate max-w-full px-0.5">
                                {getItemName(slot)}
                              </span>

                              {slot.count > 1 && (
                                <span className="absolute top-1 end-1 px-1 py-0.5 rounded bg-[#0c1510]/90 border border-white/15 font-mono-num text-[10px] font-bold text-[#f4f7f0] leading-none">
                                  ×{slot.count}
                                </span>
                              )}

                              {assignedHotbarIdx !== undefined && (
                                <span
                                  data-testid={`inventory-slot-hotbar-${slotIdx}`}
                                  className="absolute top-1 end-1 px-1 py-0.5 rounded bg-[#15291f] border border-[#e5a93c]/75 text-[#f7d88c] font-mono-num text-[9px] font-bold leading-none"
                                >
                                  {assignedHotbarIdx + 1}
                                </span>
                              )}

                              {slot.equipped && (
                                <span className="absolute top-1 start-1 px-1 py-0.5 rounded bg-[#e5a93c] text-[#111914] font-mono-num text-[9px] font-bold leading-none">
                                  E
                                </span>
                              )}

                              {durPct !== null && (
                                <div className="absolute bottom-1 inset-x-1.5 h-1 rounded-full bg-[#0d1611] overflow-hidden">
                                  <div
                                    className={`h-full ${
                                      durPct < 25 ? 'bg-[#e05a47]' : 'bg-[#7cd6b8]'
                                    }`}
                                    style={{ width: `${durPct}%` }}
                                  />
                                </div>
                              )}
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Item Inspector Panel */}
              <div className="md:col-span-5">
                {selectedSlot ? (
                  <div
                    className="p-4 rounded-xl bg-[#15241c] border border-[#2a4234] flex flex-col justify-between h-full"
                    data-testid="inventory-inspector"
                  >
                    <div>
                      <div className="flex items-start gap-3 mb-3">
                        <div className="w-11 h-11 rounded-xl bg-[#1d3126] border border-[#324f3e] flex items-center justify-center shrink-0">
                          <ModAwareItemIcon
                            icon={selectedSlot.definition.icon}
                            className="w-6 h-6"
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-base font-bold text-[#f5f8f2] leading-snug">
                            {getItemName(selectedSlot)}
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="px-2 py-0.5 rounded bg-[#1d3025] border border-[#314c3c] text-[10px] font-semibold text-[#c5d8c8]">
                              {ITEM_CATEGORY_LABELS[lang][selectedSlot.definition.category]}
                            </span>
                            <span className="font-mono-num text-[11px] text-[#9fb5a3]">
                              {t.stackLabel}: {selectedSlot.count}/{selectedSlot.definition.maxStack}
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs text-[#bdd0c0] leading-relaxed mb-3">
                        {getItemDesc(selectedSlot)}
                      </p>

                      {/* Effect / Equipment Stats */}
                      {selectedSlot.definition.consumeEffect && (
                        <div className="p-2.5 rounded-lg bg-[#121f18] border border-[#243b2e] text-[11px] text-[#98eba8] space-y-0.5 mb-3">
                          {selectedSlot.definition.consumeEffect.health && (
                            <div>
                              +{selectedSlot.definition.consumeEffect.health} {t.health}
                            </div>
                          )}
                          {selectedSlot.definition.consumeEffect.stamina && (
                            <div>
                              +{selectedSlot.definition.consumeEffect.stamina} {t.stamina}
                            </div>
                          )}
                        </div>
                      )}

                      {selectedSlot.definition.equipStats && (
                        <div className="p-2.5 rounded-lg bg-[#121f18] border border-[#243b2e] text-[11px] text-[#94ccf2] space-y-0.5 mb-3">
                          {selectedSlot.definition.equipStats.maxHealthBonus && (
                            <div>
                              +{selectedSlot.definition.equipStats.maxHealthBonus} {t.bonusMaxHp}
                            </div>
                          )}
                          {selectedSlot.definition.equipStats.maxStaminaBonus && (
                            <div>
                              +{selectedSlot.definition.equipStats.maxStaminaBonus} {t.bonusMaxStam}
                            </div>
                          )}
                          {selectedSlot.definition.equipStats.speedBonus && (
                            <div>
                              +{selectedSlot.definition.equipStats.speedBonus} {t.bonusSpeed}
                            </div>
                          )}
                          {selectedSlot.definition.equipStats.damageReductionBonus && (
                            <div>
                              +{Math.round(selectedSlot.definition.equipStats.damageReductionBonus * 100)}%{' '}
                              {t.damageReductionLabel}
                            </div>
                          )}
                          {selectedSlot.definition.equipStats.capacityBonus && (
                            <div>
                              +{selectedSlot.definition.equipStats.capacityBonus} {t.bonusCapacity}
                            </div>
                          )}
                        </div>
                      )}
                      {selectedSlot.definition.toolKind && (
                        <div className="p-2.5 rounded-lg bg-[#121f18] border border-[#243b2e] text-[11px] text-[#9ee8ae] space-y-0.5 mb-3 font-mono-num">
                          <div>
                            {selectedSlot.definition.toolKind === 'pickaxe'
                              ? t.toolPickaxeName
                              : selectedSlot.definition.toolKind === 'shovel'
                                ? t.toolShovelName
                                : t.toolAxeName}{' '}
                            · {t.toolTierLabel(selectedSlot.definition.toolTier ?? 1)}
                          </div>
                          {selectedSlot.maxDurability &&
                            selectedSlot.durability !== undefined && (
                              <div>
                                {t.durabilityShort}: {selectedSlot.durability}/
                                {selectedSlot.maxDurability}
                              </div>
                            )}
                        </div>
                      )}
                      {selectedSlot.definition.weaponStats && (
                        <div className="p-2.5 rounded-lg bg-[#121f18] border border-[#243b2e] text-[11px] text-[#f3cf82] space-y-0.5 mb-3 font-mono-num">
                          <div>
                            {selectedSlot.definition.weaponStats.damage} {t.damageShort} ·{' '}
                            {selectedSlot.definition.weaponStats.cooldown.toFixed(2)}s {t.cooldownShort}
                          </div>
                          <div className="text-[#a8c4b0]">
                            {t.rangeShort}: {selectedSlot.definition.weaponStats.range}m ·{' '}
                            {selectedSlot.definition.weaponStats.isRanged ? t.rangedTag : t.meleeTag}
                          </div>
                          {selectedSlot.maxDurability &&
                            selectedSlot.durability !== undefined && (
                              <div className="text-[#9ee8ae]">
                                {t.durabilityLabel}: {selectedSlot.durability}/
                                {selectedSlot.maxDurability}
                              </div>
                            )}
                        </div>
                      )}

                      {/* Weapon Hotbar Slot Assignment (1–4) */}
                      {selectedSlot.definition.category === 'weapon' &&
                        onAssignWeaponHotbar && (
                          <div
                            className="p-2.5 rounded-lg bg-[#121f18] border border-[#243b2e] mb-3"
                            data-testid="inventory-weapon-hotbar-controls"
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="text-[11px] font-semibold text-[#e6efe4]">
                                {t.weaponHotbarTitle}
                              </span>
                              {hotbarByInventorySlot.has(selectedSlot.slotIndex) && (
                                <span className="text-[10px] font-semibold text-[#e5a93c]">
                                  {t.assignedToHotbarSlot(
                                    (hotbarByInventorySlot.get(selectedSlot.slotIndex) ?? 0) + 1,
                                  )}
                                </span>
                              )}
                            </div>
                            <div className="space-y-1.5">
                              {weaponHotbar.map((invIdx, hIdx) => {
                                const isHere = invIdx === selectedSlot.slotIndex;
                                const occupant =
                                  invIdx !== null ? snapshot.slots[invIdx] ?? null : null;
                                const alreadyInOtherSlot =
                                  hotbarByInventorySlot.has(selectedSlot.slotIndex) &&
                                  !isHere;

                                return (
                                  <div
                                    key={`inspector-hotbar-${hIdx}`}
                                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-md border text-[11px] ${
                                      isHere
                                        ? 'bg-[#20382b] border-[#e5a93c]/70'
                                        : 'bg-[#16261d] border-[#263c2f]'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-mono-num font-bold text-[#e5a93c] shrink-0">
                                        {hIdx + 1}
                                      </span>
                                      <span className="truncate text-[#d9e4d7]">
                                        {occupant
                                          ? getItemName(occupant)
                                          : t.weaponHotbarEmpty}
                                      </span>
                                    </div>
                                    {isHere ? (
                                      onRemoveWeaponHotbar && (
                                        <button
                                          type="button"
                                          data-testid={`hotbar-remove-${hIdx}`}
                                          onClick={() => onRemoveWeaponHotbar(hIdx)}
                                          className="px-2 py-0.5 rounded bg-[#2c1d1a] hover:bg-[#3e2723] border border-[#683a33] text-[#f5bdb6] text-[10px] font-semibold cursor-pointer shrink-0"
                                        >
                                          {t.removeFromHotbar}
                                        </button>
                                      )
                                    ) : (
                                      <button
                                        type="button"
                                        data-testid={`hotbar-assign-${hIdx}`}
                                        onClick={() =>
                                          onAssignWeaponHotbar(selectedSlot.slotIndex, hIdx)
                                        }
                                        className="px-2 py-0.5 rounded bg-[#1d3427] hover:bg-[#284736] border border-[#3a634b] text-[#e5f2e6] text-[10px] font-semibold cursor-pointer shrink-0"
                                      >
                                        {alreadyInOtherSlot
                                          ? t.swapHotbarSlot
                                          : occupant
                                            ? t.replaceHotbarSlot
                                            : t.assignToHotbar}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                    </div>

                    {/* Actions */}
                    <div className="space-y-2 pt-2 border-t border-[#243a2d]">
                      <div className="flex flex-wrap gap-2">
                        {selectedSlot.definition.usable && (
                          <button
                            type="button"
                            data-testid="inventory-use-btn"
                            onClick={() => onUseSlot(selectedSlot.slotIndex)}
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-[#e5a93c] hover:bg-[#eeb750] text-[#111914] font-display font-bold text-xs cursor-pointer"
                          >
                            {selectedSlot.definition.id === 'bed'
                              ? t.placeBedBtn
                              : selectedSlot.definition.id === 'crafting-table' ||
                                  selectedSlot.definition.id === 'smelting-furnace'
                                ? t.placeStationBtn
                                : selectedSlot.definition.category === 'equipment' ||
                                    selectedSlot.definition.category === 'weapon'
                                  ? selectedSlot.equipped
                                    ? t.unequipItem
                                    : t.equipItem
                                  : t.useItem}
                          </button>
                        )}

                        {selectedSlot.definition.droppable && (
                          <button
                            type="button"
                            data-testid="inventory-drop-btn"
                            onClick={() => onDropSlot(selectedSlot.slotIndex, 1)}
                            className="min-h-[40px] px-3 py-2 rounded-lg bg-[#2a1c1a] hover:bg-[#3b2522] border border-[#613630] text-[#f5bdb6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t.dropItem}</span>
                          </button>
                        )}
                      </div>

                      {!selectedSlot.definition.droppable && (
                        <p className="flex items-center gap-1.5 text-[11px] text-[#95aa9a]">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>
                            {selectedSlot.definition.category === 'quest'
                              ? t.questItemLocked
                              : t.toolItemLocked}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-xl bg-[#15241c] border border-[#24392d] text-xs text-[#9cb0a0] h-full flex items-center justify-center text-center">
                    {t.selectItemHint}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Village Quests Summary */}
        {quests.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#253b2e]">
            <div className="flex items-center gap-2 mb-2.5 text-sm font-semibold text-[#f3f7f0]">
              <ScrollText className="w-4 h-4 text-[#e5a93c]" />
              <span>{t.villageQuests}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {quests.map((q) => (
                <div
                  key={q.id}
                  className="p-3 rounded-xl bg-[#14231b] border border-[#263c2f]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f1f5ee]">
                      {q.title}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        q.status === 'completed'
                          ? 'bg-[#28352c] text-[#b4c8b9]'
                          : q.status === 'ready'
                            ? 'bg-[#1d3b28] text-[#98eba8]'
                            : 'bg-[#1d303c] text-[#94ccf2]'
                      }`}
                    >
                      {QUEST_STATUS_LABELS[lang][q.status]}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#9cb0a0] mt-1">{q.progressText}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="mt-4 text-xs text-[#8da392]">{t.inventoryFooterHint}</p>
      </div>
    </div>
  );
};
