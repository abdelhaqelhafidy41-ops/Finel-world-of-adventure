import {
  BUILDING_GRID_CELL_SIZE,
  type BuildingBlueprint,
  type BuildingCollisionCategory,
  type PlayerBuiltStructure,
  type RoofAssemblyRole,
} from './buildingTypes';

export interface OccupiedGridCell {
  cx: number;
  cz: number;
}

export function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function normalizeYaw(yaw: number): number {
  return Math.atan2(Math.sin(yaw), Math.cos(yaw));
}

/** Matches Three.js Object3D rotation.set(0, yaw, 0) */
export function localToWorldXZ(lx: number, lz: number, yaw: number): { x: number; z: number } {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: lx * cos + lz * sin,
    z: -lx * sin + lz * cos,
  };
}

/** Inverse of Three.js rotation.set(0, yaw, 0) */
export function worldToLocalXZ(dx: number, dz: number, yaw: number): { x: number; z: number } {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

export function boxesOverlap2D(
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

export function getBlueprintGridSize(bp: BuildingBlueprint): {
  gridWidth: number;
  gridDepth: number;
} {
  const gw =
    typeof bp.gridWidth === 'number' && Number.isFinite(bp.gridWidth) && bp.gridWidth >= 1
      ? Math.round(bp.gridWidth)
      : Math.max(1, Math.round((bp.structuralWidth ?? bp.width) / BUILDING_GRID_CELL_SIZE));
  const gd =
    typeof bp.gridDepth === 'number' && Number.isFinite(bp.gridDepth) && bp.gridDepth >= 1
      ? Math.round(bp.gridDepth)
      : Math.max(1, Math.round((bp.structuralDepth ?? bp.depth) / BUILDING_GRID_CELL_SIZE));
  return { gridWidth: gw, gridDepth: gd };
}

export function getRotatedGridSpan(
  gridWidth: number,
  gridDepth: number,
  yaw: number,
): { cols: number; rows: number } {
  const quarterSwapped = Math.abs(Math.sin(yaw)) > Math.SQRT1_2;
  return quarterSwapped
    ? { cols: gridDepth, rows: gridWidth }
    : { cols: gridWidth, rows: gridDepth };
}

export function getBlueprintStructuralDimensions(
  bp: BuildingBlueprint,
  scale?: { x?: number; y?: number; z?: number },
): { width: number; depth: number; height: number; visualOverhang: number } {
  const sx = scale?.x && Number.isFinite(scale.x) && scale.x > 0 ? scale.x : 1;
  const sy = scale?.y && Number.isFinite(scale.y) && scale.y > 0 ? scale.y : 1;
  const sz = scale?.z && Number.isFinite(scale.z) && scale.z > 0 ? scale.z : 1;
  return {
    width: (bp.structuralWidth ?? bp.width) * sx,
    depth: (bp.structuralDepth ?? bp.depth) * sz,
    height: bp.height * sy,
    visualOverhang: (bp.visualOverhang ?? 0) * Math.max(sx, sz),
  };
}

export function getOccupiedCellOffsets(
  gridWidth: number,
  gridDepth: number,
  yaw: number,
  cellSize = BUILDING_GRID_CELL_SIZE,
): OccupiedGridCell[] {
  const cells: OccupiedGridCell[] = [];
  for (let r = 0; r < gridDepth; r++) {
    const lz = (r - (gridDepth - 1) * 0.5) * cellSize;
    for (let c = 0; c < gridWidth; c++) {
      const lx = (c - (gridWidth - 1) * 0.5) * cellSize;
      const world = localToWorldXZ(lx, lz, yaw);
      cells.push({ cx: round3(world.x), cz: round3(world.z) });
    }
  }
  return cells;
}

export function getOccupiedWorldCells(
  x: number,
  z: number,
  gridWidth: number,
  gridDepth: number,
  yaw: number,
  cellSize = BUILDING_GRID_CELL_SIZE,
): OccupiedGridCell[] {
  const offsets = getOccupiedCellOffsets(gridWidth, gridDepth, yaw, cellSize);
  return offsets.map((o) => ({
    cx: round3(x + o.cx),
    cz: round3(z + o.cz),
  }));
}

export function getBlueprintCollisionCategory(
  bp: BuildingBlueprint,
): BuildingCollisionCategory {
  if (bp.collisionCategory) return bp.collisionCategory;
  if (bp.isHouse) return 'house';
  if (bp.snapType === 'foundation') return 'foundation';
  if (bp.isFloorPiece) return 'floor';
  if (bp.isRoofAccessory) return 'roof_accessory';
  if (bp.isRoofPiece) return 'roof';
  if (bp.isWallPiece || bp.isDoorPiece || bp.isWindowPiece || bp.isFencePiece) return 'wall';
  if (bp.isPillarPiece) return 'pillar';
  if (bp.isStairsPiece) return 'stairs';
  if (bp.isFarmPlot) return 'farm';
  if (bp.isDecorative || bp.hasBed || bp.stationType || bp.storageCapacity) return 'furniture';
  return 'prop';
}

export function getRoofAssemblyRole(bp: BuildingBlueprint): RoofAssemblyRole | null {
  if (bp.roofAssemblyRole) return bp.roofAssemblyRole;
  if (bp.isRoofAccessory) return 'accessory';
  if (bp.isRoofPiece) return 'full';
  return null;
}

/**
 * Evaluates whether placing structure A at (ax, ay, az, ayaw) is structurally compatible
 * with an existing structure B, or if they physically conflict (`true` = conflict / collision).
 */
export function doesStructurePairConflict(
  bpA: BuildingBlueprint,
  ax: number,
  ay: number,
  az: number,
  ayaw: number,
  bpB: BuildingBlueprint,
  stB: Pick<PlayerBuiltStructure, 'x' | 'y' | 'z' | 'yaw' | 'scale'>,
): boolean {
  const dimA = getBlueprintStructuralDimensions(bpA);
  const dimB = getBlueprintStructuralDimensions(bpB, stB.scale);
  const catA = getBlueprintCollisionCategory(bpA);
  const catB = getBlueprintCollisionCategory(bpB);

  const aMinY = ay + 0.08;
  const aMaxY = ay + Math.max(0.24, dimA.height) - 0.08;
  const bMinY = stB.y + 0.08;
  const bMaxY = stB.y + Math.max(0.24, dimB.height) - 0.08;

  const sameSpotSq =
    (ax - stB.x) * (ax - stB.x) +
    (ay - stB.y) * (ay - stB.y) +
    (az - stB.z) * (az - stB.z);

  const restingOnTopOfB =
    (catB === 'foundation' || catB === 'floor' || catB === 'house' || bpB.id === 'wood-flat-roof' || bpB.id === 'stone-flat-roof') &&
    Math.abs(ay - (stB.y + (bpB.isHouse ? 0.42 : dimB.height))) <= 0.22;

  // Duplicate center check (except intentionally resting atop a floor/foundation/flat roof)
  if (!restingOnTopOfB && sameSpotSq < 0.28 * 0.28) {
    // Allow complementary non-identical roof accessories at same elevation only if different ids/roles
    const roleA = getRoofAssemblyRole(bpA);
    const roleB = getRoofAssemblyRole(bpB);
    if (
      catA === 'roof_accessory' &&
      catB === 'roof_accessory' &&
      bpA.id !== bpB.id &&
      roleA !== roleB
    ) {
      return false;
    }
    return true;
  }

  // No vertical overlap -> compatible (walls under roofs, multi-story walls, roofs above walls/floors)
  if (aMaxY <= bMinY + 0.06 || aMinY >= bMaxY - 0.06) {
    return false;
  }

  const hwA = dimA.width * 0.5;
  const hdA = dimA.depth * 0.5;
  const hwB = dimB.width * 0.5;
  const hdB = dimB.depth * 0.5;

  // 1. Roof Accessories (ridges, gable ends, eaves edges, beams, overhangs, trims)
  if (catA === 'roof_accessory') {
    // Accessories cleanly attach to walls, pillars, floors, foundations, doors, windows, and roofs
    if (
      catB === 'wall' ||
      catB === 'pillar' ||
      catB === 'floor' ||
      catB === 'foundation' ||
      catB === 'roof'
    ) {
      return false;
    }
    if (catB === 'roof_accessory') {
      const roleA = getRoofAssemblyRole(bpA);
      const roleB = getRoofAssemblyRole(bpB);
      // Complementary roles (e.g. ridge + end gable) can meet cleanly at gable peaks/corners
      if (roleA && roleB && roleA !== roleB) {
        return false;
      }
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.15, hwA - 0.2),
        Math.max(0.15, hdA - 0.2),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.15, hwB - 0.2),
        Math.max(0.15, hdB - 0.2),
        stB.yaw,
      );
    }
  }

  // Symmetrical rule: placing a structural piece against a compatible existing roof accessory
  if (catB === 'roof_accessory') {
    if (
      catA === 'roof' ||
      catA === 'wall' ||
      catA === 'pillar' ||
      catA === 'floor' ||
      catA === 'foundation'
    ) {
      return false;
    }
  }

  // 2. Main Roofs
  if (catA === 'roof') {
    // Roofs are compatible with supporting walls, pillars, floors, and foundations at wall-top/eaves level
    if (catB === 'wall' || catB === 'pillar') {
      const wallTop = stB.y + dimB.height;
      if (ay >= wallTop - 0.65) {
        return false;
      }
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.2, hwA - 0.22),
        Math.max(0.2, hdA - 0.22),
        ayaw,
        stB.x,
        stB.z,
        hwB,
        hdB,
        stB.yaw,
      );
    }
    if (catB === 'floor' || catB === 'foundation') {
      const floorTop = stB.y + dimB.height;
      if (ay >= floorTop - 0.22) {
        return false;
      }
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.2, hwA - 0.22),
        Math.max(0.2, hdA - 0.22),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.2, hwB - 0.22),
        Math.max(0.2, hdB - 0.22),
        stB.yaw,
      );
    }
    if (catB === 'roof') {
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.2, hwA - 0.24),
        Math.max(0.2, hdA - 0.24),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.2, hwB - 0.24),
        Math.max(0.2, hdB - 0.24),
        stB.yaw,
      );
    }
  }

  // 3. Walls / Doors / Windows / Fences
  if (catA === 'wall') {
    if (catB === 'floor' || catB === 'foundation') {
      // Resting atop or bordering floor/foundation slab is allowed
      return ay < stB.y + dimB.height - 0.22;
    }
    if (catB === 'roof') {
      const wallTop = ay + dimA.height;
      if (wallTop <= stB.y + 0.65) {
        return false;
      }
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.15, hwA - 0.12),
        Math.max(0.08, hdA),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.2, hwB - 0.22),
        Math.max(0.2, hdB - 0.22),
        stB.yaw,
      );
    }
    if (catB === 'pillar') {
      // Corner / end pillars can cleanly sit at wall endpoints (|local.x| >= 1.35)
      const localP = worldToLocalXZ(stB.x - ax, stB.z - az, ayaw);
      if (Math.abs(localP.x) >= Math.max(0.9, hwA - 0.45)) {
        return false;
      }
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.15, hwA - 0.2),
        Math.max(0.15, hdA - 0.05),
        ayaw,
        stB.x,
        stB.z,
        hwB,
        hdB,
        stB.yaw,
      );
    }
    if (catB === 'wall') {
      // Perpendicular corner/T-junction walls meet at endpoints without conflicting
      const dirDot = Math.abs(Math.cos(ayaw - stB.yaw));
      if (dirDot < 0.35) {
        const localOther = worldToLocalXZ(stB.x - ax, stB.z - az, ayaw);
        const localSelf = worldToLocalXZ(ax - stB.x, az - stB.z, stB.yaw);
        const isCornerOrTee =
          Math.abs(localOther.x) >= Math.max(0.95, hwA - 0.48) ||
          Math.abs(localSelf.x) >= Math.max(0.95, hwB - 0.48);
        if (isCornerOrTee) {
          return false;
        }
      }
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.18, hwA - 0.22),
        Math.max(0.1, hdA - 0.04),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.18, hwB - 0.22),
        Math.max(0.1, hdB - 0.04),
        stB.yaw,
      );
    }
  }

  // 4. Pillars
  if (catA === 'pillar') {
    if (catB === 'floor' || catB === 'foundation') {
      return ay < stB.y + dimB.height - 0.22;
    }
    if (catB === 'wall') {
      const localP = worldToLocalXZ(ax - stB.x, az - stB.z, stB.yaw);
      if (Math.abs(localP.x) >= Math.max(0.9, hwB - 0.45)) {
        return false;
      }
    }
    if (catB === 'roof') {
      return ay + dimA.height > stB.y + 0.65;
    }
  }

  // 5. Foundations & Floors
  if (catA === 'foundation' || catA === 'floor') {
    if (catB === 'wall' || catB === 'pillar') {
      // A wall or pillar resting atop or flush at edge of a floor/foundation is compatible
      return ay + dimA.height > stB.y + 0.22 && ay < stB.y + dimB.height - 0.22
        ? Math.hypot(ax - stB.x, az - stB.z) < 1.2
        : false;
    }
    if (catB === 'roof') {
      // Attic/upper floor slab placed at wall top (same Y as roof) vs underneath roof
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.2, hwA - 0.24),
        Math.max(0.2, hdA - 0.24),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.2, hwB - 0.24),
        Math.max(0.2, hdB - 0.24),
        stB.yaw,
      );
    }
    if (catB === 'foundation' || catB === 'floor') {
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.2, hwA - 0.22),
        Math.max(0.2, hdA - 0.22),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.2, hwB - 0.22),
        Math.max(0.2, hdB - 0.22),
        stB.yaw,
      );
    }
  }

  // 6. Stairs
  if (catA === 'stairs' || catB === 'stairs') {
    if (
      (catA === 'stairs' && (catB === 'foundation' || catB === 'floor')) ||
      (catB === 'stairs' && (catA === 'foundation' || catA === 'floor'))
    ) {
      // Stairs rest on foundations/floors cleanly
      return false;
    }
    if (catA === 'stairs' && catB === 'stairs') {
      return boxesOverlap2D(
        ax,
        az,
        Math.max(0.2, hwA - 0.22),
        Math.max(0.2, hdA - 0.22),
        ayaw,
        stB.x,
        stB.z,
        Math.max(0.2, hwB - 0.22),
        Math.max(0.2, hdB - 0.22),
        stB.yaw,
      );
    }
  }

  // 7. Furniture / Props / Stations allowed on floors
  if (bpA.allowOnFloor && (catB === 'foundation' || catB === 'floor' || catB === 'house')) {
    return ay < stB.y + (bpB.isHouse ? 0.42 : dimB.height) - 0.2;
  }
  if (bpB.allowOnFloor && (catA === 'foundation' || catA === 'floor' || catA === 'house')) {
    return stB.y < ay + (bpA.isHouse ? 0.42 : dimA.height) - 0.2;
  }

  // Default solid body check with small assembly seam tolerance
  return boxesOverlap2D(
    ax,
    az,
    Math.max(0.15, hwA - 0.14),
    Math.max(0.15, hdA - 0.14),
    ayaw,
    stB.x,
    stB.z,
    Math.max(0.15, hwB - 0.14),
    Math.max(0.15, hdB - 0.14),
    stB.yaw,
  );
}
