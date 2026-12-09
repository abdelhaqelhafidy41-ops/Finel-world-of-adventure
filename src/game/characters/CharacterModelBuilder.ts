import * as THREE from 'three';
import type { PlayerRig } from '../player/AnimationStateMachine';
import {
  acquireCachedGeometry,
  acquireCharacterMaterials,
  type CharacterMaterialSet,
} from './CharacterAssetCache';
import {
  buildArmBracerGeometry,
  buildBackPropParts,
  buildCollarShawlGeometry,
  buildDrapedCapeGeometry,
  buildFacialHairGeometry,
  buildGarmentHemGeometry,
  buildHairStyleGeometry,
  buildHeadgearParts,
  buildLoftedGeometry,
  buildOutfitOverlayParts,
  buildPauldronGeometry,
  buildSculptedArmGeometry,
  buildSculptedEarGeometry,
  buildSculptedHandGeometry,
  buildSculptedHeadGeometry,
  buildSculptedKneeBootGeometry,
  buildSculptedLowerLegGeometry,
  buildSculptedNeckGeometry,
  buildSculptedTorsoGeometry,
  buildSculptedUpperLegGeometry,
  buildWaistBeltGeometry,
} from './CharacterGeometrySculptor';
import {
  getCharacterVisualSpec,
  type CharacterHairStyle,
  type CharacterVisualSpec,
} from './characterVisualSpecs';

export interface BuiltCharacterRig extends PlayerRig {
  weaponMount: THREE.Group;
  firstPersonHiddenNodes: THREE.Object3D[];
  shadowMeshes: THREE.Mesh[];
  spec: CharacterVisualSpec;
}

function tagShadowMesh(
  mesh: THREE.Mesh,
  cast: boolean,
  receive: boolean,
  outShadowMeshes: THREE.Mesh[],
): THREE.Mesh {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.userData.__origCastShadow = cast;
  mesh.userData.__origReceiveShadow = receive;
  outShadowMeshes.push(mesh);
  return mesh;
}

function resolveHoodSafeHairStyle(spec: CharacterVisualSpec): CharacterHairStyle | null {
  if (spec.headgear === 'knight_helm') {
    return null;
  }
  const closedHood =
    spec.headgear === 'ranger_hood' ||
    spec.headgear === 'cowl' ||
    spec.headgear === 'fur_hood' ||
    spec.headgear === 'desert_keffiyeh';
  if (!closedHood) {
    return spec.hairStyle;
  }
  // Keep forward braids under fur hoods; tuck bulky back hairstyles cleanly inside closed hoods
  if (spec.hairStyle === 'braids') return 'braids';
  return 'short_crop';
}

function buildHeadVisuals(
  headGroup: THREE.Group,
  spec: CharacterVisualSpec,
  mats: CharacterMaterialSet,
  shadowMeshes: THREE.Mesh[],
): void {
  // 1. Sculpted anatomical head (chin, jaw, cheeks, eye sockets, nose bridge, cranium)
  const headGeo = acquireCachedGeometry(
    `sculpted_head_${spec.gender}`,
    () => buildSculptedHeadGeometry(spec.gender),
  );
  const head = tagShadowMesh(
    new THREE.Mesh(headGeo, mats.faceMat),
    true,
    true,
    shadowMeshes,
  );
  headGroup.add(head);

  // 2. Sculpted anatomical ears (hidden only if fully enclosed in hood/keffiyeh/helm)
  const earsCovered =
    spec.headgear === 'knight_helm' ||
    spec.headgear === 'ranger_hood' ||
    spec.headgear === 'cowl' ||
    spec.headgear === 'fur_hood' ||
    spec.headgear === 'desert_keffiyeh';
  if (!earsCovered) {
    const earGeo = acquireCachedGeometry(
      'sculpted_ear_v2',
      () => buildSculptedEarGeometry(),
    );
    const earL = tagShadowMesh(
      new THREE.Mesh(earGeo, mats.skinMat),
      false,
      true,
      shadowMeshes,
    );
    earL.position.set(-0.158, 0.202, -0.014);
    earL.rotation.z = 0.1;

    const earR = tagShadowMesh(
      new THREE.Mesh(earGeo, mats.skinMat),
      false,
      true,
      shadowMeshes,
    );
    earR.position.set(0.158, 0.202, -0.014);
    earR.rotation.z = -0.1;
    headGroup.add(earL, earR);
  }

  // 3. Sculpted neck & trapezius base
  const neckGeo = acquireCachedGeometry(
    `sculpted_neck_${spec.gender}`,
    () => buildSculptedNeckGeometry(spec.gender),
  );
  const neck = tagShadowMesh(
    new THREE.Mesh(neckGeo, mats.skinMat),
    true,
    true,
    shadowMeshes,
  );
  headGroup.add(neck);

  // 4. Sculpted multi-strand hair
  const resolvedHair = resolveHoodSafeHairStyle(spec);
  if (resolvedHair) {
    const hairGeo = acquireCachedGeometry(
      `sculpted_hair_${resolvedHair}_${spec.gender}`,
      () => buildHairStyleGeometry(resolvedHair, spec.gender),
    );
    const hair = tagShadowMesh(
      new THREE.Mesh(hairGeo, mats.hairMat),
      true,
      true,
      shadowMeshes,
    );
    headGroup.add(hair);
  }

  // 5. Facial hair or sculpted stealth mask
  if (
    spec.facialFeature === 'short_beard' ||
    spec.facialFeature === 'full_beard' ||
    spec.facialFeature === 'mustache'
  ) {
    const beardGeo = acquireCachedGeometry(
      `sculpted_facial_${spec.facialFeature}`,
      () => buildFacialHairGeometry(spec.facialFeature)!,
    );
    const beard = tagShadowMesh(
      new THREE.Mesh(beardGeo, mats.hairMat),
      true,
      true,
      shadowMeshes,
    );
    headGroup.add(beard);
  } else if (spec.facialFeature === 'mask') {
    const maskGeo = acquireCachedGeometry('sculpted_face_mask_v1', () =>
      buildLoftedGeometry(
        [
          { y: 0.042, rx: 0.115, rzFront: 0.145, rzBack: 0.11, offsetZ: 0.008 },
          { y: 0.105, rx: 0.15, rzFront: 0.175, rzBack: 0.155, offsetZ: 0.004 },
          {
            y: 0.182,
            rx: 0.165,
            rzFront: 0.188,
            rzBack: 0.165,
            offsetZ: 0.002,
            shapeMod: (theta) => ({
              dx: 0,
              dz: Math.exp(-Math.pow(theta / 0.22, 2)) * 0.022,
            }),
          },
        ],
        18,
        { capBottom: true, capTop: false },
      ),
    );
    const mask = tagShadowMesh(
      new THREE.Mesh(maskGeo, mats.darkClothMat),
      false,
      true,
      shadowMeshes,
    );
    headGroup.add(mask);
  }

  // 6. Eyewear (spectacles / aviator goggles)
  if (spec.eyewear === 'glasses') {
    const rimGeo = acquireCachedGeometry(
      'sculpted_glasses_rim',
      () => new THREE.TorusGeometry(0.036, 0.0055, 7, 18),
    );
    const bridgeGeo = acquireCachedGeometry(
      'sculpted_glasses_bridge',
      () => new THREE.CylinderGeometry(0.004, 0.004, 0.038, 6),
    );
    const templeGeo = acquireCachedGeometry(
      'sculpted_glasses_temple',
      () => new THREE.CylinderGeometry(0.0035, 0.0035, 0.14, 6),
    );
    const rL = new THREE.Mesh(rimGeo, mats.metalMat);
    rL.position.set(-0.06, 0.214, 0.184);
    const rR = new THREE.Mesh(rimGeo, mats.metalMat);
    rR.position.set(0.06, 0.214, 0.184);
    const bridge = new THREE.Mesh(bridgeGeo, mats.metalMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.218, 0.188);
    const tL = new THREE.Mesh(templeGeo, mats.metalMat);
    tL.rotation.x = Math.PI / 2;
    tL.position.set(-0.125, 0.214, 0.11);
    const tR = new THREE.Mesh(templeGeo, mats.metalMat);
    tR.rotation.x = Math.PI / 2;
    tR.position.set(0.125, 0.214, 0.11);
    headGroup.add(rL, rR, bridge, tL, tR);
  } else if (spec.eyewear === 'goggles') {
    const strapGeo = acquireCachedGeometry('sculpted_goggle_strap_v2', () =>
      buildLoftedGeometry(
        [
          { y: 0.268, rx: 0.182, rzFront: 0.188, rzBack: 0.2, offsetZ: -0.008 },
          { y: 0.304, rx: 0.18, rzFront: 0.186, rzBack: 0.198, offsetZ: -0.009 },
        ],
        18,
        { capBottom: false, capTop: false },
      ),
    );
    const frameGeo = acquireCachedGeometry(
      'sculpted_goggle_frame',
      () => new THREE.TorusGeometry(0.038, 0.011, 8, 16),
    );
    const lensGeo = acquireCachedGeometry(
      'sculpted_goggle_lens',
      () => new THREE.CylinderGeometry(0.032, 0.032, 0.018, 12),
    );
    const strap = new THREE.Mesh(strapGeo, mats.beltMat);
    const fL = new THREE.Mesh(frameGeo, mats.metalMat);
    fL.position.set(-0.058, 0.285, 0.175);
    fL.rotation.y = -0.18;
    const fR = new THREE.Mesh(frameGeo, mats.metalMat);
    fR.position.set(0.058, 0.285, 0.175);
    fR.rotation.y = 0.18;
    const lL = new THREE.Mesh(lensGeo, mats.lensMat);
    lL.rotation.x = Math.PI / 2;
    lL.rotation.z = 0.18;
    lL.position.set(-0.058, 0.285, 0.178);
    const lR = new THREE.Mesh(lensGeo, mats.lensMat);
    lR.rotation.x = Math.PI / 2;
    lR.rotation.z = -0.18;
    lR.position.set(0.058, 0.285, 0.178);
    headGroup.add(strap, fL, fR, lL, lR);
  }

  // 7. Tailored headgear
  if (spec.headgear !== 'none') {
    const parts = buildHeadgearParts(spec.headgear);
    if (parts.primary) {
      const geo = acquireCachedGeometry(
        `sculpted_hg_p_${spec.headgear}`,
        () => parts.primary!,
      );
      if (geo !== parts.primary) parts.primary.dispose();
      const mat =
        spec.headgear === 'knight_helm'
          ? mats.metalMat
          : spec.headgear === 'desert_keffiyeh'
            ? mats.whiteMat
            : spec.headgear === 'tricorne'
              ? mats.darkClothMat
              : spec.headgear === 'witch_hat' || spec.headgear === 'cowl' || spec.headgear === 'fur_hood'
                ? mats.capeMat
                : mats.tunicMat;
      headGroup.add(
        tagShadowMesh(new THREE.Mesh(geo, mat), true, true, shadowMeshes),
      );
    }
    if (parts.accent) {
      const geo = acquireCachedGeometry(
        `sculpted_hg_a_${spec.headgear}`,
        () => parts.accent!,
      );
      if (geo !== parts.accent) parts.accent.dispose();
      const mat =
        spec.headgear === 'circlet' ? mats.metalMat : mats.accentMat;
      headGroup.add(
        tagShadowMesh(new THREE.Mesh(geo, mat), true, true, shadowMeshes),
      );
    }
    if (parts.detail) {
      const geo = acquireCachedGeometry(
        `sculpted_hg_d_${spec.headgear}`,
        () => parts.detail!,
      );
      if (geo !== parts.detail) parts.detail.dispose();
      headGroup.add(
        tagShadowMesh(new THREE.Mesh(geo, mats.whiteMat), true, true, shadowMeshes),
      );
    }
  }
}

function buildTorsoAndAccessories(
  bodyPivot: THREE.Group,
  spec: CharacterVisualSpec,
  mats: CharacterMaterialSet,
  hiddenNodes: THREE.Object3D[],
  shadowMeshes: THREE.Mesh[],
): void {
  const torsoGroup = new THREE.Group();
  bodyPivot.add(torsoGroup);
  hiddenNodes.push(torsoGroup);

  // 1. Sculpted anatomical torso
  const torsoKey = `sculpted_torso_${spec.gender}_${spec.torsoTopRadius.toFixed(3)}_${spec.torsoBottomRadius.toFixed(3)}`;
  const torsoGeo = acquireCachedGeometry(torsoKey, () =>
    buildSculptedTorsoGeometry(spec),
  );
  const torso = tagShadowMesh(
    new THREE.Mesh(torsoGeo, mats.tunicMat),
    true,
    true,
    shadowMeshes,
  );
  torsoGroup.add(torso);

  // 2. Tailored collar / scarf / shawl around upper chest
  const collarKind =
    spec.outfitStyle === 'fur_mantle' || spec.outfitStyle === 'poncho'
      ? 'shawl'
      : 'collar';
  const collarGeo = acquireCachedGeometry(
    `sculpted_collar_${collarKind}`,
    () => buildCollarShawlGeometry(collarKind),
  );
  const collarMat =
    spec.outfitStyle === 'fur_mantle'
      ? mats.whiteMat
      : spec.outfitStyle === 'poncho' || spec.outfitStyle === 'long_coat' || spec.outfitStyle === 'duelist_cape'
        ? mats.accentMat
        : mats.capeMat;
  torsoGroup.add(
    tagShadowMesh(new THREE.Mesh(collarGeo, collarMat), true, true, shadowMeshes),
  );

  // 3. Sculpted draped garment hem / coat tails / robe skirt
  const hemKey = `sculpted_hem_${spec.gender}_${spec.outfitStyle}_${spec.skirtFlare.toFixed(3)}`;
  const hemGeo = acquireCachedGeometry(hemKey, () =>
    buildGarmentHemGeometry(spec),
  );
  const hemMat =
    spec.outfitStyle === 'poncho' ? mats.accentMat : mats.tunicMat;
  torsoGroup.add(
    tagShadowMesh(new THREE.Mesh(hemGeo, hemMat), true, true, shadowMeshes),
  );

  // 4. Contoured waist belt & beveled metallic buckle
  const beltKey = `sculpted_belt_${spec.gender}_${spec.torsoBottomRadius.toFixed(3)}`;
  const beltGeo = acquireCachedGeometry(beltKey, () =>
    buildWaistBeltGeometry(spec),
  );
  torsoGroup.add(
    tagShadowMesh(new THREE.Mesh(beltGeo, mats.beltMat), false, true, shadowMeshes),
  );

  const buckleGeo = acquireCachedGeometry('sculpted_belt_buckle_v1', () =>
    buildLoftedGeometry(
      [
        { y: -0.036, rx: 0.044, rzFront: 0.016, rzBack: 0.01, squircle: 3.2 },
        { y: 0, rx: 0.048, rzFront: 0.02, rzBack: 0.01, squircle: 3.2 },
        { y: 0.036, rx: 0.044, rzFront: 0.016, rzBack: 0.01, squircle: 3.2 },
      ],
      12,
      { capBottom: true, capTop: true },
    ),
  );
  const buckle = new THREE.Mesh(buckleGeo, mats.metalMat);
  buckle.position.set(0, 0.835, spec.gender === 'female' ? 0.173 : 0.185);
  torsoGroup.add(buckle);

  // 5. Outfit chest overlays (cuirass + tabard, forge apron, coat lapels, or baldric)
  const overlayKey = `sculpted_overlay_${spec.gender}_${spec.outfitStyle}_${spec.torsoTopRadius.toFixed(3)}`;
  const overlayParts = buildOutfitOverlayParts(spec);
  if (overlayParts.chestFront) {
    const geo = acquireCachedGeometry(
      `${overlayKey}_chest`,
      () => overlayParts.chestFront!,
    );
    if (geo !== overlayParts.chestFront) overlayParts.chestFront.dispose();
    torsoGroup.add(
      tagShadowMesh(new THREE.Mesh(geo, mats.metalMat), true, true, shadowMeshes),
    );
  }
  if (overlayParts.lapelLeft) {
    const geo = acquireCachedGeometry(
      `${overlayKey}_lapelL`,
      () => overlayParts.lapelLeft!,
    );
    if (geo !== overlayParts.lapelLeft) overlayParts.lapelLeft.dispose();
    torsoGroup.add(
      tagShadowMesh(new THREE.Mesh(geo, mats.accentMat), true, true, shadowMeshes),
    );
  }
  if (overlayParts.lapelRight) {
    const geo = acquireCachedGeometry(
      `${overlayKey}_lapelR`,
      () => overlayParts.lapelRight!,
    );
    if (geo !== overlayParts.lapelRight) overlayParts.lapelRight.dispose();
    torsoGroup.add(
      tagShadowMesh(new THREE.Mesh(geo, mats.accentMat), true, true, shadowMeshes),
    );
  }
  if (overlayParts.baldric) {
    const geo = acquireCachedGeometry(
      `${overlayKey}_baldric`,
      () => overlayParts.baldric!,
    );
    if (geo !== overlayParts.baldric) overlayParts.baldric.dispose();
    const mat =
      spec.outfitStyle === 'apron_forge'
        ? mats.beltMat
        : spec.outfitStyle === 'plate_tabard'
          ? mats.accentMat
          : mats.beltMat;
    torsoGroup.add(
      tagShadowMesh(new THREE.Mesh(geo, mat), true, true, shadowMeshes),
    );
  }

  // 6. Sculpted curved pauldrons / shoulder armor
  if (spec.shoulderPads !== 'none') {
    const padKind = spec.shoulderPads;
    const padGeo = acquireCachedGeometry(
      `sculpted_pauldron_${padKind}`,
      () => buildPauldronGeometry(padKind),
    );
    const padMat =
      padKind === 'steel'
        ? mats.metalMat
        : padKind === 'fur'
          ? mats.whiteMat
          : padKind === 'leather'
            ? mats.beltMat
            : mats.accentMat;
    const padX = spec.gender === 'female' ? 0.264 : Math.max(0.292, spec.torsoTopRadius + 0.042);

    const pL = tagShadowMesh(
      new THREE.Mesh(padGeo, padMat),
      true,
      true,
      shadowMeshes,
    );
    pL.position.set(-padX, 1.335, 0);
    pL.rotation.z = 0.28;

    const pR = tagShadowMesh(
      new THREE.Mesh(padGeo, padMat),
      true,
      true,
      shadowMeshes,
    );
    pR.position.set(padX, 1.335, 0);
    pR.rotation.z = -0.28;
    torsoGroup.add(pL, pR);
  }

  // 7. Draped pleated capes / cloaks & contoured back equipment
  if (spec.backProp === 'cape_long' || spec.backProp === 'cape_short') {
    const isLong = spec.backProp === 'cape_long';
    const capeGeo = acquireCachedGeometry(
      `sculpted_cape_${spec.backProp}`,
      () => buildDrapedCapeGeometry(isLong),
    );
    torsoGroup.add(
      tagShadowMesh(new THREE.Mesh(capeGeo, mats.capeMat), true, true, shadowMeshes),
    );
  } else if (spec.backProp !== 'none') {
    const bp = buildBackPropParts(
      spec.backProp,
      spec.torsoTopRadius,
      spec.torsoBottomRadius,
    );
    const bpKey = `sculpted_bp_${spec.backProp}_${spec.torsoTopRadius.toFixed(2)}`;
    if (bp.main) {
      const geo = acquireCachedGeometry(`${bpKey}_m`, () => bp.main!);
      if (geo !== bp.main) bp.main.dispose();
      torsoGroup.add(
        tagShadowMesh(new THREE.Mesh(geo, mats.beltMat), true, true, shadowMeshes),
      );
    }
    if (bp.trim) {
      const geo = acquireCachedGeometry(`${bpKey}_t`, () => bp.trim!);
      if (geo !== bp.trim) bp.trim.dispose();
      const mat =
        spec.backProp === 'scroll_case' ? mats.metalMat : mats.capeMat;
      torsoGroup.add(
        tagShadowMesh(new THREE.Mesh(geo, mat), true, true, shadowMeshes),
      );
    }
    if (bp.detail) {
      const geo = acquireCachedGeometry(`${bpKey}_d`, () => bp.detail!);
      if (geo !== bp.detail) bp.detail.dispose();
      const mat =
        spec.backProp === 'elixir_pack' ? mats.lensMat : mats.accentMat;
      torsoGroup.add(
        tagShadowMesh(new THREE.Mesh(geo, mat), true, false, shadowMeshes),
      );
    }
  }
}

export function buildCharacterRig(
  characterId: string,
  contactShadowMap: THREE.Texture,
): BuiltCharacterRig {
  const spec = getCharacterVisualSpec(characterId);
  const mats = acquireCharacterMaterials(spec);

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  const headGroup = new THREE.Group();
  const leftArmPivot = new THREE.Group();
  const rightArmPivot = new THREE.Group();
  const leftLegPivot = new THREE.Group();
  const rightLegPivot = new THREE.Group();
  const leftKneePivot = new THREE.Group();
  const rightKneePivot = new THREE.Group();
  const weaponMount = new THREE.Group();

  const firstPersonHiddenNodes: THREE.Object3D[] = [];
  const shadowMeshes: THREE.Mesh[] = [];

  root.add(bodyPivot);
  bodyPivot.scale.setScalar(spec.heightScale);

  // Build sculpted torso, tailored garments & accessories
  buildTorsoAndAccessories(
    bodyPivot,
    spec,
    mats,
    firstPersonHiddenNodes,
    shadowMeshes,
  );

  // Build sculpted head, face, hair, ears & headgear
  headGroup.position.set(0, 1.44, 0);
  bodyPivot.add(headGroup);
  firstPersonHiddenNodes.push(headGroup);
  buildHeadVisuals(headGroup, spec, mats, shadowMeshes);

  // Sculpted arms & articulated hands — preserving AnimationStateMachine pivots (±0.32, 1.32, 0)
  const leftArmGeo = acquireCachedGeometry(
    `sculpted_arm_L_${spec.gender}_${spec.armRadius.toFixed(3)}`,
    () => buildSculptedArmGeometry('left', spec.armRadius, spec.gender),
  );
  const rightArmGeo = acquireCachedGeometry(
    `sculpted_arm_R_${spec.gender}_${spec.armRadius.toFixed(3)}`,
    () => buildSculptedArmGeometry('right', spec.armRadius, spec.gender),
  );
  const bracerGeo = acquireCachedGeometry(
    `sculpted_bracer_${spec.armRadius.toFixed(3)}`,
    () => buildArmBracerGeometry(spec.armRadius),
  );
  const leftHandGeo = acquireCachedGeometry(
    `sculpted_hand_L_${spec.armRadius.toFixed(3)}`,
    () => buildSculptedHandGeometry('left', spec.armRadius),
  );
  const rightHandGeo = acquireCachedGeometry(
    `sculpted_hand_R_${spec.armRadius.toFixed(3)}`,
    () => buildSculptedHandGeometry('right', spec.armRadius),
  );
  const bracerMat = spec.metallicTorso ? mats.metalMat : mats.beltMat;

  leftArmPivot.position.set(-0.32, 1.32, 0);
  const leftArm = tagShadowMesh(
    new THREE.Mesh(leftArmGeo, mats.tunicMat),
    true,
    true,
    shadowMeshes,
  );
  const leftBracer = tagShadowMesh(
    new THREE.Mesh(bracerGeo, bracerMat),
    true,
    true,
    shadowMeshes,
  );
  const leftHand = tagShadowMesh(
    new THREE.Mesh(leftHandGeo, mats.skinMat),
    true,
    true,
    shadowMeshes,
  );
  leftHand.position.set(0, -0.432, 0.014);
  leftArmPivot.add(leftArm, leftBracer, leftHand);
  bodyPivot.add(leftArmPivot);
  firstPersonHiddenNodes.push(leftArmPivot);

  rightArmPivot.position.set(0.32, 1.32, 0);
  const rightArm = tagShadowMesh(
    new THREE.Mesh(rightArmGeo, mats.tunicMat),
    true,
    true,
    shadowMeshes,
  );
  const rightBracer = tagShadowMesh(
    new THREE.Mesh(bracerGeo, bracerMat),
    true,
    true,
    shadowMeshes,
  );
  const rightHand = tagShadowMesh(
    new THREE.Mesh(rightHandGeo, mats.skinMat),
    true,
    true,
    shadowMeshes,
  );
  rightHand.position.set(0, -0.432, 0.014);
  weaponMount.position.set(0, -0.46, 0.06);
  rightArmPivot.add(rightArm, rightBracer, rightHand, weaponMount);
  bodyPivot.add(rightArmPivot);

  // Sculpted articulated thighs, lower legs & contoured boots — preserving hip pivots (±0.125, 0.72, 0),
  // adding anatomical knee pivots at y = -0.32, and sole grounded exactly at y = -0.40 (world y = 0)
  const upperLegGeo = acquireCachedGeometry(
    `sculpted_upper_leg_${spec.gender}_${spec.legRadius.toFixed(3)}`,
    () => buildSculptedUpperLegGeometry(spec.legRadius, spec.gender),
  );
  const lowerLegGeo = acquireCachedGeometry(
    `sculpted_lower_leg_${spec.legRadius.toFixed(3)}`,
    () => buildSculptedLowerLegGeometry(spec.legRadius),
  );
  const bootGeo = acquireCachedGeometry(
    `sculpted_knee_boot_${spec.legRadius.toFixed(3)}`,
    () => buildSculptedKneeBootGeometry(spec.legRadius),
  );

  leftLegPivot.position.set(-0.125, 0.72, 0);
  const leftUpperLeg = tagShadowMesh(
    new THREE.Mesh(upperLegGeo, mats.trouserMat),
    true,
    true,
    shadowMeshes,
  );
  leftKneePivot.position.set(0, -0.32, 0);
  const leftLowerLeg = tagShadowMesh(
    new THREE.Mesh(lowerLegGeo, mats.trouserMat),
    true,
    true,
    shadowMeshes,
  );
  const leftBoot = tagShadowMesh(
    new THREE.Mesh(bootGeo, mats.bootMat),
    true,
    true,
    shadowMeshes,
  );
  leftKneePivot.add(leftLowerLeg, leftBoot);
  leftLegPivot.add(leftUpperLeg, leftKneePivot);
  bodyPivot.add(leftLegPivot);
  firstPersonHiddenNodes.push(leftLegPivot);

  rightLegPivot.position.set(0.125, 0.72, 0);
  const rightUpperLeg = tagShadowMesh(
    new THREE.Mesh(upperLegGeo, mats.trouserMat),
    true,
    true,
    shadowMeshes,
  );
  rightKneePivot.position.set(0, -0.32, 0);
  const rightLowerLeg = tagShadowMesh(
    new THREE.Mesh(lowerLegGeo, mats.trouserMat),
    true,
    true,
    shadowMeshes,
  );
  const rightBoot = tagShadowMesh(
    new THREE.Mesh(bootGeo, mats.bootMat),
    true,
    true,
    shadowMeshes,
  );
  rightKneePivot.add(rightLowerLeg, rightBoot);
  rightLegPivot.add(rightUpperLeg, rightKneePivot);
  bodyPivot.add(rightLegPivot);
  firstPersonHiddenNodes.push(rightLegPivot);

  // Contact shadow disc
  const shadowGeo = acquireCachedGeometry('player_contact_shadow', () => {
    const g = new THREE.PlaneGeometry(1.3, 1.3);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.46,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.04, 0);
  root.add(contactShadow);

  return {
    root,
    bodyPivot,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    leftKneePivot,
    rightKneePivot,
    contactShadow,
    weaponMount,
    firstPersonHiddenNodes,
    shadowMeshes,
    spec,
  };
}
