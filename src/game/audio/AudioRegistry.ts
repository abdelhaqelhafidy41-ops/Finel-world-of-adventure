/**
 * Declarative Audio Asset / Cue Registry, Priority Tiers, Spatial Attenuation,
 * Anti-Repeat Variant Selection, and Missing-Cue Telemetry for World of Adventure.
 *
 * Pure TypeScript (zero DOM/WebAudio hard dependency) so it works identically in
 * browser, Android Capacitor WebView, and automated Node verification tests.
 */

export type AudioPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export type AudioBus = 'effects' | 'ambient' | 'ui' | 'voice';

export type AudioCategoryBus = 'master' | 'music' | 'sfx' | 'ambient' | 'ui';

export type AudioCategory =
  | 'sword'
  | 'tool'
  | 'breaking'
  | 'pickup'
  | 'throwing'
  | 'bow'
  | 'combat'
  | 'building'
  | 'footstep'
  | 'environment'
  | 'ui';

export type FootstepSurface =
  | 'grass'
  | 'dirt'
  | 'stone'
  | 'sand'
  | 'wood'
  | 'snow'
  | 'water';

export type ImpactMaterial = 'wood' | 'stone' | 'armor' | 'flesh' | 'water' | 'dirt' | 'glass' | 'plant';

export type BreakMaterial = 'wood' | 'stone' | 'glass' | 'plant' | 'crate' | 'resource_node';

export type PickupCategory = 'resource' | 'weapon' | 'food' | 'quest' | 'coins';

export type AudioCueId =
  // 1. Sword & Melee
  | 'sword_swing'
  | 'sword_swing_fast'
  | 'sword_swing_heavy'
  | 'spear_thrust'
  | 'knife_slash'
  | 'unarmed_swing'
  | 'sword_hit'
  | 'sword_hit_armor'
  | 'sword_hit_wood'
  | 'sword_hit_stone'
  | 'sword_block'
  | 'sword_impact'
  // 2. Tools
  | 'tool_axe_swing'
  | 'tool_axe_tree'
  | 'tool_pickaxe_stone'
  | 'tool_pickaxe_iron'
  | 'tool_pickaxe_gold'
  | 'tool_shovel_dig'
  | 'tool_mining'
  | 'tool_harvesting'
  | 'tool_crafting'
  | 'tool_break'
  | 'smelting'
  // 3. Breaking
  | 'break_wood'
  | 'break_stone'
  | 'break_glass'
  | 'break_plant'
  | 'break_crate'
  | 'break_resource_node'
  // 4. Item Pickup
  | 'pickup_resource'
  | 'pickup_weapon'
  | 'pickup_food'
  | 'pickup_quest'
  | 'pickup_coins'
  // 5. Throwing & Projectiles
  | 'item_throw'
  | 'item_drop'
  | 'projectile_launch'
  | 'arrow_release'
  | 'arrow_impact'
  // 6. Bow
  | 'bow_pull'
  | 'bow_charge'
  | 'bow_full_charge'
  | 'bow_release'
  | 'bow_empty'
  | 'arrow_fly'
  | 'arrow_hit_wood'
  | 'arrow_hit_stone'
  | 'arrow_hit_enemy'
  | 'arrow_hit_armor'
  | 'arrow_hit_water'
  // 7. Combat
  | 'player_hit'
  | 'enemy_hit'
  | 'critical_hit'
  | 'shield_block'
  | 'enemy_death'
  | 'player_death'
  | 'armor_impact'
  | 'unarmed_hit'
  // 8. Building & Interaction
  | 'door_open'
  | 'door_close'
  | 'chest_open'
  | 'chest_close'
  | 'crafting'
  | 'object_place'
  | 'object_remove'
  | 'building_place'
  | 'build_upgrade'
  | 'build_repair'
  | 'build_error'
  | 'farm_plant'
  | 'farm_water'
  | 'farm_harvest'
  | 'animal_happy'
  | 'village_upgrade'
  | 'trade_coin'
  | 'resource_collect'
  | 'interact'
  | 'ui_click'
  | 'jump'
  | 'land'
  // 9. Footsteps
  | 'footstep_grass'
  | 'footstep_dirt'
  | 'footstep_stone'
  | 'footstep_sand'
  | 'footstep_wood'
  | 'footstep_snow'
  | 'footstep_water'
  // 10. Environment Ambience (continuous + event layers, routed to dedicated ambient bus)
  | 'env_forest'
  | 'env_desert'
  | 'env_village'
  | 'env_mountains'
  | 'env_caves'
  | 'env_water'
  | 'env_rain'
  | 'env_storm'
  | 'env_night'
  // 11. Spatial Wildlife Vocalizations
  | 'wildlife_wolf_howl'
  | 'wildlife_dog_bark'
  | 'wildlife_bear_growl'
  | 'wildlife_bird_chirp'
  | 'wildlife_eagle_cry'
  | 'wildlife_duck_quack'
  | 'wildlife_frog_ribbit'
  | 'wildlife_deer_call'
  | 'wildlife_boar_grunt'
  | 'wildlife_goat_bleat'
  | 'wildlife_camel_grunt'
  | 'wildlife_croc_hiss'
  | 'wildlife_cow_moo'
  | 'wildlife_sheep_baa'
  | 'wildlife_chicken_cluck'
  // 12. Animal Transportation & New Species Vocalizations
  | 'animal_hoof_step'
  | 'animal_jump'
  | 'animal_land'
  | 'animal_walk'
  | 'animal_run'
  | 'animal_eat'
  | 'animal_horse_snort'
  | 'animal_horse_gallop'
  | 'animal_donkey_breath'
  | 'animal_leash_attach'
  | 'animal_hitch'
  | 'cart_roll'
  | 'wildlife_horse_neigh'
  | 'wildlife_donkey_bray'
  | 'wildlife_elephant_trumpet'
  | 'wildlife_goose_honk'
  | 'wildlife_cat_meow';

export interface AudioCueDefinition {
  id: AudioCueId;
  category: AudioCategory;
  priority: AudioPriority;
  bus: AudioBus;
  variantCount: number;
  baseGain: number;
  minIntervalMs: number;
  refDistance: number;
  maxDistance: number;
  rolloff: number;
  looping?: boolean;
}

export const PRIORITY_WEIGHT: Record<AudioPriority, number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const def = (
  id: AudioCueId,
  category: AudioCategory,
  priority: AudioPriority,
  opts: Partial<Omit<AudioCueDefinition, 'id' | 'category' | 'priority'>> = {},
): AudioCueDefinition => ({
  id,
  category,
  priority,
  bus: opts.bus ?? 'effects',
  variantCount: opts.variantCount ?? 4,
  baseGain: opts.baseGain ?? 0.22,
  minIntervalMs: opts.minIntervalMs ?? 35,
  refDistance: opts.refDistance ?? 3.5,
  maxDistance: opts.maxDistance ?? 42,
  rolloff: opts.rolloff ?? 0.14,
  ...(opts.looping ? { looping: true } : {}),
});

export const AUDIO_CUE_REGISTRY: Record<AudioCueId, AudioCueDefinition> = {
  // 1. Swords / Melee
  sword_swing: def('sword_swing', 'sword', 'HIGH', { variantCount: 5, baseGain: 0.24, minIntervalMs: 55, maxDistance: 36 }),
  sword_swing_fast: def('sword_swing_fast', 'sword', 'HIGH', { variantCount: 5, baseGain: 0.21, minIntervalMs: 45, maxDistance: 32 }),
  sword_swing_heavy: def('sword_swing_heavy', 'sword', 'HIGH', { variantCount: 4, baseGain: 0.28, minIntervalMs: 75, maxDistance: 40 }),
  spear_thrust: def('spear_thrust', 'sword', 'HIGH', { variantCount: 4, baseGain: 0.22, minIntervalMs: 55, maxDistance: 34 }),
  knife_slash: def('knife_slash', 'sword', 'HIGH', { variantCount: 5, baseGain: 0.20, minIntervalMs: 40, maxDistance: 28 }),
  unarmed_swing: def('unarmed_swing', 'sword', 'HIGH', { variantCount: 4, baseGain: 0.16, minIntervalMs: 50, maxDistance: 24 }),
  sword_hit: def('sword_hit', 'sword', 'HIGH', { variantCount: 5, baseGain: 0.25, minIntervalMs: 35, maxDistance: 40 }),
  sword_hit_armor: def('sword_hit_armor', 'sword', 'HIGH', { variantCount: 5, baseGain: 0.26, minIntervalMs: 35, maxDistance: 45 }),
  sword_hit_wood: def('sword_hit_wood', 'sword', 'MEDIUM', { variantCount: 4, baseGain: 0.22, minIntervalMs: 65, maxDistance: 36 }),
  sword_hit_stone: def('sword_hit_stone', 'sword', 'MEDIUM', { variantCount: 4, baseGain: 0.22, minIntervalMs: 65, maxDistance: 38 }),
  sword_block: def('sword_block', 'sword', 'HIGH', { variantCount: 4, baseGain: 0.28, minIntervalMs: 45, maxDistance: 46 }),
  sword_impact: def('sword_impact', 'sword', 'HIGH', { variantCount: 4, baseGain: 0.26, minIntervalMs: 40, maxDistance: 42 }),

  // 2. Tools
  tool_axe_swing: def('tool_axe_swing', 'tool', 'HIGH', { variantCount: 4, baseGain: 0.24, minIntervalMs: 70, maxDistance: 36 }),
  tool_axe_tree: def('tool_axe_tree', 'tool', 'MEDIUM', { variantCount: 5, baseGain: 0.25, minIntervalMs: 90, maxDistance: 44 }),
  tool_pickaxe_stone: def('tool_pickaxe_stone', 'tool', 'MEDIUM', { variantCount: 5, baseGain: 0.24, minIntervalMs: 90, maxDistance: 46 }),
  tool_pickaxe_iron: def('tool_pickaxe_iron', 'tool', 'MEDIUM', { variantCount: 4, baseGain: 0.25, minIntervalMs: 90, maxDistance: 48 }),
  tool_pickaxe_gold: def('tool_pickaxe_gold', 'tool', 'MEDIUM', { variantCount: 4, baseGain: 0.26, minIntervalMs: 90, maxDistance: 48 }),
  tool_shovel_dig: def('tool_shovel_dig', 'tool', 'MEDIUM', { variantCount: 4, baseGain: 0.21, minIntervalMs: 90, maxDistance: 32 }),
  tool_mining: def('tool_mining', 'tool', 'MEDIUM', { variantCount: 4, baseGain: 0.24, minIntervalMs: 90, maxDistance: 44 }),
  tool_harvesting: def('tool_harvesting', 'tool', 'MEDIUM', { variantCount: 5, baseGain: 0.20, minIntervalMs: 70, maxDistance: 28 }),
  tool_crafting: def('tool_crafting', 'tool', 'MEDIUM', { variantCount: 4, baseGain: 0.24, minIntervalMs: 90, maxDistance: 36 }),
  tool_break: def('tool_break', 'breaking', 'HIGH', { variantCount: 2, baseGain: 0.28, minIntervalMs: 120, maxDistance: 28 }),
  smelting: def('smelting', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.24, minIntervalMs: 100, maxDistance: 36 }),

  // 3. Breaking
  break_wood: def('break_wood', 'breaking', 'MEDIUM', { variantCount: 4, baseGain: 0.26, minIntervalMs: 80, maxDistance: 42 }),
  break_stone: def('break_stone', 'breaking', 'MEDIUM', { variantCount: 4, baseGain: 0.28, minIntervalMs: 80, maxDistance: 48 }),
  break_glass: def('break_glass', 'breaking', 'MEDIUM', { variantCount: 4, baseGain: 0.25, minIntervalMs: 80, maxDistance: 42 }),
  break_plant: def('break_plant', 'breaking', 'LOW', { variantCount: 4, baseGain: 0.19, minIntervalMs: 65, maxDistance: 26 }),
  break_crate: def('break_crate', 'breaking', 'MEDIUM', { variantCount: 4, baseGain: 0.27, minIntervalMs: 80, maxDistance: 42 }),
  break_resource_node: def('break_resource_node', 'breaking', 'MEDIUM', { variantCount: 4, baseGain: 0.26, minIntervalMs: 80, maxDistance: 44 }),

  // 4. Item Pickup
  pickup_resource: def('pickup_resource', 'pickup', 'MEDIUM', { variantCount: 4, baseGain: 0.19, minIntervalMs: 45, maxDistance: 24 }),
  pickup_weapon: def('pickup_weapon', 'pickup', 'HIGH', { variantCount: 3, baseGain: 0.23, minIntervalMs: 60, maxDistance: 24 }),
  pickup_food: def('pickup_food', 'pickup', 'MEDIUM', { variantCount: 4, baseGain: 0.19, minIntervalMs: 45, maxDistance: 24 }),
  pickup_quest: def('pickup_quest', 'pickup', 'HIGH', { variantCount: 2, baseGain: 0.24, bus: 'effects', minIntervalMs: 100, maxDistance: 24 }),
  pickup_coins: def('pickup_coins', 'pickup', 'MEDIUM', { variantCount: 4, baseGain: 0.21, minIntervalMs: 45, maxDistance: 24 }),

  // 5. Throwing & Projectiles
  item_throw: def('item_throw', 'throwing', 'MEDIUM', { variantCount: 4, baseGain: 0.20, minIntervalMs: 55, maxDistance: 28 }),
  item_drop: def('item_drop', 'throwing', 'MEDIUM', { variantCount: 4, baseGain: 0.18, minIntervalMs: 55, maxDistance: 24 }),
  projectile_launch: def('projectile_launch', 'throwing', 'HIGH', { variantCount: 4, baseGain: 0.23, minIntervalMs: 55, maxDistance: 36 }),
  arrow_release: def('arrow_release', 'throwing', 'HIGH', { variantCount: 4, baseGain: 0.24, minIntervalMs: 55, maxDistance: 40 }),
  arrow_impact: def('arrow_impact', 'throwing', 'MEDIUM', { variantCount: 4, baseGain: 0.21, minIntervalMs: 35, maxDistance: 40 }),

  // 6. Bow
  bow_pull: def('bow_pull', 'bow', 'HIGH', { variantCount: 4, baseGain: 0.16, minIntervalMs: 120, maxDistance: 26 }),
  bow_charge: def('bow_charge', 'bow', 'LOW', { variantCount: 4, baseGain: 0.08, minIntervalMs: 190, maxDistance: 20 }),
  bow_full_charge: def('bow_full_charge', 'bow', 'HIGH', { variantCount: 2, baseGain: 0.14, minIntervalMs: 220, maxDistance: 18 }),
  bow_release: def('bow_release', 'bow', 'HIGH', { variantCount: 4, baseGain: 0.25, minIntervalMs: 55, maxDistance: 42 }),
  bow_empty: def('bow_empty', 'bow', 'HIGH', { variantCount: 2, baseGain: 0.15, minIntervalMs: 120, maxDistance: 18 }),
  arrow_fly: def('arrow_fly', 'bow', 'LOW', { variantCount: 4, baseGain: 0.15, minIntervalMs: 90, maxDistance: 28 }),
  arrow_hit_wood: def('arrow_hit_wood', 'bow', 'MEDIUM', { variantCount: 5, baseGain: 0.23, minIntervalMs: 35, maxDistance: 42 }),
  arrow_hit_stone: def('arrow_hit_stone', 'bow', 'MEDIUM', { variantCount: 5, baseGain: 0.22, minIntervalMs: 35, maxDistance: 44 }),
  arrow_hit_enemy: def('arrow_hit_enemy', 'bow', 'HIGH', { variantCount: 5, baseGain: 0.26, minIntervalMs: 35, maxDistance: 46 }),
  arrow_hit_armor: def('arrow_hit_armor', 'bow', 'HIGH', { variantCount: 4, baseGain: 0.26, minIntervalMs: 35, maxDistance: 48 }),
  arrow_hit_water: def('arrow_hit_water', 'bow', 'LOW', { variantCount: 4, baseGain: 0.20, minIntervalMs: 55, maxDistance: 38 }),

  // 7. Combat
  player_hit: def('player_hit', 'combat', 'HIGH', { variantCount: 4, baseGain: 0.27, minIntervalMs: 85, maxDistance: 24 }),
  enemy_hit: def('enemy_hit', 'combat', 'HIGH', { variantCount: 5, baseGain: 0.24, minIntervalMs: 35, maxDistance: 42 }),
  critical_hit: def('critical_hit', 'combat', 'HIGH', { variantCount: 4, baseGain: 0.30, minIntervalMs: 40, maxDistance: 46 }),
  shield_block: def('shield_block', 'combat', 'HIGH', { variantCount: 4, baseGain: 0.27, minIntervalMs: 45, maxDistance: 44 }),
  enemy_death: def('enemy_death', 'combat', 'HIGH', { variantCount: 4, baseGain: 0.26, minIntervalMs: 70, maxDistance: 48 }),
  player_death: def('player_death', 'combat', 'HIGH', { variantCount: 2, baseGain: 0.30, minIntervalMs: 300, maxDistance: 24 }),
  armor_impact: def('armor_impact', 'combat', 'HIGH', { variantCount: 4, baseGain: 0.24, minIntervalMs: 45, maxDistance: 42 }),
  unarmed_hit: def('unarmed_hit', 'combat', 'HIGH', { variantCount: 4, baseGain: 0.21, minIntervalMs: 45, maxDistance: 32 }),

  // 8. Building & Interaction
  door_open: def('door_open', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.22, minIntervalMs: 90, maxDistance: 34 }),
  door_close: def('door_close', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.22, minIntervalMs: 90, maxDistance: 34 }),
  chest_open: def('chest_open', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.25, minIntervalMs: 120, maxDistance: 34 }),
  chest_close: def('chest_close', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.22, minIntervalMs: 120, maxDistance: 34 }),
  crafting: def('crafting', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.24, minIntervalMs: 100, maxDistance: 32 }),
  object_place: def('object_place', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.23, minIntervalMs: 75, maxDistance: 34 }),
  object_remove: def('object_remove', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.21, minIntervalMs: 75, maxDistance: 34 }),
  building_place: def('building_place', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.25, minIntervalMs: 90, maxDistance: 40 }),
  build_upgrade: def('build_upgrade', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.26, minIntervalMs: 90, maxDistance: 40 }),
  build_repair: def('build_repair', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.23, minIntervalMs: 90, maxDistance: 36 }),
  build_error: def('build_error', 'ui', 'HIGH', { variantCount: 2, baseGain: 0.16, bus: 'ui', minIntervalMs: 110, maxDistance: 20 }),
  farm_plant: def('farm_plant', 'tool', 'MEDIUM', { variantCount: 3, baseGain: 0.20, minIntervalMs: 70, maxDistance: 26 }),
  farm_water: def('farm_water', 'tool', 'MEDIUM', { variantCount: 3, baseGain: 0.21, minIntervalMs: 80, maxDistance: 28 }),
  farm_harvest: def('farm_harvest', 'pickup', 'MEDIUM', { variantCount: 3, baseGain: 0.23, minIntervalMs: 70, maxDistance: 28 }),
  animal_happy: def('animal_happy', 'pickup', 'MEDIUM', { variantCount: 3, baseGain: 0.20, minIntervalMs: 110, maxDistance: 28 }),
  village_upgrade: def('village_upgrade', 'building', 'HIGH', { variantCount: 2, baseGain: 0.28, minIntervalMs: 150, maxDistance: 45 }),
  trade_coin: def('trade_coin', 'ui', 'HIGH', { variantCount: 3, baseGain: 0.22, bus: 'ui', minIntervalMs: 65, maxDistance: 20 }),
  resource_collect: def('resource_collect', 'building', 'MEDIUM', { variantCount: 4, baseGain: 0.20, minIntervalMs: 65, maxDistance: 28 }),
  interact: def('interact', 'ui', 'MEDIUM', { variantCount: 2, baseGain: 0.16, bus: 'ui', minIntervalMs: 55, maxDistance: 20 }),
  ui_click: def('ui_click', 'ui', 'HIGH', { variantCount: 2, baseGain: 0.14, bus: 'ui', minIntervalMs: 35, maxDistance: 20 }),
  jump: def('jump', 'footstep', 'MEDIUM', { variantCount: 3, baseGain: 0.13, minIntervalMs: 120, maxDistance: 24 }),
  land: def('land', 'footstep', 'MEDIUM', { variantCount: 4, baseGain: 0.16, minIntervalMs: 90, maxDistance: 28 }),

  // 9. Footsteps (calibrated soft & natural; modulated by user's footstepVolume default 0.30)
  footstep_grass: def('footstep_grass', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.085, minIntervalMs: 110, maxDistance: 20 }),
  footstep_dirt: def('footstep_dirt', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.09, minIntervalMs: 110, maxDistance: 20 }),
  footstep_stone: def('footstep_stone', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.095, minIntervalMs: 110, maxDistance: 22 }),
  footstep_sand: def('footstep_sand', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.085, minIntervalMs: 110, maxDistance: 18 }),
  footstep_wood: def('footstep_wood', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.10, minIntervalMs: 110, maxDistance: 22 }),
  footstep_snow: def('footstep_snow', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.09, minIntervalMs: 110, maxDistance: 18 }),
  footstep_water: def('footstep_water', 'footstep', 'LOW', { variantCount: 5, baseGain: 0.11, minIntervalMs: 110, maxDistance: 24 }),

  // 10. Environment Ambience
  env_forest: def('env_forest', 'environment', 'LOW', { variantCount: 1, baseGain: 0.12, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_desert: def('env_desert', 'environment', 'LOW', { variantCount: 1, baseGain: 0.11, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_village: def('env_village', 'environment', 'LOW', { variantCount: 1, baseGain: 0.10, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_mountains: def('env_mountains', 'environment', 'LOW', { variantCount: 1, baseGain: 0.14, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_caves: def('env_caves', 'environment', 'LOW', { variantCount: 1, baseGain: 0.14, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_water: def('env_water', 'environment', 'LOW', { variantCount: 1, baseGain: 0.13, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_rain: def('env_rain', 'environment', 'LOW', { variantCount: 1, baseGain: 0.22, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_storm: def('env_storm', 'environment', 'LOW', { variantCount: 1, baseGain: 0.25, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),
  env_night: def('env_night', 'environment', 'LOW', { variantCount: 1, baseGain: 0.10, bus: 'ambient', looping: true, minIntervalMs: 0, maxDistance: 120 }),

  // 11. Spatial Wildlife Vocalizations
  wildlife_wolf_howl: def('wildlife_wolf_howl', 'environment', 'MEDIUM', { variantCount: 4, baseGain: 0.13, bus: 'ambient', minIntervalMs: 5500, refDistance: 5, maxDistance: 72, rolloff: 0.08 }),
  wildlife_dog_bark: def('wildlife_dog_bark', 'environment', 'MEDIUM', { variantCount: 4, baseGain: 0.14, bus: 'effects', minIntervalMs: 1200, refDistance: 4.5, maxDistance: 54, rolloff: 0.10 }),
  wildlife_bear_growl: def('wildlife_bear_growl', 'combat', 'MEDIUM', { variantCount: 4, baseGain: 0.16, bus: 'effects', minIntervalMs: 3800, refDistance: 4.5, maxDistance: 54, rolloff: 0.10 }),
  wildlife_bird_chirp: def('wildlife_bird_chirp', 'environment', 'LOW', { variantCount: 5, baseGain: 0.09, bus: 'ambient', minIntervalMs: 2400, refDistance: 3.5, maxDistance: 44, rolloff: 0.12 }),
  wildlife_eagle_cry: def('wildlife_eagle_cry', 'environment', 'MEDIUM', { variantCount: 3, baseGain: 0.13, bus: 'ambient', minIntervalMs: 5500, refDistance: 6, maxDistance: 78, rolloff: 0.07 }),
  wildlife_duck_quack: def('wildlife_duck_quack', 'environment', 'LOW', { variantCount: 4, baseGain: 0.10, bus: 'ambient', minIntervalMs: 3200, refDistance: 3.5, maxDistance: 42, rolloff: 0.12 }),
  wildlife_frog_ribbit: def('wildlife_frog_ribbit', 'environment', 'LOW', { variantCount: 4, baseGain: 0.09, bus: 'ambient', minIntervalMs: 3000, refDistance: 3.0, maxDistance: 36, rolloff: 0.14 }),
  wildlife_deer_call: def('wildlife_deer_call', 'environment', 'LOW', { variantCount: 3, baseGain: 0.10, bus: 'ambient', minIntervalMs: 5000, refDistance: 4.0, maxDistance: 46, rolloff: 0.12 }),
  wildlife_boar_grunt: def('wildlife_boar_grunt', 'environment', 'LOW', { variantCount: 4, baseGain: 0.12, bus: 'effects', minIntervalMs: 3600, refDistance: 3.5, maxDistance: 40, rolloff: 0.12 }),
  wildlife_goat_bleat: def('wildlife_goat_bleat', 'environment', 'LOW', { variantCount: 3, baseGain: 0.11, bus: 'ambient', minIntervalMs: 4500, refDistance: 4.0, maxDistance: 48, rolloff: 0.11 }),
  wildlife_camel_grunt: def('wildlife_camel_grunt', 'environment', 'LOW', { variantCount: 3, baseGain: 0.12, bus: 'ambient', minIntervalMs: 4800, refDistance: 4.0, maxDistance: 48, rolloff: 0.11 }),
  wildlife_croc_hiss: def('wildlife_croc_hiss', 'combat', 'MEDIUM', { variantCount: 3, baseGain: 0.14, bus: 'effects', minIntervalMs: 3600, refDistance: 3.5, maxDistance: 42, rolloff: 0.12 }),
  wildlife_cow_moo: def('wildlife_cow_moo', 'environment', 'LOW', { variantCount: 3, baseGain: 0.12, bus: 'ambient', minIntervalMs: 5200, refDistance: 4.0, maxDistance: 48, rolloff: 0.11 }),
  wildlife_sheep_baa: def('wildlife_sheep_baa', 'environment', 'LOW', { variantCount: 3, baseGain: 0.11, bus: 'ambient', minIntervalMs: 4500, refDistance: 3.5, maxDistance: 44, rolloff: 0.12 }),
  wildlife_chicken_cluck: def('wildlife_chicken_cluck', 'environment', 'LOW', { variantCount: 4, baseGain: 0.10, bus: 'ambient', minIntervalMs: 3400, refDistance: 3.0, maxDistance: 34, rolloff: 0.14 }),

  // 12. Animal Transportation & New Species Vocalizations
  animal_hoof_step: def('animal_hoof_step', 'footstep', 'LOW', { variantCount: 6, baseGain: 0.115, minIntervalMs: 95, maxDistance: 28 }),
  animal_jump: def('animal_jump', 'footstep', 'MEDIUM', { variantCount: 3, baseGain: 0.16, minIntervalMs: 140, maxDistance: 28 }),
  animal_land: def('animal_land', 'footstep', 'MEDIUM', { variantCount: 2, baseGain: 0.16, minIntervalMs: 110, maxDistance: 28 }),
  animal_walk: def('animal_walk', 'footstep', 'LOW', { variantCount: 4, baseGain: 0.11, minIntervalMs: 120, maxDistance: 26 }),
  animal_run: def('animal_run', 'footstep', 'LOW', { variantCount: 4, baseGain: 0.13, minIntervalMs: 100, maxDistance: 30 }),
  animal_eat: def('animal_eat', 'environment', 'LOW', { variantCount: 2, baseGain: 0.14, bus: 'effects', minIntervalMs: 400, refDistance: 3.0, maxDistance: 26, rolloff: 0.14 }),
  animal_horse_snort: def('animal_horse_snort', 'environment', 'LOW', { variantCount: 2, baseGain: 0.14, bus: 'effects', minIntervalMs: 1800, refDistance: 3.5, maxDistance: 38, rolloff: 0.12 }),
  animal_horse_gallop: def('animal_horse_gallop', 'footstep', 'MEDIUM', { variantCount: 6, baseGain: 0.17, minIntervalMs: 110, maxDistance: 38 }),
  animal_donkey_breath: def('animal_donkey_breath', 'environment', 'LOW', { variantCount: 2, baseGain: 0.12, bus: 'ambient', minIntervalMs: 2800, refDistance: 3.5, maxDistance: 34, rolloff: 0.12 }),
  animal_leash_attach: def('animal_leash_attach', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.18, minIntervalMs: 120, maxDistance: 24 }),
  animal_hitch: def('animal_hitch', 'building', 'MEDIUM', { variantCount: 3, baseGain: 0.21, minIntervalMs: 140, maxDistance: 30 }),
  cart_roll: def('cart_roll', 'footstep', 'LOW', { variantCount: 4, baseGain: 0.095, minIntervalMs: 260, maxDistance: 32 }),
  wildlife_horse_neigh: def('wildlife_horse_neigh', 'environment', 'MEDIUM', { variantCount: 4, baseGain: 0.13, bus: 'ambient', minIntervalMs: 4800, refDistance: 4.5, maxDistance: 58, rolloff: 0.09 }),
  wildlife_donkey_bray: def('wildlife_donkey_bray', 'environment', 'LOW', { variantCount: 3, baseGain: 0.12, bus: 'ambient', minIntervalMs: 5200, refDistance: 4.5, maxDistance: 52, rolloff: 0.10 }),
  wildlife_elephant_trumpet: def('wildlife_elephant_trumpet', 'environment', 'MEDIUM', { variantCount: 3, baseGain: 0.15, bus: 'ambient', minIntervalMs: 5500, refDistance: 6.0, maxDistance: 72, rolloff: 0.08 }),
  wildlife_goose_honk: def('wildlife_goose_honk', 'environment', 'LOW', { variantCount: 4, baseGain: 0.10, bus: 'ambient', minIntervalMs: 3400, refDistance: 3.5, maxDistance: 44, rolloff: 0.12 }),
  wildlife_cat_meow: def('wildlife_cat_meow', 'environment', 'LOW', { variantCount: 2, baseGain: 0.11, bus: 'ambient', minIntervalMs: 3600, refDistance: 3.0, maxDistance: 34, rolloff: 0.14 }),
};

export interface AudioSampleVariant {
  /** Path relative to the public root (no leading slash), e.g. 'animals/dog.mp3'. */
  readonly path: string;
  /** Optional gain multiplier relative to the cue sample gain. */
  readonly gainScale?: number;
  /** Optional maximum playback duration in seconds for slicing long recordings. */
  readonly maxDurationSec?: number;
  /** Optional fade-out duration in seconds at the end of a slice to avoid clicks. */
  readonly fadeOutSec?: number;
  /** When true, picks a random safe start offset inside longer recordings. */
  readonly randomSlice?: boolean;
  /** Optional fixed start offset in seconds. */
  readonly startOffsetSec?: number;
}

export interface AudioCueSampleConfig {
  readonly variants: readonly AudioSampleVariant[];
  /** Scale factor applied relative to cue.baseGain to balance normalized recordings. */
  readonly sampleGain?: number;
  /** True when the asset is intended for continuous looping playback. */
  readonly loop?: boolean;
}

/**
 * Declarative mapping from existing AudioCueIds to real audio files in /public/.
 * Only files verified to exist on disk are listed here; unmapped cues continue
 * using the procedural synthesizer seamlessly.
 */
export const AUDIO_SAMPLE_ASSETS: Partial<Record<AudioCueId, AudioCueSampleConfig>> = {
  // Horse vocalizations & movement
  wildlife_horse_neigh: {
    sampleGain: 1.9,
    variants: [
      { path: 'animals/horse.wav' },
      { path: 'animals/dragon-studio-horse-neigh-515279.mp3' },
    ],
  },
  animal_horse_snort: {
    sampleGain: 1.8,
    variants: [
      { path: 'animals/mixkit-hard-big-horse-snort-80.wav' },
    ],
  },
  animal_horse_gallop: {
    sampleGain: 1.75,
    variants: [
      { path: 'animals/Horse gallop.mp3', startOffsetSec: 2.45, maxDurationSec: 0.14, fadeOutSec: 0.04, gainScale: 1.0 },
      { path: 'animals/horse-fast-gallop.wav', startOffsetSec: 0.78, maxDurationSec: 0.14, fadeOutSec: 0.04, gainScale: 0.82 },
      { path: 'animals/Horse gallop.mp3', startOffsetSec: 3.40, maxDurationSec: 0.14, fadeOutSec: 0.04, gainScale: 0.96 },
      { path: 'animals/horse-fast-gallop.wav', startOffsetSec: 2.32, maxDurationSec: 0.14, fadeOutSec: 0.04, gainScale: 0.90 },
      { path: 'animals/Horse gallop.mp3', startOffsetSec: 3.87, maxDurationSec: 0.14, fadeOutSec: 0.04, gainScale: 0.98 },
      { path: 'animals/horse-fast-gallop.wav', startOffsetSec: 1.80, maxDurationSec: 0.14, fadeOutSec: 0.04, gainScale: 1.05 },
    ],
  },

  // Camel
  wildlife_camel_grunt: {
    sampleGain: 1.9,
    variants: [
      { path: 'animals/camel.mp3', maxDurationSec: 3.5, fadeOutSec: 0.3 },
    ],
  },

  // Donkey vocalization & breathing
  wildlife_donkey_bray: {
    sampleGain: 1.8,
    variants: [
      { path: 'animals/donkey.mp3', maxDurationSec: 3.5, fadeOutSec: 0.3 },
    ],
  },
  animal_donkey_breath: {
    sampleGain: 1.6,
    variants: [
      { path: 'animals/freesound_community-ane-qui-respire-27899.mp3', maxDurationSec: 2.6, fadeOutSec: 0.35, randomSlice: true },
    ],
  },

  // Dog
  wildlife_dog_bark: {
    sampleGain: 1.85,
    variants: [
      { path: 'animals/dog.mp3' },
      { path: 'animals/dog.wav' },
    ],
  },

  // Other animals
  wildlife_cow_moo: {
    sampleGain: 1.85,
    variants: [{ path: 'animals/cow.mp3' }],
  },
  wildlife_sheep_baa: {
    sampleGain: 1.85,
    variants: [{ path: 'animals/sheep.mp3' }],
  },
  wildlife_goat_bleat: {
    sampleGain: 1.85,
    variants: [
      { path: 'animals/goat.mp3' },
      { path: 'animals/goat.wav' },
    ],
  },
  wildlife_bear_growl: {
    sampleGain: 1.95,
    variants: [{ path: 'animals/bear.mp3' }],
  },
  wildlife_wolf_howl: {
    sampleGain: 1.9,
    variants: [{ path: 'animals/wolf.mp3', maxDurationSec: 4.5, fadeOutSec: 0.4 }],
  },
  wildlife_deer_call: {
    sampleGain: 1.85,
    variants: [{ path: 'animals/deer.mp3' }],
  },
  wildlife_chicken_cluck: {
    sampleGain: 1.8,
    variants: [{ path: 'animals/chicken.wav', maxDurationSec: 3.2, fadeOutSec: 0.25 }],
  },
  wildlife_cat_meow: {
    sampleGain: 1.8,
    variants: [{ path: 'animals/cat.wav' }],
  },
  wildlife_bird_chirp: {
    sampleGain: 1.5,
    variants: [
      { path: 'animals/birds.mp3', maxDurationSec: 2.8, fadeOutSec: 0.35, randomSlice: true },
    ],
  },

  // Environment birds
  env_forest: {
    sampleGain: 1.15,
    loop: true,
    variants: [{ path: 'environment/birds.mp3' }],
  },

  // Animal actions & movement
  animal_eat: {
    sampleGain: 1.8,
    variants: [{ path: 'animals/Animal eating.mp3' }],
  },
  animal_walk: {
    sampleGain: 1.5,
    variants: [
      { path: 'animals/Animal walking.mp3', maxDurationSec: 0.65, fadeOutSec: 0.12, randomSlice: true },
    ],
  },
  animal_run: {
    sampleGain: 1.55,
    variants: [
      { path: 'animals/Animal running.mp3', maxDurationSec: 0.55, fadeOutSec: 0.1, randomSlice: true },
    ],
  },
  animal_jump: {
    sampleGain: 1.65,
    variants: [
      { path: 'animals/Animal jumping.mp3', maxDurationSec: 1.1, fadeOutSec: 0.18 },
    ],
  },
  animal_land: {
    sampleGain: 1.65,
    variants: [{ path: 'animals/Animal landing.mp3' }],
  },

  // Footsteps (note: footstep_snow has no file yet and stays procedural)
  footstep_grass: {
    sampleGain: 1.65,
    variants: [
      { path: 'footsteps/grass footsteps.mp3', maxDurationSec: 0.36, fadeOutSec: 0.08, randomSlice: true },
      { path: 'footsteps/footsteps grass.wav', maxDurationSec: 0.36, fadeOutSec: 0.08, randomSlice: true },
    ],
  },
  footstep_dirt: {
    sampleGain: 1.65,
    variants: [
      { path: 'footsteps/Dirt footsteps.mp3', maxDurationSec: 0.34, fadeOutSec: 0.08, randomSlice: true },
    ],
  },
  footstep_sand: {
    sampleGain: 1.6,
    variants: [
      { path: 'footsteps/Sand footsteps.mp3', maxDurationSec: 0.38, fadeOutSec: 0.08, randomSlice: true },
    ],
  },
  footstep_stone: {
    sampleGain: 1.6,
    variants: [
      { path: 'footsteps/Stone footsteps.mp3', maxDurationSec: 0.32, fadeOutSec: 0.08, randomSlice: true },
    ],
  },
  footstep_water: {
    sampleGain: 1.5,
    variants: [
      { path: 'footsteps/Water footsteps.mp3', maxDurationSec: 0.42, fadeOutSec: 0.1, randomSlice: true },
    ],
  },
  footstep_wood: {
    sampleGain: 1.65,
    variants: [
      { path: 'footsteps/Wood footsteps.mp3', maxDurationSec: 0.34, fadeOutSec: 0.08, randomSlice: true },
    ],
  },
};

/**
 * Safely encodes a relative public audio asset path (handling spaces and special
 * characters) and respects Vite's configured base URL (default './' for Web & Android).
 */
export function buildAudioAssetUrl(relativePath: string, baseUrl?: string): string {
  const cleaned = relativePath.replace(/^\/+/, '');
  const encoded = cleaned
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  let rawBase = baseUrl;
  if (rawBase === undefined) {
    try {
      const meta = import.meta as unknown as { env?: { BASE_URL?: string } };
      rawBase = meta?.env?.BASE_URL ?? './';
    } catch {
      rawBase = './';
    }
  }
  const normalizedBase = !rawBase
    ? './'
    : rawBase.endsWith('/')
      ? rawBase
      : `${rawBase}/`;
  return `${normalizedBase}${encoded}`;
}

export function getCueSampleConfig(cueId: AudioCueId): AudioCueSampleConfig | null {
  return AUDIO_SAMPLE_ASSETS[cueId] ?? null;
}

export function getAllReferencedAudioPaths(): string[] {
  const seen = new Set<string>();
  for (const cfg of Object.values(AUDIO_SAMPLE_ASSETS)) {
    if (!cfg) continue;
    for (const v of cfg.variants) {
      seen.add(v.path);
    }
  }
  return Array.from(seen);
}

const missingCueWarnings = new Set<string>();

/**
 * Resolves a cue definition with explicit missing-asset validation and logging.
 * Never silently ignores typos or missing asset entries.
 */
export function resolveSoundCue(
  cueId: string,
  onWarning?: (message: string) => void,
): AudioCueDefinition | null {
  const entry = (AUDIO_CUE_REGISTRY as Record<string, AudioCueDefinition | undefined>)[cueId];
  if (entry) return entry;

  if (!missingCueWarnings.has(cueId)) {
    missingCueWarnings.add(cueId);
    const message = `[AudioRegistry] Missing audio cue/asset configuration for "${cueId}". Register this cue in AudioRegistry.ts.`;
    if (onWarning) {
      onWarning(message);
    } else if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      console.warn(message);
    }
  }
  return null;
}

export function getLoggedMissingCues(): string[] {
  return Array.from(missingCueWarnings);
}

export function clearLoggedMissingCues(): void {
  missingCueWarnings.clear();
}

/**
 * Tracks the last played variant index per sound group and guarantees that
 * repeated triggers never select the exact same variant consecutively when variantCount >= 2.
 */
export class VariationTracker {
  private readonly lastVariantByGroup = new Map<string, number>();

  public pickVariant(
    groupKey: string,
    variantCount: number,
    rng: () => number = Math.random,
  ): number {
    if (variantCount <= 1) {
      this.lastVariantByGroup.set(groupKey, 0);
      return 0;
    }
    const prev = this.lastVariantByGroup.get(groupKey);
    let next: number;
    if (prev === undefined || prev < 0 || prev >= variantCount) {
      next = Math.floor(rng() * variantCount) % variantCount;
    } else {
      const offset = 1 + Math.floor(rng() * (variantCount - 1));
      next = (prev + offset) % variantCount;
    }
    this.lastVariantByGroup.set(groupKey, next);
    return next;
  }

  public getLastVariant(groupKey: string): number | undefined {
    return this.lastVariantByGroup.get(groupKey);
  }

  public clear(): void {
    this.lastVariantByGroup.clear();
  }
}

export interface SpatialAudioPosition {
  x: number;
  y?: number;
  z: number;
}

export interface ComputedSpatialAudio {
  distance: number;
  audible: boolean;
  attenuation: number; // 0..1 gain multiplier
  pan: number; // -1..1 stereo pan relative to listener facing yaw
}

/**
 * Computes smooth 3D distance attenuation and stereo azimuth panning using the
 * listener's yaw (where forward is (+sin(yaw), 0, +cos(yaw)) and right is (-cos(yaw), 0, +sin(yaw))
 * in Three.js' right-handed character space).
 */
export function computeSpatialAudioParams(
  sourcePos: SpatialAudioPosition,
  listenerPos: SpatialAudioPosition,
  listenerYaw: number,
  refDistance = 3.5,
  maxDistance = 42,
  rolloff = 0.14,
): ComputedSpatialAudio {
  const dx = sourcePos.x - listenerPos.x;
  const dy = (sourcePos.y ?? 0) - (listenerPos.y ?? 0);
  const dz = sourcePos.z - listenerPos.z;
  const distance = Math.hypot(dx, dy, dz);

  if (distance >= maxDistance) {
    return { distance, audible: false, attenuation: 0, pan: 0 };
  }

  if (distance <= 0.05) {
    return { distance, audible: true, attenuation: 1, pan: 0 };
  }

  const effectiveDist = Math.max(0, distance - refDistance);
  const inverseAtt = 1 / (1 + rolloff * effectiveDist);
  // Smooth cosine taper across the final 25% of maxDistance so sounds never hard-clip
  const fadeStart = maxDistance * 0.75;
  const edgeTaper =
    distance > fadeStart
      ? Math.max(0, 1 - (distance - fadeStart) / Math.max(0.001, maxDistance - fadeStart))
      : 1;
  const attenuation = Math.max(0, Math.min(1, inverseAtt * edgeTaper * edgeTaper));

  // Horizontal right vector relative to camera/player yaw:
  // Character forward = (sin(yaw), cos(yaw)), right-hand side on screen = (-cos(yaw), sin(yaw))
  const hDist = Math.hypot(dx, dz) || 1;
  const rightX = -Math.cos(listenerYaw);
  const rightZ = Math.sin(listenerYaw);
  const rawPan = ((dx / hDist) * rightX + (dz / hDist) * rightZ) * Math.min(1, distance / 3.5);
  const pan = Math.max(-0.92, Math.min(0.92, rawPan));

  return {
    distance,
    audible: attenuation > 0.006,
    attenuation,
    pan,
  };
}
