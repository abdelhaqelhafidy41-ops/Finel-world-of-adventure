import * as THREE from 'three';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import type { WorldCollider } from '../types';
import type { Animal } from './Animal';
import { getAnimalDefinition } from './AnimalDefinitions';
import { stepAnimalStamina } from './AnimalStaminaSystem';
import type { WildlifeManager } from './WildlifeManager';

const ROPE_SEGMENTS = 14;
const ROPE_RADIAL = 6;
const ROPE_RADIUS = 0.022;

const _handPos = new THREE.Vector3();
const _halterPos = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _binorm = new THREE.Vector3();

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class AnimalLeashSystem {
  private readonly wildlife: WildlifeManager;
  private readonly scene: THREE.Scene;
  private readonly queryCollidersNear: (x: number, z: number) => WorldCollider[];

  private leashedAnimalId: string | null = null;
  private readonly ropeMesh: THREE.Mesh;
  private readonly ropeGeo: THREE.BufferGeometry;
  private readonly ropeMat: THREE.MeshStandardMaterial;
  private readonly ropePts: THREE.Vector3[] = [];
  private readonly posAttr: THREE.BufferAttribute;

  constructor(
    scene: THREE.Scene,
    wildlife: WildlifeManager,
    queryCollidersNear: (x: number, z: number) => WorldCollider[],
  ) {
    this.scene = scene;
    this.wildlife = wildlife;
    this.queryCollidersNear = queryCollidersNear;

    for (let i = 0; i <= ROPE_SEGMENTS; i++) {
      this.ropePts.push(new THREE.Vector3());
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

    this.ropeGeo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.ropeGeo.setAttribute('position', this.posAttr);
    this.ropeGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.ropeGeo.setIndex(indices);
    this.ropeGeo.computeVertexNormals();

    this.ropeMat = new THREE.MeshStandardMaterial({
      color: 0xb78b56,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.ropeMesh = new THREE.Mesh(this.ropeGeo, this.ropeMat);
    this.ropeMesh.visible = false;
    this.ropeMesh.frustumCulled = false;
    this.ropeMesh.castShadow = false;
    this.ropeMesh.name = 'AnimalLeadRope';
    this.scene.add(this.ropeMesh);
  }

  public getLeashedAnimalId(): string | null {
    return this.leashedAnimalId;
  }

  public getLeashedAnimal(): Animal | null {
    if (!this.leashedAnimalId) return null;
    const a = this.wildlife.getAnimalById(this.leashedAnimalId);
    if (!a || a.isDead) {
      this.leashedAnimalId = null;
      this.ropeMesh.visible = false;
      return null;
    }
    return a;
  }

  public attachLeash(animal: Animal, localPlayerId: string): { ok: boolean; reason?: string } {
    if (animal.isDead) return { ok: false, reason: 'dead' };
    if (!animal.hasCapability('leashable')) return { ok: false, reason: 'not_leashable' };
    if (animal.getOccupiedSeatCount() > 0) return { ok: false, reason: 'mounted' };
    if (animal.cartId !== null) return { ok: false, reason: 'hitched' };
    if (animal.leaderPlayerId && animal.leaderPlayerId !== localPlayerId) {
      return { ok: false, reason: 'locked_by_other' };
    }

    const def = getAnimalDefinition(animal.species);
    if (!def.defaultDomestic && animal.ownershipState === 'wild') {
      return { ok: false, reason: 'not_tamed' };
    }

    if (this.leashedAnimalId && this.leashedAnimalId !== animal.id) {
      this.releaseLeash(localPlayerId);
    }

    if (animal.ownershipState === 'wild') {
      animal.ownershipState = 'tamed';
      animal.ownerPlayerId = localPlayerId;
    }
    animal.leaderPlayerId = localPlayerId;
    animal.hasHalter = true;
    animal.behaviorState = 'led';
    animal.blackboard.hasTarget = false;
    animal.syncEquipmentToRig();
    this.leashedAnimalId = animal.id;
    return { ok: true };
  }

  public restoreLeashedAnimalId(animalId: string | null, localPlayerId: string): void {
    if (!animalId) {
      this.leashedAnimalId = null;
      this.ropeMesh.visible = false;
      return;
    }
    const a = this.wildlife.getAnimalById(animalId);
    if (a && !a.isDead && a.hasCapability('leashable')) {
      a.leaderPlayerId = localPlayerId;
      a.hasHalter = true;
      a.behaviorState = 'led';
      a.syncEquipmentToRig();
      this.leashedAnimalId = a.id;
    } else {
      this.leashedAnimalId = null;
      this.ropeMesh.visible = false;
    }
  }

  public releaseLeash(localPlayerId: string): Animal | null {
    const a = this.getLeashedAnimal();
    this.leashedAnimalId = null;
    this.ropeMesh.visible = false;
    if (!a) return null;

    if (a.leaderPlayerId === localPlayerId) {
      a.leaderPlayerId = null;
    }
    if (a.behaviorState === 'led') {
      a.behaviorState = 'idle';
    }
    a.velocity.multiplyScalar(0.2);
    a.turnRate = 0;
    a.syncEquipmentToRig();
    return a;
  }

  public update(
    dt: number,
    leaderHandWorldPos: THREE.Vector3,
    leaderGroundPos: THREE.Vector3,
    leaderSpeed: number,
  ): void {
    const animal = this.getLeashedAnimal();
    if (!animal) {
      this.ropeMesh.visible = false;
      return;
    }

    const def = getAnimalDefinition(animal.species);
    const clampedDt = Math.min(0.08, Math.max(0.001, dt));
    const maxLen = def.maxLeashDistance;
    const preferredGap = Math.min(2.6, Math.max(1.5, animal.traits.bodyRadius * 2.2));

    const dx = leaderGroundPos.x - animal.position.x;
    const dz = leaderGroundPos.z - animal.position.z;
    const dist = Math.hypot(dx, dz);

    // If extremely far away (e.g. teleported or steep fall), gently snap near leader to avoid breaking gameplay
    if (dist > maxLen * 3.2) {
      const rx = leaderGroundPos.x - (dx / Math.max(0.01, dist)) * preferredGap;
      const rz = leaderGroundPos.z - (dz / Math.max(0.01, dist)) * preferredGap;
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

    const wantsMove = dist > preferredGap + 0.35;
    const needsSprint = dist > maxLen * 0.92 || (leaderSpeed > def.runSpeed * 0.95 && dist > preferredGap + 1.0);

    const gY = groundHeightAt(animal.position.x, animal.position.z);
    const bY = sampleWalkableBridgeHeight(
      animal.position.x,
      animal.position.z,
      animal.position.y,
      this.queryCollidersNear(animal.position.x, animal.position.z),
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
    });

    if (wantsMove && dist > 0.05) {
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const targetYaw = Math.atan2(dirX, dirZ);
      const diff = normalizeAngle(targetYaw - animal.yaw);
      const maxTurn = mod.effectiveTurnSpeed * clampedDt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 8)));
      animal.yaw = normalizeAngle(animal.yaw + appliedTurn);
      animal.turnRate = appliedTurn / clampedDt;

      // Tension-scaled catch-up speed
      const tensionScale = dist > maxLen ? 1.15 : THREE.MathUtils.clamp((dist - preferredGap) / 2.4, 0.45, 1.0);
      const targetSpeed = Math.min(mod.effectiveSpeed, Math.max(def.walkSpeed, leaderSpeed + 1.1) * tensionScale);

      const candX = animal.position.x + dirX * targetSpeed * clampedDt;
      const candZ = animal.position.z + dirZ * targetSpeed * clampedDt;
      const cgY = groundHeightAt(candX, candZ);
      const cbY = sampleWalkableBridgeHeight(
        candX,
        candZ,
        animal.position.y,
        this.queryCollidersNear(candX, candZ),
      );
      const cSurf = cbY !== null ? Math.max(cgY, cbY) : cgY;
      const cSlope = cbY !== null ? 0 : groundSlopeAt(candX, candZ);

      if (cSlope <= def.maxSlope + 0.1 || cSurf <= animal.position.y + 0.35) {
        animal.position.x = candX;
        animal.position.z = candZ;
        animal.velocity.x = dirX * targetSpeed;
        animal.velocity.z = dirZ * targetSpeed;
      } else {
        // Gentle lateral sidestep around obstacle
        const sideX = -dirZ;
        const sideZ = dirX;
        animal.position.x += sideX * targetSpeed * 0.45 * clampedDt;
        animal.position.z += sideZ * targetSpeed * 0.45 * clampedDt;
        animal.velocity.set(sideX * targetSpeed * 0.45, 0, sideZ * targetSpeed * 0.45);
      }
    } else {
      animal.velocity.multiplyScalar(Math.exp(-10 * clampedDt));
      animal.turnRate = THREE.MathUtils.damp(animal.turnRate, 0, 10, clampedDt);
      // Softly face leader when standing nearby
      if (dist > 0.6) {
        const faceYaw = Math.atan2(dx, dz);
        const diff = normalizeAngle(faceYaw - animal.yaw);
        animal.yaw = normalizeAngle(animal.yaw + diff * Math.min(1, clampedDt * 3.2));
      }
    }

    // Simple obstacle pushout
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
      }
    }

    const distOrigin = Math.hypot(animal.position.x, animal.position.z);
    if (distOrigin > PLAYABLE_RADIUS - 2) {
      const r = (PLAYABLE_RADIUS - 2) / distOrigin;
      animal.position.x *= r;
      animal.position.z *= r;
    }

    const postG = groundHeightAt(animal.position.x, animal.position.z);
    const postB = sampleWalkableBridgeHeight(
      animal.position.x,
      animal.position.z,
      animal.position.y,
      this.queryCollidersNear(animal.position.x, animal.position.z),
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

    // Update 3D Catenary Rope Mesh between hand and halter anchor (zero heap allocations)
    _handPos.copy(leaderHandWorldPos);
    if (animal.rig) {
      animal.rig.root.position.set(animal.position.x, animal.position.y, animal.position.z);
      animal.rig.root.rotation.y = animal.yaw;
      animal.rig.getWorldRopeAttachPoint(_halterPos);
    } else {
      const rPt = def.ropeAttachPoint;
      const sY = Math.sin(animal.yaw);
      const cY = Math.cos(animal.yaw);
      _halterPos.set(
        animal.position.x + (rPt.x * cY + rPt.z * sY) * animal.scale,
        animal.position.y + rPt.y * animal.scale,
        animal.position.z + (-rPt.x * sY + rPt.z * cY) * animal.scale,
      );
    }

    this.updateRopeGeometry(_handPos, _halterPos, maxLen);
    this.ropeMesh.visible = true;
  }

  private updateRopeGeometry(a: THREE.Vector3, b: THREE.Vector3, maxLen: number): void {
    const dist = a.distanceTo(b);
    const slack = Math.max(0.03, (1 - Math.min(1, dist / Math.max(1, maxLen))) * 0.52);

    for (let s = 0; s <= ROPE_SEGMENTS; s++) {
      const t = s / ROPE_SEGMENTS;
      const sag = Math.sin(t * Math.PI) * slack;
      this.ropePts[s].set(
        a.x + (b.x - a.x) * t,
        a.y + (b.y - a.y) * t - sag,
        a.z + (b.z - a.z) * t,
      );
    }

    const arr = this.posAttr.array as Float32Array;
    for (let s = 0; s <= ROPE_SEGMENTS; s++) {
      const prev = this.ropePts[Math.max(0, s - 1)];
      const next = this.ropePts[Math.min(ROPE_SEGMENTS, s + 1)];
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

      const center = this.ropePts[s];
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
    this.posAttr.needsUpdate = true;
    this.ropeGeo.computeVertexNormals();
  }

  public dispose(): void {
    this.ropeGeo.dispose();
    this.ropeMat.dispose();
    this.ropeMesh.removeFromParent();
  }
}
