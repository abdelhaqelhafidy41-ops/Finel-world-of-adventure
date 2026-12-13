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
  getAnimalDefinition,
  getAnimalLocomotionProfile,
} from './AnimalDefinitions';
import { computeSteeredDirection } from './AnimalLocomotion';
import { stepAnimalStamina } from './AnimalStaminaSystem';
import type { WildlifeManager } from './WildlifeManager';
import type {
  LeashAttachmentPoint,
  LeashConnection,
  LeashPhysicsState,
  LeashSourceType,
  TetherAnchorDescriptor,
} from './wildlifeTypes';

export const DEFAULT_MAX_PLAYER_LEASHES = 4;
export const DEFAULT_TETHER_POST_MAX_ANIMALS = 4;
export const DEFAULT_WORLD_TETHER_RADIUS = 6.5;

const ROPE_SEGMENTS = 12;
const ROPE_RADIAL = 5;
const ROPE_RADIUS = 0.022;
const MAX_VISIBLE_ROPE_DIST_SQ = 88 * 88;
const MED_LOD_ROPE_DIST_SQ = 26 * 26;
const FAR_LOD_ROPE_DIST_SQ = 55 * 55;

const _srcPos = new THREE.Vector3();
const _halterPos = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _binorm = new THREE.Vector3();
const _steerOut = { dirX: 0, dirZ: 1, blocked: false };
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
    | 'not_found';
  leash?: LeashConnection;
  alreadyAttached?: boolean;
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

  private removeLeashRecord(leashId: string, resetAnimalState = true): Animal | null {
    const conn = this.activeLeashes.get(leashId);
    if (!conn) return null;

    this.activeLeashes.delete(leashId);
    if (this.animalToLeashId.get(conn.animalId) === leashId) {
      this.animalToLeashId.delete(conn.animalId);
    }
    this.activelyFollowingAnimals.delete(conn.animalId);

    const a = this.wildlife.getAnimalById(conn.animalId) ?? null;
    if (resetAnimalState && a) {
      if (conn.sourceType === 'PLAYER' && a.leaderPlayerId === conn.sourceEntityId) {
        a.leaderPlayerId = null;
      }
      if (a.tetherAnchorId === conn.sourceEntityId) {
        a.setWorldTether(null);
      }
      if (!a.isDead && a.behaviorState === 'led') {
        a.behaviorState = 'idle';
      }
      a.velocity.multiplyScalar(0.25);
      a.turnRate = 0;
      a.syncEquipmentToRig();
    }

    if (conn.sourceType === 'PLAYER') {
      this.reassignPlayerHandSlots(conn.sourceEntityId);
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

    const wasWorldTether = conn.sourceType !== 'PLAYER';
    const animal = this.removeLeashRecord(conn.leashId, true);
    return { removed: true, animal, wasWorldTether };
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
    const conn = this.getLeashForAnimal(animalId);
    if (conn) {
      this.removeLeashRecord(conn.leashId, true);
    }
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
    for (const rec of saved) {
      if (!rec || !rec.animalId || !rec.sourceEntityId || rec.sourceType === 'PLAYER') continue;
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
        // Keep a very brief grace if local player just attached? Wait: authoritative snapshots from room win.
        this.removeLeashRecord(lid, true);
      } else if (conn.sourceType === 'PLAYER') {
        const match = remoteLeashes.find((x) => x.leashId === lid);
        if (match && match.sourceEntityId !== conn.sourceEntityId) {
          this.removeLeashRecord(lid, true);
        }
      }
    }

    // Add or update incoming connections
    for (const r of remoteLeashes) {
      const animal = this.wildlife.getAnimalById(r.animalId);
      if (!animal || animal.isDead) continue;

      const existing = this.activeLeashes.get(r.leashId);
      if (existing && existing.animalId === r.animalId && existing.sourceEntityId === r.sourceEntityId) {
        continue;
      }

      if (r.sourceType === 'PLAYER') {
        // Remove conflicting connection on animal
        const prevForAnimal = this.getLeashForAnimal(r.animalId);
        if (prevForAnimal) this.removeLeashRecord(prevForAnimal.leashId, true);

        const def = getAnimalDefinition(animal.species);
        const maxLen = Math.max(4.8, r.ropeLength || def.maxLeashDistance);
        animal.setWorldTether(null);
        animal.leaderPlayerId = r.sourceEntityId;
        animal.hasHalter = true;
        if (r.sourceEntityId === localPlayerId) {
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
        this.removeLeashRecord(leashId, true);
        continue;
      }
      if (animal.getOccupiedSeatCount() > 0 || animal.cartId !== null) {
        this.removeLeashRecord(leashId, true);
        continue;
      }
      if (conn.sourceType === 'POST' && !this.posts.has(conn.sourceEntityId)) {
        this.removeLeashRecord(leashId, true);
        continue;
      }
    }

    // 2. Step physics for locally held player leashes (distributed fan formation)
    const localHeld = this.getPlayerHeldLeashes(localPlayerId);
    const totalLocalHeld = localHeld.length;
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

    // 2b. Soft separation pass so 2-4 led animals do not merge/overlap on tight turns or stops
    if (totalLocalHeld > 1) {
      for (let i = 0; i < totalLocalHeld; i++) {
        const a = this.wildlife.getAnimalById(localHeld[i].animalId);
        if (!a || a.isDead) continue;
        for (let j = i + 1; j < totalLocalHeld; j++) {
          const b = this.wildlife.getAnimalById(localHeld[j].animalId);
          if (!b || b.isDead) continue;
          const dx = b.position.x - a.position.x;
          const dz = b.position.z - a.position.z;
          const minSep =
            Math.max(0.55, a.traits.bodyRadius * a.scale) +
            Math.max(0.55, b.traits.bodyRadius * b.scale) +
            0.35;
          const dSq = dx * dx + dz * dz;
          if (dSq < minSep * minSep) {
            const d = Math.sqrt(Math.max(1e-5, dSq));
            const nx = dSq > 1e-5 ? dx / d : Math.cos(localPlayerYaw);
            const nz = dSq > 1e-5 ? dz / d : -Math.sin(localPlayerYaw);
            const push = Math.min(0.32, (minSep - d) * 0.5);
            a.position.x -= nx * push;
            a.position.z -= nz * push;
            b.position.x += nx * push;
            b.position.z += nz * push;
            a.syncTransportVisuals(
              0.001,
              this.elapsedAccum,
              this.queryCollidersNear(a.position.x, a.position.z),
              0,
              'near',
            );
            b.syncTransportVisuals(
              0.001,
              this.elapsedAccum,
              this.queryCollidersNear(b.position.x, b.position.z),
              0,
              'near',
            );
          }
        }
      }
    }

    // 3. Render ALL active ropes (local player hands, remote player hands, and world-anchor tethers)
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
      } else {
        _srcPos.set(
          conn.attachmentPoint.x,
          conn.attachmentPoint.y,
          conn.attachmentPoint.z,
        );
        hasSource = true;
      }

      if (!hasSource) continue;

      // Compute world halter attach point on animal
      const def = getAnimalDefinition(animal.species);
      if (animal.rig) {
        animal.rig.getWorldRopeAttachPoint(_halterPos);
      } else {
        const rPt = def.ropeAttachPoint;
        const sY = Math.sin(animal.yaw);
        const cY = Math.cos(animal.yaw);
        _halterPos.set(
          animal.position.x + (rPt.x * cY + rPt.z * sY) * animal.scale,
          animal.position.y + animal.altitude + rPt.y * animal.scale,
          animal.position.z + (-rPt.x * sY + rPt.z * cY) * animal.scale,
        );
      }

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
    const maxLen = conn.maximumLength;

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

    const dx = targetAnchorX - animal.position.x;
    const dz = targetAnchorZ - animal.position.z;
    const distToSlot = Math.hypot(dx, dz);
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
      const rgY = groundHeightAt(rx, rz);
      const rbY = sampleWalkableBridgeHeight(
        rx,
        rz,
        animal.position.y,
        this.queryCollidersNear(rx, rz),
      );
      animal.position.set(rx, rbY !== null ? Math.max(rgY, rbY) : rgY, rz);
      animal.velocity.set(0, 0, 0);
    }

    const activeGap = totalHeld > 1 ? Math.max(0.8, preferredGap * 0.55) : preferredGap;
    const currentlyFollowing = this.activelyFollowingAnimals.has(animal.id);
    if (distToSlot > activeGap + 0.45) {
      this.activelyFollowingAnimals.add(animal.id);
    } else if (distToSlot < activeGap + 0.12) {
      this.activelyFollowingAnimals.delete(animal.id);
    }

    const wantsMove =
      (currentlyFollowing || this.activelyFollowingAnimals.has(animal.id)) &&
      distToSlot > 0.25;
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
    );
    const surfY = bY !== null ? Math.max(gY, bY) : gY;
    const waterDepth = Math.max(0, WATER_LEVEL - surfY);
    const inWater = animal.hasCapability('swimmable') && waterDepth > 0.45;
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

    const prevYaw = animal.yaw;
    if (wantsMove && distToSlot > 0.05) {
      const tensionScale =
        distToPlayer > maxLen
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
        dx / distToSlot,
        dz / distToSlot,
        goalSpeed,
        Math.max(0.45, animal.traits.bodyRadius * animal.scale),
        animal.hasCapability('swimmable'),
        false,
        false,
        true,
        def.maxSlope + 0.1,
        NO_VILLAGE_CLEARANCE,
        nearColliders,
        _steerOut,
      );

      const dirX = _steerOut.blocked ? dx / distToSlot : _steerOut.dirX;
      const dirZ = _steerOut.blocked ? dz / distToSlot : _steerOut.dirZ;
      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = normalizeAngle(targetYaw - animal.yaw);
      const maxTurn = mod.effectiveTurnSpeed * clampedDt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 8)));
      animal.yaw = normalizeAngle(animal.yaw + appliedTurn);

      const blend = 1 - Math.exp(-def.acceleration * clampedDt);
      animal.velocity.x += (dirX * goalSpeed - animal.velocity.x) * blend;
      animal.velocity.z += (dirZ * goalSpeed - animal.velocity.z) * blend;

      const candX = animal.position.x + animal.velocity.x * clampedDt;
      const candZ = animal.position.z + animal.velocity.z * clampedDt;
      const cgY = groundHeightAt(candX, candZ);
      const cbY = sampleWalkableBridgeHeight(
        candX,
        candZ,
        animal.position.y,
        this.queryCollidersNear(candX, candZ),
      );
      const cSurf = cbY !== null ? Math.max(cgY, cbY) : cgY;
      const cSlope = cbY !== null ? 0 : groundSlopeAt(candX, candZ);
      const cDepth = Math.max(0, WATER_LEVEL - cSurf);
      const waterOk = animal.hasCapability('swimmable') || cDepth < 0.72;

      if (waterOk && (cSlope <= def.maxSlope + 0.14 || cSurf <= animal.position.y + 0.35)) {
        animal.position.x = candX;
        animal.position.z = candZ;
      } else {
        animal.velocity.multiplyScalar(0.35);
      }
    } else {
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

    // Cylinder + box obstacle pushout
    const colliders = this.queryCollidersNear(animal.position.x, animal.position.z);
    const rad = Math.max(0.45, animal.traits.bodyRadius * animal.scale * 0.8);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind === 'cylinder') {
        if (animal.position.y >= c.maxY - 0.1) continue;
        const cdx = animal.position.x - c.x;
        const cdz = animal.position.z - c.z;
        const minSep = c.radius + rad;
        const dSq = cdx * cdx + cdz * cdz;
        if (dSq < minSep * minSep && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const push = minSep - d + 0.01;
          animal.position.x += (cdx / d) * push;
          animal.position.z += (cdz / d) * push;
        }
      } else if (c.kind === 'box') {
        if (c.walkableTop || c.tag === 'floor' || c.tag === 'roof') continue;
        if (animal.position.y >= c.maxY - 0.1 || animal.position.y + 1.6 <= c.minY) continue;
        const cdx = animal.position.x - c.x;
        const cdz = animal.position.z - c.z;
        const cos = Math.cos(c.yaw);
        const sin = Math.sin(c.yaw);
        const lx = cdx * cos - cdz * sin;
        const lz = cdx * sin + cdz * cos;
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
    );
    const postSurf = postB !== null ? Math.max(postG, postB) : postG;
    const postDepth = Math.max(0, WATER_LEVEL - postSurf);
    if (animal.hasCapability('swimmable') && postDepth > 0.55) {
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
          if (animal.leaderPlayerId !== conn.sourceEntityId || animal.tetherAnchorId !== null) {
            violations.push(`animal ${conn.animalId} player leash state mismatch`);
          }
          playerCounts.set(conn.sourceEntityId, (playerCounts.get(conn.sourceEntityId) ?? 0) + 1);
        } else {
          if (animal.tetherAnchorId !== conn.sourceEntityId || animal.leaderPlayerId !== null) {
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
