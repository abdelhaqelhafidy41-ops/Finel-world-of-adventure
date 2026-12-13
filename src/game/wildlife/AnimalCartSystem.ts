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
import { canAnimalPullCart, getAnimalDefinition } from './AnimalDefinitions';
import { stepAnimalStamina } from './AnimalStaminaSystem';
import { computeCargoWeightKg } from './AnimalCargoHelper';
import type { WildlifeManager } from './WildlifeManager';
import type { AnimalCollisionProfile } from './wildlifeTypes';
import { isDeveloperToolsEnabled } from '../engine/GraphicsQualityManager';
import {
  CollisionLayer,
  type DebugContactRecord,
  type DynamicBoxObstacle,
  type DynamicCircleObstacle,
  depenetrateBodyFromWorld,
  depenetrateRectFromWorld,
  findSafeExitPosition,
  moveRectSubstepped,
  resolveOrientedBodyColliders,
  resolveOrientedRectColliders,
  resolveRectYawStepWithColliders,
} from '../physics/CollisionWorld';

export const CART_WHEEL_TIRE_OFFSET = 0.066;

export type CartSeatRole = 'driver' | 'passenger';

export interface CartSeatLayout {
  seatIndex: number;
  role: CartSeatRole;
  localX: number;
  localY: number;
  benchSurfaceY: number;
  localZ: number;
  localYaw: number;
  straddleAngle: number;
  hipPitch: number;
  kneePitch: number;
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

function getCartWallHeight(sizeClass: CartSizeClass): number {
  return sizeClass === 'large' ? 0.64 : sizeClass === 'medium' ? 0.56 : 0.48;
}

function createFourSeatLayouts(
  sizeClass: CartSizeClass,
  wheelRadius: number,
  bedLength: number,
  bedWidth: number,
): CartSeatLayout[] {
  const bedY = wheelRadius + 0.1;
  const wallH = getCartWallHeight(sizeClass);
  const frontBenchSurfaceY = bedY + wallH * 0.8 + 0.05;
  const rearBenchSurfaceY = bedY + wallH * 0.75 + 0.045;
  const frontSeatY = frontBenchSurfaceY - 0.64;
  const rearSeatY = rearBenchSurfaceY - 0.64;
  // Positioned cleanly behind front board with plenty of thigh+knee room and ahead of front bench for rear riders
  const frontZ = bedLength * 0.19;
  const rearZ = -bedLength * 0.28;
  const latX =
    sizeClass === 'large'
      ? Math.min(0.4, bedWidth * 0.24)
      : sizeClass === 'medium'
        ? Math.min(0.32, bedWidth * 0.235)
        : Math.min(0.28, bedWidth * 0.23);
  const distFactor = sizeClass === 'large' ? 1.48 : sizeClass === 'medium' ? 1.32 : 1.22;

  return [
    {
      seatIndex: 0,
      role: 'driver',
      localX: latX,
      localY: frontSeatY,
      benchSurfaceY: frontBenchSurfaceY,
      localZ: frontZ,
      localYaw: 0,
      straddleAngle: 0.13,
      hipPitch: -1.46,
      kneePitch: 1.8,
      spineLean: 0.05,
      cameraEyeLift: 0.42,
      cameraDistanceFactor: distFactor,
    },
    {
      seatIndex: 1,
      role: 'passenger',
      localX: -latX,
      localY: frontSeatY,
      benchSurfaceY: frontBenchSurfaceY,
      localZ: frontZ,
      localYaw: 0,
      straddleAngle: 0.11,
      hipPitch: -1.44,
      kneePitch: 1.78,
      spineLean: 0.02,
      cameraEyeLift: 0.42,
      cameraDistanceFactor: distFactor,
    },
    {
      seatIndex: 2,
      role: 'passenger',
      localX: latX,
      localY: rearSeatY,
      benchSurfaceY: rearBenchSurfaceY,
      localZ: rearZ,
      localYaw: 0,
      straddleAngle: 0.11,
      hipPitch: -1.44,
      kneePitch: 1.78,
      spineLean: 0.0,
      cameraEyeLift: 0.4,
      cameraDistanceFactor: distFactor,
    },
    {
      seatIndex: 3,
      role: 'passenger',
      localX: -latX,
      localY: rearSeatY,
      benchSurfaceY: rearBenchSurfaceY,
      localZ: rearZ,
      localYaw: 0,
      straddleAngle: 0.11,
      hipPitch: -1.44,
      kneePitch: 1.78,
      spineLean: 0.0,
      cameraEyeLift: 0.4,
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
    seatLayouts: createFourSeatLayouts('small', 0.42, 1.88, 1.22),
    maxWeightKg: 60,
    cargoSlots: 8,
    wheelRadius: 0.42,
    axleHalfWidth: 0.8,
    bedLength: 1.88,
    bedWidth: 1.22,
    hitchDistance: 2.08,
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
  hitchYaw: number;
  wheelAngle: number;
  speed: number;
  inventory: Array<AnimalPackSlot | null>;
  meshGroup: THREE.Group;
  seatsGroup: THREE.Group;
  hitchRoot: THREE.Group;
  leftHitchAnchor: THREE.Object3D;
  rightHitchAnchor: THREE.Object3D;
  wheelPivots: THREE.Group[];
  shaftGroup: THREE.Group;
  traceStraps: THREE.Mesh[];
  crossbarLocalZ: number;
  crossbarLocalY: number;
  crossbarHalfW: number;
  remoteTargetPos?: THREE.Vector3;
  remoteTargetYaw?: number;
  remoteTargetPitch?: number;
  remoteTargetRoll?: number;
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
  kneePitch: number;
  spineLean: number;
  cameraEyeLift: number;
  cameraDistanceFactor: number;
  cartPitch: number;
  cartRoll: number;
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
  getDynamicAnimalObstacles?: () => readonly DynamicCircleObstacle[];
  debugContactOut?: DebugContactRecord[];
  getCategory?: (itemId: string) => string | undefined;
  onCartRollStep?: (cart: WorldCartEntity, sprinting: boolean) => void;
}

const _hitchWorld = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _seatVec = new THREE.Vector3();
const _seatEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _strapAWorld = new THREE.Vector3();
const _strapBWorld = new THREE.Vector3();
const _strapLeftHWorld = new THREE.Vector3();
const _strapRightHWorld = new THREE.Vector3();
const _strapRow0LWorld = new THREE.Vector3();
const _strapRow0RWorld = new THREE.Vector3();
const _strapHitchLWorld = new THREE.Vector3();
const _strapHitchRWorld = new THREE.Vector3();
const _strapALocal = new THREE.Vector3();
const _strapBLocal = new THREE.Vector3();
const _strapMid = new THREE.Vector3();
const _strapDir = new THREE.Vector3();
const _strapUnitZ = new THREE.Vector3(0, 0, 1);
const _cartVelScratch = { x: 0, z: 0 };
const _cartExitScratch = { x: 0, y: 0, z: 0 };
const _cartProfileScratch: AnimalCollisionProfile = {
  bodyRadius: 0.42,
  halfLength: 0.72,
  frontOffset: 0.52,
  rearOffset: -0.5,
  bodyHeight: 1.65,
  harnessClearanceZ: 0.94,
};
const _cartRow0ProfileScratch: AnimalCollisionProfile = {
  bodyRadius: 0.42,
  halfLength: 0.72,
  frontOffset: 0.52,
  rearOffset: -0.5,
  bodyHeight: 1.65,
  harnessClearanceZ: 0.94,
};
const _pullerOffsetScratch = { tx: 0, tz: 0, minFwdFromPivot: 2.2 };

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

  // Rotate bench anchor in cart local frame so pitched and rolled slopes align cleanly
  _seatVec.set(layout.localX, layout.benchSurfaceY, layout.localZ);
  _seatEuler.set(cart.pitch, cart.yaw, cart.roll, 'YXZ');
  _seatVec.applyEuler(_seatEuler);

  target.set(
    cart.position.x + _seatVec.x,
    cart.position.y + _seatVec.y - 0.64,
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
  seatsGroup: THREE.Group;
  hitchRoot: THREE.Group;
  leftHitchAnchor: THREE.Object3D;
  rightHitchAnchor: THREE.Object3D;
  wheels: THREE.Group[];
  shafts: THREE.Group;
  traceStraps: THREE.Mesh[];
  crossbarLocalZ: number;
  crossbarLocalY: number;
  crossbarHalfW: number;
} {
  const spec = CART_SPECS[sizeClass];
  const group = new THREE.Group();
  group.name = `WorldCart_${sizeClass}`;

  const oakMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.86, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c3b22, roughness: 0.88, metalness: 0.05 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x383c42, roughness: 0.52, metalness: 0.72 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.92, metalness: 0.02 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x432917, roughness: 0.85, metalness: 0.08 });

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
  const wallH = getCartWallHeight(sizeClass);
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

  const frontBenchZ = spec.bedLength * 0.19;
  const benchSeat = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth * 0.88, 0.1, 0.3),
    oakMat,
  );
  benchSeat.position.set(0, bedY + wallH * 0.8, frontBenchZ);
  benchSeat.castShadow = true;
  group.add(benchSeat);

  // Rear passenger bench (supports Seats 2 & 3 at comfortable thigh/shin elevation above bed)
  const rearBenchZ = -spec.bedLength * 0.28;
  const rearBenchSeat = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth * 0.86, 0.09, 0.3),
    oakMat,
  );
  rearBenchSeat.position.set(0, bedY + wallH * 0.75, rearBenchZ);
  rearBenchSeat.castShadow = true;
  group.add(rearBenchSeat);

  // Rear tailgate (lowered plank)
  const tailBoard = new THREE.Mesh(
    new THREE.BoxGeometry(spec.bedWidth - 0.08, wallH * 0.62, 0.07),
    trimMat,
  );
  tailBoard.position.set(0, bedY + wallH * 0.31, -spec.bedLength * 0.5 + 0.04);
  group.add(tailBoard);

  // Covered canopy bows for Large Expedition Wagon (raised behind driver bench with head clearance)
  if (sizeClass === 'large') {
    const bowPostH = 0.18;
    const bowRadius = spec.bedWidth * 0.56;
    const bowBaseY = bedY + wallH + bowPostH;
    const postGeo = new THREE.BoxGeometry(0.055, bowPostH, 0.055);
    const hoopGeo = new THREE.TorusGeometry(bowRadius, 0.032, 6, 16, Math.PI);
    for (const hz of [-1.25, -0.42, 0.36]) {
      const hoop = new THREE.Mesh(hoopGeo, trimMat);
      hoop.position.set(0, bowBaseY, hz);
      group.add(hoop);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(sx * (spec.bedWidth * 0.5 - 0.04), bedY + wallH + bowPostH * 0.5, hz);
        group.add(post);
      }
    }
    const canopyLen = spec.bedLength * 0.58;
    const canopyGeo = new THREE.CylinderGeometry(
      bowRadius,
      bowRadius,
      canopyLen,
      14,
      1,
      true,
      -Math.PI * 0.5,
      Math.PI,
    );
    canopyGeo.rotateX(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, clothMat);
    canopy.position.set(0, bowBaseY, -0.44);
    canopy.castShadow = true;
    group.add(canopy);
  }

  // Axle(s) & Spoked Wheels (axle sits at wheelRadius + tire rim offset so outer tire rests flush on ground)
  const wheels: THREE.Group[] = [];
  const zAxles = sizeClass === 'large' ? [-spec.bedLength * 0.3, spec.bedLength * 0.3] : [0];
  const axleY = spec.wheelRadius + CART_WHEEL_TIRE_OFFSET;
  for (const za of zAxles) {
    const axle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, spec.axleHalfWidth * 2, 8),
      ironMat,
    );
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, axleY, za);
    group.add(axle);

    for (const sx of [-1, 1]) {
      const wheel = buildSpokedWheel(spec.wheelRadius, oakMat, ironMat);
      wheel.position.set(sx * spec.axleHalfWidth, axleY, za);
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
  const crossbarZ = shaftLen * 0.88;
  crossbar.position.set(0, 0.08, crossbarZ);
  shafts.add(crossbar);
  group.add(shafts);

  // Hierarchical Seats & HitchRoot anchor groups
  const seatsGroup = new THREE.Group();
  seatsGroup.name = 'Seats';
  const seatNames = ['DriverSeat', 'PassengerSeat1', 'PassengerSeat2', 'PassengerSeat3'];
  for (let i = 0; i < spec.seatLayouts.length; i++) {
    const sl = spec.seatLayouts[i];
    const anchor = new THREE.Object3D();
    anchor.name = seatNames[i] ?? `PassengerSeat${i}`;
    anchor.position.set(sl.localX, sl.benchSurfaceY, sl.localZ);
    seatsGroup.add(anchor);
  }
  group.add(seatsGroup);

  const crossbarLocalZ = spec.bedLength * 0.5 + crossbarZ;
  const crossbarLocalY = bedY + 0.14;
  const crossbarHalfW = shaftOffset * 0.95;

  // Parent HitchRoot to articulated shafts so hitch anchors always follow shaft yaw & pitch
  const hitchRoot = new THREE.Group();
  hitchRoot.name = 'HitchRoot';
  hitchRoot.position.set(0, 0.08, crossbarZ);
  const leftHitchAnchor = new THREE.Object3D();
  leftHitchAnchor.name = 'LeftHitch';
  leftHitchAnchor.position.set(-crossbarHalfW, 0, 0);
  const rightHitchAnchor = new THREE.Object3D();
  rightHitchAnchor.name = 'RightHitch';
  rightHitchAnchor.position.set(crossbarHalfW, 0, 0);
  hitchRoot.add(leftHitchAnchor, rightHitchAnchor);
  shafts.add(hitchRoot);

  // Pooled dynamic 3D leather trace straps (2 per max puller slot) connecting shaft/crossbar to puller harnesses
  const traceStraps: THREE.Mesh[] = [];
  const strapGeo = new THREE.BoxGeometry(0.028, 0.022, 1.0);
  for (let i = 0; i < spec.maxPullers * 2; i++) {
    const strap = new THREE.Mesh(strapGeo, strapMat);
    strap.visible = false;
    strap.castShadow = false;
    group.add(strap);
    traceStraps.push(strap);
  }

  return {
    group,
    seatsGroup,
    hitchRoot,
    leftHitchAnchor,
    rightHitchAnchor,
    wheels,
    shafts,
    traceStraps,
    crossbarLocalZ,
    crossbarLocalY,
    crossbarHalfW,
  };
}

export class AnimalCartSystem {
  private readonly scene: THREE.Scene;
  private readonly wildlife: WildlifeManager;
  private readonly callbacks: CartSystemCallbacks;
  private readonly carts: WorldCartEntity[] = [];
  private readonly dynamicBoxPool: DynamicBoxObstacle[] = [];
  private readonly dynamicBoxIgnorePool: string[][] = [];
  private readonly dynamicBoxActive: DynamicBoxObstacle[] = [];
  private cartRollAccum = 0;
  private elapsedAccum = 0;
  private infiniteStamina = false;

  constructor(
    scene: THREE.Scene,
    wildlife: WildlifeManager,
    callbacks: CartSystemCallbacks,
  ) {
    this.scene = scene;
    this.wildlife = wildlife;
    this.callbacks = callbacks;
  }

  public setInfiniteStamina(infinite: boolean): void {
    this.infiniteStamina = infinite;
  }

  public getCarts(): readonly WorldCartEntity[] {
    return this.carts;
  }

  /**
   * Zero-GC export of active cart OBB obstacles for Player, Animal, and Mount collision solvers.
   * Marks hitched pullers and seated occupants in ignoredEntityIds so self-overlap separation never fights coupling.
   */
  public exportDynamicBoxObstacles = (
    out?: DynamicBoxObstacle[],
  ): readonly DynamicBoxObstacle[] => {
    const target = out ?? this.dynamicBoxActive;
    target.length = 0;
    for (let i = 0; i < this.carts.length; i++) {
      const cart = this.carts[i];
      const spec = CART_SPECS[cart.sizeClass];
      let box = this.dynamicBoxPool[i];
      let ign = this.dynamicBoxIgnorePool[i];
      if (!ign) {
        ign = [];
        this.dynamicBoxIgnorePool[i] = ign;
      }
      ign.length = 0;
      for (let h = 0; h < cart.hitchedAnimalIds.length; h++) {
        ign.push(cart.hitchedAnimalIds[h]);
      }
      for (let s = 0; s < cart.seatAssignments.length; s++) {
        const pid = cart.seatAssignments[s];
        if (pid) ign.push(pid);
      }

      const halfW = Math.max(spec.bedWidth * 0.5, spec.axleHalfWidth * 0.88);
      const halfD = spec.bedLength * 0.5;
      if (!box) {
        box = {
          id: cart.id,
          layer: CollisionLayer.CART,
          x: cart.position.x,
          y: cart.position.y,
          z: cart.position.z,
          yaw: cart.yaw,
          halfW,
          halfD,
          height: 1.55,
          ignoredEntityIds: ign,
        };
        this.dynamicBoxPool[i] = box;
      } else {
        box.id = cart.id;
        box.layer = CollisionLayer.CART;
        box.x = cart.position.x;
        box.y = cart.position.y;
        box.z = cart.position.z;
        box.yaw = cart.yaw;
        box.halfW = halfW;
        box.halfD = halfD;
        box.height = 1.55;
        box.ignoredEntityIds = ign;
      }
      target.push(box);
    }
    return target;
  };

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

    let safeX = Number.isFinite(opts.x) ? opts.x : 0;
    let safeZ = Number.isFinite(opts.z) ? opts.z : 4;
    const radial = Math.hypot(safeX, safeZ);
    if (radial > PLAYABLE_RADIUS - 3) {
      const clampScale = (PLAYABLE_RADIUS - 3) / radial;
      safeX *= clampScale;
      safeZ *= clampScale;
    }
    const safeYaw = Number.isFinite(opts.yaw) ? opts.yaw : 0;

    const gY = groundHeightAt(safeX, safeZ);
    const bY = sampleWalkableBridgeHeight(
      safeX,
      safeZ,
      gY,
      this.callbacks.queryCollidersNear(safeX, safeZ),
    );
    const minSurf = bY !== null ? Math.max(gY, bY) : gY;
    const y =
      opts.y !== undefined && Number.isFinite(opts.y) && opts.y >= minSurf - 0.15 && opts.y <= minSurf + 120
        ? opts.y
        : minSurf;

    const built = buildCartMesh(opts.sizeClass);
    built.group.position.set(safeX, y, safeZ);
    built.group.rotation.y = safeYaw;
    this.scene.add(built.group);

    const inventory = new Array<AnimalPackSlot | null>(spec.cargoSlots).fill(null);
    if (Array.isArray(opts.inventory)) {
      for (let i = 0; i < inventory.length; i++) {
        const sl = opts.inventory[i];
        inventory[i] = sl && sl.itemId && sl.quantity > 0 ? { itemId: sl.itemId, quantity: sl.quantity } : null;
      }
    }

    const validHitchedIds: string[] = [];
    for (const aId of opts.hitchedAnimalIds ?? []) {
      if (validHitchedIds.includes(aId)) continue;
      const a = this.wildlife.getAnimalById(aId);
      if (a && !a.isDead && a.hasCapability('cartPulling')) {
        a.cartId = id;
        a.leaderPlayerId = null;
        a.hasHarness = true;
        a.behaviorState = 'pulling_cart';
        a.syncEquipmentToRig();
        validHitchedIds.push(aId);
      }
    }

    const cart: WorldCartEntity = {
      id,
      sizeClass: opts.sizeClass,
      ownerPlayerId: opts.ownerPlayerId,
      driverPlayerId: null,
      seatAssignments: new Array<string | null>(spec.seatCapacity).fill(null),
      hitchedAnimalIds: validHitchedIds,
      position: new THREE.Vector3(safeX, y, safeZ),
      yaw: safeYaw,
      pitch: 0,
      roll: 0,
      hitchYaw: safeYaw,
      wheelAngle: 0,
      speed: 0,
      inventory,
      meshGroup: built.group,
      seatsGroup: built.seatsGroup,
      hitchRoot: built.hitchRoot,
      leftHitchAnchor: built.leftHitchAnchor,
      rightHitchAnchor: built.rightHitchAnchor,
      wheelPivots: built.wheels,
      shaftGroup: built.shafts,
      traceStraps: built.traceStraps,
      crossbarLocalZ: built.crossbarLocalZ,
      crossbarLocalY: built.crossbarLocalY,
      crossbarHalfW: built.crossbarHalfW,
    };

    this.carts.push(cart);
    const halfW = Math.max(spec.bedWidth * 0.5, spec.axleHalfWidth * 0.88);
    const halfD = spec.bedLength * 0.5;
    depenetrateRectFromWorld(
      cart.position,
      cart.yaw,
      halfW,
      halfD,
      1.55,
      this.callbacks.queryCollidersNear,
      this.exportDynamicBoxObstacles(),
      cart.id,
    );
    built.group.position.copy(cart.position);

    // Ensure any restored hitched pullers immediately align at valid non-overlapping hitch positions
    for (let p = 0; p < validHitchedIds.length; p++) {
      const puller = this.wildlife.getAnimalById(validHitchedIds[p]);
      if (puller && !puller.isDead) {
        this.placePullerAtHitch(cart, puller, p, validHitchedIds.length);
      }
    }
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
    if (!animal.hasCapability('canPullCart') && !animal.hasCapability('cartPulling')) {
      return { ok: false, reason: 'cannot_pull' };
    }
    if (animal.getOccupiedSeatCount() > 0) return { ok: false, reason: 'mounted' };
    if (animal.cartId && animal.cartId !== cart.id) return { ok: false, reason: 'already_hitched' };

    const def = getAnimalDefinition(animal.species);
    if (!canAnimalPullCart(animal.species, cart.sizeClass, animal.ageStage)) {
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

  public computeSafeExitPosition(cart: WorldCartEntity, prevSeatIndex: number): THREE.Vector3 {
    const preferRight = prevSeatIndex % 2 === 0;
    const spec = CART_SPECS[cart.sizeClass];
    const sideDist = Math.max(1.38, spec.axleHalfWidth + 0.62);
    const safe = findSafeExitPosition({
      originX: cart.position.x,
      originY: cart.position.y,
      originZ: cart.position.z,
      yaw: cart.yaw,
      sideDist,
      preferRight,
      rearDist: spec.bedLength * 0.5 + 0.95,
      frontDist: spec.bedLength * 0.5 + 1.0,
      queryCollidersNear: this.callbacks.queryCollidersNear,
      dynamicBoxes: this.exportDynamicBoxObstacles(),
      dynamicCircles: this.callbacks.getDynamicAnimalObstacles?.(),
      out: _cartExitScratch,
    });
    return new THREE.Vector3(safe.x, safe.y, safe.z);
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
      roll?: number;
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
    cart.remoteTargetRoll = typeof sync.roll === 'number' ? sync.roll : cart.roll;
    cart.remoteTargetSpeed = typeof sync.speed === 'number' ? sync.speed : 0;
    cart.hasRemoteTarget = true;
    const dist = cart.position.distanceTo(cart.remoteTargetPos);
    if (dist > 14) {
      cart.position.copy(cart.remoteTargetPos);
      cart.yaw = sync.yaw;
      cart.hitchYaw = sync.yaw;
      cart.pitch = cart.remoteTargetPitch;
      cart.roll = cart.remoteTargetRoll;
    }
  }

  private computePullerTargetFromPivot(
    cart: WorldCartEntity,
    pullers: readonly Animal[],
    teamIdx: number,
    spec: CartSpec,
    hitchYaw: number,
    out: { tx: number; tz: number; minFwdFromPivot: number },
  ): void {
    const puller = pullers[teamIdx];
    const pullerProf = puller.getCollisionProfile(_cartProfileScratch);
    const teamLen = pullers.length;
    const row = Math.floor(teamIdx / 2);
    const rowCount = Math.min(2, teamLen - row * 2);
    const col = teamIdx % 2;

    const baseLat = spec.sizeClass === 'large' ? 0.82 : 0.72;
    const latSpacing = Math.max(baseLat, pullerProf.bodyRadius * 1.48);
    const lat = rowCount === 2 ? (col === 0 ? -latSpacing : latSpacing) : 0;

    // Crossbar & shaft tip offsets relative to shaft pivot at (0, bedLength * 0.5)
    const pivotZ = spec.bedLength * 0.5;
    const crossbarRelPivot = cart.crossbarLocalZ - pivotZ;
    const shaftTipRelPivot = Math.max(1.15, spec.hitchDistance - spec.bedLength * 0.45);
    const row0Clear = Math.max(
      shaftTipRelPivot + pullerProf.harnessClearanceZ + 0.16,
      crossbarRelPivot + pullerProf.harnessClearanceZ + 0.24,
      spec.hitchDistance - pivotZ,
    );

    let fwdFromPivot = row0Clear;
    if (row > 0) {
      let maxLeadExtent = 0.75;
      for (let i = 0; i < Math.min(2, pullers.length); i++) {
        const lp = pullers[i].getCollisionProfile(_cartRow0ProfileScratch);
        maxLeadExtent = Math.max(
          maxLeadExtent,
          lp.frontOffset + lp.bodyRadius * 0.45,
        );
      }
      const rowSpacing = Math.max(
        2.2,
        maxLeadExtent + pullerProf.harnessClearanceZ + 0.48,
      );
      fwdFromPivot = row0Clear + row * rowSpacing;
    }

    const fx = Math.sin(cart.yaw);
    const fz = Math.cos(cart.yaw);
    const pivotX = cart.position.x + fx * pivotZ;
    const pivotWorldZ = cart.position.z + fz * pivotZ;

    const hSin = Math.sin(hitchYaw);
    const hCos = Math.cos(hitchYaw);
    out.tx = pivotX + hSin * fwdFromPivot + hCos * lat;
    out.tz = pivotWorldZ + hCos * fwdFromPivot - hSin * lat;
    out.minFwdFromPivot = fwdFromPivot;
  }

  private placePullerAtHitch(cart: WorldCartEntity, animal: Animal, teamIdx: number, _teamLen: number): void {
    const spec = CART_SPECS[cart.sizeClass];
    const pullers: Animal[] = [];
    for (const id of cart.hitchedAnimalIds) {
      const a = this.wildlife.getAnimalById(id);
      if (a && !a.isDead) pullers.push(a);
    }
    const idxInList = Math.max(0, pullers.indexOf(animal));
    if (pullers.length === 0) pullers.push(animal);

    this.computePullerTargetFromPivot(
      cart,
      pullers,
      Math.min(idxInList, teamIdx),
      spec,
      cart.hitchYaw,
      _pullerOffsetScratch,
    );
    const ax = _pullerOffsetScratch.tx;
    const az = _pullerOffsetScratch.tz;
    const ag = groundHeightAt(ax, az);
    const cols = this.callbacks.queryCollidersNear(ax, az);
    const ab = sampleWalkableBridgeHeight(ax, az, cart.position.y, cols);
    animal.position.set(ax, ab !== null ? Math.max(ag, ab) : ag, az);
    animal.yaw = cart.hitchYaw;
    const colProf = animal.getCollisionProfile(_cartProfileScratch);
    depenetrateBodyFromWorld(
      animal.position,
      animal.yaw,
      colProf,
      this.callbacks.queryCollidersNear,
      this.exportDynamicBoxObstacles(),
      animal.id,
      CollisionLayer.ANIMAL,
    );
  }

  public stepCartDriverAndTeams(
    dt: number,
    localPlayerId: string,
    input: UnifiedPlayerInput,
    cameraYaw: number,
    elapsedTime?: number,
  ): CartDriverSeatPose | null {
    const clampedDt = Math.min(0.08, Math.max(0.001, dt));
    this.elapsedAccum =
      elapsedTime !== undefined && Number.isFinite(elapsedTime)
        ? elapsedTime
        : this.elapsedAccum + clampedDt;
    let activeSeatPose: CartDriverSeatPose | null = null;

    const allCartBoxes = this.exportDynamicBoxObstacles();
    const allAnimalCircles = this.callbacks.getDynamicAnimalObstacles?.();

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
      const cartHalfW = Math.max(spec.bedWidth * 0.5, spec.axleHalfWidth * 0.88);
      const cartHalfD = spec.bedLength * 0.5;
      const cartHeight = 1.55;
      const shaftExtension = Math.max(0.45, spec.hitchDistance - cartHalfD);

      const pullers: Animal[] = [];
      for (const id of cart.hitchedAnimalIds) {
        const a = this.wildlife.getAnimalById(id);
        if (a && !a.isDead) pullers.push(a);
      }

      const localSeatIdx = cart.seatAssignments.indexOf(localPlayerId);
      const isDrivenLocally = localSeatIdx === 0 && pullers.length > 0;
      const loadFraction = this.getCartLoadFraction(cart);
      const seatLoadMult = getCartOccupiedSeatCount(cart) * 0.06;
      const sizeTurnMult =
        cart.sizeClass === 'large' ? 0.56 : cart.sizeClass === 'medium' ? 0.74 : 0.95;
      const massInertia =
        (cart.sizeClass === 'large' ? 1.7 : cart.sizeClass === 'medium' ? 1.32 : 1.0) +
        loadFraction * 0.75 +
        seatLoadMult;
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
            infiniteStamina: this.infiniteStamina,
          });
          teamMinSpeed = Math.min(teamMinSpeed, mod.effectiveSpeed);
          teamTurnSpeed = Math.min(teamTurnSpeed, mod.effectiveTurnSpeed);
          if (mod.canSprint) anySprint = true;
        }

        const teamSpeedCap = pullers.length < spec.minPullers ? 0.55 : 1.0;
        const accelLambda = Math.max(2.2, 6.2 / massInertia);
        const decelLambda = Math.max(3.6, 8.2 / (0.85 + loadFraction * 0.35));
        const cartNearCols = this.callbacks.queryCollidersNear(cart.position.x, cart.position.z);

        if (hasMove) {
          const cartFx = Math.sin(cart.yaw);
          const cartFz = Math.cos(cart.yaw);
          const forwardAlign = _moveDir.x * cartFx + _moveDir.z * cartFz;
          const isBackingCommand = forwardAlign < -0.62 && cart.speed <= 1.15;

          if (isBackingCommand) {
            // Controlled slow reverse without spinning or jackknifing the wagon
            const reverseSteer = _moveDir.x * cartFz - _moveDir.z * cartFx;
            const reverseYawStep =
              THREE.MathUtils.clamp(reverseSteer, -1, 1) * 0.55 * sizeTurnMult * clampedDt;
            cart.hitchYaw = normalizeAngle(cart.hitchYaw - reverseYawStep);
            const maxJack = 0.52;
            const relHitch = normalizeAngle(cart.hitchYaw - cart.yaw);
            if (Math.abs(relHitch) > maxJack) {
              cart.hitchYaw = normalizeAngle(cart.yaw + Math.sign(relHitch) * maxJack);
            }
            const revSpeed = -Math.min(
              1.9,
              (Number.isFinite(teamMinSpeed) ? teamMinSpeed : 5.0) * 0.32 * analogMag,
            );
            cart.speed = THREE.MathUtils.damp(cart.speed, revSpeed, accelLambda, clampedDt);
            const axleFollow =
              (Math.sin(normalizeAngle(cart.hitchYaw - cart.yaw)) * (cart.speed * clampedDt)) /
              Math.max(1.4, spec.hitchDistance);
            const proposedCartYaw = normalizeAngle(cart.yaw - axleFollow);
            cart.yaw = resolveRectYawStepWithColliders(
              cart.position,
              cart.yaw,
              proposedCartYaw,
              cartHalfW,
              cartHalfD,
              cartHeight,
              cartNearCols,
            );
          } else {
            const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
            const hitchDiff = normalizeAngle(targetYaw - cart.hitchYaw);
            const multiRowScale = pullers.length > 2 ? 0.84 : 1.0;
            const maxTurn =
              (Number.isFinite(teamTurnSpeed) ? teamTurnSpeed : 2.1) *
              sizeTurnMult *
              multiRowScale *
              clampedDt;
            const appliedTurn = Math.max(
              -maxTurn,
              Math.min(maxTurn, hitchDiff * Math.min(1, clampedDt * 4.8)),
            );
            cart.hitchYaw = normalizeAngle(cart.hitchYaw + appliedTurn);

            // Prevent team from twisting more than +-0.62 rad relative to wagon shafts
            const maxArticulation = 0.62;
            const relArt = normalizeAngle(cart.hitchYaw - cart.yaw);
            if (Math.abs(relArt) > maxArticulation) {
              cart.hitchYaw = normalizeAngle(cart.yaw + Math.sign(relArt) * maxArticulation);
            }

            // Coupled trailer yaw follows hitch heading smoothly, bounded so turning never clips corners into walls
            const wheelbase = Math.max(1.5, spec.hitchDistance * 1.15);
            const followRate = Math.min(
              6.5,
              (Math.max(0.75, Math.abs(cart.speed)) / wheelbase) * 1.85,
            );
            const proposedCartYaw = dampAngle(cart.yaw, cart.hitchYaw, followRate, clampedDt);
            cart.yaw = resolveRectYawStepWithColliders(
              cart.position,
              cart.yaw,
              proposedCartYaw,
              cartHalfW,
              cartHalfD,
              cartHeight,
              cartNearCols,
            );

            const alignFactor = Math.abs(normalizeAngle(targetYaw - cart.yaw)) > 1.35 ? 0.5 : 1.0;
            const goalSpeed =
              (Number.isFinite(teamMinSpeed) ? teamMinSpeed : 5.5) *
              teamSpeedCap *
              analogMag *
              alignFactor;
            cart.speed = THREE.MathUtils.damp(cart.speed, goalSpeed, accelLambda, clampedDt);
          }
        } else {
          cart.speed = THREE.MathUtils.damp(cart.speed, 0, decelLambda, clampedDt);
          if (Math.abs(cart.speed) < 0.05) cart.speed = 0;
          cart.hitchYaw = dampAngle(cart.hitchYaw, cart.yaw, 2.5, clampedDt);
        }

        let fx = Math.sin(cart.yaw);
        let fz = Math.cos(cart.yaw);
        _cartVelScratch.x = fx * cart.speed;
        _cartVelScratch.z = fz * cart.speed;

        const moveRes = moveRectSubstepped(
          cart.position,
          _cartVelScratch.x * clampedDt,
          _cartVelScratch.z * clampedDt,
          cart.yaw,
          cartHalfW,
          cartHalfD,
          cartHeight,
          _cartVelScratch,
          {
            queryCollidersNear: this.callbacks.queryCollidersNear,
            maxSlope: 0.58,
            swimmable: false,
            maxWaterDepth: 1.15,
            layer: CollisionLayer.CART,
            selfId: cart.id,
            lod: 'high',
            dynamicBoxes: allCartBoxes,
            contactLog: this.callbacks.debugContactOut,
            extraShaftForward: shaftExtension,
          },
        );
        cart.speed = _cartVelScratch.x * fx + _cartVelScratch.z * fz;
        if (moveRes.hitTerrainLimit) {
          cart.speed *= 0.25;
        }

        // Bidirectional Puller ↔ Cart Coupling:
        // Place each puller at validated hitch spacing, collide against world solids & other carts,
        // and if blocked by a front obstacle, stop/push the cart back rather than overlapping horses into crossbar.
        const hSin = Math.sin(cart.hitchYaw);
        const hCos = Math.cos(cart.hitchYaw);
        let maxBackwardBlock = 0;

        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          const prevYaw = puller.yaw;
          const colProf = puller.getCollisionProfile(_cartProfileScratch);
          this.computePullerTargetFromPivot(
            cart,
            pullers,
            p,
            spec,
            cart.hitchYaw,
            _pullerOffsetScratch,
          );
          const tx = _pullerOffsetScratch.tx;
          const tz = _pullerOffsetScratch.tz;

          const candPullX = THREE.MathUtils.damp(puller.position.x, tx, 20, clampedDt);
          const candPullZ = THREE.MathUtils.damp(puller.position.z, tz, 20, clampedDt);
          puller.position.x = candPullX;
          puller.position.z = candPullZ;

          const pCols = this.callbacks.queryCollidersNear(puller.position.x, puller.position.z);
          puller.velocity.set(hSin * cart.speed, 0, hCos * cart.speed);
          const pRes = resolveOrientedBodyColliders(
            puller.position,
            cart.hitchYaw,
            puller.velocity,
            colProf,
            pCols,
            {
              layer: CollisionLayer.ANIMAL,
              selfId: puller.id,
              lod: 'high',
              iterations: 4,
              dynamicBoxes: allCartBoxes,
              dynamicCircles: allAnimalCircles,
              contactLog: this.callbacks.debugContactOut,
            },
          );

          if (pRes.hitCount > 0) {
            const pushBack = (tx - puller.position.x) * hSin + (tz - puller.position.z) * hCos;
            if (pushBack > maxBackwardBlock) {
              maxBackwardBlock = pushBack;
            }
          }

          puller.yaw = dampAngle(puller.yaw, cart.hitchYaw, 14, clampedDt);
          puller.turnRate = normalizeAngle(puller.yaw - prevYaw) / clampedDt;
          puller.locomotionCtrl.visualTurnRate = THREE.MathUtils.damp(
            puller.locomotionCtrl.visualTurnRate,
            puller.turnRate,
            10,
            clampedDt,
          );
          puller.behaviorState = puller.staminaState.exhausted ? 'exhausted' : 'pulling_cart';
        }

        // If any puller was held back by an obstacle in front, pull cart backward to preserve harness clearance
        if (maxBackwardBlock > 0.03) {
          const retract = Math.min(maxBackwardBlock, Math.abs(cart.speed * clampedDt) + 0.35);
          cart.position.x -= hSin * retract;
          cart.position.z -= hCos * retract;
          if (cart.speed > 0) cart.speed = 0;
          resolveOrientedRectColliders(
            cart.position,
            cart.yaw,
            cartHalfW,
            cartHalfD,
            cartHeight,
            null,
            this.callbacks.queryCollidersNear(cart.position.x, cart.position.z),
            {
              layer: CollisionLayer.CART,
              selfId: cart.id,
              lod: 'high',
              iterations: 3,
              dynamicBoxes: allCartBoxes,
            },
          );
          fx = Math.sin(cart.yaw);
          fz = Math.cos(cart.yaw);
        }

        // Anti-clipping pairwise separation among multi-animal pull teams
        this.enforcePullerTeamSpacing(pullers);

        // Enforce strict minimum forward separation from cart crossbar + re-resolve world colliders
        const pivotX = cart.position.x + fx * cartHalfD;
        const pivotZ = cart.position.z + fz * cartHalfD;
        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          const colProf = puller.getCollisionProfile(_cartProfileScratch);
          this.computePullerTargetFromPivot(
            cart,
            pullers,
            p,
            spec,
            cart.hitchYaw,
            _pullerOffsetScratch,
          );
          const fwdDot = (puller.position.x - pivotX) * hSin + (puller.position.z - pivotZ) * hCos;
          if (fwdDot < _pullerOffsetScratch.minFwdFromPivot - 0.05) {
            const corr = _pullerOffsetScratch.minFwdFromPivot - fwdDot;
            puller.position.x += hSin * corr;
            puller.position.z += hCos * corr;
          }
          const postPullCols = this.callbacks.queryCollidersNear(puller.position.x, puller.position.z);
          resolveOrientedBodyColliders(
            puller.position,
            puller.yaw,
            null,
            colProf,
            postPullCols,
            {
              layer: CollisionLayer.ANIMAL,
              selfId: puller.id,
              lod: 'high',
              iterations: 2,
              dynamicBoxes: allCartBoxes,
            },
          );
          const ag = groundHeightAt(puller.position.x, puller.position.z);
          const ab = sampleWalkableBridgeHeight(
            puller.position.x,
            puller.position.z,
            puller.position.y,
            postPullCols,
          );
          puller.position.y = THREE.MathUtils.damp(
            puller.position.y,
            ab !== null ? Math.max(ag, ab) : ag,
            18,
            clampedDt,
          );
          puller.syncTransportVisuals(clampedDt, this.elapsedAccum, postPullCols, loadFraction, 'near');
        }

        const postG = groundHeightAt(cart.position.x, cart.position.z);
        const postB = sampleWalkableBridgeHeight(
          cart.position.x,
          cart.position.z,
          cart.position.y,
          this.callbacks.queryCollidersNear(cart.position.x, cart.position.z),
        );
        const postSurf = postB !== null ? Math.max(postG, postB) : postG;
        cDepth = Math.max(0, WATER_LEVEL - postSurf);
        cart.position.y = THREE.MathUtils.damp(cart.position.y, postSurf, 16, clampedDt);

        // Rotate wheels accurately by signed arc distance / wheel radius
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

        // Slope pitch & roll alignment
        const frontH = groundHeightAt(cart.position.x + fx * 0.9, cart.position.z + fz * 0.9);
        const backH = groundHeightAt(cart.position.x - fx * 0.9, cart.position.z - fz * 0.9);
        const rx = Math.cos(cart.yaw);
        const rz = -Math.sin(cart.yaw);
        const rightH = groundHeightAt(
          cart.position.x + rx * spec.axleHalfWidth,
          cart.position.z + rz * spec.axleHalfWidth,
        );
        const leftH = groundHeightAt(
          cart.position.x - rx * spec.axleHalfWidth,
          cart.position.z - rz * spec.axleHalfWidth,
        );
        cart.pitch = THREE.MathUtils.damp(
          cart.pitch,
          THREE.MathUtils.clamp(Math.atan2(backH - frontH, 1.8), -0.35, 0.35),
          12,
          clampedDt,
        );
        cart.roll = THREE.MathUtils.damp(
          cart.roll,
          THREE.MathUtils.clamp(Math.atan2(rightH - leftH, spec.axleHalfWidth * 2), -0.24, 0.24),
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
          cart.hitchYaw = dampAngle(cart.hitchYaw, cart.remoteTargetYaw, 12, clampedDt);
        }
        if (cart.remoteTargetPitch !== undefined) {
          cart.pitch = THREE.MathUtils.damp(cart.pitch, cart.remoteTargetPitch, 12, clampedDt);
        }
        if (cart.remoteTargetRoll !== undefined) {
          cart.roll = THREE.MathUtils.damp(cart.roll, cart.remoteTargetRoll, 12, clampedDt);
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
          const prevYaw = puller.yaw;
          this.computePullerTargetFromPivot(
            cart,
            pullers,
            p,
            spec,
            cart.yaw,
            _pullerOffsetScratch,
          );
          puller.position.x = THREE.MathUtils.damp(
            puller.position.x,
            _pullerOffsetScratch.tx,
            16,
            clampedDt,
          );
          puller.position.z = THREE.MathUtils.damp(
            puller.position.z,
            _pullerOffsetScratch.tz,
            16,
            clampedDt,
          );
          const ag = groundHeightAt(puller.position.x, puller.position.z);
          puller.position.y = THREE.MathUtils.damp(puller.position.y, ag, 16, clampedDt);
          puller.yaw = cart.yaw;
          puller.turnRate = normalizeAngle(puller.yaw - prevYaw) / clampedDt;
          puller.velocity.set(fx * cart.speed, 0, fz * cart.speed);
          puller.behaviorState = 'pulling_cart';
          puller.syncTransportVisuals(clampedDt, this.elapsedAccum, undefined, loadFraction, 'near');
        }
      } else {
        // Stationary cart still keeps its mesh and any hitched pullers aligned & resting without crossbar overlap
        cart.speed = THREE.MathUtils.damp(cart.speed, 0, 8, clampedDt);
        cart.hitchYaw = dampAngle(cart.hitchYaw, cart.yaw, 5, clampedDt);
        const fx = Math.sin(cart.yaw);
        const fz = Math.cos(cart.yaw);
        const frontH = groundHeightAt(cart.position.x + fx * 0.9, cart.position.z + fz * 0.9);
        const backH = groundHeightAt(cart.position.x - fx * 0.9, cart.position.z - fz * 0.9);
        const rx = Math.cos(cart.yaw);
        const rz = -Math.sin(cart.yaw);
        const rightH = groundHeightAt(
          cart.position.x + rx * spec.axleHalfWidth,
          cart.position.z + rz * spec.axleHalfWidth,
        );
        const leftH = groundHeightAt(
          cart.position.x - rx * spec.axleHalfWidth,
          cart.position.z - rz * spec.axleHalfWidth,
        );
        cart.pitch = THREE.MathUtils.damp(
          cart.pitch,
          THREE.MathUtils.clamp(Math.atan2(backH - frontH, 1.8), -0.35, 0.35),
          10,
          clampedDt,
        );
        cart.roll = THREE.MathUtils.damp(
          cart.roll,
          THREE.MathUtils.clamp(Math.atan2(rightH - leftH, spec.axleHalfWidth * 2), -0.24, 0.24),
          10,
          clampedDt,
        );

        for (let p = 0; p < pullers.length; p++) {
          const puller = pullers[p];
          this.computePullerTargetFromPivot(
            cart,
            pullers,
            p,
            spec,
            cart.hitchYaw,
            _pullerOffsetScratch,
          );
          puller.position.x = THREE.MathUtils.damp(
            puller.position.x,
            _pullerOffsetScratch.tx,
            14,
            clampedDt,
          );
          puller.position.z = THREE.MathUtils.damp(
            puller.position.z,
            _pullerOffsetScratch.tz,
            14,
            clampedDt,
          );
          const pCols = this.callbacks.queryCollidersNear(puller.position.x, puller.position.z);
          const colProf = puller.getCollisionProfile(_cartProfileScratch);
          resolveOrientedBodyColliders(
            puller.position,
            cart.hitchYaw,
            null,
            colProf,
            pCols,
            {
              layer: CollisionLayer.ANIMAL,
              selfId: puller.id,
              lod: 'medium',
              iterations: 2,
              dynamicBoxes: allCartBoxes,
            },
          );
          const ag = groundHeightAt(puller.position.x, puller.position.z);
          const ab = sampleWalkableBridgeHeight(puller.position.x, puller.position.z, puller.position.y, pCols);
          puller.position.y = THREE.MathUtils.damp(puller.position.y, ab !== null ? Math.max(ag, ab) : ag, 14, clampedDt);
          puller.yaw = cart.hitchYaw;
          puller.turnRate = 0;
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
            infiniteStamina: this.infiniteStamina,
          });
          puller.syncTransportVisuals(clampedDt, this.elapsedAccum, pCols, loadFraction, 'near');
        }
      }

      cart.meshGroup.position.copy(cart.position);
      cart.meshGroup.rotation.set(cart.pitch, cart.yaw, cart.roll, 'YXZ');

      // Aim shafts toward articulated hitch heading and lead puller harness
      const relHitchYaw = THREE.MathUtils.clamp(normalizeAngle(cart.hitchYaw - cart.yaw), -0.58, 0.58);
      cart.shaftGroup.rotation.y = relHitchYaw * 0.55;
      if (pullers.length > 0 && pullers[0].rig) {
        pullers[0].rig.getWorldHarnessAttachPoint(_hitchWorld);
        const hDy = _hitchWorld.y - (cart.position.y + spec.wheelRadius + 0.16);
        cart.shaftGroup.rotation.x = THREE.MathUtils.clamp(-hDy * 0.25, -0.35, 0.35);
      } else {
        cart.shaftGroup.rotation.x = 0;
      }

      // Update pooled 3D leather harness trace straps between crossbar and pullers
      this.updateCartTraceStraps(cart, pullers);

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
          kneePitch: poseWorld.layout.kneePitch,
          spineLean: poseWorld.layout.spineLean,
          cameraEyeLift: poseWorld.layout.cameraEyeLift,
          cameraDistanceFactor: poseWorld.layout.cameraDistanceFactor,
          cartPitch: cart.pitch,
          cartRoll: cart.roll,
        };
      }
    }

    return activeSeatPose;
  }

  private enforcePullerTeamSpacing(pullers: Animal[]): void {
    for (let i = 0; i < pullers.length; i++) {
      for (let j = i + 1; j < pullers.length; j++) {
        const a = pullers[i];
        const b = pullers[j];
        const minSep = Math.max(1.1, (a.traits.bodyRadius * a.scale + b.traits.bodyRadius * b.scale) * 1.12);
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-6 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const corr = (minSep - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.position.x -= nx * corr;
          a.position.z -= nz * corr;
          b.position.x += nx * corr;
          b.position.z += nz * corr;
        }
      }
    }
  }

  private updateCartTraceStraps(cart: WorldCartEntity, pullers: Animal[]): void {
    const straps = cart.traceStraps;
    if (!straps || straps.length === 0) return;

    cart.meshGroup.updateMatrixWorld(true);
    cart.leftHitchAnchor.getWorldPosition(_strapHitchLWorld);
    cart.rightHitchAnchor.getWorldPosition(_strapHitchRWorld);

    const row0Count = Math.min(2, pullers.length);
    let strapIdx = 0;

    for (let p = 0; p < pullers.length && strapIdx + 1 < straps.length; p++) {
      const puller = pullers[p];
      puller.getHarnessConnectionsWorld(_strapLeftHWorld, _strapRightHWorld);

      const isLeadRow = p >= 2;
      const rearMate = isLeadRow ? pullers[p - 2] : null;
      if (rearMate) {
        rearMate.getHarnessConnectionsWorld(_strapRow0LWorld, _strapRow0RWorld);
      }

      for (const side of [-1, 1]) {
        const strap = straps[strapIdx++];
        if (!strap) break;

        if (rearMate) {
          // Lead-pair (Row 1) traces route forward cleanly from Row 0 outer harness rings outside Row 0 flanks
          _strapAWorld.copy(side < 0 ? _strapRow0LWorld : _strapRow0RWorld);
        } else if (row0Count === 2) {
          // Doubletree split so Left team (p=0) traces don't cross Right team (p=1) traces
          if (p === 0) {
            _strapAWorld.lerpVectors(_strapHitchLWorld, _strapHitchRWorld, side < 0 ? 0.0 : 0.34);
          } else {
            _strapAWorld.lerpVectors(_strapHitchLWorld, _strapHitchRWorld, side < 0 ? 0.66 : 1.0);
          }
        } else {
          _strapAWorld.copy(side < 0 ? _strapHitchLWorld : _strapHitchRWorld);
        }

        _strapBWorld.copy(side < 0 ? _strapLeftHWorld : _strapRightHWorld);
        _strapALocal.copy(_strapAWorld);
        _strapBLocal.copy(_strapBWorld);
        cart.meshGroup.worldToLocal(_strapALocal);
        cart.meshGroup.worldToLocal(_strapBLocal);

        _strapDir.subVectors(_strapBLocal, _strapALocal);
        const len = _strapDir.length();
        if (len < 0.08 || len > 9.0) {
          strap.visible = false;
          continue;
        }
        strap.visible = true;
        _strapMid.addVectors(_strapALocal, _strapBLocal).multiplyScalar(0.5);
        strap.position.copy(_strapMid);
        strap.scale.set(1, 1, len);
        _strapDir.divideScalar(len);
        strap.quaternion.setFromUnitVectors(_strapUnitZ, _strapDir);
      }
    }

    for (let i = strapIdx; i < straps.length; i++) {
      straps[i].visible = false;
    }
  }

  public resolveSavedEntitiesClearance(): void {
    const allCartBoxes = this.exportDynamicBoxObstacles();
    for (let i = 0; i < this.carts.length; i++) {
      const cart = this.carts[i];
      const spec = CART_SPECS[cart.sizeClass];
      const halfW = Math.max(spec.bedWidth * 0.5, spec.axleHalfWidth * 0.88);
      const halfD = spec.bedLength * 0.5;
      depenetrateRectFromWorld(
        cart.position,
        cart.yaw,
        halfW,
        halfD,
        1.55,
        this.callbacks.queryCollidersNear,
        allCartBoxes,
        cart.id,
      );
      cart.meshGroup.position.copy(cart.position);
      for (let p = 0; p < cart.hitchedAnimalIds.length; p++) {
        const a = this.wildlife.getAnimalById(cart.hitchedAnimalIds[p]);
        if (a && !a.isDead) {
          this.placePullerAtHitch(cart, a, p, cart.hitchedAnimalIds.length);
        }
      }
    }

    // Also depenetrate any saved unhitched / mounted animals restored inside rocks or buildings
    const liveAnimals = this.wildlife.getAnimals();
    const updatedCartBoxes = this.exportDynamicBoxObstacles();
    for (let i = 0; i < liveAnimals.length; i++) {
      const a = liveAnimals[i];
      if (!a || a.isDead || a.cartId) continue;
      const colProf = a.getCollisionProfile(_cartProfileScratch);
      depenetrateBodyFromWorld(
        a.position,
        a.yaw,
        colProf,
        this.callbacks.queryCollidersNear,
        updatedCartBoxes,
        a.id,
        a.hasCapability('canRide') ? CollisionLayer.RIDEABLE_ANIMAL : CollisionLayer.ANIMAL,
      );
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

  public setCartDebugCalibrationVisible(cartId: string, visible: boolean): void {
    const cart = this.getCartById(cartId);
    if (!cart) return;
    let gizmoGroup = cart.meshGroup.getObjectByName('DevCartCalibrationGizmos') as
      | THREE.Group
      | undefined;
    if (!isDeveloperToolsEnabled()) {
      if (gizmoGroup) gizmoGroup.visible = false;
      return;
    }
    if (!visible) {
      if (gizmoGroup) gizmoGroup.visible = false;
      return;
    }
    if (!gizmoGroup) {
      gizmoGroup = new THREE.Group();
      gizmoGroup.name = 'DevCartCalibrationGizmos';
      const spec = CART_SPECS[cart.sizeClass];
      const mkMarker = (color: number, radius = 0.06): THREE.Mesh =>
        new THREE.Mesh(
          new THREE.SphereGeometry(radius, 8, 6),
          new THREE.MeshBasicMaterial({ color, depthTest: false }),
        );
      for (let i = 0; i < spec.seatLayouts.length; i++) {
        const sl = spec.seatLayouts[i];
        const m = mkMarker(i === 0 ? 0x22c55e : 0x38bdf8, 0.06);
        m.position.set(sl.localX, sl.benchSurfaceY, sl.localZ);
        gizmoGroup.add(m);
      }
      const hL = mkMarker(0xf59e0b, 0.05);
      hL.position.set(-cart.crossbarHalfW, cart.crossbarLocalY, cart.crossbarLocalZ);
      const hR = mkMarker(0xf59e0b, 0.05);
      hR.position.set(cart.crossbarHalfW, cart.crossbarLocalY, cart.crossbarLocalZ);
      gizmoGroup.add(hL, hR);
      cart.meshGroup.add(gizmoGroup);
    }
    gizmoGroup.visible = true;
  }

  public dispose(): void {
    this.clearAll();
  }
}
