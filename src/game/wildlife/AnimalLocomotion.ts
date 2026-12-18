import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import type { WorldCollider } from '../types';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import { isWater } from '../world/WorldPlacementValidator';
import {
  type ColliderContact,
  type DynamicBoxObstacle,
  resolveCircleVsDynamicBox,
  resolveCircleVsWorldCollider,
} from '../physics/CollisionWorld';
import type {
  AnimalAnimationLodTier,
  AnimalAnimationState,
  AnimalBehaviorState,
  AnimalIdleSubBehavior,
  AnimalJumpPhase,
  AnimalLocomotionProfile,
  AnimalMotionTelemetry,
  AnimalSpecies,
} from './wildlifeTypes';

export type AnimalDiagnosticKind =
  | 'VERTICAL_OSCILLATION'
  | 'STUCK_RECOVERY'
  | 'INVALID_STATE';

export interface AnimalDiagnosticEvent {
  kind: AnimalDiagnosticKind;
  animalId: string;
  species: AnimalSpecies;
  detail: string;
  timeSec: number;
}

let diagnosticsEnabled = false;
const diagnosticEvents: AnimalDiagnosticEvent[] = [];
const MAX_DIAGNOSTIC_EVENTS = 250;

export function setAnimalDiagnosticsEnabled(enabled: boolean): void {
  diagnosticsEnabled = enabled;
}

export function isAnimalDiagnosticsEnabled(): boolean {
  return diagnosticsEnabled;
}

export function clearAnimalDiagnosticEvents(): void {
  diagnosticEvents.length = 0;
}

export function getAnimalDiagnosticEvents(): readonly AnimalDiagnosticEvent[] {
  return diagnosticEvents;
}

export function recordAnimalDiagnosticEvent(
  kind: AnimalDiagnosticKind,
  animalId: string,
  species: AnimalSpecies,
  detail: string,
  timeSec: number,
): void {
  if (!diagnosticsEnabled) return;
  if (diagnosticEvents.length >= MAX_DIAGNOSTIC_EVENTS) {
    diagnosticEvents.shift();
  }
  diagnosticEvents.push({ kind, animalId, species, detail, timeSec });
}

export interface AnimalLocomotionController {
  smoothedSpeed: number;
  targetSpeed: number;
  visualTurnRate: number;
  jumpPhase: AnimalJumpPhase;
  jumpTimer: number;
  jumpDuration: number;
  jumpPrepDuration: number;
  jumpRecoveryDuration: number;
  jumpCooldownTimer: number;
  jumpVerticalVel: number;
  jumpPeakAltitude: number;
  jumpProgress: number;
  landingCompression: number;
  startMovingTimer: number;
  stoppingTimer: number;
  prevMoving: boolean;
  hurtTimer: number;
  attackTimer: number;
  eatSubPhase: number;
  eatSubTimer: number;
  eatLookYawOffset: number;
  idleSubBehavior: AnimalIdleSubBehavior;
  idleSubTimer: number;
  terrainPitch: number;
  terrainRoll: number;
  aheadSlope: number;
  alertReactionTimer: number;
  alertTargetYaw: number;
  alertFleePending: boolean;
  cartPullLoad: number;
  lodTier: AnimalAnimationLodTier;
  animationState: AnimalAnimationState;
}

export function createAnimalLocomotionController(seedPhase: number): AnimalLocomotionController {
  const idleOrder: AnimalIdleSubBehavior[] = [
    'stand',
    'breathe',
    'look_around',
    'head_tilt',
    'ear_twitch',
    'tail_swish',
    'weight_shift',
  ];
  const initialIdle = idleOrder[Math.abs(Math.floor(seedPhase * 13)) % idleOrder.length];
  return {
    smoothedSpeed: 0,
    targetSpeed: 0,
    visualTurnRate: 0,
    jumpPhase: 'none',
    jumpTimer: 0,
    jumpDuration: 0.65,
    jumpPrepDuration: 0.11,
    jumpRecoveryDuration: 0.16,
    jumpCooldownTimer: 0,
    jumpVerticalVel: 0,
    jumpPeakAltitude: 0,
    jumpProgress: 0,
    landingCompression: 0,
    startMovingTimer: 0,
    stoppingTimer: 0,
    prevMoving: false,
    hurtTimer: 0,
    attackTimer: 0,
    eatSubPhase: 0,
    eatSubTimer: 1.5 + (seedPhase % 2.5),
    eatLookYawOffset: 0,
    idleSubBehavior: initialIdle,
    idleSubTimer: 1.2 + (seedPhase % 3.4),
    terrainPitch: 0,
    terrainRoll: 0,
    aheadSlope: 0,
    alertReactionTimer: 0,
    alertTargetYaw: 0,
    alertFleePending: false,
    cartPullLoad: 0,
    lodTier: 'near',
    animationState: 'IDLE',
  };
}

export function syncMotionTelemetry(
  ctrl: AnimalLocomotionController,
  out: AnimalMotionTelemetry,
  maxSpeed: number,
  eatDuration: number,
): void {
  out.animationState = ctrl.animationState;
  out.idleSubBehavior = ctrl.idleSubBehavior;
  out.jumpPhase = ctrl.jumpPhase;
  out.jumpPhaseProgress = ctrl.jumpProgress;
  out.landingCompression = ctrl.landingCompression;
  out.terrainPitch = ctrl.terrainPitch;
  out.terrainRoll = ctrl.terrainRoll;
  out.turnRate = ctrl.visualTurnRate;
  out.normalizedSpeed =
    maxSpeed > 0.05 ? Math.max(0, Math.min(1.35, ctrl.smoothedSpeed / maxSpeed)) : 0;
  out.isStopping = ctrl.stoppingTimer > 0.01;
  out.isStarting = ctrl.startMovingTimer > 0.01;
  out.eatPhase =
    ctrl.eatSubPhase === 2
      ? 0.25
      : ctrl.eatSubPhase === 0
        ? 0.55
        : Math.max(0, Math.min(1, 0.7 + (ctrl.eatSubTimer / Math.max(1, eatDuration)) * 0.3));
  out.hurtTimer = ctrl.hurtTimer;
  out.attackTimer = ctrl.attackTimer;
  out.cartPullLoad = ctrl.cartPullLoad;
  out.lodTier = ctrl.lodTier;
}

export interface TerrainAlignmentSample {
  groundY: number;
  pitch: number;
  roll: number;
  aheadSlope: number;
}

export interface GroundSurfaceSample {
  groundY: number;
  onBridge: boolean;
  slope: number;
}

export function sampleEffectiveGroundY(
  x: number,
  z: number,
  refY: number,
  colliders?: readonly WorldCollider[],
): number {
  const gY = groundHeightAt(x, z);
  if (!colliders || colliders.length === 0) return gY;
  const bridgeY = sampleWalkableBridgeHeight(x, z, refY, colliders);
  return bridgeY !== null ? bridgeY : gY;
}

export function sampleAnimalGroundSurface(
  x: number,
  z: number,
  yaw: number,
  bodyRadius: number,
  currentY: number,
  lodTier: AnimalAnimationLodTier,
  colliders: readonly WorldCollider[] | undefined,
  out: GroundSurfaceSample,
): void {
  const bridgeCenter =
    colliders && colliders.length > 0
      ? sampleWalkableBridgeHeight(x, z, currentY, colliders)
      : null;
  const terrainCenter = groundHeightAt(x, z);
  const centerY = bridgeCenter !== null ? bridgeCenter : terrainCenter;

  if (lodTier === 'far' || lodTier === 'very_far') {
    out.groundY = centerY;
    out.onBridge = bridgeCenter !== null;
    out.slope = bridgeCenter !== null ? 0 : groundSlopeAt(x, z, terrainCenter);
    return;
  }

  // Footprint multi-sample probe (center + front/back/left/right) to eliminate jagged edge jitter
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const probeR = Math.max(0.24, Math.min(0.85, bodyRadius * 0.72));

  const fY = sampleEffectiveGroundY(x + fwdX * probeR, z + fwdZ * probeR, currentY, colliders);
  const bY = sampleEffectiveGroundY(x - fwdX * probeR, z - fwdZ * probeR, currentY, colliders);
  const rY = sampleEffectiveGroundY(x + rightX * probeR, z + rightZ * probeR, currentY, colliders);
  const lY = sampleEffectiveGroundY(x - rightX * probeR, z - rightZ * probeR, currentY, colliders);

  // Weighted average discarding cliffs (>0.85m above center) so an adjacent wall never lifts the body
  let weightSum = 2.0;
  let ySum = centerY * 2.0;
  const samples = [fY, bY, rY, lY];
  for (let i = 0; i < 4; i++) {
    const sy = samples[i];
    if (Math.abs(sy - centerY) <= 0.85) {
      ySum += sy * 0.5;
      weightSum += 0.5;
    }
  }

  out.groundY = ySum / weightSum;
  out.onBridge = bridgeCenter !== null;
  out.slope =
    bridgeCenter !== null
      ? Math.abs(fY - bY) / Math.max(0.4, probeR * 2)
      : groundSlopeAt(x, z, terrainCenter);
}

export function sampleTerrainAlignment(
  x: number,
  z: number,
  yaw: number,
  halfLen: number,
  halfWidth: number,
  baseY: number,
  isAirborne: boolean,
  inWater: boolean,
  aquaticOnly: boolean,
  colliders: readonly WorldCollider[] | undefined,
  out: TerrainAlignmentSample,
): void {
  const centerY = sampleEffectiveGroundY(x, z, baseY, colliders);
  out.groundY = centerY;

  if (isAirborne || inWater || aquaticOnly) {
    out.pitch = 0;
    out.roll = 0;
    out.aheadSlope = 0;
    return;
  }

  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);

  const probeLen = Math.max(0.45, Math.min(1.6, halfLen));
  const probeHalfW = Math.max(0.28, Math.min(0.9, halfWidth));

  const frontY = sampleEffectiveGroundY(x + fwdX * probeLen, z + fwdZ * probeLen, baseY, colliders);
  const backY = sampleEffectiveGroundY(x - fwdX * probeLen, z - fwdZ * probeLen, baseY, colliders);
  const plusXY = sampleEffectiveGroundY(x + rightX * probeHalfW, z + rightZ * probeHalfW, baseY, colliders);
  const minusXY = sampleEffectiveGroundY(x - rightX * probeHalfW, z - rightZ * probeHalfW, baseY, colliders);

  const dyForward = frontY - backY;
  const dySide = plusXY - minusXY;
  const pitch = Math.atan2(dyForward, probeLen * 2);
  const roll = Math.atan2(dySide, probeHalfW * 2);

  out.pitch = Math.max(-0.42, Math.min(0.42, -pitch));
  out.roll = Math.max(-0.28, Math.min(0.28, roll));
  out.aheadSlope = (frontY - centerY) / probeLen;
}

export function stepLocomotionSpeedAndTurns(
  ctrl: AnimalLocomotionController,
  desiredSpeed: number,
  slopeAhead: number,
  profile: AnimalLocomotionProfile,
  dt: number,
): number {
  let slopeFactor = 1.0;
  if (slopeAhead > 0.08) {
    const t = Math.min(1, (slopeAhead - 0.08) / 0.42);
    slopeFactor = 1 - t * (1 - profile.gaitProfile.uphillFactor);
  } else if (slopeAhead < -0.08) {
    const t = Math.min(1, (-slopeAhead - 0.08) / 0.42);
    slopeFactor = 1 + t * (profile.gaitProfile.downhillFactor - 1);
  }

  const effectiveDesired = desiredSpeed * slopeFactor;
  const accel = profile.deceleration > 0 ? Math.max(4.5, profile.deceleration * 0.85) : 9.0;
  const decel = Math.max(5.0, profile.deceleration);

  const wasMoving = ctrl.smoothedSpeed > 0.28;
  if (effectiveDesired > ctrl.smoothedSpeed) {
    const rate = accel * (1.0 - Math.exp(-dt * 4.5) * 0.15);
    ctrl.smoothedSpeed = Math.min(effectiveDesired, ctrl.smoothedSpeed + rate * dt);
  } else if (effectiveDesired < ctrl.smoothedSpeed) {
    ctrl.smoothedSpeed = Math.max(effectiveDesired, ctrl.smoothedSpeed - decel * dt);
  }

  const nowMoving = ctrl.smoothedSpeed > 0.28;
  if (!wasMoving && effectiveDesired > 0.35 && nowMoving) {
    ctrl.startMovingTimer = 0.26;
    ctrl.stoppingTimer = 0;
  } else if (wasMoving && effectiveDesired < 0.18 && ctrl.smoothedSpeed > 0.15) {
    ctrl.stoppingTimer = Math.max(ctrl.stoppingTimer, 0.22);
  }

  if (ctrl.startMovingTimer > 0) {
    ctrl.startMovingTimer = Math.max(0, ctrl.startMovingTimer - dt);
  }
  if (ctrl.stoppingTimer > 0) {
    ctrl.stoppingTimer = Math.max(0, ctrl.stoppingTimer - dt);
  }
  ctrl.prevMoving = nowMoving;
  ctrl.targetSpeed = effectiveDesired;
  return ctrl.smoothedSpeed;
}

export function triggerAnimalJump(
  ctrl: AnimalLocomotionController,
  profile: AnimalLocomotionProfile,
  launchVelocity: number,
  immediateTakeoff = false,
): boolean {
  if (ctrl.jumpCooldownTimer > 0) return false;
  if (ctrl.jumpPhase !== 'none' && ctrl.jumpPhase !== 'recovery') return false;

  ctrl.jumpPrepDuration = Math.max(0.05, profile.jumpPreparationTime);
  ctrl.jumpRecoveryDuration = Math.max(0.1, profile.jumpRecoveryTime);
  ctrl.jumpDuration = Math.max(0.35, profile.jumpDuration);
  ctrl.jumpVerticalVel = Math.max(2.5, launchVelocity);
  ctrl.jumpPeakAltitude = 0;
  ctrl.jumpTimer = 0;
  ctrl.jumpProgress = 0;

  if (immediateTakeoff) {
    ctrl.jumpPhase = 'takeoff';
    ctrl.jumpTimer = 0;
  } else {
    ctrl.jumpPhase = 'preparation';
  }
  return true;
}

export function stepJumpStateMachine(
  ctrl: AnimalLocomotionController,
  profile: AnimalLocomotionProfile,
  altitude: number,
  dt: number,
  gravity = 20,
): { newAltitude: number; groundedNow: boolean } {
  if (ctrl.jumpCooldownTimer > 0) {
    ctrl.jumpCooldownTimer = Math.max(0, ctrl.jumpCooldownTimer - dt);
  }
  ctrl.landingCompression = Math.max(0, ctrl.landingCompression - dt * 5.2);

  if (ctrl.jumpPhase === 'none') {
    if (altitude > 0.04) {
      ctrl.jumpPhase = ctrl.jumpVerticalVel > 0.3 ? 'airborne' : 'descent';
    } else {
      ctrl.jumpProgress = 0;
      return { newAltitude: 0, groundedNow: true };
    }
  }

  ctrl.jumpTimer += dt;
  let nextAlt = altitude;

  if (ctrl.jumpPhase === 'preparation') {
    ctrl.jumpProgress = Math.min(1, ctrl.jumpTimer / Math.max(0.04, ctrl.jumpPrepDuration));
    ctrl.landingCompression = Math.max(ctrl.landingCompression, ctrl.jumpProgress * 0.45);
    if (ctrl.jumpTimer >= ctrl.jumpPrepDuration) {
      ctrl.jumpPhase = 'takeoff';
      ctrl.jumpTimer = 0;
      ctrl.jumpProgress = 0;
    }
    return { newAltitude: Math.max(0, nextAlt), groundedNow: true };
  }

  if (ctrl.jumpPhase === 'takeoff') {
    nextAlt += ctrl.jumpVerticalVel * dt;
    ctrl.jumpVerticalVel -= gravity * dt;
    ctrl.jumpPeakAltitude = Math.max(ctrl.jumpPeakAltitude, nextAlt);
    ctrl.jumpProgress = Math.min(1, ctrl.jumpTimer / 0.12);
    if (ctrl.jumpTimer >= 0.09) {
      ctrl.jumpPhase = ctrl.jumpVerticalVel > 0.4 ? 'airborne' : 'descent';
      ctrl.jumpTimer = 0;
    }
    return { newAltitude: Math.max(0, nextAlt), groundedNow: false };
  }

  if (ctrl.jumpPhase === 'airborne' || ctrl.jumpPhase === 'descent') {
    nextAlt += ctrl.jumpVerticalVel * dt;
    ctrl.jumpVerticalVel -= gravity * dt;
    ctrl.jumpPeakAltitude = Math.max(ctrl.jumpPeakAltitude, nextAlt);

    if (ctrl.jumpVerticalVel <= 0.35) {
      ctrl.jumpPhase = 'descent';
    }

    const totalAirEst = Math.max(0.32, ctrl.jumpDuration);
    ctrl.jumpProgress = Math.min(1, ctrl.jumpTimer / totalAirEst);

    if (nextAlt <= 0.005) {
      nextAlt = 0;
      ctrl.jumpVerticalVel = 0;
      ctrl.jumpPhase = 'landing';
      ctrl.jumpTimer = 0;
      ctrl.jumpProgress = 0;
      ctrl.landingCompression = Math.min(
        1.0,
        0.35 + Math.min(0.65, ctrl.jumpPeakAltitude * 0.32),
      );
      ctrl.jumpCooldownTimer = Math.max(0.25, profile.jumpCooldown);
      return { newAltitude: 0, groundedNow: true };
    }
    return { newAltitude: nextAlt, groundedNow: false };
  }

  if (ctrl.jumpPhase === 'landing') {
    ctrl.jumpProgress = Math.min(1, ctrl.jumpTimer / 0.1);
    if (ctrl.jumpTimer >= 0.09) {
      ctrl.jumpPhase = 'recovery';
      ctrl.jumpTimer = 0;
      ctrl.jumpProgress = 0;
    }
    return { newAltitude: 0, groundedNow: true };
  }

  // recovery
  ctrl.jumpProgress = Math.min(1, ctrl.jumpTimer / Math.max(0.08, ctrl.jumpRecoveryDuration));
  if (ctrl.jumpTimer >= ctrl.jumpRecoveryDuration) {
    ctrl.jumpPhase = 'none';
    ctrl.jumpTimer = 0;
    ctrl.jumpProgress = 0;
  }
  return { newAltitude: 0, groundedNow: true };
}

const RAY_ANGLES = [0, 0.48, -0.48, 0.96, -0.96, 1.5, -1.5, 2.25, -2.25];
const _locoContactScratch: ColliderContact = {
  hit: false,
  pushX: 0,
  pushZ: 0,
  normalX: 0,
  normalZ: 0,
  penetration: 0,
  contactX: 0,
  contactY: 0,
  contactZ: 0,
};

function isPointBlockedForAnimal(
  px: number,
  pz: number,
  currentY: number,
  bodyRadius: number,
  canSwim: boolean,
  canFly: boolean,
  aquaticOnly: boolean,
  domestic: boolean,
  maxSlope: number,
  isVillageClearance: (x: number, z: number) => boolean,
  colliders?: readonly WorldCollider[],
  dynamicBoxes?: readonly DynamicBoxObstacle[],
  bodyHeight = 1.4,
): boolean {
  if (px * px + pz * pz > (PLAYABLE_RADIUS - 14) * (PLAYABLE_RADIUS - 14)) {
    return true;
  }
  if (!domestic && isVillageClearance(px, pz)) {
    return true;
  }

  const bridgeY =
    !aquaticOnly && !canFly && colliders && colliders.length > 0
      ? sampleWalkableBridgeHeight(px, pz, currentY, colliders)
      : null;

  if (bridgeY === null) {
    const h = groundHeightAt(px, pz);
    if (aquaticOnly) {
      if (h > WATER_LEVEL - 0.55) return true;
    } else if (!canFly) {
      if (canSwim) {
        if (h < WATER_LEVEL - 1.75 || h > WATER_LEVEL + 4.2) return true;
      } else {
        if (h < WATER_LEVEL + 0.35 || isWater(px, pz, h)) return true;
      }
      const slope = groundSlopeAt(px, pz, h);
      if (slope > maxSlope && h > currentY + 0.12) {
        return true;
      }
    }
  }

  if (!canFly && !aquaticOnly) {
    const r = bodyRadius + 0.14;
    if (colliders && colliders.length > 0) {
      for (let i = 0; i < colliders.length; i++) {
        if (
          resolveCircleVsWorldCollider(
            px,
            pz,
            currentY,
            bodyHeight,
            r,
            colliders[i],
            _locoContactScratch,
            0,
          )
        ) {
          return true;
        }
      }
    }
    if (dynamicBoxes && dynamicBoxes.length > 0) {
      for (let b = 0; b < dynamicBoxes.length; b++) {
        if (
          resolveCircleVsDynamicBox(
            px,
            pz,
            currentY,
            bodyHeight,
            r,
            dynamicBoxes[b],
            _locoContactScratch,
            0,
          )
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export interface SteeredDirectionResult {
  dirX: number;
  dirZ: number;
  blocked: boolean;
}

export function computeSteeredDirection(
  x: number,
  z: number,
  currentY: number,
  currentYaw: number,
  desiredDirX: number,
  desiredDirZ: number,
  speed: number,
  bodyRadius: number,
  canSwim: boolean,
  canFly: boolean,
  aquaticOnly: boolean,
  domestic: boolean,
  maxSlope: number,
  isVillageClearance: (x: number, z: number) => boolean,
  colliders: readonly WorldCollider[] | undefined,
  out: SteeredDirectionResult,
  dynamicBoxes?: readonly DynamicBoxObstacle[],
  bodyHeight = 1.4,
): void {
  const desiredYaw = Math.atan2(desiredDirX, desiredDirZ);
  const lookAhead = Math.max(1.4, bodyRadius * 2.4 + speed * 0.45);
  const midProbe = lookAhead * 0.55;

  let bestScore = -1e9;
  let bestDirX = desiredDirX;
  let bestDirZ = desiredDirZ;
  let foundClear = false;

  for (let i = 0; i < RAY_ANGLES.length; i++) {
    const offset = RAY_ANGLES[i];
    const testYaw = desiredYaw + offset;
    const dx = Math.sin(testYaw);
    const dz = Math.cos(testYaw);

    const midBlocked = isPointBlockedForAnimal(
      x + dx * midProbe,
      z + dz * midProbe,
      currentY,
      bodyRadius,
      canSwim,
      canFly,
      aquaticOnly,
      domestic,
      maxSlope,
      isVillageClearance,
      colliders,
      dynamicBoxes,
      bodyHeight,
    );
    if (midBlocked) continue;

    const farBlocked = isPointBlockedForAnimal(
      x + dx * lookAhead,
      z + dz * lookAhead,
      currentY,
      bodyRadius,
      canSwim,
      canFly,
      aquaticOnly,
      domestic,
      maxSlope,
      isVillageClearance,
      colliders,
      dynamicBoxes,
      bodyHeight,
    );
    if (farBlocked) continue;

    // Score prefers small angle deviation from desiredYaw and continuity with currentYaw
    let yawDiff = testYaw - currentYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const score = 10 - Math.abs(offset) * 2.8 - Math.abs(yawDiff) * 0.55;
    if (score > bestScore) {
      bestScore = score;
      bestDirX = dx;
      bestDirZ = dz;
      foundClear = true;
    }
    if (i === 0) break; // Clear straight ahead
  }

  out.dirX = bestDirX;
  out.dirZ = bestDirZ;
  out.blocked = !foundClear;
}

export interface ShorelineDrinkSpotResult {
  found: boolean;
  landX: number;
  landZ: number;
  faceYaw: number;
}

export function findShorelineDrinkSpot(
  originX: number,
  originZ: number,
  seedOffset: number,
  out: ShorelineDrinkSpotResult,
): void {
  out.found = false;
  let bestDistSq = 1e9;

  for (let i = 0; i < 12; i++) {
    const angle = seedOffset + (i / 12) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let prevLandX = originX;
    let prevLandZ = originZ;
    let prevLandValid = false;

    for (let dist = 3; dist <= 32; dist += 2.5) {
      const sx = originX + cos * dist;
      const sz = originZ + sin * dist;
      if (sx * sx + sz * sz > (PLAYABLE_RADIUS - 18) * (PLAYABLE_RADIUS - 18)) break;
      const h = groundHeightAt(sx, sz);
      if (h > WATER_LEVEL + 0.16 && h < WATER_LEVEL + 1.4 && !isWater(sx, sz, h)) {
        prevLandX = sx;
        prevLandZ = sz;
        prevLandValid = true;
      } else if (prevLandValid && (h <= WATER_LEVEL - 0.08 || isWater(sx, sz, h))) {
        const dx = prevLandX - originX;
        const dz = prevLandZ - originZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          out.found = true;
          out.landX = prevLandX;
          out.landZ = prevLandZ;
          out.faceYaw = Math.atan2(sx - prevLandX, sz - prevLandZ);
        }
        break;
      }
    }
  }
}

export function resolveAnimalAnimationState(
  behaviorState: AnimalBehaviorState,
  ctrl: AnimalLocomotionController,
  speed: number,
  walkSpeed: number,
  fastWalkSpeed: number,
  runSpeed: number,
  inWater: boolean,
  airborne: boolean,
  isDead: boolean,
  isLed: boolean,
  isMounted: boolean,
  isPullingCart: boolean,
): AnimalAnimationState {
  if (isDead || behaviorState === 'dead') return 'DEATH';
  if (ctrl.hurtTimer > 0.02) return 'HURT';
  if (ctrl.attackTimer > 0.02) return 'ATTACK';

  if (ctrl.jumpPhase === 'preparation' || ctrl.jumpPhase === 'takeoff') return 'JUMP_START';
  if (ctrl.jumpPhase === 'airborne' || ctrl.jumpPhase === 'descent' || airborne) return 'JUMP_AIR';
  if (ctrl.jumpPhase === 'landing') return 'JUMP_LAND';

  if (inWater || behaviorState === 'swim') return 'SWIM';
  if (behaviorState === 'sleep') return 'SLEEP';
  if (behaviorState === 'sit') return 'SIT';
  if (behaviorState === 'drink') return speed > 0.35 ? 'WALK' : 'DRINK';

  if (behaviorState === 'eat') {
    if (speed > 0.35) return 'WALK';
    return ctrl.eatSubPhase === 2 ? 'LOOK_AROUND' : 'GRAZE';
  }

  if (isPullingCart || behaviorState === 'pulling_cart') {
    if (ctrl.stoppingTimer > 0.04 && speed < walkSpeed * 0.7) return 'PULLING_CART_STOP';
    if (Math.abs(ctrl.visualTurnRate) > 1.15 && speed > 0.3) return 'PULLING_CART_TURN';
    if (speed > fastWalkSpeed) return 'PULLING_CART_RUN';
    if (speed > 0.28) return 'PULLING_CART_WALK';
    return 'PULLING_CART';
  }

  if (behaviorState === 'flee') {
    return speed > 0.45 ? 'FLEE' : 'LOOK_AROUND';
  }

  if (isLed || behaviorState === 'led') {
    if (ctrl.stoppingTimer > 0.04 && speed < walkSpeed * 0.65) return 'STOPPING';
    if (speed > fastWalkSpeed) return 'RUN';
    if (speed > 0.28) return 'ANIMAL_FOLLOW';
    return ctrl.idleSubBehavior === 'look_around' ? 'LOOK_AROUND' : 'IDLE';
  }

  if (speed > 0.25) {
    if (ctrl.stoppingTimer > 0.04 && speed < walkSpeed * 0.65) return 'STOPPING';
    if (ctrl.startMovingTimer > 0.05 && speed < fastWalkSpeed) return 'START_MOVING';
    if (Math.abs(ctrl.visualTurnRate) > 1.65 && speed < runSpeed * 0.75) return 'TURNING';
    if (speed >= runSpeed * 1.05) return 'SPRINT';
    if (speed >= fastWalkSpeed * 1.12) return 'RUN';
    if (speed >= walkSpeed * 1.1) return 'FAST_WALK';
    if (behaviorState === 'wander') return 'ANIMAL_WANDER';
    return 'WALK';
  }

  if (isMounted || behaviorState === 'mounted') {
    if (Math.abs(ctrl.visualTurnRate) > 0.7) return 'TURNING';
    return ctrl.idleSubBehavior === 'look_around' ? 'LOOK_AROUND' : 'MOUNTED';
  }

  if (behaviorState === 'alert') return 'LOOK_AROUND';
  if (ctrl.idleSubBehavior === 'rest') return 'REST';
  if (ctrl.idleSubBehavior === 'look_around' || ctrl.idleSubBehavior === 'head_tilt') {
    return 'LOOK_AROUND';
  }
  return 'IDLE';
}
