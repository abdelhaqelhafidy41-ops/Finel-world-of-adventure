import type { AnimalSpecies } from './wildlifeTypes';
import type { WorldType } from '../save/saveTypes';
import { getAnimalDefinition } from './AnimalDefinitions';

export interface AnimalStaminaState {
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
}

export interface AnimalMovementStepInput {
  species: AnimalSpecies;
  staminaState: AnimalStaminaState;
  dt: number;
  isMoving: boolean;
  wantsSprint: boolean;
  isPullingCart: boolean;
  cartLoadFraction: number;
  packLoadFraction: number;
  hasRider: boolean;
  inWater: boolean;
  slope: number;
  pullSupportCount: number;
  infiniteStamina?: boolean;
}

export interface AnimalMovementModifiers {
  canSprint: boolean;
  effectiveSpeed: number;
  effectiveAcceleration: number;
  effectiveTurnSpeed: number;
  staminaFraction: number;
  justExhausted: boolean;
  justRecovered: boolean;
}

export function isAnimalStaminaUnlimited(worldType?: WorldType | null): boolean {
  return worldType === 'creative';
}

export function createInitialAnimalStamina(species: AnimalSpecies): AnimalStaminaState {
  const def = getAnimalDefinition(species);
  return {
    stamina: def.maxStamina,
    maxStamina: def.maxStamina,
    exhausted: false,
  };
}

export function syncAnimalStaminaForMode(
  st: AnimalStaminaState,
  species: AnimalSpecies,
  infiniteStamina: boolean,
): void {
  const def = getAnimalDefinition(species);
  if (!Number.isFinite(st.maxStamina) || st.maxStamina <= 0 || st.maxStamina !== def.maxStamina) {
    st.maxStamina = def.maxStamina;
  }
  if (infiniteStamina) {
    st.stamina = st.maxStamina;
    st.exhausted = false;
  } else if (!Number.isFinite(st.stamina)) {
    st.stamina = st.maxStamina;
    st.exhausted = false;
  } else {
    st.stamina = Math.max(0, Math.min(st.maxStamina, st.stamina));
  }
}

/**
 * Pure independent animal stamina simulation.
 * Never touches or depends on player stamina!
 */
export function stepAnimalStamina(input: AnimalMovementStepInput): AnimalMovementModifiers {
  const def = getAnimalDefinition(input.species);
  const st = input.staminaState;
  if (!Number.isFinite(st.maxStamina) || st.maxStamina <= 0) {
    st.maxStamina = def.maxStamina;
  }

  const dt = Math.max(0, Math.min(0.25, input.dt));
  const wasExhausted = st.exhausted;
  const isInfinite = Boolean(input.infiniteStamina);

  // Compute load factor from cargo & cart pulling shared across pulling team
  const teamDiv = Math.max(1, input.pullSupportCount);
  const effectiveCartWeight = input.isPullingCart
    ? (0.14 + Math.max(0, Math.min(1, input.cartLoadFraction)) * 0.28) / Math.sqrt(teamDiv)
    : 0;
  const packWeight = Math.max(0, Math.min(1, input.packLoadFraction)) * 0.14;
  const loadPenalty = Math.min(0.45, effectiveCartWeight + packWeight);

  let allowSprint: boolean;
  if (isInfinite) {
    st.stamina = st.maxStamina;
    st.exhausted = false;
    allowSprint = input.wantsSprint && input.isMoving;
  } else {
    if (!Number.isFinite(st.stamina)) {
      st.stamina = st.maxStamina;
    }
    allowSprint =
      input.wantsSprint &&
      input.isMoving &&
      !st.exhausted &&
      st.stamina > 0.5;

    if (allowSprint) {
      const haulExtra = input.isPullingCart
        ? (def.cartPullDrainPerSec * (1 + input.cartLoadFraction * 0.7)) / teamDiv
        : 0;
      const riderExtra = input.hasRider ? 1.5 : 0;
      const waterExtra = input.inWater ? 6.0 : 0;
      const drain = (def.sprintDrainPerSec + haulExtra + riderExtra + waterExtra) * dt;
      st.stamina = Math.max(0, st.stamina - drain);
      if (st.stamina <= 0.05) {
        st.stamina = 0;
        st.exhausted = true;
      }
    } else {
      // Active haul drains modest stamina if overloaded; otherwise walks and resting regenerate smoothly
      const activeCartDrain =
        input.isMoving && input.isPullingCart
          ? ((def.cartPullDrainPerSec * (0.45 + input.cartLoadFraction * 0.65)) / teamDiv) * dt
          : 0;
      const regenRate = input.isMoving ? def.staminaRegenWalk : def.staminaRegenIdle;
      const next = st.stamina + (regenRate * dt) - activeCartDrain;
      st.stamina = Math.max(0, Math.min(st.maxStamina, next));
      if (st.stamina <= 0.05 && activeCartDrain > 0) {
        st.stamina = 0;
        st.exhausted = true;
      }
      if (st.exhausted && st.stamina >= st.maxStamina * def.exhaustedRecoveryFraction) {
        st.exhausted = false;
      }
    }
  }

  let baseSpeed = def.walkSpeed;
  if (allowSprint) {
    baseSpeed = def.sprintSpeed;
  } else if (input.isMoving) {
    baseSpeed = input.isPullingCart ? def.walkSpeed * 1.15 : def.runSpeed;
  }

  if (st.exhausted) {
    baseSpeed = Math.min(baseSpeed, def.walkSpeed * 0.72);
  }

  // Slope penalty on steep climbs (capped)
  const slopeFactor = input.slope > 0.25 ? Math.max(0.68, 1 - (input.slope - 0.25) * 0.75) : 1.0;
  const waterFactor = input.inWater ? def.swimSpeedMultiplier : 1.0;
  const effectiveSpeed = Math.max(0.9, baseSpeed * (1 - loadPenalty) * slopeFactor * waterFactor);

  const effectiveAcceleration =
    def.acceleration * (st.exhausted ? 0.62 : 1 - loadPenalty * 0.45);
  const effectiveTurnSpeed =
    def.turnSpeed * (input.isPullingCart ? 0.72 : 1 - loadPenalty * 0.25);

  return {
    canSprint: allowSprint,
    effectiveSpeed,
    effectiveAcceleration,
    effectiveTurnSpeed,
    staminaFraction: st.maxStamina > 0 ? st.stamina / st.maxStamina : 1,
    justExhausted: !wasExhausted && st.exhausted,
    justRecovered: wasExhausted && !st.exhausted,
  };
}

/**
 * Feeds an animal to boost stamina immediately and recover from exhaustion faster.
 */
export function applyFeedingStaminaBoost(
  st: AnimalStaminaState,
  species: AnimalSpecies,
  boostFraction = 0.45,
): void {
  const def = getAnimalDefinition(species);
  if (!Number.isFinite(st.maxStamina) || st.maxStamina <= 0) st.maxStamina = def.maxStamina;
  if (!Number.isFinite(st.stamina)) st.stamina = st.maxStamina;
  st.stamina = Math.min(st.maxStamina, st.stamina + st.maxStamina * boostFraction);
  if (st.stamina >= st.maxStamina * def.exhaustedRecoveryFraction) {
    st.exhausted = false;
  }
}
