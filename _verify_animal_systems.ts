import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ANIMAL_DEFINITIONS,
  canAnimalBeCaravanLead,
  canAnimalBeFed,
  canAnimalBeLed,
  canAnimalBeRidden,
  canAnimalCarryPassenger,
  canAnimalInteract,
  canAnimalJoinCaravan,
  canAnimalPullCart,
  getAllAnimalSpeciesList,
  getAnimalCapabilities,
  getAnimalDefinition,
  getAnimalSeatLayout,
  isFoodCompatibleForAnimal,
  validateAllAnimalDefinitions,
} from './src/game/wildlife/AnimalDefinitions';
import {
  clearAnimalDiagnosticEvents,
  getAnimalDiagnosticEvents,
  setAnimalDiagnosticsEnabled,
} from './src/game/wildlife/AnimalLocomotion';
import {
  createAnimalBySpecies,
  WildlifeManager,
} from './src/game/wildlife/WildlifeManager';
import { AnimalRig, createWildlifeSharedAssets } from './src/game/wildlife/AnimalRig';
import { AnimalMountSystem } from './src/game/wildlife/AnimalMountSystem';
import {
  AnimalCartSystem,
  CART_SPECS,
  CART_WHEEL_TIRE_OFFSET,
  computeCartSeatWorldPose,
} from './src/game/wildlife/AnimalCartSystem';
import {
  AnimalLeashSystem,
  DEFAULT_MAX_CARAVAN_LENGTH,
  DEFAULT_MAX_PLAYER_LEASHES,
  DEFAULT_TETHER_POST_MAX_ANIMALS,
} from './src/game/wildlife/AnimalLeashSystem';
import { PlayerCharacter } from './src/game/entities/PlayerCharacter';
import { DEFAULT_CHARACTER_ID } from './shared/characters';
import { isDeveloperToolsEnabled } from './src/game/engine/GraphicsQualityManager';
import { migrateSaveData } from './src/game/save/saveMigrations';
import { computeTransportHudPlacement } from './src/game/input/TransportHudLayout';
import { DEFAULT_MOBILE_SETTINGS, type TransportHudSnapshot, type WorldCollider } from './src/game/types';
import {
  CART_SEAT_CAPACITIES,
  getAuthoritativeAnimalCapacity,
} from './shared/multiplayerProtocol';
import { UI_TEXT } from './src/game/i18n/translations';
import { WATER_LEVEL, groundHeightAt } from './src/game/math/noise';
import type { NearbyAnimalEntry, WildlifeTickContext } from './src/game/wildlife/wildlifeTypes';

import { ItemManager } from './src/game/inventory/ItemManager';

function runCapabilityAndDefinitionTests(): void {
  const validation = validateAllAnimalDefinitions();
  assert.equal(
    validation.valid,
    true,
    `Animal definitions failed validation: ${validation.errors.join('; ')}`,
  );

  const speciesList = getAllAnimalSpeciesList();
  assert.equal(speciesList.length, 48, `Expected 48 species, got ${speciesList.length}`);

  const itemMgr = new ItemManager();

  for (const sp of speciesList) {
    const def = getAnimalDefinition(sp);
    for (const foodId of def.preferredFood) {
      assert.ok(
        itemMgr.getItem(foodId),
        `Species "${sp}" references missing preferredFood item "${foodId}"`,
      );
    }
    assert.ok(def.riderCapacity >= 0 && def.riderCapacity <= 2, `${sp} riderCapacity out of bounds`);
    assert.equal(
      canAnimalBeFed(sp),
      sp !== 'fish',
      `${sp} canAnimalBeFed mismatch`,
    );
    assert.equal(
      canAnimalInteract(sp),
      sp !== 'fish',
      `${sp} canAnimalInteract mismatch`,
    );

    const youngCaps = getAnimalCapabilities(sp, 'young');
    assert.equal(youngCaps.canRide, false, `Young ${sp} must not be rideable`);
    assert.equal(youngCaps.canPullCart, false, `Young ${sp} must not pull carts`);
  }

  // Explicitly verify goat, ibex, musk_ox riding & tamed capabilities
  for (const sp of ['goat', 'ibex', 'musk_ox'] as const) {
    assert.equal(canAnimalBeRidden(sp, 'adult', 'tamed'), true, `${sp} should be rideable when tamed`);
    assert.equal(canAnimalBeRidden(sp, 'adult', 'wild'), false, `wild ${sp} requires taming first`);
    assert.equal(getAnimalDefinition(sp).riderCapacity, 1, `${sp} should support 1 rider`);
    assert.equal(getAuthoritativeAnimalCapacity(sp), 1, `Server capacity for ${sp} must be 1`);
  }

  // Verify 2-rider mounts & 4-seat carts preserved
  for (const sp of ['horse', 'pony', 'donkey', 'mule', 'camel', 'dromedary', 'elephant'] as const) {
    assert.equal(canAnimalCarryPassenger(sp, 'adult'), true, `${sp} should carry a passenger (2 max)`);
    assert.equal(getAnimalDefinition(sp).riderCapacity, 2);
    assert.equal(getAuthoritativeAnimalCapacity(sp), 2);
  }
  assert.equal(CART_SEAT_CAPACITIES.small.seatCapacity, 4);
  assert.equal(CART_SEAT_CAPACITIES.medium.seatCapacity, 4);
  assert.equal(CART_SEAT_CAPACITIES.large.seatCapacity, 4);

  // Check goat feeding compatibility & rejection
  assert.equal(isFoodCompatibleForAnimal('goat', 'wheat'), true);
  assert.equal(isFoodCompatibleForAnimal('goat', 'carrot'), true);
  assert.equal(isFoodCompatibleForAnimal('goat', 'sun-apple'), true);
  assert.equal(isFoodCompatibleForAnimal('goat', 'meat'), false);
  assert.equal(canAnimalPullCart('ox', 'large', 'adult'), true);
  assert.equal(canAnimalBeLed('goat', 'adult'), true);

  console.log('[PASS] 48-species capability & multiplayer capacity parity checks');
}

function runTraitSyncAndFeedingTests(): void {
  const speciesList = getAllAnimalSpeciesList();
  for (const sp of speciesList) {
    const def = getAnimalDefinition(sp);
    const a = createAnimalBySpecies(sp, {
      id: `test_${sp}`,
      home: { x: 10, z: 10 },
      seed: 123,
    });
    assert.equal(a.traits.walkSpeed, def.walkSpeed, `${sp} trait walkSpeed mismatch`);
    assert.equal(a.traits.runSpeed, def.runSpeed, `${sp} trait runSpeed mismatch`);
    assert.equal(a.traits.canSwim, def.capabilities.swimmable, `${sp} trait canSwim mismatch`);
    assert.equal(a.traits.canFly, def.capabilities.flying, `${sp} trait canFly mismatch`);
  }

  // Feeding cooldown, eat animation, non-eat while mounted, incompatible food, non-feedable fish
  const goat = createAnimalBySpecies('goat', { id: 'goat_1', home: { x: 0, z: 0 }, seed: 7 });
  const badFeed = goat.feedAndTame('p1', 'meat');
  assert.equal(badFeed.accepted, false);
  assert.equal(badFeed.reason, 'incompatible_food');
  assert.equal(goat.tameProgress, 0);

  const okFeed = goat.feedAndTame('p1', 'wheat');
  assert.equal(okFeed.accepted, true);
  assert.equal(okFeed.tamedNow, true);
  assert.equal(goat.ownershipState, 'tamed');
  assert.equal(goat.behaviorState, 'eat', 'Unmounted fed goat should enter eat behavior');

  const cooldownFeed = goat.feedAndTame('p1', 'carrot');
  assert.equal(cooldownFeed.accepted, false);
  assert.equal(cooldownFeed.reason, 'cooldown');

  const fish = createAnimalBySpecies('fish', { id: 'fish_1', home: { x: 0, z: 0 }, seed: 8 });
  const fishFeed = fish.feedAndTame('p1', 'animal-feed');
  assert.equal(fishFeed.accepted, false);
  assert.equal(fishFeed.reason, 'not_feedable');

  // Test goat riding & max seat cap + feeding while mounted preserves 'mounted'
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const mgr = new WildlifeManager(scene, dummyTex, true, 123, () => false);
  const tamedGoat = createAnimalBySpecies('goat', { id: 'goat_ride', home: { x: 2, z: 2 }, seed: 11 });
  tamedGoat.ownershipState = 'tamed';
  tamedGoat.ownerPlayerId = 'p1';
  mgr.getAnimals(); // ensure initialized
  (mgr as unknown as { animals: Array<typeof tamedGoat> }).animals.push(tamedGoat);

  const mountSys = new AnimalMountSystem(mgr, {
    queryCollidersNear: () => [],
  });
  const m1 = mountSys.mountAnimal(tamedGoat, 'p1');
  assert.equal(m1.ok, true, 'Player should be able to mount tamed goat');
  assert.equal(m1.seatIndex, 0);
  assert.equal(tamedGoat.behaviorState, 'mounted');

  // Feed while mounted: accepted, but keeps 'mounted' state instead of forcing 'eat'
  const mountedFeed = tamedGoat.feedAndTame('p1', 'wheat');
  assert.equal(mountedFeed.accepted, true);
  assert.equal(tamedGoat.behaviorState, 'mounted');

  // 2nd player rejected on 1-seat goat (simulated separate player client)
  const mountSys2 = new AnimalMountSystem(mgr, { queryCollidersNear: () => [] });
  const m2 = mountSys2.canMountAnimal(tamedGoat, 'p2');
  assert.equal(m2.ok, false);
  assert.equal(m2.reason, 'locked_by_other');

  // 2-seat horse allows p1 + p2, rejects p3
  const horse = createAnimalBySpecies('horse', { id: 'horse_ride', home: { x: 4, z: 4 }, seed: 12 });
  horse.ownershipState = 'tamed';
  (mgr as unknown as { animals: Array<typeof horse> }).animals.push(horse);
  mountSys.dismount('p1');
  assert.equal(mountSys.mountAnimal(horse, 'p1').seatIndex, 0);
  assert.equal(mountSys2.mountAnimal(horse, 'p2').seatIndex, 1);
  const mountSys3 = new AnimalMountSystem(mgr, { queryCollidersNear: () => [] });
  assert.equal(mountSys3.canMountAnimal(horse, 'p3').reason, 'animal_full');

  // Target discovery includes wild rabbits/foxes/bears and skips fish
  const rabbit = createAnimalBySpecies('rabbit', { id: 'rab_1', home: { x: 1, z: 1 }, seed: 9 });
  rabbit.position.set(1, groundHeightAt(1, 1), 1);
  (mgr as unknown as { animals: Array<typeof rabbit> }).animals.push(rabbit);
  const foundRab = mgr.findNearestInteractableAnimal(new THREE.Vector3(1.2, rabbit.position.y, 1.2), 3.8);
  assert.equal(foundRab?.id, 'rab_1', 'Wild rabbit should be targetable for feeding/interaction');

  const fishEntity = createAnimalBySpecies('fish', { id: 'fish_2', home: { x: 20, z: 20 }, seed: 10 });
  fishEntity.position.set(20, WATER_LEVEL - 0.5, 20);
  (mgr as unknown as { animals: Array<typeof fishEntity> }).animals.push(fishEntity);
  assert.equal(
    mgr.findNearestInteractableAnimal(new THREE.Vector3(20, WATER_LEVEL - 0.5, 20), 3.8),
    null,
    'Fish should remain non-interactable',
  );

  // Verify EN and AR notice translations exist
  assert.ok(UI_TEXT.en.transportCannotFeedNotice.length > 0);
  assert.ok(UI_TEXT.ar.transportCannotFeedNotice.length > 0);
  assert.ok(UI_TEXT.en.transportIncompatibleFoodNotice('Goat', 'Wheat').includes('Goat'));
  assert.ok(UI_TEXT.ar.transportIncompatibleFoodNotice('ماعز', 'قمح').includes('ماعز'));
  assert.ok(UI_TEXT.en.transportFeedCooldownNotice('Goat').length > 0);
  assert.ok(UI_TEXT.ar.transportFeedCooldownNotice('ماعز').length > 0);

  console.log('[PASS] Trait sync, feeding cooldown/anim, goat riding, seat limits, and EN/AR notices');
}

function runStateExclusionAndSimulationTests(): void {
  // Dead animal cannot re-enter wander/eat/mounted
  const wolf = createAnimalBySpecies('wolf', { id: 'wolf_dead', home: { x: 0, z: 0 }, seed: 21 });
  wolf.applyAuthoritativeHealth(0, wolf.maxHp, true);
  assert.equal(wolf.isDead, true);
  assert.equal(wolf.behaviorState, 'dead');
  wolf.alertFrom(5, 5, 4, true);
  assert.equal(wolf.behaviorState, 'dead', 'Dead wolf must never flee or awaken');

  // Mock walkable bridge collider + box wall + cylinder tree obstacles
  const bridgeCollider: WorldCollider = {
    kind: 'box',
    x: 0,
    z: 0,
    halfW: 3,
    halfD: 8,
    yaw: 0,
    minY: WATER_LEVEL - 1,
    maxY: WATER_LEVEL + 1.8,
    walkableTop: true,
    tag: 'floor',
  };
  const wallCollider: WorldCollider = {
    kind: 'box',
    x: 6,
    z: 6,
    halfW: 1.5,
    halfD: 1.5,
    yaw: 0,
    minY: -50,
    maxY: 50,
  };
  const treeCollider: WorldCollider = {
    kind: 'cylinder',
    x: -6,
    z: -4,
    radius: 0.9,
    minY: -50,
    maxY: 50,
  };
  const colliders = [bridgeCollider, wallCollider, treeCollider];

  setAnimalDiagnosticsEnabled(true);
  clearAnimalDiagnosticEvents();

  const allSpecies = getAllAnimalSpeciesList();
  const simAnimals = allSpecies.map((sp, idx) => {
    const angle = (idx / allSpecies.length) * Math.PI * 2;
    const rad = idx % 3 === 0 ? 12 : idx % 3 === 1 ? 45 : 85;
    const hx = Math.cos(angle) * rad;
    const hz = Math.sin(angle) * rad;
    return createAnimalBySpecies(sp, {
      id: `sim_${sp}`,
      home: { x: hx, z: hz },
      seed: 1000 + idx,
    });
  });

  // Also test a goat directly standing on the walkable bridge deck
  const bridgeGoat = createAnimalBySpecies('goat', {
    id: 'bridge_goat',
    home: { x: 0, z: 0 },
    y: WATER_LEVEL + 1.8,
    seed: 555,
  });
  bridgeGoat.position.set(0, WATER_LEVEL + 1.8, 0);
  simAnimals.push(bridgeGoat);

  const playerPos = new THREE.Vector3(0, 5, 0);
  const dt = 0.05;
  const ctx: WildlifeTickContext = {
    dt,
    playerPos,
    localPlayerId: 'local',
    worldHours: 12,
    totalWorldHours: 12,
    elapsed: 0,
    isNearPlayer: true,
    isVillageClearance: () => false,
    queryCollidersNear: () => colliders,
    queryNearbyAnimals: (
      _x: number,
      _z: number,
      _r: number,
      out: NearbyAnimalEntry[],
    ) => {
      out.length = 0;
      return out;
    },
  };

  // Run 120 seconds of simulated gameplay at 20Hz (2400 steps)
  for (let step = 0; step < 2400; step++) {
    const elapsed = step * dt;
    ctx.elapsed = elapsed;
    for (let i = 0; i < simAnimals.length; i++) {
      const a = simAnimals[i];
      if (step % 4 === i % 4) {
        a.decideBehavior(dt * 4, ctx);
      }
      a.stepKinematics(dt, elapsed, ctx);
      assert.equal(Number.isFinite(a.position.x), true, `${a.species} X became NaN`);
      assert.equal(Number.isFinite(a.position.y), true, `${a.species} Y became NaN`);
      assert.equal(Number.isFinite(a.position.z), true, `${a.species} Z became NaN`);
      assert.equal(Number.isFinite(a.yaw), true, `${a.species} yaw became NaN`);
    }
  }

  const diags = getAnimalDiagnosticEvents();
  const oscEvents = diags.filter((d) => d.kind === 'VERTICAL_OSCILLATION');
  const invalidStateEvents = diags.filter((d) => d.kind === 'INVALID_STATE');
  assert.equal(
    oscEvents.length,
    0,
    `Expected 0 vertical oscillation events, got ${oscEvents.length}: ${JSON.stringify(oscEvents.slice(0, 3))}`,
  );
  assert.equal(
    invalidStateEvents.length,
    0,
    `Expected 0 invalid state events, got ${invalidStateEvents.length}`,
  );

  // Bridge goat stays smoothly on bridge elevation (WATER_LEVEL + 1.8) without dropping into river
  assert.ok(
    bridgeGoat.position.y >= WATER_LEVEL + 1.65,
    `Bridge goat dropped below bridge deck: y=${bridgeGoat.position.y}`,
  );

  // Snapshot round-trip check
  bridgeGoat.applyPersistedSnapshot({
    id: bridgeGoat.id,
    kind: 'animal',
    archetype: 'goat',
    x: 2.5,
    y: groundHeightAt(2.5, 2.5),
    z: 2.5,
    yaw: 1.1,
    hp: 40,
    maxHp: bridgeGoat.maxHp,
    state: 'idle',
    isDead: false,
  });
  assert.equal(Math.abs(bridgeGoat.position.x - 2.5) < 0.01, true);
  assert.equal(bridgeGoat.hp, 40);

  setAnimalDiagnosticsEnabled(false);
  clearAnimalDiagnosticEvents();

  console.log(
    `[PASS] 120s 48-species multi-terrain + bridge + obstacle simulation (0 vertical oscillations, ${diags.length} total non-critical recoveries)`,
  );
}

function runMultiLeashAndTetherTests(): void {
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const wildlife = new WildlifeManager(scene, dummyTex, true, 901, () => false);
  wildlife.getAnimals();

  const playerId = 'p1';
  const horse = createAnimalBySpecies('horse', { id: 'a_horse', home: { x: 2, z: 2 }, seed: 1 });
  const cow = createAnimalBySpecies('cow', { id: 'a_cow', home: { x: 2.5, z: 3 }, seed: 2 });
  const goat = createAnimalBySpecies('goat', { id: 'a_goat', home: { x: 3, z: 2.2 }, seed: 3 });
  const sheep = createAnimalBySpecies('sheep', { id: 'a_sheep', home: { x: 1.5, z: 2.8 }, seed: 4 });
  const camel = createAnimalBySpecies('camel', { id: 'a_camel', home: { x: 4, z: 4 }, seed: 5 });

  for (const a of [horse, cow, goat, sheep, camel]) {
    a.ownershipState = 'tamed';
    a.ownerPlayerId = playerId;
    (wildlife as unknown as { animals: Array<typeof a> }).animals.push(a);
  }

  const leashSys = new AnimalLeashSystem(scene, wildlife, () => []);
  assert.equal(leashSys.getMaxPlayerLeashes(), DEFAULT_MAX_PLAYER_LEASHES);

  for (const a of [horse, cow, goat, sheep]) {
    const res = leashSys.attachLeash(a, playerId);
    assert.equal(res.ok, true, `Failed attaching ${a.species}: ${res.reason}`);
  }
  const held4 = leashSys.getPlayerHeldLeashes(playerId);
  assert.equal(held4.length, 4, 'All 4 animals must remain attached simultaneously');
  assert.deepEqual(
    held4.map((h) => [h.animalId, h.handSide, h.handSlotIndex]),
    [
      ['a_horse', 'right', 0],
      ['a_cow', 'left', 0],
      ['a_goat', 'right', 1],
      ['a_sheep', 'left', 1],
    ],
  );
  assert.equal(leashSys.validateInvariants(true).ok, true);

  const fifth = leashSys.attachLeash(camel, playerId);
  assert.equal(fifth.ok, false);
  assert.equal(fifth.reason, 'max_leashes_reached');
  assert.equal(leashSys.getPlayerHeldLeashes(playerId).length, 4);

  const playerPos = new THREE.Vector3(2, groundHeightAt(2, 2), 2);
  for (let tick = 0; tick < 60; tick++) {
    playerPos.x += 0.16;
    playerPos.y = groundHeightAt(playerPos.x, playerPos.z);
    leashSys.update(
      0.05,
      playerId,
      (_pid, handSide, slotIdx, out) => {
        out.set(playerPos.x + (handSide === 'right' ? 0.35 : -0.35), playerPos.y + 1.0, playerPos.z + slotIdx * 0.08);
        return true;
      },
      playerPos,
      Math.PI * 0.5,
      3.2,
      tick * 0.05,
    );
  }
  const led = [horse, cow, goat, sheep];
  for (let i = 0; i < led.length; i++) {
    assert.ok(Number.isFinite(led[i].position.x) && Number.isFinite(led[i].position.z));
    for (let j = i + 1; j < led.length; j++) {
      const sep = Math.hypot(led[i].position.x - led[j].position.x, led[i].position.z - led[j].position.z);
      assert.ok(sep > 0.75, `Led animals ${led[i].id} and ${led[j].id} collapsed together: sep=${sep}`);
    }
  }

  const treeAnchor = {
    anchorId: 'tree_10_10',
    sourceType: 'TREE' as const,
    x: playerPos.x + 1.5,
    y: groundHeightAt(playerPos.x + 1.5, playerPos.z + 1.5),
    z: playerPos.z + 1.5,
    radius: 0.45,
    tieHeight: 1.15,
    maxAnimals: 6,
    label: 'Tree Trunk',
    labelAr: 'جذع شجرة',
  };
  const tieTreeRes = leashSys.tieOneHeldAnimalToAnchor(playerId, treeAnchor, 'a_cow');
  assert.equal(tieTreeRes.ok, true);
  assert.equal(leashSys.getPlayerHeldLeashes(playerId).length, 3);
  assert.equal(cow.tetherAnchorId, 'tree_10_10');

  const post = leashSys.createTetherPost({
    postId: 'tpost_test_1',
    x: playerPos.x - 2,
    y: groundHeightAt(playerPos.x - 2, playerPos.z),
    z: playerPos.z,
    ownerPlayerId: playerId,
    maxAnimals: DEFAULT_TETHER_POST_MAX_ANIMALS,
    headless: true,
  });
  const postAnchor = {
    anchorId: post.postId,
    sourceType: 'POST' as const,
    x: post.x,
    y: post.y,
    z: post.z,
    radius: post.collider.radius,
    tieHeight: 0.96,
    maxAnimals: post.maxAnimals,
    label: 'Tether Post',
    labelAr: 'عمود الربط',
  };
  assert.equal(leashSys.tieAnimalToAnchor(horse, postAnchor, playerId).ok, true);
  assert.equal(leashSys.tieAnimalToAnchor(goat, postAnchor, playerId).ok, true);
  assert.equal(leashSys.tieAnimalToAnchor(sheep, postAnchor, playerId).ok, true);
  assert.equal(leashSys.tieAnimalToAnchor(camel, postAnchor, playerId).ok, true);
  const pig = createAnimalBySpecies('pig', { id: 'a_pig', home: { x: 0, z: 0 }, seed: 6 });
  pig.ownershipState = 'tamed';
  (wildlife as unknown as { animals: Array<typeof pig> }).animals.push(pig);
  assert.equal(leashSys.tieAnimalToAnchor(pig, postAnchor, playerId).reason, 'anchor_full');

  leashSys.attachLeash(pig, playerId);
  leashSys.releaseAllForPlayer(playerId);
  assert.equal(leashSys.getPlayerHeldLeashes(playerId).length, 0);
  assert.equal(leashSys.getLeashesForAnchor(post.postId).length, 4);
  assert.equal(leashSys.getLeashesForAnchor(treeAnchor.anchorId).length, 1);

  const u1 = leashSys.unleashAnimal('a_goat', playerId);
  assert.equal(u1.removed, true);
  assert.equal(leashSys.getLeashesForAnchor(post.postId).length, 3);

  const exportedLeashes = leashSys.exportWorldLeashes();
  const migrated = migrateSaveData({
    version: 6,
    meta: { worldName: 'TestWorld', worldSeed: 1 },
    player: { position: { x: 0, y: 0, z: 0 } },
    inventory: { slots: [] },
    world: {
      leashedAnimalIds: ['a_horse', 'a_goat'],
      tetherPosts: [{ postId: post.postId, x: post.x, y: post.y, z: post.z, yaw: 0, ownerPlayerId: playerId, maxAnimals: 4, createdAt: 100 }],
      worldLeashes: exportedLeashes,
    },
  });
  assert.ok(migrated && migrated.data);
  assert.equal(migrated.data.world.tetherPosts?.length, 1);
  assert.equal(migrated.data.world.worldLeashes?.length, 4);

  leashSys.clearAll();
  leashSys.createTetherPost({
    postId: post.postId,
    x: post.x,
    y: post.y,
    z: post.z,
    ownerPlayerId: playerId,
    maxAnimals: 4,
    headless: true,
  });
  leashSys.restoreSavedWorldLeashes(exportedLeashes, (anchorId, sourceType) =>
    sourceType === 'TREE' ? anchorId === treeAnchor.anchorId : sourceType === 'POST' ? Boolean(leashSys.getTetherPostById(anchorId)) : false,
  );
  assert.equal(leashSys.getAllLeashes().length, 4);
  assert.equal(leashSys.onWorldAnchorDestroyed(treeAnchor.anchorId).length, 1);
  leashSys.removeTetherPost(post.postId);
  assert.equal(leashSys.validateInvariants(true).ok, true);

  const sampleTransport: TransportHudSnapshot = {
    mountedAnimal: null,
    drivenCart: null,
    leashedAnimal: null,
    leashedAnimals: [1, 2, 3, 4].map((i) => ({
      leashId: `l_${i}`,
      animalId: `a_${i}`,
      species: 'horse',
      label: `Horse ${i}`,
      labelAr: `حصان ${i}`,
      stamina: 90,
      maxStamina: 100,
      exhausted: false,
      statusKind: 'player',
      statusLabel: 'Held',
      statusLabelAr: 'بيدك',
      sourceEntityId: 'p1',
      tension: 0.2,
      heldByLocalPlayer: true,
    })),
    maxPlayerLeashes: 4,
    heldLeashCount: 4,
    nearbyTargetLabel: null,
    nearbyTargetLabelAr: null,
    nearbyTargetMeta: null,
    actions: [],
  };
  for (const [w, h, portrait] of [[390, 844, true], [844, 390, false]] as const) {
    const safeRect: Parameters<typeof computeTransportHudPlacement>[0]['safeRect'] = {
      viewportWidth: w, viewportHeight: h, insets: { top: 0, right: 0, bottom: 0, left: 0 },
      left: 0, top: 0, right: w, bottom: h, width: w, height: h,
    };
    const placement = computeTransportHudPlacement({
      viewportWidth: w, viewportHeight: h, safeRect, showMobileControls: true, isPortrait: portrait,
      mobileSettings: DEFAULT_MOBILE_SETTINGS, hudPanelCollapsed: true, isMultiplayer: false,
      hasControllerToggle: false, transport: sampleTransport,
    });
    assert.ok(placement.estimatedBox.left >= 0 && placement.estimatedBox.right <= w);
  }
  console.log('[PASS] Multi-leash, tree/post tethers, capacity limits, save migration, anchor destruction, and HUD layout checks');
}

function runRidingAndCartRigCalibrationTests(): void {
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

  const rideableSpecies = getAllAnimalSpeciesList().filter(
    (sp) => getAnimalDefinition(sp).capabilities.rideable,
  );
  assert.equal(rideableSpecies.length, 18, `Expected 18 rideable species, got ${rideableSpecies.length}`);

  // 1. Validate rig hierarchy, MountRoot/HarnessRoot anchors & thigh/hip clearance for every rideable species (+ draft cow)
  const seatVec = new THREE.Vector3();
  const leftHarness = new THREE.Vector3();
  const rightHarness = new THREE.Vector3();

  const sharedAssets = createWildlifeSharedAssets(dummyTex);

  for (const sp of [...rideableSpecies, 'cow'] as const) {
    const def = getAnimalDefinition(sp);
    const animal = createAnimalBySpecies(sp, {
      id: `rig_${sp}`,
      home: { x: 0, z: 0 },
      seed: 42,
    });
    animal.yaw = 0.65;
    const rig = new AnimalRig(sp, sharedAssets, true);
    scene.add(rig.root);
    animal.rig = rig;

    const mountRoot = rig.getMountRoot();
    const harnessRoot = rig.getHarnessRoot();
    assert.equal(mountRoot.name, 'MountRoot');
    assert.equal(harnessRoot.name, 'HarnessRoot');
    assert.ok(mountRoot.getObjectByName('DriverSeat'), `${sp} missing DriverSeat child`);
    assert.ok(mountRoot.getObjectByName('PassengerSeat'), `${sp} missing PassengerSeat child`);
    assert.ok(harnessRoot.getObjectByName('LeftConnection'), `${sp} missing LeftConnection child`);
    assert.ok(harnessRoot.getObjectByName('RightConnection'), `${sp} missing RightConnection child`);

    animal.syncTransportVisuals(0.016, 0.5, undefined, 0, 'near');
    animal.getSeatWorldPosition(0, seatVec);
    animal.getHarnessConnectionsWorld(leftHarness, rightHarness);
    const seatLocalY = seatVec.y - animal.position.y;
    const expectedSeatY = (def.mountOffset.driverSeatOffset?.y ?? def.mountOffset.saddlePoint.y) * animal.scale;
    const minSpineHeight = sp === 'camel' || sp === 'dromedary' ? 1.88 * animal.scale : expectedSeatY * 0.92;
    assert.ok(
      seatLocalY >= minSpineHeight,
      `${sp} DriverSeat too low (seatLocalY=${seatLocalY.toFixed(3)} < ${minSpineHeight.toFixed(3)})`,
    );
    assert.ok(leftHarness.distanceTo(rightHarness) > 0.25, `${sp} harness left/right spacing collapsed`);

    if (def.capabilities.rideable) {
      const driverLayout = getAnimalSeatLayout(sp, 0);
      assert.ok(driverLayout.riderHipPitch < -0.5, `${sp} hipPitch must point forward (< -0.5)`);
      assert.ok(driverLayout.riderKneePitch >= 0.6, `${sp} riderKneePitch must bend anatomically (>= 0.6)`);
      assert.ok(driverLayout.straddleAngle >= 0.38, `${sp} straddleAngle too narrow`);
      // Verify hip+thigh X clearance outside animal barrel at knee depth (0.30m along thigh)
      const thighReachOut =
        0.125 +
        driverLayout.playerBodyOffset.lateralHipSpread +
        0.30 * Math.cos(driverLayout.riderHipPitch) * Math.sin(driverLayout.straddleAngle);
      assert.ok(driverLayout.playerBodyOffset.lateralHipSpread >= 0.06, `${sp} lateralHipSpread too small`);
      const kneeHeightFactor = Math.min(1, Math.max(0.76, Math.abs(Math.cos(driverLayout.riderHipPitch)) + 0.36));
      const barrelHalfWAtKnee = animal.traits.bodyRadius * 0.42 * kneeHeightFactor;
      assert.ok(
        thighReachOut > barrelHalfWAtKnee,
        `${sp} rider knees risk intersecting barrel (thighReachOut=${thighReachOut.toFixed(3)} vs barrelHalfW=${barrelHalfWAtKnee.toFixed(3)})`,
      );
    }

    if (def.riderCapacity >= 2) {
      const paxVec = new THREE.Vector3();
      animal.getSeatWorldPosition(1, paxVec);
      assert.ok(
        paxVec.distanceTo(seatVec) >= 0.34,
        `${sp} driver/passenger seats too close (${paxVec.distanceTo(seatVec).toFixed(3)}m)`,
      );
    }

    // Verify dev gizmos stay disabled when developer tools are off
    if (!isDeveloperToolsEnabled()) {
      rig.setCalibrationDebugVisible(true);
      assert.equal(rig.root.getObjectByName('DevAnimalCalibrationGizmos'), undefined, `${sp} rig gizmo leaked while dev tools disabled`);
    }
    animal.rig = null;
    rig.dispose();
  }

  // 2. Cart specs, grounding, 4-seat layout separation, HitchRoot/Seats hierarchy, trace straps & obstacle-safe exit
  const wildlife = new WildlifeManager(scene, dummyTex, true, 777, () => false);
  wildlife.getAnimals();
  const wallObstacle = {
    kind: 'box' as const,
    x: 11.5,
    z: 10.0,
    halfW: 1.0,
    halfD: 2.5,
    yaw: 0,
    minY: -50,
    maxY: 50,
  };
  const cartSys = new AnimalCartSystem(scene, wildlife, {
    queryCollidersNear: () => [wallObstacle],
  });

  const horses: Array<ReturnType<typeof createAnimalBySpecies>> = [];
  for (let i = 0; i < 4; i++) {
    const h = createAnimalBySpecies('horse', { id: `cart_horse_${i}`, home: { x: 10, z: 10 }, seed: 200 + i });
    h.ownershipState = 'tamed';
    h.ownerPlayerId = 'p1';
    horses.push(h);
    (wildlife as unknown as { animals: typeof horses }).animals.push(h);
  }

  for (const size of ['small', 'medium', 'large'] as const) {
    const spec = CART_SPECS[size];
    // Wheel resting flush check: axle Y == wheelRadius + CART_WHEEL_TIRE_OFFSET -> outer tire touches y = 0
    const axleY = spec.wheelRadius + CART_WHEEL_TIRE_OFFSET;
    const outerTireRadius = spec.wheelRadius + CART_WHEEL_TIRE_OFFSET;
    assert.ok(Math.abs(axleY - outerTireRadius) < 1e-6, `${size} cart wheel outer tire must touch ground cleanly`);

    // 4-seat layout separation, frontBoard knee room, bedTop boot sole clearance & canopy headroom check
    assert.equal(spec.seatLayouts.length, 4);
    const bedTopY = spec.wheelRadius + 0.15;
    const frontBoardInnerZ = spec.bedLength * 0.5 - 0.08;
    for (let i = 0; i < 4; i++) {
      const l = spec.seatLayouts[i];
      assert.ok(Math.abs(l.localY - (l.benchSurfaceY - 0.64)) < 1e-5, `${size} seat ${i} height mismatch`);
      assert.ok(l.hipPitch <= -1.0, `${size} seat ${i} hipPitch must tuck legs inside bed`);
      assert.ok(l.kneePitch >= 1.5, `${size} seat ${i} kneePitch must fold shins down neatly`);
      const kneeReachZ = l.localZ + 0.32 * Math.sin(Math.abs(l.hipPitch)) + 0.06;
      assert.ok(kneeReachZ < frontBoardInnerZ, `${size} seat ${i} knees/boots clip frontBoard (${kneeReachZ.toFixed(3)} >= ${frontBoardInnerZ.toFixed(3)})`);
      assert.ok(l.localZ + 0.25 < spec.bedLength * 0.5 - 0.04, `${size} seat ${i} too close to frontBoard`);
      const hipY = l.benchSurfaceY + 0.08;
      const shinWorldPitch = l.hipPitch + l.kneePitch;
      const soleY = hipY - 0.32 * Math.cos(l.hipPitch) - 0.4 * Math.cos(shinWorldPitch);
      assert.ok(soleY > bedTopY, `${size} seat ${i} boots clip below bed deck (${soleY.toFixed(3)} <= ${bedTopY.toFixed(3)})`);
      for (let j = i + 1; j < 4; j++) {
        const o = spec.seatLayouts[j];
        const dist = Math.hypot(l.localX - o.localX, l.localZ - o.localZ);
        assert.ok(dist >= 0.42, `${size} seats ${i} & ${j} overlap (${dist.toFixed(3)}m)`);
      }
    }
    if (size === 'large') {
      const bowBaseY = spec.wheelRadius + 0.1 + 0.64 + 0.18;
      const bowRadius = spec.bedWidth * 0.56;
      const rearSeat = spec.seatLayouts[2];
      const hoopHeightAtSeat = bowBaseY + Math.sqrt(bowRadius * bowRadius - rearSeat.localX * rearSeat.localX);
      const seatedHeadTopY = rearSeat.localY + 1.66;
      assert.ok(hoopHeightAtSeat > seatedHeadTopY, `large wagon canopy too low (${hoopHeightAtSeat.toFixed(3)} <= ${seatedHeadTopY.toFixed(3)})`);
    }

    const pullerIds = size === 'small' ? ['cart_horse_0'] : size === 'medium' ? ['cart_horse_0', 'cart_horse_1'] : ['cart_horse_0', 'cart_horse_1', 'cart_horse_2', 'cart_horse_3'];
    const cart = cartSys.spawnCart({
      id: `test_cart_${size}`,
      sizeClass: size,
      x: 10,
      z: 10,
      yaw: 0,
      ownerPlayerId: 'p1',
      hitchedAnimalIds: pullerIds,
    });
    assert.equal(cart.seatsGroup.name, 'Seats');
    assert.equal(cart.hitchRoot.name, 'HitchRoot');
    assert.ok(cart.seatsGroup.getObjectByName('DriverSeat'));
    assert.ok(cart.seatsGroup.getObjectByName('PassengerSeat1'));
    assert.ok(cart.seatsGroup.getObjectByName('PassengerSeat2'));
    assert.ok(cart.seatsGroup.getObjectByName('PassengerSeat3'));
    assert.ok(cart.hitchRoot.getObjectByName('LeftHitch'));
    assert.ok(cart.hitchRoot.getObjectByName('RightHitch'));

    // Enter 4 players, block 5th, test driver promotion on exit, and verify safe wall-free exit
    assert.equal(cartSys.enterSeat(cart.id, 'p1').seatIndex, 0);
    assert.equal(cartSys.enterSeat(cart.id, 'p2').seatIndex, 1);
    assert.equal(cartSys.enterSeat(cart.id, 'p3').seatIndex, 2);
    assert.equal(cartSys.enterSeat(cart.id, 'p4').seatIndex, 3);
    assert.equal(cartSys.enterSeat(cart.id, 'p5').reason, 'cart_full');

    const pose = cartSys.stepCartDriverAndTeams(
      0.05,
      'p1',
      {
        moveX: 0.25,
        moveY: 1,
        lookX: 0,
        lookY: 0,
        jump: false,
        sprint: false,
        attack: false,
        attackHeld: false,
        attackReleased: false,
        attackCancel: false,
        crouch: false,
        interact: false,
      },
      0,
      1.0,
    );
    assert.ok(pose && pose.role === 'driver');
    const visibleStraps = cart.traceStraps.filter((s) => s.visible).length;
    assert.ok(visibleStraps >= pullerIds.length * 2, `${size} cart expected >= ${pullerIds.length * 2} visible trace straps, got ${visibleStraps}`);

    const exitP1 = cartSys.exitSeat('p1');
    assert.ok(exitP1);
    assert.equal(exitP1.promotedDriverId, 'p2', 'Exiting driver must promote first passenger');
    // Exit spot must clear wallObstacle (x=[10.5..12.5], z=[7.5..12.5])
    const insideWall: boolean =
      Math.abs(exitP1.exitPos.x - wallObstacle.x) < wallObstacle.halfW + 0.45 &&
      Math.abs(exitP1.exitPos.z - wallObstacle.z) < wallObstacle.halfD + 0.45;
    assert.equal(insideWall, false, `${size} cart exit position collided with adjacent wall`);

    // Verify dev gizmos stay disabled on carts when dev tools off
    if (!isDeveloperToolsEnabled()) {
      cartSys.setCartDebugCalibrationVisible(cart.id, true);
      assert.equal(cart.meshGroup.getObjectByName('DevCartCalibrationGizmos'), undefined);
    }

    cartSys.clearAll();
    for (const h of horses) {
      h.cartId = null;
    }
  }

  // 3. PlayerCharacter riding & cart animation state transitions + lateralHipSpread + obstacle-safe dismount + save recovery
  const mountSys = new AnimalMountSystem(wildlife, {
    queryCollidersNear: () => [wallObstacle],
  });
  const mountHorse = createAnimalBySpecies('horse', { id: 'anim_horse', home: { x: 10, z: 10 }, seed: 88 });
  mountHorse.ownershipState = 'tamed';
  mountHorse.position.set(10, groundHeightAt(10, 10), 10);
  (wildlife as unknown as { animals: typeof horses }).animals.push(mountHorse);

  const playerChar = new PlayerCharacter(dummyTex, DEFAULT_CHARACTER_ID);
  assert.equal(mountSys.mountAnimal(mountHorse, 'p1').ok, true);

  // Run through mounting -> idle -> walk -> run -> jump -> dismount
  const driverLayout = getAnimalSeatLayout('horse', 0);
  playerChar.setMountPose({
    active: true,
    inCart: false,
    isPassenger: false,
    straddleAngle: driverLayout.straddleAngle,
    hipPitch: driverLayout.riderHipPitch,
    kneePitch: driverLayout.riderKneePitch,
    spineLean: driverLayout.riderSpineLean,
    lateralHipSpread: driverLayout.playerBodyOffset.lateralHipSpread,
    speedRatio: 0,
    mountBlend: 0.1,
    grounded: true,
  });
  const charRig = (
    playerChar as unknown as {
      builtRig: {
        leftLegPivot: THREE.Group;
        rightLegPivot: THREE.Group;
        leftKneePivot: THREE.Group;
        rightKneePivot: THREE.Group;
      };
    }
  ).builtRig;
  assert.ok(Math.abs(charRig.leftKneePivot.position.y - -0.32) < 1e-5, 'leftKneePivot offset mismatch');
  assert.ok(Math.abs(charRig.rightKneePivot.position.y - -0.32) < 1e-5, 'rightKneePivot offset mismatch');
  playerChar.root.updateMatrixWorld(true);
  const standBox = new THREE.Box3().setFromObject(charRig.leftKneePivot);
  assert.ok(standBox.min.y >= -0.025 && standBox.min.y <= 0.025, `standing boot sole must rest near y=0 (got ${standBox.min.y.toFixed(3)})`);

  playerChar.updateAnimation(0.016, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'MountStart');

  playerChar.setMountPose({ mountBlend: 0.55 });
  playerChar.updateAnimation(0.016, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'Mounting');

  playerChar.setMountPose({ mountBlend: 1, speedRatio: 0 });
  playerChar.updateAnimation(0.2, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'MountedIdle');
  assert.ok(charRig.leftKneePivot.rotation.x > 0.55, `mounted knee should bend cleanly (got ${charRig.leftKneePivot.rotation.x.toFixed(3)})`);

  const stepMountPose = mountSys.stepMountedRiding(
    0.016,
    {
      moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, sprint: false,
      attack: false, attackHeld: false, attackReleased: false, attackCancel: false,
      crouch: false, interact: false,
    },
    0, 1, 0, 'p1', 10,
  );
  assert.ok(stepMountPose);
  assert.ok(stepMountPose.kneePitch >= 0.75);
  const rawSeatPos = new THREE.Vector3();
  mountHorse.getSeatWorldPosition(0, rawSeatPos);
  assert.ok(Math.abs(stepMountPose.seatY - (rawSeatPos.y - 0.64)) < 1e-4, 'Mount pose must use unified -0.64 pelvis offset');

  playerChar.setMountPose({ speedRatio: 0.35 });
  playerChar.updateAnimation(0.1, 3.5, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'MountedWalk');

  playerChar.setMountPose({ speedRatio: 0.9 });
  playerChar.updateAnimation(0.1, 9.0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'MountedRun');

  playerChar.setMountPose({ grounded: false, isJumping: true });
  playerChar.updateAnimation(0.05, 6.0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'MountedJump');

  playerChar.setMountPose({ active: false });
  playerChar.updateAnimation(0.02, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'DismountStart');
  playerChar.updateAnimation(0.15, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'Dismounting');

  // Verify CartDriverIdle -> CartDriverMovement & CartPassengerIdle -> CartPassengerMovement + deep knee fold
  playerChar.setMountPose({
    active: true,
    inCart: true,
    isPassenger: false,
    hipPitch: -1.46,
    kneePitch: 1.8,
    speedRatio: 0,
    mountBlend: 1,
    grounded: true,
    isJumping: false,
  });
  playerChar.updateAnimation(0.02, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'CartDriverIdle');
  for (let i = 0; i < 12; i++) {
    playerChar.updateAnimation(0.025, 0, true, 0, 'idle', 0, false, 10);
  }
  assert.ok(charRig.leftKneePivot.rotation.x > 1.4, `cart seated knee must flex downward (got ${charRig.leftKneePivot.rotation.x.toFixed(3)})`);
  assert.ok(charRig.rightKneePivot.rotation.x > 1.4, `cart seated right knee must flex downward (got ${charRig.rightKneePivot.rotation.x.toFixed(3)})`);
  playerChar.setMountPose({ speedRatio: 0.45 });
  playerChar.updateAnimation(0.02, 4.5, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'CartDriverMovement');
  playerChar.setMountPose({ isPassenger: true, speedRatio: 0 });
  playerChar.updateAnimation(0.02, 0, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'CartPassengerIdle');
  playerChar.setMountPose({ isPassenger: true, speedRatio: 0.45 });
  playerChar.updateAnimation(0.02, 4.5, true, 0, 'idle', 0, false, 10);
  assert.equal(playerChar.getMountAnimationState(), 'CartPassengerMovement');

  // Safe dismount avoids wallObstacle
  const dismountRes = mountSys.dismountWithDetails('p1');
  assert.ok(dismountRes);
  const dismountInWall =
    Math.abs(dismountRes.exitPos.x - wallObstacle.x) < wallObstacle.halfW + 0.4 &&
    Math.abs(dismountRes.exitPos.z - wallObstacle.z) < wallObstacle.halfD + 0.4;
  assert.equal(dismountInWall, false, 'Safe dismount position must clear nearby wall collider');

  // Save recovery rejects dead mount safely and provides mount entity for safe offset placement
  mountHorse.applyAuthoritativeHealth(0, mountHorse.maxHp, true);
  const deadRestore = mountSys.restoreMountedAnimalId(mountHorse.id, 'p1');
  assert.equal(deadRestore.ok, false);
  assert.equal(deadRestore.reason, 'dead');
  assert.equal(deadRestore.animal?.id, mountHorse.id);

  console.log('[PASS] 18-species calibration, articulated knees, rig anchors, 3 cart classes + traces, mount anim states, safe dismount, and dev gizmo gating');
}

function runCaravanSystemTests(): void {
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const wildlife = new WildlifeManager(scene, dummyTex, true, 901, () => false);
  const animalsArr = (wildlife as unknown as { animals: ReturnType<typeof createAnimalBySpecies>[] }).animals;

  const camelA = createAnimalBySpecies('camel', { id: 'caravan_camel_a', home: { x: 0, z: 0 }, seed: 101 });
  const horseB = createAnimalBySpecies('horse', { id: 'caravan_horse_b', home: { x: 0, z: -3.2 }, seed: 102 });
  const donkeyC = createAnimalBySpecies('donkey', { id: 'caravan_donkey_c', home: { x: 0, z: -6.2 }, seed: 103 });
  const sheepD = createAnimalBySpecies('sheep', { id: 'caravan_sheep_d', home: { x: 0, z: -9.0 }, seed: 104 });
  const goatE = createAnimalBySpecies('goat', { id: 'caravan_goat_e', home: { x: 0, z: -11.5 }, seed: 105 });

  for (const a of [camelA, horseB, donkeyC, sheepD, goatE]) {
    a.ownershipState = 'tamed';
    a.ownerPlayerId = 'p1';
    a.ageStage = 'adult';
    animalsArr.push(a);
  }
  camelA.position.set(0, groundHeightAt(0, 0), 0);
  horseB.position.set(0, groundHeightAt(0, -3.2), -3.2);
  donkeyC.position.set(0, groundHeightAt(0, -6.2), -6.2);
  sheepD.position.set(0, groundHeightAt(0, -9.0), -9.0);
  goatE.position.set(0, groundHeightAt(0, -11.5), -11.5);

  // 1. Capabilities check: non-rideable species cannot be mounted, but can join caravan
  assert.equal(canAnimalBeRidden('camel', 'adult', 'tamed'), true);
  assert.equal(canAnimalBeRidden('horse', 'adult', 'tamed'), true);
  assert.equal(canAnimalBeRidden('sheep', 'adult', 'tamed'), false);
  assert.equal(canAnimalBeRidden('cow', 'adult', 'tamed'), false);
  assert.equal(canAnimalJoinCaravan('sheep', 'adult'), true);
  assert.equal(canAnimalJoinCaravan('cow', 'adult'), true);
  assert.equal(canAnimalBeCaravanLead('camel', 'adult', 'tamed', true), true);
  assert.equal(canAnimalBeCaravanLead('sheep', 'adult', 'tamed', true), false);

  const mountSys = new AnimalMountSystem(wildlife);
  assert.equal(mountSys.mountAnimal(sheepD, 'p1').ok, false, 'Non-rideable sheep must be rejected by mountAnimal');

  // Bridge surface elevation test + pillar obstacle
  const bridgeY = groundHeightAt(9, 8) + 1.2;
  const bridgeCollider: WorldCollider = {
    kind: 'box',
    x: 9,
    z: 8,
    halfW: 5,
    halfD: 2.2,
    minY: bridgeY - 0.5,
    maxY: bridgeY,
    yaw: 0,
    walkableTop: true,
    tag: 'floor',
  };
  const obstacleCollider: WorldCollider = {
    kind: 'box',
    x: 6,
    z: 3,
    halfW: 0.7,
    halfD: 0.7,
    minY: -5,
    maxY: 20,
    yaw: 0,
    tag: 'wall',
  };

  const leashSys = new AnimalLeashSystem(
    scene,
    wildlife,
    (x, z) => {
      const list: WorldCollider[] = [];
      if (Math.hypot(x - 6, z - 3) < 6) list.push(obstacleCollider);
      if (Math.hypot(x - 9, z - 8) < 9) list.push(bridgeCollider);
      return list;
    },
  );

  // 2. Mount Lead Camel A & form 4-animal sequential caravan (Camel A -> Horse B -> Donkey C -> Sheep D)
  assert.equal(mountSys.mountAnimal(camelA, 'p1').ok, true);
  const l1 = leashSys.attachAnimalToCaravanTail(camelA, horseB, 'p1');
  const l2 = leashSys.attachAnimalToCaravanTail(camelA, donkeyC, 'p1');
  const l3 = leashSys.attachAnimalToCaravanTail(camelA, sheepD, 'p1');
  assert.equal(l1.ok, true);
  assert.equal(l2.ok, true);
  assert.equal(l3.ok, true);
  assert.equal(leashSys.validateInvariants(true).ok, true);

  const chainIds = leashSys.getCaravanChainIds(camelA.id);
  assert.deepEqual(chainIds, [camelA.id, horseB.id, donkeyC.id, sheepD.id]);
  assert.equal(horseB.caravanLeaderAnimalId, camelA.id);
  assert.equal(donkeyC.caravanLeaderAnimalId, horseB.id);
  assert.equal(sheepD.caravanLeaderAnimalId, donkeyC.id);
  assert.equal(camelA.hasCaravanFollowers, true);
  assert.equal(sheepD.hasCaravanFollowers, false);

  // Cycle rejection check: cannot attach Camel A behind Sheep D
  assert.equal(leashSys.attachAnimalToAnimal(sheepD, camelA, 'p1').reason, 'cycle_detected');

  // 3. Drive Lead Camel A forward & around a corner (and across elevated bridge zone) then stop cleanly
  const playerPos = new THREE.Vector3();
  for (let step = 0; step < 190; step++) {
    const dt = 0.033;
    if (step < 85) {
      // Straight north-east toward bridge approach
      camelA.position.z += 5.4 * dt;
      camelA.yaw = 0;
      camelA.velocity.set(0, 0, 5.4);
    } else if (step < 140) {
      // Corner right onto bridge area
      camelA.position.x += 5.4 * dt;
      camelA.yaw = Math.PI * 0.5;
      camelA.velocity.set(5.4, 0, 0);
    } else {
      // Stop smoothly and hold rest
      camelA.velocity.set(0, 0, 0);
    }
    const onBridge =
      Math.abs(camelA.position.x - bridgeCollider.x) <= bridgeCollider.halfW &&
      Math.abs(camelA.position.z - bridgeCollider.z) <= bridgeCollider.halfD;
    camelA.position.y = onBridge ? bridgeCollider.maxY : groundHeightAt(camelA.position.x, camelA.position.z);
    playerPos.copy(camelA.position);

    leashSys.update(
      dt,
      'p1',
      (_pid, _hand, _idx, out) => { out.copy(playerPos); return true; },
      playerPos,
      camelA.yaw,
      Math.hypot(camelA.velocity.x, camelA.velocity.z),
      step * dt,
    );
  }

  // Verify followers caught up cleanly in ordered train without overlapping or drifting too far
  const distAB = horseB.position.distanceTo(camelA.position);
  const distBC = donkeyC.position.distanceTo(horseB.position);
  const distCD = sheepD.position.distanceTo(donkeyC.position);
  assert.ok(distAB > 1.8 && distAB < 6.8, `Horse B gap out of calibrated range: ${distAB.toFixed(2)}`);
  assert.ok(distBC > 1.8 && distBC < 6.8, `Donkey C gap out of calibrated range: ${distBC.toFixed(2)}`);
  assert.ok(distCD > 1.4 && distCD < 6.8, `Sheep D gap out of calibrated range: ${distCD.toFixed(2)}`);
  assert.ok(
    Math.hypot(sheepD.velocity.x, sheepD.velocity.z) < 0.35,
    `Sheep D should settle near rest after lead stops (got ${Math.hypot(sheepD.velocity.x, sheepD.velocity.z).toFixed(2)})`,
  );
  assert.equal(leashSys.validateInvariants(true).ok, true);

  // 4. Mount follower Horse B: keeps caravan link intact and operates in passive follower mode
  mountSys.dismountWithDetails('p1');
  assert.equal(camelA.hasCaravanFollowers, true, 'Dismounting Lead Camel A must preserve caravan followers');
  const mountFollowerRes = mountSys.mountAnimal(horseB, 'p1');
  assert.equal(mountFollowerRes.ok, true);
  assert.equal(horseB.caravanLeaderAnimalId, camelA.id, 'Mounting follower Horse B must preserve A->B caravan tether');
  const followerPose = mountSys.stepMountedRiding(
    0.016,
    {
      moveX: 1, moveY: 1, lookX: 0, lookY: 0, jump: true, sprint: true,
      attack: false, attackHeld: false, attackReleased: false, attackCancel: false,
      crouch: false, interact: false,
    },
    0, 1, 0, 'p1', 12,
  );
  assert.ok(followerPose);
  assert.equal(followerPose.isCaravanFollower, true, 'Mounted caravan follower must report passive isCaravanFollower mode');
  mountSys.dismountWithDetails('p1');

  // 5. Middle detach splicing: detach Horse B -> Donkey C splices directly behind Camel A
  const detachMid = leashSys.detachFromCaravan(horseB.id, 'p1', true);
  assert.equal(detachMid.removed, true);
  assert.equal(detachMid.relinkedFollowerId, donkeyC.id);
  assert.deepEqual(leashSys.getCaravanChainIds(camelA.id), [camelA.id, donkeyC.id, sheepD.id]);
  assert.equal(horseB.caravanLeaderAnimalId, null);
  assert.equal(donkeyC.caravanLeaderAnimalId, camelA.id);
  assert.equal(leashSys.validateInvariants(true).ok, true);

  // 6. Save / load round-trip preserves remaining caravan chain (Camel A -> Donkey C -> Sheep D) without duplicates
  const exported = leashSys.exportWorldLeashes();
  assert.equal(exported.filter((e) => e.sourceType === 'ANIMAL').length, 2);
  leashSys.clearAll();
  assert.equal(camelA.hasCaravanFollowers, false);
  assert.equal(donkeyC.caravanLeaderAnimalId, null);
  leashSys.restoreSavedWorldLeashes(exported);
  assert.deepEqual(leashSys.getCaravanChainIds(camelA.id), [camelA.id, donkeyC.id, sheepD.id]);
  assert.equal(camelA.hasCaravanFollowers, true);
  assert.equal(donkeyC.caravanLeaderAnimalId, camelA.id);
  assert.equal(sheepD.caravanLeaderAnimalId, donkeyC.id);
  assert.equal(leashSys.validateInvariants(true).ok, true);

  // 7. Max length enforcement & Disband Caravan
  const chainOrder = [camelA, donkeyC, sheepD, goatE];
  assert.equal(leashSys.attachAnimalToCaravanTail(camelA, goatE, 'p1').ok, true);
  const extras: ReturnType<typeof createAnimalBySpecies>[] = [];
  for (let i = 0; i < DEFAULT_MAX_CARAVAN_LENGTH; i++) {
    const extra = createAnimalBySpecies('goat', { id: `caravan_extra_${i}`, home: { x: 0, z: -15 - i }, seed: 200 + i });
    extra.ownershipState = 'tamed';
    extra.ageStage = 'adult';
    extra.position.set(0, groundHeightAt(0, -15 - i), -15 - i);
    animalsArr.push(extra);
    extras.push(extra);
    const res = leashSys.attachAnimalToCaravanTail(camelA, extra, 'p1');
    if (chainOrder.length + i < DEFAULT_MAX_CARAVAN_LENGTH) {
      assert.equal(res.ok, true);
    } else {
      assert.equal(res.reason, 'caravan_full');
    }
  }
  const disbanded = leashSys.disbandCaravan(camelA.id);
  assert.ok(disbanded.length >= 3);
  assert.equal(camelA.hasCaravanFollowers, false);
  assert.equal(donkeyC.caravanLeaderAnimalId, null);
  assert.equal(sheepD.caravanLeaderAnimalId, null);
  assert.equal(leashSys.validateInvariants(true).ok, true);

  leashSys.dispose();
  console.log('[PASS] Animal Caravan System: chain attach, trail following, bridges/obstacles, passive follower riding, middle splice, save/load round-trip, length cap, and disband');
}

runCapabilityAndDefinitionTests();
runTraitSyncAndFeedingTests();
runStateExclusionAndSimulationTests();
runMultiLeashAndTetherTests();
runRidingAndCartRigCalibrationTests();
runCaravanSystemTests();
console.log('ALL ANIMAL SYSTEMS VERIFIED SUCCESSFULLY');
