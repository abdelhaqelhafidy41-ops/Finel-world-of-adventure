import * as THREE from 'three';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import type { UnifiedPlayerInput, WorldCollider } from '../types';
import type { Animal } from './Animal';
import {
  getAnimalDefinition,
  getAnimalLocomotionProfile,
  getAnimalSeatLayout,
} from './AnimalDefinitions';
import {
  type TerrainAlignmentSample,
  sampleTerrainAlignment,
  stepJumpStateMachine,
  triggerAnimalJump,
} from './AnimalLocomotion';
import { stepAnimalStamina } from './AnimalStaminaSystem';
import { computeCargoWeightKg } from './AnimalCargoHelper';
import type { WildlifeManager } from './WildlifeManager';
import {
  CollisionLayer,
  type DebugContactRecord,
  type DynamicBoxObstacle,
  type DynamicCircleObstacle,
  findSafeExitPosition,
  moveBodySubstepped,
  resolveYawStepWithColliders,
} from '../physics/CollisionWorld';
import type { AnimalCollisionProfile } from './wildlifeTypes';

export type MountSeatRole = 'driver' | 'passenger';

export interface MountSystemCallbacks {
  queryCollidersNear: (x: number, z: number) => WorldCollider[];
  getDynamicCartObstacles?: () => readonly DynamicBoxObstacle[];
  getDynamicAnimalObstacles?: () => readonly DynamicCircleObstacle[];
  debugContactOut?: DebugContactRecord[];
  getCategory?: (itemId: string) => string | undefined;
  onMountStep?: (animal: Animal, sprinting: boolean, inWater: boolean) => void;
  onMountJump?: (animal: Animal) => void;
  onMountLand?: (animal: Animal, inWater: boolean) => void;
  onAnimalExhausted?: (animal: Animal) => void;
}

export interface MountAttemptResult {
  ok: boolean;
  seatIndex?: number;
  role?: MountSeatRole;
  reason?:
    | 'not_found'
    | 'dead'
    | 'young'
    | 'not_rideable'
    | 'not_tamed'
    | 'locked_by_other'
    | 'animal_full'
    | 'seat_unavailable'
    | 'already_hitched'
    | 'already_mounted';
}

export interface DismountResult {
  animal: Animal;
  exitPos: THREE.Vector3;
  prevSeatIndex: number;
  promotedDriverId: string | null;
}

export interface MountRestoreResult {
  ok: boolean;
  reason?: 'empty' | 'not_found' | 'dead' | 'not_rideable' | 'seat_unavailable';
  animal?: Animal;
}

export interface MountedSeatPose {
  seatIndex: number;
  role: MountSeatRole;
  seatX: number;
  seatY: number;
  seatZ: number;
  seatYaw: number;
  speed: number;
  sprinting: boolean;
  inWater: boolean;
  grounded: boolean;
  verticalVel: number;
  straddleAngle: number;
  hipPitch: number;
  kneePitch: number;
  spineLean: number;
  lateralHipSpread: number;
  seatRotationX: number;
  cameraEyeLift: number;
  cameraDistanceFactor: number;
  mountPitch: number;
  mountRoll: number;
  mountTurnRate: number;
  landingCompression: number;
  mountBlend: number;
  isCaravanFollower?: boolean;
}

const _saddleVec = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _mountAlignSample: TerrainAlignmentSample = {
  groundY: 0,
  pitch: 0,
  roll: 0,
  aheadSlope: 0,
};
const _mountProfileScratch: AnimalCollisionProfile = {
  bodyRadius: 0.42,
  halfLength: 0.72,
  frontOffset: 0.52,
  rearOffset: -0.5,
  bodyHeight: 1.65,
  harnessClearanceZ: 0.9,
};
const _exitPosScratch = { x: 0, y: 0, z: 0 };

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class AnimalMountSystem {
  private readonly wildlife: WildlifeManager;
  private readonly callbacks: MountSystemCallbacks;

  private activeMountId: string | null = null;
  private activeSeatIndex = -1;
  private verticalVel = 0;
  private grounded = true;
  private stepAccum = 0;
  private swimEnterLock = false;
  private elapsedAccum = 0;
  private mountBlendTimer = 0;
  private infiniteStamina = false;

  constructor(wildlife: WildlifeManager, callbacks: Partial<MountSystemCallbacks> = {}) {
    this.wildlife = wildlife;
    this.callbacks = {
      ...callbacks,
      queryCollidersNear: callbacks.queryCollidersNear ?? (() => []),
    };
  }

  public setInfiniteStamina(infinite: boolean): void {
    this.infiniteStamina = infinite;
  }

  public getActiveMountId(): string | null {
    return this.activeMountId;
  }

  public getActiveMount(): Animal | null {
    if (!this.activeMountId) return null;
    const a = this.wildlife.getAnimalById(this.activeMountId);
    if (!a || a.isDead) {
      this.activeMountId = null;
      this.activeSeatIndex = -1;
      return null;
    }
    return a;
  }

  public getActiveMountSeatIndex(localPlayerId?: string): number {
    const a = this.getActiveMount();
    if (!a) return -1;
    if (localPlayerId) {
      const idx = a.getPlayerSeatIndex(localPlayerId);
      if (idx !== -1) {
        this.activeSeatIndex = idx;
        return idx;
      }
    }
    return this.activeSeatIndex >= 0 ? this.activeSeatIndex : 0;
  }

  public getActiveMountRole(localPlayerId?: string): MountSeatRole | null {
    const idx = this.getActiveMountSeatIndex(localPlayerId);
    if (idx < 0) return null;
    return idx === 0 ? 'driver' : 'passenger';
  }

  public isMounted(): boolean {
    return this.getActiveMount() !== null;
  }

  public canMountAnimal(
    animal: Animal,
    localPlayerId: string,
  ): MountAttemptResult {
    if (!animal) return { ok: false, reason: 'not_found' };
    if (animal.isDead) return { ok: false, reason: 'dead' };
    if (animal.ageStage === 'young') return { ok: false, reason: 'young' };
    if (
      !animal.hasCapability('rideable') ||
      !animal.hasCapability('canCarryPlayer') ||
      !animal.hasCapability('canRide')
    ) {
      return { ok: false, reason: 'not_rideable' };
    }
    if (animal.cartId !== null) {
      return { ok: false, reason: 'already_hitched' };
    }
    const def = getAnimalDefinition(animal.species);
    const isWildRequired = !def.defaultDomestic && animal.ownershipState === 'wild';
    if (isWildRequired) {
      return { ok: false, reason: 'not_tamed' };
    }
    if (animal.getPlayerSeatIndex(localPlayerId) !== -1 || this.activeMountId === animal.id) {
      return { ok: false, reason: 'already_mounted' };
    }
    if (animal.isSeatFull()) {
      return {
        ok: false,
        reason: animal.getSeatCapacity() <= 1 ? 'locked_by_other' : 'animal_full',
      };
    }
    const nextSeatIdx = animal.seatAssignments.findIndex((s) => !s);
    const resolvedSeat = nextSeatIdx >= 0 ? nextSeatIdx : 0;
    return {
      ok: true,
      seatIndex: resolvedSeat,
      role: resolvedSeat === 0 ? 'driver' : 'passenger',
    };
  }

  public mountAnimal(
    animal: Animal,
    localPlayerId: string,
    forcedSeatIndex?: number,
  ): MountAttemptResult {
    if (forcedSeatIndex === undefined) {
      const check = this.canMountAnimal(animal, localPlayerId);
      if (!check.ok) return check;
    } else {
      if (!animal) return { ok: false, reason: 'not_found' };
      if (animal.isDead) return { ok: false, reason: 'dead' };
      if (animal.ageStage === 'young') return { ok: false, reason: 'young' };
      if (
        !animal.hasCapability('rideable') ||
        !animal.hasCapability('canCarryPlayer') ||
        !animal.hasCapability('canRide')
      ) {
        return { ok: false, reason: 'not_rideable' };
      }
      if (animal.cartId !== null) return { ok: false, reason: 'already_hitched' };
    }

    if (this.activeMountId && this.activeMountId !== animal.id) {
      this.dismount(localPlayerId);
    }

    const assignRes = animal.assignSeat(localPlayerId, forcedSeatIndex);
    if (!assignRes.ok) {
      return {
        ok: false,
        reason: assignRes.reason === 'full' ? 'animal_full' : 'seat_unavailable',
      };
    }

    // Release player-hand leash if local player was leading this mount or took the driver seat
    // Keep caravanLeaderAnimalId intact so riding a caravan follower preserves the caravan chain
    if (animal.leaderPlayerId === localPlayerId || assignRes.seatIndex === 0) {
      animal.leaderPlayerId = null;
    }

    if (animal.ownershipState === 'wild') {
      animal.ownershipState = 'tamed';
      animal.ownerPlayerId = localPlayerId;
    }
    animal.behaviorState = 'mounted';
    animal.blackboard.hasTarget = false;
    animal.blackboard.chaseTargetId = null;
    if (assignRes.seatIndex === 0 && animal.caravanLeaderAnimalId === null) {
      animal.isRemotelyDrivenMount = false;
      animal.velocity.set(0, 0, 0);
    }
    animal.syncEquipmentToRig();

    this.activeMountId = animal.id;
    this.activeSeatIndex = assignRes.seatIndex;
    this.verticalVel = 0;
    this.grounded = true;
    this.stepAccum = 0;
    this.mountBlendTimer = 0.22;
    animal.locomotionCtrl.jumpPhase = 'none';
    animal.locomotionCtrl.jumpTimer = 0;
    animal.locomotionCtrl.landingCompression = 0;
    this.swimEnterLock = animal.position.y < WATER_LEVEL - 0.3;
    return {
      ok: true,
      seatIndex: assignRes.seatIndex,
      role: assignRes.role,
    };
  }

  public applyAuthoritativeMount(
    animal: Animal,
    localPlayerId: string,
    seatIndex: number,
  ): void {
    this.mountAnimal(animal, localPlayerId, seatIndex);
  }

  public restoreMountedAnimalId(
    animalId: string | null,
    localPlayerId: string,
  ): MountRestoreResult {
    this.mountBlendTimer = 0;
    if (!animalId) {
      this.activeMountId = null;
      this.activeSeatIndex = -1;
      return { ok: false, reason: 'empty' };
    }
    const a = this.wildlife.getAnimalById(animalId);
    if (!a) {
      this.activeMountId = null;
      this.activeSeatIndex = -1;
      return { ok: false, reason: 'not_found' };
    }
    if (a.isDead) {
      this.activeMountId = null;
      this.activeSeatIndex = -1;
      return { ok: false, reason: 'dead', animal: a };
    }
    if (!a.hasCapability('rideable')) {
      this.activeMountId = null;
      this.activeSeatIndex = -1;
      return { ok: false, reason: 'not_rideable', animal: a };
    }
    const assigned = a.assignSeat(localPlayerId, 0);
    if (assigned.ok) {
      a.behaviorState = 'mounted';
      this.activeMountId = a.id;
      this.activeSeatIndex = assigned.seatIndex;
      this.grounded = true;
      this.verticalVel = 0;
      return { ok: true, animal: a };
    }
    this.activeMountId = null;
    this.activeSeatIndex = -1;
    return { ok: false, reason: 'seat_unavailable', animal: a };
  }

  public dismountWithDetails(localPlayerId: string): DismountResult | null {
    const animal = this.getActiveMount();
    this.activeMountId = null;
    this.activeSeatIndex = -1;
    this.verticalVel = 0;
    this.grounded = true;
    this.mountBlendTimer = 0;
    if (!animal) return null;

    animal.altitude = 0;
    animal.locomotionCtrl.jumpPhase = 'none';
    animal.locomotionCtrl.landingCompression = 0;

    const release = animal.releaseSeat(localPlayerId);
    if (animal.getOccupiedSeatCount() === 0) {
      animal.behaviorState =
        animal.leaderPlayerId || animal.caravanLeaderAnimalId ? 'led' : 'idle';
      animal.velocity.set(0, 0, 0);
      animal.turnRate = 0;
    } else {
      animal.behaviorState = 'mounted';
    }
    animal.syncEquipmentToRig();

    return {
      animal,
      exitPos: this.computeSafeDismountPosition(animal, release.prevSeatIndex),
      prevSeatIndex: release.prevSeatIndex,
      promotedDriverId: release.promotedDriverId,
    };
  }

  public dismount(localPlayerId: string): THREE.Vector3 | null {
    const res = this.dismountWithDetails(localPlayerId);
    return res ? res.exitPos : null;
  }

  public computeSafeDismountPosition(animal: Animal, seatIndex = 0): THREE.Vector3 {
    const def = getAnimalDefinition(animal.species);
    const profile = getAnimalLocomotionProfile(animal.species);
    const colProfile = animal.getCollisionProfile(_mountProfileScratch);
    const sideDist = Math.max(
      1.25,
      def.mountOffset.dismountSideOffset * animal.scale,
      colProfile.bodyRadius + 0.65,
    );
    const baseRight = profile.mountingSide === 'right';
    const preferRight = seatIndex > 0 ? !baseRight : baseRight;

    const safe = findSafeExitPosition({
      originX: animal.position.x,
      originY: animal.position.y,
      originZ: animal.position.z,
      yaw: animal.yaw,
      sideDist,
      preferRight,
      rearDist: Math.max(1.35, -colProfile.rearOffset + 0.9),
      frontDist: Math.max(1.35, colProfile.frontOffset + 0.95),
      queryCollidersNear: this.callbacks.queryCollidersNear,
      dynamicBoxes: this.callbacks.getDynamicCartObstacles?.(),
      dynamicCircles: this.callbacks.getDynamicAnimalObstacles?.(),
      out: _exitPosScratch,
    });
    return new THREE.Vector3(safe.x, safe.y, safe.z);
  }

  public stepMountedRiding(
    dt: number,
    input: UnifiedPlayerInput,
    cameraYaw: number,
    pullTeamCount = 1,
    cartLoadFraction = 0,
    localPlayerId?: string,
    elapsedTime?: number,
  ): MountedSeatPose | null {
    const animal = this.getActiveMount();
    if (!animal) return null;

    const clampedDt = Math.min(0.08, Math.max(0.001, dt));
    this.elapsedAccum =
      elapsedTime !== undefined && Number.isFinite(elapsedTime)
        ? elapsedTime
        : this.elapsedAccum + clampedDt;
    if (this.mountBlendTimer > 0) {
      this.mountBlendTimer = Math.max(0, this.mountBlendTimer - clampedDt);
    }
    const mountBlend = 1 - Math.min(1, this.mountBlendTimer / 0.22);

    const resolvedSeatIndex = localPlayerId
      ? animal.getPlayerSeatIndex(localPlayerId)
      : this.activeSeatIndex;
    const seatIndex =
      resolvedSeatIndex >= 0
        ? resolvedSeatIndex
        : this.activeSeatIndex >= 0
          ? this.activeSeatIndex
          : 0;
    this.activeSeatIndex = seatIndex;
    const role: MountSeatRole = seatIndex === 0 ? 'driver' : 'passenger';
    const seatLayout = getAnimalSeatLayout(animal.species, seatIndex);
    const def = getAnimalDefinition(animal.species);
    const profile = getAnimalLocomotionProfile(animal.species);

    // Passenger Seat (>= 1) or rider on a caravan follower passively rides while lead steers caravan
    const isCaravanFollowerMount = animal.caravanLeaderAnimalId !== null;
    if (role === 'passenger' || isCaravanFollowerMount) {
      const pColliders = this.callbacks.queryCollidersNear(animal.position.x, animal.position.z);
      animal.syncTransportVisuals(clampedDt, this.elapsedAccum, pColliders, cartLoadFraction, 'near');
      animal.getSeatWorldPosition(seatIndex, _saddleVec);
      const horizSpeed = Math.hypot(animal.velocity.x, animal.velocity.z);
      const gSurf = groundHeightAt(animal.position.x, animal.position.z);
      const inWater = animal.position.y < WATER_LEVEL - 0.14 || gSurf < WATER_LEVEL - 0.45;
      if (
        (animal.species === 'camel' || animal.species === 'dromedary') &&
        animal.rig &&
        (animal.altitude <= 0.1 || inWater)
      ) {
        const camelStep = animal.rig.consumePendingStepEvent();
        if (camelStep !== null && horizSpeed > 0.25) {
          this.callbacks.onMountStep?.(animal, camelStep !== 'walk', inWater);
        }
      }
      return {
        seatIndex,
        role,
        seatX: _saddleVec.x,
        seatY: _saddleVec.y - 0.64,
        seatZ: _saddleVec.z,
        seatYaw: animal.yaw,
        speed: horizSpeed,
        sprinting: horizSpeed > def.runSpeed * 1.15,
        inWater,
        grounded: animal.altitude <= 0.1,
        verticalVel: 0,
        straddleAngle: seatLayout.straddleAngle,
        hipPitch: seatLayout.riderHipPitch,
        kneePitch: seatLayout.riderKneePitch,
        spineLean: seatLayout.riderSpineLean,
        lateralHipSpread: seatLayout.playerBodyOffset.lateralHipSpread * animal.scale,
        seatRotationX: seatLayout.seatRotation.x,
        cameraEyeLift: seatLayout.firstPersonEyeLift * animal.scale - 1.55,
        cameraDistanceFactor: seatLayout.cameraDistanceFactor,
        mountPitch: animal.locomotionCtrl.terrainPitch,
        mountRoll: animal.locomotionCtrl.terrainRoll,
        mountTurnRate: animal.locomotionCtrl.visualTurnRate,
        landingCompression: animal.locomotionCtrl.landingCompression,
        mountBlend,
        isCaravanFollower: isCaravanFollowerMount,
      };
    }

    animal.isRemotelyDrivenMount = false;

    // Camera-relative movement direction
    _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    _moveDir
      .set(0, 0, 0)
      .addScaledVector(_forward, input.moveY)
      .addScaledVector(_right, input.moveX);

    const analogMag = Math.min(1, _moveDir.length());
    const hasMove = analogMag > 0.04;
    if (hasMove) _moveDir.normalize();

    const nearColliders = this.callbacks.queryCollidersNear(animal.position.x, animal.position.z);
    const groundNow = groundHeightAt(animal.position.x, animal.position.z);
    const bridgeNow = sampleWalkableBridgeHeight(
      animal.position.x,
      animal.position.z,
      animal.position.y,
      nearColliders,
    );
    const surfNow = bridgeNow !== null ? Math.max(groundNow, bridgeNow) : groundNow;
    const slopeNow = bridgeNow !== null ? 0 : groundSlopeAt(animal.position.x, animal.position.z);
    const waterDepth = Math.max(0, WATER_LEVEL - surfNow);
    const inWater = animal.hasCapability('swimmable') && waterDepth > 0.55;

    const packKg = computeCargoWeightKg(animal.packInventory, this.callbacks.getCategory);
    const packMax = Math.max(1, animal.getMaxCargoKg());
    const packFraction = animal.getMaxCargoKg() > 0 ? Math.min(1, packKg / packMax) : 0;

    const isPullingCart = animal.cartId !== null;
    const staminaRes = stepAnimalStamina({
      species: animal.species,
      staminaState: animal.staminaState,
      dt: clampedDt,
      isMoving: hasMove,
      wantsSprint: Boolean(input.sprint),
      isPullingCart,
      cartLoadFraction,
      packLoadFraction: packFraction,
      hasRider: true,
      inWater,
      slope: slopeNow,
      pullSupportCount: pullTeamCount,
      infiniteStamina: this.infiniteStamina,
    });

    if (staminaRes.justExhausted) {
      this.callbacks.onAnimalExhausted?.(animal);
    }

    // Slope speed factor along mount heading
    sampleTerrainAlignment(
      animal.position.x,
      animal.position.z,
      animal.yaw,
      Math.max(0.55, animal.traits.bodyRadius * 1.15),
      Math.max(0.32, animal.traits.bodyRadius * 0.65),
      surfNow,
      !this.grounded,
      inWater,
      false,
      nearColliders,
      _mountAlignSample,
    );
    const slopeSpeedMult =
      _mountAlignSample.aheadSlope > 0.05
        ? THREE.MathUtils.lerp(
            1,
            profile.gaitProfile.uphillFactor,
            Math.min(1, _mountAlignSample.aheadSlope / 0.6),
          )
        : _mountAlignSample.aheadSlope < -0.05
          ? THREE.MathUtils.lerp(
              1,
              profile.gaitProfile.downhillFactor,
              Math.min(1, -_mountAlignSample.aheadSlope / 0.6),
            )
          : 1.0;

    const colProfile = animal.getCollisionProfile(_mountProfileScratch);
    const dynCarts = this.callbacks.getDynamicCartObstacles?.();
    const dynAnimals = this.callbacks.getDynamicAnimalObstacles?.();

    // Saddle slightly smooths turning & rider control feel
    const saddleTurnBonus = animal.hasSaddle ? 1.15 : 0.9;
    const saddleSpeedBonus = animal.hasSaddle ? 1.04 : 0.96;

    if (hasMove) {
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      const diff = normalizeAngle(targetYaw - animal.yaw);
      const airTurnMult = this.grounded ? 1.0 : 0.42;
      const maxTurn = staminaRes.effectiveTurnSpeed * saddleTurnBonus * airTurnMult * clampedDt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 8)));
      const proposedYaw = normalizeAngle(animal.yaw + appliedTurn);
      const safeYaw = resolveYawStepWithColliders(
        animal.position,
        animal.yaw,
        proposedYaw,
        colProfile,
        nearColliders,
        dynCarts,
        animal.id,
        CollisionLayer.RIDEABLE_ANIMAL,
      );
      const actualDeltaYaw = normalizeAngle(safeYaw - animal.yaw);
      animal.yaw = safeYaw;
      animal.turnRate = actualDeltaYaw / clampedDt;

      // Move aligned with facing direction for weighted horseback inertia
      const desiredSpeed =
        staminaRes.effectiveSpeed *
        saddleSpeedBonus *
        slopeSpeedMult *
        analogMag *
        (Math.abs(diff) > 1.35 ? 0.45 : 1.0);
      const fx = Math.sin(animal.yaw);
      const fz = Math.cos(animal.yaw);
      const blend = 1 - Math.exp(-staminaRes.effectiveAcceleration * clampedDt);
      animal.velocity.x += (fx * desiredSpeed - animal.velocity.x) * blend;
      animal.velocity.z += (fz * desiredSpeed - animal.velocity.z) * blend;
    } else {
      animal.turnRate = THREE.MathUtils.damp(animal.turnRate, 0, 10, clampedDt);
      const decel = 1 - Math.exp(-profile.deceleration * clampedDt);
      animal.velocity.x += (0 - animal.velocity.x) * decel;
      animal.velocity.z += (0 - animal.velocity.z) * decel;
      if (Math.hypot(animal.velocity.x, animal.velocity.z) < 0.05) {
        animal.velocity.x = 0;
        animal.velocity.z = 0;
      }
    }

    animal.locomotionCtrl.visualTurnRate = THREE.MathUtils.damp(
      animal.locomotionCtrl.visualTurnRate,
      animal.turnRate,
      10,
      clampedDt,
    );

    // Jumping with 6-stage animation linkage
    const hasJumpStamina =
      this.infiniteStamina ||
      (!animal.staminaState.exhausted && animal.staminaState.stamina >= 8);
    if (
      input.jump &&
      this.grounded &&
      !inWater &&
      def.canJump &&
      hasJumpStamina &&
      animal.locomotionCtrl.jumpCooldownTimer <= 0
    ) {
      this.verticalVel = def.jumpStrength;
      this.grounded = false;
      triggerAnimalJump(animal.locomotionCtrl, profile, def.jumpStrength, true);
      animal.locomotionCtrl.jumpPhase = 'takeoff';
      animal.locomotionCtrl.jumpTimer = 0;
      animal.locomotionCtrl.jumpVerticalVel = def.jumpStrength;
      if (!this.infiniteStamina) {
        animal.staminaState.stamina = Math.max(0, animal.staminaState.stamina - 6);
      }
      this.callbacks.onMountJump?.(animal);
    }

    // Swept substepped horizontal movement with multi-circle capsule, sphere rock, building & cart collision
    const moveRes = moveBodySubstepped(
      animal.position,
      animal.velocity.x * clampedDt,
      animal.velocity.z * clampedDt,
      animal.yaw,
      animal.velocity,
      colProfile,
      {
        queryCollidersNear: this.callbacks.queryCollidersNear,
        maxSlope: def.maxSlope,
        swimmable: animal.hasCapability('swimmable'),
        maxWaterDepth: 0.95,
        layer: CollisionLayer.RIDEABLE_ANIMAL,
        selfId: animal.id,
        lod: 'high',
        dynamicBoxes: dynCarts,
        dynamicCircles: dynAnimals,
        contactLog: this.callbacks.debugContactOut,
      },
    );
    if (moveRes.hitTerrainLimit) {
      animal.velocity.x *= 0.25;
      animal.velocity.z *= 0.25;
    }

    // Keep within playable boundary
    const distOrigin = Math.hypot(animal.position.x, animal.position.z);
    if (distOrigin > PLAYABLE_RADIUS - 2) {
      const r = (PLAYABLE_RADIUS - 2) / distOrigin;
      animal.position.x *= r;
      animal.position.z *= r;
    }

    // Vertical integration & water buoyancy
    const postColliders = this.callbacks.queryCollidersNear(animal.position.x, animal.position.z);
    const postGround = groundHeightAt(animal.position.x, animal.position.z);
    const postBridge = sampleWalkableBridgeHeight(
      animal.position.x,
      animal.position.z,
      animal.position.y,
      postColliders,
    );
    const postSurf = postBridge !== null ? Math.max(postGround, postBridge) : postGround;
    const postDepth = Math.max(0, WATER_LEVEL - postSurf);
    const swimSurfaceY = WATER_LEVEL - 0.55 * animal.scale;

    if (animal.hasCapability('swimmable') && postDepth > 0.62) {
      animal.blackboard.inWater = true;
      animal.blackboard.airborne = false;
      this.swimEnterLock = true;
      const targetWaterY = Math.max(postSurf, swimSurfaceY);
      this.verticalVel = 0;
      animal.position.y = THREE.MathUtils.damp(animal.position.y, targetWaterY, 10, clampedDt);
      animal.altitude = 0;
      this.grounded = false;
      animal.locomotionCtrl.jumpPhase = 'none';
      animal.locomotionCtrl.landingCompression = THREE.MathUtils.damp(
        animal.locomotionCtrl.landingCompression,
        0,
        12,
        clampedDt,
      );
    } else {
      if (this.swimEnterLock && postDepth <= 0.62) {
        this.swimEnterLock = false;
      }
      animal.blackboard.inWater = postDepth > 0.14;
      if (!this.grounded) {
        this.verticalVel -= 24.5 * clampedDt;
        const nextY = animal.position.y + this.verticalVel * clampedDt;
        if (nextY <= postSurf) {
          animal.position.y = postSurf;
          animal.altitude = 0;
          if (this.verticalVel < -4.5) {
            this.callbacks.onMountLand?.(animal, postDepth > 0.14);
          }
          const impactComp = Math.min(0.4, Math.abs(this.verticalVel) / 14);
          animal.locomotionCtrl.jumpPhase = 'landing';
          animal.locomotionCtrl.jumpTimer = 0.09;
          animal.locomotionCtrl.landingCompression = Math.max(
            animal.locomotionCtrl.landingCompression,
            impactComp,
          );
          animal.locomotionCtrl.jumpCooldownTimer = profile.jumpCooldown;
          animal.locomotionCtrl.jumpVerticalVel = 0;
          this.verticalVel = 0;
          this.grounded = true;
          animal.blackboard.airborne = false;
        } else {
          animal.position.y = nextY;
          animal.altitude = Math.max(0, nextY - postSurf);
          animal.blackboard.airborne = true;
          animal.locomotionCtrl.jumpVerticalVel = this.verticalVel;
          animal.locomotionCtrl.jumpPhase =
            this.verticalVel > 1.2 ? 'airborne' : 'descent';
        }
      } else {
        animal.position.y = THREE.MathUtils.damp(animal.position.y, postSurf, 22, clampedDt);
        animal.altitude = 0;
        animal.blackboard.airborne = false;
        // Advance landing/recovery cushion cleanly after touchdown
        const jumpRes = stepJumpStateMachine(animal.locomotionCtrl, profile, 0, clampedDt, 24.5);
        animal.locomotionCtrl.landingCompression = jumpRes.groundedNow
          ? animal.locomotionCtrl.landingCompression
          : 0;
      }
    }

    animal.behaviorState = animal.staminaState.exhausted ? 'exhausted' : 'mounted';

    // Hoof / step audio cadence (non-horse mounts keep existing distance cadence; horses use AnimalRig phase below)
    const horizSpeed = Math.hypot(animal.velocity.x, animal.velocity.z);
    const isCamel = animal.species === 'camel' || animal.species === 'dromedary';
    if (animal.species !== 'horse' && !isCamel && horizSpeed > 0.9 && (this.grounded || animal.blackboard.inWater)) {
      this.stepAccum += horizSpeed * clampedDt;
      const stride = (1.65 * animal.scale) / (staminaRes.canSprint ? 1.25 : 1.0);
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        this.callbacks.onMountStep?.(animal, staminaRes.canSprint, animal.blackboard.inWater);
      }
    }

    // Synchronize animal rig BEFORE computing seat world position (zero 1-frame saddle lag!)
    animal.syncTransportVisuals(clampedDt, this.elapsedAccum, postColliders, cartLoadFraction, 'near');

    if (animal.species === 'horse' && (this.grounded || animal.blackboard.inWater)) {
      if (animal.rig) {
        const horseStep = animal.rig.consumePendingStepEvent();
        if (horseStep !== null && horizSpeed > 0.25) {
          this.callbacks.onMountStep?.(
            animal,
            horseStep === 'gallop',
            animal.blackboard.inWater,
          );
        }
      } else if (horizSpeed > 0.9) {
        this.stepAccum += horizSpeed * clampedDt;
        const stride = 2.35 * animal.scale;
        if (this.stepAccum >= stride) {
          this.stepAccum %= stride;
          this.callbacks.onMountStep?.(animal, staminaRes.canSprint, animal.blackboard.inWater);
        }
      }
    }
    if (isCamel && (this.grounded || animal.blackboard.inWater)) {
      if (animal.rig) {
        const camelStep = animal.rig.consumePendingStepEvent();
        if (camelStep !== null && horizSpeed > 0.25) {
          this.callbacks.onMountStep?.(
            animal,
            camelStep !== 'walk',
            animal.blackboard.inWater,
          );
        }
      } else if (horizSpeed > 0.9) {
        this.stepAccum += horizSpeed * clampedDt;
        const stride = 1.2 * animal.scale;
        if (this.stepAccum >= stride) {
          this.stepAccum %= stride;
          this.callbacks.onMountStep?.(animal, staminaRes.canSprint, animal.blackboard.inWater);
        }
      }
    }

    // Compute exact rider seat point from rig anchor or AnimalDefinition mountOffset
    animal.getSeatWorldPosition(seatIndex, _saddleVec);

    // Offset rider character root downward by torso/hip height (0.64) so rider pelvis sits squarely on saddle
    const seatRootY = _saddleVec.y - 0.64;

    return {
      seatIndex,
      role,
      seatX: _saddleVec.x,
      seatY: seatRootY,
      seatZ: _saddleVec.z,
      seatYaw: animal.yaw,
      speed: horizSpeed,
      sprinting: staminaRes.canSprint,
      inWater: animal.blackboard.inWater,
      grounded: this.grounded,
      verticalVel: this.verticalVel,
      straddleAngle: seatLayout.straddleAngle,
      hipPitch: seatLayout.riderHipPitch,
      kneePitch: seatLayout.riderKneePitch,
      spineLean: seatLayout.riderSpineLean,
      lateralHipSpread: seatLayout.playerBodyOffset.lateralHipSpread * animal.scale,
      seatRotationX: seatLayout.seatRotation.x,
      cameraEyeLift: seatLayout.firstPersonEyeLift * animal.scale - 1.55,
      cameraDistanceFactor: seatLayout.cameraDistanceFactor,
      mountPitch: animal.locomotionCtrl.terrainPitch,
      mountRoll: animal.locomotionCtrl.terrainRoll,
      mountTurnRate: animal.locomotionCtrl.visualTurnRate,
      landingCompression: animal.locomotionCtrl.landingCompression,
      mountBlend,
      isCaravanFollower: false,
    };
  }

  public resyncMountedSeatPose(localPlayerId?: string): {
    seatX: number;
    seatY: number;
    seatZ: number;
    seatYaw: number;
    speed: number;
    mountPitch: number;
    mountRoll: number;
    mountTurnRate: number;
  } | null {
    const animal = this.getActiveMount();
    if (!animal) return null;
    const idx = localPlayerId ? animal.getPlayerSeatIndex(localPlayerId) : this.activeSeatIndex;
    const seatIndex = idx >= 0 ? idx : Math.max(0, this.activeSeatIndex);
    animal.getSeatWorldPosition(seatIndex, _saddleVec);
    return {
      seatX: _saddleVec.x,
      seatY: _saddleVec.y - 0.64,
      seatZ: _saddleVec.z,
      seatYaw: animal.yaw,
      speed: Math.hypot(animal.velocity.x, animal.velocity.z),
      mountPitch: animal.locomotionCtrl.terrainPitch,
      mountRoll: animal.locomotionCtrl.terrainRoll,
      mountTurnRate: animal.locomotionCtrl.visualTurnRate,
    };
  }
}
