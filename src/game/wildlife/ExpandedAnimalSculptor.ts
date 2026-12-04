import * as THREE from 'three';
import {
  buildLoftedGeometry,
  buildSweptLockGeometry,
  mergeSubGeometries,
} from '../characters/CharacterGeometrySculptor';
import {
  buildAvianWing,
  buildSculptedHoofOrPaw,
  buildSculptedQuadrupedLeg,
  buildZLoftedGeometry,
} from './AnimalGeometrySculptor';
import type { AnimalSpecies } from './wildlifeTypes';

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

export function createReptileScaleBumpTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = y * 0.22;
      const stagger = (Math.floor(row) & 1) * 0.5;
      const cellX = (x * 0.22 + stagger) % 1;
      const cellY = row % 1;
      const dx = cellX - 0.5;
      const dy = cellY - 0.5;
      const d = Math.hypot(dx, dy);
      const bump = Math.max(0, 1 - d * 1.85);
      const c = Math.max(40, Math.min(255, Math.round(88 + bump * 140)));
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
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

export function createTurtleShellPatternTexture(
  baseHex: number,
  ringHex: number,
  seed: number,
): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const br = (baseHex >> 16) & 0xff;
  const bg = (baseHex >> 8) & 0xff;
  const bb = baseHex & 0xff;
  const rr = (ringHex >> 16) & 0xff;
  const rg = (ringHex >> 8) & 0xff;
  const rb = ringHex & 0xff;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const scuteX = Math.abs(((u * 5) % 1) - 0.5) * 2;
      const scuteY = Math.abs(((v * 4) % 1) - 0.5) * 2;
      const edge = Math.max(scuteX, scuteY);
      const ring = THREE.MathUtils.smoothstep(edge, 0.62, 0.88);
      const mottling = valueNoise2D(u * 10, v * 10, 10, seed) * 0.25;
      const mix = Math.max(0, Math.min(1, ring * 0.8 + mottling));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(br * (1 - mix) + rr * mix);
      data[idx + 1] = Math.round(bg * (1 - mix) + rg * mix);
      data[idx + 2] = Math.round(bb * (1 - mix) + rb * mix);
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

export function createSnakePatternTexture(
  baseHex: number,
  bandHex: number,
  seed: number,
): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const br = (baseHex >> 16) & 0xff;
  const bg = (baseHex >> 8) & 0xff;
  const bb = baseHex & 0xff;
  const ar = (bandHex >> 16) & 0xff;
  const ag = (bandHex >> 8) & 0xff;
  const ab = bandHex & 0xff;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const dorsal = Math.max(0, 1 - Math.abs(u - 0.5) * 2.4);
      const wave = Math.abs(Math.sin(v * Math.PI * 6 + Math.cos(u * Math.PI * 2) * 0.4));
      const noise = valueNoise2D(u * 12, v * 12, 12, seed) * 0.16;
      const mix = THREE.MathUtils.clamp(dorsal * THREE.MathUtils.smoothstep(wave, 0.55, 0.78) + noise, 0, 1);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(br * (1 - mix) + ar * mix);
      data[idx + 1] = Math.round(bg * (1 - mix) + ag * mix);
      data[idx + 2] = Math.round(bb * (1 - mix) + ab * mix);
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

export function createFishScalePatternTexture(
  dorsalHex: number,
  bellyHex: number,
  stripeHex: number,
): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const dr = (dorsalHex >> 16) & 0xff;
  const dg = (dorsalHex >> 8) & 0xff;
  const db = dorsalHex & 0xff;
  const br = (bellyHex >> 16) & 0xff;
  const bg = (bellyHex >> 8) & 0xff;
  const bb = bellyHex & 0xff;
  const sr = (stripeHex >> 16) & 0xff;
  const sg = (stripeHex >> 8) & 0xff;
  const sb = stripeHex & 0xff;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // theta=0 is u=0.5 (dorsal), u=0/1 is belly
      const dorsalWeight = Math.max(0, 1 - Math.abs(u - 0.5) * 2.1);
      const r0 = br + (dr - br) * dorsalWeight;
      const g0 = bg + (dg - bg) * dorsalWeight;
      const b0 = bb + (db - bb) * dorsalWeight;

      const lateralStripe = Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.24) * 9, 2)) * 0.65;
      const bar = Math.pow(Math.max(0, Math.sin(v * Math.PI * 8)), 4) * dorsalWeight * 0.35;
      const smix = THREE.MathUtils.clamp(lateralStripe + bar, 0, 0.85);
      const scaleTint = 0.92 + 0.08 * Math.sin(x * 0.6 + y * 0.6);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((r0 * (1 - smix) + sr * smix) * scaleTint);
      data[idx + 1] = Math.round((g0 * (1 - smix) + sg * smix) * scaleTint);
      data[idx + 2] = Math.round((b0 * (1 - smix) + sb * smix) * scaleTint);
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

// 1. Reindeer (heavier chest ruff, thick winter neck, palmated wide brow-tine antlers)
export interface ReindeerGeometries {
  torso: THREE.BufferGeometry;
  ruff: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  antlers: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildReindeerGeometries(): ReindeerGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.58, rx: 0.14, ryTop: 0.14, ryBottom: 0.13, offsetY: 0.94 },
      { z: -0.4, rx: 0.25, ryTop: 0.24, ryBottom: 0.23, offsetY: 0.94 },
      { z: -0.05, rx: 0.24, ryTop: 0.25, ryBottom: 0.24, offsetY: 0.93 },
      { z: 0.34, rx: 0.27, ryTop: 0.29, ryBottom: 0.27, offsetY: 0.96 },
      { z: 0.54, rx: 0.17, ryTop: 0.2, ryBottom: 0.18, offsetY: 1.0 },
    ],
    14,
  );
  const ruff = buildZLoftedGeometry(
    [
      { z: 0.24, rx: 0.18, ryTop: 0.12, ryBottom: 0.22, offsetY: 0.88, lobeAmp: 0.08, lobeFreq: 6 },
      { z: 0.44, rx: 0.22, ryTop: 0.16, ryBottom: 0.26, offsetY: 0.92, lobeAmp: 0.09, lobeFreq: 6 },
      { z: 0.62, rx: 0.13, ryTop: 0.12, ryBottom: 0.17, offsetY: 0.99, lobeAmp: 0.07, lobeFreq: 5 },
    ],
    12,
  );
  // Head pivot (0, 1.02, 0.44)
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.02, -0.02),
      new THREE.Vector3(0, 0.12, 0.12),
      new THREE.Vector3(0, 0.25, 0.26),
    ],
    [0.16, 0.135, 0.115],
    [0.18, 0.15, 0.125],
    7,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.18, rx: 0.11, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.27 },
      { z: 0.32, rx: 0.12, ryTop: 0.12, ryBottom: 0.11, offsetY: 0.26 },
      { z: 0.48, rx: 0.072, ryTop: 0.068, ryBottom: 0.065, offsetY: 0.22 },
      { z: 0.56, rx: 0.048, ryTop: 0.046, ryBottom: 0.042, offsetY: 0.21 },
    ],
    12,
  );
  const earL = buildSweptLockGeometry(
    [new THREE.Vector3(-0.1, 0.33, 0.24), new THREE.Vector3(-0.18, 0.39, 0.22)],
    [0.028, 0.012],
    [0.016, 0.008],
    4,
    7,
  );
  const earR = buildSweptLockGeometry(
    [new THREE.Vector3(0.1, 0.33, 0.24), new THREE.Vector3(0.18, 0.39, 0.22)],
    [0.028, 0.012],
    [0.016, 0.008],
    4,
    7,
  );
  const neckAndHead = mergeSubGeometries([neck, skull, earL, earR]);

  const nose = new THREE.SphereGeometry(0.036, 7, 5);
  nose.translate(0, 0.215, 0.565);
  const eyeL = new THREE.SphereGeometry(0.022, 6, 5);
  eyeL.translate(-0.1, 0.29, 0.36);
  const eyeR = new THREE.SphereGeometry(0.022, 6, 5);
  eyeR.translate(0.1, 0.29, 0.36);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  // Palmated sweeping reindeer rack with forward brow shovel
  const antlerParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    antlerParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.06, 0.35, 0.24),
          new THREE.Vector3(s * 0.16, 0.54, 0.12),
          new THREE.Vector3(s * 0.26, 0.72, 0.18),
          new THREE.Vector3(s * 0.24, 0.88, 0.32),
        ],
        [0.024, 0.022, 0.026, 0.01],
        [0.024, 0.022, 0.014, 0.006],
        8,
        7,
      ),
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.11, 0.44, 0.18),
          new THREE.Vector3(s * 0.09, 0.49, 0.36),
          new THREE.Vector3(s * 0.06, 0.48, 0.48),
        ],
        [0.018, 0.03, 0.012],
        [0.014, 0.016, 0.006],
        5,
        6,
      ),
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.22, 0.65, 0.15),
          new THREE.Vector3(s * 0.32, 0.78, 0.14),
          new THREE.Vector3(s * 0.34, 0.87, 0.19),
        ],
        [0.016, 0.022, 0.008],
        [0.014, 0.012, 0.005],
        5,
        6,
      ),
    );
  }
  const antlers = mergeSubGeometries(antlerParts);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.05, -0.09)],
    [0.045, 0.014],
    [0.04, 0.012],
    4,
    6,
  );
  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.8,
    upperRx: 0.072,
    upperRz: 0.082,
    midRx: 0.048,
    midRz: 0.052,
    ankleRx: 0.036,
    ankleRz: 0.038,
    hockOffsetZ: 0.012,
    pawForwardZ: 0.02,
    topExtension: 0.18,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.8,
    upperRx: 0.088,
    upperRz: 0.1,
    midRx: 0.052,
    midRz: 0.058,
    ankleRx: 0.038,
    ankleRz: 0.04,
    hockOffsetZ: -0.042,
    pawForwardZ: 0.02,
    topExtension: 0.18,
  });
  const hoof = buildSculptedHoofOrPaw(0.048, 0.055, 0.058, 0.045, -0.82);

  return { torso, ruff, neckAndHead, noseAndEyes, antlers, tail, frontLeg, hindLeg, hoof };
}

// 2. Polar Bear (distinct elongated Arctic neck & tapered skull, massive shoulders, wide paws)
export interface PolarBearGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  claws: THREE.BufferGeometry;
}

export function buildPolarBearGeometries(): PolarBearGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.78, rx: 0.26, ryTop: 0.25, ryBottom: 0.23, offsetY: 0.82 },
      { z: -0.5, rx: 0.43, ryTop: 0.41, ryBottom: 0.39, offsetY: 0.82 },
      { z: -0.06, rx: 0.44, ryTop: 0.42, ryBottom: 0.42, offsetY: 0.8 },
      { z: 0.34, rx: 0.42, ryTop: 0.45, ryBottom: 0.41, offsetY: 0.82 },
      { z: 0.68, rx: 0.28, ryTop: 0.3, ryBottom: 0.28, offsetY: 0.86 },
    ],
    14,
  );
  // Head pivot (0, 0.9, 0.58) - noticeably longer neck & Roman-nose skull than Grizzly
  const neckAndSkull = buildZLoftedGeometry(
    [
      { z: -0.06, rx: 0.22, ryTop: 0.22, ryBottom: 0.22, offsetY: 0.02 },
      { z: 0.16, rx: 0.2, ryTop: 0.19, ryBottom: 0.19, offsetY: 0.07 },
      { z: 0.36, rx: 0.19, ryTop: 0.18, ryBottom: 0.17, offsetY: 0.09 },
      { z: 0.56, rx: 0.115, ryTop: 0.11, ryBottom: 0.095, offsetY: 0.05 },
      { z: 0.7, rx: 0.075, ryTop: 0.068, ryBottom: 0.062, offsetY: 0.035 },
    ],
    14,
  );
  const earL = new THREE.SphereGeometry(0.048, 7, 6);
  earL.scale(0.85, 1.0, 0.55);
  earL.translate(-0.145, 0.24, 0.26);
  const earR = earL.clone();
  earR.translate(0.29, 0, 0);
  const head = mergeSubGeometries([neckAndSkull, earL, earR]);

  const nose = new THREE.SphereGeometry(0.044, 7, 6);
  nose.scale(1.1, 0.88, 1.0);
  nose.translate(0, 0.04, 0.705);
  const eyeL = new THREE.SphereGeometry(0.022, 6, 5);
  eyeL.translate(-0.105, 0.125, 0.46);
  const eyeR = new THREE.SphereGeometry(0.022, 6, 5);
  eyeR.translate(0.105, 0.125, 0.46);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  const tail = new THREE.SphereGeometry(0.08, 7, 6);
  tail.scale(0.85, 0.85, 1.2);

  const frontLeg = buildSculptedQuadrupedLeg({
    height: 0.58,
    upperRx: 0.145,
    upperRz: 0.155,
    midRx: 0.125,
    midRz: 0.135,
    ankleRx: 0.128,
    ankleRz: 0.155,
    hockOffsetZ: 0.01,
    pawForwardZ: 0.045,
    topExtension: 0.2,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 0.58,
    upperRx: 0.16,
    upperRz: 0.18,
    midRx: 0.125,
    midRz: 0.14,
    ankleRx: 0.125,
    ankleRz: 0.155,
    hockOffsetZ: -0.04,
    pawForwardZ: 0.045,
    topExtension: 0.2,
  });
  const clawParts: THREE.BufferGeometry[] = [];
  for (const cx of [-0.06, -0.02, 0.02, 0.06]) {
    const c = new THREE.ConeGeometry(0.014, 0.05, 5);
    c.rotateX(Math.PI * 0.46);
    c.translate(cx, -0.57, 0.16);
    clawParts.push(c);
  }
  const claws = mergeSubGeometries(clawParts);

  return { torso, head, noseAndEyes, tail, frontLeg, hindLeg, claws };
}

// 3. Fox (Red Fox + Arctic Fox + oversized Fennec Ears!)
export interface FoxGeometries {
  torso: THREE.BufferGeometry;
  chestRuff: THREE.BufferGeometry;
  skull: THREE.BufferGeometry;
  regularEars: THREE.BufferGeometry;
  fennecEars: THREE.BufferGeometry;
  snoutMask: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  tailTip: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  paw: THREE.BufferGeometry;
}

export function buildFoxGeometries(): FoxGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.34, rx: 0.085, ryTop: 0.095, ryBottom: 0.085, offsetY: 0.34 },
      { z: -0.14, rx: 0.125, ryTop: 0.135, ryBottom: 0.12, offsetY: 0.34 },
      { z: 0.12, rx: 0.13, ryTop: 0.14, ryBottom: 0.13, offsetY: 0.35 },
      { z: 0.28, rx: 0.095, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.37 },
    ],
    12,
  );
  const chestRuff = buildZLoftedGeometry(
    [
      { z: 0.06, rx: 0.085, ryTop: 0.04, ryBottom: 0.11, offsetY: 0.28 },
      { z: 0.25, rx: 0.1, ryTop: 0.06, ryBottom: 0.13, offsetY: 0.32 },
      { z: 0.34, rx: 0.075, ryTop: 0.05, ryBottom: 0.09, offsetY: 0.36 },
    ],
    10,
  );
  // Head pivot (0, 0.42, 0.25)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.085, ryTop: 0.088, ryBottom: 0.078, offsetY: 0.02 },
      { z: 0.09, rx: 0.096, ryTop: 0.092, ryBottom: 0.08, offsetY: 0.03 },
      { z: 0.18, rx: 0.055, ryTop: 0.05, ryBottom: 0.048, offsetY: 0.015 },
      { z: 0.28, rx: 0.024, ryTop: 0.022, ryBottom: 0.02, offsetY: 0.005 },
    ],
    12,
  );
  const regL = new THREE.ConeGeometry(0.04, 0.11, 6);
  regL.rotateZ(0.24);
  regL.rotateX(0.14);
  regL.translate(-0.065, 0.14, 0.04);
  const regR = new THREE.ConeGeometry(0.04, 0.11, 6);
  regR.rotateZ(-0.24);
  regR.rotateX(0.14);
  regR.translate(0.065, 0.14, 0.04);
  const regularEars = mergeSubGeometries([regL, regR]);

  // Oversized desert Fennec ears
  const fenL = new THREE.ConeGeometry(0.056, 0.2, 6);
  fenL.scale(1.1, 1.0, 0.58);
  fenL.rotateZ(0.45);
  fenL.rotateX(0.1);
  fenL.translate(-0.095, 0.175, 0.035);
  const fenR = new THREE.ConeGeometry(0.056, 0.2, 6);
  fenR.scale(1.1, 1.0, 0.58);
  fenR.rotateZ(-0.45);
  fenR.rotateX(0.1);
  fenR.translate(0.095, 0.175, 0.035);
  const fennecEars = mergeSubGeometries([fenL, fenR]);

  const snoutMask = buildZLoftedGeometry(
    [
      { z: 0.12, rx: 0.065, ryTop: 0.02, ryBottom: 0.048, offsetY: -0.005 },
      { z: 0.26, rx: 0.028, ryTop: 0.016, ryBottom: 0.026, offsetY: -0.002 },
    ],
    8,
  );
  const nose = new THREE.SphereGeometry(0.018, 6, 5);
  nose.translate(0, 0.008, 0.285);
  const eyeL = new THREE.SphereGeometry(0.016, 6, 5);
  eyeL.translate(-0.055, 0.058, 0.13);
  const eyeR = new THREE.SphereGeometry(0.016, 6, 5);
  eyeR.translate(0.055, 0.058, 0.13);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  // Bushy signature fox tail + white tip
  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.01, -0.14),
      new THREE.Vector3(0, -0.02, -0.28),
    ],
    [0.055, 0.088, 0.062],
    [0.055, 0.088, 0.062],
    6,
    9,
  );
  const tailTip = buildSweptLockGeometry(
    [new THREE.Vector3(0, -0.02, -0.26), new THREE.Vector3(0, -0.05, -0.39)],
    [0.062, 0.014],
    [0.062, 0.014],
    4,
    8,
  );

  const leg = buildSculptedQuadrupedLeg({
    height: 0.28,
    upperRx: 0.042,
    upperRz: 0.048,
    midRx: 0.03,
    midRz: 0.034,
    ankleRx: 0.022,
    ankleRz: 0.024,
    hockOffsetZ: -0.012,
    pawForwardZ: 0.012,
    topExtension: 0.12,
  });
  const paw = buildSculptedHoofOrPaw(0.028, 0.034, 0.038, 0.024, -0.29);

  return {
    torso,
    chestRuff,
    skull,
    regularEars,
    fennecEars,
    snoutMask,
    noseAndEyes,
    tail,
    tailTip,
    leg,
    paw,
  };
}

// 4. Wild Boar (bristled ridge, barrel body, broad snout disc, curved tusks)
export interface BoarGeometries {
  torso: THREE.BufferGeometry;
  mane: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  snout: THREE.BufferGeometry;
  tusks: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  hoof: THREE.BufferGeometry;
}

export function buildBoarGeometries(): BoarGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.46, rx: 0.16, ryTop: 0.17, ryBottom: 0.14, offsetY: 0.44 },
      { z: -0.2, rx: 0.24, ryTop: 0.25, ryBottom: 0.22, offsetY: 0.45 },
      { z: 0.12, rx: 0.27, ryTop: 0.3, ryBottom: 0.26, offsetY: 0.47 },
      { z: 0.36, rx: 0.24, ryTop: 0.29, ryBottom: 0.24, offsetY: 0.48 },
      { z: 0.48, rx: 0.16, ryTop: 0.2, ryBottom: 0.16, offsetY: 0.49 },
    ],
    14,
  );
  const mane = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.63, -0.25),
      new THREE.Vector3(0, 0.74, 0.05),
      new THREE.Vector3(0, 0.79, 0.34),
      new THREE.Vector3(0, 0.72, 0.48),
    ],
    [0.035, 0.05, 0.055, 0.03],
    [0.05, 0.08, 0.09, 0.05],
    6,
    7,
  );
  // Head pivot (0, 0.5, 0.44)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.16, ryTop: 0.17, ryBottom: 0.15, offsetY: 0.02 },
      { z: 0.14, rx: 0.15, ryTop: 0.15, ryBottom: 0.14, offsetY: 0.0 },
      { z: 0.3, rx: 0.085, ryTop: 0.08, ryBottom: 0.075, offsetY: -0.04 },
    ],
    12,
  );
  const earL = new THREE.ConeGeometry(0.044, 0.1, 6);
  earL.scale(0.8, 1.0, 0.45);
  earL.rotateZ(0.5);
  earL.translate(-0.14, 0.15, 0.04);
  const earR = new THREE.ConeGeometry(0.044, 0.1, 6);
  earR.scale(0.8, 1.0, 0.45);
  earR.rotateZ(-0.5);
  earR.translate(0.14, 0.15, 0.04);
  const head = mergeSubGeometries([skull, earL, earR]);

  const snout = buildZLoftedGeometry(
    [
      { z: 0.28, rx: 0.08, ryTop: 0.072, ryBottom: 0.068, offsetY: -0.042 },
      { z: 0.37, rx: 0.068, ryTop: 0.065, ryBottom: 0.058, offsetY: -0.048 },
    ],
    10,
  );
  const tuskParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    tuskParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.065, -0.06, 0.25),
          new THREE.Vector3(s * 0.11, -0.03, 0.31),
          new THREE.Vector3(s * 0.115, 0.04, 0.33),
        ],
        [0.018, 0.013, 0.005],
        [0.018, 0.013, 0.005],
        5,
        6,
      ),
    );
  }
  const tusks = mergeSubGeometries(tuskParts);

  const eyeL = new THREE.SphereGeometry(0.018, 6, 5);
  eyeL.translate(-0.11, 0.06, 0.14);
  const eyeR = new THREE.SphereGeometry(0.018, 6, 5);
  eyeR.translate(0.11, 0.06, 0.14);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.02, -0.06, -0.08),
      new THREE.Vector3(-0.01, -0.14, -0.11),
    ],
    [0.018, 0.014, 0.022],
    [0.018, 0.014, 0.022],
    4,
    6,
  );

  const leg = buildSculptedQuadrupedLeg({
    height: 0.32,
    upperRx: 0.065,
    upperRz: 0.075,
    midRx: 0.046,
    midRz: 0.05,
    ankleRx: 0.035,
    ankleRz: 0.038,
    hockOffsetZ: -0.01,
    pawForwardZ: 0.014,
    topExtension: 0.14,
  });
  const hoof = buildSculptedHoofOrPaw(0.038, 0.042, 0.048, 0.036, -0.33);

  return { torso, mane, head, snout, tusks, eyes, tail, leg, hoof };
}

// 5. Squirrel (nimble arched body, S-plume bushy tail, tufted ears)
export interface SquirrelGeometries {
  torso: THREE.BufferGeometry;
  belly: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  noseAndEyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildSquirrelGeometries(): SquirrelGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.16, rx: 0.06, ryTop: 0.07, ryBottom: 0.055, offsetY: 0.12 },
      { z: -0.04, rx: 0.088, ryTop: 0.095, ryBottom: 0.08, offsetY: 0.13 },
      { z: 0.1, rx: 0.072, ryTop: 0.082, ryBottom: 0.07, offsetY: 0.14 },
    ],
    10,
  );
  const belly = buildZLoftedGeometry(
    [
      { z: -0.11, rx: 0.05, ryTop: 0.02, ryBottom: 0.055, offsetY: 0.09 },
      { z: 0.06, rx: 0.055, ryTop: 0.02, ryBottom: 0.058, offsetY: 0.098 },
    ],
    8,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.055, ryTop: 0.056, ryBottom: 0.05, offsetY: 0.02 },
      { z: 0.06, rx: 0.058, ryTop: 0.054, ryBottom: 0.048, offsetY: 0.022 },
      { z: 0.12, rx: 0.028, ryTop: 0.024, ryBottom: 0.022, offsetY: 0.01 },
    ],
    10,
  );
  const earL = new THREE.ConeGeometry(0.018, 0.055, 5);
  earL.translate(-0.038, 0.08, 0.015);
  const earR = earL.clone();
  earR.translate(0.076, 0, 0);
  const head = mergeSubGeometries([skull, earL, earR]);

  const nose = new THREE.SphereGeometry(0.012, 5, 5);
  nose.translate(0, 0.014, 0.124);
  const eyeL = new THREE.SphereGeometry(0.013, 6, 5);
  eyeL.translate(-0.044, 0.036, 0.065);
  const eyeR = eyeL.clone();
  eyeR.translate(0.088, 0, 0);
  const noseAndEyes = mergeSubGeometries([nose, eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.14, -0.09),
      new THREE.Vector3(0, 0.29, -0.02),
      new THREE.Vector3(0, 0.34, 0.08),
    ],
    [0.038, 0.072, 0.085, 0.048],
    [0.042, 0.078, 0.092, 0.05],
    7,
    8,
  );

  const leg = buildSculptedQuadrupedLeg({
    height: 0.095,
    upperRx: 0.026,
    upperRz: 0.032,
    midRx: 0.02,
    midRz: 0.024,
    ankleRx: 0.016,
    ankleRz: 0.022,
    topExtension: 0.04,
    radialSegments: 7,
  });

  return { torso, belly, head, noseAndEyes, tail, leg };
}

// 6. Mountain Eagle (broad gliding wingspan, hooked raptor beak, feathered legs & talons)
export interface EagleGeometries {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  beak: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildEagleGeometries(): EagleGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.34, rx: 0.06, ryTop: 0.05, ryBottom: 0.05, offsetY: 0.28 },
      { z: -0.1, rx: 0.15, ryTop: 0.14, ryBottom: 0.13, offsetY: 0.3 },
      { z: 0.14, rx: 0.165, ryTop: 0.16, ryBottom: 0.16, offsetY: 0.34 },
      { z: 0.3, rx: 0.095, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.4 },
    ],
    14,
  );
  // Head pivot (0, 0.44, 0.24)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.088, ryTop: 0.092, ryBottom: 0.084, offsetY: 0.04 },
      { z: 0.08, rx: 0.095, ryTop: 0.095, ryBottom: 0.086, offsetY: 0.06 },
      { z: 0.18, rx: 0.06, ryTop: 0.058, ryBottom: 0.052, offsetY: 0.05 },
    ],
    12,
  );
  const browL = buildSweptLockGeometry(
    [new THREE.Vector3(-0.075, 0.105, 0.04), new THREE.Vector3(-0.06, 0.095, 0.14)],
    [0.018, 0.014],
    [0.014, 0.01],
    3,
    6,
  );
  const browR = buildSweptLockGeometry(
    [new THREE.Vector3(0.075, 0.105, 0.04), new THREE.Vector3(0.06, 0.095, 0.14)],
    [0.018, 0.014],
    [0.014, 0.01],
    3,
    6,
  );
  const head = mergeSubGeometries([skull, browL, browR]);

  const beak = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.055, 0.17),
      new THREE.Vector3(0, 0.05, 0.25),
      new THREE.Vector3(0, 0.005, 0.28),
    ],
    [0.032, 0.022, 0.005],
    [0.036, 0.026, 0.005],
    5,
    8,
  );

  const eyeL = new THREE.SphereGeometry(0.018, 6, 5);
  eyeL.translate(-0.072, 0.076, 0.11);
  const eyeR = eyeL.clone();
  eyeR.translate(0.144, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const makeEagleWing = (side: -1 | 1) =>
    buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.26, 0.03, -0.02),
        new THREE.Vector3(side * 0.58, 0.02, -0.08),
        new THREE.Vector3(side * 0.88, 0.04, -0.18),
      ],
      [0.14, 0.15, 0.11, 0.03],
      [0.024, 0.02, 0.014, 0.006],
      8,
      9,
    );
  const wingL = makeEagleWing(-1);
  const wingR = makeEagleWing(1);

  const tailParts: THREE.BufferGeometry[] = [];
  for (let i = -2; i <= 2; i++) {
    tailParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(i * 0.022, 0, 0),
          new THREE.Vector3(i * 0.068, 0.01, -0.22),
          new THREE.Vector3(i * 0.098, 0.015, -0.38),
        ],
        [0.045, 0.052, 0.026],
        [0.01, 0.008, 0.005],
        4,
        6,
      ),
    );
  }
  const tail = mergeSubGeometries(tailParts);

  const thigh = buildSculptedQuadrupedLeg({
    height: 0.22,
    upperRx: 0.042,
    upperRz: 0.048,
    midRx: 0.024,
    midRz: 0.026,
    ankleRx: 0.016,
    ankleRz: 0.018,
    topExtension: 0.06,
    radialSegments: 7,
  });
  const claw = buildSweptLockGeometry(
    [new THREE.Vector3(0, -0.22, 0), new THREE.Vector3(0, -0.24, 0.07)],
    [0.014, 0.006],
    [0.012, 0.005],
    3,
    5,
  );
  const leg = mergeSubGeometries([thigh, claw]);

  return { body, head, beak, eyes, wingL, wingR, tail, leg };
}

// 7. River Duck (buoyant boat torso, graceful neck, broad flat bill, webbed feet)
export interface DuckGeometries {
  body: THREE.BufferGeometry;
  headAndNeck: THREE.BufferGeometry;
  bill: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildDuckGeometries(): DuckGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.28, rx: 0.05, ryTop: 0.05, ryBottom: 0.04, offsetY: 0.16 },
      { z: -0.12, rx: 0.14, ryTop: 0.12, ryBottom: 0.11, offsetY: 0.15 },
      { z: 0.06, rx: 0.155, ryTop: 0.13, ryBottom: 0.125, offsetY: 0.15 },
      { z: 0.22, rx: 0.11, ryTop: 0.115, ryBottom: 0.11, offsetY: 0.18 },
    ],
    14,
  );
  // Head pivot (0, 0.22, 0.17)
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.02, -0.02),
      new THREE.Vector3(0, 0.08, 0.02),
      new THREE.Vector3(0, 0.17, 0.04),
    ],
    [0.072, 0.052, 0.05],
    [0.078, 0.056, 0.054],
    6,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.068, ryTop: 0.068, ryBottom: 0.062, offsetY: 0.18 },
      { z: 0.06, rx: 0.072, ryTop: 0.07, ryBottom: 0.064, offsetY: 0.19 },
      { z: 0.12, rx: 0.05, ryTop: 0.048, ryBottom: 0.044, offsetY: 0.185 },
    ],
    12,
  );
  const headAndNeck = mergeSubGeometries([neck, skull]);

  const bill = buildZLoftedGeometry(
    [
      { z: 0.11, rx: 0.046, ryTop: 0.02, ryBottom: 0.015, offsetY: 0.172 },
      { z: 0.19, rx: 0.042, ryTop: 0.014, ryBottom: 0.011, offsetY: 0.168 },
      { z: 0.23, rx: 0.028, ryTop: 0.01, ryBottom: 0.008, offsetY: 0.165 },
    ],
    10,
  );

  const eyeL = new THREE.SphereGeometry(0.014, 6, 5);
  eyeL.translate(-0.055, 0.205, 0.075);
  const eyeR = eyeL.clone();
  eyeR.translate(0.11, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const wingL = buildAvianWing(-1);
  wingL.scale(1.25, 1.15, 1.35);
  const wingR = buildAvianWing(1);
  wingR.scale(1.25, 1.15, 1.35);

  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.045, -0.14)],
    [0.055, 0.016],
    [0.022, 0.006],
    4,
    7,
  );

  const shank = new THREE.CylinderGeometry(0.013, 0.01, 0.09, 6);
  shank.translate(0, -0.045, 0);
  const foot = buildZLoftedGeometry(
    [
      { z: -0.01, rx: 0.016, ryTop: 0.008, ryBottom: 0.006, offsetY: -0.09 },
      { z: 0.06, rx: 0.042, ryTop: 0.006, ryBottom: 0.006, offsetY: -0.09 },
    ],
    6,
  );
  const leg = mergeSubGeometries([shank, foot]);

  return { body, headAndNeck, bill, eyes, wingL, wingR, tail, leg };
}

// 8. Pond Frog (broad crouching torso, bulging dorsal eyes, springy folded hind legs)
export interface FrogGeometries {
  body: THREE.BufferGeometry;
  belly: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  foreLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
}

export function buildFrogGeometries(): FrogGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.18, rx: 0.09, ryTop: 0.07, ryBottom: 0.05, offsetY: 0.08 },
      { z: -0.06, rx: 0.145, ryTop: 0.105, ryBottom: 0.075, offsetY: 0.1 },
      { z: 0.06, rx: 0.135, ryTop: 0.095, ryBottom: 0.075, offsetY: 0.12 },
      { z: 0.17, rx: 0.1, ryTop: 0.075, ryBottom: 0.06, offsetY: 0.125 },
      { z: 0.22, rx: 0.055, ryTop: 0.04, ryBottom: 0.035, offsetY: 0.115 },
    ],
    12,
  );
  const belly = buildZLoftedGeometry(
    [
      { z: -0.14, rx: 0.08, ryTop: 0.02, ryBottom: 0.05, offsetY: 0.065 },
      { z: 0.08, rx: 0.1, ryTop: 0.025, ryBottom: 0.06, offsetY: 0.075 },
    ],
    10,
  );

  const eyeBaseL = new THREE.SphereGeometry(0.034, 8, 6);
  eyeBaseL.translate(-0.07, 0.175, 0.13);
  const eyeBaseR = eyeBaseL.clone();
  eyeBaseR.translate(0.14, 0, 0);
  const eyes = mergeSubGeometries([eyeBaseL, eyeBaseR]);

  const foreLeg = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.05, 0.04),
      new THREE.Vector3(0, -0.085, 0.08),
    ],
    [0.026, 0.02, 0.026],
    [0.026, 0.02, 0.01],
    4,
    6,
  );
  const hindLeg = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.055, -0.065),
      new THREE.Vector3(0, -0.065, -0.025),
      new THREE.Vector3(0, -0.085, 0.07),
    ],
    [0.044, 0.036, 0.024, 0.032],
    [0.048, 0.038, 0.024, 0.012],
    6,
    7,
  );

  return { body, belly, eyes, foreLeg, hindLeg };
}

// 9. River Turtle (domed carapace shell, plastron, extendable head, 4 paddle legs)
export interface TurtleGeometries {
  shell: THREE.BufferGeometry;
  plastron: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
}

export function buildTurtleGeometries(): TurtleGeometries {
  const shell = buildZLoftedGeometry(
    [
      { z: -0.32, rx: 0.12, ryTop: 0.07, ryBottom: 0.02, offsetY: 0.12, squircle: 2.3 },
      { z: -0.16, rx: 0.26, ryTop: 0.175, ryBottom: 0.025, offsetY: 0.12, squircle: 2.2 },
      { z: 0.0, rx: 0.29, ryTop: 0.195, ryBottom: 0.025, offsetY: 0.12, squircle: 2.2 },
      { z: 0.16, rx: 0.25, ryTop: 0.165, ryBottom: 0.025, offsetY: 0.12, squircle: 2.2 },
      { z: 0.3, rx: 0.11, ryTop: 0.065, ryBottom: 0.02, offsetY: 0.12, squircle: 2.3 },
    ],
    14,
  );
  const plastron = buildZLoftedGeometry(
    [
      { z: -0.28, rx: 0.1, ryTop: 0.02, ryBottom: 0.04, offsetY: 0.1 },
      { z: 0.0, rx: 0.23, ryTop: 0.03, ryBottom: 0.055, offsetY: 0.098 },
      { z: 0.26, rx: 0.11, ryTop: 0.02, ryBottom: 0.04, offsetY: 0.1 },
    ],
    12,
  );
  // Head pivot (0, 0.13, 0.27)
  const neck = buildSweptLockGeometry(
    [new THREE.Vector3(0, -0.01, -0.02), new THREE.Vector3(0, 0.02, 0.12)],
    [0.052, 0.046],
    [0.052, 0.046],
    4,
    8,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.09, rx: 0.062, ryTop: 0.055, ryBottom: 0.048, offsetY: 0.026 },
      { z: 0.2, rx: 0.045, ryTop: 0.038, ryBottom: 0.034, offsetY: 0.022 },
    ],
    10,
  );
  const head = mergeSubGeometries([neck, skull]);

  const eyeL = new THREE.SphereGeometry(0.013, 6, 5);
  eyeL.translate(-0.046, 0.044, 0.155);
  const eyeR = eyeL.clone();
  eyeR.translate(0.092, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const leg = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.045, 0.035),
      new THREE.Vector3(0, -0.088, 0.065),
    ],
    [0.046, 0.04, 0.044],
    [0.036, 0.028, 0.016],
    4,
    7,
  );
  const tail = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.03, -0.14)],
    [0.034, 0.008],
    [0.03, 0.008],
    4,
    6,
  );

  return { shell, plastron, head, eyes, leg, tail };
}

// 10. Crocodile (armored dorsal scutes, elongated toothy snout, muscular swimming tail)
export interface CrocodileGeometries {
  torso: THREE.BufferGeometry;
  scutes: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  teethAndEyes: THREE.BufferGeometry;
  tailBase: THREE.BufferGeometry;
  tailTip: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
}

export function buildCrocodileGeometries(): CrocodileGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.7, rx: 0.18, ryTop: 0.13, ryBottom: 0.09, offsetY: 0.22, squircle: 2.3 },
      { z: -0.25, rx: 0.27, ryTop: 0.17, ryBottom: 0.12, offsetY: 0.22, squircle: 2.3 },
      { z: 0.25, rx: 0.26, ryTop: 0.165, ryBottom: 0.12, offsetY: 0.22, squircle: 2.3 },
      { z: 0.62, rx: 0.19, ryTop: 0.13, ryBottom: 0.1, offsetY: 0.23, squircle: 2.2 },
    ],
    14,
  );

  const scuteParts: THREE.BufferGeometry[] = [];
  for (let zi = -3; zi <= 3; zi++) {
    for (const sx of [-0.08, 0.08]) {
      const c = new THREE.ConeGeometry(0.036, 0.068, 4);
      c.scale(0.8, 1.0, 1.5);
      c.translate(sx, 0.37, zi * 0.18);
      scuteParts.push(c);
    }
  }
  const scutes = mergeSubGeometries(scuteParts);

  // Head pivot (0, 0.23, 0.58)
  const skull = buildZLoftedGeometry(
    [
      { z: -0.04, rx: 0.18, ryTop: 0.13, ryBottom: 0.09, offsetY: 0.02, squircle: 2.2 },
      { z: 0.18, rx: 0.16, ryTop: 0.11, ryBottom: 0.08, offsetY: 0.01, squircle: 2.3 },
      { z: 0.48, rx: 0.095, ryTop: 0.065, ryBottom: 0.055, offsetY: -0.01, squircle: 2.3 },
      { z: 0.72, rx: 0.065, ryTop: 0.048, ryBottom: 0.04, offsetY: -0.015, squircle: 2.2 },
    ],
    12,
  );
  const browL = new THREE.SphereGeometry(0.036, 6, 5);
  browL.translate(-0.085, 0.125, 0.14);
  const browR = browL.clone();
  browR.translate(0.17, 0, 0);
  const head = mergeSubGeometries([skull, browL, browR]);

  const toothParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (let t = 0; t < 4; t++) {
      const tooth = new THREE.ConeGeometry(0.012, 0.036, 4);
      tooth.rotateX(Math.PI);
      tooth.translate(s * (0.095 - t * 0.012), -0.032, 0.26 + t * 0.12);
      toothParts.push(tooth);
    }
    const eye = new THREE.SphereGeometry(0.018, 6, 5);
    eye.translate(s * 0.088, 0.135, 0.15);
    toothParts.push(eye);
  }
  const teethAndEyes = mergeSubGeometries(toothParts);

  const tailBase = buildZLoftedGeometry(
    [
      { z: -0.65, rx: 0.09, ryTop: 0.11, ryBottom: 0.06, offsetY: -0.01 },
      { z: 0.02, rx: 0.165, ryTop: 0.13, ryBottom: 0.08, offsetY: 0.0 },
    ],
    10,
  );
  const tailTip = buildZLoftedGeometry(
    [
      { z: -0.72, rx: 0.018, ryTop: 0.075, ryBottom: 0.03, offsetY: -0.01 },
      { z: 0.02, rx: 0.09, ryTop: 0.11, ryBottom: 0.05, offsetY: -0.01 },
    ],
    8,
  );

  const leg = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.09, 0.05),
      new THREE.Vector3(0, -0.18, 0.1),
    ],
    [0.068, 0.052, 0.062],
    [0.068, 0.052, 0.024],
    4,
    7,
  );

  return { torso, scutes, head, teethAndEyes, tailBase, tailTip, leg };
}

// 11. Desert Camel (distinct dorsal hump, curved low-dipping S-neck, padded feet)
export interface CamelGeometries {
  torsoAndHump: THREE.BufferGeometry;
  neckAndHead: THREE.BufferGeometry;
  eyesAndNostrils: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  frontLeg: THREE.BufferGeometry;
  hindLeg: THREE.BufferGeometry;
  footPad: THREE.BufferGeometry;
}

export function buildCamelGeometries(): CamelGeometries {
  const torsoAndHump = buildZLoftedGeometry(
    [
      { z: -0.72, rx: 0.19, ryTop: 0.22, ryBottom: 0.18, offsetY: 1.24 },
      { z: -0.42, rx: 0.32, ryTop: 0.36, ryBottom: 0.28, offsetY: 1.26 },
      { z: -0.06, rx: 0.34, ryTop: 0.62, ryBottom: 0.34, offsetY: 1.3 }, // Signature tall Dromedary Hump
      { z: 0.28, rx: 0.33, ryTop: 0.42, ryBottom: 0.35, offsetY: 1.28 },
      { z: 0.58, rx: 0.26, ryTop: 0.32, ryBottom: 0.28, offsetY: 1.26 },
      { z: 0.72, rx: 0.16, ryTop: 0.2, ryBottom: 0.18, offsetY: 1.22 },
    ],
    14,
  );

  // Head pivot (0, 1.2, 0.62): dramatic downward dip then soaring rise to camel skull
  const neck = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.0, -0.04),
      new THREE.Vector3(0, -0.14, 0.2),
      new THREE.Vector3(0, 0.14, 0.44),
      new THREE.Vector3(0, 0.52, 0.56),
      new THREE.Vector3(0, 0.64, 0.6),
    ],
    [0.16, 0.12, 0.115, 0.105, 0.095],
    [0.18, 0.135, 0.125, 0.115, 0.105],
    10,
    10,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: 0.52, rx: 0.11, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.66 },
      { z: 0.7, rx: 0.115, ryTop: 0.11, ryBottom: 0.095, offsetY: 0.65 },
      { z: 0.88, rx: 0.078, ryTop: 0.072, ryBottom: 0.068, offsetY: 0.6 },
      { z: 0.96, rx: 0.06, ryTop: 0.058, ryBottom: 0.055, offsetY: 0.58 },
    ],
    12,
  );
  const earL = new THREE.SphereGeometry(0.038, 6, 5);
  earL.scale(0.85, 1.0, 0.6);
  earL.translate(-0.11, 0.75, 0.59);
  const earR = earL.clone();
  earR.translate(0.22, 0, 0);
  const neckAndHead = mergeSubGeometries([neck, skull, earL, earR]);

  const eyeL = new THREE.SphereGeometry(0.022, 6, 5);
  eyeL.translate(-0.105, 0.685, 0.73);
  const eyeR = eyeL.clone();
  eyeR.translate(0.21, 0, 0);
  const eyesAndNostrils = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.25, -0.06),
      new THREE.Vector3(0, -0.45, -0.04),
    ],
    [0.032, 0.022, 0.045],
    [0.032, 0.022, 0.045],
    5,
    6,
  );

  const frontLeg = buildSculptedQuadrupedLeg({
    height: 1.06,
    upperRx: 0.088,
    upperRz: 0.1,
    midRx: 0.055,
    midRz: 0.06,
    ankleRx: 0.044,
    ankleRz: 0.048,
    hockOffsetZ: 0.015,
    pawForwardZ: 0.03,
    topExtension: 0.2,
  });
  const hindLeg = buildSculptedQuadrupedLeg({
    height: 1.06,
    upperRx: 0.102,
    upperRz: 0.115,
    midRx: 0.058,
    midRz: 0.064,
    ankleRx: 0.044,
    ankleRz: 0.048,
    hockOffsetZ: -0.048,
    pawForwardZ: 0.03,
    topExtension: 0.2,
  });
  const footPad = buildSculptedHoofOrPaw(0.082, 0.065, 0.095, 0.075, -1.08);

  return { torsoAndHump, neckAndHead, eyesAndNostrils, tail, frontLeg, hindLeg, footPad };
}

// 12. Desert Scorpion (segmented armored carapace, dual pincer claws, 8 legs, arched curved stinger tail)
export interface ScorpionGeometries {
  body: THREE.BufferGeometry;
  pincers: THREE.BufferGeometry;
  legsL: THREE.BufferGeometry;
  legsR: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  stinger: THREE.BufferGeometry;
}

export function buildScorpionGeometries(): ScorpionGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.28, rx: 0.07, ryTop: 0.045, ryBottom: 0.03, offsetY: 0.1 },
      { z: -0.1, rx: 0.135, ryTop: 0.072, ryBottom: 0.045, offsetY: 0.105, squircle: 2.3 },
      { z: 0.1, rx: 0.14, ryTop: 0.072, ryBottom: 0.045, offsetY: 0.105, squircle: 2.3 },
      { z: 0.24, rx: 0.105, ryTop: 0.055, ryBottom: 0.035, offsetY: 0.1, squircle: 2.2 },
    ],
    12,
  );

  const pincerParts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    pincerParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.09, 0.1, 0.2),
          new THREE.Vector3(s * 0.22, 0.11, 0.34),
          new THREE.Vector3(s * 0.24, 0.12, 0.48),
          new THREE.Vector3(s * 0.14, 0.12, 0.56),
        ],
        [0.028, 0.032, 0.058, 0.018],
        [0.022, 0.024, 0.038, 0.012],
        6,
        7,
      ),
      buildSweptLockGeometry(
        [
          new THREE.Vector3(s * 0.21, 0.12, 0.45),
          new THREE.Vector3(s * 0.11, 0.12, 0.52),
        ],
        [0.024, 0.008],
        [0.016, 0.006],
        3,
        6,
      ),
    );
  }
  const pincers = mergeSubGeometries(pincerParts);

  const buildSideLegs = (s: -1 | 1) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const zOff = -0.14 + i * 0.095;
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(s * 0.11, 0.09, zOff),
            new THREE.Vector3(s * 0.25, 0.13, zOff + 0.02),
            new THREE.Vector3(s * 0.31, 0.0, zOff + 0.04),
          ],
          [0.018, 0.014, 0.007],
          [0.018, 0.014, 0.007],
          4,
          6,
        ),
      );
    }
    return mergeSubGeometries(parts);
  };

  const legsL = buildSideLegs(-1);
  const legsR = buildSideLegs(1);

  // Tail pivot (0, 0.12, -0.25) curling smoothly overhead
  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.09, -0.16),
      new THREE.Vector3(0, 0.26, -0.18),
      new THREE.Vector3(0, 0.38, -0.04),
      new THREE.Vector3(0, 0.39, 0.11),
    ],
    [0.056, 0.048, 0.042, 0.036, 0.042],
    [0.044, 0.04, 0.036, 0.032, 0.04],
    8,
    8,
  );
  const stinger = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.39, 0.11),
      new THREE.Vector3(0, 0.34, 0.21),
    ],
    [0.028, 0.004],
    [0.028, 0.004],
    4,
    6,
  );

  return { body, pincers, legsL, legsR, tail, stinger };
}

// 13. Desert Snake (triangular viper head + 5 articulated spine segments for sinusoidal slither)
export interface SnakeGeometries {
  head: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  seg0: THREE.BufferGeometry;
  seg1: THREE.BufferGeometry;
  seg2: THREE.BufferGeometry;
  seg3: THREE.BufferGeometry;
  seg4: THREE.BufferGeometry;
}

export function buildSnakeGeometries(): SnakeGeometries {
  const head = buildZLoftedGeometry(
    [
      { z: -0.05, rx: 0.042, ryTop: 0.032, ryBottom: 0.026, offsetY: 0.032 },
      { z: 0.04, rx: 0.072, ryTop: 0.042, ryBottom: 0.03, offsetY: 0.034 },
      { z: 0.14, rx: 0.046, ryTop: 0.032, ryBottom: 0.024, offsetY: 0.03 },
      { z: 0.21, rx: 0.022, ryTop: 0.02, ryBottom: 0.016, offsetY: 0.026 },
    ],
    10,
  );
  const eyeL = new THREE.SphereGeometry(0.012, 5, 5);
  eyeL.translate(-0.046, 0.054, 0.09);
  const eyeR = eyeL.clone();
  eyeR.translate(0.092, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const makeSeg = (rStart: number, rEnd: number, len: number) =>
    buildZLoftedGeometry(
      [
        { z: -len, rx: rEnd, ryTop: rEnd * 0.85, ryBottom: rEnd * 0.72, offsetY: rEnd * 0.75 },
        { z: -len * 0.5, rx: (rStart + rEnd) * 0.52, ryTop: (rStart + rEnd) * 0.45, ryBottom: (rStart + rEnd) * 0.38, offsetY: ((rStart + rEnd) * 0.5) * 0.75 },
        { z: 0.02, rx: rStart, ryTop: rStart * 0.85, ryBottom: rStart * 0.72, offsetY: rStart * 0.75 },
      ],
      10,
    );

  return {
    head,
    eyes,
    seg0: makeSeg(0.046, 0.056, 0.28),
    seg1: makeSeg(0.056, 0.052, 0.3),
    seg2: makeSeg(0.052, 0.04, 0.3),
    seg3: makeSeg(0.04, 0.026, 0.28),
    seg4: makeSeg(0.026, 0.008, 0.26),
  };
}

// 14. Desert Lizard (low armored monitor/agama body, dorsal crest, whip tail, 4 sprawling legs)
export interface LizardGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  legL: THREE.BufferGeometry;
  legR: THREE.BufferGeometry;
}

export function buildLizardGeometries(): LizardGeometries {
  const torso = buildZLoftedGeometry(
    [
      { z: -0.22, rx: 0.068, ryTop: 0.055, ryBottom: 0.04, offsetY: 0.09 },
      { z: 0.0, rx: 0.1, ryTop: 0.078, ryBottom: 0.055, offsetY: 0.095 },
      { z: 0.2, rx: 0.082, ryTop: 0.068, ryBottom: 0.048, offsetY: 0.105 },
    ],
    12,
  );
  const skull = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.068, ryTop: 0.055, ryBottom: 0.042, offsetY: 0.015 },
      { z: 0.08, rx: 0.075, ryTop: 0.052, ryBottom: 0.04, offsetY: 0.015 },
      { z: 0.2, rx: 0.032, ryTop: 0.026, ryBottom: 0.022, offsetY: 0.008 },
    ],
    10,
  );
  const crest = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0.062, -0.01), new THREE.Vector3(0, 0.078, 0.08)],
    [0.016, 0.008],
    [0.026, 0.014],
    3,
    6,
  );
  const head = mergeSubGeometries([skull, crest]);

  const eyeL = new THREE.SphereGeometry(0.013, 5, 5);
  eyeL.translate(-0.052, 0.045, 0.095);
  const eyeR = eyeL.clone();
  eyeR.translate(0.104, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const tail = buildZLoftedGeometry(
    [
      { z: -0.46, rx: 0.012, ryTop: 0.012, ryBottom: 0.01, offsetY: -0.01 },
      { z: -0.22, rx: 0.034, ryTop: 0.032, ryBottom: 0.025, offsetY: 0.0 },
      { z: 0.02, rx: 0.062, ryTop: 0.05, ryBottom: 0.038, offsetY: 0.0 },
    ],
    9,
  );

  const makeSprawlLeg = (s: -1 | 1) =>
    buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(s * 0.09, 0.015, 0.03),
        new THREE.Vector3(s * 0.115, -0.085, 0.06),
      ],
      [0.028, 0.02, 0.024],
      [0.028, 0.02, 0.012],
      5,
      6,
    );
  return {
    torso,
    head,
    eyes,
    tail,
    legL: makeSprawlLeg(-1),
    legR: makeSprawlLeg(1),
  };
}

// 15. River/Lake Fish (streamlined hydrodynamic body, dorsal & pectoral fins, forked caudal tail fin)
export interface FishGeometries {
  body: THREE.BufferGeometry;
  fins: THREE.BufferGeometry;
  tailFin: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
}

export function buildFishGeometries(): FishGeometries {
  const body = buildZLoftedGeometry(
    [
      { z: -0.24, rx: 0.022, ryTop: 0.045, ryBottom: 0.042, offsetY: 0 },
      { z: -0.08, rx: 0.055, ryTop: 0.1, ryBottom: 0.095, offsetY: 0 },
      { z: 0.08, rx: 0.072, ryTop: 0.125, ryBottom: 0.115, offsetY: 0 },
      { z: 0.22, rx: 0.054, ryTop: 0.088, ryBottom: 0.082, offsetY: 0 },
      { z: 0.3, rx: 0.02, ryTop: 0.036, ryBottom: 0.032, offsetY: -0.005 },
    ],
    14,
  );

  const dorsalFin = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0.115, 0.08), new THREE.Vector3(0, 0.21, -0.02), new THREE.Vector3(0, 0.1, -0.1)],
    [0.008, 0.008, 0.006],
    [0.03, 0.055, 0.015],
    4,
    6,
  );
  const pectL = buildSweptLockGeometry(
    [new THREE.Vector3(-0.06, -0.03, 0.14), new THREE.Vector3(-0.15, -0.055, 0.04)],
    [0.014, 0.005],
    [0.035, 0.042],
    3,
    6,
  );
  const pectR = buildSweptLockGeometry(
    [new THREE.Vector3(0.06, -0.03, 0.14), new THREE.Vector3(0.15, -0.055, 0.04)],
    [0.014, 0.005],
    [0.035, 0.042],
    3,
    6,
  );
  const fins = mergeSubGeometries([dorsalFin, pectL, pectR]);

  const upperLobe = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.07, -0.1), new THREE.Vector3(0, 0.12, -0.18)],
    [0.014, 0.008, 0.004],
    [0.035, 0.045, 0.018],
    4,
    6,
  );
  const lowerLobe = buildSweptLockGeometry(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.07, -0.1), new THREE.Vector3(0, -0.12, -0.18)],
    [0.014, 0.008, 0.004],
    [0.035, 0.045, 0.018],
    4,
    6,
  );
  const tailFin = mergeSubGeometries([upperLobe, lowerLobe]);

  const eyeL = new THREE.SphereGeometry(0.018, 6, 5);
  eyeL.translate(-0.046, 0.025, 0.21);
  const eyeR = eyeL.clone();
  eyeR.translate(0.092, 0, 0);
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  return { body, fins, tailFin, eyes };
}

/**
 * Generates simplified organic mid-distance InstancedMesh LOD geometries (< 220 tris)
 * for all 16 expanded species.
 */
export function buildExpandedAnimalLodGeometry(species: AnimalSpecies): THREE.BufferGeometry {
  if (species === 'goat') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.4, rx: 0.14, ryTop: 0.14, ryBottom: 0.12, offsetY: 0.58 },
        { z: 0.0, rx: 0.2, ryTop: 0.2, ryBottom: 0.19, offsetY: 0.58 },
        { z: 0.38, rx: 0.15, ryTop: 0.18, ryBottom: 0.16, offsetY: 0.62 },
      ],
      7,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.36, rx: 0.09, ryTop: 0.1, ryBottom: 0.08, offsetY: 0.85 },
        { z: 0.66, rx: 0.05, ryTop: 0.05, ryBottom: 0.045, offsetY: 0.8 },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.41,
      upperRx: 0.05,
      upperRz: 0.055,
      midRx: 0.035,
      midRz: 0.038,
      ankleRx: 0.028,
      ankleRz: 0.03,
      topExtension: 0.14,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.12, 0.44, 0.25),
      legGeo.clone().translate(0.12, 0.44, 0.25),
      legGeo.clone().translate(-0.12, 0.44, -0.26),
      legGeo.clone().translate(0.12, 0.44, -0.26),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'reindeer') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.54, rx: 0.16, ryTop: 0.16, ryBottom: 0.14, offsetY: 0.94 },
        { z: 0.0, rx: 0.24, ryTop: 0.25, ryBottom: 0.24, offsetY: 0.94 },
        { z: 0.48, rx: 0.2, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.98 },
      ],
      7,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.44, rx: 0.13, ryTop: 0.13, ryBottom: 0.12, offsetY: 1.24 },
        { z: 0.94, rx: 0.05, ryTop: 0.05, ryBottom: 0.045, offsetY: 1.22 },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.8,
      upperRx: 0.07,
      upperRz: 0.075,
      midRx: 0.045,
      midRz: 0.05,
      ankleRx: 0.035,
      ankleRz: 0.036,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.15, 0.8, 0.34),
      legGeo.clone().translate(0.15, 0.8, 0.34),
      legGeo.clone().translate(-0.15, 0.8, -0.35),
      legGeo.clone().translate(0.15, 0.8, -0.35),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'polar_bear') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.72, rx: 0.28, ryTop: 0.28, ryBottom: 0.26, offsetY: 0.82 },
        { z: 0.0, rx: 0.43, ryTop: 0.42, ryBottom: 0.4, offsetY: 0.81 },
        { z: 0.62, rx: 0.3, ryTop: 0.32, ryBottom: 0.29, offsetY: 0.86 },
      ],
      8,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.56, rx: 0.22, ryTop: 0.22, ryBottom: 0.2, offsetY: 0.95 },
        { z: 1.18, rx: 0.08, ryTop: 0.075, ryBottom: 0.07, offsetY: 0.94 },
      ],
      7,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.58,
      upperRx: 0.14,
      upperRz: 0.15,
      midRx: 0.115,
      midRz: 0.125,
      ankleRx: 0.115,
      ankleRz: 0.135,
      topExtension: 0.18,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.23, 0.58, 0.36),
      legGeo.clone().translate(0.23, 0.58, 0.36),
      legGeo.clone().translate(-0.23, 0.58, -0.38),
      legGeo.clone().translate(0.23, 0.58, -0.38),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'fox') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.62, rx: 0.06, ryTop: 0.07, ryBottom: 0.06, offsetY: 0.34 },
        { z: -0.3, rx: 0.1, ryTop: 0.1, ryBottom: 0.09, offsetY: 0.34 },
        { z: 0.26, rx: 0.11, ryTop: 0.12, ryBottom: 0.1, offsetY: 0.36 },
      ],
      7,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.24, rx: 0.085, ryTop: 0.085, ryBottom: 0.075, offsetY: 0.44 },
        { z: 0.52, rx: 0.025, ryTop: 0.022, ryBottom: 0.02, offsetY: 0.42 },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.28,
      upperRx: 0.04,
      upperRz: 0.045,
      midRx: 0.028,
      midRz: 0.03,
      ankleRx: 0.02,
      ankleRz: 0.022,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.08, 0.28, 0.17),
      legGeo.clone().translate(0.08, 0.28, 0.17),
      legGeo.clone().translate(-0.08, 0.28, -0.18),
      legGeo.clone().translate(0.08, 0.28, -0.18),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'boar') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.44, rx: 0.17, ryTop: 0.18, ryBottom: 0.15, offsetY: 0.44 },
        { z: 0.1, rx: 0.26, ryTop: 0.3, ryBottom: 0.25, offsetY: 0.47 },
        { z: 0.46, rx: 0.17, ryTop: 0.21, ryBottom: 0.17, offsetY: 0.49 },
      ],
      8,
    );
    const head = buildZLoftedGeometry(
      [
        { z: 0.42, rx: 0.15, ryTop: 0.16, ryBottom: 0.14, offsetY: 0.5 },
        { z: 0.78, rx: 0.07, ryTop: 0.065, ryBottom: 0.06, offsetY: 0.46 },
      ],
      6,
    );
    const legGeo = buildSculptedQuadrupedLeg({
      height: 0.32,
      upperRx: 0.06,
      upperRz: 0.07,
      midRx: 0.042,
      midRz: 0.045,
      ankleRx: 0.032,
      ankleRz: 0.034,
      radialSegments: 5,
    });
    const legs = [
      legGeo.clone().translate(-0.14, 0.32, 0.24),
      legGeo.clone().translate(0.14, 0.32, 0.24),
      legGeo.clone().translate(-0.14, 0.32, -0.25),
      legGeo.clone().translate(0.14, 0.32, -0.25),
    ];
    legGeo.dispose();
    return mergeSubGeometries([body, head, ...legs]);
  }

  if (species === 'squirrel') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.16, rx: 0.06, ryTop: 0.07, ryBottom: 0.05, offsetY: 0.12 },
        { z: 0.08, rx: 0.075, ryTop: 0.08, ryBottom: 0.07, offsetY: 0.14 },
        { z: 0.2, rx: 0.04, ryTop: 0.045, ryBottom: 0.04, offsetY: 0.17 },
      ],
      6,
    );
    const tail = new THREE.SphereGeometry(0.085, 6, 5);
    tail.scale(0.65, 1.5, 0.9);
    tail.translate(0, 0.28, -0.14);
    return mergeSubGeometries([body, tail]);
  }

  if (species === 'eagle') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.34, rx: 0.06, ryTop: 0.05, ryBottom: 0.05, offsetY: 0.28 },
        { z: 0.12, rx: 0.16, ryTop: 0.15, ryBottom: 0.15, offsetY: 0.34 },
        { z: 0.42, rx: 0.05, ryTop: 0.05, ryBottom: 0.05, offsetY: 0.46 },
      ],
      6,
    );
    const makeW = (s: -1 | 1) =>
      buildSweptLockGeometry(
        [new THREE.Vector3(s * 0.1, 0.34, 0.06), new THREE.Vector3(s * 0.85, 0.36, -0.14)],
        [0.14, 0.03],
        [0.02, 0.008],
        3,
        6,
      );
    return mergeSubGeometries([body, makeW(-1), makeW(1)]);
  }

  if (species === 'duck') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.26, rx: 0.05, ryTop: 0.05, ryBottom: 0.04, offsetY: 0.16 },
        { z: 0.04, rx: 0.15, ryTop: 0.13, ryBottom: 0.12, offsetY: 0.15 },
        { z: 0.2, rx: 0.1, ryTop: 0.11, ryBottom: 0.1, offsetY: 0.18 },
      ],
      7,
    );
    const head = new THREE.SphereGeometry(0.072, 6, 5);
    head.translate(0, 0.39, 0.2);
    return mergeSubGeometries([body, head]);
  }

  if (species === 'frog') {
    return buildZLoftedGeometry(
      [
        { z: -0.18, rx: 0.09, ryTop: 0.07, ryBottom: 0.05, offsetY: 0.08 },
        { z: 0.0, rx: 0.14, ryTop: 0.1, ryBottom: 0.07, offsetY: 0.1 },
        { z: 0.2, rx: 0.06, ryTop: 0.05, ryBottom: 0.04, offsetY: 0.11 },
      ],
      7,
    );
  }

  if (species === 'turtle') {
    return buildZLoftedGeometry(
      [
        { z: -0.3, rx: 0.14, ryTop: 0.08, ryBottom: 0.03, offsetY: 0.12 },
        { z: 0.0, rx: 0.28, ryTop: 0.18, ryBottom: 0.04, offsetY: 0.12 },
        { z: 0.3, rx: 0.12, ryTop: 0.08, ryBottom: 0.03, offsetY: 0.12 },
      ],
      8,
    );
  }

  if (species === 'crocodile') {
    return buildZLoftedGeometry(
      [
        { z: -1.4, rx: 0.04, ryTop: 0.08, ryBottom: 0.04, offsetY: 0.2 },
        { z: -0.6, rx: 0.16, ryTop: 0.13, ryBottom: 0.08, offsetY: 0.22 },
        { z: 0.2, rx: 0.26, ryTop: 0.17, ryBottom: 0.12, offsetY: 0.22 },
        { z: 1.24, rx: 0.07, ryTop: 0.05, ryBottom: 0.04, offsetY: 0.22 },
      ],
      8,
    );
  }

  if (species === 'camel') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.68, rx: 0.2, ryTop: 0.24, ryBottom: 0.18, offsetY: 1.24 },
        { z: -0.04, rx: 0.34, ryTop: 0.6, ryBottom: 0.32, offsetY: 1.3 },
        { z: 0.62, rx: 0.24, ryTop: 0.28, ryBottom: 0.24, offsetY: 1.24 },
      ],
      8,
    );
    const neck = buildSweptLockGeometry(
      [new THREE.Vector3(0, 1.2, 0.58), new THREE.Vector3(0, 1.08, 0.85), new THREE.Vector3(0, 1.85, 1.22)],
      [0.14, 0.11, 0.09],
      [0.15, 0.12, 0.1],
      4,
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

  if (species === 'scorpion') {
    const body = buildZLoftedGeometry(
      [
        { z: -0.26, rx: 0.07, ryTop: 0.05, ryBottom: 0.03, offsetY: 0.1 },
        { z: 0.08, rx: 0.14, ryTop: 0.07, ryBottom: 0.04, offsetY: 0.1 },
        { z: 0.24, rx: 0.1, ryTop: 0.05, ryBottom: 0.03, offsetY: 0.1 },
      ],
      7,
    );
    const tail = buildSweptLockGeometry(
      [new THREE.Vector3(0, 0.12, -0.24), new THREE.Vector3(0, 0.48, -0.3), new THREE.Vector3(0, 0.5, -0.06)],
      [0.05, 0.04, 0.03],
      [0.04, 0.035, 0.03],
      4,
      6,
    );
    return mergeSubGeometries([body, tail]);
  }

  if (species === 'snake') {
    return buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.03, -0.68),
        new THREE.Vector3(0.08, 0.035, -0.24),
        new THREE.Vector3(-0.08, 0.04, 0.16),
        new THREE.Vector3(0, 0.045, 0.48),
      ],
      [0.015, 0.045, 0.05, 0.055],
      [0.015, 0.035, 0.04, 0.035],
      7,
      7,
    );
  }

  if (species === 'lizard') {
    return buildZLoftedGeometry(
      [
        { z: -0.6, rx: 0.015, ryTop: 0.015, ryBottom: 0.012, offsetY: 0.08 },
        { z: -0.15, rx: 0.08, ryTop: 0.065, ryBottom: 0.045, offsetY: 0.09 },
        { z: 0.18, rx: 0.08, ryTop: 0.065, ryBottom: 0.045, offsetY: 0.1 },
        { z: 0.4, rx: 0.03, ryTop: 0.025, ryBottom: 0.02, offsetY: 0.1 },
      ],
      7,
    );
  }

  // Fish
  return buildZLoftedGeometry(
    [
      { z: -0.36, rx: 0.012, ryTop: 0.09, ryBottom: 0.09, offsetY: 0 },
      { z: -0.18, rx: 0.03, ryTop: 0.05, ryBottom: 0.05, offsetY: 0 },
      { z: 0.08, rx: 0.07, ryTop: 0.12, ryBottom: 0.11, offsetY: 0 },
      { z: 0.3, rx: 0.02, ryTop: 0.035, ryBottom: 0.03, offsetY: 0 },
    ],
    7,
  );
}
