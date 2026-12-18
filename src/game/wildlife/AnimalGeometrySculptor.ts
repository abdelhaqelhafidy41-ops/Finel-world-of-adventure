import * as THREE from 'three';
import {
  buildLoftedGeometry,
  buildSweptLockGeometry,
  mergeSubGeometries,
} from '../characters/CharacterGeometrySculptor';
import type { AnimalSpecies } from './wildlifeTypes';

export interface ZLoftRing {
  z: number;
  rx: number;
  ryTop: number;
  ryBottom: number;
  offsetX?: number;
  offsetY?: number;
  squircle?: number;
  lobeAmp?: number;
  lobeFreq?: number;
  shapeMod?: (theta: number) => { dx: number; dy: number };
}

/**
 * Generates a watertight, seam-free smooth-shaded BufferGeometry by lofting
 * cross-section rings horizontally along the +Z spine axis (tail -> chest).
 * theta = 0 is dorsal top (+Y), theta = ±PI is ventral belly (-Y).
 */
export function buildZLoftedGeometry(
  rings: ZLoftRing[],
  radialSegments = 16,
  options?: {
    capBack?: boolean;
    capFront?: boolean;
  },
): THREE.BufferGeometry {
  const capBack = options?.capBack ?? true;
  const capFront = options?.capFront ?? true;

  const ringCount = rings.length;
  const cols = radialSegments + 1;
  const zMin = rings[0].z;
  const zMax = rings[ringCount - 1].z;
  const zSpan = Math.max(1e-4, zMax - zMin);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const ox = ring.offsetX ?? 0;
    const oy = ring.offsetY ?? 0;
    const sq = ring.squircle ?? 2;
    const lAmp = ring.lobeAmp ?? 0;
    const lFreq = ring.lobeFreq ?? 0;
    const v = (ring.z - zMin) / zSpan;

    for (let s = 0; s < cols; s++) {
      const frac = s / radialSegments;
      const theta = -Math.PI + frac * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let px: number;
      let py: number;
      const ry = cosT >= 0 ? ring.ryTop : ring.ryBottom;

      if (sq !== 2) {
        const exp = 2 / sq;
        px = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp) * ring.rx;
        py = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp) * ry;
      } else {
        px = sinT * ring.rx;
        py = cosT * ry;
      }

      if (lAmp !== 0 && lFreq !== 0) {
        const lobe = 1 + lAmp * Math.cos(theta * lFreq + r * 1.15);
        px *= lobe;
        py *= lobe;
      }

      if (ring.shapeMod) {
        const mod = ring.shapeMod(theta);
        px += mod.dx;
        py += mod.dy;
      }

      positions.push(px + ox, py + oy, ring.z);
      uvs.push(frac, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, d, b);
      indices.push(a, c, d);
    }
  }

  if (capBack) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.offsetX ?? 0, first.offsetY ?? 0, first.z);
    uvs.push(0.5, 0.01);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, s, s + 1);
    }
  }

  if (capFront) {
    const last = rings[ringCount - 1];
    const centerIdx = positions.length / 3;
    const base = (ringCount - 1) * cols;
    positions.push(last.offsetX ?? 0, last.offsetY ?? 0, last.z);
    uvs.push(0.5, 0.99);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, base + s + 1, base + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld shading normals across radial wraparound seam
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let r = 0; r < ringCount; r++) {
    const i0 = r * cols;
    const i1 = i0 + radialSegments;
    const nx = norm.getX(i0) + norm.getX(i1);
    const ny = norm.getY(i0) + norm.getY(i1);
    const nz = norm.getZ(i0) + norm.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(u: number, v: number, periodX: number, seed: number): number {
  const xi = Math.floor(u);
  const yi = Math.floor(v);
  const fx = u - xi;
  const fy = v - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrap = (k: number) => ((k % periodX) + periodX) % periodX;
  const a = hash2D(wrap(xi), yi, seed);
  const b = hash2D(wrap(xi + 1), yi, seed);
  const c = hash2D(wrap(xi), yi + 1, seed);
  const d = hash2D(wrap(xi + 1), yi + 1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/**
 * Generates deterministic, headless-safe procedural coat bump/roughness DataTextures
 * (128x128) so fur, wool fleece, feathers, and cattle hide never look flat plastic.
 */
export function createAnimalCoatBumpTexture(
  kind: 'fur' | 'wool' | 'feather' | 'hide',
): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let val = 128;
      if (kind === 'fur') {
        const streak = valueNoise2D(x * 0.45, y * 0.14, Math.round(size * 0.45), 11);
        const grain = valueNoise2D(x * 0.9, y * 0.3, Math.round(size * 0.9), 29);
        val = 96 + Math.round((streak * 0.65 + grain * 0.35) * 86);
      } else if (kind === 'wool') {
        const curlA = Math.sin(x * 0.38) * Math.cos(y * 0.38);
        const curlB = valueNoise2D(x * 0.22, y * 0.22, Math.round(size * 0.22), 43);
        val = 92 + Math.round((curlA * 0.32 + curlB * 0.68 + 0.2) * 84);
      } else if (kind === 'feather') {
        const row = y * 0.28;
        const offset = (Math.floor(row) & 1) * 0.5;
        const scal = Math.abs(Math.sin((x * 0.18 + offset) * Math.PI)) * (1 - (row - Math.floor(row)) * 0.45);
        val = 98 + Math.round(scal * 74);
      } else {
        const n = valueNoise2D(x * 0.35, y * 0.35, Math.round(size * 0.35), 71);
        val = 112 + Math.round(n * 42);
      }
      const c = Math.max(0, Math.min(255, val));
      const idx = (y * size + x) * 4;
      data[idx] = c;
      data[idx + 1] = c;
      data[idx + 2] = c;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.repeat.set(kind === 'wool' ? 2 : 3, kind === 'wool' ? 2 : 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an organic seamless spotted/patched cattle coat albedo texture (128x128)
 * using DataTexture so it renders identically in WebGL and headless verification.
 */
export function createCowCoatPatternTexture(
  baseHex: number,
  patchHex: number,
  seed: number,
  mode: 'holstein' | 'belted' | 'dappled' = 'holstein',
): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const br = (baseHex >> 16) & 0xff;
  const bg = (baseHex >> 8) & 0xff;
  const bb = baseHex & 0xff;
  const pr = (patchHex >> 16) & 0xff;
  const pg = (patchHex >> 8) & 0xff;
  const pb = patchHex & 0xff;

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 = rump, 1 = chest
    for (let x = 0; x < size; x++) {
      const u = x / size; // 0.5 = dorsal spine, 0/1 = underbelly
      const fbm =
        valueNoise2D(u * 5, v * 4, 5, seed) * 0.65 +
        valueNoise2D(u * 10, v * 8, 10, seed + 17) * 0.35;

      let patchFactor = 0;
      if (mode === 'belted') {
        const belt = Math.abs(v - 0.52) + (fbm - 0.5) * 0.16;
        patchFactor = belt > 0.19 ? 1 : 0;
      } else if (mode === 'dappled') {
        const dorsalBias = Math.max(0, 1 - Math.abs(u - 0.5) * 2.2) * 0.18;
        const field = fbm + dorsalBias;
        patchFactor = THREE.MathUtils.smoothstep(field, 0.51, 0.57);
      } else {
        const bellyClear = Math.abs(u - 0.5) > 0.36 ? -0.22 : 0;
        const field = fbm + bellyClear;
        patchFactor = THREE.MathUtils.smoothstep(field, 0.5, 0.55);
      }

      // Subtle belly warmth/AO gradient
      const bellyShade = 1 - Math.max(0, Math.abs(u - 0.5) - 0.3) * 0.32;
      const r = (br * (1 - patchFactor) + pr * patchFactor) * bellyShade;
      const g = (bg * (1 - patchFactor) + pg * patchFactor) * bellyShade;
      const b = (bb * (1 - patchFactor) + pb * patchFactor) * bellyShade;

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to create a sculpted tapered quadruped leg oriented from hip socket (y = 0)
 * straight down to ground contact (y = -height), with optional back-leg hock curve.
 */
export function buildSculptedQuadrupedLeg(options: {
  height: number;
  upperRx: number;
  upperRz: number;
  midRx: number;
  midRz: number;
  ankleRx: number;
  ankleRz: number;
  hockOffsetZ?: number;
  pawForwardZ?: number;
  topExtension?: number;
  radialSegments?: number;
}): THREE.BufferGeometry {
  const {
    height,
    upperRx,
    upperRz,
    midRx,
    midRz,
    ankleRx,
    ankleRz,
    hockOffsetZ = 0,
    pawForwardZ = 0.015,
    topExtension = 0.14,
    radialSegments = 10,
  } = options;

  return buildLoftedGeometry(
    [
      { y: -height, rx: ankleRx * 1.15, rzFront: ankleRz * 1.2 + pawForwardZ, rzBack: ankleRz * 1.05, offsetZ: pawForwardZ * 0.45 },
      { y: -height * 0.9, rx: ankleRx * 0.92, rzFront: ankleRz * 0.95, rzBack: ankleRz * 0.95, offsetZ: hockOffsetZ * 0.15 },
      { y: -height * 0.56, rx: midRx, rzFront: midRz, rzBack: midRz * 1.08, offsetZ: hockOffsetZ },
      { y: -height * 0.24, rx: upperRx * 0.88, rzFront: upperRz * 0.9, rzBack: upperRz * 0.96, offsetZ: hockOffsetZ * 0.45 },
      { y: 0.03, rx: upperRx, rzFront: upperRz, rzBack: upperRz * 1.02 },
      { y: 0.03 + topExtension, rx: upperRx * 0.86, rzFront: upperRz * 0.88, rzBack: upperRz * 0.9 },
    ],
    radialSegments,
    { capBottom: true, capTop: true },
  );
}

/**
 * Sculpted dark cloven hoof or paw tip sitting flush at y = -legHeight.
 */
export function buildSculptedHoofOrPaw(
  rx: number,
  height: number,
  rzFront: number,
  rzBack: number,
  yBottom: number,
): THREE.BufferGeometry {
  return buildLoftedGeometry(
    [
      { y: yBottom, rx: rx * 1.08, rzFront: rzFront * 1.12, rzBack: rzBack * 0.95, squircle: 2.3 },
      { y: yBottom + height * 0.65, rx, rzFront, rzBack, squircle: 2.2 },
      { y: yBottom + height, rx: rx * 0.85, rzFront: rzFront * 0.82, rzBack: rzBack * 0.82 },
    ],
    10,
    { capBottom: true, capTop: true },
  );
}

export interface DeerGeometries {
  torso: THREE.BufferGeometry;
  bellyPatch: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  nose: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  antlers: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildDeerGeometries(): DeerGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.54, rx: 0.11, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.89 },
      { z: -0.4, rx: 0.22, ryTop: 0.21, ryBottom: 0.19, offsetY: 0.89 },
      { z: -0.18, rx: 0.19, ryTop: 0.2, ryBottom: 0.17, offsetY: 0.89 },
      { z: 0.08, rx: 0.22, ryTop: 0.22, ryBottom: 0.22, offsetY: 0.88 },
      { z: 0.34, rx: 0.23, ryTop: 0.24, ryBottom: 0.24, offsetY: 0.9 },
      { z: 0.49, rx: 0.13, ryTop: 0.16, ryBottom: 0.14, offsetY: 0.94 },
    ],
    16,
  );

  const bellyPatch = buildZLoftedGeometry(
    [
      { z: -0.49, rx: 0.08, ryTop: 0.04, ryBottom: 0.09, offsetY: 0.78 },
      { z: -0.2, rx: 0.125, ryTop: 0.04, ryBottom: 0.12, offsetY: 0.77 },
      { z: 0.14, rx: 0.135, ryTop: 0.04, ryBottom: 0.13, offsetY: 0.76 },
      { z: 0.36, rx: 0.09, ryTop: 0.045, ryBottom: 0.1, offsetY: 0.8 },
    ],
    12,
  );

  // Head + Arched Neck built in headPivot space (pivot at 0, 0.95, 0.38)
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.02, -0.02),
      new THREE.Vector3(0, 0.16, 0.09),
      new THREE.Vector3(0, 0.38, 0.19),
    ],
    [0.145, 0.11, 0.092],
    [0.165, 0.125, 0.1],
    8,
    12,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.09, rx: 0.095, ryTop: 0.09, ryBottom: 0.085, offsetY: 0.41 },
      { z: 0.22, rx: 0.115, ryTop: 0.115, ryBottom: 0.1, offsetY: 0.42 },
      { z: 0.31, rx: 0.085, ryTop: 0.075, ryBottom: 0.072, offsetY: 0.39 },
      { z: 0.43, rx: 0.048, ryTop: 0.045, ryBottom: 0.042, offsetY: 0.365 },
      { z: 0.47, rx: 0.028, ryTop: 0.028, ryBottom: 0.025, offsetY: 0.36 },
    ],
    14,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.085, 0.49, 0.17),
      new THREE.Vector3(-0.15, 0.56, 0.14),
      new THREE.Vector3(-0.2, 0.62, 0.11),
    ],
    [0.028, 0.044, 0.008],
    [0.014, 0.018, 0.006],
    5,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.085, 0.49, 0.17),
      new THREE.Vector3(0.15, 0.56, 0.14),
      new THREE.Vector3(0.2, 0.62, 0.11),
    ],
    [0.028, 0.044, 0.008],
    [0.014, 0.018, 0.006],
    5,
    8,
  );
  const neckAndHead = mergeSubGeometries([neck, skull, earL, earR]);

  const nose = new THREE.SphereGeometry(0.028, 8, 6);
  nose.scale(1.15, 0.9, 1.0);
  nose.translate(0, 0.365, 0.472);

  const eyeL = new THREE.SphereGeometry(0.022, 7, 6);
  eyeL.translate(-0.086, 0.44, 0.285);
  const eyeR = new THREE.SphereGeometry(0.022, 7, 6);
  eyeR.translate(0.086, 0.44, 0.285);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const antlerParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    antlerParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.055, 0.51, 0.18),
          new THREE.Vector3(s * 0.14, 0.64, 0.14),
          new THREE.Vector3(s * 0.21, 0.78, 0.12),
          new THREE.Vector3(s * 0.19, 0.89, 0.17),
        ],
        [0.022, 0.018, 0.014, 0.006],
        [0.022, 0.018, 0.014, 0.006],
        7,
        7,
      ),
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.11, 0.6, 0.15),
          new THREE.Vector3(s * 0.15, 0.68, 0.23),
          new THREE.Vector3(s * 0.14, 0.74, 0.28),
        ],
        [0.014, 0.011, 0.005],
        [0.014, 0.011, 0.005],
        5,
        6,
      ),
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.18, 0.72, 0.13),
          new THREE.Vector3(s * 0.25, 0.8, 0.18),
          new THREE.Vector3(s * 0.27, 0.86, 0.22),
        ],
        [0.013, 0.01, 0.005],
        [0.013, 0.01, 0.005],
        5,
        6,
      ),
    );
  }
  const antlers = mergeSubGeometries(antlerParts);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.0, 0.0),
      new THREE.Vector3(0, -0.04, -0.08),
      new THREE.Vector3(0, -0.11, -0.14),
    ],
    [0.055, 0.042, 0.012],
    [0.042, 0.032, 0.01],
    5,
    8,
  );

  // Leg sockets at y = 0.78 -> total height 0.78
  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.75,
    upperRx: 0.072,
    upperRz: 0.086,
    midRx: 0.04,
    midRz: 0.044,
    ankleRx: 0.028,
    ankleRz: 0.03,
    hockOffsetZ: 0.015,
    pawForwardZ: 0.01,
    topExtension: 0.16,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.75,
    upperRx: 0.082,
    upperRz: 0.105,
    midRx: 0.044,
    midRz: 0.054,
    ankleRx: 0.028,
    ankleRz: 0.032,
    hockOffsetZ: -0.055,
    pawForwardZ: 0.01,
    topExtension: 0.16,
  });
  const hoof = buildSculptedHoofOrPaw(0.034, 0.06, 0.042, 0.032, -0.78);

  return { torso, bellyPatch, neckAndHead, nose, eyes, antlers, tail, frontLeg, hindLeg, hoof };
}

export interface RabbitGeometries {
  torso: THREE.BufferGeometry;
  belly: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  ears: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  foreLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
}

export function buildRabbitGeometries(): RabbitGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.22, rx: 0.09, ryTop: 0.09, ryBottom: 0.08, offsetY: 0.19 },
      { z: -0.1, rx: 0.165, ryTop: 0.165, ryBottom: 0.135, offsetY: 0.195 },
      { z: 0.06, rx: 0.148, ryTop: 0.145, ryBottom: 0.125, offsetY: 0.195 },
      { z: 0.18, rx: 0.115, ryTop: 0.12, ryBottom: 0.105, offsetY: 0.21 },
    ],
    14,
  );
  const belly = buildZLoftedGeometry(
    [
      { z: -0.14, rx: 0.072, ryTop: 0.028, ryBottom: 0.072, offsetY: 0.145 },
      { z: 0.03, rx: 0.082, ryTop: 0.032, ryBottom: 0.076, offsetY: 0.145 },
      { z: 0.15, rx: 0.068, ryTop: 0.04, ryBottom: 0.068, offsetY: 0.17 },
    ],
    10,
  );

  // Head pivot at (0, 0.25, 0.16)
  const head = buildZLoftedGeometry(
    [
      { z: -0.05, rx: 0.09, ryTop: 0.095, ryBottom: 0.085, offsetY: 0.03 },
      { z: 0.04, rx: 0.118, ryTop: 0.11, ryBottom: 0.095, offsetY: 0.04 },
      { z: 0.12, rx: 0.092, ryTop: 0.08, ryBottom: 0.072, offsetY: 0.032 },
      { z: 0.17, rx: 0.045, ryTop: 0.04, ryBottom: 0.038, offsetY: 0.025 },
    ],
    14,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.048, 0.12, -0.01),
      new THREE.Vector3(-0.072, 0.23, -0.04),
      new THREE.Vector3(-0.078, 0.34, -0.07),
    ],
    [0.028, 0.036, 0.012],
    [0.014, 0.016, 0.008],
    6,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.048, 0.12, -0.01),
      new THREE.Vector3(0.072, 0.23, -0.04),
      new THREE.Vector3(0.078, 0.34, -0.07),
    ],
    [0.028, 0.036, 0.012],
    [0.014, 0.016, 0.008],
    6,
    8,
  );
  const ears = mergeSubGeometries([earL, earR]);

  const nose = new THREE.SphereGeometry(0.018, 7, 6);
  nose.translate(0, 0.028, 0.175);
  const eyeL = new THREE.SphereGeometry(0.018, 7, 6);
  eyeL.translate(-0.088, 0.068, 0.095);
  const eyeR = new THREE.SphereGeometry(0.018, 7, 6);
  eyeR.translate(0.088, 0.068, 0.095);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  const tail = buildZLoftedGeometry(
    [
      { z: -0.09, rx: 0.03, ryTop: 0.03, ryBottom: 0.03, lobeAmp: 0.16, lobeFreq: 6 },
      { z: -0.03, rx: 0.068, ryTop: 0.07, ryBottom: 0.065, lobeAmp: 0.16, lobeFreq: 6 },
      { z: 0.03, rx: 0.055, ryTop: 0.055, ryBottom: 0.05 },
    ],
    12,
  );

  // Foreleg pivot at (±0.072, 0.14, 0.115) -> ground at y = -0.14
  const foreLeg = buildSculptedQuadrupedLeg({
    height: 0.14,
    upperRx: 0.035,
    upperRz: 0.04,
    midRx: 0.026,
    midRz: 0.028,
    ankleRx: 0.024,
    ankleRz: 0.034,
    pawForwardZ: 0.022,
    radialSegments: 8,
  });

  // Hindleg pivot at (±0.105, 0.15, -0.10) -> bent haunch + horizontal foot pad
  const thigh = buildLoftedGeometry(
    [
      { y: -0.1, rx: 0.042, rzFront: 0.06, rzBack: 0.05, offsetZ: -0.02 },
      { y: -0.04, rx: 0.058, rzFront: 0.082, rzBack: 0.075, offsetZ: -0.01 },
      { y: 0.04, rx: 0.055, rzFront: 0.078, rzBack: 0.072 },
    ],
    10,
  );
  const foot = buildZLoftedGeometry(
    [
      { z: -0.07, rx: 0.036, ryTop: 0.034, ryBottom: 0.016, offsetY: -0.132 },
      { z: 0.02, rx: 0.038, ryTop: 0.032, ryBottom: 0.018, offsetY: -0.132 },
      { z: 0.11, rx: 0.032, ryTop: 0.024, ryBottom: 0.016, offsetY: -0.134 },
    ],
    10,
  );
  const hindLeg = mergeSubGeometries([thigh, foot]);

  return { torso, belly, head, ears, noseAndEyes, tail, foreLeg, hindLeg };
}

export interface WolfGeometries {
  torso: THREE.BufferGeometry;
  ruff: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  snout: THREE.BufferGeometry;
  nose: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  paw: THREE.BufferGeometry;
}

export function buildWolfGeometries(): WolfGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.46, rx: 0.11, ryTop: 0.12, ryBottom: 0.1, offsetY: 0.56 },
      { z: -0.32, rx: 0.185, ryTop: 0.185, ryBottom: 0.165, offsetY: 0.56 },
      { z: -0.12, rx: 0.165, ryTop: 0.18, ryBottom: 0.145, offsetY: 0.57 },
      { z: 0.14, rx: 0.21, ryTop: 0.215, ryBottom: 0.22, offsetY: 0.57 },
      { z: 0.34, rx: 0.19, ryTop: 0.21, ryBottom: 0.2, offsetY: 0.59 },
      { z: 0.44, rx: 0.125, ryTop: 0.14, ryBottom: 0.125, offsetY: 0.62 },
    ],
    16,
  );

  const ruff = buildZLoftedGeometry(
    [
      { z: 0.2, rx: 0.214, ryTop: 0.218, ryBottom: 0.215, offsetY: 0.59, lobeAmp: 0.032, lobeFreq: 7 },
      { z: 0.31, rx: 0.218, ryTop: 0.228, ryBottom: 0.222, offsetY: 0.61, lobeAmp: 0.038, lobeFreq: 7 },
      { z: 0.41, rx: 0.158, ryTop: 0.17, ryBottom: 0.16, offsetY: 0.64, lobeAmp: 0.03, lobeFreq: 7 },
    ],
    16,
  );

  // Head pivot at (0, 0.66, 0.35)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.135, ryTop: 0.135, ryBottom: 0.12, offsetY: 0.05 },
      { z: 0.1, rx: 0.155, ryTop: 0.145, ryBottom: 0.125, offsetY: 0.075 },
      { z: 0.19, rx: 0.115, ryTop: 0.11, ryBottom: 0.095, offsetY: 0.07 },
      { z: 0.24, rx: 0.08, ryTop: 0.075, ryBottom: 0.07, offsetY: 0.055 },
    ],
    14,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.078, 0.18, 0.06),
      new THREE.Vector3(-0.096, 0.25, 0.065),
      new THREE.Vector3(-0.105, 0.315, 0.07),
    ],
    [0.038, 0.028, 0.007],
    [0.02, 0.015, 0.005],
    5,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.078, 0.18, 0.06),
      new THREE.Vector3(0.096, 0.25, 0.065),
      new THREE.Vector3(0.105, 0.315, 0.07),
    ],
    [0.038, 0.028, 0.007],
    [0.02, 0.015, 0.005],
    5,
    8,
  );
  const head = mergeSubGeometries([skull, earL, earR]);

  const snout = buildZLoftedGeometry(
    [
      { z: 0.17, rx: 0.085, ryTop: 0.072, ryBottom: 0.068, offsetY: 0.05 },
      { z: 0.28, rx: 0.06, ryTop: 0.055, ryBottom: 0.05, offsetY: 0.045 },
      { z: 0.37, rx: 0.036, ryTop: 0.034, ryBottom: 0.03, offsetY: 0.042 },
    ],
    12,
  );

  const nose = new THREE.SphereGeometry(0.028, 7, 6);
  nose.scale(1.1, 0.85, 0.9);
  nose.translate(0, 0.052, 0.376);

  const eyeL = new THREE.SphereGeometry(0.021, 7, 6);
  eyeL.translate(-0.068, 0.115, 0.205);
  const eyeR = new THREE.SphereGeometry(0.021, 7, 6);
  eyeR.translate(0.068, 0.115, 0.205);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.09, -0.15),
      new THREE.Vector3(0, -0.22, -0.29),
      new THREE.Vector3(0, -0.31, -0.4),
    ],
    [0.058, 0.072, 0.054, 0.016],
    [0.056, 0.068, 0.05, 0.016],
    7,
    10,
  );

  // Leg sockets at y = 0.48
  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.45,
    upperRx: 0.068,
    upperRz: 0.075,
    midRx: 0.044,
    midRz: 0.046,
    ankleRx: 0.034,
    ankleRz: 0.038,
    hockOffsetZ: 0.01,
    pawForwardZ: 0.025,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.45,
    upperRx: 0.076,
    upperRz: 0.096,
    midRx: 0.048,
    midRz: 0.056,
    ankleRx: 0.034,
    ankleRz: 0.038,
    hockOffsetZ: -0.05,
    pawForwardZ: 0.025,
  });
  const paw = buildSculptedHoofOrPaw(0.044, 0.045, 0.065, 0.036, -0.48);

  return { torso, ruff, head, snout, nose, eyes, tail, frontLeg, hindLeg, paw };
}

export interface DogGeometries {
  torso: THREE.BufferGeometry;
  chestMark: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  ears: THREE.BufferGeometry;
  snout: THREE.BufferGeometry;
  nose: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  paw: THREE.BufferGeometry;
  collarBand: THREE.BufferGeometry;
  collarTag: THREE.BufferGeometry;
}

export function buildDogGeometries(): DogGeometries {
  // Athletic domestic canine torso (deep ribcage, tucked waist, rounded hindquarters)
  const torso = buildZLoftedGeometry(
    [
      { z: -0.37, rx: 0.105, ryTop: 0.11, ryBottom: 0.095, offsetY: 0.50 },
      { z: -0.24, rx: 0.165, ryTop: 0.165, ryBottom: 0.14, offsetY: 0.50 },
      { z: -0.06, rx: 0.15, ryTop: 0.165, ryBottom: 0.125, offsetY: 0.51 },
      { z: 0.14, rx: 0.185, ryTop: 0.19, ryBottom: 0.195, offsetY: 0.51 },
      { z: 0.30, rx: 0.165, ryTop: 0.185, ryBottom: 0.175, offsetY: 0.53 },
      { z: 0.39, rx: 0.11, ryTop: 0.13, ryBottom: 0.11, offsetY: 0.56 },
    ],
    16,
  );

  const chestMark = buildZLoftedGeometry(
    [
      { z: 0.12, rx: 0.11, ryTop: 0.04, ryBottom: 0.115, offsetY: 0.43 },
      { z: 0.28, rx: 0.125, ryTop: 0.06, ryBottom: 0.125, offsetY: 0.46 },
      { z: 0.38, rx: 0.09, ryTop: 0.08, ryBottom: 0.095, offsetY: 0.51 },
    ],
    14,
  );

  // Head pivot at (0, 0.58, 0.31)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.115, ryTop: 0.115, ryBottom: 0.105, offsetY: 0.045 },
      { z: 0.09, rx: 0.138, ryTop: 0.135, ryBottom: 0.115, offsetY: 0.07 },
      { z: 0.17, rx: 0.105, ryTop: 0.105, ryBottom: 0.09, offsetY: 0.068 },
      { z: 0.21, rx: 0.075, ryTop: 0.07, ryBottom: 0.065, offsetY: 0.055 },
    ],
    14,
  );
  // Expressive semi-perky shepherd/hound ears angled slightly outward & forward
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.075, 0.165, 0.055),
      new THREE.Vector3(-0.105, 0.235, 0.07),
      new THREE.Vector3(-0.115, 0.285, 0.095),
    ],
    [0.034, 0.028, 0.008],
    [0.018, 0.014, 0.005],
    5,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.075, 0.165, 0.055),
      new THREE.Vector3(0.105, 0.235, 0.07),
      new THREE.Vector3(0.115, 0.285, 0.095),
    ],
    [0.034, 0.028, 0.008],
    [0.018, 0.014, 0.005],
    5,
    8,
  );
  const ears = mergeSubGeometries([earL, earR]);
  const head = skull;

  const snout = buildZLoftedGeometry(
    [
      { z: 0.15, rx: 0.076, ryTop: 0.064, ryBottom: 0.06, offsetY: 0.048 },
      { z: 0.24, rx: 0.056, ryTop: 0.05, ryBottom: 0.046, offsetY: 0.042 },
      { z: 0.315, rx: 0.036, ryTop: 0.034, ryBottom: 0.03, offsetY: 0.04 },
    ],
    12,
  );

  const nose = new THREE.SphereGeometry(0.026, 8, 6);
  nose.scale(1.15, 0.88, 0.92);
  nose.translate(0, 0.05, 0.322);

  const eyeL = new THREE.SphereGeometry(0.02, 7, 6);
  eyeL.translate(-0.062, 0.108, 0.18);
  const eyeR = new THREE.SphereGeometry(0.02, 7, 6);
  eyeR.translate(0.062, 0.108, 0.18);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  // Upward-curving friendly wagging canine tail (pivot at (0, 0.54, -0.36))
  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.065, -0.11),
      new THREE.Vector3(0, 0.165, -0.19),
      new THREE.Vector3(0, 0.26, -0.20),
    ],
    [0.044, 0.048, 0.036, 0.013],
    [0.042, 0.044, 0.032, 0.012],
    6,
    9,
  );

  // Leg sockets at y = 0.42
  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.39,
    upperRx: 0.058,
    upperRz: 0.064,
    midRx: 0.038,
    midRz: 0.04,
    ankleRx: 0.03,
    ankleRz: 0.034,
    hockOffsetZ: 0.008,
    pawForwardZ: 0.022,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.39,
    upperRx: 0.066,
    upperRz: 0.084,
    midRx: 0.042,
    midRz: 0.048,
    ankleRx: 0.03,
    ankleRz: 0.034,
    hockOffsetZ: -0.044,
    pawForwardZ: 0.022,
  });
  const paw = buildSculptedHoofOrPaw(0.04, 0.04, 0.058, 0.032, -0.42);

  // Fitted tamed collar + brass tag at base of neck
  const collarBand = new THREE.TorusGeometry(0.125, 0.02, 8, 16);
  collarBand.scale(0.95, 1.08, 1.0);
  collarBand.rotateX(0.28);
  collarBand.translate(0, 0.565, 0.345);

  const collarTag = new THREE.CylinderGeometry(0.024, 0.024, 0.01, 10);
  collarTag.rotateX(Math.PI * 0.5);
  collarTag.translate(0, 0.445, 0.415);

  return {
    torso,
    chestMark,
    head,
    ears,
    snout,
    nose,
    eyes,
    tail,
    frontLeg,
    hindLeg,
    paw,
    collarBand,
    collarTag,
  };
}

export interface BearGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  snout: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  claws: THREE.BufferGeometry;
}

export function buildBearGeometries(): BearGeometries {
  // Continuous shoulder hump + deep barrel body + heavy hindquarters
  const torso = buildZLoftedGeometry(
    [
      { z: -0.7, rx: 0.24, ryTop: 0.24, ryBottom: 0.22, offsetY: 0.78 },
      { z: -0.48, rx: 0.41, ryTop: 0.4, ryBottom: 0.37, offsetY: 0.78 },
      { z: -0.15, rx: 0.43, ryTop: 0.42, ryBottom: 0.41, offsetY: 0.77 },
      { z: 0.22, rx: 0.42, ryTop: 0.51, ryBottom: 0.4, offsetY: 0.79 },
      { z: 0.5, rx: 0.36, ryTop: 0.42, ryBottom: 0.36, offsetY: 0.81 },
      { z: 0.65, rx: 0.23, ryTop: 0.28, ryBottom: 0.24, offsetY: 0.83 },
    ],
    18,
  );

  // Head pivot at (0, 0.86, 0.54)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.24, ryTop: 0.24, ryBottom: 0.22, offsetY: 0.04 },
      { z: 0.14, rx: 0.285, ryTop: 0.26, ryBottom: 0.235, offsetY: 0.05 },
      { z: 0.27, rx: 0.22, ryTop: 0.2, ryBottom: 0.19, offsetY: 0.035 },
      { z: 0.34, rx: 0.14, ryTop: 0.12, ryBottom: 0.12, offsetY: 0.01 },
    ],
    16,
  );
  const earL = new THREE.SphereGeometry(0.088, 10, 8);
  earL.scale(0.95, 1.0, 0.65);
  earL.translate(-0.2, 0.26, 0.09);
  const earR = new THREE.SphereGeometry(0.088, 10, 8);
  earR.scale(0.95, 1.0, 0.65);
  earR.translate(0.2, 0.26, 0.09);
  const head = mergeSubGeometries([skull, earL, earR]);

  const snout = buildZLoftedGeometry(
    [
      { z: 0.26, rx: 0.145, ryTop: 0.115, ryBottom: 0.11, offsetY: -0.01 },
      { z: 0.42, rx: 0.115, ryTop: 0.095, ryBottom: 0.09, offsetY: -0.015 },
      { z: 0.49, rx: 0.075, ryTop: 0.065, ryBottom: 0.06, offsetY: -0.015 },
    ],
    12,
  );

  const nose = new THREE.SphereGeometry(0.052, 8, 7);
  nose.scale(1.15, 0.85, 0.85);
  nose.translate(0, 0.018, 0.495);
  const eyeL = new THREE.SphereGeometry(0.028, 7, 6);
  eyeL.translate(-0.12, 0.115, 0.32);
  const eyeR = new THREE.SphereGeometry(0.028, 7, 6);
  eyeR.translate(0.12, 0.115, 0.32);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  const tail = new THREE.SphereGeometry(0.105, 9, 8);
  tail.scale(0.95, 0.9, 1.1);

  // Leg sockets at y = 0.56
  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.55,
    upperRx: 0.145,
    upperRz: 0.16,
    midRx: 0.118,
    midRz: 0.125,
    ankleRx: 0.112,
    ankleRz: 0.135,
    hockOffsetZ: 0.01,
    pawForwardZ: 0.04,
    topExtension: 0.19,
    radialSegments: 12,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.55,
    upperRx: 0.155,
    upperRz: 0.175,
    midRx: 0.122,
    midRz: 0.135,
    ankleRx: 0.114,
    ankleRz: 0.14,
    hockOffsetZ: -0.04,
    pawForwardZ: 0.04,
    topExtension: 0.19,
    radialSegments: 12,
  });
  const clawParts: THREE.BufferGeometry[] = [];
  for (const cx of [-0.06, -0.02, 0.02, 0.06]) {
    const c = new THREE.ConeGeometry(0.014, 0.05, 5);
    c.rotateX(Math.PI * 0.46);
    c.translate(cx, -0.54, 0.14);
    clawParts.push(c);
  }
  const claws = mergeSubGeometries(clawParts);

  return { torso, head, snout, noseAndEyes, tail, frontLeg, hindLeg, claws };
}

export interface BirdGeometries {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  beak: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildAvianWing(side: -1 | 1): THREE.BufferGeometry {
  // Cambered airfoil wing extending outward along side * X from shoulder (0,0,0) to tip
  const wingSpanPts = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.085, 0.014, -0.015),
    new THREE.Vector3(side * 0.175, 0.008, -0.042),
    new THREE.Vector3(side * 0.26, -0.004, -0.072),
  ];
  return buildSweptLockGeometry(
    wingSpanPts,
    [0.062, 0.068, 0.048, 0.014],
    [0.015, 0.013, 0.009, 0.004],
    7,
    8,
  );
}

export function buildBirdGeometries(): BirdGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.17, rx: 0.028, ryTop: 0.028, ryBottom: 0.025, offsetY: 0.165 },
      { z: -0.08, rx: 0.085, ryTop: 0.078, ryBottom: 0.072, offsetY: 0.165 },
      { z: 0.03, rx: 0.102, ryTop: 0.095, ryBottom: 0.102, offsetY: 0.165 },
      { z: 0.12, rx: 0.072, ryTop: 0.075, ryBottom: 0.078, offsetY: 0.185 },
      { z: 0.16, rx: 0.032, ryTop: 0.035, ryBottom: 0.035, offsetY: 0.21 },
    ],
    14,
  );

  // Head pivot at (0, 0.23, 0.11)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.03, rx: 0.062, ryTop: 0.064, ryBottom: 0.058, offsetY: 0.025 },
      { z: 0.04, rx: 0.076, ryTop: 0.074, ryBottom: 0.068, offsetY: 0.036 },
      { z: 0.1, rx: 0.048, ryTop: 0.048, ryBottom: 0.045, offsetY: 0.032 },
    ],
    12,
  );
  const crest = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.095, 0.04),
      new THREE.Vector3(0, 0.125, -0.015),
      new THREE.Vector3(0, 0.135, -0.055),
    ],
    [0.022, 0.016, 0.005],
    [0.012, 0.01, 0.004],
    4,
    6,
  );
  const head = mergeSubGeometries([skull, crest]);

  const beak = buildZLoftedGeometry(
    [
      { z: 0.09, rx: 0.026, ryTop: 0.024, ryBottom: 0.02, offsetY: 0.026 },
      { z: 0.145, rx: 0.016, ryTop: 0.014, ryBottom: 0.011, offsetY: 0.024 },
      { z: 0.195, rx: 0.004, ryTop: 0.004, ryBottom: 0.003, offsetY: 0.02 },
    ],
    8,
  );

  const eyeL = new THREE.SphereGeometry(0.014, 6, 5);
  eyeL.translate(-0.058, 0.052, 0.068);
  const eyeR = new THREE.SphereGeometry(0.014, 6, 5);
  eyeR.translate(0.058, 0.052, 0.068);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const wingL = buildAvianWing(-1);
  const wingR = buildAvianWing(1);

  const feather1 = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.015, -0.11), new THREE.Vector3(0, 0.025, -0.2)],
    [0.026, 0.034, 0.018],
    [0.008, 0.006, 0.004],
    4,
    6,
  );
  const feather2 = buildSweptLockGeometry(
    [new THREE.Vector3(-0.01, 0, 0), new THREE.Vector3(-0.04, 0.012, -0.1), new THREE.Vector3(-0.065, 0.02, -0.18)],
    [0.022, 0.028, 0.014],
    [0.007, 0.005, 0.003],
    4,
    6,
  );
  const feather3 = buildSweptLockGeometry(
    [new THREE.Vector3(0.01, 0, 0), new THREE.Vector3(0.04, 0.012, -0.1), new THREE.Vector3(0.065, 0.02, -0.18)],
    [0.022, 0.028, 0.014],
    [0.007, 0.005, 0.003],
    4,
    6,
  );
  const tail = mergeSubGeometries([feather1, feather2, feather3]);

  // Bird leg pivot at (±0.036, 0.1, 0)
  const shank = new THREE.CylinderGeometry(0.01, 0.008, 0.095, 6);
  shank.translate(0, -0.048, 0);
  const toe1 = new THREE.CylinderGeometry(0.005, 0.004, 0.048, 5);
  toe1.rotateX(Math.PI * 0.5);
  toe1.translate(0, -0.095, 0.02);
  const toe2 = new THREE.CylinderGeometry(0.005, 0.004, 0.042, 5);
  toe2.rotateX(Math.PI * 0.5);
  toe2.rotateY(0.45);
  toe2.translate(-0.01, -0.095, 0.018);
  const toe3 = new THREE.CylinderGeometry(0.005, 0.004, 0.042, 5);
  toe3.rotateX(Math.PI * 0.5);
  toe3.rotateY(-0.45);
  toe3.translate(0.01, -0.095, 0.018);
  const leg = mergeSubGeometries([shank, toe1, toe2, toe3]);

  return { body, head, beak, eyes, wingL, wingR, tail, leg };
}

export interface CowGeometries {
  torso: THREE.BufferGeometry;
  udder: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  muzzle: THREE.BufferGeometry;
  horns: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  tailSwitch: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildCowGeometries(): CowGeometries {
  // Contoured cattle torso: rump -> barrel ribcage -> deep chest/brisket -> withers (ZERO boxes!)
  const torso = buildZLoftedGeometry(
    [
      { z: -0.68, rx: 0.19, ryTop: 0.2, ryBottom: 0.18, offsetY: 0.94, squircle: 2.3 },
      { z: -0.48, rx: 0.34, ryTop: 0.31, ryBottom: 0.31, offsetY: 0.92, squircle: 2.3 },
      { z: -0.1, rx: 0.36, ryTop: 0.31, ryBottom: 0.35, offsetY: 0.91, squircle: 2.3 },
      { z: 0.28, rx: 0.34, ryTop: 0.34, ryBottom: 0.36, offsetY: 0.92, squircle: 2.2 },
      { z: 0.54, rx: 0.28, ryTop: 0.33, ryBottom: 0.32, offsetY: 0.95, squircle: 2.1 },
      { z: 0.68, rx: 0.17, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.99 },
    ],
    18,
  );

  const udderMain = new THREE.SphereGeometry(0.145, 10, 8);
  udderMain.scale(1.1, 0.85, 1.2);
  udderMain.translate(0, 0.58, -0.28);
  const teatParts: THREE.BufferGeometry[] = [udderMain];
  for (const [tx, tz] of [
    [-0.048, -0.22],
    [0.048, -0.22],
    [-0.045, -0.33],
    [0.045, -0.33],
  ]) {
    const t = new THREE.CylinderGeometry(0.015, 0.01, 0.065, 6);
    t.translate(tx, 0.45, tz);
    teatParts.push(t);
  }
  const udder = mergeSubGeometries(teatParts);

  // Head pivot at (0, 1.02, 0.58)
  const neckAndSkull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.175, ryTop: 0.19, ryBottom: 0.2, offsetY: -0.02 },
      { z: 0.13, rx: 0.185, ryTop: 0.18, ryBottom: 0.17, offsetY: 0.02, squircle: 2.3 },
      { z: 0.27, rx: 0.18, ryTop: 0.17, ryBottom: 0.15, offsetY: 0.02, squircle: 2.3 },
      { z: 0.4, rx: 0.145, ryTop: 0.13, ryBottom: 0.125, offsetY: -0.02, squircle: 2.2 },
    ],
    14,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.155, 0.09, 0.19),
      new THREE.Vector3(-0.24, 0.055, 0.19),
      new THREE.Vector3(-0.295, 0.02, 0.21),
    ],
    [0.042, 0.054, 0.014],
    [0.016, 0.018, 0.008],
    5,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.155, 0.09, 0.19),
      new THREE.Vector3(0.24, 0.055, 0.19),
      new THREE.Vector3(0.295, 0.02, 0.21),
    ],
    [0.042, 0.054, 0.014],
    [0.016, 0.018, 0.008],
    5,
    8,
  );
  const head = mergeSubGeometries([neckAndSkull, earL, earR]);

  const muzzle = buildZLoftedGeometry(
    [
      { z: 0.37, rx: 0.148, ryTop: 0.115, ryBottom: 0.11, offsetY: -0.035, squircle: 2.3 },
      { z: 0.49, rx: 0.132, ryTop: 0.098, ryBottom: 0.098, offsetY: -0.048, squircle: 2.4 },
      { z: 0.53, rx: 0.095, ryTop: 0.075, ryBottom: 0.075, offsetY: -0.052, squircle: 2.3 },
    ],
    14,
  );

  const hornL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.13, 0.16, 0.18),
      new THREE.Vector3(-0.22, 0.22, 0.21),
      new THREE.Vector3(-0.26, 0.31, 0.26),
    ],
    [0.036, 0.026, 0.009],
    [0.036, 0.026, 0.009],
    5,
    8,
  );
  const hornR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.13, 0.16, 0.18),
      new THREE.Vector3(0.22, 0.22, 0.21),
      new THREE.Vector3(0.26, 0.31, 0.26),
    ],
    [0.036, 0.026, 0.009],
    [0.036, 0.026, 0.009],
    5,
    8,
  );
  const horns = mergeSubGeometries([hornL, hornR]);

  const eyeL = new THREE.SphereGeometry(0.026, 7, 6);
  eyeL.translate(-0.165, 0.065, 0.305);
  const eyeR = new THREE.SphereGeometry(0.026, 7, 6);
  eyeR.translate(0.165, 0.065, 0.305);
  const nosL = new THREE.SphereGeometry(0.02, 6, 5);
  nosL.translate(-0.062, -0.048, 0.525);
  const nosR = new THREE.SphereGeometry(0.02, 6, 5);
  nosR.translate(0.062, -0.048, 0.525);
  const eyes = mergeSubGeometries([eyeL, eyeR, nosL, nosR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.18, -0.06),
      new THREE.Vector3(0, -0.4, -0.08),
    ],
    [0.028, 0.022, 0.018],
    [0.028, 0.022, 0.018],
    6,
    8,
  );
  const tailSwitch = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.38, -0.08),
      new THREE.Vector3(0, -0.47, -0.085),
      new THREE.Vector3(0, -0.56, -0.08),
    ],
    [0.022, 0.045, 0.012],
    [0.022, 0.045, 0.012],
    5,
    8,
  );

  // Leg sockets at y = 0.64 (deep upper socket blend into rounded barrel)
  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.6,
    upperRx: 0.09,
    upperRz: 0.11,
    midRx: 0.064,
    midRz: 0.072,
    ankleRx: 0.056,
    ankleRz: 0.06,
    hockOffsetZ: 0.01,
    pawForwardZ: 0.015,
    topExtension: 0.22,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.6,
    upperRx: 0.098,
    upperRz: 0.125,
    midRx: 0.066,
    midRz: 0.08,
    ankleRx: 0.056,
    ankleRz: 0.062,
    hockOffsetZ: -0.04,
    pawForwardZ: 0.015,
    topExtension: 0.22,
  });
  const hoof = buildSculptedHoofOrPaw(0.064, 0.07, 0.078, 0.058, -0.64);

  return { torso, udder, head, muzzle, horns, eyes, tail, tailSwitch, frontLeg, hindLeg, hoof };
}

export interface SheepGeometries {
  fleece: THREE.BufferGeometry;
  woolCap: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildSheepGeometries(): SheepGeometries {
  const mainWool = buildZLoftedGeometry(
    [
      { z: -0.52, rx: 0.22, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.64, lobeAmp: 0.08, lobeFreq: 7 },
      { z: -0.32, rx: 0.37, ryTop: 0.35, ryBottom: 0.33, offsetY: 0.64, lobeAmp: 0.085, lobeFreq: 7 },
      { z: 0.0, rx: 0.39, ryTop: 0.36, ryBottom: 0.34, offsetY: 0.64, lobeAmp: 0.085, lobeFreq: 7 },
      { z: 0.3, rx: 0.35, ryTop: 0.33, ryBottom: 0.31, offsetY: 0.65, lobeAmp: 0.075, lobeFreq: 7 },
      { z: 0.42, rx: 0.21, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.66, lobeAmp: 0.06, lobeFreq: 6 },
    ],
    18,
  );
  const chestPuff = new THREE.SphereGeometry(0.185, 10, 8);
  chestPuff.scale(1.05, 1.0, 0.9);
  chestPuff.translate(0, 0.62, 0.3);
  const fleece = mergeSubGeometries([mainWool, chestPuff]);

  // Head pivot at (0, 0.73, 0.47): neck collar blends cleanly out of wool into clear open ovine face
  const skull = buildZLoftedGeometry(
    [
      { z: -0.07, rx: 0.12, ryTop: 0.125, ryBottom: 0.115, offsetY: -0.02 },
      { z: 0.04, rx: 0.132, ryTop: 0.135, ryBottom: 0.12, offsetY: 0.005 },
      { z: 0.14, rx: 0.142, ryTop: 0.138, ryBottom: 0.115, offsetY: 0.01 },
      { z: 0.25, rx: 0.102, ryTop: 0.095, ryBottom: 0.09, offsetY: -0.015 },
      { z: 0.33, rx: 0.068, ryTop: 0.062, ryBottom: 0.06, offsetY: -0.032 },
    ],
    14,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.125, 0.055, 0.09),
      new THREE.Vector3(-0.205, 0.02, 0.08),
      new THREE.Vector3(-0.245, -0.025, 0.075),
    ],
    [0.036, 0.042, 0.011],
    [0.014, 0.015, 0.007],
    5,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.125, 0.055, 0.09),
      new THREE.Vector3(0.205, 0.02, 0.08),
      new THREE.Vector3(0.245, -0.025, 0.075),
    ],
    [0.036, 0.042, 0.011],
    [0.014, 0.015, 0.007],
    5,
    8,
  );
  const head = mergeSubGeometries([skull, earL, earR]);

  const crownA = new THREE.SphereGeometry(0.095, 9, 7);
  crownA.scale(1.12, 0.62, 0.95);
  crownA.translate(0, 0.132, 0.06);
  const crownB = new THREE.SphereGeometry(0.068, 8, 6);
  crownB.scale(1.05, 0.58, 0.85);
  crownB.translate(0, 0.122, 0.12);
  const woolCap = mergeSubGeometries([crownA, crownB]);

  const eyeL = new THREE.SphereGeometry(0.021, 6, 5);
  eyeL.translate(-0.118, 0.036, 0.185);
  const eyeR = new THREE.SphereGeometry(0.021, 6, 5);
  eyeR.translate(0.118, 0.036, 0.185);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = new THREE.SphereGeometry(0.105, 10, 8);
  tail.scale(0.95, 1.15, 1.1);
  tail.translate(0, -0.02, -0.04);

  // Leg sockets at y = 0.42
  const leg = buildSculptedQuadrupedLeg({
    height: 0.39,
    upperRx: 0.058,
    upperRz: 0.066,
    midRx: 0.042,
    midRz: 0.044,
    ankleRx: 0.036,
    ankleRz: 0.038,
    hockOffsetZ: 0,
    pawForwardZ: 0.01,
    topExtension: 0.16,
  });
  const hoof = buildSculptedHoofOrPaw(0.04, 0.05, 0.048, 0.038, -0.42);

  return { fleece, woolCap, head, eyes, tail, leg, hoof };
}

export interface ChickenGeometries {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  combAndWattles: THREE.BufferGeometry;
  beak: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildChickenGeometries(): ChickenGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.2, rx: 0.075, ryTop: 0.095, ryBottom: 0.07, offsetY: 0.27 },
      { z: -0.08, rx: 0.145, ryTop: 0.145, ryBottom: 0.135, offsetY: 0.25 },
      { z: 0.06, rx: 0.155, ryTop: 0.135, ryBottom: 0.145, offsetY: 0.25 },
      { z: 0.18, rx: 0.115, ryTop: 0.12, ryBottom: 0.12, offsetY: 0.28 },
      { z: 0.22, rx: 0.07, ryTop: 0.08, ryBottom: 0.075, offsetY: 0.32 },
    ],
    14,
  );

  // Head pivot at (0, 0.34, 0.15): multi-ring rounded cranium & neck blend
  const head = buildLoftedGeometry(
    [
      { y: -0.025, rx: 0.07, rzFront: 0.072, rzBack: 0.066, offsetZ: 0.012 },
      { y: 0.022, rx: 0.08, rzFront: 0.082, rzBack: 0.076, offsetZ: 0.024 },
      { y: 0.065, rx: 0.082, rzFront: 0.084, rzBack: 0.078, offsetZ: 0.032 },
      { y: 0.102, rx: 0.07, rzFront: 0.07, rzBack: 0.066, offsetZ: 0.032 },
      { y: 0.132, rx: 0.044, rzFront: 0.044, rzBack: 0.042, offsetZ: 0.028 },
    ],
    14,
  );

  // Scalloped red comb (4 lobes) + twin chin wattles
  const combParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const lobe = new THREE.SphereGeometry(0.026 - i * 0.002, 7, 6);
    lobe.scale(0.65, 1.35, 0.95);
    lobe.translate(0, 0.148 - i * 0.005, 0.06 - i * 0.028);
    combParts.push(lobe);
  }
  const wL = new THREE.SphereGeometry(0.022, 6, 5);
  wL.scale(0.7, 1.35, 0.8);
  wL.translate(-0.02, -0.005, 0.095);
  const wR = new THREE.SphereGeometry(0.022, 6, 5);
  wR.scale(0.7, 1.35, 0.8);
  wR.translate(0.02, -0.005, 0.095);
  combParts.push(wL, wR);
  const combAndWattles = mergeSubGeometries(combParts);

  const beak = buildZLoftedGeometry(
    [
      { z: 0.095, rx: 0.028, ryTop: 0.026, ryBottom: 0.02, offsetY: 0.052 },
      { z: 0.145, rx: 0.016, ryTop: 0.014, ryBottom: 0.01, offsetY: 0.046 },
      { z: 0.185, rx: 0.004, ryTop: 0.004, ryBottom: 0.003, offsetY: 0.038 },
    ],
    8,
  );

  const eyeL = new THREE.SphereGeometry(0.015, 6, 5);
  eyeL.translate(-0.066, 0.082, 0.065);
  const eyeR = new THREE.SphereGeometry(0.015, 6, 5);
  eyeR.translate(0.066, 0.082, 0.065);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const buildChickenWing = (side: -1 | 1) =>
    buildZLoftedGeometry(
      [
        { z: -0.11, rx: 0.014, ryTop: 0.022, ryBottom: 0.022, offsetX: side * 0.01 },
        { z: -0.02, rx: 0.03, ryTop: 0.068, ryBottom: 0.065, offsetX: side * 0.02 },
        { z: 0.08, rx: 0.024, ryTop: 0.055, ryBottom: 0.052, offsetX: side * 0.015 },
      ],
      10,
    );
  const wingL = buildChickenWing(-1);
  const wingR = buildChickenWing(1);

  const tailFeathers: THREE.BufferGeometry[] = [];
  for (const [ox, angY, h, zEnd] of [
    [0, 0, 0.18, -0.15],
    [-0.025, 0.25, 0.15, -0.13],
    [0.025, -0.25, 0.15, -0.13],
    [-0.045, 0.45, 0.11, -0.11],
    [0.045, -0.45, 0.11, -0.11],
  ] as Array<[number, number, number, number]>) {
    const f = buildSweptLockGeometry(
      [
        new THREE.Vector3(ox * 0.4, 0, 0),
        new THREE.Vector3(ox * 0.8, h * 0.6, zEnd * 0.65),
        new THREE.Vector3(ox, h, zEnd),
      ],
      [0.024, 0.032, 0.012],
      [0.01, 0.008, 0.004],
      4,
      6,
    );
    f.rotateY(angY * 0.2);
    tailFeathers.push(f);
  }
  const tail = mergeSubGeometries(tailFeathers);

  // Feathered upper drumstick thigh cuff blending smoothly out of belly
  const thigh = buildLoftedGeometry(
    [
      { y: -0.048, rx: 0.026, rzFront: 0.026, rzBack: 0.026 },
      { y: -0.005, rx: 0.044, rzFront: 0.048, rzBack: 0.046 },
      { y: 0.07, rx: 0.048, rzFront: 0.052, rzBack: 0.05 },
    ],
    10,
    { capBottom: true, capTop: true },
  );

  // Leg pivot at (±0.055, 0.14, 0) -> ground at y = -0.14
  const shank = new THREE.CylinderGeometry(0.014, 0.011, 0.105, 6);
  shank.translate(0, -0.083, 0);
  const toeC = new THREE.CylinderGeometry(0.007, 0.005, 0.06, 5);
  toeC.rotateX(Math.PI * 0.5);
  toeC.translate(0, -0.135, 0.028);
  const toeL = new THREE.CylinderGeometry(0.006, 0.004, 0.052, 5);
  toeL.rotateX(Math.PI * 0.5);
  toeL.rotateY(0.45);
  toeL.translate(-0.015, -0.135, 0.024);
  const toeR = new THREE.CylinderGeometry(0.006, 0.004, 0.052, 5);
  toeR.rotateX(Math.PI * 0.5);
  toeR.rotateY(-0.45);
  toeR.translate(0.015, -0.135, 0.024);
  const toeB = new THREE.CylinderGeometry(0.006, 0.004, 0.032, 5);
  toeB.rotateX(Math.PI * 0.5);
  toeB.translate(0, -0.135, -0.015);
  const leg = mergeSubGeometries([shank, toeC, toeL, toeR, toeB]);

  return { body, head, combAndWattles, beak, eyes, wingL, wingR, tail, thigh, leg };
}

export interface GoatGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  beard: THREE.BufferGeometry;
  horns: THREE.BufferGeometry;
  ibexHorns: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildGoatGeometries(): GoatGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.44, rx: 0.12, ryTop: 0.13, ryBottom: 0.12, offsetY: 0.58 },
      { z: -0.26, rx: 0.21, ryTop: 0.21, ryBottom: 0.19, offsetY: 0.58 },
      { z: 0.0, rx: 0.2, ryTop: 0.2, ryBottom: 0.2, offsetY: 0.58 },
      { z: 0.28, rx: 0.21, ryTop: 0.22, ryBottom: 0.21, offsetY: 0.59 },
      { z: 0.42, rx: 0.13, ryTop: 0.16, ryBottom: 0.14, offsetY: 0.62 },
    ],
    14,
  );

  // Head pivot at (0, 0.72, 0.36)
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.03, -0.02),
      new THREE.Vector3(0, 0.1, 0.05),
      new THREE.Vector3(0, 0.22, 0.11),
    ],
    [0.12, 0.095, 0.082],
    [0.13, 0.105, 0.088],
    6,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.05, rx: 0.088, ryTop: 0.092, ryBottom: 0.082, offsetY: 0.23 },
      { z: 0.16, rx: 0.1, ryTop: 0.098, ryBottom: 0.085, offsetY: 0.225 },
      { z: 0.27, rx: 0.068, ryTop: 0.062, ryBottom: 0.06, offsetY: 0.195 },
      { z: 0.34, rx: 0.045, ryTop: 0.044, ryBottom: 0.042, offsetY: 0.185 },
    ],
    12,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.085, 0.26, 0.12),
      new THREE.Vector3(-0.155, 0.275, 0.12),
      new THREE.Vector3(-0.2, 0.265, 0.12),
    ],
    [0.026, 0.032, 0.01],
    [0.012, 0.014, 0.006],
    4,
    7,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.085, 0.26, 0.12),
      new THREE.Vector3(0.155, 0.275, 0.12),
      new THREE.Vector3(0.2, 0.265, 0.12),
    ],
    [0.026, 0.032, 0.01],
    [0.012, 0.014, 0.006],
    4,
    7,
  );
  const head = mergeSubGeometries([neck, skull, earL, earR]);

  const beard = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.145, 0.29),
      new THREE.Vector3(0, 0.075, 0.305),
      new THREE.Vector3(0, 0.01, 0.295),
    ],
    [0.034, 0.026, 0.008],
    [0.03, 0.022, 0.008],
    5,
    8,
  );

  const hornL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.055, 0.295, 0.13),
      new THREE.Vector3(-0.08, 0.39, 0.07),
      new THREE.Vector3(-0.105, 0.45, -0.02),
    ],
    [0.024, 0.018, 0.007],
    [0.028, 0.022, 0.008],
    5,
    8,
  );
  const hornR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.055, 0.295, 0.13),
      new THREE.Vector3(0.08, 0.39, 0.07),
      new THREE.Vector3(0.105, 0.45, -0.02),
    ],
    [0.024, 0.018, 0.007],
    [0.028, 0.022, 0.008],
    5,
    8,
  );
  const horns = mergeSubGeometries([hornL, hornR]);

  const eyeL = new THREE.SphereGeometry(0.018, 6, 5);
  eyeL.translate(-0.078, 0.245, 0.2);
  const eyeR = new THREE.SphereGeometry(0.018, 6, 5);
  eyeR.translate(0.078, 0.245, 0.2);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.05, -0.045),
      new THREE.Vector3(0, 0.095, -0.07),
    ],
    [0.036, 0.028, 0.01],
    [0.032, 0.024, 0.008],
    4,
    7,
  );

  // Leg sockets at y = 0.44
  const leg = buildSculptedQuadrupedLeg({
    height: 0.41,
    upperRx: 0.054,
    upperRz: 0.065,
    midRx: 0.036,
    midRz: 0.04,
    ankleRx: 0.028,
    ankleRz: 0.032,
    hockOffsetZ: -0.01,
    pawForwardZ: 0.01,
    topExtension: 0.16,
  });
  const hoof = buildSculptedHoofOrPaw(0.032, 0.045, 0.042, 0.032, -0.44);

  const ibexParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    ibexParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.052, 0.295, 0.135),
          new THREE.Vector3(s * 0.095, 0.44, 0.11),
          new THREE.Vector3(s * 0.135, 0.56, -0.02),
          new THREE.Vector3(s * 0.145, 0.54, -0.18),
          new THREE.Vector3(s * 0.125, 0.43, -0.26),
        ],
        [0.028, 0.024, 0.02, 0.014, 0.006],
        [0.032, 0.028, 0.024, 0.016, 0.007],
        8,
        8,
      ),
    );
  }
  const ibexHorns = mergeSubGeometries(ibexParts);

  return { torso, head, beard, horns, ibexHorns, eyes, tail, leg, hoof };
}

/**
 * Generates clean, organic mid-distance InstancedMesh LOD geometries (< ~260 tris each)
 * grounded at y = 0 with zero boxy primitives.
 */
export function buildAnimalLodGeometry(species: AnimalSpecies): THREE.BufferGeometry {
  if (species === 'deer') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.5, rx: 0.14, ryTop: 0.14, ryBottom: 0.12, offsetY: 0.88 },
        { z: -0.08, rx: 0.21, ryTop: 0.21, ryBottom: 0.18, offsetY: 0.88 },
        { z: 0.36, rx: 0.22, ryTop: 0.23, ryBottom: 0.22, offsetY: 0.9 },
        { z: 0.48, rx: 0.11, ryTop: 0.14, ryBottom: 0.12, offsetY: 0.94 },
      ],
      8,
    );
    const neck = buildSweptLockGeometry(
      [new THREE.Vector3(0, 0.96, 0.38), new THREE.Vector3(0, 1.32, 0.56)],
      [0.12, 0.08],
      [0.13, 0.09],
      2,
      6,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.48, rx: 0.09, ryTop: 0.09, ryBottom: 0.08, offsetY: 1.36 },
        { z: 0.72, rx: 0.04, ryTop: 0.04, ryBottom: 0.04, offsetY: 1.31 },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.78,
      upperRx: 0.055,
      upperRz: 0.06,
      midRx: 0.038,
      midRz: 0.038,
      ankleRx: 0.028,
      ankleRz: 0.028,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.135, 0.78, 0.3),
      legGeo.clone().translate(0.135, 0.78, 0.3),
      legGeo.clone().translate(-0.135, 0.78, -0.32),
      legGeo.clone().translate(0.135, 0.78, -0.32),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, neck, head, ...legs]);
  }

  if (species === 'rabbit') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.2, rx: 0.12, ryTop: 0.12, ryBottom: 0.1, offsetY: 0.18 },
        { z: 0.0, rx: 0.16, ryTop: 0.15, ryBottom: 0.14, offsetY: 0.18 },
        { z: 0.18, rx: 0.11, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.21 },
      ],
      8,
    );
    const head = new THREE.SphereGeometry(0.105, 6, 5);
    head.translate(0, 0.28, 0.2);
    const earL = new THREE.ConeGeometry(0.032, 0.18, 5);
    earL.rotateX(-0.22);
    earL.translate(-0.05, 0.42, 0.17);
    const earR = new THREE.ConeGeometry(0.032, 0.18, 5);
    earR.rotateX(-0.22);
    earR.translate(0.05, 0.42, 0.17);
    return mergeSubGeometries([body, head, earL, earR]);
  }

  if (species === 'wolf' || species === 'dog') {
    const sc = species === 'dog' ? 0.88 : 1.0;
    const body = buildZLoftedGeometry(
      [
        { z: -0.44 * sc, rx: 0.13 * sc, ryTop: 0.14 * sc, ryBottom: 0.12 * sc, offsetY: 0.56 * sc },
        { z: 0.0, rx: 0.19 * sc, ryTop: 0.2 * sc, ryBottom: 0.17 * sc, offsetY: 0.57 * sc },
        { z: 0.36 * sc, rx: 0.18 * sc, ryTop: 0.21 * sc, ryBottom: 0.19 * sc, offsetY: 0.6 * sc },
      ],
      8,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.34 * sc, rx: 0.13 * sc, ryTop: 0.13 * sc, ryBottom: 0.12 * sc, offsetY: 0.72 * sc },
        { z: 0.68 * sc, rx: 0.04 * sc, ryTop: 0.04 * sc, ryBottom: 0.04 * sc, offsetY: 0.69 * sc },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.48 * sc,
      upperRx: 0.055 * sc,
      upperRz: 0.06 * sc,
      midRx: 0.04 * sc,
      midRz: 0.04 * sc,
      ankleRx: 0.03 * sc,
      ankleRz: 0.03 * sc,
      topExtension: 0.15 * sc,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.115 * sc, 0.48 * sc, 0.25 * sc),
      legGeo.clone().translate(0.115 * sc, 0.48 * sc, 0.25 * sc),
      legGeo.clone().translate(-0.115 * sc, 0.48 * sc, -0.27 * sc),
      legGeo.clone().translate(0.115 * sc, 0.48 * sc, -0.27 * sc),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'bear') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.64, rx: 0.28, ryTop: 0.28, ryBottom: 0.26, offsetY: 0.78 },
        { z: 0.0, rx: 0.41, ryTop: 0.42, ryBottom: 0.39, offsetY: 0.78 },
        { z: 0.26, rx: 0.4, ryTop: 0.48, ryBottom: 0.38, offsetY: 0.8 },
        { z: 0.6, rx: 0.24, ryTop: 0.28, ryBottom: 0.25, offsetY: 0.83 },
      ],
      8,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.56, rx: 0.24, ryTop: 0.24, ryBottom: 0.22, offsetY: 0.89 },
        { z: 0.96, rx: 0.1, ryTop: 0.09, ryBottom: 0.08, offsetY: 0.85 },
      ],
      7,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.56,
      upperRx: 0.125,
      upperRz: 0.135,
      midRx: 0.1,
      midRz: 0.1,
      ankleRx: 0.09,
      ankleRz: 0.1,
      topExtension: 0.19,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.22, 0.56, 0.33),
      legGeo.clone().translate(0.22, 0.56, 0.33),
      legGeo.clone().translate(-0.22, 0.56, -0.35),
      legGeo.clone().translate(0.22, 0.56, -0.35),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'bird') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.18, rx: 0.04, ryTop: 0.04, ryBottom: 0.03, offsetY: 0.16 },
        { z: 0.03, rx: 0.095, ryTop: 0.09, ryBottom: 0.095, offsetY: 0.16 },
        { z: 0.22, rx: 0.03, ryTop: 0.03, ryBottom: 0.03, offsetY: 0.22 },
      ],
      6,
    );
    const wingL = buildAvianWing(-1);
    wingL.translate(-0.06, 0.18, 0.02);
    const wingR = buildAvianWing(1);
    wingR.translate(0.06, 0.18, 0.02);
    return mergeSubGeometries([body, wingL, wingR]);
  }

  if (species === 'cow') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.64, rx: 0.22, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.93, squircle: 2.2 },
        { z: -0.05, rx: 0.34, ryTop: 0.31, ryBottom: 0.33, offsetY: 0.92, squircle: 2.2 },
        { z: 0.52, rx: 0.28, ryTop: 0.32, ryBottom: 0.31, offsetY: 0.95, squircle: 2.1 },
      ],
      8,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.56, rx: 0.16, ryTop: 0.16, ryBottom: 0.15, offsetY: 1.03 },
        { z: 1.02, rx: 0.11, ryTop: 0.09, ryBottom: 0.09, offsetY: 0.96 },
      ],
      7,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.64,
      upperRx: 0.09,
      upperRz: 0.105,
      midRx: 0.058,
      midRz: 0.064,
      ankleRx: 0.05,
      ankleRz: 0.05,
      topExtension: 0.22,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.19, 0.64, 0.42),
      legGeo.clone().translate(0.19, 0.64, 0.42),
      legGeo.clone().translate(-0.19, 0.64, -0.42),
      legGeo.clone().translate(0.19, 0.64, -0.42),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'sheep') {
    const wool = buildZLoftedGeometry(
      [
        { z: -0.48, rx: 0.26, ryTop: 0.26, ryBottom: 0.24, offsetY: 0.64, lobeAmp: 0.08, lobeFreq: 6 },
        { z: 0.0, rx: 0.38, ryTop: 0.35, ryBottom: 0.33, offsetY: 0.64, lobeAmp: 0.08, lobeFreq: 6 },
        { z: 0.42, rx: 0.22, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.66, lobeAmp: 0.06, lobeFreq: 5 },
      ],
      9,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.44, rx: 0.13, ryTop: 0.13, ryBottom: 0.11, offsetY: 0.72 },
        { z: 0.78, rx: 0.07, ryTop: 0.065, ryBottom: 0.06, offsetY: 0.68 },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.42,
      upperRx: 0.05,
      upperRz: 0.055,
      midRx: 0.036,
      midRz: 0.038,
      ankleRx: 0.032,
      ankleRz: 0.032,
      topExtension: 0.16,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.14, 0.42, 0.26),
      legGeo.clone().translate(0.14, 0.42, 0.26),
      legGeo.clone().translate(-0.14, 0.42, -0.26),
      legGeo.clone().translate(0.14, 0.42, -0.26),
    ];
    legGeo.dispose();
    return mergeSubGeometries([wool, head, ...legs]);
  }

  // Chicken
  const body = buildZLoftedGeometry(
    [
      { z: -0.2, rx: 0.08, ryTop: 0.1, ryBottom: 0.08, offsetY: 0.27 },
      { z: 0.02, rx: 0.15, ryTop: 0.14, ryBottom: 0.14, offsetY: 0.25 },
      { z: 0.2, rx: 0.09, ryTop: 0.1, ryBottom: 0.1, offsetY: 0.29 },
    ],
    7,
  );
  const head = new THREE.SphereGeometry(0.08, 6, 5);
  head.translate(0, 0.41, 0.18);
  const legL = new THREE.CylinderGeometry(0.015, 0.012, 0.14, 5);
  legL.translate(-0.05, 0.07, 0);
  const legR = new THREE.CylinderGeometry(0.015, 0.012, 0.14, 5);
  legR.translate(0.05, 0.07, 0);
  return mergeSubGeometries([body, head, legL, legR]);
}
