import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InventoryManager } from './src/game/inventory/InventoryManager';
import { CraftingManager } from './src/game/inventory/CraftingManager';
import type { CraftingRecipe, CraftingRecipeCategory } from './src/game/inventory/inventoryTypes';
import type { WorldType } from './src/game/save/saveTypes';
import { InventoryModal } from './src/components/InventoryModal';

const ALL_CATEGORIES: CraftingRecipeCategory[] = [
  'camp',
  'weapon',
  'tool',
  'armor',
  'clothing',
  'building',
  'material',
  'provisions',
];

function testCreativeUnlimitedCrafting(): void {
  const inv = new InventoryManager();
  const cm = new CraftingManager();

  // Start with empty inventory (0 materials)
  assert.equal(inv.getItemCount('wood'), 0);
  assert.equal(inv.getItemCount('fiber'), 0);
  assert.equal(inv.getItemCount('iron-ore'), 0);

  const views = cm.getRecipeViews(inv, {
    worldType: 'creative',
    nearbyStations: ['hand'],
    playerLevel: 1,
  });

  assert.ok(views.length > 0, 'Expected crafting recipes to be loaded');
  assert.equal(
    views.some((v) => v.status === 'missing_materials'),
    false,
    'Creative Mode must never mark any recipe as missing_materials',
  );
  for (const view of views) {
    assert.equal(view.unlimitedResources, true);
    assert.equal(view.hasIngredients, true);
    if (!view.lockReason) {
      assert.equal(view.status, 'available');
      assert.equal(view.canCraft, true);
    } else {
      assert.equal(view.status, 'locked');
      assert.equal(view.canCraft, false);
    }
  }

  // Every expected recipe category exists in Creative recipe views
  const seenCategories = new Set(views.map((v) => v.recipe.category));
  for (const cat of ALL_CATEGORIES) {
    assert.ok(seenCategories.has(cat), `Category ${cat} should remain present in Creative Mode`);
  }

  // Craft single-output & multi-output recipes with 0 materials
  const bedRes = cm.craft('recipe-bed', inv, { worldType: 'creative' });
  assert.equal(bedRes.ok, true);
  if (bedRes.ok) {
    assert.equal(bedRes.itemId, 'bed');
    assert.equal(bedRes.count, 1);
  }
  assert.equal(inv.getItemCount('bed'), 1);

  const arrowRes = cm.craft('recipe-arrow', inv, { worldType: 'creative' });
  assert.equal(arrowRes.ok, true);
  if (arrowRes.ok) {
    assert.equal(arrowRes.itemId, 'arrow');
    assert.equal(arrowRes.count, 8);
  }
  assert.equal(inv.getItemCount('arrow'), 8);

  const planksRes = cm.craft('recipe-planks', inv, { worldType: 'creative' });
  assert.equal(planksRes.ok, true);
  if (planksRes.ok) {
    assert.equal(planksRes.itemId, 'planks');
    assert.equal(planksRes.count, 4);
  }
  assert.equal(inv.getItemCount('planks'), 4);

  // Ensure no fake ingredients were added to inventory
  assert.equal(inv.getItemCount('wood'), 0);
  assert.equal(inv.getItemCount('fiber'), 0);
  assert.equal(inv.getItemCount('feathers'), 0);
  assert.equal(inv.getItemCount('stone'), 0);

  // Partial/insufficient real materials must NOT be consumed in Creative Mode
  inv.addItem('wood', 2);
  inv.addItem('fiber', 1);
  const torchRes = cm.craft('recipe-torch', inv, { worldType: 'creative' });
  assert.equal(torchRes.ok, true);
  if (torchRes.ok) {
    assert.equal(torchRes.itemId, 'torch');
    assert.equal(torchRes.count, 2);
  }
  assert.equal(inv.getItemCount('torch'), 2);
  assert.equal(inv.getItemCount('wood'), 2, 'Wood count must remain unchanged in Creative Mode');
  assert.equal(inv.getItemCount('fiber'), 1, 'Fiber count must remain unchanged in Creative Mode');
  assert.equal(inv.getItemCount('coal'), 0, 'Unowned coal must remain 0 in Creative Mode');

  // Craft station/level/prerequisite recipes when locks are satisfied, with 0 materials
  const armorRes = cm.craft('recipe-leather-armor', inv, { worldType: 'creative' });
  assert.equal(armorRes.ok, true);
  assert.equal(inv.getItemCount('leather-armor'), 1);

  const stonePickRes = cm.craft('recipe-stone-pickaxe', inv, { worldType: 'creative' });
  assert.equal(stonePickRes.ok, true);

  const ironPickRes = cm.craft('recipe-iron-pickaxe', inv, {
    worldType: 'creative',
    nearbyStations: ['hand', 'forge'],
    playerLevel: 1,
  });
  assert.equal(ironPickRes.ok, true, 'Prerequisite satisfied + forge nearby should craft with 0 materials');
  assert.equal(inv.getItemCount('iron-pickaxe'), 1);

  const linenRes = cm.craft('recipe-linen-shirt', inv, {
    worldType: 'creative',
    nearbyStations: ['hand', 'workbench'],
  });
  assert.equal(linenRes.ok, true);
  assert.equal(inv.getItemCount('linen-shirt'), 1);

  const brickRes = cm.craft('recipe-stone-brick', inv, { worldType: 'creative' });
  assert.equal(brickRes.ok, true);
  assert.equal(inv.getItemCount('stone-brick'), 2);

  const salveRes = cm.craft('recipe-medicinal-salve', inv, { worldType: 'creative' });
  assert.equal(salveRes.ok, true);
  assert.equal(inv.getItemCount('medicinal-salve'), 1);
}

function testCreativeLockAndMalformedAndFullPackValidation(): void {
  const inv = new InventoryManager();
  const customRecipes: CraftingRecipe[] = [
    {
      id: 'custom-tool-locked',
      resultItemId: 'planks',
      resultCount: 2,
      category: 'material',
      requiredTool: 'pickaxe',
      requiredToolTier: 2,
      ingredients: [{ itemId: 'stone', count: 5 }],
    },
    {
      id: 'custom-story-locked',
      resultItemId: 'torch',
      resultCount: 1,
      category: 'camp',
      requiredStoryQuestId: 'story-prologue',
      ingredients: [{ itemId: 'wood', count: 5 }],
    },
    {
      id: 'custom-malformed-count',
      resultItemId: 'planks',
      resultCount: 0,
      category: 'material',
      ingredients: [{ itemId: 'wood', count: 1 }],
    },
    {
      id: 'custom-malformed-item',
      resultItemId: 'nonexistent-item-xyz',
      resultCount: 1,
      category: 'material',
      ingredients: [{ itemId: 'wood', count: 1 }],
    },
  ];
  const cm = new CraftingManager([
    ...new CraftingManager().getRecipes(),
    ...customRecipes,
  ]);

  // Station lock preserved
  const stationLocked = cm.craft('recipe-timber-beam', inv, {
    worldType: 'creative',
    nearbyStations: ['hand'],
  });
  assert.equal(stationLocked.ok, false);
  if (!stationLocked.ok) {
    assert.equal(stationLocked.reason, 'locked');
    assert.equal(stationLocked.lockReason, 'station');
  }

  // Level lock preserved
  const levelLocked = cm.craft('recipe-iron-axe', inv, {
    worldType: 'creative',
    nearbyStations: ['forge'],
    playerLevel: 1,
  });
  assert.equal(levelLocked.ok, false);
  if (!levelLocked.ok) {
    assert.equal(levelLocked.reason, 'locked');
    assert.equal(levelLocked.lockReason, 'level');
  }

  // Prerequisite lock preserved
  const prereqLocked = cm.craft('recipe-iron-pickaxe', inv, {
    worldType: 'creative',
    nearbyStations: ['forge'],
    playerLevel: 3,
  });
  assert.equal(prereqLocked.ok, false);
  if (!prereqLocked.ok) {
    assert.equal(prereqLocked.reason, 'locked');
    assert.equal(prereqLocked.lockReason, 'prerequisite');
  }

  // Tool & Story locks preserved
  const toolLocked = cm.craft('custom-tool-locked', inv, { worldType: 'creative' });
  assert.equal(toolLocked.ok, false);
  if (!toolLocked.ok) {
    assert.equal(toolLocked.reason, 'locked');
    assert.equal(toolLocked.lockReason, 'tool');
  }

  const storyLocked = cm.craft('custom-story-locked', inv, { worldType: 'creative' });
  assert.equal(storyLocked.ok, false);
  if (!storyLocked.ok) {
    assert.equal(storyLocked.reason, 'locked');
    assert.equal(storyLocked.lockReason, 'story');
  }

  // Unknown & malformed recipes rejected
  for (const badId of ['', 'missing-recipe', 'custom-malformed-count', 'custom-malformed-item']) {
    const res = cm.craft(badId, inv, { worldType: 'creative' });
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.reason, 'unknown_recipe');
  }

  // Full inventory check in Creative Mode: rejects inventory_full AND never adds unconsumed ingredients
  const tinyInv = new InventoryManager(undefined, 2);
  tinyInv.addItem('wooden-sword', 1);
  tinyInv.addItem('stone-axe', 1);
  const fullRes = cm.craft('recipe-bed', tinyInv, { worldType: 'creative' });
  assert.equal(fullRes.ok, false);
  if (!fullRes.ok) {
    assert.equal(fullRes.reason, 'inventory_full');
  }
  assert.equal(tinyInv.getItemCount('bed'), 0);
  assert.equal(tinyInv.getItemCount('wood'), 0, 'Must not refund unconsumed wood in Creative');
  assert.equal(tinyInv.getItemCount('fiber'), 0, 'Must not refund unconsumed fiber in Creative');
}

function testNonCreativeModesUnchanged(): void {
  const modes: WorldType[] = ['normal', 'survival', 'adventure'];
  for (const mode of modes) {
    const inv = new InventoryManager();
    const cm = new CraftingManager();

    // Missing materials must still fail and report missing_materials
    const viewsEmpty = cm.getRecipeViews(inv, { worldType: mode });
    const bedViewEmpty = viewsEmpty.find((v) => v.recipe.id === 'recipe-bed');
    assert.ok(bedViewEmpty);
    assert.equal(bedViewEmpty.status, 'missing_materials');
    assert.equal(bedViewEmpty.canCraft, false);
    assert.equal(bedViewEmpty.unlimitedResources, false);

    const failCraft = cm.craft('recipe-bed', inv, { worldType: mode });
    assert.equal(failCraft.ok, false);
    if (!failCraft.ok) assert.equal(failCraft.reason, 'missing_ingredients');

    // Also ensure explicit non-creative worldType overrides unlimitedResources if mismatched
    const failOverride = cm.craft('recipe-bed', inv, {
      worldType: mode,
      unlimitedResources: true,
    });
    assert.equal(failOverride.ok, false);
    if (!failOverride.ok) assert.equal(failOverride.reason, 'missing_ingredients');

    // Partial materials still rejected and not consumed
    inv.addItem('wood', 9);
    inv.addItem('fiber', 5);
    const failPartial = cm.craft('recipe-bed', inv, { worldType: mode });
    assert.equal(failPartial.ok, false);
    assert.equal(inv.getItemCount('wood'), 9);
    assert.equal(inv.getItemCount('fiber'), 5);

    // Sufficient materials succeed and consume exact counts
    inv.addItem('wood', 3); // total 12
    const okCraft = cm.craft('recipe-bed', inv, { worldType: mode });
    assert.equal(okCraft.ok, true);
    assert.equal(inv.getItemCount('bed'), 1);
    assert.equal(inv.getItemCount('wood'), 2);
    assert.equal(inv.getItemCount('fiber'), 0);
  }
}

function testCraftingUiRendering(): void {
  const inv = new InventoryManager();
  const cm = new CraftingManager();

  const creativeRecipes = cm.getRecipeViews(inv, { worldType: 'creative' });
  const normalRecipes = cm.getRecipeViews(inv, { worldType: 'normal' });

  for (const lang of ['en', 'ar'] as const) {
    const creativeHtml = renderToStaticMarkup(
      React.createElement(InventoryModal, {
        snapshot: inv.getSnapshot(),
        craftRecipes: creativeRecipes,
        nearbyStations: ['hand'],
        playerLevel: 1,
        initialTab: 'craft',
        lang,
        onUseSlot: () => {},
        onDropSlot: () => {},
        onCraftRecipe: () => {},
        onClose: () => {},
      }),
    );

    assert.equal(
      creativeHtml.includes('MISSING MATERIALS'),
      false,
      `Creative UI (${lang}) must not display MISSING MATERIALS`,
    );
    assert.equal(
      creativeHtml.includes('مواد ناقصة'),
      false,
      `Creative UI (${lang}) must not display مواد ناقصة`,
    );
    assert.ok(
      creativeHtml.includes(lang === 'ar' ? 'متاح' : 'AVAILABLE'),
      `Creative UI (${lang}) must display available badge`,
    );
    assert.ok(
      creativeHtml.includes('∞/10'),
      `Creative UI (${lang}) must keep required material quantities visible with infinity`,
    );
    assert.equal(
      creativeHtml.includes('bg-[#2a1b19]'),
      false,
      `Creative UI (${lang}) must not style ingredients with missing-material red`,
    );

    const normalHtml = renderToStaticMarkup(
      React.createElement(InventoryModal, {
        snapshot: inv.getSnapshot(),
        craftRecipes: normalRecipes,
        nearbyStations: ['hand'],
        playerLevel: 1,
        initialTab: 'craft',
        lang,
        onUseSlot: () => {},
        onDropSlot: () => {},
        onCraftRecipe: () => {},
        onClose: () => {},
      }),
    );

    assert.ok(
      normalHtml.includes(lang === 'ar' ? 'مواد ناقصة' : 'MISSING MATERIALS'),
      `Normal UI (${lang}) with empty inventory must still display missing materials`,
    );
    assert.ok(
      normalHtml.includes('0/10'),
      `Normal UI (${lang}) must still display 0/required counts`,
    );
  }
}

function testGameEngineContextWireup(): void {
  const gameEngineSrc = fs.readFileSync('src/game/engine/GameEngine.ts', 'utf8');
  assert.ok(
    /private getCraftingContext\(\): CraftingContext[\s\S]*worldType:\s*this\.activeWorldType/.test(
      gameEngineSrc,
    ),
    'GameEngine.getCraftingContext() must forward this.activeWorldType to CraftingManager',
  );
}

testCreativeUnlimitedCrafting();
testCreativeLockAndMalformedAndFullPackValidation();
testNonCreativeModesUnchanged();
testCraftingUiRendering();
testGameEngineContextWireup();

console.log('Creative crafting verification passed all assertions.');
