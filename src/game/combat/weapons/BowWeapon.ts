import * as THREE from 'three';
import type { WorldCollider } from '../../types';
import { Weapon, type WeaponAttackContext } from './Weapon';
import {
  RangedProjectileController,
  intersectSegmentCollidersWithKind as intersectSegmentCollidersHelper,
  type BowChargeConfig,
  type BowShotParameters,
} from './RangedProjectileController';

export type BowVariantId = 'hunter-bow' | 'crossbow';
export type { BowChargeConfig, BowShotParameters };

const _nockLocal = new THREE.Vector3();

/**
 * Ranged Bow & Crossbow weapons featuring:
 * - Configurable smooth 0 -> 1 draw charging with minChargeTime guard
 * - Charge-scaled projectile speed, gravity arc, range, and damage
 * - Animated bowstring pullback & visible nocked arrow
 * - Pooled lightweight 3D parabolic trajectory preview
 * - Swept projectile collisions against terrain, colliders, enemies, wildlife & NPCs
 * - Headshot multiplier & terrain/building sticking arrows
 */
export class BowWeapon extends Weapon {
  private readonly variantId: BowVariantId;
  private readonly chargeConfig: BowChargeConfig;
  private readonly projectiles: RangedProjectileController;

  // Dynamic draw rig elements on viewMesh
  private bowRigPivot: THREE.Group | null = null;
  private bowStaveMesh: THREE.Mesh | null = null;
  private upperStringMesh: THREE.Mesh | null = null;
  private lowerStringMesh: THREE.Mesh | null = null;
  private nockedArrowGroup: THREE.Group | null = null;
  private nockAnchorObj: THREE.Object3D | null = null;
  private bowDrawActive = false;
  private bowAimBlend = 0;

  constructor(variantId: BowVariantId = 'hunter-bow') {
    const isCrossbow = variantId === 'crossbow';
    const chargeDuration = isCrossbow ? 1.5 : 2.0;
    super({
      id: variantId,
      itemId: variantId,
      name: isCrossbow ? 'Steel Crossbow' : 'Valley Hunter Bow',
      nameAr: isCrossbow ? 'قوس نشاب فولاذي' : 'قوس صيّاد الوادي',
      kind: isCrossbow ? 'crossbow' : 'bow',
      damage: isCrossbow ? 46 : 32,
      critChance: isCrossbow ? 0.28 : 0.24,
      critMultiplier: 1.65,
      cooldown: isCrossbow ? 0.72 : 0.45,
      hitDelay: 0,
      swingDuration: 0.24,
      range: isCrossbow ? 58 : 52,
      arcAngleRad: 0.32,
      knockback: isCrossbow ? 5.2 : 3.8,
      staminaCost: isCrossbow ? 5 : 4,
      attackAnim: 'bow_shot',
      damageType: 'pierce',
      isRanged: true,
      projectileSpeed: isCrossbow ? 56 : 45,
      chargeDuration,
    });
    this.variantId = variantId;
    this.chargeConfig = isCrossbow
      ? {
          minChargeTime: 0.2,
          chargeDuration,
          minArrowSpeed: 22,
          maxArrowSpeed: 56,
          minDamage: 16,
          maxDamage: 66,
          gravity: 6.2,
          headshotMultiplier: 2.0,
          maxRange: 58,
          stickDuration: 4.5,
        }
      : {
          minChargeTime: 0.2,
          chargeDuration,
          minArrowSpeed: 15,
          maxArrowSpeed: 45,
          minDamage: 10,
          maxDamage: 50,
          gravity: 9.8,
          headshotMultiplier: 2.0,
          maxRange: 52,
          stickDuration: 4.5,
        };
    this.projectiles = new RangedProjectileController(
      this.stats,
      this.chargeConfig,
      isCrossbow ? 0x4ca6df : 0xd64a3a,
    );
  }

  public getChargeConfig(): BowChargeConfig {
    return this.chargeConfig;
  }

  public computeShotParameters(chargeFactor: number): BowShotParameters {
    return this.projectiles.computeShotParameters(chargeFactor);
  }

  protected buildViewMesh(): THREE.Group {
    const group = new THREE.Group();
    const rigPivot = new THREE.Group();
    this.bowRigPivot = rigPivot;
    group.add(rigPivot);

    const woodMat = new THREE.MeshStandardMaterial({
      color: this.variantId === 'crossbow' ? 0x5c3c24 : 0x7c502c,
      roughness: 0.72,
      metalness: 0.04,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x3b281c,
      roughness: 0.82,
      metalness: 0.02,
    });
    const stringMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd0,
      roughness: 0.9,
      metalness: 0.0,
    });
    const shaftMat = new THREE.MeshStandardMaterial({
      color: 0x8b6238,
      roughness: 0.78,
      metalness: 0.05,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xd0dae2,
      roughness: 0.25,
      metalness: 0.86,
    });
    const fletchMat = new THREE.MeshStandardMaterial({
      color: this.variantId === 'crossbow' ? 0x4ca6df : 0xd64a3a,
      roughness: 0.85,
      metalness: 0.02,
    });

    // Nocked arrow shown only while drawing/aiming
    const nockedArrow = new THREE.Group();
    const arrowShaftGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5);
    arrowShaftGeo.rotateX(Math.PI * 0.5);
    const arrowTipGeo = new THREE.ConeGeometry(0.028, 0.1, 5);
    arrowTipGeo.rotateX(Math.PI * 0.5);
    const arrowFletchGeo = new THREE.BoxGeometry(0.075, 0.01, 0.12);

    const nShaft = new THREE.Mesh(arrowShaftGeo, shaftMat);
    const nTip = new THREE.Mesh(arrowTipGeo, headMat);
    nTip.position.z = 0.35;
    const nFletch = new THREE.Mesh(arrowFletchGeo, fletchMat);
    nFletch.position.z = -0.25;
    nockedArrow.add(nShaft, nTip, nFletch);
    nockedArrow.visible = false;
    this.nockedArrowGroup = nockedArrow;

    const nockAnchor = new THREE.Object3D();
    nockAnchor.position.set(0, 0, 0.42);
    this.nockAnchorObj = nockAnchor;
    rigPivot.add(nockAnchor);

    // Unit-length string segment centered at pivot so scale.y sets exact length
    const unitStringGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 1.0, 5);

    if (this.variantId === 'crossbow') {
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0x9aa6b4,
        roughness: 0.3,
        metalness: 0.84,
      });
      const stockGeo = new THREE.BoxGeometry(0.06, 0.08, 0.62);
      const stock = new THREE.Mesh(stockGeo, woodMat);
      stock.position.set(0, 0, 0.22);
      stock.castShadow = true;

      const prodGeo = new THREE.BoxGeometry(0.58, 0.035, 0.045);
      const prod = new THREE.Mesh(prodGeo, steelMat);
      prod.position.set(0, 0.02, 0.48);
      this.bowStaveMesh = prod;

      const upperStr = new THREE.Mesh(unitStringGeo, stringMat);
      upperStr.rotation.z = Math.PI * 0.5;
      const lowerStr = new THREE.Mesh(unitStringGeo, stringMat);
      lowerStr.rotation.z = Math.PI * 0.5;
      this.upperStringMesh = upperStr;
      this.lowerStringMesh = lowerStr;

      nockedArrow.position.set(0, 0.05, 0.34);
      nockAnchor.position.set(0, 0.04, 0.56);

      rigPivot.add(stock, prod, upperStr, lowerStr, nockedArrow);
      this.disposables.push(
        woodMat,
        gripMat,
        stringMat,
        shaftMat,
        headMat,
        fletchMat,
        steelMat,
        stockGeo,
        prodGeo,
        unitStringGeo,
        arrowShaftGeo,
        arrowTipGeo,
        arrowFletchGeo,
      );
      this.updateBowStrings(0);
      return group;
    }

    // Curved hunter bow stave — apex/grip centered at (0, 0, 0) inside the player's hand,
    // limbs curving naturally backward (-Z) to tips at (0, ±0.433, -0.156)
    const bowArcGeo = new THREE.TorusGeometry(0.68, 0.021, 6, 18, Math.PI * 0.44);
    bowArcGeo.rotateZ(-Math.PI * 0.22);
    bowArcGeo.rotateY(-Math.PI * 0.5);
    bowArcGeo.translate(0, 0, -0.68);
    const bowStave = new THREE.Mesh(bowArcGeo, woodMat);
    bowStave.castShadow = true;
    this.bowStaveMesh = bowStave;

    const gripGeo = new THREE.CylinderGeometry(0.029, 0.029, 0.15, 8);
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(0, 0, 0);

    const upperStr = new THREE.Mesh(unitStringGeo, stringMat);
    const lowerStr = new THREE.Mesh(unitStringGeo, stringMat);
    this.upperStringMesh = upperStr;
    this.lowerStringMesh = lowerStr;

    nockedArrow.position.set(0.025, 0.02, 0.154);
    nockAnchor.position.set(0.025, 0.02, 0.28);

    // Seat bow grip flush inside the player's glove & use ZXY order for clean upright aim alignment
    rigPivot.position.set(0, 0.01, -0.02);
    rigPivot.rotation.order = 'ZXY';
    rigPivot.rotation.set(0.18, 0, 0);

    rigPivot.add(bowStave, grip, upperStr, lowerStr, nockedArrow);
    this.disposables.push(
      woodMat,
      gripMat,
      stringMat,
      shaftMat,
      headMat,
      fletchMat,
      bowArcGeo,
      gripGeo,
      unitStringGeo,
      arrowShaftGeo,
      arrowTipGeo,
      arrowFletchGeo,
    );
    this.updateBowStrings(0);
    return group;
  }

  private updateBowStrings(pull: number): void {
    const clampedPull = Math.max(0, Math.min(1, pull));
    const upper = this.upperStringMesh;
    const lower = this.lowerStringMesh;
    if (!upper || !lower) return;

    if (this.variantId === 'crossbow') {
      const tipX = 0.28;
      const tipZ = 0.48 - clampedPull * 0.03;
      const nockZ = 0.34 - clampedPull * 0.19;
      const dz = tipZ - nockZ;
      const halfLen = Math.hypot(tipX, dz);
      const yawAngle = Math.atan2(dz, tipX);

      // Rotate left/right string arms in XZ plane
      upper.rotation.set(0, -yawAngle, Math.PI * 0.5);
      upper.position.set(tipX * 0.5, 0.025, (tipZ + nockZ) * 0.5);
      upper.scale.set(1, halfLen, 1);

      lower.rotation.set(0, yawAngle, Math.PI * 0.5);
      lower.position.set(-tipX * 0.5, 0.025, (tipZ + nockZ) * 0.5);
      lower.scale.set(1, halfLen, 1);

      if (this.bowStaveMesh) {
        this.bowStaveMesh.scale.set(1 - clampedPull * 0.04, 1, 1 + clampedPull * 0.2);
      }
      if (this.nockedArrowGroup) {
        this.nockedArrowGroup.position.set(0, 0.045, nockZ + 0.26);
      }
      return;
    }

    // Standard bow: tips start at y = ±0.433, z = -0.156 and flex cleanly around grip at (0, 0, 0)
    const tipY = 0.433 * (1 - clampedPull * 0.038);
    const tipZ = -0.156 * (1 + clampedPull * 0.12);
    const nockZ = tipZ - clampedPull * 0.12;
    const dz = tipZ - nockZ;
    const halfLen = Math.hypot(tipY, dz);
    const tiltX = Math.atan2(dz, tipY);

    upper.rotation.set(tiltX, 0, 0);
    upper.position.set(0, tipY * 0.5, (tipZ + nockZ) * 0.5);
    upper.scale.set(1, halfLen, 1);

    lower.rotation.set(-tiltX, 0, 0);
    lower.position.set(0, -tipY * 0.5, (tipZ + nockZ) * 0.5);
    lower.scale.set(1, halfLen, 1);

    if (this.bowStaveMesh) {
      this.bowStaveMesh.scale.set(1, 1 - clampedPull * 0.038, 1 + clampedPull * 0.12);
    }
    if (this.nockedArrowGroup) {
      // Arrow shaft length is 0.62 (tail at local z = -0.31), so tail sits right on string nock
      this.nockedArrowGroup.position.set(0.025, 0.02, nockZ + 0.31);
    }
  }

  private updateBowRigPose(dt: number): void {
    if (!this.bowRigPivot) return;
    if (this.variantId === 'crossbow') {
      this.bowRigPivot.rotation.x = this.bowDrawActive ? Math.PI * 0.48 : 0;
      return;
    }
    const targetBlend = this.bowDrawActive ? 1 : 0;
    const dampRate = this.bowDrawActive ? 16 : 11;
    this.bowAimBlend = THREE.MathUtils.damp(this.bowAimBlend, targetBlend, dampRate, dt);
    if (Math.abs(this.bowAimBlend - targetBlend) < 0.001) {
      this.bowAimBlend = targetBlend;
    }
    // Smoothly align bow from relaxed upright carry (arm rx = -0.18) to upright forward aim
    // (canceling bodyPivot.rotation.y = -0.32 and rightArmPivot.rotation.z = -0.36 via ZXY order)
    this.bowRigPivot.rotation.set(
      THREE.MathUtils.lerp(0.18, Math.PI * 0.5, this.bowAimBlend),
      THREE.MathUtils.lerp(0, 0.32, this.bowAimBlend),
      THREE.MathUtils.lerp(0, 0.36, this.bowAimBlend),
    );
  }

  public setDrawState(active: boolean, chargeFactor: number, dt?: number): void {
    this.bowDrawActive = active;
    const pull = active ? 0.12 + 0.88 * Math.max(0, Math.min(1, chargeFactor)) : 0;
    if (this.variantId === 'crossbow') {
      if (this.bowRigPivot) {
        this.bowRigPivot.rotation.x = active ? Math.PI * 0.48 : 0;
      }
    } else if (typeof dt === 'number' && dt > 0) {
      this.updateBowRigPose(dt);
    }
    if (this.nockedArrowGroup) {
      this.nockedArrowGroup.visible = active;
    }
    this.updateBowStrings(pull);
  }

  public getNockWorldPosition(out: THREE.Vector3): boolean {
    if (!this.viewMesh || !this.nockAnchorObj || !this.viewMesh.parent) {
      return false;
    }
    this.viewMesh.updateWorldMatrix(true, false);
    this.nockAnchorObj.getWorldPosition(out);
    return true;
  }

  public updateTrajectoryPreview(
    scene: THREE.Scene,
    launchOrigin: THREE.Vector3,
    initialVel: THREE.Vector3,
    gravity: number,
    chargeFactor: number,
    queryCollidersNear: ((x: number, z: number) => WorldCollider[]) | undefined,
    visible: boolean,
  ): void {
    this.projectiles.updateTrajectoryPreview(
      scene,
      launchOrigin,
      initialVel,
      gravity,
      chargeFactor,
      queryCollidersNear,
      visible,
    );
  }

  public hideTrajectoryPreview(): void {
    this.projectiles.hideTrajectoryPreview();
  }

  public executeHit(ctx: WeaponAttackContext): void {
    const hasNock = this.getNockWorldPosition(_nockLocal);
    this.projectiles.fireProjectile(ctx, hasNock ? _nockLocal : undefined);
  }

  public override update(dt: number, ctx: WeaponAttackContext): void {
    this.updateBowRigPose(dt);
    this.projectiles.updateProjectiles(dt, ctx);
  }

  public static intersectSegmentColliders(
    prevPos: THREE.Vector3,
    nextPos: THREE.Vector3,
    colliders: WorldCollider[],
    padding: number,
    outHit: THREE.Vector3,
  ): number | null {
    const res = BowWeapon.intersectSegmentCollidersWithKind(
      prevPos,
      nextPos,
      colliders,
      padding,
      outHit,
    );
    return res ? res.t : null;
  }

  public static intersectSegmentCollidersWithKind(
    prevPos: THREE.Vector3,
    nextPos: THREE.Vector3,
    colliders: WorldCollider[],
    padding: number,
    outHit: THREE.Vector3,
  ): { t: number; kind: WorldCollider['kind']; tag?: string } | null {
    return intersectSegmentCollidersHelper(prevPos, nextPos, colliders, padding, outHit);
  }

  public override dispose(): void {
    this.projectiles.dispose();
    super.dispose();
  }
}
