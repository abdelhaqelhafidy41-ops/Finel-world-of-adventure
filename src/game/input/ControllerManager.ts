import {
  identifyController,
  normalizeStandardGamepadInputs,
} from './ControllerIdentification';
import {
  INDEX_TO_CONTROLLER_BUTTON,
  STANDARD_GAMEPAD_BUTTON_INDEX,
  resolveProfileMappings,
} from './ControllerProfiles';
import {
  loadControllerSettings,
  saveControllerSettings,
} from './ControllerSettingsStore';
import {
  CONTROLLER_BUTTON_IDS,
  type ActiveInputDevice,
  type AndroidNativeControllerSnapshot,
  type ConnectedControllerInfo,
  type ControllerButtonId,
  type ControllerFamily,
  type ControllerGameplayFrame,
  type ControllerHapticEvent,
  type ControllerLogicalAction,
  type ControllerManagerSnapshot,
  type ControllerProfileMappings,
  type ControllerSettings,
  type ControllerSlotIndex,
} from './ControllerTypes';

export interface ControllerUiCallbacks {
  onPauseToggle?: () => void;
  onInventoryToggle?: () => void;
  onMapToggle?: () => void;
  onQuestJournalToggle?: () => void;
  onCameraCycle?: () => void;
  onBuildToggle?: () => void;
  onPrevItem?: () => void;
  onNextItem?: () => void;
  onUseItem?: () => void;
}

export interface ControllerNoticeEvent {
  kind: 'connected' | 'disconnected';
  controller: ConnectedControllerInfo;
}

export interface RawControllerState {
  uid: string;
  source: 'web_gamepad' | 'android_native';
  webIndex: number | null;
  androidDeviceId: number | null;
  slotIndex: ControllerSlotIndex;
  rawId: string;
  vendorIdNumber: number | null;
  productIdNumber: number | null;
  descriptor: string;
  explicitTransport?: 'bluetooth' | 'usb' | 'unknown';
  supportsVibration: boolean;
  buttons: number[];
  axes: number[];
  hapticPlay?: (durationMs: number, strong: number, weak: number) => void;
}

const HAPTIC_PRESETS: Record<
  ControllerHapticEvent,
  { durationMs: number; weak: number; strong: number }
> = {
  light_hit: { durationMs: 75, weak: 0.35, strong: 0.16 },
  heavy_hit: { durationMs: 145, weak: 0.55, strong: 0.8 },
  player_damaged: { durationMs: 185, weak: 0.65, strong: 0.9 },
  explosion: { durationMs: 280, weak: 0.9, strong: 1.0 },
  bow_release: { durationMs: 60, weak: 0.3, strong: 0.2 },
  interact_confirm: { durationMs: 45, weak: 0.22, strong: 0.08 },
};

const BUTTON_PRESS_THRESHOLD = 0.28;

export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadZone: number,
): { x: number; y: number; magnitude: number } {
  const clampedDz = Math.max(0.02, Math.min(0.45, deadZone));
  const mag = Math.hypot(rawX, rawY);
  if (mag <= clampedDz || !Number.isFinite(mag)) {
    return { x: 0, y: 0, magnitude: 0 };
  }
  const scaledMag = Math.min(1, (mag - clampedDz) / (1 - clampedDz));
  const nx = rawX / mag;
  const ny = rawY / mag;
  return {
    x: nx * scaledMag,
    y: ny * scaledMag,
    magnitude: scaledMag,
  };
}

export class ControllerManager {
  private settings: ControllerSettings;
  private connected: ConnectedControllerInfo[] = [];
  private rawStates = new Map<string, RawControllerState>();
  private androidSnapshots: AndroidNativeControllerSnapshot[] = [];
  private slotAssignments = new Map<string, ControllerSlotIndex>();
  private connectedTimestamps = new Map<string, number>();

  private activeInputDevice: ActiveInputDevice = 'keyboard_mouse';
  private gameplayActive = false;
  private captureCallback: ((btn: ControllerButtonId) => void) | null = null;
  private captureArmedAtMs = 0;

  private prevButtonStates = new Map<string, boolean[]>();
  private sprintToggled = false;
  private crouching = false;
  private attackHeld = false;
  private prevSprintButtonHeld = false;
  private prevCrouchButtonHeld = false;
  private prevAttackButtonHeld = false;
  private prevAimButtonHeld = false;
  private lastRumbleAtMs = 0;

  private listeners = new Set<(snap: ControllerManagerSnapshot) => void>();
  private noticeListeners = new Set<(evt: ControllerNoticeEvent) => void>();
  private settingsListeners = new Set<(settings: ControllerSettings) => void>();
  private pollTimer: number | null = null;
  private initialized = false;

  // Test hook for simulating Web Gamepad snapshots in automated verification
  private customGamepadProvider: (() => Array<Gamepad | null>) | null = null;

  constructor() {
    this.settings = loadControllerSettings();
    if (
      typeof navigator !== 'undefined' &&
      ((navigator.maxTouchPoints ?? 0) > 0 ||
        /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent ?? ''))
    ) {
      this.activeInputDevice = 'touch';
    }
  }

  public init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    window.addEventListener('keydown', this.handleKeyboardActivity, { capture: true });
    window.addEventListener('mousedown', this.handleMouseActivity, { capture: true });
    window.addEventListener('wheel', this.handleMouseActivity, { capture: true, passive: true });
    window.addEventListener('touchstart', this.handleTouchActivity, { capture: true, passive: true });
    window.addEventListener('pointerdown', this.handlePointerActivity, { capture: true, passive: true });

    window.__onAndroidControllerUpdate = (payloadJson: string) => {
      this.ingestAndroidControllerJson(payloadJson);
    };

    if (window.AndroidNativeBridge?.getControllersSnapshotJson) {
      try {
        const raw = window.AndroidNativeBridge.getControllersSnapshotJson();
        if (raw) this.ingestAndroidControllerJson(raw);
      } catch {
        // Non-fatal
      }
    }

    this.pollDevices(false);

    // Lightweight background scan for browsers/WebViews where gamepadconnected is lazy
    this.pollTimer = window.setInterval(() => {
      this.pollDevices(true);
    }, 220);
  }

  public dispose(): void {
    if (!this.initialized || typeof window === 'undefined') return;
    this.initialized = false;
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    window.removeEventListener('keydown', this.handleKeyboardActivity, { capture: true });
    window.removeEventListener('mousedown', this.handleMouseActivity, { capture: true });
    window.removeEventListener('wheel', this.handleMouseActivity, { capture: true });
    window.removeEventListener('touchstart', this.handleTouchActivity, { capture: true });
    window.removeEventListener('pointerdown', this.handlePointerActivity, { capture: true });
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    delete window.__onAndroidControllerUpdate;
  }

  public setCustomGamepadProvider(
    provider: (() => Array<Gamepad | null>) | null,
  ): void {
    this.customGamepadProvider = provider;
    this.pollDevices(true);
  }

  public ingestAndroidControllerJson(payloadJson: string): void {
    try {
      const parsed = JSON.parse(payloadJson) as
        | AndroidNativeControllerSnapshot[]
        | { controllers?: AndroidNativeControllerSnapshot[] };
      const list = Array.isArray(parsed) ? parsed : parsed?.controllers;
      if (Array.isArray(list)) {
        this.androidSnapshots = list;
        this.pollDevices(true);
      }
    } catch {
      // Ignore malformed native snapshot JSON
    }
  }

  public setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (!active) {
      this.resetTransientGameplayState();
    }
  }

  public resetTransientGameplayState(): void {
    this.sprintToggled = false;
    this.crouching = false;
    this.attackHeld = false;
    this.prevSprintButtonHeld = false;
    this.prevCrouchButtonHeld = false;
    this.prevAttackButtonHeld = false;
    this.prevAimButtonHeld = false;
  }

  public getSettings(): ControllerSettings {
    return this.settings;
  }

  public reloadSettings(): ControllerSettings {
    this.settings = loadControllerSettings();
    this.recomputeProfiles();
    this.emitSnapshot();
    this.emitSettings();
    return this.settings;
  }

  public updateSettings(next: ControllerSettings): ControllerSettings {
    this.settings = saveControllerSettings(next);
    this.recomputeProfiles();
    if (this.settings.preferredInputDevice !== 'auto') {
      if (
        this.settings.preferredInputDevice !== 'controller' ||
        this.connected.length > 0
      ) {
        this.activeInputDevice = this.settings.preferredInputDevice;
      }
    }
    this.emitSnapshot();
    this.emitSettings();
    return this.settings;
  }

  public getSnapshot(): ControllerManagerSnapshot {
    const primary = this.getActivePlayerController();
    const activeProfile = this.resolveEffectiveProfile(primary);
    return {
      connectedControllers: [...this.connected],
      primaryController: primary,
      activeInputDevice: this.activeInputDevice,
      anyControllerConnected: this.connected.length > 0,
      supportsVibration: Boolean(primary?.supportsVibration),
      activeProfile,
      rawSnapshotTimestamp: Date.now(),
    };
  }

  public getActiveMappings(
    profileOverride?: ControllerFamily,
  ): ControllerProfileMappings {
    const profile =
      profileOverride ?? this.resolveEffectiveProfile(this.getActivePlayerController());
    return resolveProfileMappings(profile, this.settings.customMappings);
  }

  public resolveEffectiveProfile(
    controller?: ConnectedControllerInfo | null,
  ): ControllerFamily {
    if (this.settings.profileOverride !== 'auto') {
      return this.settings.profileOverride;
    }
    return controller?.family ?? 'xbox';
  }

  public getActivePlayerController(): ConnectedControllerInfo | null {
    if (this.connected.length === 0) return null;
    const exact = this.connected.find(
      (c) => c.slotIndex === this.settings.activePlayerSlot,
    );
    if (exact) return exact;
    if (this.settings.activePlayerSlot === 0) {
      return this.connected[0] ?? null;
    }
    return null;
  }

  public startButtonCapture(onCaptured: (buttonId: ControllerButtonId) => void): void {
    this.captureCallback = onCaptured;
    this.captureArmedAtMs = Date.now() + 140;
  }

  public cancelButtonCapture(): void {
    this.captureCallback = null;
  }

  public isCapturingButton(): boolean {
    return this.captureCallback !== null;
  }

  public subscribe(
    listener: (snapshot: ControllerManagerSnapshot) => void,
  ): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeNotices(
    listener: (evt: ControllerNoticeEvent) => void,
  ): () => void {
    this.noticeListeners.add(listener);
    return () => {
      this.noticeListeners.delete(listener);
    };
  }

  public subscribeSettings(
    listener: (settings: ControllerSettings) => void,
  ): () => void {
    this.settingsListeners.add(listener);
    listener(this.settings);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  public notifyKeyboardOrMouseUsed(): void {
    if (this.settings.preferredInputDevice === 'controller' && this.connected.length > 0) {
      return;
    }
    if (this.activeInputDevice !== 'keyboard_mouse') {
      this.activeInputDevice = 'keyboard_mouse';
      this.emitSnapshot();
    }
  }

  public notifyTouchUsed(): void {
    if (this.settings.preferredInputDevice === 'controller' && this.connected.length > 0) {
      return;
    }
    if (this.activeInputDevice !== 'touch') {
      this.activeInputDevice = 'touch';
      this.emitSnapshot();
    }
  }

  public getControllerRawPreview(
    controllerUid?: string,
  ): { buttons: ControllerButtonId[]; axes: number[] } | null {
    const target = controllerUid
      ? this.rawStates.get(controllerUid)
      : (() => {
          const primary = this.getActivePlayerController();
          return primary ? this.rawStates.get(primary.uid) : undefined;
        })();
    if (!target) return null;
    const pressed: ControllerButtonId[] = [];
    for (let i = 0; i < Math.min(18, target.buttons.length); i++) {
      if (target.buttons[i] >= BUTTON_PRESS_THRESHOLD) {
        const btn = INDEX_TO_CONTROLLER_BUTTON[i];
        if (btn) pressed.push(btn);
      }
    }
    return { buttons: pressed, axes: [...target.axes] };
  }

  public triggerHaptic(
    event: ControllerHapticEvent,
    scaleMultiplier = 1,
  ): void {
    if (!this.settings.vibration.enabled) return;
    const targetInfo = this.getActivePlayerController();
    if (!targetInfo || !targetInfo.supportsVibration) return;
    const raw = this.rawStates.get(targetInfo.uid);
    if (!raw?.hapticPlay) return;

    const now = Date.now();
    if (now - this.lastRumbleAtMs < 35) return;
    this.lastRumbleAtMs = now;

    const preset = HAPTIC_PRESETS[event];
    const userScale = Math.max(0.05, Math.min(1, this.settings.vibration.intensity));
    const scale = Math.max(0.1, Math.min(1.25, userScale * scaleMultiplier));
    const strong = Math.max(0, Math.min(1, preset.strong * scale));
    const weak = Math.max(0, Math.min(1, preset.weak * scale));
    try {
      raw.hapticPlay(preset.durationMs, strong, weak);
    } catch {
      // Safe fallback when actuator rejects or controller disconnects mid-rumble
    }
  }

  /**
   * Reads physical controllers once per frame, handles button capture for remapping,
   * dispatches UI callbacks (Pause/Inventory/Map/Items), and computes movement/combat actions.
   */
  public consumeGameplayFrame(
    dt: number,
    uiCallbacks?: ControllerUiCallbacks,
  ): ControllerGameplayFrame {
    this.pollDevices(true);

    const emptyFrame: ControllerGameplayFrame = {
      moveX: 0,
      moveY: 0,
      lookX: 0,
      lookY: 0,
      jump: false,
      sprint: false,
      crouchToggled: false,
      crouching: this.crouching,
      attack: false,
      attackHeld: false,
      attackReleased: false,
      attackCancel: false,
      aimHeld: false,
      interact: false,
    };

    const controller = this.getActivePlayerController();
    if (!controller) {
      if (this.attackHeld) {
        this.attackHeld = false;
        emptyFrame.attackReleased = true;
      }
      this.sprintToggled = false;
      this.crouching = false;
      this.prevSprintButtonHeld = false;
      this.prevCrouchButtonHeld = false;
      this.prevAttackButtonHeld = false;
      this.prevAimButtonHeld = false;
      return emptyFrame;
    }

    const raw = this.rawStates.get(controller.uid);
    if (!raw) return emptyFrame;

    const prevBtns =
      this.prevButtonStates.get(controller.uid) ?? new Array<boolean>(18).fill(false);
    const currBtns = new Array<boolean>(18).fill(false);
    let anyControllerInput = false;

    for (let i = 0; i < 18; i++) {
      const pressed = (raw.buttons[i] ?? 0) >= BUTTON_PRESS_THRESHOLD;
      currBtns[i] = pressed;
      if (pressed) anyControllerInput = true;
    }

    // Check analog movement & look sticks
    const leftStick = applyRadialDeadzone(
      raw.axes[0] ?? 0,
      raw.axes[1] ?? 0,
      this.settings.analog.deadZone,
    );
    const rightStick = applyRadialDeadzone(
      raw.axes[2] ?? 0,
      raw.axes[3] ?? 0,
      this.settings.analog.deadZone,
    );
    if (leftStick.magnitude > 0 || rightStick.magnitude > 0) {
      anyControllerInput = true;
    }

    // Handle active remapping button capture first so it never leaks into gameplay
    if (this.captureCallback) {
      if (Date.now() >= this.captureArmedAtMs) {
        for (let i = 0; i < 18; i++) {
          if (currBtns[i] && !prevBtns[i]) {
            const btnId = INDEX_TO_CONTROLLER_BUTTON[i];
            if (btnId && CONTROLLER_BUTTON_IDS.includes(btnId)) {
              const cb = this.captureCallback;
              this.captureCallback = null;
              this.prevButtonStates.set(controller.uid, currBtns);
              cb(btnId);
              return emptyFrame;
            }
          }
        }
      }
      this.prevButtonStates.set(controller.uid, currBtns);
      return emptyFrame;
    }

    if (anyControllerInput && this.settings.preferredInputDevice !== 'keyboard_mouse' && this.settings.preferredInputDevice !== 'touch') {
      if (this.activeInputDevice !== 'controller') {
        this.activeInputDevice = 'controller';
        this.emitSnapshot();
      }
    }

    const mappings = this.getActiveMappings(controller.activeProfile);
    const isPressed = (action: ControllerLogicalAction): boolean => {
      const btnId = mappings[action];
      const idx = STANDARD_GAMEPAD_BUTTON_INDEX[btnId];
      return idx !== undefined ? currBtns[idx] : false;
    };
    const isJustPressed = (action: ControllerLogicalAction): boolean => {
      const btnId = mappings[action];
      const idx = STANDARD_GAMEPAD_BUTTON_INDEX[btnId];
      return idx !== undefined ? currBtns[idx] && !prevBtns[idx] : false;
    };

    // Always allow Pause edge trigger even while paused/modals closed
    if (isJustPressed('pause')) {
      uiCallbacks?.onPauseToggle?.();
    }

    if (!this.gameplayActive) {
      this.prevButtonStates.set(controller.uid, currBtns);
      if (this.attackHeld) {
        this.attackHeld = false;
        emptyFrame.attackReleased = true;
      }
      this.prevSprintButtonHeld = false;
      this.prevCrouchButtonHeld = false;
      this.prevAttackButtonHeld = false;
      this.prevAimButtonHeld = false;
      return emptyFrame;
    }

    // Active gameplay UI triggers
    if (isJustPressed('inventory')) uiCallbacks?.onInventoryToggle?.();
    if (isJustPressed('map')) uiCallbacks?.onMapToggle?.();
    if (isJustPressed('questJournal')) uiCallbacks?.onQuestJournalToggle?.();
    if (isJustPressed('cameraMode')) uiCallbacks?.onCameraCycle?.();
    if (isJustPressed('buildMode')) uiCallbacks?.onBuildToggle?.();
    if (isJustPressed('prevItem')) uiCallbacks?.onPrevItem?.();
    if (isJustPressed('nextItem')) uiCallbacks?.onNextItem?.();
    if (isJustPressed('useItem')) uiCallbacks?.onUseItem?.();

    // Movement vector (Web Gamepad Y-up is negative axis[1])
    const moveScale = this.settings.analog.moveSensitivity;
    let moveX = leftStick.x * moveScale;
    let moveY = -leftStick.y * moveScale;
    const moveLen = Math.hypot(moveX, moveY);
    if (moveLen > 1) {
      moveX /= moveLen;
      moveY /= moveLen;
    }

    // Camera look delta (precision response curve + sensitivity + inversion)
    const curveX =
      Math.sign(rightStick.x) * Math.pow(Math.abs(rightStick.x), 1.35);
    const curveY =
      Math.sign(rightStick.y) * Math.pow(Math.abs(rightStick.y), 1.35);
    const lookSpeed = 2.45 * this.settings.analog.cameraSensitivity * Math.max(0.001, dt);
    const lookX = curveX * lookSpeed * (this.settings.analog.invertX ? -1 : 1);
    const lookY = curveY * lookSpeed * (this.settings.analog.invertY ? -1 : 1);

    // Sprint: supports hold OR toggle on L3/LS press while moving
    const sprintBtnHeld = isPressed('sprint');
    const sprintJustPressed = sprintBtnHeld && !this.prevSprintButtonHeld;
    this.prevSprintButtonHeld = sprintBtnHeld;
    if (moveLen < 0.08) {
      this.sprintToggled = false;
    } else if (sprintJustPressed) {
      this.sprintToggled = !this.sprintToggled;
    }
    const sprint = (sprintBtnHeld || this.sprintToggled) && moveLen >= 0.08;

    // Crouch: toggle on rising edge, auto-clear on jump or sprint
    const jump = isJustPressed('jump');
    const crouchBtnHeld = isPressed('crouch');
    const crouchJustPressed = crouchBtnHeld && !this.prevCrouchButtonHeld;
    this.prevCrouchButtonHeld = crouchBtnHeld;
    let crouchToggled = false;
    if (jump || sprint) {
      this.crouching = false;
    } else if (crouchJustPressed) {
      this.crouching = !this.crouching;
      crouchToggled = true;
    }

    // Attack / Hold / Release & Aim / Cancel
    const atkHeld = isPressed('attack');
    const atkJustPressed = atkHeld && !this.prevAttackButtonHeld;
    const atkJustReleased = !atkHeld && this.prevAttackButtonHeld;
    this.prevAttackButtonHeld = atkHeld;
    this.attackHeld = atkHeld;

    const aimHeld = isPressed('aim');
    const aimJustPressed = aimHeld && !this.prevAimButtonHeld;
    this.prevAimButtonHeld = aimHeld;

    const interact = isJustPressed('interact');

    this.prevButtonStates.set(controller.uid, currBtns);

    return {
      moveX,
      moveY,
      lookX,
      lookY,
      jump,
      sprint,
      crouchToggled,
      crouching: this.crouching,
      attack: atkJustPressed,
      attackHeld: atkHeld,
      attackReleased: atkJustReleased,
      attackCancel: aimJustPressed,
      aimHeld,
      interact,
    };
  }

  /**
   * Reads a single just-pressed button across connected controllers without advancing
   * gameplay timers (useful when menu screens are polling or remapping outside 3D canvas).
   */
  public pollButtonCapture(): void {
    if (!this.captureCallback) return;
    this.pollDevices(true);
    if (Date.now() < this.captureArmedAtMs) return;

    const controller = this.getActivePlayerController() ?? this.connected[0] ?? null;
    if (!controller) return;
    const raw = this.rawStates.get(controller.uid);
    if (!raw) return;

    const prevBtns =
      this.prevButtonStates.get(controller.uid) ?? new Array<boolean>(18).fill(false);
    const currBtns = new Array<boolean>(18).fill(false);
    let captured: ControllerButtonId | null = null;

    for (let i = 0; i < 18; i++) {
      const pressed = (raw.buttons[i] ?? 0) >= BUTTON_PRESS_THRESHOLD;
      currBtns[i] = pressed;
      if (pressed && !prevBtns[i] && !captured) {
        captured = INDEX_TO_CONTROLLER_BUTTON[i] ?? null;
      }
    }
    this.prevButtonStates.set(controller.uid, currBtns);

    if (captured && this.captureCallback) {
      const cb = this.captureCallback;
      this.captureCallback = null;
      cb(captured);
    }
  }

  /**
   * Used by menu navigation hooks to get normalized directional + confirm/back + start
   * state using the active controller profile instead of raw hardcoded indices.
   */
  public readMenuInputSnapshot(): {
    anyConnected: boolean;
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    confirm: boolean;
    back: boolean;
    start: boolean;
  } {
    this.pollDevices(true);
    const controller = this.getActivePlayerController() ?? this.connected[0] ?? null;
    if (!controller) {
      return {
        anyConnected: false,
        up: false,
        down: false,
        left: false,
        right: false,
        confirm: false,
        back: false,
        start: false,
      };
    }
    const raw = this.rawStates.get(controller.uid);
    if (!raw) {
      return {
        anyConnected: false,
        up: false,
        down: false,
        left: false,
        right: false,
        confirm: false,
        back: false,
        start: false,
      };
    }
    const axX = raw.axes[0] ?? 0;
    const axY = raw.axes[1] ?? 0;
    const btn = (idx: number) => (raw.buttons[idx] ?? 0) >= BUTTON_PRESS_THRESHOLD;

    return {
      anyConnected: true,
      up: btn(12) || axY < -0.55,
      down: btn(13) || axY > 0.55,
      left: btn(14) || axX < -0.55,
      right: btn(15) || axX > 0.55,
      confirm: btn(0), // Cross / A
      back: btn(1), // Circle / B
      start: btn(9), // Start / Options / Menu
    };
  }

  public pollDevices(emitNotices: boolean): void {
    const nextRawMap = new Map<string, RawControllerState>();
    const nextList: ConnectedControllerInfo[] = [];

    // 1. Collect Android native controllers first (richer VID/PID, BT/USB transport, Sixaxis, DualMotor haptics)
    const androidKeys = new Set<string>();
    for (const snap of this.androidSnapshots) {
      const uid = `android:${snap.deviceId}`;
      const idMeta = identifyController({
        rawId: snap.name || '',
        vendorId: snap.vendorId,
        productId: snap.productId,
        descriptor: snap.descriptor || '',
        explicitTransport: snap.transport,
      });
      if (idMeta.vendorId && idMeta.productId) {
        androidKeys.add(`${idMeta.vendorId}:${idMeta.productId}`);
      }
      androidKeys.add(snap.name.toLowerCase().trim());

      const slotIndex = this.assignSlot(uid, snap.controllerNumber - 1);
      const buttons = new Array<number>(18).fill(0);
      for (let i = 0; i < Math.min(18, snap.buttons?.length ?? 0); i++) {
        buttons[i] = Number(snap.buttons[i]) || 0;
      }
      const axes = new Array<number>(6).fill(0);
      for (let i = 0; i < Math.min(6, snap.axes?.length ?? 0); i++) {
        axes[i] = Number(snap.axes[i]) || 0;
      }

      const deviceId = snap.deviceId;
      nextRawMap.set(uid, {
        uid,
        source: 'android_native',
        webIndex: null,
        androidDeviceId: deviceId,
        slotIndex,
        rawId: snap.name || 'Android Gamepad',
        vendorIdNumber: snap.vendorId || null,
        productIdNumber: snap.productId || null,
        descriptor: snap.descriptor || '',
        explicitTransport: snap.transport,
        supportsVibration: Boolean(snap.supportsVibration),
        buttons,
        axes,
        hapticPlay: snap.supportsVibration
          ? (durationMs, strong, weak) => {
              window.AndroidNativeBridge?.vibrateController?.(
                deviceId,
                Math.round(durationMs),
                strong,
                weak,
              );
            }
          : undefined,
      });

      const connectedAt = this.connectedTimestamps.get(uid) ?? Date.now();
      this.connectedTimestamps.set(uid, connectedAt);
      const activeProfile =
        this.settings.profileOverride !== 'auto'
          ? this.settings.profileOverride
          : idMeta.family;

      nextList.push({
        uid,
        slotIndex,
        source: 'android_native',
        webIndex: null,
        androidDeviceId: deviceId,
        rawId: snap.name || 'Android Gamepad',
        displayName: idMeta.displayName,
        family: idMeta.family,
        activeProfile,
        connectionType: idMeta.connectionType,
        vendorId: idMeta.vendorId,
        productId: idMeta.productId,
        buttonCount: buttons.length,
        axisCount: axes.length,
        supportsVibration: Boolean(snap.supportsVibration),
        isXInput: idMeta.isXInput,
        connectedAt,
      });
    }

    // 2. Collect Web Gamepad API devices (Windows / Desktop / Web / PWA / Chromium)
    let webPads: Array<Gamepad | null> = [];
    if (this.customGamepadProvider) {
      webPads = this.customGamepadProvider();
    } else if (
      typeof navigator !== 'undefined' &&
      typeof navigator.getGamepads === 'function'
    ) {
      try {
        webPads = Array.from(navigator.getGamepads() ?? []);
      } catch {
        webPads = [];
      }
    }

    for (const pad of webPads) {
      if (!pad || !pad.connected) continue;
      const idMeta = identifyController({ rawId: pad.id || '' });

      // Skip WebView shadow copy if Android native bridge already owns this physical device
      const vidPidKey =
        idMeta.vendorId && idMeta.productId
          ? `${idMeta.vendorId}:${idMeta.productId}`
          : '';
      if (
        (vidPidKey && androidKeys.has(vidPidKey)) ||
        (pad.id && androidKeys.has(pad.id.toLowerCase().trim()))
      ) {
        continue;
      }

      const uid = `web:${pad.index}:${pad.id}`;
      const slotIndex = this.assignSlot(uid, pad.index);
      const norm = normalizeStandardGamepadInputs(pad);

      const vibrationActuator = (
        pad as Gamepad & {
          vibrationActuator?: {
            playEffect?: (
              type: string,
              params: {
                startDelay?: number;
                duration: number;
                weakMagnitude: number;
                strongMagnitude: number;
              },
            ) => Promise<unknown>;
          };
          hapticActuators?: Array<{ pulse?: (value: number, duration: number) => Promise<unknown> }>;
        }
      ).vibrationActuator;

      const hapticActuators = (
        pad as Gamepad & {
          hapticActuators?: Array<{ pulse?: (value: number, duration: number) => Promise<unknown> }>;
        }
      ).hapticActuators;

      const supportsVibration = Boolean(
        (vibrationActuator && typeof vibrationActuator.playEffect === 'function') ||
          (hapticActuators && hapticActuators[0] && typeof hapticActuators[0].pulse === 'function'),
      );

      const hapticPlay = supportsVibration
        ? (durationMs: number, strong: number, weak: number) => {
            if (vibrationActuator && typeof vibrationActuator.playEffect === 'function') {
              void vibrationActuator
                .playEffect('dual-rumble', {
                  startDelay: 0,
                  duration: Math.round(durationMs),
                  strongMagnitude: strong,
                  weakMagnitude: weak,
                })
                .catch(() => undefined);
            } else if (
              hapticActuators &&
              hapticActuators[0] &&
              typeof hapticActuators[0].pulse === 'function'
            ) {
              void hapticActuators[0]
                .pulse(Math.max(strong, weak), Math.round(durationMs))
                .catch(() => undefined);
            }
          }
        : undefined;

      nextRawMap.set(uid, {
        uid,
        source: 'web_gamepad',
        webIndex: pad.index,
        androidDeviceId: null,
        slotIndex,
        rawId: pad.id || 'Standard Gamepad',
        vendorIdNumber: null,
        productIdNumber: null,
        descriptor: '',
        supportsVibration,
        buttons: norm.buttons,
        axes: norm.axes,
        hapticPlay,
      });

      const connectedAt = this.connectedTimestamps.get(uid) ?? Date.now();
      this.connectedTimestamps.set(uid, connectedAt);
      const activeProfile =
        this.settings.profileOverride !== 'auto'
          ? this.settings.profileOverride
          : idMeta.family;

      nextList.push({
        uid,
        slotIndex,
        source: 'web_gamepad',
        webIndex: pad.index,
        androidDeviceId: null,
        rawId: pad.id || 'Standard Gamepad',
        displayName: idMeta.displayName,
        family: idMeta.family,
        activeProfile,
        connectionType: idMeta.connectionType,
        vendorId: idMeta.vendorId,
        productId: idMeta.productId,
        buttonCount: pad.buttons.length,
        axisCount: pad.axes.length,
        supportsVibration,
        isXInput: idMeta.isXInput,
        connectedAt,
      });
    }

    nextList.sort((a, b) => a.slotIndex - b.slotIndex);

    // Detect connect / disconnect diffs for one-shot notifications & cleanup
    const prevByUid = new Map(this.connected.map((c) => [c.uid, c]));
    const nextByUid = new Map(nextList.map((c) => [c.uid, c]));

    let topologyChanged = prevByUid.size !== nextByUid.size;
    for (const [uid, info] of nextByUid) {
      if (!prevByUid.has(uid)) {
        topologyChanged = true;
      } else {
        const prev = prevByUid.get(uid)!;
        if (
          prev.activeProfile !== info.activeProfile ||
          prev.slotIndex !== info.slotIndex ||
          prev.supportsVibration !== info.supportsVibration
        ) {
          topologyChanged = true;
        }
      }
    }

    this.rawStates = nextRawMap;
    this.connected = nextList;

    // Release stale slot assignments for disconnected controllers
    for (const uid of [...this.slotAssignments.keys()]) {
      if (!nextByUid.has(uid)) {
        this.slotAssignments.delete(uid);
        this.connectedTimestamps.delete(uid);
        this.prevButtonStates.delete(uid);
      }
    }

    if (emitNotices) {
      for (const [uid, info] of nextByUid) {
        if (!prevByUid.has(uid)) {
          this.emitNotice({ kind: 'connected', controller: info });
        }
      }
      for (const [uid, info] of prevByUid) {
        if (!nextByUid.has(uid)) {
          this.emitNotice({ kind: 'disconnected', controller: info });
        }
      }
    }

    if (topologyChanged) {
      if (nextList.length === 0 && this.activeInputDevice === 'controller') {
        this.activeInputDevice =
          typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0
            ? 'touch'
            : 'keyboard_mouse';
      } else if (
        nextList.length > 0 &&
        this.settings.preferredInputDevice === 'controller'
      ) {
        this.activeInputDevice = 'controller';
      }
      this.emitSnapshot();
    }
  }

  private assignSlot(uid: string, preferredHint: number): ControllerSlotIndex {
    const existing = this.slotAssignments.get(uid);
    if (existing !== undefined) return existing;

    const used = new Set(this.slotAssignments.values());
    if (
      preferredHint >= 0 &&
      preferredHint <= 3 &&
      !used.has(preferredHint as ControllerSlotIndex)
    ) {
      const slot = preferredHint as ControllerSlotIndex;
      this.slotAssignments.set(uid, slot);
      return slot;
    }

    for (const candidate of [0, 1, 2, 3] as ControllerSlotIndex[]) {
      if (!used.has(candidate)) {
        this.slotAssignments.set(uid, candidate);
        return candidate;
      }
    }
    this.slotAssignments.set(uid, 0);
    return 0;
  }

  private recomputeProfiles(): void {
    this.connected = this.connected.map((c) => ({
      ...c,
      activeProfile:
        this.settings.profileOverride !== 'auto'
          ? this.settings.profileOverride
          : c.family,
    }));
  }

  private handleGamepadConnected = (): void => {
    this.pollDevices(true);
    if (
      this.connected.length > 0 &&
      (this.settings.preferredInputDevice === 'auto' ||
        this.settings.preferredInputDevice === 'controller')
    ) {
      this.activeInputDevice = 'controller';
      this.emitSnapshot();
    }
  };

  private handleGamepadDisconnected = (): void => {
    this.pollDevices(true);
  };

  private handleKeyboardActivity = (): void => {
    this.notifyKeyboardOrMouseUsed();
  };

  private handleMouseActivity = (): void => {
    this.notifyKeyboardOrMouseUsed();
  };

  private handleTouchActivity = (): void => {
    this.notifyTouchUsed();
  };

  private handlePointerActivity = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.notifyTouchUsed();
    } else if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      this.notifyKeyboardOrMouseUsed();
    }
  };

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private emitNotice(evt: ControllerNoticeEvent): void {
    for (const listener of this.noticeListeners) {
      listener(evt);
    }
  }

  private emitSettings(): void {
    for (const listener of this.settingsListeners) {
      listener(this.settings);
    }
  }
}

let sharedControllerManager: ControllerManager | null = null;

export function getControllerManager(): ControllerManager {
  if (!sharedControllerManager) {
    sharedControllerManager = new ControllerManager();
  }
  return sharedControllerManager;
}
