export type ControllerFamily = 'ps3' | 'ps4' | 'xbox' | 'generic';

export type ControllerProfileSelection = 'auto' | ControllerFamily;

export type ControllerConnectionType = 'bluetooth' | 'usb' | 'unknown';

export type ActiveInputDevice = 'keyboard_mouse' | 'touch' | 'controller';

export type PreferredInputMode = 'auto' | ActiveInputDevice;

export type ControllerSlotIndex = 0 | 1 | 2 | 3;

export type ControllerButtonId =
  | 'face_bottom'
  | 'face_right'
  | 'face_left'
  | 'face_top'
  | 'l1'
  | 'r1'
  | 'l2'
  | 'r2'
  | 'select_share'
  | 'start_options'
  | 'l3'
  | 'r3'
  | 'dpad_up'
  | 'dpad_down'
  | 'dpad_left'
  | 'dpad_right'
  | 'home'
  | 'touchpad';

export type ControllerLogicalAction =
  | 'jump'
  | 'attack'
  | 'aim'
  | 'interact'
  | 'crouch'
  | 'sprint'
  | 'useItem'
  | 'prevItem'
  | 'nextItem'
  | 'inventory'
  | 'map'
  | 'questJournal'
  | 'cameraMode'
  | 'buildMode'
  | 'pause';

export const CONTROLLER_BUTTON_IDS: readonly ControllerButtonId[] = [
  'face_bottom',
  'face_right',
  'face_left',
  'face_top',
  'l1',
  'r1',
  'l2',
  'r2',
  'select_share',
  'start_options',
  'l3',
  'r3',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
  'home',
  'touchpad',
] as const;

export const CONTROLLER_LOGICAL_ACTIONS: readonly ControllerLogicalAction[] = [
  'jump',
  'attack',
  'aim',
  'interact',
  'crouch',
  'sprint',
  'useItem',
  'prevItem',
  'nextItem',
  'inventory',
  'map',
  'questJournal',
  'cameraMode',
  'buildMode',
  'pause',
] as const;

export const ESSENTIAL_CONTROLLER_ACTIONS: ReadonlySet<ControllerLogicalAction> =
  new Set<ControllerLogicalAction>(['jump', 'attack', 'interact', 'pause']);

export interface ConnectedControllerInfo {
  uid: string;
  slotIndex: ControllerSlotIndex;
  source: 'web_gamepad' | 'android_native';
  webIndex: number | null;
  androidDeviceId: number | null;
  rawId: string;
  displayName: string;
  family: ControllerFamily;
  activeProfile: ControllerFamily;
  connectionType: ControllerConnectionType;
  vendorId: string | null;
  productId: string | null;
  buttonCount: number;
  axisCount: number;
  supportsVibration: boolean;
  isXInput: boolean;
  connectedAt: number;
}

export interface ControllerAnalogSettings {
  deadZone: number;
  moveSensitivity: number;
  cameraSensitivity: number;
  invertY: boolean;
  invertX: boolean;
}

export interface ControllerVibrationSettings {
  enabled: boolean;
  intensity: number;
}

export type ControllerProfileMappings = Record<
  ControllerLogicalAction,
  ControllerButtonId
>;

export type CustomControllerMappings = Partial<
  Record<ControllerFamily, Partial<Record<ControllerLogicalAction, ControllerButtonId>>>
>;

export interface ControllerSettings {
  version: 1;
  preferredInputDevice: PreferredInputMode;
  hideTouchControlsWhenControllerConnected: boolean;
  activePlayerSlot: ControllerSlotIndex;
  profileOverride: ControllerProfileSelection;
  analog: ControllerAnalogSettings;
  vibration: ControllerVibrationSettings;
  customMappings: CustomControllerMappings;
}

export interface ControllerManagerSnapshot {
  connectedControllers: ConnectedControllerInfo[];
  primaryController: ConnectedControllerInfo | null;
  activeInputDevice: ActiveInputDevice;
  anyControllerConnected: boolean;
  supportsVibration: boolean;
  activeProfile: ControllerFamily;
  rawSnapshotTimestamp: number;
}

export interface ControllerGameplayFrame {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  jump: boolean;
  sprint: boolean;
  crouchToggled: boolean;
  crouching: boolean;
  attack: boolean;
  attackHeld: boolean;
  attackReleased: boolean;
  attackCancel: boolean;
  aimHeld: boolean;
  interact: boolean;
}

export type ControllerHapticEvent =
  | 'light_hit'
  | 'heavy_hit'
  | 'player_damaged'
  | 'explosion'
  | 'bow_release'
  | 'interact_confirm';

export interface AndroidNativeControllerSnapshot {
  deviceId: number;
  controllerNumber: number;
  name: string;
  descriptor: string;
  vendorId: number;
  productId: number;
  isExternal: boolean;
  transport: ControllerConnectionType;
  supportsVibration: boolean;
  buttons: number[];
  axes: number[];
}
