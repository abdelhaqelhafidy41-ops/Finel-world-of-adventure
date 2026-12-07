import type { WorldCollider, WorldLandmark } from '../types';
import {
  PLAYABLE_RADIUS,
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
} from '../math/noise';
import {
  getHydrologyClearance,
  isWater,
} from '../world/WorldPlacementValidator';
import { getBlueprintById } from './buildingCatalog';
import type {
  BuildingBlueprint,
  PlacementValidationResult,
  PlayerBuiltStructure,
  SnapAnchorType,
} from './buildingTypes';

export interface PlacementEnvironmentContext {
  villages: ReadonlyArray<{ centerX: number; centerZ: number; clearanceRadius: number }>;
  oakhollowCenter: { x: number; z: number };
  landmarks: ReadonlyArray<WorldLandmark>;
  npcSpawns: ReadonlyArray<{ x: number; z: number }>;
  queryCollidersNear: (x: number, z: number) => readonly WorldCollider[];
  queryStructuresNear?: (x: number, z: number, radius: number) => readonly PlayerBuiltStructure[];
  existingStructures: ReadonlyArray<PlayerBuiltStructure>;
  playerPos?: { x: number; y: number; z: number };
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function normalizeYaw(yaw: number): number {
  return Math.atan2(Math.sin(yaw), Math.cos(yaw));
}

/** Matches Three.js Object3D rotation.set(0, yaw, 0) */
function localToWorldXZ(lx: number, lz: number, yaw: number): { x: number; z: number } {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: lx * cos + lz * sin,
    z: -lx * sin + lz * cos,
  };
}

/** Inverse of Three.js rotation.set(0, yaw, 0) */
function worldToLocalXZ(dx: number, dz: number, yaw: number): { x: number; z: number } {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

function boxesOverlap2D(
  ax: number,
  az: number,
  ahw: number,
  ahd: number,
  ayaw: number,
  bx: number,
  bz: number,
  bhw: number,
  bhd: number,
  byaw: number,
): boolean {
  if (ahw <= 0 || ahd <= 0 || bhw <= 0 || bhd <= 0) return false;
  const dx = bx - ax;
  const dz = bz - az;

  const ac = Math.cos(ayaw);
  const as = Math.sin(ayaw);
  const bc = Math.cos(byaw);
  const bs = Math.sin(byaw);

  // Axis basis matching Three.js R_y(yaw): local +X = (cos, -sin), local +Z = (sin, cos)
  const axx = ac;
  const axz = -as;
  const azx = as;
  const azz = ac;

  const bxx = bc;
  const bxz = -bs;
  const bzx = bs;
  const bzz = bc;

  const axes: ReadonlyArray<readonly [number, number]> = [
    [axx, axz],
    [azx, azz],
    [bxx, bxz],
    [bzx, bzz],
  ];

  for (let i = 0; i < axes.length; i++) {
    const ux = axes[i][0];
    const uz = axes[i][1];
    const dist = Math.abs(dx * ux + dz * uz);
    const projA =
      ahw * Math.abs(axx * ux + axz * uz) + ahd * Math.abs(azx * ux + azz * uz);
    const projB =
      bhw * Math.abs(bxx * ux + bxz * uz) + bhd * Math.abs(bzx * ux + bzz * uz);
    if (dist >= projA + projB) {
      return false;
    }
  }
  return true;
}

function pointToSegmentDistSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) {
    return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function isBlockingOakhollowRoads(
  x: number,
  z: number,
  footprintRadius: number,
  cx: number,
  cz: number,
): boolean {
  const segments: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // N-S Village Road
    [cx, cz - 30, cx, cz + 30, 2.5],
    // E-W Village Road
    [cx - 30, cz, cx + 31, cz, 2.4],
    // Approach trail toward spawn glade
    [cx - 4, cz + 10, 2, -6, 2.4],
    // Farm lane
    [cx + 12, cz + 2, cx + 21, cz + 18, 2.0],
  ];

  for (let i = 0; i < segments.length; i++) {
    const [ax, az, bx, bz, halfRoad] = segments[i];
    const limit = halfRoad + footprintRadius;
    if (pointToSegmentDistSq(x, z, ax, az, bx, bz) < limit * limit) {
      return true;
    }
  }
  return false;
}

function isOccupiedAnchorSlot(
  bp: BuildingBlueprint,
  wx: number,
  wy: number,
  wz: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
): boolean {
  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const dx = st.x - wx;
    const dz = st.z - wz;
    const dy = st.y - wy;
    if (dx * dx + dz * dz > 0.42 * 0.42 || Math.abs(dy) > 0.42) continue;

    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;

    if (bp.isRoofAccessory) {
      if (st.blueprintId === bp.id || stBp.snapType === bp.snapType) return true;
    } else if (bp.isRoofPiece) {
      if (stBp.isRoofPiece && !stBp.isRoofAccessory) return true;
    } else if (bp.isFloorPiece) {
      if (stBp.isFloorPiece) return true;
    } else if (bp.isWallPiece || bp.isDoorPiece || bp.isWindowPiece) {
      if (stBp.isWallPiece || stBp.isDoorPiece || stBp.isWindowPiece) return true;
    } else if (bp.isStairsPiece) {
      if (stBp.isStairsPiece) return true;
    } else if (bp.isPillarPiece) {
      if (stBp.isPillarPiece) return true;
    } else if (st.blueprintId === bp.id) {
      return true;
    }
  }
  return false;
}

interface SnapCandidate {
  x: number;
  y: number;
  z: number;
  yaw: number;
  snappedToId: string;
  snappedType: SnapAnchorType;
}

function findBestSnapTarget(
  bp: BuildingBlueprint,
  targetX: number,
  targetZ: number,
  targetYaw: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
  playerPos?: { x: number; y: number; z: number },
): SnapCandidate | null {
  if (!bp.snapType) return null;

  const maxSnapDist = bp.isRoofPiece ? 3.2 : bp.isStairsPiece ? 2.75 : 2.4;
  const maxSnapDistSq = maxSnapDist * maxSnapDist;
  let bestOpenScore = Infinity;
  let bestOpen: SnapCandidate | null = null;
  let bestAnyScore = Infinity;
  let bestAny: SnapCandidate | null = null;

  const isMainRoof = Boolean(bp.isRoofPiece && !bp.isRoofAccessory);
  const playerBaseY = playerPos?.y ?? groundHeightAt(targetX, targetZ);

  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const dxCenter = targetX - st.x;
    const dzCenter = targetZ - st.z;
    if (dxCenter * dxCenter + dzCenter * dzCenter > 165) continue;

    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp?.snapAnchors || stBp.snapAnchors.length === 0) continue;

    for (let a = 0; a < stBp.snapAnchors.length; a++) {
      const anchor = stBp.snapAnchors[a];
      if (!anchor.accepts.includes(bp.snapType)) continue;

      const offset = localToWorldXZ(anchor.localX, anchor.localZ, st.yaw);
      const wx = st.x + offset.x;
      const wz = st.z + offset.z;
      const wy = st.y + anchor.localY;

      // Reject underground descending stair/floor anchors
      if (wy < groundHeightAt(wx, wz) - 0.35) continue;

      const horizDistSq = (targetX - wx) * (targetX - wx) + (targetZ - wz) * (targetZ - wz);
      if (horizDistSq > maxSnapDistSq) continue;

      // Disambiguate stacked anchors (1st story vs wall-top roof level vs 2nd story)
      let score = horizDistSq;
      if (isMainRoof) {
        // Strongly prefer elevated wall-top / roof-level anchors over low floor decks
        score -= Math.min(4.0, Math.max(0, wy - groundHeightAt(wx, wz))) * 0.22;
      } else if (bp.isRoofAccessory) {
        score += Math.abs(wy - (playerBaseY + 2.8)) * 0.08;
      } else {
        score += Math.abs(wy - playerBaseY) * 0.14;
      }

      const snapYaw =
        anchor.yawOffset !== undefined
          ? normalizeYaw(st.yaw + anchor.yawOffset)
          : normalizeYaw(
              Math.round((targetYaw - st.yaw) / (Math.PI * 0.5)) * (Math.PI * 0.5) + st.yaw,
            );

      const candidate: SnapCandidate = {
        x: round3(wx),
        y: round3(wy),
        z: round3(wz),
        yaw: round3(snapYaw),
        snappedToId: st.id,
        snappedType: anchor.anchorType,
      };

      const occupied = isOccupiedAnchorSlot(bp, wx, wy, wz, nearbyStructures);
      if (!occupied && score < bestOpenScore) {
        bestOpenScore = score;
        bestOpen = candidate;
      }
      if (score < bestAnyScore) {
        bestAnyScore = score;
        bestAny = candidate;
      }
    }
  }

  return bestOpen ?? bestAny;
}

function findSupportingFloorY(
  x: number,
  z: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
): number | null {
  let highestTop: number | null = null;
  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const bp = getBlueprintById(st.blueprintId);
    if (!bp || (!bp.isFloorPiece && !bp.isHouse)) continue;

    const local = worldToLocalXZ(x - st.x, z - st.z, st.yaw);
    const halfW = bp.width * 0.5 - 0.12;
    const halfD = bp.depth * 0.5 - 0.12;
    if (Math.abs(local.x) <= halfW && Math.abs(local.z) <= halfD) {
      const topY = st.y + (bp.isHouse ? 0.42 : bp.height);
      if (highestTop === null || topY > highestTop) {
        highestTop = topY;
      }
    }
  }
  return highestTop;
}

function hasRoofStructuralSupport(
  bp: BuildingBlueprint,
  x: number,
  y: number,
  z: number,
  yaw: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
  snappedToId?: string,
): boolean {
  if (snappedToId) return true;

  const hw = bp.width * 0.5;
  const hd = bp.depth * 0.5;

  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;

    if (bp.isRoofAccessory) {
      const dXZ = Math.hypot(x - st.x, z - st.z);
      if (
        dXZ <= Math.max(bp.width, bp.depth) + Math.max(stBp.width, stBp.depth) &&
        Math.abs(y - st.y) <= Math.max(stBp.height, bp.height) + 1.8 &&
        (stBp.isRoofPiece ||
          stBp.isWallPiece ||
          stBp.isDoorPiece ||
          stBp.isWindowPiece ||
          stBp.isPillarPiece ||
          stBp.isStairsPiece ||
          stBp.isFloorPiece)
      ) {
        return true;
      }
      continue;
    }

    // Walls, doors, windows, pillars, and roof beams supporting roof edges/corners underneath
    if (
      stBp.isWallPiece ||
      stBp.isDoorPiece ||
      stBp.isWindowPiece ||
      stBp.isPillarPiece ||
      stBp.id === 'roof-beam'
    ) {
      const stTop = st.y + stBp.height;
      if (Math.abs(y - stTop) <= 0.58) {
        if (
          boxesOverlap2D(
            x,
            z,
            hw + 0.35,
            hd + 0.35,
            yaw,
            st.x,
            st.z,
            stBp.width * 0.5 + 0.2,
            stBp.depth * 0.5 + 0.2,
            st.yaw,
          )
        ) {
          return true;
        }
      }
    }

    // Floors / foundations directly supporting roof at ground/upper deck level
    if (stBp.isFloorPiece) {
      const stTop = st.y + stBp.height;
      if (Math.abs(y - stTop) <= 0.58) {
        if (
          boxesOverlap2D(
            x,
            z,
            hw,
            hd,
            yaw,
            st.x,
            st.z,
            stBp.width * 0.5 + 0.15,
            stBp.depth * 0.5 + 0.15,
            st.yaw,
          )
        ) {
          return true;
        }
      }
    }

    // Connected non-accessory roof modules sharing an edge or stacked pitch
    if (stBp.isRoofPiece && !stBp.isRoofAccessory) {
      if (Math.abs(y - st.y) <= Math.max(bp.height, stBp.height) + 0.25) {
        if (
          boxesOverlap2D(
            x,
            z,
            hw + 0.35,
            hd + 0.35,
            yaw,
            st.x,
            st.z,
            stBp.width * 0.5 + 0.35,
            stBp.depth * 0.5 + 0.35,
            st.yaw,
          )
        ) {
          return true;
        }
      }
    }
  }

  return false;
}

export function validatePlayerPlacement(
  bp: BuildingBlueprint,
  rawX: number,
  rawZ: number,
  rawYaw: number,
  snapEnabled: boolean,
  ctx: PlacementEnvironmentContext,
  ignoreStructureId?: string,
): PlacementValidationResult {
  const sourceStructures = ctx.queryStructuresNear
    ? ctx.queryStructuresNear(rawX, rawZ, 22)
    : ctx.existingStructures;

  const structures = ignoreStructureId
    ? sourceStructures.filter((s) => s.id !== ignoreStructureId)
    : sourceStructures;

  let x = round3(rawX);
  let z = round3(rawZ);
  let yaw = round3(normalizeYaw(rawYaw));
  let y = round3(groundHeightAt(x, z));
  let snappedToId: string | undefined;
  let snappedType: SnapAnchorType | undefined;

  if (snapEnabled) {
    const snap = findBestSnapTarget(bp, x, z, yaw, structures, ctx.playerPos);
    if (snap) {
      x = snap.x;
      z = snap.z;
      yaw = snap.yaw;
      y = snap.y;
      snappedToId = snap.snappedToId;
      snappedType = snap.snappedType;
    }
  }

  // If allowOnFloor & not snapped above ground, rest smoothly onto existing floor/foundation/house floor
  if (!snappedToId && bp.allowOnFloor) {
    const floorTop = findSupportingFloorY(x, z, structures);
    if (floorTop !== null) {
      y = round3(Math.max(groundHeightAt(x, z), floorTop));
    } else {
      y = round3(groundHeightAt(x, z));
    }
  } else if (!snappedToId) {
    y = round3(groundHeightAt(x, z));
  }

  const fail = (
    reason: PlacementValidationResult['reason'],
  ): PlacementValidationResult => ({
    valid: false,
    reason,
    alignedX: x,
    alignedY: y,
    alignedZ: z,
    alignedYaw: yaw,
    snappedToId,
    snappedType,
  });

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return fail('out_of_bounds');
  }

  const footprintRadius = Math.max(0.45, Math.hypot(bp.width * 0.5, bp.depth * 0.5));
  if (Math.hypot(x, z) > PLAYABLE_RADIUS - Math.max(36, footprintRadius + 18)) {
    return fail('out_of_bounds');
  }

  // Water & ocean validation
  const centerGroundY = groundHeightAt(x, z);
  if (centerGroundY <= WATER_LEVEL + 0.35 || isWater(x, z, centerGroundY)) {
    return fail('in_water');
  }
  const hydro = getHydrologyClearance(x, z);
  if (hydro < bp.waterBuffer * 0.65) {
    return fail('near_water');
  }

  // Sample 4 footprint corners for water, slope, and relief using exact Three.js Ry(yaw)
  const hw = bp.width * 0.5;
  const hd = bp.depth * 0.5;
  let minCornerY = centerGroundY;
  let maxCornerY = centerGroundY;

  const corners: ReadonlyArray<readonly [number, number]> = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];

  for (let i = 0; i < corners.length; i++) {
    const worldCorner = localToWorldXZ(corners[i][0], corners[i][1], yaw);
    const wx = x + worldCorner.x;
    const wz = z + worldCorner.z;
    const wy = groundHeightAt(wx, wz);
    if (wy <= WATER_LEVEL + 0.25 || isWater(wx, wz, wy)) {
      return fail('in_water');
    }
    if (wy < minCornerY) minCornerY = wy;
    if (wy > maxCornerY) maxCornerY = wy;
  }

  // Slope & relief checks (relaxed for elevated modular pieces snapped onto floors/walls/roofs/stairs)
  const isElevatedModular =
    Boolean(snappedToId) &&
    (bp.isRoofPiece ||
      bp.isRoofAccessory ||
      bp.isWallPiece ||
      bp.isDoorPiece ||
      bp.isWindowPiece ||
      bp.isFloorPiece ||
      bp.isStairsPiece ||
      bp.isPillarPiece);

  if (!isElevatedModular) {
    const slope = groundSlopeAt(x, z, centerGroundY);
    if (slope > bp.maxSlope) {
      return fail('slope_too_steep');
    }
    if (maxCornerY - minCornerY > bp.maxRelief) {
      return fail('uneven_terrain');
    }
  }

  // Protect villages & village buildings while leaving outskirts open beyond clearance
  for (let i = 0; i < ctx.villages.length; i++) {
    const v = ctx.villages[i];
    const limit = v.clearanceRadius + Math.min(footprintRadius, 3.2);
    const dx = x - v.centerX;
    const dz = z - v.centerZ;
    if (dx * dx + dz * dz < limit * limit) {
      return fail('inside_village_protected');
    }
  }

  // Protect main Oakhollow & approach roads
  if (
    isBlockingOakhollowRoads(
      x,
      z,
      Math.min(footprintRadius, 3.2),
      ctx.oakhollowCenter.x,
      ctx.oakhollowCenter.z,
    )
  ) {
    return fail('blocking_road');
  }

  // Protect important NPC spawn/home anchors
  const npcClearR = Math.min(3.5, footprintRadius + 1.1);
  for (let i = 0; i < ctx.npcSpawns.length; i++) {
    const npc = ctx.npcSpawns[i];
    const dx = x - npc.x;
    const dz = z - npc.z;
    if (dx * dx + dz * dz < npcClearR * npcClearR) {
      return fail('near_npc_spawn');
    }
  }

  // Protect important quest landmarks & exploration cairns/signposts/camps/ruins
  const lmClearR = Math.min(4.2, footprintRadius + 1.8);
  for (let i = 0; i < ctx.landmarks.length; i++) {
    const lm = ctx.landmarks[i];
    if (lm.kind === 'herb' || lm.kind === 'location') continue;
    const radiusPad = lm.kind === 'ruins' || lm.kind === 'mine' || lm.kind === 'cave' ? 9.0 : lmClearR;
    const dx = x - lm.x;
    const dz = z - lm.z;
    if (dx * dx + dz * dz < radiusPad * radiusPad) {
      return fail('near_quest_object');
    }
  }

  // Enforce structural support for roofs & roof/stair trims (cannot float in empty air)
  if (bp.isRoofPiece && !hasRoofStructuralSupport(bp, x, y, z, yaw, structures, snappedToId)) {
    return fail('no_structural_support');
  }

  // Check world colliders (trees, rocks, existing world buildings, other placed buildings)
  const colliders = ctx.queryCollidersNear(x, z);
  const myMinY = y + (bp.isRoofPiece || bp.isWallPiece ? 0.15 : 0.2);
  const myMaxY = y + bp.height - 0.12;
  const checkW = Math.max(0.18, hw - (bp.isStairsPiece ? 0.22 : 0.16));
  const checkD = Math.max(0.18, hd - (bp.isStairsPiece ? 0.22 : 0.16));

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.kind === 'box') {
      if (bp.allowOnFloor && (c.walkableTop || c.tag === 'floor' || c.tag === 'roof')) {
        continue;
      }
      if (bp.isRoofPiece && (c.tag === 'wall' || c.tag === 'door')) {
        continue;
      }
      if (
        bp.isRoofAccessory &&
        snappedToId &&
        (c.tag === 'roof' || c.tag === 'wall' || c.tag === 'door' || c.tag === 'floor')
      ) {
        continue;
      }
      if (myMaxY <= c.minY + 0.1 || myMinY >= c.maxY - 0.1) continue;

      const tol = isElevatedModular ? -0.14 : 0.02;
      if (
        boxesOverlap2D(
          x,
          z,
          checkW + tol,
          checkD + tol,
          yaw,
          c.x,
          c.z,
          c.halfW,
          c.halfD,
          c.yaw,
        )
      ) {
        return fail('colliding_structure');
      }
    } else if (c.kind === 'cylinder') {
      if (myMaxY <= c.minY + 0.1 || myMinY >= c.maxY - 0.1) continue;
      const distSq = (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z);
      const minD = c.radius + Math.max(0.25, Math.min(hw, hd) - 0.1);
      if (distSq < minD * minD) {
        return fail('colliding_structure');
      }
    }
  }

  // Prevent overlapping same-layer roofs/floors/stairs and duplicate placements at same spot
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    const dx = x - st.x;
    const dy = y - st.y;
    const dz = z - st.z;
    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;

    const restingOnFloorTop =
      Boolean(stBp.isFloorPiece) && Math.abs(y - (st.y + stBp.height)) <= 0.08;
    if (!restingOnFloorTop && dx * dx + dy * dy + dz * dz < 0.25 * 0.25) {
      if (!bp.isRoofAccessory || !stBp.isRoofAccessory || st.blueprintId === bp.id) {
        return fail('colliding_structure');
      }
    }

    const stMinY = st.y + 0.08;
    const stMaxY = st.y + Math.max(0.28, stBp.height) - 0.08;
    const sameRoofLayer =
      Boolean(bp.isRoofPiece && !bp.isRoofAccessory) &&
      Boolean(stBp.isRoofPiece && !stBp.isRoofAccessory) &&
      myMinY < stMaxY &&
      myMaxY > stMinY;
    const sameFloorLayer =
      Boolean(bp.isFloorPiece) && Boolean(stBp.isFloorPiece) && Math.abs(dy) < 0.35;
    const sameStairLayer =
      Boolean(bp.isStairsPiece) &&
      Boolean(stBp.isStairsPiece) &&
      myMinY < stMaxY &&
      myMaxY > stMinY;

    if (sameRoofLayer || sameFloorLayer || sameStairLayer) {
      if (
        boxesOverlap2D(
          x,
          z,
          Math.max(0.2, hw - 0.24),
          Math.max(0.2, hd - 0.24),
          yaw,
          st.x,
          st.z,
          Math.max(0.2, stBp.width * 0.5 - 0.24),
          Math.max(0.2, stBp.depth * 0.5 - 0.24),
          st.yaw,
        )
      ) {
        return fail('colliding_structure');
      }
    }
  }

  // Prevent burying the player directly inside solid box during placement of solid props/blocks
  if (
    ctx.playerPos &&
    !bp.isFloorPiece &&
    !bp.isRoofPiece &&
    !bp.isRoofAccessory &&
    !bp.isStairsPiece &&
    !bp.isFarmPlot
  ) {
    const localP = worldToLocalXZ(ctx.playerPos.x - x, ctx.playerPos.z - z, yaw);
    const pFootR = 0.25;
    if (
      !bp.isHouse &&
      Math.abs(localP.x) < Math.max(0.3, hw - 0.15) + pFootR &&
      Math.abs(localP.z) < Math.max(0.3, hd - 0.15) + pFootR
    ) {
      if (ctx.playerPos.y < y + bp.height && ctx.playerPos.y + 1.7 > y) {
        return fail('colliding_structure');
      }
    }
  }

  return {
    valid: true,
    reason: 'valid',
    alignedX: x,
    alignedY: y,
    alignedZ: z,
    alignedYaw: yaw,
    snappedToId,
    snappedType,
  };
}
