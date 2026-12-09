import * as THREE from 'three';
import {
  DEFAULT_CHARACTER_ID,
  resolveSafeCharacterId,
} from '../../../shared/characters';
import type { WeaponAttackAnimType } from '../combat/weapons/Weapon';
import type { PlayerMovementState } from '../types';
import {
  AnimationStateMachine,
  type GatherAnimKind,
  type MountAnimationState,
  type MountPoseState,
} from '../player/AnimationStateMachine';
export type { MountAnimationState, MountPoseState };
import { releaseCharacterMaterials } from '../characters/CharacterAssetCache';
import {
  buildCharacterRig,
  type BuiltCharacterRig,
} from '../characters/CharacterModelBuilder';

export interface RemotePoseInput {
  aimYawOffset: number;
  aimPitch: number;
  crouchBlend: number;
  deathBlend: number;
  reloading: boolean;
  bowCharging: boolean;
  isDead: boolean;
}

export class PlayerCharacter {
  public readonly root = new THREE.Group();

  private readonly anim = new AnimationStateMachine();
  private readonly weaponMount = new THREE.Group();
  private readonly contactShadowMap: THREE.Texture;

  private characterId: string;
  private builtRig: BuiltCharacterRig;
  private firstPersonMode = false;
  private firstPersonPitch = 0;
  private secondPersonMode = false;
  private crouchBlend = 0;
  private shadowCastEnabled = true;
  private shadowReceiveEnabled = true;
  private disposed = false;

  constructor(
    contactShadowMap: THREE.Texture,
    initialCharacterId: string = DEFAULT_CHARACTER_ID,
  ) {
    this.contactShadowMap = contactShadowMap;
    this.characterId = resolveSafeCharacterId(initialCharacterId);
    this.builtRig = buildCharacterRig(this.characterId, this.contactShadowMap);
    this.attachBuiltRig(this.builtRig);
  }

  private attachBuiltRig(rig: BuiltCharacterRig): void {
    this.root.add(rig.bodyPivot);
    this.root.add(rig.contactShadow);

    // Move persistent weaponMount onto the newly constructed rig's hand mount
    this.weaponMount.position.set(0, 0, 0);
    this.weaponMount.rotation.set(0, 0, 0);
    this.weaponMount.scale.set(1, 1, 1);
    rig.weaponMount.add(this.weaponMount);

    this.applyShadowFlagsToBuiltRig();
    this.applyFirstPersonVisibility();
  }

  private applyShadowFlagsToBuiltRig(): void {
    for (let i = 0; i < this.builtRig.shadowMeshes.length; i++) {
      const mesh = this.builtRig.shadowMeshes[i];
      const origCast = Boolean(mesh.userData.__origCastShadow);
      const origRecv = Boolean(mesh.userData.__origReceiveShadow);
      mesh.castShadow = origCast && this.shadowCastEnabled;
      mesh.receiveShadow = origRecv && this.shadowReceiveEnabled;
    }
  }

  private applyFirstPersonVisibility(): void {
    for (let i = 0; i < this.builtRig.firstPersonHiddenNodes.length; i++) {
      this.builtRig.firstPersonHiddenNodes[i].visible = !this.firstPersonMode;
    }
    this.builtRig.contactShadow.visible = !this.firstPersonMode;

    if (this.firstPersonMode) {
      // Position first-person right arm cleanly inside view frustum
      this.builtRig.rightArmPivot.position.set(0.32, 1.38, -0.22);
      const pitchOffset = THREE.MathUtils.clamp(-this.firstPersonPitch, -0.75, 0.75);
      if (this.anim.internal.attackTimer <= 0 && this.anim.internal.gatherTimer <= 0) {
        this.builtRig.rightArmPivot.rotation.x = -0.35 + pitchOffset * 0.65;
        this.builtRig.rightArmPivot.rotation.z = -0.08;
      }
    }
  }

  public getCharacterId(): string {
    return this.characterId;
  }

  public setCharacter(nextCharacterId: string): boolean {
    if (this.disposed) return false;
    const safeId = resolveSafeCharacterId(nextCharacterId, this.characterId);
    if (safeId === this.characterId) {
      return false;
    }

    const prevId = this.characterId;
    const prevRig = this.builtRig;

    // Preserve weapon children attached to our persistent weaponMount
    this.weaponMount.removeFromParent();

    // Detach previous rig parts
    prevRig.bodyPivot.removeFromParent();
    prevRig.contactShadow.removeFromParent();
    (prevRig.contactShadow.material as THREE.Material).dispose();
    releaseCharacterMaterials(prevId);

    this.characterId = safeId;
    this.builtRig = buildCharacterRig(safeId, this.contactShadowMap);
    this.attachBuiltRig(this.builtRig);
    return true;
  }

  public getWeaponMount(): THREE.Group {
    return this.weaponMount;
  }

  public setShadowOptions(castEnabled: boolean, receiveEnabled: boolean): void {
    this.shadowCastEnabled = castEnabled;
    this.shadowReceiveEnabled = receiveEnabled;
    this.applyShadowFlagsToBuiltRig();
  }

  public setBowEquipped(equipped: boolean): void {
    this.anim.setBowEquipped(equipped);
  }

  public setBowChargeState(
    active: boolean,
    progress: number,
    aimPitch = 0,
  ): void {
    this.anim.setBowChargeState(active, progress, aimPitch);
  }

  public setSecondPersonMode(enabled: boolean): void {
    this.secondPersonMode = enabled;
    this.anim.setSecondPersonMode(enabled);
  }

  public setFirstPersonMode(enabled: boolean, pitch = 0): void {
    this.firstPersonMode = enabled;
    this.firstPersonPitch = pitch;
    this.anim.setFirstPersonMode(enabled);
    this.applyFirstPersonVisibility();
  }

  public setMountPose(pose: Partial<MountPoseState>): void {
    this.anim.setMountPose(pose);
  }

  public getMountAnimationState(): MountAnimationState | null {
    return this.anim.getMountAnimationState();
  }

  public getRightHandWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    if (!this.firstPersonMode) {
      this.builtRig.weaponMount.getWorldPosition(out);
      return out;
    }
    // First-person camera view: offset cleanly from chest/right side
    const yaw = this.root.rotation.y;
    out.set(
      this.root.position.x + Math.cos(yaw) * 0.28 + Math.sin(yaw) * 0.35,
      this.root.position.y + 1.15,
      this.root.position.z - Math.sin(yaw) * 0.28 + Math.cos(yaw) * 0.35,
    );
    return out;
  }

  public getLeftHandWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    if (!this.firstPersonMode) {
      // Transform local left hand grip point (0, -0.445, 0.045) from leftArmPivot into world space
      out.set(0, -0.445, 0.045);
      this.builtRig.leftArmPivot.localToWorld(out);
      return out;
    }
    const yaw = this.root.rotation.y;
    out.set(
      this.root.position.x - Math.cos(yaw) * 0.28 + Math.sin(yaw) * 0.35,
      this.root.position.y + 1.13,
      this.root.position.z + Math.sin(yaw) * 0.28 + Math.cos(yaw) * 0.35,
    );
    return out;
  }

  public getLeashHandWorldPosition(
    handSide: 'left' | 'right',
    slotOffsetIndex: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (handSide === 'left') {
      this.getLeftHandWorldPosition(out);
    } else {
      this.getRightHandWorldPosition(out);
    }
    if (slotOffsetIndex > 0) {
      const yaw = this.root.rotation.y;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      const latSign = handSide === 'left' ? -1 : 1;
      const lateralOffset = latSign * (0.045 * slotOffsetIndex);
      const forwardOffset = 0.035 * slotOffsetIndex;
      out.x += rightX * lateralOffset + fwdX * forwardOffset;
      out.y -= 0.02 * Math.min(2, slotOffsetIndex);
      out.z += rightZ * lateralOffset + fwdZ * forwardOffset;
    }
    return out;
  }

  public setLocalCrouch(crouching: boolean, dt: number): void {
    this.crouchBlend = THREE.MathUtils.damp(
      this.crouchBlend,
      crouching ? 1 : 0,
      14,
      dt,
    );
    if (!this.firstPersonMode && this.crouchBlend > 0.002) {
      this.builtRig.bodyPivot.position.y -= this.crouchBlend * 0.28;
      this.builtRig.bodyPivot.rotation.x += this.crouchBlend * 0.16;
    }
  }

  public updateAnimation(
    dt: number,
    horizontalSpeed: number,
    grounded: boolean,
    verticalVel: number,
    state: PlayerMovementState,
    groundElevationUnderPlayer: number,
    inWater = false,
    maxRunSpeed = 9.5,
  ): void {
    this.anim.update(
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
      {
        root: this.root,
        bodyPivot: this.builtRig.bodyPivot,
        headGroup: this.builtRig.headGroup,
        leftArmPivot: this.builtRig.leftArmPivot,
        rightArmPivot: this.builtRig.rightArmPivot,
        leftLegPivot: this.builtRig.leftLegPivot,
        rightLegPivot: this.builtRig.rightLegPivot,
        leftKneePivot: this.builtRig.leftKneePivot,
        rightKneePivot: this.builtRig.rightKneePivot,
        contactShadow: this.builtRig.contactShadow,
      },
    );
    if (this.firstPersonMode) {
      this.applyFirstPersonVisibility();
    }
  }

  public triggerAttack(
    duration = 0.28,
    animType: WeaponAttackAnimType = 'melee_slash',
  ): boolean {
    return this.anim.triggerAttack(duration, animType);
  }

  public triggerGatherAnimation(
    kind: GatherAnimKind,
    duration?: number,
  ): void {
    this.anim.triggerGatherAnimation(kind, duration);
  }

  public triggerLandSquash(strength: number): void {
    this.anim.triggerLandSquash(strength);
  }

  public triggerInteractGesture(): void {
    this.anim.triggerInteractGesture();
  }

  public getStepCycleValue(): number {
    return Math.sin(this.anim.internal.walkPhase);
  }

  public applyRemotePose(pose: RemotePoseInput, dt: number): void {
    const rig = this.builtRig;
    if (pose.isDead || pose.deathBlend > 0.01) {
      const db = THREE.MathUtils.clamp(pose.deathBlend, 0, 1);
      rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(
        rig.bodyPivot.rotation.x,
        -Math.PI * 0.48,
        db,
      );
      rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(
        rig.bodyPivot.rotation.z,
        0.18,
        db,
      );
      rig.bodyPivot.position.y = THREE.MathUtils.lerp(
        rig.bodyPivot.position.y,
        0.16,
        db,
      );
      rig.bodyPivot.position.z = THREE.MathUtils.lerp(
        rig.bodyPivot.position.z,
        0.65,
        db,
      );
      rig.contactShadow.visible = !pose.isDead && !this.firstPersonMode;
      return;
    }

    rig.contactShadow.visible = !this.firstPersonMode;
    rig.bodyPivot.rotation.z = THREE.MathUtils.damp(
      rig.bodyPivot.rotation.z,
      0,
      12,
      dt,
    );
    rig.bodyPivot.position.z = THREE.MathUtils.damp(
      rig.bodyPivot.position.z,
      0,
      12,
      dt,
    );

    if (pose.crouchBlend > 0.002) {
      rig.bodyPivot.position.y -= pose.crouchBlend * 0.28;
      rig.bodyPivot.rotation.x += pose.crouchBlend * 0.16;
    }

    if (!pose.bowCharging) {
      const targetHeadY = THREE.MathUtils.clamp(
        pose.aimYawOffset * 0.55,
        -0.65,
        0.65,
      );
      const targetHeadX = THREE.MathUtils.clamp(
        -pose.aimPitch * 0.45,
        -0.45,
        0.45,
      );
      rig.headGroup.rotation.y = THREE.MathUtils.damp(
        rig.headGroup.rotation.y,
        targetHeadY,
        12,
        dt,
      );
      rig.headGroup.rotation.x = THREE.MathUtils.damp(
        rig.headGroup.rotation.x,
        targetHeadX,
        12,
        dt,
      );
    }

    if (pose.reloading && !pose.bowCharging) {
      rig.leftArmPivot.rotation.x = THREE.MathUtils.damp(
        rig.leftArmPivot.rotation.x,
        -0.75,
        12,
        dt,
      );
      rig.rightArmPivot.rotation.x = THREE.MathUtils.damp(
        rig.rightArmPivot.rotation.x,
        -0.75,
        12,
        dt,
      );
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.weaponMount.removeFromParent();
    this.builtRig.bodyPivot.removeFromParent();
    this.builtRig.contactShadow.removeFromParent();
    (this.builtRig.contactShadow.material as THREE.Material).dispose();
    releaseCharacterMaterials(this.characterId);
    this.root.removeFromParent();
  }
}
