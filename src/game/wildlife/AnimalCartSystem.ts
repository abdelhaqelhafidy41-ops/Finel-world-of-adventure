import * as THREE from 'three';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import { sampleWalkableBridgeHeight } from '../world/BridgeSystem';
import type { CartSizeClass } from './wildlifeTypes';
import type { UnifiedPlayerInput, WorldCollider } from '../types';
import type { Animal, AnimalPackSlot } from './Animal';
import { getAnimalDefinition } from './AnimalDefinitions';
import { stepAnimalStamina } from './AnimalStaminaSystem';
import { computeCargoWeightKg } from './AnimalCargoHelper';
import type { WildlifeManager } from './WildlifeManager';

export type CartSeatRole = 'driver' | 'passenger';

export interface CartSeatLayout {
  seatIndex: number;
  role: CartSeatRole;
  localX: number;
  localY: number;
  localZ: number;
  localYaw: number;
  straddleAngle: number;
  hipPitch: number;
  spineLean: number;
  cameraEyeLift: number;
  cameraDistanceFactor: number;
}

export interface CartSpec {
  sizeClass: CartSizeClass;
  itemId: string;
  name: string;
  nameAr: string;
  minPullers: number;
  maxPullers: number;
  requiredAnimalCount: number;
  seatCapacity: number;
  driverSeat: number;
  passengerSeats: number[];
  seatLayouts: CartSeatLayout[];
  maxWeightKg: number;
  cargoSlots: number;
  wheelRadius: number;
  axleHalfWidth: number;
  bedLength: number;
  bedWidth: number;
  hitchDistance: number;
}

function createFourSeatLayouts(
  sizeClass: CartSizeClass,
  wheelRadius: number,
  bedLength: number,
  bedWidth: number,
): CartSeatLayout[] {
  const bedY = wheelRadius + 0.1;
  const wallH = sizeClass === 'large' ? 0.62 : sizeClass === 'medium' ? 0.52 : 0.42;
  const frontSeatY = bedY + wallH * 0.72 - 0.58;
  const rearSeatY = bedY + wallH * 0.48 - 0.58;
  const frontZ = sizeClass === 'small' ? bedLength * 0.37 : bedLength * 0.36;
  const rearZ = sizeClass === 'small' ? -bedLength * 0.23 : -bedLength * 0.21;
  const latX =
    sizeClass === 'large'
      ? Math.min(0.38, bedWidth * 0.23)
      : sizeClass === 'medium'
        ? Math.min(0.31, bedWidth * 0.225)
        : Math.min(0.23, bedWidth * 0.215);
  const distFactor = sizeClass === 'large' ? 1.45 : sizeClass === 'medium' ? 1.32 : 1.2;

  return [
    {
      seatIndex: 0,
      role: 'driver',
      localX: latX,
      localY: frontSeatY,
      localZ: frontZ,
      localYaw: 0,
      straddleAngle: 0.14,
      hipPitch: 0.92,
      spineLean: 0.06,
      cameraEyeLift: 0.55,
      cameraDistanceFactor: distFactor,
    },
    {
      seatIndex: 1,
      role: 'passenger',
      localX: -latX,
      localY: frontSeatY,
      localZ: frontZ,
      localYaw: 0,
      straddleAngle: 0.12,
      hipPitch: 0.94,
      spineLean: 0.02,
      cameraEyeLift: 0.55,
      cameraDistanceFactor: distFactor,
    },
    {
      seatIndex: 2,
      role: 'passenger',
      localX: latX,
      localY: rearSeatY,
      localZ: rearZ,
      localYaw: 0,
      straddleAngle: 0.12,
      hipPitch: 0.95,
      spineLean: 0.0,
      cameraEyeLift: 0.5,
      cameraDistanceFactor: distFactor,
    },
    {
      seatIndex: 3,
      role: 'passenger',
      localX: -latX,
      localY: rearSeatY,
      localZ: rearZ,
      localYaw: 0,
      straddleAngle: 0.12,
      hipPitch: 0.95,
      spineLean: 0.0,
      cameraEyeLift: 0.5,
      cameraDistanceFactor: distFactor,
    },
  ];
}

export const CART_SPECS: Record<CartSizeClass, CartSpec> = {
  small: {
    sizeClass: 'small',
    itemId: 'small-cart',
    name: 'Small Hand & Pack Cart',
    nameAr: 'عربة نقل صغيرة',
    minPullers: 1,
    maxPullers: 1,
    requiredAnimalCount: 1,
    seatCapacity: 4,
    driverSeat: 0,
    passengerSeats: [1, 2, 3],
    seatLayouts: createFourSeatLayouts('small', 0.42, 1.55, 1.08),
    maxWeightKg: 60,
    cargoSlots: 8,
    wheelRadius: 0.42,
    axleHalfWidth: 0.72,
    bedLength: 1.55,
    bedWidth: 1.08,
    hitchDistance: 1.9,
  },
  medium: {
    sizeClass: 'medium',
    itemId: 'medium-cart',
    name: 'Medium Timber Cart',
    nameAr: 'عربة خشبية متوسطة',
    minPullers: 1,
    maxPullers: 2,
    requiredAnimalCount: 1,
    seatCapacity: 4,
    driverSeat: 0,
    passengerSeats: [1, 2, 3],
    seatLayouts: createFourSeatLayouts('medium', 0.54, 2.25, 1.38),
    maxWeightKg: 160,
    cargoSlots: 16,
    wheelRadius: 0.54,
    axleHalfWidth: 0.92,
    bedLength: 2.25,
    bedWidth: 1.38,
    hitchDistance: 2.35,
  },
  large: {
    sizeClass: 'large',
    itemId: 'large-wagon',
    name: 'Heavy Expedition Wagon',
    nameAr: 'عربة رحلات ثقيلة',
    minPullers: 2,
    maxPullers: 4,
    requiredAnimalCount: 2,
    seatCapacity: 4,
    driverSeat: 0,
    passengerSeats: [1, 2, 3],
    seatLayouts: createFourSeatLayouts('large', 0.62, 3.15, 1.65),
    maxWeightKg: 340,
    cargoSlots: 24,
    wheelRadius: 0.62,
    axleHalfWidth: 1.08,
    bedLength: 3.15,
    bedWidth: 1.65,
    hitchDistance: 2.75,
  },
};

export function getCartSpec(sizeClass: CartSizeClass): CartSpec {
  return CART_SPECS[sizeClass];
}

export interface WorldCartEntity {
  id: string;
  sizeClass: CartSizeClass;
  ownerPlayerId: string | null;
  driverPlayerId: string | null;
  seatAssignments: Array<string | null>;
  hitchedAnimalIds: string[];
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  wheelAngle: number;
  speed: number;
  inventory: Array<AnimalPackSlot | null>;
  meshGroup: THREE.Group;
  wheelPivots: THREE.Group[];
  shaftGroup: THREE.Group;
  remoteTargetPos?: THREE.Vector3;
  remoteTargetYaw?: number;
  remoteTargetPitch?: number;
  remoteTargetSpeed?: number;
  hasRemoteTarget?: boolean;
}

export interface CartDriverSeatPose {
  seatIndex: number;
  role: CartSeatRole;
  seatX: number;
  seatY: number;
  seatZ: number;
  seatYaw: number;
  speed: number;
  sprinting: boolean;
  inWater: boolean;
  grounded: boolean;
  straddleAngle: number;
  hipPitch: number;
  spineLean: number;
  cameraEyeLift: number;
  cameraDistanceFactor: number;
}

export interface CartEnterResult {
  ok: boolean;
  seatIndex: number;
  role: CartSeatRole;
  reason?:
    | 'not_found'
    | 'no_pullers'
    | 'cart_full'
    | 'seat_unavailable'
    | 'already_in_cart';
}

export interface CartExitResult {
  cart: WorldCartEntity;
  exitPos: THREE.Vector3;
  prevSeatIndex: number;
  promotedDriverId: string | null;
}

export interface CartSystemCallbacks {
  queryCollidersNear: (x: number, z: number) => WorldCollider[];
  getCategory?: (itemId: string) => string | undefined;
  onCartRollStep?: (cart: WorldCartEntity, sprinting: boolean) => void;
}

const _hitchWorld = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _seatVec = new THREE.Vector3();
const _seatEuler = new THREE.Euler(0, 0, 0, 'YXZ');

export function getCartSeatAssignmentsList(cart: WorldCartEntity): Array<{
  seatIndex: number;
  playerId: string;
  role: CartSeatRole;
}> {
  const out: Array<{ seatIndex: number; playerId: string; role: CartSeatRole }> = [];
  for (let i = 0; i < cart.seatAssignments.length; i++) {
    const pid = cart.seatAssignments[i];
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

export function getCartPlayerSeatIndex(cart: WorldCartEntity, playerId: string): number {
  if (!playerId) return -1;
  return cart.seatAssignments.indexOf(playerId);
}

export function getCartDriverPlayerId(cart: WorldCartEntity): string | null {
  return cart.seatAssignments[0] ?? cart.driverPlayerId ?? null;
}

export function getCartPassengerPlayerIds(cart: WorldCartEntity): string[] {
  const out: string[] = [];
  for (let i = 1; i < cart.seatAssignments.length; i++) {
    const pid = cart.seatAssignments[i];
    if (pid) out.push(pid);
  }
  return out;
}

export function getCartOccupiedSeatCount(cart: WorldCartEntity): number {
  let count = 0;
  for (let i = 0; i < cart.seatAssignments.length; i++) {
    if (cart.seatAssignments[i]) count++;
  }
  return count;
}

export function isCartFull(cart: WorldCartEntity): boolean {
  const spec = CART_SPECS[cart.sizeClass];
  return getCartOccupiedSeatCount(cart) >= spec.seatCapacity;
}

export function computeCartSeatWorldPose(
  cart: WorldCartEntity,
  seatIndex: number,
  out?: THREE.Vector3,
): { position: THREE.Vector3; yaw: number; layout: CartSeatLayout } {
  const spec = CART_SPECS[cart.sizeClass];
  const clampedIdx = Math.max(0, Math.min(spec.seatLayouts.length - 1, seatIndex));
  const layout = spec.seatLayouts[clampedIdx] ?? spec.seatLayouts[0];
  const target = out ?? new THREE.Vector3();

  // Rotate bench anchor in cart local frame so pitched slopes align cleanly, then apply pelvis root offset
  _seatVec.set(layout.localX, layout.localY + 0.58, layout.localZ);
  _seatEuler.set(cart.pitch, cart.yaw, 0, 'YXZ');
  _seatVec.applyEuler(_seatEuler);

  target.set(
    cart.position.x + _seatVec.x,
    cart.position.y + _seatVec.y - 0.58,
    cart.position.z + _seatVec.z,
  );
  return {
    position: target,
    yaw: normalizeAngle(cart.yaw + layout.localYaw),
    layout,
  };
}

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

function buildSpokedWheel(radius: number, woodMat: THREE.Material, ironMat: THREE.Material): THREE.Group {
  const wheel = new THREE.Group();
  const rimGeo = new THREE.TorusGeometry(radius, 0.055, 8, 22);
  rimGeo.rotateY(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, woodMat);
  rimMesh.castShadow = true;
  wheel.add(rimMesh);

  const tireGeo = new THREE.TorusGeometry(radius + 0.048, 0.018, 6, 22);
  tireGeo.rotateY(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, ironMat);
  wheel.add(tireMesh);

  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, ironMat));

  const spokeGeo = new THREE.BoxGeometry(0.04, radius * 1.88, 0.055);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(spokeGeo, woodMat);
    spoke.rotation.x = (i * Math.PI) / 4;
    wheel.add(spoke);
  }
  return wheel;
}

function buildCartMesh(sizeClass: CartSizeClass): {
  group: THREE.Group;
  wheels: THREE.Group[];
  shafts: THREE.Group;
} {
  const spec = CART_SPECS[sizeClass];
  const group = new THREE.Group();
  group.name = `WorldCart_${sizeClass}`;

  const oakMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.86, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c3b22, roughness: 0.88, metalness: 0.05 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x383c42, roughness: 0.52, metalness: 0.72 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.92, metalness: 0.02 });

  const bedY = spec.wheelRadius + 0.1;

  // Bed deck
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth, 0.1, spec.bedLength),
    oakMat,
  );
  bed.position.y = bedY;
  bed.castShadow = true;
  bed.receiveShadow = true;
  group.add(bed);

  // Side walls (slatted rail + uprights)
  const wallH = sizeClass === 'large' ? 0.62 : sizeClass === 'medium' ? 0.52 : 0.42;
  const sideGeo = new THREE.BoxGeometry(0.08, wallH, spec.bedLength);
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(sideGeo, trimMat);
    wall.position.set(s * (spec.bedWidth * 0.5 - 0.04), bedY + wallH * 0.5, 0);
    wall.castShadow = true;
    group.add(wall);
  }

  // Front board & driver/front-passenger bench seat (+Z is forward toward pulling animals)
  const frontBoard = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth, wallH * 0.9, 0.08),
    trimMat,
  );
  frontBoard.position.set(0, bedY + wallH * 0.45, spec.bedLength * 0.5 - 0.04);
  frontBoard.castShadow = true;
  group.add(frontBoard);

  const frontBenchZ = sizeClass === 'small' ? spec.bedLength * 0.37 : spec.bedLength * 0.36;
  const benchSeat = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth * 0.88, 0.1, 0.36),
    oakMat,
  );
  benchSeat.position.set(0, bedY + wallH * 0.72, frontBenchZ);
  benchSeat.castShadow = true;
  group.add(benchSeat);

  // Rear passenger bench (supports Seats 2 & 3)
  const rearBenchZ = sizeClass === 'small' ? -spec.bedLength * 0.23 : -spec.bedLength * 0.21;
  const rearBenchSeat = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth * 0.86, 0.09, 0.34),
    oakMat,
  );
  rearBenchSeat.position.set(0, bedY + wallH * 0.48, rearBenchZ);
  rearBenchSeat.castShadow = true;
  group.add(rearBenchSeat);

  // Rear tailgate (lowered plank)
  const tailBoard = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth - 0.08, wallH * 0.62, 0.07),
    trimMat,
  );
  tailBoard.position.set(0, bedY + wallH * 0.31, -spec.bedLength * 0.5 + 0.04);
  group.add(tailBoard);

  // Optional covered canopy bows for Large Wagon
  if (sizeClass === 'large') {
    const hoopGeo = new THREE.TorusGeometry(spec.bedWidth * 0.52, 0.032, 6, 16, Math.PI);
    for (const hz of [-0.95, 0, 0.85]) {
      const hoop = new THREE.Mesh(hoopGeo, trimMat);
      hoop.position.set(0, bedY + wallH, hz);
      group.add(hoop);
    }
    const canopyGeo = new THREE.CylinderGeometry(
      spec.bedWidth * 0.52,
      spec.bedWidth * 0.52,
      spec.bedLength * 0.72,
      14,
      1,
      true,
      -Math.PI * 0.5,
      Math.PI,
    );
    canopyGeo.rotateX(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, clothMat);
    canopy.position.set(0, bedY + wallH, -0.1);
    canopy.castShadow = true;
    group.add(canopy);
  }

  // Axle(s) & Spoked Wheels
  const wheels: THREE.Group[] = [];
  const zAxles = sizeClass === 'large' ? [-spec.bedLength * 0.3, spec.bedLength * 0.3] : [0];
  for (const za of zAxles) {
    const axle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, spec.axleHalfWidth * 2, 8),
      ironMat,
    );
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, spec.wheelRadius, za);
    group.add(axle);

    for (const sx of [-1, 1]) {
      const wheel = buildSpokedWheel(spec.wheelRadius, oakMat, ironMat);
      wheel.position.set(sx * spec.axleHalfWidth, spec.wheelRadius, za);
      group.add(wheel);
      wheels.push(wheel);
    }
  }

  // Double hitch shafts extending forward (+Z)
  const shafts = new THREE.Group();
  shafts.position.set(0, bedY + 0.06, spec.bedLength * 0.5);
  const shaftLen = Math.max(1.15, spec.hitchDistance - spec.bedLength * 0.45);
  const shaftGeo = new THREE.BoxGeometry(0.065, 0.065, shaftLen);
  const shaftOffset = sizeClass === 'small' ? 0.36 : 0.48;
  for (const sx of [-1, 1]) {
    const pole = new THREE.Mesh(shaftGeo, trimMat);
    pole.position.set(sx * shaftOffset, 0.08, shaftLen * 0.5);
    pole.castShadow = true;
    shafts.add(pole);
  }
  const crossbar = new THREE.Mesh(
    new THREE.BoxGeometry(shaftOffset * 2.2, 0.06, 0.08),
    ironMat,
  );
  crossbar.position.set(0, 0.08, shaftLen * 0.88);
  shafts.add(crossbar);
  group.add(shafts);

  return { group, wheels, shafts };
}

export class AnimalCartSystem {
  private readonly scene: THREE.Scene;
  private readonly wildlife: WildlifeManager;
  private readonly callbacks: CartSystemCallbacks;
  private readonly carts: WorldCartEntity[] = [];
  private cartRollAccum = 0;

  constructor(
    scene: THREE.Scene,
    wildlife: WildlifeManager,
    callbacks: CartSystemCallbacks,
  ) {
    this.scene = scene;
    this.wildlife = wildlife;
    this.callbacks = callbacks;
  }

  public getCarts(): readonly WorldCartEntity[] {
    return this.carts;
  }

  public getCartById(cartId: string): WorldCartEntity | undefined {
    for (let i = 0; i < this.carts.length; i++) {
      if (this.carts[i].id === cartId) return this.carts[i];
    }
    return undefined;
  }

  public getActiveDrivenCart(localPlayerId: string): WorldCartEntity | null {
    for (let i = 0; i < this.carts.length; i++) {
      const cart = this.carts[i];
      if (cart.seatAssignments[0] === localPlayerId || cart.driverPlayerId === localPlayerId) {
        return cart;
      }
    }
    return null;
  }

  public getActiveSeatedCart(
    localPlayerId: string,
  ): { cart: WorldCartEntity; seatIndex: number; role: CartSeatRole } | null {
    for (let i = 0; i < this.carts.length; i++) {
      const cart = this.carts[i];
      const idx = cart.seatAssignments.indexOf(localPlayerId);
      if (idx !== -1) {
        return {
          cart,
          seatIndex: idx,
          role: idx === 0 ? 'driver' : 'passenger',
        };
      }
    }
    return null;
  }

  public findNearestCart(pos: THREE.Vector3, maxDist = 4.2): WorldCartEntity | null {
    let best: WorldCartEntity | null = null;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < this.carts.length; i++) {
      const c = this.carts[i];
      const dx = c.position.x - pos.x;
      const dz = c.position.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    }
    return best;
  }

  public spawnCart(opts: {
    id?: string;
    sizeClass: CartSizeClass;
    x: number;
    y?: number;
    z: number;
    yaw: number;
    ownerPlayerId: string | null;
    hitchedAnimalIds?: string[];
    inventory?: Array<AnimalPackSlot | null>;
  }): WorldCartEntity {
    const spec = CART_SPECS[opts.sizeClass];
    const id = opts.id ?? `cart-${opts.sizeClass}-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`;
    const existing = this.getCartById(id);
    if (existing) return existing;

    const gY = groundHeightAt(opts.x, opts.z);
    const bY = sampleWalkableBridgeHeight(
      opts.x,
      opts.z,
      gY,
      this.callbacks.queryCollidersNear(opts.x, opts.z),
    );
    const y = opts.y !== undefined && Number.isFinite(opts.y) ? opts.y : bY !== null ? Math.max(gY, bY) : gY;

    const built = buildCartMesh(opts.sizeClass);
    built.group.position.set(opts.x, y, opts.z);
    built.group.rotation.y = opts.yaw;
    this.scene.add(built.group);

    const inventory = new Array<AnimalPackSlot | null>(spec.cargoSlots).fill(null);
    if (Array.isArray(opts.inventory)) {
      for (let i = 0; i < inventory.length; i++) {
        const sl = opts.inventory[i];
        inventory[i] = sl && sl.itemId && sl.quantity > 0 ? { itemId: sl.itemId, quantity: sl.quantity } : null;
      }
    }

    const cart: WorldCartEntity = {
      id,
      sizeClass: opts.sizeClass,
      ownerPlayerId: opts.ownerPlayerId,
      driverPlayerId: null,
      seatAssignments: new Array<string | null>(spec.seatCapacity).fill(null),
      hitchedAnimalIds: [...(opts.hitchedAnimalIds ?? [])],
      position: new THREE.Vector3(opts.x, y, opts.z),
      yaw: opts.yaw,
      pitch: 0,
      roll: 0,
      wheelAngle: 0,
      speed: 0,
      inventory,
      meshGroup: built.group,
      wheelPivots: built.wheels,
      shaftGroup: built.shafts,
    };

    // Re-bind any restored hitched animal references
    for (const aId of cart.hitchedAnimalIds) {
      const a = this.wildlife.getAnimalById(aId);
      if (a && !a.isDead) {
        a.cartId = cart.id;
        a.hasHarness = true;
        a.behaviorState = 'pulling_cart';
        a.syncEquipmentToRig();
      }
    }

    this.carts.push(cart);
    return cart;
  }

  public hitchAnimal(
    cartId: string,
    animal: Animal,
    localPlayerId: string,
  ): { ok: boolean; reason?: string } {
    const cart = this.getCartById(cartId);
    if (!cart) return { ok: false, reason: 'cart_not_found' };
    if (animal.isDead) return { ok: false, reason: 'dead' };
    if (animal.ageStage === 'young') return { ok: false, reason: 'young' };
    if (!animal.hasCapability('cartPulling')) return { ok: false, reason: 'cannot_pull' };
    if (animal.getOccupiedSeatCount() > 0) return { ok: false, reason: 'mounted' };
    if (animal.cartId && animal.cartId !== cart.id) return { ok: false, reason: 'already_hitched' };

    const def = getAnimalDefinition(animal.species);
    if (!def.cartCompatibility.includes(cart.sizeClass)) {
      return { ok: false, reason: 'incompatible_cart_size' };
    }
    if (!def.defaultDomestic && animal.ownershipState === 'wild') {
      return { ok: false, reason: 'not_tamed' };
    }

    const spec = CART_SPECS[cart.sizeClass];
    if (cart.hitchedAnimalIds.includes(animal.id)) {
      return { ok: true };
    }
    if (cart.hitchedAnimalIds.length >= spec.maxPullers) {
      return { ok: false, reason: 'cart_full' };
    }

    if (animal.ownershipState === 'wild') {
      animal.ownershipState = 'tamed';
      animal.ownerPlayerId = localPlayerId;
    }
    animal.leaderPlayerId = null;
    animal.cartId = cart.id;
    animal.hasHarness = true;
    animal.behaviorState = 'pulling_cart';
    animal.blackboard.hasTarget = false;
    animal.syncEquipmentToRig();
    cart.hitchedAnimalIds.push(animal.id);

    // Position the animal cleanly in front of the shafts if very far off
    const teamIdx = cart.hitchedAnimalIds.length - 1;
    const teamLen = cart.hitchedAnimalIds.length;
    this.placePullerAtHitch(cart, animal, teamIdx, teamLen);
    return { ok: true };
  }

  public unhitchAnimal(cartId: string, animalId: string): boolean {
    const cart = this.getCartById(cartId);
    if (!cart) return false;
    const idx = cart.hitchedAnimalIds.indexOf(animalId);
    if (idx === -1) return false;
    cart.hitchedAnimalIds.splice(idx, 1);

    const animal = this.wildlife.getAnimalById(animalId);
    if (animal) {
      animal.cartId = null;
      animal.hasHarness = false;
      animal.behaviorState = 'idle';
      animal.velocity.set(0, 0, 0);
      animal.turnRate = 0;
      animal.syncEquipmentToRig();
    }
    return true;
  }

  public unhitchAllFromCart(cartId: string): void {
    const cart = this.getCartById(cartId);
    if (!cart) return;
    for (const id of [...cart.hitchedAnimalIds]) {
      this.unhitchAnimal(cartId, id);
    }
  }

  public packCartToItem(cartId: string): { ok: boolean; itemId?: string; reason?: string } {
    const cart = this.getCartById(cartId);
    if (!cart) return { ok: false, reason: 'not_found' };
    const hasCargo = cart.inventory.some((s) => s !== null && s.quantity > 0);
    if (hasCargo) return { ok: false, reason: 'cargo_not_empty' };
    if (getCartOccupiedSeatCount(cart) > 0) return { ok: false, reason: 'has_driver' };

    this.unhitchAllFromCart(cartId);
    const idx = this.carts.indexOf(cart);
    if (idx !== -1) this.carts.splice(idx, 1);
    cart.meshGroup.removeFromParent();
    this.disposeCartGroup(cart.meshGroup);
    return { ok: true, itemId: CART_SPECS[cart.sizeClass].itemId };
  }

  public getCartLoadFraction(cart: WorldCartEntity): number {
    const spec = CART_SPECS[cart.sizeClass];
    const kg = computeCargoWeightKg(cart.inventory, this.callbacks.getCategory);
    return Math.min(1, kg / Math.max(1, spec.maxWeightKg));
  }

  public getCartWeightKg(cart: WorldCartEntity): number {
    return computeCargoWeightKg(cart.inventory, this.callbacks.getCategory);
  }

  public canEnterCart(cart: WorldCartEntity | undefined, playerId: string): CartEnterResult {
    if (!cart) {
      return { ok: false, seatIndex: -1, role: 'passenger', reason: 'not_found' };
    }
    if (cart.hitchedAnimalIds.length === 0) {
      return { ok: false, seatIndex: -1, role: 'passenger', reason: 'no_pullers' };
    }
    const existing = cart.seatAssignments.indexOf(playerId);
    if (existing !== -1) {
      return {
        ok: false,
        seatIndex: existing,
        role: existing === 0 ? 'driver' : 'passenger',
        reason: 'already_in_cart',
      };
    }
    if (isCartFull(cart)) {
      return { ok: false, seatIndex: -1, role: 'passenger', reason: 'cart_full' };
    }
    const spec = CART_SPECS[cart.sizeClass];
    for (let i = 0; i < spec.seatCapacity; i++) {
      if (!cart.seatAssignments[i]) {
        return {
          ok: true,
          seatIndex: i,
          role: i === 0 ? 'driver' : 'passenger',
        };
      }
    }
    return { ok: false, seatIndex: -1, role: 'passenger', reason: 'cart_full' };
  }

  public enterSeat(
    cartId: string,
    playerId: string,
    forcedSeatIndex?: number,
  ): CartEnterResult {
    const cart = this.getCartById(cartId);
    if (!cart) {
      return { ok: false, seatIndex: -1, role: 'passenger', reason: 'not_found' };
    }
    if (cart.hitchedAnimalIds.length === 0) {
      return { ok: false, seatIndex: -1, role: 'passenger', reason: 'no_pullers' };
    }

    const spec = CART_SPECS[cart.sizeClass];
    while (cart.seatAssignments.length < spec.seatCapacity) {
      cart.seatAssignments.push(null);
    }

    // Remove player from any other cart first if changing carts
    for (const other of this.carts) {
      if (other.id === cart.id) continue;
      if (other.seatAssignments.includes(playerId)) {
        this.exitSeatFromCart(other, playerId);
      }
    }

    const existing = cart.seatAssignments.indexOf(playerId);
    if (existing !== -1) {
      if (forcedSeatIndex === undefined || existing === forcedSeatIndex) {
        cart.driverPlayerId = cart.seatAssignments[0] ?? null;
        return {
          ok: true,
          seatIndex: existing,
          role: existing === 0 ? 'driver' : 'passenger',
        };
      }
      cart.seatAssignments[existing] = null;
    }

    if (typeof forcedSeatIndex === 'number') {
      if (forcedSeatIndex < 0 || forcedSeatIndex >= spec.seatCapacity) {
        return { ok: false, seatIndex: -1, role: 'passenger', reason: 'seat_unavailable' };
      }
      const occupant = cart.seatAssignments[forcedSeatIndex];
      if (occupant && occupant !== playerId) {
        return { ok: false, seatIndex: -1, role: 'passenger', reason: 'seat_unavailable' };
      }
      cart.seatAssignments[forcedSeatIndex] = playerId;
      cart.driverPlayerId = cart.seatAssignments[0] ?? null;
      if (forcedSeatIndex === 0) cart.hasRemoteTarget = false;
      return {
        ok: true,
        seatIndex: forcedSeatIndex,
        role: forcedSeatIndex === 0 ? 'driver' : 'passenger',
      };
    }

    for (let i = 0; i < spec.seatCapacity; i++) {
      if (!cart.seatAssignments[i]) {
        cart.seatAssignments[i] = playerId;
        cart.driverPlayerId = cart.seatAssignments[0] ?? null;
        if (i === 0) cart.hasRemoteTarget = false;
        return {
          ok: true,
          seatIndex: i,
          role: i === 0 ? 'driver' : 'passenger',
        };
      }
    }
    return { ok: false, seatIndex: -1, role: 'passenger', reason: 'cart_full' };
  }

  public enterDriverSeat(
    cartId: string,
    playerId: string,
  ): { ok: boolean; seatIndex?: number; role?: CartSeatRole; reason?: string } {
    return this.enterSeat(cartId, playerId, 0);
  }

  public applyAuthoritativeSeatList(
    cartId: string,
    assignments: Array<{ seatIndex: number; playerId: string }>,
    localPlayerId?: string,
  ): void {
    const cart = this.getCartById(cartId);
    if (!cart) return;
    const spec = CART_SPECS[cart.sizeClass];
    cart.seatAssignments = new Array<string | null>(spec.seatCapacity).fill(null);
    for (let i = 0; i < assignments.length; i++) {
      const a = assignments[i];
      if (!a || !a.playerId) continue;
      if (a.seatIndex >= 0 && a.seatIndex < spec.seatCapacity) {
        cart.seatAssignments[a.seatIndex] = a.playerId;
      }
    }
    cart.driverPlayerId = cart.seatAssignments[0] ?? null;
    if (localPlayerId && cart.driverPlayerId === localPlayerId) {
      cart.hasRemoteTarget = false;
    }
  }

  private computeSafeExitPosition(cart: WorldCartEntity, prevSeatIndex: number): THREE.Vector3 {
    const sideSign = prevSeatIndex % 2 === 1 ? 1 : -1;
    const rightX = Math.cos(cart.yaw);
    const rightZ = -Math.sin(cart.yaw);
    const sx = cart.position.x + rightX * 1.48 * sideSign;
    const sz = cart.position.z + rightZ * 1.48 * sideSign;
    const sg = groundHeightAt(sx, sz);
    const sb = sampleWalkableBridgeHeight(
      sx,
      sz,
      cart.position.y,
      this.callbacks.queryCollidersNear(sx, sz),
    );
    return new THREE.Vector3(sx, sb !== null ? Math.max(sg, sb) : sg, sz);
  }

  private exitSeatFromCart(cart: WorldCartEntity, playerId: string): CartExitResult | null {
    const idx = cart.seatAssignments.indexOf(playerId);
    if (idx === -1) return null;
    cart.seatAssignments[idx] = null;
    let promotedDriverId: string | null = null;
    if (idx === 0) {
      for (let i = 1; i < cart.seatAssignments.length; i++) {
        const cand = cart.seatAssignments[i];
        if (cand) {
          cart.seatAssignments[0] = cand;
          cart.seatAssignments[i] = null;
          promotedDriverId = cand;
          break;
        }
      }
    }
    cart.driverPlayerId = cart.seatAssignments[0] ?? null;
    if (!cart.driverPlayerId) {
      cart.speed = 0;
    }
    return {
      cart,
      exitPos: this.computeSafeExitPosition(cart, idx),
      prevSeatIndex: idx,
      promotedDriverId,
    };
  }

  public exitSeat(playerId: string): CartExitResult | null {
    const seated = this.getActiveSeatedCart(playerId);
    if (!seated) return null;
    return this.exitSeatFromCart(seated.cart, playerId);
  }

  public exitDriverSeat(playerId: string): THREE.Vector3 | null {
    const res = this.exitSeat(playerId);
    return res ? res.exitPos : null;
  }

  public applyRemoteCartSync(
    cartId: string,
    sync: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch?: number;
      speed?: number;
    },
  ): void {
    const cart = this.getCartById(cartId);
    if (!cart) return;
    if (!cart.remoteTargetPos) {
      cart.remoteTargetPos = new THREE.Vector3(sync.x, sync.y, sync.z);
    } else {
      cart.remoteTargetPos.set(sync.x, sync.y, sync.z);
    }
    cart.remoteTargetYaw = sync.yaw;
    cart.remoteTargetPitch = typeof sync.pitch === 'number' ? sync.pitch : cart.pitch;
    cart.remoteTargetSpeed = typeof sync.speed === 'number' ? sync.speed : 0;
    cart.hasRemoteTarget = true;
    const dist = cart.position.distanceTo(cart.remoteTargetPos);
    if (dist > 14) {
      cart.position.copy(cart.remoteTargetPos);
      cart.yaw = sync.yaw;
      cart.pitch = cart.remoteTargetPitch;
    }
  }

  private getPullerLateralAndRow(teamIdx: number, teamLen: number, spec: CartSpec): { lat: number; row: number } {
    const row = Math.floor(teamIdx / 2);
    const rowCount = Math.min(2, teamLen - row * 2);
    const col = teamIdx % 2;
    const lat = rowCount === 2 ? (col === 0 ? -0.68 : 0.68) : 0;
    return { lat, row: row * (spec.hitchDistance * 0.92) };
  }

  private placePullerAtHitch(cart: WorldCartEntity, animal: Animal, teamIdx: number, teamLen: number): void {
    const spec = CART_SPECS[cart.sizeClass];
    const { lat, row } = this.getPullerLateralAndRow(teamIdx, teamLen, spec);
    const fwdDist = spec.hitchDistance + row;
    const sinY = Math.sin(cart.yaw);
    const cosY = Math.cos(cart.yaw);
    const ax = cart.position.x + sinY * fwdDist + cosY * lat;
    const az = cart.position.z + cosY * fwdDist - sinY * lat;
    const ag = groundHeightAt(ax, az);
    const ab = sampleWalkableBridgeHeight(
      ax,
      az,
      cart.position.y,
      this.callbacks.queryCollidersNear(ax, az),
    );
    animal.position.set(ax, ab !== null ? Math.max(ag, ab) : ag, az);
    animal.yaw = cart.yaw;
  }

  public stepCartDriverAndTeams(
    dt: number,
    localPlayerId: string,
    input: UnifiedPlayerInput,
    cameraYaw: number,
  ): CartDriverSeatPose | null {
    const clampedDt = Math.min(0.08, Math.max(0.001, dt));
    let activeSeatPose: CartDriverSeatPose | null = null;

    for (let cIdx = 0; cIdx < this.carts.length; cIdx++) {
      const cart = this.carts[cIdx];
      // Prune dead animals automatically
      for (let h = cart.hitchedAnimalIds.length - 1; h >= 0; h--) {
        const a = this.wildlife.getAnimalById(cart.hitchedAnimalIds[h]);
        if (!a || a.isDead) {
          if (a) a.cartId = null;
          cart.hitchedAnimalIds.splice(h, 1);
        }
      }

      const spec = CART_SPECS[cart.sizeClass];
      const pullers: Animal[] = [];
      for (const id of cart.hitchedAnimalIds) {
        const a = this.wildlife.getAnimalById(id);
        if (a && !a.isDead) pullers.push(a);
      }

      const localSeatIdx = cart.seatAssignments.indexOf(localPlayerId);
      const isDrivenLocally = localSeatIdx === 0 && pullers.length > 0;
      const loadFraction = this.getCartLoadFraction(cart);
      let anySprint = false;
      let cDepth = Math.max(0, WATER_LEVEL - cart.position.y);

      if (isDrivenLocally) {
        cart.hasRemoteTarget = false;
        _forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        _right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
        _moveDir
          .set(0, 0, 0)
          .addScaledVector(_forward, input.moveY)
          .addScaledVector(_right, input.moveX);

        const analogMag = Math.min(1, _moveDir.length());
        const hasMove = analogMag > 0.05;
        if (hasMove) _moveDir.normalize();

        // Lead puller stamina & slowest team member determines effective cart speed
        let teamMinSpeed = Infinity;
        let teamTurnSpeed = Infinity;
        const canMove = pullers.length >= spec.minPullers || loadFraction < 0.7;

        const cartSlope = groundSlopeAt(cart.position.x, cart.position.z);
        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          const pg = groundHeightAt(puller.position.x, puller.position.z);
          const pb = sampleWalkableBridgeHeight(
            puller.position.x,
            puller.position.z,
            puller.position.y,
            this.callbacks.queryCollidersNear(puller.position.x, puller.position.z),
          );
          const pSurf = pb !== null ? Math.max(pg, pb) : pg;
          const inWater = puller.hasCapability('swimmable') && pSurf < WATER_LEVEL - 0.55;

          const mod = stepAnimalStamina({
            species: puller.species,
            staminaState: puller.staminaState,
            dt: clampedDt,
            isMoving: hasMove && canMove,
            wantsSprint: Boolean(input.sprint),
            isPullingCart: true,
            cartLoadFraction: loadFraction,
            packLoadFraction: 0,
            hasRider: false,
            inWater,
            slope: cartSlope,
            pullSupportCount: pullers.length,
          });
          teamMinSpeed = Math.min(teamMinSpeed, mod.effectiveSpeed);
          teamTurnSpeed = Math.min(teamTurnSpeed, mod.effectiveTurnSpeed);
          if (mod.canSprint) anySprint = true;
        }

        const teamSpeedCap = pullers.length < spec.minPullers ? 0.55 : 1.0;

        if (hasMove) {
          const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
          const diff = normalizeAngle(targetYaw - cart.yaw);
          const maxTurn = (Number.isFinite(teamTurnSpeed) ? teamTurnSpeed : 2.1) * clampedDt;
          const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, clampedDt * 5.2)));
          cart.yaw = normalizeAngle(cart.yaw + appliedTurn);

          const goalSpeed =
            (Number.isFinite(teamMinSpeed) ? teamMinSpeed : 5.5) *
            teamSpeedCap *
            analogMag *
            (Math.abs(diff) > 1.3 ? 0.45 : 1.0);
          cart.speed = THREE.MathUtils.damp(cart.speed, goalSpeed, 6.5, clampedDt);
        } else {
          cart.speed = THREE.MathUtils.damp(cart.speed, 0, 8.0, clampedDt);
          if (Math.abs(cart.speed) < 0.05) cart.speed = 0;
        }

        const fx = Math.sin(cart.yaw);
        const fz = Math.cos(cart.yaw);
        const candX = cart.position.x + fx * cart.speed * clampedDt;
        const candZ = cart.position.z + fz * cart.speed * clampedDt;
        const cg = groundHeightAt(candX, candZ);
        const cb = sampleWalkableBridgeHeight(
          candX,
          candZ,
          cart.position.y,
          this.callbacks.queryCollidersNear(candX, candZ),
        );
        const cSurf = cb !== null ? Math.max(cg, cb) : cg;
        const cSlope = cb !== null ? 0 : groundSlopeAt(candX, candZ);
        cDepth = Math.max(0, WATER_LEVEL - cSurf);

        if (cSlope <= 0.58 && cDepth < 1.15) {
          cart.position.x = candX;
          cart.position.z = candZ;
        } else {
          cart.speed *= 0.25;
        }

        // World boundary & obstacle collision for cart
        const dOrig = Math.hypot(cart.position.x, cart.position.z);
        if (dOrig > PLAYABLE_RADIUS - 3) {
          const r = (PLAYABLE_RADIUS - 3) / dOrig;
          cart.position.x *= r;
          cart.position.z *= r;
        }
        this.resolveCartColliders(cart);

        const postG = groundHeightAt(cart.position.x, cart.position.z);
        const postB = sampleWalkableBridgeHeight(
          cart.position.x,
          cart.position.z,
          cart.position.y,
          this.callbacks.queryCollidersNear(cart.position.x, cart.position.z),
        );
        const postSurf = postB !== null ? Math.max(postG, postB) : postG;
        cart.position.y = THREE.MathUtils.damp(cart.position.y, postSurf, 16, clampedDt);

        // Rotate wheels accurately by arc distance / wheel radius
        cart.wheelAngle += (cart.speed * clampedDt) / spec.wheelRadius;
        for (let w = 0; w < cart.wheelPivots.length; w++) {
          cart.wheelPivots[w].rotation.x = cart.wheelAngle;
        }

        // Audio roll cadence
        if (Math.abs(cart.speed) > 0.7) {
          this.cartRollAccum += Math.abs(cart.speed) * clampedDt;
          if (this.cartRollAccum >= 1.45) {
            this.cartRollAccum = 0;
            this.callbacks.onCartRollStep?.(cart, anySprint);
          }
        }

        // Keep pulling team positioned cleanly in harness shafts without clipping
        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          const { lat, row } = this.getPullerLateralAndRow(p, pullers.length, spec);
          const fwdDist = spec.hitchDistance + row;
          const sinY = Math.sin(cart.yaw);
          const cosY = Math.cos(cart.yaw);
          const tx = cart.position.x + sinY * fwdDist + cosY * lat;
          const tz = cart.position.z + cosY * fwdDist - sinY * lat;
          puller.position.x = THREE.MathUtils.damp(puller.position.x, tx, 18, clampedDt);
          puller.position.z = THREE.MathUtils.damp(puller.position.z, tz, 18, clampedDt);
          const ag = groundHeightAt(puller.position.x, puller.position.z);
          const ab = sampleWalkableBridgeHeight(
            puller.position.x,
            puller.position.z,
            puller.position.y,
            this.callbacks.queryCollidersNear(puller.position.x, puller.position.z),
          );
          puller.position.y = THREE.MathUtils.damp(
            puller.position.y,
            ab !== null ? Math.max(ag, ab) : ag,
            18,
            clampedDt,
          );
          puller.yaw = cart.yaw;
          puller.velocity.set(fx * cart.speed, 0, fz * cart.speed);
          puller.behaviorState = puller.staminaState.exhausted ? 'exhausted' : 'pulling_cart';
        }

        // Slope pitch & roll alignment
        const frontH = groundHeightAt(cart.position.x + fx * 0.9, cart.position.z + fz * 0.9);
        const backH = groundHeightAt(cart.position.x - fx * 0.9, cart.position.z - fz * 0.9);
        cart.pitch = THREE.MathUtils.damp(
          cart.pitch,
          THREE.MathUtils.clamp(Math.atan2(backH - frontH, 1.8), -0.35, 0.35),
          12,
          clampedDt,
        );
      } else if (cart.hasRemoteTarget && cart.remoteTargetPos) {
        // Remote Seat 0 driver interpolation (smoothly updates cart, wheels, pullers & passenger viewpoints)
        cart.position.x = THREE.MathUtils.damp(cart.position.x, cart.remoteTargetPos.x, 14, clampedDt);
        cart.position.y = THREE.MathUtils.damp(cart.position.y, cart.remoteTargetPos.y, 14, clampedDt);
        cart.position.z = THREE.MathUtils.damp(cart.position.z, cart.remoteTargetPos.z, 14, clampedDt);
        if (cart.remoteTargetYaw !== undefined) {
          cart.yaw = dampAngle(cart.yaw, cart.remoteTargetYaw, 14, clampedDt);
        }
        if (cart.remoteTargetPitch !== undefined) {
          cart.pitch = THREE.MathUtils.damp(cart.pitch, cart.remoteTargetPitch, 12, clampedDt);
        }
        cart.speed = THREE.MathUtils.damp(cart.speed, cart.remoteTargetSpeed ?? 0, 12, clampedDt);
        anySprint = Math.abs(cart.speed) > 6.5;

        cart.wheelAngle += (cart.speed * clampedDt) / spec.wheelRadius;
        for (let w = 0; w < cart.wheelPivots.length; w++) {
          cart.wheelPivots[w].rotation.x = cart.wheelAngle;
        }

        const fx = Math.sin(cart.yaw);
        const fz = Math.cos(cart.yaw);
        cDepth = Math.max(0, WATER_LEVEL - cart.position.y);
        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          const { lat, row } = this.getPullerLateralAndRow(p, pullers.length, spec);
          const fwdDist = spec.hitchDistance + row;
          const tx = cart.position.x + fx * fwdDist + Math.cos(cart.yaw) * lat;
          const tz = cart.position.z + fz * fwdDist - Math.sin(cart.yaw) * lat;
          puller.position.x = THREE.MathUtils.damp(puller.position.x, tx, 16, clampedDt);
          puller.position.z = THREE.MathUtils.damp(puller.position.z, tz, 16, clampedDt);
          const ag = groundHeightAt(puller.position.x, puller.position.z);
          puller.position.y = THREE.MathUtils.damp(puller.position.y, ag, 16, clampedDt);
          puller.yaw = cart.yaw;
          puller.velocity.set(fx * cart.speed, 0, fz * cart.speed);
          puller.behaviorState = 'pulling_cart';
        }
      } else {
        // Stationary cart still keeps its mesh and any hitched pullers aligned & resting
        cart.speed = THREE.MathUtils.damp(cart.speed, 0, 8, clampedDt);
        const fx = Math.sin(cart.yaw);
        const fz = Math.cos(cart.yaw);
        const frontH = groundHeightAt(cart.position.x + fx * 0.9, cart.position.z + fz * 0.9);
        const backH = groundHeightAt(cart.position.x - fx * 0.9, cart.position.z - fz * 0.9);
        cart.pitch = THREE.MathUtils.damp(
          cart.pitch,
          THREE.MathUtils.clamp(Math.atan2(backH - frontH, 1.8), -0.35, 0.35),
          10,
          clampedDt,
        );

        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          const { lat, row } = this.getPullerLateralAndRow(p, pullers.length, spec);
          const fwdDist = spec.hitchDistance + row;
          const tx = cart.position.x + fx * fwdDist + Math.cos(cart.yaw) * lat;
          const tz = cart.position.z + fz * fwdDist - Math.sin(cart.yaw) * lat;
          puller.position.x = THREE.MathUtils.damp(puller.position.x, tx, 14, clampedDt);
          puller.position.z = THREE.MathUtils.damp(puller.position.z, tz, 14, clampedDt);
          const ag = groundHeightAt(puller.position.x, puller.position.z);
          puller.position.y = THREE.MathUtils.damp(puller.position.y, ag, 14, clampedDt);
          puller.yaw = cart.yaw;
          puller.velocity.set(0, 0, 0);
          stepAnimalStamina({
            species: puller.species,
            staminaState: puller.staminaState,
            dt: clampedDt,
            isMoving: false,
            wantsSprint: false,
            isPullingCart: true,
            cartLoadFraction: loadFraction,
            packLoadFraction: 0,
            hasRider: false,
            inWater: false,
            slope: 0,
            pullSupportCount: pullers.length,
          });
        }
      }

      cart.meshGroup.position.copy(cart.position);
      cart.meshGroup.rotation.set(cart.pitch, cart.yaw, 0, 'YXZ');

      // Aim shafts mildly toward lead puller harness if rig is active
      if (pullers.length > 0 && pullers[0].rig) {
        pullers[0].rig.root.position.copy(pullers[0].position);
        pullers[0].rig.root.rotation.y = pullers[0].yaw;
        pullers[0].rig.getWorldHarnessAttachPoint(_hitchWorld);
        const hDy = _hitchWorld.y - (cart.position.y + spec.wheelRadius + 0.16);
        cart.shaftGroup.rotation.x = THREE.MathUtils.clamp(-hDy * 0.25, -0.35, 0.35);
      } else {
        cart.shaftGroup.rotation.x = 0;
      }

      // Compute local player's seat pose (whether Seat 0 Driver or Seats 1–3 Passenger)
      if (localSeatIdx !== -1 && (localSeatIdx > 0 || pullers.length > 0)) {
        const poseWorld = computeCartSeatWorldPose(cart, localSeatIdx);
        activeSeatPose = {
          seatIndex: localSeatIdx,
          role: localSeatIdx === 0 ? 'driver' : 'passenger',
          seatX: poseWorld.position.x,
          seatY: poseWorld.position.y,
          seatZ: poseWorld.position.z,
          seatYaw: poseWorld.yaw,
          speed: Math.abs(cart.speed),
          sprinting: anySprint,
          inWater: cDepth > 0.15,
          grounded: true,
          straddleAngle: poseWorld.layout.straddleAngle,
          hipPitch: poseWorld.layout.hipPitch,
          spineLean: poseWorld.layout.spineLean,
          cameraEyeLift: poseWorld.layout.cameraEyeLift,
          cameraDistanceFactor: poseWorld.layout.cameraDistanceFactor,
        };
      }
    }

    return activeSeatPose;
  }

  private resolveCartColliders(cart: WorldCartEntity): void {
    const spec = CART_SPECS[cart.sizeClass];
    const rad = spec.bedWidth * 0.56;
    const colliders = this.callbacks.queryCollidersNear(cart.position.x, cart.position.z);
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind === 'cylinder') {
        if (cart.position.y >= c.maxY - 0.1 || cart.position.y + 1.4 <= c.minY) continue;
        const dx = cart.position.x - c.x;
        const dz = cart.position.z - c.z;
        const minSep = c.radius + rad;
        const dSq = dx * dx + dz * dz;
        if (dSq < minSep * minSep && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const push = minSep - d + 0.02;
          cart.position.x += (dx / d) * push;
          cart.position.z += (dz / d) * push;
        }
      } else if (c.kind === 'box') {
        if (c.walkableTop || c.tag === 'floor' || c.tag === 'roof') continue;
        if (cart.position.y >= c.maxY - 0.1 || cart.position.y + 1.4 <= c.minY) continue;
        const dx = cart.position.x - c.x;
        const dz = cart.position.z - c.z;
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
          const push = rad - d + 0.02;
          const plx = (ox / d) * push;
          const plz = (oz / d) * push;
          cart.position.x += plx * cos + plz * sin;
          cart.position.z += -plx * sin + plz * cos;
        }
      }
    }
  }

  private disposeCartGroup(group: THREE.Group): void {
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => mats.add(m));
        } else if (obj.material) {
          mats.add(obj.material);
        }
      }
    });
    mats.forEach((m) => m.dispose());
  }

  public clearAll(): void {
    for (const c of this.carts) {
      c.meshGroup.removeFromParent();
      this.disposeCartGroup(c.meshGroup);
    }
    this.carts.length = 0;
  }

  public dispose(): void {
    this.clearAll();
  }
}
