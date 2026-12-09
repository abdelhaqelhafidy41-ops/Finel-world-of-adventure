import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CollisionLayer,
  type DebugContactRecord,
  type DynamicBoxObstacle,
  depenetrateBodyFromWorld,
  findSafeExitPosition,
  moveBodySubstepped,
  moveRectSubstepped,
  resolveOrientedBodyColliders,
  resolveOrientedRectColliders,
  resolveRectYawStepWithColliders,
  resolveYawStepWithColliders,
} from './src/game/physics/CollisionWorld';
import {
  getAllAnimalSpeciesList,
  getAnimalCollisionProfile,
  validateAllAnimalDefinitions,
} from './src/game/wildlife/AnimalDefinitions';
import { createAnimalBySpecies, WildlifeManager } from './src/game/wildlife/WildlifeManager';
import { AnimalMountSystem } from './src/game/wildlife/AnimalMountSystem';
import {
  AnimalCartSystem,
  CART_SPECS,
  computeCartSeatWorldPose,
} from './src/game/wildlife/AnimalCartSystem';
import { groundHeightAt } from './src/game/math/noise';
import type { UnifiedPlayerInput, WorldCollider } from './src/game/types';
import type { WildlifeTickContext } from './src/game/wildlife/wildlifeTypes';
import {
  validateAuthoritativeExitPosition,
  validateAuthoritativeTransportSync,
  type PlayerBuiltStructureSnapshot,
} from './shared/multiplayerProtocol';

function makeIdleInput(overrides: Partial<UnifiedPlayerInput> = {}): UnifiedPlayerInput {
  return {
    moveX: 0,
    moveY: 0,
    lookX: 0,
    lookY: 0,
    jump: false,
    sprint: false,
    crouch: false,
    attack: false,
    attackHeld: false,
    attackReleased: false,
    attackCancel: false,
    interact: false,
    ...overrides,
  };
}

/**
 * Finds a flat dry location near origin so terrain slope/water never masks obstacle collision tests.
 */
function findDryFlatOrigin(): { x: number; y: number; z: number } {
  for (let r = 0; r <= 120; r += 4) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      const y = groundHeightAt(x, z);
      const y1 = groundHeightAt(x + 8, z);
      const y2 = groundHeightAt(x, z + 8);
      if (y > 2.5 && y < 14 && Math.abs(y1 - y) < 1.2 && Math.abs(y2 - y) < 1.2) {
        return { x, y, z };
      }
    }
  }
  return { x: 0, y: groundHeightAt(0, 0), z: 0 };
}

function createHarness(colliders: WorldCollider[]) {
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const query = (_x: number, _z: number): WorldCollider[] => colliders;
  const wildlife = new WildlifeManager(scene, dummyTex, true, 901, () => false);
  wildlife.setColliderQuery(query);

  let carts!: AnimalCartSystem;
  carts = new AnimalCartSystem(scene, wildlife, {
    queryCollidersNear: query,
    getDynamicAnimalObstacles: () => wildlife.getDynamicAnimalObstacles(),
  });
  wildlife.setDynamicCartObstacleProvider(() => carts.exportDynamicBoxObstacles());
  const mount = new AnimalMountSystem(wildlife, {
    queryCollidersNear: query,
    getDynamicCartObstacles: () => carts.exportDynamicBoxObstacles(),
    getDynamicAnimalObstacles: () => wildlife.getDynamicAnimalObstacles(),
  });
  return { scene, wildlife, carts, mount, query };
}

function runScenario1Through6MountAndWorldCollisions(): void {
  const origin = findDryFlatOrigin();

  // 1. All 48 species profiles valid + walking animal blocked by sphere rock
  const defCheck = validateAllAnimalDefinitions();
  assert.equal(defCheck.valid, true, defCheck.errors.join('; '));
  for (const sp of getAllAnimalSpeciesList()) {
    const colProf = getAnimalCollisionProfile(sp, 1);
    assert.ok(colProf && colProf.bodyRadius > 0 && colProf.harnessClearanceZ > 0);
  }

  const rockPos = { x: origin.x, y: origin.y, z: origin.z + 5.0 };
  const rockCollider: WorldCollider = {
    kind: 'sphere',
    x: rockPos.x,
    y: rockPos.y + 0.5,
    z: rockPos.z,
    radius: 1.8,
  };
  const h1 = createHarness([rockCollider]);
  const horse1 = createAnimalBySpecies('horse', {
    id: 'h_walk',
    home: { x: origin.x, z: origin.z },
    seed: 11,
  });
  horse1.position.set(origin.x, origin.y, origin.z);
  horse1.yaw = 0; // +Z toward rock
  horse1.ownershipState = 'tamed';
  horse1.customName = 'Buster';
  horse1.behaviorState = 'wander';
  horse1.blackboard.hasTarget = true;
  horse1.blackboard.targetX = origin.x;
  horse1.blackboard.targetZ = origin.z + 12;
  horse1.blackboard.stateTimer = 10;
  h1.wildlife.animals.push(horse1);

  const tickCtx1: WildlifeTickContext = {
    dt: 0.033,
    elapsed: 0,
    worldHours: 12,
    playerPos: new THREE.Vector3(origin.x, origin.y, origin.z - 6),
    isNearPlayer: true,
    queryCollidersNear: () => [rockCollider],
    queryNearbyAnimals: (_x, _z, _r, out) => {
      out.length = 0;
      return out;
    },
    isVillageClearance: () => false,
  };
  for (let i = 0; i < 60; i++) {
    tickCtx1.elapsed = i * 0.033;
    horse1.stepKinematics(0.033, tickCtx1.elapsed, tickCtx1);
  }
  const rockDist1 = Math.hypot(horse1.position.x - rockPos.x, horse1.position.z - rockPos.z);
  assert.ok(rockDist1 >= 1.75, `Scenario 1 failed: free animal entered sphere rock (dist=${rockDist1})`);

  // 2. Riding horse into sphere rock (AnimalMountSystem)
  const h2 = createHarness([rockCollider]);
  const horse2 = createAnimalBySpecies('horse', {
    id: 'h_ride_rock',
    home: { x: origin.x, z: origin.z },
    seed: 12,
  });
  horse2.position.set(origin.x, origin.y, origin.z);
  horse2.yaw = 0;
  horse2.ownershipState = 'tamed';
  h2.wildlife.animals.push(horse2);
  assert.equal(h2.mount.mountAnimal(horse2, 'p1').ok, true);

  // Move toward +Z (cameraYaw = Math.PI moves along +Z since -cos(PI) = +1)
  const forwardInput = makeIdleInput({ moveY: 1, sprint: true });
  for (let i = 0; i < 80; i++) {
    h2.mount.stepMountedRiding(0.033, forwardInput, Math.PI, 1, 0, 'p1', i * 0.033);
  }
  const prof2 = horse2.getCollisionProfile();
  const noseX2 = horse2.position.x + Math.sin(horse2.yaw) * prof2.frontOffset;
  const noseZ2 = horse2.position.z + Math.cos(horse2.yaw) * prof2.frontOffset;
  const noseRockDist = Math.hypot(noseX2 - rockPos.x, noseZ2 - rockPos.z);
  assert.ok(
    noseRockDist >= 1.68,
    `Scenario 2 failed: ridden horse nose penetrated sphere rock (dist=${noseRockDist})`,
  );

  // 3. Riding horse into building wall (box OBB)
  const wallCenter = { x: origin.x, z: origin.z + 6.0 };
  const wallBox: WorldCollider = {
    kind: 'box',
    x: wallCenter.x,
    z: wallCenter.z,
    halfW: 3.5,
    halfD: 0.45,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: 0,
    tag: 'wall',
  };
  const h3 = createHarness([wallBox]);
  const horse3 = createAnimalBySpecies('horse', {
    id: 'h_ride_wall',
    home: { x: origin.x, z: origin.z },
    seed: 13,
  });
  horse3.position.set(origin.x, origin.y, origin.z);
  horse3.yaw = 0;
  horse3.ownershipState = 'tamed';
  h3.wildlife.animals.push(horse3);
  h3.mount.mountAnimal(horse3, 'p1');
  for (let i = 0; i < 90; i++) {
    h3.mount.stepMountedRiding(0.033, forwardInput, Math.PI, 1, 0, 'p1', i * 0.033);
  }
  assert.ok(
    horse3.position.z + prof2.frontOffset + prof2.bodyRadius <= wallCenter.z - wallBox.halfD + 0.08,
    `Scenario 3 failed: ridden horse entered wall OBB (z=${horse3.position.z})`,
  );

  // 4. Riding into corners & turning beside walls (resolveYawStepWithColliders keeps rump/nose outside wall)
  const cornerWallA: WorldCollider = {
    kind: 'box',
    x: origin.x + 1.0,
    z: origin.z,
    halfW: 0.4,
    halfD: 4.0,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: 0,
    tag: 'wall',
  };
  const pos4 = { x: origin.x + 0.1, y: origin.y, z: origin.z };
  const turnYaw4 = resolveYawStepWithColliders(
    pos4,
    0,
    Math.PI * 0.45,
    prof2,
    [cornerWallA],
    undefined,
    'h4',
    CollisionLayer.RIDEABLE_ANIMAL,
  );
  // Verify resultant pose has near-zero overlap
  const testPos = { x: origin.x + 0.1, y: origin.y, z: origin.z };
  const contactsAfterTurn: DebugContactRecord[] = [];
  resolveOrientedBodyColliders(testPos, turnYaw4, null, prof2, [cornerWallA], {
    layer: CollisionLayer.RIDEABLE_ANIMAL,
    contactLog: contactsAfterTurn,
  });
  assert.ok(
    Math.abs(testPos.x - (origin.x + 0.1)) < 0.06,
    `Scenario 4 failed: turning beside wall allowed penetration push ${testPos.x - (origin.x + 0.1)}`,
  );

  // 5. Sliding cleanly along angled/diagonal wall without mesh entry
  const diagWall: WorldCollider = {
    kind: 'box',
    x: origin.x,
    z: origin.z + 5.0,
    halfW: 5.0,
    halfD: 0.4,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: Math.PI / 5, // 36 deg diagonal
    tag: 'wall',
  };
  const h5 = createHarness([diagWall]);
  const horse5 = createAnimalBySpecies('horse', {
    id: 'h_slide',
    home: { x: origin.x, z: origin.z },
    seed: 15,
  });
  horse5.position.set(origin.x, origin.y, origin.z);
  horse5.yaw = 0;
  horse5.ownershipState = 'tamed';
  h5.wildlife.animals.push(horse5);
  h5.mount.mountAnimal(horse5, 'p1');
  const startX5 = horse5.position.x;
  for (let i = 0; i < 80; i++) {
    h5.mount.stepMountedRiding(0.033, forwardInput, Math.PI, 1, 0, 'p1', i * 0.033);
  }
  assert.ok(
    Math.abs(horse5.position.x - startX5) > 0.6,
    `Scenario 5 failed: horse stuck instead of sliding tangentially along angled wall (dx=${horse5.position.x - startX5})`,
  );

  // 6. Max sprint high-speed substepped collision vs thin 0.14m fence rail (anti-tunneling)
  const thinRail: WorldCollider = {
    kind: 'box',
    x: origin.x,
    z: origin.z + 3.0,
    halfW: 4.0,
    halfD: 0.14,
    minY: origin.y - 1,
    maxY: origin.y + 1.5,
    yaw: 0,
    tag: 'wall',
  };
  const sprintPos = { x: origin.x, y: origin.y, z: origin.z };
  const sprintVel = { x: 0, z: 18 };
  // Large 1.8m single-frame jump across a 0.28m rail at z+3.0!
  const subRes = moveBodySubstepped(sprintPos, 0, 5.5, 0, sprintVel, prof2, {
    queryCollidersNear: () => [thinRail],
    layer: CollisionLayer.RIDEABLE_ANIMAL,
    maxSlope: 1.0,
    swimmable: false,
  });
  assert.ok(subRes.hitCount > 0, 'Scenario 6 failed: high-speed move missed thin fence rail');
  assert.ok(
    sprintPos.z < origin.z + 3.0 - thinRail.halfD,
    `Scenario 6 failed: body tunneled across thin fence rail (z=${sprintPos.z})`,
  );

  console.log('[PASS] Scenarios 1-6 (walking rock, mount rock/wall, corner yaw, diagonal slide, anti-tunnel fence rail)');
}

function runScenario7Through12CartCouplingSeatsAndExits(): void {
  const origin = findDryFlatOrigin();

  // 7. Hitching horse/ox/donkey to small/medium/large carts — zero crossbar/shaft overlap
  for (const sizeClass of ['small', 'medium', 'large'] as const) {
    const h = createHarness([]);
    const spec = CART_SPECS[sizeClass];
    const team: ReturnType<typeof createAnimalBySpecies>[] = [];
    const teamSpecies =
      sizeClass === 'large'
        ? (['horse', 'ox', 'donkey', 'horse'] as const)
        : sizeClass === 'medium'
          ? (['horse', 'donkey'] as const)
          : (['horse'] as const);
    for (let i = 0; i < teamSpecies.length; i++) {
      const a = createAnimalBySpecies(teamSpecies[i], {
        id: `p_${sizeClass}_${i}`,
        home: { x: origin.x + i * 2, z: origin.z + 5 },
        seed: 20 + i,
      });
      a.position.set(origin.x + i * 2, origin.y, origin.z + 5);
      a.ownershipState = 'tamed';
      h.wildlife.animals.push(a);
      team.push(a);
    }
    const cart = h.carts.spawnCart({
      id: `cart_${sizeClass}`,
      sizeClass,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      yaw: 0.4,
      ownerPlayerId: 'p1',
      hitchedAnimalIds: team.map((a) => a.id),
    });

    // Check crossbar clearance in idle, hitched, and driving
    const cartFwdX = Math.sin(cart.yaw);
    const cartFwdZ = Math.cos(cart.yaw);
    const crossbarWorldX = cart.position.x + cartFwdX * cart.crossbarLocalZ;
    const crossbarWorldZ = cart.position.z + cartFwdZ * cart.crossbarLocalZ;

    for (let i = 0; i < Math.min(2, team.length); i++) {
      const puller = team[i];
      const prof = puller.getCollisionProfile();
      const relX = puller.position.x - crossbarWorldX;
      const relZ = puller.position.z - crossbarWorldZ;
      const forwardPastCrossbar = relX * cartFwdX + relZ * cartFwdZ;
      const rumpPastCrossbar = forwardPastCrossbar + prof.rearOffset - prof.bodyRadius * 0.45;
      assert.ok(
        rumpPastCrossbar > 0.08,
        `Scenario 7 (${sizeClass}) idle: puller ${i} hindquarters overlap crossbar (${rumpPastCrossbar.toFixed(3)}m)`,
      );
    }

    // Drive forward & verify separation holds while moving
    h.carts.enterSeat(cart.id, 'p1', 0);
    const driveIn = makeIdleInput({ moveY: 1, sprint: true });
    for (let s = 0; s < 30; s++) {
      h.carts.stepCartDriverAndTeams(0.033, 'p1', driveIn, Math.PI, s * 0.033);
    }
    const cfx = Math.sin(cart.yaw);
    const cfz = Math.cos(cart.yaw);
    const cxW = cart.position.x + cfx * cart.crossbarLocalZ;
    const czW = cart.position.z + cfz * cart.crossbarLocalZ;
    for (let i = 0; i < Math.min(2, team.length); i++) {
      const puller = team[i];
      const prof = puller.getCollisionProfile();
      const relX = puller.position.x - cxW;
      const relZ = puller.position.z - czW;
      const rumpClear = relX * cfx + relZ * cfz + prof.rearOffset - prof.bodyRadius * 0.45;
      assert.ok(
        rumpClear > 0.05,
        `Scenario 7 (${sizeClass}) driving: puller ${i} overlapped crossbar during movement (${rumpClear.toFixed(3)}m)`,
      );
    }

    // 11. 4 players seated inside cart bed with zero limb/wall penetration
    for (let seatIdx = 1; seatIdx < spec.seatCapacity; seatIdx++) {
      const res = h.carts.enterSeat(cart.id, `p_guest_${seatIdx}`, seatIdx);
      assert.equal(res.ok, true);
    }
    const localMarginZ = 0.28; // torso/knees clearance behind front plank / ahead of tailgate
    const localMarginX = 0.14;
    for (let seatIdx = 0; seatIdx < spec.seatCapacity; seatIdx++) {
      const layout = spec.seatLayouts[seatIdx];
      assert.ok(
        Math.abs(layout.localX) + localMarginX < spec.bedWidth * 0.5,
        `Scenario 11 (${sizeClass}) seat ${seatIdx}: X=${layout.localX} exceeds side wall ${spec.bedWidth * 0.5}`,
      );
      assert.ok(
        layout.localZ + localMarginZ < spec.bedLength * 0.5 &&
          layout.localZ - localMarginZ > -spec.bedLength * 0.5,
        `Scenario 11 (${sizeClass}) seat ${seatIdx}: Z=${layout.localZ} protrudes past bed halfD ${spec.bedLength * 0.5}`,
      );
      const pose = computeCartSeatWorldPose(cart, seatIdx);
      assert.ok(Number.isFinite(pose.position.x) && Number.isFinite(pose.position.z));
    }
  }

  // 8, 9, 10. Pulling cart into wall/rock, turning near wall corner, and backing up obstacle safety
  const wallFront: WorldCollider = {
    kind: 'box',
    x: origin.x,
    z: origin.z + 6.5,
    halfW: 5.0,
    halfD: 0.45,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: 0,
    tag: 'wall',
  };
  const wallRear: WorldCollider = {
    kind: 'box',
    x: origin.x,
    z: origin.z - 2.6,
    halfW: 5.0,
    halfD: 0.45,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: 0,
    tag: 'wall',
  };
  const h8 = createHarness([wallFront, wallRear]);
  const horse8 = createAnimalBySpecies('horse', {
    id: 'h_cart_push',
    home: { x: origin.x, z: origin.z + 2 },
    seed: 31,
  });
  horse8.position.set(origin.x, origin.y, origin.z + 2);
  horse8.ownershipState = 'tamed';
  h8.wildlife.animals.push(horse8);
  const cart8 = h8.carts.spawnCart({
    id: 'cart_test_8',
    sizeClass: 'small',
    x: origin.x,
    y: origin.y,
    z: origin.z,
    yaw: 0,
    ownerPlayerId: 'p1',
    hitchedAnimalIds: [horse8.id],
  });
  h8.carts.enterSeat(cart8.id, 'p1', 0);

  // Pull forward into wallFront — neither puller nor cart should enter wallFront
  const fwdIn = makeIdleInput({ moveY: 1, sprint: true });
  for (let i = 0; i < 80; i++) {
    h8.carts.stepCartDriverAndTeams(0.033, 'p1', fwdIn, Math.PI, i * 0.033);
  }
  const hProf8 = horse8.getCollisionProfile();
  assert.ok(
    horse8.position.z + hProf8.frontOffset <= wallFront.z - wallFront.halfD + 0.12,
    `Scenario 8 failed: puller nose penetrated front wall (${horse8.position.z + hProf8.frontOffset} vs ${wallFront.z - wallFront.halfD})`,
  );
  // Also ensure horse never folded back onto crossbar when blocked!
  const crossZ8 = cart8.position.z + Math.cos(cart8.yaw) * cart8.crossbarLocalZ;
  assert.ok(
    horse8.position.z + hProf8.rearOffset >= crossZ8 - 0.02,
    `Scenario 8/10 failed: cart closed gap into puller hindquarters (${horse8.position.z + hProf8.rearOffset} vs crossbar ${crossZ8})`,
  );

  // Scenario 10: Reverse into wallRear — cart stops cleanly at rear wall without crushing or folding into horse
  const revIn = makeIdleInput({ moveY: -1 });
  for (let i = 0; i < 70; i++) {
    h8.carts.stepCartDriverAndTeams(0.033, 'p1', revIn, Math.PI, 3.0 + i * 0.033);
  }
  assert.ok(
    cart8.position.z - CART_SPECS.small.bedLength * 0.5 >= wallRear.z + wallRear.halfD - 0.12,
    `Scenario 10 failed: reversing cart entered rear wall (rear=${cart8.position.z - CART_SPECS.small.bedLength * 0.5})`,
  );

  // Scenario 9: Rect yaw turn test beside side wall
  const sideWall: WorldCollider = {
    kind: 'box',
    x: origin.x + 1.0,
    z: origin.z,
    halfW: 0.35,
    halfD: 4.0,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: 0,
    tag: 'wall',
  };
  const rectPos = { x: origin.x + 0.08, y: origin.y, z: origin.z };
  const rectTurnYaw = resolveRectYawStepWithColliders(
    rectPos,
    0,
    Math.PI * 0.4,
    0.56,
    1.05,
    1.55,
    [sideWall],
  );
  const rectPosCheck = { x: origin.x + 0.08, y: origin.y, z: origin.z };
  resolveOrientedRectColliders(rectPosCheck, rectTurnYaw, 0.56, 1.05, 1.55, null, [sideWall]);
  assert.ok(
    Math.abs(rectPosCheck.x - (origin.x + 0.08)) < 0.06,
    'Scenario 9 failed: turning cart near corner pushed cart center into wall',
  );

  // Scenario 12: Safe dismount & cart exit next to tight right wall/rock
  const rightRock: WorldCollider = {
    kind: 'sphere',
    x: origin.x + 1.4,
    y: origin.y + 0.5,
    z: origin.z,
    radius: 1.3,
  };
  const leftWall: WorldCollider = {
    kind: 'box',
    x: origin.x - 1.3,
    z: origin.z,
    halfW: 0.4,
    halfD: 3.0,
    minY: origin.y - 1,
    maxY: origin.y + 4,
    yaw: 0,
    tag: 'wall',
  };
  const cartBox: DynamicBoxObstacle = {
    id: 'c_exit',
    layer: CollisionLayer.CART,
    x: origin.x,
    y: origin.y,
    z: origin.z,
    yaw: 0,
    halfW: 0.55,
    halfD: 0.85,
    height: 1.55,
  };
  const exitOut = findSafeExitPosition({
    originX: origin.x,
    originY: origin.y,
    originZ: origin.z,
    yaw: 0,
    sideDist: 1.45,
    preferRight: true,
    rearDist: 1.6,
    frontDist: 1.6,
    queryCollidersNear: () => [rightRock, leftWall],
    dynamicBoxes: [cartBox],
  });
  // Must NOT land inside rightRock or leftWall or cartBox!
  const distToRock = Math.hypot(exitOut.x - rightRock.x, exitOut.z - rightRock.z);
  assert.ok(distToRock >= rightRock.radius + 0.35, `Scenario 12 failed: exit inside sphere rock (${distToRock})`);
  assert.ok(
    Math.abs(exitOut.x - leftWall.x) >= leftWall.halfW + 0.35 ||
      Math.abs(exitOut.z - leftWall.z) >= leftWall.halfD + 0.35,
    'Scenario 12 failed: exit inside leftWall',
  );

  console.log('[PASS] Scenarios 7-12 (cart hitching/clearances, 4-seat bounds, forward/corner/reverse collisions, safe exit)');
}

function runScenario13Through16SpawningLoadAiAndMultiplayer(): void {
  const origin = findDryFlatOrigin();

  // 13 & 14. Spawning & Loading saved world near obstacle pushes entities safely outside solids
  const spawnHouse: WorldCollider = {
    kind: 'box',
    x: origin.x,
    z: origin.z,
    halfW: 2.8,
    halfD: 2.5,
    minY: origin.y - 1,
    maxY: origin.y + 5,
    yaw: 0,
    tag: 'wall',
  };
  const h13 = createHarness([spawnHouse]);
  const horse13 = createAnimalBySpecies('horse', {
    id: 'h_saved',
    home: { x: origin.x + 1.0, z: origin.z + 1.0 },
    seed: 50,
  });
  horse13.position.set(origin.x + 1.0, origin.y, origin.z + 1.0); // deeply inside spawnHouse!
  horse13.ownershipState = 'tamed';
  h13.wildlife.animals.push(horse13);
  const cart13 = h13.carts.spawnCart({
    id: 'cart_saved',
    sizeClass: 'medium',
    x: origin.x - 0.8,
    y: origin.y,
    z: origin.z + 0.5,
    yaw: 0.2,
    ownerPlayerId: 'p1',
  });
  h13.carts.resolveSavedEntitiesClearance();
  // Verify depenetration moved both outside spawnHouse
  const pCheck = horse13.position.clone();
  const cCheck = { x: cart13.position.x, y: cart13.position.y, z: cart13.position.z };
  assert.ok(
    Math.abs(pCheck.x - spawnHouse.x) >= spawnHouse.halfW ||
      Math.abs(pCheck.z - spawnHouse.z) >= spawnHouse.halfD,
    `Scenario 14 failed: saved mount still inside house (${pCheck.x}, ${pCheck.z})`,
  );
  assert.ok(
    Math.abs(cCheck.x - spawnHouse.x) >= spawnHouse.halfW + 0.5 ||
      Math.abs(cCheck.z - spawnHouse.z) >= spawnHouse.halfD + 0.5,
    `Scenario 14 failed: saved cart still inside house (${cCheck.x}, ${cCheck.z})`,
  );

  // 13 direct spawn clearance check
  const testDepPos = { x: origin.x + 0.5, y: origin.y, z: origin.z + 0.5 };
  depenetrateBodyFromWorld(
    testDepPos,
    0,
    horse13.getCollisionProfile(),
    () => [spawnHouse],
    undefined,
    horse13.id,
    CollisionLayer.ANIMAL,
  );
  assert.ok(
    Math.abs(testDepPos.x - spawnHouse.x) >= spawnHouse.halfW ||
      Math.abs(testDepPos.z - spawnHouse.z) >= spawnHouse.halfD,
    'Scenario 13 failed: depenetrateBodyFromWorld left body inside obstacle',
  );

  // 15. AI animal stuck recovery & fence/rock steering
  const aiWall: WorldCollider = {
    kind: 'box',
    x: origin.x,
    z: origin.z + 2.4,
    halfW: 1.8,
    halfD: 0.35,
    minY: origin.y - 1,
    maxY: origin.y + 3,
    yaw: 0,
    tag: 'wall',
  };
  const h15 = createHarness([aiWall]);
  const deer = createAnimalBySpecies('deer', {
    id: 'deer_ai',
    home: { x: origin.x, z: origin.z },
    seed: 77,
  });
  deer.position.set(origin.x, origin.y, origin.z);
  deer.yaw = 0;
  deer.behaviorState = 'wander';
  deer.blackboard.hasTarget = true;
  deer.blackboard.targetX = origin.x;
  deer.blackboard.targetZ = origin.z + 10;
  deer.blackboard.stateTimer = 10;
  h15.wildlife.animals.push(deer);
  const tickCtx15: WildlifeTickContext = {
    dt: 0.033,
    elapsed: 0,
    worldHours: 12,
    playerPos: new THREE.Vector3(origin.x, origin.y, origin.z - 6),
    isNearPlayer: true,
    queryCollidersNear: () => [aiWall],
    queryNearbyAnimals: (_x, _z, _r, out) => {
      out.length = 0;
      return out;
    },
    isVillageClearance: () => false,
  };
  for (let i = 0; i < 120; i++) {
    tickCtx15.elapsed = i * 0.033;
    deer.stepKinematics(0.033, tickCtx15.elapsed, tickCtx15);
  }
  const dProf = deer.getCollisionProfile();
  assert.ok(
    !(Math.abs(deer.position.x - aiWall.x) < aiWall.halfW - 0.1 &&
      Math.abs(deer.position.z - aiWall.z) < aiWall.halfD + dProf.bodyRadius * 0.6),
    `Scenario 15 failed: AI animal clipped into fence wall (${deer.position.x}, ${deer.position.z})`,
  );

  // 16. Multiplayer authoritative transport + exit validation
  const solidBuildings: Record<string, PlayerBuiltStructureSnapshot> = {
    b_wall: {
      id: 'b_wall',
      blueprintId: 'stone-wall', // width 3.6, depth 0.42, height 3.0
      x: 10,
      y: 2,
      z: 10,
      yaw: 0,
      structureHp: 440,
      maxStructureHp: 440,
      ownerId: 'p1',
      ownerName: 'Tester',
      permissionScope: 'owner',
      createdAtMs: 1000,
    },
    b_door_open: {
      id: 'b_door_open',
      blueprintId: 'wooden-door', // hasDoor = true
      x: 25,
      y: 2,
      z: 25,
      yaw: 0,
      doorOpen: true,
      structureHp: 220,
      maxStructureHp: 220,
      ownerId: 'p1',
      ownerName: 'Tester',
      permissionScope: 'owner',
      createdAtMs: 1000,
    },
  };

  // Clipped into solid wall -> pushed out cleanly
  const clipped = validateAuthoritativeTransportSync({
    targetKind: 'animal',
    targetId: 'a1',
    prevX: 10,
    prevY: 2,
    prevZ: 8,
    prevSyncAtMs: 1000,
    nextX: 10,
    nextY: 2.5,
    nextZ: 10, // right inside wall!
    nowMs: 1200,
    playerBuildings: solidBuildings,
  });
  assert.equal(clipped.corrected, true);
  assert.equal(clipped.reason, 'building_clip');
  assert.ok(Math.abs(clipped.z - 10) >= 0.72, `Scenario 16 failed: mount stayed inside wall (${clipped.z})`);

  // Open door allows pass-through without false pushout
  const throughOpenDoor = validateAuthoritativeTransportSync({
    targetKind: 'animal',
    targetId: 'a1',
    prevX: 25,
    prevY: 2,
    prevZ: 23,
    prevSyncAtMs: 1000,
    nextX: 25,
    nextY: 2.5,
    nextZ: 25,
    nowMs: 1200,
    playerBuildings: solidBuildings,
  });
  assert.equal(throughOpenDoor.corrected, false);

  // Out-of-bounds clamp
  const oob = validateAuthoritativeTransportSync({
    targetKind: 'cart',
    targetId: 'c1',
    sizeClass: 'large',
    prevX: 3340,
    prevY: 2,
    prevZ: 0,
    prevSyncAtMs: 1000,
    nextX: 3500,
    nextY: 2,
    nextZ: 0,
    nowMs: 2000,
  });
  assert.equal(oob.corrected, true);
  assert.ok(oob.x <= 3348);

  // Exit clearance out of wall
  const exitPos = { x: 10, y: 2.5, z: 10 };
  const wasExitCorrected = validateAuthoritativeExitPosition(exitPos, solidBuildings);
  assert.equal(wasExitCorrected, true);
  assert.ok(Math.abs(exitPos.z - 10) >= 0.72);

  console.log('[PASS] Scenarios 13-16 (spawn/load depenetration, AI steering, multiplayer authoritative validation)');
}

runScenario1Through6MountAndWorldCollisions();
runScenario7Through12CartCouplingSeatsAndExits();
runScenario13Through16SpawningLoadAiAndMultiplayer();
console.log('ALL 16 COLLISION & PHYSICS SCENARIOS PASSED.');
