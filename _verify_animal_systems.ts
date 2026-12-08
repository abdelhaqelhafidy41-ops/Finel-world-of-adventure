import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ANIMAL_DEFINITIONS,
  canAnimalBeFed,
  canAnimalBeLed,
  canAnimalBeRidden,
  canAnimalCarryPassenger,
  canAnimalInteract,
  canAnimalPullCart,
  getAllAnimalSpeciesList,
  getAnimalCapabilities,
  getAnimalDefinition,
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
import { AnimalMountSystem } from './src/game/wildlife/AnimalMountSystem';
import {
  CART_SEAT_CAPACITIES,
  getAuthoritativeAnimalCapacity,
} from './shared/multiplayerProtocol';
import { UI_TEXT } from './src/game/i18n/translations';
import { WATER_LEVEL, groundHeightAt } from './src/game/math/noise';
import type { WorldCollider } from './src/game/types';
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

runCapabilityAndDefinitionTests();
runTraitSyncAndFeedingTests();
runStateExclusionAndSimulationTests();
console.log('ALL ANIMAL SYSTEMS VERIFIED SUCCESSFULLY');
