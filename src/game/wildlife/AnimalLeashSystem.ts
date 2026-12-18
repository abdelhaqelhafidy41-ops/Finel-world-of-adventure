import * as THREE from 'three';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import type { CylinderCollider, WorldCollider } from '../types';
import type { Animal } from './Animal';
import {
  canAnimalBeLed,
  canAnimalJoinCaravan,
  getAnimalCollisionProfile,
  getAnimalDefinition,
  getAnimalLocomotionProfile,
} from './AnimalDefinitions';
import {
  BreadcrumbTrail,
  type SteeredDirectionResult,
  computeSteeredDirection,
  hasClearPathForAnimal,
} from './AnimalLocomotion';
import {
  CollisionLayer,
  isCapsuleBlocked,
  moveBodySubstepped,
  resolveOrientedBodyColliders,
} from '../physics/CollisionWorld';
import { stepAnimalStamina } from './AnimalStaminaSystem';
import type { WildlifeManager } from './WildlifeManager';
import type {
  AnimalCollisionProfile,
  AnimalSpecies,
  LeashAttachmentPoint,
  LeashConnection,
  LeashPhysicsState,
  LeashSourceType,
  TetherAnchorDescriptor,
} from './wildlifeTypes';

export const DEFAULT_MAX_PLAYER_LEASHES = 4;
export const DEFAULT_TETHER_POST_MAX_ANIMALS = 4;
export const DEFAULT_WORLD_TETHER_RADIUS = 6.5;
export const DEFAULT_MAX_CARAVAN_LENGTH = 8;

const ROPE_SEGMENTS = 12;
const ROPE_RADIAL = 5;
const ROPE_RADIUS = 0.022;
const MAX_VISIBLE_ROPE_DIST_SQ = 88 * 88;
const MED_LOD_ROPE_DIST_SQ = 26 * 26;
const FAR_LOD_ROPE_DIST_SQ = 55 * 55;
const TRAIL_CAPACITY = 48;
const TRAIL_SAMPLE_DIST = 0.42;

const _srcPos = new THREE.Vector3();
const _halterPos = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _binorm = new THREE.Vector3();
const _steerOut: SteeredDirectionResult = {
  dirX: 0,
  dirZ: 1,
  blocked: false,
  chosenOffset: 0,
};
const _trailSampleOut = { x: 0, z: 0 };
const _playerWpOut = { x: 0, z: 0 };
const _safeFollowOut = { x: 0, y: 0, z: 0 };
const _frontColProfile: AnimalCollisionProfile = {
  bodyRadius: 0.4,
  halfLength: 0.8,
  frontOffset: 0.45,
  rearOffset: -0.45,
  bodyHeight: 1.5,
  harnessClearanceZ: 0.85,
};
const _followerColProfile: AnimalCollisionProfile = {
  bodyRadius: 0.4,
  halfLength: 0.8,
  frontOffset: 0.45,
  rearOffset: -0.45,
  bodyHeight: 1.5,
  harnessClearanceZ: 0.85,
};
const NO_VILLAGE_CLEARANCE = (): boolean => false;

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function isDevRuntime(): boolean {
  try {
    return Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

export interface TetherPostRecord {
  postId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  ownerPlayerId: string;
  maxAnimals: number;
  createdAt: number;
  collider: CylinderCollider;
  meshGroup: THREE.Group | null;
}

export interface LeashHandResolver {
  (
    playerId: string,
    handSide: 'left' | 'right',
    slotIndex: number,
    out: THREE.Vector3,
  ): boolean;
}

export interface LeashAnchorValidator {
  (anchorId: string, sourceType: LeashSourceType): boolean;
}

export interface LeashActionResult {
  ok: boolean;
  reason?:
    | 'dead'
    | 'not_leashable'
    | 'mounted'
    | 'hitched'
    | 'locked_by_other'
    | 'not_tamed'
    | 'max_leashes_reached'
    | 'anchor_full'
    | 'no_held_leash'
    | 'invalid_anchor'
    | 'same_animal'
    | 'cycle_detected'
    | 'caravan_full'
    | 'invalid_leader'
    | 'not_found';
  leash?: LeashConnection;
  alreadyAttached?: boolean;
}

export interface CaravanMemberInfo {
  animalId: string;
  species: AnimalSpecies;
  customName?: string;
  index: number;
  leaderAnimalId: string | null;
  followerAnimalIds: string[];
  isLead: boolean;
  isMounted: boolean;
  rideable: boolean;
}

interface CaravanTrailBuffer {
  xs: Float32Array;
  zs: Float32Array;
  head: number;
  count: number;
  lastX: number;
  lastZ: number;
}

interface RopeVisualSlot {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  posAttr: THREE.BufferAttribute;
  pts: THREE.Vector3[];
  assignedLeashId: string | null;
  lastRebuildFrame: number;
}

export class AnimalLeashSystem {
  private readonly wildlife: WildlifeManager;
  private readonly scene: THREE.Scene;
  private readonly queryCollidersNear: (x: number, z: number) => WorldCollider[];

  private maxPlayerLeashes = DEFAULT_MAX_PLAYER_LEASHES;
  private maxCaravanLength = DEFAULT_MAX_CARAVAN_LENGTH;
  private lowEndLodMode = false;
  private infiniteStamina = false;
  private frameCounter = 0;
  private elapsedAccum = 0;
  private leashSeq = 0;
  private postSeq = 0;

  private readonly activeLeashes = new Map<string, LeashConnection>();
  private readonly animalToLeashId = new Map<string, string>();
  private readonly activelyFollowingAnimals = new Set<string>();
  private readonly posts = new Map<string, TetherPostRecord>();
  private readonly trailBuffers = new Map<string, CaravanTrailBuffer>();
  private readonly playerTrails = new Map<string, BreadcrumbTrail>();
  private readonly followSteerStates = new Map<
    string,
    {
      sidePref: number;
      sideTimer: number;
      stuckTimer: number;
      anchorX: number;
      anchorZ: number;
      initialized: boolean;
    }
  >();

  private readonly ropePool: RopeVisualSlot[] = [];
  private readonly ropeMat: THREE.MeshStandardMaterial;
  private postWoodMat: THREE.MeshStandardMaterial | null = null;
  private postIronMat: THREE.MeshStandardMaterial | null = null;

  constructor(
    scene: THREE.Scene,
    wildlife: WildlifeManager,
    queryCollidersNear: (x: number, z: number) => WorldCollider[],
    options?: { maxPlayerLeashes?: number; lowEndLodMode?: boolean },
  ) {
    this.scene = scene;
    this.wildlife = wildlife;
    this.queryCollidersNear = queryCollidersNear;
    if (typeof options?.maxPlayerLeashes === 'number' && options.maxPlayerLeashes >= 1) {
      this.maxPlayerLeashes = Math.floor(options.maxPlayerLeashes);
    }
    this.lowEndLodMode = Boolean(options?.lowEndLodMode);

    this.ropeMat = new THREE.MeshStandardMaterial({
      color: 0xb78b56,
      roughness: 0.88,
      metalness: 0.04,
    });

    // Pre-allocate 2 pooled rope slots for zero first-attach hitch
    this.ensureRopePoolSize(2);
  }

  public setLowEndLodMode(lowEnd: boolean): void {
    this.lowEndLodMode = lowEnd;
  }

  public setInfiniteStamina(infinite: boolean): void {
    this.infiniteStamina = infinite;
  }

  public getMaxPlayerLeashes(): number {
    return this.maxPlayerLeashes;
  }

  public setMaxPlayerLeashes(limit: number): void {
    if (Number.isFinite(limit) && limit >= 1) {
      this.maxPlayerLeashes = Math.max(1, Math.min(16, Math.floor(limit)));
    }
  }

  public getMaxCaravanLength(): number {
    return this.maxCaravanLength;
  }

  public setMaxCaravanLength(limit: number): void {
    if (Number.isFinite(limit) && limit >= 2) {
      this.maxCaravanLength = Math.max(2, Math.min(16, Math.floor(limit)));
    }
  }

  private ensureRopePoolSize(targetCount: number): void {
    while (this.ropePool.length < targetCount) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= ROPE_SEGMENTS; i++) {
        pts.push(new THREE.Vector3());
      }
      const vertCount = (ROPE_SEGMENTS + 1) * (ROPE_RADIAL + 1);
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const indices: number[] = [];

      for (let s = 0; s <= ROPE_SEGMENTS; s++) {
        for (let r = 0; r <= ROPE_RADIAL; r++) {
          const idx = s * (ROPE_RADIAL + 1) + r;
          uvs[idx * 2] = r / ROPE_RADIAL;
          uvs[idx * 2 + 1] = s / ROPE_SEGMENTS;
          if (s < ROPE_SEGMENTS && r < ROPE_RADIAL) {
            const a = idx;
            const b = a + (ROPE_RADIAL + 1);
            const c = a + 1;
            const d = b + 1;
            indices.push(a, b, c, c, b, d);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, this.ropeMat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.name = `AnimalLeadRope_${this.ropePool.length}`;
      this.scene.add(mesh);

      this.ropePool.push({
        mesh,
        geo,
        posAttr,
        pts,
        assignedLeashId: null,
        lastRebuildFrame: -999,
      });
    }
  }

  private ensurePostMaterials(): void {
    if (!this.postWoodMat) {
      this.postWoodMat = new THREE.MeshStandardMaterial({
        color: 0x6f4a2b,
        roughness: 0.9,
        metalness: 0.05,
      });
    }
    if (!this.postIronMat) {
      this.postIronMat = new THREE.MeshStandardMaterial({
        color: 0x3b3f46,
        roughness: 0.48,
        metalness: 0.72,
      });
    }
  }

  private buildTetherPostMesh(postId: string, x: number, y: number, z: number, yaw: number): THREE.Group {
    this.ensurePostMaterials();
    const grp = new THREE.Group();
    grp.name = `AnimalTetherPost_${postId}`;
    grp.position.set(x, y, z);
    grp.rotation.y = yaw;

    // Grounded stone base collar
    const baseGeo = new THREE.CylinderGeometry(0.21, 0.25, 0.14, 10);
    const base = new THREE.Mesh(baseGeo, this.postIronMat!);
    base.position.set(0, 0.07, 0);
    base.castShadow = false;
    base.receiveShadow = true;

    // Main timber post
    const shaftGeo = new THREE.CylinderGeometry(0.11, 0.135, 1.32, 10);
    const shaft = new THREE.Mesh(shaftGeo, this.postWoodMat!);
    shaft.position.set(0, 0.7, 0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;

    // Chamfered cap
    const capGeo = new THREE.CylinderGeometry(0.14, 0.155, 0.1, 10);
    const cap = new THREE.Mesh(capGeo, this.postWoodMat!);
    cap.position.set(0, 1.38, 0);
    cap.castShadow = true;

    // Iron hitching collar + ring
    const collarGeo = new THREE.CylinderGeometry(0.128, 0.128, 0.09, 12);
    const collar = new THREE.Mesh(collarGeo, this.postIronMat!);
    collar.position.set(0, 0.98, 0);

    const ringGeo = new THREE.TorusGeometry(0.08, 0.018, 6, 14);
    const ring = new THREE.Mesh(ringGeo, this.postIronMat!);
    ring.position.set(0, 0.96, 0.14);
    ring.rotation.x = 0.22;

    grp.add(base, shaft, cap, collar, ring);
    this.scene.add(grp);
    return grp;
  }

  public createTetherPost(params: {
    postId?: string;
    x: number;
    y?: number;
    z: number;
    yaw?: number;
    ownerPlayerId: string;
    maxAnimals?: number;
    createdAt?: number;
    headless?: boolean;
  }): TetherPostRecord {
    const id = params.postId?.trim() || `tpost_${Date.now()}_${++this.postSeq}`;
    const existing = this.posts.get(id);
    if (existing) {
      return existing;
    }
    const gy = typeof params.y === 'number' && Number.isFinite(params.y)
      ? params.y
      : groundHeightAt(params.x, params.z);
    const yaw = typeof params.yaw === 'number' && Number.isFinite(params.yaw) ? params.yaw : 0;
    const maxAnimals = Math.max(
      1,
      Math.min(8, Math.floor(params.maxAnimals ?? DEFAULT_TETHER_POST_MAX_ANIMALS)),
    );
    const collider: CylinderCollider = {
      kind: 'cylinder',
      x: params.x,
      z: params.z,
      radius: 0.24,
      minY: gy - 0.1,
      maxY: gy + 1.5,
      tag: 'post',
      anchorId: id,
    };
    const meshGroup = params.headless ? null : this.buildTetherPostMesh(id, params.x, gy, params.z, yaw);
    const record: TetherPostRecord = {
      postId: id,
      x: params.x,
      y: gy,
      z: params.z,
      yaw,
      ownerPlayerId: params.ownerPlayerId,
      maxAnimals,
      createdAt: params.createdAt ?? Date.now(),
      collider,
      meshGroup,
    };
    this.posts.set(id, record);
    return record;
  }

  public removeTetherPost(postId: string): boolean {
    const existing = this.posts.get(postId);
    if (!existing) return false;
    this.unleashAllFromAnchor(postId);
    if (existing.meshGroup) {
      existing.meshGroup.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          child.geometry.dispose();
        }
      });
      existing.meshGroup.removeFromParent();
      existing.meshGroup = null;
    }
    this.posts.delete(postId);
    return true;
  }

  public getTetherPostById(postId: string): TetherPostRecord | undefined {
    return this.posts.get(postId);
  }

  public getTetherPosts(): TetherPostRecord[] {
    return Array.from(this.posts.values());
  }

  public getPostCollidersNear(x: number, z: number, radius = 40): CylinderCollider[] {
    const out: CylinderCollider[] = [];
    const rSq = radius * radius;
    for (const post of this.posts.values()) {
      const dx = post.x - x;
      const dz = post.z - z;
      if (dx * dx + dz * dz <= rSq) {
        out.push(post.collider);
      }
    }
    return out;
  }

  public findNearestTetherPost(pos: THREE.Vector3, maxDist = 4.2): TetherPostRecord | null {
    let best: TetherPostRecord | null = null;
    let bestDistSq = maxDist * maxDist;
    for (const post of this.posts.values()) {
      const dx = post.x - pos.x;
      const dz = post.z - pos.z;
      const dy = Math.abs(post.y - pos.y);
      if (dy > 3.2) continue;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = post;
      }
    }
    return best;
  }

  // ---- Query helpers ----

  public getLeashById(leashId: string): LeashConnection | undefined {
    return this.activeLeashes.get(leashId);
  }

  public getLeashForAnimal(animalId: string): LeashConnection | undefined {
    const lid = this.animalToLeashId.get(animalId);
    return lid ? this.activeLeashes.get(lid) : undefined;
  }

  public getAllLeashes(): LeashConnection[] {
    return Array.from(this.activeLeashes.values());
  }

  public getPlayerHeldLeashes(playerId: string): LeashConnection[] {
    const out: LeashConnection[] = [];
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType === 'PLAYER' && conn.sourceEntityId === playerId) {
        out.push(conn);
      }
    }
    out.sort((a, b) => a.createdAt - b.createdAt);
    return out;
  }

  public getLeashesForAnchor(anchorId: string): LeashConnection[] {
    const out: LeashConnection[] = [];
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType !== 'PLAYER' && conn.sourceEntityId === anchorId) {
        out.push(conn);
      }
    }
    out.sort((a, b) => a.createdAt - b.createdAt);
    return out;
  }

  /** Legacy helper: returns first active player-held animal ID for local calls */
  public getLeashedAnimalId(playerId?: string): string | null {
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType === 'PLAYER' && (!playerId || conn.sourceEntityId === playerId)) {
        const a = this.wildlife.getAnimalById(conn.animalId);
        if (a && !a.isDead) return a.id;
      }
    }
    return null;
  }

  public getLeashedAnimal(playerId?: string): Animal | null {
    const id = this.getLeashedAnimalId(playerId);
    if (!id) return null;
    return this.wildlife.getAnimalById(id) ?? null;
  }

  private reassignPlayerHandSlots(playerId: string): void {
    const held = this.getPlayerHeldLeashes(playerId);
    for (let i = 0; i < held.length; i++) {
      // Alternate Right / Left hand naturally so 2+ held ropes visibly distribute across both hands
      held[i].handSide = i % 2 === 0 ? 'right' : 'left';
      held[i].handSlotIndex = Math.floor(i / 2);
    }
  }

  private refreshCaravanFlags(): void {
    const hasChild = new Set<string>();
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType === 'ANIMAL') {
        hasChild.add(conn.sourceEntityId);
      }
    }
    const allAnimals = this.wildlife.getAnimals();
    for (let i = 0; i < allAnimals.length; i++) {
      const a = allAnimals[i];
      const childFlag = hasChild.has(a.id);
      const conn = this.getLeashForAnimal(a.id);
      const leaderId = conn && conn.sourceType === 'ANIMAL' ? conn.sourceEntityId : null;
      if (a.hasCaravanFollowers !== childFlag || a.caravanLeaderAnimalId !== leaderId) {
        a.hasCaravanFollowers = childFlag;
        a.caravanLeaderAnimalId = leaderId;
        a.syncEquipmentToRig();
      }
      if (!childFlag && this.trailBuffers.has(a.id)) {
        this.trailBuffers.delete(a.id);
      }
    }
  }

  public getCaravanDirectFollowers(frontAnimalId: string): LeashConnection[] {
    const out: LeashConnection[] = [];
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType === 'ANIMAL' && conn.sourceEntityId === frontAnimalId) {
        out.push(conn);
      }
    }
    out.sort((a, b) => a.createdAt - b.createdAt);
    return out;
  }

  public getCaravanDirectFollower(frontAnimalId: string): LeashConnection | undefined {
    let best: LeashConnection | undefined;
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType === 'ANIMAL' && conn.sourceEntityId === frontAnimalId) {
        if (!best || conn.createdAt < best.createdAt) {
          best = conn;
        }
      }
    }
    return best;
  }

  public getCaravanRootId(animalId: string): string {
    let curr = animalId;
    const visited = new Set<string>();
    while (curr && !visited.has(curr)) {
      visited.add(curr);
      const conn = this.getLeashForAnimal(curr);
      if (conn && conn.sourceType === 'ANIMAL' && conn.sourceEntityId) {
        curr = conn.sourceEntityId;
      } else {
        break;
      }
    }
    return curr;
  }

  public getCaravanTailId(anyMemberId: string): string {
    let curr = anyMemberId;
    const visited = new Set<string>();
    while (curr && !visited.has(curr)) {
      visited.add(curr);
      const next = this.getCaravanDirectFollower(curr);
      if (!next) break;
      curr = next.animalId;
    }
    return curr;
  }

  public isCaravanMember(animalId: string): boolean {
    const conn = this.getLeashForAnimal(animalId);
    if (conn && conn.sourceType === 'ANIMAL') return true;
    return this.getCaravanDirectFollower(animalId) !== undefined;
  }

  public getCaravanChainIds(anyMemberId: string): string[] {
    const rootId = this.getCaravanRootId(anyMemberId);
    const out: string[] = [];
    const seen = new Set<string>();
    const queue: string[] = [rootId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      const followers = this.getCaravanDirectFollowers(id);
      for (let i = 0; i < followers.length; i++) {
        queue.push(followers[i].animalId);
      }
    }
    return out;
  }

  public getCaravanMembers(anyMemberId: string): CaravanMemberInfo[] {
    const ids = this.getCaravanChainIds(anyMemberId);
    if (ids.length <= 1) {
      const only = this.wildlife.getAnimalById(ids[0] ?? anyMemberId);
      if (!only || (!this.isCaravanMember(only.id) && !only.hasCaravanFollowers)) {
        return [];
      }
    }
    const out: CaravanMemberInfo[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const animal = this.wildlife.getAnimalById(id);
      if (!animal || animal.isDead) continue;
      const conn = this.getLeashForAnimal(id);
      const followerIds = this.getCaravanDirectFollowers(id).map((c) => c.animalId);
      const def = getAnimalDefinition(animal.species);
      out.push({
        animalId: animal.id,
        species: animal.species,
        customName: animal.customName,
        index: out.length,
        leaderAnimalId: conn && conn.sourceType === 'ANIMAL' ? conn.sourceEntityId : null,
        followerAnimalIds: followerIds,
        isLead: !(conn && conn.sourceType === 'ANIMAL'),
        isMounted: animal.getOccupiedSeatCount() > 0,
        rideable: Boolean(def.capabilities.rideable && animal.ageStage === 'adult'),
      });
    }
    return out;
  }

  private removeLeashRecord(leashId: string, resetAnimalState = true): Animal | null {
    const conn = this.activeLeashes.get(leashId);
    if (!conn) return null;

    this.activeLeashes.delete(leashId);
    if (this.animalToLeashId.get(conn.animalId) === leashId) {
      this.animalToLeashId.delete(conn.animalId);
    }
    this.activelyFollowingAnimals.delete(conn.animalId);
    this.followSteerStates.delete(conn.animalId);

    const a = this.wildlife.getAnimalById(conn.animalId) ?? null;
    if (resetAnimalState && a) {
      if (conn.sourceType === 'PLAYER' && a.leaderPlayerId === conn.sourceEntityId) {
        a.leaderPlayerId = null;
      }
      if (conn.sourceType === 'ANIMAL' && a.caravanLeaderAnimalId === conn.sourceEntityId) {
        a.caravanLeaderAnimalId = null;
      }
      if (a.tetherAnchorId === conn.sourceEntityId) {
        a.setWorldTether(null);
      }
      if (!a.isDead && a.behaviorState === 'led') {
        a.behaviorState = a.getOccupiedSeatCount() > 0 ? 'mounted' : 'idle';
      }
      a.velocity.multiplyScalar(0.25);
      a.turnRate = 0;
      a.syncEquipmentToRig();
    }

    if (conn.sourceType === 'PLAYER') {
      this.reassignPlayerHandSlots(conn.sourceEntityId);
    } else if (conn.sourceType === 'ANIMAL') {
      this.refreshCaravanFlags();
    }

    return a;
  }

  // ---- Primary Leash & Tether Mutations ----

  public attachLeash(
    animal: Animal,
    localPlayerId: string,
    explicitLeashId?: string,
  ): LeashActionResult {
    if (animal.isDead) return { ok: false, reason: 'dead' };
    if (!canAnimalBeLed(animal.species, animal.ageStage) && !animal.hasCapability('leashable')) {
      return { ok: false, reason: 'not_leashable' };
    }
    if (animal.getOccupiedSeatCount() > 0) return { ok: false, reason: 'mounted' };
    if (animal.cartId !== null) return { ok: false, reason: 'hitched' };

    const existing = this.getLeashForAnimal(animal.id);
    if (existing) {
      if (existing.sourceType === 'PLAYER' && existing.sourceEntityId === localPlayerId) {
        return { ok: true, leash: existing, alreadyAttached: true };
      }
      if (existing.sourceType === 'PLAYER' && existing.sourceEntityId !== localPlayerId) {
        return { ok: false, reason: 'locked_by_other' };
      }
    }
    if (animal.leaderPlayerId && animal.leaderPlayerId !== localPlayerId) {
      return { ok: false, reason: 'locked_by_other' };
    }

    const def = getAnimalDefinition(animal.species);
    if (!def.defaultDomestic && animal.ownershipState === 'wild') {
      return { ok: false, reason: 'not_tamed' };
    }

    // Enforce multi-leash player cap WITHOUT detaching previously attached animals!
    const currentHeld = this.getPlayerHeldLeashes(localPlayerId);
    if (currentHeld.length >= this.maxPlayerLeashes) {
      return { ok: false, reason: 'max_leashes_reached' };
    }

    // If animal was tied to a world anchor, cleanly untie that anchor first
    if (existing) {
      this.removeLeashRecord(existing.leashId, true);
    }

    if (animal.ownershipState === 'wild') {
      animal.ownershipState = 'tamed';
      animal.ownerPlayerId = localPlayerId;
    }
    animal.setWorldTether(null);
    animal.leaderPlayerId = localPlayerId;
    animal.hasHalter = true;
    animal.behaviorState = 'led';
    animal.blackboard.hasTarget = false;
    animal.syncEquipmentToRig();

    const maxLen = Math.max(4.8, def.maxLeashDistance);
    const leashId = explicitLeashId || `leash_${Date.now()}_${++this.leashSeq}`;
    const conn: LeashConnection = {
      leashId,
      animalId: animal.id,
      sourceType: 'PLAYER',
      sourceEntityId: localPlayerId,
      targetEntityId: animal.id,
      attachmentPoint: { x: 0, y: 0, z: 0 },
      ropeLength: maxLen,
      currentLength: 0,
      maximumLength: maxLen,
      tension: 0,
      state: 'slack',
      ownerPlayerId: localPlayerId,
      createdAt: Date.now(),
      anchorLabel: 'Player Hand',
      anchorLabelAr: 'يد اللاعب',
    };

    this.activeLeashes.set(leashId, conn);
    this.animalToLeashId.set(animal.id, leashId);
    this.reassignPlayerHandSlots(localPlayerId);
    return { ok: true, leash: conn };
  }

  public tieAnimalToAnchor(
    animal: Animal,
    anchor: TetherAnchorDescriptor,
    actorPlayerId: string,
    explicitLeashId?: string,
  ): LeashActionResult {
    if (animal.isDead) return { ok: false, reason: 'dead' };
    if (!canAnimalBeLed(animal.species, animal.ageStage) && !animal.hasCapability('leashable')) {
      return { ok: false, reason: 'not_leashable' };
    }
    if (animal.getOccupiedSeatCount() > 0) return { ok: false, reason: 'mounted' };
    if (animal.cartId !== null) return { ok: false, reason: 'hitched' };

    const existing = this.getLeashForAnimal(animal.id);
    if (
      existing &&
      existing.sourceType === 'PLAYER' &&
      existing.sourceEntityId !== actorPlayerId
    ) {
      return { ok: false, reason: 'locked_by_other' };
    }
    if (animal.leaderPlayerId && animal.leaderPlayerId !== actorPlayerId) {
      return { ok: false, reason: 'locked_by_other' };
    }

    const def = getAnimalDefinition(animal.species);
    if (!def.defaultDomestic && animal.ownershipState === 'wild') {
      return { ok: false, reason: 'not_tamed' };
    }

    if (anchor.sourceType === 'POST') {
      const post = this.posts.get(anchor.anchorId);
      if (!post) return { ok: false, reason: 'invalid_anchor' };
    }

    const existingOnAnchor = this.getLeashesForAnchor(anchor.anchorId);
    const alreadyOnThisAnchor =
      existing && existing.sourceType !== 'PLAYER' && existing.sourceEntityId === anchor.anchorId;
    if (!alreadyOnThisAnchor && existingOnAnchor.length >= Math.max(1, anchor.maxAnimals)) {
      return { ok: false, reason: 'anchor_full' };
    }

    if (existing) {
      this.removeLeashRecord(existing.leashId, true);
    }

    if (animal.ownershipState === 'wild') {
      animal.ownershipState = 'tamed';
      animal.ownerPlayerId = actorPlayerId;
    }

    // Compute natural outer bark / post-surface tie point rather than geometric object center
    const slotCount = existingOnAnchor.length;
    const dx = animal.position.x - anchor.x;
    const dz = animal.position.z - anchor.z;
    const horizLen = Math.hypot(dx, dz);
    const angleBase =
      horizLen > 0.05
        ? Math.atan2(dz, dx)
        : (slotCount * 2.094) % (Math.PI * 2);
    const angularSpread = slotCount > 0 ? ((slotCount % 2 === 0 ? 1 : -1) * Math.ceil(slotCount / 2) * 0.24) : 0;
    const attachAngle = angleBase + angularSpread;
    const nx = Math.cos(attachAngle);
    const nz = Math.sin(attachAngle);
    const surfRad = Math.max(0.1, anchor.radius * 0.96);
    const attachY = anchor.y + anchor.tieHeight + Math.min(0.24, slotCount * 0.045);

    const attachmentPoint: LeashAttachmentPoint = {
      x: anchor.x + nx * surfRad,
      y: attachY,
      z: anchor.z + nz * surfRad,
      normalX: nx,
      normalZ: nz,
    };

    const maxLen = Math.max(DEFAULT_WORLD_TETHER_RADIUS, def.maxLeashDistance + 0.6);

    animal.leaderPlayerId = null;
    animal.setWorldTether(
      anchor.anchorId,
      anchor.sourceType,
      anchor.x,
      attachY,
      anchor.z,
      anchor.radius,
      maxLen,
    );
    if (animal.behaviorState === 'led') {
      animal.behaviorState = 'idle';
    }
    animal.blackboard.hasTarget = false;

    const leashId = explicitLeashId || `tether_${Date.now()}_${++this.leashSeq}`;
    const conn: LeashConnection = {
      leashId,
      animalId: animal.id,
      sourceType: anchor.sourceType,
      sourceEntityId: anchor.anchorId,
      targetEntityId: animal.id,
      attachmentPoint,
      ropeLength: maxLen,
      currentLength: Math.hypot(animal.position.x - attachmentPoint.x, animal.position.z - attachmentPoint.z),
      maximumLength: maxLen,
      tension: 0,
      state: 'slack',
      ownerPlayerId: actorPlayerId,
      createdAt: Date.now(),
      anchorRadius: anchor.radius,
      anchorLabel: anchor.label,
      anchorLabelAr: anchor.labelAr,
    };

    this.activeLeashes.set(leashId, conn);
    this.animalToLeashId.set(animal.id, leashId);
    return { ok: true, leash: conn };
  }

  /**
   * Transfers ONE player-held animal to the given world anchor (leaving any other
   * player-held animals still in the player's hand so they can continue leading them
   * or tie them separately).
   */
  public tieOneHeldAnimalToAnchor(
    playerId: string,
    anchor: TetherAnchorDescriptor,
    preferredAnimalId?: string,
  ): LeashActionResult {
    const held = this.getPlayerHeldLeashes(playerId);
    if (held.length === 0) {
      return { ok: false, reason: 'no_held_leash' };
    }

    let chosenAnimal: Animal | null = null;
    if (preferredAnimalId) {
      const prefConn = held.find((c) => c.animalId === preferredAnimalId);
      if (prefConn) {
        const cand = this.wildlife.getAnimalById(prefConn.animalId);
        if (cand && !cand.isDead) chosenAnimal = cand;
      }
    }

    if (!chosenAnimal) {
      let bestDistSq = Infinity;
      for (const conn of held) {
        const cand = this.wildlife.getAnimalById(conn.animalId);
        if (!cand || cand.isDead) continue;
        const dx = cand.position.x - anchor.x;
        const dz = cand.position.z - anchor.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          chosenAnimal = cand;
        }
      }
    }

    if (!chosenAnimal) {
      return { ok: false, reason: 'not_found' };
    }

    return this.tieAnimalToAnchor(chosenAnimal, anchor, playerId);
  }

  public unleashAnimal(animalId: string, actorPlayerId?: string): {
    removed: boolean;
    animal: Animal | null;
    wasWorldTether: boolean;
  } {
    const conn = this.getLeashForAnimal(animalId);
    if (!conn) {
      // Fallback cleanup in case raw Animal fields were hydrated without connection record
      const raw = this.wildlife.getAnimalById(animalId) ?? null;
      if (raw && (raw.leaderPlayerId || raw.tetherAnchorId)) {
        if (!actorPlayerId || !raw.leaderPlayerId || raw.leaderPlayerId === actorPlayerId) {
          const wasWorld = raw.tetherAnchorId !== null;
          raw.leaderPlayerId = null;
          raw.setWorldTether(null);
          if (!raw.isDead && raw.behaviorState === 'led') raw.behaviorState = 'idle';
          raw.syncEquipmentToRig();
          return { removed: true, animal: raw, wasWorldTether: wasWorld };
        }
      }
      return { removed: false, animal: null, wasWorldTether: false };
    }

    if (
      actorPlayerId &&
      conn.sourceType === 'PLAYER' &&
      conn.sourceEntityId !== actorPlayerId
    ) {
      return { removed: false, animal: null, wasWorldTether: false };
    }

    const wasWorldTether = conn.sourceType !== 'PLAYER' && conn.sourceType !== 'ANIMAL';
    const animal = this.removeLeashRecord(conn.leashId, true);
    return { removed: true, animal, wasWorldTether };
  }

  public attachAnimalToAnimal(
    frontAnimal: Animal,
    followerAnimal: Animal,
    actorPlayerId: string,
    explicitLeashId?: string,
  ): LeashActionResult {
    if (frontAnimal.isDead || followerAnimal.isDead) {
      return { ok: false, reason: 'dead' };
    }
    if (frontAnimal.id === followerAnimal.id) {
      return { ok: false, reason: 'same_animal' };
    }
    if (!canAnimalJoinCaravan(followerAnimal.species, followerAnimal.ageStage) && !followerAnimal.hasCapability('leashable')) {
      return { ok: false, reason: 'not_leashable' };
    }
    if (followerAnimal.cartId !== null) {
      return { ok: false, reason: 'hitched' };
    }
    if (followerAnimal.getOccupiedSeatCount() > 0 && followerAnimal.riderPlayerId !== actorPlayerId) {
      return { ok: false, reason: 'mounted' };
    }

    const existing = this.getLeashForAnimal(followerAnimal.id);
    if (existing) {
      if (existing.sourceType === 'ANIMAL' && existing.sourceEntityId === frontAnimal.id) {
        return { ok: true, leash: existing, alreadyAttached: true };
      }
      if (existing.sourceType === 'PLAYER' && existing.sourceEntityId !== actorPlayerId) {
        return { ok: false, reason: 'locked_by_other' };
      }
    }
    if (followerAnimal.leaderPlayerId && followerAnimal.leaderPlayerId !== actorPlayerId) {
      return { ok: false, reason: 'locked_by_other' };
    }

    const def = getAnimalDefinition(followerAnimal.species);
    if (!def.defaultDomestic && followerAnimal.ownershipState === 'wild') {
      return { ok: false, reason: 'not_tamed' };
    }

    // Cycle check: ensure followerAnimal is NOT an ancestor of frontAnimal
    let ancestorCursor: string | null = frontAnimal.id;
    const cycleGuard = new Set<string>();
    while (ancestorCursor && !cycleGuard.has(ancestorCursor)) {
      if (ancestorCursor === followerAnimal.id) {
        return { ok: false, reason: 'cycle_detected' };
      }
      cycleGuard.add(ancestorCursor);
      const parentConn = this.getLeashForAnimal(ancestorCursor);
      ancestorCursor =
        parentConn && parentConn.sourceType === 'ANIMAL' ? parentConn.sourceEntityId : null;
    }

    // Enforce combined chain length limit when attaching sub-chains
    const frontChain = this.getCaravanChainIds(frontAnimal.id);
    const followerSubtreeCount = (() => {
      const seen = new Set<string>([followerAnimal.id]);
      const q = [followerAnimal.id];
      while (q.length > 0) {
        const cur = q.shift()!;
        const kids = this.getCaravanDirectFollowers(cur);
        for (let i = 0; i < kids.length; i++) {
          if (!seen.has(kids[i].animalId)) {
            seen.add(kids[i].animalId);
            q.push(kids[i].animalId);
          }
        }
      }
      return seen.size;
    })();
    const combinedIds = new Set(frontChain);
    if (!combinedIds.has(followerAnimal.id) && combinedIds.size + followerSubtreeCount > this.maxCaravanLength) {
      return { ok: false, reason: 'caravan_full' };
    }

    // Detach only followerAnimal's previous incoming link (keep anything trailing behind follower intact)
    if (existing) {
      this.removeLeashRecord(existing.leashId, true);
    }

    if (followerAnimal.ownershipState === 'wild') {
      followerAnimal.ownershipState = 'tamed';
      followerAnimal.ownerPlayerId = actorPlayerId;
    }
    followerAnimal.setWorldTether(null);
    followerAnimal.leaderPlayerId = null;
    followerAnimal.caravanLeaderAnimalId = frontAnimal.id;
    followerAnimal.hasHalter = true;
    followerAnimal.blackboard.hasTarget = false;
    if (followerAnimal.getOccupiedSeatCount() > 0) {
      followerAnimal.behaviorState = 'mounted';
    } else {
      followerAnimal.behaviorState = 'led';
    }
    frontAnimal.hasCaravanFollowers = true;

    const frontProf = getAnimalCollisionProfile(frontAnimal.species, frontAnimal.scale, _frontColProfile);
    const folProf = getAnimalCollisionProfile(followerAnimal.species, followerAnimal.scale, _followerColProfile);
    const desiredGap = this.computeCaravanGap(frontProf, folProf, frontAnimal.scale, followerAnimal.scale);
    const maxLen = Math.max(4.8, desiredGap * 2.25, def.maxLeashDistance);

    frontAnimal.getWorldRearRopeAttachPoint(_srcPos);
    const leashId = explicitLeashId || `caravan_${Date.now()}_${++this.leashSeq}`;
    const conn: LeashConnection = {
      leashId,
      animalId: followerAnimal.id,
      sourceType: 'ANIMAL',
      sourceEntityId: frontAnimal.id,
      targetEntityId: followerAnimal.id,
      attachmentPoint: {
        x: _srcPos.x,
        y: _srcPos.y,
        z: _srcPos.z,
      },
      ropeLength: maxLen,
      currentLength: frontAnimal.position.distanceTo(followerAnimal.position),
      maximumLength: maxLen,
      tension: 0,
      state: 'slack',
      ownerPlayerId: actorPlayerId,
      createdAt: Date.now(),
      anchorLabel: 'Caravan Lead',
      anchorLabelAr: 'قائد القافلة',
    };

    this.activeLeashes.set(leashId, conn);
    this.animalToLeashId.set(followerAnimal.id, leashId);
    this.seedTrailBehindFront(frontAnimal);
    this.refreshCaravanFlags();
    followerAnimal.syncEquipmentToRig();
    frontAnimal.syncEquipmentToRig();
    return { ok: true, leash: conn };
  }

  public attachAnimalToCaravanTail(
    anchorAnimal: Animal,
    followerAnimal: Animal,
    actorPlayerId: string,
    explicitLeashId?: string,
  ): LeashActionResult {
    if (anchorAnimal.id === followerAnimal.id) {
      return { ok: false, reason: 'same_animal' };
    }
    const anchorRoot = this.getCaravanRootId(anchorAnimal.id);
    const followerRoot = this.getCaravanRootId(followerAnimal.id);
    if (anchorRoot === followerRoot) {
      const existing = this.getLeashForAnimal(followerAnimal.id);
      if (existing && existing.sourceType === 'ANIMAL') {
        return { ok: true, leash: existing, alreadyAttached: true };
      }
      return { ok: false, reason: 'cycle_detected' };
    }
    const tailId = this.getCaravanTailId(anchorAnimal.id);
    const tail = this.wildlife.getAnimalById(tailId) ?? anchorAnimal;
    return this.attachAnimalToAnimal(tail, followerAnimal, actorPlayerId, explicitLeashId);
  }

  public detachFromCaravan(
    animalId: string,
    actorPlayerId?: string,
    spliceRemaining = true,
  ): { removed: boolean; relinkedFollowerId: string | null } {
    const incoming = this.getLeashForAnimal(animalId);
    const outgoing = this.getCaravanDirectFollower(animalId);

    if (!incoming && !outgoing) {
      return { removed: false, relinkedFollowerId: null };
    }

    if (incoming && incoming.sourceType === 'ANIMAL') {
      const parentId = incoming.sourceEntityId;
      const parent = this.wildlife.getAnimalById(parentId);
      const child = outgoing ? this.wildlife.getAnimalById(outgoing.animalId) : undefined;
      const childOwner = outgoing?.ownerPlayerId ?? actorPlayerId ?? incoming.ownerPlayerId;

      this.removeLeashRecord(incoming.leashId, true);

      let relinkedFollowerId: string | null = null;
      if (spliceRemaining && outgoing && parent && !parent.isDead && child && !child.isDead) {
        const spliceDist = parent.position.distanceTo(child.position);
        if (spliceDist <= 22.0) {
          this.removeLeashRecord(outgoing.leashId, true);
          const res = this.attachAnimalToAnimal(parent, child, childOwner, outgoing.leashId);
          if (res.ok) {
            relinkedFollowerId = child.id;
          }
        }
      }
      this.refreshCaravanFlags();
      return { removed: true, relinkedFollowerId };
    }

    // Animal is head/root of chain and has outgoing follower(s): detach direct follower(s)
    if (outgoing) {
      const directList = this.getCaravanDirectFollowers(animalId);
      for (let i = 0; i < directList.length; i++) {
        this.removeLeashRecord(directList[i].leashId, true);
      }
      this.refreshCaravanFlags();
      return { removed: true, relinkedFollowerId: null };
    }

    return { removed: false, relinkedFollowerId: null };
  }

  public disbandCaravan(anyMemberId: string): Animal[] {
    const chainIds = this.getCaravanChainIds(anyMemberId);
    const released: Animal[] = [];
    for (let i = chainIds.length - 1; i >= 0; i--) {
      const id = chainIds[i];
      const conn = this.getLeashForAnimal(id);
      if (conn && conn.sourceType === 'ANIMAL') {
        const a = this.removeLeashRecord(conn.leashId, true);
        if (a) released.push(a);
      }
    }
    this.refreshCaravanFlags();
    return released;
  }

  public releaseAllForPlayer(playerId: string): Animal[] {
    const held = this.getPlayerHeldLeashes(playerId);
    const released: Animal[] = [];
    for (const conn of held) {
      const a = this.removeLeashRecord(conn.leashId, true);
      if (a) released.push(a);
    }
    return released;
  }

  /** Backward-compatible release hook: detaches all player-held leashes for playerId */
  public releaseLeash(localPlayerId: string): Animal | null {
    const list = this.releaseAllForPlayer(localPlayerId);
    return list[0] ?? null;
  }

  public unleashAllFromAnchor(anchorId: string): Animal[] {
    const list = this.getLeashesForAnchor(anchorId);
    const released: Animal[] = [];
    for (const conn of list) {
      const a = this.removeLeashRecord(conn.leashId, true);
      if (a) released.push(a);
    }
    return released;
  }

  public onAnimalRemovedOrDied(animalId: string): void {
    this.trailBuffers.delete(animalId);
    // Cleanly splice or detach any followers attached behind the removed/dead animal
    const followers = this.getCaravanDirectFollowers(animalId);
    const incoming = this.getLeashForAnimal(animalId);
    const parent =
      incoming && incoming.sourceType === 'ANIMAL'
        ? this.wildlife.getAnimalById(incoming.sourceEntityId)
        : undefined;

    if (incoming) {
      this.removeLeashRecord(incoming.leashId, true);
    }
    for (let i = 0; i < followers.length; i++) {
      const fConn = followers[i];
      const follower = this.wildlife.getAnimalById(fConn.animalId);
      this.removeLeashRecord(fConn.leashId, true);
      if (i === 0 && parent && !parent.isDead && follower && !follower.isDead) {
        if (parent.position.distanceTo(follower.position) <= 22) {
          this.attachAnimalToAnimal(parent, follower, fConn.ownerPlayerId);
        }
      }
    }
    this.refreshCaravanFlags();
  }

  public onWorldAnchorDestroyed(anchorId: string): Animal[] {
    const released = this.unleashAllFromAnchor(anchorId);
    if (this.posts.has(anchorId)) {
      this.removeTetherPost(anchorId);
    }
    return released;
  }

  public clearAll(): void {
    for (const lid of Array.from(this.activeLeashes.keys())) {
      this.removeLeashRecord(lid, true);
    }
    for (const postId of Array.from(this.posts.keys())) {
      this.removeTetherPost(postId);
    }
    this.trailBuffers.clear();
    this.playerTrails.clear();
    this.followSteerStates.clear();
    for (const slot of this.ropePool) {
      slot.assignedLeashId = null;
      slot.mesh.visible = false;
    }
  }

  // ---- Save / Load / Authoritative Sync Restore Helpers ----

  public exportWorldLeashes(): Array<{
    leashId: string;
    animalId: string;
    sourceType: LeashSourceType;
    sourceEntityId: string;
    attachmentPoint: LeashAttachmentPoint;
    ropeLength: number;
    ownerPlayerId: string;
    createdAt: number;
    anchorRadius?: number;
    anchorLabel?: string;
    anchorLabelAr?: string;
  }> {
    const out: Array<{
      leashId: string;
      animalId: string;
      sourceType: LeashSourceType;
      sourceEntityId: string;
      attachmentPoint: LeashAttachmentPoint;
      ropeLength: number;
      ownerPlayerId: string;
      createdAt: number;
      anchorRadius?: number;
      anchorLabel?: string;
      anchorLabelAr?: string;
    }> = [];
    for (const conn of this.activeLeashes.values()) {
      // Save world-anchored tethers (and optionally player leashes are handled explicitly if wanted, but world tethers persist across sessions/restarts!)
      if (conn.sourceType === 'PLAYER') continue;
      const a = this.wildlife.getAnimalById(conn.animalId);
      if (!a || a.isDead) continue;
      out.push({
        leashId: conn.leashId,
        animalId: conn.animalId,
        sourceType: conn.sourceType,
        sourceEntityId: conn.sourceEntityId,
        attachmentPoint: { ...conn.attachmentPoint },
        ropeLength: conn.ropeLength,
        ownerPlayerId: conn.ownerPlayerId,
        createdAt: conn.createdAt,
        anchorRadius: conn.anchorRadius,
        anchorLabel: conn.anchorLabel,
        anchorLabelAr: conn.anchorLabelAr,
      });
    }
    // Sort so ANIMAL caravan parent links always precede their followers cleanly
    out.sort((a, b) => {
      const aCaravan = a.sourceType === 'ANIMAL' ? 1 : 0;
      const bCaravan = b.sourceType === 'ANIMAL' ? 1 : 0;
      if (aCaravan !== bCaravan) return aCaravan - bCaravan;
      return a.createdAt - b.createdAt;
    });
    return out;
  }

  public restoreSavedWorldLeashes(
    saved: ReadonlyArray<{
      leashId: string;
      animalId: string;
      sourceType: LeashSourceType;
      sourceEntityId: string;
      attachmentPoint: LeashAttachmentPoint;
      ropeLength: number;
      ownerPlayerId: string;
      createdAt?: number;
      anchorRadius?: number;
      anchorLabel?: string;
      anchorLabelAr?: string;
    }>,
    isAnchorValid?: LeashAnchorValidator,
  ): void {
    const pendingCaravan: typeof saved[number][] = [];

    for (const rec of saved) {
      if (!rec || !rec.animalId || !rec.sourceEntityId || rec.sourceType === 'PLAYER') continue;
      if (rec.sourceType === 'ANIMAL') {
        pendingCaravan.push(rec);
        continue;
      }
      const animal = this.wildlife.getAnimalById(rec.animalId);
      if (!animal || animal.isDead) continue;
      if (rec.sourceType === 'POST' && !this.posts.has(rec.sourceEntityId)) continue;
      if (isAnchorValid && !isAnchorValid(rec.sourceEntityId, rec.sourceType)) continue;

      const anchorRadius = rec.anchorRadius ?? 0.25;
      const nx = rec.attachmentPoint.normalX ?? 0;
      const nz = rec.attachmentPoint.normalZ ?? 0;
      const centerX = rec.attachmentPoint.x - nx * anchorRadius * 0.96;
      const centerZ = rec.attachmentPoint.z - nz * anchorRadius * 0.96;
      const post = rec.sourceType === 'POST' ? this.posts.get(rec.sourceEntityId) : undefined;

      const ax = post ? post.x : centerX;
      const ay = post ? post.y : rec.attachmentPoint.y - 0.95;
      const az = post ? post.z : centerZ;

      this.tieAnimalToAnchor(
        animal,
        {
          anchorId: rec.sourceEntityId,
          sourceType: rec.sourceType as Exclude<LeashSourceType, 'PLAYER' | 'ANIMAL'>,
          x: ax,
          y: ay,
          z: az,
          radius: post ? post.collider.radius : anchorRadius,
          tieHeight: post ? 0.96 : 0.95,
          maxAnimals: post ? post.maxAnimals : 6,
          label: rec.anchorLabel ?? (rec.sourceType === 'TREE' ? 'Tree' : 'Anchor'),
          labelAr: rec.anchorLabelAr ?? (rec.sourceType === 'TREE' ? 'شجرة' : 'عمود'),
        },
        rec.ownerPlayerId,
        rec.leashId,
      );
    }

    // Topological pass for caravan ANIMAL -> ANIMAL links
    if (pendingCaravan.length > 0) {
      for (let pass = 0; pass < pendingCaravan.length; pass++) {
        let attachedInPass = 0;
        for (const rec of pendingCaravan) {
          if (this.activeLeashes.has(rec.leashId)) continue;
          const front = this.wildlife.getAnimalById(rec.sourceEntityId);
          const follower = this.wildlife.getAnimalById(rec.animalId);
          if (!front || front.isDead || !follower || follower.isDead) continue;
          const res = this.attachAnimalToAnimal(front, follower, rec.ownerPlayerId, rec.leashId);
          if (res.ok) attachedInPass++;
        }
        if (attachedInPass === 0) break;
      }
      this.refreshCaravanFlags();
    }
  }

  public syncAuthoritativeConnections(
    remoteLeashes: ReadonlyArray<{
      leashId: string;
      animalId: string;
      sourceType: LeashSourceType;
      sourceEntityId: string;
      attachmentPoint: LeashAttachmentPoint;
      ropeLength: number;
      ownerPlayerId: string;
      createdAt: number;
      anchorRadius?: number;
      anchorLabel?: string;
      anchorLabelAr?: string;
    }>,
    localPlayerId: string,
  ): void {
    const incomingIds = new Set<string>();
    for (const r of remoteLeashes) {
      incomingIds.add(r.leashId);
    }

    // Remove leashes no longer present authoritatively
    for (const [lid, conn] of Array.from(this.activeLeashes.entries())) {
      if (!incomingIds.has(lid)) {
        this.removeLeashRecord(lid, true);
      } else {
        const match = remoteLeashes.find((x) => x.leashId === lid);
        if (match && (match.sourceEntityId !== conn.sourceEntityId || match.sourceType !== conn.sourceType)) {
          this.removeLeashRecord(lid, true);
        }
      }
    }

    const caravanQueue: typeof remoteLeashes[number][] = [];

    // Add or update non-caravan connections first
    for (const r of remoteLeashes) {
      if (r.sourceType === 'ANIMAL') {
        caravanQueue.push(r);
        continue;
      }
      const animal = this.wildlife.getAnimalById(r.animalId);
      if (!animal || animal.isDead) continue;

      const existing = this.activeLeashes.get(r.leashId);
      if (existing && existing.animalId === r.animalId && existing.sourceEntityId === r.sourceEntityId) {
        continue;
      }

      if (r.sourceType === 'PLAYER') {
        const prevForAnimal = this.getLeashForAnimal(r.animalId);
        if (prevForAnimal) this.removeLeashRecord(prevForAnimal.leashId, true);

        const def = getAnimalDefinition(animal.species);
        const maxLen = Math.max(4.8, r.ropeLength || def.maxLeashDistance);
        animal.setWorldTether(null);
        animal.leaderPlayerId = r.sourceEntityId;
        animal.caravanLeaderAnimalId = null;
        animal.hasHalter = true;
        if (r.sourceEntityId === localPlayerId && animal.getOccupiedSeatCount() === 0) {
          animal.behaviorState = 'led';
        }
        animal.syncEquipmentToRig();

        const conn: LeashConnection = {
          leashId: r.leashId,
          animalId: r.animalId,
          sourceType: 'PLAYER',
          sourceEntityId: r.sourceEntityId,
          targetEntityId: r.animalId,
          attachmentPoint: { x: 0, y: 0, z: 0 },
          ropeLength: maxLen,
          currentLength: 0,
          maximumLength: maxLen,
          tension: 0,
          state: 'slack',
          ownerPlayerId: r.ownerPlayerId,
          createdAt: r.createdAt,
          anchorLabel: 'Player Hand',
          anchorLabelAr: 'يد اللاعب',
        };
        this.activeLeashes.set(r.leashId, conn);
        this.animalToLeashId.set(r.animalId, r.leashId);
        this.reassignPlayerHandSlots(r.sourceEntityId);
      } else {
        const post = r.sourceType === 'POST' ? this.posts.get(r.sourceEntityId) : undefined;
        const rad = post ? post.collider.radius : (r.anchorRadius ?? 0.25);
        const nx = r.attachmentPoint.normalX ?? 0;
        const nz = r.attachmentPoint.normalZ ?? 0;
        const centerX = post ? post.x : r.attachmentPoint.x - nx * rad * 0.96;
        const centerZ = post ? post.z : r.attachmentPoint.z - nz * rad * 0.96;
        const ay = post ? post.y : r.attachmentPoint.y - 0.95;

        this.tieAnimalToAnchor(
          animal,
          {
            anchorId: r.sourceEntityId,
            sourceType: r.sourceType as Exclude<LeashSourceType, 'PLAYER' | 'ANIMAL'>,
            x: centerX,
            y: ay,
            z: centerZ,
            radius: rad,
            tieHeight: post ? 0.96 : 0.95,
            maxAnimals: post ? post.maxAnimals : 6,
            label: r.anchorLabel ?? 'Anchor',
            labelAr: r.anchorLabelAr ?? 'مرساة',
          },
          r.ownerPlayerId,
          r.leashId,
        );
      }
    }

    // Apply incoming caravan ANIMAL -> ANIMAL connections
    for (let pass = 0; pass < caravanQueue.length; pass++) {
      let applied = 0;
      for (const r of caravanQueue) {
        const existing = this.activeLeashes.get(r.leashId);
        if (existing && existing.animalId === r.animalId && existing.sourceEntityId === r.sourceEntityId) {
          continue;
        }
        const front = this.wildlife.getAnimalById(r.sourceEntityId);
        const follower = this.wildlife.getAnimalById(r.animalId);
        if (!front || front.isDead || !follower || follower.isDead) continue;
        const res = this.attachAnimalToAnimal(front, follower, r.ownerPlayerId, r.leashId);
        if (res.ok) applied++;
      }
      if (applied === 0) break;
    }
    this.refreshCaravanFlags();
  }

  public restoreLeashedAnimalId(animalId: string | null, localPlayerId: string): void {
    this.releaseAllForPlayer(localPlayerId);
    if (!animalId) return;
    const a = this.wildlife.getAnimalById(animalId);
    if (a && !a.isDead) {
      this.attachLeash(a, localPlayerId);
    }
  }

  // ---- Per-Frame Update: Player Follow Physics + Multi-Rope & Tether Visuals ----

  public update(
    dt: number,
    localPlayerId: string,
    localHandResolver: LeashHandResolver,
    localPlayerGroundPos: THREE.Vector3,
    localPlayerYaw: number,
    localPlayerSpeed: number,
    elapsedTime?: number,
    remoteHandResolver?: LeashHandResolver,
  ): void {
    const clampedDt = Math.min(0.08, Math.max(0.001, dt));
    this.frameCounter++;
    this.elapsedAccum =
      elapsedTime !== undefined && Number.isFinite(elapsedTime)
        ? elapsedTime
        : this.elapsedAccum + clampedDt;

    // 1. Validate live references & clean up dead / removed / conflicting animals
    for (const [leashId, conn] of Array.from(this.activeLeashes.entries())) {
      const animal = this.wildlife.getAnimalById(conn.animalId);
      if (!animal || animal.isDead) {
        if (conn.sourceType === 'ANIMAL') {
          this.onAnimalRemovedOrDied(conn.animalId);
        } else {
          this.removeLeashRecord(leashId, true);
        }
        continue;
      }
      if (animal.cartId !== null) {
        this.removeLeashRecord(leashId, true);
        continue;
      }
      // Player hand / world anchor leashes detach on mount; ANIMAL caravan links persist while mounted!
      if (conn.sourceType !== 'ANIMAL' && animal.getOccupiedSeatCount() > 0) {
        this.removeLeashRecord(leashId, true);
        continue;
      }
      if (conn.sourceType === 'POST' && !this.posts.has(conn.sourceEntityId)) {
        this.removeLeashRecord(leashId, true);
        continue;
      }
      if (conn.sourceType === 'ANIMAL') {
        const front = this.wildlife.getAnimalById(conn.sourceEntityId);
        if (!front || front.isDead) {
          this.removeLeashRecord(leashId, true);
          continue;
        }
      }
    }

    // 2. Step physics for locally held player leashes (distributed fan formation + breadcrumb trail)
    const localHeld = this.getPlayerHeldLeashes(localPlayerId);
    const totalLocalHeld = localHeld.length;
    if (totalLocalHeld > 0) {
      let pTrail = this.playerTrails.get(localPlayerId);
      if (!pTrail) {
        pTrail = new BreadcrumbTrail(48, 0.85);
        this.playerTrails.set(localPlayerId, pTrail);
      }
      pTrail.record(localPlayerGroundPos.x, localPlayerGroundPos.z);
    } else {
      this.playerTrails.get(localPlayerId)?.clear();
    }
    for (let idx = 0; idx < totalLocalHeld; idx++) {
      const conn = localHeld[idx];
      const animal = this.wildlife.getAnimalById(conn.animalId);
      if (!animal) continue;
      this.stepFollowedPlayerAnimal(
        animal,
        conn,
        idx,
        totalLocalHeld,
        localPlayerGroundPos,
        localPlayerYaw,
        localPlayerSpeed,
        clampedDt,
      );
    }

    // 2b. Step caravan chains in topological root-to-tail order using breadcrumb trails
    const caravanQueue: LeashConnection[] = [];
    const seenCaravanLinks = new Set<string>();
    for (const conn of this.activeLeashes.values()) {
      if (conn.sourceType !== 'ANIMAL') continue;
      const rootId = this.getCaravanRootId(conn.animalId);
      const q = [rootId];
      const visitedNodes = new Set<string>();
      while (q.length > 0) {
        const frontId = q.shift()!;
        if (visitedNodes.has(frontId)) continue;
        visitedNodes.add(frontId);
        const front = this.wildlife.getAnimalById(frontId);
        if (front && !front.isDead) {
          this.recordTrailSample(front);
        }
        for (const c of this.activeLeashes.values()) {
          if (c.sourceType === 'ANIMAL' && c.sourceEntityId === frontId && !seenCaravanLinks.has(c.leashId)) {
            seenCaravanLinks.add(c.leashId);
            caravanQueue.push(c);
            q.push(c.animalId);
          }
        }
      }
    }

    for (let i = 0; i < caravanQueue.length; i++) {
      const conn = caravanQueue[i];
      const front = this.wildlife.getAnimalById(conn.sourceEntityId);
      const follower = this.wildlife.getAnimalById(conn.animalId);
      if (!front || front.isDead || !follower || follower.isDead) continue;
      this.recordTrailSample(front);
      if (!follower.networkRemoteControlled) {
        this.stepCaravanFollowerAnimal(front, follower, conn, clampedDt);
      }
    }

    // 2c. Soft separation pass so led & caravan animals do not merge/overlap on tight turns or stops
    if (totalLocalHeld > 1) {
      for (let i = 0; i < totalLocalHeld; i++) {
        const a = this.wildlife.getAnimalById(localHeld[i].animalId);
        if (!a || a.isDead) continue;
        for (let j = i + 1; j < totalLocalHeld; j++) {
          const b = this.wildlife.getAnimalById(localHeld[j].animalId);
          if (!b || b.isDead) continue;
          this.resolveSoftPairSeparation(a, b, localPlayerYaw);
        }
      }
    }

    if (caravanQueue.length > 0) {
      for (let i = 0; i < caravanQueue.length; i++) {
        const front = this.wildlife.getAnimalById(caravanQueue[i].sourceEntityId);
        const follower = this.wildlife.getAnimalById(caravanQueue[i].animalId);
        if (!front || !follower || follower.networkRemoteControlled) continue;
        const fProf = getAnimalCollisionProfile(front.species, front.scale, _frontColProfile);
        const bProf = getAnimalCollisionProfile(follower.species, follower.scale, _followerColProfile);
        const minTouchSep = Math.max(0.65, Math.abs(fProf.rearOffset) + Math.abs(bProf.frontOffset) + 0.25);
        const dx = follower.position.x - front.position.x;
        const dz = follower.position.z - front.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minTouchSep * minTouchSep) {
          const d = Math.sqrt(Math.max(1e-5, dSq));
          const nx = dSq > 1e-5 ? dx / d : -Math.sin(front.yaw);
          const nz = dSq > 1e-5 ? dz / d : -Math.cos(front.yaw);
          const push = Math.min(0.28, (minTouchSep - d) * 0.65);
          follower.position.x += nx * push;
          follower.position.z += nz * push;
          const postSepCols = this.queryCollidersNear(follower.position.x, follower.position.z);
          resolveOrientedBodyColliders(
            follower.position,
            follower.yaw,
            null,
            bProf,
            postSepCols,
            {
              layer: CollisionLayer.ANIMAL,
              selfId: follower.id,
              iterations: 1,
            },
          );
          follower.syncTransportVisuals(
            0.001,
            this.elapsedAccum,
            postSepCols,
            0,
            'near',
          );
        }
      }
    }

    // 3. Render ALL active ropes (player hands, world-anchor tethers, and caravan animal-to-animal ropes)
    const activeList = Array.from(this.activeLeashes.values());
    this.ensureRopePoolSize(activeList.length);

    let slotIdx = 0;
    for (let i = 0; i < activeList.length; i++) {
      const conn = activeList[i];
      const animal = this.wildlife.getAnimalById(conn.animalId);
      if (!animal || animal.isDead) continue;

      let hasSource = false;
      if (conn.sourceType === 'PLAYER') {
        const handSide = conn.handSide ?? 'right';
        const handSlot = conn.handSlotIndex ?? 0;
        if (conn.sourceEntityId === localPlayerId) {
          hasSource = localHandResolver(conn.sourceEntityId, handSide, handSlot, _srcPos);
        } else if (remoteHandResolver) {
          hasSource = remoteHandResolver(conn.sourceEntityId, handSide, handSlot, _srcPos);
        }
      } else if (conn.sourceType === 'ANIMAL') {
        const front = this.wildlife.getAnimalById(conn.sourceEntityId);
        if (front && !front.isDead) {
          front.getWorldRearRopeAttachPoint(_srcPos);
          conn.attachmentPoint.x = _srcPos.x;
          conn.attachmentPoint.y = _srcPos.y;
          conn.attachmentPoint.z = _srcPos.z;
          hasSource = true;
        }
      } else {
        _srcPos.set(
          conn.attachmentPoint.x,
          conn.attachmentPoint.y,
          conn.attachmentPoint.z,
        );
        hasSource = true;
      }

      if (!hasSource) continue;

      // Compute world halter attach point on follower / tethered animal
      animal.getWorldRopeAttachPoint(_halterPos);

      const dist3d = _srcPos.distanceTo(_halterPos);
      conn.currentLength = dist3d;
      const ratio = dist3d / Math.max(0.5, conn.maximumLength);
      conn.tension = THREE.MathUtils.clamp((ratio - 0.62) / 0.38, 0, 1);
      const nextState: LeashPhysicsState =
        ratio >= 0.92 ? 'pulling' : ratio >= 0.7 ? 'taut' : 'slack';
      conn.state = nextState;

      // Distance-based LOD visibility & Android mesh rebuild throttling
      const pdx = _srcPos.x - localPlayerGroundPos.x;
      const pdz = _srcPos.z - localPlayerGroundPos.z;
      const distToCamSq = pdx * pdx + pdz * pdz;

      const slot = this.ropePool[slotIdx++];
      slot.assignedLeashId = conn.leashId;

      if (distToCamSq > MAX_VISIBLE_ROPE_DIST_SQ) {
        slot.mesh.visible = false;
        continue;
      }

      const stride = this.lowEndLodMode
        ? distToCamSq > FAR_LOD_ROPE_DIST_SQ
          ? 4
          : distToCamSq > MED_LOD_ROPE_DIST_SQ
            ? 2
            : 1
        : distToCamSq > FAR_LOD_ROPE_DIST_SQ
          ? 3
          : distToCamSq > MED_LOD_ROPE_DIST_SQ
            ? 2
            : 1;

      const shouldRebuild =
        slot.lastRebuildFrame < 0 ||
        stride <= 1 ||
        (this.frameCounter + slotIdx) % stride === 0;

      if (shouldRebuild) {
        this.updateRopeGeometry(slot, _srcPos, _halterPos, conn.maximumLength);
        slot.lastRebuildFrame = this.frameCounter;
      }
      slot.mesh.visible = true;
    }

    for (let j = slotIdx; j < this.ropePool.length; j++) {
      this.ropePool[j].mesh.visible = false;
      this.ropePool[j].assignedLeashId = null;
    }

    if (isDevRuntime() && this.frameCounter % 120 === 0) {
      const check = this.validateInvariants();
      if (!check.ok && typeof console !== 'undefined') {
        console.warn('[AnimalLeashSystem] Invariant violation:', check.violations);
      }
    }
  }

  private resolveSoftPairSeparation(a: Animal, b: Animal, fallbackYaw: number): void {
    const dx = b.position.x - a.position.x;
    const dz = b.position.z - a.position.z;
    const minSep =
      Math.max(0.55, a.traits.bodyRadius * a.scale) +
      Math.max(0.55, b.traits.bodyRadius * b.scale) +
      0.35;
    const dSq = dx * dx + dz * dz;
    if (dSq < minSep * minSep) {
      const d = Math.sqrt(Math.max(1e-5, dSq));
      const nx = dSq > 1e-5 ? dx / d : Math.cos(fallbackYaw);
      const nz = dSq > 1e-5 ? dz / d : -Math.sin(fallbackYaw);
      const push = Math.min(0.32, (minSep - d) * 0.5);
      a.position.x -= nx * push;
      a.position.z -= nz * push;
      b.position.x += nx * push;
      b.position.z += nz * push;
      const aProf = getAnimalCollisionProfile(a.species, a.scale, _frontColProfile);
      const aCols = this.queryCollidersNear(a.position.x, a.position.z);
      resolveOrientedBodyColliders(a.position, a.yaw, null, aProf, aCols, {
        layer: CollisionLayer.ANIMAL,
        selfId: a.id,
        iterations: 1,
      });
      a.syncTransportVisuals(0.001, this.elapsedAccum, aCols, 0, 'near');

      const bProf = getAnimalCollisionProfile(b.species, b.scale, _followerColProfile);
      const bCols = this.queryCollidersNear(b.position.x, b.position.z);
      resolveOrientedBodyColliders(b.position, b.yaw, null, bProf, bCols, {
        layer: CollisionLayer.ANIMAL,
        selfId: b.id,
        iterations: 1,
      });
      b.syncTransportVisuals(0.001, this.elapsedAccum, bCols, 0, 'near');
    }
  }

  private getOrCreateFollowSteerState(animal: Animal) {
    let st = this.followSteerStates.get(animal.id);
    if (!st) {
      st = {
        sidePref: 0,
        sideTimer: 0,
        stuckTimer: 0,
        anchorX: animal.position.x,
        anchorZ: animal.position.z,
        initialized: true,
      };
      this.followSteerStates.set(animal.id, st);
    }
    return st;
  }

  private findSafeFollowPosition(
    prefX: number,
    prefZ: number,
    refY: number,
    prof: AnimalCollisionProfile,
    swimmable: boolean,
    out: { x: number; y: number; z: number },
  ): boolean {
    const check = (tx: number, tz: number): number | null => {
      if (tx * tx + tz * tz > (PLAYABLE_RADIUS - 14) * (PLAYABLE_RADIUS - 14)) return null;
      const cols = this.queryCollidersNear(tx, tz);
      const gh = groundHeightAt(tx, tz);
      const bh = sampleWalkableBridgeHeight(tx, tz, refY, cols, 1.4);
      const sy = bh !== null ? Math.max(gh, bh) : gh;
      if (!swimmable && sy < WATER_LEVEL - 0.35) return null;
      if (
        isCapsuleBlocked(
          tx,
          sy,
          tz,
          prof.bodyRadius + 0.08,
          prof.bodyHeight,
          cols,
        )
      ) {
        return null;
      }
      return sy;
    };

    const directY = check(prefX, prefZ);
    if (directY !== null) {
      out.x = prefX;
      out.y = directY;
      out.z = prefZ;
      return true;
    }

    for (let rad = 1.0; rad <= 6.5; rad += 1.1) {
      for (let a = 0; a < 10; a++) {
        const ang = (a / 10) * Math.PI * 2;
        const tx = prefX + Math.sin(ang) * rad;
        const tz = prefZ + Math.cos(ang) * rad;
        const y = check(tx, tz);
        if (y !== null) {
          out.x = tx;
          out.y = y;
          out.z = tz;
          return true;
        }
      }
    }
    return false;
  }

  private computeCaravanGap(
    frontProf: AnimalCollisionProfile,
    followerProf: AnimalCollisionProfile,
    frontScale: number,
    followerScale: number,
  ): number {
    const minScale = Math.max(0.5, Math.min(frontScale, followerScale));
    const ropeClearance = 1.15 * minScale;
    return Math.abs(frontProf.rearOffset) + Math.abs(followerProf.frontOffset) + ropeClearance;
  }

  private seedTrailBehindFront(front: Animal): void {
    let buf = this.trailBuffers.get(front.id);
    if (!buf) {
      buf = {
        xs: new Float32Array(TRAIL_CAPACITY),
        zs: new Float32Array(TRAIL_CAPACITY),
        head: 0,
        count: 0,
        lastX: front.position.x,
        lastZ: front.position.z,
      };
      this.trailBuffers.set(front.id, buf);
    }
    const sinY = Math.sin(front.yaw);
    const cosY = Math.cos(front.yaw);
    buf.count = 0;
    buf.head = 0;
    // Seed 6 breadcrumb points trailing backward along front animal's facing direction
    for (let k = 5; k >= 0; k--) {
      const idx = buf.head;
      buf.xs[idx] = front.position.x - sinY * (k * TRAIL_SAMPLE_DIST);
      buf.zs[idx] = front.position.z - cosY * (k * TRAIL_SAMPLE_DIST);
      buf.head = (buf.head + 1) % TRAIL_CAPACITY;
      buf.count++;
    }
    buf.lastX = front.position.x;
    buf.lastZ = front.position.z;
  }

  private recordTrailSample(front: Animal): void {
    let buf = this.trailBuffers.get(front.id);
    if (!buf) {
      this.seedTrailBehindFront(front);
      return;
    }
    const dx = front.position.x - buf.lastX;
    const dz = front.position.z - buf.lastZ;
    if (dx * dx + dz * dz < TRAIL_SAMPLE_DIST * TRAIL_SAMPLE_DIST) {
      return;
    }
    buf.xs[buf.head] = front.position.x;
    buf.zs[buf.head] = front.position.z;
    buf.head = (buf.head + 1) % TRAIL_CAPACITY;
    if (buf.count < TRAIL_CAPACITY) buf.count++;
    buf.lastX = front.position.x;
    buf.lastZ = front.position.z;
  }

  private sampleTrailPointBehind(
    front: Animal,
    backDist: number,
    out: { x: number; z: number },
  ): void {
    const buf = this.trailBuffers.get(front.id);
    if (!buf || buf.count === 0) {
      out.x = front.position.x - Math.sin(front.yaw) * backDist;
      out.z = front.position.z - Math.cos(front.yaw) * backDist;
      return;
    }

    let prevX = front.position.x;
    let prevZ = front.position.z;
    let remaining = backDist;

    for (let i = 0; i < buf.count; i++) {
      const idx = (buf.head - 1 - i + TRAIL_CAPACITY * 2) % TRAIL_CAPACITY;
      const sx = buf.xs[idx];
      const sz = buf.zs[idx];
      const segLen = Math.hypot(prevX - sx, prevZ - sz);
      if (segLen >= remaining && segLen > 1e-4) {
        const t = remaining / segLen;
        out.x = prevX + (sx - prevX) * t;
        out.z = prevZ + (sz - prevZ) * t;
        return;
      }
      remaining -= segLen;
      prevX = sx;
      prevZ = sz;
    }

    // Fallback behind tail of buffer
    out.x = prevX - Math.sin(front.yaw) * Math.min(remaining, 1.5);
    out.z = prevZ - Math.cos(front.yaw) * Math.min(remaining, 1.5);
  }

  private stepCaravanFollowerAnimal(
    front: Animal,
    follower: Animal,
    conn: LeashConnection,
    clampedDt: number,
  ): void {
    const def = getAnimalDefinition(follower.species);
    const profile = getAnimalLocomotionProfile(follower.species);
    const frontProf = getAnimalCollisionProfile(front.species, front.scale, _frontColProfile);
    const followerProf = getAnimalCollisionProfile(follower.species, follower.scale, _followerColProfile);
    const desiredGap = this.computeCaravanGap(frontProf, followerProf, front.scale, follower.scale);
    const maxLen = Math.max(conn.maximumLength, desiredGap * 2.25);
    const swimmable = follower.hasCapability('swimmable');
    const effectiveMaxSlope = Math.max(def.maxSlope + 0.16, 0.54);
    const steerState = this.getOrCreateFollowSteerState(follower);
    if (steerState.sideTimer > 0) {
      steerState.sideTimer = Math.max(0, steerState.sideTimer - clampedDt);
      if (steerState.sideTimer <= 0) steerState.sidePref = 0;
    }

    const directDx = front.position.x - follower.position.x;
    const directDz = front.position.z - follower.position.z;
    const directDist = Math.hypot(directDx, directDz);
    const frontSpeed = Math.hypot(front.velocity.x, front.velocity.z);

    // Emergency recovery if separated by extreme terrain/chunk jump (> 3.8x rope length)
    if (directDist > Math.max(maxLen * 3.8, 20.0)) {
      const backX = front.position.x - Math.sin(front.yaw) * (desiredGap + 0.35);
      const backZ = front.position.z - Math.cos(front.yaw) * (desiredGap + 0.35);
      if (
        this.findSafeFollowPosition(
          backX,
          backZ,
          front.position.y,
          followerProf,
          swimmable,
          _safeFollowOut,
        )
      ) {
        follower.position.set(_safeFollowOut.x, _safeFollowOut.y, _safeFollowOut.z);
        follower.velocity.set(0, 0, 0);
        follower.yaw = front.yaw;
        steerState.stuckTimer = 0;
        steerState.anchorX = _safeFollowOut.x;
        steerState.anchorZ = _safeFollowOut.z;
        this.seedTrailBehindFront(front);
      }
    }

    this.sampleTrailPointBehind(front, desiredGap * 0.9, _trailSampleOut);
    // Only shortcut off the front animal's safe breadcrumb trail when direct line of travel is unobstructed
    const directClear =
      directDist <= 22 &&
      hasClearPathForAnimal(
        follower.position.x,
        follower.position.z,
        follower.position.y,
        front.position.x,
        front.position.z,
        followerProf.bodyRadius,
        followerProf.bodyHeight,
        swimmable,
        effectiveMaxSlope,
        this.queryCollidersNear,
        undefined,
        follower.traits.habitat === 'amphibious',
      );
    const directBlend = directClear
      ? THREE.MathUtils.clamp((directDist - desiredGap * 1.45) / 4.5, 0, 0.55)
      : 0;
    const idealX = THREE.MathUtils.lerp(
      _trailSampleOut.x,
      front.position.x - Math.sin(front.yaw) * (desiredGap * 0.7),
      directBlend,
    );
    const idealZ = THREE.MathUtils.lerp(
      _trailSampleOut.z,
      front.position.z - Math.cos(front.yaw) * (desiredGap * 0.7),
      directBlend,
    );

    const dx = idealX - follower.position.x;
    const dz = idealZ - follower.position.z;
    const distToTrailSlot = Math.hypot(dx, dz);

    // Hysteresis start/stop so followers don't oscillate nervously at rest
    const wasFollowing = this.activelyFollowingAnimals.has(follower.id);
    if (directDist > desiredGap + 0.42 || (frontSpeed > 0.35 && directDist > desiredGap * 0.86)) {
      this.activelyFollowingAnimals.add(follower.id);
    } else if (directDist <= desiredGap + 0.08 && frontSpeed < 0.2 && distToTrailSlot < 0.52) {
      this.activelyFollowingAnimals.delete(follower.id);
    }

    const tooClose = directDist < desiredGap * 0.76;
    const wantsMove =
      !tooClose &&
      (this.activelyFollowingAnimals.has(follower.id) || wasFollowing) &&
      (distToTrailSlot > 0.28 || directDist > desiredGap + 0.35);

    const needsSprint =
      directDist > maxLen * 0.88 ||
      (frontSpeed > def.runSpeed * 0.9 && directDist > desiredGap + 1.1);

    const nearColliders = this.queryCollidersNear(follower.position.x, follower.position.z);
    const gY = groundHeightAt(follower.position.x, follower.position.z);
    const bY = sampleWalkableBridgeHeight(
      follower.position.x,
      follower.position.z,
      follower.position.y,
      nearColliders,
      1.25,
    );
    const surfY = bY !== null ? Math.max(gY, bY) : gY;
    const waterDepth = Math.max(0, WATER_LEVEL - surfY);
    const inWater = swimmable && waterDepth > 0.45;
    const slope = bY !== null ? 0 : groundSlopeAt(follower.position.x, follower.position.z);

    const mod = stepAnimalStamina({
      species: follower.species,
      staminaState: follower.staminaState,
      dt: clampedDt,
      isMoving: wantsMove,
      wantsSprint: needsSprint,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: follower.getOccupiedSeatCount() > 0,
      inWater,
      slope,
      pullSupportCount: 1,
      infiniteStamina: this.infiniteStamina,
    });

    const prevYaw = follower.yaw;
    if (wantsMove && distToTrailSlot > 0.06) {
      const gapErr = Math.max(0, directDist - desiredGap);
      const catchupBoost = THREE.MathUtils.clamp(gapErr * 1.15, 0, def.runSpeed * 0.85);
      const speedTarget = Math.min(
        mod.effectiveSpeed,
        Math.max(
          frontSpeed > 0.2 ? frontSpeed * 1.04 : def.walkSpeed * 0.82,
          def.walkSpeed * 0.65,
        ) + catchupBoost,
      );

      computeSteeredDirection(
        follower.position.x,
        follower.position.z,
        follower.position.y,
        follower.yaw,
        dx / distToTrailSlot,
        dz / distToTrailSlot,
        speedTarget,
        Math.max(0.42, followerProf.bodyRadius),
        swimmable,
        false,
        false,
        true,
        effectiveMaxSlope,
        NO_VILLAGE_CLEARANCE,
        nearColliders,
        _steerOut,
        undefined,
        followerProf.bodyHeight,
        {
          amphibious: follower.traits.habitat === 'amphibious',
          isFollowing: true,
          targetDist: distToTrailSlot,
          sidePreference: steerState.sidePref,
        },
      );

      let dirX = _steerOut.dirX;
      let dirZ = _steerOut.dirZ;
      if (!_steerOut.blocked && Math.abs(_steerOut.chosenOffset ?? 0) > 0.22) {
        steerState.sidePref = Math.sign(_steerOut.chosenOffset!);
        steerState.sideTimer = 1.4;
      } else if (_steerOut.blocked) {
        const sideSign = steerState.sidePref !== 0 ? steerState.sidePref : 1;
        const tangentYaw = Math.atan2(dx, dz) + sideSign * (Math.PI * 0.48);
        dirX = Math.sin(tangentYaw);
        dirZ = Math.cos(tangentYaw);
      }

      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = normalizeAngle(targetYaw - follower.yaw);
      const maxTurn = mod.effectiveTurnSpeed * clampedDt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 8.5)));
      follower.yaw = normalizeAngle(follower.yaw + appliedTurn);

      const accelBlend = 1 - Math.exp(-def.acceleration * clampedDt);
      follower.velocity.x += (dirX * speedTarget - follower.velocity.x) * accelBlend;
      follower.velocity.z += (dirZ * speedTarget - follower.velocity.z) * accelBlend;

      moveBodySubstepped(
        follower.position,
        follower.velocity.x * clampedDt,
        follower.velocity.z * clampedDt,
        follower.yaw,
        follower.velocity,
        followerProf,
        {
          queryCollidersNear: this.queryCollidersNear,
          maxSlope: effectiveMaxSlope,
          swimmable,
          maxWaterDepth: 0.95,
          layer: CollisionLayer.ANIMAL,
          selfId: follower.id,
          lod: 'high',
        },
      );

      // Net-displacement stuck watchdog for caravan followers
      const prevStuck = steerState.stuckTimer;
      steerState.stuckTimer += clampedDt;
      const movedSinceAnchor = Math.hypot(
        follower.position.x - steerState.anchorX,
        follower.position.z - steerState.anchorZ,
      );
      if (movedSinceAnchor >= 1.45) {
        steerState.stuckTimer = 0;
        steerState.anchorX = follower.position.x;
        steerState.anchorZ = follower.position.z;
      } else if (steerState.stuckTimer > 3.6 && directDist > maxLen * 1.15) {
        if (
          this.findSafeFollowPosition(
            _trailSampleOut.x,
            _trailSampleOut.z,
            front.position.y,
            followerProf,
            swimmable,
            _safeFollowOut,
          )
        ) {
          follower.position.set(_safeFollowOut.x, _safeFollowOut.y, _safeFollowOut.z);
          follower.velocity.set(0, 0, 0);
          steerState.stuckTimer = 0;
          steerState.anchorX = _safeFollowOut.x;
          steerState.anchorZ = _safeFollowOut.z;
        }
      } else if (Math.floor(steerState.stuckTimer / 1.35) > Math.floor(prevStuck / 1.35)) {
        steerState.sidePref = steerState.sidePref === 0 ? 1 : -steerState.sidePref;
        steerState.sideTimer = 1.6;
      }
    } else {
      steerState.stuckTimer = 0;
      steerState.anchorX = follower.position.x;
      steerState.anchorZ = follower.position.z;
      const decel = 1 - Math.exp(-profile.deceleration * 1.25 * clampedDt);
      follower.velocity.x += (0 - follower.velocity.x) * decel;
      follower.velocity.z += (0 - follower.velocity.z) * decel;
      if (Math.hypot(follower.velocity.x, follower.velocity.z) < 0.05) {
        follower.velocity.set(0, 0, 0);
      }
      // Gentle turn to face toward leader's rear when halted
      if (directDist > 0.6) {
        const faceYaw = Math.atan2(directDx, directDz);
        const diff = normalizeAngle(faceYaw - follower.yaw);
        follower.yaw = normalizeAngle(follower.yaw + diff * Math.min(1, clampedDt * 2.8));
      }
    }

    follower.turnRate = normalizeAngle(follower.yaw - prevYaw) / clampedDt;
    follower.locomotionCtrl.visualTurnRate = THREE.MathUtils.damp(
      follower.locomotionCtrl.visualTurnRate,
      follower.turnRate,
      10,
      clampedDt,
    );

    const distOrigin = Math.hypot(follower.position.x, follower.position.z);
    if (distOrigin > PLAYABLE_RADIUS - 2) {
      const r = (PLAYABLE_RADIUS - 2) / distOrigin;
      follower.position.x *= r;
      follower.position.z *= r;
    }

    const postColliders = this.queryCollidersNear(follower.position.x, follower.position.z);
    const postG = groundHeightAt(follower.position.x, follower.position.z);
    const postB = sampleWalkableBridgeHeight(
      follower.position.x,
      follower.position.z,
      follower.position.y,
      postColliders,
      1.25,
    );
    const postSurf = postB !== null ? Math.max(postG, postB) : postG;
    const postDepth = Math.max(0, WATER_LEVEL - postSurf);
    if (swimmable && postDepth > 0.55) {
      follower.blackboard.inWater = true;
      follower.position.y = THREE.MathUtils.damp(
        follower.position.y,
        Math.max(postSurf, WATER_LEVEL - 0.5 * follower.scale),
        10,
        clampedDt,
      );
    } else {
      follower.blackboard.inWater = postDepth > 0.14;
      follower.position.y = THREE.MathUtils.damp(follower.position.y, postSurf, 18, clampedDt);
    }

    follower.behaviorState = follower.getOccupiedSeatCount() > 0 ? 'mounted' : 'led';
    follower.syncTransportVisuals(clampedDt, this.elapsedAccum, postColliders, 0, 'near');
  }

  private stepFollowedPlayerAnimal(
    animal: Animal,
    conn: LeashConnection,
    slotIndex: number,
    totalHeld: number,
    leaderGroundPos: THREE.Vector3,
    leaderYaw: number,
    leaderSpeed: number,
    clampedDt: number,
  ): void {
    const def = getAnimalDefinition(animal.species);
    const profile = getAnimalLocomotionProfile(animal.species);
    const animalProf = getAnimalCollisionProfile(animal.species, animal.scale, _followerColProfile);
    const maxLen = conn.maximumLength;
    const swimmable = animal.hasCapability('swimmable');
    const effectiveMaxSlope = Math.max(def.maxSlope + 0.16, 0.54);
    const steerState = this.getOrCreateFollowSteerState(animal);
    if (steerState.sideTimer > 0) {
      steerState.sideTimer = Math.max(0, steerState.sideTimer - clampedDt);
      if (steerState.sideTimer <= 0) steerState.sidePref = 0;
    }

    // Fan multiple animals left/right and slightly staggered behind player so ropes don't tangle
    const handSign = conn.handSide === 'left' ? -1 : 1;
    const rank = Math.floor(slotIndex / 2);
    const baseGap = Math.min(2.7, Math.max(1.55, animal.traits.bodyRadius * 2.2));
    const preferredGap = baseGap + rank * 0.85;

    let targetAnchorX = leaderGroundPos.x;
    let targetAnchorZ = leaderGroundPos.z;
    if (totalHeld > 1) {
      const rightX = Math.cos(leaderYaw);
      const rightZ = -Math.sin(leaderYaw);
      const fwdX = Math.sin(leaderYaw);
      const fwdZ = Math.cos(leaderYaw);
      const lateralSpread = handSign * (0.9 + rank * 0.85);
      const backOffset = -0.85 - rank * 0.75;
      targetAnchorX += rightX * lateralSpread + fwdX * backOffset;
      targetAnchorZ += rightZ * lateralSpread + fwdZ * backOffset;
    }

    const slotDx = targetAnchorX - animal.position.x;
    const slotDz = targetAnchorZ - animal.position.z;
    const distToSlot = Math.hypot(slotDx, slotDz);
    const distToPlayer = Math.hypot(
      leaderGroundPos.x - animal.position.x,
      leaderGroundPos.z - animal.position.z,
    );

    if (distToPlayer > maxLen * 3.4) {
      const pDx = leaderGroundPos.x - animal.position.x;
      const pDz = leaderGroundPos.z - animal.position.z;
      const inv = 1 / Math.max(0.01, distToPlayer);
      const rx = targetAnchorX - pDx * inv * preferredGap * 0.55;
      const rz = targetAnchorZ - pDz * inv * preferredGap * 0.55;
      if (
        this.findSafeFollowPosition(
          rx,
          rz,
          leaderGroundPos.y,
          animalProf,
          swimmable,
          _safeFollowOut,
        )
      ) {
        animal.position.set(_safeFollowOut.x, _safeFollowOut.y, _safeFollowOut.z);
        animal.velocity.set(0, 0, 0);
        steerState.stuckTimer = 0;
        steerState.anchorX = _safeFollowOut.x;
        steerState.anchorZ = _safeFollowOut.z;
      }
    }

    const activeGap = totalHeld > 1 ? Math.max(0.8, preferredGap * 0.55) : preferredGap;
    const currentlyFollowing = this.activelyFollowingAnimals.has(animal.id);
    if (distToSlot > activeGap + 0.45) {
      this.activelyFollowingAnimals.add(animal.id);
    } else if (distToSlot < activeGap + 0.12) {
      this.activelyFollowingAnimals.delete(animal.id);
    }

    const playerTooClose =
      totalHeld === 1 && distToPlayer < Math.max(0.88, animalProf.bodyRadius + 0.42);
    const wantsMove =
      playerTooClose ||
      ((currentlyFollowing || this.activelyFollowingAnimals.has(animal.id)) &&
        distToSlot > 0.25);
    const needsSprint =
      distToPlayer > maxLen * 0.92 ||
      (leaderSpeed > def.runSpeed * 0.95 && distToSlot > activeGap + 1.0);

    const nearColliders = this.queryCollidersNear(animal.position.x, animal.position.z);
    const gY = groundHeightAt(animal.position.x, animal.position.z);
    const bY = sampleWalkableBridgeHeight(
      animal.position.x,
      animal.position.z,
      animal.position.y,
      nearColliders,
      1.25,
    );
    const surfY = bY !== null ? Math.max(gY, bY) : gY;
    const waterDepth = Math.max(0, WATER_LEVEL - surfY);
    const inWater = swimmable && waterDepth > 0.45;
    const slope = bY !== null ? 0 : groundSlopeAt(animal.position.x, animal.position.z);

    const mod = stepAnimalStamina({
      species: animal.species,
      staminaState: animal.staminaState,
      dt: clampedDt,
      isMoving: wantsMove,
      wantsSprint: needsSprint,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: false,
      inWater,
      slope,
      pullSupportCount: 1,
      infiniteStamina: this.infiniteStamina,
    });

    // Follow player's breadcrumb trail when an obstacle blocks the direct path
    let goalX = targetAnchorX;
    let goalZ = targetAnchorZ;
    let usingPlayerTrail = false;
    const pTrail = this.playerTrails.get(conn.sourceEntityId);
    if (wantsMove && !playerTooClose && pTrail && pTrail.length > 0 && distToSlot > 1.4) {
      const directClear =
        distToSlot <= 22 &&
        hasClearPathForAnimal(
          animal.position.x,
          animal.position.z,
          animal.position.y,
          targetAnchorX,
          targetAnchorZ,
          animalProf.bodyRadius,
          animalProf.bodyHeight,
          swimmable,
          effectiveMaxSlope,
          this.queryCollidersNear,
          undefined,
          animal.traits.habitat === 'amphibious',
        );
      if (!directClear) {
        if (
          pTrail.selectWaypoint(
            animal.position.x,
            animal.position.z,
            animal.position.y,
            animalProf.bodyRadius,
            animalProf.bodyHeight,
            swimmable,
            effectiveMaxSlope,
            this.queryCollidersNear,
            _playerWpOut,
            undefined,
            animal.traits.habitat === 'amphibious',
          )
        ) {
          goalX = _playerWpOut.x;
          goalZ = _playerWpOut.z;
          usingPlayerTrail = true;
        }
      }
    }

    const dx = goalX - animal.position.x;
    const dz = goalZ - animal.position.z;
    const distToGoal = Math.hypot(dx, dz);

    const prevYaw = animal.yaw;
    if (wantsMove && (distToGoal > 0.05 || playerTooClose)) {
      let desiredDirX = distToGoal > 0.05 ? dx / distToGoal : Math.sin(animal.yaw);
      let desiredDirZ = distToGoal > 0.05 ? dz / distToGoal : Math.cos(animal.yaw);
      if (playerTooClose) {
        // Yield politely to the side when the player turns and walks right into the leashed animal
        const awayX = animal.position.x - leaderGroundPos.x;
        const awayZ = animal.position.z - leaderGroundPos.z;
        const sideSign = handSign;
        const perpX = Math.cos(leaderYaw) * sideSign;
        const perpZ = -Math.sin(leaderYaw) * sideSign;
        const vx = awayX * 0.7 + perpX * 0.85;
        const vz = awayZ * 0.7 + perpZ * 0.85;
        const vLen = Math.hypot(vx, vz) || 1;
        desiredDirX = vx / vLen;
        desiredDirZ = vz / vLen;
      }

      const tensionScale = playerTooClose
        ? 0.65
        : distToPlayer > maxLen
          ? 1.15
          : THREE.MathUtils.clamp((distToSlot - activeGap) / 2.2, 0.42, 1.0);
      const goalSpeed = Math.min(
        mod.effectiveSpeed,
        Math.max(def.walkSpeed, leaderSpeed + 1.1) * tensionScale,
      );

      computeSteeredDirection(
        animal.position.x,
        animal.position.z,
        animal.position.y,
        animal.yaw,
        desiredDirX,
        desiredDirZ,
        goalSpeed,
        Math.max(0.42, animalProf.bodyRadius),
        swimmable,
        false,
        false,
        true,
        effectiveMaxSlope,
        NO_VILLAGE_CLEARANCE,
        nearColliders,
        _steerOut,
        undefined,
        animalProf.bodyHeight,
        {
          amphibious: animal.traits.habitat === 'amphibious',
          isFollowing: true,
          targetDist: playerTooClose ? 1.5 : distToGoal,
          sidePreference: steerState.sidePref,
        },
      );

      let dirX = _steerOut.dirX;
      let dirZ = _steerOut.dirZ;
      if (!_steerOut.blocked && Math.abs(_steerOut.chosenOffset ?? 0) > 0.22) {
        steerState.sidePref = Math.sign(_steerOut.chosenOffset!);
        steerState.sideTimer = 1.4;
      } else if (_steerOut.blocked) {
        const sideSign = steerState.sidePref !== 0 ? steerState.sidePref : handSign;
        const tangentYaw = Math.atan2(desiredDirX, desiredDirZ) + sideSign * (Math.PI * 0.48);
        dirX = Math.sin(tangentYaw);
        dirZ = Math.cos(tangentYaw);
      }

      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = normalizeAngle(targetYaw - animal.yaw);
      const maxTurn = mod.effectiveTurnSpeed * clampedDt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 8)));
      animal.yaw = normalizeAngle(animal.yaw + appliedTurn);

      const blend = 1 - Math.exp(-def.acceleration * clampedDt);
      animal.velocity.x += (dirX * goalSpeed - animal.velocity.x) * blend;
      animal.velocity.z += (dirZ * goalSpeed - animal.velocity.z) * blend;

      moveBodySubstepped(
        animal.position,
        animal.velocity.x * clampedDt,
        animal.velocity.z * clampedDt,
        animal.yaw,
        animal.velocity,
        animalProf,
        {
          queryCollidersNear: this.queryCollidersNear,
          maxSlope: effectiveMaxSlope,
          swimmable,
          maxWaterDepth: 0.75,
          layer: CollisionLayer.ANIMAL,
          selfId: animal.id,
          lod: 'high',
        },
      );

      // Net-displacement stuck watchdog for player-leashed animals
      if (!playerTooClose) {
        const prevStuck = steerState.stuckTimer;
        steerState.stuckTimer += clampedDt;
        const movedSinceAnchor = Math.hypot(
          animal.position.x - steerState.anchorX,
          animal.position.z - steerState.anchorZ,
        );
        if (movedSinceAnchor >= 1.45) {
          steerState.stuckTimer = 0;
          steerState.anchorX = animal.position.x;
          steerState.anchorZ = animal.position.z;
        } else if (steerState.stuckTimer > 3.6 && distToPlayer > maxLen * 1.08) {
          if (
            this.findSafeFollowPosition(
              goalX,
              goalZ,
              leaderGroundPos.y,
              animalProf,
              swimmable,
              _safeFollowOut,
            )
          ) {
            animal.position.set(_safeFollowOut.x, _safeFollowOut.y, _safeFollowOut.z);
            animal.velocity.set(0, 0, 0);
            steerState.stuckTimer = 0;
            steerState.anchorX = _safeFollowOut.x;
            steerState.anchorZ = _safeFollowOut.z;
          }
        } else if (Math.floor(steerState.stuckTimer / 1.3) > Math.floor(prevStuck / 1.3)) {
          steerState.sidePref = steerState.sidePref === 0 ? 1 : -steerState.sidePref;
          steerState.sideTimer = 1.6;
          if (usingPlayerTrail) pTrail?.advanceOldest();
        }
      }
    } else {
      steerState.stuckTimer = 0;
      steerState.anchorX = animal.position.x;
      steerState.anchorZ = animal.position.z;
      const decel = 1 - Math.exp(-profile.deceleration * clampedDt);
      animal.velocity.x += (0 - animal.velocity.x) * decel;
      animal.velocity.z += (0 - animal.velocity.z) * decel;
      if (Math.hypot(animal.velocity.x, animal.velocity.z) < 0.04) {
        animal.velocity.set(0, 0, 0);
      }
      if (distToPlayer > 0.85) {
        const faceYaw = Math.atan2(
          leaderGroundPos.x - animal.position.x,
          leaderGroundPos.z - animal.position.z,
        );
        const diff = normalizeAngle(faceYaw - animal.yaw);
        animal.yaw = normalizeAngle(animal.yaw + diff * Math.min(1, clampedDt * 3.0));
      }
    }

    animal.turnRate = normalizeAngle(animal.yaw - prevYaw) / clampedDt;
    animal.locomotionCtrl.visualTurnRate = THREE.MathUtils.damp(
      animal.locomotionCtrl.visualTurnRate,
      animal.turnRate,
      10,
      clampedDt,
    );

    const distOrigin = Math.hypot(animal.position.x, animal.position.z);
    if (distOrigin > PLAYABLE_RADIUS - 2) {
      const r = (PLAYABLE_RADIUS - 2) / distOrigin;
      animal.position.x *= r;
      animal.position.z *= r;
    }

    const postColliders = this.queryCollidersNear(animal.position.x, animal.position.z);
    const postG = groundHeightAt(animal.position.x, animal.position.z);
    const postB = sampleWalkableBridgeHeight(
      animal.position.x,
      animal.position.z,
      animal.position.y,
      postColliders,
      1.25,
    );
    const postSurf = postB !== null ? Math.max(postG, postB) : postG;
    const postDepth = Math.max(0, WATER_LEVEL - postSurf);
    if (swimmable && postDepth > 0.55) {
      animal.blackboard.inWater = true;
      animal.position.y = THREE.MathUtils.damp(
        animal.position.y,
        Math.max(postSurf, WATER_LEVEL - 0.5 * animal.scale),
        10,
        clampedDt,
      );
    } else {
      animal.blackboard.inWater = postDepth > 0.14;
      animal.position.y = THREE.MathUtils.damp(animal.position.y, postSurf, 18, clampedDt);
    }
    animal.behaviorState = 'led';

    animal.syncTransportVisuals(clampedDt, this.elapsedAccum, postColliders, 0, 'near');
  }

  private updateRopeGeometry(
    slot: RopeVisualSlot,
    a: THREE.Vector3,
    b: THREE.Vector3,
    maxLen: number,
  ): void {
    const dist = a.distanceTo(b);
    const slack = Math.max(0.025, (1 - Math.min(1, dist / Math.max(1, maxLen))) * 0.48);

    for (let s = 0; s <= ROPE_SEGMENTS; s++) {
      const t = s / ROPE_SEGMENTS;
      const sag = Math.sin(t * Math.PI) * slack;
      slot.pts[s].set(
        a.x + (b.x - a.x) * t,
        a.y + (b.y - a.y) * t - sag,
        a.z + (b.z - a.z) * t,
      );
    }

    const arr = slot.posAttr.array as Float32Array;
    for (let s = 0; s <= ROPE_SEGMENTS; s++) {
      const prev = slot.pts[Math.max(0, s - 1)];
      const next = slot.pts[Math.min(ROPE_SEGMENTS, s + 1)];
      _tangent.subVectors(next, prev);
      if (_tangent.lengthSq() < 1e-6) {
        _tangent.set(0, 0, 1);
      } else {
        _tangent.normalize();
      }
      _side.crossVectors(_tangent, _up);
      if (_side.lengthSq() < 1e-4) {
        _side.set(1, 0, 0);
      } else {
        _side.normalize();
      }
      _binorm.crossVectors(_side, _tangent).normalize();

      const center = slot.pts[s];
      for (let r = 0; r <= ROPE_RADIAL; r++) {
        const ang = (r / ROPE_RADIAL) * Math.PI * 2;
        const ca = Math.cos(ang) * ROPE_RADIUS;
        const sa = Math.sin(ang) * ROPE_RADIUS;
        _pt.set(
          center.x + _side.x * ca + _binorm.x * sa,
          center.y + _side.y * ca + _binorm.y * sa,
          center.z + _side.z * ca + _binorm.z * sa,
        );
        const vIdx = (s * (ROPE_RADIAL + 1) + r) * 3;
        arr[vIdx] = _pt.x;
        arr[vIdx + 1] = _pt.y;
        arr[vIdx + 2] = _pt.z;
      }
    }
    slot.posAttr.needsUpdate = true;
    slot.geo.computeVertexNormals();
  }

  /**
   * Dev-only invariant checker (off in production builds unless forceRun is true in tests).
   */
  public validateInvariants(forceRun = false): { ok: boolean; violations: string[] } {
    if (!forceRun && !isDevRuntime()) {
      return { ok: true, violations: [] };
    }
    const violations: string[] = [];
    const seenAnimals = new Set<string>();
    const playerCounts = new Map<string, number>();
    const anchorCounts = new Map<string, number>();

    for (const [lid, conn] of this.activeLeashes.entries()) {
      if (conn.leashId !== lid) {
        violations.push(`leash key mismatch: ${lid} != ${conn.leashId}`);
      }
      if (seenAnimals.has(conn.animalId)) {
        violations.push(`duplicate animal leash: ${conn.animalId}`);
      }
      seenAnimals.add(conn.animalId);

      if (this.animalToLeashId.get(conn.animalId) !== lid) {
        violations.push(`animalToLeashId desync for ${conn.animalId}`);
      }

      const animal = this.wildlife.getAnimalById(conn.animalId);
      if (!animal || animal.isDead) {
        violations.push(`missing or dead leashed animal: ${conn.animalId}`);
      } else {
        if (conn.sourceType === 'PLAYER') {
          if (
            animal.leaderPlayerId !== conn.sourceEntityId ||
            animal.tetherAnchorId !== null ||
            animal.caravanLeaderAnimalId !== null
          ) {
            violations.push(`animal ${conn.animalId} player leash state mismatch`);
          }
          playerCounts.set(conn.sourceEntityId, (playerCounts.get(conn.sourceEntityId) ?? 0) + 1);
        } else if (conn.sourceType === 'ANIMAL') {
          const front = this.wildlife.getAnimalById(conn.sourceEntityId);
          if (!front || front.isDead) {
            violations.push(`caravan follower ${conn.animalId} missing front animal ${conn.sourceEntityId}`);
          } else if (!front.hasCaravanFollowers) {
            violations.push(`caravan front animal ${conn.sourceEntityId} missing hasCaravanFollowers flag`);
          }
          if (
            animal.caravanLeaderAnimalId !== conn.sourceEntityId ||
            animal.leaderPlayerId !== null ||
            animal.tetherAnchorId !== null
          ) {
            violations.push(`caravan follower ${conn.animalId} state mismatch`);
          }
          // Cycle detection along ANIMAL parent pointers
          let cursor: string | null = conn.sourceEntityId;
          const seenChain = new Set<string>([conn.animalId]);
          while (cursor) {
            if (seenChain.has(cursor)) {
              violations.push(`caravan cycle detected involving ${conn.animalId}`);
              break;
            }
            seenChain.add(cursor);
            const pConn = this.getLeashForAnimal(cursor);
            cursor = pConn && pConn.sourceType === 'ANIMAL' ? pConn.sourceEntityId : null;
          }
        } else {
          if (
            animal.tetherAnchorId !== conn.sourceEntityId ||
            animal.leaderPlayerId !== null ||
            animal.caravanLeaderAnimalId !== null
          ) {
            violations.push(`animal ${conn.animalId} world tether state mismatch`);
          }
          anchorCounts.set(conn.sourceEntityId, (anchorCounts.get(conn.sourceEntityId) ?? 0) + 1);
          if (conn.sourceType === 'POST' && !this.posts.has(conn.sourceEntityId)) {
            violations.push(`orphaned tether post leash: ${conn.sourceEntityId}`);
          }
        }
      }
    }

    for (const [pid, count] of playerCounts.entries()) {
      if (count > this.maxPlayerLeashes) {
        violations.push(`player ${pid} exceeded maxPlayerLeashes (${count} > ${this.maxPlayerLeashes})`);
      }
    }

    for (const [aid, count] of anchorCounts.entries()) {
      const post = this.posts.get(aid);
      if (post && count > post.maxAnimals) {
        violations.push(`post ${aid} exceeded maxAnimals (${count} > ${post.maxAnimals})`);
      }
    }

    return { ok: violations.length === 0, violations };
  }

  public dispose(): void {
    this.clearAll();
    for (const slot of this.ropePool) {
      slot.geo.dispose();
      slot.mesh.removeFromParent();
    }
    this.ropePool.length = 0;
    this.ropeMat.dispose();
    this.postWoodMat?.dispose();
    this.postIronMat?.dispose();
    this.postWoodMat = null;
    this.postIronMat = null;
  }
}
