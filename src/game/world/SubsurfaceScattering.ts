import * as THREE from 'three';
import type { ConcreteQualityTier } from '../engine/GraphicsQualityManager';

export type SssMaterialKind = 'skin' | 'fur' | 'ear' | 'foliage';

interface SssPreset {
  tint: readonly [number, number, number];
  wrapStrength: number;
  backStrength: number;
  backPower: number;
  distortion: number;
  maxDistStart: number;
  maxDistEnd: number;
  cap: number;
  doubleSided: boolean;
}

const SSS_PRESETS: Record<SssMaterialKind, SssPreset> = {
  // Subtle warm dermal scatter on human skin (terminator wrap + soft grazing rim)
  skin: {
    tint: [1.0, 0.42, 0.24],
    wrapStrength: 0.14,
    backStrength: 0.16,
    backPower: 2.6,
    distortion: 0.25,
    maxDistStart: 22.0,
    maxDistEnd: 65.0,
    cap: 0.18,
    doubleSided: false,
  },
  // Gentle backlit sheen through soft animal fur coats
  fur: {
    tint: [1.0, 0.66, 0.42],
    wrapStrength: 0.07,
    backStrength: 0.18,
    backPower: 3.0,
    distortion: 0.22,
    maxDistStart: 24.0,
    maxDistEnd: 72.0,
    cap: 0.17,
    doubleSided: false,
  },
  // Slightly warmer transmission on thin animal ears
  ear: {
    tint: [1.0, 0.48, 0.30],
    wrapStrength: 0.12,
    backStrength: 0.24,
    backPower: 2.4,
    distortion: 0.30,
    maxDistStart: 22.0,
    maxDistEnd: 68.0,
    cap: 0.22,
    doubleSided: false,
  },
  // Thin backlit chlorophyll transmission on leaves, grass blades, palms & petals
  foliage: {
    tint: [0.84, 1.0, 0.36],
    wrapStrength: 0.08,
    backStrength: 0.32,
    backPower: 2.8,
    distortion: 0.38,
    maxDistStart: 42.0,
    maxDistEnd: 135.0,
    cap: 0.24,
    doubleSided: true,
  },
};

// Shared module-level uniforms (zero per-frame allocations across all SSS materials)
const _sssQualityUniform = { value: 0.85 };
const _sssLightDirUniform = { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() };
const _sssLightColorUniform = { value: new THREE.Color(0xfff1d6) };

/**
 * Sync shared SSS lighting uniforms from the central SkyAndLighting day/night cycle.
 */
export function updateSubsurfaceLighting(
  activeLightDir: THREE.Vector3,
  activeLightColor: THREE.Color,
  daylightFactor: number,
  lightAttenuation: number,
): void {
  _sssLightDirUniform.value.copy(activeLightDir).normalize();
  // Keep SSS strictly subtle/near-zero at night so skin and leaves never glow in the dark
  const nightClamp = 0.04 + 0.96 * THREE.MathUtils.clamp(daylightFactor, 0, 1);
  const scale = nightClamp * (0.35 + 0.65 * THREE.MathUtils.clamp(lightAttenuation, 0, 1));
  _sssLightColorUniform.value.copy(activeLightColor).multiplyScalar(scale);
}

/**
 * Scale SSS intensity strictly by the existing GraphicsQualityManager tier.
 * Disabled on very-low / low for maximum Android FPS.
 */
export function applySubsurfaceGraphicsTier(tier: ConcreteQualityTier): void {
  _sssQualityUniform.value =
    tier === 'very-low' || tier === 'low'
      ? 0.0
      : tier === 'medium'
        ? 0.52
        : tier === 'high'
          ? 0.85
          : 1.0;
}

export function getSubsurfaceQualityValue(): number {
  return _sssQualityUniform.value;
}

/**
 * Attach a lightweight, wrap + backlit-transmission Subsurface Scattering (SSS)
 * approximation to an existing MeshStandardMaterial via onBeforeCompile.
 * Chains safely with any existing onBeforeCompile hook (e.g., wind sway).
 */
export function applySubsurfaceScattering(
  mat: THREE.MeshStandardMaterial,
  kind: SssMaterialKind,
  customScale = 1.0,
  cacheTag = 'base',
): void {
  const preset = SSS_PRESETS[kind];
  const prevOnBeforeCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;

  const tintR = preset.tint[0].toFixed(3);
  const tintG = preset.tint[1].toFixed(3);
  const tintB = preset.tint[2].toFixed(3);
  const wrapStr = (preset.wrapStrength * customScale).toFixed(3);
  const backStr = (preset.backStrength * customScale).toFixed(3);
  const backPow = preset.backPower.toFixed(2);
  const distort = preset.distortion.toFixed(3);
  const distStart = preset.maxDistStart.toFixed(1);
  const distEnd = preset.maxDistEnd.toFixed(1);
  const capVal = preset.cap.toFixed(3);
  const flipBack = preset.doubleSided ? '(gl_FrontFacing ? 1.0 : -1.0)' : '1.0';
  const rimExpr =
    kind === 'foliage'
      ? '1.0'
      : 'mix(0.35, 1.0, pow(1.0 - max(dot(sssN, sssV), 0.0), 2.1))';

  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === 'function') {
      prevOnBeforeCompile(shader, renderer);
    }

    shader.uniforms.uSssQuality = _sssQualityUniform;
    shader.uniforms.uSssLightDir = _sssLightDirUniform;
    shader.uniforms.uSssLightColor = _sssLightColorUniform;

    shader.vertexShader =
      `varying vec3 vSssWorldPos;\nvarying vec3 vSssWorldNormal;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vec4 sssPos = vec4(transformed, 1.0);
        vec3 sssNorm = objectNormal;
        #ifdef USE_INSTANCING
          sssPos = instanceMatrix * sssPos;
          sssNorm = mat3(instanceMatrix) * sssNorm;
        #endif
        vSssWorldPos = (modelMatrix * sssPos).xyz;
        vSssWorldNormal = normalize(mat3(modelMatrix) * sssNorm);
        `,
      );

    shader.fragmentShader =
      `uniform float uSssQuality;\nuniform vec3 uSssLightDir;\nuniform vec3 uSssLightColor;\nvarying vec3 vSssWorldPos;\nvarying vec3 vSssWorldNormal;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        if (uSssQuality > 0.01) {
          float sssDist = length(cameraPosition - vSssWorldPos);
          float sssFade = 1.0 - smoothstep(${distStart}, ${distEnd}, sssDist);
          if (sssFade > 0.01) {
            vec3 sssN = normalize(vSssWorldNormal) * ${flipBack};
            vec3 sssL = normalize(uSssLightDir);
            vec3 sssV = normalize(cameraPosition - vSssWorldPos);

            float sssNdotL = dot(sssN, sssL);
            // Soft warm wrap scatter concentrated along the light-shadow terminator
            float sssWrap = max(0.0, 1.0 - abs(sssNdotL) * 1.45) * ${wrapStr};

            // View-dependent backlit subsurface transmission
            vec3 sssBackDir = normalize(sssL + sssN * ${distort});
            float sssBackDot = clamp(dot(sssV, -sssBackDir), 0.0, 1.0);
            float sssRim = ${rimExpr};
            float sssBack = pow(sssBackDot, ${backPow}) * sssRim * ${backStr};

            vec3 sssTint = vec3(${tintR}, ${tintG}, ${tintB});
            vec3 sssBase = clamp(diffuseColor.rgb, vec3(0.04), vec3(1.0));
            vec3 sssContrib = sssBase * sssTint * uSssLightColor * ((sssWrap + sssBack) * uSssQuality * sssFade);
            outgoingLight += clamp(sssContrib, vec3(0.0), vec3(${capVal}));
          }
        }
        #include <opaque_fragment>
        `,
      );
  };

  const hasCustomKey =
    typeof prevCacheKey === 'function' &&
    prevCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const baseKey = hasCustomKey ? prevCacheKey.call(mat) : cacheTag;
  mat.customProgramCacheKey = () => `${baseKey}|woa-sss-${kind}-${customScale.toFixed(2)}-v1`;
}
