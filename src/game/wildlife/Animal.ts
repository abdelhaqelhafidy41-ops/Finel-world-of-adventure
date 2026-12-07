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
import {
  getAnimalDefinition,
  getAnimalRiderCapacity,
  getAnimalSeatLayout,
} from './AnimalDefinitions';
import {
  applyFeedingStaminaBoost,
  createInitialAnimalStamina,
  stepAnimalStamina,
  type AnimalStaminaState,
} from './AnimalStaminaSystem';
import type { AnimalRig } from './AnimalRig';
import type {
  AnimalAgeStage,
  AnimalBehaviorState,
  AnimalBlackboard,
  AnimalCapability,
  AnimalConfig,
  AnimalDiet,
  AnimalGender,
  AnimalOwnershipState,
  AnimalSpecies,
  AnimalTraits,
  NearbyAnimalEntry,
  WildlifeTickContext,
} from './wildlifeTypes';

export interface AnimalPackSlot {
  itemId: string;
  quantity: number;
}

const _nearbyScratch: NearbyAnimalEntry[] = [];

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
  private hitFlashTimer = 0;
  private vocalCooldown = 4;
  private steerBiasX = 0;
  private steerBiasZ = 0;
  private remoteTargetX = 0;
  private remoteTargetY = 0;
  private remoteTargetZ = 0;
  private remoteTargetAltitude = 0;
  private remoteTargetYaw = 0;
  private hasRemoteTarget = false;
  private lastKnownWorldHours: number | null = null;

  protected constructor(config: AnimalConfig, traits: AnimalTraits) {
    this.id = config.id;
    this.species = config.species;
    this.diet = traits.diet;
    this.traits = traits;
    this.maxHp = this.traits.maxHp;
    this.hp = config.dead ? 0 : this.traits.maxHp;
    this.isDead = Boolean(config.dead);
    this.rngState = ((config.seed * 2654435761) >>> 0) || 1337;
    this.seedPhase = this.nextRand() * Math.PI * 2;
    this.vocalCooldown = 4 + this.nextRand() * 14;

    const def = getAnimalDefinition(config.species);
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
    if (traits.aquaticOnly) {
      this.homeX = config.home.x;
      this.homeZ = config.home.z;
      const bedY = Math.min(rawH, WATER_LEVEL - 0.6);
      const subY = Math.max(bedY + 0.25, WATER_LEVEL - swimDepth);
      this.position.set(this.homeX, Math.min(WATER_LEVEL - 0.35, subY), this.homeZ);
    } else if (traits.canSwim && traits.habitat === 'amphibious') {
      this.homeX = config.home.x;
      this.homeZ = config.home.z;
      const startY = rawH < WATER_LEVEL - 0.06 ? WATER_LEVEL - 0.05 : rawH;
      this.position.set(this.homeX, startY, this.homeZ);
    } else if (
      !traits.canFly &&
      (rawH < WATER_LEVEL + 0.45 || isWater(config.home.x, config.home.z, rawH))
    ) {
      const safe = findNearestValidLand(config.home.x, config.home.z, 3.2, traits.maxSlope ?? 0.36, 60);
      this.homeX = safe.x;
      this.homeZ = safe.z;
      this.position.set(safe.x, safe.y, safe.z);
    } else {
      this.homeX = config.home.x;
      this.homeZ = config.home.z;
      this.position.set(this.homeX, rawH, this.homeZ);
    }

    this.baseScale = (config.scale ?? 1) * def.defaultSize;
    this.scale = this.ageStage === 'young' ? this.baseScale * def.youngScale : this.baseScale;
    this.variant = config.variant ?? 0;
    this.yaw =
      typeof config.rotationY === 'number' && Number.isFinite(config.rotationY)
        ? config.rotationY
        : this.nextRand() * Math.PI * 2 - Math.PI;

    const startFlying =
      !this.isDead &&
      traits.canFly &&
      (traits.species === 'eagle' ? this.nextRand() < 0.85 : !traits.canSwim && this.nextRand() < 0.55);
    this.altitude = startFlying
      ? traits.species === 'eagle'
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
      this.rig.getWorldSaddlePoint(out);
      if (seatIndex > 0) {
        const driverLayout = getAnimalSeatLayout(this.species, 0);
        const dx = layout.offset.x - driverLayout.offset.x;
        const dy = layout.offset.y - driverLayout.offset.y;
        const dz = layout.offset.z - driverLayout.offset.z;
        const sinY = Math.sin(this.yaw);
        const cosY = Math.cos(this.yaw);
        out.x += (dx * cosY + dz * sinY) * this.scale;
        out.y += dy * this.scale;
        out.z += (-dx * sinY + dz * cosY) * this.scale;
      }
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

  public isTamedOrOwned(): boolean {
    return this.ownershipState !== 'wild';
  }

  public syncEquipmentToRig(): void {
    if (!this.rig) return;
    this.rig.setEquipmentState({
      saddled: this.hasSaddle,
      hasSaddlebags: this.hasSaddlebags,
      leashed: this.hasHalter || this.leaderPlayerId !== null || this.ownershipState === 'being_led',
      hitched: this.hasHarness || this.cartId !== null || this.ownershipState === 'pulling_cart',
    });
  }

  public feedAndTame(
    playerId: string,
    itemId: string,
  ): { accepted: boolean; tamedNow: boolean; healed: number } {
    if (this.isDead) return { accepted: false, tamedNow: false, healed: 0 };
    const def = getAnimalDefinition(this.species);
    const preferred = def.preferredFood.includes(itemId);
    if (!preferred && itemId !== 'animal-feed') {
      return { accepted: false, tamedNow: false, healed: 0 };
    }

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
        if (this.behaviorState === 'flee' || this.behaviorState === 'chase') {
          this.enterState('idle', 3.0);
        }
      }
    }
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

    if (this.hp <= 0) {
      this.isDead = true;
      this.deathAge = 0;
      this.behaviorState = 'dead';
      this.velocity.set(0, 0, 0);
      this.blackboard.hasTarget = false;
      this.blackboard.chaseTargetId = null;
      this.blackboard.airborne = false;
      this.blackboard.targetAltitude = 0;
      this.altitude = 0;
      this.aggroPlayerTimer = 0;
      return { damaged: true, killed: true, remainingHp: 0 };
    }

    if (this.traits.temperament === 'predator' || (this.traits.temperament === 'neutral' && this.traits.attackDamage > 0)) {
      this.aggroPlayerTimer = this.traits.temperament === 'predator' ? 14.0 : 11.0;
      this.blackboard.chaseTargetId = attackerId ?? 'player';
      this.blackboard.targetX = attackerX;
      this.blackboard.targetZ = attackerZ;
      this.blackboard.hasTarget = true;
      this.enterState('chase', 10.0);
    } else {
      this.alertFrom(attackerX, attackerZ, 6.0);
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
  }): void {
    if (delta.isDead && !this.isDead) {
      this.applyAuthoritativeHealth(0, delta.maxHp ?? this.maxHp, true);
    } else if (typeof delta.hp === 'number' && !this.isDead) {
      this.hp = Math.max(0, Math.min(this.maxHp, delta.hp));
    }

    const groundY = groundHeightAt(delta.x, delta.z);
    this.remoteTargetX = delta.x;
    this.remoteTargetZ = delta.z;
    this.remoteTargetYaw = delta.yaw;
    if (this.traits.canFly) {
      const floorY = Math.max(WATER_LEVEL + 0.05, groundY);
      this.remoteTargetY = floorY;
      this.remoteTargetAltitude = Math.max(0, delta.y - floorY);
      this.blackboard.airborne = this.remoteTargetAltitude > 0.3;
    } else if (this.traits.aquaticOnly || this.traits.canSwim) {
      this.remoteTargetY = Number.isFinite(delta.y) ? delta.y : groundY;
      this.remoteTargetAltitude = 0;
      this.blackboard.airborne = false;
      this.blackboard.inWater = this.remoteTargetY <= WATER_LEVEL + 0.02;
    } else {
      this.remoteTargetY = Number.isFinite(delta.y) ? delta.y : Math.max(WATER_LEVEL + 0.05, groundY);
      this.remoteTargetAltitude = 0;
      this.blackboard.airborne = false;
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

    const groundY = groundHeightAt(snap.x, snap.z);
    this.remoteTargetX = snap.x;
    this.remoteTargetZ = snap.z;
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

    if (dead || this.hp <= 0) {
      const justKilled = !this.isDead;
      this.hp = 0;
      this.isDead = true;
      if (justKilled) {
        this.deathAge = 0;
      }
      this.behaviorState = 'dead';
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
      attackerZ !== undefined
    ) {
      if (this.traits.temperament === 'predator' || (this.traits.temperament === 'neutral' && this.traits.attackDamage > 0)) {
        this.aggroPlayerTimer = this.traits.temperament === 'predator' ? 14.0 : 11.0;
        this.blackboard.chaseTargetId = attackerId ?? 'player';
        this.blackboard.targetX = attackerX;
        this.blackboard.targetZ = attackerZ;
        this.blackboard.hasTarget = true;
        this.enterState('chase', 10.0);
      } else {
        this.alertFrom(attackerX, attackerZ, 6.0);
      }
    }

    return false;
  }

  public getChasingPlayerId(): string | undefined {
    if (
      (this.traits.temperament === 'predator' || this.traits.temperament === 'neutral') &&
      this.aggroPlayerTimer > 0 &&
      this.blackboard.chaseTargetId
    ) {
      return this.blackboard.chaseTargetId;
    }
    return undefined;
  }

  /**
   * Explicitly startles the animal away from (sourceX, sourceZ).
   */
  public alertFrom(sourceX: number, sourceZ: number, duration = 4.5): void {
    if (this.isDead) return;
    this.activeAlertTimer = Math.max(this.activeAlertTimer, duration);
    this.blackboard.threatX = sourceX;
    this.blackboard.threatZ = sourceZ;
    this.blackboard.chaseTargetId = null;

    if (this.traits.temperament === 'neutral' || this.traits.temperament === 'predator') {
      this.enterState('flee', 2.8 + this.nextRand() * 1.5);
    } else {
      this.enterState('flee', duration);
    }
    this.pickFleeTarget(sourceX, sourceZ, () => false);
  }

  protected enterState(next: AnimalBehaviorState, duration: number): void {
    if (this.isDead && next !== 'dead') return;
    this.behaviorState = next;
    this.blackboard.stateTimer = duration;
    this.blackboard.stuckTimer = 0;

    if (
      next === 'idle' ||
      next === 'sleep' ||
      next === 'eat' ||
      next === 'drink' ||
      next === 'alert' ||
      next === 'dead'
    ) {
      this.blackboard.hasTarget = false;
      this.blackboard.chaseTargetId = null;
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
    const rMax = this.traits.wanderRadius;
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = this.nextRand() * Math.PI * 2;
      const dist = rMax * (0.28 + this.nextRand() * 0.72);
      const tx = this.homeX + Math.cos(angle) * dist;
      const tz = this.homeZ + Math.sin(angle) * dist;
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

    this.blackboard.targetX = this.homeX;
    this.blackboard.targetZ = this.homeZ;
    this.blackboard.hasTarget = true;
    this.blackboard.lastDistToTarget = Math.hypot(this.homeX - this.position.x, this.homeZ - this.position.z);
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

    // Regenerate animal stamina gently during idle/wander/rest
    stepAnimalStamina({
      species: this.species,
      staminaState: this.staminaState,
      dt: stepDt,
      isMoving: this.behaviorState === 'wander' || this.behaviorState === 'swim',
      wantsSprint: false,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: false,
      inWater: this.blackboard.inWater,
      slope: 0,
      pullSupportCount: 1,
    });
    if (this.behaviorState === 'exhausted' && !this.staminaState.exhausted) {
      this.behaviorState = 'idle';
    } else if (this.staminaState.exhausted && this.behaviorState !== 'sleep') {
      this.behaviorState = 'exhausted';
    }

    const bb = this.blackboard;
    bb.stateTimer -= stepDt;
    if (this.activeAlertTimer > 0) this.activeAlertTimer = Math.max(0, this.activeAlertTimer - stepDt);
    if (this.chaseCooldown > 0) this.chaseCooldown = Math.max(0, this.chaseCooldown - stepDt);
    if (this.aggroPlayerTimer > 0) this.aggroPlayerTimer = Math.max(0, this.aggroPlayerTimer - stepDt);
    if (this.playerAttackCooldown > 0) this.playerAttackCooldown = Math.max(0, this.playerAttackCooldown - stepDt);

    if (ctx.isNearPlayer && ctx.onAnimalVocalize) {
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

    // 1. Provoked predator OR territorial neutral defense against player
    if (
      (this.traits.temperament === 'predator' || (this.traits.temperament === 'neutral' && this.traits.attackDamage > 0)) &&
      this.aggroPlayerTimer > 0
    ) {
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

      bb.chaseTargetId = chosenId;
      bb.targetX = hasSticky ? stickyX : bestX;
      bb.targetZ = hasSticky ? stickyZ : bestZ;
      bb.hasTarget = true;
      this.behaviorState = 'chase';
      bb.stateTimer = Math.max(bb.stateTimer, 1.5);

      const strikeRange = this.traits.bodyRadius + 1.65;
      if (chosenDistSq <= strikeRange * strikeRange && this.playerAttackCooldown <= 0) {
        this.playerAttackCooldown = 1.45;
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
            this.yaw = Math.atan2(pdx, pdz);
            this.enterState('alert', 2.4);
            return;
          }
        }
      }
    }

    // 3. Nearby animal spatial query (separation, fleeing predators, hunting natural prey)
    const queryRadius = Math.max(this.traits.alertRadius, this.traits.predatorDetectRadius);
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

    if (threatFound) {
      bb.threatX = threatX;
      bb.threatZ = threatZ;
      this.activeAlertTimer = 3.2;
      if (this.behaviorState !== 'flee' || bb.stateTimer < 1.2) {
        this.enterState('flee', 3.4 + this.nextRand() * 1.8);
      }
      this.pickFleeTarget(threatX, threatZ, ctx.isVillageClearance);
      return;
    }

    if (this.behaviorState === 'flee') {
      if (bb.stateTimer > 0) return;
      this.enterState(this.traits.aquaticOnly ? 'swim' : 'idle', 1.8 + this.nextRand() * 2.5);
      return;
    }

    // 4. Natural predator/forager chase logic against prey
    if (this.traits.predatorDetectRadius > 0 && this.chaseCooldown <= 0) {
      if (this.behaviorState === 'chase' && bestPrey) {
        bb.chaseTargetId = bestPrey.id;
        bb.targetX = bestPrey.x;
        bb.targetZ = bestPrey.z;
        bb.hasTarget = true;

        if (bestPreyDistSq <= 2.3 * 2.3) {
          bb.hunger = 0;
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
      if (localH >= WATER_LEVEL - 0.1 && localH <= WATER_LEVEL + 1.35 && this.nextRand() < 0.45) {
        this.enterState('drink', 3.5 + this.nextRand() * 3.0);
      } else if (bb.hunger > 0.52 && canEatHere && this.nextRand() < 0.65) {
        this.enterState('eat', 4.0 + this.nextRand() * 4.0);
      } else {
        this.enterState('idle', 2.2 + this.nextRand() * 3.5);
      }
      return;
    }

    // Currently idle
    const roll = this.nextRand();
    const canEatNow = !this.traits.canFly || this.isValidHabitatPoint(this.position.x, this.position.z, ctx.isVillageClearance);
    if (bb.hunger > 0.58 && canEatNow && roll < 0.4) {
      this.enterState('eat', 4.0 + this.nextRand() * 4.5);
    } else {
      this.enterState(bb.inWater && this.traits.canSwim ? 'swim' : 'wander', 4.5 + this.nextRand() * 6.5);
      this.pickWanderTarget(ctx.isVillageClearance);
    }
  }

  /**
   * Continuous kinematics & animation update. Stops cleanly when dead.
   */
  public stepKinematics(dt: number, elapsed: number, ctx: WildlifeTickContext): void {
    if (this.isDead) {
      this.deathAge += dt;
      this.velocity.set(0, 0, 0);
      if (this.rig) {
        this.rig.root.position.copy(this.position);
        this.rig.root.rotation.y = this.yaw;
        this.rig.root.scale.setScalar(this.scale);
        this.rig.updateAnimation(dt, elapsed, 'dead', 0, false, 0, this.seedPhase, false);
      }
      return;
    }

    if (this.networkRemoteControlled || this.isRemotelyDrivenMount) {
      if (this.hasRemoteTarget) {
        const dx = this.remoteTargetX - this.position.x;
        const dz = this.remoteTargetZ - this.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 100) {
          this.position.set(this.remoteTargetX, this.remoteTargetY, this.remoteTargetZ);
          this.altitude = this.remoteTargetAltitude;
          this.yaw = this.remoteTargetYaw;
          this.velocity.set(0, 0, 0);
        } else {
          const prevX = this.position.x;
          const prevZ = this.position.z;
          this.position.x = THREE.MathUtils.damp(this.position.x, this.remoteTargetX, 14, dt);
          this.position.y = THREE.MathUtils.damp(this.position.y, this.remoteTargetY, 14, dt);
          this.position.z = THREE.MathUtils.damp(this.position.z, this.remoteTargetZ, 14, dt);
          this.altitude = THREE.MathUtils.damp(this.altitude, this.remoteTargetAltitude, 12, dt);
          this.yaw = dampAngle(this.yaw, this.remoteTargetYaw, 14, dt);
          const safeDt = Math.max(0.008, dt);
          const vx = (this.position.x - prevX) / safeDt;
          const vz = (this.position.z - prevZ) / safeDt;
          const spd = Math.hypot(vx, vz);
          const maxSpd = Math.max(this.traits.runSpeed, getAnimalDefinition(this.species).sprintSpeed);
          if (spd > maxSpd) {
            const sc = maxSpd / spd;
            this.velocity.set(vx * sc, 0, vz * sc);
          } else {
            this.velocity.set(vx, 0, vz);
          }
        }
      } else {
        this.velocity.set(0, 0, 0);
      }
      if (this.rig) {
        this.rig.root.position.copy(this.position);
        this.rig.root.rotation.y = this.yaw;
        this.rig.root.scale.setScalar(this.scale);
        this.syncEquipmentToRig();
        const actualSpeed = Math.hypot(this.velocity.x, this.velocity.z);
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
        );
      }
      return;
    }

    // Active transport states ('mounted', 'led', 'pulling_cart') are driven externally by their systems;
    // still keep the rig position, scale, equipment gear, and gait animation updated every frame.
    if (
      this.behaviorState === 'mounted' ||
      this.behaviorState === 'led' ||
      this.behaviorState === 'pulling_cart' ||
      this.getOccupiedSeatCount() > 0
    ) {
      if (this.rig) {
        this.rig.root.position.copy(this.position);
        this.rig.root.rotation.y = this.yaw;
        this.rig.root.scale.setScalar(this.scale);
        this.syncEquipmentToRig();
        const actualSpeed = Math.hypot(this.velocity.x, this.velocity.z);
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
        );
      }
      return;
    }

    const bb = this.blackboard;
    let speed = 0;

    if (this.behaviorState === 'wander' || this.behaviorState === 'swim') {
      speed = this.traits.walkSpeed;
    } else if (this.behaviorState === 'flee' || this.behaviorState === 'chase') {
      speed = this.traits.runSpeed;
    }

    let moved = false;
    let knownNextH: number | null = null;

    if (speed > 0 && bb.hasTarget) {
      const dx = bb.targetX - this.position.x;
      const dz = bb.targetZ - this.position.z;
      const dist = Math.hypot(dx, dz);

      const chasingPlayer =
        bb.chaseTargetId !== null &&
        (bb.chaseTargetId === 'player' || this.aggroPlayerTimer > 0);
      if (dist < (chasingPlayer ? this.traits.bodyRadius + 1.15 : 1.1)) {
        if (!chasingPlayer) {
          bb.hasTarget = false;
          if (this.traits.aquaticOnly) {
            this.pickWanderTarget(ctx.isVillageClearance);
          } else if (this.behaviorState === 'wander' || this.behaviorState === 'swim') {
            this.enterState('idle', 1.8 + this.nextRand() * 3.0);
          }
        }
        this.velocity.set(0, 0, 0);
      } else {
        const dirX = dx / dist + this.steerBiasX * 0.35;
        const dirZ = dz / dist + this.steerBiasZ * 0.35;
        const dirLen = Math.hypot(dirX, dirZ) || 1;
        const nx = dirX / dirLen;
        const nz = dirZ / dirLen;

        const nextX = this.position.x + nx * speed * dt;
        const nextZ = this.position.z + nz * speed * dt;

        let blocked = false;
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
            ctx.isNearPlayer && !this.traits.canSwim
              ? sampleWalkableBridgeHeight(nextX, nextZ, this.position.y, ctx.queryCollidersNear(nextX, nextZ))
              : null;
          if (bridgeY !== null) {
            knownNextH = bridgeY;
          } else {
            const nextH = groundHeightAt(nextX, nextZ);
            knownNextH = nextH;
            const nextSlope = groundSlopeAt(nextX, nextZ, nextH);
            const rSq = nextX * nextX + nextZ * nextZ;
            const invalidWater = this.traits.canSwim
              ? nextH < WATER_LEVEL - 1.65 || nextH > WATER_LEVEL + 3.4
              : nextH < WATER_LEVEL + 0.45 || isWater(nextX, nextZ, nextH);
            const maxClimbSlope = this.traits.maxSlope ?? 0.46;
            if (
              invalidWater ||
              (nextSlope > maxClimbSlope && nextH > this.position.y + 0.08) ||
              rSq > (PLAYABLE_RADIUS - 14) * (PLAYABLE_RADIUS - 14) ||
              (!this.traits.domestic && ctx.isVillageClearance(nextX, nextZ))
            ) {
              blocked = true;
            }
          }
        }

        if (blocked) {
          this.pickWanderTarget(ctx.isVillageClearance);
          bb.stuckTimer += dt;
        } else {
          this.position.x = nextX;
          this.position.z = nextZ;
          moved = true;
          this.velocity.set(nx * speed, 0, nz * speed);

          const desiredYaw = Math.atan2(nx, nz);
          this.yaw = dampAngle(this.yaw, desiredYaw, 8.5, dt);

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
        }
      }
    } else {
      this.velocity.set(0, 0, 0);
    }

    // Near-player obstacle collision pushout (terrestrial non-flying animals)
    let pushed = false;
    if (!this.traits.canFly && !this.traits.aquaticOnly && ctx.isNearPlayer) {
      const colliders = ctx.queryCollidersNear(this.position.x, this.position.z);
      const bodyR = this.traits.bodyRadius;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.kind === 'box') {
          if (c.walkableTop || c.tag === 'roof') continue;
          if (this.position.y >= c.maxY - 0.08 || this.position.y + 1.4 <= c.minY + 0.05) continue;
          const dx = this.position.x - c.x;
          const dz = this.position.z - c.z;
          const cos = Math.cos(c.yaw);
          const sin = Math.sin(c.yaw);
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          if (Math.abs(lx) < c.halfW + bodyR && Math.abs(lz) < c.halfD + bodyR) {
            const closestX = Math.max(-c.halfW, Math.min(c.halfW, lx));
            const closestZ = Math.max(-c.halfD, Math.min(c.halfD, lz));
            const offX = lx - closestX;
            const offZ = lz - closestZ;
            const distSq = offX * offX + offZ * offZ;
            if (distSq < bodyR * bodyR) {
              let pushLX = 0;
              let pushLZ = 0;
              if (distSq > 1e-8) {
                const dist = Math.sqrt(distSq);
                const push = bodyR - dist + 0.004;
                pushLX = (offX / dist) * push;
                pushLZ = (offZ / dist) * push;
              } else {
                const penX = c.halfW - Math.abs(lx) + bodyR + 0.004;
                const penZ = c.halfD - Math.abs(lz) + bodyR + 0.004;
                if (penX < penZ) pushLX = (lx >= 0 ? 1 : -1) * penX;
                else pushLZ = (lz >= 0 ? 1 : -1) * penZ;
              }
              this.position.x += pushLX * cos + pushLZ * sin;
              this.position.z += -pushLX * sin + pushLZ * cos;
              pushed = true;
            }
          }
        } else {
          const minR = c.radius + bodyR;
          const cdx = this.position.x - c.x;
          const cdz = this.position.z - c.z;
          const cDistSq = cdx * cdx + cdz * cdz;
          if (cDistSq < minR * minR && cDistSq > 0.0001) {
            const cDist = Math.sqrt(cDistSq);
            const push = minR - cDist;
            this.position.x += (cdx / cDist) * push;
            this.position.z += (cdz / cDist) * push;
            pushed = true;
          }
        }
      }
    }

    // Vertical terrain, swimming depth & flight altitude placement
    if (this.traits.aquaticOnly) {
      const bedY = knownNextH ?? groundHeightAt(this.position.x, this.position.z);
      const targetSubY = Math.min(
        WATER_LEVEL - 0.35,
        Math.max(bedY + 0.25, WATER_LEVEL - bb.swimDepth),
      );
      this.position.y = THREE.MathUtils.damp(this.position.y, targetSubY, 6, dt);
      bb.inWater = true;
      this.altitude = 0;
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
    } else if (this.traits.canSwim) {
      const h = knownNextH ?? groundHeightAt(this.position.x, this.position.z);
      if (h < WATER_LEVEL - 0.06) {
        bb.inWater = true;
        this.position.y = WATER_LEVEL - 0.05;
      } else {
        bb.inWater = false;
        this.position.y = h;
      }
    } else if (moved || pushed) {
      let rawH: number;
      if (!pushed && knownNextH !== null) {
        rawH = knownNextH;
      } else {
        const postBridgeY = ctx.isNearPlayer
          ? sampleWalkableBridgeHeight(this.position.x, this.position.z, this.position.y, ctx.queryCollidersNear(this.position.x, this.position.z))
          : null;
        rawH = postBridgeY !== null ? postBridgeY : groundHeightAt(this.position.x, this.position.z);
      }
      this.position.y = Math.max(WATER_LEVEL + 0.05, rawH);
    }

    if (this.rig) {
      this.rig.root.position.copy(this.position);
      this.rig.root.rotation.y = this.yaw;
      this.rig.root.scale.setScalar(this.scale);
      this.syncEquipmentToRig();
      const actualSpeed = Math.hypot(this.velocity.x, this.velocity.z);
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
      );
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
