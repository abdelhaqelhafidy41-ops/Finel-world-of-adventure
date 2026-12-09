import * as THREE from 'three';
import type { WorldCollider } from '../types';
import type { Animal } from '../wildlife/Animal';
import type { WorldCartEntity } from '../wildlife/AnimalCartSystem';
import type { AnimalCollisionProfile } from '../wildlife/wildlifeTypes';
import {
  type DebugContactRecord,
  fillOrientedBodySampleCircles,
  fillOrientedRectSampleCircles,
} from './CollisionWorld';
import { CART_SPECS } from '../wildlife/AnimalCartSystem';
import { isDeveloperToolsEnabled } from '../engine/GraphicsQualityManager';

const MAX_DEBUG_VERTICES = 28000;

interface SampleCircleScratch {
  x: number;
  z: number;
  r: number;
}

const _dbgSampleCircles: SampleCircleScratch[] = Array.from({ length: 12 }, () => ({
  x: 0,
  z: 0,
  r: 0.4,
}));
const _dbgProfile: AnimalCollisionProfile = {
  bodyRadius: 0.4,
  halfLength: 0.6,
  frontOffset: 0.45,
  rearOffset: -0.45,
  bodyHeight: 1.5,
  harnessClearanceZ: 0.85,
};

/**
 * Developer-only 3D wireframe visualizer for player, animal, cart, world solid colliders,
 * and live contact points/normals. Completely inactive and unallocated for normal players.
 */
export class ColliderDebugRenderer {
  private readonly scene: THREE.Scene;
  private lines: THREE.LineSegments | null = null;
  private positions: Float32Array | null = null;
  private colors: Float32Array | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.LineBasicMaterial | null = null;
  private vertexCount = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private ensureAllocated(): boolean {
    if (!isDeveloperToolsEnabled()) return false;
    if (this.lines) return true;

    this.positions = new Float32Array(MAX_DEBUG_VERTICES * 3);
    this.colors = new Float32Array(MAX_DEBUG_VERTICES * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      depthTest: true,
      transparent: true,
      opacity: 0.88,
    });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.name = 'DevColliderDebugLines';
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);
    return true;
  }

  public setVisible(visible: boolean): void {
    if (!visible || !isDeveloperToolsEnabled()) {
      if (this.lines) this.lines.visible = false;
      return;
    }
    if (this.ensureAllocated() && this.lines) {
      this.lines.visible = true;
    }
  }

  private pushSeg(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (!this.positions || !this.colors || this.vertexCount + 2 > MAX_DEBUG_VERTICES) return;
    const i = this.vertexCount * 3;
    this.positions[i] = x1;
    this.positions[i + 1] = y1;
    this.positions[i + 2] = z1;
    this.positions[i + 3] = x2;
    this.positions[i + 4] = y2;
    this.positions[i + 5] = z2;

    this.colors[i] = r;
    this.colors[i + 1] = g;
    this.colors[i + 2] = b;
    this.colors[i + 3] = r;
    this.colors[i + 4] = g;
    this.colors[i + 5] = b;
    this.vertexCount += 2;
  }

  private pushCircleXZ(
    cx: number,
    y: number,
    cz: number,
    radius: number,
    segments: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const step = (Math.PI * 2) / segments;
    for (let s = 0; s < segments; s++) {
      const a0 = s * step;
      const a1 = (s + 1) * step;
      this.pushSeg(
        cx + Math.sin(a0) * radius,
        y,
        cz + Math.cos(a0) * radius,
        cx + Math.sin(a1) * radius,
        y,
        cz + Math.cos(a1) * radius,
        r,
        g,
        b,
      );
    }
  }

  private pushOrientedBox(
    cx: number,
    minY: number,
    maxY: number,
    cz: number,
    halfW: number,
    halfD: number,
    yaw: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const corners: readonly [-1 | 1, -1 | 1][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let i = 0; i < 4; i++) {
      const n = (i + 1) % 4;
      const lx0 = corners[i][0] * halfW;
      const lz0 = corners[i][1] * halfD;
      const lx1 = corners[n][0] * halfW;
      const lz1 = corners[n][1] * halfD;

      const x0 = cx + lx0 * cos + lz0 * sin;
      const z0 = cz - lx0 * sin + lz0 * cos;
      const x1 = cx + lx1 * cos + lz1 * sin;
      const z1 = cz - lx1 * sin + lz1 * cos;

      this.pushSeg(x0, minY, z0, x1, minY, z1, r, g, b);
      this.pushSeg(x0, maxY, z0, x1, maxY, z1, r, g, b);
      this.pushSeg(x0, minY, z0, x0, maxY, z0, r, g, b);
    }
  }

  public update(params: {
    playerPos: { x: number; y: number; z: number };
    playerRadius: number;
    playerHeight: number;
    colliders: readonly WorldCollider[];
    animals: readonly Animal[];
    carts: readonly WorldCartEntity[];
    contacts: readonly DebugContactRecord[];
  }): void {
    if (!isDeveloperToolsEnabled() || !this.ensureAllocated() || !this.lines || !this.geometry) {
      return;
    }

    this.lines.visible = true;
    this.vertexCount = 0;

    // 1. Player capsule (Green)
    const { playerPos, playerRadius, playerHeight } = params;
    this.pushCircleXZ(playerPos.x, playerPos.y + 0.08, playerPos.z, playerRadius, 14, 0.13, 0.77, 0.37);
    this.pushCircleXZ(
      playerPos.x,
      playerPos.y + playerHeight,
      playerPos.z,
      playerRadius,
      14,
      0.13,
      0.77,
      0.37,
    );

    // 2. Nearby world colliders (Blue / Slate)
    const maxDistSq = 32 * 32;
    for (let i = 0; i < params.colliders.length; i++) {
      const c = params.colliders[i];
      const dx = c.x - playerPos.x;
      const dz = c.z - playerPos.z;
      if (dx * dx + dz * dz > maxDistSq) continue;

      if (c.kind === 'cylinder') {
        this.pushCircleXZ(c.x, Math.max(playerPos.y + 0.1, c.minY), c.z, c.radius, 12, 0.38, 0.65, 0.98);
        this.pushCircleXZ(c.x, c.maxY, c.z, c.radius, 12, 0.38, 0.65, 0.98);
      } else if (c.kind === 'sphere') {
        this.pushCircleXZ(c.x, c.y, c.z, c.radius, 14, 0.45, 0.72, 1.0);
        this.pushCircleXZ(c.x, c.y + c.radius * 0.6, c.z, c.radius * 0.8, 12, 0.45, 0.72, 1.0);
      } else {
        if (c.tag === 'floor') continue;
        this.pushOrientedBox(
          c.x,
          c.minY,
          c.maxY,
          c.z,
          c.halfW,
          c.halfD,
          c.yaw,
          c.walkableTop ? 0.45 : 0.32,
          c.walkableTop ? 0.82 : 0.58,
          0.95,
        );
      }
    }

    // 3. Nearby animal multi-circle capsules & forward heading (Cyan)
    for (let i = 0; i < params.animals.length; i++) {
      const a = params.animals[i];
      if (a.isDead) continue;
      const dx = a.position.x - playerPos.x;
      const dz = a.position.z - playerPos.z;
      if (dx * dx + dz * dz > maxDistSq) continue;
      const prof = a.getCollisionProfile(_dbgProfile);
      const count = fillOrientedBodySampleCircles(
        a.position.x,
        a.position.z,
        a.yaw,
        prof,
        'high',
        _dbgSampleCircles,
      );
      for (let s = 0; s < count; s++) {
        const sc = _dbgSampleCircles[s];
        this.pushCircleXZ(sc.x, a.position.y + 0.15, sc.z, sc.r, 10, 0.04, 0.78, 0.88);
        this.pushCircleXZ(sc.x, a.position.y + prof.bodyHeight, sc.z, sc.r * 0.85, 10, 0.04, 0.78, 0.88);
      }
      this.pushSeg(
        a.position.x,
        a.position.y + 0.8,
        a.position.z,
        a.position.x + Math.sin(a.yaw) * (prof.frontOffset + 0.55),
        a.position.y + 0.8,
        a.position.z + Math.cos(a.yaw) * (prof.frontOffset + 0.55),
        0.2,
        0.95,
        0.95,
      );
    }

    // 4. Cart OBBs, flush sample circles & shaft probes (Amber)
    for (let i = 0; i < params.carts.length; i++) {
      const cart = params.carts[i];
      const spec = CART_SPECS[cart.sizeClass];
      const hw = Math.max(spec.bedWidth * 0.5, spec.axleHalfWidth * 0.88);
      const hd = spec.bedLength * 0.5;
      this.pushOrientedBox(
        cart.position.x,
        cart.position.y + 0.1,
        cart.position.y + 1.4,
        cart.position.z,
        hw,
        hd,
        cart.yaw,
        0.96,
        0.65,
        0.12,
      );
      const count = fillOrientedRectSampleCircles(
        cart.position.x,
        cart.position.z,
        cart.yaw,
        hw,
        hd,
        _dbgSampleCircles,
        Math.max(0.45, spec.hitchDistance - hd),
      );
      for (let s = 0; s < count; s++) {
        const sc = _dbgSampleCircles[s];
        this.pushCircleXZ(sc.x, cart.position.y + 0.25, sc.z, sc.r, 8, 0.98, 0.78, 0.22);
      }
    }

    // 5. Live collision contact points & outward normal spikes (Red)
    for (let i = 0; i < params.contacts.length; i++) {
      const ct = params.contacts[i];
      const len = Math.max(0.45, ct.penetration + 0.4);
      this.pushSeg(
        ct.x,
        ct.y,
        ct.z,
        ct.x + ct.nx * len,
        ct.y,
        ct.z + ct.nz * len,
        0.95,
        0.2,
        0.2,
      );
      this.pushCircleXZ(ct.x, ct.y, ct.z, 0.1, 6, 0.98, 0.25, 0.25);
    }

    this.geometry.setDrawRange(0, this.vertexCount);
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.geometry.getAttribute('color') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  public dispose(): void {
    if (this.lines) {
      this.lines.removeFromParent();
      this.lines = null;
    }
    this.geometry?.dispose();
    this.geometry = null;
    this.material?.dispose();
    this.material = null;
    this.positions = null;
    this.colors = null;
    this.vertexCount = 0;
  }
}
