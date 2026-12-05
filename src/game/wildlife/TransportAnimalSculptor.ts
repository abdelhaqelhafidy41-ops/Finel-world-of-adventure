import * as THREE from 'three';
import {
  buildLoftedGeometry,
  buildSweptLockGeometry,
  mergeSubGeometries,
} from '../characters/CharacterGeometrySculptor';
import {
  buildSculptedHoofOrPaw,
  buildSculptedQuadrupedLeg,
  buildZLoftedGeometry,
} from './AnimalGeometrySculptor';
import type { AnimalSpecies } from './wildlifeTypes';

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const wrap = (k: number) => ((k % period) + period) % period;
  const a = hash2D(wrap(xi), wrap(yi), seed);
  const b = hash2D(wrap(xi + 1), wrap(yi), seed);
  const c = hash2D(wrap(xi), wrap(yi + 1), seed);
  const d = hash2D(wrap(xi + 1), wrap(yi + 1), seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/**
 * Procedural Horse Coat Patterns: 'dapple' (dappled gray) or 'pinto' (chestnut/white patches).
 */
export function createHorseCoatTexture(mode: 'dapple' | 'pinto', seed = 701): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = valueNoise2D(u * 8, v * 8, 8, seed);
      const n2 = valueNoise2D(u * 16, v * 16, 16, seed + 31);
      const fbm = n1 * 0.68 + n2 * 0.32;

      let r = 210;
      let g = 212;
      let b = 216;
      if (mode === 'dapple') {
        const ring = Math.abs(fbm - 0.5) * 4.2;
        const shade = 0.62 + 0.38 * Math.min(1, ring);
        r = 218 * shade;
        g = 220 * shade;
        b = 224 * shade;
      } else {
        const bellyBias = Math.abs(u - 0.5) > 0.36 ? 0.14 : 0;
        const t = THREE.MathUtils.smoothstep(fbm + bellyBias, 0.48, 0.54);
        // Chestnut brown + crisp warm white
        r = 122 * (1 - t) + 236 * t;
        g = 68 * (1 - t) + 230 * t;
        b = 38 * (1 - t) + 218 * t;
      }
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.clamp(r, 0, 255));
      data[idx + 1] = Math.round(THREE.MathUtils.clamp(g, 0, 255));
      data[idx + 2] = Math.round(THREE.MathUtils.clamp(b, 0, 255));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural Zebra Black & Cream Stripes.
 */
export function createZebraStripeTexture(warmSand = false, seed = 801): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const jitter = valueNoise2D(u * 6, v * 6, 6, seed) * 0.25;
      const stripeWave = Math.sin((v * 11 + jitter + Math.abs(u - 0.5) * 0.6) * Math.PI * 2);
      const isDark = stripeWave > 0.08 && Math.abs(u - 0.5) < 0.44;
      const idx = (y * size + x) * 4;
      if (isDark) {
        data[idx] = warmSand ? 46 : 32;
        data[idx + 1] = warmSand ? 38 : 32;
        data[idx + 2] = warmSand ? 32 : 34;
      } else {
        data[idx] = warmSand ? 232 : 242;
        data[idx + 1] = warmSand ? 220 : 238;
        data[idx + 2] = warmSand ? 196 : 230;
      }
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural Giraffe Reticulated Patches.
 */
export function createGiraffePatternTexture(patchColorHex = 0x9c5928, creamColorHex = 0xebd3a2, seed = 901): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const pr = (patchColorHex >> 16) & 255;
  const pg = (patchColorHex >> 8) & 255;
  const pb = patchColorHex & 255;
  const cr = (creamColorHex >> 16) & 255;
  const cg = (creamColorHex >> 8) & 255;
  const cb = creamColorHex & 255;

  const cells = 6;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * cells;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const cx = Math.floor(u);
      const cy = Math.floor(v);
      let d1 = 9;
      let d2 = 9;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const wx = ((cx + ox) % cells + cells) % cells;
          const wy = ((cy + oy) % cells + cells) % cells;
          const px = cx + ox + 0.18 + hash2D(wx, wy, seed) * 0.64;
          const py = cy + oy + 0.18 + hash2D(wx, wy, seed + 41) * 0.64;
          const d = Math.hypot(u - px, v - py);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
      const isMortar = d2 - d1 < 0.14;
      const idx = (y * size + x) * 4;
      data[idx] = isMortar ? cr : pr;
      data[idx + 1] = isMortar ? cg : pg;
      data[idx + 2] = isMortar ? cb : pb;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 1. Equine Family (Horse, Pony, Donkey, Mule, Zebra)
// ---------------------------------------------------------------------------
export interface EquineGeometries {
  torso: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  mane: THREE.BufferGeometry;
  muzzle: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildEquineGeometries(kind: 'horse' | 'pony' | 'donkey' | 'mule' | 'zebra'): EquineGeometries {
  const isPony = kind === 'pony';
  const isDonkey = kind === 'donkey';
  const isZebra = kind === 'zebra';
  const isMule = kind === 'mule';

  const barrelScaleX = isPony ? 1.06 : isDonkey ? 0.92 : 1.0;
  const legHeight = isPony ? 0.66 : isDonkey ? 0.68 : isZebra ? 0.84 : isMule ? 0.78 : 0.88;
  const bodyY = legHeight + 0.16;

  const torso = buildZLoftedGeometry(
    [
      { z: -0.78, rx: 0.18 * barrelScaleX, ryTop: 0.19, ryBottom: 0.16, offsetY: bodyY + 0.04 },
      { z: -0.52, rx: 0.31 * barrelScaleX, ryTop: 0.3, ryBottom: 0.25, offsetY: bodyY + 0.04 },
      { z: -0.14, rx: 0.29 * barrelScaleX, ryTop: 0.25, ryBottom: 0.31, offsetY: bodyY },
      { z: 0.28, rx: 0.31 * barrelScaleX, ryTop: 0.28, ryBottom: 0.33, offsetY: bodyY + 0.01 },
      { z: 0.56, rx: 0.28 * barrelScaleX, ryTop: 0.34, ryBottom: 0.29, offsetY: bodyY + 0.06 },
      { z: 0.74, rx: 0.17 * barrelScaleX, ryTop: 0.22, ryBottom: 0.18, offsetY: bodyY + 0.1 },
    ],
    16,
  );

  // Neck + skull in headPivot space (headPivot mounted at 0, bodyY + 0.14, 0.58)
  const neckReach = isPony ? 0.42 : isDonkey ? 0.4 : 0.54;
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.06, -0.05),
      new THREE.Vector3(0, neckReach * 0.48, 0.13),
      new THREE.Vector3(0, neckReach, 0.26),
    ],
    [0.19, 0.145, 0.115],
    [0.24, 0.175, 0.125],
    8,
    12,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.16, rx: 0.115, ryTop: 0.12, ryBottom: 0.105, offsetY: neckReach + 0.03 },
      { z: 0.3, rx: 0.125, ryTop: 0.125, ryBottom: 0.11, offsetY: neckReach + 0.04 },
      { z: 0.46, rx: 0.085, ryTop: 0.075, ryBottom: 0.07, offsetY: neckReach - 0.03 },
      { z: 0.58, rx: 0.065, ryTop: 0.055, ryBottom: 0.05, offsetY: neckReach - 0.08 },
    ],
    12,
  );

  const earLen = isDonkey ? 0.32 : isMule ? 0.26 : 0.16;
  const earWidth = isDonkey || isMule ? 0.038 : 0.028;
  const makeEar = (s: -1 | 1) =>
    buildSweptLockGeometry(
      [
        new THREE.Vector3(s * 0.075, neckReach + 0.13, 0.22),
        new THREE.Vector3(s * (isDonkey ? 0.13 : 0.1), neckReach + 0.13 + earLen * 0.55, 0.19),
        new THREE.Vector3(s * (isDonkey ? 0.15 : 0.09), neckReach + 0.13 + earLen, 0.17),
      ],
      [earWidth, earWidth * 1.15, 0.008],
      [0.018, 0.018, 0.006],
      4,
      8,
    );
  const neckAndHead = mergeSubGeometries([neck, skull, makeEar(-1), makeEar(1)]);

  const maneHeight = isDonkey || isZebra ? 0.095 : isPony ? 0.08 : 0.07;
  const mane = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.12, -0.09),
      new THREE.Vector3(0, neckReach * 0.56 + 0.06, 0.06),
      new THREE.Vector3(0, neckReach + 0.13, 0.2),
      new THREE.Vector3(0, neckReach + 0.15, 0.3),
    ],
    [0.035, 0.038, 0.032, 0.016],
    [maneHeight, maneHeight * 1.1, maneHeight * 0.9, 0.04],
    6,
    8,
  );

  const muzzle = buildZLoftedGeometry(
    [
      { z: 0.48, rx: 0.072, ryTop: 0.062, ryBottom: 0.06, offsetY: neckReach - 0.04 },
      { z: 0.62, rx: 0.064, ryTop: 0.056, ryBottom: 0.052, offsetY: neckReach - 0.1 },
    ],
    10,
  );

  const eyeL = new THREE.SphereGeometry(0.022, 7, 5);
  eyeL.translate(-0.105, neckReach + 0.075, 0.34);
  const eyeR = eyeL.clone();
  eyeR.translate(0.21, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail =
    isDonkey || isZebra
      ? buildSweptLockGeometry(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, -0.14, -0.06),
            new THREE.Vector3(0, -0.4, -0.09),
            new THREE.Vector3(0, -0.52, -0.11),
          ],
          [0.03, 0.022, 0.048, 0.02],
          [0.03, 0.022, 0.048, 0.02],
          6,
          8,
        )
      : buildSweptLockGeometry(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, -0.12, -0.1),
            new THREE.Vector3(0, -0.4, -0.14),
            new THREE.Vector3(0, -0.68, -0.15),
          ],
          [0.048, 0.088, 0.074, 0.024],
          [0.048, 0.078, 0.068, 0.02],
          6,
          9,
        );

  const legThickness = isPony ? 1.06 : isDonkey ? 0.96 : 1.0;
  const frontLeg = buildSculptedQuadrupedLeg({
    height: legHeight - 0.05,
    upperRx: 0.084 * legThickness,
    upperRz: 0.098 * legThickness,
    midRx: 0.046 * legThickness,
    midRz: 0.052 * legThickness,
    ankleRx: 0.036 * legThickness,
    ankleRz: 0.04 * legThickness,
    hockOffsetZ: 0.015,
    pawForwardZ: 0.018,
    topExtension: 0.18,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: legHeight - 0.05,
    upperRx: 0.098 * legThickness,
    upperRz: 0.128 * legThickness,
    midRx: 0.05 * legThickness,
    midRz: 0.064 * legThickness,
    ankleRx: 0.036 * legThickness,
    ankleRz: 0.042 * legThickness,
    hockOffsetZ: -0.062,
    pawForwardZ: 0.018,
    topExtension: 0.18,
  });
  const hoof = buildSculptedHoofOrPaw(0.045 * legThickness, 0.065, 0.056 * legThickness, 0.046, -legHeight);

  return { torso, neckAndHead, mane, muzzle, eyes, tail, frontLeg, hindLeg, hoof };
}

// ---------------------------------------------------------------------------
// 2. Dromedary (Single-Hump Arabian Camel)
// ---------------------------------------------------------------------------
export interface DromedaryGeometries {
  torso: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  footPad: THREE.BufferGeometry;
}

export function buildDromedaryGeometries(): DromedaryGeometries {
  // Single tall peaked saddle hump at center z = 0
  const torso = buildZLoftedGeometry(
    [
      { z: -0.68, rx: 0.2, ryTop: 0.24, ryBottom: 0.2, offsetY: 1.24 },
      { z: -0.35, rx: 0.34, ryTop: 0.4, ryBottom: 0.3, offsetY: 1.26 },
      { z: 0.02, rx: 0.36, ryTop: 0.66, ryBottom: 0.34, offsetY: 1.28 },
      { z: 0.36, rx: 0.33, ryTop: 0.38, ryBottom: 0.31, offsetY: 1.26 },
      { z: 0.62, rx: 0.23, ryTop: 0.28, ryBottom: 0.23, offsetY: 1.24 },
    ],
    14,
  );
  // Sweeping graceful Arabian neck from headPivot (0, 1.22, 0.56)
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.06, 0),
      new THREE.Vector3(0, -0.16, 0.3),
      new THREE.Vector3(0, 0.24, 0.58),
      new THREE.Vector3(0, 0.68, 0.64),
    ],
    [0.145, 0.12, 0.105, 0.095],
    [0.16, 0.135, 0.115, 0.105],
    8,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.54, rx: 0.105, ryTop: 0.115, ryBottom: 0.1, offsetY: 0.72 },
      { z: 0.72, rx: 0.105, ryTop: 0.11, ryBottom: 0.095, offsetY: 0.72 },
      { z: 0.89, rx: 0.072, ryTop: 0.07, ryBottom: 0.065, offsetY: 0.68 },
    ],
    10,
  );
  const earL = new THREE.SphereGeometry(0.034, 6, 5);
  earL.scale(0.65, 1.0, 0.55);
  earL.translate(-0.1, 0.82, 0.61);
  const earR = earL.clone();
  earR.translate(0.2, 0, 0);
  const neckAndHead = mergeSubGeometries([neck, skull, earL, earR]);

  const eyeL = new THREE.SphereGeometry(0.022, 6, 5);
  eyeL.translate(-0.095, 0.76, 0.72);
  const eyeR = eyeL.clone();
  eyeR.translate(0.19, 0, 0);
  const nose = new THREE.SphereGeometry(0.036, 6, 5);
  nose.translate(0, 0.69, 0.9);
  const noseAndEyes = mergeSubGeometries([eyeL, eyeR, nose]);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.34, -0.07)],
    [0.03, 0.042],
    [0.03, 0.042],
    5,
    6,
  );
  const leg = buildSculptedQuadrupedLeg({
    height: 1.08,
    upperRx: 0.092,
    upperRz: 0.11,
    midRx: 0.05,
    midRz: 0.056,
    ankleRx: 0.042,
    ankleRz: 0.048,
    hockOffsetZ: -0.022,
    pawForwardZ: 0.024,
    topExtension: 0.2,
  });
  const footPad = buildSculptedHoofOrPaw(0.068, 0.055, 0.078, 0.066, -1.11);

  return { torso, neckAndHead, noseAndEyes, tail, leg, footPad };
}

// ---------------------------------------------------------------------------
// 3. Heavy Bovine / Draft Family (Ox, Musk Ox, Bull, Water Buffalo)
// ---------------------------------------------------------------------------
export interface DraftBovineGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  muzzle: THREE.BufferGeometry;
  horns: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildDraftBovineGeometries(kind: 'ox' | 'musk_ox' | 'bull' | 'water_buffalo'): DraftBovineGeometries {
  const isMusk = kind === 'musk_ox';
  const isBull = kind === 'bull';
  const isBuffalo = kind === 'water_buffalo';

  const torso = buildZLoftedGeometry(
    [
      { z: -0.7, rx: 0.25, ryTop: 0.25, ryBottom: 0.24, offsetY: isMusk ? 0.84 : 0.98, squircle: 2.2 },
      { z: -0.4, rx: 0.39, ryTop: 0.36, ryBottom: isMusk ? 0.48 : 0.36, offsetY: isMusk ? 0.82 : 0.96, squircle: 2.2, lobeAmp: isMusk ? 0.08 : 0, lobeFreq: 7 },
      { z: 0.02, rx: 0.42, ryTop: 0.37, ryBottom: isMusk ? 0.5 : 0.39, offsetY: isMusk ? 0.8 : 0.96, squircle: 2.2, lobeAmp: isMusk ? 0.09 : 0, lobeFreq: 7 },
      { z: 0.44, rx: 0.4, ryTop: isBull || isMusk ? 0.48 : 0.44, ryBottom: isMusk ? 0.48 : 0.38, offsetY: isMusk ? 0.84 : 1.0, squircle: 2.2 },
      { z: 0.68, rx: 0.26, ryTop: 0.3, ryBottom: 0.26, offsetY: isMusk ? 0.86 : 1.02 },
    ],
    16,
  );

  // Head mounted around y ~ 1.04, z ~ 0.62
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.22, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.02, squircle: 2.1 },
      { z: 0.16, rx: 0.23, ryTop: 0.23, ryBottom: 0.2, offsetY: 0.01, squircle: 2.2 },
      { z: 0.34, rx: 0.16, ryTop: 0.14, ryBottom: 0.13, offsetY: -0.05 },
      { z: 0.46, rx: 0.135, ryTop: 0.11, ryBottom: 0.1, offsetY: -0.08 },
    ],
    14,
  );
  const earL = new THREE.ConeGeometry(0.055, 0.16, 6);
  earL.rotateZ(1.15);
  earL.translate(-0.26, 0.09, 0.06);
  const earR = earL.clone();
  earR.rotateZ(-2.3);
  earR.translate(0.52, 0, 0);
  const head = mergeSubGeometries([skull, earL, earR]);

  const muzzle = buildZLoftedGeometry(
    [
      { z: 0.38, rx: 0.135, ryTop: 0.1, ryBottom: 0.095, offsetY: -0.075 },
      { z: 0.5, rx: 0.125, ryTop: 0.092, ryBottom: 0.085, offsetY: -0.09 },
    ],
    12,
  );

  const hornParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    if (isBuffalo) {
      // Wide swept-back crescent horns
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.16, 0.17, 0.1),
            new THREE.Vector3(s * 0.42, 0.18, 0.02),
            new THREE.Vector3(s * 0.48, 0.26, -0.22),
            new THREE.Vector3(s * 0.32, 0.34, -0.34),
          ],
          [0.055, 0.045, 0.032, 0.01],
          [0.042, 0.036, 0.028, 0.01],
          8,
          8,
        ),
      );
    } else if (isMusk) {
      // Heavy curved-down-then-up musk-ox helmet horns
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.04, 0.23, 0.12),
            new THREE.Vector3(s * 0.22, 0.16, 0.14),
            new THREE.Vector3(s * 0.28, -0.02, 0.18),
            new THREE.Vector3(s * 0.32, 0.08, 0.28),
          ],
          [0.065, 0.05, 0.032, 0.01],
          [0.045, 0.038, 0.026, 0.01],
          8,
          8,
        ),
      );
    } else if (isBull) {
      // Forward charging sharp horns
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.16, 0.17, 0.11),
            new THREE.Vector3(s * 0.32, 0.21, 0.22),
            new THREE.Vector3(s * 0.3, 0.32, 0.36),
          ],
          [0.048, 0.034, 0.01],
          [0.048, 0.034, 0.01],
          7,
          8,
        ),
      );
    } else {
      // Classic wide sweeping ox horns
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.16, 0.17, 0.1),
            new THREE.Vector3(s * 0.4, 0.22, 0.12),
            new THREE.Vector3(s * 0.48, 0.38, 0.18),
          ],
          [0.048, 0.036, 0.01],
          [0.048, 0.036, 0.01],
          7,
          8,
        ),
      );
    }
  }
  const horns = mergeSubGeometries(hornParts);

  const eyeL = new THREE.SphereGeometry(0.024, 6, 5);
  eyeL.translate(-0.185, 0.08, 0.21);
  const eyeR = eyeL.clone();
  eyeR.translate(0.37, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.32, -0.05), new THREE.Vector3(0, -0.58, -0.07)],
    [0.032, 0.024, 0.042],
    [0.032, 0.024, 0.042],
    5,
    7,
  );

  const legHeight = isMusk ? 0.56 : 0.68;
  const frontLeg = buildSculptedQuadrupedLeg({
    height: legHeight - 0.04,
    upperRx: 0.115,
    upperRz: 0.125,
    midRx: 0.075,
    midRz: 0.082,
    ankleRx: 0.06,
    ankleRz: 0.065,
    topExtension: 0.22,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: legHeight - 0.04,
    upperRx: 0.128,
    upperRz: 0.145,
    midRx: 0.08,
    midRz: 0.09,
    ankleRx: 0.06,
    ankleRz: 0.068,
    hockOffsetZ: -0.04,
    topExtension: 0.22,
  });
  const hoof = buildSculptedHoofOrPaw(0.068, 0.06, 0.076, 0.065, -legHeight);

  return { torso, head, muzzle, horns, eyes, tail, frontLeg, hindLeg, hoof };
}

// ---------------------------------------------------------------------------
// 4. Wild Cervid & Horned (Elk, Moose, Ibex, Antelope, Gazelle)
// ---------------------------------------------------------------------------
export interface CervidHornedGeometries {
  torso: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  ruffOrPatch: THREE.BufferGeometry;
  hornsOrAntlers: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildCervidHornedGeometries(
  kind: 'elk' | 'moose' | 'ibex' | 'antelope' | 'gazelle',
): CervidHornedGeometries {
  const isMoose = kind === 'moose';
  const isElk = kind === 'elk';
  const isIbex = kind === 'ibex';
  const isGazelle = kind === 'gazelle';

  const legHeight = isMoose ? 1.05 : isElk ? 0.92 : isIbex ? 0.52 : isGazelle ? 0.68 : 0.78;
  const bodyY = legHeight + 0.12;
  const lenScale = isMoose ? 1.25 : isElk ? 1.15 : isIbex ? 0.85 : isGazelle ? 0.86 : 0.95;

  const torso = buildZLoftedGeometry(
    [
      { z: -0.62 * lenScale, rx: 0.15, ryTop: 0.15, ryBottom: 0.14, offsetY: bodyY },
      { z: -0.25 * lenScale, rx: isMoose ? 0.28 : 0.24, ryTop: 0.25, ryBottom: 0.23, offsetY: bodyY },
      { z: 0.25 * lenScale, rx: isMoose ? 0.3 : 0.25, ryTop: isMoose ? 0.36 : 0.27, ryBottom: 0.26, offsetY: bodyY + (isMoose ? 0.06 : 0.02) },
      { z: 0.54 * lenScale, rx: 0.16, ryTop: 0.2, ryBottom: 0.17, offsetY: bodyY + 0.05 },
    ],
    14,
  );

  // Ruff / dewlap / flank patch
  const ruffOrPatch = isMoose
    ? buildSweptLockGeometry(
        [new THREE.Vector3(0, bodyY - 0.02, 0.52), new THREE.Vector3(0, bodyY - 0.12, 0.72)],
        [0.06, 0.025],
        [0.12, 0.05],
        4,
        7,
      )
    : buildZLoftedGeometry(
        [
          { z: -0.62 * lenScale, rx: 0.155, ryTop: 0.16, ryBottom: 0.12, offsetY: bodyY + 0.02 },
          { z: -0.42 * lenScale, rx: 0.21, ryTop: 0.2, ryBottom: 0.16, offsetY: bodyY + 0.01 },
        ],
        10,
      );

  const neckLen = isIbex ? 0.24 : isMoose ? 0.34 : 0.42;
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.02, -0.02),
      new THREE.Vector3(0, neckLen * 0.55, 0.12),
      new THREE.Vector3(0, neckLen, 0.24),
    ],
    [0.16, 0.125, 0.105],
    [0.18, 0.14, 0.11],
    6,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.14, rx: 0.105, ryTop: 0.11, ryBottom: 0.095, offsetY: neckLen + 0.02 },
      { z: 0.3, rx: 0.12, ryTop: 0.12, ryBottom: 0.1, offsetY: neckLen + 0.02 },
      { z: isMoose ? 0.56 : 0.48, rx: isMoose ? 0.085 : 0.05, ryTop: isMoose ? 0.095 : 0.05, ryBottom: isMoose ? 0.085 : 0.045, offsetY: neckLen - 0.03 },
    ],
    12,
  );
  const earL = buildSweptLockGeometry(
    [new THREE.Vector3(-0.09, neckLen + 0.1, 0.2), new THREE.Vector3(-0.19, neckLen + 0.2, 0.16)],
    [0.032, 0.01],
    [0.018, 0.008],
    4,
    7,
  );
  const earR = buildSweptLockGeometry(
    [new THREE.Vector3(0.09, neckLen + 0.1, 0.2), new THREE.Vector3(0.19, neckLen + 0.2, 0.16)],
    [0.032, 0.01],
    [0.018, 0.008],
    4,
    7,
  );
  const neckAndHead = mergeSubGeometries([neck, skull, earL, earR]);

  const nose = new THREE.SphereGeometry(isMoose ? 0.055 : 0.03, 7, 5);
  nose.translate(0, neckLen - 0.035, isMoose ? 0.56 : 0.48);
  const eyeL = new THREE.SphereGeometry(0.022, 6, 5);
  eyeL.translate(-0.095, neckLen + 0.06, 0.31);
  const eyeR = eyeL.clone();
  eyeR.translate(0.19, 0, 0);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  const hornParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    if (isMoose) {
      // Wide palmate moose paddles
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.08, neckLen + 0.13, 0.22),
            new THREE.Vector3(s * 0.28, neckLen + 0.26, 0.18),
            new THREE.Vector3(s * 0.52, neckLen + 0.44, 0.14),
            new THREE.Vector3(s * 0.58, neckLen + 0.56, 0.26),
          ],
          [0.035, 0.09, 0.16, 0.05],
          [0.032, 0.035, 0.045, 0.02],
          8,
          8,
        ),
      );
    } else if (isIbex) {
      // Huge curved scimitar horns sweeping back over the spine
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.06, neckLen + 0.13, 0.22),
            new THREE.Vector3(s * 0.12, neckLen + 0.36, 0.14),
            new THREE.Vector3(s * 0.16, neckLen + 0.46, -0.08),
            new THREE.Vector3(s * 0.16, neckLen + 0.36, -0.34),
            new THREE.Vector3(s * 0.12, neckLen + 0.18, -0.45),
          ],
          [0.038, 0.034, 0.028, 0.02, 0.008],
          [0.044, 0.04, 0.032, 0.022, 0.008],
          9,
          8,
        ),
      );
    } else if (isElk) {
      // Sweeping 6-point elk rack
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.06, neckLen + 0.13, 0.22),
            new THREE.Vector3(s * 0.18, neckLen + 0.36, 0.05),
            new THREE.Vector3(s * 0.28, neckLen + 0.6, -0.14),
            new THREE.Vector3(s * 0.25, neckLen + 0.78, -0.26),
          ],
          [0.026, 0.022, 0.018, 0.008],
          [0.026, 0.022, 0.018, 0.008],
          7,
          7,
        ),
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.14, neckLen + 0.28, 0.12),
            new THREE.Vector3(s * 0.16, neckLen + 0.44, 0.24),
          ],
          [0.016, 0.006],
          [0.016, 0.006],
          4,
          6,
        ),
      );
    } else {
      // Lyre / S-curved antelope/gazelle horns
      hornParts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.05, neckLen + 0.12, 0.22),
            new THREE.Vector3(s * 0.11, neckLen + 0.28, 0.14),
            new THREE.Vector3(s * 0.14, neckLen + 0.44, 0.18),
            new THREE.Vector3(s * 0.08, neckLen + 0.56, 0.24),
          ],
          [0.022, 0.018, 0.014, 0.006],
          [0.022, 0.018, 0.014, 0.006],
          7,
          7,
        ),
      );
    }
  }
  const hornsOrAntlers = mergeSubGeometries(hornParts);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.1, -0.09)],
    [0.04, 0.012],
    [0.036, 0.012],
    4,
    7,
  );

  const legW = isMoose ? 1.15 : isIbex ? 1.05 : isGazelle ? 0.78 : 0.92;
  const frontLeg = buildSculptedQuadrupedLeg({
    height: legHeight - 0.04,
    upperRx: 0.075 * legW,
    upperRz: 0.088 * legW,
    midRx: 0.042 * legW,
    midRz: 0.046 * legW,
    ankleRx: 0.03 * legW,
    ankleRz: 0.034 * legW,
    topExtension: 0.18,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: legHeight - 0.04,
    upperRx: 0.086 * legW,
    upperRz: 0.11 * legW,
    midRx: 0.046 * legW,
    midRz: 0.056 * legW,
    ankleRx: 0.03 * legW,
    ankleRz: 0.034 * legW,
    hockOffsetZ: -0.05,
    topExtension: 0.18,
  });
  const hoof = buildSculptedHoofOrPaw(0.038 * legW, 0.055, 0.046 * legW, 0.036, -legHeight);

  return { torso, neckAndHead, ruffOrPatch, hornsOrAntlers, noseAndEyes, tail, frontLeg, hindLeg, hoof };
}

// ---------------------------------------------------------------------------
// 5. Savanna Giants & Exotic (Elephant, Giraffe, Rhino, Hippo, Kangaroo)
// ---------------------------------------------------------------------------
export interface ElephantGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  ears: THREE.BufferGeometry;
  trunk: THREE.BufferGeometry;
  tusks: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildElephantGeometries(): ElephantGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -1.15, rx: 0.38, ryTop: 0.42, ryBottom: 0.34, offsetY: 1.52 },
      { z: -0.68, rx: 0.68, ryTop: 0.68, ryBottom: 0.6, offsetY: 1.54 },
      { z: -0.05, rx: 0.72, ryTop: 0.74, ryBottom: 0.68, offsetY: 1.56 },
      { z: 0.58, rx: 0.66, ryTop: 0.72, ryBottom: 0.62, offsetY: 1.62 },
      { z: 0.94, rx: 0.46, ryTop: 0.54, ryBottom: 0.46, offsetY: 1.68 },
    ],
    16,
  );
  // Head pivot at (0, 1.72, 0.88)
  const head = buildZLoftedGeometry(
    [
      { z: -0.08, rx: 0.42, ryTop: 0.48, ryBottom: 0.38, offsetY: 0.08 },
      { z: 0.24, rx: 0.44, ryTop: 0.52, ryBottom: 0.36, offsetY: 0.1 },
      { z: 0.52, rx: 0.32, ryTop: 0.36, ryBottom: 0.26, offsetY: 0.0 },
    ],
    14,
  );
  const earL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.36, 0.18, 0.08),
      new THREE.Vector3(-0.74, 0.22, -0.06),
      new THREE.Vector3(-0.88, -0.14, -0.14),
    ],
    [0.06, 0.05, 0.03],
    [0.34, 0.44, 0.22],
    6,
    8,
  );
  const earR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.36, 0.18, 0.08),
      new THREE.Vector3(0.74, 0.22, -0.06),
      new THREE.Vector3(0.88, -0.14, -0.14),
    ],
    [0.06, 0.05, 0.03],
    [0.34, 0.44, 0.22],
    6,
    8,
  );
  const ears = mergeSubGeometries([earL, earR]);

  const trunk = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.04, 0.44),
      new THREE.Vector3(0, -0.42, 0.62),
      new THREE.Vector3(0, -0.92, 0.64),
      new THREE.Vector3(0, -1.24, 0.52),
      new THREE.Vector3(0, -1.2, 0.68),
    ],
    [0.16, 0.125, 0.095, 0.072, 0.055],
    [0.18, 0.135, 0.095, 0.072, 0.055],
    10,
    10,
  );

  const tuskL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.2, -0.22, 0.42),
      new THREE.Vector3(-0.24, -0.34, 0.78),
      new THREE.Vector3(-0.22, -0.2, 1.08),
    ],
    [0.062, 0.044, 0.012],
    [0.062, 0.044, 0.012],
    7,
    8,
  );
  const tuskR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.2, -0.22, 0.42),
      new THREE.Vector3(0.24, -0.34, 0.78),
      new THREE.Vector3(0.22, -0.2, 1.08),
    ],
    [0.062, 0.044, 0.012],
    [0.062, 0.044, 0.012],
    7,
    8,
  );
  const tusks = mergeSubGeometries([tuskL, tuskR]);

  const eyeL = new THREE.SphereGeometry(0.038, 7, 5);
  eyeL.translate(-0.34, 0.18, 0.36);
  const eyeR = eyeL.clone();
  eyeR.translate(0.68, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.45, -0.1), new THREE.Vector3(0, -0.82, -0.14)],
    [0.042, 0.028, 0.055],
    [0.042, 0.028, 0.055],
    5,
    7,
  );

  const leg = buildLoftedGeometry(
    [
      { y: -1.16, rx: 0.21, rzFront: 0.22, rzBack: 0.21, squircle: 2.2 },
      { y: -0.62, rx: 0.19, rzFront: 0.2, rzBack: 0.2 },
      { y: 0.04, rx: 0.24, rzFront: 0.25, rzBack: 0.25 },
      { y: 0.26, rx: 0.22, rzFront: 0.23, rzBack: 0.23 },
    ],
    12,
    { capBottom: true, capTop: true },
  );

  return { torso, head, ears, trunk, tusks, eyes, tail, leg };
}

export interface GiraffeGeometries {
  torso: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  ossiconesAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildGiraffeGeometries(): GiraffeGeometries {
  // Sloped back rising cleanly toward tall shoulders
  const torso = buildZLoftedGeometry(
    [
      { z: -0.72, rx: 0.18, ryTop: 0.2, ryBottom: 0.16, offsetY: 1.54 },
      { z: -0.25, rx: 0.32, ryTop: 0.32, ryBottom: 0.28, offsetY: 1.62 },
      { z: 0.3, rx: 0.34, ryTop: 0.38, ryBottom: 0.34, offsetY: 1.76 },
      { z: 0.62, rx: 0.22, ryTop: 0.28, ryBottom: 0.24, offsetY: 1.84 },
    ],
    14,
  );
  // Head pivot at (0, 1.86, 0.56) -> tall neck rising 1.9m
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.05, -0.04),
      new THREE.Vector3(0, 0.72, 0.18),
      new THREE.Vector3(0, 1.48, 0.34),
      new THREE.Vector3(0, 1.94, 0.42),
    ],
    [0.19, 0.14, 0.11, 0.095],
    [0.24, 0.16, 0.12, 0.105],
    8,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.34, rx: 0.105, ryTop: 0.11, ryBottom: 0.095, offsetY: 1.98 },
      { z: 0.54, rx: 0.11, ryTop: 0.11, ryBottom: 0.09, offsetY: 1.99 },
      { z: 0.74, rx: 0.055, ryTop: 0.05, ryBottom: 0.045, offsetY: 1.93 },
    ],
    10,
  );
  const earL = new THREE.ConeGeometry(0.032, 0.14, 5);
  earL.rotateZ(1.1);
  earL.translate(-0.14, 2.08, 0.4);
  const earR = earL.clone();
  earR.rotateZ(-2.2);
  earR.translate(0.28, 0, 0);
  const neckAndHead = mergeSubGeometries([neck, skull, earL, earR]);

  const ossiL = new THREE.CylinderGeometry(0.018, 0.022, 0.18, 6);
  ossiL.translate(-0.05, 2.16, 0.44);
  const ossiR = ossiL.clone();
  ossiR.translate(0.1, 0, 0);
  const eyeL = new THREE.SphereGeometry(0.024, 6, 5);
  eyeL.translate(-0.095, 2.04, 0.54);
  const eyeR = eyeL.clone();
  eyeR.translate(0.19, 0, 0);
  const ossiconesAndEyes = mergeSubGeometries([ossiL, ossiR, eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.48, -0.07)],
    [0.026, 0.044],
    [0.026, 0.044],
    5,
    6,
  );

  const leg = buildSculptedQuadrupedLeg({
    height: 1.48,
    upperRx: 0.085,
    upperRz: 0.1,
    midRx: 0.046,
    midRz: 0.05,
    ankleRx: 0.038,
    ankleRz: 0.042,
    topExtension: 0.22,
  });
  const hoof = buildSculptedHoofOrPaw(0.046, 0.06, 0.056, 0.046, -1.52);

  return { torso, neckAndHead, ossiconesAndEyes, tail, leg, hoof };
}

export interface RhinoGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  horns: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildRhinoGeometries(): RhinoGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.92, rx: 0.28, ryTop: 0.3, ryBottom: 0.24, offsetY: 0.92 },
      { z: -0.45, rx: 0.54, ryTop: 0.52, ryBottom: 0.46, offsetY: 0.92, squircle: 2.2 },
      { z: 0.12, rx: 0.58, ryTop: 0.54, ryBottom: 0.48, offsetY: 0.94, squircle: 2.2 },
      { z: 0.62, rx: 0.52, ryTop: 0.6, ryBottom: 0.46, offsetY: 0.98, squircle: 2.2 },
      { z: 0.88, rx: 0.34, ryTop: 0.42, ryBottom: 0.34, offsetY: 0.98 },
    ],
    14,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: -0.05, rx: 0.28, ryTop: 0.3, ryBottom: 0.26, offsetY: 0.02 },
      { z: 0.24, rx: 0.26, ryTop: 0.26, ryBottom: 0.24, offsetY: -0.02 },
      { z: 0.58, rx: 0.18, ryTop: 0.17, ryBottom: 0.16, offsetY: -0.08 },
    ],
    12,
  );
  const earL = new THREE.ConeGeometry(0.055, 0.16, 6);
  earL.rotateZ(0.35);
  earL.translate(-0.2, 0.32, 0.06);
  const earR = earL.clone();
  earR.rotateZ(-0.7);
  earR.translate(0.4, 0, 0);
  const head = mergeSubGeometries([skull, earL, earR]);

  const hornMain = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.06, 0.48),
      new THREE.Vector3(0, 0.32, 0.6),
      new THREE.Vector3(0, 0.56, 0.55),
    ],
    [0.085, 0.048, 0.012],
    [0.105, 0.056, 0.012],
    6,
    8,
  );
  const hornSmall = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0.12, 0.3), new THREE.Vector3(0, 0.28, 0.34)],
    [0.052, 0.012],
    [0.058, 0.012],
    4,
    7,
  );
  const horns = mergeSubGeometries([hornMain, hornSmall]);

  const eyeL = new THREE.SphereGeometry(0.028, 6, 5);
  eyeL.translate(-0.23, 0.08, 0.26);
  const eyeR = eyeL.clone();
  eyeR.translate(0.46, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.35, -0.06)],
    [0.032, 0.044],
    [0.032, 0.044],
    4,
    6,
  );

  const leg = buildLoftedGeometry(
    [
      { y: -0.58, rx: 0.145, rzFront: 0.155, rzBack: 0.145, squircle: 2.2 },
      { y: -0.25, rx: 0.135, rzFront: 0.145, rzBack: 0.14 },
      { y: 0.04, rx: 0.165, rzFront: 0.175, rzBack: 0.175 },
      { y: 0.2, rx: 0.155, rzFront: 0.165, rzBack: 0.165 },
    ],
    10,
    { capBottom: true, capTop: true },
  );

  return { torso, head, horns, eyes, tail, leg };
}

export interface HippoGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  eyesAndEars: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildHippoGeometries(): HippoGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.9, rx: 0.34, ryTop: 0.34, ryBottom: 0.3, offsetY: 0.72 },
      { z: -0.4, rx: 0.62, ryTop: 0.5, ryBottom: 0.48, offsetY: 0.7, squircle: 2.2 },
      { z: 0.22, rx: 0.64, ryTop: 0.52, ryBottom: 0.5, offsetY: 0.7, squircle: 2.2 },
      { z: 0.72, rx: 0.46, ryTop: 0.44, ryBottom: 0.4, offsetY: 0.74 },
    ],
    14,
  );
  const head = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.34, ryTop: 0.3, ryBottom: 0.26, offsetY: 0.04 },
      { z: 0.26, rx: 0.32, ryTop: 0.26, ryBottom: 0.26, offsetY: 0.01 },
      { z: 0.58, rx: 0.31, ryTop: 0.2, ryBottom: 0.22, offsetY: -0.04, squircle: 2.3 },
      { z: 0.72, rx: 0.26, ryTop: 0.16, ryBottom: 0.18, offsetY: -0.05, squircle: 2.3 },
    ],
    12,
  );
  const eyeL = new THREE.SphereGeometry(0.032, 6, 5);
  eyeL.translate(-0.18, 0.22, 0.24);
  const eyeR = eyeL.clone();
  eyeR.translate(0.36, 0, 0);
  const earL = new THREE.SphereGeometry(0.055, 6, 5);
  earL.scale(0.65, 1.1, 0.45);
  earL.translate(-0.22, 0.32, 0.08);
  const earR = earL.clone();
  earR.translate(0.44, 0, 0);
  const eyesAndEars = mergeSubGeometries([eyeL, eyeR, earL, earR]);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.22, -0.06)],
    [0.03, 0.045],
    [0.025, 0.035],
    4,
    6,
  );

  const leg = buildLoftedGeometry(
    [
      { y: -0.44, rx: 0.145, rzFront: 0.155, rzBack: 0.145, squircle: 2.2 },
      { y: 0.02, rx: 0.165, rzFront: 0.175, rzBack: 0.175 },
      { y: 0.18, rx: 0.155, rzFront: 0.165, rzBack: 0.165 },
    ],
    10,
    { capBottom: true, capTop: true },
  );

  return { torso, head, eyesAndEars, tail, leg };
}

export interface KangarooGeometries {
  torso: THREE.BufferGeometry;
  bellyAndPouch: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  foreArm: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
}

export function buildKangarooGeometries(): KangarooGeometries {
  // Semi-upright muscular kangaroo body
  const torso = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.4, -0.18),
      new THREE.Vector3(0, 0.64, -0.02),
      new THREE.Vector3(0, 0.94, 0.12),
      new THREE.Vector3(0, 1.14, 0.18),
    ],
    [0.24, 0.25, 0.165, 0.12],
    [0.26, 0.24, 0.175, 0.12],
    10,
    14,
  );
  const bellyAndPouch = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.44, -0.04),
      new THREE.Vector3(0, 0.66, 0.12),
      new THREE.Vector3(0, 0.96, 0.22),
    ],
    [0.16, 0.18, 0.11],
    [0.14, 0.16, 0.08],
    6,
    10,
  );
  // Head pivot (0, 1.18, 0.2)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.095, ryTop: 0.1, ryBottom: 0.09, offsetY: 0.08 },
      { z: 0.1, rx: 0.1, ryTop: 0.095, ryBottom: 0.085, offsetY: 0.09 },
      { z: 0.24, rx: 0.055, ryTop: 0.05, ryBottom: 0.048, offsetY: 0.075 },
    ],
    10,
  );
  const earL = buildSweptLockGeometry(
    [new THREE.Vector3(-0.06, 0.16, 0.04), new THREE.Vector3(-0.1, 0.34, 0.01)],
    [0.032, 0.01],
    [0.018, 0.008],
    4,
    7,
  );
  const earR = buildSweptLockGeometry(
    [new THREE.Vector3(0.06, 0.16, 0.04), new THREE.Vector3(0.1, 0.34, 0.01)],
    [0.032, 0.01],
    [0.018, 0.008],
    4,
    7,
  );
  const head = mergeSubGeometries([skull, earL, earR]);

  const nose = new THREE.SphereGeometry(0.022, 6, 5);
  nose.translate(0, 0.075, 0.25);
  const eyeL = new THREE.SphereGeometry(0.018, 6, 5);
  eyeL.translate(-0.08, 0.12, 0.14);
  const eyeR = eyeL.clone();
  eyeR.translate(0.16, 0, 0);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  // Heavy muscular balancing tail sweeping downward & back
  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.18, -0.34),
      new THREE.Vector3(0, -0.24, -0.78),
      new THREE.Vector3(0, -0.18, -1.16),
    ],
    [0.11, 0.085, 0.055, 0.025],
    [0.11, 0.085, 0.055, 0.025],
    8,
    9,
  );

  const foreArm = buildSculptedQuadrupedLeg({
    height: 0.28,
    upperRx: 0.036,
    upperRz: 0.042,
    midRx: 0.026,
    midRz: 0.03,
    ankleRx: 0.022,
    ankleRz: 0.032,
    pawForwardZ: 0.03,
    topExtension: 0.08,
    radialSegments: 7,
  });

  const thigh = buildLoftedGeometry(
    [
      { y: -0.34, rx: 0.065, rzFront: 0.08, rzBack: 0.08, offsetZ: -0.06 },
      { y: -0.12, rx: 0.125, rzFront: 0.16, rzBack: 0.15, offsetZ: 0.02 },
      { y: 0.08, rx: 0.115, rzFront: 0.14, rzBack: 0.14 },
    ],
    10,
  );
  const foot = buildZLoftedGeometry(
    [
      { z: -0.09, rx: 0.05, ryTop: 0.045, ryBottom: 0.025, offsetY: -0.4 },
      { z: 0.14, rx: 0.052, ryTop: 0.04, ryBottom: 0.025, offsetY: -0.4 },
      { z: 0.34, rx: 0.042, ryTop: 0.03, ryBottom: 0.02, offsetY: -0.41 },
    ],
    10,
  );
  const hindLeg = mergeSubGeometries([thigh, foot]);

  return { torso, bellyAndPouch, head, noseAndEyes, tail, foreArm, hindLeg };
}

// ---------------------------------------------------------------------------
// 6. Pig, Hare, Goose & Swan
// ---------------------------------------------------------------------------
export interface PigGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  snout: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildPigGeometries(): PigGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.42, rx: 0.18, ryTop: 0.18, ryBottom: 0.16, offsetY: 0.36 },
      { z: -0.14, rx: 0.25, ryTop: 0.25, ryBottom: 0.24, offsetY: 0.37 },
      { z: 0.16, rx: 0.25, ryTop: 0.26, ryBottom: 0.24, offsetY: 0.37 },
      { z: 0.38, rx: 0.18, ryTop: 0.2, ryBottom: 0.18, offsetY: 0.38 },
    ],
    14,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.16, ryTop: 0.16, ryBottom: 0.14, offsetY: 0.02 },
      { z: 0.12, rx: 0.14, ryTop: 0.14, ryBottom: 0.12, offsetY: 0.01 },
      { z: 0.22, rx: 0.095, ryTop: 0.09, ryBottom: 0.085, offsetY: -0.02 },
    ],
    12,
  );
  const earL = new THREE.ConeGeometry(0.05, 0.12, 5);
  earL.scale(0.85, 1, 0.38);
  earL.rotateX(0.95);
  earL.rotateZ(0.35);
  earL.translate(-0.12, 0.14, 0.06);
  const earR = earL.clone();
  earR.rotateZ(-0.7);
  earR.translate(0.24, 0, 0);
  const head = mergeSubGeometries([skull, earL, earR]);

  const snout = new THREE.CylinderGeometry(0.062, 0.072, 0.09, 10);
  snout.rotateX(Math.PI / 2);
  snout.translate(0, -0.02, 0.26);

  const eyeL = new THREE.SphereGeometry(0.018, 6, 5);
  eyeL.translate(-0.105, 0.06, 0.13);
  const eyeR = eyeL.clone();
  eyeR.translate(0.21, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.03, 0.04, -0.05),
      new THREE.Vector3(-0.02, 0.08, -0.04),
      new THREE.Vector3(0.02, 0.06, -0.08),
    ],
    [0.016, 0.014, 0.012, 0.008],
    [0.016, 0.014, 0.012, 0.008],
    6,
    6,
  );
  const leg = buildSculptedQuadrupedLeg({
    height: 0.22,
    upperRx: 0.056,
    upperRz: 0.062,
    midRx: 0.042,
    midRz: 0.045,
    ankleRx: 0.034,
    ankleRz: 0.036,
    topExtension: 0.12,
    radialSegments: 8,
  });

  return { torso, head, snout, eyes, tail, leg };
}

export interface WaterfowlGeometries {
  body: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  beak: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildWaterfowlGeometries(kind: 'goose' | 'swan'): WaterfowlGeometries {
  const isSwan = kind === 'swan';
  const body = buildZLoftedGeometry(
    [
      { z: -0.34, rx: 0.05, ryTop: 0.06, ryBottom: 0.04, offsetY: 0.24 },
      { z: -0.14, rx: isSwan ? 0.22 : 0.19, ryTop: 0.17, ryBottom: 0.14, offsetY: 0.22 },
      { z: 0.14, rx: isSwan ? 0.22 : 0.18, ryTop: 0.17, ryBottom: 0.16, offsetY: 0.23 },
      { z: 0.3, rx: 0.11, ryTop: 0.12, ryBottom: 0.11, offsetY: 0.26 },
    ],
    14,
  );

  const neck = isSwan
    ? buildSweptLockGeometry(
        [
          new THREE.Vector3(0, 0.02, 0.02),
          new THREE.Vector3(0, 0.26, -0.04),
          new THREE.Vector3(0, 0.54, 0.04),
          new THREE.Vector3(0, 0.64, 0.16),
        ],
        [0.062, 0.048, 0.042, 0.048],
        [0.068, 0.052, 0.046, 0.055],
        8,
        8,
      )
    : buildSweptLockGeometry(
        [
          new THREE.Vector3(0, 0.02, 0.02),
          new THREE.Vector3(0, 0.22, 0.07),
          new THREE.Vector3(0, 0.42, 0.12),
        ],
        [0.068, 0.052, 0.054],
        [0.072, 0.056, 0.062],
        6,
        8,
      );
  const headY = isSwan ? 0.64 : 0.44;
  const headZ = isSwan ? 0.2 : 0.16;
  const head = new THREE.SphereGeometry(0.065, 8, 6);
  head.scale(0.85, 0.9, 1.15);
  head.translate(0, headY, headZ);
  const neckAndHead = mergeSubGeometries([neck, head]);

  const beak = buildSweptLockGeometry(
    [new THREE.Vector3(0, headY - 0.01, headZ + 0.05), new THREE.Vector3(0, headY - 0.02, headZ + 0.16)],
    [0.036, 0.02],
    [0.024, 0.012],
    3,
    7,
  );

  const eyeL = new THREE.SphereGeometry(0.014, 5, 5);
  eyeL.translate(-0.052, headY + 0.015, headZ + 0.02);
  const eyeR = eyeL.clone();
  eyeR.translate(0.104, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const wingL = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.28, 0.02, -0.05),
      new THREE.Vector3(-0.56, 0.01, -0.14),
    ],
    [0.14, 0.11, 0.03],
    [0.026, 0.018, 0.008],
    5,
    8,
  );
  const wingR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.28, 0.02, -0.05),
      new THREE.Vector3(0.56, 0.01, -0.14),
    ],
    [0.14, 0.11, 0.03],
    [0.026, 0.018, 0.008],
    5,
    8,
  );

  const leg = new THREE.CylinderGeometry(0.016, 0.014, 0.18, 5);
  leg.translate(0, -0.09, 0);

  return { body, neckAndHead, beak, eyes, wingL, wingR, leg };
}

// ---------------------------------------------------------------------------
// 7. Transport Gear Geometries (Saddle, Saddlebags, Halter, Draft Harness)
// ---------------------------------------------------------------------------
export interface TransportGearGeometries {
  saddle: THREE.BufferGeometry;
  saddleMetal: THREE.BufferGeometry;
  saddlebags: THREE.BufferGeometry;
  halter: THREE.BufferGeometry;
  harness: THREE.BufferGeometry;
}

export function buildTransportGearGeometries(): TransportGearGeometries {
  // Sculpted riding saddle + blanket pad + cantle & pommel + cinch + stirrup straps
  const pad = buildZLoftedGeometry(
    [
      { z: -0.28, rx: 0.34, ryTop: 0.06, ryBottom: 0.18, offsetY: -0.02 },
      { z: 0.0, rx: 0.36, ryTop: 0.06, ryBottom: 0.19, offsetY: -0.02 },
      { z: 0.28, rx: 0.32, ryTop: 0.06, ryBottom: 0.17, offsetY: -0.02 },
    ],
    12,
  );
  const seat = buildZLoftedGeometry(
    [
      { z: -0.22, rx: 0.18, ryTop: 0.1, ryBottom: 0.02, offsetY: 0.03 },
      { z: 0.0, rx: 0.2, ryTop: 0.04, ryBottom: 0.02, offsetY: 0.02 },
      { z: 0.2, rx: 0.17, ryTop: 0.09, ryBottom: 0.02, offsetY: 0.03 },
    ],
    10,
  );
  const strapL = new THREE.BoxGeometry(0.035, 0.42, 0.06);
  strapL.translate(-0.34, -0.24, 0.04);
  const strapR = strapL.clone();
  strapR.translate(0.68, 0, 0);
  const saddle = mergeSubGeometries([pad, seat, strapL, strapR]);

  const stirrupL = new THREE.TorusGeometry(0.055, 0.012, 6, 10);
  stirrupL.rotateY(Math.PI / 2);
  stirrupL.translate(-0.34, -0.46, 0.04);
  const stirrupR = stirrupL.clone();
  stirrupR.translate(0.68, 0, 0);
  const saddleMetal = mergeSubGeometries([stirrupL, stirrupR]);

  // Twin leather pack panniers straddling the hindquarters behind saddle
  const bagL = buildZLoftedGeometry(
    [
      { z: -0.42, rx: 0.11, ryTop: 0.15, ryBottom: 0.14, offsetY: -0.08, squircle: 2.3 },
      { z: -0.18, rx: 0.11, ryTop: 0.15, ryBottom: 0.14, offsetY: -0.08, squircle: 2.3 },
    ],
    10,
  );
  bagL.translate(-0.35, 0, 0);
  const bagR = bagL.clone();
  bagR.translate(0.7, 0, 0);
  const bridge = new THREE.BoxGeometry(0.68, 0.04, 0.22);
  bridge.translate(0, 0.06, -0.3);
  const saddlebags = mergeSubGeometries([bagL, bagR, bridge]);

  // Noseband & headstall halter loop
  const noseRing = new THREE.TorusGeometry(0.115, 0.016, 6, 12);
  noseRing.rotateY(Math.PI * 0.1);
  const cheek = new THREE.BoxGeometry(0.024, 0.024, 0.28);
  cheek.translate(-0.095, 0.03, -0.12);
  const cheekR = cheek.clone();
  cheekR.translate(0.19, 0, 0);
  const halter = mergeSubGeometries([noseRing, cheek, cheekR]);

  // Heavy draft collar + chest breastplate
  const collar = new THREE.TorusGeometry(0.24, 0.055, 7, 14);
  collar.scale(0.88, 1.18, 1.0);
  collar.rotateX(-0.35);
  const traceL = new THREE.CylinderGeometry(0.022, 0.022, 0.78, 6);
  traceL.rotateX(Math.PI / 2);
  traceL.translate(-0.26, -0.08, -0.38);
  const traceR = traceL.clone();
  traceR.translate(0.52, 0, 0);
  const harness = mergeSubGeometries([collar, traceL, traceR]);

  return { saddle, saddleMetal, saddlebags, halter, harness };
}

// ---------------------------------------------------------------------------
// 8. LOD Silhouettes for All New Species
// ---------------------------------------------------------------------------
export function buildTransportAnimalLodGeometry(species: AnimalSpecies): THREE.BufferGeometry {
  if (
    species === 'horse' ||
    species === 'pony' ||
    species === 'donkey' ||
    species === 'mule' ||
    species === 'zebra'
  ) {
    const s = species === 'pony' ? 0.84 : species === 'donkey' ? 0.88 : 1.0;
    const body = buildZLoftedGeometry(
      [
        { z: -0.72 * s, rx: 0.24 * s, ryTop: 0.24 * s, ryBottom: 0.2 * s, offsetY: 1.02 * s },
        { z: 0, rx: 0.29 * s, ryTop: 0.26 * s, ryBottom: 0.29 * s, offsetY: 0.98 * s },
        { z: 0.62 * s, rx: 0.24 * s, ryTop: 0.28 * s, ryBottom: 0.24 * s, offsetY: 1.04 * s },
      ],
      8,
    );
    const neck = buildSweptLockGeometry(
      [new THREE.Vector3(0, 1.06 * s, 0.56 * s), new THREE.Vector3(0, 1.56 * s, 0.84 * s)],
      [0.16 * s, 0.1 * s],
      [0.18 * s, 0.11 * s],
      3,
      6,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.72 * s, rx: 0.11 * s, ryTop: 0.11 * s, ryBottom: 0.09 * s, offsetY: 1.56 * s },
        { z: 1.08 * s, rx: 0.06 * s, ryTop: 0.055 * s, ryBottom: 0.05 * s, offsetY: 1.44 * s },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.84 * s,
      upperRx: 0.075 * s,
      upperRz: 0.085 * s,
      midRx: 0.044 * s,
      midRz: 0.048 * s,
      ankleRx: 0.036 * s,
      ankleRz: 0.038 * s,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.17 * s, 0.84 * s, 0.44 * s),
      legGeo.clone().translate(0.17 * s, 0.84 * s, 0.44 * s),
      legGeo.clone().translate(-0.17 * s, 0.84 * s, -0.46 * s),
      legGeo.clone().translate(0.17 * s, 0.84 * s, -0.46 * s),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, neck, head, ...legs]);
  }

  if (species === 'dromedary') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.66, rx: 0.22, ryTop: 0.24, ryBottom: 0.2, offsetY: 1.24 },
        { z: 0.0, rx: 0.34, ryTop: 0.62, ryBottom: 0.32, offsetY: 1.28 },
        { z: 0.6, rx: 0.24, ryTop: 0.28, ryBottom: 0.23, offsetY: 1.24 },
      ],
      8,
    );
    const neck = buildSweptLockGeometry(
      [new THREE.Vector3(0, 1.2, 0.56), new THREE.Vector3(0, 1.88, 1.18)],
      [0.14, 0.09],
      [0.15, 0.1],
      3,
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 1.06,
      upperRx: 0.08,
      upperRz: 0.09,
      midRx: 0.05,
      midRz: 0.055,
      ankleRx: 0.045,
      ankleRz: 0.05,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.18, 1.06, 0.44),
      legGeo.clone().translate(0.18, 1.06, 0.44),
      legGeo.clone().translate(-0.18, 1.06, -0.44),
      legGeo.clone().translate(0.18, 1.06, -0.44),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, neck, ...legs]);
  }

  if (species === 'elephant') {
    const body = buildZLoftedGeometry(
      [
        { z: -1.05, rx: 0.44, ryTop: 0.46, ryBottom: 0.4, offsetY: 1.54 },
        { z: 0.0, rx: 0.7, ryTop: 0.72, ryBottom: 0.66, offsetY: 1.56 },
        { z: 0.85, rx: 0.48, ryTop: 0.54, ryBottom: 0.46, offsetY: 1.66 },
      ],
      8,
    );
    const head = new THREE.SphereGeometry(0.45, 7, 6);
    head.translate(0, 1.76, 1.04);
    const trunk = buildSweptLockGeometry(
      [new THREE.Vector3(0, 1.68, 1.38), new THREE.Vector3(0, 0.58, 1.48)],
      [0.15, 0.06],
      [0.15, 0.06],
      4,
      6,
    );
    const legGeo = new THREE.CylinderGeometry(0.19, 0.18, 1.15, 6);
    const legs = [
      legGeo.clone().translate(-0.34, 0.57, 0.55),
      legGeo.clone().translate(0.34, 0.57, 0.55),
      legGeo.clone().translate(-0.34, 0.57, -0.58),
      legGeo.clone().translate(0.34, 0.57, -0.58),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, trunk, ...legs]);
  }

  if (species === 'giraffe') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.68, rx: 0.22, ryTop: 0.22, ryBottom: 0.18, offsetY: 1.54 },
        { z: 0.5, rx: 0.28, ryTop: 0.32, ryBottom: 0.28, offsetY: 1.8 },
      ],
      7,
    );
    const neck = buildSweptLockGeometry(
      [new THREE.Vector3(0, 1.84, 0.52), new THREE.Vector3(0, 3.82, 0.98)],
      [0.18, 0.095],
      [0.2, 0.1],
      4,
      6,
    );
    const legGeo = new THREE.CylinderGeometry(0.065, 0.045, 1.48, 5);
    const legs = [
      legGeo.clone().translate(-0.18, 0.74, 0.42),
      legGeo.clone().translate(0.18, 0.74, 0.42),
      legGeo.clone().translate(-0.18, 0.74, -0.45),
      legGeo.clone().translate(0.18, 0.74, -0.45),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, neck, ...legs]);
  }

  if (species === 'ox' || species === 'musk_ox' || species === 'bull' || species === 'water_buffalo' || species === 'rhinoceros' || species === 'hippopotamus') {
    const isHippo = species === 'hippopotamus';
    const legH = isHippo ? 0.44 : species === 'musk_ox' || species === 'rhinoceros' ? 0.56 : 0.68;
    const body = buildZLoftedGeometry(
      [
        { z: -0.68, rx: 0.28, ryTop: 0.28, ryBottom: 0.24, offsetY: legH + 0.34, squircle: 2.2 },
        { z: 0.0, rx: isHippo ? 0.54 : 0.42, ryTop: 0.44, ryBottom: 0.42, offsetY: legH + 0.32, squircle: 2.2 },
        { z: 0.64, rx: 0.32, ryTop: 0.38, ryBottom: 0.32, offsetY: legH + 0.36 },
      ],
      8,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.6, rx: 0.22, ryTop: 0.22, ryBottom: 0.2, offsetY: legH + 0.38 },
        { z: 1.08, rx: 0.16, ryTop: 0.13, ryBottom: 0.13, offsetY: legH + 0.28 },
      ],
      7,
    );
    const legGeo = new THREE.CylinderGeometry(0.1, 0.08, legH, 5);
    const legs = [
      legGeo.clone().translate(-0.22, legH * 0.5, 0.42),
      legGeo.clone().translate(0.22, legH * 0.5, 0.42),
      legGeo.clone().translate(-0.22, legH * 0.5, -0.44),
      legGeo.clone().translate(0.22, legH * 0.5, -0.44),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'kangaroo') {
    const body = buildSweptLockGeometry(
      [new THREE.Vector3(0, 0.4, -0.15), new THREE.Vector3(0, 1.15, 0.22)],
      [0.24, 0.11],
      [0.24, 0.11],
      4,
      7,
    );
    const tail = buildSweptLockGeometry(
      [new THREE.Vector3(0, 0.38, -0.2), new THREE.Vector3(0, 0.16, -1.1)],
      [0.1, 0.03],
      [0.1, 0.03],
      3,
      6,
    );
    return mergeSubGeometries([body, tail]);
  }

  if (species === 'pig') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.4, rx: 0.2, ryTop: 0.2, ryBottom: 0.18, offsetY: 0.36 },
        { z: 0.0, rx: 0.25, ryTop: 0.25, ryBottom: 0.23, offsetY: 0.37 },
        { z: 0.42, rx: 0.16, ryTop: 0.16, ryBottom: 0.15, offsetY: 0.38 },
      ],
      7,
    );
    const legGeo = new THREE.CylinderGeometry(0.045, 0.038, 0.22, 5);
    const legs = [
      legGeo.clone().translate(-0.12, 0.11, 0.22),
      legGeo.clone().translate(0.12, 0.11, 0.22),
      legGeo.clone().translate(-0.12, 0.11, -0.22),
      legGeo.clone().translate(0.12, 0.11, -0.22),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, ...legs]);
  }

  if (species === 'goose' || species === 'swan') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.32, rx: 0.08, ryTop: 0.08, ryBottom: 0.06, offsetY: 0.24 },
        { z: 0.02, rx: 0.2, ryTop: 0.17, ryBottom: 0.14, offsetY: 0.22 },
        { z: 0.28, rx: 0.12, ryTop: 0.12, ryBottom: 0.11, offsetY: 0.26 },
      ],
      7,
    );
    const neck = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.28, 0.22),
        new THREE.Vector3(0, species === 'swan' ? 0.84 : 0.64, 0.36),
      ],
      [0.06, 0.045],
      [0.06, 0.045],
      3,
      6,
    );
    return mergeSubGeometries([body, neck]);
  }

  if (species === 'hare') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.22, rx: 0.12, ryTop: 0.12, ryBottom: 0.1, offsetY: 0.22 },
        { z: 0.18, rx: 0.11, ryTop: 0.12, ryBottom: 0.1, offsetY: 0.24 },
      ],
      7,
    );
    const head = new THREE.SphereGeometry(0.09, 6, 5);
    head.translate(0, 0.33, 0.22);
    const ear = new THREE.ConeGeometry(0.03, 0.22, 5);
    ear.translate(0, 0.5, 0.18);
    return mergeSubGeometries([body, head, ear]);
  }

  // Elk, Moose, Ibex, Antelope, Gazelle
  const s = species === 'moose' ? 1.18 : species === 'elk' ? 1.08 : species === 'ibex' ? 0.8 : 0.92;
  const body = buildZLoftedGeometry(
    [
      { z: -0.58 * s, rx: 0.18 * s, ryTop: 0.18 * s, ryBottom: 0.15 * s, offsetY: 0.98 * s },
      { z: 0.38 * s, rx: 0.24 * s, ryTop: 0.26 * s, ryBottom: 0.24 * s, offsetY: 1.02 * s },
    ],
    7,
  );
  const head = buildSweptLockGeometry(
    [new THREE.Vector3(0, 1.04 * s, 0.38 * s), new THREE.Vector3(0, 1.44 * s, 0.68 * s)],
    [0.12 * s, 0.08 * s],
    [0.13 * s, 0.09 * s],
    3,
    6,
  );
  const legGeo = new THREE.CylinderGeometry(0.055 * s, 0.038 * s, 0.85 * s, 5);
  const legs = [
    legGeo.clone().translate(-0.15 * s, 0.42 * s, 0.32 * s),
    legGeo.clone().translate(0.15 * s, 0.42 * s, 0.32 * s),
    legGeo.clone().translate(-0.15 * s, 0.42 * s, -0.34 * s),
    legGeo.clone().translate(0.15 * s, 0.42 * s, -0.34 * s),
  ];
  legGeo.dispose();
  return mergeSubGeometries([body, head, ...legs]);
}
