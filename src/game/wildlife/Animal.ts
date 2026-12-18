import * as THREE from 'three';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import {
  findNearestValidLand,
  isWater,
} from '../world/WorldPlacementValidator';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import type { WorldEntitySnapshot } from '../../../shared/multiplayerProtocol';
import { sanitizePersistedAnimalName } from '../../../shared/animalNaming';
import {
  canAnimalBeFed,
  getAnimalCollisionProfile,
  getAnimalDefinition,
  getAnimalLocomotionProfile,
  getAnimalRiderCapacity,
  getAnimalSeatLayout,
  isFoodCompatibleForAnimal,
} from './AnimalDefinitions';
import {
  CollisionLayer,
  computePhysicsLodTier,
  depenetrateBodyFromWorld,
  isCapsuleBlocked,
  moveBodySubstepped,
  resolveOrientedBodyColliders,
  resolveYawStepWithColliders,
  type DynamicBoxObstacle,
} from '../physics/CollisionWorld';
import {
  type AnimalLocomotionController,
  BreadcrumbTrail,
  type GroundSurfaceSample,
  type ShorelineDrinkSpotResult,
  type SteeredDirectionResult,
  type TerrainAlignmentSample,
  computeSteeredDirection,
  createAnimalLocomotionController,
  findShorelineDrinkSpot,
  hasClearPathForAnimal,
  isAnimalDiagnosticsEnabled,
  recordAnimalDiagnosticEvent,
  resolveAnimalAnimationState,
  sampleAnimalGroundSurface,
  sampleTerrainAlignment,
  stepJumpStateMachine,
  stepLocomotionSpeedAndTurns,
  syncMotionTelemetry,
  triggerAnimalJump,
} from './AnimalLocomotion';
import {
  applyFeedingStaminaBoost,
  createInitialAnimalStamina,
  stepAnimalStamina,
  type AnimalStaminaState,
} from './AnimalStaminaSystem';
import type { AnimalRig } from './AnimalRig';
import type { WorldCollider } from '../types';
import type {
  AnimalAgeStage,
  AnimalAnimationLodTier,
  AnimalBehaviorState,
  AnimalBlackboard,
  AnimalCapability,
  AnimalCollisionProfile,
  AnimalConfig,
  AnimalDiet,
  AnimalGender,
  AnimalIdleSubBehavior,
  AnimalMotionTelemetry,
  AnimalOwnershipState,
  AnimalSpecies,
  AnimalTraits,
  CompanionCommandMode,
  CompanionGuardAnchor,
  CompanionPriorCommand,
  CompanionTargetKind,
  LeashSourceType,
  NearbyAnimalEntry,
  WildlifeTickContext,
} from './wildlifeTypes';

export interface AnimalPackSlot {
  itemId: string;
  quantity: number;
}

const _nearbyScratch: NearbyAnimalEntry[] = [];
const _terrainSampleScratch: TerrainAlignmentSample = {
  groundY: 0,
  pitch: 0,
  roll: 0,
  aheadSlope: 0,
};
const _steerScratch: SteeredDirectionResult = {
  dirX: 0,
  dirZ: 1,
  blocked: false,
};
const _shoreScratch: ShorelineDrinkSpotResult = {
  found: false,
  landX: 0,
  landZ: 0,
  faceYaw: 0,
};
const _groundSurfaceScratch: GroundSurfaceSample = {
  groundY: 0,
  onBridge: false,
  slope: 0,
};
const _animalProfileScratch: AnimalCollisionProfile = {
  bodyRadius: 0.4,
  halfLength: 0.7,
  frontOffset: 0.4,
  rearOffset: -0.4,
  bodyHeight: 1.4,
  harnessClearanceZ: 0.75,
};
const _animalVelScratch = { x: 0, z: 0 };
const IDLE_VARIATION_POOL: readonly AnimalIdleSubBehavior[] = [
  'stand',
  'breathe',
  'look_around',
  'head_tilt',
  'ear_twitch',
  'tail_swish',
  'weight_shift',
  'grazing_step',
  'rest',
];

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return normalizeAngle(current + diff * (1 - Math.exp(-lambda * dt)));
}

export interface AnimalDamageResult {
  damaged: boolean;
  killed: boolean;
  remainingHp: number;
}

/**
 * Base class for all open-world wildlife and livestock species.
 * Encapsulates terrestrial, avian, amphibious, and aquatic movement,
 * passive/neutral/predator temperaments, drinking/resting rhythms, and rig animation sync.
 */
export abstract class Animal {
  public readonly id: string;
  public readonly species: AnimalSpecies;
  public readonly diet: AnimalDiet;
  public readonly traits: AnimalTraits;

  public readonly homeX: number;
  public readonly homeZ: number;
  public readonly baseScale: number;
  public scale: number;
  public readonly variant: number;
  public readonly seedPhase: number;

  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public yaw: number;
  public turnRate = 0;
  public behaviorState: AnimalBehaviorState = 'idle';
  public readonly blackboard: AnimalBlackboard;

  public hp: number;
  public readonly maxHp: number;
  public isDead = false;
  public deathAge = 0;

  // Unified Transport, Taming, Lifecycle, Gear & Stamina State
  public ownershipState: AnimalOwnershipState = 'wild';
  public ownerPlayerId: string | null = null;
  public seatAssignments: Array<string | null> = [];
  public leaderPlayerId: string | null = null;
  public caravanLeaderAnimalId: string | null = null;
  public hasCaravanFollowers = false;
  public tetherAnchorId: string | null = null;
  public tetherSourceType: LeashSourceType | null = null;
  public readonly tetherAnchorPoint = new THREE.Vector3();
  public tetherAnchorRadius = 0;
  public tetherMaxLength = 6.5;
  public cartId: string | null = null;
  public ageStage: AnimalAgeStage = 'adult';
  public gender: AnimalGender = 'male';
  public maturityProgressHours = 0;
  public tameProgress = 0;
  public hasSaddle = false;
  public hasSaddlebags = false;
  public hasHalter = false;
  public hasHarness = false;
  public staminaState: AnimalStaminaState;
  public packInventory: Array<AnimalPackSlot | null> = [];
  public customName?: string;

  // Companion Dog Command & Guarding State
  public companionCommand: CompanionCommandMode = 'none';
  public priorCompanionCommand: CompanionPriorCommand = 'follow';
  public guardAnchor: CompanionGuardAnchor | null = null;
  public guardTargetAnimalId: string | null = null;
  public combatTargetKind: CompanionTargetKind | null = null;
  public combatTargetId: string | null = null;

  public rig: AnimalRig | null = null;
  public altitude = 0;
  public distSqToPlayer = 0;
  public networkRemoteControlled = false;
  public isRemotelyDrivenMount = false;

  private rngState: number;
  private activeAlertTimer = 0;
  private chaseCooldown = 0;
  private aggroPlayerTimer = 0;
  private playerAttackCooldown = 0;
  private companionAttackCooldown = 0;
  private hitFlashTimer = 0;
  private vocalCooldown = 4;
  private steerBiasX = 0;
  private steerBiasZ = 0;
  private steerSidePref = 0;
  private steerSideTimer = 0;
  private ownerTrail: BreadcrumbTrail | null = null;
  private companionFollowingFinalSlot = true;
  private companionGoalX = 0;
  private companionGoalZ = 0;
  private companionStuckTimer = 0;
  private companionStuckAnchorX = 0;
  private companionStuckAnchorZ = 0;
  private remoteTargetX = 0;
  private remoteTargetY = 0;
  private remoteTargetZ = 0;
  private remoteTargetAltitude = 0;
  private remoteTargetYaw = 0;
  private remoteVelX = 0;
  private remoteVelZ = 0;
  private remoteGrounded = true;
  private remoteLastSyncAt = 0;
  private hasRemoteTarget = false;
  private lastKnownWorldHours: number | null = null;
  private drinkFaceYaw: number | null = null;
  private alertLookYaw: number | null = null;
  private pendingFleeFromX = 0;
  private pendingFleeFromZ = 0;
  private herdHeadingSin = 0;
  private herdHeadingCos = 0;
  private hasHerdHeading = false;
  private lastTransportSyncElapsed = -1;
  private lastRigStepElapsed = -1;
  private feedCooldownTimer = 0;
  private rerouteCooldown = 0;
  private stuckWindowTimer = 0;
  private stuckAnchorX = 0;
  private stuckAnchorZ = 0;
  private verticalDropVel = 0;
  private verticalGrounded = true;
  private prevKinematicsY = 0;
  private prevVerticalDeltaSign = 0;
  private verticalSignFlips = 0;
  private verticalOscWindowTimer = 0;
  private eatAudioCooldown = 0;
  private lastObservedBehaviorState: AnimalBehaviorState = 'idle';
  private dogLastBarkState: AnimalBehaviorState | null = null;
  private dogLastAlertTargetKey = '';
  private prevJumpPhase: AnimalLocomotionController['jumpPhase'] = 'none';
  private prevRemoteAirborne = false;
  private lastVerticalGrounded = true;

  public readonly locomotionCtrl: AnimalLocomotionController;
  public readonly motion: AnimalMotionTelemetry;

  protected constructor(config: AnimalConfig, traits: AnimalTraits) {
    this.id = config.id;
    this.species = config.species;
    const def = getAnimalDefinition(config.species);
    this.diet = traits.diet;
    this.traits = {
      ...traits,
      walkSpeed: def.walkSpeed,
      runSpeed: def.runSpeed,
      sprintSpeed: def.sprintSpeed,
      maxSlope: def.maxSlope ?? traits.maxSlope,
      domestic: def.defaultDomestic ?? traits.domestic,
      canFly: def.capabilities.flying,
      canSwim: def.capabilities.swimmable,
    };
    this.maxHp = this.traits.maxHp;
    this.hp = config.dead ? 0 : this.traits.maxHp;
    this.isDead = Boolean(config.dead);
    this.rngState = ((config.seed * 2654435761) >>> 0) || 1337;
    this.seedPhase = this.nextRand() * Math.PI * 2;
    this.vocalCooldown = 4 + this.nextRand() * 14;
    this.locomotionCtrl = createAnimalLocomotionController(this.seedPhase);
    this.motion = {
      animationState: 'IDLE',
      idleSubBehavior: this.locomotionCtrl.idleSubBehavior,
      jumpPhase: 'none',
      jumpPhaseProgress: 0,
      landingCompression: 0,
      terrainPitch: 0,
      terrainRoll: 0,
      turnRate: 0,
      normalizedSpeed: 0,
      isStopping: false,
      isStarting: false,
      eatPhase: 0,
      hurtTimer: 0,
      attackTimer: 0,
      cartPullLoad: 0,
      lodTier: 'near',
    };

    this.seatAssignments = new Array<string | null>(
      Math.max(0, getAnimalRiderCapacity(config.species)),
    ).fill(null);
    this.staminaState = createInitialAnimalStamina(config.species);
    this.ageStage = config.ageStage ?? 'adult';
    this.gender =
      config.gender ??
      (def.supportedGenders.length > 1 && this.nextRand() < 0.5
        ? def.supportedGenders[1]
        : def.supportedGenders[0]);
    if (this.ageStage === 'adult') {
      this.maturityProgressHours = def.maturityHours;
    }
    if (def.cargoSlots > 0) {
      this.packInventory = new Array<AnimalPackSlot | null>(def.cargoSlots).fill(null);
    }

    const rawH =
      typeof config.y === 'number' && Number.isFinite(config.y)
        ? config.y
        : groundHeightAt(config.home.x, config.home.z);

    const swimDepth = 0.45 + this.nextRand() * 0.75;
    if (this.traits.aquaticOnly) {
      this.homeX = config.home.x;
      this.homeZ = config.home.z;
      const bedY = Math.min(rawH, WATER_LEVEL - 0.6);
      const subY = Math.max(bedY + 0.25, WATER_LEVEL - swimDepth);
      this.position.set(this.homeX, Math.min(WATER_LEVEL - 0.35, subY), this.homeZ);
    } else if (this.traits.canSwim && this.traits.habitat === 'amphibious') {
      this.homeX = config.home.x;
      this.homeZ = config.home.z;
      const startY = rawH < WATER_LEVEL - 0.06 ? WATER_LEVEL - 0.05 : rawH;
      this.position.set(this.homeX, startY, this.homeZ);
    } else if (
      !this.traits.canFly &&
      (rawH < WATER_LEVEL + 0.45 || isWater(config.home.x, config.home.z, rawH))
    ) {
      const safe = findNearestValidLand(config.home.x, config.home.z, 3.2, this.traits.maxSlope ?? 0.36, 60);
      this.homeX = safe.x;
      this.homeZ = safe.z;
      this.position.set(safe.x, safe.y, safe.z);
    } else {
      this.homeX = config.home.x;
      this.homeZ = config.home.z;
      this.position.set(this.homeX, rawH, this.homeZ);
    }
    this.stuckAnchorX = this.position.x;
    this.stuckAnchorZ = this.position.z;
    this.prevKinematicsY = this.position.y;

    this.baseScale = (config.scale ?? 1) * def.defaultSize;
    this.scale = this.ageStage === 'young' ? this.baseScale * def.youngScale : this.baseScale;
    this.variant = config.variant ?? 0;
    this.yaw =
      typeof config.rotationY === 'number' && Number.isFinite(config.rotationY)
        ? config.rotationY
        : this.nextRand() * Math.PI * 2 - Math.PI;

    const startFlying =
      !this.isDead &&
      this.traits.canFly &&
      (this.traits.species === 'eagle' ? this.nextRand() < 0.85 : !this.traits.canSwim && this.nextRand() < 0.55);
    this.altitude = startFlying
      ? this.traits.species === 'eagle'
        ? 11 + this.nextRand() * 11
        : 4 + this.nextRand() * 8
      : 0;

    const startsInWater = Boolean(traits.aquaticOnly || (traits.canSwim && rawH < WATER_LEVEL - 0.06));
    this.blackboard = {
      targetX: this.homeX,
      targetZ: this.homeZ,
      hasTarget: false,
      stateTimer: 1.5 + this.nextRand() * 4.5,
      decisionCooldown: 0,
      stuckTimer: 0,
      lastDistToTarget: 0,
      chaseTargetId: null,
      threatX: this.homeX,
      threatZ: this.homeZ,
      hunger: this.nextRand() * 0.55,
      fatigue: this.nextRand() * 0.35,
      airborne: startFlying,
      targetAltitude: this.altitude,
      inWater: startsInWater,
      swimDepth,
    };

    if (this.isDead) {
      this.behaviorState = 'dead';
      this.altitude = 0;
    } else if (traits.aquaticOnly) {
      this.behaviorState = 'swim';
      this.pickWanderTarget(() => false);
    } else if (startFlying) {
      this.behaviorState = 'wander';
      this.pickWanderTarget(() => false);
    }
  }

  public get riderPlayerId(): string | null {
    return this.seatAssignments[0] ?? null;
  }

  public set riderPlayerId(value: string | null) {
    const cap = Math.max(1, this.getSeatCapacity());
    if (this.seatAssignments.length < cap) {
      while (this.seatAssignments.length < cap) this.seatAssignments.push(null);
    }
    if (value === null) {
      this.seatAssignments[0] = null;
      return;
    }
    for (let i = 0; i < this.seatAssignments.length; i++) {
      if (this.seatAssignments[i] === value) this.seatAssignments[i] = null;
    }
    this.seatAssignments[0] = value;
  }

  public getSeatCapacity(): number {
    return getAnimalRiderCapacity(this.species);
  }

  public getDriverPlayerId(): string | null {
    return this.seatAssignments[0] ?? null;
  }

  public getPassengerPlayerIds(): string[] {
    const out: string[] = [];
    for (let i = 1; i < this.seatAssignments.length; i++) {
      const pid = this.seatAssignments[i];
      if (pid) out.push(pid);
    }
    return out;
  }

  public getSeatAssignmentsList(): Array<{
    seatIndex: number;
    playerId: string;
    role: 'driver' | 'passenger';
  }> {
    const out: Array<{
      seatIndex: number;
      playerId: string;
      role: 'driver' | 'passenger';
    }> = [];
    for (let i = 0; i < this.seatAssignments.length; i++) {
      const pid = this.seatAssignments[i];
      if (pid) {
        out.push({
          seatIndex: i,
          playerId: pid,
          role: i === 0 ? 'driver' : 'passenger',
        });
      }
    }
    return out;
  }

  public getOccupiedSeatCount(): number {
    let count = 0;
    for (let i = 0; i < this.seatAssignments.length; i++) {
      if (this.seatAssignments[i]) count++;
    }
    return count;
  }

  public getPlayerSeatIndex(playerId: string): number {
    if (!playerId) return -1;
    return this.seatAssignments.indexOf(playerId);
  }

  public getPlayerSeatRole(playerId: string): 'driver' | 'passenger' | null {
    const idx = this.getPlayerSeatIndex(playerId);
    if (idx < 0) return null;
    return idx === 0 ? 'driver' : 'passenger';
  }

  public isSeatFull(): boolean {
    const cap = this.getSeatCapacity();
    if (cap <= 0) return true;
    for (let i = 0; i < cap; i++) {
      if (!this.seatAssignments[i]) return false;
    }
    return true;
  }

  public assignSeat(
    playerId: string,
    forcedSeatIndex?: number,
  ): {
    ok: boolean;
    seatIndex: number;
    role: 'driver' | 'passenger';
    reason?: 'full' | 'seat_unavailable' | 'already_seated';
  } {
    const cap = this.getSeatCapacity();
    if (cap <= 0) {
      return { ok: false, seatIndex: -1, role: 'passenger', reason: 'seat_unavailable' };
    }
    while (this.seatAssignments.length < cap) this.seatAssignments.push(null);

    const existing = this.getPlayerSeatIndex(playerId);
    if (existing !== -1) {
      if (forcedSeatIndex === undefined || existing === forcedSeatIndex) {
        return {
          ok: true,
          seatIndex: existing,
          role: existing === 0 ? 'driver' : 'passenger',
        };
      }
      this.seatAssignments[existing] = null;
    }

    if (typeof forcedSeatIndex === 'number') {
      if (forcedSeatIndex < 0 || forcedSeatIndex >= cap) {
        return { ok: false, seatIndex: -1, role: 'passenger', reason: 'seat_unavailable' };
      }
      const occupant = this.seatAssignments[forcedSeatIndex];
      if (occupant && occupant !== playerId) {
        return { ok: false, seatIndex: -1, role: 'passenger', reason: 'seat_unavailable' };
      }
      this.seatAssignments[forcedSeatIndex] = playerId;
      return {
        ok: true,
        seatIndex: forcedSeatIndex,
        role: forcedSeatIndex === 0 ? 'driver' : 'passenger',
      };
    }

    for (let i = 0; i < cap; i++) {
      if (!this.seatAssignments[i]) {
        this.seatAssignments[i] = playerId;
        return {
          ok: true,
          seatIndex: i,
          role: i === 0 ? 'driver' : 'passenger',
        };
      }
    }
    return { ok: false, seatIndex: -1, role: 'passenger', reason: 'full' };
  }

  public releaseSeat(playerId: string): {
    removed: boolean;
    prevSeatIndex: number;
    prevRole: 'driver' | 'passenger' | null;
    promotedDriverId: string | null;
  } {
    const idx = this.getPlayerSeatIndex(playerId);
    if (idx === -1) {
      return { removed: false, prevSeatIndex: -1, prevRole: null, promotedDriverId: null };
    }
    this.seatAssignments[idx] = null;
    let promotedDriverId: string | null = null;
    if (idx === 0) {
      for (let i = 1; i < this.seatAssignments.length; i++) {
        const cand = this.seatAssignments[i];
        if (cand) {
          this.seatAssignments[0] = cand;
          this.seatAssignments[i] = null;
          promotedDriverId = cand;
          break;
        }
      }
    }
    return {
      removed: true,
      prevSeatIndex: idx,
      prevRole: idx === 0 ? 'driver' : 'passenger',
      promotedDriverId,
    };
  }

  public clearAllSeats(): void {
    for (let i = 0; i < this.seatAssignments.length; i++) {
      this.seatAssignments[i] = null;
    }
  }

  public applyAuthoritativeSeatList(
    assignments: Array<{ seatIndex: number; playerId: string }>,
  ): void {
    const cap = this.getSeatCapacity();
    this.seatAssignments = new Array<string | null>(Math.max(0, cap)).fill(null);
    for (let i = 0; i < assignments.length; i++) {
      const a = assignments[i];
      if (!a || !a.playerId) continue;
      if (a.seatIndex >= 0 && a.seatIndex < this.seatAssignments.length) {
        this.seatAssignments[a.seatIndex] = a.playerId;
      }
    }
    if (this.getOccupiedSeatCount() > 0) {
      if (!this.isDead && this.cartId === null) {
        this.behaviorState = 'mounted';
      }
    } else if (this.behaviorState === 'mounted') {
      this.behaviorState = this.leaderPlayerId ? 'led' : 'idle';
      this.isRemotelyDrivenMount = false;
    }
  }

  public getSeatWorldPosition(seatIndex: number, out: THREE.Vector3): THREE.Vector3 {
    const layout = getAnimalSeatLayout(this.species, seatIndex);
    if (this.rig) {
      this.rig.root.position.set(this.position.x, this.position.y, this.position.z);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      if (seatIndex <= 1) {
        return this.rig.getWorldSeatPosition(seatIndex, out);
      }
      this.rig.getWorldSeatPosition(0, out);
      const driverLayout = getAnimalSeatLayout(this.species, 0);
      const dx = layout.offset.x - driverLayout.offset.x;
      const dy = layout.offset.y - driverLayout.offset.y;
      const dz = layout.offset.z - driverLayout.offset.z;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      out.x += (dx * cosY + dz * sinY) * this.scale;
      out.y += dy * this.scale;
      out.z += (-dx * sinY + dz * cosY) * this.scale;
      return out;
    }
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    out.set(
      this.position.x + (layout.offset.x * cosY + layout.offset.z * sinY) * this.scale,
      this.position.y + layout.offset.y * this.scale,
      this.position.z + (-layout.offset.x * sinY + layout.offset.z * cosY) * this.scale,
    );
    return out;
  }

  public getHarnessConnectionsWorld(outLeft: THREE.Vector3, outRight: THREE.Vector3): void {
    if (this.rig) {
      this.rig.root.position.set(this.position.x, this.position.y, this.position.z);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      this.rig.getWorldHarnessConnections(outLeft, outRight);
      return;
    }
    const def = getAnimalDefinition(this.species);
    const leftPt = def.harnessLeftOffset ?? {
      x: -Math.max(0.2, Math.abs(this.traits.bodyRadius * 0.45)),
      y: def.harnessAttachPoint.y,
      z: def.harnessAttachPoint.z - 0.08,
    };
    const rightPt = def.harnessRightOffset ?? {
      x: Math.max(0.2, Math.abs(this.traits.bodyRadius * 0.45)),
      y: def.harnessAttachPoint.y,
      z: def.harnessAttachPoint.z - 0.08,
    };
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    outLeft.set(
      this.position.x + (leftPt.x * cosY + leftPt.z * sinY) * this.scale,
      this.position.y + leftPt.y * this.scale,
      this.position.z + (-leftPt.x * sinY + leftPt.z * cosY) * this.scale,
    );
    outRight.set(
      this.position.x + (rightPt.x * cosY + rightPt.z * sinY) * this.scale,
      this.position.y + rightPt.y * this.scale,
      this.position.z + (-rightPt.x * sinY + rightPt.z * cosY) * this.scale,
    );
  }

  public getWorldRopeAttachPoint(out: THREE.Vector3): THREE.Vector3 {
    if (this.rig) {
      this.rig.root.position.set(this.position.x, this.position.y, this.position.z);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      return this.rig.getWorldRopeAttachPoint(out);
    }
    const def = getAnimalDefinition(this.species);
    const pt = def.ropeAttachPoint;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    out.set(
      this.position.x + (pt.x * cosY + pt.z * sinY) * this.scale,
      this.position.y + pt.y * this.scale,
      this.position.z + (-pt.x * sinY + pt.z * cosY) * this.scale,
    );
    return out;
  }

  public getWorldRearRopeAttachPoint(out: THREE.Vector3): THREE.Vector3 {
    if (this.rig) {
      this.rig.root.position.set(this.position.x, this.position.y, this.position.z);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      return this.rig.getWorldRearRopeAttachPoint(out);
    }
    const def = getAnimalDefinition(this.species);
    const colProf = getAnimalCollisionProfile(this.species, 1);
    const rearY = Math.max(
      0.34,
      def.capabilities.rideable || def.capabilities.packAnimal
        ? def.mountOffset.saddlePoint.y - 0.14
        : def.ropeAttachPoint.y - 0.08,
    );
    const rearZ = Math.min(-0.18, colProf.rearOffset + 0.04);
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    out.set(
      this.position.x + rearZ * sinY * this.scale,
      this.position.y + rearY * this.scale,
      this.position.z + rearZ * cosY * this.scale,
    );
    return out;
  }

  public isMature(): boolean {
    return this.ageStage === 'adult';
  }

  public hasCapability(cap: AnimalCapability): boolean {
    const def = getAnimalDefinition(this.species);
    if (!def.capabilities[cap]) return false;
    if (
      this.ageStage === 'young' &&
      (cap === 'rideable' ||
        cap === 'cartPulling' ||
        cap === 'canCarryPlayer' ||
        cap === 'canCarryCargo' ||
        cap === 'packAnimal')
    ) {
      return false;
    }
    return true;
  }

  public getMaxCargoKg(): number {
    const def = getAnimalDefinition(this.species);
    if (this.ageStage === 'young') return 0;
    return this.hasSaddlebags || def.capabilities.packAnimal ? def.cargoCapacityKg : 0;
  }

  public getCollisionProfile(out?: AnimalCollisionProfile): AnimalCollisionProfile {
    return getAnimalCollisionProfile(this.species, this.scale, out);
  }

  public ensureSpawnClearance(
    queryCollidersNear: (x: number, z: number) => readonly WorldCollider[],
    dynamicBoxes?: readonly DynamicBoxObstacle[],
  ): void {
    if (this.traits.canFly || this.traits.aquaticOnly) return;
    const profile = this.getCollisionProfile(_animalProfileScratch);
    const layer = this.hasCapability('canRide')
      ? CollisionLayer.RIDEABLE_ANIMAL
      : CollisionLayer.ANIMAL;
    depenetrateBodyFromWorld(
      this.position,
      this.yaw,
      profile,
      queryCollidersNear,
      dynamicBoxes,
      this.id,
      layer,
    );
    if (this.rig) {
      this.rig.root.position.copy(this.position);
    }
  }

  public isTamedOrOwned(): boolean {
    return this.ownershipState !== 'wild';
  }

  public isTetheredToWorld(): boolean {
    return this.tetherAnchorId !== null;
  }

  public setWorldTether(
    anchorId: string | null,
    sourceType: LeashSourceType | null = null,
    x = 0,
    y = 0,
    z = 0,
    anchorRadius = 0,
    maxLength = 6.5,
  ): void {
    this.tetherAnchorId = anchorId;
    this.tetherSourceType = anchorId ? sourceType : null;
    if (anchorId) {
      this.tetherAnchorPoint.set(x, y, z);
      this.tetherAnchorRadius = Math.max(0, anchorRadius);
      this.tetherMaxLength = Math.max(2.2, maxLength);
      this.hasHalter = true;
      if (this.behaviorState === 'led') {
        this.behaviorState = 'idle';
      }
      if (this.blackboard.hasTarget) {
        const dx = this.blackboard.targetX - x;
        const dz = this.blackboard.targetZ - z;
        const limit = this.tetherMaxLength * 0.88;
        if (dx * dx + dz * dz > limit * limit) {
          this.blackboard.hasTarget = false;
        }
      }
    } else {
      this.tetherAnchorRadius = 0;
    }
    this.syncEquipmentToRig();
  }

  public syncEquipmentToRig(): void {
    if (!this.rig) return;
    this.rig.setEquipmentState({
      saddled: this.hasSaddle,
      hasSaddlebags: this.hasSaddlebags,
      leashed:
        this.hasHalter ||
        this.leaderPlayerId !== null ||
        this.caravanLeaderAnimalId !== null ||
        this.hasCaravanFollowers ||
        this.tetherAnchorId !== null ||
        this.ownershipState === 'being_led',
      hitched: this.hasHarness || this.cartId !== null || this.ownershipState === 'pulling_cart',
      tamed: this.ownershipState !== 'wild',
    });
  }

  public getFeedCooldownRemaining(): number {
    return this.feedCooldownTimer;
  }

  public feedAndTame(
    playerId: string,
    itemId: string,
  ): {
    accepted: boolean;
    tamedNow: boolean;
    healed: number;
    reason?: 'dead' | 'not_feedable' | 'cooldown' | 'incompatible_food';
  } {
    if (this.isDead) return { accepted: false, tamedNow: false, healed: 0, reason: 'dead' };
    if (!canAnimalBeFed(this.species)) {
      return { accepted: false, tamedNow: false, healed: 0, reason: 'not_feedable' };
    }
    if (this.feedCooldownTimer > 0.01) {
      return { accepted: false, tamedNow: false, healed: 0, reason: 'cooldown' };
    }
    if (!isFoodCompatibleForAnimal(this.species, itemId)) {
      return { accepted: false, tamedNow: false, healed: 0, reason: 'incompatible_food' };
    }

    const def = getAnimalDefinition(this.species);
    this.feedCooldownTimer = 1.4;

    const boost = itemId === 'animal-feed' ? 0.65 : 0.45;
    applyFeedingStaminaBoost(this.staminaState, this.species, boost);
    const oldHp = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.25));
    const healed = this.hp - oldHp;
    this.blackboard.hunger = Math.max(0, this.blackboard.hunger - 0.5);
    if (this.behaviorState === 'exhausted' && !this.staminaState.exhausted) {
      this.behaviorState = 'idle';
    }

    let tamedNow = false;
    if (this.ownershipState === 'wild' && def.tameable) {
      this.tameProgress += itemId === 'animal-feed' ? 2 : 1;
      if (this.tameProgress >= def.tameFeedsRequired) {
        this.ownershipState = 'tamed';
        this.ownerPlayerId = playerId;
        this.tameProgress = def.tameFeedsRequired;
        tamedNow = true;
        this.aggroPlayerTimer = 0;
        if (this.species === 'dog') {
          this.companionCommand = 'follow';
          this.priorCompanionCommand = 'follow';
          this.combatTargetKind = null;
          this.combatTargetId = null;
          this.guardAnchor = null;
          this.guardTargetAnimalId = null;
        }
        this.syncEquipmentToRig();
      }
    }

    const transportBusy =
      this.behaviorState === 'mounted' ||
      this.behaviorState === 'pulling_cart' ||
      this.behaviorState === 'led' ||
      this.getOccupiedSeatCount() > 0 ||
      this.cartId !== null ||
      this.leaderPlayerId !== null ||
      this.caravanLeaderAnimalId !== null;
    if (!transportBusy && !this.blackboard.airborne && !this.blackboard.inWater) {
      if (this.species === 'dog' && this.companionCommand === 'sit') {
        // Seated companion dogs accept treats gratefully without breaking their Sit posture
        this.velocity.set(0, 0, 0);
      } else {
        const locProfile = getAnimalLocomotionProfile(this.species);
        this.velocity.set(0, 0, 0);
        this.enterState('eat', Math.min(2.6, Math.max(1.6, locProfile.eatDuration * 0.45)));
        this.locomotionCtrl.eatSubPhase = 1;
        this.locomotionCtrl.eatSubTimer = 1.6;
      }
    } else if (tamedNow && !transportBusy && (this.behaviorState === 'flee' || this.behaviorState === 'chase')) {
      this.enterState('idle', 2.4);
    }

    // Manual feed triggers animal_eat immediately in GameEngine; suppress duplicate transition trigger
    this.eatAudioCooldown = 4.5;

    return { accepted: true, tamedNow, healed };
  }

  public updateMaturity(worldHoursDelta: number): boolean {
    if (this.ageStage !== 'young' || worldHoursDelta <= 0) return false;
    const def = getAnimalDefinition(this.species);
    this.maturityProgressHours += worldHoursDelta;
    const frac = Math.max(0, Math.min(1, this.maturityProgressHours / Math.max(1, def.maturityHours)));
    this.scale = this.baseScale * THREE.MathUtils.lerp(def.youngScale, 1.0, frac);
    if (frac >= 1) {
      this.ageStage = 'adult';
      this.scale = this.baseScale;
      return true;
    }
    return false;
  }

  protected nextRand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0x7fffffff) / 0x80000000;
  }

  public isSleepHour(worldHours: number): boolean {
    if (this.traits.aquaticOnly) return false;
    const h = ((worldHours % 24) + 24) % 24;
    if (this.traits.nocturnal) {
      return h >= 11.2 && h < 15.8;
    }
    return h >= 22.0 || h < 5.2;
  }

  /**
   * Damages this animal. Passive species flee; neutral and predator species defend themselves.
   */
  public takeDamage(
    amount: number,
    attackerX: number,
    attackerZ: number,
    attackerId?: string,
  ): AnimalDamageResult {
    if (this.isDead || amount <= 0) {
      return { damaged: false, killed: false, remainingHp: this.hp };
    }

    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.25;
    this.locomotionCtrl.hurtTimer = 0.34;
    this.locomotionCtrl.alertFleePending = false;
    this.locomotionCtrl.alertReactionTimer = 0;

    if (this.hp <= 0) {
      this.isDead = true;
      this.deathAge = 0;
      this.behaviorState = 'dead';
      this.leaderPlayerId = null;
      this.caravanLeaderAnimalId = null;
      this.hasCaravanFollowers = false;
      this.tetherAnchorId = null;
      this.tetherSourceType = null;
      this.combatTargetKind = null;
      this.combatTargetId = null;
      this.velocity.set(0, 0, 0);
      this.blackboard.hasTarget = false;
      this.blackboard.chaseTargetId = null;
      this.blackboard.airborne = false;
      this.blackboard.targetAltitude = 0;
      this.altitude = 0;
      this.aggroPlayerTimer = 0;
      return { damaged: true, killed: true, remainingHp: 0 };
    }

    if (this.species === 'dog' && this.isTamedOrOwned()) {
      // Loyal tamed companion dogs NEVER retaliate against owner or friendly players
      if (
        attackerId &&
        attackerId.startsWith('enemy:') &&
        this.companionCommand !== 'sit' &&
        this.companionCommand !== 'stay' &&
        this.companionCommand !== 'attack_target'
      ) {
        this.setCompanionCommand('attack_target', {
          targetKind: 'enemy',
          targetId: attackerId.slice(6),
        });
      } else if (
        attackerId &&
        attackerId.startsWith('animal:') &&
        this.companionCommand !== 'sit' &&
        this.companionCommand !== 'stay' &&
        this.companionCommand !== 'attack_target'
      ) {
        this.setCompanionCommand('attack_target', {
          targetKind: 'animal',
          targetId: attackerId.slice(7),
        });
      }
      return { damaged: true, killed: false, remainingHp: this.hp };
    }

    if (this.traits.temperament === 'predator' || (this.traits.temperament === 'neutral' && this.traits.attackDamage > 0)) {
      this.aggroPlayerTimer = this.traits.temperament === 'predator' ? 14.0 : 11.0;
      this.blackboard.chaseTargetId = attackerId ?? 'player';
      this.blackboard.targetX = attackerX;
      this.blackboard.targetZ = attackerZ;
      this.blackboard.hasTarget = true;
      this.enterState('chase', 10.0);
    } else {
      this.alertFrom(attackerX, attackerZ, 6.0, true);
    }

    return { damaged: true, killed: false, remainingHp: this.hp };
  }

  public setNetworkRemoteControlled(remote: boolean): void {
    this.networkRemoteControlled = remote;
  }

  public applyRemoteSync(delta: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    state: string;
    hp?: number;
    maxHp?: number;
    isDead?: boolean;
    vx?: number;
    vz?: number;
    animState?: string;
    grounded?: boolean;
    customName?: string | null;
    ownershipState?: string;
    ownerPlayerId?: string | null;
    companionCommand?: string;
    priorCompanionCommand?: string;
    guardAnchor?: CompanionGuardAnchor | null;
    guardTargetAnimalId?: string | null;
  }): void {
    if (delta.isDead && !this.isDead) {
      this.applyAuthoritativeHealth(0, delta.maxHp ?? this.maxHp, true);
    } else if (typeof delta.hp === 'number' && !this.isDead) {
      if (delta.hp < this.hp - 0.1) {
        this.locomotionCtrl.hurtTimer = 0.34;
      }
      this.hp = Math.max(0, Math.min(this.maxHp, delta.hp));
    }

    if (
      delta.ownershipState === 'wild' ||
      delta.ownershipState === 'tamed' ||
      delta.ownershipState === 'owned'
    ) {
      this.ownershipState = delta.ownershipState;
    }
    if (delta.ownerPlayerId !== undefined) {
      this.ownerPlayerId =
        typeof delta.ownerPlayerId === 'string' && delta.ownerPlayerId.length > 0
          ? delta.ownerPlayerId
          : null;
    }
    if (
      delta.companionCommand === 'none' ||
      delta.companionCommand === 'follow' ||
      delta.companionCommand === 'stay' ||
      delta.companionCommand === 'sit' ||
      delta.companionCommand === 'guard_location' ||
      delta.companionCommand === 'guard_animals' ||
      delta.companionCommand === 'attack_target'
    ) {
      this.companionCommand = delta.companionCommand;
    }
    if (
      delta.priorCompanionCommand === 'follow' ||
      delta.priorCompanionCommand === 'stay' ||
      delta.priorCompanionCommand === 'sit' ||
      delta.priorCompanionCommand === 'guard_location' ||
      delta.priorCompanionCommand === 'guard_animals'
    ) {
      this.priorCompanionCommand = delta.priorCompanionCommand;
    }
    if (delta.guardAnchor !== undefined) {
      this.guardAnchor = delta.guardAnchor ? { ...delta.guardAnchor } : null;
    }
    if (delta.guardTargetAnimalId !== undefined) {
      this.guardTargetAnimalId = delta.guardTargetAnimalId ?? null;
    }
    if (delta.customName !== undefined) {
      if (delta.customName === null) {
        this.customName = undefined;
      } else {
        const clean = sanitizePersistedAnimalName(delta.customName);
        this.customName = clean;
      }
    }

    const groundY = groundHeightAt(delta.x, delta.z);
    this.remoteTargetX = delta.x;
    this.remoteTargetZ = delta.z;
    this.remoteTargetYaw = delta.yaw;
    this.remoteVelX = typeof delta.vx === 'number' && Number.isFinite(delta.vx) ? delta.vx : 0;
    this.remoteVelZ = typeof delta.vz === 'number' && Number.isFinite(delta.vz) ? delta.vz : 0;
    this.remoteLastSyncAt = typeof performance !== 'undefined' ? performance.now() : 0;

    if (this.traits.canFly) {
      const floorY = Math.max(WATER_LEVEL + 0.05, groundY);
      this.remoteTargetY = floorY;
      this.remoteTargetAltitude = Math.max(0, delta.y - floorY);
      this.blackboard.airborne = this.remoteTargetAltitude > 0.3;
      this.remoteGrounded = !this.blackboard.airborne;
    } else if (this.traits.aquaticOnly || this.traits.canSwim) {
      this.remoteTargetY = Number.isFinite(delta.y) ? delta.y : groundY;
      this.remoteTargetAltitude = 0;
      this.blackboard.airborne = false;
      this.remoteGrounded = true;
      this.blackboard.inWater = this.remoteTargetY <= WATER_LEVEL + 0.02;
    } else {
      const floorY = Math.max(WATER_LEVEL + 0.05, groundY);
      const incomingY = Number.isFinite(delta.y) ? delta.y : floorY;
      const elevation = incomingY - floorY;
      const isJump = delta.grounded === false || elevation > 0.28;
      if (isJump) {
        this.remoteTargetY = floorY;
        this.remoteTargetAltitude = Math.max(0.08, elevation);
        this.blackboard.airborne = true;
        this.remoteGrounded = false;
      } else {
        this.remoteTargetY = incomingY;
        this.remoteTargetAltitude = 0;
        this.blackboard.airborne = false;
        this.remoteGrounded = true;
      }
    }

    if (!this.hasRemoteTarget) {
      this.position.set(this.remoteTargetX, this.remoteTargetY, this.remoteTargetZ);
      this.altitude = this.remoteTargetAltitude;
      this.yaw = this.remoteTargetYaw;
      this.hasRemoteTarget = true;
    }

    if (!this.isDead) {
      const validStates: AnimalBehaviorState[] = [
        'idle',
        'wander',
        'flee',
        'chase',
        'eat',
        'sleep',
        'sit',
        'swim',
        'drink',
        'alert',
        'mounted',
        'led',
        'pulling_cart',
        'exhausted',
      ];
      if (validStates.includes(delta.state as AnimalBehaviorState)) {
        this.behaviorState = delta.state as AnimalBehaviorState;
      }
      if (delta.animState === 'ATTACK' && this.locomotionCtrl.attackTimer <= 0) {
        this.locomotionCtrl.attackTimer = 0.36;
      } else if (delta.animState === 'HURT' && this.locomotionCtrl.hurtTimer <= 0) {
        this.locomotionCtrl.hurtTimer = 0.28;
      }
    }
  }

  public applyPersistedSnapshot(snap: WorldEntitySnapshot): void {
    if (snap.isDead || snap.hp <= 0) {
      this.applyAuthoritativeHealth(0, snap.maxHp || this.maxHp, true);
      return;
    }

    if (this.isDead) {
      this.isDead = false;
      this.deathAge = 0;
      this.behaviorState = 'idle';
    }
    this.hp = Math.max(1, Math.min(snap.maxHp || this.maxHp, snap.hp));

    const safeX = Number.isFinite(snap.x) ? Math.max(-PLAYABLE_RADIUS + 3, Math.min(PLAYABLE_RADIUS - 3, snap.x)) : this.position.x;
    const safeZ = Number.isFinite(snap.z) ? Math.max(-PLAYABLE_RADIUS + 3, Math.min(PLAYABLE_RADIUS - 3, snap.z)) : this.position.z;
    const groundY = groundHeightAt(safeX, safeZ);
    this.remoteTargetX = safeX;
    this.remoteTargetZ = safeZ;
    this.remoteTargetYaw = Number.isFinite(snap.yaw) ? snap.yaw : this.yaw;

    if (this.traits.canFly) {
      const floorY = Math.max(WATER_LEVEL + 0.05, groundY);
      this.remoteTargetY = floorY;
      this.remoteTargetAltitude = Math.max(0, snap.y - floorY);
      this.blackboard.airborne = this.remoteTargetAltitude > 0.3;
    } else {
      this.remoteTargetY = Number.isFinite(snap.y) ? snap.y : Math.max(WATER_LEVEL + 0.05, groundY);
      this.remoteTargetAltitude = 0;
      this.blackboard.airborne = false;
      if (this.traits.aquaticOnly || this.traits.canSwim) {
        this.blackboard.inWater = this.remoteTargetY <= WATER_LEVEL + 0.02;
      }
    }

    this.position.set(this.remoteTargetX, this.remoteTargetY, this.remoteTargetZ);
    this.altitude = this.remoteTargetAltitude;
    this.yaw = this.remoteTargetYaw;
    this.hasRemoteTarget = true;

    const validStates: AnimalBehaviorState[] = [
      'idle',
      'wander',
      'flee',
      'chase',
      'eat',
      'sleep',
      'sit',
      'swim',
      'drink',
      'alert',
      'mounted',
      'led',
      'pulling_cart',
      'exhausted',
    ];
    if (validStates.includes(snap.state as AnimalBehaviorState)) {
      this.behaviorState = snap.state as AnimalBehaviorState;
    }
    if (
      snap.companionCommand === 'none' ||
      snap.companionCommand === 'follow' ||
      snap.companionCommand === 'stay' ||
      snap.companionCommand === 'sit' ||
      snap.companionCommand === 'guard_location' ||
      snap.companionCommand === 'guard_animals' ||
      snap.companionCommand === 'attack_target'
    ) {
      this.companionCommand = snap.companionCommand;
    }
    if (
      snap.priorCompanionCommand === 'follow' ||
      snap.priorCompanionCommand === 'stay' ||
      snap.priorCompanionCommand === 'sit' ||
      snap.priorCompanionCommand === 'guard_location' ||
      snap.priorCompanionCommand === 'guard_animals'
    ) {
      this.priorCompanionCommand = snap.priorCompanionCommand;
    }
    if (snap.guardAnchor !== undefined) {
      this.guardAnchor = snap.guardAnchor ? { ...snap.guardAnchor } : null;
    }
    if (snap.guardTargetAnimalId !== undefined) {
      this.guardTargetAnimalId = snap.guardTargetAnimalId ?? null;
    }

    if (this.rig) {
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
    }
  }

  public applyAuthoritativeHealth(
    hp: number,
    maxHp: number,
    dead: boolean,
    attackerX?: number,
    attackerZ?: number,
    attackerId?: string,
  ): boolean {
    const clampedHp = Math.max(0, Math.min(maxHp || this.maxHp, hp));
    this.hp = clampedHp;
    this.hitFlashTimer = 0.25;
    this.locomotionCtrl.hurtTimer = 0.34;

    if (dead || this.hp <= 0) {
      const justKilled = !this.isDead;
      this.hp = 0;
      this.isDead = true;
      if (justKilled) {
        this.deathAge = 0;
      }
      this.behaviorState = 'dead';
      this.leaderPlayerId = null;
      this.caravanLeaderAnimalId = null;
      this.hasCaravanFollowers = false;
      this.tetherAnchorId = null;
      this.tetherSourceType = null;
      this.velocity.set(0, 0, 0);
      this.blackboard.hasTarget = false;
      this.blackboard.chaseTargetId = null;
      this.blackboard.airborne = false;
      this.blackboard.targetAltitude = 0;
      this.altitude = 0;
      this.aggroPlayerTimer = 0;
      return justKilled;
    }

    if (
      !this.networkRemoteControlled &&
      attackerX !== undefined &&
      attackerZ !== undefined &&
      !(this.species === 'dog' && this.isTamedOrOwned())
    ) {
      if (this.traits.temperament === 'predator' || (this.traits.temperament === 'neutral' && this.traits.attackDamage > 0)) {
        this.aggroPlayerTimer = this.traits.temperament === 'predator' ? 14.0 : 11.0;
        this.blackboard.chaseTargetId = attackerId ?? 'player';
        this.blackboard.targetX = attackerX;
        this.blackboard.targetZ = attackerZ;
        this.blackboard.hasTarget = true;
        this.enterState('chase', 10.0);
      } else {
        this.alertFrom(attackerX, attackerZ, 6.0, true);
      }
    }

    return false;
  }

  public getChasingPlayerId(): string | undefined {
    if (this.species === 'dog' && this.isTamedOrOwned()) {
      return undefined;
    }
    if (
      (this.traits.temperament === 'predator' || this.traits.temperament === 'neutral') &&
      this.aggroPlayerTimer > 0 &&
      this.blackboard.chaseTargetId
    ) {
      return this.blackboard.chaseTargetId;
    }
    return undefined;
  }

  public isCompanionDog(): boolean {
    return this.species === 'dog' && this.isTamedOrOwned();
  }

  public setCompanionCommand(
    mode: CompanionCommandMode,
    opts?: {
      guardAnchor?: CompanionGuardAnchor | null;
      guardTargetAnimalId?: string | null;
      targetKind?: CompanionTargetKind | null;
      targetId?: string | null;
    },
  ): void {
    if (this.isDead || this.species !== 'dog') return;

    if (mode === 'attack_target') {
      if (!opts?.targetKind || !opts?.targetId) return;
      if (opts.targetKind === 'animal' && opts.targetId === this.id) return;
      if (this.companionCommand !== 'attack_target') {
        this.priorCompanionCommand =
          this.companionCommand === 'stay' ||
          this.companionCommand === 'sit' ||
          this.companionCommand === 'guard_location' ||
          this.companionCommand === 'guard_animals'
            ? this.companionCommand
            : 'follow';
      }
      this.companionCommand = 'attack_target';
      this.combatTargetKind = opts.targetKind;
      this.combatTargetId = opts.targetId;
      this.aggroPlayerTimer = 0;
      this.blackboard.chaseTargetId = null;
      if (this.behaviorState === 'sit' || this.behaviorState === 'sleep') {
        this.behaviorState = 'chase';
      }
      return;
    }

    this.combatTargetKind = null;
    this.combatTargetId = null;
    this.aggroPlayerTimer = 0;
    this.blackboard.chaseTargetId = null;

    if (mode === 'follow' || mode === 'none') {
      const normalized: CompanionPriorCommand = 'follow';
      this.companionCommand = 'follow';
      this.priorCompanionCommand = normalized;
      this.guardAnchor = null;
      this.guardTargetAnimalId = null;
      if (this.behaviorState === 'sit' || this.behaviorState === 'sleep') {
        this.enterState('idle', 1.5);
      }
      return;
    }

    if (mode === 'stay') {
      this.companionCommand = 'stay';
      this.priorCompanionCommand = 'stay';
      this.guardAnchor = opts?.guardAnchor
        ? { ...opts.guardAnchor }
        : { x: this.position.x, y: this.position.y, z: this.position.z, radius: 3 };
      this.guardTargetAnimalId = null;
      this.velocity.set(0, 0, 0);
      this.enterState('idle', 4.0);
      return;
    }

    if (mode === 'sit') {
      this.companionCommand = 'sit';
      this.priorCompanionCommand = 'sit';
      this.guardAnchor = opts?.guardAnchor
        ? { ...opts.guardAnchor }
        : { x: this.position.x, y: this.position.y, z: this.position.z, radius: 2 };
      this.guardTargetAnimalId = null;
      this.velocity.set(0, 0, 0);
      this.blackboard.hasTarget = false;
      this.behaviorState = 'sit';
      this.blackboard.stateTimer = 4.0;
      return;
    }

    if (mode === 'guard_location') {
      this.companionCommand = 'guard_location';
      this.priorCompanionCommand = 'guard_location';
      this.guardAnchor = opts?.guardAnchor
        ? { ...opts.guardAnchor }
        : { x: this.position.x, y: this.position.y, z: this.position.z, radius: 14 };
      this.guardTargetAnimalId = null;
      if (this.behaviorState === 'sit' || this.behaviorState === 'sleep') {
        this.enterState('idle', 2.0);
      }
      return;
    }

    if (mode === 'guard_animals') {
      this.companionCommand = 'guard_animals';
      this.priorCompanionCommand = 'guard_animals';
      this.guardTargetAnimalId = opts?.guardTargetAnimalId ?? null;
      this.guardAnchor = opts?.guardAnchor
        ? { ...opts.guardAnchor }
        : { x: this.position.x, y: this.position.y, z: this.position.z, radius: 15 };
      if (this.behaviorState === 'sit' || this.behaviorState === 'sleep') {
        this.enterState('idle', 2.0);
      }
    }
  }

  public stopCompanionAttack(): void {
    if (this.isDead || this.species !== 'dog') return;
    this.combatTargetKind = null;
    this.combatTargetId = null;
    this.aggroPlayerTimer = 0;
    this.blackboard.chaseTargetId = null;
    this.blackboard.hasTarget = false;
    this.velocity.set(0, 0, 0);
    if (this.companionCommand === 'attack_target') {
      this.companionCommand = this.priorCompanionCommand;
    }
    if (this.companionCommand === 'sit') {
      this.behaviorState = 'sit';
    } else {
      this.enterState('idle', 1.8);
    }
  }

  public returnCompanionToOwner(): void {
    this.setCompanionCommand('follow');
  }

  /**
   * Explicitly startles the animal away from (sourceX, sourceZ).
   */
  public alertFrom(
    sourceX: number,
    sourceZ: number,
    duration = 4.5,
    immediate = false,
  ): void {
    if (this.isDead) return;
    this.activeAlertTimer = Math.max(this.activeAlertTimer, duration);
    this.blackboard.threatX = sourceX;
    this.blackboard.threatZ = sourceZ;
    this.blackboard.chaseTargetId = null;

    const profile = getAnimalLocomotionProfile(this.species);
    const distSq = (sourceX - this.position.x) ** 2 + (sourceZ - this.position.z) ** 2;
    const shouldPauseBeforeFlee =
      !immediate &&
      this.behaviorState !== 'flee' &&
      this.behaviorState !== 'chase' &&
      !this.traits.aquaticOnly &&
      distSq > 4.2 * 4.2 &&
      profile.fearResponse !== 'bold';

    if (shouldPauseBeforeFlee) {
      this.pendingFleeFromX = sourceX;
      this.pendingFleeFromZ = sourceZ;
      this.alertLookYaw = Math.atan2(sourceX - this.position.x, sourceZ - this.position.z);
      this.locomotionCtrl.alertReactionTimer =
        profile.fearResponse === 'flighty' ? 0.14 : 0.28;
      this.locomotionCtrl.alertFleePending = true;
      this.enterState('alert', 1.6);
      return;
    }

    this.locomotionCtrl.alertFleePending = false;
    this.locomotionCtrl.alertReactionTimer = 0;

    if (this.traits.temperament === 'neutral' || this.traits.temperament === 'predator') {
      this.enterState('flee', 2.8 + this.nextRand() * 1.5);
    } else {
      this.enterState('flee', duration);
    }
    this.pickFleeTarget(sourceX, sourceZ, () => false);
  }

  protected enterState(next: AnimalBehaviorState, duration: number): void {
    if (this.isDead && next !== 'dead') return;
    const isAutonomous =
      next === 'idle' ||
      next === 'wander' ||
      next === 'flee' ||
      next === 'chase' ||
      next === 'eat' ||
      next === 'sleep' ||
      next === 'swim' ||
      next === 'drink' ||
      next === 'alert';
    const transportActive =
      this.getOccupiedSeatCount() > 0 ||
      this.cartId !== null ||
      this.leaderPlayerId !== null ||
      this.caravanLeaderAnimalId !== null;
    if (transportActive && isAutonomous) {
      recordAnimalDiagnosticEvent(
        'INVALID_STATE',
        this.id,
        this.species,
        `Blocked autonomous state "${next}" while transport is active`,
        0,
      );
      return;
    }

    this.behaviorState = next;
    this.blackboard.stateTimer = duration;
    this.blackboard.stuckTimer = 0;

    if (next !== 'drink') {
      this.drinkFaceYaw = null;
    }
    if (next !== 'alert') {
      this.alertLookYaw = null;
    }

    if (next === 'eat') {
      this.locomotionCtrl.eatSubPhase = 0;
      this.locomotionCtrl.eatSubTimer = 0.45;
      // Enforce EAT <-> JUMP mutual exclusion
      if (!this.traits.canFly && (this.locomotionCtrl.jumpPhase !== 'none' || this.blackboard.airborne)) {
        this.locomotionCtrl.jumpPhase = 'none';
        this.locomotionCtrl.jumpVerticalVel = 0;
        this.altitude = 0;
        this.blackboard.airborne = false;
      }
    }

    if (
      next === 'idle' ||
      next === 'sleep' ||
      next === 'sit' ||
      next === 'eat' ||
      next === 'drink' ||
      next === 'alert' ||
      next === 'dead'
    ) {
      this.blackboard.hasTarget = false;
      this.blackboard.chaseTargetId = null;
      if (next === 'dead') {
        this.velocity.set(0, 0, 0);
        this.locomotionCtrl.jumpPhase = 'none';
        this.locomotionCtrl.jumpVerticalVel = 0;
        this.altitude = 0;
        this.blackboard.airborne = false;
      }
      if (this.traits.canFly) {
        this.blackboard.targetAltitude = 0;
      }
    } else if (this.traits.canFly && (next === 'wander' || next === 'flee')) {
      const shouldTakeOff =
        this.species === 'eagle' ||
        !this.traits.canSwim ||
        next === 'flee';
      if (shouldTakeOff) {
        this.blackboard.airborne = true;
        this.blackboard.targetAltitude =
          this.species === 'eagle'
            ? next === 'flee'
              ? 18 + this.nextRand() * 8
              : 10 + this.nextRand() * 12
            : next === 'flee'
              ? 9 + this.nextRand() * 6
              : 4 + this.nextRand() * 8;
      }
    }
  }

  protected isValidHabitatPoint(
    x: number,
    z: number,
    isVillageClearance: (px: number, pz: number) => boolean,
  ): boolean {
    if (x * x + z * z > (PLAYABLE_RADIUS - 16) * (PLAYABLE_RADIUS - 16)) {
      return false;
    }
    if (this.tetherAnchorId !== null) {
      const tdx = x - this.tetherAnchorPoint.x;
      const tdz = z - this.tetherAnchorPoint.z;
      const maxReach = Math.max(1.8, this.tetherMaxLength * 0.88);
      if (tdx * tdx + tdz * tdz > maxReach * maxReach) {
        return false;
      }
      const minClear = this.tetherAnchorRadius + this.traits.bodyRadius + 0.35;
      if (this.tetherAnchorRadius > 0.05 && tdx * tdx + tdz * tdz < minClear * minClear) {
        return false;
      }
    }
    const h = groundHeightAt(x, z);
    if (this.traits.aquaticOnly) {
      return h <= WATER_LEVEL - 0.55;
    }
    if (!this.traits.domestic && !this.isTamedOrOwned() && isVillageClearance(x, z)) {
      return false;
    }
    if (this.traits.canSwim && this.traits.habitat === 'amphibious') {
      if (h < WATER_LEVEL - 1.65 || h > WATER_LEVEL + 3.2) return false;
      return groundSlopeAt(x, z, h) <= 0.42;
    }
    if (h < WATER_LEVEL + 0.45 || isWater(x, z, h)) {
      if (this.traits.canSwim && this.traits.habitat === 'terrestrial') {
        // Terrestrial swimmers avoid wandering aimlessly into deep water unless mounted/led
        return false;
      }
      return false;
    }
    const slope = groundSlopeAt(x, z, h);
    return slope <= (this.traits.maxSlope ?? 0.38);
  }

  protected pickWanderTarget(
    isVillageClearance: (px: number, pz: number) => boolean,
  ): void {
    if (this.tetherAnchorId !== null) {
      const innerR = Math.max(1.15, this.tetherAnchorRadius + this.traits.bodyRadius + 0.5);
      const outerR = Math.max(innerR + 0.8, this.tetherMaxLength * 0.86);
      for (let attempt = 0; attempt < 12; attempt++) {
        const angle = this.nextRand() * Math.PI * 2;
        const r = innerR + (outerR - innerR) * (0.2 + this.nextRand() * 0.8);
        const tx = this.tetherAnchorPoint.x + Math.sin(angle) * r;
        const tz = this.tetherAnchorPoint.z + Math.cos(angle) * r;
        if (this.isValidHabitatPoint(tx, tz, isVillageClearance)) {
          this.blackboard.targetX = tx;
          this.blackboard.targetZ = tz;
          this.blackboard.hasTarget = true;
          this.blackboard.lastDistToTarget = Math.hypot(tx - this.position.x, tz - this.position.z);
          return;
        }
      }
      this.blackboard.hasTarget = false;
      this.velocity.set(0, 0, 0);
      this.enterState('idle', 1.8 + this.nextRand() * 1.4);
      return;
    }

    const rMax = this.traits.wanderRadius;
    const baseHerdYaw = this.hasHerdHeading
      ? Math.atan2(this.herdHeadingSin, this.herdHeadingCos)
      : null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const angle =
        baseHerdYaw !== null && attempt < 2
          ? baseHerdYaw + (this.nextRand() - 0.5) * 1.35
          : this.nextRand() * Math.PI * 2;
      const dist =
        attempt < 5
          ? Math.min(rMax, 14) * (0.25 + this.nextRand() * 0.75)
          : rMax * (0.28 + this.nextRand() * 0.72);
      const originX = attempt < 5 ? this.position.x : this.homeX;
      const originZ = attempt < 5 ? this.position.z : this.homeZ;
      const tx = originX + Math.sin(angle) * dist * 0.65 + (this.homeX - originX) * 0.16;
      const tz = originZ + Math.cos(angle) * dist * 0.65 + (this.homeZ - originZ) * 0.16;
      if (this.traits.canFly && (!this.traits.canSwim || this.blackboard.airborne)) {
        if (tx * tx + tz * tz < (PLAYABLE_RADIUS - 20) * (PLAYABLE_RADIUS - 20)) {
          this.blackboard.targetX = tx;
          this.blackboard.targetZ = tz;
          this.blackboard.hasTarget = true;
          this.blackboard.lastDistToTarget = Math.hypot(tx - this.position.x, tz - this.position.z);
          return;
        }
      } else if (this.isValidHabitatPoint(tx, tz, isVillageClearance)) {
        this.blackboard.targetX = tx;
        this.blackboard.targetZ = tz;
        this.blackboard.hasTarget = true;
        this.blackboard.lastDistToTarget = Math.hypot(tx - this.position.x, tz - this.position.z);
        return;
      }
    }

    // Fallback: sample short local steps around current position instead of unreachable homeX/homeZ
    for (let attempt = 0; attempt < 6; attempt++) {
      const angle = this.yaw + Math.PI * 0.5 + attempt * (Math.PI / 3);
      const dist = 3.0 + attempt * 0.7;
      const tx = this.position.x + Math.sin(angle) * dist;
      const tz = this.position.z + Math.cos(angle) * dist;
      if (this.isValidHabitatPoint(tx, tz, isVillageClearance)) {
        this.blackboard.targetX = tx;
        this.blackboard.targetZ = tz;
        this.blackboard.hasTarget = true;
        this.blackboard.lastDistToTarget = dist;
        return;
      }
    }

    this.blackboard.hasTarget = false;
    this.velocity.set(0, 0, 0);
    if (!this.traits.aquaticOnly) {
      this.enterState('idle', 1.8 + this.nextRand() * 1.5);
    }
  }

  protected pickFleeTarget(
    threatX: number,
    threatZ: number,
    isVillageClearance: (px: number, pz: number) => boolean,
  ): void {
    const awayX = this.position.x - threatX;
    const awayZ = this.position.z - threatZ;
    const baseAngle =
      awayX * awayX + awayZ * awayZ > 0.01
        ? Math.atan2(awayZ, awayX)
        : this.nextRand() * Math.PI * 2;

    if (this.tetherAnchorId !== null) {
      // Tethered animals dodge to the far side inside their tether circle instead of bolting off the rope
      const innerR = Math.max(1.2, this.tetherAnchorRadius + this.traits.bodyRadius + 0.5);
      const safeR = Math.max(innerR + 0.6, this.tetherMaxLength * 0.84);
      const anchorAwayAngle = Math.atan2(
        this.tetherAnchorPoint.z - threatZ,
        this.tetherAnchorPoint.x - threatX,
      );
      for (let attempt = 0; attempt < 8; attempt++) {
        const jitter = attempt === 0 ? 0 : (this.nextRand() - 0.5) * 1.4;
        const a = anchorAwayAngle + jitter;
        const r = innerR + (safeR - innerR) * (0.55 + this.nextRand() * 0.45);
        const tx = this.tetherAnchorPoint.x + Math.cos(a) * r;
        const tz = this.tetherAnchorPoint.z + Math.sin(a) * r;
        if (this.isValidHabitatPoint(tx, tz, isVillageClearance)) {
          this.blackboard.targetX = tx;
          this.blackboard.targetZ = tz;
          this.blackboard.hasTarget = true;
          this.blackboard.lastDistToTarget = Math.hypot(tx - this.position.x, tz - this.position.z);
          return;
        }
      }
      this.blackboard.targetX = this.tetherAnchorPoint.x;
      this.blackboard.targetZ = this.tetherAnchorPoint.z;
      this.blackboard.hasTarget = true;
      this.blackboard.lastDistToTarget = Math.hypot(
        this.tetherAnchorPoint.x - this.position.x,
        this.tetherAnchorPoint.z - this.position.z,
      );
      return;
    }

    const fleeDist = this.traits.canFly ? 28 : this.traits.aquaticOnly ? 14 : 20;
    for (let attempt = 0; attempt < 6; attempt++) {
      const jitter = attempt === 0 ? 0 : (this.nextRand() - 0.5) * 1.6;
      const angle = baseAngle + jitter;
      const tx = this.position.x + Math.cos(angle) * fleeDist;
      const tz = this.position.z + Math.sin(angle) * fleeDist;
      if (
        (this.traits.canFly && this.species !== 'duck') ||
        this.isValidHabitatPoint(tx, tz, isVillageClearance)
      ) {
        this.blackboard.targetX = tx;
        this.blackboard.targetZ = tz;
        this.blackboard.hasTarget = true;
        this.blackboard.lastDistToTarget = fleeDist;
        return;
      }
    }

    this.blackboard.targetX = this.homeX;
    this.blackboard.targetZ = this.homeZ;
    this.blackboard.hasTarget = true;
    this.blackboard.lastDistToTarget = Math.hypot(this.homeX - this.position.x, this.homeZ - this.position.z);
  }

  private canPreyOn(other: NearbyAnimalEntry): boolean {
    if (other.id === this.id || other.isDead) return false;
    if (this.species === 'eagle') {
      return other.species === 'rabbit' || other.species === 'squirrel' || other.species === 'fish' || other.species === 'chicken';
    }
    if (this.species === 'fox') {
      return other.species === 'rabbit' || other.species === 'squirrel' || other.species === 'chicken' || other.species === 'frog';
    }
    if (this.species === 'crocodile') {
      return (
        !other.airborne &&
        (other.species === 'fish' ||
          other.species === 'duck' ||
          other.species === 'frog' ||
          other.species === 'turtle' ||
          other.species === 'deer' ||
          other.species === 'rabbit')
      );
    }
    if (this.species === 'scorpion') {
      return other.species === 'lizard' || other.species === 'snake' || other.species === 'rabbit';
    }
    if (this.species === 'polar_bear') {
      return !other.airborne && (other.species === 'reindeer' || other.species === 'fox' || other.species === 'rabbit' || other.species === 'fish');
    }
    if (this.species === 'wolf') {
      return (
        !other.airborne &&
        other.diet !== 'predator' &&
        (other.species === 'deer' ||
          other.species === 'rabbit' ||
          other.species === 'sheep' ||
          other.species === 'fox' ||
          other.species === 'goat' ||
          other.species === 'boar')
      );
    }
    return false;
  }

  /**
   * Time-sliced AI brain update.
   */
  public decideBehavior(stepDt: number, ctx: WildlifeTickContext): void {
    if (this.networkRemoteControlled) {
      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer = Math.max(0, this.hitFlashTimer - stepDt);
      }
      return;
    }
    if (this.isDead) {
      this.behaviorState = 'dead';
      this.velocity.set(0, 0, 0);
      return;
    }

    if (typeof ctx.totalWorldHours === 'number' && Number.isFinite(ctx.totalWorldHours)) {
      if (this.lastKnownWorldHours !== null && ctx.totalWorldHours > this.lastKnownWorldHours) {
        this.updateMaturity(ctx.totalWorldHours - this.lastKnownWorldHours);
      }
      this.lastKnownWorldHours = ctx.totalWorldHours;
    }

    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - stepDt);

    // Pause autonomous wild AI while actively mounted, leashed, or pulling a cart
    if (
      this.riderPlayerId !== null ||
      this.leaderPlayerId !== null ||
      this.cartId !== null ||
      this.behaviorState === 'mounted' ||
      this.behaviorState === 'led' ||
      this.behaviorState === 'pulling_cart'
    ) {
      return;
    }

    const isAiFleeOrChase =
      this.behaviorState === 'flee' || this.behaviorState === 'chase';
    const isAiMoving =
      this.behaviorState === 'wander' ||
      this.behaviorState === 'swim' ||
      isAiFleeOrChase;
    const isAiSprinting =
      isAiFleeOrChase &&
      (!this.staminaState.exhausted || Boolean(ctx.infiniteStamina));

    // Step AI animal stamina cleanly: sprint during chase/flee, recover naturally when idle/walking, infinite in Creative mode
    stepAnimalStamina({
      species: this.species,
      staminaState: this.staminaState,
      dt: stepDt,
      isMoving: isAiMoving,
      wantsSprint: isAiSprinting,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: false,
      inWater: this.blackboard.inWater,
      slope: 0,
      pullSupportCount: 1,
      infiniteStamina: Boolean(ctx.infiniteStamina),
    });

    const bb = this.blackboard;
    if (this.behaviorState === 'exhausted' && !this.staminaState.exhausted) {
      this.enterState('idle', 1.4 + this.nextRand() * 1.8);
    } else if (this.staminaState.exhausted && this.behaviorState !== 'sleep') {
      if (this.behaviorState !== 'exhausted') {
        this.behaviorState = 'exhausted';
        bb.hasTarget = false;
        this.velocity.set(0, 0, 0);
      }
      bb.stateTimer = Math.max(0, bb.stateTimer - stepDt);
      if (this.activeAlertTimer > 0) this.activeAlertTimer = Math.max(0, this.activeAlertTimer - stepDt);
      if (this.chaseCooldown > 0) this.chaseCooldown = Math.max(0, this.chaseCooldown - stepDt);
      if (this.aggroPlayerTimer > 0) this.aggroPlayerTimer = Math.max(0, this.aggroPlayerTimer - stepDt);
      if (this.playerAttackCooldown > 0) this.playerAttackCooldown = Math.max(0, this.playerAttackCooldown - stepDt);
      return;
    }

    bb.stateTimer -= stepDt;
    if (this.activeAlertTimer > 0) this.activeAlertTimer = Math.max(0, this.activeAlertTimer - stepDt);
    if (this.chaseCooldown > 0) this.chaseCooldown = Math.max(0, this.chaseCooldown - stepDt);
    if (this.aggroPlayerTimer > 0) this.aggroPlayerTimer = Math.max(0, this.aggroPlayerTimer - stepDt);
    if (this.playerAttackCooldown > 0) this.playerAttackCooldown = Math.max(0, this.playerAttackCooldown - stepDt);

    if (this.species !== 'dog' && ctx.isNearPlayer && ctx.onAnimalVocalize) {
      this.vocalCooldown -= stepDt;
      if (this.vocalCooldown <= 0) {
        this.vocalCooldown = 12 + this.nextRand() * 18;
        if (this.behaviorState !== 'sleep') {
          ctx.onAnimalVocalize(
            this.id,
            this.species,
            this.behaviorState,
            this.position.x,
            this.position.y + this.altitude,
            this.position.z,
          );
        }
      }
    }

    bb.hunger = Math.min(1, bb.hunger + stepDt * 0.014);
    bb.fatigue = Math.min(1, bb.fatigue + stepDt * 0.008);

    // Companion dog autonomous command/guard/defense brain
    if (this.species === 'dog' && this.isTamedOrOwned()) {
      this.stepCompanionBehavior(stepDt, ctx);
      return;
    }

    // 1. Provoked predator OR territorial neutral defense against player or attacking companion dog
    if (
      (this.traits.temperament === 'predator' || (this.traits.temperament === 'neutral' && this.traits.attackDamage > 0)) &&
      this.aggroPlayerTimer > 0
    ) {
      if (bb.chaseTargetId && bb.chaseTargetId.startsWith('animal:') && ctx.getCompanionAnimalInfoById) {
        const targetId = bb.chaseTargetId.slice(7);
        const targetAnimal = ctx.getCompanionAnimalInfoById(targetId);
        if (targetAnimal && !targetAnimal.isDead && !targetAnimal.airborne) {
          const adx = targetAnimal.x - this.position.x;
          const adz = targetAnimal.z - this.position.z;
          const aDistSq = adx * adx + adz * adz;
          if (aDistSq <= 32 * 32) {
            bb.targetX = targetAnimal.x;
            bb.targetZ = targetAnimal.z;
            bb.hasTarget = true;
            this.behaviorState = 'chase';
            bb.stateTimer = Math.max(bb.stateTimer, 1.5);
            const strikeRange = this.traits.bodyRadius + Math.max(0.25, targetAnimal.bodyRadius) + 1.35;
            if (aDistSq <= strikeRange * strikeRange && this.playerAttackCooldown <= 0) {
              this.playerAttackCooldown = 1.45;
              this.locomotionCtrl.attackTimer = 0.44;
              ctx.onCompanionAttackAnimal?.(this.id, null, targetAnimal.id, this.traits.attackDamage);
            }
            return;
          }
        }
        bb.chaseTargetId = null;
        this.aggroPlayerTimer = 0;
        this.enterState('idle', 1.8);
        return;
      }

      const localId = ctx.localPlayerId ?? 'player';
      const maxRangeSq = 32 * 32;

      let hasSticky = false;
      let stickyId = '';
      let stickyX = 0;
      let stickyZ = 0;
      let stickyDistSq = 0;
      let stickyIsLocal = false;

      let hasBest = false;
      let bestId = '';
      let bestX = 0;
      let bestZ = 0;
      let bestDistSq = maxRangeSq;
      let bestIsLocal = false;

      if (!ctx.isVillageClearance(ctx.playerPos.x, ctx.playerPos.z)) {
        const dx = ctx.playerPos.x - this.position.x;
        const dz = ctx.playerPos.z - this.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq <= maxRangeSq) {
          if (localId === bb.chaseTargetId || bb.chaseTargetId === 'player') {
            hasSticky = true;
            stickyId = localId;
            stickyX = ctx.playerPos.x;
            stickyZ = ctx.playerPos.z;
            stickyDistSq = dSq;
            stickyIsLocal = true;
          }
          if (dSq <= bestDistSq) {
            hasBest = true;
            bestDistSq = dSq;
            bestId = localId;
            bestX = ctx.playerPos.x;
            bestZ = ctx.playerPos.z;
            bestIsLocal = true;
          }
        }
      }

      if (!hasSticky && ctx.remoteTargets) {
        for (let i = 0; i < ctx.remoteTargets.length; i++) {
          const rt = ctx.remoteTargets[i];
          if (!rt.isAlive) continue;
          if (ctx.isVillageClearance(rt.position.x, rt.position.z)) continue;
          const dx = rt.position.x - this.position.x;
          const dz = rt.position.z - this.position.z;
          const dSq = dx * dx + dz * dz;
          if (dSq > maxRangeSq) continue;
          if (rt.playerId === bb.chaseTargetId) {
            hasSticky = true;
            stickyId = rt.playerId;
            stickyX = rt.position.x;
            stickyZ = rt.position.z;
            stickyDistSq = dSq;
            stickyIsLocal = false;
            break;
          }
          if (dSq <= bestDistSq) {
            hasBest = true;
            bestDistSq = dSq;
            bestId = rt.playerId;
            bestX = rt.position.x;
            bestZ = rt.position.z;
            bestIsLocal = false;
          }
        }
      }

      if (!hasSticky && !hasBest) {
        this.aggroPlayerTimer = 0;
        this.enterState('idle', 2.0);
        return;
      }

      const chosenId = hasSticky ? stickyId : bestId;
      const chosenDistSq = hasSticky ? stickyDistSq : bestDistSq;
      const chosenIsLocal = hasSticky ? stickyIsLocal : bestIsLocal;

      const chosenX = hasSticky ? stickyX : bestX;
      const chosenZ = hasSticky ? stickyZ : bestZ;
      if (this.tetherAnchorId !== null) {
        const distTargetFromAnchor = Math.hypot(
          chosenX - this.tetherAnchorPoint.x,
          chosenZ - this.tetherAnchorPoint.z,
        );
        if (distTargetFromAnchor > this.tetherMaxLength + 0.6) {
          this.aggroPlayerTimer = 0;
          this.alertLookYaw = Math.atan2(chosenX - this.position.x, chosenZ - this.position.z);
          this.enterState('alert', 2.2);
          return;
        }
      }

      bb.chaseTargetId = chosenId;
      bb.targetX = chosenX;
      bb.targetZ = chosenZ;
      bb.hasTarget = true;
      this.behaviorState = 'chase';
      bb.stateTimer = Math.max(bb.stateTimer, 1.5);

      const strikeRange = this.traits.bodyRadius + 1.65;
      if (chosenDistSq <= strikeRange * strikeRange && this.playerAttackCooldown <= 0) {
        this.playerAttackCooldown = 1.45;
        this.locomotionCtrl.attackTimer = 0.44;
        if (chosenIsLocal) {
          ctx.onPredatorHitPlayer?.(this.id, this.species, this.traits.attackDamage);
        } else {
          ctx.onPredatorHitRemotePlayer?.(this.id, this.species, this.traits.attackDamage, chosenId);
        }
      }
      return;
    }

    // 2. Unprovoked territorial warning / encounter for predators & territorial neutral animals
    const terrR = this.traits.territorialRadius ?? 0;
    if (terrR > 0 && ctx.isNearPlayer && !this.isSleepHour(ctx.worldHours) && !ctx.isVillageClearance(ctx.playerPos.x, ctx.playerPos.z)) {
      const pdx = ctx.playerPos.x - this.position.x;
      const pdz = ctx.playerPos.z - this.position.z;
      const pDistSq = pdx * pdx + pdz * pdz;
      if (pDistSq <= terrR * terrR) {
        if (this.traits.temperament === 'predator' && this.species !== 'eagle') {
          this.aggroPlayerTimer = 9.0;
          this.blackboard.chaseTargetId = ctx.localPlayerId ?? 'player';
          this.blackboard.targetX = ctx.playerPos.x;
          this.blackboard.targetZ = ctx.playerPos.z;
          this.blackboard.hasTarget = true;
          this.enterState('chase', 7.0);
          return;
        } else if (this.traits.temperament === 'neutral' && this.behaviorState !== 'flee') {
          // Neutral animals warn with an alert posture first, defending if player crowds right inside inner bubble
          if (pDistSq <= (terrR * 0.48) * (terrR * 0.48) && this.traits.attackDamage > 0) {
            this.aggroPlayerTimer = 7.0;
            this.blackboard.chaseTargetId = ctx.localPlayerId ?? 'player';
            this.blackboard.targetX = ctx.playerPos.x;
            this.blackboard.targetZ = ctx.playerPos.z;
            this.blackboard.hasTarget = true;
            this.enterState('chase', 6.0);
            return;
          }
          if (this.behaviorState !== 'alert') {
            this.alertLookYaw = Math.atan2(pdx, pdz);
            this.enterState('alert', 2.4);
            return;
          } else {
            this.alertLookYaw = Math.atan2(pdx, pdz);
          }
        }
      }
    }

    // 3. Nearby animal spatial query (separation, herd awareness, fleeing predators, hunting natural prey)
    const queryRadius = Math.max(this.traits.alertRadius, this.traits.predatorDetectRadius, 9);
    const nearby =
      queryRadius > 0
        ? ctx.queryNearbyAnimals(this.position.x, this.position.z, queryRadius, _nearbyScratch)
        : [];

    let threatFound = false;
    let threatX = bb.threatX;
    let threatZ = bb.threatZ;
    let closestThreatDistSq = Infinity;

    let sepX = 0;
    let sepZ = 0;
    let sepCount = 0;
    let herdSumX = 0;
    let herdSumZ = 0;
    let herdCount = 0;
    let bestPrey: NearbyAnimalEntry | null = null;
    let bestPreyDistSq = this.traits.predatorDetectRadius * this.traits.predatorDetectRadius;

    for (let i = 0; i < nearby.length; i++) {
      const other = nearby[i];
      if (other.id === this.id || other.isDead) continue;
      const dx = other.x - this.position.x;
      const dz = other.z - this.position.z;
      const dSq = dx * dx + dz * dz;

      const minSpace = this.traits.bodyRadius * 3.1;
      if (dSq > 0.001 && dSq < minSpace * minSpace) {
        const inv = 1 / Math.sqrt(dSq);
        sepX -= dx * inv;
        sepZ -= dz * inv;
        sepCount++;
      }

      if (
        this.traits.temperament === 'passive' &&
        other.species === this.species &&
        dSq > minSpace * minSpace &&
        dSq < 9 * 9 &&
        (other.behaviorState === 'wander' || other.behaviorState === 'flee')
      ) {
        const inv = 1 / Math.sqrt(dSq);
        herdSumX += dx * inv;
        herdSumZ += dz * inv;
        herdCount++;
      }

      if (
        this.traits.temperament === 'passive' &&
        other.temperament === 'predator' &&
        dSq < this.traits.alertRadius * this.traits.alertRadius &&
        dSq < closestThreatDistSq
      ) {
        threatFound = true;
        threatX = other.x;
        threatZ = other.z;
        closestThreatDistSq = dSq;
      }

      if (
        this.traits.predatorDetectRadius > 0 &&
        dSq < bestPreyDistSq &&
        this.canPreyOn(other)
      ) {
        bestPreyDistSq = dSq;
        bestPrey = other;
      }
    }

    if (sepCount > 0) {
      this.steerBiasX = (sepX / sepCount) * 1.4;
      this.steerBiasZ = (sepZ / sepCount) * 1.4;
    } else {
      this.steerBiasX = 0;
      this.steerBiasZ = 0;
    }

    if (herdCount > 0) {
      const len = Math.hypot(herdSumX, herdSumZ) || 1;
      this.herdHeadingSin = herdSumX / len;
      this.herdHeadingCos = herdSumZ / len;
      this.hasHerdHeading = true;
    } else {
      this.hasHerdHeading = false;
    }

    if (threatFound) {
      this.alertFrom(threatX, threatZ, 3.6 + this.nextRand() * 1.6, closestThreatDistSq < 5.5 * 5.5);
      return;
    }

    if (this.behaviorState === 'flee') {
      if (bb.stateTimer > 0) return;
      this.enterState(this.traits.aquaticOnly ? 'swim' : 'idle', 1.8 + this.nextRand() * 2.5);
      return;
    }

    // 4. Natural predator/forager chase logic against prey (disabled past world tether reach)
    if (this.traits.predatorDetectRadius > 0 && this.chaseCooldown <= 0 && this.tetherAnchorId === null) {
      if (this.behaviorState === 'chase' && bestPrey) {
        bb.chaseTargetId = bestPrey.id;
        bb.targetX = bestPrey.x;
        bb.targetZ = bestPrey.z;
        bb.hasTarget = true;

        if (bestPreyDistSq <= 2.3 * 2.3) {
          bb.hunger = 0;
          this.locomotionCtrl.attackTimer = 0.42;
          this.chaseCooldown = 18 + this.nextRand() * 12;
          this.enterState('eat', 4.2 + this.nextRand() * 2.0);
          return;
        }
        if (bb.stateTimer <= 0) {
          this.chaseCooldown = 10 + this.nextRand() * 8;
          this.enterState('idle', 2.5 + this.nextRand() * 2.0);
        }
        return;
      }

      if (bestPrey && (bb.hunger > 0.34 || this.behaviorState === 'wander') && !this.isSleepHour(ctx.worldHours)) {
        bb.chaseTargetId = bestPrey.id;
        bb.targetX = bestPrey.x;
        bb.targetZ = bestPrey.z;
        bb.hasTarget = true;
        this.enterState('chase', 7.5 + this.nextRand() * 4.0);
        return;
      }
    }

    // 5. Continuous fish swimming loop
    if (this.traits.aquaticOnly) {
      if (this.behaviorState !== 'swim' || bb.stateTimer <= 0 || !bb.hasTarget) {
        this.enterState('swim', 4.0 + this.nextRand() * 5.0);
        this.pickWanderTarget(ctx.isVillageClearance);
      }
      return;
    }

    // 6. Circadian sleep rhythm
    if (this.isSleepHour(ctx.worldHours) && this.activeAlertTimer <= 0) {
      if (this.behaviorState !== 'sleep') {
        if (this.traits.canFly && !this.isValidHabitatPoint(this.position.x, this.position.z, ctx.isVillageClearance)) {
          if (this.behaviorState !== 'wander') {
            this.enterState('wander', 5.0);
            this.pickWanderTarget(ctx.isVillageClearance);
          }
          return;
        }
        bb.fatigue = 0;
        this.enterState('sleep', 10 + this.nextRand() * 10);
      } else if (bb.stateTimer <= 0) {
        bb.stateTimer = 10 + this.nextRand() * 8;
      }
      return;
    }

    if (this.behaviorState === 'sleep') {
      this.enterState('idle', 2.0 + this.nextRand() * 2.5);
      return;
    }

    if (bb.stateTimer > 0) return;

    const locProfile = getAnimalLocomotionProfile(this.species);

    if (this.behaviorState === 'eat' || this.behaviorState === 'drink' || this.behaviorState === 'alert') {
      bb.hunger = 0;
      if (this.nextRand() < 0.65) {
        this.enterState('idle', 2.0 + this.nextRand() * 3.0);
      } else {
        this.enterState('wander', 4.5 + this.nextRand() * 5.0);
        this.pickWanderTarget(ctx.isVillageClearance);
      }
      return;
    }

    if (this.behaviorState === 'wander' || this.behaviorState === 'swim') {
      const canEatHere = !this.traits.canFly || this.isValidHabitatPoint(this.position.x, this.position.z, ctx.isVillageClearance);
      const localH = groundHeightAt(this.position.x, this.position.z);
      if (localH >= WATER_LEVEL - 0.1 && localH <= WATER_LEVEL + 1.45 && this.nextRand() < 0.45) {
        this.enterDrinkState(locProfile.drinkDuration + this.nextRand() * 2.5);
      } else if (bb.hunger > 0.52 && canEatHere && this.nextRand() < 0.65) {
        this.enterState('eat', locProfile.eatDuration * (0.75 + this.nextRand() * 0.5));
      } else {
        this.enterState('idle', 2.2 + this.nextRand() * 3.5);
      }
      return;
    }

    // Currently idle: occasionally seek water shoreline, graze, or wander
    const roll = this.nextRand();
    const canEatNow = !this.traits.canFly || this.isValidHabitatPoint(this.position.x, this.position.z, ctx.isVillageClearance);
    if (!this.traits.canFly && !this.traits.aquaticOnly && roll < 0.16) {
      findShorelineDrinkSpot(this.position.x, this.position.z, this.seedPhase + roll * 4, _shoreScratch);
      if (_shoreScratch.found) {
        this.enterDrinkState(locProfile.drinkDuration + 3.0);
        return;
      }
    }
    if (bb.hunger > 0.54 && canEatNow && roll < 0.48) {
      this.enterState('eat', locProfile.eatDuration * (0.75 + this.nextRand() * 0.5));
    } else {
      this.enterState(bb.inWater && this.traits.canSwim ? 'swim' : 'wander', 4.5 + this.nextRand() * 6.5);
      this.pickWanderTarget(ctx.isVillageClearance);
    }
  }

  private stepCompanionBehavior(stepDt: number, ctx: WildlifeTickContext): void {
    if (this.companionAttackCooldown > 0) {
      this.companionAttackCooldown = Math.max(0, this.companionAttackCooldown - stepDt);
    }

    const bb = this.blackboard;
    if (this.companionCommand === 'none') {
      this.companionCommand = 'follow';
      this.priorCompanionCommand = 'follow';
    }

    const ownerInfo =
      this.ownerPlayerId && ctx.resolveCompanionOwnerPos
        ? ctx.resolveCompanionOwnerPos(this.ownerPlayerId)
        : this.ownerPlayerId === ctx.localPlayerId || !ctx.localPlayerId
          ? {
              x: ctx.playerPos.x,
              y: ctx.playerPos.y,
              z: ctx.playerPos.z,
              yaw: 0,
              isAlive: true,
            }
          : null;

    // 1. Sit / Stay commands hold posture cleanly without autonomous wandering or chasing
    if (this.companionCommand === 'sit') {
      bb.hasTarget = false;
      this.velocity.set(0, 0, 0);
      this.behaviorState = 'sit';
      bb.stateTimer = 4.0;
      return;
    }

    if (this.companionCommand === 'stay') {
      bb.hasTarget = false;
      this.velocity.set(0, 0, 0);
      if (this.behaviorState !== 'idle' && this.behaviorState !== 'alert' && this.behaviorState !== 'eat') {
        this.behaviorState = 'idle';
      }
      bb.stateTimer = 3.0;
      return;
    }

    const engageThreat = (
      targetX: number,
      targetZ: number,
      targetRadius: number,
      kind: CompanionTargetKind,
      targetId: string,
    ): void => {
      bb.targetX = targetX;
      bb.targetZ = targetZ;
      bb.hasTarget = true;
      this.behaviorState = 'chase';
      bb.stateTimer = 2.0;

      const dx = targetX - this.position.x;
      const dz = targetZ - this.position.z;
      const distSq = dx * dx + dz * dz;
      const strikeRange = this.traits.bodyRadius + Math.max(0.25, targetRadius) + 1.35;
      if (distSq <= strikeRange * strikeRange) {
        this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 12, stepDt);
        if (this.companionAttackCooldown <= 0) {
          this.companionAttackCooldown = 1.05;
          this.locomotionCtrl.attackTimer = 0.42;
          if (kind === 'enemy') {
            ctx.onCompanionAttackEnemy?.(
              this.id,
              this.ownerPlayerId,
              targetId,
              this.traits.attackDamage,
            );
          } else {
            ctx.onCompanionAttackAnimal?.(
              this.id,
              this.ownerPlayerId,
              targetId,
              this.traits.attackDamage,
            );
          }
        }
      }
    };

    const findThreatAroundPoint = (
      cx: number,
      cz: number,
      radius: number,
    ): { kind: CompanionTargetKind; id: string; x: number; z: number; bodyRadius: number } | null => {
      let bestDistSq = radius * radius;
      let best: { kind: CompanionTargetKind; id: string; x: number; z: number; bodyRadius: number } | null = null;

      if (ctx.queryHostileEnemies) {
        const enemies = ctx.queryHostileEnemies(cx, cz, radius);
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.isDead) continue;
          const dx = e.x - cx;
          const dz = e.z - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= bestDistSq) {
            bestDistSq = dSq;
            best = {
              kind: 'enemy',
              id: e.id,
              x: e.x,
              z: e.z,
              bodyRadius: e.hitRadius,
            };
          }
        }
      }

      // Also intercept wild predators actively prowling close to defended target (never tamed/owned animals)
      const nearby = ctx.queryNearbyAnimals(cx, cz, radius, _nearbyScratch);
      for (let i = 0; i < nearby.length; i++) {
        const other = nearby[i];
        if (other.id === this.id || other.isDead || other.airborne) continue;
        if (other.ownershipState && other.ownershipState !== 'wild') continue;
        if (other.temperament !== 'predator') continue;
        const dx = other.x - cx;
        const dz = other.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq <= bestDistSq) {
          bestDistSq = dSq;
          best = {
            kind: 'animal',
            id: other.id,
            x: other.x,
            z: other.z,
            bodyRadius: other.bodyRadius ?? 0.55,
          };
        }
      }

      return best;
    };

    // 2. Explicit Attack Target command (enemy or huntable wild animal)
    if (this.companionCommand === 'attack_target') {
      if (this.combatTargetKind === 'enemy' && this.combatTargetId && ctx.getEnemyTargetById) {
        const enemy = ctx.getEnemyTargetById(this.combatTargetId);
        if (enemy && !enemy.isDead) {
          engageThreat(enemy.x, enemy.z, enemy.hitRadius, 'enemy', enemy.id);
          return;
        }
      } else if (
        this.combatTargetKind === 'animal' &&
        this.combatTargetId &&
        ctx.getCompanionAnimalInfoById
      ) {
        const targetAnimal = ctx.getCompanionAnimalInfoById(this.combatTargetId);
        if (
          targetAnimal &&
          targetAnimal.id !== this.id &&
          !targetAnimal.isDead &&
          !targetAnimal.airborne &&
          targetAnimal.ownershipState === 'wild'
        ) {
          engageThreat(
            targetAnimal.x,
            targetAnimal.z,
            targetAnimal.bodyRadius,
            'animal',
            targetAnimal.id,
          );
          return;
        }
      }

      // Target eliminated, vanished, or became protected/tamed -> gracefully resume prior posture
      this.stopCompanionAttack();
      const resumedCmd = this.companionCommand as CompanionCommandMode;
      if (resumedCmd === 'sit' || resumedCmd === 'stay') {
        return;
      }
    }

    // 3. Guard Area command
    if (this.companionCommand === 'guard_location') {
      const anchor = this.guardAnchor ?? {
        x: this.homeX,
        y: this.position.y,
        z: this.homeZ,
        radius: 14,
      };
      const threat = findThreatAroundPoint(anchor.x, anchor.z, Math.max(8, anchor.radius));
      if (threat) {
        engageThreat(threat.x, threat.z, threat.bodyRadius, threat.kind, threat.id);
        return;
      }

      const dx = anchor.x - this.position.x;
      const dz = anchor.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.2) {
        bb.targetX = anchor.x;
        bb.targetZ = anchor.z;
        bb.hasTarget = true;
        this.behaviorState = dist > 9.0 ? 'chase' : 'wander';
        bb.stateTimer = 2.0;
      } else {
        bb.hasTarget = false;
        this.velocity.set(0, 0, 0);
        this.behaviorState = 'idle';
        bb.stateTimer = 2.5;
      }
      return;
    }

    // 4. Guard Player Animals command
    if (this.companionCommand === 'guard_animals') {
      const herdAnchor =
        ctx.getGuardedLivestockAnchor?.(this.ownerPlayerId, this.guardTargetAnimalId) ??
        this.guardAnchor ??
        (ownerInfo ? { x: ownerInfo.x, y: ownerInfo.y, z: ownerInfo.z, radius: 14 } : null);

      if (herdAnchor) {
        this.guardAnchor = herdAnchor;
        const guardRadius = Math.max(12, herdAnchor.radius);
        const threat = findThreatAroundPoint(herdAnchor.x, herdAnchor.z, guardRadius);
        if (threat) {
          engageThreat(threat.x, threat.z, threat.bodyRadius, threat.kind, threat.id);
          return;
        }

        const dx = herdAnchor.x - this.position.x;
        const dz = herdAnchor.z - this.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 4.2) {
          bb.targetX = herdAnchor.x;
          bb.targetZ = herdAnchor.z;
          bb.hasTarget = true;
          this.behaviorState = dist > 11.0 ? 'chase' : 'wander';
          bb.stateTimer = 2.0;
        } else {
          bb.hasTarget = false;
          this.velocity.set(0, 0, 0);
          this.behaviorState = 'idle';
          bb.stateTimer = 2.5;
        }
      } else {
        bb.hasTarget = false;
        this.behaviorState = 'idle';
      }
      return;
    }

    // 5. Default Follow Owner + Defend Owner & Multi-Dog Formation Spread
    if (!ownerInfo || !ownerInfo.isAlive) {
      bb.hasTarget = false;
      this.velocity.set(0, 0, 0);
      this.behaviorState = 'idle';
      this.ownerTrail?.clear();
      return;
    }

    if (!this.ownerTrail) {
      this.ownerTrail = new BreadcrumbTrail(48, 0.85);
    }
    this.ownerTrail.record(ownerInfo.x, ownerInfo.z);

    const ownerDistSq =
      (ownerInfo.x - this.position.x) ** 2 + (ownerInfo.z - this.position.z) ** 2;

    if (ownerDistSq <= 32 * 32) {
      const threat = findThreatAroundPoint(ownerInfo.x, ownerInfo.z, 15.0);
      if (threat) {
        engageThreat(threat.x, threat.z, threat.bodyRadius, threat.kind, threat.id);
        return;
      }
    }

    // Compute deterministic radial formation slot behind/beside owner so multiple dogs spread cleanly
    const slotInfo =
      this.ownerPlayerId && ctx.getOwnedFollowSlot
        ? ctx.getOwnedFollowSlot(this.id, this.ownerPlayerId)
        : { index: 0, total: 1 };
    const slotTotal = Math.max(1, slotInfo.total);
    const ringIndex = Math.floor(slotInfo.index / 6);
    const posInRing = slotInfo.index % 6;
    const countInRing = Math.min(6, slotTotal - ringIndex * 6);
    const fanSpread = countInRing <= 1 ? 0 : Math.min(Math.PI * 1.45, countInRing * 0.62);
    const slotAngleOffset =
      countInRing <= 1
        ? 0.55
        : (posInRing / Math.max(1, countInRing - 1) - 0.5) * fanSpread + ringIndex * 0.25;
    const behindAngle = ownerInfo.yaw + Math.PI + slotAngleOffset;
    const slotDist = 2.35 + ringIndex * 1.55;
    let targetX = ownerInfo.x + Math.sin(behindAngle) * slotDist;
    let targetZ = ownerInfo.z + Math.cos(behindAngle) * slotDist;

    // Ensure the formation slot itself isn't buried inside a wall/rock beside the owner
    const slotCols = ctx.queryCollidersNear(targetX, targetZ);
    const colProf = this.getCollisionProfile(_animalProfileScratch);
    const slotG = groundHeightAt(targetX, targetZ);
    const slotB = sampleWalkableBridgeHeight(targetX, targetZ, ownerInfo.y, slotCols, 1.25);
    const slotY = slotB !== null ? Math.max(slotG, slotB) : slotG;
    if (
      isCapsuleBlocked(
        targetX,
        slotY,
        targetZ,
        colProf.bodyRadius + 0.08,
        colProf.bodyHeight,
        slotCols,
        ctx.getDynamicCartObstacles?.(),
      )
    ) {
      targetX = ownerInfo.x;
      targetZ = ownerInfo.z;
    }

    this.companionGoalX = targetX;
    this.companionGoalZ = targetZ;

    const dx = targetX - this.position.x;
    const dz = targetZ - this.position.z;
    const distToSlot = Math.hypot(dx, dz);

    if (distToSlot > 58) {
      const safe = this.findSafeCompanionSpot(targetX, targetZ, ownerInfo.y, ctx);
      this.position.set(safe.x, safe.y, safe.z);
      this.velocity.set(0, 0, 0);
      this.ownerTrail.clear();
      this.ownerTrail.record(ownerInfo.x, ownerInfo.z);
      this.companionStuckTimer = 0;
      bb.hasTarget = false;
      this.behaviorState = 'idle';
      return;
    }

    if (distToSlot > 1.35) {
      const maxFollowSlope = Math.max(this.traits.maxSlope ?? 0.46, 0.54);
      const dynBoxes = ctx.getDynamicCartObstacles?.();
      const directClear = hasClearPathForAnimal(
        this.position.x,
        this.position.z,
        this.position.y,
        targetX,
        targetZ,
        colProf.bodyRadius,
        colProf.bodyHeight,
        Boolean(this.traits.canSwim),
        maxFollowSlope,
        ctx.queryCollidersNear,
        dynBoxes,
        this.traits.habitat === 'amphibious',
      );
      if (directClear) {
        this.companionFollowingFinalSlot = true;
        bb.targetX = targetX;
        bb.targetZ = targetZ;
      } else {
        const wp = { x: targetX, z: targetZ };
        const hasWp = this.ownerTrail.selectWaypoint(
          this.position.x,
          this.position.z,
          this.position.y,
          colProf.bodyRadius,
          colProf.bodyHeight,
          Boolean(this.traits.canSwim),
          maxFollowSlope,
          ctx.queryCollidersNear,
          wp,
          dynBoxes,
          this.traits.habitat === 'amphibious',
        );
        this.companionFollowingFinalSlot = !hasWp;
        bb.targetX = wp.x;
        bb.targetZ = wp.z;
      }
      bb.hasTarget = true;
      this.behaviorState = distToSlot > 6.5 ? 'chase' : 'wander';
      bb.stateTimer = 1.6;
    } else {
      this.companionFollowingFinalSlot = true;
      this.companionStuckTimer = 0;
      bb.hasTarget = false;
      this.velocity.set(0, 0, 0);
      this.behaviorState = 'idle';
      bb.stateTimer = 2.2;
    }
  }

  private findSafeCompanionSpot(
    prefX: number,
    prefZ: number,
    refY: number,
    ctx: WildlifeTickContext,
  ): { x: number; y: number; z: number } {
    const colProf = this.getCollisionProfile(_animalProfileScratch);
    const dynCarts = ctx.getDynamicCartObstacles?.();
    const isSpotValid = (tx: number, tz: number): { ok: boolean; y: number } => {
      if (tx * tx + tz * tz > (PLAYABLE_RADIUS - 14) * (PLAYABLE_RADIUS - 14)) {
        return { ok: false, y: refY };
      }
      const cols = ctx.queryCollidersNear(tx, tz);
      const gh = groundHeightAt(tx, tz);
      const bh = sampleWalkableBridgeHeight(tx, tz, refY, cols, 1.4);
      const sy = bh !== null ? Math.max(gh, bh) : gh;
      if (!this.traits.canSwim && sy < WATER_LEVEL - 0.35) {
        return { ok: false, y: sy };
      }
      if (
        isCapsuleBlocked(
          tx,
          sy,
          tz,
          colProf.bodyRadius + 0.1,
          colProf.bodyHeight,
          cols,
          dynCarts,
        )
      ) {
        return { ok: false, y: sy };
      }
      return { ok: true, y: sy };
    };

    const direct = isSpotValid(prefX, prefZ);
    if (direct.ok) return { x: prefX, y: direct.y, z: prefZ };

    for (let rad = 1.2; rad <= 7.2; rad += 1.2) {
      for (let a = 0; a < 10; a++) {
        const ang = (a / 10) * Math.PI * 2;
        const tx = prefX + Math.sin(ang) * rad;
        const tz = prefZ + Math.cos(ang) * rad;
        const check = isSpotValid(tx, tz);
        if (check.ok) return { x: tx, y: check.y, z: tz };
      }
    }

    const land = findNearestValidLand(prefX, prefZ, 2.2, 0.52, 16);
    return { x: land.x, y: land.y, z: land.z };
  }

  private enterDrinkState(duration: number): void {
    this.enterState('drink', duration);
    if (this.traits.canFly || this.traits.aquaticOnly) return;
    findShorelineDrinkSpot(
      this.position.x,
      this.position.z,
      this.seedPhase + this.nextRand() * 2.0,
      _shoreScratch,
    );
    if (_shoreScratch.found) {
      this.drinkFaceYaw = _shoreScratch.faceYaw;
      const dist = Math.hypot(
        _shoreScratch.landX - this.position.x,
        _shoreScratch.landZ - this.position.z,
      );
      if (dist > 1.25) {
        this.blackboard.targetX = _shoreScratch.landX;
        this.blackboard.targetZ = _shoreScratch.landZ;
        this.blackboard.hasTarget = true;
        this.blackboard.lastDistToTarget = dist;
        this.blackboard.stateTimer = duration + Math.min(8, dist * 0.5);
      } else {
        this.blackboard.hasTarget = false;
      }
    }
  }

  /**
   * Synchronizes terrain alignment, motion telemetry, rig transform, and skeletal blend weights
   * after external transport systems (mount / cart / leash) move this animal.
   */
  public syncTransportVisuals(
    dt: number,
    elapsed: number,
    colliders?: readonly import('../types').WorldCollider[],
    cartPullLoad = 0,
    lodTier: AnimalAnimationLodTier = 'near',
  ): void {
    const profile = getAnimalLocomotionProfile(this.species);
    const ctrl = this.locomotionCtrl;
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    ctrl.smoothedSpeed = THREE.MathUtils.damp(ctrl.smoothedSpeed, speed, 14, Math.max(0.001, dt));
    ctrl.visualTurnRate = THREE.MathUtils.damp(ctrl.visualTurnRate, this.turnRate, 12, Math.max(0.001, dt));
    ctrl.cartPullLoad = cartPullLoad;
    ctrl.lodTier = lodTier;

    if (ctrl.hurtTimer > 0) ctrl.hurtTimer = Math.max(0, ctrl.hurtTimer - dt);
    if (ctrl.attackTimer > 0) ctrl.attackTimer = Math.max(0, ctrl.attackTimer - dt);

    const def = getAnimalDefinition(this.species);
    sampleTerrainAlignment(
      this.position.x,
      this.position.z,
      this.yaw,
      Math.max(0.5, this.traits.bodyRadius * 1.15),
      Math.max(0.32, this.traits.bodyRadius * 0.65),
      this.position.y,
      this.blackboard.airborne,
      this.blackboard.inWater,
      Boolean(this.traits.aquaticOnly),
      colliders,
      _terrainSampleScratch,
    );
    ctrl.terrainPitch = THREE.MathUtils.damp(ctrl.terrainPitch, _terrainSampleScratch.pitch, 9.5, Math.max(0.001, dt));
    ctrl.terrainRoll = THREE.MathUtils.damp(ctrl.terrainRoll, _terrainSampleScratch.roll, 9.5, Math.max(0.001, dt));
    ctrl.aheadSlope = _terrainSampleScratch.aheadSlope;

    ctrl.animationState = resolveAnimalAnimationState(
      this.behaviorState,
      ctrl,
      speed,
      this.traits.walkSpeed,
      profile.fastWalkSpeed,
      this.traits.runSpeed,
      this.blackboard.inWater,
      this.blackboard.airborne,
      this.isDead,
      this.behaviorState === 'led' ||
        this.leaderPlayerId !== null ||
        this.caravanLeaderAnimalId !== null,
      this.behaviorState === 'mounted' || this.getOccupiedSeatCount() > 0,
      this.behaviorState === 'pulling_cart' || this.cartId !== null,
    );

    syncMotionTelemetry(ctrl, this.motion, def.sprintSpeed, profile.eatDuration);
    this.lastTransportSyncElapsed = elapsed;

    if (this.rig) {
      const animDt = this.lastRigStepElapsed === elapsed ? 0 : dt;
      this.lastRigStepElapsed = elapsed;
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      this.syncEquipmentToRig();
      this.rig.updateAnimation(
        animDt,
        elapsed,
        this.behaviorState,
        speed,
        this.blackboard.airborne,
        this.altitude,
        this.seedPhase,
        this.blackboard.inWater,
        this.turnRate,
        this.motion,
      );
    }
  }

  /**
   * Continuous kinematics & animation update. Stops cleanly when dead.
   */
  public stepKinematics(dt: number, elapsed: number, ctx: WildlifeTickContext): void {
    const profile = getAnimalLocomotionProfile(this.species);
    const def = getAnimalDefinition(this.species);
    const ctrl = this.locomotionCtrl;

    if (this.distSqToPlayer < 35 * 35) ctrl.lodTier = 'near';
    else if (this.distSqToPlayer < 80 * 80) ctrl.lodTier = 'medium';
    else if (this.distSqToPlayer < 130 * 130) ctrl.lodTier = 'far';
    else ctrl.lodTier = 'very_far';

    if (ctrl.hurtTimer > 0) ctrl.hurtTimer = Math.max(0, ctrl.hurtTimer - dt);
    if (ctrl.attackTimer > 0) ctrl.attackTimer = Math.max(0, ctrl.attackTimer - dt);
    if (this.feedCooldownTimer > 0) this.feedCooldownTimer = Math.max(0, this.feedCooldownTimer - dt);
    if (this.rerouteCooldown > 0) this.rerouteCooldown = Math.max(0, this.rerouteCooldown - dt);
    if (this.eatAudioCooldown > 0) this.eatAudioCooldown = Math.max(0, this.eatAudioCooldown - dt);

    if (this.isDead) {
      this.behaviorState = 'dead';
      this.deathAge += dt;
      this.velocity.set(0, 0, 0);
      this.altitude = 0;
      this.blackboard.airborne = false;
      ctrl.jumpPhase = 'none';
      ctrl.smoothedSpeed = 0;
      ctrl.animationState = 'DEATH';
      this.lastObservedBehaviorState = 'dead';
      this.prevJumpPhase = 'none';
      this.prevRemoteAirborne = false;
      this.lastVerticalGrounded = true;
      this.rig?.consumePendingStepEvent();
      syncMotionTelemetry(ctrl, this.motion, def.sprintSpeed, profile.eatDuration);
      if (this.rig) {
        this.rig.root.position.copy(this.position);
        this.rig.root.rotation.y = this.yaw;
        this.rig.root.scale.setScalar(this.scale);
        this.rig.updateAnimation(dt, elapsed, 'dead', 0, false, 0, this.seedPhase, false, 0, this.motion);
      }
      return;
    }

    if (this.networkRemoteControlled || this.isRemotelyDrivenMount) {
      if (this.hasRemoteTarget) {
        const dx = this.remoteTargetX - this.position.x;
        const dz = this.remoteTargetZ - this.position.z;
        const distSq = dx * dx + dz * dz;
        const prevYaw = this.yaw;
        if (distSq > 100) {
          this.position.set(this.remoteTargetX, this.remoteTargetY, this.remoteTargetZ);
          this.altitude = this.remoteTargetAltitude;
          this.yaw = this.remoteTargetYaw;
          this.velocity.set(0, 0, 0);
          ctrl.smoothedSpeed = 0;
        } else {
          const prevX = this.position.x;
          const prevZ = this.position.z;
          const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
          const ageSec = this.remoteLastSyncAt > 0 ? Math.max(0, Math.min(0.14, (nowMs - this.remoteLastSyncAt) / 1000)) : 0;
          const predX = this.remoteTargetX + this.remoteVelX * ageSec;
          const predZ = this.remoteTargetZ + this.remoteVelZ * ageSec;

          this.position.x = THREE.MathUtils.damp(this.position.x, predX, 14, dt);
          this.position.y = THREE.MathUtils.damp(this.position.y, this.remoteTargetY, 14, dt);
          this.position.z = THREE.MathUtils.damp(this.position.z, predZ, 14, dt);
          this.altitude = THREE.MathUtils.damp(this.altitude, this.remoteTargetAltitude, 14, dt);
          this.yaw = dampAngle(this.yaw, this.remoteTargetYaw, 14, dt);

          const safeDt = Math.max(0.008, dt);
          const vx = (this.position.x - prevX) / safeDt;
          const vz = (this.position.z - prevZ) / safeDt;
          const spd = Math.hypot(vx, vz);
          const maxSpd = Math.max(this.traits.runSpeed, def.sprintSpeed);
          if (spd > maxSpd) {
            const sc = maxSpd / spd;
            this.velocity.set(vx * sc, 0, vz * sc);
          } else {
            this.velocity.set(vx, 0, vz);
          }
          ctrl.smoothedSpeed = Math.hypot(this.velocity.x, this.velocity.z);
          this.turnRate = normalizeAngle(this.yaw - prevYaw) / safeDt;
          ctrl.visualTurnRate = THREE.MathUtils.damp(ctrl.visualTurnRate, this.turnRate, 10, dt);
        }
      } else {
        this.velocity.set(0, 0, 0);
        ctrl.smoothedSpeed = 0;
      }

      ctrl.jumpPhase = this.blackboard.airborne ? 'airborne' : 'none';
      const remoteColliders = ctx.isNearPlayer ? ctx.queryCollidersNear(this.position.x, this.position.z) : undefined;
      sampleTerrainAlignment(
        this.position.x,
        this.position.z,
        this.yaw,
        Math.max(0.5, this.traits.bodyRadius * 1.15),
        Math.max(0.32, this.traits.bodyRadius * 0.65),
        this.position.y,
        this.blackboard.airborne,
        this.blackboard.inWater,
        Boolean(this.traits.aquaticOnly),
        remoteColliders,
        _terrainSampleScratch,
      );
      ctrl.terrainPitch = THREE.MathUtils.damp(ctrl.terrainPitch, _terrainSampleScratch.pitch, 9, dt);
      ctrl.terrainRoll = THREE.MathUtils.damp(ctrl.terrainRoll, _terrainSampleScratch.roll, 9, dt);
      const actualSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      ctrl.animationState = resolveAnimalAnimationState(
        this.behaviorState,
        ctrl,
        actualSpeed,
        this.traits.walkSpeed,
        profile.fastWalkSpeed,
        this.traits.runSpeed,
        this.blackboard.inWater,
        this.blackboard.airborne,
        this.isDead,
        this.behaviorState === 'led',
        this.behaviorState === 'mounted' || this.getOccupiedSeatCount() > 0,
        this.behaviorState === 'pulling_cart',
      );
      syncMotionTelemetry(ctrl, this.motion, def.sprintSpeed, profile.eatDuration);

      if (this.rig) {
        this.rig.root.position.copy(this.position);
        this.rig.root.rotation.y = this.yaw;
        this.rig.root.scale.setScalar(this.scale);
        this.syncEquipmentToRig();
        this.rig.updateAnimation(
          dt,
          elapsed,
          this.behaviorState,
          actualSpeed,
          this.blackboard.airborne,
          this.altitude,
          this.seedPhase,
          this.blackboard.inWater,
          this.turnRate,
          this.motion,
        );
      }
      this.emitPresentationAudio(ctx, actualSpeed, false, true);
      return;
    }

    // Active transport states ('mounted', 'led', 'pulling_cart') are driven externally by their systems.
    // Wait for their same-frame syncTransportVisuals call so rig animations never lag 1 frame behind!
    if (
      this.behaviorState === 'mounted' ||
      this.behaviorState === 'led' ||
      this.behaviorState === 'pulling_cart' ||
      this.getOccupiedSeatCount() > 0
    ) {
      const syncedRecently =
        this.lastTransportSyncElapsed >= 0 &&
        Math.abs(elapsed - this.lastTransportSyncElapsed) < 0.25;
      if (!syncedRecently && this.rig) {
        const speed = Math.hypot(this.velocity.x, this.velocity.z);
        ctrl.animationState = resolveAnimalAnimationState(
          this.behaviorState,
          ctrl,
          speed,
          this.traits.walkSpeed,
          profile.fastWalkSpeed,
          this.traits.runSpeed,
          this.blackboard.inWater,
          this.blackboard.airborne,
          this.isDead,
          this.behaviorState === 'led',
          this.behaviorState === 'mounted' || this.getOccupiedSeatCount() > 0,
          this.behaviorState === 'pulling_cart',
        );
        syncMotionTelemetry(ctrl, this.motion, def.sprintSpeed, profile.eatDuration);
        this.lastRigStepElapsed = elapsed;
        this.rig.root.position.copy(this.position);
        this.rig.root.rotation.y = this.yaw;
        this.rig.root.scale.setScalar(this.scale);
        this.syncEquipmentToRig();
        this.rig.updateAnimation(
          dt,
          elapsed,
          this.behaviorState,
          speed,
          this.blackboard.airborne,
          this.altitude,
          this.seedPhase,
          this.blackboard.inWater,
          this.turnRate,
          this.motion,
        );
      }
      const isLocallyMounted =
        this.behaviorState === 'mounted' || this.getOccupiedSeatCount() > 0;
      this.emitPresentationAudio(ctx, Math.hypot(this.velocity.x, this.velocity.z), isLocallyMounted, false);
      return;
    }

    const bb = this.blackboard;

    // Alert hesitation reaction before bolting
    if (ctrl.alertFleePending && this.behaviorState === 'alert') {
      ctrl.alertReactionTimer -= dt;
      if (this.alertLookYaw !== null) {
        const prevYaw = this.yaw;
        this.yaw = dampAngle(this.yaw, this.alertLookYaw, 8.0, dt);
        this.turnRate = normalizeAngle(this.yaw - prevYaw) / Math.max(0.008, dt);
      }
      if (ctrl.alertReactionTimer <= 0) {
        ctrl.alertFleePending = false;
        const fleeDur =
          this.traits.temperament === 'neutral' || this.traits.temperament === 'predator'
            ? 2.8 + this.nextRand() * 1.5
            : 4.5;
        this.enterState('flee', fleeDur);
        this.pickFleeTarget(this.pendingFleeFromX, this.pendingFleeFromZ, ctx.isVillageClearance);
      }
    } else if (this.behaviorState === 'alert' && this.alertLookYaw !== null) {
      const prevYaw = this.yaw;
      this.yaw = dampAngle(this.yaw, this.alertLookYaw, 6.0, dt);
      this.turnRate = normalizeAngle(this.yaw - prevYaw) / Math.max(0.008, dt);
    }

    // Idle sub-behavior progression (unsynchronized per-animal)
    if (this.behaviorState === 'idle') {
      ctrl.idleSubTimer -= dt;
      if (ctrl.idleSubTimer <= 0) {
        const idx = Math.floor(this.nextRand() * IDLE_VARIATION_POOL.length);
        const nextSub = IDLE_VARIATION_POOL[idx];
        ctrl.idleSubBehavior = nextSub;
        ctrl.idleSubTimer = 1.6 + this.nextRand() * 3.4;
        if (nextSub === 'grazing_step' && !this.traits.aquaticOnly && !bb.hasTarget) {
          const stepAngle = this.yaw + (this.nextRand() - 0.5) * 1.4;
          const tx = this.position.x + Math.sin(stepAngle) * (1.2 + this.nextRand() * 1.1);
          const tz = this.position.z + Math.cos(stepAngle) * (1.2 + this.nextRand() * 1.1);
          if (this.isValidHabitatPoint(tx, tz, ctx.isVillageClearance)) {
            bb.targetX = tx;
            bb.targetZ = tz;
            bb.hasTarget = true;
            bb.lastDistToTarget = Math.hypot(tx - this.position.x, tz - this.position.z);
          }
        }
      }
    }

    // Eat / graze multi-phase cadence: 0=lower head, 1=nibble, 2=lift head look around
    if (this.behaviorState === 'eat') {
      ctrl.eatSubTimer -= dt;
      if (ctrl.eatSubTimer <= 0) {
        if (ctrl.eatSubPhase === 0) {
          ctrl.eatSubPhase = 1;
          ctrl.eatSubTimer = 2.0 + this.nextRand() * 1.8;
        } else if (ctrl.eatSubPhase === 1) {
          ctrl.eatSubPhase = 2;
          ctrl.eatSubTimer = 0.85 + this.nextRand() * 0.75;
          ctrl.eatLookYawOffset = (this.nextRand() - 0.5) * 0.8;
        } else {
          ctrl.eatSubPhase = 0;
          ctrl.eatSubTimer = 0.4;
        }
      }
    }

    let desiredSpeed = 0;
    const isCompanionDog = this.species === 'dog' && this.isTamedOrOwned();
    const isCompanionFollowing =
      isCompanionDog && this.companionCommand !== 'sit' && this.companionCommand !== 'stay';
    if (this.steerSideTimer > 0) {
      this.steerSideTimer = Math.max(0, this.steerSideTimer - dt);
      if (this.steerSideTimer <= 0) {
        this.steerSidePref = 0;
      }
    }
    if (this.behaviorState === 'sit') {
      desiredSpeed = 0;
    } else if (this.behaviorState === 'wander' || this.behaviorState === 'swim' || (this.behaviorState === 'drink' && bb.hasTarget)) {
      if (isCompanionDog && bb.hasTarget) {
        const distRem = Math.hypot(bb.targetX - this.position.x, bb.targetZ - this.position.z);
        desiredSpeed = distRem > 3.2 ? profile.fastWalkSpeed : this.traits.walkSpeed;
      } else {
        desiredSpeed = this.traits.walkSpeed;
      }
    } else if (this.behaviorState === 'idle' && ctrl.idleSubBehavior === 'grazing_step' && bb.hasTarget) {
      desiredSpeed = this.traits.walkSpeed * 0.72;
    } else if (this.behaviorState === 'flee' || this.behaviorState === 'chase') {
      if (isCompanionDog && bb.hasTarget) {
        const distRem = Math.hypot(bb.targetX - this.position.x, bb.targetZ - this.position.z);
        desiredSpeed =
          distRem > 12.0 && !this.staminaState.exhausted
            ? (this.traits.sprintSpeed ?? this.traits.runSpeed)
            : this.traits.runSpeed;
      } else {
        desiredSpeed = this.traits.runSpeed;
      }
    }

    const colProfile = this.getCollisionProfile(_animalProfileScratch);
    const dynCarts = ctx.getDynamicCartObstacles?.();
    const dynAnimals = ctx.getDynamicAnimalObstacles?.();
    const physLod = computePhysicsLodTier(this.distSqToPlayer);
    const colLayer = this.hasCapability('canRide')
      ? CollisionLayer.RIDEABLE_ANIMAL
      : CollisionLayer.ANIMAL;

    const colliders =
      !this.traits.canFly && !this.traits.aquaticOnly && (ctx.isNearPlayer || physLod !== 'far')
        ? ctx.queryCollidersNear(this.position.x, this.position.z)
        : undefined;

    const speed = stepLocomotionSpeedAndTurns(
      ctrl,
      desiredSpeed,
      ctrl.aheadSlope,
      profile,
      dt,
    );

    let moved = false;
    let knownNextH: number | null = null;
    const prevYawForTurn = this.yaw;

    if (speed > 0.04 && bb.hasTarget) {
      // Advance intermediate breadcrumb waypoints immediately on approach so companion dogs never pause mid-path
      if (isCompanionFollowing && !this.companionFollowingFinalSlot && this.ownerTrail) {
        const wpDx = bb.targetX - this.position.x;
        const wpDz = bb.targetZ - this.position.z;
        if (wpDx * wpDx + wpDz * wpDz < 1.35 * 1.35) {
          this.ownerTrail.advanceOldest();
          const maxFollowSlope = Math.max(this.traits.maxSlope ?? 0.46, 0.54);
          if (
            hasClearPathForAnimal(
              this.position.x,
              this.position.z,
              this.position.y,
              this.companionGoalX,
              this.companionGoalZ,
              colProfile.bodyRadius,
              colProfile.bodyHeight,
              Boolean(this.traits.canSwim),
              maxFollowSlope,
              ctx.queryCollidersNear,
              dynCarts,
              this.traits.habitat === 'amphibious',
            )
          ) {
            this.companionFollowingFinalSlot = true;
            bb.targetX = this.companionGoalX;
            bb.targetZ = this.companionGoalZ;
          } else {
            const nextWp = { x: this.companionGoalX, z: this.companionGoalZ };
            const hasWp = this.ownerTrail.selectWaypoint(
              this.position.x,
              this.position.z,
              this.position.y,
              colProfile.bodyRadius,
              colProfile.bodyHeight,
              Boolean(this.traits.canSwim),
              maxFollowSlope,
              ctx.queryCollidersNear,
              nextWp,
              dynCarts,
              this.traits.habitat === 'amphibious',
            );
            this.companionFollowingFinalSlot = !hasWp;
            bb.targetX = nextWp.x;
            bb.targetZ = nextWp.z;
          }
        }
      }

      const dx = bb.targetX - this.position.x;
      const dz = bb.targetZ - this.position.z;
      const dist = Math.hypot(dx, dz);

      const chasingPlayer =
        bb.chaseTargetId !== null &&
        (bb.chaseTargetId === 'player' || this.aggroPlayerTimer > 0);
      const companionAttacking = isCompanionDog && this.combatTargetId !== null;
      const stopRadius = chasingPlayer
        ? colProfile.bodyRadius + 1.25
        : companionAttacking
          ? colProfile.bodyRadius + 0.8
          : isCompanionDog
            ? 0.55
            : this.behaviorState === 'drink'
              ? 1.25
              : 0.95;

      if (dist < stopRadius) {
        bb.hasTarget = false;
        this.companionStuckTimer = 0;
        if (!chasingPlayer) {
          if (this.traits.aquaticOnly) {
            this.pickWanderTarget(ctx.isVillageClearance);
          } else if (this.behaviorState === 'wander' || this.behaviorState === 'swim') {
            this.enterState('idle', 1.8 + this.nextRand() * 3.0);
          }
        }
        this.velocity.set(0, 0, 0);
      } else {
        const rawDirX = dx / dist + this.steerBiasX * 0.35;
        const rawDirZ = dz / dist + this.steerBiasZ * 0.35;
        const rawLen = Math.hypot(rawDirX, rawDirZ) || 1;
        const effectiveSlopeLimit = isCompanionFollowing
          ? Math.max(this.traits.maxSlope ?? 0.46, 0.56)
          : (this.traits.maxSlope ?? 0.46);
        computeSteeredDirection(
          this.position.x,
          this.position.z,
          this.position.y,
          this.yaw,
          rawDirX / rawLen,
          rawDirZ / rawLen,
          speed,
          colProfile.bodyRadius,
          Boolean(this.traits.canSwim),
          this.traits.canFly,
          Boolean(this.traits.aquaticOnly),
          Boolean(this.traits.domestic || this.isTamedOrOwned()),
          effectiveSlopeLimit,
          ctx.isVillageClearance,
          colliders,
          _steerScratch,
          dynCarts,
          colProfile.bodyHeight,
          {
            amphibious: this.traits.habitat === 'amphibious',
            isFollowing: isCompanionFollowing,
            targetDist: dist,
            sidePreference: this.steerSidePref,
          },
        );

        let nx = _steerScratch.dirX;
        let nz = _steerScratch.dirZ;
        if (!_steerScratch.blocked && Math.abs(_steerScratch.chosenOffset ?? 0) > 0.22) {
          this.steerSidePref = Math.sign(_steerScratch.chosenOffset!);
          this.steerSideTimer = 1.4;
        }

        let stepDist = Math.min(speed * dt, Math.max(0, dist - stopRadius * 0.25));
        let stepDx = nx * stepDist;
        let stepDz = nz * stepDist;
        let nextX = this.position.x + stepDx;
        let nextZ = this.position.z + stepDz;

        let blocked = _steerScratch.blocked;
        if (!blocked) {
          if (this.traits.aquaticOnly) {
            const nextH = groundHeightAt(nextX, nextZ);
            knownNextH = nextH;
            if (
              nextH > WATER_LEVEL - 0.5 ||
              nextX * nextX + nextZ * nextZ > (PLAYABLE_RADIUS - 14) * (PLAYABLE_RADIUS - 14)
            ) {
              blocked = true;
            }
          } else if (!this.traits.canFly || (this.traits.canSwim && !bb.airborne)) {
            const bridgeY =
              (ctx.isNearPlayer || isCompanionFollowing) && colliders
                ? sampleWalkableBridgeHeight(nextX, nextZ, this.position.y, colliders, 1.25)
                : null;
            if (bridgeY !== null) {
              knownNextH = bridgeY;
            } else {
              const nextH = groundHeightAt(nextX, nextZ);
              knownNextH = nextH;
              const nextSlope = groundSlopeAt(nextX, nextZ, nextH);
              const rSq = nextX * nextX + nextZ * nextZ;
              const isAmphibiousWild =
                this.traits.habitat === 'amphibious' &&
                !this.traits.domestic &&
                !this.isTamedOrOwned();
              const invalidWater = this.traits.canSwim
                ? isAmphibiousWild
                  ? nextH < WATER_LEVEL - 1.65 || nextH > WATER_LEVEL + 3.4
                  : isCompanionFollowing
                    ? false
                    : nextH < WATER_LEVEL - 2.4
                : nextH < WATER_LEVEL - (isCompanionFollowing ? 0.45 : 0.05);
              const stepClearance = isCompanionFollowing ? 0.42 : 0.16;
              if (
                invalidWater ||
                (nextSlope > effectiveSlopeLimit && nextH > this.position.y + stepClearance) ||
                rSq > (PLAYABLE_RADIUS - 14) * (PLAYABLE_RADIUS - 14) ||
                (!this.traits.domestic && !this.isTamedOrOwned() && ctx.isVillageClearance(nextX, nextZ))
              ) {
                blocked = true;
              }
            }
          }
        }

        // For following companions, never freeze dead on a raycast miss: slide along tangent under solid collider protection
        if (blocked && isCompanionFollowing) {
          const sideSign = this.steerSidePref !== 0 ? this.steerSidePref : 1;
          const tangentYaw = Math.atan2(dx, dz) + sideSign * (Math.PI * 0.48);
          nx = Math.sin(tangentYaw);
          nz = Math.cos(tangentYaw);
          stepDist = Math.min(speed * dt * 0.85, Math.max(0, dist - stopRadius * 0.25));
          stepDx = nx * stepDist;
          stepDz = nz * stepDist;
          nextX = this.position.x + stepDx;
          nextZ = this.position.z + stepDz;
          blocked = false;
        }

        if (blocked) {
          this.velocity.set(0, 0, 0);
          bb.stuckTimer += dt;
          if (this.behaviorState === 'drink') {
            bb.hasTarget = false;
          } else if (isCompanionDog) {
            if (bb.stuckTimer > 1.2) {
              bb.stuckTimer = 0;
              this.steerSidePref = this.steerSidePref === 0 ? 1 : -this.steerSidePref;
              this.steerSideTimer = 1.6;
              this.steerBiasX = (this.nextRand() - 0.5) * 1.4;
              this.steerBiasZ = (this.nextRand() - 0.5) * 1.4;
            }
          } else if (bb.stuckTimer > 1.6) {
            recordAnimalDiagnosticEvent(
              'STUCK_RECOVERY',
              this.id,
              this.species,
              `Blocked state=${this.behaviorState} switching to idle`,
              elapsed,
            );
            this.enterState('idle', 1.4 + this.nextRand() * 1.4);
          } else if (this.rerouteCooldown <= 0) {
            this.rerouteCooldown = 0.45;
            this.pickWanderTarget(ctx.isVillageClearance);
          }
        } else {
          const desiredYaw = Math.atan2(nx, nz);
          const turnLambda = Math.max(3.5, Math.min(11, def.turnSpeed * 2.1));
          const candidateYaw = dampAngle(this.yaw, desiredYaw, turnLambda, dt);
          if (!this.traits.canFly && !this.traits.aquaticOnly && colliders) {
            this.yaw = resolveYawStepWithColliders(
              this.position,
              this.yaw,
              candidateYaw,
              colProfile,
              colliders,
              dynCarts,
              this.id,
              colLayer,
            );
          } else {
            this.yaw = candidateYaw;
          }

          if (!this.traits.canFly && !this.traits.aquaticOnly) {
            const invDt = dt > 0.0005 ? 1 / dt : 0;
            _animalVelScratch.x = nx * speed;
            _animalVelScratch.z = nz * speed;
            const prevPosX = this.position.x;
            const prevPosZ = this.position.z;
            const moveRes = moveBodySubstepped(
              this.position,
              stepDx,
              stepDz,
              this.yaw,
              _animalVelScratch,
              colProfile,
              {
                queryCollidersNear: ctx.queryCollidersNear,
                maxSlope: effectiveSlopeLimit,
                swimmable: Boolean(this.traits.canSwim),
                maxWaterDepth: this.traits.canSwim ? 1.65 : isCompanionFollowing ? 0.55 : 0.32,
                layer: colLayer,
                selfId: this.id,
                lod: physLod,
                dynamicBoxes: dynCarts,
                dynamicCircles: physLod === 'high' ? dynAnimals : undefined,
              },
            );
            moved = true;
            this.velocity.set(
              (this.position.x - prevPosX) * invDt,
              0,
              (this.position.z - prevPosZ) * invDt,
            );
            if (moveRes.blockedRatio > 0.72 && !chasingPlayer && !isCompanionFollowing) {
              bb.stuckTimer += dt;
            }
          } else {
            this.position.x = nextX;
            this.position.z = nextZ;
            moved = true;
            const invDt = dt > 0.0005 ? 1 / dt : 0;
            this.velocity.set(stepDx * invDt, 0, stepDz * invDt);
          }

          // Occasional natural bounding hop for small/agile jumpers (never while eating or climbing sheer drops)
          if (
            def.canJump &&
            !this.traits.canFly &&
            !bb.inWater &&
            this.behaviorState !== 'eat' &&
            stepDist > 0.01 &&
            ctrl.aheadSlope < 0.42 &&
            (def.animationGait === 'hopper' ||
              (this.behaviorState === 'flee' && this.nextRand() < 0.025)) &&
            ctrl.jumpCooldownTimer <= 0 &&
            ctrl.jumpPhase === 'none'
          ) {
            triggerAnimalJump(ctrl, profile, Math.max(4.0, def.jumpStrength * 0.72), true);
          }

          if (isCompanionFollowing) {
            // Companion dog net-displacement stuck watchdog & staged recovery
            const prevStuckTimer = this.companionStuckTimer;
            this.companionStuckTimer += dt;
            const dispSinceAnchor = Math.hypot(
              this.position.x - this.companionStuckAnchorX,
              this.position.z - this.companionStuckAnchorZ,
            );
            const goalDist = Math.hypot(
              this.companionGoalX - this.position.x,
              this.companionGoalZ - this.position.z,
            );
            if (dispSinceAnchor >= 1.65) {
              this.companionStuckTimer = 0;
              this.companionStuckAnchorX = this.position.x;
              this.companionStuckAnchorZ = this.position.z;
              this.steerBiasX *= 0.5;
              this.steerBiasZ *= 0.5;
            } else if (this.companionStuckTimer > 4.0 && goalDist > 4.5) {
              const safe = this.findSafeCompanionSpot(
                this.companionGoalX,
                this.companionGoalZ,
                this.position.y,
                ctx,
              );
              this.position.set(safe.x, safe.y, safe.z);
              this.velocity.set(0, 0, 0);
              this.companionStuckTimer = 0;
              this.companionStuckAnchorX = safe.x;
              this.companionStuckAnchorZ = safe.z;
              this.steerSidePref = 0;
              this.steerBiasX = 0;
              this.steerBiasZ = 0;
            } else if (Math.floor(this.companionStuckTimer / 1.35) > Math.floor(prevStuckTimer / 1.35)) {
              this.steerSidePref = this.steerSidePref === 0 ? 1 : -this.steerSidePref;
              this.steerSideTimer = 1.6;
              this.steerBiasX = (this.nextRand() - 0.5) * 1.6;
              this.steerBiasZ = (this.nextRand() - 0.5) * 1.6;
              this.ownerTrail?.advanceOldest();
            }
          } else {
            if (Math.abs(dist - bb.lastDistToTarget) < 0.04 * dt) {
              bb.stuckTimer += dt;
              if (bb.stuckTimer > 2.2) {
                this.pickWanderTarget(ctx.isVillageClearance);
                bb.stuckTimer = 0;
              }
            } else {
              bb.stuckTimer = 0;
            }
            bb.lastDistToTarget = dist;

            // Windowed 2.0s net-displacement watchdog prevents pacing back-and-forth traps
            if (!chasingPlayer) {
              this.stuckWindowTimer += dt;
              if (this.stuckWindowTimer >= 2.0) {
                const netDisp = Math.hypot(
                  this.position.x - this.stuckAnchorX,
                  this.position.z - this.stuckAnchorZ,
                );
                if (netDisp < 0.45) {
                  recordAnimalDiagnosticEvent(
                    'STUCK_RECOVERY',
                    this.id,
                    this.species,
                    `Low net displacement (${netDisp.toFixed(2)}m in 2s), rotating away`,
                    elapsed,
                  );
                  this.yaw = normalizeAngle(this.yaw + (this.nextRand() < 0.5 ? 1.85 : -1.85));
                  if (this.rerouteCooldown <= 0) {
                    this.rerouteCooldown = 0.5;
                    this.pickWanderTarget(ctx.isVillageClearance);
                  }
                }
                this.stuckWindowTimer = 0;
                this.stuckAnchorX = this.position.x;
                this.stuckAnchorZ = this.position.z;
              }
            }
          }
        }
      }
    } else {
      if (this.behaviorState === 'drink' && this.drinkFaceYaw !== null && !bb.hasTarget) {
        this.yaw = dampAngle(this.yaw, this.drinkFaceYaw, 5.5, dt);
      }
      this.velocity.set(0, 0, 0);
      this.stuckWindowTimer = 0;
      this.stuckAnchorX = this.position.x;
      this.stuckAnchorZ = this.position.z;
      this.companionStuckTimer = 0;
      this.companionStuckAnchorX = this.position.x;
      this.companionStuckAnchorZ = this.position.z;

      // Ensure stationary animals still cleanly depenetrate from carts/rocks/walls/other herds
      if (!this.traits.canFly && !this.traits.aquaticOnly && colliders && physLod === 'high') {
        resolveOrientedBodyColliders(
          this.position,
          this.yaw,
          null,
          colProfile,
          colliders,
          {
            layer: colLayer,
            selfId: this.id,
            lod: 'high',
            iterations: 2,
            dynamicBoxes: dynCarts,
            dynamicCircles: dynAnimals,
          },
        );
      }
    }

    const rawTurn = normalizeAngle(this.yaw - prevYawForTurn) / Math.max(0.008, dt);
    this.turnRate = rawTurn;
    ctrl.visualTurnRate = THREE.MathUtils.damp(ctrl.visualTurnRate, rawTurn, 10, dt);

    // Authoritative vertical terrain/bridge placement, water hysteresis, jump arc & flight altitude
    if (this.traits.aquaticOnly) {
      const bedY = knownNextH ?? groundHeightAt(this.position.x, this.position.z);
      const targetSubY = Math.min(
        WATER_LEVEL - 0.35,
        Math.max(bedY + 0.25, WATER_LEVEL - bb.swimDepth),
      );
      this.position.y = THREE.MathUtils.damp(this.position.y, targetSubY, 6, dt);
      bb.inWater = true;
      this.altitude = 0;
      this.verticalGrounded = true;
      this.verticalDropVel = 0;
    } else if (this.traits.canFly && (bb.airborne || bb.targetAltitude > 0.5)) {
      const groundY = Math.max(WATER_LEVEL + 0.05, groundHeightAt(this.position.x, this.position.z));
      this.altitude = THREE.MathUtils.damp(this.altitude, bb.targetAltitude, 3.2, dt);
      if (this.altitude < 0.18 && bb.targetAltitude <= 0.05) {
        bb.airborne = false;
        this.altitude = 0;
      } else if (bb.targetAltitude > 0.5) {
        bb.airborne = true;
      }
      this.position.y = groundY;
      bb.inWater = false;
      this.verticalGrounded = true;
      this.verticalDropVel = 0;
    } else if (this.traits.canSwim) {
      sampleAnimalGroundSurface(
        this.position.x,
        this.position.z,
        this.yaw,
        this.traits.bodyRadius,
        this.position.y,
        ctrl.lodTier,
        colliders,
        _groundSurfaceScratch,
      );
      const surfY = _groundSurfaceScratch.groundY;
      const waterDepth = WATER_LEVEL - surfY;
      if (_groundSurfaceScratch.onBridge) {
        bb.inWater = false;
      } else if (!bb.inWater && waterDepth > 0.22) {
        bb.inWater = true;
      } else if (bb.inWater && waterDepth < 0.08) {
        bb.inWater = false;
      }

      const targetY = bb.inWater ? WATER_LEVEL - 0.05 : surfY;
      const dy = targetY - this.position.y;
      if (Math.abs(dy) > 0.022) {
        this.position.y = THREE.MathUtils.damp(this.position.y, targetY, 16, dt);
      } else if (Math.abs(dy) > 0.002 && !moved) {
        this.position.y = targetY;
      }
      this.verticalGrounded = true;
      this.verticalDropVel = 0;

      const jumpRes = stepJumpStateMachine(ctrl, profile, this.altitude, dt, 22);
      this.altitude = jumpRes.newAltitude;
      bb.airborne = !jumpRes.groundedNow;
    } else {
      sampleAnimalGroundSurface(
        this.position.x,
        this.position.z,
        this.yaw,
        this.traits.bodyRadius,
        this.position.y,
        ctrl.lodTier,
        colliders,
        _groundSurfaceScratch,
      );
      const floorY = _groundSurfaceScratch.onBridge
        ? _groundSurfaceScratch.groundY
        : Math.max(WATER_LEVEL + 0.05, _groundSurfaceScratch.groundY);
      bb.inWater = false;

      if (this.verticalGrounded) {
        const diff = floorY - this.position.y;
        if (diff < -0.28) {
          this.verticalGrounded = false;
          this.verticalDropVel = 0;
        } else if (Math.abs(diff) > 0.022) {
          this.position.y = THREE.MathUtils.damp(this.position.y, floorY, 18, dt);
        }
      }

      if (!this.verticalGrounded) {
        this.verticalDropVel -= 22 * dt;
        this.position.y += this.verticalDropVel * dt;
        if (this.position.y <= floorY + 0.015) {
          this.position.y = floorY;
          this.verticalDropVel = 0;
          this.verticalGrounded = true;
        }
      }

      const jumpRes = stepJumpStateMachine(ctrl, profile, this.altitude, dt, 22);
      this.altitude = jumpRes.newAltitude;
      bb.airborne = !jumpRes.groundedNow;
    }

    // Release-gated vertical oscillation detector (zero overhead in release builds)
    if (
      isAnimalDiagnosticsEnabled() &&
      !this.traits.aquaticOnly &&
      !this.traits.canFly &&
      !bb.airborne &&
      !bb.inWater
    ) {
      const vertDelta = this.position.y - this.prevKinematicsY;
      const sign = Math.abs(vertDelta) > 0.03 ? (vertDelta > 0 ? 1 : -1) : 0;
      this.verticalOscWindowTimer += dt;
      if (sign !== 0 && this.prevVerticalDeltaSign !== 0 && sign !== this.prevVerticalDeltaSign) {
        this.verticalSignFlips++;
      }
      if (sign !== 0) {
        this.prevVerticalDeltaSign = sign;
      }
      if (this.verticalOscWindowTimer >= 1.2) {
        if (this.verticalSignFlips >= 4) {
          recordAnimalDiagnosticEvent(
            'VERTICAL_OSCILLATION',
            this.id,
            this.species,
            `Detected ${this.verticalSignFlips} vertical reversals within 1.2s at y=${this.position.y.toFixed(3)}`,
            elapsed,
          );
        }
        this.verticalSignFlips = 0;
        this.verticalOscWindowTimer = 0;
      }
    }
    this.prevKinematicsY = this.position.y;

    // Terrain pitch/roll alignment (damped cleanly for natural hillside footing)
    if (ctrl.lodTier === 'near' || ctrl.lodTier === 'medium') {
      sampleTerrainAlignment(
        this.position.x,
        this.position.z,
        this.yaw,
        Math.max(0.45, this.traits.bodyRadius * 1.15),
        Math.max(0.3, this.traits.bodyRadius * 0.65),
        this.position.y,
        bb.airborne,
        bb.inWater,
        Boolean(this.traits.aquaticOnly),
        colliders,
        _terrainSampleScratch,
      );
      ctrl.terrainPitch = THREE.MathUtils.damp(ctrl.terrainPitch, _terrainSampleScratch.pitch, 9.0, dt);
      ctrl.terrainRoll = THREE.MathUtils.damp(ctrl.terrainRoll, _terrainSampleScratch.roll, 9.0, dt);
      ctrl.aheadSlope = _terrainSampleScratch.aheadSlope;
    }

    // Smooth world-anchor tether boundary containment (autonomous AI preserved without snapping/teleporting/escape)
    if (this.tetherAnchorId !== null) {
      this.enforceWorldTetherConstraint(dt, ctx);
    }

    const actualSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    ctrl.animationState = resolveAnimalAnimationState(
      this.behaviorState,
      ctrl,
      actualSpeed,
      this.traits.walkSpeed,
      profile.fastWalkSpeed,
      this.traits.runSpeed,
      bb.inWater,
      bb.airborne,
      this.isDead,
      false,
      false,
      false,
    );
    syncMotionTelemetry(ctrl, this.motion, def.sprintSpeed, profile.eatDuration);

    if (this.rig) {
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      this.syncEquipmentToRig();
      this.rig.updateAnimation(
        dt,
        elapsed,
        this.behaviorState,
        actualSpeed,
        bb.airborne,
        this.altitude,
        this.seedPhase,
        bb.inWater,
        this.turnRate,
        this.motion,
      );
    }
    this.emitPresentationAudio(ctx, actualSpeed, false, false);
  }

  private emitPresentationAudio(
    ctx: WildlifeTickContext,
    speed: number,
    isLocallyMounted: boolean,
    isRemoteState: boolean,
  ): void {
    const ctrl = this.locomotionCtrl;
    const bb = this.blackboard;
    const canEmit = ctx.isNearPlayer && !this.isDead && this.distSqToPlayer <= 36 * 36;

    // 1. Eating transition (wild, tamed, companion, caravan, or remote multiplayer client)
    if (canEmit && this.behaviorState === 'eat' && this.lastObservedBehaviorState !== 'eat') {
      if (this.eatAudioCooldown <= 0) {
        this.eatAudioCooldown = 5.0;
        ctx.onAnimalEat?.(
          this.id,
          this.species,
          this.position.x,
          this.position.y + this.altitude,
          this.position.z,
        );
      }
    }
    this.lastObservedBehaviorState = this.behaviorState;

    // 1b. Dog-only state-transition bark (alert/chase entry or new threat target only)
    if (this.species === 'dog') {
      const prevDogState = this.dogLastBarkState;
      const inThreatState = this.behaviorState === 'chase' || this.behaviorState === 'alert';
      const threatKey = inThreatState ? (this.combatTargetId || bb.chaseTargetId || '') : '';
      const enteredThreat =
        inThreatState &&
        prevDogState !== null &&
        prevDogState !== 'chase' &&
        prevDogState !== 'alert';
      const acquiredNewThreat =
        this.behaviorState === 'chase' &&
        threatKey !== '' &&
        threatKey !== this.dogLastAlertTargetKey;
      if (canEmit && ctx.onAnimalVocalize && (enteredThreat || acquiredNewThreat)) {
        ctx.onAnimalVocalize(
          this.id,
          'dog',
          this.behaviorState,
          this.position.x,
          this.position.y + this.altitude,
          this.position.z,
        );
      }
      this.dogLastBarkState = this.behaviorState;
      this.dogLastAlertTargetKey = threatKey;
    }

    // Locally mounted animals keep their existing AnimalMountSystem step/jump/land audio
    if (isLocallyMounted) {
      this.rig?.consumePendingStepEvent();
      this.prevJumpPhase = ctrl.jumpPhase;
      this.prevRemoteAirborne = bb.airborne;
      this.lastVerticalGrounded = this.verticalGrounded;
      return;
    }

    // 2. Non-mounted jump & landing transitions (once per event)
    if (canEmit && !this.traits.canFly && !this.traits.aquaticOnly) {
      if (isRemoteState) {
        if (!this.prevRemoteAirborne && bb.airborne) {
          ctx.onAnimalJump?.(this.id, this.species, this.position.x, this.position.y, this.position.z);
        } else if (this.prevRemoteAirborne && !bb.airborne) {
          ctx.onAnimalLand?.(this.id, this.species, this.position.x, this.position.y, this.position.z, bb.inWater, 0.8);
        }
      } else {
        const tookOff =
          (this.prevJumpPhase === 'none' || this.prevJumpPhase === 'preparation') &&
          (ctrl.jumpPhase === 'takeoff' || ctrl.jumpPhase === 'airborne');
        const landedFromJump =
          (this.prevJumpPhase === 'takeoff' ||
            this.prevJumpPhase === 'airborne' ||
            this.prevJumpPhase === 'descent') &&
          ctrl.jumpPhase === 'landing';
        const landedFromDrop =
          !this.lastVerticalGrounded && this.verticalGrounded && ctrl.jumpPhase === 'none';

        if (tookOff) {
          ctx.onAnimalJump?.(this.id, this.species, this.position.x, this.position.y, this.position.z);
        } else if (landedFromJump || landedFromDrop) {
          const impact = landedFromJump
            ? Math.max(0.45, Math.min(1.25, 0.55 + Math.min(0.65, ctrl.jumpPeakAltitude * 0.32)))
            : 0.72;
          ctx.onAnimalLand?.(
            this.id,
            this.species,
            this.position.x,
            this.position.y,
            this.position.z,
            bb.inWater,
            impact,
          );
        }
      }
    }
    this.prevJumpPhase = ctrl.jumpPhase;
    this.prevRemoteAirborne = bb.airborne;
    this.lastVerticalGrounded = this.verticalGrounded;

    // 3. Stride-locked foot-contact step event produced by AnimalRig
    if (!this.rig) return;
    const stepGait = this.rig.consumePendingStepEvent();
    if (canEmit && stepGait !== null && speed > 0.22 && !bb.airborne) {
      ctx.onAnimalStep?.(
        this.id,
        this.species,
        stepGait,
        this.position.x,
        this.position.y,
        this.position.z,
        bb.inWater,
      );
    }
  }

  private enforceWorldTetherConstraint(dt: number, ctx: WildlifeTickContext): void {
    const ax = this.tetherAnchorPoint.x;
    const ay = this.tetherAnchorPoint.y;
    const az = this.tetherAnchorPoint.z;
    const maxLen = Math.max(2.2, this.tetherMaxLength);
    const softRadius = maxLen * 0.86;

    const dx = this.position.x - ax;
    const dz = this.position.z - az;
    const dy = (this.position.y + this.altitude) - ay;
    const horizDist = Math.hypot(dx, dz);
    const dist3d = Math.hypot(dx, dy, dz);

    // Keep wander/flee targets gently inside the tether zone so the animal naturally loops back
    if (this.blackboard.hasTarget) {
      const tdx = this.blackboard.targetX - ax;
      const tdz = this.blackboard.targetZ - az;
      const tDist = Math.hypot(tdx, tdz);
      if (tDist > softRadius) {
        const sc = softRadius / Math.max(0.01, tDist);
        this.blackboard.targetX = ax + tdx * sc;
        this.blackboard.targetZ = az + tdz * sc;
      }
    }

    // Soft perimeter steering near rope limit
    if (horizDist > softRadius && horizDist > 0.001) {
      const nx = dx / horizDist;
      const nz = dz / horizDist;
      const outwardVel = this.velocity.x * nx + this.velocity.z * nz;
      if (outwardVel > 0) {
        const edgeRatio = Math.min(1, (horizDist - softRadius) / Math.max(0.15, maxLen - softRadius));
        this.velocity.x -= nx * outwardVel * (0.45 + 0.55 * edgeRatio);
        this.velocity.z -= nz * outwardVel * (0.45 + 0.55 * edgeRatio);
      }
      // Gently turn inward when pressing near the outer margin
      const inwardYaw = Math.atan2(-nx, -nz);
      this.yaw = dampAngle(this.yaw, inwardYaw, 2.2, dt);
    }

    // Effective horizontal allowance shrinks slightly during high jumps (3D rope geometry)
    const verticalSlackSq = Math.max(0.35, maxLen * maxLen - dy * dy * 0.65);
    const allowedHoriz = Math.min(maxLen, Math.sqrt(verticalSlackSq));

    if (horizDist > allowedHoriz && horizDist > 0.001) {
      const nx = dx / horizDist;
      const nz = dz / horizDist;
      const excess = horizDist - allowedHoriz;
      // Exponential smooth return with strict maximum overhang cap (zero snapping, zero escape)
      const pullFactor = excess > 0.25 ? excess : excess * Math.min(1, dt * 16);
      const nextDist = Math.max(0.1, horizDist - pullFactor);
      this.position.x = ax + nx * nextDist;
      this.position.z = az + nz * nextDist;

      const vr = this.velocity.x * nx + this.velocity.z * nz;
      if (vr > 0) {
        this.velocity.x -= nx * vr;
        this.velocity.z -= nz * vr;
      }

      if (this.behaviorState === 'flee' || this.behaviorState === 'chase') {
        this.pickWanderTarget(ctx.isVillageClearance);
        this.enterState('idle', 1.4 + this.nextRand() * 1.6);
      } else if (this.behaviorState === 'wander' && this.rerouteCooldown <= 0) {
        this.rerouteCooldown = 0.65;
        this.pickWanderTarget(ctx.isVillageClearance);
      }
    }

    // Guard against jumping straight upward beyond 3D rope length
    if (this.blackboard.airborne && dist3d > maxLen && this.altitude > 0.1) {
      const maxAlt = Math.max(0.05, Math.sqrt(Math.max(0, maxLen * maxLen - dx * dx - dz * dz)) - Math.max(0, this.position.y - ay));
      if (this.altitude > maxAlt) {
        this.altitude = THREE.MathUtils.damp(this.altitude, maxAlt, 18, dt);
        if (this.locomotionCtrl.jumpVerticalVel > 0) {
          this.locomotionCtrl.jumpVerticalVel *= 0.25;
        }
      }
    }
  }
}

export class DeerAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'deer', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 55, attackDamage: 0, walkSpeed: 2.35, runSpeed: 7.9,
    alertRadius: 15, predatorDetectRadius: 0, wanderRadius: 28, bodyRadius: 0.55,
    canFly: false, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'deer' }, DeerAnimal.TRAITS); }
}

export class ReindeerAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'reindeer', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 72, attackDamage: 0, walkSpeed: 2.3, runSpeed: 7.6,
    alertRadius: 14, predatorDetectRadius: 0, wanderRadius: 30, bodyRadius: 0.62,
    canFly: false, nocturnal: false, maxSlope: 0.54,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'reindeer' }, ReindeerAnimal.TRAITS); }
}

export class RabbitAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'rabbit', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 22, attackDamage: 0, walkSpeed: 1.85, runSpeed: 6.4,
    alertRadius: 11.5, predatorDetectRadius: 0, wanderRadius: 16, bodyRadius: 0.28,
    canFly: false, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'rabbit' }, RabbitAnimal.TRAITS); }
}

export class WolfAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'wolf', diet: 'predator', temperament: 'predator', habitat: 'terrestrial',
    maxHp: 68, attackDamage: 12, walkSpeed: 3.1, runSpeed: 8.3,
    alertRadius: 9.5, predatorDetectRadius: 28, wanderRadius: 36, bodyRadius: 0.5,
    canFly: false, nocturnal: true, territorialRadius: 11,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'wolf' }, WolfAnimal.TRAITS); }
}

export class DogAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'dog', diet: 'neutral', temperament: 'neutral', habitat: 'terrestrial',
    maxHp: 72, attackDamage: 14, walkSpeed: 3.2, runSpeed: 8.6, sprintSpeed: 10.4,
    alertRadius: 11, predatorDetectRadius: 0, wanderRadius: 24, bodyRadius: 0.42,
    canFly: false, canSwim: true, nocturnal: false, territorialRadius: 0,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'dog' }, DogAnimal.TRAITS); }
}

export class BearAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'bear', diet: 'neutral', temperament: 'neutral', habitat: 'terrestrial',
    maxHp: 135, attackDamage: 20, walkSpeed: 2.25, runSpeed: 6.6,
    alertRadius: 7.5, predatorDetectRadius: 0, wanderRadius: 30, bodyRadius: 0.82,
    canFly: false, nocturnal: false, territorialRadius: 7.5,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'bear' }, BearAnimal.TRAITS); }
}

export class PolarBearAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'polar_bear', diet: 'predator', temperament: 'predator', habitat: 'terrestrial',
    maxHp: 150, attackDamage: 22, walkSpeed: 2.35, runSpeed: 7.0,
    alertRadius: 8.5, predatorDetectRadius: 24, wanderRadius: 34, bodyRadius: 0.86,
    canFly: false, nocturnal: false, maxSlope: 0.54, territorialRadius: 11,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'polar_bear' }, PolarBearAnimal.TRAITS); }
}

export class FoxAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'fox', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 34, attackDamage: 0, walkSpeed: 2.5, runSpeed: 7.5,
    alertRadius: 12, predatorDetectRadius: 18, wanderRadius: 24, bodyRadius: 0.36,
    canFly: false, nocturnal: true,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'fox' }, FoxAnimal.TRAITS); }
}

export class BoarAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'boar', diet: 'neutral', temperament: 'neutral', habitat: 'terrestrial',
    maxHp: 74, attackDamage: 11, walkSpeed: 2.2, runSpeed: 6.9,
    alertRadius: 9, predatorDetectRadius: 0, wanderRadius: 24, bodyRadius: 0.52,
    canFly: false, nocturnal: false, territorialRadius: 6.5,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'boar' }, BoarAnimal.TRAITS); }
}

export class GoatAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'goat', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 48, attackDamage: 0, walkSpeed: 2.1, runSpeed: 6.5,
    alertRadius: 13, predatorDetectRadius: 0, wanderRadius: 24, bodyRadius: 0.44,
    canFly: false, nocturnal: false, maxSlope: 0.58,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'goat' }, GoatAnimal.TRAITS); }
}

export class SquirrelAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'squirrel', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 14, attackDamage: 0, walkSpeed: 2.2, runSpeed: 6.8,
    alertRadius: 10, predatorDetectRadius: 0, wanderRadius: 14, bodyRadius: 0.2,
    canFly: false, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'squirrel' }, SquirrelAnimal.TRAITS); }
}

export class BirdAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'bird', diet: 'avian', temperament: 'passive', habitat: 'avian',
    maxHp: 14, attackDamage: 0, walkSpeed: 5.8, runSpeed: 10.6,
    alertRadius: 10.5, predatorDetectRadius: 0, wanderRadius: 42, bodyRadius: 0.22,
    canFly: true, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'bird' }, BirdAnimal.TRAITS); }
}

export class EagleAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'eagle', diet: 'avian', temperament: 'predator', habitat: 'avian',
    maxHp: 38, attackDamage: 9, walkSpeed: 6.8, runSpeed: 12.5,
    alertRadius: 12, predatorDetectRadius: 34, wanderRadius: 64, bodyRadius: 0.42,
    canFly: true, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'eagle' }, EagleAnimal.TRAITS); }
}

export class DuckAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'duck', diet: 'avian', temperament: 'passive', habitat: 'amphibious',
    maxHp: 18, attackDamage: 0, walkSpeed: 1.7, runSpeed: 6.2,
    alertRadius: 11, predatorDetectRadius: 0, wanderRadius: 18, bodyRadius: 0.28,
    canFly: true, canSwim: true, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'duck' }, DuckAnimal.TRAITS); }
}

export class FrogAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'frog', diet: 'herbivore', temperament: 'passive', habitat: 'amphibious',
    maxHp: 12, attackDamage: 0, walkSpeed: 1.3, runSpeed: 4.5,
    alertRadius: 9, predatorDetectRadius: 0, wanderRadius: 10, bodyRadius: 0.18,
    canFly: false, canSwim: true, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'frog' }, FrogAnimal.TRAITS); }
}

export class TurtleAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'turtle', diet: 'herbivore', temperament: 'passive', habitat: 'amphibious',
    maxHp: 46, attackDamage: 0, walkSpeed: 0.75, runSpeed: 1.9,
    alertRadius: 8, predatorDetectRadius: 0, wanderRadius: 14, bodyRadius: 0.34,
    canFly: false, canSwim: true, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'turtle' }, TurtleAnimal.TRAITS); }
}

export class CrocodileAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'crocodile', diet: 'predator', temperament: 'predator', habitat: 'amphibious',
    maxHp: 115, attackDamage: 18, walkSpeed: 1.85, runSpeed: 5.8,
    alertRadius: 8, predatorDetectRadius: 22, wanderRadius: 22, bodyRadius: 0.72,
    canFly: false, canSwim: true, nocturnal: false, territorialRadius: 9,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'crocodile' }, CrocodileAnimal.TRAITS); }
}

export class CamelAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'camel', diet: 'neutral', temperament: 'neutral', habitat: 'terrestrial',
    maxHp: 120, attackDamage: 10, walkSpeed: 2.0, runSpeed: 6.2,
    alertRadius: 10, predatorDetectRadius: 0, wanderRadius: 34, bodyRadius: 0.78,
    canFly: false, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'camel' }, CamelAnimal.TRAITS); }
}

export class ScorpionAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'scorpion', diet: 'predator', temperament: 'predator', habitat: 'terrestrial',
    maxHp: 28, attackDamage: 8, walkSpeed: 1.9, runSpeed: 5.4,
    alertRadius: 8, predatorDetectRadius: 14, wanderRadius: 18, bodyRadius: 0.32,
    canFly: false, nocturnal: true, territorialRadius: 6.5,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'scorpion' }, ScorpionAnimal.TRAITS); }
}

export class SnakeAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'snake', diet: 'neutral', temperament: 'neutral', habitat: 'terrestrial',
    maxHp: 24, attackDamage: 9, walkSpeed: 1.75, runSpeed: 5.2,
    alertRadius: 7, predatorDetectRadius: 0, wanderRadius: 16, bodyRadius: 0.28,
    canFly: false, nocturnal: false, territorialRadius: 4.5,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'snake' }, SnakeAnimal.TRAITS); }
}

export class LizardAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'lizard', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 18, attackDamage: 0, walkSpeed: 2.1, runSpeed: 6.2,
    alertRadius: 10, predatorDetectRadius: 0, wanderRadius: 16, bodyRadius: 0.25,
    canFly: false, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'lizard' }, LizardAnimal.TRAITS); }
}

export class FishAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'fish', diet: 'aquatic', temperament: 'passive', habitat: 'aquatic',
    maxHp: 12, attackDamage: 0, walkSpeed: 1.9, runSpeed: 4.6,
    alertRadius: 6, predatorDetectRadius: 0, wanderRadius: 16, bodyRadius: 0.24,
    canFly: false, canSwim: true, aquaticOnly: true, nocturnal: false,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'fish' }, FishAnimal.TRAITS); }
}

export class CowAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'cow', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 80, attackDamage: 0, walkSpeed: 1.45, runSpeed: 4.5,
    alertRadius: 10, predatorDetectRadius: 0, wanderRadius: 18, bodyRadius: 0.72,
    canFly: false, nocturnal: false, domestic: true,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'cow' }, CowAnimal.TRAITS); }
}

export class SheepAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'sheep', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 45, attackDamage: 0, walkSpeed: 1.65, runSpeed: 4.9,
    alertRadius: 10, predatorDetectRadius: 0, wanderRadius: 16, bodyRadius: 0.45,
    canFly: false, nocturnal: false, domestic: true,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'sheep' }, SheepAnimal.TRAITS); }
}

export class ChickenAnimal extends Animal {
  private static readonly TRAITS: AnimalTraits = {
    species: 'chicken', diet: 'herbivore', temperament: 'passive', habitat: 'terrestrial',
    maxHp: 16, attackDamage: 0, walkSpeed: 1.5, runSpeed: 4.6,
    alertRadius: 8, predatorDetectRadius: 0, wanderRadius: 11, bodyRadius: 0.24,
    canFly: false, nocturnal: false, domestic: true,
  };
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'chicken' }, ChickenAnimal.TRAITS); }
}

function traitsFromDef(
  species: AnimalSpecies,
  opts: {
    maxHp: number;
    attackDamage?: number;
    alertRadius?: number;
    wanderRadius?: number;
    bodyRadius: number;
    territorialRadius?: number;
    predatorDetectRadius?: number;
    habitat?: 'terrestrial' | 'avian' | 'aquatic' | 'amphibious';
  },
): AnimalTraits {
  const def = getAnimalDefinition(species);
  return {
    species,
    diet: def.capabilities.flying ? 'avian' : def.temperament === 'predator' ? 'predator' : def.temperament === 'neutral' ? 'neutral' : 'herbivore',
    temperament: def.temperament,
    habitat: opts.habitat ?? (def.capabilities.flying ? 'amphibious' : 'terrestrial'),
    maxHp: opts.maxHp,
    attackDamage: opts.attackDamage ?? 0,
    walkSpeed: def.walkSpeed,
    runSpeed: def.runSpeed,
    sprintSpeed: def.sprintSpeed,
    alertRadius: opts.alertRadius ?? 13,
    predatorDetectRadius: opts.predatorDetectRadius ?? 0,
    wanderRadius: opts.wanderRadius ?? 28,
    bodyRadius: opts.bodyRadius,
    canFly: def.capabilities.flying,
    canSwim: def.capabilities.swimmable,
    nocturnal: false,
    domestic: def.defaultDomestic,
    maxSlope: def.maxSlope,
    territorialRadius: opts.territorialRadius,
  };
}

export class HorseAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('horse', { maxHp: 135, bodyRadius: 0.72, wanderRadius: 34 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'horse' }, HorseAnimal.TRAITS); }
}

export class PonyAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('pony', { maxHp: 105, bodyRadius: 0.58, wanderRadius: 26 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'pony' }, PonyAnimal.TRAITS); }
}

export class DonkeyAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('donkey', { maxHp: 115, bodyRadius: 0.62, wanderRadius: 24 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'donkey' }, DonkeyAnimal.TRAITS); }
}

export class MuleAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('mule', { maxHp: 130, attackDamage: 6, bodyRadius: 0.66, wanderRadius: 26 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'mule' }, MuleAnimal.TRAITS); }
}

export class DromedaryAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('dromedary', { maxHp: 145, attackDamage: 10, bodyRadius: 0.76, wanderRadius: 36 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'dromedary' }, DromedaryAnimal.TRAITS); }
}

export class OxAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('ox', { maxHp: 165, attackDamage: 14, bodyRadius: 0.84, wanderRadius: 24 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'ox' }, OxAnimal.TRAITS); }
}

export class MuskOxAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('musk_ox', { maxHp: 175, attackDamage: 16, bodyRadius: 0.86, wanderRadius: 26, territorialRadius: 7 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'musk_ox' }, MuskOxAnimal.TRAITS); }
}

export class BullAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('bull', { maxHp: 170, attackDamage: 18, bodyRadius: 0.82, wanderRadius: 28, territorialRadius: 8.5 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'bull' }, BullAnimal.TRAITS); }
}

export class WaterBuffaloAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('water_buffalo', { maxHp: 185, attackDamage: 18, bodyRadius: 0.88, wanderRadius: 26, habitat: 'amphibious', territorialRadius: 7.5 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'water_buffalo' }, WaterBuffaloAnimal.TRAITS); }
}

export class ElkAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('elk', { maxHp: 115, attackDamage: 10, bodyRadius: 0.72, wanderRadius: 34 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'elk' }, ElkAnimal.TRAITS); }
}

export class MooseAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('moose', { maxHp: 155, attackDamage: 16, bodyRadius: 0.84, wanderRadius: 32, habitat: 'amphibious', territorialRadius: 7 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'moose' }, MooseAnimal.TRAITS); }
}

export class IbexAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('ibex', { maxHp: 68, attackDamage: 7, bodyRadius: 0.48, wanderRadius: 26 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'ibex' }, IbexAnimal.TRAITS); }
}

export class AntelopeAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('antelope', { maxHp: 70, bodyRadius: 0.56, wanderRadius: 36 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'antelope' }, AntelopeAnimal.TRAITS); }
}

export class GazelleAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('gazelle', { maxHp: 52, bodyRadius: 0.46, wanderRadius: 38 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'gazelle' }, GazelleAnimal.TRAITS); }
}

export class ZebraAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('zebra', { maxHp: 120, attackDamage: 10, bodyRadius: 0.7, wanderRadius: 34 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'zebra' }, ZebraAnimal.TRAITS); }
}

export class GiraffeAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('giraffe', { maxHp: 185, attackDamage: 14, bodyRadius: 0.82, wanderRadius: 36 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'giraffe' }, GiraffeAnimal.TRAITS); }
}

export class ElephantAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('elephant', { maxHp: 320, attackDamage: 28, bodyRadius: 1.35, wanderRadius: 38, territorialRadius: 9 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'elephant' }, ElephantAnimal.TRAITS); }
}

export class RhinocerosAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('rhinoceros', { maxHp: 260, attackDamage: 24, bodyRadius: 1.15, wanderRadius: 30, territorialRadius: 8.5 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'rhinoceros' }, RhinocerosAnimal.TRAITS); }
}

export class HippopotamusAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('hippopotamus', { maxHp: 250, attackDamage: 24, bodyRadius: 1.12, wanderRadius: 24, habitat: 'amphibious', territorialRadius: 9 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'hippopotamus' }, HippopotamusAnimal.TRAITS); }
}

export class KangarooAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('kangaroo', { maxHp: 78, attackDamage: 11, bodyRadius: 0.52, wanderRadius: 30 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'kangaroo' }, KangarooAnimal.TRAITS); }
}

export class HareAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('hare', { maxHp: 24, bodyRadius: 0.3, wanderRadius: 20 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'hare' }, HareAnimal.TRAITS); }
}

export class PigAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('pig', { maxHp: 46, bodyRadius: 0.44, wanderRadius: 16 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'pig' }, PigAnimal.TRAITS); }
}

export class GooseAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('goose', { maxHp: 24, attackDamage: 4, bodyRadius: 0.32, wanderRadius: 22, habitat: 'amphibious', territorialRadius: 5 });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'goose' }, GooseAnimal.TRAITS); }
}

export class SwanAnimal extends Animal {
  private static readonly TRAITS = traitsFromDef('swan', { maxHp: 28, bodyRadius: 0.34, wanderRadius: 24, habitat: 'amphibious' });
  constructor(config: Omit<AnimalConfig, 'species'>) { super({ ...config, species: 'swan' }, SwanAnimal.TRAITS); }
}
