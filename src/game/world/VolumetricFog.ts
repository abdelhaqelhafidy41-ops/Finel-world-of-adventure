import * as THREE from 'three';
import type { ConcreteQualityTier } from '../engine/GraphicsQualityManager';
import type { WeatherSnapshot } from './WeatherManager';
import { WATER_LEVEL } from '../math/noise';

/**
 * Shared module-level uniforms (zero per-frame allocations across all volumetric-fog materials).
 * Strictly driven by SkyAndLighting's existing day/night cycle and WeatherManager snapshot.
 */
export const VOL_FOG_UNIFORMS = {
  uVolFogQuality: { value: 0.86 },
  uVolFogColor: { value: new THREE.Color(0xc5dce8) },
  uVolFogScatterColor: { value: new THREE.Color(0xfff1d6) },
  uVolFogLightDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
  uVolFogDensity: { value: 0.0022 },
  uVolFogHeightBase: { value: WATER_LEVEL + 1.5 },
  uVolFogHeightFalloff: { value: 0.068 },
  uVolFogWeatherMist: { value: 0.0 },
  uVolFogDayFactor: { value: 0.92 },
  uVolFogScatterStrength: { value: 0.28 },
  uVolFogWindOffset: { value: new THREE.Vector2(0, 0) },
};

let _windTravelX = 0;
let _windTravelZ = 0;
let _lastVolElapsed = 0;
let _activeVolTier: ConcreteQualityTier = 'high';
let _activeLayerCount = 3;

const _scatterColorTmp = new THREE.Color();
const _moonScatterTint = new THREE.Color(0x7aa0d8);
const _flashScatterTint = new THREE.Color(0xdbe8ff);

export function applyVolumetricFogTier(tier: ConcreteQualityTier): void {
  _activeVolTier = tier;
  if (tier === 'very-low' || tier === 'low') {
    VOL_FOG_UNIFORMS.uVolFogQuality.value = 0.0;
    _activeLayerCount = 0;
  } else if (tier === 'medium') {
    VOL_FOG_UNIFORMS.uVolFogQuality.value = 0.58;
    _activeLayerCount = 2;
  } else if (tier === 'high') {
    VOL_FOG_UNIFORMS.uVolFogQuality.value = 0.86;
    _activeLayerCount = 3;
  } else {
    VOL_FOG_UNIFORMS.uVolFogQuality.value = 1.0;
    _activeLayerCount = 4;
  }
}

export function getVolumetricFogQuality(): number {
  return VOL_FOG_UNIFORMS.uVolFogQuality.value;
}

export function getVolumetricFogTier(): ConcreteQualityTier {
  return _activeVolTier;
}

/**
 * Sync shared volumetric fog uniforms from the existing SkyAndLighting + WeatherManager loop.
 */
export function updateVolumetricFog(
  elapsed: number,
  horizonColor: THREE.Color,
  fogDensity: number,
  activeLightDir: THREE.Vector3,
  activeLightColor: THREE.Color,
  dayLum: number,
  weather?: WeatherSnapshot,
): void {
  const dt = Math.max(0, Math.min(0.25, elapsed - _lastVolElapsed));
  _lastVolElapsed = elapsed;

  const windStrength = weather?.atmosphere.windStrength ?? 0.16;
  const windAngle = weather?.windAngleRad ?? 0.62;
  const fogMist = weather?.atmosphere.fogMistTint ?? 0.0;
  const cloudDark = weather?.atmosphere.cloudDarkness ?? 0.05;
  const lightAtten = weather?.atmosphere.lightAttenuation ?? 1.0;
  const flash = weather?.lightningFlash ?? 0.0;

  // World-locked drift offset for subtle drifting valley mist (zero camera swimming)
  const driftSpeed = 0.35 + windStrength * 1.45;
  _windTravelX += Math.cos(windAngle) * driftSpeed * dt;
  _windTravelZ += Math.sin(windAngle) * driftSpeed * dt;
  VOL_FOG_UNIFORMS.uVolFogWindOffset.value.set(_windTravelX, _windTravelZ);

  VOL_FOG_UNIFORMS.uVolFogColor.value.copy(horizonColor);
  VOL_FOG_UNIFORMS.uVolFogDensity.value = fogDensity;
  VOL_FOG_UNIFORMS.uVolFogLightDir.value.copy(activeLightDir).normalize();
  VOL_FOG_UNIFORMS.uVolFogWeatherMist.value = fogMist;
  VOL_FOG_UNIFORMS.uVolFogDayFactor.value = THREE.MathUtils.clamp(dayLum, 0, 1);

  // Height layer rises slightly in heavy fog/rain/storm while staying clear on sunny peaks
  VOL_FOG_UNIFORMS.uVolFogHeightBase.value = WATER_LEVEL + 1.5 + fogMist * 11.0;
  VOL_FOG_UNIFORMS.uVolFogHeightFalloff.value = THREE.MathUtils.lerp(0.072, 0.036, fogMist);

  // Warm Mie forward-scattering at sunrise/sunset/day, cool subtle silver moonlight at night
  const lowSunBoost = 1.0 + (1.0 - THREE.MathUtils.clamp(Math.abs(activeLightDir.y) * 1.8, 0, 1)) * 0.65;
  if (dayLum >= 0.12) {
    _scatterColorTmp.copy(activeLightColor);
    const scatterClear = 0.24 + (1.0 - cloudDark) * 0.16;
    VOL_FOG_UNIFORMS.uVolFogScatterStrength.value =
      Math.min(0.48, scatterClear * lowSunBoost * (0.45 + lightAtten * 0.55) * (0.25 + dayLum * 0.75)) +
      flash * 0.32;
  } else {
    _scatterColorTmp.copy(_moonScatterTint);
    VOL_FOG_UNIFORMS.uVolFogScatterStrength.value = 0.14 * lightAtten + flash * 0.35;
  }
  if (flash > 0.02) {
    _scatterColorTmp.lerp(_flashScatterTint, Math.min(1, flash * 0.8));
  }
  VOL_FOG_UNIFORMS.uVolFogScatterColor.value.copy(_scatterColorTmp);
}

/**
 * Shared GLSL snippet computing analytical closed-form height-exponential volumetric fog
 * with foreground clarity guard, subtle world-locked drift, and Mie directional scattering.
 * Zero ray-march loops, zero chunk seams, Android WebGL1/WebGL2 safe.
 */
export const VOL_FOG_UNIFORMS_GLSL = `
uniform float uVolFogQuality;
uniform vec3 uVolFogColor;
uniform vec3 uVolFogScatterColor;
uniform vec3 uVolFogLightDir;
uniform float uVolFogDensity;
uniform float uVolFogHeightBase;
uniform float uVolFogHeightFalloff;
uniform float uVolFogWeatherMist;
uniform float uVolFogDayFactor;
uniform float uVolFogScatterStrength;
uniform vec2 uVolFogWindOffset;
`;

export const VOL_FOG_CALC_GLSL = `
vec3 applyVolumetricAerialFog(vec3 color, vec3 worldPos, vec3 camPos, float strengthScale) {
  if (uVolFogQuality <= 0.01) return color;

  vec3 viewVec = worldPos - camPos;
  float dist = length(viewVec);
  if (dist < 10.0) return color;

  vec3 viewDir = viewVec / max(0.001, dist);

  // Foreground clarity guard: keep player, nearby props, NPCs, and animals crisp
  float fgStart = mix(18.0, 10.0, uVolFogWeatherMist);
  float fgEnd = mix(54.0, 28.0, uVolFogWeatherMist);
  float fgFade = smoothstep(fgStart, fgEnd, dist);

  // Analytical exponential height-density integral along ray (zero ray-marching loops)
  float h0 = camPos.y - uVolFogHeightBase;
  float h1 = worldPos.y - uVolFogHeightBase;
  float k = uVolFogHeightFalloff;
  float avgH = 0.5 * (h0 + h1);
  float expA = exp(-clamp(h0 * k, -1.5, 8.0));
  float expB = exp(-clamp(h1 * k, -1.5, 8.0));
  float heightDensity;
  if (abs(h1 - h0) < 0.05) {
    heightDensity = exp(-clamp(avgH * k, -1.5, 8.0));
  } else {
    heightDensity = (expA - expB) / max(0.001, (h1 - h0) * k);
  }
  heightDensity = clamp(heightDensity, 0.04, 1.85);

  // World-locked subtle mist density modulation on High/Ultra (no camera swimming, no chunk seams)
  float wispMod = 1.0;
  if (uVolFogQuality >= 0.80) {
    vec2 wp = worldPos.xz * 0.022 + uVolFogWindOffset * 0.08;
    float w = sin(wp.x + sin(wp.y * 0.85)) * 0.5 + 0.5;
    wispMod = mix(0.86, 1.18, w);
  }

  float opticalDepth = dist * uVolFogDensity * heightDensity * wispMod * mix(0.95, 1.55, uVolFogWeatherMist);
  float volFactor = (1.0 - exp(-opticalDepth)) * fgFade * uVolFogQuality * strengthScale;
  float maxCap = mix(0.28, 0.54, uVolFogWeatherMist);
  volFactor = clamp(volFactor, 0.0, maxCap);

  // Henyey-Greenstein inspired soft directional forward scattering toward active sun/moon
  float cosTheta = max(dot(viewDir, normalize(uVolFogLightDir)), 0.0);
  float mie = pow(cosTheta, 4.0) * 0.65 + pow(cosTheta, 14.0) * 0.35;
  float scatterAmt = mie * uVolFogScatterStrength * fgFade;
  vec3 fogTint = mix(uVolFogColor, uVolFogScatterColor, clamp(scatterAmt, 0.0, 0.55));

  return mix(color, fogTint, volFactor);
}
`;

export function bindVolumetricFogUniforms(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uVolFogQuality = VOL_FOG_UNIFORMS.uVolFogQuality;
  shader.uniforms.uVolFogColor = VOL_FOG_UNIFORMS.uVolFogColor;
  shader.uniforms.uVolFogScatterColor = VOL_FOG_UNIFORMS.uVolFogScatterColor;
  shader.uniforms.uVolFogLightDir = VOL_FOG_UNIFORMS.uVolFogLightDir;
  shader.uniforms.uVolFogDensity = VOL_FOG_UNIFORMS.uVolFogDensity;
  shader.uniforms.uVolFogHeightBase = VOL_FOG_UNIFORMS.uVolFogHeightBase;
  shader.uniforms.uVolFogHeightFalloff = VOL_FOG_UNIFORMS.uVolFogHeightFalloff;
  shader.uniforms.uVolFogWeatherMist = VOL_FOG_UNIFORMS.uVolFogWeatherMist;
  shader.uniforms.uVolFogDayFactor = VOL_FOG_UNIFORMS.uVolFogDayFactor;
  shader.uniforms.uVolFogScatterStrength = VOL_FOG_UNIFORMS.uVolFogScatterStrength;
  shader.uniforms.uVolFogWindOffset = VOL_FOG_UNIFORMS.uVolFogWindOffset;
}

/**
 * Chain analytical volumetric fog onto an existing MeshStandardMaterial via onBeforeCompile.
 * Safely preserves any prior onBeforeCompile hook (e.g., wind sway, procedural noise, SSS)
 * and keeps customProgramCacheKey compact.
 */
export function applyVolumetricFog(
  mat: THREE.MeshStandardMaterial,
  strengthScale = 0.85,
  cacheTag = 'base',
): void {
  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  const hasCustomPrevKey =
    typeof prevCacheKey === 'function' &&
    prevCacheKey !== THREE.Material.prototype.customProgramCacheKey;

  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    bindVolumetricFogUniforms(shader);

    shader.vertexShader =
      `varying vec3 vVolFogWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vec4 _vfLocal = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _vfLocal = instanceMatrix * _vfLocal;
        #endif
        vVolFogWorldPos = (modelMatrix * _vfLocal).xyz;
        `,
      );

    shader.fragmentShader =
      `${VOL_FOG_UNIFORMS_GLSL}\nvarying vec3 vVolFogWorldPos;\n${VOL_FOG_CALC_GLSL}\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        outgoingLight = applyVolumetricAerialFog(outgoingLight, vVolFogWorldPos, cameraPosition, ${strengthScale.toFixed(3)});
        #include <opaque_fragment>
        `,
      );
  };

  const volKey = `woa-volfog-${strengthScale.toFixed(2)}-v1`;
  mat.customProgramCacheKey = () => {
    const base = hasCustomPrevKey ? prevCacheKey.call(mat) : cacheTag;
    return `${base}|${volKey}`;
  };
}

interface HazeLayerSpec {
  radius: number;
  height: number;
  yOffset: number;
  opacityScale: number;
  freq: number;
}

const HAZE_LAYER_SPECS: readonly HazeLayerSpec[] = [
  { radius: 62, height: 34, yOffset: 10, opacityScale: 0.72, freq: 0.032 },
  { radius: 122, height: 52, yOffset: 16, opacityScale: 0.92, freq: 0.022 },
  { radius: 192, height: 74, yOffset: 24, opacityScale: 1.0, freq: 0.015 },
  { radius: 268, height: 96, yOffset: 34, opacityScale: 0.9, freq: 0.011 },
];

/**
 * Lightweight, depth-tested volumetric haze rings around the player at mid-to-far distances.
 * Zero DepthTexture, zero extra render passes, world-locked noise coordinates (no camera swimming),
 * and hardware depth testing so cliffs, hills, trees, and buildings naturally occlude distant mist.
 */
export class VolumetricFogLayers {
  public readonly group: THREE.Group;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geos: THREE.CylinderGeometry[] = [];
  private readonly mats: THREE.ShaderMaterial[] = [];

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    this.group.renderOrder = 1;
    scene.add(this.group);

    for (let i = 0; i < HAZE_LAYER_SPECS.length; i++) {
      const spec = HAZE_LAYER_SPECS[i];
      const geo = new THREE.CylinderGeometry(
        spec.radius,
        spec.radius * 0.96,
        spec.height,
        36,
        1,
        true,
      );
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uVolFogQuality: VOL_FOG_UNIFORMS.uVolFogQuality,
          uVolFogColor: VOL_FOG_UNIFORMS.uVolFogColor,
          uVolFogScatterColor: VOL_FOG_UNIFORMS.uVolFogScatterColor,
          uVolFogLightDir: VOL_FOG_UNIFORMS.uVolFogLightDir,
          uVolFogWeatherMist: VOL_FOG_UNIFORMS.uVolFogWeatherMist,
          uVolFogDayFactor: VOL_FOG_UNIFORMS.uVolFogDayFactor,
          uVolFogScatterStrength: VOL_FOG_UNIFORMS.uVolFogScatterStrength,
          uVolFogWindOffset: VOL_FOG_UNIFORMS.uVolFogWindOffset,
          uLayerOpacity: { value: spec.opacityScale },
          uNoiseFreq: { value: spec.freq },
          uLayerIdx: { value: i },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uVolFogQuality;
          uniform vec3 uVolFogColor;
          uniform vec3 uVolFogScatterColor;
          uniform vec3 uVolFogLightDir;
          uniform float uVolFogWeatherMist;
          uniform float uVolFogDayFactor;
          uniform float uVolFogScatterStrength;
          uniform vec2 uVolFogWindOffset;
          uniform float uLayerOpacity;
          uniform float uNoiseFreq;
          uniform float uLayerIdx;

          varying vec2 vUv;
          varying vec3 vWorldPos;

          float vfHash(vec2 p) {
            p = mod(p, 289.0);
            vec3 p3 = fract(vec3(p.xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z);
          }

          float vfNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(vfHash(i), vfHash(i + vec2(1.0, 0.0)), f.x),
              mix(vfHash(i + vec2(0.0, 1.0)), vfHash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }

          void main() {
            if (uVolFogQuality <= 0.01) discard;

            // Smooth vertical envelope: grounded mist softly dissolving into upper air
            float vFade = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.32, 0.98, vUv.y));
            if (vFade < 0.01) discard;

            // World-locked drifting mist density (prevents swimming on camera/player movement)
            vec2 wp = vWorldPos.xz * uNoiseFreq + uVolFogWindOffset * (0.045 + uLayerIdx * 0.012);
            float n = vfNoise(wp) * 0.65 + vfNoise(wp * 2.15 + vec2(7.3, -4.1)) * 0.35;
            float wisp = smoothstep(0.24, 0.86, n);

            vec3 dir = normalize(vWorldPos - cameraPosition);
            float sunDot = max(dot(dir, normalize(uVolFogLightDir)), 0.0);
            // Soft directional crepuscular sheen toward active sun/moon (no harsh halos)
            float scatter = pow(sunDot, 5.0) * uVolFogScatterStrength * 0.55;

            float baseDensity = mix(0.036, 0.115, uVolFogWeatherMist);
            float nightDim = mix(0.55, 1.0, uVolFogDayFactor);
            float alpha = vFade * (0.45 + wisp * 0.55) * baseDensity * uLayerOpacity * uVolFogQuality * nightDim;
            alpha = clamp(alpha + scatter * vFade * 0.045, 0.0, 0.16);
            if (alpha < 0.004) discard;

            vec3 col = mix(uVolFogColor, uVolFogScatterColor, clamp(scatter * 0.72, 0.0, 0.52));
            gl_FragColor = vec4(col, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = spec.yOffset;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.geos.push(geo);
      this.mats.push(mat);
    }

    this.syncVisibility();
  }

  public syncVisibility(): void {
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].visible = i < _activeLayerCount;
    }
  }

  public getVisibleLayerCount(): number {
    let count = 0;
    for (let i = 0; i < this.meshes.length; i++) {
      if (this.meshes[i].visible) count++;
    }
    return count;
  }

  public followPlayer(playerPos: THREE.Vector3): void {
    this.group.position.set(playerPos.x, playerPos.y * 0.25, playerPos.z);
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (let i = 0; i < this.geos.length; i++) {
      this.geos[i].dispose();
      this.mats[i].dispose();
    }
    this.meshes.length = 0;
    this.geos.length = 0;
    this.mats.length = 0;
  }
}
