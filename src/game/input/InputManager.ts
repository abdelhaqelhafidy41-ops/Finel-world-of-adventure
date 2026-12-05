import type { GameSettings, MobileControlSettings, UnifiedPlayerInput } from '../types';
import { KeyboardInput, type KeyboardUiCallbacks } from './KeyboardInput';
import { MouseInput } from './MouseInput';
import { MobileInputManager } from './MobileInputManager';
import {
  ControllerManager,
  getControllerManager,
} from './ControllerManager';

export interface InputCallbacks extends KeyboardUiCallbacks {
  onPointerLockChange: (locked: boolean) => void;
  onCanvasTap?: (clientX: number, clientY: number) => void;
  onPrevItem?: () => void;
  onNextItem?: () => void;
  onUseItem?: () => void;
}

/**
 * Unified InputManager combining KeyboardInput, MouseInput, MobileInputManager,
 * and physical ControllerManager into a single common UnifiedPlayerInput structure
 * for PlayerController / GameEngine.
 */
export class InputManager {
  public readonly keyboard: KeyboardInput;
  public readonly mouse: MouseInput;
  public readonly mobile: MobileInputManager;
  public readonly controller: ControllerManager;
  private readonly callbacks: InputCallbacks;

  constructor(targetElement: HTMLElement, callbacks: InputCallbacks) {
    this.callbacks = callbacks;
    this.keyboard = new KeyboardInput({
      onPauseToggle: callbacks.onPauseToggle,
      onInventoryToggle: callbacks.onInventoryToggle,
      onMapToggle: callbacks.onMapToggle,
      onQuestJournalToggle: callbacks.onQuestJournalToggle,
      onWeaponSelect: callbacks.onWeaponSelect,
      onWeaponCycle: callbacks.onWeaponCycle,
      onWeaponUnequip: callbacks.onWeaponUnequip,
      onCameraCycle: callbacks.onCameraCycle,
      onDebugToggle: callbacks.onDebugToggle,
      onChatToggle: callbacks.onChatToggle,
      onBuildToggle: callbacks.onBuildToggle,
      onBuildRotate: callbacks.onBuildRotate,
      onBuildSnapToggle: callbacks.onBuildSnapToggle,
      onBuildManage: callbacks.onBuildManage,
      onDismount: callbacks.onDismount,
    });
    this.mouse = new MouseInput(
      targetElement,
      callbacks.onPointerLockChange,
      callbacks.onCanvasTap,
    );
    this.mobile = new MobileInputManager();
    this.controller = getControllerManager();
    this.controller.init();
  }

  public setActive(active: boolean): void {
    this.keyboard.setActive(active);
    this.mouse.setActive(active);
    this.mobile.setActive(active);
    this.controller.setGameplayActive(active);
  }

  public setTouchMode(touchEnabled: boolean): void {
    this.mouse.setTouchControlsEnabled(touchEnabled);
  }

  public setRangedMode(enabled: boolean): void {
    this.mouse.setRangedMode(enabled);
  }

  public requestPointerLock(): void {
    this.mouse.requestPointerLock();
  }

  public exitPointerLock(): void {
    this.mouse.exitPointerLock();
  }

  public clearAll(): void {
    this.keyboard.clear();
    this.mouse.clear();
    this.mobile.resetAll();
    this.controller.resetTransientGameplayState();
  }

  public consumeInput(
    desktopSettings: GameSettings,
    mobileSettings: MobileControlSettings,
    dt = 1 / 60,
  ): UnifiedPlayerInput {
    const kb = this.keyboard.consumeFrame();
    const ms = this.mouse.consumeFrame(
      desktopSettings.mouseSensitivity,
      desktopSettings.invertY,
      dt,
    );
    const mb = this.mobile.consumeFrame(
      mobileSettings.cameraSensitivity,
      mobileSettings.invertY,
    );
    const gp = this.controller.consumeGameplayFrame(dt, {
      onPauseToggle: this.callbacks.onPauseToggle,
      onInventoryToggle: this.callbacks.onInventoryToggle,
      onMapToggle: this.callbacks.onMapToggle,
      onQuestJournalToggle: this.callbacks.onQuestJournalToggle,
      onCameraCycle: this.callbacks.onCameraCycle,
      onBuildToggle: this.callbacks.onBuildToggle,
      onPrevItem: this.callbacks.onPrevItem ?? this.callbacks.onWeaponCycle,
      onNextItem: this.callbacks.onNextItem ?? this.callbacks.onWeaponCycle,
      onUseItem: this.callbacks.onUseItem,
    });

    if (
      kb.moveX !== 0 ||
      kb.moveY !== 0 ||
      kb.jump ||
      kb.attack ||
      kb.interact ||
      ms.lookX !== 0 ||
      ms.lookY !== 0 ||
      ms.attack
    ) {
      this.controller.notifyKeyboardOrMouseUsed();
    } else if (
      mb.moveX !== 0 ||
      mb.moveY !== 0 ||
      mb.lookX !== 0 ||
      mb.lookY !== 0 ||
      mb.jump ||
      mb.attack ||
      mb.interact
    ) {
      this.controller.notifyTouchUsed();
    }

    let moveX = kb.moveX + mb.moveX + gp.moveX;
    let moveY = kb.moveY + mb.moveY + gp.moveY;
    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }

    const attackHeld =
      kb.attackHeld || ms.attackHeld || mb.attackHeld || gp.attackHeld;
    const attackReleased =
      !attackHeld &&
      (kb.attackReleased ||
        ms.attackReleased ||
        mb.attackReleased ||
        gp.attackReleased);

    return {
      moveX,
      moveY,
      lookX: ms.lookX + mb.lookX + gp.lookX,
      lookY: ms.lookY + mb.lookY + gp.lookY,
      jump: kb.jump || mb.jump || gp.jump,
      sprint: kb.sprint || mb.sprint || gp.sprint,
      crouch: gp.crouching,
      attack: kb.attack || ms.attack || mb.attack || gp.attack,
      attackHeld,
      attackReleased,
      attackCancel:
        kb.attackCancel || ms.attackCancel || mb.attackCancel || gp.attackCancel,
      interact: kb.interact || mb.interact || gp.interact,
    };
  }

  public dispose(): void {
    this.keyboard.dispose();
    this.mouse.dispose();
    this.mobile.resetAll();
    this.controller.setGameplayActive(false);
  }
}
