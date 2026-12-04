import * as THREE from 'three';
import {
  buildLoftedGeometry,
  buildSweptLockGeometry,
  mergeSubGeometries,
} from '../characters/CharacterGeometrySculptor';
import { buildZLoftedGeometry } from '../wildlife/AnimalGeometrySculptor';
import type { EnemyArchetypeId } from './combatTypes';
import type { BanditWeaponKind } from './EnemyVisualVariants';

function translateGeo(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  geo.translate(x, y, z);
  return geo;
}

function rotateXGeo(
  geo: THREE.BufferGeometry,
  rad: number,
): THREE.BufferGeometry {
  geo.rotateX(rad);
  return geo;
}

function rotateYGeo(
  geo: THREE.BufferGeometry,
  rad: number,
): THREE.BufferGeometry {
  geo.rotateY(rad);
  return geo;
}

function rotateZGeo(
  geo: THREE.BufferGeometry,
  rad: number,
): THREE.BufferGeometry {
  geo.rotateZ(rad);
  return geo;
}

function buildCurvedTalonGeometry(
  length: number,
  baseRadius: number,
  curveDrop = 0.035,
): THREE.BufferGeometry {
  return buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -curveDrop * 0.25, length * 0.45),
      new THREE.Vector3(0, -curveDrop, length),
    ],
    [baseRadius, baseRadius * 0.62, baseRadius * 0.14],
    [baseRadius * 1.15, baseRadius * 0.72, baseRadius * 0.14],
    4,
    7,
  );
}

// =====================================================================
// BANDIT OUTLAW HEADGEAR, MASKS & WEAPONS
// =====================================================================

/**
 * Contoured outlaw bandana half-mask wrapping over nose bridge & jawline.
 * Centered in headGroup space where head center ~ (0, 0.16, 0).
 */
export function buildBanditBandanaMaskGeometry(): THREE.BufferGeometry {
  return buildLoftedGeometry(
    [
      { y: 0.015, rx: 0.118, rzFront: 0.155, rzBack: 0.11, offsetZ: 0.012 },
      { y: 0.072, rx: 0.136, rzFront: 0.172, rzBack: 0.118, offsetZ: 0.014 },
      {
        y: 0.128,
        rx: 0.14,
        rzFront: 0.174,
        rzBack: 0.122,
        offsetZ: 0.012,
        shapeMod: (theta) => ({
          dx: 0,
          dz: Math.cos(theta) > 0.75 ? 0.016 : 0, // bridge peak over nose
        }),
      },
    ],
    18,
    { capBottom: true, capTop: false },
  );
}

/**
 * Draped bandit hood cowl hugging cranium + pointed tail down nape.
 */
export function buildBanditHoodCowlGeometry(): THREE.BufferGeometry {
  const hood = buildLoftedGeometry(
    [
      {
        y: 0.08,
        rx: 0.17,
        rzFront: 0.16,
        rzBack: 0.215,
        offsetZ: -0.025,
        shapeMod: (theta) => ({
          dx: 0,
          dz: Math.cos(theta) > 0.4 ? -0.05 : 0, // open face window at front
        }),
      },
      {
        y: 0.2,
        rx: 0.178,
        rzFront: 0.195,
        rzBack: 0.23,
        offsetZ: -0.02,
      },
      {
        y: 0.31,
        rx: 0.165,
        rzFront: 0.185,
        rzBack: 0.24,
        offsetZ: -0.03,
      },
      {
        y: 0.375,
        rx: 0.07,
        rzFront: 0.07,
        rzBack: 0.13,
        offsetZ: -0.08,
      },
    ],
    18,
    { capBottom: false, capTop: true },
  );

  const cowlTail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.31, -0.17),
      new THREE.Vector3(0, 0.24, -0.25),
      new THREE.Vector3(0, 0.12, -0.29),
    ],
    [0.095, 0.068, 0.025],
    [0.05, 0.038, 0.016],
    4,
    7,
  );
  return mergeSubGeometries([hood, cowlTail]);
}

/**
 * Rugged iron outlaw helm with cheek guards & riveted brow ridge.
 */
export function buildBanditIronHelmParts(): {
  shell: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
} {
  const dome = buildLoftedGeometry(
    [
      {
        y: 0.23,
        rx: 0.168,
        rzFront: 0.185,
        rzBack: 0.19,
        offsetZ: -0.008,
        shapeMod: (theta) => ({
          dx: 0,
          dz: Math.cos(theta) > 0.8 ? 0.024 : 0, // nasal guard hint
        }),
      },
      { y: 0.3, rx: 0.165, rzFront: 0.175, rzBack: 0.185, offsetZ: -0.01 },
      { y: 0.37, rx: 0.13, rzFront: 0.14, rzBack: 0.15, offsetZ: -0.01 },
      { y: 0.41, rx: 0.055, rzFront: 0.06, rzBack: 0.065, offsetZ: -0.01 },
    ],
    18,
    { capBottom: false, capTop: true },
  );

  const cheekL = rotateZGeo(
    buildLoftedGeometry(
      [
        { y: 0.08, rx: 0.03, rzFront: 0.048, rzBack: 0.048 },
        { y: 0.23, rx: 0.036, rzFront: 0.062, rzBack: 0.062 },
      ],
      10,
      { capBottom: true, capTop: false },
    ),
    -0.08,
  );
  translateGeo(cheekL, -0.145, 0, 0.02);

  const cheekR = rotateZGeo(
    buildLoftedGeometry(
      [
        { y: 0.08, rx: 0.03, rzFront: 0.048, rzBack: 0.048 },
        { y: 0.23, rx: 0.036, rzFront: 0.062, rzBack: 0.062 },
      ],
      10,
      { capBottom: true, capTop: false },
    ),
    0.08,
  );
  translateGeo(cheekR, 0.145, 0, 0.02);

  const crest = buildLoftedGeometry(
    [
      { y: 0.36, rx: 0.022, rzFront: 0.16, rzBack: 0.17, offsetZ: -0.01 },
      { y: 0.435, rx: 0.014, rzFront: 0.14, rzBack: 0.15, offsetZ: -0.01 },
    ],
    12,
    { capBottom: false, capTop: true },
  );

  const rim = buildLoftedGeometry(
    [
      { y: 0.222, rx: 0.175, rzFront: 0.194, rzBack: 0.198, offsetZ: -0.008 },
      { y: 0.252, rx: 0.173, rzFront: 0.19, rzBack: 0.196, offsetZ: -0.008 },
    ],
    18,
    { capBottom: false, capTop: false },
  );

  return {
    shell: mergeSubGeometries([dome, cheekL, cheekR, crest]),
    rim,
  };
}

/**
 * Desert raider keffiyeh headwrap + draped cloth shoulder tails.
 */
export function buildBanditDesertWrapParts(): {
  wrap: THREE.BufferGeometry;
  band: THREE.BufferGeometry;
} {
  const wrap = buildLoftedGeometry(
    [
      { y: 0.16, rx: 0.185, rzFront: 0.17, rzBack: 0.215, offsetZ: -0.025 },
      { y: 0.26, rx: 0.195, rzFront: 0.2, rzBack: 0.21, offsetZ: -0.012 },
      { y: 0.35, rx: 0.18, rzFront: 0.185, rzBack: 0.19, offsetZ: -0.01 },
      { y: 0.4, rx: 0.095, rzFront: 0.095, rzBack: 0.1, offsetZ: -0.01 },
    ],
    18,
    { capBottom: false, capTop: true },
  );
  const tailL = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.12, 0.2, -0.08),
      new THREE.Vector3(-0.15, 0.08, -0.14),
      new THREE.Vector3(-0.17, -0.06, -0.16),
    ],
    [0.06, 0.055, 0.032],
    [0.022, 0.02, 0.012],
    4,
    6,
  );
  const tailR = buildSweptLockGeometry(
    [
      new THREE.Vector3(0.12, 0.2, -0.08),
      new THREE.Vector3(0.15, 0.08, -0.14),
      new THREE.Vector3(0.17, -0.06, -0.16),
    ],
    [0.06, 0.055, 0.032],
    [0.022, 0.02, 0.012],
    4,
    6,
  );
  const band = buildLoftedGeometry(
    [
      { y: 0.272, rx: 0.204, rzFront: 0.208, rzBack: 0.215, offsetZ: -0.012 },
      { y: 0.312, rx: 0.202, rzFront: 0.205, rzBack: 0.212, offsetZ: -0.012 },
    ],
    18,
    { capBottom: false, capTop: false },
  );
  return {
    wrap: mergeSubGeometries([wrap, tailL, tailR]),
    band,
  };
}

/**
 * Outlaw Captain's upturned bicorn/tricorne hat with feather plume.
 */
export function buildBanditCaptainHatParts(): {
  hat: THREE.BufferGeometry;
  band: THREE.BufferGeometry;
  plume: THREE.BufferGeometry;
} {
  const hat = buildLoftedGeometry(
    [
      {
        y: 0.265,
        rx: 0.26,
        rzFront: 0.25,
        rzBack: 0.24,
        offsetZ: -0.01,
        shapeMod: (theta) => ({
          dx: Math.sin(theta * 3) * 0.022,
          dz: Math.cos(theta * 3) * 0.018,
        }),
      },
      { y: 0.31, rx: 0.18, rzFront: 0.19, rzBack: 0.195, offsetZ: -0.01 },
      { y: 0.4, rx: 0.155, rzFront: 0.165, rzBack: 0.17, offsetZ: -0.01 },
      { y: 0.44, rx: 0.085, rzFront: 0.09, rzBack: 0.095, offsetZ: -0.01 },
    ],
    18,
    { capBottom: false, capTop: true },
  );
  const band = buildLoftedGeometry(
    [
      { y: 0.312, rx: 0.186, rzFront: 0.196, rzBack: 0.2, offsetZ: -0.01 },
      { y: 0.345, rx: 0.178, rzFront: 0.188, rzBack: 0.194, offsetZ: -0.01 },
    ],
    16,
    { capBottom: false, capTop: false },
  );
  const plume = buildSweptLockGeometry(
    [
      new THREE.Vector3(-0.13, 0.34, 0.03),
      new THREE.Vector3(-0.21, 0.43, -0.06),
      new THREE.Vector3(-0.24, 0.42, -0.2),
    ],
    [0.028, 0.042, 0.012],
    [0.014, 0.024, 0.008],
    4,
    7,
  );
  return { hat, band, plume };
}

/**
 * Sculpted outlaw melee weapon oriented cleanly in right hand grip space:
 * grip at origin, blade/head extending forward along +Z.
 */
export function buildBanditWeaponParts(kind: BanditWeaponKind): {
  grip: THREE.BufferGeometry;
  metal: THREE.BufferGeometry;
} {
  const gripCore = rotateXGeo(
    buildLoftedGeometry(
      [
        { y: -0.1, rx: 0.018, rzFront: 0.022, rzBack: 0.022 },
        { y: 0.09, rx: 0.019, rzFront: 0.023, rzBack: 0.023 },
      ],
      10,
      { capBottom: true, capTop: true },
    ),
    Math.PI * 0.5,
  );

  if (kind === 'scimitar') {
    const pommel = translateGeo(
      buildLoftedGeometry(
        [
          { y: -0.024, rx: 0.024, rzFront: 0.024, rzBack: 0.024 },
          { y: 0.01, rx: 0.028, rzFront: 0.028, rzBack: 0.028 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      0,
      0,
      -0.11,
    );
    const guard = translateGeo(
      buildLoftedGeometry(
        [
          { y: -0.055, rx: 0.015, rzFront: 0.016, rzBack: 0.016 },
          { y: 0.055, rx: 0.017, rzFront: 0.018, rzBack: 0.018 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      0,
      0,
      0.095,
    );
    // Swept curved saber blade
    const blade = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0, 0.1),
        new THREE.Vector3(0, 0.022, 0.34),
        new THREE.Vector3(0, 0.088, 0.58),
        new THREE.Vector3(0, 0.15, 0.72),
      ],
      [0.01, 0.01, 0.008, 0.002],
      [0.026, 0.036, 0.042, 0.005],
      4,
      6,
    );
    return {
      grip: gripCore,
      metal: mergeSubGeometries([pommel, guard, blade]),
    };
  }

  if (kind === 'handaxe') {
    const haft = rotateXGeo(
      buildLoftedGeometry(
        [
          { y: -0.14, rx: 0.018, rzFront: 0.02, rzBack: 0.02 },
          { y: 0.44, rx: 0.022, rzFront: 0.024, rzBack: 0.024 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      Math.PI * 0.5,
    );
    const socket = translateGeo(
      buildLoftedGeometry(
        [
          { y: -0.035, rx: 0.028, rzFront: 0.032, rzBack: 0.032 },
          { y: 0.035, rx: 0.028, rzFront: 0.032, rzBack: 0.032 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      0,
      0,
      0.38,
    );
    const axeHead = buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0.02, 0.38),
        new THREE.Vector3(0, 0.09, 0.41),
        new THREE.Vector3(0, 0.16, 0.43),
      ],
      [0.018, 0.011, 0.003],
      [0.038, 0.068, 0.095],
      4,
      6,
    );
    return {
      grip: haft,
      metal: mergeSubGeometries([socket, axeHead]),
    };
  }

  if (kind === 'mace') {
    const shaft = rotateXGeo(
      buildLoftedGeometry(
        [
          { y: -0.14, rx: 0.018, rzFront: 0.02, rzBack: 0.02 },
          { y: 0.46, rx: 0.024, rzFront: 0.026, rzBack: 0.026 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      Math.PI * 0.5,
    );
    const head = translateGeo(
      buildLoftedGeometry(
        [
          { y: -0.07, rx: 0.036, rzFront: 0.036, rzBack: 0.036 },
          { y: 0.0, rx: 0.072, rzFront: 0.072, rzBack: 0.072, rippleAmp: 0.28, rippleFreq: 6 },
          { y: 0.07, rx: 0.032, rzFront: 0.032, rzBack: 0.032 },
        ],
        12,
        { capBottom: true, capTop: true },
      ),
      0,
      0,
      0.46,
    );
    return { grip: shaft, metal: head };
  }

  // 'shortsword'
  const guard = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.065, rx: 0.016, rzFront: 0.018, rzBack: 0.018 },
        { y: 0.065, rx: 0.016, rzFront: 0.018, rzBack: 0.018 },
      ],
      10,
      { capBottom: true, capTop: true },
    ),
    0,
    0,
    0.095,
  );
  const blade = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0.1),
      new THREE.Vector3(0, 0, 0.42),
      new THREE.Vector3(0, 0, 0.64),
    ],
    [0.01, 0.008, 0.002],
    [0.034, 0.028, 0.004],
    4,
    6,
  );
  return {
    grip: gripCore,
    metal: mergeSubGeometries([guard, blade]),
  };
}

/**
 * Spiked iron-rimmed round buckler worn on bandit's left forearm.
 */
export function buildBanditSpikedBucklerParts(): {
  wood: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
} {
  const shield = rotateZGeo(
    buildLoftedGeometry(
      [
        { y: -0.018, rx: 0.21, rzFront: 0.21, rzBack: 0.21 },
        { y: 0.012, rx: 0.215, rzFront: 0.215, rzBack: 0.215 },
      ],
      16,
      { capBottom: true, capTop: true },
    ),
    Math.PI * 0.5,
  );
  const rim = rotateZGeo(
    buildLoftedGeometry(
      [
        { y: -0.022, rx: 0.226, rzFront: 0.226, rzBack: 0.226 },
        { y: 0.016, rx: 0.226, rzFront: 0.226, rzBack: 0.226 },
      ],
      16,
      { capBottom: false, capTop: false },
    ),
    Math.PI * 0.5,
  );
  const boss = translateGeo(
    rotateZGeo(
      buildLoftedGeometry(
        [
          { y: 0, rx: 0.068, rzFront: 0.068, rzBack: 0.068 },
          { y: 0.04, rx: 0.042, rzFront: 0.042, rzBack: 0.042 },
          { y: 0.078, rx: 0.008, rzFront: 0.008, rzBack: 0.008 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      Math.PI * 0.5,
    ),
    -0.015,
    0,
    0,
  );
  return {
    wood: shield,
    rim: mergeSubGeometries([rim, boss]),
  };
}

// =====================================================================
// THORN STALKER (AGILE BRIAR-HORNED PREDATOR, hitHeight ~ 1.55)
// =====================================================================

export interface ThornStalkerGeometries {
  torso: THREE.BufferGeometry;
  briarSpines: THREE.BufferGeometry;
  headUpper: THREE.BufferGeometry;
  jaw: THREE.BufferGeometry;
  horns: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  armLeft: THREE.BufferGeometry;
  armRight: THREE.BufferGeometry;
  clawsLeft: THREE.BufferGeometry;
  clawsRight: THREE.BufferGeometry;
  legLeft: THREE.BufferGeometry;
  legRight: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
}

export function buildThornStalkerGeometries(): ThornStalkerGeometries {
  // Hunched sinewy spine running up and forward along Z from pelvis (0, 0.62, -0.2) to chest (0, 1.06, 0.14)
  const rawTorso = buildZLoftedGeometry(
    [
      { z: -0.26, rx: 0.13, ryTop: 0.12, ryBottom: 0.11, offsetY: -0.14, squircle: 2.2 },
      { z: -0.12, rx: 0.175, ryTop: 0.17, ryBottom: 0.14, offsetY: -0.05, squircle: 2.2 },
      { z: 0.02, rx: 0.245, ryTop: 0.23, ryBottom: 0.17, offsetY: 0.08, squircle: 2.3 },
      { z: 0.15, rx: 0.255, ryTop: 0.24, ryBottom: 0.18, offsetY: 0.17, squircle: 2.3 },
      { z: 0.25, rx: 0.15, ryTop: 0.15, ryBottom: 0.13, offsetY: 0.21, squircle: 2.1 },
    ],
    16,
    { capBack: true, capFront: true },
  );
  translateGeo(rawTorso, 0, 0.86, 0);

  // Swept dorsal briar-bark spines curving upward and backward along torso ridge
  const spinePositions = [
    { y: 1.15, z: 0.14, len: 0.34, rad: 0.048, lift: 0.14 },
    { y: 1.09, z: 0.01, len: 0.31, rad: 0.044, lift: 0.11 },
    { y: 0.99, z: -0.11, len: 0.26, rad: 0.038, lift: 0.08 },
  ];
  const spineParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < spinePositions.length; i++) {
    const sp = spinePositions[i];
    spineParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(0, sp.y, sp.z),
          new THREE.Vector3(0, sp.y + sp.lift, sp.z - sp.len * 0.45),
          new THREE.Vector3(0, sp.y + sp.lift * 1.45, sp.z - sp.len),
        ],
        [sp.rad, sp.rad * 0.56, 0.008],
        [sp.rad * 1.35, sp.rad * 0.85, 0.012],
        4,
        7,
      ),
    );
    // Flanking side-thorns on shoulder hunch
    if (i < 2) {
      for (const dir of [-1, 1]) {
        spineParts.push(
          buildSweptLockGeometry(
            [
              new THREE.Vector3(dir * 0.15, sp.y - 0.05, sp.z),
              new THREE.Vector3(dir * 0.24, sp.y + 0.04, sp.z - 0.1),
              new THREE.Vector3(dir * 0.28, sp.y + 0.1, sp.z - 0.2),
            ],
            [0.032, 0.02, 0.006],
            [0.036, 0.022, 0.006],
            4,
            6,
          ),
        );
      }
    }
  }
  // Bark shoulder collar ruff
  const barkCollar = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.05, rx: 0.23, rzFront: 0.22, rzBack: 0.2, rippleAmp: 0.16, rippleFreq: 6 },
        { y: 0.07, rx: 0.17, rzFront: 0.16, rzBack: 0.15, rippleAmp: 0.1, rippleFreq: 6 },
      ],
      14,
      { capBottom: false, capTop: true },
    ),
    0,
    1.07,
    0.16,
  );
  spineParts.push(barkCollar);
  const briarSpines = mergeSubGeometries(spineParts);

  // Elongated lupine-reptilian upper skull centered around headPivot (0, 1.15, 0.24)
  const headUpper = buildZLoftedGeometry(
    [
      { z: -0.1, rx: 0.135, ryTop: 0.13, ryBottom: 0.09, offsetY: 0.07, squircle: 2.2 },
      { z: 0.04, rx: 0.15, ryTop: 0.14, ryBottom: 0.08, offsetY: 0.085, squircle: 2.3 },
      { z: 0.18, rx: 0.096, ryTop: 0.088, ryBottom: 0.035, offsetY: 0.055, squircle: 2.3 },
      { z: 0.3, rx: 0.058, ryTop: 0.05, ryBottom: 0.018, offsetY: 0.032, squircle: 2.1 },
    ],
    14,
    { capBack: true, capFront: true },
  );

  // Articulated lower jaw pivoting at (0, 0.015, 0.02) inside headGroup
  const jawBase = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.095, ryTop: 0.025, ryBottom: 0.052, offsetY: -0.02 },
      { z: 0.14, rx: 0.072, ryTop: 0.018, ryBottom: 0.04, offsetY: -0.018 },
      { z: 0.26, rx: 0.042, ryTop: 0.015, ryBottom: 0.028, offsetY: -0.01 },
    ],
    10,
    { capBack: true, capFront: true },
  );
  const fangL = translateGeo(rotateXGeo(buildCurvedTalonGeometry(0.055, 0.012, -0.01), -Math.PI * 0.42), -0.036, 0.004, 0.2);
  const fangR = translateGeo(rotateXGeo(buildCurvedTalonGeometry(0.055, 0.012, -0.01), -Math.PI * 0.42), 0.036, 0.004, 0.2);
  const jaw = mergeSubGeometries([jawBase, fangL, fangR]);

  // Sweeping briar stag horns sweeping back and upward to crown y ~ 1.54
  const hornParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1]) {
    hornParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(dir * 0.085, 0.16, 0.02),
          new THREE.Vector3(dir * 0.175, 0.28, -0.08),
          new THREE.Vector3(dir * 0.195, 0.39, -0.22),
        ],
        [0.042, 0.026, 0.007],
        [0.048, 0.028, 0.007],
        5,
        7,
      ),
    );
    // Secondary brow tine
    hornParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(dir * 0.135, 0.23, -0.03),
          new THREE.Vector3(dir * 0.22, 0.28, 0.05),
        ],
        [0.022, 0.006],
        [0.024, 0.006],
        4,
        6,
      ),
    );
  }
  const horns = mergeSubGeometries(hornParts);

  const eyeL = translateGeo(
    buildZLoftedGeometry(
      [
        { z: -0.02, rx: 0.024, ryTop: 0.016, ryBottom: 0.016 },
        { z: 0.025, rx: 0.018, ryTop: 0.012, ryBottom: 0.012 },
      ],
      8,
    ),
    -0.082,
    0.1,
    0.145,
  );
  const eyeR = translateGeo(
    buildZLoftedGeometry(
      [
        { z: -0.02, rx: 0.024, ryTop: 0.016, ryBottom: 0.016 },
        { z: 0.025, rx: 0.018, ryTop: 0.012, ryBottom: 0.012 },
      ],
      8,
    ),
    0.082,
    0.1,
    0.145,
  );
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const buildStalkerArm = (side: 'left' | 'right') => {
    const tuck = side === 'left' ? 0.035 : -0.035;
    const arm = buildLoftedGeometry(
      [
        { y: -0.46, rx: 0.044, rzFront: 0.05, rzBack: 0.05, offsetZ: 0.03 },
        { y: -0.3, rx: 0.054, rzFront: 0.06, rzBack: 0.064, offsetZ: 0.02 },
        { y: -0.14, rx: 0.064, rzFront: 0.068, rzBack: 0.068, offsetX: tuck * 0.4 },
        { y: 0.01, rx: 0.082, rzFront: 0.085, rzBack: 0.085, offsetX: tuck },
        { y: 0.05, rx: 0.048, rzFront: 0.05, rzBack: 0.05, offsetX: tuck },
      ],
      12,
      { capBottom: true, capTop: true },
    );
    const claws: THREE.BufferGeometry[] = [];
    for (let c = -1; c <= 1; c++) {
      const talon = buildCurvedTalonGeometry(0.19, 0.016, 0.045);
      rotateXGeo(talon, 0.55);
      translateGeo(talon, c * 0.024, -0.46, 0.04);
      claws.push(talon);
    }
    return { arm, claws: mergeSubGeometries(claws) };
  };
  const armL = buildStalkerArm('left');
  const armR = buildStalkerArm('right');

  // Digitigrade-inspired predator legs grounded cleanly at y = -0.62
  const buildStalkerLeg = (side: 'left' | 'right') => {
    const sign = side === 'left' ? -1 : 1;
    const leg = buildLoftedGeometry(
      [
        { y: -0.62, rx: 0.066, rzFront: 0.135, rzBack: 0.068, offsetZ: 0.035, squircle: 2.3 },
        { y: -0.57, rx: 0.054, rzFront: 0.085, rzBack: 0.062, offsetZ: 0.015 },
        { y: -0.38, rx: 0.058, rzFront: 0.065, rzBack: 0.075, offsetZ: -0.045 }, // hock back
        { y: -0.22, rx: 0.078, rzFront: 0.088, rzBack: 0.082, offsetZ: 0.035 }, // knee forward
        { y: -0.05, rx: 0.098, rzFront: 0.105, rzBack: 0.115, offsetZ: 0.0 }, // thigh
        { y: 0.04, rx: 0.072, rzFront: 0.078, rzBack: 0.078 },
      ],
      12,
      { capBottom: true, capTop: true },
    );
    const footClawA = translateGeo(
      rotateYGeo(buildCurvedTalonGeometry(0.08, 0.015, 0.015), sign * 0.12),
      sign * 0.024,
      -0.605,
      0.13,
    );
    const footClawB = translateGeo(
      rotateYGeo(buildCurvedTalonGeometry(0.08, 0.015, 0.015), -sign * 0.12),
      -sign * 0.024,
      -0.605,
      0.13,
    );
    return mergeSubGeometries([leg, footClawA, footClawB]);
  };

  // Whip-like thorned tail curving backward from hip height
  const tailShaft = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.06, -0.24),
      new THREE.Vector3(0, -0.02, -0.48),
      new THREE.Vector3(0, 0.12, -0.68),
    ],
    [0.055, 0.038, 0.022, 0.008],
    [0.055, 0.038, 0.022, 0.008],
    5,
    8,
  );
  const tailSpike = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0.12, -0.68),
      new THREE.Vector3(0, 0.22, -0.78),
    ],
    [0.018, 0.003],
    [0.024, 0.004],
    4,
    5,
  );

  return {
    torso: rawTorso,
    briarSpines,
    headUpper,
    jaw,
    horns,
    eyes,
    armLeft: armL.arm,
    armRight: armR.arm,
    clawsLeft: armL.claws,
    clawsRight: armR.claws,
    legLeft: buildStalkerLeg('left'),
    legRight: buildStalkerLeg('right'),
    tail: mergeSubGeometries([tailShaft, tailSpike]),
  };
}

// =====================================================================
// STONE SENTINEL (CHISELED MONOLITH GOLEM, hitHeight ~ 2.5)
// =====================================================================

export interface StoneSentinelGeometries {
  torso: THREE.BufferGeometry;
  moss: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  visor: THREE.BufferGeometry;
  upperArmLeft: THREE.BufferGeometry;
  upperArmRight: THREE.BufferGeometry;
  forearmLeft: THREE.BufferGeometry;
  forearmRight: THREE.BufferGeometry;
  wristRunes: THREE.BufferGeometry;
  legLeft: THREE.BufferGeometry;
  legRight: THREE.BufferGeometry;
}

export function buildStoneSentinelGeometries(): StoneSentinelGeometries {
  // Chiseled octagonal stone chest + layered hip plinth + jagged shoulder cairns
  const mainTorso = buildLoftedGeometry(
    [
      { y: 0.88, rx: 0.34, rzFront: 0.24, rzBack: 0.24, squircle: 3.4 },
      { y: 1.08, rx: 0.36, rzFront: 0.26, rzBack: 0.25, squircle: 3.6 },
      { y: 1.38, rx: 0.48, rzFront: 0.31, rzBack: 0.31, squircle: 3.8 },
      { y: 1.72, rx: 0.56, rzFront: 0.33, rzBack: 0.33, squircle: 3.8 },
      { y: 1.94, rx: 0.44, rzFront: 0.27, rzBack: 0.28, squircle: 3.4 },
    ],
    12,
    { capBottom: true, capTop: true },
  );

  // Carved chest stone rib framing recessed runic heart
  const ribL = translateGeo(
    rotateZGeo(
      buildLoftedGeometry(
        [
          { y: -0.22, rx: 0.08, rzFront: 0.08, rzBack: 0.06, squircle: 3.2 },
          { y: 0.22, rx: 0.1, rzFront: 0.09, rzBack: 0.06, squircle: 3.2 },
        ],
        8,
      ),
      -0.18,
    ),
    -0.24,
    1.5,
    0.31,
  );
  const ribR = translateGeo(
    rotateZGeo(
      buildLoftedGeometry(
        [
          { y: -0.22, rx: 0.08, rzFront: 0.08, rzBack: 0.06, squircle: 3.2 },
          { y: 0.22, rx: 0.1, rzFront: 0.09, rzBack: 0.06, squircle: 3.2 },
        ],
        8,
      ),
      0.18,
    ),
    0.24,
    1.5,
    0.31,
  );
  const torso = mergeSubGeometries([mainTorso, ribL, ribR]);

  // Creeping moss shelves over shoulder ledges & upper back
  const mossCapL = translateGeo(
    buildLoftedGeometry(
      [
        { y: 1.78, rx: 0.24, rzFront: 0.29, rzBack: 0.29, rippleAmp: 0.12, rippleFreq: 6, squircle: 2.8 },
        { y: 1.97, rx: 0.18, rzFront: 0.22, rzBack: 0.22, squircle: 2.6 },
      ],
      10,
      { capBottom: false, capTop: true },
    ),
    -0.38,
    0,
    0,
  );
  const mossCapR = translateGeo(
    buildLoftedGeometry(
      [
        { y: 1.78, rx: 0.24, rzFront: 0.29, rzBack: 0.29, rippleAmp: 0.12, rippleFreq: 6, squircle: 2.8 },
        { y: 1.97, rx: 0.18, rzFront: 0.22, rzBack: 0.22, squircle: 2.6 },
      ],
      10,
      { capBottom: false, capTop: true },
    ),
    0.38,
    0,
    0,
  );
  const mossBridge = buildLoftedGeometry(
    [
      { y: 1.88, rx: 0.36, rzFront: 0.26, rzBack: 0.3, rippleAmp: 0.09, rippleFreq: 7 },
      { y: 2.0, rx: 0.26, rzFront: 0.2, rzBack: 0.24 },
    ],
    12,
    { capBottom: false, capTop: true },
  );
  const moss = mergeSubGeometries([mossCapL, mossCapR, mossBridge]);

  // Faceted floating runic crystal core in torso chest cavity
  const coreMain = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.2, rx: 0.03, rzFront: 0.03, rzBack: 0.03 },
        { y: 0.0, rx: 0.145, rzFront: 0.11, rzBack: 0.11, squircle: 2.8 },
        { y: 0.22, rx: 0.025, rzFront: 0.025, rzBack: 0.025 },
      ],
      6,
      { capBottom: true, capTop: true },
    ),
    0,
    1.5,
    0.31,
  );
  const coreBackRune = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.14, rx: 0.02, rzFront: 0.02, rzBack: 0.02 },
        { y: 0.0, rx: 0.1, rzFront: 0.06, rzBack: 0.06, squircle: 3.0 },
        { y: 0.14, rx: 0.02, rzFront: 0.02, rzBack: 0.02 },
      ],
      6,
      { capBottom: true, capTop: true },
    ),
    0,
    1.52,
    -0.31,
  );
  const core = mergeSubGeometries([coreMain, coreBackRune]);

  // Monolithic head helm (headPivot at y = 2.0) reaching y ~ 2.48
  const head = buildLoftedGeometry(
    [
      { y: 0.0, rx: 0.16, rzFront: 0.16, rzBack: 0.17, squircle: 3.0 },
      { y: 0.18, rx: 0.21, rzFront: 0.22, rzBack: 0.21, squircle: 3.5 },
      {
        y: 0.34,
        rx: 0.22,
        rzFront: 0.24,
        rzBack: 0.21,
        squircle: 3.6,
        shapeMod: (theta) => ({
          dx: 0,
          dz: Math.cos(theta) > 0.45 ? 0.035 : 0, // heavy overhanging brow
        }),
      },
      { y: 0.46, rx: 0.14, rzFront: 0.15, rzBack: 0.16, squircle: 3.2 },
    ],
    10,
    { capBottom: true, capTop: true },
  );

  // Recessed glowing twin rune-eyes under stone brow
  const visorL = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.025, rx: 0.055, rzFront: 0.03, rzBack: 0.02, squircle: 3.0 },
        { y: 0.025, rx: 0.05, rzFront: 0.03, rzBack: 0.02, squircle: 3.0 },
      ],
      6,
    ),
    -0.08,
    0.26,
    0.215,
  );
  const visorR = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.025, rx: 0.055, rzFront: 0.03, rzBack: 0.02, squircle: 3.0 },
        { y: 0.025, rx: 0.05, rzFront: 0.03, rzBack: 0.02, squircle: 3.0 },
      ],
      6,
    ),
    0.08,
    0.26,
    0.215,
  );
  const visor = mergeSubGeometries([visorL, visorR]);

  // Multi-segment colossal stone arms
  const buildUpperArm = (side: 'left' | 'right') => {
    const tuck = side === 'left' ? 0.06 : -0.06;
    const boulder = translateGeo(
      buildLoftedGeometry(
        [
          { y: -0.14, rx: 0.17, rzFront: 0.17, rzBack: 0.17, squircle: 3.0 },
          { y: 0.02, rx: 0.2, rzFront: 0.19, rzBack: 0.19, squircle: 3.2 },
          { y: 0.14, rx: 0.13, rzFront: 0.13, rzBack: 0.13, squircle: 2.8 },
        ],
        10,
        { capBottom: true, capTop: true },
      ),
      -tuck * 0.4,
      0.02,
      0,
    );
    const humerus = buildLoftedGeometry(
      [
        { y: -0.42, rx: 0.115, rzFront: 0.12, rzBack: 0.12, squircle: 3.2 },
        { y: -0.22, rx: 0.135, rzFront: 0.14, rzBack: 0.14, squircle: 3.2 },
        { y: -0.02, rx: 0.15, rzFront: 0.15, rzBack: 0.15, offsetX: tuck, squircle: 3.0 },
      ],
      10,
      { capBottom: true, capTop: true },
    );
    return mergeSubGeometries([boulder, humerus]);
  };

  const buildForearm = () =>
    buildLoftedGeometry(
      [
        { y: -0.5, rx: 0.16, rzFront: 0.18, rzBack: 0.17, squircle: 3.6 }, // colossal boulder fist
        { y: -0.34, rx: 0.175, rzFront: 0.185, rzBack: 0.18, squircle: 3.6 },
        { y: -0.14, rx: 0.14, rzFront: 0.145, rzBack: 0.145, squircle: 3.4 },
        { y: 0.02, rx: 0.115, rzFront: 0.12, rzBack: 0.12, squircle: 3.0 },
      ],
      10,
      { capBottom: true, capTop: true },
    );

  const wristRunes = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.03, rx: 0.168, rzFront: 0.175, rzBack: 0.175, squircle: 3.5 },
        { y: 0.03, rx: 0.168, rzFront: 0.175, rzBack: 0.175, squircle: 3.5 },
      ],
      10,
      { capBottom: false, capTop: false },
    ),
    0,
    -0.25,
    0,
  );

  // Heavy bevelled pillar stone legs grounded cleanly at y = -0.96
  const buildSentinelLeg = () =>
    buildLoftedGeometry(
      [
        { y: -0.96, rx: 0.195, rzFront: 0.25, rzBack: 0.19, offsetZ: 0.03, squircle: 3.6 },
        { y: -0.8, rx: 0.18, rzFront: 0.21, rzBack: 0.175, offsetZ: 0.015, squircle: 3.5 },
        { y: -0.48, rx: 0.155, rzFront: 0.17, rzBack: 0.16, squircle: 3.4 },
        { y: -0.16, rx: 0.175, rzFront: 0.185, rzBack: 0.18, squircle: 3.4 },
        { y: 0.04, rx: 0.15, rzFront: 0.15, rzBack: 0.15, squircle: 3.0 },
      ],
      10,
      { capBottom: true, capTop: true },
    );

  return {
    torso,
    moss,
    core,
    head,
    visor,
    upperArmLeft: buildUpperArm('left'),
    upperArmRight: buildUpperArm('right'),
    forearmLeft: buildForearm(),
    forearmRight: buildForearm(),
    wristRunes,
    legLeft: buildSentinelLeg(),
    legRight: buildSentinelLeg(),
  };
}

// =====================================================================
// ANCIENT MONSTER (CORRUPTED HORNED FIEND, hitHeight ~ 2.15)
// =====================================================================

export interface AncientMonsterGeometries {
  torso: THREE.BufferGeometry;
  dorsalSpikes: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
  headUpper: THREE.BufferGeometry;
  jaw: THREE.BufferGeometry;
  horns: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  armLeft: THREE.BufferGeometry;
  armRight: THREE.BufferGeometry;
  clawsLeft: THREE.BufferGeometry;
  clawsRight: THREE.BufferGeometry;
  legLeft: THREE.BufferGeometry;
  legRight: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
}

export function buildAncientMonsterGeometries(): AncientMonsterGeometries {
  const torso = buildLoftedGeometry(
    [
      { y: 0.78, rx: 0.22, rzFront: 0.17, rzBack: 0.17, squircle: 2.3 },
      { y: 1.02, rx: 0.24, rzFront: 0.19, rzBack: 0.18, offsetZ: 0.02, squircle: 2.4 },
      { y: 1.32, rx: 0.36, rzFront: 0.24, rzBack: 0.23, offsetZ: 0.05, squircle: 2.5 },
      { y: 1.54, rx: 0.34, rzFront: 0.22, rzBack: 0.23, offsetZ: 0.06, squircle: 2.4 },
      { y: 1.66, rx: 0.17, rzFront: 0.15, rzBack: 0.15, offsetZ: 0.07 },
    ],
    16,
    { capBottom: true, capTop: true },
  );

  // Swept dorsal & shoulder bone-chitin ridges
  const spikeParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1]) {
    spikeParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(dir * 0.21, 1.48, -0.02),
          new THREE.Vector3(dir * 0.34, 1.66, -0.14),
          new THREE.Vector3(dir * 0.38, 1.78, -0.28),
        ],
        [0.058, 0.036, 0.008],
        [0.064, 0.04, 0.008],
        4,
        7,
      ),
    );
    spikeParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(dir * 0.12, 1.24, -0.16),
          new THREE.Vector3(dir * 0.15, 1.36, -0.32),
        ],
        [0.04, 0.008],
        [0.048, 0.01],
        4,
        6,
      ),
    );
  }
  const dorsalSpikes = mergeSubGeometries(spikeParts);

  const core = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.15, rx: 0.025, rzFront: 0.025, rzBack: 0.025 },
        { y: 0.0, rx: 0.115, rzFront: 0.085, rzBack: 0.08, squircle: 2.4 },
        { y: 0.16, rx: 0.02, rzFront: 0.02, rzBack: 0.02 },
      ],
      8,
    ),
    0,
    1.28,
    0.26,
  );

  // Fierce horned demon skull inside headGroup (headPivot at y = 1.62, z = 0.12)
  const headUpper = buildZLoftedGeometry(
    [
      { z: -0.1, rx: 0.16, ryTop: 0.16, ryBottom: 0.1, offsetY: 0.1, squircle: 2.4 },
      { z: 0.05, rx: 0.175, ryTop: 0.17, ryBottom: 0.095, offsetY: 0.12, squircle: 2.5 },
      { z: 0.18, rx: 0.115, ryTop: 0.1, ryBottom: 0.045, offsetY: 0.085, squircle: 2.4 },
      { z: 0.28, rx: 0.072, ryTop: 0.062, ryBottom: 0.024, offsetY: 0.06, squircle: 2.2 },
    ],
    14,
    { capBack: true, capFront: true },
  );

  const jawBody = buildZLoftedGeometry(
    [
      { z: -0.02, rx: 0.11, ryTop: 0.03, ryBottom: 0.06, offsetY: -0.02 },
      { z: 0.14, rx: 0.085, ryTop: 0.024, ryBottom: 0.048, offsetY: -0.015 },
      { z: 0.25, rx: 0.052, ryTop: 0.02, ryBottom: 0.035, offsetY: -0.005 },
    ],
    10,
  );
  const tuskL = translateGeo(rotateXGeo(buildCurvedTalonGeometry(0.085, 0.016, -0.02), -Math.PI * 0.45), -0.046, 0.01, 0.21);
  const tuskR = translateGeo(rotateXGeo(buildCurvedTalonGeometry(0.085, 0.016, -0.02), -Math.PI * 0.45), 0.046, 0.01, 0.21);
  const jaw = mergeSubGeometries([jawBody, tuskL, tuskR]);

  const monsterHorns: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1]) {
    monsterHorns.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(dir * 0.11, 0.21, 0.01),
          new THREE.Vector3(dir * 0.23, 0.37, -0.05),
          new THREE.Vector3(dir * 0.21, 0.51, 0.08),
        ],
        [0.052, 0.032, 0.007],
        [0.056, 0.035, 0.007],
        5,
        8,
      ),
    );
  }
  const horns = mergeSubGeometries(monsterHorns);

  const eyeL = translateGeo(
    buildZLoftedGeometry(
      [
        { z: -0.02, rx: 0.028, ryTop: 0.018, ryBottom: 0.018 },
        { z: 0.025, rx: 0.02, ryTop: 0.014, ryBottom: 0.014 },
      ],
      8,
    ),
    -0.088,
    0.135,
    0.155,
  );
  const eyeR = translateGeo(
    buildZLoftedGeometry(
      [
        { z: -0.02, rx: 0.028, ryTop: 0.018, ryBottom: 0.018 },
        { z: 0.025, rx: 0.02, ryTop: 0.014, ryBottom: 0.014 },
      ],
      8,
    ),
    0.088,
    0.135,
    0.155,
  );
  const eyes = mergeSubGeometries([eyeL, eyeR]);

  const buildMonsterArm = (side: 'left' | 'right') => {
    const tuck = side === 'left' ? 0.045 : -0.045;
    const arm = buildLoftedGeometry(
      [
        { y: -0.62, rx: 0.068, rzFront: 0.075, rzBack: 0.075, offsetZ: 0.03 },
        { y: -0.4, rx: 0.084, rzFront: 0.095, rzBack: 0.09, offsetZ: 0.02 },
        { y: -0.18, rx: 0.088, rzFront: 0.092, rzBack: 0.092, offsetX: tuck * 0.45 },
        { y: 0.0, rx: 0.115, rzFront: 0.115, rzBack: 0.115, offsetX: tuck },
        { y: 0.05, rx: 0.06, rzFront: 0.065, rzBack: 0.065, offsetX: tuck },
      ],
      12,
      { capBottom: true, capTop: true },
    );
    // Forearm chitin fin
    const fin = buildSweptLockGeometry(
      [
        new THREE.Vector3(side === 'left' ? -0.05 : 0.05, -0.34, -0.04),
        new THREE.Vector3(side === 'left' ? -0.11 : 0.11, -0.26, -0.16),
      ],
      [0.026, 0.006],
      [0.048, 0.01],
      4,
      6,
    );
    const claws: THREE.BufferGeometry[] = [];
    for (let c = -1; c <= 1; c++) {
      const talon = buildCurvedTalonGeometry(0.24, 0.022, 0.055);
      rotateXGeo(talon, 0.58);
      translateGeo(talon, c * 0.03, -0.62, 0.05);
      claws.push(talon);
    }
    return {
      arm: mergeSubGeometries([arm, fin]),
      claws: mergeSubGeometries(claws),
    };
  };
  const armL = buildMonsterArm('left');
  const armR = buildMonsterArm('right');

  // Heavy armored legs grounded at y = -0.82
  const buildMonsterLeg = () =>
    buildLoftedGeometry(
      [
        { y: -0.82, rx: 0.095, rzFront: 0.165, rzBack: 0.09, offsetZ: 0.038, squircle: 2.4 },
        { y: -0.72, rx: 0.082, rzFront: 0.105, rzBack: 0.088, offsetZ: 0.015 },
        { y: -0.45, rx: 0.088, rzFront: 0.092, rzBack: 0.105, offsetZ: -0.032 },
        { y: -0.24, rx: 0.112, rzFront: 0.125, rzBack: 0.112, offsetZ: 0.025 },
        { y: -0.04, rx: 0.132, rzFront: 0.135, rzBack: 0.145 },
        { y: 0.05, rx: 0.095, rzFront: 0.095, rzBack: 0.095 },
      ],
      12,
      { capBottom: true, capTop: true },
    );

  const tail = buildSweptLockGeometry(
    [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.1, -0.28),
      new THREE.Vector3(0, -0.05, -0.58),
      new THREE.Vector3(0, 0.16, -0.82),
    ],
    [0.072, 0.05, 0.028, 0.008],
    [0.072, 0.05, 0.028, 0.008],
    5,
    8,
  );

  return {
    torso,
    dorsalSpikes,
    core,
    headUpper,
    jaw,
    horns,
    eyes,
    armLeft: armL.arm,
    armRight: armR.arm,
    clawsLeft: armL.claws,
    clawsRight: armR.claws,
    legLeft: buildMonsterLeg(),
    legRight: buildMonsterLeg(),
    tail,
  };
}

// =====================================================================
// ANCIENT GUARDIAN BOSS (COLOSSAL DREAD-KNIGHT, hitHeight ~ 3.3)
// =====================================================================

export interface AncientGuardianGeometries {
  torsoArmor: THREE.BufferGeometry;
  bronzeTrim: THREE.BufferGeometry;
  cape: THREE.BufferGeometry;
  core: THREE.BufferGeometry;
  headHelm: THREE.BufferGeometry;
  crownHorns: THREE.BufferGeometry;
  visor: THREE.BufferGeometry;
  upperArmLeft: THREE.BufferGeometry;
  upperArmRight: THREE.BufferGeometry;
  forearmLeft: THREE.BufferGeometry;
  forearmRight: THREE.BufferGeometry;
  wardShield: THREE.BufferGeometry;
  warbladeMetal: THREE.BufferGeometry;
  warbladeGlow: THREE.BufferGeometry;
  legLeft: THREE.BufferGeometry;
  legRight: THREE.BufferGeometry;
}

export function buildAncientGuardianGeometries(): AncientGuardianGeometries {
  // Towering sculpted cathedral-plate torso + armored tasset skirt
  const cuirass = buildLoftedGeometry(
    [
      { y: 1.18, rx: 0.42, rzFront: 0.3, rzBack: 0.28, squircle: 2.8 },
      { y: 1.54, rx: 0.46, rzFront: 0.33, rzBack: 0.31, squircle: 3.0 },
      { y: 2.02, rx: 0.64, rzFront: 0.41, rzBack: 0.38, squircle: 3.1 },
      { y: 2.42, rx: 0.68, rzFront: 0.42, rzBack: 0.4, squircle: 3.2 },
      { y: 2.62, rx: 0.34, rzFront: 0.27, rzBack: 0.28, squircle: 2.8 },
    ],
    16,
    { capBottom: true, capTop: true },
  );

  // Flared waist tassets hanging down over hips
  const tassets = buildLoftedGeometry(
    [
      { y: 0.96, rx: 0.56, rzFront: 0.39, rzBack: 0.37, squircle: 2.8, rippleAmp: 0.06, rippleFreq: 6 },
      { y: 1.24, rx: 0.44, rzFront: 0.31, rzBack: 0.29, squircle: 2.8 },
    ],
    16,
    { capBottom: false, capTop: true },
  );
  const torsoArmor = mergeSubGeometries([cuirass, tassets]);

  // Burnished bronze pauldrons, gorget collar, and waist belt trim
  const trimParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1]) {
    const pauldron = buildLoftedGeometry(
      [
        { y: -0.18, rx: 0.29, rzFront: 0.3, rzBack: 0.3, squircle: 2.8 },
        { y: 0.0, rx: 0.27, rzFront: 0.28, rzBack: 0.28, squircle: 2.6 },
        { y: 0.16, rx: 0.15, rzFront: 0.15, rzBack: 0.15, squircle: 2.4 },
      ],
      12,
      { capBottom: false, capTop: true },
    );
    rotateZGeo(pauldron, dir * -0.28);
    translateGeo(pauldron, dir * 0.76, 2.48, 0);
    trimParts.push(pauldron);

    // Pauldron spike
    const pSpike = buildSweptLockGeometry(
      [
        new THREE.Vector3(dir * 0.82, 2.58, 0),
        new THREE.Vector3(dir * 1.02, 2.82, -0.05),
      ],
      [0.052, 0.008],
      [0.052, 0.008],
      4,
      6,
    );
    trimParts.push(pSpike);
  }
  const belt = buildLoftedGeometry(
    [
      { y: 1.18, rx: 0.45, rzFront: 0.32, rzBack: 0.3, squircle: 2.9 },
      { y: 1.32, rx: 0.45, rzFront: 0.32, rzBack: 0.3, squircle: 2.9 },
    ],
    16,
    { capBottom: false, capTop: false },
  );
  const gorget = buildLoftedGeometry(
    [
      { y: 2.48, rx: 0.36, rzFront: 0.28, rzBack: 0.29, squircle: 2.6 },
      { y: 2.64, rx: 0.26, rzFront: 0.22, rzBack: 0.23, squircle: 2.4 },
    ],
    14,
    { capBottom: false, capTop: true },
  );
  trimParts.push(belt, gorget);
  const bronzeTrim = mergeSubGeometries(trimParts);

  // Flowing tattered battle cape down boss's back
  const capeRows = 8;
  const capeCols = 11;
  const capePos: number[] = [];
  const capeUvs: number[] = [];
  const capeIdx: number[] = [];
  for (let r = 0; r < capeRows; r++) {
    const t = r / (capeRows - 1);
    const y = 2.5 - t * 1.82;
    const width = THREE.MathUtils.lerp(0.5, 0.78, Math.pow(t, 0.75));
    const backZ = -0.35 - Math.sin(t * Math.PI * 0.55) * 0.26 - t * 0.08;
    for (let c = 0; c < capeCols; c++) {
      const s = c / (capeCols - 1);
      const u = (s - 0.5) * 2;
      const tatter = t > 0.75 ? Math.sin(u * Math.PI * 4) * 0.09 * (t - 0.75) * 4 : 0;
      const pleat = Math.sin(u * Math.PI * 3) * (0.015 + t * 0.04);
      capePos.push(u * width, y - Math.abs(tatter), backZ + pleat);
      capeUvs.push(s, 1 - t);
    }
  }
  for (let r = 0; r < capeRows - 1; r++) {
    for (let c = 0; c < capeCols - 1; c++) {
      const a = r * capeCols + c;
      const b = a + 1;
      const d = (r + 1) * capeCols + c;
      const e = d + 1;
      capeIdx.push(a, d, e, a, e, b);
    }
  }
  const cape = new THREE.BufferGeometry();
  cape.setAttribute('position', new THREE.Float32BufferAttribute(capePos, 3));
  cape.setAttribute('uv', new THREE.Float32BufferAttribute(capeUvs, 2));
  cape.setIndex(capeIdx);
  cape.computeVertexNormals();

  // Chest furnace core + back rune inlay
  const coreFront = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.26, rx: 0.04, rzFront: 0.04, rzBack: 0.04 },
        { y: 0.0, rx: 0.2, rzFront: 0.14, rzBack: 0.1, squircle: 2.6 },
        { y: 0.26, rx: 0.04, rzFront: 0.04, rzBack: 0.04 },
      ],
      8,
    ),
    0,
    2.02,
    0.42,
  );
  const core = coreFront;

  // Dread-knight helm at headPivot y = 2.62
  const headHelm = buildLoftedGeometry(
    [
      { y: 0.0, rx: 0.2, rzFront: 0.22, rzBack: 0.21, squircle: 2.8 },
      { y: 0.2, rx: 0.25, rzFront: 0.27, rzBack: 0.25, squircle: 3.2 },
      {
        y: 0.36,
        rx: 0.24,
        rzFront: 0.26,
        rzBack: 0.24,
        squircle: 3.2,
        shapeMod: (theta) => ({
          dx: 0,
          dz: Math.cos(theta) > 0.5 ? 0.04 : 0,
        }),
      },
      { y: 0.48, rx: 0.14, rzFront: 0.15, rzBack: 0.16, squircle: 2.8 },
    ],
    12,
    { capBottom: true, capTop: true },
  );

  // Towering curved crown horns reaching y ~ 3.35
  const crownParts: THREE.BufferGeometry[] = [];
  for (const dir of [-1, 1]) {
    crownParts.push(
      buildSweptLockGeometry(
        [
          new THREE.Vector3(dir * 0.18, 0.36, 0),
          new THREE.Vector3(dir * 0.34, 0.54, -0.04),
          new THREE.Vector3(dir * 0.28, 0.76, 0.06),
        ],
        [0.065, 0.04, 0.008],
        [0.068, 0.042, 0.008],
        5,
        8,
      ),
    );
  }
  const crownFront = buildLoftedGeometry(
    [
      { y: 0.36, rx: 0.255, rzFront: 0.275, rzBack: 0.25, rippleAmp: 0.14, rippleFreq: 6, squircle: 3.0 },
      { y: 0.44, rx: 0.245, rzFront: 0.26, rzBack: 0.24, rippleAmp: 0.2, rippleFreq: 6, squircle: 3.0 },
    ],
    12,
    { capBottom: false, capTop: true },
  );
  crownParts.push(crownFront);
  const crownHorns = mergeSubGeometries(crownParts);

  const visor = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.032, rx: 0.14, rzFront: 0.04, rzBack: 0.02, squircle: 3.2 },
        { y: 0.032, rx: 0.13, rzFront: 0.04, rzBack: 0.02, squircle: 3.2 },
      ],
      8,
    ),
    0,
    0.27,
    0.255,
  );

  // Articulated colossal dread arms
  const buildGuardianUpperArm = (side: 'left' | 'right') => {
    const tuck = side === 'left' ? 0.06 : -0.06;
    return buildLoftedGeometry(
      [
        { y: -0.52, rx: 0.135, rzFront: 0.14, rzBack: 0.14, squircle: 2.8 },
        { y: -0.28, rx: 0.16, rzFront: 0.165, rzBack: 0.165, squircle: 2.8 },
        { y: -0.04, rx: 0.18, rzFront: 0.185, rzBack: 0.185, offsetX: tuck, squircle: 2.8 },
      ],
      12,
      { capBottom: true, capTop: true },
    );
  };
  const buildGuardianForearm = () =>
    buildLoftedGeometry(
      [
        { y: -0.56, rx: 0.145, rzFront: 0.16, rzBack: 0.15, squircle: 3.0 }, // armored gauntlet
        { y: -0.4, rx: 0.165, rzFront: 0.175, rzBack: 0.175, squircle: 3.0 },
        { y: -0.16, rx: 0.15, rzFront: 0.155, rzBack: 0.155, squircle: 2.9 },
        { y: 0.02, rx: 0.13, rzFront: 0.135, rzBack: 0.135, squircle: 2.8 },
      ],
      12,
      { capBottom: true, capTop: true },
    );

  // Spiked warding shield-plate mounted on outer left forearm
  const wardPlate = translateGeo(
    rotateZGeo(
      buildLoftedGeometry(
        [
          { y: -0.03, rx: 0.34, rzFront: 0.24, rzBack: 0.24, squircle: 3.4 },
          { y: 0.03, rx: 0.32, rzFront: 0.22, rzBack: 0.22, squircle: 3.4 },
        ],
        12,
      ),
      Math.PI * 0.5,
    ),
    -0.16,
    -0.32,
    0.04,
  );

  // Colossal Rune Greatsword extending forward (+Z) from right gauntlet grip
  const warbladeGuard = translateGeo(
    buildLoftedGeometry(
      [
        { y: -0.22, rx: 0.035, rzFront: 0.04, rzBack: 0.04, squircle: 2.8 },
        { y: 0.0, rx: 0.042, rzFront: 0.048, rzBack: 0.048, squircle: 2.8 },
        { y: 0.22, rx: 0.035, rzFront: 0.04, rzBack: 0.04, squircle: 2.8 },
      ],
      8,
    ),
    0,
    -0.48,
    0.2,
  );
  const warbladeBody = translateGeo(
    buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0, 0.2),
        new THREE.Vector3(0, 0, 1.05),
        new THREE.Vector3(0, 0, 1.48),
      ],
      [0.022, 0.018, 0.004],
      [0.105, 0.088, 0.006],
      4,
      6,
    ),
    0,
    -0.48,
    0,
  );
  const warbladeGlow = translateGeo(
    buildSweptLockGeometry(
      [
        new THREE.Vector3(0, 0, 0.28),
        new THREE.Vector3(0, 0, 1.24),
      ],
      [0.026, 0.008],
      [0.028, 0.01],
      4,
      5,
    ),
    0,
    -0.48,
    0,
  );

  // Colossal armored legs grounded cleanly at y = -1.24
  const buildGuardianLeg = () =>
    buildLoftedGeometry(
      [
        { y: -1.24, rx: 0.21, rzFront: 0.29, rzBack: 0.2, offsetZ: 0.04, squircle: 3.2 },
        { y: -1.06, rx: 0.195, rzFront: 0.24, rzBack: 0.18, offsetZ: 0.02, squircle: 3.1 },
        { y: -0.66, rx: 0.17, rzFront: 0.185, rzBack: 0.175, squircle: 3.0 },
        { y: -0.5, rx: 0.19, rzFront: 0.215, rzBack: 0.185, offsetZ: 0.02, squircle: 3.2 }, // poleyn knee
        { y: -0.2, rx: 0.2, rzFront: 0.21, rzBack: 0.21, squircle: 3.0 },
        { y: 0.05, rx: 0.165, rzFront: 0.165, rzBack: 0.165, squircle: 2.8 },
      ],
      12,
      { capBottom: true, capTop: true },
    );

  return {
    torsoArmor,
    bronzeTrim,
    cape,
    core,
    headHelm,
    crownHorns,
    visor,
    upperArmLeft: buildGuardianUpperArm('left'),
    upperArmRight: buildGuardianUpperArm('right'),
    forearmLeft: buildGuardianForearm(),
    forearmRight: buildGuardianForearm(),
    wardShield: wardPlate,
    warbladeMetal: mergeSubGeometries([warbladeGuard, warbladeBody]),
    warbladeGlow,
    legLeft: buildGuardianLeg(),
    legRight: buildGuardianLeg(),
  };
}

// =====================================================================
// SCULPTED FAR LOD SILHOUETTES (1 DRAW CALL PER ARCHETYPE, GROUNDED y=0)
// =====================================================================

export function buildEnemyFarLodGeometry(
  archetype: EnemyArchetypeId,
): THREE.BufferGeometry {
  if (archetype === 'bandit_scout') {
    const body = buildLoftedGeometry(
      [
        { y: 0.0, rx: 0.19, rzFront: 0.12, rzBack: 0.1 },
        { y: 0.68, rx: 0.22, rzFront: 0.15, rzBack: 0.16 },
        { y: 1.28, rx: 0.3, rzFront: 0.18, rzBack: 0.18 },
        { y: 1.44, rx: 0.11, rzFront: 0.1, rzBack: 0.1 },
      ],
      8,
      { capBottom: true, capTop: true },
    );
    const head = buildLoftedGeometry(
      [
        { y: 1.44, rx: 0.09, rzFront: 0.1, rzBack: 0.09 },
        { y: 1.65, rx: 0.165, rzFront: 0.175, rzBack: 0.18 },
        { y: 1.85, rx: 0.07, rzFront: 0.08, rzBack: 0.11 },
      ],
      8,
      { capBottom: true, capTop: true },
    );
    return mergeSubGeometries([body, head]);
  }

  if (archetype === 'thorn_stalker') {
    const body = buildLoftedGeometry(
      [
        { y: 0.0, rx: 0.22, rzFront: 0.16, rzBack: 0.16 },
        { y: 0.6, rx: 0.25, rzFront: 0.2, rzBack: 0.22 },
        { y: 1.1, rx: 0.3, rzFront: 0.24, rzBack: 0.22, offsetZ: 0.08 },
        { y: 1.45, rx: 0.16, rzFront: 0.22, rzBack: 0.18, offsetZ: 0.18 },
      ],
      8,
      { capBottom: true, capTop: true },
    );
    return body;
  }

  if (archetype === 'stone_sentinel') {
    const body = buildLoftedGeometry(
      [
        { y: 0.0, rx: 0.38, rzFront: 0.26, rzBack: 0.24, squircle: 3.2 },
        { y: 0.92, rx: 0.42, rzFront: 0.28, rzBack: 0.28, squircle: 3.2 },
        { y: 1.82, rx: 0.64, rzFront: 0.35, rzBack: 0.35, squircle: 3.4 },
        { y: 2.04, rx: 0.36, rzFront: 0.24, rzBack: 0.24, squircle: 3.0 },
        { y: 2.48, rx: 0.22, rzFront: 0.22, rzBack: 0.22, squircle: 3.0 },
      ],
      8,
      { capBottom: true, capTop: true },
    );
    return body;
  }

  if (archetype === 'ancient_monster') {
    const body = buildLoftedGeometry(
      [
        { y: 0.0, rx: 0.26, rzFront: 0.18, rzBack: 0.16 },
        { y: 0.8, rx: 0.28, rzFront: 0.2, rzBack: 0.2 },
        { y: 1.5, rx: 0.44, rzFront: 0.28, rzBack: 0.26, offsetZ: 0.06 },
        { y: 2.1, rx: 0.22, rzFront: 0.22, rzBack: 0.2, offsetZ: 0.1 },
      ],
      8,
      { capBottom: true, capTop: true },
    );
    return body;
  }

  // ancient_guardian
  return buildLoftedGeometry(
    [
      { y: 0.0, rx: 0.48, rzFront: 0.32, rzBack: 0.3, squircle: 2.8 },
      { y: 1.2, rx: 0.54, rzFront: 0.38, rzBack: 0.36, squircle: 2.8 },
      { y: 2.45, rx: 0.88, rzFront: 0.48, rzBack: 0.46, squircle: 3.0 },
      { y: 2.75, rx: 0.38, rzFront: 0.3, rzBack: 0.3, squircle: 2.8 },
      { y: 3.3, rx: 0.26, rzFront: 0.24, rzBack: 0.24, squircle: 2.8 },
    ],
    8,
    { capBottom: true, capTop: true },
  );
}
