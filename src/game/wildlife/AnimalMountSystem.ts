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

export type MountSeatRole = 'driver' | 'passenger';

export interface MountSystemCallbacks {
  queryCollidersNear: (x: number, z: number) => WorldCollider[];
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
  spineLean: number;
  cameraEyeLift: number;
  cameraDistanceFactor: number;
  mountPitch: number;
  mountRoll: number;
  mountTurnRate: number;
  landingCompression: number;
  mountBlend: number;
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

  constructor(wildlife: WildlifeManager, callbacks: MountSystemCallbacks) {
    this.wildlife = wildlife;
    this.callbacks = callbacks;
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
      !animal.hasCapability('canRide') &&
      (!animal.hasCapability('rideable') || !animal.hasCapability('canCarryPlayer'))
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
        !animal.hasCapability('canRide') &&
        (!animal.hasCapability('rideable') || !animal.hasCapability('canCarryPlayer'))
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

    // Release leash if local player was leading this mount or took the driver seat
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
    if (assignRes.seatIndex === 0) {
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

  public restoreMountedAnimalId(animalId: string | null, localPlayerId: string): void {
    this.mountBlendTimer = 0;
    if (!animalId) {
      this.activeMountId = null;
      this.activeSeatIndex = -1;
      return;
    }
    const a = this.wildlife.getAnimalById(animalId);
    if (a && !a.isDead && a.hasCapability('rideable')) {
      const assigned = a.assignSeat(localPlayerId, 0);
      if (assigned.ok) {
        a.behaviorState = 'mounted';
        this.activeMountId = a.id;
        this.activeSeatIndex = assigned.seatIndex;
        this.grounded = true;
        this.verticalVel = 0;
        return;
      }
    }
    this.activeMountId = null;
    this.activeSeatIndex = -1;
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
      animal.behaviorState = animal.leaderPlayerId ? 'led' : 'idle';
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
    const sideDist = Math.max(1.25, def.mountOffset.dismountSideOffset * animal.scale);
    const rightX = Math.cos(animal.yaw);
    const rightZ = -Math.sin(animal.yaw);
    const backX = -Math.sin(animal.yaw);
    const backZ = -Math.cos(animal.yaw);
    const baseRight = profile.mountingSide === 'right';
    const preferRight = seatIndex > 0 ? !baseRight : baseRight;

    const candidates: Array<[number, number]> = preferRight
      ? [
          [rightX * sideDist, rightZ * sideDist],
          [-rightX * sideDist, -rightZ * sideDist],
          [backX * (sideDist + 0.45), backZ * (sideDist + 0.45)],
          [-backX * (sideDist + 0.35), -backZ * (sideDist + 0.35)],
        ]
      : [
          [-rightX * sideDist, -rightZ * sideDist],
          [rightX * sideDist, rightZ * sideDist],
          [backX * (sideDist + 0.35), backZ * (sideDist + 0.35)],
          [-backX * (sideDist + 0.35), -backZ * (sideDist + 0.35)],
        ];

    // First pass: prefer dry, walkable spots clear of obstacles and water
    for (let allowWaterPass = 0; allowWaterPass < 2; allowWaterPass++) {
      for (let i = 0; i < candidates.length; i++) {
        const cx = animal.position.x + candidates[i][0];
        const cz = animal.position.z + candidates[i][1];
        if (Math.hypot(cx, cz) > PLAYABLE_RADIUS - 2) continue;
        const gY = groundHeightAt(cx, cz);
        const bY = sampleWalkableBridgeHeight(
          cx,
          cz,
          animal.position.y,
          this.callbacks.queryCollidersNear(cx, cz),
        );
        const surfY = bY !== null ? Math.max(gY, bY) : gY;
        if (allowWaterPass === 0 && surfY < WATER_LEVEL - 0.32 && bY === null) continue;
        const slope = groundSlopeAt(cx, cz);
        if (slope > 0.85 && bY === null) continue;
        if (this.isPointInsideObstacle(cx, surfY + 0.4, cz)) continue;
        return new THREE.Vector3(cx, surfY, cz);
      }
    }

    const gFallback = groundHeightAt(animal.position.x, animal.position.z);
    return new THREE.Vector3(animal.position.x, Math.max(gFallback, animal.position.y), animal.position.z);
  }

  private isPointInsideObstacle(x: number, y: number, z: number): boolean {
    const colliders = this.callbacks.queryCollidersNear(x, z);
    const r = 0.45;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind === 'cylinder') {
        if (y >= c.maxY || y + 1.6 <= c.minY) continue;
        const dx = x - c.x;
        const dz = z - c.z;
        if (dx * dx + dz * dz < (c.radius + r) * (c.radius + r)) return true;
      } else if (c.kind === 'box') {
        if (c.walkableTop || c.tag === 'floor') continue;
        if (y >= c.maxY || y + 1.6 <= c.minY) continue;
        const cos = Math.cos(c.yaw);
        const sin = Math.sin(c.yaw);
        const dx = x - c.x;
        const dz = z - c.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) < c.halfW + r && Math.abs(lz) < c.halfD + r) return true;
      }
    }
    return false;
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

    // Passenger Seat (>= 1) never steers, accelerates, or drains mount stamina: passively rides behind driver
    if (role === 'passenger') {
      const pColliders = this.callbacks.queryCollidersNear(animal.position.x, animal.position.z);
      animal.syncTransportVisuals(clampedDt, this.elapsedAccum, pColliders, cartLoadFraction, 'near');
      animal.getSeatWorldPosition(seatIndex, _saddleVec);
      const horizSpeed = Math.hypot(animal.velocity.x, animal.velocity.z);
      const gSurf = groundHeightAt(animal.position.x, animal.position.z);
      const inWater = animal.position.y < WATER_LEVEL - 0.14 || gSurf < WATER_LEVEL - 0.45;
      return {
        seatIndex,
        role,
        seatX: _saddleVec.x,
        seatY: _saddleVec.y - 0.62,
        seatZ: _saddleVec.z,
        seatYaw: animal.yaw,
        speed: horizSpeed,
        sprinting: horizSpeed > def.runSpeed * 1.15,
        inWater,
        grounded: animal.altitude <= 0.1,
        verticalVel: 0,
        straddleAngle: seatLayout.straddleAngle,
        hipPitch: seatLayout.riderHipPitch,
        spineLean: seatLayout.riderSpineLean,
        cameraEyeLift: seatLayout.firstPersonEyeLift * animal.scale - 1.55,
        cameraDistanceFactor: seatLayout.cameraDistanceFactor,
        mountPitch: animal.locomotionCtrl.terrainPitch,
        mountRoll: animal.locomotionCtrl.terrainRoll,
        mountTurnRate: animal.locomotionCtrl.visualTurnRate,
        landingCompression: animal.locomotionCtrl.landingCompression,
        mountBlend,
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

    // Saddle slightly smooths turning & rider control feel
    const saddleTurnBonus = animal.hasSaddle ? 1.15 : 0.9;
    const saddleSpeedBonus = animal.hasSaddle ? 1.04 : 0.96;

    if (hasMove) {
      const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
      const diff = normalizeAngle(targetYaw - animal.yaw);
      const airTurnMult = this.grounded ? 1.0 : 0.42;
      const maxTurn = staminaRes.effectiveTurnSpeed * saddleTurnBonus * airTurnMult * clampedDt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 8)));
      animal.yaw = normalizeAngle(animal.yaw + appliedTurn);
      animal.turnRate = appliedTurn / clampedDt;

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
    if (
      input.jump &&
      this.grounded &&
      !inWater &&
      def.canJump &&
      !animal.staminaState.exhausted &&
      animal.staminaState.stamina >= 8 &&
      animal.locomotionCtrl.jumpCooldownTimer <= 0
    ) {
      this.verticalVel = def.jumpStrength;
      this.grounded = false;
      triggerAnimalJump(animal.locomotionCtrl, profile, def.jumpStrength, true);
      animal.locomotionCtrl.jumpPhase = 'takeoff';
      animal.locomotionCtrl.jumpTimer = 0;
      animal.locomotionCtrl.jumpVerticalVel = def.jumpStrength;
      animal.staminaState.stamina = Math.max(0, animal.staminaState.stamina - 6);
      this.callbacks.onMountJump?.(animal);
    }

    // Integrate horizontal motion with terrain, water & obstacle safety
    const candX = animal.position.x + animal.velocity.x * clampedDt;
    const candZ = animal.position.z + animal.velocity.z * clampedDt;
    const candGround = groundHeightAt(candX, candZ);
    const candBridge = sampleWalkableBridgeHeight(
      candX,
      candZ,
      animal.position.y,
      this.callbacks.queryCollidersNear(candX, candZ),
    );
    const candSurf = candBridge !== null ? Math.max(candGround, candBridge) : candGround;
    const candSlope = candBridge !== null ? 0 : groundSlopeAt(candX, candZ);
    const candDepth = Math.max(0, WATER_LEVEL - candSurf);

    const slopeBlocked = candSlope > def.maxSlope && candSurf > animal.position.y + 0.35;
    const waterBlocked = !animal.hasCapability('swimmable') && candDepth > 0.95;

    if (!slopeBlocked && !waterBlocked) {
      animal.position.x = candX;
      animal.position.z = candZ;
    } else {
      animal.velocity.x *= 0.25;
      animal.velocity.z *= 0.25;
    }

    // Resolve cylinder/box world colliders cleanly
    this.resolveMountColliders(animal);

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

    // Hoof / step audio cadence
    const horizSpeed = Math.hypot(animal.velocity.x, animal.velocity.z);
    if (horizSpeed > 0.9 && (this.grounded || animal.blackboard.inWater)) {
      this.stepAccum += horizSpeed * clampedDt;
      const stride = (1.65 * animal.scale) / (staminaRes.canSprint ? 1.25 : 1.0);
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        this.callbacks.onMountStep?.(animal, staminaRes.canSprint, animal.blackboard.inWater);
      }
    }

    // Synchronize animal rig BEFORE computing seat world position (zero 1-frame saddle lag!)
    animal.syncTransportVisuals(clampedDt, this.elapsedAccum, postColliders, cartLoadFraction, 'near');

    // Compute exact rider seat point from rig anchor or AnimalDefinition mountOffset
    animal.getSeatWorldPosition(seatIndex, _saddleVec);

    // Offset rider character root downward by torso/hip height (~0.62) so rider pelvis sits squarely on saddle
    const seatRootY = _saddleVec.y - 0.62;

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
      spineLean: seatLayout.riderSpineLean,
      cameraEyeLift: seatLayout.firstPersonEyeLift * animal.scale - 1.55,
      cameraDistanceFactor: seatLayout.cameraDistanceFactor,
      mountPitch: animal.locomotionCtrl.terrainPitch,
      mountRoll: animal.locomotionCtrl.terrainRoll,
      mountTurnRate: animal.locomotionCtrl.visualTurnRate,
      landingCompression: animal.locomotionCtrl.landingCompression,
      mountBlend,
    };
  }

  private resolveMountColliders(animal: Animal): void {
    const rad = Math.max(0.55, animal.traits.bodyRadius * animal.scale * 0.85);
    const colliders = this.callbacks.queryCollidersNear(animal.position.x, animal.position.z);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind === 'cylinder') {
        if (animal.position.y >= c.maxY - 0.1 || animal.position.y + 1.8 <= c.minY) continue;
        const dx = animal.position.x - c.x;
        const dz = animal.position.z - c.z;
        const minSep = c.radius + rad;
        const dSq = dx * dx + dz * dz;
        if (dSq < minSep * minSep && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const push = minSep - d + 0.01;
          animal.position.x += (dx / d) * push;
          animal.position.z += (dz / d) * push;
        }
      } else if (c.kind === 'box') {
        if (c.walkableTop || c.tag === 'floor' || c.tag === 'roof') continue;
        if (animal.position.y >= c.maxY - 0.1 || animal.position.y + 1.8 <= c.minY) continue;
        const dx = animal.position.x - c.x;
        const dz = animal.position.z - c.z;
        const cos = Math.cos(c.yaw);
        const sin = Math.sin(c.yaw);
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        if (Math.abs(lx) >= c.halfW + rad || Math.abs(lz) >= c.halfD + rad) continue;
        const cx = Math.max(-c.halfW, Math.min(c.halfW, lx));
        const cz = Math.max(-c.halfD, Math.min(c.halfD, lz));
        const ox = lx - cx;
        const oz = lz - cz;
        const dSq = ox * ox + oz * oz;
        if (dSq < rad * rad && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = rad - d + 0.01;
          const plx = (ox / d) * push;
          const plz = (oz / d) * push;
          animal.position.x += plx * cos + plz * sin;
          animal.position.z += -plx * sin + plz * cos;
        }
      }
    }
  }
}
