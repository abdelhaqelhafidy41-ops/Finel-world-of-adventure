import * as THREE from 'three';
import type { ConcreteQualityTier } from './GraphicsQualityManager';

export type MotionBlurPerspective = 'first-person' | 'third-person' | 'second-person';

export interface MotionBlurConfig {
  enabled: boolean;
  tier: 'off' | 'medium' | 'high' | 'ultra';
  sampleCount: 0 | 4 | 6 | 8;
  strength: number;
  maxBlurUv: number;
}

export interface MotionBlurUpdateInput {
  camera: THREE.Camera;
  dt: number;
  active: boolean;
  reducedMotion: boolean;
  playerSpeed: number;
  isSprinting: boolean;
  perspective: MotionBlurPerspective;
}

/**
 * Resolve motion blur settings from the active graphics tier and hardware capability.
 * - very-low / low: completely disabled (zero GPU/CPU cost).
 * - medium: lightweight 4-tap subtle blur.
 * - high: balanced 6-tap blur.
 * - ultra: 8-tap higher quality ONLY when hardware permits (non-mobile, tier >= 2, HW WebGL);
 *   otherwise gracefully caps at the high 6-tap profile.
 */
export function resolveMotionBlurConfig(
  effectiveTier: ConcreteQualityTier,
  hardwareAllowsUltra: boolean,
): MotionBlurConfig {
  if (effectiveTier === 'very-low' || effectiveTier === 'low') {
    return { enabled: false, tier: 'off', sampleCount: 0, strength: 0, maxBlurUv: 0 };
  }
  if (effectiveTier === 'medium') {
    return {
      enabled: true,
      tier: 'medium',
      sampleCount: 4,
      strength: 0.34,
      maxBlurUv: 0.0085,
    };
  }
  if (effectiveTier === 'ultra' && hardwareAllowsUltra) {
    return {
      enabled: true,
      tier: 'ultra',
      sampleCount: 8,
      strength: 0.56,
      maxBlurUv: 0.015,
    };
  }
  return {
    enabled: true,
    tier: 'high',
    sampleCount: 6,
    strength: 0.48,
    maxBlurUv: 0.0125,
  };
}

/**
 * Single-pass camera-velocity motion blur shader for Three.js EffectComposer.
 * Operates in linear HDR space BEFORE OutputPass and strictly on the 3D scene canvas
 * (HTML/React HUD, menus, minimap, inventory, and dialogue are completely excluded).
 *
 * Uses exact current-to-previous camera rotation reprojection (zero depth buffer,
 * zero G-buffer, zero previous-frame color history) so there are no MSAA FBO conflicts,
 * zero ghosting/trailing artifacts, and Android WebGL1/WebGL2 compatibility.
 */
export const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uRotDelta: { value: new THREE.Matrix3() },
    uTanHalfFov: { value: new THREE.Vector2(1.0, 0.58) },
    uTransVelUv: { value: new THREE.Vector3(0, 0, 0) },
    uStrength: { value: 0.0 },
    uMaxBlurUv: { value: 0.0125 },
    uSampleCount: { value: 6.0 },
    uCenterClearInner: { value: 0.22 },
    uCenterClearOuter: { value: 0.74 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform mat3 uRotDelta;
    uniform vec2 uTanHalfFov;
    uniform vec3 uTransVelUv;
    uniform float uStrength;
    uniform float uMaxBlurUv;
    uniform float uSampleCount;
    uniform float uCenterClearInner;
    uniform float uCenterClearOuter;

    varying vec2 vUv;

    void main() {
      vec4 baseSample = texture2D(tDiffuse, vUv);
      if (uStrength <= 0.002) {
        gl_FragColor = baseSample;
        return;
      }

      vec2 ndc = vUv * 2.0 - 1.0;

      // Exact screen-space rotational velocity across all depths (yaw, pitch, roll)
      vec3 ray = vec3(ndc * uTanHalfFov, -1.0);
      vec3 prevRay = uRotDelta * ray;
      vec2 rotVel = vec2(0.0);
      if (prevRay.z < -0.05) {
        vec2 prevNdc = prevRay.xy / (-prevRay.z * uTanHalfFov);
        rotVel = (ndc - prevNdc) * 0.5;
      }

      // Protect center crosshair & player silhouette during forward/lateral movement
      float radDist = length(ndc);
      float edgeMask = smoothstep(uCenterClearInner, uCenterClearOuter, radDist);
      vec2 radVel = ndc * uTransVelUv.z * edgeMask;
      vec2 panVel = uTransVelUv.xy * mix(0.25, 1.0, edgeMask);

      vec2 vel = (rotVel + radVel + panVel) * uStrength;
      float velLen = length(vel);
      if (velLen < 0.0005) {
        gl_FragColor = baseSample;
        return;
      }

      if (velLen > uMaxBlurUv) {
        vel *= (uMaxBlurUv / velLen);
      }

      float centerLum = dot(baseSample.rgb, vec3(0.299, 0.587, 0.114));
      vec3 accum = baseSample.rgb * 1.25;
      float totalWeight = 1.25;

      // Bounded WebGL1/WebGL2-safe symmetric sampling loop (4, 6, or 8 taps)
      float invMax = 1.0 / max(4.0, uSampleCount);
      for (int i = 0; i < 8; i++) {
        float fi = float(i);
        if (fi >= uSampleCount) break;
        // Centered symmetric distribution in [-0.5, +0.5], skipping exact 0 (already sampled)
        float t = ((fi + 0.5) * invMax) - 0.5;
        vec2 sampleUv = clamp(vUv + vel * t, vec2(0.001), vec2(0.999));
        vec3 tap = texture2D(tDiffuse, sampleUv).rgb;

        // Soft triangular envelope + gentle highlight suppression to prevent dotted glints/ghosting
        float envW = 1.0 - abs(t) * 1.15;
        float tapLum = dot(tap, vec3(0.299, 0.587, 0.114));
        float lumWeight = 1.0 / (1.0 + abs(tapLum - centerLum) * 0.28);
        float w = max(0.05, envW * lumWeight);

        accum += tap * w;
        totalWeight += w;
      }

      gl_FragColor = vec4(accum / totalWeight, baseSample.a);
    }
  `,
};

// Reusable module-scope math temporaries (zero GC allocations per frame)
const _curQuat = new THREE.Quaternion();
const _prevQuatInv = new THREE.Quaternion();
const _curQuatInv = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _rotMat4 = new THREE.Matrix4();
const _rotMat3 = new THREE.Matrix3();
const _camPos = new THREE.Vector3();
const _camDeltaWorld = new THREE.Vector3();
const _camDeltaLocal = new THREE.Vector3();
const _identityMat3 = new THREE.Matrix3();
const _identityQuat = new THREE.Quaternion();

/**
 * Stateful, zero-allocation controller that feeds camera-space angular and linear
 * motion into a ShaderPass(MotionBlurShader). Automatically disables the pass when
 * stationary, paused, in reduced-motion mode, or on low/very-low tiers.
 */
export class MotionBlurController {
  private config: MotionBlurConfig = {
    enabled: false,
    tier: 'off',
    sampleCount: 0,
    strength: 0,
    maxBlurUv: 0,
  };

  private hasHistory = false;
  private prevPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private prevPerspective: MotionBlurPerspective | null = null;
  private smoothedStrength = 0;
  private lastPassEnabled = false;

  public setTier(
    effectiveTier: ConcreteQualityTier,
    hardwareAllowsUltra: boolean,
  ): MotionBlurConfig {
    this.config = resolveMotionBlurConfig(effectiveTier, hardwareAllowsUltra);
    if (!this.config.enabled) {
      this.reset();
    }
    return this.config;
  }

  public getConfig(): MotionBlurConfig {
    return this.config;
  }

  public isActiveOnLastFrame(): boolean {
    return this.lastPassEnabled;
  }

  public reset(): void {
    this.hasHistory = false;
    this.prevPerspective = null;
    this.smoothedStrength = 0;
    this.lastPassEnabled = false;
  }

  public updatePassUniforms(
    uniforms: Record<string, { value: unknown }>,
    input: MotionBlurUpdateInput,
  ): boolean {
    if (!this.config.enabled || !input.active || input.reducedMotion || input.dt <= 0) {
      this.reset();
      (uniforms['uStrength'] as { value: number }).value = 0;
      return false;
    }

    const cam = input.camera;
    cam.updateMatrixWorld();
    cam.getWorldPosition(_camPos);
    cam.getWorldQuaternion(_curQuat);

    // First frame or perspective switch: seed history with zero blur
    if (!this.hasHistory || this.prevPerspective !== input.perspective) {
      this.prevPos.copy(_camPos);
      this.prevQuat.copy(_curQuat);
      this.prevPerspective = input.perspective;
      this.hasHistory = true;
      this.smoothedStrength = 0;
      (uniforms['uStrength'] as { value: number }).value = 0;
      this.lastPassEnabled = false;
      return false;
    }

    _camDeltaWorld.subVectors(_camPos, this.prevPos);
    const posJump = _camDeltaWorld.length();

    // Compute exact current-to-previous quaternion: q_prev_from_cur = inv(prevQuat) * curQuat
    _curQuatInv.copy(_curQuat).invert();
    _prevQuatInv.copy(this.prevQuat).invert();
    _deltaQuat.multiplyQuaternions(_prevQuatInv, _curQuat).normalize();
    const cosHalf = THREE.MathUtils.clamp(Math.abs(_deltaQuat.w), 0, 1);
    const angleDelta = 2 * Math.acos(cosHalf);

    // Update history immediately so any teleport/snap skips only one frame
    this.prevPos.copy(_camPos);
    this.prevQuat.copy(_curQuat);

    // Teleport, respawn, or fast camera snap guard: never emit a smeared frame
    if (posJump > 6.0 || angleDelta > 0.65 || !Number.isFinite(posJump) || !Number.isFinite(angleDelta)) {
      this.smoothedStrength = 0;
      (uniforms['uStrength'] as { value: number }).value = 0;
      this.lastPassEnabled = false;
      return false;
    }

    const safeDt = Math.max(1 / 240, Math.min(0.05, input.dt));
    // Shutter normalization relative to 60fps so frame hitches don't blow out blur length
    const shutterScale = THREE.MathUtils.clamp(1 / (60 * safeDt), 0.34, 1.35);

    const angularSpeed = angleDelta / safeDt; // rad/s
    const linearSpeed = posJump / safeDt; // m/s (captures foot, sprint, mount, cart, fall)
    const effectiveSpeed = Math.max(linearSpeed, input.playerSpeed);

    // Compute camera-local translation delta (x = right, y = up, z = back)
    _camDeltaLocal.copy(_camDeltaWorld).applyQuaternion(_curQuatInv);

    // Dead-zones keep stationary scenes and slow idle drift razor sharp
    const rotActivity = THREE.MathUtils.smoothstep(angularSpeed, 0.28, 3.2);
    const moveThreshold = input.isSprinting ? 3.0 : 3.8;
    const moveActivity = THREE.MathUtils.smoothstep(effectiveSpeed, moveThreshold, 11.5);
    const sprintBoost = input.isSprinting ? 1.18 : 1.0;

    const rawActivity = Math.min(1, Math.max(rotActivity, moveActivity * 0.72 * sprintBoost));

    // Smooth envelope against flicker, but decay very fast on stop so blur never lingers
    if (rawActivity < 0.015) {
      this.smoothedStrength *= Math.exp(-40 * safeDt);
      if (this.smoothedStrength < 0.012) {
        this.smoothedStrength = 0;
      }
    } else {
      const target = rawActivity;
      const rate = target > this.smoothedStrength ? 18 : 22;
      this.smoothedStrength = THREE.MathUtils.lerp(
        this.smoothedStrength,
        target,
        1 - Math.exp(-rate * safeDt),
      );
    }

    const perspScale = input.perspective === 'first-person' ? 0.96 : 0.88;
    const finalStrength = this.smoothedStrength * this.config.strength * perspScale;

    if (finalStrength <= 0.008) {
      (uniforms['uStrength'] as { value: number }).value = 0;
      this.lastPassEnabled = false;
      return false;
    }

    // Build exact rotation delta matrix (only scale rotational blur safely across varying dt)
    if (rotActivity > 0.01) {
      _prevQuatInv.copy(_deltaQuat).slerp(_identityQuat, 1 - THREE.MathUtils.clamp(shutterScale, 0.25, 1.0));
      _rotMat4.makeRotationFromQuaternion(_prevQuatInv);
      _rotMat3.setFromMatrix4(_rotMat4);
      (uniforms['uRotDelta'] as { value: THREE.Matrix3 }).value.copy(_rotMat3);
    } else {
      (uniforms['uRotDelta'] as { value: THREE.Matrix3 }).value.copy(_identityMat3);
    }

    // Update FOV projection scale for PerspectiveCamera
    const tanHalfFovUniform = (uniforms['uTanHalfFov'] as { value: THREE.Vector2 }).value;
    if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const pCam = cam as THREE.PerspectiveCamera;
      const halfFovRad = THREE.MathUtils.degToRad(pCam.fov * 0.5);
      const tanY = Math.tan(halfFovRad);
      const aspect = Number.isFinite(pCam.aspect) && pCam.aspect > 0 ? pCam.aspect : 16 / 9;
      tanHalfFovUniform.set(tanY * aspect, tanY);
    }

    // Compute subtle linear flow (negative forward z pushes pixels radially outward)
    const transUniform = (uniforms['uTransVelUv'] as { value: THREE.Vector3 }).value;
    if (moveActivity > 0.005) {
      const fwdSpeed = -_camDeltaLocal.z / safeDt;
      const rightSpeed = _camDeltaLocal.x / safeDt;
      const upSpeed = _camDeltaLocal.y / safeDt;
      const flowScale = 0.00052 * moveActivity * sprintBoost;
      const radFlow = THREE.MathUtils.clamp(fwdSpeed * flowScale * 1.35, -0.006, 0.011);
      const panX = THREE.MathUtils.clamp(-rightSpeed * flowScale * 0.55, -0.005, 0.005);
      const panY = THREE.MathUtils.clamp(-upSpeed * flowScale * 0.35, -0.003, 0.003);
      transUniform.set(panX, panY, radFlow);
    } else {
      transUniform.set(0, 0, 0);
    }

    // Wider center clarity in third-person / second-person to preserve character readability
    const isFp = input.perspective === 'first-person';
    (uniforms['uCenterClearInner'] as { value: number }).value = isFp ? 0.16 : 0.24;
    (uniforms['uCenterClearOuter'] as { value: number }).value = isFp ? 0.68 : 0.78;
    (uniforms['uStrength'] as { value: number }).value = finalStrength;
    (uniforms['uMaxBlurUv'] as { value: number }).value = this.config.maxBlurUv;
    (uniforms['uSampleCount'] as { value: number }).value = this.config.sampleCount;

    this.lastPassEnabled = true;
    return true;
  }
}
