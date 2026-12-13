import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ANIMAL_DEFINITIONS,
  getAllAnimalSpeciesList,
  getAnimalDefinition,
  validateAllAnimalDefinitions,
} from './src/game/wildlife/AnimalDefinitions';
import {
  applyFeedingStaminaBoost,
  createInitialAnimalStamina,
  isAnimalStaminaUnlimited,
  stepAnimalStamina,
  syncAnimalStaminaForMode,
} from './src/game/wildlife/AnimalStaminaSystem';
import { createAnimalBySpecies, WildlifeManager } from './src/game/wildlife/WildlifeManager';
import { AnimalMountSystem } from './src/game/wildlife/AnimalMountSystem';
import { AnimalCartSystem } from './src/game/wildlife/AnimalCartSystem';
import { AnimalLeashSystem } from './src/game/wildlife/AnimalLeashSystem';
import { isInfiniteStaminaMode } from './src/game/player/staminaConfig';
import { groundHeightAt } from './src/game/math/noise';
import type { WorldType } from './src/game/save/saveTypes';
import type { WildlifeTickContext } from './src/game/wildlife/wildlifeTypes';

function runDefinitionEnduranceChecks(): void {
  const validation = validateAllAnimalDefinitions();
  assert.equal(
    validation.valid,
    true,
    `Animal definitions validation failed: ${validation.errors.join('; ')}`,
  );

  const species = getAllAnimalSpeciesList();
  assert.equal(species.length, 48, `Expected 48 species, got ${species.length}`);

  for (const sp of species) {
    const def = ANIMAL_DEFINITIONS[sp];
    assert.ok(
      Number.isFinite(def.maxStamina) && def.maxStamina >= 180,
      `${sp} maxStamina (${def.maxStamina}) should be significantly upgraded & finite (>= 180)`,
    );
    assert.ok(
      def.staminaRegenIdle >= 24 && def.staminaRegenWalk >= 11,
      `${sp} recovery rates (${def.staminaRegenIdle} idle / ${def.staminaRegenWalk} walk) should recover crisply`,
    );
    assert.ok(
      def.sprintDrainPerSec > 0 && def.sprintDrainPerSec <= 11,
      `${sp} sprintDrainPerSec (${def.sprintDrainPerSec}) out of expected endurance range`,
    );
  }

  // Verify species endurance/speed/draft hierarchy preserved
  const horse = getAnimalDefinition('horse');
  const dromedary = getAnimalDefinition('dromedary');
  const camel = getAnimalDefinition('camel');
  const elephant = getAnimalDefinition('elephant');
  const ox = getAnimalDefinition('ox');
  const pony = getAnimalDefinition('pony');

  assert.ok(
    dromedary.maxStamina / dromedary.sprintDrainPerSec > horse.maxStamina / horse.sprintDrainPerSec,
    'Dromedary should retain superior desert endurance duration over horse',
  );
  assert.ok(
    camel.maxStamina / camel.sprintDrainPerSec > horse.maxStamina / horse.sprintDrainPerSec,
    'Camel should retain superior endurance duration over horse',
  );
  assert.ok(
    horse.sprintSpeed > dromedary.sprintSpeed && horse.sprintSpeed > ox.sprintSpeed,
    'Horse should remain faster sprinting steed than dromedary/ox',
  );
  assert.ok(
    elephant.cartPullDrainPerSec < pony.cartPullDrainPerSec &&
      ox.cartPullDrainPerSec < horse.cartPullDrainPerSec,
    'Heavy draft animals (elephant, ox) should haul carts more efficiently than lighter animals',
  );

  console.log('[PASS] 48-species upgraded finite endurance & hierarchy checks');
}

function runNonCreativeEnduranceAndRecoveryChecks(): void {
  const nonCreativeModes: WorldType[] = ['survival', 'normal', 'adventure'];
  for (const mode of nonCreativeModes) {
    assert.equal(
      isAnimalStaminaUnlimited(mode),
      false,
      `${mode} mode must NOT have unlimited animal stamina`,
    );
    assert.equal(isInfiniteStaminaMode(mode), false);
  }

  // Simulate sprinting a mounted horse in Survival/Normal/Adventure
  const st = createInitialAnimalStamina('horse');
  const dt = 0.05;
  let sprintSeconds = 0;
  let distanceMeters = 0;
  while (!st.exhausted && sprintSeconds < 180) {
    const mod = stepAnimalStamina({
      species: 'horse',
      staminaState: st,
      dt,
      isMoving: true,
      wantsSprint: true,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: true,
      inWater: false,
      slope: 0,
      pullSupportCount: 1,
      infiniteStamina: false,
    });
    sprintSeconds += dt;
    distanceMeters += mod.effectiveSpeed * dt;
  }

  assert.equal(st.exhausted, true, 'Non-creative horse must still eventually exhaust');
  assert.equal(st.stamina, 0);
  assert.ok(
    sprintSeconds >= 35 && sprintSeconds <= 60,
    `Mounted horse sprint duration (${sprintSeconds.toFixed(1)}s) should be high but finite (35–60s)`,
  );
  assert.ok(
    distanceMeters >= 420,
    `Mounted horse sprint distance (${distanceMeters.toFixed(1)}m) should be >= 420m`,
  );

  // Exhausted state slows cleanly without hard freeze or NaN
  const exhaustedStep = stepAnimalStamina({
    species: 'horse',
    staminaState: st,
    dt: 0.05,
    isMoving: true,
    wantsSprint: true,
    isPullingCart: false,
    cartLoadFraction: 0,
    packLoadFraction: 0,
    hasRider: true,
    inWater: false,
    slope: 0,
    pullSupportCount: 1,
    infiniteStamina: false,
  });
  assert.equal(exhaustedStep.canSprint, false);
  assert.ok(Number.isFinite(exhaustedStep.effectiveSpeed) && exhaustedStep.effectiveSpeed > 1.0);

  // Walk recovery clears exhaustion cleanly and recovers toward max
  let walkRecoverySec = 0;
  while (st.exhausted && walkRecoverySec < 30) {
    stepAnimalStamina({
      species: 'horse',
      staminaState: st,
      dt,
      isMoving: true,
      wantsSprint: false,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: true,
      inWater: false,
      slope: 0,
      pullSupportCount: 1,
      infiniteStamina: false,
    });
    walkRecoverySec += dt;
  }
  assert.equal(st.exhausted, false, 'Walking/trotting should recover from exhaustion');
  assert.ok(
    walkRecoverySec <= 10,
    `Walk recovery from exhaustion (${walkRecoverySec.toFixed(1)}s) should feel brisk`,
  );

  // Idle recovery rapidly restores stamina to 100%
  for (let i = 0; i < 300; i++) {
    stepAnimalStamina({
      species: 'horse',
      staminaState: st,
      dt,
      isMoving: false,
      wantsSprint: false,
      isPullingCart: false,
      cartLoadFraction: 0,
      packLoadFraction: 0,
      hasRider: false,
      inWater: false,
      slope: 0,
      pullSupportCount: 1,
      infiniteStamina: false,
    });
  }
  assert.equal(st.stamina, st.maxStamina, 'Idle recovery should restore full stamina within 15s');

  // Test feeding boost & NaN guard
  st.stamina = 10;
  st.exhausted = true;
  applyFeedingStaminaBoost(st, 'horse', 0.45);
  assert.equal(st.exhausted, false);
  assert.ok(st.stamina > 100);

  console.log(
    `[PASS] Non-creative endurance (${sprintSeconds.toFixed(1)}s / ${distanceMeters.toFixed(0)}m gallop) & brisk recovery (${walkRecoverySec.toFixed(1)}s)`,
  );
}

function runCreativeInfiniteStaminaChecks(): void {
  assert.equal(isAnimalStaminaUnlimited('creative'), true);
  assert.equal(isInfiniteStaminaMode('creative'), true);

  // Every species with sprinting capability runs continuously with zero stamina loss in Creative mode
  for (const sp of getAllAnimalSpeciesList()) {
    const def = getAnimalDefinition(sp);
    const st = createInitialAnimalStamina(sp);
    st.stamina = 25;
    st.exhausted = true; // Even if previously exhausted before entering Creative

    for (let i = 0; i < 40; i++) {
      const mod = stepAnimalStamina({
        species: sp,
        staminaState: st,
        dt: 0.2,
        isMoving: true,
        wantsSprint: true,
        isPullingCart: def.capabilities.canPullCart,
        cartLoadFraction: 1,
        packLoadFraction: 1,
        hasRider: def.capabilities.rideable,
        inWater: def.capabilities.swimmable,
        slope: 0.5,
        pullSupportCount: 1,
        infiniteStamina: true,
      });
      assert.equal(st.stamina, st.maxStamina, `${sp} must keep max stamina in Creative mode`);
      assert.equal(st.exhausted, false, `${sp} must never exhaust in Creative mode`);
      assert.equal(mod.canSprint, true, `${sp} must always be allowed to sprint when moving in Creative`);
    }
  }

  // Test WildlifeManager + AnimalMountSystem + AnimalCartSystem + AnimalLeashSystem mode sync
  const scene = new THREE.Scene();
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const wildlife = new WildlifeManager(scene, dummyTex, true, 123, () => false);
  wildlife.setColliderQuery(() => []);

  const mountSystem = new AnimalMountSystem(wildlife, {
    queryCollidersNear: () => [],
  });
  const cartSystem = new AnimalCartSystem(scene, wildlife, {
    queryCollidersNear: () => [],
  });
  const leashSystem = new AnimalLeashSystem(scene, wildlife, () => []);

  const baseSnap = {
    variant: 0,
    hp: 120,
    ownershipState: 'tamed' as const,
    ageStage: 'adult' as const,
    gender: 'male' as const,
    maturityProgressHours: 10,
    tameProgress: 3,
    hasSaddle: false,
    hasSaddlebags: false,
    hasHalter: false,
    hasHarness: false,
  };

  const horse = wildlife.spawnOrRestoreTamedAnimal({
    ...baseSnap,
    id: 'creative_horse',
    species: 'horse',
    ownerPlayerId: 'p1',
    x: 0,
    y: groundHeightAt(0, 0),
    z: 0,
    yaw: 0,
    stamina: 5,
    exhausted: true,
  });

  // Mount in Survival -> exhausted mount can't sprint initially
  wildlife.setInfiniteStamina(false);
  mountSystem.setInfiniteStamina(false);
  cartSystem.setInfiniteStamina(false);
  leashSystem.setInfiniteStamina(false);

  const mounted = mountSystem.mountAnimal(horse, 'p1');
  assert.equal(mounted.ok, true);

  // Switch to Creative -> clears exhaustion, fills stamina, allows endless jump & sprint
  wildlife.setInfiniteStamina(true);
  mountSystem.setInfiniteStamina(true);
  cartSystem.setInfiniteStamina(true);
  leashSystem.setInfiniteStamina(true);

  assert.equal(horse.staminaState.exhausted, false);
  assert.equal(horse.staminaState.stamina, horse.staminaState.maxStamina);

  for (let i = 0; i < 600; i++) {
    mountSystem.stepMountedRiding(
      0.08,
      {
        moveX: 0,
        moveY: 1,
        lookX: 0,
        lookY: 0,
        sprint: true,
        jump: i % 20 === 0,
        attack: false,
        attackHeld: false,
        attackReleased: false,
        attackCancel: false,
        interact: false,
      },
      0,
      1,
      0,
      'p1',
      i * 0.08,
    );
    assert.equal(horse.staminaState.exhausted, false, 'Mounted Creative horse never exhausts');
    assert.equal(
      horse.staminaState.stamina,
      horse.staminaState.maxStamina,
      'Mounted Creative horse never loses stamina even while sprinting & jumping',
    );
  }

  mountSystem.dismount('p1');

  // Cart puller + leashed animal in Creative mode
  const ox = wildlife.spawnOrRestoreTamedAnimal({
    ...baseSnap,
    id: 'creative_ox',
    species: 'ox',
    ownerPlayerId: 'p1',
    x: 4,
    y: groundHeightAt(4, 4),
    z: 4,
    yaw: 0,
  });

  const cartRes = cartSystem.spawnCart({
    id: 'creative_cart',
    sizeClass: 'large',
    ownerPlayerId: 'p1',
    x: 4,
    y: groundHeightAt(4, 1),
    z: 1,
    yaw: 0,
  });
  assert.equal(cartSystem.hitchAnimal(cartRes.id, ox, 'p1').ok, true);
  assert.equal(cartSystem.enterDriverSeat(cartRes.id, 'p1').ok, true);

  for (let i = 0; i < 120; i++) {
    cartSystem.stepCartDriverAndTeams(
      0.08,
      'p1',
      {
        moveX: 0,
        moveY: 1,
        lookX: 0,
        lookY: 0,
        sprint: true,
        jump: false,
        attack: false,
        attackHeld: false,
        attackReleased: false,
        attackCancel: false,
        interact: false,
      },
      0,
      i * 0.08,
    );
    assert.equal(ox.staminaState.stamina, ox.staminaState.maxStamina);
    assert.equal(ox.staminaState.exhausted, false);
  }

  cartSystem.exitSeat('p1');
  cartSystem.unhitchAnimal(cartRes.id, ox.id);

  const goat = wildlife.spawnOrRestoreTamedAnimal({
    ...baseSnap,
    id: 'creative_goat',
    species: 'goat',
    ownerPlayerId: 'p1',
    x: 0,
    y: groundHeightAt(0, 0),
    z: 0,
    yaw: 0,
  });
  const attachRes = leashSystem.attachLeash(goat, 'p1');
  assert.equal(attachRes.ok, true);
  const leadPos = new THREE.Vector3(25, groundHeightAt(25, 0), 0);
  for (let i = 0; i < 60; i++) {
    leashSystem.update(
      0.08,
      'p1',
      (_pid, _side, _slot, out) => {
        out.set(leadPos.x, leadPos.y + 1, leadPos.z);
        return true;
      },
      leadPos,
      0,
      10,
      i * 0.08,
    );
    assert.equal(goat.staminaState.stamina, goat.staminaState.maxStamina);
    assert.equal(goat.staminaState.exhausted, false);
  }

  leashSystem.dispose();
  cartSystem.dispose();
  console.log('[PASS] Creative mode infinite stamina across mount, cart, leash, and all 48 species');
}

function runAiExhaustionRecoveryChecks(): void {
  const wolf = createAnimalBySpecies('wolf', {
    id: 'ai_wolf',
    home: { x: 0, z: 0 },
    seed: 99,
  });
  wolf.position.set(0, groundHeightAt(0, 0), 0);
  const forceChase = (animal: typeof wolf, timer: number): void => {
    (
      animal as unknown as {
        enterState: (state: string, timer: number) => void;
      }
    ).enterState('chase', timer);
  };
  forceChase(wolf, 20);

  const makeCtx = (infiniteStamina: boolean): WildlifeTickContext => ({
    dt: 0.1,
    elapsed: 1,
    worldHours: 12,
    infiniteStamina,
    playerPos: new THREE.Vector3(12, groundHeightAt(12, 0), 0),
    isNearPlayer: true,
    queryCollidersNear: () => [],
    queryNearbyAnimals: (_x, _z, _r, out) => {
      out.length = 0;
      return out;
    },
    isVillageClearance: () => false,
  });

  // In survival mode, wolf chasing drains stamina and eventually pauses to rest cleanly
  let exhaustedAtSec = -1;
  for (let i = 0; i < 600; i++) {
    wolf.decideBehavior(0.1, makeCtx(false));
    if (wolf.staminaState.exhausted && exhaustedAtSec < 0) {
      exhaustedAtSec = (i + 1) * 0.1;
      break;
    }
    if (wolf.behaviorState !== 'chase') {
      forceChase(wolf, 20);
    }
  }
  assert.ok(exhaustedAtSec > 20, `Chasing wolf should sustain chase > 20s before tiring (got ${exhaustedAtSec.toFixed(1)}s)`);
  assert.equal(wolf.behaviorState, 'exhausted');

  // Exhausted AI wolf must recover naturally and NOT stay permanently stuck
  let recoveredAtSec = -1;
  for (let i = 0; i < 200; i++) {
    wolf.decideBehavior(0.1, makeCtx(false));
    if (!wolf.staminaState.exhausted) {
      recoveredAtSec = (i + 1) * 0.1;
      break;
    }
  }
  assert.ok(recoveredAtSec > 0 && recoveredAtSec <= 12, `AI wolf should recover within 12s (got ${recoveredAtSec.toFixed(1)}s)`);
  assert.notEqual(String(wolf.behaviorState), 'exhausted', 'Recovered AI wolf must leave exhausted state');

  // In Creative mode, chasing AI wolf never exhausts
  forceChase(wolf, 30);
  for (let i = 0; i < 600; i++) {
    wolf.decideBehavior(0.1, makeCtx(true));
    assert.equal(wolf.staminaState.exhausted, false);
    assert.equal(wolf.staminaState.stamina, wolf.staminaState.maxStamina);
    if (String(wolf.behaviorState) !== 'chase') forceChase(wolf, 30);
  }

  // Test syncAnimalStaminaForMode save/restore & Creative transition
  const st = { stamina: 95, maxStamina: 120, exhausted: false };
  syncAnimalStaminaForMode(st, 'horse', false);
  assert.equal(st.maxStamina, ANIMAL_DEFINITIONS.horse.maxStamina);
  assert.equal(st.stamina, 95, 'Finite saved stamina within bounds should remain preserved');
  syncAnimalStaminaForMode(st, 'horse', true);
  assert.equal(st.stamina, st.maxStamina);
  assert.equal(st.exhausted, false);

  console.log(
    `[PASS] AI chase endurance (${exhaustedAtSec.toFixed(1)}s) & automatic recovery (${recoveredAtSec.toFixed(1)}s)`,
  );
}

runDefinitionEnduranceChecks();
runNonCreativeEnduranceAndRecoveryChecks();
runCreativeInfiniteStaminaChecks();
runAiExhaustionRecoveryChecks();
console.log('ALL ANIMAL STAMINA VERIFICATION CHECKS PASSED');
