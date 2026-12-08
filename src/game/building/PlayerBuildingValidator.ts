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
import {
  BUILDING_GRID_CELL_SIZE,
  BUILDING_WALL_HEIGHT,
  type BuildingBlueprint,
  type PlacementValidationResult,
  type PlayerBuiltStructure,
  type SnapAnchorType,
} from './buildingTypes';
import {
  boxesOverlap2D,
  doesStructurePairConflict,
  getBlueprintCollisionCategory,
  getBlueprintGridSize,
  getBlueprintStructuralDimensions,
  getOccupiedWorldCells,
  getRotatedGridSpan,
  localToWorldXZ,
  normalizeYaw,
  round3,
  worldToLocalXZ,
} from './buildingFootprint';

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

/**
 * Aligns a wall/pillar-derived floor or roof center onto the nearest aligned
 * foundation/floor 3.6m grid lattice (removing the 1.72 vs 1.80 -> 0.16m drift
 * between outer wall thickness offsets and true cell centers).
 */
function alignToFloorLattice(
  wx: number,
  wz: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
): { x: number; z: number } {
  let bestX = wx;
  let bestZ = wz;
  let bestDistSq = 0.28 * 0.28;

  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;
    const cat = getBlueprintCollisionCategory(stBp);
    if (cat !== 'foundation' && cat !== 'floor') continue;

    const dx = wx - st.x;
    const dz = wz - st.z;
    if (dx * dx + dz * dz > 16 * 16) continue;

    const local = worldToLocalXZ(dx, dz, st.yaw);
    const snappedLocalX =
      Math.round(local.x / BUILDING_GRID_CELL_SIZE) * BUILDING_GRID_CELL_SIZE;
    const snappedLocalZ =
      Math.round(local.z / BUILDING_GRID_CELL_SIZE) * BUILDING_GRID_CELL_SIZE;
    const errSq =
      (local.x - snappedLocalX) * (local.x - snappedLocalX) +
      (local.z - snappedLocalZ) * (local.z - snappedLocalZ);

    if (errSq < bestDistSq) {
      bestDistSq = errSq;
      const world = localToWorldXZ(snappedLocalX, snappedLocalZ, st.yaw);
      bestX = st.x + world.x;
      bestZ = st.z + world.z;
    }
  }

  return { x: round3(bestX), z: round3(bestZ) };
}

function isOccupiedAnchorSlot(
  bp: BuildingBlueprint,
  wx: number,
  wy: number,
  wz: number,
  yaw: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
): boolean {
  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;
    if (doesStructurePairConflict(bp, wx, wy, wz, yaw, stBp, st)) {
      return true;
    }
  }
  return false;
}

function countMultiCellSupportScore(
  bp: BuildingBlueprint,
  wx: number,
  wy: number,
  wz: number,
  yaw: number,
  nearbyStructures: ReadonlyArray<PlayerBuiltStructure>,
): number {
  const { gridWidth, gridDepth } = getBlueprintGridSize(bp);
  const cells = getOccupiedWorldCells(wx, wz, gridWidth, gridDepth, yaw);
  const cellR = BUILDING_GRID_CELL_SIZE * 0.62;
  let score = 0;

  for (let c = 0; c < cells.length; c++) {
    const cell = cells[c];
    let hasBase = false;
    let hasVerticalSupport = false;
    for (let i = 0; i < nearbyStructures.length; i++) {
      const st = nearbyStructures[i];
      const stBp = getBlueprintById(st.blueprintId);
      if (!stBp) continue;
      const cat = getBlueprintCollisionCategory(stBp);
      const dx = Math.abs(st.x - cell.cx);
      const dz = Math.abs(st.z - cell.cz);
      if (dx > cellR || dz > cellR) continue;

      if (cat === 'wall' || cat === 'pillar') {
        const dim = getBlueprintStructuralDimensions(stBp, st.scale);
        if (Math.abs(wy - (st.y + dim.height)) <= 0.65) {
          hasVerticalSupport = true;
        }
      } else if (cat === 'foundation' || cat === 'floor') {
        const dim = getBlueprintStructuralDimensions(stBp, st.scale);
        const fTop = st.y + dim.height;
        if (Math.abs(wy - fTop) <= 0.65 || Math.abs(wy - (fTop + BUILDING_WALL_HEIGHT)) <= 0.75) {
          hasBase = true;
        }
      }
    }
    if (hasVerticalSupport) score += 2.2;
    else if (hasBase) score += 1.0;
  }

  return score;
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

  const { gridWidth, gridDepth } = getBlueprintGridSize(bp);
  const isMultiCell = gridWidth > 1 || gridDepth > 1;
  const isMainRoof = Boolean(bp.isRoofPiece && !bp.isRoofAccessory);

  const maxSnapDist = isMultiCell
    ? 4.8
    : bp.isRoofPiece
      ? 3.8
      : bp.isStairsPiece
        ? 2.9
        : 2.5;
  const maxSnapDistSq = maxSnapDist * maxSnapDist;
  let bestOpenScore = Infinity;
  let bestOpen: SnapCandidate | null = null;
  let bestAnyScore = Infinity;
  let bestAnyHorizDistSq = Infinity;
  let bestAny: SnapCandidate | null = null;

  const playerBaseY = playerPos?.y ?? groundHeightAt(targetX, targetZ);
  const shouldLatticeAlign = Boolean(bp.isRoofPiece || bp.isFloorPiece);
  const seenSynthKeys = new Set<string>();

  const considerCandidate = (
    rawWx: number,
    rawWy: number,
    rawWz: number,
    snapYaw: number,
    snappedToId: string,
    snappedType: SnapAnchorType,
    fromWallOrPillar: boolean,
    extraScoreBias = 0,
  ) => {
    let wx = rawWx;
    let wz = rawWz;
    if (shouldLatticeAlign && fromWallOrPillar) {
      const aligned = alignToFloorLattice(wx, wz, nearbyStructures);
      wx = aligned.x;
      wz = aligned.z;
    }
    const wy = rawWy;

    // Reject underground descending stair/floor anchors
    if (wy < groundHeightAt(wx, wz) - 0.35) return;

    const horizDistSq = (targetX - wx) * (targetX - wx) + (targetZ - wz) * (targetZ - wz);
    if (horizDistSq > maxSnapDistSq) return;

    let score = horizDistSq + extraScoreBias;
    if (isMainRoof) {
      score -= Math.min(4.0, Math.max(0, wy - groundHeightAt(wx, wz))) * 0.22;
      if (isMultiCell) {
        score -= countMultiCellSupportScore(bp, wx, wy, wz, snapYaw, nearbyStructures) * 0.85;
      }
    } else if (bp.isRoofAccessory) {
      score += Math.abs(wy - (playerBaseY + 2.8)) * 0.08;
    } else {
      score += Math.abs(wy - playerBaseY) * 0.14;
    }

    const candidate: SnapCandidate = {
      x: round3(wx),
      y: round3(wy),
      z: round3(wz),
      yaw: round3(snapYaw),
      snappedToId,
      snappedType,
    };

    const occupied = isOccupiedAnchorSlot(bp, wx, wy, wz, snapYaw, nearbyStructures);
    if (!occupied && score < bestOpenScore) {
      bestOpenScore = score;
      bestOpen = candidate;
    }
    if (score < bestAnyScore) {
      bestAnyScore = score;
      bestAnyHorizDistSq = horizDistSq;
      bestAny = candidate;
    }
  };

  // 1. Standard blueprint snap anchors
  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const dxCenter = targetX - st.x;
    const dzCenter = targetZ - st.z;
    if (dxCenter * dxCenter + dzCenter * dzCenter > 225) continue;

    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp?.snapAnchors || stBp.snapAnchors.length === 0) continue;
    const stCat = getBlueprintCollisionCategory(stBp);
    const fromWallOrPillar = stCat === 'wall' || stCat === 'pillar';

    for (let a = 0; a < stBp.snapAnchors.length; a++) {
      const anchor = stBp.snapAnchors[a];
      if (!anchor.accepts.includes(bp.snapType)) continue;

      const offset = localToWorldXZ(anchor.localX, anchor.localZ, st.yaw);
      const wx = st.x + offset.x;
      const wz = st.z + offset.z;
      const wy = st.y + anchor.localY;

      const snapYaw =
        anchor.yawOffset !== undefined
          ? normalizeYaw(st.yaw + anchor.yawOffset)
          : normalizeYaw(
              Math.round((targetYaw - st.yaw) / (Math.PI * 0.5)) * (Math.PI * 0.5) + st.yaw,
            );

      considerCandidate(
        wx,
        wy,
        wz,
        snapYaw,
        st.id,
        anchor.anchorType,
        fromWallOrPillar,
      );

      // For 2x1 end pieces snapping against a wall-top roof_edge or end beam
      if (bp.id === 'large-roof-end-2x2' && anchor.anchorType === 'roof' && fromWallOrPillar) {
        const edgeYaw = normalizeYaw(st.yaw);
        const tangent = localToWorldXZ(BUILDING_GRID_CELL_SIZE * 0.5, 0, edgeYaw);
        for (const sign of [-1, 1]) {
          considerCandidate(
            st.x + tangent.x * sign,
            st.y + getBlueprintStructuralDimensions(stBp, st.scale).height,
            st.z + tangent.z * sign,
            edgeYaw,
            st.id,
            'roof_edge',
            true,
            0.35,
          );
        }
      }
    }
  }

  // 2. Synthesized multi-cell (2x2 / 1x2 / 2x1) center candidates from nearby bays & walls
  if (isMainRoof && isMultiCell) {
    const halfCell = BUILDING_GRID_CELL_SIZE * 0.5;
    for (let i = 0; i < nearbyStructures.length; i++) {
      const st = nearbyStructures[i];
      const dxCenter = targetX - st.x;
      const dzCenter = targetZ - st.z;
      if (dxCenter * dxCenter + dzCenter * dzCenter > 225) continue;

      const stBp = getBlueprintById(st.blueprintId);
      if (!stBp) continue;
      const stCat = getBlueprintCollisionCategory(stBp);
      const stDim = getBlueprintStructuralDimensions(stBp, st.scale);

      const baySeeds: Array<{
        bx: number;
        by: number;
        bz: number;
        baseYaw: number;
        fromWall: boolean;
      }> = [];

      if (stCat === 'wall' || stCat === 'pillar') {
        const bayY = st.y + stDim.height;
        if (stCat === 'wall') {
          for (const side of [-halfCell, halfCell]) {
            const p = localToWorldXZ(0, side, st.yaw);
            const aligned = alignToFloorLattice(st.x + p.x, st.z + p.z, nearbyStructures);
            baySeeds.push({ bx: aligned.x, by: bayY, bz: aligned.z, baseYaw: st.yaw, fromWall: true });
          }
        } else {
          for (const sx of [-halfCell, halfCell]) {
            for (const sz of [-halfCell, halfCell]) {
              const p = localToWorldXZ(sx, sz, st.yaw);
              const aligned = alignToFloorLattice(st.x + p.x, st.z + p.z, nearbyStructures);
              baySeeds.push({ bx: aligned.x, by: bayY, bz: aligned.z, baseYaw: st.yaw, fromWall: true });
            }
          }
        }
      } else if (stCat === 'foundation' || stCat === 'floor') {
        const deckY = st.y + stDim.height;
        baySeeds.push({ bx: st.x, by: deckY, bz: st.z, baseYaw: st.yaw, fromWall: false });
        baySeeds.push({
          bx: st.x,
          by: deckY + BUILDING_WALL_HEIGHT,
          bz: st.z,
          baseYaw: st.yaw,
          fromWall: false,
        });
      } else if (stCat === 'roof' && stBp.id !== bp.id) {
        baySeeds.push({ bx: st.x, by: st.y, bz: st.z, baseYaw: st.yaw, fromWall: false });
      }

      for (let s = 0; s < baySeeds.length; s++) {
        const seed = baySeeds[s];
        const snapYaw = normalizeYaw(
          Math.round((targetYaw - seed.baseYaw) / (Math.PI * 0.5)) * (Math.PI * 0.5) +
            seed.baseYaw,
        );

        const shiftOffsets: Array<[number, number]> =
          gridWidth === 2 && gridDepth === 2
            ? [
                [-halfCell, -halfCell],
                [halfCell, -halfCell],
                [-halfCell, halfCell],
                [halfCell, halfCell],
              ]
            : gridWidth === 1 && gridDepth === 2
              ? [
                  [0, -halfCell],
                  [0, halfCell],
                ]
              : [
                  [-halfCell, 0],
                  [halfCell, 0],
                ];

        for (let k = 0; k < shiftOffsets.length; k++) {
          const [ox, oz] = shiftOffsets[k];
          const wShift = localToWorldXZ(ox, oz, snapYaw);
          const wx = round3(seed.bx + wShift.x);
          const wy = round3(seed.by);
          const wz = round3(seed.bz + wShift.z);
          const synthKey = `${Math.round(wx * 5)}:${Math.round(wy * 5)}:${Math.round(wz * 5)}:${Math.round(snapYaw * 10)}`;
          if (seenSynthKeys.has(synthKey)) continue;
          seenSynthKeys.add(synthKey);

          considerCandidate(wx, wy, wz, snapYaw, st.id, 'roof', false, -0.15);
        }
      }
    }
  }

  if (bestOpen) {
    return bestOpen;
  }
  // Only fall back to an occupied slot when directly aiming at that exact slot center (<0.75m),
  // otherwise let valid free/adjacent placement evaluate without false snap sabotage.
  if (bestAny && bestAnyHorizDistSq < 0.75 * 0.75) {
    return bestAny;
  }
  return null;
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
    if (!bp) continue;
    const isWalkableRoof = bp.id === 'wood-flat-roof' || bp.id === 'stone-flat-roof';
    if (!bp.isFloorPiece && !bp.isHouse && !isWalkableRoof) continue;

    const dim = getBlueprintStructuralDimensions(bp, st.scale);
    const local = worldToLocalXZ(x - st.x, z - st.z, st.yaw);
    const halfW = dim.width * 0.5 - 0.12;
    const halfD = dim.depth * 0.5 - 0.12;
    if (Math.abs(local.x) <= halfW && Math.abs(local.z) <= halfD) {
      const topY = st.y + (bp.isHouse ? 0.42 : dim.height);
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

  const dim = getBlueprintStructuralDimensions(bp);
  const hw = dim.width * 0.5;
  const hd = dim.depth * 0.5;
  const cat = getBlueprintCollisionCategory(bp);

  for (let i = 0; i < nearbyStructures.length; i++) {
    const st = nearbyStructures[i];
    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;
    const stDim = getBlueprintStructuralDimensions(stBp, st.scale);
    const stCat = getBlueprintCollisionCategory(stBp);
    const stHW = stDim.width * 0.5;
    const stHD = stDim.depth * 0.5;

    if (cat === 'roof_accessory') {
      const dXZ = Math.hypot(x - st.x, z - st.z);
      if (
        dXZ <= Math.max(dim.width, dim.depth) * 0.7 + Math.max(stDim.width, stDim.depth) * 0.7 + 1.2 &&
        Math.abs(y - st.y) <= Math.max(stDim.height, dim.height) + 2.2 &&
        (stCat === 'roof' ||
          stCat === 'roof_accessory' ||
          stCat === 'wall' ||
          stCat === 'pillar' ||
          stCat === 'stairs' ||
          stCat === 'floor' ||
          stCat === 'foundation')
      ) {
        return true;
      }
      continue;
    }

    // Walls, doors, windows, pillars, and roof beams supporting roof edges/corners underneath
    if (stCat === 'wall' || stCat === 'pillar' || stBp.id === 'roof-beam') {
      const stTop = st.y + stDim.height;
      if (Math.abs(y - stTop) <= 0.68) {
        if (
          boxesOverlap2D(
            x,
            z,
            hw + 0.45,
            hd + 0.45,
            yaw,
            st.x,
            st.z,
            stHW + 0.25,
            stHD + 0.25,
            st.yaw,
          )
        ) {
          return true;
        }
      }
    }

    // Floors / foundations directly supporting roof at ground/upper deck level
    if (stCat === 'floor' || stCat === 'foundation') {
      const stTop = st.y + stDim.height;
      if (Math.abs(y - stTop) <= 0.65) {
        if (
          boxesOverlap2D(
            x,
            z,
            hw + 0.2,
            hd + 0.2,
            yaw,
            st.x,
            st.z,
            stHW + 0.2,
            stHD + 0.2,
            st.yaw,
          )
        ) {
          return true;
        }
      }
    }

    // Connected non-accessory roof modules sharing an edge or ridge seam
    if (stCat === 'roof') {
      const sameElev = Math.abs(y - st.y) <= Math.max(dim.height, stDim.height) + 0.3;
      const flatTop =
        (stBp.id === 'wood-flat-roof' || stBp.id === 'stone-flat-roof') &&
        Math.abs(y - (st.y + stDim.height)) <= 0.65;
      if (sameElev || flatTop) {
        if (
          boxesOverlap2D(
            x,
            z,
            hw + 0.42,
            hd + 0.42,
            yaw,
            st.x,
            st.z,
            stHW + 0.42,
            stHD + 0.42,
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

function isStructureConnected(
  bp: BuildingBlueprint,
  x: number,
  y: number,
  z: number,
  yaw: number,
  stBp: BuildingBlueprint,
  st: PlayerBuiltStructure,
): boolean {
  const dim = getBlueprintStructuralDimensions(bp);
  const stDim = getBlueprintStructuralDimensions(stBp, st.scale);
  if (y > st.y + stDim.height + 1.2 || y + dim.height < st.y - 1.2) {
    return false;
  }
  return boxesOverlap2D(
    x,
    z,
    dim.width * 0.5 + 0.38,
    dim.depth * 0.5 + 0.38,
    yaw,
    st.x,
    st.z,
    stDim.width * 0.5 + 0.38,
    stDim.depth * 0.5 + 0.38,
    st.yaw,
  );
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
    ? ctx.queryStructuresNear(rawX, rawZ, 28)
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

  const { gridWidth, gridDepth } = getBlueprintGridSize(bp);
  const rotatedSpan = getRotatedGridSpan(gridWidth, gridDepth, yaw);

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
    footprintCols: rotatedSpan.cols,
    footprintRows: rotatedSpan.rows,
  });

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return fail('out_of_bounds');
  }

  const structDim = getBlueprintStructuralDimensions(bp);
  const hw = structDim.width * 0.5;
  const hd = structDim.depth * 0.5;
  const footprintRadius = Math.max(0.45, Math.hypot(hw, hd));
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

  // Sample 4 structural footprint corners for water, slope, and relief using exact Three.js Ry(yaw)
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
    Boolean(
      bp.isRoofPiece ||
        bp.isRoofAccessory ||
        bp.isWallPiece ||
        bp.isDoorPiece ||
        bp.isWindowPiece ||
        bp.isFloorPiece ||
        bp.isStairsPiece ||
        bp.isPillarPiece,
    );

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

  // Check world environment colliders (trees, rocks, NPC village houses; player-built colliders are checked below via footprint compatibility)
  const colliders = ctx.queryCollidersNear(x, z);
  const myMinY = y + (bp.isRoofPiece || bp.isWallPiece ? 0.15 : 0.2);
  const myMaxY = y + structDim.height - 0.12;
  const checkW = Math.max(0.18, hw - (bp.isStairsPiece ? 0.22 : 0.16));
  const checkD = Math.max(0.18, hd - (bp.isStairsPiece ? 0.22 : 0.16));

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.kind === 'box') {
      if (c.structureId) {
        // Player-built structures are evaluated with structural-category & multi-cell footprint rules below
        continue;
      }
      if (bp.allowOnFloor && (c.walkableTop || c.tag === 'floor')) {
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

  // Check compatibility & structural connections against player-built structures
  const structuralConnections: string[] = [];
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    const stBp = getBlueprintById(st.blueprintId);
    if (!stBp) continue;

    if (doesStructurePairConflict(bp, x, y, z, yaw, stBp, st)) {
      return fail('colliding_structure');
    }

    if (isStructureConnected(bp, x, y, z, yaw, stBp, st)) {
      structuralConnections.push(st.id);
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
      if (ctx.playerPos.y < y + structDim.height && ctx.playerPos.y + 1.7 > y) {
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
    footprintCols: rotatedSpan.cols,
    footprintRows: rotatedSpan.rows,
    ...(structuralConnections.length > 0 ? { structuralConnections } : {}),
  };
}
