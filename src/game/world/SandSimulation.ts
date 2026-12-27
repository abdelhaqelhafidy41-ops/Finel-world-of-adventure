import * as THREE from 'three';
import type { ConcreteQualityTier } from '../engine/GraphicsQualityManager';

/**
 * Shared module-level uniforms for lightweight, shader-based visual Sand Simulation
 * (zero per-frame allocations, zero terrain vertex/geometry/collision modifications,
 * zero chunk-streaming or save-game impact).
 */
export const SAND_SIM_UNIFORMS = {
  uSandSimQuality: { value: 0.85 },
  uSandWindDir: { value: new THREE.Vector2(Math.cos(0.62), Math.sin(0.62)) },
  uSandWindStrength: { value: 0.16 },
  uSandDriftOffset: { value: new THREE.Vector2(0, 0) },
  uSandRipplePhase: { value: 0.0 },
  uSandDayFactor: { value: 0.9 },
  uSandTime: { value: 0.0 },
  // Transient localized movement disturbance (x, y, z, strength 0..1) — visual shading only
  uSandDisturb: { value: new THREE.Vector4(0, 0, 0, 0) },
};

let _driftX = 0;
let _driftZ = 0;
let _ripplePhase = 0;
let _activeSandTier: ConcreteQualityTier = 'high';
let _disturbStrength = 0;
let _disturbAge = 0;
const DISTURB_LIFETIME_SEC = 0.92;

/**
 * Configure Sand Simulation quality tier.
 * - very-low / low: completely disabled (0.0, zero extra shader cost).
 * - medium: low-density subtle wind drift (0.56).
 * - high: normal simulation with migrating ripples + sparkle (0.85).
 * - ultra: higher detail (1.0) ONLY when hardware permits; otherwise caps at high (0.85).
 */
export function applySandSimTier(
  tier: ConcreteQualityTier,
  hardwareAllowsUltra = false,
): void {
  _activeSandTier = tier;
  if (tier === 'very-low' || tier === 'low') {
    SAND_SIM_UNIFORMS.uSandSimQuality.value = 0.0;
    _disturbStrength = 0;
    SAND_SIM_UNIFORMS.uSandDisturb.value.w = 0;
  } else if (tier === 'medium') {
    SAND_SIM_UNIFORMS.uSandSimQuality.value = 0.56;
  } else if (tier === 'high') {
    SAND_SIM_UNIFORMS.uSandSimQuality.value = 0.85;
  } else {
    SAND_SIM_UNIFORMS.uSandSimQuality.value = hardwareAllowsUltra ? 1.0 : 0.85;
  }
}

export function getSandSimQuality(): number {
  return SAND_SIM_UNIFORMS.uSandSimQuality.value;
}

export function getSandSimTier(): ConcreteQualityTier {
  return _activeSandTier;
}

/**
 * Record a subtle, transient visual sand disturbance (footstep, landing, hoof, or cart wheel)
 * on dry sand/desert terrain. Does NOT deform terrain geometry, heightmaps, collisions, or saves.
 */
export function triggerSandDisturbance(
  x: number,
  y: number,
  z: number,
  intensity: number,
): void {
  if (SAND_SIM_UNIFORMS.uSandSimQuality.value <= 0.01) return;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
  const clamped = Math.max(0.1, Math.min(1.0, intensity));
  // Prefer the stronger or fresher disturbance so rapid steps stay smooth and readable
  if (clamped >= _disturbStrength * 0.72 || _disturbAge > 0.25) {
    SAND_SIM_UNIFORMS.uSandDisturb.value.set(x, y, z, clamped);
    _disturbStrength = clamped;
    _disturbAge = 0;
  }
}

export function resetSandSimulation(): void {
  _driftX = 0;
  _driftZ = 0;
  _ripplePhase = 0;
  _disturbStrength = 0;
  _disturbAge = 0;
  SAND_SIM_UNIFORMS.uSandDriftOffset.value.set(0, 0);
  SAND_SIM_UNIFORMS.uSandRipplePhase.value = 0;
  SAND_SIM_UNIFORMS.uSandDisturb.value.set(0, 0, 0, 0);
}

/**
 * Sync sand simulation uniforms from existing WeatherManager wind data and world time.
 */
export function updateSandSimulation(
  dt: number,
  elapsed: number,
  windStrength: number,
  windAngleRad: number,
  worldHours?: number,
  isRaining = false,
): void {
  const quality = SAND_SIM_UNIFORMS.uSandSimQuality.value;
  if (quality <= 0.01) return;

  const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.05)) : 0;
  const rainDamp = isRaining ? 0.35 : 1.0;
  const effWind = Math.max(0.05, Math.min(1.5, windStrength)) * rainDamp;
  const wx = Math.cos(windAngleRad);
  const wz = Math.sin(windAngleRad);

  SAND_SIM_UNIFORMS.uSandWindDir.value.set(wx, wz);
  SAND_SIM_UNIFORMS.uSandWindStrength.value = effWind;
  SAND_SIM_UNIFORMS.uSandTime.value = elapsed;

  // World-locked slow drift (bounded modulo keeps float precision sharp after hours of play)
  const driftSpeed = 0.14 + effWind * 0.86;
  _driftX = (_driftX + wx * driftSpeed * safeDt) % 512.0;
  _driftZ = (_driftZ + wz * driftSpeed * safeDt) % 512.0;
  SAND_SIM_UNIFORMS.uSandDriftOffset.value.set(_driftX, _driftZ);

  // Very gentle dune-crest migration (kept deliberately slow so sand never looks like water)
  _ripplePhase = (_ripplePhase + (0.045 + effWind * 0.21) * safeDt) % (Math.PI * 20.0);
  SAND_SIM_UNIFORMS.uSandRipplePhase.value = _ripplePhase;

  // Smooth daylight factor for subtle quartz sparkle (fades naturally at dusk/night)
  if (worldHours !== undefined && Number.isFinite(worldHours)) {
    const h = ((worldHours % 24) + 24) % 24;
    const rise = THREE.MathUtils.smoothstep(h, 5.5, 8.0);
    const set = 1.0 - THREE.MathUtils.smoothstep(h, 17.5, 20.0);
    SAND_SIM_UNIFORMS.uSandDayFactor.value = THREE.MathUtils.clamp(rise * set, 0, 1);
  }

  // Smoothly decay transient movement disturbance ring back to zero
  if (_disturbStrength > 0.004 && safeDt > 0) {
    _disturbAge += safeDt;
    const lifeFade = Math.max(0, 1 - _disturbAge / DISTURB_LIFETIME_SEC);
    const decayed = _disturbStrength * Math.exp(-2.8 * safeDt) * Math.min(1, lifeFade * 2.2);
    if (decayed < 0.008 || _disturbAge >= DISTURB_LIFETIME_SEC) {
      _disturbStrength = 0;
      SAND_SIM_UNIFORMS.uSandDisturb.value.w = 0;
    } else {
      _disturbStrength = decayed;
      SAND_SIM_UNIFORMS.uSandDisturb.value.w = decayed;
    }
  }
}

export function bindSandSimUniforms(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uSandSimQuality = SAND_SIM_UNIFORMS.uSandSimQuality;
  shader.uniforms.uSandWindDir = SAND_SIM_UNIFORMS.uSandWindDir;
  shader.uniforms.uSandWindStrength = SAND_SIM_UNIFORMS.uSandWindStrength;
  shader.uniforms.uSandDriftOffset = SAND_SIM_UNIFORMS.uSandDriftOffset;
  shader.uniforms.uSandRipplePhase = SAND_SIM_UNIFORMS.uSandRipplePhase;
  shader.uniforms.uSandDayFactor = SAND_SIM_UNIFORMS.uSandDayFactor;
  shader.uniforms.uSandTime = SAND_SIM_UNIFORMS.uSandTime;
  shader.uniforms.uSandDisturb = SAND_SIM_UNIFORMS.uSandDisturb;
}

export const SAND_SIM_UNIFORMS_GLSL = `
uniform float uSandSimQuality;
uniform vec2 uSandWindDir;
uniform float uSandWindStrength;
uniform vec2 uSandDriftOffset;
uniform float uSandRipplePhase;
uniform float uSandDayFactor;
uniform float uSandTime;
uniform vec4 uSandDisturb;
`;

/**
 * GLSL helpers for dry desert/sand surfaces ONLY (strictly masked by vBiomeSplat.x,
 * rock/snow exclusion, and dry shoreline elevation guard). Relies on tNoise() already
 * declared in WorldManager's terrain shader.
 */
export const SAND_SIM_CALC_GLSL = `
float computeDrySandMask(vec4 biomeSplat, vec3 worldPos, vec3 worldNormal, float waterLevel) {
  float sandSplat = clamp(biomeSplat.x, 0.0, 1.0);
  if (sandSplat <= 0.04) return 0.0;
  float steep = 1.0 - clamp(worldNormal.y, 0.0, 1.0);
  float rockExclude = max(clamp(biomeSplat.y, 0.0, 1.0), smoothstep(0.18, 0.42, steep));
  float snowExclude = clamp(biomeSplat.z, 0.0, 1.0);
  float dryShore = smoothstep(-0.10, 1.15, worldPos.y - waterLevel);
  return sandSplat * (1.0 - rockExclude * 0.78) * (1.0 - snowExclude) * dryShore;
}

vec3 applySandSimAlbedo(
  vec3 baseRgb,
  vec3 worldPos,
  vec3 camPos,
  vec3 sunDir,
  float sandMask,
  float macroVar
) {
  if (uSandSimQuality <= 0.01 || sandMask <= 0.02) return baseRgb;

  float dist = length(camPos - worldPos);
  float maxFar = mix(68.0, 96.0, smoothstep(0.55, 1.0, uSandSimQuality));
  float maxNear = mix(26.0, 36.0, smoothstep(0.55, 1.0, uSandSimQuality));
  float distFade = 1.0 - smoothstep(maxNear, maxFar, dist);
  if (distFade <= 0.01) return baseRgb;

  vec2 wp = worldPos.xz;
  vec2 wDir = normalize(uSandWindDir + vec2(0.0001));
  vec2 wPerp = vec2(-wDir.y, wDir.x);

  // Subtle wind-swept drifting surface sand veil (dual rotated world-space octaves, zero swimming)
  vec2 flowCoord = wp - uSandDriftOffset * 1.15;
  float stretch = dot(flowCoord, wDir) * 0.14;
  float crossCoord = dot(flowCoord, wPerp) * 0.42;
  float veilA = tNoise(vec2(stretch, crossCoord));
  float veilB = veilA;
  if (uSandSimQuality >= 0.80) {
    vec2 flowFast = wp - uSandDriftOffset * 2.05;
    veilB = tNoise(vec2(dot(flowFast, wDir) * 0.24 + 13.7, dot(flowFast, wPerp) * 0.72 - 7.3));
  }
  float veil = smoothstep(0.42, 0.88, veilA * 0.65 + veilB * 0.35);
  float windVis = clamp(0.18 + uSandWindStrength * 0.65, 0.15, 0.85);
  vec3 driftSandCol = mix(baseRgb * 1.12, vec3(0.89, 0.77, 0.56), 0.35);
  vec3 outRgb = mix(baseRgb, driftSandCol, veil * 0.14 * windVis * sandMask * distFade * uSandSimQuality);

  // Subtle quartz sand sparkle under bright daytime sun (High/Ultra, close range only)
  if (uSandSimQuality >= 0.82 && uSandDayFactor > 0.12 && dist < 26.0) {
    float sparkFade = (1.0 - smoothstep(8.0, 26.0, dist)) * uSandDayFactor;
    float g = tHash(floor(wp * 13.0) + vec2(floor(uSandTime * 0.9), 0.0));
    vec3 vDir = normalize(camPos - worldPos);
    float specAng = pow(max(dot(reflect(-normalize(sunDir), vec3(0.0, 1.0, 0.0)), vDir), 0.0), 10.0);
    float sparkle = smoothstep(0.968, 0.998, g) * (0.28 + specAng * 0.72) * sparkFade * sandMask;
    outRgb += vec3(0.18, 0.16, 0.12) * sparkle * uSandSimQuality;
  }

  // Transient localized movement disturbance shading (zero geometry change)
  if (uSandDisturb.w > 0.01 && dist < 34.0) {
    float dR = length(wp - uSandDisturb.xz);
    if (dR < 1.85) {
      float ring = exp(-pow((dR - 0.52) / 0.28, 2.0));
      float innerDip = 1.0 - smoothstep(0.0, 0.48, dR);
      float dAmt = uSandDisturb.w * sandMask * uSandSimQuality;
      outRgb *= clamp(1.0 - innerDip * 0.08 * dAmt + ring * 0.05 * dAmt, 0.88, 1.08);
    }
  }

  // Subtle dune crest highlight modulated gently by wind phase (never watery)
  float crest = sin(dot(wp, wDir) * 1.18 + macroVar * 3.8 - uSandRipplePhase) * 0.5 + 0.5;
  outRgb *= mix(1.0, 0.97 + crest * 0.055, sandMask * distFade * uSandSimQuality * 0.65);

  return outRgb;
}

vec2 applySandSimNormalDelta(vec3 worldPos, vec3 camPos, float sandMask) {
  if (uSandSimQuality < 0.50 || sandMask <= 0.04) return vec2(0.0);

  float dist = length(camPos - worldPos);
  float maxFar = mix(42.0, 66.0, smoothstep(0.55, 1.0, uSandSimQuality));
  float distFade = 1.0 - smoothstep(14.0, maxFar, dist);
  if (distFade <= 0.01) return vec2(0.0);

  vec2 wp = worldPos.xz;
  vec2 wDir = normalize(uSandWindDir + vec2(0.0001));
  float macroWarp = tNoise(wp * 0.085) * 3.6;

  // Fine migrating wind ripples perpendicular to wind direction (analytic derivative)
  float p = dot(wp, wDir) * 2.15 + macroWarp - uSandRipplePhase * 1.15;
  float rippleSlope = cos(p) * (0.14 + uSandWindStrength * 0.14);
  vec2 delta = wDir * rippleSlope;

  // Subtle localized radial disturbance slope (visual lighting only)
  if (uSandDisturb.w > 0.01 && dist < 30.0) {
    vec2 toFrag = wp - uSandDisturb.xz;
    float dR = length(toFrag);
    if (dR > 0.04 && dR < 1.65) {
      float ringSlope = -(dR - 0.52) * exp(-pow((dR - 0.52) / 0.28, 2.0)) * 2.2;
      delta += (toFrag / dR) * (ringSlope * uSandDisturb.w * 0.32);
    }
  }

  return delta * sandMask * distFade * uSandSimQuality;
}
`;
