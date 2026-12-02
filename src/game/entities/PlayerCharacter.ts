import * as THREE from 'three';
import type { PlayerMovementState } from '../types';
import {
  AnimationStateMachine,
  type AnimationStateHandler,
  type GatherAnimKind,
  type PlayerRig,
} from '../player/AnimationStateMachine';
import type { WeaponAttackAnimType } from '../combat/weapons/Weapon';
import {
  DEFAULT_CHARACTER_ID,
  normalizeCharacterId,
  type CharacterId,
} from '../../../shared/characters';
import { buildCharacterVisuals } from '../characters/CharacterModelBuilder';

/**
 * Articulated composite 3D adventurer character built from the central
 * character catalog onto the canonical PlayerRig skeleton.
 * Bottom-center pivoted at y = 0 (boot soles rest directly on terrain).
 */
export class PlayerCharacter {
  public readonly root = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftLegPivot = new THREE.Group();
  private readonly rightLegPivot = new THREE.Group();
  private readonly contactShadow: THREE.Mesh;

  private readonly animMachine = new AnimationStateMachine();
  private readonly rig: PlayerRig;
  private readonly weaponMount = new THREE.Group();
  private bodyHideMeshes: THREE.Object3D[] = [];
  private generatedParts: THREE.Object3D[] = [];
  private readonly shadowDisposables: Array<{ dispose: () => void }> = [];
  private characterId: CharacterId = DEFAULT_CHARACTER_ID;
  private shoulderOffsetX = 0.32;
  private firstPersonActive = false;
  private animLeftArmRotX = 0;
  private animRightArmRotX = 0;
  private fpPitchFollow = 0;
  private fpFirstPersonApplied = false;
  private localCrouchBlend = 0;

  constructor(
    contactShadowMap: THREE.Texture,
    initialCharacterId: unknown = DEFAULT_CHARACTER_ID,
  ) {
    this.root.add(this.bodyPivot);

    // Canonical skeleton hierarchy
    this.bodyPivot.add(this.headGroup);
    this.bodyPivot.add(this.leftArmPivot);
    this.bodyPivot.add(this.rightArmPivot);
    this.rightArmPivot.add(this.weaponMount);
    this.bodyPivot.add(this.leftLegPivot);
    this.bodyPivot.add(this.rightLegPivot);

    // Soft Radial Contact Shadow Plane
    const shadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);
    this.shadowDisposables.push(shadowGeo, shadowMat);

    this.rig = {
      root: this.root,
      bodyPivot: this.bodyPivot,
      headGroup: this.headGroup,
      leftArmPivot: this.leftArmPivot,
      rightArmPivot: this.rightArmPivot,
      leftLegPivot: this.leftLegPivot,
      rightLegPivot: this.rightLegPivot,
      contactShadow: this.contactShadow,
    };

    this.applyCharacterVisuals(initialCharacterId);
  }

  public getCharacterId(): CharacterId {
    return this.characterId;
  }

  public setCharacterId(nextCharacterId: unknown): boolean {
    const normalized = normalizeCharacterId(nextCharacterId);
    if (normalized === this.characterId && this.generatedParts.length > 0) {
      return false;
    }
    this.applyCharacterVisuals(normalized);
    return true;
  }

  private applyCharacterVisuals(targetCharacterId: unknown): void {
    const normalized = normalizeCharacterId(targetCharacterId);
    this.characterId = normalized;
    this.root.userData.characterId = normalized;

    // Remove previously attached generated visual parts cleanly without disturbing
    // the skeleton pivots or any equipped weapon attached to weaponMount.
    for (let i = 0; i < this.generatedParts.length; i++) {
      this.generatedParts[i].removeFromParent();
    }
    this.generatedParts = [];
    this.bodyHideMeshes = [];

    const built = buildCharacterVisuals(
      {
        bodyPivot: this.bodyPivot,
        headGroup: this.headGroup,
        leftArmPivot: this.leftArmPivot,
        rightArmPivot: this.rightArmPivot,
        leftLegPivot: this.leftLegPivot,
        rightLegPivot: this.rightLegPivot,
        weaponMount: this.weaponMount,
      },
      normalized,
    );

    this.generatedParts = built.generatedParts;
    this.bodyHideMeshes = built.bodyHideMeshes;
    this.shoulderOffsetX = built.shoulderOffsetX;

    // Preserve first-person visibility & arm offsets if currently active
    if (this.firstPersonActive) {
      for (let i = 0; i < this.bodyHideMeshes.length; i++) {
        this.bodyHideMeshes[i].visible = false;
      }
      this.leftArmPivot.position.set(-0.26, 1.39, 0.22);
      this.rightArmPivot.position.set(0.24, 1.43, 0.24);
    }
  }

  public registerAnimationState(
    state: PlayerMovementState,
    handler: AnimationStateHandler,
  ): void {
    this.animMachine.registerState(state, handler);
  }

  public getMovementState(): PlayerMovementState {
    return this.animMachine.getState();
  }

  public getWeaponMount(): THREE.Group {
    return this.weaponMount;
  }

  public registerAttackAnimation(
    type: WeaponAttackAnimType,
    handler: (progress: number, rig: PlayerRig, dt: number) => void,
  ): void {
    this.animMachine.registerAttackAnimation(type, handler);
  }

  public triggerLandSquash(strength: number): void {
    this.animMachine.triggerLandSquash(strength);
  }

  public triggerAttack(
    duration = 0.28,
    animType: WeaponAttackAnimType = 'melee_slash',
  ): boolean {
    return this.animMachine.triggerAttack(duration, animType);
  }

  public setBowChargeState(active: boolean, progress: number, aimPitch = 0): void {
    this.animMachine.setBowChargeState(active, progress, aimPitch);
  }

  public setBowEquipped(equipped: boolean): void {
    this.animMachine.setBowEquipped(equipped);
  }

  public setSecondPersonMode(enabled: boolean): void {
    this.animMachine.setSecondPersonMode(enabled);
  }

  public triggerInteractGesture(): void {
    this.animMachine.triggerInteractGesture();
  }

  public triggerGatherAnimation(kind: GatherAnimKind, duration?: number): void {
    this.animMachine.triggerGatherAnimation(kind, duration);
  }

  public updateAnimation(
    dt: number,
    horizontalSpeed: number,
    grounded: boolean,
    verticalVel: number,
    state: PlayerMovementState,
    groundElevationUnderPlayer: number,
    inWater = false,
    maxRunSpeed = 10.8,
  ): void {
    if (this.fpFirstPersonApplied) {
      this.leftArmPivot.rotation.x = this.animLeftArmRotX;
      this.rightArmPivot.rotation.x = this.animRightArmRotX;
      this.fpFirstPersonApplied = false;
    }

    this.animMachine.update(
      {
        dt,
        state,
        horizontalSpeed,
        maxRunSpeed,
        verticalVel,
        grounded,
        inWater,
        groundElevationUnderPlayer,
      },
      this.rig,
    );

    this.animLeftArmRotX = this.leftArmPivot.rotation.x;
    this.animRightArmRotX = this.rightArmPivot.rotation.x;
  }

  public setLocalCrouch(crouching: boolean, dt: number): void {
    const target = crouching ? 1 : 0;
    this.localCrouchBlend = THREE.MathUtils.damp(
      this.localCrouchBlend,
      target,
      14,
      Math.max(0.001, dt),
    );
    if (this.localCrouchBlend > 0.01) {
      this.bodyPivot.position.y -= this.localCrouchBlend * 0.22;
    }
  }

  public setFirstPersonMode(enabled: boolean, cameraPitch = 0): void {
    this.animMachine.setFirstPersonMode(enabled);
    if (this.firstPersonActive !== enabled) {
      this.firstPersonActive = enabled;
      for (let i = 0; i < this.bodyHideMeshes.length; i++) {
        this.bodyHideMeshes[i].visible = !enabled;
      }
      if (!enabled) {
        if (this.fpFirstPersonApplied) {
          this.leftArmPivot.rotation.x = this.animLeftArmRotX;
          this.rightArmPivot.rotation.x = this.animRightArmRotX;
          this.fpFirstPersonApplied = false;
        }
        this.leftArmPivot.position.set(-this.shoulderOffsetX, 1.32, 0);
        this.rightArmPivot.position.set(this.shoulderOffsetX, 1.32, 0);
        this.bodyPivot.rotation.y = 0;
      } else {
        this.fpPitchFollow = THREE.MathUtils.clamp(cameraPitch * 0.72, -0.85, 0.85);
      }
    }

    if (enabled) {
      this.leftArmPivot.position.set(-0.26, 1.39, 0.22);
      this.rightArmPivot.position.set(0.24, 1.43, 0.24);
      if (!this.animMachine.isBowChargeActive()) {
        const targetPitchFollow = THREE.MathUtils.clamp(cameraPitch * 0.72, -0.85, 0.85);
        if (Math.abs(targetPitchFollow - this.fpPitchFollow) > 0.0005) {
          this.fpPitchFollow = targetPitchFollow;
        }
        this.rightArmPivot.rotation.x =
          Math.min(-0.78, this.animRightArmRotX - 0.88) + this.fpPitchFollow;
        this.leftArmPivot.rotation.x =
          Math.min(-0.55, this.animLeftArmRotX - 0.62) + this.fpPitchFollow;
        this.fpFirstPersonApplied = true;
      } else {
        this.fpFirstPersonApplied = false;
      }
    }
  }

  public getStepCycleValue(): number {
    return Math.sin(this.animMachine.internal.walkPhase);
  }

  public applyRemotePose(
    opts: {
      aimYawOffset: number;
      aimPitch: number;
      crouchBlend: number;
      deathBlend: number;
      reloading: boolean;
      bowCharging: boolean;
      isDead: boolean;
    },
    dt: number,
  ): void {
    if (!opts.isDead) {
      this.headGroup.rotation.y = THREE.MathUtils.damp(
        this.headGroup.rotation.y,
        THREE.MathUtils.clamp(opts.aimYawOffset, -0.7, 0.7),
        12,
        dt,
      );
      if (!opts.bowCharging) {
        this.headGroup.rotation.x = THREE.MathUtils.damp(
          this.headGroup.rotation.x,
          THREE.MathUtils.clamp(-opts.aimPitch * 0.45, -0.5, 0.5),
          12,
          dt,
        );
      }
      if (opts.crouchBlend > 0.01) {
        this.bodyPivot.position.y -= opts.crouchBlend * 0.22;
      }
      if (opts.reloading && !opts.bowCharging) {
        this.rightArmPivot.rotation.x = THREE.MathUtils.damp(
          this.rightArmPivot.rotation.x,
          -0.95,
          14,
          dt,
        );
      }
    }

    if (opts.deathBlend > 0.01) {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(
        this.bodyPivot.rotation.x,
        -Math.PI * 0.46,
        opts.deathBlend,
      );
      this.bodyPivot.position.y = THREE.MathUtils.lerp(
        this.bodyPivot.position.y,
        0.26,
        opts.deathBlend,
      );
    } else {
      this.bodyPivot.rotation.x = THREE.MathUtils.damp(
        this.bodyPivot.rotation.x,
        0,
        14,
        dt,
      );
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.generatedParts.length; i++) {
      this.generatedParts[i].removeFromParent();
    }
    this.generatedParts = [];
    this.bodyHideMeshes = [];
    this.shadowDisposables.forEach((d) => d.dispose());
  }
}
