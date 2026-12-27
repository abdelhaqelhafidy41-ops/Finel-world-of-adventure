import * as THREE from 'three';
import { groundHeightAt } from '../math/noise';
import type { ConcreteQualityTier } from '../engine/GraphicsQualityManager';
import type { WeatherSnapshot } from './WeatherManager';

export type ParticleKind = 'dust' | 'sand' | 'snow' | 'leaf' | 'smoke' | 'impact';

export interface ParticleSpawnOptions {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  scale?: number;
  life?: number;
  colorHex?: number;
  alpha?: number;
  /** Optional priority override (higher resists eviction when pool is full). */
  priority?: number;
}

export interface SmokeEmitterSource {
  x: number;
  y: number;
  z: number;
  intensity: number;
}

interface PooledParticle {
  active: boolean;
  kind: ParticleKind;
  spriteIdx: number;
  priority: number;
  posX: number;
  posY: number;
  posZ: number;
  velX: number;
  velY: number;
  velZ: number;
  scaleStart: number;
  scaleEnd: number;
  aspectX: number;
  rot: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
  age: number;
  fadeInFrac: number;
  baseAlpha: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
  windFactor: number;
  flutterAmp: number;
  flutterFreq: number;
  flutterPhase: number;
  clampGround: boolean;
}

interface TierParticleBudget {
  maxActive: number;
  maxEmitDist: number;
  smokeInterval: number;
  smokeEnabled: boolean;
  footstepEnabled: boolean;
  animalFootstepEnabled: boolean;
  burstScale: number;
}

const MAX_POOL_CAPACITY = 160;

const TIER_BUDGETS: Record<ConcreteQualityTier, TierParticleBudget> = {
  'very-low': {
    maxActive: 20,
    maxEmitDist: 22,
    smokeInterval: 1.6,
    smokeEnabled: false,
    footstepEnabled: false,
    animalFootstepEnabled: false,
    burstScale: 0.35,
  },
  low: {
    maxActive: 40,
    maxEmitDist: 28,
    smokeInterval: 0.95,
    smokeEnabled: true,
    footstepEnabled: true,
    animalFootstepEnabled: false,
    burstScale: 0.55,
  },
  medium: {
    maxActive: 76,
    maxEmitDist: 40,
    smokeInterval: 0.58,
    smokeEnabled: true,
    footstepEnabled: true,
    animalFootstepEnabled: true,
    burstScale: 0.8,
  },
  high: {
    maxActive: 118,
    maxEmitDist: 54,
    smokeInterval: 0.42,
    smokeEnabled: true,
    footstepEnabled: true,
    animalFootstepEnabled: true,
    burstScale: 1.0,
  },
  ultra: {
    maxActive: 160,
    maxEmitDist: 68,
    smokeInterval: 0.3,
    smokeEnabled: true,
    footstepEnabled: true,
    animalFootstepEnabled: true,
    burstScale: 1.25,
  },
};

const SPRITE_INDEX_MAP: Record<ParticleKind, number> = {
  dust: 0,
  sand: 0,
  snow: 0,
  smoke: 1,
  leaf: 2,
  impact: 3,
};

const DEFAULT_PRIORITY_MAP: Record<ParticleKind, number> = {
  smoke: 1,
  leaf: 1,
  dust: 2,
  sand: 2,
  snow: 2,
  impact: 3,
};

// Scratch color reused during spawning (zero per-call allocation)
const _scratchColor = new THREE.Color();

function createProceduralSpriteAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  // Cell 0 (top-left: 0,0) — Soft organic dust/sand/snow puff
  {
    const cx = half * 0.5;
    const cy = half * 0.5;
    const lobes = [
      [0, 0, 44, 0.72],
      [-15, -6, 30, 0.52],
      [14, -8, 28, 0.48],
      [-8, 12, 26, 0.45],
      [11, 10, 27, 0.42],
    ];
    for (const [ox, oy, rad, alpha] of lobes) {
      const g = ctx.createRadialGradient(cx + ox, cy + oy, 2, cx + ox, cy + oy, rad);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.55, `rgba(248,244,236,${alpha * 0.52})`);
      g.addColorStop(1, 'rgba(248,244,236,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cell 1 (top-right: half,0) — Soft billowing smoke wisp
  {
    const cx = half * 1.5;
    const cy = half * 0.5;
    const puffs = [
      [0, 4, 46, 0.55],
      [-12, -10, 34, 0.42],
      [15, -4, 32, 0.40],
      [-6, 16, 28, 0.34],
      [8, 12, 26, 0.30],
    ];
    for (const [ox, oy, rad, alpha] of puffs) {
      const g = ctx.createRadialGradient(cx + ox, cy + oy, 3, cx + ox, cy + oy, rad);
      g.addColorStop(0, `rgba(235,235,238,${alpha})`);
      g.addColorStop(0.45, `rgba(210,212,216,${alpha * 0.58})`);
      g.addColorStop(1, 'rgba(200,202,206,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cell 2 (bottom-left: 0,half) — Crisp stylized leaf silhouette
  {
    const cx = half * 0.5;
    const cy = half * 1.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.moveTo(0, -46);
    ctx.bezierCurveTo(32, -26, 30, 18, 0, 44);
    ctx.bezierCurveTo(-30, 18, -32, -26, 0, -46);
    ctx.closePath();
    const lg = ctx.createLinearGradient(-20, -42, 20, 42);
    lg.addColorStop(0, 'rgba(255,255,255,0.96)');
    lg.addColorStop(0.55, 'rgba(235,240,225,0.92)');
    lg.addColorStop(1, 'rgba(195,205,180,0.88)');
    ctx.fillStyle = lg;
    ctx.fill();
    // Subtle central midrib highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(0, 36);
    ctx.stroke();
    ctx.restore();
  }

  // Cell 3 (bottom-right: half,half) — Sharp soft-core impact chip / spark
  {
    const cx = half * 1.5;
    const cy = half * 1.5;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 44);
    g.addColorStop(0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.32, 'rgba(255,248,230,0.9)');
    g.addColorStop(0.68, 'rgba(235,220,195,0.32)');
    g.addColorStop(1, 'rgba(235,220,195,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.fill();

    // Inner angular grit facet for crisp silhouette on impact
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(0.4);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(15, -4);
    ctx.lineTo(8, 22);
    ctx.lineTo(-14, 14);
    ctx.lineTo(-17, -10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Reusable pooled GPU-instanced billboard particle system (1 draw call for all particles).
 * Supports soft dust, desert sand, mountain snow, fluttering leaves, rising smoke wisps,
 * and gravity-driven impact grit chips with zero per-frame allocations.
 */
export class ParticleSystem {
  private readonly scene: THREE.Scene;
  private readonly pool: PooledParticle[] = [];

  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly atlasTex: THREE.CanvasTexture | null;

  private readonly offsetArray: Float32Array;
  private readonly scaleRotArray: Float32Array;
  private readonly colorAlphaArray: Float32Array;
  private readonly spriteIdxArray: Float32Array;

  private readonly offsetAttr: THREE.InstancedBufferAttribute;
  private readonly scaleRotAttr: THREE.InstancedBufferAttribute;
  private readonly colorAlphaAttr: THREE.InstancedBufferAttribute;
  private readonly spriteIdxAttr: THREE.InstancedBufferAttribute;

  private activeCount = 0;
  private tier: ConcreteQualityTier = 'medium';
  private budget: TierParticleBudget = TIER_BUDGETS.medium;
  private particleScale = 1.0;

  private smokeEmitAccumulator = 0;
  private smokeRoundRobin = 0;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private windX = 0;
  private windZ = 0;
  private lastEmitTime = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Pre-allocate typed instance arrays (1 draw call, 2 triangles per particle)
    this.offsetArray = new Float32Array(MAX_POOL_CAPACITY * 3);
    this.scaleRotArray = new Float32Array(MAX_POOL_CAPACITY * 3);
    this.colorAlphaArray = new Float32Array(MAX_POOL_CAPACITY * 4);
    this.spriteIdxArray = new Float32Array(MAX_POOL_CAPACITY);

    const baseQuad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = baseQuad.index;
    this.geo.setAttribute('position', baseQuad.attributes.position);
    this.geo.setAttribute('uv', baseQuad.attributes.uv);
    baseQuad.dispose();

    this.offsetAttr = new THREE.InstancedBufferAttribute(this.offsetArray, 3);
    this.offsetAttr.setUsage(THREE.DynamicDrawUsage);
    this.scaleRotAttr = new THREE.InstancedBufferAttribute(this.scaleRotArray, 3);
    this.scaleRotAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAlphaAttr = new THREE.InstancedBufferAttribute(this.colorAlphaArray, 4);
    this.colorAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.spriteIdxAttr = new THREE.InstancedBufferAttribute(this.spriteIdxArray, 1);
    this.spriteIdxAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo.setAttribute('aOffset', this.offsetAttr);
    this.geo.setAttribute('aScaleRot', this.scaleRotAttr);
    this.geo.setAttribute('aColorAlpha', this.colorAlphaAttr);
    this.geo.setAttribute('aSpriteIdx', this.spriteIdxAttr);
    this.geo.instanceCount = 0;

    this.atlasTex = createProceduralSpriteAtlas();
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      uniforms: {
        uAtlas: { value: this.atlasTex },
        uAmbientTint: { value: new THREE.Color(1, 1, 1) },
        uFogColor: { value: new THREE.Color(0xc5dce8) },
        uFogDensity: { value: 0.0022 },
      },
      vertexShader: `
        attribute vec3 aOffset;
        attribute vec3 aScaleRot;
        attribute vec4 aColorAlpha;
        attribute float aSpriteIdx;

        varying vec2 vUv;
        varying vec4 vColorAlpha;
        varying float vFogDepth;

        void main() {
          float c = cos(aScaleRot.z);
          float s = sin(aScaleRot.z);
          vec2 local = vec2(
            position.x * aScaleRot.x,
            position.y * aScaleRot.y
          );
          vec2 rotated = vec2(
            local.x * c - local.y * s,
            local.x * s + local.y * c
          );

          // Camera-aligned billboard in view space (stable during camera rotation)
          vec4 mvCenter = viewMatrix * vec4(aOffset, 1.0);
          mvCenter.xy += rotated;
          gl_Position = projectionMatrix * mvCenter;

          // Select 2x2 atlas quadrant (flip Y to match CanvasTexture row order)
          float col = mod(aSpriteIdx, 2.0);
          float row = floor(aSpriteIdx * 0.5);
          vUv = vec2(col * 0.5, (1.0 - row) * 0.5) + uv * 0.5;
          vColorAlpha = aColorAlpha;
          vFogDepth = max(0.0, -mvCenter.z);
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform vec3 uAmbientTint;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        varying vec2 vUv;
        varying vec4 vColorAlpha;
        varying float vFogDepth;

        void main() {
          vec4 tex = texture2D(uAtlas, vUv);
          float alpha = tex.a * vColorAlpha.a;
          if (alpha < 0.008) discard;

          vec3 col = tex.rgb * vColorAlpha.rgb * uAmbientTint;
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
          fogFactor = clamp(fogFactor, 0.0, 1.0);
          col = mix(col, uFogColor, fogFactor);

          gl_FragColor = vec4(col, alpha * (1.0 - fogFactor * 0.45));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.updateMatrix();
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.scene.add(this.mesh);

    for (let i = 0; i < MAX_POOL_CAPACITY; i++) {
      this.pool.push({
        active: false,
        kind: 'dust',
        spriteIdx: 0,
        priority: 1,
        posX: 0,
        posY: 0,
        posZ: 0,
        velX: 0,
        velY: 0,
        velZ: 0,
        scaleStart: 0.3,
        scaleEnd: 0.7,
        aspectX: 1,
        rot: 0,
        rotSpeed: 0,
        life: 0,
        maxLife: 1,
        age: 0,
        fadeInFrac: 0.12,
        baseAlpha: 0.5,
        r: 1,
        g: 1,
        b: 1,
        gravity: 0,
        drag: 0.92,
        windFactor: 0.2,
        flutterAmp: 0,
        flutterFreq: 0,
        flutterPhase: 0,
        clampGround: true,
      });
    }
  }

  public setQualityTier(tier: ConcreteQualityTier, particleScale = 1.0): void {
    this.tier = tier;
    this.budget = TIER_BUDGETS[tier];
    this.particleScale = Math.max(0.15, Math.min(1.25, particleScale));
    // If stepping down below current active count, retire lowest-priority particles cleanly
    if (this.activeCount > this.budget.maxActive) {
      let excess = this.activeCount - this.budget.maxActive;
      for (let i = this.pool.length - 1; i >= 0 && excess > 0; i--) {
        if (this.pool[i].active) {
          this.pool[i].active = false;
          excess--;
        }
      }
      this.syncBuffers();
    }
  }

  public getQualityTier(): ConcreteQualityTier {
    return this.tier;
  }

  public getBudget(): Readonly<TierParticleBudget> {
    return this.budget;
  }

  public getActiveParticleCount(): number {
    return this.activeCount;
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
    }
    this.activeCount = 0;
    this.geo.instanceCount = 0;
    this.mesh.visible = false;
    this.smokeEmitAccumulator = 0;
  }

  private acquireSlot(priority: number): PooledParticle | null {
    const cap = this.budget.maxActive;
    let lowestIdx = -1;
    let lowestPriority = priority;
    let oldestAge = -1;

    for (let i = 0; i < cap; i++) {
      const p = this.pool[i];
      if (!p.active) return p;
      if (
        p.priority < lowestPriority ||
        (p.priority === lowestPriority && p.age > oldestAge)
      ) {
        lowestPriority = p.priority;
        oldestAge = p.age;
        lowestIdx = i;
      }
    }
    return lowestIdx >= 0 ? this.pool[lowestIdx] : null;
  }

  private isWithinEmitDist(x: number, z: number): boolean {
    const dx = x - this.lastPlayerX;
    const dz = z - this.lastPlayerZ;
    const maxD = this.budget.maxEmitDist;
    return dx * dx + dz * dz <= maxD * maxD;
  }

  /**
   * Low-level single pooled particle spawn. Returns false if culled or pool exhausted.
   */
  public spawn(opts: ParticleSpawnOptions): boolean {
    if (!this.isWithinEmitDist(opts.x, opts.z)) return false;

    const kind = opts.kind;
    const priority = opts.priority ?? DEFAULT_PRIORITY_MAP[kind];
    const slot = this.acquireSlot(priority);
    if (!slot) return false;

    const wasInactive = !slot.active;
    slot.active = true;
    slot.kind = kind;
    slot.spriteIdx = SPRITE_INDEX_MAP[kind];
    slot.priority = priority;
    slot.posX = opts.x;
    slot.posY = opts.y;
    slot.posZ = opts.z;
    slot.age = 0;
    slot.rot = Math.random() * Math.PI * 2;
    slot.flutterPhase = Math.random() * Math.PI * 2;

    const s = opts.scale ?? 1.0;

    switch (kind) {
      case 'sand': {
        _scratchColor.setHex(opts.colorHex ?? (Math.random() < 0.5 ? 0xd9bc84 : 0xc9a86c));
        slot.velX = opts.vx ?? 0;
        slot.velY = opts.vy ?? (0.35 + Math.random() * 0.45);
        slot.velZ = opts.vz ?? 0;
        slot.scaleStart = (0.28 + Math.random() * 0.16) * s;
        slot.scaleEnd = (0.85 + Math.random() * 0.38) * s;
        slot.aspectX = 1.05 + Math.random() * 0.25;
        slot.rotSpeed = (Math.random() - 0.5) * 1.4;
        slot.maxLife = opts.life ?? (0.48 + Math.random() * 0.34);
        slot.fadeInFrac = 0.14;
        slot.baseAlpha = opts.alpha ?? 0.46;
        slot.gravity = -1.6;
        slot.drag = 0.9;
        slot.windFactor = 0.68;
        slot.flutterAmp = 0.1;
        slot.flutterFreq = 2.6;
        slot.clampGround = true;
        break;
      }
      case 'snow': {
        _scratchColor.setHex(opts.colorHex ?? (Math.random() < 0.5 ? 0xecf3f8 : 0xdde8f2));
        slot.velX = opts.vx ?? 0;
        slot.velY = opts.vy ?? (0.4 + Math.random() * 0.55);
        slot.velZ = opts.vz ?? 0;
        slot.scaleStart = (0.24 + Math.random() * 0.14) * s;
        slot.scaleEnd = (0.72 + Math.random() * 0.34) * s;
        slot.aspectX = 1.0;
        slot.rotSpeed = (Math.random() - 0.5) * 1.8;
        slot.maxLife = opts.life ?? (0.52 + Math.random() * 0.32);
        slot.fadeInFrac = 0.12;
        slot.baseAlpha = opts.alpha ?? 0.5;
        slot.gravity = -1.2;
        slot.drag = 0.91;
        slot.windFactor = 0.52;
        slot.flutterAmp = 0.18;
        slot.flutterFreq = 3.2;
        slot.clampGround = true;
        break;
      }
      case 'leaf': {
        const palette = [0x6e9d4c, 0x89aa45, 0xc9a043, 0x5c8b44];
        _scratchColor.setHex(
          opts.colorHex ?? palette[Math.floor(Math.random() * palette.length)],
        );
        slot.velX = opts.vx ?? (Math.random() - 0.5) * 0.9;
        slot.velY = opts.vy ?? (0.35 + Math.random() * 0.65);
        slot.velZ = opts.vz ?? (Math.random() - 0.5) * 0.9;
        slot.scaleStart = (0.14 + Math.random() * 0.08) * s;
        slot.scaleEnd = slot.scaleStart * 0.92;
        slot.aspectX = 0.72 + Math.random() * 0.26;
        slot.rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 2.6);
        slot.maxLife = opts.life ?? (1.45 + Math.random() * 1.15);
        slot.fadeInFrac = 0.1;
        slot.baseAlpha = opts.alpha ?? 0.88;
        slot.gravity = -0.85;
        slot.drag = 0.94;
        slot.windFactor = 0.85;
        slot.flutterAmp = 0.75;
        slot.flutterFreq = 3.4 + Math.random() * 1.6;
        slot.clampGround = true;
        break;
      }
      case 'smoke': {
        _scratchColor.setHex(opts.colorHex ?? (Math.random() < 0.5 ? 0x9ca0a4 : 0xb2b6ba));
        slot.velX = opts.vx ?? (Math.random() - 0.5) * 0.22;
        slot.velY = opts.vy ?? (0.95 + Math.random() * 0.45);
        slot.velZ = opts.vz ?? (Math.random() - 0.5) * 0.22;
        slot.scaleStart = (0.42 + Math.random() * 0.18) * s;
        slot.scaleEnd = (1.55 + Math.random() * 0.55) * s;
        slot.aspectX = 1.0 + (Math.random() - 0.5) * 0.2;
        slot.rotSpeed = (Math.random() - 0.5) * 0.55;
        slot.maxLife = opts.life ?? (2.4 + Math.random() * 1.3);
        slot.fadeInFrac = 0.22;
        slot.baseAlpha = opts.alpha ?? 0.28;
        slot.gravity = 0.22; // gentle buoyancy upward
        slot.drag = 0.975;
        slot.windFactor = 0.72;
        slot.flutterAmp = 0.22;
        slot.flutterFreq = 1.2 + Math.random() * 0.6;
        slot.clampGround = false;
        break;
      }
      case 'impact': {
        _scratchColor.setHex(opts.colorHex ?? (Math.random() < 0.5 ? 0xd8cdb2 : 0xb9aa92));
        slot.velX = opts.vx ?? 0;
        slot.velY = opts.vy ?? (1.6 + Math.random() * 1.8);
        slot.velZ = opts.vz ?? 0;
        slot.scaleStart = (0.12 + Math.random() * 0.08) * s;
        slot.scaleEnd = (0.04 + Math.random() * 0.03) * s;
        slot.aspectX = 0.9 + Math.random() * 0.35;
        slot.rotSpeed = (Math.random() - 0.5) * 6.5;
        slot.maxLife = opts.life ?? (0.28 + Math.random() * 0.2);
        slot.fadeInFrac = 0.05;
        slot.baseAlpha = opts.alpha ?? 0.85;
        slot.gravity = -9.8;
        slot.drag = 0.96;
        slot.windFactor = 0.12;
        slot.flutterAmp = 0;
        slot.flutterFreq = 0;
        slot.clampGround = true;
        break;
      }
      case 'dust':
      default: {
        _scratchColor.setHex(opts.colorHex ?? (Math.random() < 0.5 ? 0xcabfa6 : 0xb8ab90));
        slot.velX = opts.vx ?? 0;
        slot.velY = opts.vy ?? (0.45 + Math.random() * 0.55);
        slot.velZ = opts.vz ?? 0;
        slot.scaleStart = (0.30 + Math.random() * 0.18) * s;
        slot.scaleEnd = (0.92 + Math.random() * 0.42) * s;
        slot.aspectX = 1.05 + Math.random() * 0.2;
        slot.rotSpeed = (Math.random() - 0.5) * 1.1;
        slot.maxLife = opts.life ?? (0.50 + Math.random() * 0.32);
        slot.fadeInFrac = 0.14;
        slot.baseAlpha = opts.alpha ?? 0.44;
        slot.gravity = -0.55;
        slot.drag = 0.91;
        slot.windFactor = 0.42;
        slot.flutterAmp = 0.08;
        slot.flutterFreq = 2.0;
        slot.clampGround = true;
        break;
      }
    }

    slot.life = slot.maxLife;
    slot.r = _scratchColor.r;
    slot.g = _scratchColor.g;
    slot.b = _scratchColor.b;

    if (wasInactive) {
      this.activeCount++;
    }
    return true;
  }

  /**
   * Emits a radial dust/sand/snow/leaf/impact burst scaled by the active quality tier.
   */
  public spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    kind: ParticleKind = 'dust',
    options?: {
      speed?: number;
      scale?: number;
      colorHex?: number;
      addImpactChips?: boolean;
      addLeaves?: boolean;
    },
  ): void {
    if (!this.isWithinEmitDist(x, z)) return;

    const scaledCount = Math.max(
      1,
      Math.round(count * this.budget.burstScale * Math.min(1.0, Math.max(0.5, this.particleScale))),
    );
    const speedBase = options?.speed ?? (kind === 'impact' ? 2.4 : 1.05);
    const scaleBase = options?.scale ?? 1.0;

    for (let i = 0; i < scaledCount; i++) {
      const angle = (Math.PI * 2 * i) / scaledCount + (Math.random() - 0.5) * 0.7;
      const spd = speedBase * (0.55 + Math.random() * 0.9);
      this.spawn({
        kind,
        x: x + (Math.random() - 0.5) * 0.24,
        y: y + 0.08 + Math.random() * 0.14,
        z: z + (Math.random() - 0.5) * 0.24,
        vx: Math.cos(angle) * spd,
        vy: (kind === 'impact' ? 1.5 : 0.45) + Math.random() * (kind === 'impact' ? 1.8 : 0.75),
        vz: Math.sin(angle) * spd,
        scale: scaleBase * (0.82 + Math.random() * 0.42),
        colorHex: options?.colorHex,
      });
    }

    if (options?.addImpactChips && this.budget.maxActive >= 40) {
      const chipCount = this.tier === 'ultra' ? 3 : this.tier === 'high' ? 2 : 1;
      for (let i = 0; i < chipCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.6 + Math.random() * 2.1;
        this.spawn({
          kind: 'impact',
          x: x + (Math.random() - 0.5) * 0.18,
          y: y + 0.12,
          z: z + (Math.random() - 0.5) * 0.18,
          vx: Math.cos(angle) * spd,
          vy: 1.8 + Math.random() * 1.9,
          vz: Math.sin(angle) * spd,
          scale: 0.8 + Math.random() * 0.45,
          colorHex: options?.colorHex,
        });
      }
    }

    if (options?.addLeaves && this.budget.maxActive >= 40) {
      const leafCount = Math.random() < (this.tier === 'ultra' ? 0.85 : 0.55) ? 1 : 0;
      for (let i = 0; i < leafCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        this.spawn({
          kind: 'leaf',
          x: x + (Math.random() - 0.5) * 0.26,
          y: y + 0.2 + Math.random() * 0.15,
          z: z + (Math.random() - 0.5) * 0.26,
          vx: Math.cos(angle) * (0.55 + Math.random() * 0.65),
          vy: 0.7 + Math.random() * 0.7,
          vz: Math.sin(angle) * (0.55 + Math.random() * 0.65),
          scale: 0.85 + Math.random() * 0.45,
        });
      }
    }
  }

  /**
   * Subtle movement puff triggered by existing player/animal/mount footstep hooks.
   */
  public spawnFootstepPuff(
    x: number,
    y: number,
    z: number,
    surface: string,
    intensity: number,
    isAnimal = false,
  ): void {
    if (surface === 'water' || surface === 'wood') return;
    if (isAnimal ? !this.budget.animalFootstepEnabled : !this.budget.footstepEnabled) return;
    if (!this.isWithinEmitDist(x, z)) return;

    // Gentle throttle so rapid gaits never flood the pool
    if (intensity < 0.6 && surface !== 'sand' && surface !== 'snow') return;
    const prob =
      surface === 'sand' || surface === 'snow'
        ? isAnimal
          ? 0.55
          : 0.78
        : intensity >= 0.85
          ? 0.52
          : 0.28;
    if (Math.random() > prob * Math.min(1.0, this.budget.burstScale)) return;

    const kind: ParticleKind =
      surface === 'sand' ? 'sand' : surface === 'snow' ? 'snow' : 'dust';
    const colorHex =
      surface === 'dirt'
        ? 0xa48a6a
        : surface === 'stone'
          ? 0xbdbcb6
          : surface === 'grass'
            ? 0xa9a684
            : undefined;
    const count = intensity >= 0.9 && this.budget.maxActive >= 76 ? 2 : 1;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.25 + Math.random() * 0.45;
      this.spawn({
        kind,
        x: x + (Math.random() - 0.5) * 0.22,
        y: y + 0.06,
        z: z + (Math.random() - 0.5) * 0.22,
        vx: Math.cos(ang) * spd,
        vy: 0.28 + Math.random() * 0.34,
        vz: Math.sin(ang) * spd,
        scale: (isAnimal ? 0.78 : 0.64) * (0.75 + intensity * 0.4),
        life: 0.38 + Math.random() * 0.26,
        alpha: surface === 'sand' ? 0.38 : surface === 'snow' ? 0.42 : 0.3,
        colorHex,
        priority: 1,
      });
    }
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    weather: WeatherSnapshot,
    nightFactor: number,
    fog?: THREE.Fog | THREE.FogExp2 | null,
    smokeSources?: readonly SmokeEmitterSource[],
  ): void {
    this.lastPlayerX = playerPos.x;
    this.lastPlayerZ = playerPos.z;
    this.lastEmitTime = elapsed;

    const windSpeed = weather.atmosphere.windStrength;
    this.windX = Math.cos(weather.windAngleRad) * windSpeed;
    this.windZ = Math.sin(weather.windAngleRad) * windSpeed;

    // Subtle day/night + storm lighting harmony for non-emissive dust/smoke/leaves
    const dayBright = 1.0 - nightFactor * 0.56 - weather.atmosphere.rainIntensity * 0.22 + weather.lightningFlash * 0.35;
    const clampedB = Math.max(0.28, Math.min(1.12, dayBright));
    const ambCol = this.mat.uniforms.uAmbientTint.value as THREE.Color;
    // Slight warm shift in clear daylight, cooler slate at night
    ambCol.setRGB(
      clampedB * (1.02 - nightFactor * 0.14),
      clampedB * (1.0 - nightFactor * 0.06),
      clampedB * (0.96 + nightFactor * 0.14),
    );

    // Sync scene FogExp2 seamlessly so particles fade naturally with terrain horizon
    if (fog && 'isFogExp2' in fog && fog.isFogExp2) {
      (this.mat.uniforms.uFogColor.value as THREE.Color).copy(fog.color);
      this.mat.uniforms.uFogDensity.value = fog.density;
    }

    // Emit gentle smoke wisps from existing world furnaces/forges/fireplaces within range
    if (this.budget.smokeEnabled && smokeSources && smokeSources.length > 0 && dt > 0) {
      this.smokeEmitAccumulator += dt;
      if (this.smokeEmitAccumulator >= this.budget.smokeInterval) {
        this.smokeEmitAccumulator %= this.budget.smokeInterval;
        const srcCount = smokeSources.length;
        const maxD2 = this.budget.maxEmitDist * this.budget.maxEmitDist;
        // Round-robin 1 emission per interval keeps CPU/fill-rate flat even with many chimneys
        for (let tries = 0; tries < srcCount; tries++) {
          const idx = (this.smokeRoundRobin + tries) % srcCount;
          const src = smokeSources[idx];
          const dx = src.x - playerPos.x;
          const dz = src.z - playerPos.z;
          if (dx * dx + dz * dz <= maxD2) {
            this.smokeRoundRobin = (idx + 1) % srcCount;
            this.spawn({
              kind: 'smoke',
              x: src.x + (Math.random() - 0.5) * 0.14,
              y: src.y + 0.05,
              z: src.z + (Math.random() - 0.5) * 0.14,
              scale: 0.72 + src.intensity * 0.36,
              alpha: (0.2 + src.intensity * 0.1) * (1 - weather.atmosphere.rainIntensity * 0.25),
              priority: 1,
            });
            break;
          }
        }
      }
    }

    if (this.activeCount === 0 && !this.mesh.visible) return;

    const safeDt = Math.max(0, Math.min(dt, 0.05));
    const dragPowBase = safeDt * 60;
    const cap = this.pool.length;

    let liveCount = 0;
    for (let i = 0; i < cap; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      if (safeDt > 0) {
        p.life -= safeDt;
        p.age += safeDt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }

        // Apply world gravity & wind drift
        p.velY += p.gravity * safeDt;
        const dragMul = Math.pow(p.drag, dragPowBase);
        p.velX *= dragMul;
        p.velZ *= dragMul;
        if (p.kind !== 'impact') {
          p.velY *= Math.pow(Math.min(0.99, p.drag + 0.04), dragPowBase);
        }

        const flutter =
          p.flutterAmp > 0
            ? Math.sin(elapsed * p.flutterFreq + p.flutterPhase) * p.flutterAmp
            : 0;
        const flutterZ =
          p.flutterAmp > 0
            ? Math.cos(elapsed * p.flutterFreq * 0.8 + p.flutterPhase) * p.flutterAmp * 0.7
            : 0;

        p.posX += (p.velX + this.windX * p.windFactor * 2.2 + flutter) * safeDt;
        p.posY += p.velY * safeDt;
        p.posZ += (p.velZ + this.windZ * p.windFactor * 2.2 + flutterZ) * safeDt;
        p.rot += p.rotSpeed * safeDt;

        // Prevent falling particles from clipping under terrain
        if (p.clampGround && p.velY <= 0) {
          const gy = groundHeightAt(p.posX, p.posZ) + 0.05;
          if (p.posY < gy) {
            p.posY = gy;
            p.velY = 0;
            p.velX *= 0.65;
            p.velZ *= 0.65;
            p.rotSpeed *= 0.7;
          }
        }
      }

      liveCount++;
    }

    this.activeCount = liveCount;
    this.syncBuffers();
  }

  private syncBuffers(): void {
    let writeIdx = 0;
    const cap = this.pool.length;

    for (let i = 0; i < cap; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      const t = Math.max(0, Math.min(1, p.age / p.maxLife));
      const scale = p.scaleStart + (p.scaleEnd - p.scaleStart) * (1 - (1 - t) * (1 - t));
      const fadeIn = p.fadeInFrac > 0 ? Math.min(1, t / p.fadeInFrac) : 1;
      const fadeOut = 1 - Math.max(0, (t - p.fadeInFrac) / Math.max(0.01, 1 - p.fadeInFrac));
      const alpha = p.baseAlpha * fadeIn * fadeOut * fadeOut;

      const o3 = writeIdx * 3;
      const o4 = writeIdx * 4;
      this.offsetArray[o3] = p.posX;
      this.offsetArray[o3 + 1] = p.posY;
      this.offsetArray[o3 + 2] = p.posZ;

      this.scaleRotArray[o3] = scale * p.aspectX;
      this.scaleRotArray[o3 + 1] = scale;
      this.scaleRotArray[o3 + 2] = p.rot;

      this.colorAlphaArray[o4] = p.r;
      this.colorAlphaArray[o4 + 1] = p.g;
      this.colorAlphaArray[o4 + 2] = p.b;
      this.colorAlphaArray[o4 + 3] = alpha;

      this.spriteIdxArray[writeIdx] = p.spriteIdx;
      writeIdx++;
    }

    this.activeCount = writeIdx;
    this.geo.instanceCount = writeIdx;
    this.mesh.visible = writeIdx > 0;

    if (writeIdx > 0) {
      this.offsetAttr.needsUpdate = true;
      this.scaleRotAttr.needsUpdate = true;
      this.colorAlphaAttr.needsUpdate = true;
      this.spriteIdxAttr.needsUpdate = true;
    }
  }

  public getLastEmitTime(): number {
    return this.lastEmitTime;
  }

  public dispose(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
    this.atlasTex?.dispose();
    this.pool.length = 0;
    this.activeCount = 0;
  }
}
