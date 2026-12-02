import * as THREE from 'three';
import {
  getCharacterDefinition,
  type CharacterDefinition,
  type CharacterHairStyle,
  type CharacterHatStyle,
  type CharacterMantleStyle,
  type CharacterPackStyle,
} from '../../../shared/characters';

const geometryCache = new Map<string, THREE.BufferGeometry>();
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

function getBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `box:${w}:${h}:${d}`;
  let geo = geometryCache.get(key) as THREE.BoxGeometry | undefined;
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geometryCache.set(key, geo);
  }
  return geo;
}

function getCylinderGeo(
  rt: number,
  rb: number,
  h: number,
  seg = 12,
  rotX = 0,
  rotZ = 0,
): THREE.CylinderGeometry {
  const key = `cyl:${rt}:${rb}:${h}:${seg}:${rotX}:${rotZ}`;
  let geo = geometryCache.get(key) as THREE.CylinderGeometry | undefined;
  if (!geo) {
    geo = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (rotX !== 0) geo.rotateX(rotX);
    if (rotZ !== 0) geo.rotateZ(rotZ);
    geometryCache.set(key, geo);
  }
  return geo;
}

function getConeGeo(r: number, h: number, seg = 12, rotX = 0): THREE.ConeGeometry {
  const key = `cone:${r}:${h}:${seg}:${rotX}`;
  let geo = geometryCache.get(key) as THREE.ConeGeometry | undefined;
  if (!geo) {
    geo = new THREE.ConeGeometry(r, h, seg);
    if (rotX !== 0) geo.rotateX(rotX);
    geometryCache.set(key, geo);
  }
  return geo;
}

function getSphereGeo(r: number, ws = 12, hs = 10): THREE.SphereGeometry {
  const key = `sph:${r}:${ws}:${hs}`;
  let geo = geometryCache.get(key) as THREE.SphereGeometry | undefined;
  if (!geo) {
    geo = new THREE.SphereGeometry(r, ws, hs);
    geometryCache.set(key, geo);
  }
  return geo;
}

function getCapsuleGeo(r: number, l: number, cs = 4, rs = 8): THREE.CapsuleGeometry {
  const key = `cap:${r}:${l}:${cs}:${rs}`;
  let geo = geometryCache.get(key) as THREE.CapsuleGeometry | undefined;
  if (!geo) {
    geo = new THREE.CapsuleGeometry(r, l, cs, rs);
    geometryCache.set(key, geo);
  }
  return geo;
}

function getTorusGeo(
  r: number,
  tube: number,
  rs = 8,
  ts = 16,
  rotX = 0,
): THREE.TorusGeometry {
  const key = `tor:${r}:${tube}:${rs}:${ts}:${rotX}`;
  let geo = geometryCache.get(key) as THREE.TorusGeometry | undefined;
  if (!geo) {
    geo = new THREE.TorusGeometry(r, tube, rs, ts);
    if (rotX !== 0) geo.rotateX(rotX);
    geometryCache.set(key, geo);
  }
  return geo;
}

function getSharedMaterial(
  hex: string,
  roughness: number,
  metalness: number,
  emissiveHex?: string,
  emissiveIntensity = 0,
): THREE.MeshStandardMaterial {
  const key = `${hex}|${roughness.toFixed(2)}|${metalness.toFixed(2)}|${emissiveHex ?? ''}|${emissiveIntensity.toFixed(2)}`;
  let mat = materialCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      ...(emissiveHex
        ? {
            emissive: emissiveHex,
            emissiveIntensity,
          }
        : {}),
    });
    materialCache.set(key, mat);
  }
  return mat;
}

export interface CharacterModelRigTargets {
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  weaponMount: THREE.Group;
}

export interface BuiltCharacterVisuals {
  definition: CharacterDefinition;
  bodyHideMeshes: THREE.Object3D[];
  shoulderOffsetX: number;
  hipOffsetX: number;
  generatedParts: THREE.Object3D[];
}

function addPart(
  parent: THREE.Object3D,
  mesh: THREE.Object3D,
  generatedParts: THREE.Object3D[],
): THREE.Object3D {
  parent.add(mesh);
  generatedParts.push(mesh);
  return mesh;
}

function buildHair(
  headGroup: THREE.Group,
  style: CharacterHairStyle,
  hatStyle: CharacterHatStyle,
  hairMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  isFemale: boolean,
  generatedParts: THREE.Object3D[],
): void {
  const hasFullCoverHat =
    hatStyle === 'helm' || hatStyle === 'plumed-helm' || hatStyle === 'hood';

  // Top/back hair cap visible under open hats, circlets, goggles, or no hat
  if (hatStyle !== 'helm' && hatStyle !== 'plumed-helm') {
    const cap = new THREE.Mesh(getSphereGeo(0.206, 12, 10), hairMat);
    cap.position.set(0, 0.175, -0.025);
    cap.scale.set(1.0, 0.92, 1.04);
    cap.castShadow = true;
    addPart(headGroup, cap, generatedParts);
  }

  if (style === 'short') {
    if (!hasFullCoverHat) {
      const fringe = new THREE.Mesh(getBoxGeo(0.26, 0.06, 0.09), hairMat);
      fringe.position.set(0, 0.305, 0.125);
      fringe.rotation.x = 0.25;
      addPart(headGroup, fringe, generatedParts);
    }
    return;
  }

  if (style === 'swept') {
    if (!hasFullCoverHat) {
      const fringe = new THREE.Mesh(getBoxGeo(0.29, 0.075, 0.11), hairMat);
      fringe.position.set(0.02, 0.305, 0.125);
      fringe.rotation.set(0.24, 0, -0.14);
      addPart(headGroup, fringe, generatedParts);
    }
    const backLocks = new THREE.Mesh(getBoxGeo(0.28, 0.18, 0.11), hairMat);
    backLocks.position.set(0, 0.09, -0.165);
    addPart(headGroup, backLocks, generatedParts);
    return;
  }

  if (style === 'long') {
    const backFall = new THREE.Mesh(
      getBoxGeo(isFemale ? 0.34 : 0.32, 0.34, 0.11),
      hairMat,
    );
    backFall.position.set(0, 0.02, -0.17);
    backFall.rotation.x = 0.08;
    backFall.castShadow = true;
    addPart(headGroup, backFall, generatedParts);

    if (!hasFullCoverHat) {
      for (const side of [-1, 1]) {
        const lock = new THREE.Mesh(getCylinderGeo(0.042, 0.032, 0.28, 8), hairMat);
        lock.position.set(side * 0.175, 0.08, 0.03);
        addPart(headGroup, lock, generatedParts);
      }
    }
    return;
  }

  if (style === 'ponytail') {
    const tie = new THREE.Mesh(getTorusGeo(0.045, 0.015, 6, 12), accentMat);
    tie.position.set(0, 0.22, -0.2);
    tie.rotation.x = Math.PI * 0.4;
    addPart(headGroup, tie, generatedParts);

    const tail = new THREE.Mesh(getConeGeo(0.068, 0.32, 10, -Math.PI), hairMat);
    tail.position.set(0, 0.08, -0.24);
    tail.rotation.x = 0.28;
    tail.castShadow = true;
    addPart(headGroup, tail, generatedParts);
    return;
  }

  if (style === 'bun') {
    const bun = new THREE.Mesh(getSphereGeo(0.09, 10, 8), hairMat);
    bun.position.set(0, 0.27, -0.18);
    bun.castShadow = true;
    addPart(headGroup, bun, generatedParts);

    const pin = new THREE.Mesh(getCylinderGeo(0.01, 0.01, 0.22, 6, 0, Math.PI * 0.5), accentMat);
    pin.position.set(0, 0.27, -0.18);
    pin.rotation.z = 0.28;
    addPart(headGroup, pin, generatedParts);
    return;
  }

  if (style === 'braid') {
    const braid = new THREE.Mesh(getCylinderGeo(0.048, 0.026, 0.36, 8), hairMat);
    braid.position.set(0.09, 0.02, -0.17);
    braid.rotation.set(0.18, 0, 0.14);
    braid.castShadow = true;
    addPart(headGroup, braid, generatedParts);

    const clasp = new THREE.Mesh(getSphereGeo(0.028, 8, 6), accentMat);
    clasp.position.set(0.11, -0.13, -0.2);
    addPart(headGroup, clasp, generatedParts);
    return;
  }

  if (style === 'twin-braids') {
    for (const side of [-1, 1]) {
      const braid = new THREE.Mesh(getCylinderGeo(0.038, 0.022, 0.31, 8), hairMat);
      braid.position.set(side * 0.165, 0.04, -0.05);
      braid.rotation.set(-0.08, 0, side * 0.12);
      braid.castShadow = true;
      addPart(headGroup, braid, generatedParts);

      const band = new THREE.Mesh(getSphereGeo(0.024, 6, 6), accentMat);
      band.position.set(side * 0.18, -0.09, -0.04);
      addPart(headGroup, band, generatedParts);
    }
  }
}

function buildHeadgear(
  headGroup: THREE.Group,
  hatStyle: CharacterHatStyle,
  leatherMat: THREE.MeshStandardMaterial,
  secondaryMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  metalMat: THREE.MeshStandardMaterial,
  glowMat: THREE.MeshStandardMaterial,
  generatedParts: THREE.Object3D[],
): void {
  if (hatStyle === 'wide-brim') {
    const brim = new THREE.Mesh(getCylinderGeo(0.36, 0.38, 0.045, 16), leatherMat);
    brim.position.y = 0.31;
    brim.rotation.x = -0.06;
    brim.castShadow = true;
    addPart(headGroup, brim, generatedParts);

    const crown = new THREE.Mesh(getConeGeo(0.21, 0.28, 12), secondaryMat);
    crown.position.y = 0.45;
    crown.rotation.x = -0.06;
    crown.castShadow = true;
    addPart(headGroup, crown, generatedParts);
    return;
  }

  if (hatStyle === 'pointed-hat') {
    const brim = new THREE.Mesh(getCylinderGeo(0.34, 0.36, 0.04, 16), secondaryMat);
    brim.position.y = 0.31;
    brim.castShadow = true;
    addPart(headGroup, brim, generatedParts);

    const cone = new THREE.Mesh(getConeGeo(0.2, 0.36, 12), accentMat);
    cone.position.y = 0.49;
    cone.rotation.x = -0.1;
    cone.castShadow = true;
    addPart(headGroup, cone, generatedParts);
    return;
  }

  if (hatStyle === 'hood') {
    const cowl = new THREE.Mesh(getCylinderGeo(0.225, 0.245, 0.24, 14), secondaryMat);
    cowl.position.set(0, 0.21, -0.045);
    cowl.rotation.x = -0.12;
    cowl.castShadow = true;
    addPart(headGroup, cowl, generatedParts);

    const hoodTop = new THREE.Mesh(getConeGeo(0.23, 0.24, 12), secondaryMat);
    hoodTop.position.set(0, 0.36, -0.07);
    hoodTop.rotation.x = -0.35;
    hoodTop.castShadow = true;
    addPart(headGroup, hoodTop, generatedParts);
    return;
  }

  if (hatStyle === 'helm' || hatStyle === 'plumed-helm') {
    const dome = new THREE.Mesh(getSphereGeo(0.225, 14, 12), metalMat);
    dome.position.set(0, 0.2, -0.01);
    dome.scale.set(1.0, 1.08, 1.05);
    dome.castShadow = true;
    addPart(headGroup, dome, generatedParts);

    const visorBand = new THREE.Mesh(getBoxGeo(0.41, 0.065, 0.14), metalMat);
    visorBand.position.set(0, 0.245, 0.13);
    addPart(headGroup, visorBand, generatedParts);

    const noseGuard = new THREE.Mesh(getBoxGeo(0.055, 0.14, 0.06), metalMat);
    noseGuard.position.set(0, 0.185, 0.21);
    addPart(headGroup, noseGuard, generatedParts);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(getBoxGeo(0.06, 0.19, 0.14), metalMat);
      cheek.position.set(side * 0.19, 0.12, 0.06);
      addPart(headGroup, cheek, generatedParts);
    }

    if (hatStyle === 'plumed-helm') {
      const crestBase = new THREE.Mesh(getBoxGeo(0.06, 0.07, 0.26), accentMat);
      crestBase.position.set(0, 0.43, -0.02);
      addPart(headGroup, crestBase, generatedParts);

      const plume = new THREE.Mesh(getBoxGeo(0.048, 0.15, 0.34), secondaryMat);
      plume.position.set(0, 0.49, -0.07);
      plume.rotation.x = -0.18;
      plume.castShadow = true;
      addPart(headGroup, plume, generatedParts);
    }
    return;
  }

  if (hatStyle === 'circlet') {
    const band = new THREE.Mesh(
      getTorusGeo(0.205, 0.02, 8, 18, Math.PI * 0.5),
      metalMat,
    );
    band.position.set(0, 0.275, 0.0);
    addPart(headGroup, band, generatedParts);

    const gem = new THREE.Mesh(getSphereGeo(0.036, 8, 8), glowMat);
    gem.position.set(0, 0.285, 0.215);
    addPart(headGroup, gem, generatedParts);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(getBoxGeo(0.03, 0.11, 0.08), accentMat);
      wing.position.set(side * 0.215, 0.31, -0.02);
      wing.rotation.set(-0.2, 0, side * -0.35);
      addPart(headGroup, wing, generatedParts);
    }
    return;
  }

  if (hatStyle === 'beret') {
    const band = new THREE.Mesh(getCylinderGeo(0.21, 0.21, 0.045, 14), leatherMat);
    band.position.set(0, 0.3, 0);
    addPart(headGroup, band, generatedParts);

    const puff = new THREE.Mesh(getCylinderGeo(0.265, 0.215, 0.095, 14), accentMat);
    puff.position.set(0.03, 0.36, -0.01);
    puff.rotation.z = -0.14;
    puff.castShadow = true;
    addPart(headGroup, puff, generatedParts);

    const feather = new THREE.Mesh(getBoxGeo(0.025, 0.17, 0.055), secondaryMat);
    feather.position.set(-0.2, 0.41, 0.04);
    feather.rotation.z = 0.42;
    addPart(headGroup, feather, generatedParts);
    return;
  }

  if (hatStyle === 'goggles') {
    const strap = new THREE.Mesh(
      getTorusGeo(0.208, 0.022, 6, 16, Math.PI * 0.5),
      leatherMat,
    );
    strap.position.set(0, 0.28, -0.01);
    strap.rotation.x = -0.1;
    addPart(headGroup, strap, generatedParts);

    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(
        getCylinderGeo(0.055, 0.055, 0.045, 10, Math.PI * 0.5),
        metalMat,
      );
      rim.position.set(side * 0.082, 0.295, 0.19);
      addPart(headGroup, rim, generatedParts);

      const lens = new THREE.Mesh(
        getCylinderGeo(0.04, 0.04, 0.05, 10, Math.PI * 0.5),
        glowMat,
      );
      lens.position.set(side * 0.082, 0.295, 0.195);
      addPart(headGroup, lens, generatedParts);
    }
  }
}

function buildMantle(
  bodyPivot: THREE.Group,
  style: CharacterMantleStyle,
  isFemale: boolean,
  secondaryMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  leatherMat: THREE.MeshStandardMaterial,
  metalMat: THREE.MeshStandardMaterial,
  bodyHideMeshes: THREE.Object3D[],
  generatedParts: THREE.Object3D[],
): void {
  if (style === 'none') return;

  if (style === 'scarf') {
    const scarf = new THREE.Mesh(
      getTorusGeo(isFemale ? 0.205 : 0.23, 0.075, 8, 16, Math.PI / 2),
      secondaryMat,
    );
    scarf.position.y = 1.37;
    scarf.castShadow = true;
    addPart(bodyPivot, scarf, generatedParts);
    bodyHideMeshes.push(scarf);
    return;
  }

  if (style === 'cloak-collar') {
    const collar = new THREE.Mesh(
      getCylinderGeo(isFemale ? 0.23 : 0.25, 0.3, 0.14, 12),
      secondaryMat,
    );
    collar.position.y = 1.33;
    collar.castShadow = true;
    addPart(bodyPivot, collar, generatedParts);
    bodyHideMeshes.push(collar);

    const clasp = new THREE.Mesh(getSphereGeo(0.04, 8, 8), metalMat);
    clasp.position.set(0, 1.32, 0.26);
    addPart(bodyPivot, clasp, generatedParts);
    bodyHideMeshes.push(clasp);
    return;
  }

  if (style === 'fur-collar') {
    const fur = new THREE.Mesh(
      getTorusGeo(isFemale ? 0.22 : 0.245, 0.09, 8, 14, Math.PI / 2),
      secondaryMat,
    );
    fur.position.y = 1.36;
    fur.castShadow = true;
    addPart(bodyPivot, fur, generatedParts);
    bodyHideMeshes.push(fur);
    return;
  }

  if (style === 'pauldrons') {
    const xPos = isFemale ? 0.31 : 0.345;
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(getSphereGeo(0.125, 10, 8), metalMat);
      pauldron.position.set(side * xPos, 1.34, 0);
      pauldron.scale.set(1.15, 0.85, 1.05);
      pauldron.castShadow = true;
      addPart(bodyPivot, pauldron, generatedParts);
      bodyHideMeshes.push(pauldron);

      const trim = new THREE.Mesh(getBoxGeo(0.15, 0.03, 0.18), accentMat);
      trim.position.set(side * (xPos + 0.01), 1.28, 0);
      addPart(bodyPivot, trim, generatedParts);
      bodyHideMeshes.push(trim);
    }
    return;
  }

  if (style === 'cape') {
    const collar = new THREE.Mesh(
      getTorusGeo(isFemale ? 0.21 : 0.235, 0.06, 8, 16, Math.PI / 2),
      accentMat,
    );
    collar.position.y = 1.38;
    addPart(bodyPivot, collar, generatedParts);
    bodyHideMeshes.push(collar);

    const cape = new THREE.Mesh(
      getBoxGeo(isFemale ? 0.46 : 0.52, 0.88, 0.045),
      secondaryMat,
    );
    cape.position.set(0, 0.96, -0.25);
    cape.rotation.x = 0.09;
    cape.castShadow = true;
    addPart(bodyPivot, cape, generatedParts);
    bodyHideMeshes.push(cape);
    return;
  }

  if (style === 'apron') {
    const apron = new THREE.Mesh(
      getBoxGeo(isFemale ? 0.34 : 0.38, 0.54, 0.05),
      leatherMat,
    );
    apron.position.set(0, 0.88, 0.235);
    apron.castShadow = true;
    addPart(bodyPivot, apron, generatedParts);
    bodyHideMeshes.push(apron);

    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(getBoxGeo(0.045, 0.24, 0.05), leatherMat);
      strap.position.set(side * 0.12, 1.24, 0.21);
      addPart(bodyPivot, strap, generatedParts);
      bodyHideMeshes.push(strap);
    }
  }
}

function buildPack(
  bodyPivot: THREE.Group,
  style: CharacterPackStyle,
  leatherMat: THREE.MeshStandardMaterial,
  secondaryMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  metalMat: THREE.MeshStandardMaterial,
  glowMat: THREE.MeshStandardMaterial,
  bodyHideMeshes: THREE.Object3D[],
  generatedParts: THREE.Object3D[],
): void {
  if (style === 'none') return;

  if (style === 'explorer') {
    const pack = new THREE.Mesh(getBoxGeo(0.36, 0.44, 0.22), leatherMat);
    pack.position.set(0, 1.08, -0.29);
    pack.castShadow = true;
    addPart(bodyPivot, pack, generatedParts);

    const bedroll = new THREE.Mesh(
      getCylinderGeo(0.085, 0.085, 0.4, 10, 0, Math.PI / 2),
      secondaryMat,
    );
    bedroll.position.set(0, 1.34, -0.3);
    bedroll.castShadow = true;
    addPart(bodyPivot, bedroll, generatedParts);

    const lanternRim = new THREE.Mesh(getCylinderGeo(0.055, 0.055, 0.04, 8), metalMat);
    lanternRim.position.set(0.16, 0.9, -0.4);
    addPart(bodyPivot, lanternRim, generatedParts);

    const lanternCore = new THREE.Mesh(getSphereGeo(0.045, 8, 8), glowMat);
    lanternCore.position.set(0.16, 0.84, -0.4);
    addPart(bodyPivot, lanternCore, generatedParts);

    bodyHideMeshes.push(pack, bedroll, lanternRim, lanternCore);
    return;
  }

  if (style === 'quiver') {
    const quiver = new THREE.Mesh(getCylinderGeo(0.075, 0.058, 0.5, 10), leatherMat);
    quiver.position.set(-0.08, 1.12, -0.26);
    quiver.rotation.z = -0.42;
    quiver.castShadow = true;
    addPart(bodyPivot, quiver, generatedParts);
    bodyHideMeshes.push(quiver);

    for (let i = 0; i < 3; i++) {
      const fletch = new THREE.Mesh(getBoxGeo(0.04, 0.08, 0.04), accentMat);
      fletch.position.set(-0.18 + i * 0.035, 1.38 - i * 0.02, -0.26);
      fletch.rotation.z = -0.42;
      addPart(bodyPivot, fletch, generatedParts);
      bodyHideMeshes.push(fletch);
    }
    return;
  }

  if (style === 'satchel') {
    const satchel = new THREE.Mesh(getBoxGeo(0.28, 0.24, 0.16), leatherMat);
    satchel.position.set(-0.14, 0.9, -0.25);
    satchel.rotation.y = 0.25;
    satchel.castShadow = true;
    addPart(bodyPivot, satchel, generatedParts);

    const flap = new THREE.Mesh(getBoxGeo(0.29, 0.08, 0.17), accentMat);
    flap.position.set(-0.14, 0.99, -0.25);
    flap.rotation.y = 0.25;
    addPart(bodyPivot, flap, generatedParts);

    bodyHideMeshes.push(satchel, flap);
    return;
  }

  if (style === 'craft') {
    const pack = new THREE.Mesh(getBoxGeo(0.32, 0.38, 0.18), leatherMat);
    pack.position.set(0, 1.07, -0.27);
    pack.castShadow = true;
    addPart(bodyPivot, pack, generatedParts);

    const vial = new THREE.Mesh(getCylinderGeo(0.045, 0.045, 0.16, 8), glowMat);
    vial.position.set(0.19, 0.88, -0.2);
    addPart(bodyPivot, vial, generatedParts);

    const toolBar = new THREE.Mesh(
      getCylinderGeo(0.03, 0.03, 0.36, 8, 0, Math.PI / 2),
      metalMat,
    );
    toolBar.position.set(0, 1.3, -0.27);
    addPart(bodyPivot, toolBar, generatedParts);

    bodyHideMeshes.push(pack, vial, toolBar);
    return;
  }

  if (style === 'warden-lantern') {
    const frame = new THREE.Mesh(getBoxGeo(0.11, 0.18, 0.11), metalMat);
    frame.position.set(0.23, 0.9, -0.24);
    addPart(bodyPivot, frame, generatedParts);

    const orb = new THREE.Mesh(getSphereGeo(0.058, 10, 8), glowMat);
    orb.position.set(0.23, 0.9, -0.24);
    addPart(bodyPivot, orb, generatedParts);

    bodyHideMeshes.push(frame, orb);
  }
}

/**
 * Rebuilds the procedural 3D character visual meshes cleanly onto the shared
 * PlayerRig hierarchy (`bodyPivot`, `headGroup`, `leftArmPivot`, `rightArmPivot`,
 * `leftLegPivot`, `rightLegPivot`, `weaponMount`).
 */
export function buildCharacterVisuals(
  targets: CharacterModelRigTargets,
  characterId: unknown,
): BuiltCharacterVisuals {
  const def = getCharacterDefinition(characterId);
  const v = def.visual;
  const isFemale = v.bodyType === 'female';

  const primaryMat = getSharedMaterial(v.primaryHex, v.armorRoughness, v.armorMetalness);
  const secondaryMat = getSharedMaterial(v.secondaryHex, 0.86, 0.03);
  const accentMat = getSharedMaterial(v.accentHex, 0.72, 0.12);
  const trouserMat = getSharedMaterial(v.trouserHex, 0.86, 0.02);
  const leatherMat = getSharedMaterial(v.leatherHex, 0.56, 0.08);
  const metalMat = getSharedMaterial(v.metalHex, 0.24, 0.86);
  const skinMat = getSharedMaterial(v.skinHex, 0.72, 0.0);
  const hairMat = getSharedMaterial(v.hairHex, 0.82, 0.02);
  const eyeMat = getSharedMaterial(v.eyeHex, 0.45, 0.05);
  const glowMat = getSharedMaterial(v.glowHex, 0.3, 0.1, v.glowHex, 0.85);

  const generatedParts: THREE.Object3D[] = [];
  const bodyHideMeshes: THREE.Object3D[] = [];

  // Torso proportions tailored cleanly between male and female silhouettes
  const torsoTopR = isFemale ? 0.205 : 0.24;
  const torsoBotR = isFemale ? 0.245 : 0.28;
  const torso = new THREE.Mesh(
    getCylinderGeo(torsoTopR, torsoBotR, 0.68, 12),
    primaryMat,
  );
  torso.position.y = 1.06;
  torso.castShadow = true;
  torso.receiveShadow = true;
  addPart(targets.bodyPivot, torso, generatedParts);
  bodyHideMeshes.push(torso);

  // Waist coat / skirt / tunic hem flare
  const hemTopR = torsoBotR;
  const hemBotR = v.torsoStyle === 'robe' || v.torsoStyle === 'coat'
    ? isFemale
      ? 0.34
      : 0.35
    : isFemale
      ? 0.31
      : 0.32;
  const hemHeight = v.torsoStyle === 'robe' ? 0.32 : 0.22;
  const skirtMat = v.torsoStyle === 'vest' ? secondaryMat : primaryMat;
  const skirt = new THREE.Mesh(
    getCylinderGeo(hemTopR, hemBotR, hemHeight, 12),
    skirtMat,
  );
  skirt.position.y = v.torsoStyle === 'robe' ? 0.64 : 0.68;
  skirt.castShadow = true;
  addPart(targets.bodyPivot, skirt, generatedParts);
  bodyHideMeshes.push(skirt);

  // Chest trim / vest lapels / armor breastplate detail
  if (v.torsoStyle === 'plate') {
    const chestPlate = new THREE.Mesh(
      getBoxGeo(isFemale ? 0.32 : 0.37, 0.32, 0.1),
      metalMat,
    );
    chestPlate.position.set(0, 1.16, 0.185);
    chestPlate.castShadow = true;
    addPart(targets.bodyPivot, chestPlate, generatedParts);
    bodyHideMeshes.push(chestPlate);
  } else if (v.torsoStyle === 'vest' || v.torsoStyle === 'coat') {
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(getBoxGeo(0.065, 0.36, 0.045), accentMat);
      lapel.position.set(side * 0.085, 1.14, 0.22);
      lapel.rotation.z = side * 0.12;
      addPart(targets.bodyPivot, lapel, generatedParts);
      bodyHideMeshes.push(lapel);
    }
  }

  // Belt & Buckle
  const belt = new THREE.Mesh(
    getCylinderGeo(torsoBotR + 0.008, torsoBotR + 0.018, 0.09, 12),
    leatherMat,
  );
  belt.position.y = 0.82;
  addPart(targets.bodyPivot, belt, generatedParts);

  const buckle = new THREE.Mesh(getBoxGeo(0.11, 0.1, 0.05), metalMat);
  buckle.position.set(0, 0.82, torsoBotR + 0.005);
  addPart(targets.bodyPivot, buckle, generatedParts);
  bodyHideMeshes.push(belt, buckle);

  // Mantle & Back Gear
  buildMantle(
    targets.bodyPivot,
    v.mantleStyle,
    isFemale,
    secondaryMat,
    accentMat,
    leatherMat,
    metalMat,
    bodyHideMeshes,
    generatedParts,
  );
  buildPack(
    targets.bodyPivot,
    v.packStyle,
    leatherMat,
    secondaryMat,
    accentMat,
    metalMat,
    glowMat,
    bodyHideMeshes,
    generatedParts,
  );

  // Head + Eyes + Hair + Headgear
  targets.headGroup.position.set(0, isFemale ? 1.435 : 1.44, 0);
  const headMesh = new THREE.Mesh(
    getSphereGeo(isFemale ? 0.192 : 0.2, 14, 12),
    skinMat,
  );
  headMesh.position.y = 0.16;
  headMesh.castShadow = true;
  addPart(targets.headGroup, headMesh, generatedParts);

  const eyeRadius = isFemale ? 0.044 : 0.04;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(getBoxGeo(eyeRadius, 0.04, 0.03), eyeMat);
    eye.position.set(side * 0.068, 0.18, isFemale ? 0.178 : 0.185);
    addPart(targets.headGroup, eye, generatedParts);
  }

  buildHair(
    targets.headGroup,
    v.hairStyle,
    v.hatStyle,
    hairMat,
    accentMat,
    isFemale,
    generatedParts,
  );
  buildHeadgear(
    targets.headGroup,
    v.hatStyle,
    leatherMat,
    secondaryMat,
    accentMat,
    metalMat,
    glowMat,
    generatedParts,
  );

  // Articulated Arms
  const shoulderOffsetX = isFemale ? 0.285 : 0.32;
  const armRadius = isFemale ? 0.064 : 0.072;
  const armGeo = getCapsuleGeo(armRadius, 0.36, 4, 8);
  const gloveGeo = getSphereGeo(armRadius, 8, 8);

  targets.leftArmPivot.position.set(-shoulderOffsetX, 1.32, 0);
  const leftArm = new THREE.Mesh(armGeo, primaryMat);
  leftArm.position.y = -0.22;
  leftArm.castShadow = true;
  const leftGlove = new THREE.Mesh(gloveGeo, leatherMat);
  leftGlove.position.y = -0.44;
  addPart(targets.leftArmPivot, leftArm, generatedParts);
  addPart(targets.leftArmPivot, leftGlove, generatedParts);

  targets.rightArmPivot.position.set(shoulderOffsetX, 1.32, 0);
  const rightArm = new THREE.Mesh(armGeo, primaryMat);
  rightArm.position.y = -0.22;
  rightArm.castShadow = true;
  const rightGlove = new THREE.Mesh(gloveGeo, leatherMat);
  rightGlove.position.y = -0.44;
  targets.weaponMount.position.set(0, -0.45, 0.05);
  addPart(targets.rightArmPivot, rightArm, generatedParts);
  addPart(targets.rightArmPivot, rightGlove, generatedParts);

  // Articulated Legs + Boots (boot soles rest directly at y = 0)
  const hipOffsetX = isFemale ? 0.112 : 0.125;
  const legGeo = getCylinderGeo(
    isFemale ? 0.086 : 0.095,
    isFemale ? 0.072 : 0.08,
    0.44,
    8,
  );
  const bootGeo = getBoxGeo(isFemale ? 0.136 : 0.15, 0.18, 0.24);

  targets.leftLegPivot.position.set(-hipOffsetX, 0.66, 0);
  const leftLeg = new THREE.Mesh(legGeo, trouserMat);
  leftLeg.position.y = -0.25;
  leftLeg.castShadow = true;
  const leftBoot = new THREE.Mesh(bootGeo, leatherMat);
  leftBoot.position.set(0, -0.57, 0.035);
  leftBoot.castShadow = true;
  addPart(targets.leftLegPivot, leftLeg, generatedParts);
  addPart(targets.leftLegPivot, leftBoot, generatedParts);

  targets.rightLegPivot.position.set(hipOffsetX, 0.66, 0);
  const rightLeg = new THREE.Mesh(legGeo, trouserMat);
  rightLeg.position.y = -0.25;
  rightLeg.castShadow = true;
  const rightBoot = new THREE.Mesh(bootGeo, leatherMat);
  rightBoot.position.set(0, -0.57, 0.035);
  rightBoot.castShadow = true;
  addPart(targets.rightLegPivot, rightLeg, generatedParts);
  addPart(targets.rightLegPivot, rightBoot, generatedParts);

  // Push head & legs into bodyHideMeshes for first-person arm-only view
  bodyHideMeshes.push(
    targets.headGroup,
    targets.leftLegPivot,
    targets.rightLegPivot,
  );

  return {
    definition: def,
    bodyHideMeshes,
    shoulderOffsetX,
    hipOffsetX,
    generatedParts,
  };
}
