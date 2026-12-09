import * as THREE from 'three';
import type { CharacterGender } from '../../../shared/characters';
import { computeHeadU } from './CharacterTextures';
import type {
  CharacterBackProp,
  CharacterFacialFeature,
  CharacterHairStyle,
  CharacterHeadgear,
  CharacterOutfitStyle,
  CharacterVisualSpec,
} from './characterVisualSpecs';

export interface LoftRing {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  offsetX?: number;
  offsetZ?: number;
  squircle?: number; // 2 = ellipse, >2 = softer rounded box/belt profile
  rippleAmp?: number;
  rippleFreq?: number;
  shapeMod?: (theta: number) => { dx: number; dz: number };
}

/**
 * Generates a watertight, seam-free smooth-shaded BufferGeometry by lofting
 * elliptical/anatomical cross-section rings with asymmetric front/back radii.
 */
export function buildLoftedGeometry(
  rings: LoftRing[],
  radialSegments = 20,
  options?: {
    capBottom?: boolean;
    capTop?: boolean;
    uvMode?: 'standard' | 'head';
    headYMin?: number;
    headYSpan?: number;
  },
): THREE.BufferGeometry {
  const capBottom = options?.capBottom ?? true;
  const capTop = options?.capTop ?? true;
  const uvMode = options?.uvMode ?? 'standard';
  const headYMin = options?.headYMin ?? 0.03;
  const headYSpan = options?.headYSpan ?? 0.36;

  const ringCount = rings.length;
  const cols = radialSegments + 1;
  const yMin = rings[0].y;
  const yMax = rings[ringCount - 1].y;
  const ySpan = Math.max(1e-4, yMax - yMin);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const ox = ring.offsetX ?? 0;
    const oz = ring.offsetZ ?? 0;
    const sq = ring.squircle ?? 2;
    const rAmp = ring.rippleAmp ?? 0;
    const rFreq = ring.rippleFreq ?? 0;
    const v =
      uvMode === 'head'
        ? THREE.MathUtils.clamp((ring.y - headYMin) / headYSpan, 0.02, 0.98)
        : (ring.y - yMin) / ySpan;

    for (let s = 0; s < cols; s++) {
      // Go from -PI .. +PI so theta = 0 is straight ahead (+Z)
      const frac = s / radialSegments;
      const theta = -Math.PI + frac * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let px: number;
      let pz: number;
      const rz = cosT >= 0 ? ring.rzFront : ring.rzBack;

      if (sq !== 2) {
        const exp = 2 / sq;
        px = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp) * ring.rx;
        pz = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp) * rz;
      } else {
        px = sinT * ring.rx;
        pz = cosT * rz;
      }

      if (rAmp !== 0 && rFreq !== 0) {
        const rip = 1 + rAmp * Math.cos(theta * rFreq);
        px *= rip;
        pz *= rip;
      }

      if (ring.shapeMod) {
        const mod = ring.shapeMod(theta);
        px += mod.dx;
        pz += mod.dz;
      }

      positions.push(px + ox, ring.y, pz + oz);
      const u = uvMode === 'head' ? computeHeadU(theta) : frac;
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  if (capBottom) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.offsetX ?? 0, first.y, first.offsetZ ?? 0);
    uvs.push(0.5, 0.01);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, s + 1, s);
    }
  }

  if (capTop) {
    const last = rings[ringCount - 1];
    const centerIdx = positions.length / 3;
    const base = (ringCount - 1) * cols;
    positions.push(last.offsetX ?? 0, last.y, last.offsetZ ?? 0);
    uvs.push(0.5, 0.99);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, base + s, base + s + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld shading normals across the radial wraparound seam (s === 0 and s === radialSegments)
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

/**
 * Generates a curved, tapered 3D hair lock or ribbon along a Catmull-Rom spline.
 * Used for swept bangs, wavy locks, ponytails, twin tails, plumes, and braided strands.
 */
export function buildSweptLockGeometry(
  controlPoints: THREE.Vector3[],
  widthProfile: number[],
  thicknessProfile: number[],
  segmentsAlong = 10,
  radialSegments = 8,
  twistTurns = 0,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(controlPoints);
  const frames = curve.computeFrenetFrames(segmentsAlong, false);
  const rings = segmentsAlong + 1;
  const cols = radialSegments + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleProfile = (arr: number[], t: number): number => {
    if (arr.length === 1) return arr[0];
    const scaled = t * (arr.length - 1);
    const i0 = Math.floor(scaled);
    const i1 = Math.min(arr.length - 1, i0 + 1);
    const f = scaled - i0;
    return arr[i0] * (1 - f) + arr[i1] * f;
  };

  const p = new THREE.Vector3();
  const upWorld = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const depthDir = new THREE.Vector3();

  for (let r = 0; r < rings; r++) {
    const t = r / segmentsAlong;
    curve.getPointAt(t, p);
    const tangent = frames.tangents[r];

    side.crossVectors(tangent, upWorld);
    if (side.lengthSq() < 1e-4) {
      side.set(1, 0, 0);
    } else {
      side.normalize();
    }
    depthDir.crossVectors(side, tangent).normalize();

    const w = sampleProfile(widthProfile, t);
    const th = sampleProfile(thicknessProfile, t);
    const twist = t * twistTurns * Math.PI * 2;
    const cosTw = Math.cos(twist);
    const sinTw = Math.sin(twist);

    for (let s = 0; s < cols; s++) {
      const frac = s / radialSegments;
      const theta = frac * Math.PI * 2;
      // Subtle braid lobe modulation when twistTurns > 0
      const lobe = twistTurns > 0 ? 1 + 0.16 * Math.cos(theta * 2) : 1;
      const lx = Math.cos(theta) * w * lobe;
      const lz = Math.sin(theta) * th * lobe;
      const rx = lx * cosTw - lz * sinTw;
      const rz = lx * sinTw + lz * cosTw;

      positions.push(
        p.x + side.x * rx + depthDir.x * rz,
        p.y + side.y * rx + depthDir.y * rz,
        p.z + side.z * rx + depthDir.z * rz,
      );
      uvs.push(frac, t);
    }
  }

  for (let r = 0; r < segmentsAlong; r++) {
    for (let s = 0; s < radialSegments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, d);
      indices.push(a, d, b);
    }
  }

  // Cap root & tip
  const rootCenterIdx = positions.length / 3;
  const p0 = controlPoints[0];
  positions.push(p0.x, p0.y, p0.z);
  uvs.push(0.5, 0);
  for (let s = 0; s < radialSegments; s++) {
    indices.push(rootCenterIdx, s, s + 1);
  }

  const tipCenterIdx = positions.length / 3;
  const pEnd = controlPoints[controlPoints.length - 1];
  positions.push(pEnd.x, pEnd.y, pEnd.z);
  uvs.push(0.5, 1);
  const tipBase = segmentsAlong * cols;
  for (let s = 0; s < radialSegments; s++) {
    indices.push(tipCenterIdx, tipBase + s + 1, tipBase + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let r = 0; r < rings; r++) {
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

/**
 * Generates an anatomical stylized head mesh with sculpted chin, jawline,
 * cheekbones, eye-socket planes, nose bridge/tip, forehead, and cranium.
 */
export function buildSculptedHeadGeometry(
  gender: CharacterGender,
): THREE.BufferGeometry {
  const isF = gender === 'female';
  const jawW = isF ? 0.86 : 1.0;
  const cheekW = isF ? 0.94 : 1.0;

  const faceSculpt = (
    noseBump: number,
    chinBump: number,
    socketDepth: number,
    cheekBump: number,
    jawFlare: number,
  ) => {
    return (theta: number) => {
      const noseLobe = Math.exp(-Math.pow(theta / 0.18, 2));
      const chinLobe = Math.exp(-Math.pow(theta / 0.42, 2));
      const eyeSocketL = Math.exp(-Math.pow((theta + 0.4) / 0.2, 2));
      const eyeSocketR = Math.exp(-Math.pow((theta - 0.4) / 0.2, 2));
      const cheekL = Math.exp(-Math.pow((theta + 0.78) / 0.28, 2));
      const cheekR = Math.exp(-Math.pow((theta - 0.78) / 0.28, 2));
      const jawCornerL = Math.exp(-Math.pow((theta + 1.15) / 0.3, 2));
      const jawCornerR = Math.exp(-Math.pow((theta - 1.15) / 0.3, 2));

      const dz =
        noseLobe * noseBump +
        chinLobe * chinBump -
        (eyeSocketL + eyeSocketR) * socketDepth +
        (cheekL + cheekR) * cheekBump * 0.45;
      const dx =
        (cheekR - cheekL) * cheekBump +
        (jawCornerR - jawCornerL) * jawFlare;
      return { dx, dz };
    };
  };

  const rings: LoftRing[] = [
    // Soft submental neck-to-chin transition (prevents dark bottom-cap crease)
    {
      y: 0.036,
      rx: 0.04 * jawW,
      rzFront: 0.048,
      rzBack: 0.045,
      offsetZ: -0.002,
      shapeMod: faceSculpt(0, 0.004, 0, 0, 0),
    },
    // Under-chin & lower jaw
    {
      y: 0.062,
      rx: 0.088 * jawW,
      rzFront: 0.112,
      rzBack: 0.092,
      offsetZ: 0.005,
      shapeMod: faceSculpt(0, 0.015, 0, 0, isF ? 0.002 : 0.006),
    },
    // Chin & Jawline
    {
      y: 0.092,
      rx: 0.122 * jawW,
      rzFront: 0.148,
      rzBack: 0.126,
      offsetZ: 0.005,
      shapeMod: faceSculpt(0, 0.02, 0, 0.004, isF ? 0.003 : 0.012),
    },
    // Mouth / lower cheek
    {
      y: 0.134,
      rx: 0.148 * cheekW,
      rzFront: 0.168,
      rzBack: 0.156,
      offsetZ: 0.002,
      shapeMod: faceSculpt(0.008, 0.012, 0, 0.008, isF ? 0.002 : 0.009),
    },
    // Nose tip & cheekbones
    {
      y: 0.175,
      rx: 0.16 * cheekW,
      rzFront: 0.176,
      rzBack: 0.176,
      offsetZ: 0,
      shapeMod: faceSculpt(0.032, 0, 0.004, 0.012, 0),
    },
    // Eye sockets & upper nose bridge
    {
      y: 0.215,
      rx: 0.166 * cheekW,
      rzFront: 0.174,
      rzBack: 0.186,
      offsetZ: -0.004,
      shapeMod: faceSculpt(0.021, 0, 0.016, 0.005, 0),
    },
    // Brow ridge & temple
    {
      y: 0.252,
      rx: 0.168,
      rzFront: 0.176,
      rzBack: 0.192,
      offsetZ: -0.006,
      shapeMod: faceSculpt(0.012, 0.004, 0, 0, 0),
    },
    // Forehead
    {
      y: 0.298,
      rx: 0.162,
      rzFront: 0.165,
      rzBack: 0.186,
      offsetZ: -0.01,
    },
    // Upper cranium
    {
      y: 0.345,
      rx: 0.135,
      rzFront: 0.135,
      rzBack: 0.158,
      offsetZ: -0.012,
    },
    // Crown dome
    {
      y: 0.382,
      rx: 0.075,
      rzFront: 0.078,
      rzBack: 0.09,
      offsetZ: -0.01,
    },
  ];

  return buildLoftedGeometry(rings, 24, {
    capBottom: true,
    capTop: true,
    uvMode: 'head',
    headYMin: 0.03,
    headYSpan: 0.36,
  });
}

/**
 * Smooth organic sculpted ear shell (soft rounded auricle, zero harsh flat extrude rims).
 */
export function buildSculptedEarGeometry(): THREE.BufferGeometry {
  return buildLoftedGeometry(
    [
      { y: -0.034, rx: 0.01, rzFront: 0.014, rzBack: 0.016 },
      { y: -0.014, rx: 0.013, rzFront: 0.02, rzBack: 0.026, offsetZ: -0.003 },
      { y: 0.014, rx: 0.014, rzFront: 0.022, rzBack: 0.028, offsetZ: -0.004 },
      { y: 0.036, rx: 0.009, rzFront: 0.013, rzBack: 0.016, offsetZ: -0.002 },
    ],
    12,
    { capBottom: true, capTop: true },
  );
}

/**
 * Anatomical neck + trapezius collar base blending head into torso cleanly.
 */
export function buildSculptedNeckGeometry(
  gender: CharacterGender,
): THREE.BufferGeometry {
  const w = gender === 'female' ? 0.88 : 1.0;
  return buildLoftedGeometry(
    [
      { y: -0.1, rx: 0.09 * w, rzFront: 0.084 * w, rzBack: 0.086 * w, offsetZ: -0.004 },
      { y: -0.055, rx: 0.07 * w, rzFront: 0.066 * w, rzBack: 0.07 * w, offsetZ: -0.002 },
      { y: 0.005, rx: 0.064 * w, rzFront: 0.062 * w, rzBack: 0.066 * w, offsetZ: 0.001 },
      { y: 0.075, rx: 0.064 * w, rzFront: 0.064 * w, rzBack: 0.066 * w, offsetZ: 0.001 },
    ],
    14,
    { capBottom: true, capTop: true },
  );
}

function buildTorsoRings(spec: CharacterVisualSpec): LoftRing[] {
  const isF = spec.gender === 'female';
  const topW = Math.max(spec.torsoTopRadius, isF ? 0.205 : 0.23);
  const waistW = isF
    ? spec.torsoBottomRadius * 0.84
    : spec.torsoBottomRadius * 0.91;
  const hipW = spec.torsoBottomRadius * (isF ? 1.08 : 0.98);

  const chestMod = (chestAmt: number, spineGroove: number) => (theta: number) => {
    const chestL = Math.exp(-Math.pow((theta + 0.45) / 0.38, 2));
    const chestR = Math.exp(-Math.pow((theta - 0.45) / 0.38, 2));
    const spine = Math.exp(-Math.pow((Math.abs(theta) - Math.PI) / 0.42, 2));
    return {
      dx: 0,
      dz: (chestL + chestR) * chestAmt - spine * spineGroove,
    };
  };

  return [
    {
      y: 0.67,
      rx: hipW * 0.96,
      rzFront: 0.135,
      rzBack: 0.155,
      offsetZ: -0.006,
    },
    {
      y: 0.76,
      rx: hipW,
      rzFront: 0.145,
      rzBack: isF ? 0.168 : 0.155,
      offsetZ: -0.005,
    },
    {
      y: 0.87,
      rx: waistW,
      rzFront: isF ? 0.128 : 0.142,
      rzBack: isF ? 0.126 : 0.136,
      offsetZ: 0.004,
      shapeMod: chestMod(0.005, 0.01),
    },
    {
      y: 0.99,
      rx: THREE.MathUtils.lerp(waistW, topW, 0.58),
      rzFront: isF ? 0.145 : 0.162,
      rzBack: 0.144,
      offsetZ: 0.008,
      shapeMod: chestMod(0.012, 0.012),
    },
    {
      y: 1.13,
      rx: topW * 1.02,
      rzFront: isF ? 0.175 : 0.178,
      rzBack: 0.154,
      offsetZ: 0.01,
      shapeMod: chestMod(isF ? 0.032 : 0.02, 0.014),
    },
    {
      y: 1.255,
      rx: isF ? 0.262 : Math.max(0.288, topW + 0.038),
      rzFront: 0.152,
      rzBack: 0.148,
      offsetZ: 0.004,
      shapeMod: chestMod(0.01, 0.01),
    },
    // Rounded shoulder arch at exact armPivot height (y = 1.32)
    {
      y: 1.32,
      rx: isF ? 0.258 : Math.max(0.284, topW + 0.034),
      rzFront: 0.132,
      rzBack: 0.132,
      offsetZ: 0.001,
    },
    // Gentle sloped trapezius shoulder top (smoothly bridges shoulder to neck)
    {
      y: 1.355,
      rx: isF ? 0.205 : 0.228,
      rzFront: 0.114,
      rzBack: 0.116,
      offsetZ: -0.001,
    },
    {
      y: 1.395,
      rx: isF ? 0.095 : 0.108,
      rzFront: 0.088,
      rzBack: 0.09,
      offsetZ: -0.002,
    },
  ];
}

function buildHemRings(spec: CharacterVisualSpec): { rings: LoftRing[]; bottomY: number } {
  const isF = spec.gender === 'female';
  const waistW = (isF ? spec.torsoBottomRadius * 0.84 : spec.torsoBottomRadius * 0.91) + 0.012;
  const hipW = spec.torsoBottomRadius * (isF ? 1.1 : 1.0) + 0.018;
  const flareW = spec.skirtFlare + (isF ? 0.045 : 0.025);

  const isLong =
    spec.outfitStyle === 'mystic_robe' ||
    spec.outfitStyle === 'long_coat' ||
    spec.outfitStyle === 'pirate_coat';
  const isMid =
    spec.outfitStyle === 'plate_tabard' ||
    spec.outfitStyle === 'duelist_cape' ||
    spec.outfitStyle === 'poncho';

  const bottomY = isLong ? 0.4 : isMid ? 0.52 : 0.57;
  const midY = THREE.MathUtils.lerp(0.8, bottomY, 0.5);

  const openFront =
    spec.outfitStyle === 'long_coat' ||
    spec.outfitStyle === 'pirate_coat' ||
    spec.outfitStyle === 'duelist_cape';

  const slitMod = openFront
    ? (amt: number) => (theta: number) => {
        const front = Math.exp(-Math.pow(theta / 0.28, 2));
        return { dx: 0, dz: -front * amt };
      }
    : undefined;

  const rings: LoftRing[] = [
    {
      y: bottomY,
      rx: flareW,
      rzFront: flareW * (openFront ? 0.8 : 0.94),
      rzBack: flareW * 0.94,
      offsetZ: -0.008,
      rippleAmp: 0.055,
      rippleFreq: 6,
      shapeMod: slitMod?.(0.075),
    },
    {
      y: midY,
      rx: THREE.MathUtils.lerp(hipW, flareW, 0.55),
      rzFront: 0.202,
      rzBack: 0.208,
      offsetZ: -0.006,
      rippleAmp: 0.032,
      rippleFreq: 6,
      shapeMod: slitMod?.(0.04),
    },
    {
      y: 0.78,
      rx: hipW,
      rzFront: 0.16,
      rzBack: 0.175,
      offsetZ: -0.004,
    },
    {
      y: 0.85,
      rx: waistW,
      rzFront: 0.145,
      rzBack: 0.142,
      offsetZ: 0.003,
    },
  ];
  return { rings, bottomY };
}

function evalRingPoint(ring: LoftRing, theta: number): { x: number; z: number } {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const sq = ring.squircle ?? 2;
  const rz = cosT >= 0 ? ring.rzFront : ring.rzBack;
  let px: number;
  let pz: number;
  if (sq !== 2) {
    const exp = 2 / sq;
    px = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp) * ring.rx;
    pz = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp) * rz;
  } else {
    px = sinT * ring.rx;
    pz = cosT * rz;
  }
  if (ring.rippleAmp && ring.rippleFreq) {
    const rip = 1 + ring.rippleAmp * Math.cos(theta * ring.rippleFreq);
    px *= rip;
    pz *= rip;
  }
  if (ring.shapeMod) {
    const mod = ring.shapeMod(theta);
    px += mod.dx;
    pz += mod.dz;
  }
  return { x: px + (ring.offsetX ?? 0), z: pz + (ring.offsetZ ?? 0) };
}

/**
 * Samples the exact horizontal surface point + outward normal on any LoftRing stack at (y, theta).
 */
function sampleLoftSurfacePoint(
  rings: LoftRing[],
  y: number,
  theta: number,
): { x: number; y: number; z: number; nx: number; nz: number } {
  let i0 = 0;
  let i1 = rings.length - 1;
  let f = 0;
  if (y <= rings[0].y) {
    i0 = 0;
    i1 = 0;
  } else if (y >= rings[rings.length - 1].y) {
    i0 = rings.length - 1;
    i1 = i0;
  } else {
    for (let i = 0; i < rings.length - 1; i++) {
      if (y >= rings[i].y && y <= rings[i + 1].y) {
        i0 = i;
        i1 = i + 1;
        f = (y - rings[i].y) / Math.max(1e-5, rings[i + 1].y - rings[i].y);
        break;
      }
    }
  }
  const p0 = evalRingPoint(rings[i0], theta);
  const p1 = evalRingPoint(rings[i1], theta);
  const x = THREE.MathUtils.lerp(p0.x, p1.x, f);
  const z = THREE.MathUtils.lerp(p0.z, p1.z, f);
  const eps = 0.02;
  const pA0 = evalRingPoint(rings[i0], theta - eps);
  const pA1 = evalRingPoint(rings[i1], theta - eps);
  const pB0 = evalRingPoint(rings[i0], theta + eps);
  const pB1 = evalRingPoint(rings[i1], theta + eps);
  const tx = THREE.MathUtils.lerp(pB0.x, pB1.x, f) - THREE.MathUtils.lerp(pA0.x, pA1.x, f);
  const tz = THREE.MathUtils.lerp(pB0.z, pB1.z, f) - THREE.MathUtils.lerp(pA0.z, pA1.z, f);
  // Tangent goes left-to-right across +Z face (theta increases from -PI..+PI), so outward normal is (-tz, +tx)
  const nLen = Math.hypot(tx, tz) || 1;
  return { x, y, z, nx: -tz / nLen, nz: tx / nLen };
}

/**
 * Sculpted anatomical torso with proper pectoral/bust/ribcage/waist/shoulder contour
 * meeting the shoulder sockets cleanly at armPivot height (y = 1.32).
 */
export function buildSculptedTorsoGeometry(
  spec: CharacterVisualSpec,
): THREE.BufferGeometry {
  return buildLoftedGeometry(buildTorsoRings(spec), 22, {
    capBottom: true,
    capTop: true,
  });
}

/**
 * Tailored garment hem / coat tails / split skirt / tunic flare with draped cloth folds.
 */
export function buildGarmentHemGeometry(
  spec: CharacterVisualSpec,
): THREE.BufferGeometry {
  return buildLoftedGeometry(buildHemRings(spec).rings, 24, {
    capBottom: false,
    capTop: true,
  });
}

/**
 * Tailored contoured waist belt / obi sash that wraps cleanly over waist & apron/tabard tuck.
 */
export function buildWaistBeltGeometry(
  spec: CharacterVisualSpec,
): THREE.BufferGeometry {
  const isF = spec.gender === 'female';
  const rx = (isF ? spec.torsoBottomRadius * 0.86 : spec.torsoBottomRadius * 0.93) + 0.022;
  const rzF = isF ? 0.168 : 0.18;
  const rzB = isF ? 0.164 : 0.172;
  return buildLoftedGeometry(
    [
      { y: 0.79, rx: rx + 0.008, rzFront: rzF, rzBack: rzB, offsetZ: 0.002, squircle: 2.3 },
      { y: 0.835, rx: rx + 0.012, rzFront: rzF + 0.006, rzBack: rzB + 0.004, offsetZ: 0.003, squircle: 2.3 },
      { y: 0.885, rx: rx + 0.006, rzFront: rzF - 0.004, rzBack: rzB - 0.004, offsetZ: 0.004, squircle: 2.3 },
    ],
    20,
    { capBottom: true, capTop: true },
  );
}

/**
 * Draped curved cloak / shoulder cape cascading down the back with soft pleated folds.
 */
export function buildDrapedCapeGeometry(longCape: boolean): THREE.BufferGeometry {
  const length = longCape ? 0.98 : 0.62;
  const rows = 9;
  const cols = 13;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const y = 1.35 - t * length;
    const width = THREE.MathUtils.lerp(0.24, longCape ? 0.44 : 0.36, Math.pow(t, 0.75));
    const backZ = -0.15 - Math.sin(t * Math.PI * 0.55) * (longCape ? 0.18 : 0.12) - t * 0.05;

    for (let c = 0; c < cols; c++) {
      const s = c / (cols - 1); // 0..1 across width
      const u = (s - 0.5) * 2; // -1..+1
      // Wrap forward around shoulders near top, flatten with gentle fabric ripples downward
      const wrapFwd = (1 - t) * (1 - t) * (u * u) * 0.16;
      const pleat = Math.sin(u * Math.PI * 3) * (0.008 + t * 0.022);
      const px = u * width;
      const pz = backZ + wrapFwd + pleat;
      positions.push(px, y, pz);
      uvs.push(s, 1 - t);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, e);
      indices.push(a, e, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Curved neck collar / rolled adventurer scarf / shawl ring hugging upper chest & neck.
 */
export function buildCollarShawlGeometry(
  style: 'collar' | 'shawl' | 'lapel_scarf',
): THREE.BufferGeometry {
  if (style === 'shawl') {
    return buildLoftedGeometry(
      [
        { y: 1.2, rx: 0.31, rzFront: 0.21, rzBack: 0.2, rippleAmp: 0.045, rippleFreq: 6 },
        { y: 1.3, rx: 0.26, rzFront: 0.175, rzBack: 0.175, rippleAmp: 0.025, rippleFreq: 6 },
        { y: 1.39, rx: 0.14, rzFront: 0.125, rzBack: 0.125 },
      ],
      20,
      { capBottom: false, capTop: true },
    );
  }
  return buildLoftedGeometry(
    [
      { y: 1.32, rx: 0.155, rzFront: 0.145, rzBack: 0.135, offsetZ: 0.005 },
      { y: 1.37, rx: 0.132, rzFront: 0.132, rzBack: 0.128, offsetZ: 0.004 },
      { y: 1.41, rx: 0.118, rzFront: 0.115, rzBack: 0.122, offsetZ: 0 },
    ],
    18,
    { capBottom: false, capTop: true },
  );
}

/**
 * Curved beveled shoulder pauldron / leather pad / fur shoulder guard.
 */
export function buildPauldronGeometry(
  kind: 'steel' | 'leather' | 'fur' | 'cloth',
): THREE.BufferGeometry {
  const w = kind === 'steel' ? 0.132 : kind === 'fur' ? 0.145 : 0.122;
  const h = kind === 'steel' ? 0.115 : kind === 'fur' ? 0.125 : 0.098;
  return buildLoftedGeometry(
    [
      { y: -h * 0.55, rx: w * 1.05, rzFront: w * 0.98, rzBack: w * 0.98, rippleAmp: kind === 'fur' ? 0.12 : 0, rippleFreq: 7 },
      { y: 0, rx: w, rzFront: w * 0.94, rzBack: w * 0.94, rippleAmp: kind === 'fur' ? 0.1 : 0, rippleFreq: 7 },
      { y: h * 0.48, rx: w * 0.62, rzFront: w * 0.58, rzBack: w * 0.58 },
      { y: h * 0.72, rx: w * 0.2, rzFront: w * 0.2, rzBack: w * 0.2 },
    ],
    14,
    { capBottom: false, capTop: true },
  );
}

/**
 * Sculpted anatomical arm (shoulder deltoid cap tucked cleanly into torso socket,
 * bicep/tricep taper, elbow articulation, forearm taper, and wrist).
 * Centered at armPivot (0, 0, 0).
 */
export function buildSculptedArmGeometry(
  side: 'left' | 'right',
  armRadius: number,
  gender: CharacterGender,
): THREE.BufferGeometry {
  // Tuck upper deltoid ball inside torso shoulder socket at armPivot (±0.32, 1.32, 0)
  const tuck = (side === 'left' ? 1 : -1) * (gender === 'female' ? 0.056 : 0.044);
  const r = armRadius;
  return buildLoftedGeometry(
    [
      { y: -0.43, rx: r * 0.65, rzFront: r * 0.62, rzBack: r * 0.62, offsetX: 0 },
      { y: -0.35, rx: r * 0.8, rzFront: r * 0.8, rzBack: r * 0.8, offsetX: 0 },
      { y: -0.25, rx: r * 0.94, rzFront: r * 0.96, rzBack: r * 0.92, offsetX: 0, offsetZ: 0.004 },
      { y: -0.17, rx: r * 0.92, rzFront: r * 0.92, rzBack: r * 0.92, offsetX: tuck * 0.25 },
      { y: -0.08, rx: r * 1.06, rzFront: r * 1.06, rzBack: r * 1.08, offsetX: tuck * 0.65 },
      { y: -0.008, rx: r * 1.12, rzFront: r * 1.1, rzBack: r * 1.1, offsetX: tuck },
      { y: 0.025, rx: r * 0.9, rzFront: r * 0.9, rzBack: r * 0.9, offsetX: tuck * 1.12 },
      { y: 0.046, rx: r * 0.5, rzFront: r * 0.5, rzBack: r * 0.5, offsetX: tuck * 1.2 },
    ],
    14,
    { capBottom: true, capTop: true },
  );
}

/**
 * Sculpted forearm bracer / flared gauntlet / rolled sleeve cuff wrapping forearm cleanly.
 */
export function buildArmBracerGeometry(armRadius: number): THREE.BufferGeometry {
  const r = armRadius;
  return buildLoftedGeometry(
    [
      { y: -0.425, rx: r * 0.78, rzFront: r * 0.76, rzBack: r * 0.76 },
      { y: -0.34, rx: r * 0.93, rzFront: r * 0.91, rzBack: r * 0.91 },
      { y: -0.255, rx: r * 1.08, rzFront: r * 1.04, rzBack: r * 1.04 },
    ],
    12,
    { capBottom: true, capTop: true },
  );
}

/**
 * Sculpted stylized hand (wrist cuff transition + ergonomic palm + angled thumb + curled fingers)
 * oriented around weaponMount (0, -0.46, 0.06).
 */
export function buildSculptedHandGeometry(
  side: 'left' | 'right',
  armRadius: number,
): THREE.BufferGeometry {
  const scale = THREE.MathUtils.clamp(armRadius / 0.052, 1.06, 1.38);
  const mirror = side === 'left' ? -1 : 1;

  // Palm metacarpal + wrist overlap block
  const palm = buildLoftedGeometry(
    [
      { y: -0.062 * scale, rx: 0.025 * scale, rzFront: 0.038 * scale, rzBack: 0.032 * scale, squircle: 2.5 },
      { y: -0.025 * scale, rx: 0.027 * scale, rzFront: 0.044 * scale, rzBack: 0.04 * scale, squircle: 2.5 },
      { y: 0.022 * scale, rx: 0.024 * scale, rzFront: 0.036 * scale, rzBack: 0.036 * scale, squircle: 2.2 },
    ],
    12,
    { capBottom: true, capTop: true },
  );

  // Curled fingers loop extending below/forward of palm
  const fingers = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, -0.05 * scale, 0.03 * scale),
      new THREE.Vector3(-mirror * 0.005 * scale, -0.078 * scale, 0.042 * scale),
      new THREE.Vector3(-mirror * 0.013 * scale, -0.095 * scale, 0.02 * scale),
    ],
    [0.024 * scale, 0.023 * scale, 0.018 * scale],
    [0.034 * scale, 0.028 * scale, 0.02 * scale],
    6,
    8,
  );

  // Opposable angled thumb
  const thumb = buildSweptLockGeometry(
    [
      new THREE.Vector3(-mirror * 0.02 * scale, -0.018 * scale, 0.028 * scale),
      new THREE.Vector3(-mirror * 0.029 * scale, -0.048 * scale, 0.052 * scale),
      new THREE.Vector3(-mirror * 0.016 * scale, -0.068 * scale, 0.06 * scale),
    ],
    [0.015 * scale, 0.013 * scale, 0.01 * scale],
    [0.014 * scale, 0.012 * scale, 0.009 * scale],
    5,
    7,
  );

  return mergeSubGeometries([palm, fingers, thumb]);
}

/**
 * Sculpted anatomical leg: hip cap -> tapered thigh -> knee -> calf muscle -> ankle.
 * Centered at legPivot (0, 0, 0) where y = -0.72 is the floor.
 */
export function buildSculptedLegGeometry(
  legRadius: number,
  gender: CharacterGender,
): THREE.BufferGeometry {
  const r = legRadius;
  const hipF = gender === 'female' ? 1.12 : 1.05;
  return buildLoftedGeometry(
    [
      { y: -0.58, rx: r * 0.62, rzFront: r * 0.62, rzBack: r * 0.64 },
      { y: -0.45, rx: r * 0.78, rzFront: r * 0.74, rzBack: r * 0.88, offsetZ: -0.006 }, // calf
      { y: -0.32, rx: r * 0.74, rzFront: r * 0.78, rzBack: r * 0.74, offsetZ: 0.006 }, // knee
      { y: -0.18, rx: r * 0.94, rzFront: r * 0.96, rzBack: r * 0.94, offsetZ: 0.004 }, // mid thigh
      { y: -0.04, rx: r * 1.08 * hipF, rzFront: r * 1.06, rzBack: r * 1.14, offsetZ: 0 }, // upper thigh / hip
      { y: 0.04, rx: r * 0.85, rzFront: r * 0.84, rzBack: r * 0.86 },
    ],
    14,
    { capBottom: true, capTop: true },
  );
}

/**
 * Sculpted adventure boot with folded collar cuff, tapered shin, curved instep/vamp,
 * almond toe cap, and flat sole grounded exactly at y = -0.72!
 */
export function buildSculptedBootGeometry(legRadius: number): THREE.BufferGeometry {
  const r = legRadius;
  return buildLoftedGeometry(
    [
      // Flat boot sole touching ground at y = -0.72
      { y: -0.72, rx: r * 0.9, rzFront: 0.148, rzBack: 0.072, offsetZ: 0.025, squircle: 2.5 },
      // Midsole / welt
      { y: -0.688, rx: r * 0.92, rzFront: 0.145, rzBack: 0.074, offsetZ: 0.025, squircle: 2.4 },
      // Vamp / toe box taper
      { y: -0.635, rx: r * 0.84, rzFront: 0.118, rzBack: 0.072, offsetZ: 0.018 },
      // Ankle bend
      { y: -0.575, rx: r * 0.76, rzFront: r * 0.82, rzBack: r * 0.82, offsetZ: 0.002 },
      // Boot shaft / calf
      { y: -0.45, rx: r * 0.88, rzFront: r * 0.86, rzBack: r * 0.96, offsetZ: -0.004 },
      // Fold-over leather cuff rim
      { y: -0.405, rx: r * 0.98, rzFront: r * 0.96, rzBack: r * 1.0, offsetZ: -0.004 },
    ],
    16,
    { capBottom: true, capTop: true },
  );
}

/**
 * Articulated upper leg (hip to rounded knee cap) centered at legPivot (0, 0, 0).
 * Knee pivot sits at y = -0.32; cap extends to -0.365 so deep knee flexes remain watertight.
 */
export function buildSculptedUpperLegGeometry(
  legRadius: number,
  gender: CharacterGender,
): THREE.BufferGeometry {
  const r = legRadius;
  const hipF = gender === 'female' ? 1.12 : 1.05;
  return buildLoftedGeometry(
    [
      { y: -0.365, rx: r * 0.62, rzFront: r * 0.66, rzBack: r * 0.6, offsetZ: 0.004 },
      { y: -0.32, rx: r * 0.76, rzFront: r * 0.8, rzBack: r * 0.74, offsetZ: 0.006 },
      { y: -0.18, rx: r * 0.94, rzFront: r * 0.96, rzBack: r * 0.94, offsetZ: 0.004 },
      { y: -0.04, rx: r * 1.08 * hipF, rzFront: r * 1.06, rzBack: r * 1.14, offsetZ: 0 },
      { y: 0.04, rx: r * 0.85, rzFront: r * 0.84, rzBack: r * 0.86 },
    ],
    14,
    { capBottom: true, capTop: true },
  );
}

/**
 * Articulated lower leg (knee joint at y = 0 down to ankle at y = -0.26).
 * Parented inside kneePivot at (0, -0.32, 0) beneath legPivot.
 */
export function buildSculptedLowerLegGeometry(
  legRadius: number,
): THREE.BufferGeometry {
  const r = legRadius;
  return buildLoftedGeometry(
    [
      { y: -0.26, rx: r * 0.62, rzFront: r * 0.62, rzBack: r * 0.64 },
      { y: -0.13, rx: r * 0.78, rzFront: r * 0.74, rzBack: r * 0.88, offsetZ: -0.006 },
      { y: 0.0, rx: r * 0.74, rzFront: r * 0.78, rzBack: r * 0.74, offsetZ: 0.006 },
      { y: 0.045, rx: r * 0.58, rzFront: r * 0.6, rzBack: r * 0.58, offsetZ: 0.002 },
    ],
    14,
    { capBottom: true, capTop: true },
  );
}

/**
 * Articulated adventure boot shifted into kneePivot local space (sole rests exact at y = -0.40 -> world y = 0).
 */
export function buildSculptedKneeBootGeometry(
  legRadius: number,
): THREE.BufferGeometry {
  const r = legRadius;
  return buildLoftedGeometry(
    [
      { y: -0.4, rx: r * 0.9, rzFront: 0.148, rzBack: 0.072, offsetZ: 0.025, squircle: 2.5 },
      { y: -0.368, rx: r * 0.92, rzFront: 0.145, rzBack: 0.074, offsetZ: 0.025, squircle: 2.4 },
      { y: -0.315, rx: r * 0.84, rzFront: 0.118, rzBack: 0.072, offsetZ: 0.018 },
      { y: -0.255, rx: r * 0.76, rzFront: r * 0.82, rzBack: r * 0.82, offsetZ: 0.002 },
      { y: -0.13, rx: r * 0.88, rzFront: r * 0.86, rzBack: r * 0.96, offsetZ: -0.004 },
      { y: -0.085, rx: r * 0.98, rzFront: r * 0.96, rzBack: r * 1.0, offsetZ: -0.004 },
    ],
    16,
    { capBottom: true, capTop: true },
  );
}

/**
 * Helper to merge multiple BufferGeometries cleanly into a single draw-call geometry.
 */
export function mergeSubGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;

  const normalized = geos.map((g) => {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const idx = g.getIndex();
    totalVerts += pos.count;
    totalIdx += idx ? idx.count : pos.count;
    return { pos, norm, uv, idx };
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;

  for (const part of normalized) {
    const count = part.pos.count;
    for (let i = 0; i < count; i++) {
      const vi = vOffset + i;
      positions[vi * 3] = part.pos.getX(i);
      positions[vi * 3 + 1] = part.pos.getY(i);
      positions[vi * 3 + 2] = part.pos.getZ(i);

      if (part.norm) {
        normals[vi * 3] = part.norm.getX(i);
        normals[vi * 3 + 1] = part.norm.getY(i);
        normals[vi * 3 + 2] = part.norm.getZ(i);
      } else {
        normals[vi * 3 + 1] = 1;
      }

      if (part.uv) {
        uvs[vi * 2] = part.uv.getX(i);
        uvs[vi * 2 + 1] = part.uv.getY(i);
      }
    }

    if (part.idx) {
      for (let j = 0; j < part.idx.count; j++) {
        indices[iOffset + j] = vOffset + part.idx.getX(j);
      }
      iOffset += part.idx.count;
    } else {
      for (let j = 0; j < count; j++) {
        indices[iOffset + j] = vOffset + j;
      }
      iOffset += count;
    }
    vOffset += count;
  }

  for (const g of geos) {
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Generates cohesive sculpted multi-strand hairstyle geometry for each style + gender.
 * Replaces box/cylinder/cone hair placeholders with flowing curved locks & contoured caps.
 */
export function buildHairStyleGeometry(
  style: CharacterHairStyle,
  gender: CharacterGender,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Skull-fitted contoured scalp dome covering the entire cranium AND nape down to y = 0.09
  // while pulling the front/ears semicircle inward so face, brows, cheeks & ears stay 100% open
  const cap = buildLoftedGeometry(
    [
      {
        y: 0.09,
        rx: 0.136,
        rzFront: 0.04,
        rzBack: 0.15,
        offsetZ: -0.024,
        shapeMod: (theta) => {
          const tuckFront = Math.max(0, Math.cos(theta) + 0.2);
          return { dx: 0, dz: -tuckFront * 0.1 };
        },
      },
      {
        y: 0.145,
        rx: 0.168,
        rzFront: 0.06,
        rzBack: 0.184,
        offsetZ: -0.024,
        shapeMod: (theta) => {
          const tuckFront = Math.max(0, Math.cos(theta) + 0.1);
          return { dx: 0, dz: -tuckFront * 0.1 };
        },
      },
      {
        y: 0.205,
        rx: 0.178,
        rzFront: 0.118,
        rzBack: 0.198,
        offsetZ: -0.024,
        shapeMod: (theta) => {
          const frontLift = Math.max(0, Math.cos(theta));
          return { dx: 0, dz: -frontLift * 0.065 };
        },
      },
      { y: 0.265, rx: 0.18, rzFront: 0.165, rzBack: 0.204, offsetZ: -0.018 },
      { y: 0.325, rx: 0.166, rzFront: 0.158, rzBack: 0.186, offsetZ: -0.015 },
      { y: 0.372, rx: 0.126, rzFront: 0.122, rzBack: 0.142, offsetZ: -0.012 },
      { y: 0.398, rx: 0.056, rzFront: 0.056, rzBack: 0.066, offsetZ: -0.01 },
    ],
    22,
    { capBottom: false, capTop: true },
  );
  parts.push(cap);

  if (style === 'short_crop') {
    // Textured short swept top locks + tapered nape & sideburns
    for (const [ox, lenZ, archY] of [
      [-0.055, 0.14, 0.032],
      [0.0, 0.155, 0.038],
      [0.055, 0.14, 0.03],
    ] as const) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(ox, 0.355, -0.04),
            new THREE.Vector3(ox * 1.15, 0.365 + archY, 0.05),
            new THREE.Vector3(ox * 1.25, 0.31, lenZ),
          ],
          [0.055, 0.048, 0.015],
          [0.028, 0.025, 0.008],
          7,
          7,
        ),
      );
    }
    // Sideburns / temple locks
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.155, 0.28, -0.01),
            new THREE.Vector3(dir * 0.165, 0.22, 0.03),
            new THREE.Vector3(dir * 0.148, 0.165, 0.045),
          ],
          [0.028, 0.022, 0.008],
          [0.024, 0.018, 0.008],
          5,
          6,
        ),
      );
    }
  } else if (style === 'swept') {
    // Swept hero bangs swooping diagonally across forehead + full layered back taper
    parts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(-0.07, 0.36, -0.01),
          new THREE.Vector3(0.02, 0.375, 0.125),
          new THREE.Vector3(0.11, 0.305, 0.155),
          new THREE.Vector3(0.155, 0.245, 0.095),
        ],
        [0.065, 0.068, 0.042, 0.014],
        [0.032, 0.03, 0.02, 0.008],
        9,
        8,
      ),
    );
    parts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(-0.1, 0.33, 0.02),
          new THREE.Vector3(-0.145, 0.265, 0.095),
          new THREE.Vector3(-0.142, 0.19, 0.08),
        ],
        [0.044, 0.032, 0.012],
        [0.026, 0.02, 0.008],
        6,
        7,
      ),
    );
    // Layered nape volume sweep
    parts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(0, 0.33, -0.14),
          new THREE.Vector3(0, 0.21, -0.205),
          new THREE.Vector3(0, 0.1, -0.16),
        ],
        [0.145, 0.12, 0.055],
        [0.042, 0.036, 0.015],
        7,
        8,
      ),
    );
  } else if (style === 'long_wavy') {
    // Center/side parted front framing locks + 5 lush cascading wavy back strands
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.03, 0.365, 0.05),
            new THREE.Vector3(dir * 0.145, 0.305, 0.125),
            new THREE.Vector3(dir * 0.175, 0.16, 0.085),
            new THREE.Vector3(dir * 0.16, 0.01, 0.04),
          ],
          [0.042, 0.044, 0.032, 0.01],
          [0.026, 0.024, 0.018, 0.007],
          9,
          7,
        ),
      );
    }
    const backCols = [-0.11, -0.055, 0, 0.055, 0.11];
    for (let i = 0; i < backCols.length; i++) {
      const bx = backCols[i];
      const drop = i === 2 ? -0.16 : Math.abs(i - 2) === 1 ? -0.13 : -0.08;
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(bx * 0.85, 0.31, -0.13),
            new THREE.Vector3(bx * 1.15, 0.16, -0.215),
            new THREE.Vector3(bx * 1.25, 0.02, -0.18),
            new THREE.Vector3(bx * 1.1, drop, -0.21),
          ],
          [0.058, 0.062, 0.048, 0.014],
          [0.038, 0.036, 0.028, 0.01],
          9,
          7,
        ),
      );
    }
  } else if (style === 'ponytail') {
    // Sleek framing bangs + arched flowing high ponytail
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.02, 0.355, 0.06),
            new THREE.Vector3(dir * 0.125, 0.305, 0.135),
            new THREE.Vector3(dir * 0.155, 0.21, 0.095),
          ],
          [0.038, 0.032, 0.01],
          [0.022, 0.018, 0.007],
          6,
          7,
        ),
      );
    }
    // Hair tie collar + main arched tail + side accent strands
    parts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(0, 0.28, -0.18),
          new THREE.Vector3(0, 0.31, -0.275),
          new THREE.Vector3(0, 0.16, -0.32),
          new THREE.Vector3(0, -0.04, -0.265),
        ],
        [0.038, 0.072, 0.056, 0.014],
        [0.038, 0.064, 0.048, 0.012],
        10,
        9,
      ),
    );
  } else if (style === 'braids') {
    // Parted crown bangs + twin braided twists draping forward/down over shoulders
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.03, 0.355, 0.05),
            new THREE.Vector3(dir * 0.145, 0.295, 0.115),
            new THREE.Vector3(dir * 0.165, 0.205, 0.06),
          ],
          [0.04, 0.032, 0.012],
          [0.022, 0.018, 0.008],
          6,
          7,
        ),
      );
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.145, 0.21, -0.06),
            new THREE.Vector3(dir * 0.165, 0.08, 0.03),
            new THREE.Vector3(dir * 0.155, -0.04, 0.09),
            new THREE.Vector3(dir * 0.145, -0.13, 0.11),
          ],
          [0.038, 0.034, 0.026, 0.01],
          [0.034, 0.03, 0.022, 0.008],
          11,
          8,
          3.2,
        ),
      );
    }
    if (gender === 'male') {
      // Warrior back braid
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(0, 0.25, -0.18),
            new THREE.Vector3(0, 0.12, -0.22),
            new THREE.Vector3(0, -0.03, -0.19),
          ],
          [0.042, 0.034, 0.012],
          [0.036, 0.03, 0.01],
          9,
          8,
          2.5,
        ),
      );
    }
  } else if (style === 'bob') {
    // Curved chin-length pageboy bob shell + angled side bangs
    const bobShell = buildLoftedGeometry(
      [
        {
          y: 0.095,
          rx: 0.185,
          rzFront: 0.08,
          rzBack: 0.205,
          offsetZ: -0.055,
          shapeMod: (theta) => {
            const frontGap = Math.max(0, Math.cos(theta));
            return { dx: 0, dz: -frontGap * 0.075 };
          },
        },
        {
          y: 0.175,
          rx: 0.195,
          rzFront: 0.115,
          rzBack: 0.212,
          offsetZ: -0.045,
          shapeMod: (theta) => {
            const frontGap = Math.max(0, Math.cos(theta));
            return { dx: 0, dz: -frontGap * 0.07 };
          },
        },
        { y: 0.26, rx: 0.182, rzFront: 0.165, rzBack: 0.204, offsetZ: -0.018 },
      ],
      20,
      { capBottom: false, capTop: false },
    );
    parts.push(bobShell);
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.02, 0.355, 0.06),
            new THREE.Vector3(dir * 0.13, 0.295, 0.135),
            new THREE.Vector3(dir * 0.162, 0.14, 0.095),
          ],
          [0.042, 0.036, 0.014],
          [0.022, 0.02, 0.01],
          7,
          7,
        ),
      );
    }
  } else if (style === 'mohawk_crest') {
    // 4 sculpted swept adventurer crest spikes running front-to-back
    const spikeZ = [0.1, 0.02, -0.06, -0.14];
    for (let i = 0; i < spikeZ.length; i++) {
      const z0 = spikeZ[i];
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(0, 0.34, z0),
            new THREE.Vector3(0, 0.435 - i * 0.01, z0 - 0.02),
            new THREE.Vector3(0, 0.485 - i * 0.015, z0 - 0.06),
          ],
          [0.042, 0.032, 0.008],
          [0.048, 0.034, 0.008],
          6,
          7,
        ),
      );
    }
  } else if (style === 'bun') {
    // Framing bangs + sculpted coiled chignon bun at crown/back
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.025, 0.355, 0.06),
            new THREE.Vector3(dir * 0.13, 0.29, 0.135),
            new THREE.Vector3(dir * 0.155, 0.21, 0.085),
          ],
          [0.04, 0.03, 0.01],
          [0.02, 0.018, 0.007],
          6,
          7,
        ),
      );
    }
    const bun = buildLoftedGeometry(
      [
        { y: 0.29, rx: 0.055, rzFront: 0.055, rzBack: 0.055, offsetZ: -0.17 },
        { y: 0.355, rx: 0.092, rzFront: 0.085, rzBack: 0.085, offsetZ: -0.185, rippleAmp: 0.06, rippleFreq: 6 },
        { y: 0.415, rx: 0.072, rzFront: 0.068, rzBack: 0.068, offsetZ: -0.175 },
        { y: 0.445, rx: 0.025, rzFront: 0.025, rzBack: 0.025, offsetZ: -0.17 },
      ],
      14,
      { capBottom: true, capTop: true },
    );
    parts.push(bun);
  } else if (style === 'twin_tails') {
    // Cute parted bangs + twin arching swept tails
    for (const dir of [-1, 1]) {
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.02, 0.35, 0.06),
            new THREE.Vector3(dir * 0.125, 0.29, 0.135),
            new THREE.Vector3(dir * 0.155, 0.2, 0.09),
          ],
          [0.038, 0.03, 0.01],
          [0.02, 0.016, 0.007],
          6,
          7,
        ),
      );
      parts.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.15, 0.29, -0.07),
            new THREE.Vector3(dir * 0.24, 0.26, -0.12),
            new THREE.Vector3(dir * 0.275, 0.11, -0.145),
            new THREE.Vector3(dir * 0.24, -0.03, -0.125),
          ],
          [0.032, 0.054, 0.044, 0.012],
          [0.032, 0.048, 0.038, 0.01],
          9,
          7,
        ),
      );
    }
  }

  return mergeSubGeometries(parts);
}

/**
 * Generates contoured facial hair (groomed beard or handlebar mustache) that hugs the jawline.
 */
export function buildFacialHairGeometry(
  feature: CharacterFacialFeature,
): THREE.BufferGeometry | null {
  if (feature === 'short_beard') {
    return buildLoftedGeometry(
      [
        {
          y: 0.048,
          rx: 0.088,
          rzFront: 0.118,
          rzBack: 0.05,
          offsetZ: 0.025,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) < -0.1 ? -0.045 : 0.01,
          }),
        },
        {
          y: 0.092,
          rx: 0.128,
          rzFront: 0.16,
          rzBack: 0.07,
          offsetZ: 0.012,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) < 0.05 ? -0.06 : 0.012,
          }),
        },
        {
          y: 0.132,
          rx: 0.145,
          rzFront: 0.165,
          rzBack: 0.06,
          offsetZ: 0.008,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) < 0.25 ? -0.075 : -Math.exp(-Math.pow(theta / 0.26, 2)) * 0.022,
          }),
        },
      ],
      18,
      { capBottom: true, capTop: false },
    );
  }
  if (feature === 'full_beard') {
    const chinMain = buildLoftedGeometry(
      [
        { y: -0.025, rx: 0.038, rzFront: 0.048, rzBack: 0.032, offsetZ: 0.125 },
        { y: 0.035, rx: 0.095, rzFront: 0.115, rzBack: 0.065, offsetZ: 0.072, rippleAmp: 0.06, rippleFreq: 6 },
        {
          y: 0.095,
          rx: 0.138,
          rzFront: 0.165,
          rzBack: 0.07,
          offsetZ: 0.015,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) < 0.05 ? -0.065 : 0.015,
          }),
        },
        {
          y: 0.142,
          rx: 0.15,
          rzFront: 0.172,
          rzBack: 0.065,
          offsetZ: 0.008,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) < 0.25 ? -0.075 : -Math.exp(-Math.pow(theta / 0.24, 2)) * 0.024,
          }),
        },
      ],
      18,
      { capBottom: true, capTop: false },
    );
    return chinMain;
  }
  if (feature === 'mustache') {
    const left = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.158, 0.176),
        new THREE.Vector3(-0.042, 0.154, 0.168),
        new THREE.Vector3(-0.082, 0.162, 0.144),
      ],
      [0.014, 0.016, 0.006],
      [0.012, 0.014, 0.005],
      5,
      6,
    );
    const right = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.158, 0.176),
        new THREE.Vector3(0.042, 0.154, 0.168),
        new THREE.Vector3(0.082, 0.162, 0.144),
      ],
      [0.014, 0.016, 0.006],
      [0.012, 0.014, 0.005],
      5,
      6,
    );
    return mergeSubGeometries([left, right]);
  }
  return null;
}

/**
 * Tailored open-faced headgear meshes (curved hoods, open knight sallets, tricorne hats,
 * bent mystic hats, keffiyeh wraps, circlets, crowns, plumed berets).
 */
export function buildHeadgearParts(
  headgear: CharacterHeadgear,
): { primary?: THREE.BufferGeometry; accent?: THREE.BufferGeometry; detail?: THREE.BufferGeometry } {
  if (headgear === 'none') return {};

  if (headgear === 'knight_helm') {
    // Open-face sculpted knight sallet with cheek plates & curved crest so face stays expressive
    const dome = buildLoftedGeometry(
      [
        {
          y: 0.14,
          rx: 0.188,
          rzFront: 0.06,
          rzBack: 0.215,
          offsetZ: -0.07,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) > 0.2 ? -0.095 : 0,
          }),
        },
        {
          y: 0.23,
          rx: 0.194,
          rzFront: 0.135,
          rzBack: 0.222,
          offsetZ: -0.035,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) > 0.3 ? -0.055 : 0,
          }),
        },
        { y: 0.28, rx: 0.188, rzFront: 0.195, rzBack: 0.214, offsetZ: -0.012 },
        { y: 0.35, rx: 0.156, rzFront: 0.164, rzBack: 0.178, offsetZ: -0.01 },
        { y: 0.405, rx: 0.082, rzFront: 0.088, rzBack: 0.098, offsetZ: -0.008 },
      ],
      20,
      { capBottom: false, capTop: true },
    );
    const crest = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.39, 0.09),
        new THREE.Vector3(0, 0.45, -0.01),
        new THREE.Vector3(0, 0.41, -0.14),
        new THREE.Vector3(0, 0.31, -0.23),
      ],
      [0.018, 0.026, 0.024, 0.01],
      [0.03, 0.045, 0.04, 0.014],
      8,
      7,
    );
    return { primary: dome, accent: crest };
  }

  if (headgear === 'ranger_hood' || headgear === 'cowl') {
    const hood = buildLoftedGeometry(
      [
        {
          y: 0.06,
          rx: 0.178,
          rzFront: 0.13,
          rzBack: 0.205,
          offsetZ: -0.04,
          shapeMod: (theta) => ({
            dx: 0,
            dz: Math.cos(theta) > 0.3 ? -0.05 : 0,
          }),
        },
        { y: 0.18, rx: 0.195, rzFront: 0.135, rzBack: 0.228, offsetZ: -0.045 },
        { y: 0.29, rx: 0.198, rzFront: 0.175, rzBack: 0.224, offsetZ: -0.022 },
        { y: 0.375, rx: 0.148, rzFront: 0.145, rzBack: 0.178, offsetZ: -0.02 },
        { y: 0.415, rx: 0.068, rzFront: 0.068, rzBack: 0.085, offsetZ: -0.022 },
      ],
      20,
      { capBottom: false, capTop: true },
    );
    const tip = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.33, -0.16),
        new THREE.Vector3(0, 0.28, -0.26),
        new THREE.Vector3(0, 0.19, -0.31),
      ],
      [0.095, 0.055, 0.012],
      [0.068, 0.04, 0.01],
      6,
      8,
    );
    return { primary: mergeSubGeometries([hood, tip]) };
  }

  if (headgear === 'desert_keffiyeh') {
    const wrap = buildLoftedGeometry(
      [
        { y: 0.26, rx: 0.184, rzFront: 0.182, rzBack: 0.198, offsetZ: -0.01 },
        { y: 0.33, rx: 0.182, rzFront: 0.182, rzBack: 0.196, offsetZ: -0.01 },
        { y: 0.39, rx: 0.142, rzFront: 0.145, rzBack: 0.155, offsetZ: -0.01 },
        { y: 0.415, rx: 0.075, rzFront: 0.075, rzBack: 0.08, offsetZ: -0.01 },
      ],
      18,
      { capBottom: false, capTop: true },
    );
    const drape = buildLoftedGeometry(
      [
        {
          y: 0.04,
          rx: 0.2,
          rzFront: 0.04,
          rzBack: 0.225,
          offsetZ: -0.065,
          rippleAmp: 0.04,
          rippleFreq: 5,
          shapeMod: (theta) => ({ dx: 0, dz: Math.cos(theta) > 0.1 ? -0.06 : 0 }),
        },
        { y: 0.16, rx: 0.195, rzFront: 0.08, rzBack: 0.215, offsetZ: -0.05 },
        { y: 0.28, rx: 0.184, rzFront: 0.14, rzBack: 0.2, offsetZ: -0.025 },
      ],
      18,
      { capBottom: false, capTop: false },
    );
    const agal = new THREE.TorusGeometry(0.182, 0.02, 8, 22);
    agal.rotateX(Math.PI / 2);
    agal.translate(0, 0.34, -0.01);
    return { primary: mergeSubGeometries([wrap, drape]), accent: agal };
  }

  if (headgear === 'tricorne') {
    // Curved upturned 3-corner pirate captain brim + fitted crown + sash + feather
    const brim = buildLoftedGeometry(
      [
        {
          y: 0.3,
          rx: 0.21,
          rzFront: 0.22,
          rzBack: 0.21,
          offsetZ: -0.01,
        },
        {
          y: 0.375,
          rx: 0.31,
          rzFront: 0.33,
          rzBack: 0.26,
          offsetZ: -0.01,
          rippleAmp: 0.16,
          rippleFreq: 3,
        },
      ],
      24,
      { capBottom: true, capTop: false },
    );
    const crown = buildLoftedGeometry(
      [
        { y: 0.31, rx: 0.18, rzFront: 0.185, rzBack: 0.195, offsetZ: -0.01 },
        { y: 0.42, rx: 0.155, rzFront: 0.16, rzBack: 0.168, offsetZ: -0.01 },
        { y: 0.45, rx: 0.095, rzFront: 0.098, rzBack: 0.102, offsetZ: -0.01 },
      ],
      18,
      { capBottom: false, capTop: true },
    );
    const trim = buildLoftedGeometry(
      [
        { y: 0.32, rx: 0.184, rzFront: 0.19, rzBack: 0.198, offsetZ: -0.01 },
        { y: 0.355, rx: 0.178, rzFront: 0.184, rzBack: 0.192, offsetZ: -0.01 },
      ],
      18,
      { capBottom: false, capTop: false },
    );
    return { primary: mergeSubGeometries([brim, crown]), accent: trim };
  }

  if (headgear === 'witch_hat') {
    // Organic sculpted wide-brim mage hat with curved crooked spire
    const brim = buildLoftedGeometry(
      [
        { y: 0.31, rx: 0.185, rzFront: 0.19, rzBack: 0.2, offsetZ: -0.01 },
        { y: 0.295, rx: 0.34, rzFront: 0.35, rzBack: 0.36, offsetZ: -0.01, rippleAmp: 0.06, rippleFreq: 5 },
      ],
      22,
      { capBottom: false, capTop: true },
    );
    const spire = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.31, -0.01),
        new THREE.Vector3(0.01, 0.44, -0.03),
        new THREE.Vector3(0.035, 0.56, -0.08),
        new THREE.Vector3(0.075, 0.62, -0.15),
      ],
      [0.175, 0.105, 0.048, 0.012],
      [0.185, 0.11, 0.05, 0.012],
      9,
      12,
    );
    const band = buildLoftedGeometry(
      [
        { y: 0.315, rx: 0.184, rzFront: 0.19, rzBack: 0.196, offsetZ: -0.01 },
        { y: 0.358, rx: 0.168, rzFront: 0.174, rzBack: 0.18, offsetZ: -0.014 },
      ],
      18,
      { capBottom: false, capTop: false },
    );
    return { primary: mergeSubGeometries([brim, spire]), accent: band };
  }

  if (headgear === 'circlet') {
    const band = new THREE.TorusGeometry(0.176, 0.013, 8, 22);
    band.rotateX(Math.PI / 2);
    band.translate(0, 0.295, -0.008);
    const wings: THREE.BufferGeometry[] = [band];
    for (const dir of [-1, 1]) {
      wings.push(
        buildSweptLockGeometry(
          [
            new THREE.Vector3(dir * 0.176, 0.295, -0.01),
            new THREE.Vector3(dir * 0.215, 0.35, -0.03),
            new THREE.Vector3(dir * 0.205, 0.42, -0.06),
          ],
          [0.014, 0.018, 0.008],
          [0.028, 0.036, 0.012],
          6,
          6,
        ),
      );
    }
    return { accent: mergeSubGeometries(wings) };
  }

  if (headgear === 'flower_crown') {
    const vine = new THREE.TorusGeometry(0.18, 0.018, 7, 22);
    vine.rotateX(Math.PI / 2);
    vine.translate(0, 0.295, -0.008);
    const buds: THREE.BufferGeometry[] = [];
    for (const a of [-0.95, -0.48, 0, 0.48, 0.95]) {
      const b = new THREE.IcosahedronGeometry(0.026, 1);
      b.translate(Math.sin(a) * 0.19, 0.305, Math.cos(a) * 0.19 - 0.008);
      buds.push(b);
    }
    return { primary: vine, accent: mergeSubGeometries(buds) };
  }

  if (headgear === 'beret_plume') {
    const beret = buildLoftedGeometry(
      [
        { y: 0.295, rx: 0.174, rzFront: 0.178, rzBack: 0.192, offsetZ: -0.01 },
        { y: 0.35, rx: 0.225, rzFront: 0.215, rzBack: 0.225, offsetX: 0.025, offsetZ: -0.015 },
        { y: 0.395, rx: 0.165, rzFront: 0.16, rzBack: 0.168, offsetX: 0.03, offsetZ: -0.015 },
        { y: 0.415, rx: 0.055, rzFront: 0.055, rzBack: 0.055, offsetX: 0.03, offsetZ: -0.015 },
      ],
      18,
      { capBottom: false, capTop: true },
    );
    const plume = buildSweptLockGeometry(
      [
        new THREE.Vector3(-0.15, 0.33, 0.03),
        new THREE.Vector3(-0.22, 0.41, -0.04),
        new THREE.Vector3(-0.21, 0.46, -0.16),
      ],
      [0.012, 0.036, 0.016],
      [0.012, 0.012, 0.006],
      8,
      6,
    );
    return { primary: beret, detail: plume };
  }

  if (headgear === 'headband') {
    const band = buildLoftedGeometry(
      [
        { y: 0.264, rx: 0.18, rzFront: 0.188, rzBack: 0.198, offsetZ: -0.006 },
        { y: 0.304, rx: 0.178, rzFront: 0.186, rzBack: 0.196, offsetZ: -0.008 },
      ],
      18,
      { capBottom: false, capTop: false },
    );
    return { accent: band };
  }

  if (headgear === 'fur_hood') {
    const shell = buildLoftedGeometry(
      [
        {
          y: 0.08,
          rx: 0.185,
          rzFront: 0.07,
          rzBack: 0.212,
          offsetZ: -0.05,
          shapeMod: (theta) => ({ dx: 0, dz: Math.cos(theta) > 0.2 ? -0.075 : 0 }),
        },
        {
          y: 0.21,
          rx: 0.198,
          rzFront: 0.105,
          rzBack: 0.23,
          offsetZ: -0.045,
          shapeMod: (theta) => ({ dx: 0, dz: Math.cos(theta) > 0.25 ? -0.055 : 0 }),
        },
        {
          y: 0.32,
          rx: 0.196,
          rzFront: 0.135,
          rzBack: 0.224,
          offsetZ: -0.032,
          shapeMod: (theta) => ({ dx: 0, dz: Math.cos(theta) > 0.3 ? -0.04 : 0 }),
        },
        { y: 0.39, rx: 0.142, rzFront: 0.115, rzBack: 0.164, offsetZ: -0.028 },
      ],
      18,
      { capBottom: false, capTop: true },
    );
    // Fur trim lies in X-Y plane slightly tilted forward at crown so it cleanly covers the hood rim
    const furTrim = new THREE.TorusGeometry(0.19, 0.036, 9, 22);
    furTrim.rotateX(0.06);
    furTrim.translate(0, 0.222, 0.062);
    return { primary: shell, detail: furTrim };
  }

  return {};
}

/**
 * Builds a contoured solid cloth/leather front panel (apron or tabard) that conforms
 * strictly proud of the sampled torso & skirt surfaces with zero Z-fighting.
 */
function buildSurfaceConformingPanel(
  torsoRings: LoftRing[],
  hemRings: LoftRing[],
  rows: Array<{ y: number; halfAngle: number; clearance: number; source: 'torso' | 'hem' }>,
  cols = 9,
  thickness = 0.012,
): THREE.BufferGeometry {
  const rowCount = rows.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushSurfaceGrid = (normalPushSign: number) => {
    for (let r = 0; r < rowCount; r++) {
      const row = rows[r];
      const rings = row.source === 'torso' ? torsoRings : hemRings;
      const v = r / Math.max(1, rowCount - 1);
      for (let c = 0; c < cols; c++) {
        const u = c / Math.max(1, cols - 1);
        const theta = (u * 2 - 1) * row.halfAngle;
        const pt = sampleLoftSurfacePoint(rings, row.y, theta);
        const offset = row.clearance + (normalPushSign > 0 ? thickness : 0);
        positions.push(pt.x + pt.nx * offset, pt.y, pt.z + pt.nz * offset);
        uvs.push(u, v);
      }
    }
  };

  // Front face (outer) + Back face (inner)
  pushSurfaceGrid(1);
  const backOffset = rowCount * cols;
  pushSurfaceGrid(-1);

  for (let r = 0; r < rowCount - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);

      const ba = backOffset + a;
      const bb = backOffset + b;
      const bd = backOffset + d;
      const be = backOffset + e;
      indices.push(ba, be, bb, ba, bd, be);
    }
  }

  // Stitch perimeter edges so panel is watertight
  for (let c = 0; c < cols - 1; c++) {
    // Bottom edge (r = 0)
    const f0 = c;
    const f1 = c + 1;
    const b0 = backOffset + c;
    const b1 = backOffset + c + 1;
    indices.push(f0, b1, f1, f0, b0, b1);

    // Top edge (r = rowCount - 1)
    const topBase = (rowCount - 1) * cols;
    const tf0 = topBase + c;
    const tf1 = topBase + c + 1;
    const tb0 = backOffset + tf0;
    const tb1 = backOffset + tf1;
    indices.push(tf0, tf1, tb1, tf0, tb1, tb0);
  }
  for (let r = 0; r < rowCount - 1; r++) {
    // Left edge (c = 0)
    const lf0 = r * cols;
    const lf1 = (r + 1) * cols;
    const lb0 = backOffset + lf0;
    const lb1 = backOffset + lf1;
    indices.push(lf0, lf1, lb1, lf0, lb1, lb0);

    // Right edge (c = cols - 1)
    const rf0 = r * cols + (cols - 1);
    const rf1 = (r + 1) * cols + (cols - 1);
    const rb0 = backOffset + rf0;
    const rb1 = backOffset + rf1;
    indices.push(rf0, rb1, rf1, rf0, rb0, rb1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a swept strap/lapel strictly along the torso surface normal + clearance.
 */
function buildSurfaceConformingStrap(
  torsoRings: LoftRing[],
  samples: Array<{ y: number; theta: number; clearance: number }>,
  widths: number[],
  thicknesses: number[],
): THREE.BufferGeometry {
  const pts = samples.map((s) => {
    const pt = sampleLoftSurfacePoint(torsoRings, s.y, s.theta);
    return new THREE.Vector3(
      pt.x + pt.nx * s.clearance,
      pt.y,
      pt.z + pt.nz * s.clearance,
    );
  });
  return buildSweptLockGeometry(pts, widths, thicknesses, Math.max(8, samples.length * 2), 6);
}

/**
 * Generates tailored outfit torso overlays (breastplate/tabard, coat lapels, forge apron,
 * baldric straps) conforming cleanly to the exact sculpted torso & hem contours.
 */
export function buildOutfitOverlayParts(
  spec: CharacterVisualSpec,
): { chestFront?: THREE.BufferGeometry; lapelLeft?: THREE.BufferGeometry; lapelRight?: THREE.BufferGeometry; baldric?: THREE.BufferGeometry } {
  const style: CharacterOutfitStyle = spec.outfitStyle;
  const torsoRings = buildTorsoRings(spec);
  const hemRings = buildHemRings(spec).rings;

  if (style === 'plate_tabard') {
    // Sculpted armor cuirass inflated cleanly outside the inner torso (keeping bust/chest sculpt!)
    const cuirassRings = torsoRings
      .filter((r) => r.y >= 0.86 && r.y <= 1.35)
      .map((r) => ({
        ...r,
        rx: r.rx * 0.96 + 0.016,
        rzFront: r.rzFront + 0.02,
        rzBack: r.rzBack + 0.018,
      }));
    const cuirass = buildLoftedGeometry(cuirassRings, 22, {
      capBottom: true,
      capTop: true,
    });
    // Heraldic tabard tucked neatly beneath waist belt and draping proud of front skirt hem
    const tabard = buildSurfaceConformingPanel(
      torsoRings,
      hemRings,
      [
        { y: 0.525, halfAngle: 0.36, clearance: 0.016, source: 'hem' },
        { y: 0.65, halfAngle: 0.35, clearance: 0.016, source: 'hem' },
        { y: 0.77, halfAngle: 0.34, clearance: 0.015, source: 'hem' },
        { y: 0.85, halfAngle: 0.32, clearance: 0.01, source: 'torso' },
      ],
      7,
      0.01,
    );
    return { chestFront: cuirass, baldric: tabard };
  }

  if (style === 'apron_forge') {
    // Contoured blacksmith / herbalist / artisan apron conforming across chest bib & skirt,
    // cinching cleanly behind the waist belt at y = 0.835
    const apron = buildSurfaceConformingPanel(
      torsoRings,
      hemRings,
      [
        { y: 0.56, halfAngle: 0.48, clearance: 0.018, source: 'hem' },
        { y: 0.69, halfAngle: 0.45, clearance: 0.017, source: 'hem' },
        { y: 0.78, halfAngle: 0.42, clearance: 0.014, source: 'hem' },
        { y: 0.84, halfAngle: 0.38, clearance: 0.008, source: 'torso' },
        { y: 0.96, halfAngle: 0.4, clearance: 0.014, source: 'torso' },
        { y: 1.12, halfAngle: 0.42, clearance: 0.015, source: 'torso' },
        { y: 1.24, halfAngle: 0.38, clearance: 0.015, source: 'torso' },
      ],
      9,
      0.01,
    );
    return { baldric: apron };
  }

  if (
    style === 'long_coat' ||
    style === 'pirate_coat' ||
    style === 'duelist_cape' ||
    style === 'mystic_robe'
  ) {
    const lapelLeft = buildSurfaceConformingStrap(
      torsoRings,
      [
        { y: 1.35, theta: -0.58, clearance: 0.014 },
        { y: 1.24, theta: -0.56, clearance: 0.016 },
        { y: 1.13, theta: -0.45, clearance: 0.016 },
        { y: 0.99, theta: -0.34, clearance: 0.015 },
        { y: 0.88, theta: -0.26, clearance: 0.013 },
      ],
      [0.03, 0.044, 0.042, 0.036, 0.028],
      [0.012, 0.014, 0.014, 0.013, 0.012],
    );
    const lapelRight = buildSurfaceConformingStrap(
      torsoRings,
      [
        { y: 1.35, theta: 0.58, clearance: 0.014 },
        { y: 1.24, theta: 0.56, clearance: 0.016 },
        { y: 1.13, theta: 0.45, clearance: 0.016 },
        { y: 0.99, theta: 0.34, clearance: 0.015 },
        { y: 0.88, theta: 0.26, clearance: 0.013 },
      ],
      [0.03, 0.044, 0.042, 0.036, 0.028],
      [0.012, 0.014, 0.014, 0.013, 0.012],
    );
    return { lapelLeft, lapelRight };
  }

  // Leather cross-chest baldric strap wrapping torso cleanly along surface normals
  const baldric = buildSurfaceConformingStrap(
    torsoRings,
    [
      { y: 1.34, theta: -1.15, clearance: 0.015 },
      { y: 1.24, theta: -0.75, clearance: 0.015 },
      { y: 1.13, theta: -0.35, clearance: 0.016 },
      { y: 0.99, theta: 0.25, clearance: 0.015 },
      { y: 0.88, theta: 0.85, clearance: 0.014 },
      { y: 0.88, theta: 2.0, clearance: 0.014 },
      { y: 1.05, theta: 2.75, clearance: 0.015 },
      { y: 1.25, theta: -2.4, clearance: 0.015 },
      { y: 1.35, theta: -1.65, clearance: 0.015 },
    ],
    [0.028, 0.03, 0.03, 0.03, 0.028, 0.028, 0.028, 0.028, 0.028],
    [0.01, 0.011, 0.011, 0.011, 0.011, 0.011, 0.011, 0.011, 0.01],
  );
  return { baldric };
}

/**
 * Generates contoured backpack, quiver, satchel, elixir pack, or scroll case meshes.
 */
export function buildBackPropParts(
  backProp: CharacterBackProp,
  torsoTopRadius: number,
  torsoBottomRadius: number,
): { main?: THREE.BufferGeometry; trim?: THREE.BufferGeometry; detail?: THREE.BufferGeometry } {
  const backZ = -(torsoTopRadius * 0.72 + 0.065);

  if (backProp === 'backpack') {
    const pack = buildLoftedGeometry(
      [
        { y: 0.88, rx: 0.145, rzFront: 0.08, rzBack: 0.09, offsetZ: backZ, squircle: 2.8 },
        { y: 1.05, rx: 0.158, rzFront: 0.085, rzBack: 0.1, offsetZ: backZ - 0.01, squircle: 2.8 },
        { y: 1.23, rx: 0.142, rzFront: 0.08, rzBack: 0.09, offsetZ: backZ, squircle: 2.8 },
      ],
      16,
      { capBottom: true, capTop: true },
    );
    const bedroll = new THREE.CylinderGeometry(0.056, 0.056, 0.34, 12);
    bedroll.rotateZ(Math.PI / 2);
    bedroll.translate(0, 1.29, backZ - 0.01);
    return { main: pack, trim: bedroll };
  }

  if (backProp === 'quiver') {
    const quiver = buildSweptLockGeometry(
      [
        new THREE.Vector3(0.08, 0.88, backZ + 0.02),
        new THREE.Vector3(-0.02, 1.08, backZ),
        new THREE.Vector3(-0.11, 1.29, backZ - 0.01),
      ],
      [0.038, 0.048, 0.054],
      [0.036, 0.046, 0.052],
      7,
      10,
    );
    const fletch1 = new THREE.ConeGeometry(0.028, 0.085, 6);
    fletch1.rotateZ(0.36);
    fletch1.translate(-0.14, 1.36, backZ - 0.02);
    const fletch2 = new THREE.ConeGeometry(0.028, 0.085, 6);
    fletch2.rotateZ(0.32);
    fletch2.translate(-0.1, 1.35, backZ + 0.01);
    return { main: quiver, detail: mergeSubGeometries([fletch1, fletch2]) };
  }

  if (backProp === 'satchel') {
    const xPos = -(torsoBottomRadius + 0.05);
    const bag = buildLoftedGeometry(
      [
        { y: 0.63, rx: 0.055, rzFront: 0.105, rzBack: 0.105, offsetX: xPos, offsetZ: -0.02, squircle: 2.8 },
        { y: 0.74, rx: 0.06, rzFront: 0.11, rzBack: 0.11, offsetX: xPos, offsetZ: -0.02, squircle: 2.8 },
        { y: 0.83, rx: 0.05, rzFront: 0.102, rzBack: 0.102, offsetX: xPos + 0.008, offsetZ: -0.02, squircle: 2.8 },
      ],
      14,
      { capBottom: true, capTop: true },
    );
    return { main: bag };
  }

  if (backProp === 'elixir_pack') {
    const rack = buildLoftedGeometry(
      [
        { y: 0.9, rx: 0.14, rzFront: 0.065, rzBack: 0.075, offsetZ: backZ, squircle: 2.8 },
        { y: 1.16, rx: 0.145, rzFront: 0.065, rzBack: 0.075, offsetZ: backZ, squircle: 2.8 },
      ],
      14,
      { capBottom: true, capTop: true },
    );
    const flaskL = new THREE.SphereGeometry(0.048, 10, 8);
    flaskL.scale(0.85, 1.25, 0.85);
    flaskL.translate(-0.075, 1.21, backZ - 0.02);
    const flaskR = new THREE.SphereGeometry(0.048, 10, 8);
    flaskR.scale(0.85, 1.25, 0.85);
    flaskR.translate(0.075, 1.21, backZ - 0.02);
    return { main: rack, detail: mergeSubGeometries([flaskL, flaskR]) };
  }

  if (backProp === 'scroll_case') {
    const tube = buildSweptLockGeometry(
      [
        new THREE.Vector3(-0.1, 0.9, backZ + 0.01),
        new THREE.Vector3(0.02, 1.1, backZ),
        new THREE.Vector3(0.14, 1.3, backZ - 0.01),
      ],
      [0.042, 0.044, 0.048],
      [0.042, 0.044, 0.048],
      7,
      10,
    );
    return { trim: tube };
  }

  return {};
}
