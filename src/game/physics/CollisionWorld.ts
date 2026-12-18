import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import type { WorldCollider } from '../types';

/**
 * Explicit collision layers for all runtime actors, vehicles, props, and world geometry.
 */
export enum CollisionLayer {
  NONE = 0,
  PLAYER = 1 << 0,
  MOUNTED_PLAYER = 1 << 1,
  ANIMAL = 1 << 2,
  RIDEABLE_ANIMAL = 1 << 3,
  CART = 1 << 4,
  CART_PASSENGER = 1 << 5,
  WORLD_SOLID = 1 << 6,
  TERRAIN = 1 << 7,
  DECORATIVE = 1 << 8,
  TETHER_ROPE = 1 << 9,
  NPC = 1 << 10,
  ENEMY = 1 << 11,
}

export const DEFAULT_COLLISION_MASKS: Record<CollisionLayer, number> = {
  [CollisionLayer.NONE]: 0,
  [CollisionLayer.PLAYER]:
    CollisionLayer.WORLD_SOLID |
    CollisionLayer.TERRAIN |
    CollisionLayer.CART |
    CollisionLayer.ANIMAL |
    CollisionLayer.RIDEABLE_ANIMAL,
  [CollisionLayer.MOUNTED_PLAYER]: CollisionLayer.NONE,
  [CollisionLayer.ANIMAL]:
    CollisionLayer.WORLD_SOLID |
    CollisionLayer.TERRAIN |
    CollisionLayer.CART |
    CollisionLayer.ANIMAL |
    CollisionLayer.RIDEABLE_ANIMAL |
    CollisionLayer.PLAYER,
  [CollisionLayer.RIDEABLE_ANIMAL]:
    CollisionLayer.WORLD_SOLID |
    CollisionLayer.TERRAIN |
    CollisionLayer.CART |
    CollisionLayer.ANIMAL |
    CollisionLayer.RIDEABLE_ANIMAL |
    CollisionLayer.PLAYER,
  [CollisionLayer.CART]:
    CollisionLayer.WORLD_SOLID |
    CollisionLayer.TERRAIN |
    CollisionLayer.CART |
    CollisionLayer.PLAYER,
  [CollisionLayer.CART_PASSENGER]: CollisionLayer.NONE,
  [CollisionLayer.WORLD_SOLID]:
    CollisionLayer.PLAYER |
    CollisionLayer.ANIMAL |
    CollisionLayer.RIDEABLE_ANIMAL |
    CollisionLayer.CART |
    CollisionLayer.NPC |
    CollisionLayer.ENEMY,
  [CollisionLayer.TERRAIN]:
    CollisionLayer.PLAYER |
    CollisionLayer.ANIMAL |
    CollisionLayer.RIDEABLE_ANIMAL |
    CollisionLayer.CART |
    CollisionLayer.NPC |
    CollisionLayer.ENEMY,
  [CollisionLayer.DECORATIVE]: 0,
  [CollisionLayer.TETHER_ROPE]: 0,
  [CollisionLayer.NPC]:
    CollisionLayer.WORLD_SOLID | CollisionLayer.TERRAIN | CollisionLayer.CART,
  [CollisionLayer.ENEMY]:
    CollisionLayer.WORLD_SOLID | CollisionLayer.TERRAIN | CollisionLayer.CART,
};

export function shouldLayersCollide(
  layerA: CollisionLayer,
  layerB: CollisionLayer,
  maskA: number = DEFAULT_COLLISION_MASKS[layerA] ?? 0,
  maskB: number = DEFAULT_COLLISION_MASKS[layerB] ?? 0,
): boolean {
  if (layerA === CollisionLayer.NONE || layerB === CollisionLayer.NONE) return false;
  return (maskA & layerB) !== 0 && (maskB & layerA) !== 0;
}

export type PhysicsLodTier = 'high' | 'medium' | 'far';

export function computePhysicsLodTier(distSqToPlayer: number): PhysicsLodTier {
  if (distSqToPlayer <= 45 * 45) return 'high';
  if (distSqToPlayer <= 115 * 115) return 'medium';
  return 'far';
}

export interface BodyFootprintProfile {
  /** Lateral body half-width / primary capsule radius in meters */
  bodyRadius: number;
  /** Half longitudinal extent along heading axis in meters */
  halfLength: number;
  /** Offset along +Z local forward to chest/nose proxy center */
  frontOffset: number;
  /** Offset along -Z local backward (negative value) to rump/hindquarters proxy center */
  rearOffset: number;
  /** Vertical body collision height in meters */
  bodyHeight: number;
}

export interface DynamicCircleObstacle {
  id: string;
  layer: CollisionLayer;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  /** Optional softening (0..1) for compliant animal-to-animal nudging */
  compliance?: number;
}

export interface DynamicBoxObstacle {
  id: string;
  layer: CollisionLayer;
  x: number;
  y: number;
  z: number;
  yaw: number;
  halfW: number;
  halfD: number;
  height: number;
  ignoredEntityIds?: readonly string[];
}

export interface ColliderContact {
  hit: boolean;
  pushX: number;
  pushZ: number;
  normalX: number;
  normalZ: number;
  penetration: number;
  contactX: number;
  contactY: number;
  contactZ: number;
  colliderKind?: 'cylinder' | 'sphere' | 'box' | 'dynamic_box' | 'dynamic_circle';
}

export interface DebugContactRecord {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  penetration: number;
}

export interface SubstepMoveResult {
  hitCount: number;
  hitTerrainLimit: boolean;
  blockedRatio: number;
  lastNormalX: number;
  lastNormalZ: number;
}

interface SampleCircle {
  x: number;
  z: number;
  r: number;
}

// Pre-allocated scratch buffers so 60fps physics runs with zero heap allocations
const MAX_SAMPLE_CIRCLES = 12;
const _sampleCircles: SampleCircle[] = Array.from({ length: MAX_SAMPLE_CIRCLES }, () => ({
  x: 0,
  z: 0,
  r: 0.4,
}));
const _rotTestCircles: SampleCircle[] = Array.from({ length: MAX_SAMPLE_CIRCLES }, () => ({
  x: 0,
  z: 0,
  r: 0.4,
}));
const _contactScratch: ColliderContact = {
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
const _substepContactScratch: ColliderContact = {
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
const _yawCheckContact: ColliderContact = {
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
const _rectPointPos = { x: 0, y: 0, z: 0 };

function normalizeAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function stripInwardVelocity(
  vel: { x: number; z: number },
  nx: number,
  nz: number,
  bounce = 0,
): void {
  const vn = vel.x * nx + vel.z * nz;
  if (vn < 0) {
    vel.x -= (1 + bounce) * vn * nx;
    vel.z -= (1 + bounce) * vn * nz;
  }
}

/**
 * Resolves a single vertical cylinder/capsule slice (center x,z, base y, height, radius)
 * against any WorldCollider ('cylinder' | 'sphere' | 'box').
 * Properly evaluates 3D vertical interval overlap and sphere horizontal slice radius.
 */
export function resolveCircleVsWorldCollider(
  cx: number,
  cz: number,
  y: number,
  bodyHeight: number,
  radius: number,
  c: WorldCollider,
  out: ColliderContact,
  padding = 0.008,
): boolean {
  out.hit = false;
  out.pushX = 0;
  out.pushZ = 0;
  out.normalX = 0;
  out.normalZ = 0;
  out.penetration = 0;

  const yMin = y + 0.08;
  const yMax = y + Math.max(0.45, bodyHeight);

  if (c.kind === 'cylinder') {
    if (yMin >= c.maxY - 0.04 || yMax <= c.minY + 0.04) return false;
    const dx = cx - c.x;
    const dz = cz - c.z;
    const minSep = c.radius + radius;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minSep * minSep) return false;

    let nx = 0;
    let nz = 1;
    let d = 0;
    if (dSq > 1e-8) {
      d = Math.sqrt(dSq);
      nx = dx / d;
      nz = dz / d;
    }
    const pen = minSep - d;
    const push = pen + padding;
    out.hit = true;
    out.normalX = nx;
    out.normalZ = nz;
    out.pushX = nx * push;
    out.pushZ = nz * push;
    out.penetration = pen;
    out.contactX = cx - nx * radius;
    out.contactY = clampVal(y + bodyHeight * 0.45, c.minY, c.maxY);
    out.contactZ = cz - nz * radius;
    out.colliderKind = 'cylinder';
    return true;
  }

  if (c.kind === 'sphere') {
    const cMinY = c.y - c.radius;
    const cMaxY = c.y + c.radius;
    if (yMin >= cMaxY - 0.02 || yMax <= cMinY + 0.02) return false;

    const closestY = clampVal(c.y, yMin, yMax);
    const dy = c.y - closestY;
    const effRSq = c.radius * c.radius - dy * dy;
    if (effRSq <= 1e-5) return false;
    const effR = Math.sqrt(effRSq);

    const dx = cx - c.x;
    const dz = cz - c.z;
    const minSep = effR + radius;
    const dSq = dx * dx + dz * dz;
    if (dSq >= minSep * minSep) return false;

    let nx = 0;
    let nz = 1;
    let d = 0;
    if (dSq > 1e-8) {
      d = Math.sqrt(dSq);
      nx = dx / d;
      nz = dz / d;
    }
    const pen = minSep - d;
    const push = pen + padding;
    out.hit = true;
    out.normalX = nx;
    out.normalZ = nz;
    out.pushX = nx * push;
    out.pushZ = nz * push;
    out.penetration = pen;
    out.contactX = cx - nx * radius;
    out.contactY = closestY;
    out.contactZ = cz - nz * radius;
    out.colliderKind = 'sphere';
    return true;
  }

  // OBB box collider
  if (c.walkableTop || c.tag === 'roof' || c.tag === 'floor') return false;
  if (yMin >= c.maxY - 0.06 || yMax <= c.minY + 0.04) return false;

  const dx = cx - c.x;
  const dz = cz - c.z;
  const yaw = Number.isFinite(c.yaw) ? c.yaw : 0;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  if (Math.abs(lx) >= c.halfW + radius || Math.abs(lz) >= c.halfD + radius) {
    return false;
  }

  const closestX = clampVal(lx, -c.halfW, c.halfW);
  const closestZ = clampVal(lz, -c.halfD, c.halfD);
  const ox = lx - closestX;
  const oz = lz - closestZ;
  const dSq = ox * ox + oz * oz;

  if (dSq >= radius * radius) return false;

  let nlx = 0;
  let nlz = 0;
  let pen = 0;

  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    nlx = ox / d;
    nlz = oz / d;
    pen = radius - d;
  } else {
    const gapX = c.halfW - Math.abs(lx);
    const gapZ = c.halfD - Math.abs(lz);
    if (gapX < gapZ) {
      nlx = lx >= 0 ? 1 : -1;
      nlz = 0;
      pen = gapX + radius;
    } else {
      nlx = 0;
      nlz = lz >= 0 ? 1 : -1;
      pen = gapZ + radius;
    }
  }

  const push = pen + padding;
  const nx = nlx * cos + nlz * sin;
  const nz = -nlx * sin + nlz * cos;

  out.hit = true;
  out.normalX = nx;
  out.normalZ = nz;
  out.pushX = nx * push;
  out.pushZ = nz * push;
  out.penetration = pen;
  out.contactX = cx - nx * radius;
  out.contactY = clampVal(y + bodyHeight * 0.45, c.minY, c.maxY);
  out.contactZ = cz - nz * radius;
  out.colliderKind = 'box';
  return true;
}

export function resolveCircleVsDynamicBox(
  cx: number,
  cz: number,
  y: number,
  bodyHeight: number,
  radius: number,
  box: DynamicBoxObstacle,
  out: ColliderContact,
  padding = 0.012,
): boolean {
  out.hit = false;
  const yMin = y + 0.08;
  const yMax = y + Math.max(0.45, bodyHeight);
  const bMinY = box.y - 0.1;
  const bMaxY = box.y + box.height;
  if (yMin >= bMaxY || yMax <= bMinY) return false;

  const dx = cx - box.x;
  const dz = cz - box.z;
  const cos = Math.cos(box.yaw);
  const sin = Math.sin(box.yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  if (Math.abs(lx) >= box.halfW + radius || Math.abs(lz) >= box.halfD + radius) {
    return false;
  }

  const closestX = clampVal(lx, -box.halfW, box.halfW);
  const closestZ = clampVal(lz, -box.halfD, box.halfD);
  const ox = lx - closestX;
  const oz = lz - closestZ;
  const dSq = ox * ox + oz * oz;
  if (dSq >= radius * radius) return false;

  let nlx = 0;
  let nlz = 0;
  let pen = 0;
  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    nlx = ox / d;
    nlz = oz / d;
    pen = radius - d;
  } else {
    const gapX = box.halfW - Math.abs(lx);
    const gapZ = box.halfD - Math.abs(lz);
    if (gapX < gapZ) {
      nlx = lx >= 0 ? 1 : -1;
      pen = gapX + radius;
    } else {
      nlz = lz >= 0 ? 1 : -1;
      pen = gapZ + radius;
    }
  }

  const push = pen + padding;
  const nx = nlx * cos + nlz * sin;
  const nz = -nlx * sin + nlz * cos;

  out.hit = true;
  out.normalX = nx;
  out.normalZ = nz;
  out.pushX = nx * push;
  out.pushZ = nz * push;
  out.penetration = pen;
  out.contactX = cx - nx * radius;
  out.contactY = clampVal(y + bodyHeight * 0.45, bMinY, bMaxY);
  out.contactZ = cz - nz * radius;
  out.colliderKind = 'dynamic_box';
  return true;
}

export function resolveCircleVsDynamicCircle(
  cx: number,
  cz: number,
  y: number,
  bodyHeight: number,
  radius: number,
  other: DynamicCircleObstacle,
  out: ColliderContact,
): boolean {
  out.hit = false;
  const yMin = y + 0.08;
  const yMax = y + Math.max(0.4, bodyHeight);
  const oMinY = other.y;
  const oMaxY = other.y + other.height;
  if (yMin >= oMaxY || yMax <= oMinY) return false;

  const dx = cx - other.x;
  const dz = cz - other.z;
  const minSep = radius + other.radius;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minSep * minSep) return false;

  let nx = 0;
  let nz = 1;
  let d = 0;
  if (dSq > 1e-8) {
    d = Math.sqrt(dSq);
    nx = dx / d;
    nz = dz / d;
  }
  const pen = minSep - d;
  const compliance = other.compliance ?? 1.0;
  const push = pen * compliance + 0.004;

  out.hit = true;
  out.normalX = nx;
  out.normalZ = nz;
  out.pushX = nx * push;
  out.pushZ = nz * push;
  out.penetration = pen;
  out.contactX = cx - nx * radius;
  out.contactY = y + bodyHeight * 0.4;
  out.contactZ = cz - nz * radius;
  out.colliderKind = 'dynamic_circle';
  return true;
}

/**
 * Populates a multi-circle oriented footprint approximation (front / center / rear)
 * into `outArr` without allocations. Returns count of active circles.
 */
export function fillOrientedBodySampleCircles(
  cx: number,
  cz: number,
  yaw: number,
  profile: BodyFootprintProfile,
  lod: PhysicsLodTier,
  outArr: SampleCircle[],
): number {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const r = Math.max(0.18, profile.bodyRadius);

  // Compact circular animals (spider/frog/chicken/etc.) only need 1 circle
  const span = profile.frontOffset - profile.rearOffset;
  if (lod === 'far' || span <= r * 0.35) {
    outArr[0].x = cx;
    outArr[0].z = cz;
    outArr[0].r = r;
    return 1;
  }

  if (lod === 'medium') {
    const f = profile.frontOffset * 0.85;
    const b = profile.rearOffset * 0.85;
    outArr[0].x = cx + fx * f;
    outArr[0].z = cz + fz * f;
    outArr[0].r = r * 0.92;
    outArr[1].x = cx + fx * b;
    outArr[1].z = cz + fz * b;
    outArr[1].r = r * 0.92;
    return 2;
  }

  // High precision 3-circle spine capsule (center + front chest + rear hindquarters)
  outArr[0].x = cx;
  outArr[0].z = cz;
  outArr[0].r = r;

  const frontR = Math.max(0.22, r * 0.88);
  outArr[1].x = cx + fx * profile.frontOffset;
  outArr[1].z = cz + fz * profile.frontOffset;
  outArr[1].r = frontR;

  const rearR = Math.max(0.22, r * 0.9);
  outArr[2].x = cx + fx * profile.rearOffset;
  outArr[2].z = cz + fz * profile.rearOffset;
  outArr[2].r = rearR;
  return 3;
}

/**
 * Populates a flush OBB perimeter circle approximation for rectangular carts/wagons.
 * Outer boundary of every corner/edge circle matches ±halfW and ±halfD precisely.
 */
export function fillOrientedRectSampleCircles(
  cx: number,
  cz: number,
  yaw: number,
  halfW: number,
  halfD: number,
  outArr: SampleCircle[],
  extraShaftForward = 0,
): number {
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const fx = sinY;
  const fz = cosY;
  const rx = cosY;
  const rz = -sinY;

  const r = clampVal(halfW * 0.36, 0.14, 0.28);
  const insetX = Math.max(0.05, halfW - r);
  const insetZ = Math.max(0.05, halfD - r);

  let idx = 0;
  // Center bulk circle (prevents thin fence posts slipping right through center)
  outArr[idx].x = cx;
  outArr[idx].z = cz;
  outArr[idx].r = Math.min(halfW, halfD) * 0.92;
  idx++;

  // 4 OBB corner circles flush with edges
  const signs: readonly [-1 | 1, -1 | 1][] = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ];
  for (let i = 0; i < signs.length; i++) {
    const sx = signs[i][0] * insetX;
    const sz = signs[i][1] * insetZ;
    outArr[idx].x = cx + rx * sx + fx * sz;
    outArr[idx].z = cz + rz * sx + fz * sz;
    outArr[idx].r = r;
    idx++;
  }

  // Front & rear edge midpoint circles
  outArr[idx].x = cx + fx * insetZ;
  outArr[idx].z = cz + fz * insetZ;
  outArr[idx].r = r;
  idx++;

  outArr[idx].x = cx - fx * insetZ;
  outArr[idx].z = cz - fz * insetZ;
  outArr[idx].r = r;
  idx++;

  // Left & right mid-side circles (two pairs for long wagon beds)
  if (halfD > 1.0) {
    const midZ = insetZ * 0.42;
    for (const szSign of [-1, 1]) {
      for (const sxSign of [-1, 1]) {
        const sx = sxSign * insetX;
        const sz = szSign * midZ;
        outArr[idx].x = cx + rx * sx + fx * sz;
        outArr[idx].z = cz + rz * sx + fz * sz;
        outArr[idx].r = r;
        idx++;
      }
    }
  } else {
    for (const sxSign of [-1, 1]) {
      const sx = sxSign * insetX;
      outArr[idx].x = cx + rx * sx;
      outArr[idx].z = cz + rz * sx;
      outArr[idx].r = r;
      idx++;
    }
  }

  if (extraShaftForward > 0.15 && idx < outArr.length) {
    const noseZ = halfD + extraShaftForward;
    outArr[idx].x = cx + fx * noseZ;
    outArr[idx].z = cz + fz * noseZ;
    outArr[idx].r = 0.22;
    idx++;
  }

  return idx;
}

export interface ResolveBodyOptions {
  layer?: CollisionLayer;
  selfId?: string;
  lod?: PhysicsLodTier;
  iterations?: number;
  dynamicBoxes?: readonly DynamicBoxObstacle[];
  dynamicCircles?: readonly DynamicCircleObstacle[];
  contactLog?: DebugContactRecord[];
}

/**
 * Iteratively resolves an elongated oriented body (animal / mount) against world colliders
 * and optional dynamic entity obstacles (other carts, other animals). Strips inward velocity
 * along every resolved contact normal for clean wall/rock sliding.
 */
export function resolveOrientedBodyColliders(
  pos: { x: number; y: number; z: number },
  yaw: number,
  velocity: { x: number; z: number } | null,
  profile: BodyFootprintProfile,
  colliders: readonly WorldCollider[],
  options: ResolveBodyOptions = {},
): { hitCount: number; lastNormalX: number; lastNormalZ: number } {
  const layer = options.layer ?? CollisionLayer.ANIMAL;
  const selfId = options.selfId ?? '';
  const lod = options.lod ?? 'high';
  const maxIter = options.iterations ?? (lod === 'high' ? 4 : lod === 'medium' ? 2 : 1);
  const dynBoxes = options.dynamicBoxes;
  const dynCircles = options.dynamicCircles;
  const contactLog = options.contactLog;

  let hitCount = 0;
  let lastNormalX = 0;
  let lastNormalZ = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    let anyPushInIter = false;
    const sampleCount = fillOrientedBodySampleCircles(
      pos.x,
      pos.z,
      yaw,
      profile,
      lod,
      _sampleCircles,
    );

    for (let s = 0; s < sampleCount; s++) {
      const sc = _sampleCircles[s];

      // 1. World static & chunk colliders (box / cylinder / sphere rocks)
      for (let i = 0; i < colliders.length; i++) {
        if (
          resolveCircleVsWorldCollider(
            sc.x,
            sc.z,
            pos.y,
            profile.bodyHeight,
            sc.r,
            colliders[i],
            _contactScratch,
          )
        ) {
          pos.x += _contactScratch.pushX;
          pos.z += _contactScratch.pushZ;
          sc.x += _contactScratch.pushX;
          sc.z += _contactScratch.pushZ;
          lastNormalX = _contactScratch.normalX;
          lastNormalZ = _contactScratch.normalZ;
          hitCount++;
          anyPushInIter = true;
          if (velocity) {
            stripInwardVelocity(velocity, _contactScratch.normalX, _contactScratch.normalZ);
          }
          if (contactLog && iter === 0) {
            contactLog.push({
              x: _contactScratch.contactX,
              y: _contactScratch.contactY,
              z: _contactScratch.contactZ,
              nx: _contactScratch.normalX,
              nz: _contactScratch.normalZ,
              penetration: _contactScratch.penetration,
            });
          }
          // Re-align subsequent sample circles after position shift
          if (s + 1 < sampleCount) {
            for (let k = s + 1; k < sampleCount; k++) {
              _sampleCircles[k].x += _contactScratch.pushX;
              _sampleCircles[k].z += _contactScratch.pushZ;
            }
          }
        }
      }

      // 2. Dynamic OBBs (carts)
      if (dynBoxes && dynBoxes.length > 0) {
        for (let b = 0; b < dynBoxes.length; b++) {
          const box = dynBoxes[b];
          if (box.id === selfId) continue;
          if (box.ignoredEntityIds && selfId && box.ignoredEntityIds.includes(selfId)) {
            continue;
          }
          if (!shouldLayersCollide(layer, box.layer)) continue;
          if (
            resolveCircleVsDynamicBox(
              sc.x,
              sc.z,
              pos.y,
              profile.bodyHeight,
              sc.r,
              box,
              _contactScratch,
            )
          ) {
            pos.x += _contactScratch.pushX;
            pos.z += _contactScratch.pushZ;
            sc.x += _contactScratch.pushX;
            sc.z += _contactScratch.pushZ;
            lastNormalX = _contactScratch.normalX;
            lastNormalZ = _contactScratch.normalZ;
            hitCount++;
            anyPushInIter = true;
            if (velocity) {
              stripInwardVelocity(velocity, _contactScratch.normalX, _contactScratch.normalZ);
            }
            if (contactLog && iter === 0) {
              contactLog.push({
                x: _contactScratch.contactX,
                y: _contactScratch.contactY,
                z: _contactScratch.contactZ,
                nx: _contactScratch.normalX,
                nz: _contactScratch.normalZ,
                penetration: _contactScratch.penetration,
              });
            }
            for (let k = s + 1; k < sampleCount; k++) {
              _sampleCircles[k].x += _contactScratch.pushX;
              _sampleCircles[k].z += _contactScratch.pushZ;
            }
          }
        }
      }

      // 3. Dynamic entity circles (other animals / walking players) on center & chest
      if (dynCircles && dynCircles.length > 0 && s <= 1) {
        for (let o = 0; o < dynCircles.length; o++) {
          const other = dynCircles[o];
          if (other.id === selfId) continue;
          if (!shouldLayersCollide(layer, other.layer)) continue;
          if (
            resolveCircleVsDynamicCircle(
              sc.x,
              sc.z,
              pos.y,
              profile.bodyHeight,
              sc.r,
              other,
              _contactScratch,
            )
          ) {
            pos.x += _contactScratch.pushX;
            pos.z += _contactScratch.pushZ;
            sc.x += _contactScratch.pushX;
            sc.z += _contactScratch.pushZ;
            lastNormalX = _contactScratch.normalX;
            lastNormalZ = _contactScratch.normalZ;
            hitCount++;
            anyPushInIter = true;
            if (velocity && (other.compliance ?? 1) >= 0.45) {
              stripInwardVelocity(velocity, _contactScratch.normalX, _contactScratch.normalZ);
            }
            for (let k = s + 1; k < sampleCount; k++) {
              _sampleCircles[k].x += _contactScratch.pushX;
              _sampleCircles[k].z += _contactScratch.pushZ;
            }
          }
        }
      }
    }

    if (!anyPushInIter) break;
  }

  return { hitCount, lastNormalX, lastNormalZ };
}

/**
 * Iteratively resolves a rectangular cart OBB (flush corner + edge circle coverage)
 * against world colliders and dynamic obstacles.
 */
export function resolveOrientedRectColliders(
  pos: { x: number; y: number; z: number },
  yaw: number,
  halfW: number,
  halfD: number,
  height: number,
  velocity: { x: number; z: number } | null,
  colliders: readonly WorldCollider[],
  options: ResolveBodyOptions & { extraShaftForward?: number } = {},
): { hitCount: number; lastNormalX: number; lastNormalZ: number } {
  const layer = options.layer ?? CollisionLayer.CART;
  const selfId = options.selfId ?? '';
  const maxIter = options.iterations ?? 4;
  const dynBoxes = options.dynamicBoxes;
  const contactLog = options.contactLog;
  const extraShaft = options.extraShaftForward ?? 0;

  let hitCount = 0;
  let lastNormalX = 0;
  let lastNormalZ = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    let anyPush = false;
    const count = fillOrientedRectSampleCircles(
      pos.x,
      pos.z,
      yaw,
      halfW,
      halfD,
      _sampleCircles,
      extraShaft,
    );

    for (let s = 0; s < count; s++) {
      const sc = _sampleCircles[s];
      for (let i = 0; i < colliders.length; i++) {
        if (
          resolveCircleVsWorldCollider(
            sc.x,
            sc.z,
            pos.y,
            height,
            sc.r,
            colliders[i],
            _contactScratch,
          )
        ) {
          pos.x += _contactScratch.pushX;
          pos.z += _contactScratch.pushZ;
          lastNormalX = _contactScratch.normalX;
          lastNormalZ = _contactScratch.normalZ;
          hitCount++;
          anyPush = true;
          if (velocity) {
            stripInwardVelocity(velocity, _contactScratch.normalX, _contactScratch.normalZ);
          }
          if (contactLog && iter === 0) {
            contactLog.push({
              x: _contactScratch.contactX,
              y: _contactScratch.contactY,
              z: _contactScratch.contactZ,
              nx: _contactScratch.normalX,
              nz: _contactScratch.normalZ,
              penetration: _contactScratch.penetration,
            });
          }
          for (let k = s; k < count; k++) {
            _sampleCircles[k].x += _contactScratch.pushX;
            _sampleCircles[k].z += _contactScratch.pushZ;
          }
        }
      }

      if (dynBoxes && dynBoxes.length > 0) {
        for (let b = 0; b < dynBoxes.length; b++) {
          const box = dynBoxes[b];
          if (box.id === selfId) continue;
          if (!shouldLayersCollide(layer, box.layer)) continue;
          if (
            resolveCircleVsDynamicBox(
              sc.x,
              sc.z,
              pos.y,
              height,
              sc.r,
              box,
              _contactScratch,
            )
          ) {
            pos.x += _contactScratch.pushX;
            pos.z += _contactScratch.pushZ;
            lastNormalX = _contactScratch.normalX;
            lastNormalZ = _contactScratch.normalZ;
            hitCount++;
            anyPush = true;
            if (velocity) {
              stripInwardVelocity(velocity, _contactScratch.normalX, _contactScratch.normalZ);
            }
            for (let k = s; k < count; k++) {
              _sampleCircles[k].x += _contactScratch.pushX;
              _sampleCircles[k].z += _contactScratch.pushZ;
            }
          }
        }
      }
    }

    if (!anyPush) break;
  }

  return { hitCount, lastNormalX, lastNormalZ };
}

/**
 * Validates whether rotating an elongated body (e.g., turning next to a wall or corner)
 * would push its head/rear into a solid obstacle; if so, rotates safely with gentle pushout
 * or constrains excess yaw swing inside tight corners.
 */
export function resolveYawStepWithColliders(
  pos: { x: number; y: number; z: number },
  curYaw: number,
  proposedYaw: number,
  profile: BodyFootprintProfile,
  colliders: readonly WorldCollider[],
  dynamicBoxes?: readonly DynamicBoxObstacle[],
  selfId?: string,
  layer: CollisionLayer = CollisionLayer.RIDEABLE_ANIMAL,
): number {
  const delta = normalizeAngleRad(proposedYaw - curYaw);
  if (Math.abs(delta) < 1e-4) return proposedYaw;

  const isRotValid = (testYaw: number): boolean => {
    const count = fillOrientedBodySampleCircles(
      pos.x,
      pos.z,
      testYaw,
      profile,
      'high',
      _rotTestCircles,
    );
    for (let s = 1; s < count; s++) {
      const sc = _rotTestCircles[s];
      // Require 0.04m penetration threshold to reject swing-into-wall without jittering tangent rides
      const probeR = Math.max(0.14, sc.r - 0.04);
      for (let i = 0; i < colliders.length; i++) {
        if (
          resolveCircleVsWorldCollider(
            sc.x,
            sc.z,
            pos.y,
            profile.bodyHeight,
            probeR,
            colliders[i],
            _yawCheckContact,
            0,
          )
        ) {
          return false;
        }
      }
      if (dynamicBoxes) {
        for (let b = 0; b < dynamicBoxes.length; b++) {
          const box = dynamicBoxes[b];
          if (box.id === selfId || box.ignoredEntityIds?.includes(selfId ?? '')) continue;
          if (!shouldLayersCollide(layer, box.layer)) continue;
          if (
            resolveCircleVsDynamicBox(
              sc.x,
              sc.z,
              pos.y,
              profile.bodyHeight,
              probeR,
              box,
              _yawCheckContact,
              0,
            )
          ) {
            return false;
          }
        }
      }
    }
    return true;
  };

  if (isRotValid(proposedYaw)) return proposedYaw;

  // Binary search maximum non-clipping fractional turn so body slides smoothly along corner
  let lo = 0;
  let hi = 1;
  let best = curYaw;
  for (let step = 0; step < 4; step++) {
    const mid = (lo + hi) * 0.5;
    const testYaw = normalizeAngleRad(curYaw + delta * mid);
    if (isRotValid(testYaw)) {
      best = testYaw;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/**
 * Checks whether a proposed cart yaw intersects world solids; returns safest bounded yaw.
 */
export function resolveRectYawStepWithColliders(
  pos: { x: number; y: number; z: number },
  curYaw: number,
  proposedYaw: number,
  halfW: number,
  halfD: number,
  height: number,
  colliders: readonly WorldCollider[],
): number {
  const delta = normalizeAngleRad(proposedYaw - curYaw);
  if (Math.abs(delta) < 1e-4) return proposedYaw;

  const isRectRotValid = (testYaw: number): boolean => {
    const count = fillOrientedRectSampleCircles(pos.x, pos.z, testYaw, halfW, halfD, _rotTestCircles);
    for (let s = 1; s < count; s++) {
      const sc = _rotTestCircles[s];
      const probeR = Math.max(0.1, sc.r - 0.045);
      for (let i = 0; i < colliders.length; i++) {
        if (
          resolveCircleVsWorldCollider(
            sc.x,
            sc.z,
            pos.y,
            height,
            probeR,
            colliders[i],
            _yawCheckContact,
            0,
          )
        ) {
          return false;
        }
      }
    }
    return true;
  };

  if (isRectRotValid(proposedYaw)) return proposedYaw;

  let lo = 0;
  let hi = 1;
  let best = curYaw;
  for (let step = 0; step < 4; step++) {
    const mid = (lo + hi) * 0.5;
    const testYaw = normalizeAngleRad(curYaw + delta * mid);
    if (isRectRotValid(testYaw)) {
      best = testYaw;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

export interface SubstepMoveOptions extends ResolveBodyOptions {
  queryCollidersNear: (x: number, z: number) => readonly WorldCollider[];
  maxSlope: number;
  swimmable: boolean;
  maxWaterDepth?: number;
  playableLimit?: number;
}

/**
 * Integrates (dx, dz) using swept distance-bounded substeps so even galloping/sprinting mounts
 * cannot tunnel through thin walls, fences, rocks, or carts. Checks both terrain slopes and solids
 * per substep and projects velocity onto obstacle tangents.
 */
export function moveBodySubstepped(
  pos: { x: number; y: number; z: number },
  dx: number,
  dz: number,
  yaw: number,
  velocity: { x: number; z: number } | null,
  profile: BodyFootprintProfile,
  options: SubstepMoveOptions,
): SubstepMoveResult {
  const startX = pos.x;
  const startZ = pos.z;
  const totalDist = Math.hypot(dx, dz);
  const maxStepLen = Math.max(0.14, Math.min(0.28, profile.bodyRadius * 0.45));
  const substeps = totalDist > 1e-5 ? Math.min(14, Math.max(1, Math.ceil(totalDist / maxStepLen))) : 1;
  const subDx = dx / substeps;
  const subDz = dz / substeps;

  const playableLimit = options.playableLimit ?? PLAYABLE_RADIUS - 2;
  const maxWaterDepth = options.maxWaterDepth ?? 0.95;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const noseDist = Math.max(0.2, profile.frontOffset * 0.7);

  const isTerrainCandidateAllowed = (
    tx: number,
    tz: number,
    colliders: readonly WorldCollider[],
  ): { allowed: boolean; waterBlocked: boolean } => {
    const cg = groundHeightAt(tx, tz);
    const cb = sampleWalkableBridgeHeight(tx, tz, pos.y, colliders as WorldCollider[], 1.25);
    const cSurf = cb !== null ? Math.max(cg, cb) : cg;
    const cSlope = cb !== null ? 0 : groundSlopeAt(tx, tz, cg);
    const cDepth = Math.max(0, WATER_LEVEL - cSurf);

    const noseX = tx + fx * noseDist;
    const noseZ = tz + fz * noseDist;
    const ng = groundHeightAt(noseX, noseZ);
    const nb = sampleWalkableBridgeHeight(noseX, noseZ, pos.y, colliders as WorldCollider[], 1.25);
    const nSurf = nb !== null ? Math.max(ng, nb) : ng;
    const nSlope = nb !== null ? 0 : groundSlopeAt(noseX, noseZ, ng);

    const slopeBlocked =
      (cSlope > options.maxSlope && cSurf > pos.y + 0.36) ||
      (nSlope > options.maxSlope * 1.15 && nSurf > pos.y + 0.5);
    const waterBlocked = !options.swimmable && cDepth > maxWaterDepth;
    return { allowed: !slopeBlocked && !waterBlocked, waterBlocked };
  };

  let hitCount = 0;
  let hitTerrainLimit = false;
  let lastNormalX = 0;
  let lastNormalZ = 0;

  for (let step = 0; step < substeps; step++) {
    const candX = pos.x + subDx;
    const candZ = pos.z + subDz;

    const colliders = options.queryCollidersNear(candX, candZ);
    const primary = isTerrainCandidateAllowed(candX, candZ, colliders);

    if (primary.allowed) {
      pos.x = candX;
      pos.z = candZ;
    } else {
      hitTerrainLimit = true;
      let slid = false;

      // Project movement onto terrain contour tangent (downhill normal for cliffs, uphill normal for water)
      const eps = 0.5;
      const gx = groundHeightAt(candX + eps, candZ) - groundHeightAt(candX - eps, candZ);
      const gz = groundHeightAt(candX, candZ + eps) - groundHeightAt(candX, candZ - eps);
      const gMag = Math.hypot(gx, gz);
      if (gMag > 0.002) {
        const sign = primary.waterBlocked ? 1 : -1;
        const nx = (gx / gMag) * sign;
        const nz = (gz / gMag) * sign;
        if (velocity) {
          stripInwardVelocity(velocity, nx, nz);
        }
        const inward = subDx * (-nx) + subDz * (-nz);
        const slideDx = inward > 0 ? subDx + nx * inward : subDx;
        const slideDz = inward > 0 ? subDz + nz * inward : subDz;
        if (Math.hypot(slideDx, slideDz) > 1e-4) {
          const slideX = pos.x + slideDx;
          const slideZ = pos.z + slideDz;
          if (isTerrainCandidateAllowed(slideX, slideZ, colliders).allowed) {
            pos.x = slideX;
            pos.z = slideZ;
            slid = true;
          }
        }
      }

      // Axis-separated fallback slide along diagonal ridges or shorelines
      if (!slid && Math.abs(subDx) > 1e-4) {
        if (isTerrainCandidateAllowed(candX, pos.z, colliders).allowed) {
          pos.x = candX;
          if (velocity) velocity.z *= 0.35;
          slid = true;
        }
      }
      if (!slid && Math.abs(subDz) > 1e-4) {
        if (isTerrainCandidateAllowed(pos.x, candZ, colliders).allowed) {
          pos.z = candZ;
          if (velocity) velocity.x *= 0.35;
          slid = true;
        }
      }

      if (!slid && velocity) {
        velocity.x *= 0.3;
        velocity.z *= 0.3;
      }
    }

    const r = Math.hypot(pos.x, pos.z);
    if (r > playableLimit) {
      const scale = playableLimit / r;
      pos.x *= scale;
      pos.z *= scale;
    }

    const res = resolveOrientedBodyColliders(pos, yaw, velocity, profile, colliders, options);
    if (res.hitCount > 0) {
      hitCount += res.hitCount;
      lastNormalX = res.lastNormalX;
      lastNormalZ = res.lastNormalZ;
    }
  }

  const actualDist = Math.hypot(pos.x - startX, pos.z - startZ);
  const blockedRatio =
    totalDist > 0.005 ? clampVal(1 - actualDist / totalDist, 0, 1) : 0;

  return {
    hitCount,
    hitTerrainLimit,
    blockedRatio,
    lastNormalX,
    lastNormalZ,
  };
}

/**
 * Integrates rectangular cart movement using substepped flush-OBB collision resolution.
 */
export function moveRectSubstepped(
  pos: { x: number; y: number; z: number },
  dx: number,
  dz: number,
  yaw: number,
  halfW: number,
  halfD: number,
  height: number,
  velocity: { x: number; z: number } | null,
  options: SubstepMoveOptions & { extraShaftForward?: number },
): SubstepMoveResult {
  const startX = pos.x;
  const startZ = pos.z;
  const totalDist = Math.hypot(dx, dz);
  const substeps = totalDist > 1e-5 ? Math.min(12, Math.max(1, Math.ceil(totalDist / 0.22))) : 1;
  const subDx = dx / substeps;
  const subDz = dz / substeps;
  const playableLimit = options.playableLimit ?? PLAYABLE_RADIUS - 3;
  const maxWaterDepth = options.maxWaterDepth ?? 1.15;

  let hitCount = 0;
  let hitTerrainLimit = false;
  let lastNormalX = 0;
  let lastNormalZ = 0;

  for (let step = 0; step < substeps; step++) {
    const candX = pos.x + subDx;
    const candZ = pos.z + subDz;
    const colliders = options.queryCollidersNear(candX, candZ);
    const cg = groundHeightAt(candX, candZ);
    const cb = sampleWalkableBridgeHeight(candX, candZ, pos.y, colliders as WorldCollider[]);
    const cSurf = cb !== null ? Math.max(cg, cb) : cg;
    const cSlope = cb !== null ? 0 : groundSlopeAt(candX, candZ, cg);
    const cDepth = Math.max(0, WATER_LEVEL - cSurf);

    const slopeBlocked = cSlope > options.maxSlope && cSurf > pos.y + 0.35;
    const waterBlocked = !options.swimmable && cDepth > maxWaterDepth;

    if (!slopeBlocked && !waterBlocked) {
      pos.x = candX;
      pos.z = candZ;
    } else {
      hitTerrainLimit = true;
      if (velocity) {
        velocity.x *= 0.25;
        velocity.z *= 0.25;
      }
    }

    const r = Math.hypot(pos.x, pos.z);
    if (r > playableLimit) {
      const scale = playableLimit / r;
      pos.x *= scale;
      pos.z *= scale;
    }

    const res = resolveOrientedRectColliders(
      pos,
      yaw,
      halfW,
      halfD,
      height,
      velocity,
      colliders,
      options,
    );
    if (res.hitCount > 0) {
      hitCount += res.hitCount;
      lastNormalX = res.lastNormalX;
      lastNormalZ = res.lastNormalZ;
    }
  }

  const actualDist = Math.hypot(pos.x - startX, pos.z - startZ);
  const blockedRatio =
    totalDist > 0.005 ? clampVal(1 - actualDist / totalDist, 0, 1) : 0;

  return {
    hitCount,
    hitTerrainLimit,
    blockedRatio,
    lastNormalX,
    lastNormalZ,
  };
}

/**
 * Checks whether a human/entity capsule centered at (x, y, z) intersects any solid collider,
 * cart OBB, or dynamic animal circle.
 */
export function isCapsuleBlocked(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  colliders: readonly WorldCollider[],
  dynamicBoxes?: readonly DynamicBoxObstacle[],
  dynamicCircles?: readonly DynamicCircleObstacle[],
): boolean {
  for (let i = 0; i < colliders.length; i++) {
    if (
      resolveCircleVsWorldCollider(
        x,
        z,
        y,
        height,
        radius,
        colliders[i],
        _substepContactScratch,
        0,
      )
    ) {
      return true;
    }
  }
  if (dynamicBoxes) {
    for (let b = 0; b < dynamicBoxes.length; b++) {
      if (
        resolveCircleVsDynamicBox(
          x,
          z,
          y,
          height,
          radius,
          dynamicBoxes[b],
          _substepContactScratch,
          0,
        )
      ) {
        return true;
      }
    }
  }
  if (dynamicCircles) {
    for (let o = 0; o < dynamicCircles.length; o++) {
      if (
        resolveCircleVsDynamicCircle(
          x,
          z,
          y,
          height,
          radius,
          dynamicCircles[o],
          _substepContactScratch,
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Finds a safe, non-intersecting player dismount / cart-exit coordinate by sweeping
 * side, opposite side, rear, front, diagonal, and expanding ring candidates against
 * terrain slopes, water, static colliders (including sphere rocks), carts, and animals.
 */
export function findSafeExitPosition(opts: {
  originX: number;
  originY: number;
  originZ: number;
  yaw: number;
  sideDist: number;
  preferRight: boolean;
  rearDist?: number;
  frontDist?: number;
  playerRadius?: number;
  playerHeight?: number;
  queryCollidersNear: (x: number, z: number) => readonly WorldCollider[];
  dynamicBoxes?: readonly DynamicBoxObstacle[];
  dynamicCircles?: readonly DynamicCircleObstacle[];
  out?: { x: number; y: number; z: number };
}): { x: number; y: number; z: number } {
  const sideDist = Math.max(1.2, opts.sideDist);
  const rearDist = Math.max(1.3, opts.rearDist ?? sideDist + 0.4);
  const frontDist = Math.max(1.3, opts.frontDist ?? sideDist + 0.45);
  const playerRadius = opts.playerRadius ?? 0.44;
  const playerHeight = opts.playerHeight ?? 1.75;
  const rightX = Math.cos(opts.yaw);
  const rightZ = -Math.sin(opts.yaw);
  const fwdX = Math.sin(opts.yaw);
  const fwdZ = Math.cos(opts.yaw);
  const sPref = opts.preferRight ? 1 : -1;

  // Ordered candidate local directions [rightFactor, fwdFactor]
  const dirOffsets: ReadonlyArray<readonly [number, number]> = [
    [sPref * sideDist, 0],
    [-sPref * sideDist, 0],
    [0, -rearDist],
    [sPref * sideDist * 0.85, -rearDist * 0.72],
    [-sPref * sideDist * 0.85, -rearDist * 0.72],
    [sPref * sideDist * 0.85, frontDist * 0.72],
    [-sPref * sideDist * 0.85, frontDist * 0.72],
    [0, frontDist],
  ];
  const radialMultipliers = [1.0, 1.38, 1.85, 2.4];

  for (let allowWaterPass = 0; allowWaterPass < 2; allowWaterPass++) {
    for (let rIdx = 0; rIdx < radialMultipliers.length; rIdx++) {
      const rScale = radialMultipliers[rIdx];
      for (let i = 0; i < dirOffsets.length; i++) {
        const lat = dirOffsets[i][0] * rScale;
        const lng = dirOffsets[i][1] * rScale;
        const cx = opts.originX + rightX * lat + fwdX * lng;
        const cz = opts.originZ + rightZ * lat + fwdZ * lng;
        if (Math.hypot(cx, cz) > PLAYABLE_RADIUS - 2) continue;

        const colliders = opts.queryCollidersNear(cx, cz);
        const gY = groundHeightAt(cx, cz);
        const bY = sampleWalkableBridgeHeight(cx, cz, opts.originY, colliders as WorldCollider[]);
        const surfY = bY !== null ? Math.max(gY, bY) : gY;
        if (allowWaterPass === 0 && surfY < WATER_LEVEL - 0.32 && bY === null) continue;
        if (groundSlopeAt(cx, cz, gY) > 0.85 && bY === null) continue;

        if (
          isCapsuleBlocked(
            cx,
            surfY + 0.08,
            cz,
            playerRadius,
            playerHeight,
            colliders,
            opts.dynamicBoxes,
            opts.dynamicCircles,
          )
        ) {
          continue;
        }

        if (opts.out) {
          opts.out.x = cx;
          opts.out.y = surfY;
          opts.out.z = cz;
          return opts.out;
        }
        return { x: cx, y: surfY, z: cz };
      }
    }
  }

  // Last-resort radial 12-angle sweep so player is never trapped inside walls
  for (let ring = 1.6; ring <= 4.8; ring += 0.8) {
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const cx = opts.originX + Math.sin(ang) * ring;
      const cz = opts.originZ + Math.cos(ang) * ring;
      if (Math.hypot(cx, cz) > PLAYABLE_RADIUS - 2) continue;
      const colliders = opts.queryCollidersNear(cx, cz);
      const gY = groundHeightAt(cx, cz);
      const bY = sampleWalkableBridgeHeight(cx, cz, opts.originY, colliders as WorldCollider[]);
      const surfY = bY !== null ? Math.max(gY, bY) : gY;
      if (
        !isCapsuleBlocked(
          cx,
          surfY + 0.08,
          cz,
          playerRadius,
          playerHeight,
          colliders,
          opts.dynamicBoxes,
        )
      ) {
        if (opts.out) {
          opts.out.x = cx;
          opts.out.y = surfY;
          opts.out.z = cz;
          return opts.out;
        }
        return { x: cx, y: surfY, z: cz };
      }
    }
  }

  const gFallback = groundHeightAt(opts.originX, opts.originZ);
  const fy = Math.max(gFallback, opts.originY);
  if (opts.out) {
    opts.out.x = opts.originX;
    opts.out.y = fy;
    opts.out.z = opts.originZ;
    return opts.out;
  }
  return { x: opts.originX, y: fy, z: opts.originZ };
}

/**
 * Ensures any entity (animal/cart) spawned or loaded from a save is cleanly depenetrated
 * from nearby rocks, walls, fences, and props before rendering or AI ticks.
 */
export function depenetrateBodyFromWorld(
  pos: { x: number; y: number; z: number },
  yaw: number,
  profile: BodyFootprintProfile,
  queryCollidersNear: (x: number, z: number) => readonly WorldCollider[],
  dynamicBoxes?: readonly DynamicBoxObstacle[],
  selfId?: string,
  layer: CollisionLayer = CollisionLayer.ANIMAL,
): void {
  const startX = pos.x;
  const startZ = pos.z;

  // Iterative normal extraction
  for (let pass = 0; pass < 6; pass++) {
    const colliders = queryCollidersNear(pos.x, pos.z);
    const res = resolveOrientedBodyColliders(pos, yaw, null, profile, colliders, {
      layer,
      selfId,
      lod: 'high',
      iterations: 3,
      dynamicBoxes,
    });
    const r = Math.hypot(pos.x, pos.z);
    if (r > PLAYABLE_RADIUS - 2) {
      const sc = (PLAYABLE_RADIUS - 2) / r;
      pos.x *= sc;
      pos.z *= sc;
    }
    if (res.hitCount === 0) break;
  }

  // If still blocked inside huge rock/building, pick nearest clear spiral point
  const checkCols = queryCollidersNear(pos.x, pos.z);
  const testRes = resolveOrientedBodyColliders(
    { x: pos.x, y: pos.y, z: pos.z },
    yaw,
    null,
    profile,
    checkCols,
    { layer, selfId, lod: 'high', iterations: 1, dynamicBoxes },
  );
  if (testRes.hitCount > 0) {
    for (let radius = 1.2; radius <= 6.0; radius += 0.9) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const tx = startX + Math.sin(ang) * radius;
        const tz = startZ + Math.cos(ang) * radius;
        if (Math.hypot(tx, tz) > PLAYABLE_RADIUS - 3) continue;
        const tCols = queryCollidersNear(tx, tz);
        const gY = groundHeightAt(tx, tz);
        if (gY < WATER_LEVEL - 0.35) continue;
        const probePos = { x: tx, y: gY, z: tz };
        const probeRes = resolveOrientedBodyColliders(
          probePos,
          yaw,
          null,
          profile,
          tCols,
          { layer, selfId, lod: 'high', iterations: 1, dynamicBoxes },
        );
        if (probeRes.hitCount === 0) {
          pos.x = tx;
          pos.y = gY;
          pos.z = tz;
          return;
        }
      }
    }
  }
}

export function depenetrateRectFromWorld(
  pos: { x: number; y: number; z: number },
  yaw: number,
  halfW: number,
  halfD: number,
  height: number,
  queryCollidersNear: (x: number, z: number) => readonly WorldCollider[],
  dynamicBoxes?: readonly DynamicBoxObstacle[],
  selfId?: string,
): void {
  const startX = pos.x;
  const startZ = pos.z;

  for (let pass = 0; pass < 6; pass++) {
    const colliders = queryCollidersNear(pos.x, pos.z);
    const res = resolveOrientedRectColliders(pos, yaw, halfW, halfD, height, null, colliders, {
      layer: CollisionLayer.CART,
      selfId,
      iterations: 3,
      dynamicBoxes,
    });
    const r = Math.hypot(pos.x, pos.z);
    if (r > PLAYABLE_RADIUS - 3) {
      const sc = (PLAYABLE_RADIUS - 3) / r;
      pos.x *= sc;
      pos.z *= sc;
    }
    if (res.hitCount === 0) break;
  }

  // Fallback spiral if deeply inside an obstacle on load
  const testCols = queryCollidersNear(pos.x, pos.z);
  _rectPointPos.x = pos.x;
  _rectPointPos.y = pos.y;
  _rectPointPos.z = pos.z;
  const check = resolveOrientedRectColliders(
    _rectPointPos,
    yaw,
    halfW,
    halfD,
    height,
    null,
    testCols,
    { layer: CollisionLayer.CART, selfId, iterations: 1, dynamicBoxes },
  );
  if (check.hitCount > 0) {
    for (let rad = 1.6; rad <= 7.0; rad += 1.0) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const tx = startX + Math.sin(ang) * rad;
        const tz = startZ + Math.cos(ang) * rad;
        if (Math.hypot(tx, tz) > PLAYABLE_RADIUS - 4) continue;
        const gY = groundHeightAt(tx, tz);
        if (gY < WATER_LEVEL - 0.4) continue;
        const tCols = queryCollidersNear(tx, tz);
        _rectPointPos.x = tx;
        _rectPointPos.y = gY;
        _rectPointPos.z = tz;
        const pr = resolveOrientedRectColliders(
          _rectPointPos,
          yaw,
          halfW,
          halfD,
          height,
          null,
          tCols,
          { layer: CollisionLayer.CART, selfId, iterations: 1, dynamicBoxes },
        );
        if (pr.hitCount === 0) {
          pos.x = tx;
          pos.y = gY;
          pos.z = tz;
          return;
        }
      }
    }
  }
}
