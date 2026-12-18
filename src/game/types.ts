import type { QuestView } from './quest/questTypes';
import type { CombatEnemyHudTarget } from './combat/combatTypes';
import type { TimeSnapshot } from './world/TimeManager';
import type { WeatherSnapshot, WeatherState } from './world/WeatherManager';
export type { WeatherState };
import type { WorldType } from './save/saveTypes';
import type { BuildModeHudSnapshot } from './building/buildingTypes';
import type { AnimalSpecies, CartSizeClass } from './wildlife/wildlifeTypes';

export type GamePhase = 'loading' | 'title' | 'playing' | 'paused';

export type WorldLifecycleState =
  | 'MENU'
  | 'WORLD_LOADING'
  | 'WORLD_READY'
  | 'GAMEPLAY'
  | 'WORLD_UNLOADING';

export type ActiveModal =
  | 'none'
  | 'inventory'
  | 'map'
  | 'mobileSettings'
  | 'graphicsSettings'
  | 'customizeControls'
  | 'settings'
  | 'dialogue'
  | 'questJournal'
  | 'saveSlots'
  | 'chat'
  | 'party'
  | 'buildingStorage'
  | 'structureManage'
  | 'farmPlot'
  | 'villageDev'
  | 'merchantTrade'
  | 'animalCargo'
  | 'animalNaming';

export interface InteractableInfo {
  id: string;
  label: string;
  actionVerb: string;
  kind:
    | 'herb'
    | 'pickup'
    | 'signpost'
    | 'cairn'
    | 'well'
    | 'village'
    | 'npc'
    | 'bed'
    | 'resource'
    | 'chest'
    | 'door'
    | 'camp'
    | 'crafting_station'
    | 'story_rescue'
    | 'side_quest_rescue'
    | 'player_storage'
    | 'farm_plot'
    | 'structure_manage'
    | 'farm_animal'
    | 'village_board'
    | 'transport_animal'
    | 'transport_cart'
    | 'tether_post';
}

export type TransportActionKind =
  | 'mount'
  | 'dismount'
  | 'feed'
  | 'lead'
  | 'release_lead'
  | 'tie_leash'
  | 'unleash_one'
  | 'release_all'
  | 'deploy_tether_post'
  | 'equip_saddle'
  | 'equip_saddlebags'
  | 'open_cargo'
  | 'hitch_cart'
  | 'unhitch_cart'
  | 'drive_cart'
  | 'exit_cart'
  | 'pack_cart'
  | 'attach_caravan'
  | 'detach_caravan'
  | 'disband_caravan'
  | 'dog_follow'
  | 'dog_sit'
  | 'dog_stay'
  | 'dog_guard_area'
  | 'dog_guard_animals'
  | 'dog_attack_target'
  | 'dog_stop_attack'
  | 'dog_return'
  | 'dog_cycle_next'
  | 'dogs_all_follow'
  | 'dogs_all_sit'
  | 'dogs_all_stay';

export interface TransportHudActionButton {
  action: TransportActionKind;
  label: string;
  labelAr: string;
  primary?: boolean;
}

export interface TransportHudSnapshot {
  mountedAnimal: {
    id: string;
    species: AnimalSpecies;
    label: string;
    labelAr: string;
    coatVariant?: string;
    stamina: number;
    maxStamina: number;
    exhausted: boolean;
    hasSaddle: boolean;
    hasSaddlebags: boolean;
    cargoUsed: number;
    cargoSlots: number;
    pullingCartSize?: CartSizeClass | null;
    seatIndex?: number;
    seatRole?: 'driver' | 'passenger';
    seatOccupiedCount?: number;
    seatCapacity?: number;
    isCaravanLead?: boolean;
    isCaravanFollower?: boolean;
  } | null;
  leashedAnimal: {
    id: string;
    species: AnimalSpecies;
    label: string;
    labelAr: string;
    stamina: number;
    maxStamina: number;
    exhausted: boolean;
  } | null;
  leashedAnimals?: Array<{
    leashId: string;
    animalId: string;
    species: AnimalSpecies;
    label: string;
    labelAr: string;
    stamina: number;
    maxStamina: number;
    exhausted: boolean;
    statusKind: 'player' | 'tree' | 'post' | 'anchor';
    statusLabel: string;
    statusLabelAr: string;
    sourceEntityId: string;
    tension: number;
    heldByLocalPlayer: boolean;
  }>;
  maxPlayerLeashes?: number;
  heldLeashCount?: number;
  nearbyLeashAnchor?: {
    anchorId: string;
    sourceType: 'TREE' | 'POST' | 'FENCE' | 'OTHER_VALID_WORLD_ANCHOR';
    label: string;
    labelAr: string;
    attachedCount: number;
    maxCapacity: number;
  } | null;
  drivenCart: {
    id: string;
    sizeClass: CartSizeClass;
    label: string;
    labelAr: string;
    teamCount: number;
    teamStaminaPct: number;
    cargoWeightKg: number;
    maxCarryWeightKg: number;
    overloaded: boolean;
    usedSlots: number;
    totalSlots: number;
    seatIndex?: number;
    seatRole?: 'driver' | 'passenger';
    seatOccupiedCount?: number;
    seatCapacity?: number;
  } | null;
  nearbyTargetLabel: string | null;
  nearbyTargetLabelAr: string | null;
  nearbyTargetMeta: string | null;
  nearbyTargetAnimalId?: string | null;
  nearbyTargetLeashStatus?: 'untethered' | 'held_by_you' | 'held_by_other' | 'tethered_world' | null;
  nearbySeatOccupied?: number;
  nearbySeatCapacity?: number;
  nearbyTargetFull?: boolean;
  caravanMembers?: Array<{
    animalId: string;
    species: string;
    label: string;
    labelAr: string;
    isLead: boolean;
    isMounted: boolean;
    index: number;
  }>;
  caravanCount?: number;
  maxCaravanLength?: number;
  companionDog?: {
    id: string;
    label: string;
    labelAr: string;
    hp: number;
    maxHp: number;
    command: 'none' | 'follow' | 'stay' | 'sit' | 'guard_location' | 'guard_animals' | 'attack_target';
    priorCommand: 'follow' | 'stay' | 'sit' | 'guard_location' | 'guard_animals';
    behaviorState: string;
    isInCombat: boolean;
    targetLabel?: string | null;
    targetLabelAr?: string | null;
  } | null;
  ownedDogsCount?: number;
  ownedDogsActiveIndex?: number;
  companionAimedTarget?: {
    kind: 'enemy' | 'animal';
    id: string;
    label: string;
    labelAr: string;
  } | null;
  actions: TransportHudActionButton[];
}

export interface AnimalCargoModalSnapshot {
  kind: 'pack_animal' | 'cart';
  targetId: string;
  title: string;
  titleAr: string;
  subtitle: string;
  subtitleAr: string;
  slots: Array<{ itemId: string; count: number }>;
  maxSlots: number;
  currentWeightKg: number;
  maxWeightKg: number;
  canModify: boolean;
  teamMembers?: Array<{
    id: string;
    name: string;
    nameAr: string;
    staminaPct: number;
  }>;
}

export interface AnimalNameModalSnapshot {
  animalId: string;
  species: AnimalSpecies;
  speciesLabel: string;
  speciesLabelAr: string;
  currentName: string;
  maxLength: number;
  isRename: boolean;
}

export interface AnimalNamingModeHudSnapshot {
  active: boolean;
  itemCount: number;
  targetAnimalId: string | null;
  targetStatus: 'none' | 'valid' | 'wild' | 'not_owner';
  targetName: string | null;
  targetNameAr: string | null;
  targetCurrentName: string | null;
}

export type NpcRole =
  | 'villager'
  | 'merchant'
  | 'farmer'
  | 'guard'
  | 'blacksmith'
  | 'hunter'
  | 'woodcutter'
  | 'fisherman'
  | 'healer'
  | 'innkeeper'
  | 'carpenter'
  | 'miner'
  | 'elder'
  | 'traveling_merchant';

export type NpcBehaviorState =
  | 'idle'
  | 'walking'
  | 'wandering'
  | 'working'
  | 'talking'
  | 'sleeping';

export type NpcRoutinePeriod = 'morning' | 'midday' | 'evening' | 'night';

export interface NpcDialogueChoice {
  id: string;
  label: string;
  reply: string;
  nextState?: 'continue' | 'close';
}

export interface NpcDialogueSession {
  npcId: string;
  name: string;
  role: NpcRole;
  title: string;
  routineLabel: string;
  routinePeriod: NpcRoutinePeriod;
  currentLine: string;
  choices: NpcDialogueChoice[];
}

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  count: number;
  usable?: boolean;
}

export interface WorldLandmark {
  id: string;
  name: string;
  kind:
    | 'spawn'
    | 'cairn'
    | 'signpost'
    | 'herb'
    | 'village'
    | 'location'
    | 'camp'
    | 'ruins'
    | 'mine'
    | 'cave';
  x: number;
  z: number;
  discovered: boolean;
}

export type BiomeType = 'Plains' | 'Forest' | 'Mountains' | 'Desert' | 'Beach';

export type PlayerMovementState =
  | 'idle'
  | 'walking'
  | 'running'
  | 'jumping'
  | 'falling'
  | 'swimming';

export interface WeaponSlotHudView {
  slotIndex: number;
  itemId: string;
  weaponId: string;
  name: string;
  nameAr: string;
  kind: 'sword' | 'axe' | 'bow' | 'spear' | 'crossbow' | 'knife';
  damage: number;
  cooldown: number;
  range: number;
  isRanged: boolean;
  equipped: boolean;
  durability?: number;
  maxDurability?: number;
}

export type CameraPerspective =
  | 'first-person'
  | 'second-person'
  | 'third-person';

export interface PlayerHudSnapshot {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  x: number;
  y: number;
  z: number;
  headingDeg: number;
  grounded: boolean;
  sprinting: boolean;
  speed: number;
  biome: BiomeType;
  inWater: boolean;
  movementState: PlayerMovementState;
  timeOfDayLabel: string;
  nearbyInteractable: InteractableInfo | null;
  level: number;
  xp: number;
  xpToNextLevel: number;
  coins: number;
  trackedQuest: QuestView | null;
  combatTarget?: CombatEnemyHudTarget | null;
  activeBoss?: CombatEnemyHudTarget | null;
  equippedWeapon?: WeaponSlotHudView | null;
  weaponCooldownRatio?: number;
  ownedWeapons?: WeaponSlotHudView[];
  weaponHotbarSlots?: Array<WeaponSlotHudView | null>;
  timeSnapshot?: TimeSnapshot;
  weatherSnapshot?: WeatherSnapshot;
  isSleeping?: boolean;
  sleepProgress?: number;
  worldType?: WorldType;
  isChargingBow?: boolean;
  bowChargeProgress?: number;
  bowMaxCharge?: boolean;
  arrowCount?: number;
  bowTargetType?: 'none' | 'enemy' | 'animal' | 'npc';
  showBowTrajectory?: boolean;
  cameraPerspective?: CameraPerspective;
  indicatorX?: number;
  indicatorY?: number;
  biomeMaterialId?: string;
  biomeValidationOk?: boolean;
  buildMode?: BuildModeHudSnapshot;
  nearbyPlayerStructureId?: string | null;
  transport?: TransportHudSnapshot | null;
  animalNaming?: AnimalNamingModeHudSnapshot;
}

export interface GameSettings {
  mouseSensitivity: number;
  muted: boolean;
  invertY: boolean;
}

export type ScreenOrientationMode = 'portrait' | 'landscape';

export type MobileControlSizePreset = 'small' | 'medium' | 'large';

export type MovementControlMode = 'joystick' | 'dpad';

export type MobileControlId =
  | 'joystick'
  | 'dpad'
  | 'sprint'
  | 'jump'
  | 'attack'
  | 'interact'
  | 'inventory'
  | 'map'
  | 'pause'
  | 'quests'
  | 'camera';

export interface MobileButtonVisibility {
  jump: boolean;
  attack: boolean;
  interact: boolean;
  inventory: boolean;
  map: boolean;
  pause: boolean;
  quests: boolean;
  camera: boolean;
}

export interface MobileControlLayoutItem {
  /** Normalized center X (0..1) inside the safe screen area */
  x: number;
  /** Normalized center Y (0..1) inside the safe screen area */
  y: number;
  /** Logical base width in px before global Control Size preset multiplier */
  width: number;
  /** Logical base height in px before global Control Size preset multiplier */
  height: number;
  /** Relative scale factor (width / defaultSize) */
  scale: number;
  /** Per-control opacity (0.2..1.0) */
  opacity: number;
  /** Whether this control is shown during gameplay */
  visible: boolean;
}

export type MobileOrientationLayout = Record<
  MobileControlId,
  MobileControlLayoutItem
>;

export interface PortraitCameraSettings {
  autoAdapt: boolean;
  fovBoost: number;
  distanceMultiplier: number;
  shoulderOffsetY: number;
}

export const CONTROL_SIZE_LIMITS = {
  joystick: { min: 100, default: 150, max: 250 },
  dpad: { min: 110, default: 160, max: 260 },
  button: { min: 40, default: 70, max: 140 },
} as const;

export const CONTROL_SIZE_MULTIPLIER: Record<MobileControlSizePreset, number> = {
  small: 0.85,
  medium: 1.0,
  large: 1.2,
};

export const DEFAULT_PORTRAIT_CAMERA_SETTINGS: PortraitCameraSettings = {
  autoAdapt: true,
  fovBoost: 12,
  distanceMultiplier: 1.22,
  shoulderOffsetY: 0.16,
};

export function createDefaultPortraitLayout(
  opacity = 0.86,
): MobileOrientationLayout {
  return {
    joystick: {
      x: 0.21,
      y: 0.72,
      width: 138,
      height: 138,
      scale: 0.92,
      opacity,
      visible: true,
    },
    dpad: {
      x: 0.21,
      y: 0.72,
      width: 156,
      height: 156,
      scale: 0.975,
      opacity,
      visible: true,
    },
    sprint: {
      x: 0.72,
      y: 0.65,
      width: 58,
      height: 58,
      scale: 0.83,
      opacity,
      visible: true,
    },
    jump: {
      x: 0.86,
      y: 0.79,
      width: 68,
      height: 68,
      scale: 0.97,
      opacity,
      visible: true,
    },
    attack: {
      x: 0.86,
      y: 0.65,
      width: 64,
      height: 64,
      scale: 0.91,
      opacity,
      visible: true,
    },
    interact: {
      x: 0.62,
      y: 0.77,
      width: 64,
      height: 64,
      scale: 0.91,
      opacity: Math.max(opacity, 0.9),
      visible: true,
    },
    quests: {
      x: 0.56,
      y: 0.955,
      width: 40,
      height: 40,
      scale: 0.57,
      opacity,
      visible: true,
    },
    inventory: {
      x: 0.685,
      y: 0.955,
      width: 40,
      height: 40,
      scale: 0.57,
      opacity,
      visible: true,
    },
    map: {
      x: 0.81,
      y: 0.955,
      width: 40,
      height: 40,
      scale: 0.57,
      opacity,
      visible: true,
    },
    pause: {
      x: 0.935,
      y: 0.955,
      width: 40,
      height: 40,
      scale: 0.57,
      opacity,
      visible: true,
    },
    camera: {
      x: 0.435,
      y: 0.955,
      width: 40,
      height: 40,
      scale: 0.57,
      opacity,
      visible: true,
    },
  };
}

export function createDefaultLandscapeLayout(
  opacity = 0.86,
): MobileOrientationLayout {
  return {
    joystick: {
      x: 0.13,
      y: 0.78,
      width: 145,
      height: 145,
      scale: 0.97,
      opacity,
      visible: true,
    },
    dpad: {
      x: 0.13,
      y: 0.78,
      width: 160,
      height: 160,
      scale: 1.0,
      opacity,
      visible: true,
    },
    sprint: {
      x: 0.68,
      y: 0.83,
      width: 60,
      height: 60,
      scale: 0.86,
      opacity,
      visible: true,
    },
    jump: {
      x: 0.9,
      y: 0.81,
      width: 70,
      height: 70,
      scale: 1.0,
      opacity,
      visible: true,
    },
    attack: {
      x: 0.78,
      y: 0.83,
      width: 66,
      height: 66,
      scale: 0.94,
      opacity,
      visible: true,
    },
    interact: {
      x: 0.85,
      y: 0.56,
      width: 70,
      height: 70,
      scale: 1.0,
      opacity: Math.max(opacity, 0.9),
      visible: true,
    },
    quests: {
      x: 0.67,
      y: 0.08,
      width: 44,
      height: 44,
      scale: 0.63,
      opacity,
      visible: true,
    },
    inventory: {
      x: 0.76,
      y: 0.08,
      width: 44,
      height: 44,
      scale: 0.63,
      opacity,
      visible: true,
    },
    map: {
      x: 0.85,
      y: 0.08,
      width: 44,
      height: 44,
      scale: 0.63,
      opacity,
      visible: true,
    },
    pause: {
      x: 0.94,
      y: 0.08,
      width: 44,
      height: 44,
      scale: 0.63,
      opacity,
      visible: true,
    },
    camera: {
      x: 0.58,
      y: 0.08,
      width: 44,
      height: 44,
      scale: 0.63,
      opacity,
      visible: true,
    },
  };
}

export interface MobileControlSettings {
  version: number;
  /** null = auto-detect device; boolean = explicit user override */
  touchControlsEnabled: boolean | null;
  forceMobileControls: boolean;
  movementControlMode: MovementControlMode;
  controlSize: MobileControlSizePreset;
  joystickSize: number;
  buttonSize: number;
  controlOpacity: number;
  cameraSensitivity: number;
  invertY: boolean;
  portraitCamera: PortraitCameraSettings;
  visibleButtons: MobileButtonVisibility;
  layouts: {
    portrait: MobileOrientationLayout;
    landscape: MobileOrientationLayout;
  };
}

export const DEFAULT_MOBILE_SETTINGS: MobileControlSettings = {
  version: 2,
  touchControlsEnabled: null,
  forceMobileControls: false,
  movementControlMode: 'joystick',
  controlSize: 'medium',
  joystickSize: 1.0,
  buttonSize: 1.0,
  controlOpacity: 0.86,
  cameraSensitivity: 1.0,
  invertY: false,
  portraitCamera: { ...DEFAULT_PORTRAIT_CAMERA_SETTINGS },
  visibleButtons: {
    jump: true,
    attack: true,
    interact: true,
    inventory: true,
    map: true,
    pause: true,
    quests: true,
    camera: true,
  },
  layouts: {
    portrait: createDefaultPortraitLayout(0.86),
    landscape: createDefaultLandscapeLayout(0.86),
  },
};

export interface CylinderCollider {
  kind: 'cylinder';
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  tag?: 'tree' | 'rock' | 'signpost' | 'post';
  anchorId?: string;
}

export interface SphereCollider {
  kind: 'sphere';
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface BoxCollider {
  kind: 'box';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  minY: number;
  maxY: number;
  yaw: number;
  walkableTop?: boolean;
  /** Optional continuous linear deck height along local Z (-halfD -> +halfD) for smooth arched bridges */
  slopeStartY?: number;
  slopeEndY?: number;
  tag?: 'wall' | 'roof' | 'floor' | 'door' | 'pillar' | 'prop';
  /** Optional owning PlayerBuiltStructure ID for structural compatibility checks */
  structureId?: string;
}

export type WorldCollider = CylinderCollider | SphereCollider | BoxCollider;

export type DoorState = 'CLOSED' | 'OPENING' | 'OPEN' | 'CLOSING';

/**
 * Common unified player input consumed by GameEngine / PlayerController
 * regardless of whether the source is keyboard, mouse, or mobile touch.
 */
export interface UnifiedPlayerInput {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  jump: boolean;
  sprint: boolean;
  crouch?: boolean;
  attack: boolean;
  attackHeld: boolean;
  attackReleased: boolean;
  attackCancel: boolean;
  interact: boolean;
}
