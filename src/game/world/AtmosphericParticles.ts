import * as THREE from 'three';
import type { ConcreteQualityTier } from '../engine/GraphicsQualityManager';
import type { BiomeType } from '../types';
import type { WeatherSnapshot } from './WeatherManager';

const POLLEN_COUNT = 190;
const FIREFLY_COUNT = 130;
const DRIFT_COUNT = 104;

const TIER_SCALE_MULTIPLIER: Record<ConcreteQualityTier, number> = {
  'very-low': 0.15,
  low: 0.36,
  medium: 0.62,
  high: 0.82,
  ultra: 1.0,
};

/**
 * GPU-driven biome-aware atmospheric micro-particles (zero per-frame CPU iteration):
 * 1. Daytime sunlit pollen (Plains/Forest), drifting sand dust (Desert/Beach), or snow flecks (Mountains)
 * 2. Warm pulsing emerald-gold fireflies during dusk/night in vegetated biomes when not raining
 * 3. Wind-drifted tumbling leaves (Forest/Plains) or sparse low wind-blown sand streaks (Desert/Beach)
 */
export class AtmosphericParticles {
  private readonly scene: THREE.Scene;

  private readonly pollenGeo: THREE.BufferGeometry;
  private readonly pollenMat: THREE.ShaderMaterial;
  private readonly pollenPoints: THREE.Points;

  private readonly fireflyGeo: THREE.BufferGeometry;
  private readonly fireflyMat: THREE.ShaderMaterial;
  private readonly fireflyPoints: THREE.Points;

  private readonly driftGeo: THREE.BufferGeometry;
  private readonly driftMat: THREE.ShaderMaterial;
  private readonly driftPoints: THREE.Points;

  private particleScale = 1.0;
  private qualityTier: ConcreteQualityTier = 'medium';

  // Smoothed biome weights (avoid popping when crossing biome borders)
  private vegWeight = 1.0;
  private desertWeight = 0.0;
  private mountainWeight = 0.0;
  private lastElapsed = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    let seed = 73915;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // --- 1. Biome-adaptive Airborne Motes (Pollen / Sand Dust / Snow Flecks) ---
    const pollenPos = new Float32Array(POLLEN_COUNT * 3);
    const pollenSeed = new Float32Array(POLLEN_COUNT);
    const pollenSize = new Float32Array(POLLEN_COUNT);
    for (let i = 0; i < POLLEN_COUNT; i++) {
      pollenPos[i * 3] = (rand() - 0.5) * 44;
      pollenPos[i * 3 + 1] = 0.35 + rand() * 7.2;
      pollenPos[i * 3 + 2] = (rand() - 0.5) * 44;
      pollenSeed[i] = rand() * Math.PI * 2;
      pollenSize[i] = 2.6 + rand() * 3.4;
    }

    this.pollenGeo = new THREE.BufferGeometry();
    this.pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
    this.pollenGeo.setAttribute('aSeed', new THREE.BufferAttribute(pollenSeed, 1));
    this.pollenGeo.setAttribute('aSize', new THREE.BufferAttribute(pollenSize, 1));

    this.pollenMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3() },
        uWindVec: { value: new THREE.Vector2(0, 0) },
        uColor: { value: new THREE.Color(0xfff1c4) },
        uDriftSpeed: { value: 2.4 },
        uHeightScale: { value: 1.0 },
        uFogColor: { value: new THREE.Color(0xc5dce8) },
        uFogDensity: { value: 0.0022 },
      },
      vertexShader: `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform vec2 uWindVec;
        uniform float uDriftSpeed;
        uniform float uHeightScale;
        varying float vFade;
        varying float vPulse;
        varying float vFogDepth;

        void main() {
          float span = 44.0;
          float halfSpan = 22.0;

          vec3 p;
          float driftX = uWindVec.x * uTime * uDriftSpeed + sin(uTime * 0.65 + aSeed) * 1.1;
          float driftZ = uWindVec.y * uTime * uDriftSpeed + cos(uTime * 0.58 + aSeed * 1.3) * 1.1;
          p.x = mod(position.x + driftX - uPlayerPos.x + halfSpan, span) - halfSpan + uPlayerPos.x;
          p.z = mod(position.z + driftZ - uPlayerPos.z + halfSpan, span) - halfSpan + uPlayerPos.z;
          p.y = uPlayerPos.y + position.y * uHeightScale + sin(uTime * 0.9 + aSeed * 2.1) * 0.5;

          float d = length(p.xz - uPlayerPos.xz);
          vFade = smoothstep(1.5, 5.2, d) * (1.0 - smoothstep(13.5, 21.5, d));
          vPulse = 0.58 + 0.42 * sin(uTime * 1.6 + aSeed * 4.0);

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vFogDepth = max(0.0, -mvPos.z);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = aSize * (95.0 / max(8.0, -mvPos.z));
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying float vFade;
        varying float vPulse;
        varying float vFogDepth;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c);
          if (r > 0.5) discard;
          float glow = smoothstep(0.5, 0.06, r);
          float alpha = glow * glow * uOpacity * vFade * vPulse;
          if (alpha < 0.006) discard;
          float fogFactor = clamp(1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth), 0.0, 1.0);
          vec3 col = mix(uColor, uFogColor, fogFactor);
          gl_FragColor = vec4(col, alpha * (1.0 - fogFactor * 0.5));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.pollenPoints = new THREE.Points(this.pollenGeo, this.pollenMat);
    this.pollenPoints.frustumCulled = false;
    this.pollenPoints.renderOrder = 3;
    this.scene.add(this.pollenPoints);

    // --- 2. Dusk & Night Fireflies (Vegetated Biomes) ---
    const ffPos = new Float32Array(FIREFLY_COUNT * 3);
    const ffSeed = new Float32Array(FIREFLY_COUNT);
    const ffSize = new Float32Array(FIREFLY_COUNT);
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      ffPos[i * 3] = (rand() - 0.5) * 52;
      ffPos[i * 3 + 1] = 0.35 + rand() * 3.8;
      ffPos[i * 3 + 2] = (rand() - 0.5) * 52;
      ffSeed[i] = rand() * Math.PI * 2;
      ffSize[i] = 4.5 + rand() * 4.2;
    }

    this.fireflyGeo = new THREE.BufferGeometry();
    this.fireflyGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflyGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeed, 1));
    this.fireflyGeo.setAttribute('aSize', new THREE.BufferAttribute(ffSize, 1));

    this.fireflyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3() },
      },
      vertexShader: `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        uniform vec3 uPlayerPos;
        varying float vFade;
        varying float vBlink;
        varying float vHue;

        void main() {
          float span = 52.0;
          float halfSpan = 26.0;

          vec3 p;
          float wanderX = sin(uTime * 0.52 + aSeed * 1.7) * 1.9 + cos(uTime * 0.27 + aSeed) * 1.2;
          float wanderZ = cos(uTime * 0.48 + aSeed * 2.1) * 1.9 + sin(uTime * 0.31 + aSeed) * 1.2;
          p.x = mod(position.x + wanderX - uPlayerPos.x + halfSpan, span) - halfSpan + uPlayerPos.x;
          p.z = mod(position.z + wanderZ - uPlayerPos.z + halfSpan, span) - halfSpan + uPlayerPos.z;
          p.y = uPlayerPos.y + position.y + sin(uTime * 1.15 + aSeed * 3.0) * 0.65;

          float d = length(p.xz - uPlayerPos.xz);
          vFade = smoothstep(2.0, 6.5, d) * (1.0 - smoothstep(16.0, 25.5, d));

          float pulse = sin(uTime * (1.3 + fract(aSeed) * 1.1) + aSeed * 6.2831);
          vBlink = smoothstep(-0.15, 0.85, pulse);
          vHue = fract(aSeed * 1.73);

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = aSize * (0.7 + 0.55 * vBlink) * (110.0 / max(8.0, -mvPos.z));
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vFade;
        varying float vBlink;
        varying float vHue;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c);
          if (r > 0.5) discard;
          float halo = smoothstep(0.5, 0.04, r);
          float core = smoothstep(0.22, 0.0, r);
          vec3 glowCol = mix(vec3(0.82, 1.0, 0.36), vec3(1.0, 0.86, 0.32), vHue);
          vec3 finalCol = mix(glowCol, vec3(1.15, 1.15, 0.85), core);
          float alpha = (halo * halo * 0.75 + core * 0.65) * uOpacity * vFade * vBlink;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(finalCol, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.fireflyPoints = new THREE.Points(this.fireflyGeo, this.fireflyMat);
    this.fireflyPoints.frustumCulled = false;
    this.fireflyPoints.visible = false;
    this.fireflyPoints.renderOrder = 4;
    this.scene.add(this.fireflyPoints);

    // --- 3. Drifting Environmental Leaves / Low Desert Sand Wisps ---
    const driftPos = new Float32Array(DRIFT_COUNT * 3);
    const driftSeed = new Float32Array(DRIFT_COUNT);
    const driftSize = new Float32Array(DRIFT_COUNT);
    for (let i = 0; i < DRIFT_COUNT; i++) {
      driftPos[i * 3] = (rand() - 0.5) * 48;
      driftPos[i * 3 + 1] = 0.25 + rand() * 8.5;
      driftPos[i * 3 + 2] = (rand() - 0.5) * 48;
      driftSeed[i] = rand() * Math.PI * 2;
      driftSize[i] = 5.5 + rand() * 5.0;
    }

    this.driftGeo = new THREE.BufferGeometry();
    this.driftGeo.setAttribute('position', new THREE.BufferAttribute(driftPos, 3));
    this.driftGeo.setAttribute('aSeed', new THREE.BufferAttribute(driftSeed, 1));
    this.driftGeo.setAttribute('aSize', new THREE.BufferAttribute(driftSize, 1));

    this.driftMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3() },
        uWindVec: { value: new THREE.Vector2(0, 0) },
        uColorA: { value: new THREE.Color(0x5e8f42) },
        uColorB: { value: new THREE.Color(0xb89648) },
        uIsLeaf: { value: 1.0 },
        uFallSpeed: { value: 0.72 },
        uFogColor: { value: new THREE.Color(0xc5dce8) },
        uFogDensity: { value: 0.0022 },
      },
      vertexShader: `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform vec2 uWindVec;
        uniform float uFallSpeed;
        uniform float uIsLeaf;
        varying float vFade;
        varying float vAngle;
        varying float vTone;
        varying float vFogDepth;

        void main() {
          float span = 48.0;
          float halfSpan = 24.0;
          float boxH = mix(3.2, 8.8, uIsLeaf);

          float windMul = mix(6.8, 3.6, uIsLeaf);
          float driftX = uWindVec.x * uTime * windMul + sin(uTime * 1.1 + aSeed * 1.9) * mix(0.6, 1.8, uIsLeaf);
          float driftZ = uWindVec.y * uTime * windMul + cos(uTime * 0.95 + aSeed * 2.3) * mix(0.6, 1.6, uIsLeaf);

          vec3 p;
          p.x = mod(position.x + driftX - uPlayerPos.x + halfSpan, span) - halfSpan + uPlayerPos.x;
          p.z = mod(position.z + driftZ - uPlayerPos.z + halfSpan, span) - halfSpan + uPlayerPos.z;
          p.y = uPlayerPos.y + 0.18 + mod(position.y - uTime * uFallSpeed * (0.75 + fract(aSeed) * 0.5), boxH);

          float d = length(p.xz - uPlayerPos.xz);
          vFade = smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(15.5, 23.5, d));
          vAngle = aSeed + uTime * (1.4 + fract(aSeed * 3.1) * 1.8);
          vTone = fract(aSeed * 2.71);

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vFogDepth = max(0.0, -mvPos.z);
          gl_Position = projectionMatrix * mvPos;
          float sizeBoost = mix(1.55, 1.0, uIsLeaf);
          gl_PointSize = aSize * sizeBoost * (96.0 / max(7.0, -mvPos.z));
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uIsLeaf;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying float vFade;
        varying float vAngle;
        varying float vTone;
        varying float vFogDepth;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float cs = cos(vAngle);
          float sn = sin(vAngle);
          vec2 rc = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);

          // Leaf silhouette vs soft horizontal sand streak
          vec2 leafCoord = vec2(rc.x * 1.85, rc.y);
          float leafMask = smoothstep(0.46, 0.24, length(leafCoord) + abs(leafCoord.y) * 0.22);

          vec2 sandCoord = vec2(c.x * 0.85, c.y * 2.3);
          float sandMask = smoothstep(0.48, 0.05, length(sandCoord));
          sandMask *= sandMask;

          float mask = mix(sandMask, leafMask, uIsLeaf);
          if (mask < 0.02) discard;

          float alpha = mask * uOpacity * vFade;
          if (alpha < 0.008) discard;

          vec3 baseCol = mix(uColorA, uColorB, vTone);
          float fogFactor = clamp(1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth), 0.0, 1.0);
          vec3 col = mix(baseCol, uFogColor, fogFactor);
          gl_FragColor = vec4(col, alpha * (1.0 - fogFactor * 0.45));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.driftPoints = new THREE.Points(this.driftGeo, this.driftMat);
    this.driftPoints.frustumCulled = false;
    this.driftPoints.visible = false;
    this.driftPoints.renderOrder = 3;
    this.scene.add(this.driftPoints);

    this.applyDrawRanges();
  }

  public setParticleScale(scale: number): void {
    const clamped = Math.max(0.15, Math.min(1.0, scale));
    if (Math.abs(clamped - this.particleScale) < 0.02) return;
    this.particleScale = clamped;
    this.applyDrawRanges();
  }

  public setQualityTier(tier: ConcreteQualityTier, scale = 1.0): void {
    this.qualityTier = tier;
    this.particleScale = Math.max(0.15, Math.min(1.0, scale));
    this.applyDrawRanges();
  }

  private applyDrawRanges(): void {
    const tierMul = TIER_SCALE_MULTIPLIER[this.qualityTier];
    const finalScale = Math.min(1.0, Math.max(0.15, Math.min(tierMul, this.particleScale)));
    this.pollenGeo.setDrawRange(0, Math.round(POLLEN_COUNT * finalScale));
    this.fireflyGeo.setDrawRange(0, Math.round(FIREFLY_COUNT * finalScale));
    this.driftGeo.setDrawRange(0, Math.round(DRIFT_COUNT * finalScale));
  }

  public getActiveParticleCount(): number {
    let total = 0;
    if (this.pollenPoints.visible) {
      total += this.pollenGeo.drawRange.count || 0;
    }
    if (this.fireflyPoints.visible) {
      total += this.fireflyGeo.drawRange.count || 0;
    }
    if (this.driftPoints.visible) {
      total += this.driftGeo.drawRange.count || 0;
    }
    return total;
  }

  public update(
    elapsed: number,
    playerPos: THREE.Vector3,
    weather: WeatherSnapshot,
    nightFactor: number,
    biome: BiomeType = 'Plains',
    fog?: THREE.Fog | THREE.FogExp2 | null,
  ): void {
    const dt = Math.max(0, Math.min(0.25, elapsed - this.lastElapsed));
    this.lastElapsed = elapsed;

    // Minimal decorative atmospheric particles on VERY_LOW to protect Android fill-rate
    if (this.qualityTier === 'very-low' || this.particleScale <= 0.25) {
      this.pollenPoints.visible = false;
      this.fireflyPoints.visible = false;
      this.driftPoints.visible = false;
      return;
    }

    // Smooth biome transitions so particles never abruptly pop at biome edges
    const targetVeg = biome === 'Forest' ? 1.0 : biome === 'Plains' ? 0.72 : 0.0;
    const targetDesert = biome === 'Desert' ? 1.0 : biome === 'Beach' ? 0.55 : 0.0;
    const targetMountain = biome === 'Mountains' ? 1.0 : 0.0;
    const blend = dt > 0 ? 1 - Math.exp(-dt * 1.8) : 1;
    this.vegWeight += (targetVeg - this.vegWeight) * blend;
    this.desertWeight += (targetDesert - this.desertWeight) * blend;
    this.mountainWeight += (targetMountain - this.mountainWeight) * blend;

    const rainQuiet = THREE.MathUtils.clamp(1 - weather.atmosphere.rainIntensity * 3.5, 0, 1);
    const windSpeed = weather.atmosphere.windStrength;
    const windX = Math.cos(weather.windAngleRad) * windSpeed;
    const windZ = Math.sin(weather.windAngleRad) * windSpeed;
    const dayBright = Math.max(0.28, 1 - nightFactor * 0.62);

    const hasFogExp2 = Boolean(fog && 'isFogExp2' in fog && fog.isFogExp2);

    // 1. Ambient airborne motes (Pollen / Sand Dust / High-altitude flecks)
    const pollenAlpha =
      (this.desertWeight > 0.4
        ? (0.55 + windSpeed * 0.55) * (1 - nightFactor * 0.65)
        : (1 - nightFactor * 0.85) * (1 - weather.atmosphere.fogMistTint * 0.55)) *
      rainQuiet;
    this.pollenPoints.visible = pollenAlpha > 0.03 && this.particleScale >= 0.4;
    if (this.pollenPoints.visible) {
      this.pollenMat.uniforms.uTime.value = elapsed;
      this.pollenMat.uniforms.uOpacity.value = Math.min(0.46, pollenAlpha * 0.38);
      (this.pollenMat.uniforms.uPlayerPos.value as THREE.Vector3).copy(playerPos);
      (this.pollenMat.uniforms.uWindVec.value as THREE.Vector2).set(windX, windZ);
      this.pollenMat.uniforms.uDriftSpeed.value = 2.2 + this.desertWeight * 2.8;
      this.pollenMat.uniforms.uHeightScale.value = 1.0 - this.desertWeight * 0.36;

      const moteCol = this.pollenMat.uniforms.uColor.value as THREE.Color;
      const r = THREE.MathUtils.lerp(1.0, 0.85, this.desertWeight) * (1 - this.mountainWeight * 0.08);
      const g = THREE.MathUtils.lerp(0.95, 0.74, this.desertWeight) * (1 + this.mountainWeight * 0.02);
      const b = THREE.MathUtils.lerp(0.77, 0.52, this.desertWeight) + this.mountainWeight * 0.2;
      moteCol.setRGB(
        Math.min(1, r) * dayBright,
        Math.min(1, g) * dayBright,
        Math.min(1, b) * dayBright,
      );

      if (hasFogExp2 && fog) {
        (this.pollenMat.uniforms.uFogColor.value as THREE.Color).copy(fog.color);
        this.pollenMat.uniforms.uFogDensity.value = (fog as THREE.FogExp2).density;
      }
    }

    // 2. Dusk/night fireflies emerge primarily in vegetated biomes
    const fireflyBiomeMask = Math.max(0.12, this.vegWeight);
    const fireflyAlpha =
      THREE.MathUtils.smoothstep(nightFactor, 0.18, 0.75) * rainQuiet * fireflyBiomeMask;
    this.fireflyPoints.visible = fireflyAlpha > 0.02;
    if (this.fireflyPoints.visible) {
      this.fireflyMat.uniforms.uTime.value = elapsed;
      this.fireflyMat.uniforms.uOpacity.value = fireflyAlpha * 0.86;
      (this.fireflyMat.uniforms.uPlayerPos.value as THREE.Vector3).copy(playerPos);
    }

    // 3. Drifting leaves (Forest/Plains) or low wind-blown sand streaks (Desert/Beach)
    const isLeafDominant = this.vegWeight >= this.desertWeight;
    const driftStrength = isLeafDominant
      ? this.vegWeight * (0.45 + Math.min(0.65, windSpeed * 0.6)) * rainQuiet
      : this.desertWeight * (0.28 + Math.min(0.85, windSpeed * 1.1)) * rainQuiet;
    this.driftPoints.visible =
      driftStrength > 0.06 && this.qualityTier !== 'low' && this.particleScale >= 0.5;
    if (this.driftPoints.visible) {
      this.driftMat.uniforms.uTime.value = elapsed;
      this.driftMat.uniforms.uOpacity.value = Math.min(
        isLeafDominant ? 0.72 : 0.24,
        driftStrength * (isLeafDominant ? 0.68 : 0.22),
      );
      (this.driftMat.uniforms.uPlayerPos.value as THREE.Vector3).copy(playerPos);
      (this.driftMat.uniforms.uWindVec.value as THREE.Vector2).set(windX, windZ);
      this.driftMat.uniforms.uIsLeaf.value = isLeafDominant ? 1.0 : 0.0;
      this.driftMat.uniforms.uFallSpeed.value = isLeafDominant ? 0.72 : 0.18;

      const cA = this.driftMat.uniforms.uColorA.value as THREE.Color;
      const cB = this.driftMat.uniforms.uColorB.value as THREE.Color;
      if (isLeafDominant) {
        cA.setRGB(0.36 * dayBright, 0.56 * dayBright, 0.24 * dayBright);
        cB.setRGB(0.72 * dayBright, 0.58 * dayBright, 0.26 * dayBright);
      } else {
        cA.setRGB(0.84 * dayBright, 0.72 * dayBright, 0.50 * dayBright);
        cB.setRGB(0.76 * dayBright, 0.64 * dayBright, 0.44 * dayBright);
      }

      if (hasFogExp2 && fog) {
        (this.driftMat.uniforms.uFogColor.value as THREE.Color).copy(fog.color);
        this.driftMat.uniforms.uFogDensity.value = (fog as THREE.FogExp2).density;
      }
    }
  }

  public dispose(): void {
    this.scene.remove(this.pollenPoints, this.fireflyPoints, this.driftPoints);
    this.pollenGeo.dispose();
    this.pollenMat.dispose();
    this.fireflyGeo.dispose();
    this.fireflyMat.dispose();
    this.driftGeo.dispose();
    this.driftMat.dispose();
  }
}
