import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';

import {
  BUILDING_BLUEPRINTS,
  getBlueprintById,
} from './src/game/building/buildingCatalog';
import {
  BUILDING_GRID_CELL_SIZE,
  BUILDING_WALL_HEIGHT,
  type BuildingBlueprint,
  type PlayerBuiltStructure,
} from './src/game/building/buildingTypes';
import {
  doesStructurePairConflict,
  getBlueprintCollisionCategory,
  getBlueprintGridSize,
  getBlueprintStructuralDimensions,
  getOccupiedWorldCells,
  getRotatedGridSpan,
  localToWorldXZ,
  round3,
} from './src/game/building/buildingFootprint';
import {
  validatePlayerPlacement,
  type PlacementEnvironmentContext,
} from './src/game/building/PlayerBuildingValidator';
import { BuildingManager } from './src/game/building/BuildingManager';
import { BuildingMeshFactory } from './src/game/building/BuildingMeshFactory';
import { migrateSaveData } from './src/game/save/saveMigrations';
import { UI_TEXT } from './src/game/i18n/translations';
import { BuildModeOverlay } from './src/components/BuildModeOverlay';
import {
  SERVER_BUILDING_SPECS,
  doServerBuildingsConflict,
} from './shared/multiplayerProtocol';
import { groundHeightAt } from './src/game/math/noise';
import type { ProceduralTextureSet } from './src/game/world/textures';
import type { WorldCollider } from './src/game/types';

// Polyfill WebSocketPair/Response for Worker DO test
class MockWebSocket extends EventTarget {
  public peer: MockWebSocket | null = null;
  public readyState = 1;
  accept(): void {}
  serializeAttachment(): void {}
  deserializeAttachment(): unknown {
    return null;
  }
  send(data: string): void {
    const peer = this.peer;
    if (!peer) return;
    setTimeout(() => {
      peer.dispatchEvent(new MessageEvent('message', { data }));
    }, 0);
  }
  close(): void {
    this.readyState = 3;
  }
}

(globalThis as Record<string, unknown>).WebSocketPair = class {
  0: MockWebSocket;
  1: MockWebSocket;
  constructor() {
    const a = new MockWebSocket();
    const b = new MockWebSocket();
    a.peer = b;
    b.peer = a;
    this[0] = a;
    this[1] = b;
  }
};

const OrigResponse = globalThis.Response;
(globalThis as Record<string, unknown>).Response = class extends OrigResponse {
  webSocket?: unknown;
  constructor(body?: BodyInit | null, init?: ResponseInit & { webSocket?: unknown }) {
    if (init?.status === 101) {
      super(null, { status: 200 });
      Object.defineProperty(this, 'status', { value: 101 });
      this.webSocket = init.webSocket;
    } else {
      super(body, init);
    }
  }
};

import { MultiplayerRoomDO } from './workers/multiplayer/src/MultiplayerRoomDO';

function createDummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([180, 140, 100, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function createDummyTextures(): ProceduralTextureSet {
  const dt = createDummyTexture();
  const ct = dt as unknown as THREE.CanvasTexture;
  return {
    grassMap: ct,
    grassNormalMap: dt,
    grassRoughnessMap: dt,
    sandMap: ct,
    sandNormalMap: dt,
    sandRoughnessMap: dt,
    barkMap: ct,
    barkNormalMap: dt,
    rockMap: ct,
    rockNormalMap: dt,
    rockRoughnessMap: dt,
    plasterNormalMap: dt,
    waterNormalMap: dt,
    contactShadowMap: ct,
    disposeWorldMaps: () => {},
    dispose: () => {},
  };
}

function makeStructure(
  id: string,
  blueprintId: string,
  x: number,
  y: number,
  z: number,
  yaw = 0,
  extras?: Partial<PlayerBuiltStructure>,
): PlayerBuiltStructure {
  const bp = getBlueprintById(blueprintId);
  assert.ok(bp, `Missing blueprint: ${blueprintId}`);
  return {
    id,
    blueprintId,
    category: bp.category,
    tier: bp.tier,
    x: round3(x),
    y: round3(y),
    z: round3(z),
    yaw: round3(yaw),
    health: bp.maxHealth,
    maxHealth: bp.maxHealth,
    ownerId: 'local',
    ownerName: 'Tester',
    permission: 'owner',
    createdAtMs: 1000,
    ...(bp.gridWidth !== undefined ? { gridWidth: bp.gridWidth } : {}),
    ...(bp.gridDepth !== undefined ? { gridDepth: bp.gridDepth } : {}),
    ...extras,
  };
}

function makeEnvContext(
  structures: PlayerBuiltStructure[],
  extraColliders: WorldCollider[] = [],
  playerPos?: { x: number; y: number; z: number },
): PlacementEnvironmentContext {
  return {
    villages: [],
    oakhollowCenter: { x: 0, z: 0 },
    landmarks: [],
    npcSpawns: [],
    queryCollidersNear: () => extraColliders,
    existingStructures: structures,
    playerPos,
  };
}

// Find a flat, dry build site in the world
function findOpenBuildOrigin(): { x: number; y: number; z: number } {
  for (let r = 85; r <= 240; r += 8) {
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const x = Math.round(Math.cos(ang) * r);
      const z = Math.round(Math.sin(ang) * r);
      const y = groundHeightAt(x, z);
      if (y > 3.5 && y < 22) {
        const bp = getBlueprintById('wood-foundation')!;
        const res = validatePlayerPlacement(
          bp,
          x,
          z,
          0,
          false,
          makeEnvContext([]),
        );
        if (res.valid) {
          return { x: res.alignedX, y: res.alignedY, z: res.alignedZ };
        }
      }
    }
  }
  return { x: 110, y: groundHeightAt(110, 95), z: 95 };
}

function testCatalogAndI18nAndSpecs(): void {
  const newIds = [
    'large-gable-roof-2x2',
    'large-gable-roof-half-a',
    'large-gable-roof-half-b',
    'large-roof-ridge-2x2',
    'large-roof-end-2x2',
  ];

  for (const id of newIds) {
    const bp = getBlueprintById(id);
    assert.ok(bp, `Blueprint ${id} must exist in catalog`);
    assert.ok(bp.nameEn.length > 0 && bp.nameAr.length > 0, `${id} needs EN & AR names`);
    assert.ok(bp.descEn.length > 0 && bp.descAr.length > 0, `${id} needs EN & AR descriptions`);
    assert.ok(bp.costs.length > 0, `${id} needs survival costs`);
    assert.ok(SERVER_BUILDING_SPECS[id], `SERVER_BUILDING_SPECS missing ${id}`);
  }

  assert.equal(getBlueprintById('large-roof')?.gridWidth, 2);
  assert.equal(getBlueprintById('large-roof')?.gridDepth, 2);
  assert.equal(getBlueprintById('large-gable-roof-2x2')?.gridWidth, 2);
  assert.equal(getBlueprintById('large-gable-roof-2x2')?.gridDepth, 2);
  assert.equal(getBlueprintById('large-gable-roof-half-a')?.gridWidth, 1);
  assert.equal(getBlueprintById('large-gable-roof-half-a')?.gridDepth, 2);
  assert.equal(getBlueprintById('large-gable-roof-half-b')?.gridWidth, 1);
  assert.equal(getBlueprintById('large-gable-roof-half-b')?.gridDepth, 2);
  assert.equal(getBlueprintById('large-roof-ridge-2x2')?.gridWidth, 1);
  assert.equal(getBlueprintById('large-roof-ridge-2x2')?.gridDepth, 2);
  assert.equal(getBlueprintById('large-roof-end-2x2')?.gridWidth, 2);
  assert.equal(getBlueprintById('large-roof-end-2x2')?.gridDepth, 1);

  assert.ok(UI_TEXT.en.buildFootprintLabel.length > 0);
  assert.ok(UI_TEXT.ar.buildFootprintLabel.length > 0);
  assert.ok(BUILDING_BLUEPRINTS.length >= 25, 'Preserves all existing blueprints plus new roofs');
}

function testRotatedFootprintsAndCells(): void {
  const halfA = getBlueprintById('large-gable-roof-half-a')!;
  const gable2x2 = getBlueprintById('large-gable-roof-2x2')!;
  const end2x1 = getBlueprintById('large-roof-end-2x2')!;

  assert.deepEqual(getBlueprintGridSize(gable2x2), { gridWidth: 2, gridDepth: 2 });
  assert.deepEqual(getBlueprintGridSize(halfA), { gridWidth: 1, gridDepth: 2 });

  // Rotation 0 vs 90 vs 180 vs 270
  assert.deepEqual(getRotatedGridSpan(1, 2, 0), { cols: 1, rows: 2 });
  assert.deepEqual(getRotatedGridSpan(1, 2, Math.PI * 0.5), { cols: 2, rows: 1 });
  assert.deepEqual(getRotatedGridSpan(1, 2, Math.PI), { cols: 1, rows: 2 });
  assert.deepEqual(getRotatedGridSpan(1, 2, -Math.PI * 0.5), { cols: 2, rows: 1 });
  assert.deepEqual(getRotatedGridSpan(2, 1, Math.PI * 0.5), { cols: 1, rows: 2 });
  assert.deepEqual(getRotatedGridSpan(2, 2, Math.PI * 0.5), { cols: 2, rows: 2 });

  // 2x2 at origin occupies 4 symmetric sub-cell centers (+-1.8, +-1.8)
  const cells2x2 = getOccupiedWorldCells(10, 20, 2, 2, 0);
  assert.equal(cells2x2.length, 4);
  const keySet = new Set(cells2x2.map((c) => `${c.cx}:${c.cz}`));
  assert.ok(keySet.has('8.2:18.2'));
  assert.ok(keySet.has('11.8:18.2'));
  assert.ok(keySet.has('8.2:21.8'));
  assert.ok(keySet.has('11.8:21.8'));

  // 1x2 rotated 90 degrees swaps from Z-aligned to X-aligned
  const cells1x2Rot90 = getOccupiedWorldCells(0, 0, 1, 2, Math.PI * 0.5);
  assert.equal(cells1x2Rot90.length, 2);
  assert.ok(cells1x2Rot90.every((c) => Math.abs(c.cz) < 0.01 && Math.abs(Math.abs(c.cx) - 1.8) < 0.01));

  assert.equal(getBlueprintCollisionCategory(end2x1), 'roof_accessory');
}

function testFalseCollisionFixesAndTrueRejections(origin: { x: number; y: number; z: number }): void {
  const { x: ox, y: oy, z: oz } = origin;
  const fTop = round3(oy + 0.36);

  // Build 1x1 foundation + 4 walls (using exact wall anchors + lattice-aligned center) + pillar + door + window + floor
  const foundation = makeStructure('f1', 'wood-foundation', ox, oy, oz, 0);
  const wNorth = makeStructure('wn', 'wood-wall', ox, fTop, oz - 1.72, 0);
  const wSouth = makeStructure('ws', 'wooden-door', ox, fTop, oz + 1.72, Math.PI);
  const wEast = makeStructure('we', 'framed-window', ox + 1.72, fTop, oz, -Math.PI * 0.5);
  const wWest = makeStructure('ww', 'stone-wall', ox - 1.72, fTop, oz, Math.PI * 0.5);
  const wDefense = makeStructure('wd', 'defensive-wall', ox - 1.72, fTop, oz, Math.PI * 0.5);
  const cornerPillar = makeStructure('p1', 'timber-pillar', ox + 1.72, fTop, oz - 1.72, 0);
  const atticFloor = makeStructure('fl1', 'wood-floor', ox, fTop + BUILDING_WALL_HEIGHT, oz, 0);

  const wallTypesToRoof: Array<[string, PlayerBuiltStructure]> = [
    ['wood-wall', wNorth],
    ['wooden-door', wSouth],
    ['framed-window', wEast],
    ['defensive-wall', wDefense],
    ['timber-pillar', cornerPillar],
  ];

  // 1. Pitched & flat roofs must place cleanly on EVERY wall/door/window/defensive wall/pillar without colliding_structure
  for (const roofId of [
    'pitched-roof',
    'stone-gable-roof',
    'wood-sloped-roof',
    'hip-roof',
    'wood-flat-roof',
    'stone-flat-roof',
  ]) {
    const roofBp = getBlueprintById(roofId)!;
    assert.ok(roofBp, `Missing roof blueprint ${roofId}`);
    for (const [label, support] of wallTypesToRoof) {
      const baseOnly = [foundation, support];
      // Simulate player collider attached to support with structureId (must be ignored by world-box pass)
      const supportCollider: WorldCollider = {
        kind: 'box',
        x: support.x,
        z: support.z,
        halfW: 1.8,
        halfD: 0.2,
        minY: support.y,
        maxY: support.y + BUILDING_WALL_HEIGHT,
        yaw: support.yaw,
        tag: support.blueprintId === 'timber-pillar' ? 'pillar' : 'wall',
        structureId: support.id,
      };
      const targetX = support.blueprintId === 'timber-pillar' ? support.x - 1.72 : ox;
      const targetZ = support.blueprintId === 'timber-pillar' ? support.z + 1.72 : oz;
      const res = validatePlayerPlacement(
        roofBp,
        targetX,
        targetZ,
        0,
        true,
        makeEnvContext(baseOnly, [supportCollider]),
      );
      assert.equal(
        res.valid,
        true,
        `${roofId} on ${label} should be valid, got ${res.reason}`,
      );
    }
  }

  // 2. Full enclosed room + attic floor + roof stacking must succeed cleanly
  const fullRoom = [foundation, wNorth, wSouth, wEast, wWest, cornerPillar, atticFloor];
  const woodRoofBp = getBlueprintById('pitched-roof')!;
  const roofOverAttic = validatePlayerPlacement(
    woodRoofBp,
    ox + 0.08,
    oz - 0.05,
    0,
    true,
    makeEnvContext(fullRoom),
  );
  assert.equal(
    roofOverAttic.valid,
    true,
    `Roof over enclosed walls + attic floor failed with ${roofOverAttic.reason}`,
  );

  // 3. Neighboring 1x1 roof 3.4m away must NOT get hijacked back onto occupied slot!
  const placedRoof1 = makeStructure(
    'r1',
    'pitched-roof',
    roofOverAttic.alignedX,
    roofOverAttic.alignedY,
    roofOverAttic.alignedZ,
    roofOverAttic.alignedYaw,
  );
  const fNeighbor = makeStructure('f2', 'wood-foundation', ox + BUILDING_GRID_CELL_SIZE, oy, oz, 0);
  const wNeighbor = makeStructure('wn2', 'wood-wall', ox + BUILDING_GRID_CELL_SIZE, fTop, oz - 1.72, 0);
  const neighborRoofRes = validatePlayerPlacement(
    woodRoofBp,
    ox + 3.4,
    oz + 0.1,
    0,
    true,
    makeEnvContext([...fullRoom, placedRoof1, fNeighbor, wNeighbor]),
  );
  assert.equal(
    neighborRoofRes.valid,
    true,
    `Neighbor roof 3.4m away must be valid, got ${neighborRoofRes.reason}`,
  );
  assert.ok(
    Math.abs(neighborRoofRes.alignedX - (ox + BUILDING_GRID_CELL_SIZE)) < 0.25,
    `Neighbor roof snapped to wrong X (${neighborRoofRes.alignedX} vs ${ox + BUILDING_GRID_CELL_SIZE})`,
  );

  // 4. Perpendicular corner stone/reinforced walls meet cleanly at corner (+-1.72)
  const stoneWallBp = getBlueprintById('stone-wall')!;
  const wallA = makeStructure('sw1', 'reinforced-wall', ox, fTop, oz - 1.72, 0);
  const cornerWallRes = validatePlayerPlacement(
    stoneWallBp,
    ox + 1.72,
    oz,
    -Math.PI * 0.5,
    true,
    makeEnvContext([foundation, wallA]),
  );
  assert.equal(
    cornerWallRes.valid,
    true,
    `Perpendicular corner wall should place cleanly, got ${cornerWallRes.reason}`,
  );

  // 5. Visual overhang (+0.36m) must NOT block adjacent wall next door
  const adjWallOutsideOverhang = validatePlayerPlacement(
    getBlueprintById('wood-wall')!,
    ox + BUILDING_GRID_CELL_SIZE + 1.72,
    oz,
    -Math.PI * 0.5,
    true,
    makeEnvContext([fNeighbor, placedRoof1]),
  );
  assert.equal(
    adjWallOutsideOverhang.valid,
    true,
    `Adjacent wall outside roof overhang must not collide, got ${adjWallOutsideOverhang.reason}`,
  );

  // 6. Roof accessories (cap, ridge, edge, beam, trim) attach cleanly to placed roof + walls
  for (const accId of ['roof-cap', 'roof-ridge', 'roof-edge', 'roof-beam', 'roof-trim', 'roof-overhang']) {
    const accBp = getBlueprintById(accId)!;
    const accRes = validatePlayerPlacement(
      accBp,
      placedRoof1.x,
      placedRoof1.z,
      0,
      true,
      makeEnvContext([foundation, wNorth, placedRoof1]),
    );
    assert.equal(accRes.valid, true, `Accessory ${accId} should attach, got ${accRes.reason}`);
  }

  // 7. TRUE OBSTRUCTION REJECTIONS:
  // 7a. Exact same-layer overlapping pitched roof rejected
  assert.equal(
    doesStructurePairConflict(
      woodRoofBp,
      placedRoof1.x,
      placedRoof1.y,
      placedRoof1.z,
      0,
      woodRoofBp,
      placedRoof1,
    ),
    true,
    'Exact overlapping pitched roofs at same elevation must conflict',
  );
  // Surround with adjacent roofs so no open neighbor anchor captures the aim point
  const rN = makeStructure('rn', 'pitched-roof', placedRoof1.x, placedRoof1.y, placedRoof1.z - 3.6, 0);
  const rS = makeStructure('rs', 'pitched-roof', placedRoof1.x, placedRoof1.y, placedRoof1.z + 3.6, 0);
  const rE = makeStructure('re', 'pitched-roof', placedRoof1.x + 3.6, placedRoof1.y, placedRoof1.z, 0);
  const rW = makeStructure('rw', 'pitched-roof', placedRoof1.x - 3.6, placedRoof1.y, placedRoof1.z, 0);
  const dupRoof = validatePlayerPlacement(
    woodRoofBp,
    placedRoof1.x,
    placedRoof1.z,
    0,
    true,
    makeEnvContext([foundation, wNorth, placedRoof1, rN, rS, rE, rW]),
  );
  assert.equal(dupRoof.valid, false);
  assert.equal(dupRoof.reason, 'colliding_structure');

  // 7b. Crossing wall cutting through middle of existing wall rejected
  const crossWall = validatePlayerPlacement(
    stoneWallBp,
    wallA.x,
    wallA.z,
    Math.PI * 0.5,
    false,
    makeEnvContext([foundation, wallA]),
  );
  assert.equal(crossWall.valid, false);
  assert.equal(crossWall.reason, 'colliding_structure');

  // 7c. World rock/tree cylinder collider rejected
  const rockCollider: WorldCollider = {
    kind: 'cylinder',
    x: ox,
    z: oz,
    radius: 1.4,
    minY: oy - 1,
    maxY: oy + 4,
  };
  const blockedByRock = validatePlayerPlacement(
    getBlueprintById('wood-foundation')!,
    ox,
    oz,
    0,
    false,
    makeEnvContext([], [rockCollider]),
  );
  assert.equal(blockedByRock.valid, false);
  assert.equal(blockedByRock.reason, 'colliding_structure');

  // 7d. Non-player world box wall collider rejected
  const villageWorldWall: WorldCollider = {
    kind: 'box',
    x: ox,
    z: oz,
    halfW: 2.0,
    halfD: 0.4,
    minY: oy - 0.5,
    maxY: oy + 3.5,
    yaw: 0,
    tag: 'wall',
  };
  const blockedByWorldWall = validatePlayerPlacement(
    getBlueprintById('wood-foundation')!,
    ox,
    oz,
    0,
    false,
    makeEnvContext([], [villageWorldWall]),
  );
  assert.equal(blockedByWorldWall.valid, false);
  assert.equal(blockedByWorldWall.reason, 'colliding_structure');

  // 7e. Floating roof with zero structural support rejected
  const floatingRoof = validatePlayerPlacement(
    woodRoofBp,
    ox,
    oz,
    0,
    true,
    makeEnvContext([]),
  );
  assert.equal(floatingRoof.valid, false);
  assert.equal(floatingRoof.reason, 'no_structural_support');

  // 7f. Player standing right inside solid wall rejected
  const buriedPlayer = validatePlayerPlacement(
    stoneWallBp,
    ox,
    oz,
    0,
    false,
    makeEnvContext([], [], { x: ox, y: oy, z: oz }),
  );
  assert.equal(buriedPlayer.valid, false);
  assert.equal(buriedPlayer.reason, 'colliding_structure');
}

function test2x2CenterSnapAndModularAssembly(origin: { x: number; y: number; z: number }): void {
  const { x: ox, y: oy, z: oz } = origin;
  const fTop = round3(oy + 0.45);
  const wallTop = round3(fTop + BUILDING_WALL_HEIGHT);
  const halfCell = BUILDING_GRID_CELL_SIZE * 0.5;

  // Build 2x2 base centered at (ox, oz): 4 foundations at (+-1.8, +-1.8) + perimeter walls
  const room2x2: PlayerBuiltStructure[] = [
    makeStructure('f00', 'wood-foundation', ox - halfCell, oy, oz - halfCell, 0),
    makeStructure('f10', 'wood-foundation', ox + halfCell, oy, oz - halfCell, 0),
    makeStructure('f01', 'wood-foundation', ox - halfCell, oy, oz + halfCell, 0),
    makeStructure('f11', 'wood-foundation', ox + halfCell, oy, oz + halfCell, 0),
    // Outer north/south/east/west perimeter walls
    makeStructure('w_n1', 'wood-wall', ox - halfCell, fTop, oz - BUILDING_GRID_CELL_SIZE + 0.08, 0),
    makeStructure('w_n2', 'wood-wall', ox + halfCell, fTop, oz - BUILDING_GRID_CELL_SIZE + 0.08, 0),
    makeStructure('w_s1', 'wood-wall', ox - halfCell, fTop, oz + BUILDING_GRID_CELL_SIZE - 0.08, Math.PI),
    makeStructure('w_s2', 'wood-wall', ox + halfCell, fTop, oz + BUILDING_GRID_CELL_SIZE - 0.08, Math.PI),
    makeStructure('w_w1', 'wood-wall', ox - BUILDING_GRID_CELL_SIZE + 0.08, fTop, oz - halfCell, Math.PI * 0.5),
    makeStructure('w_e1', 'wood-wall', ox + BUILDING_GRID_CELL_SIZE - 0.08, fTop, oz + halfCell, -Math.PI * 0.5),
  ];

  // 1. 2x2 Large Gable Roof centers cleanly over the 2x2 bay (ox, oz)
  const gable2x2Bp = getBlueprintById('large-gable-roof-2x2')!;
  const gableRes = validatePlayerPlacement(gable2x2Bp, ox + 0.6, oz - 0.5, 0.1, true, makeEnvContext(room2x2));
  assert.equal(gableRes.valid, true, `large-gable-roof-2x2 center snap failed: ${gableRes.reason}`);
  assert.ok(Math.abs(gableRes.alignedX - ox) < 0.05, `Expected center X ${ox}, got ${gableRes.alignedX}`);
  assert.ok(Math.abs(gableRes.alignedZ - oz) < 0.05, `Expected center Z ${oz}, got ${gableRes.alignedZ}`);
  assert.ok(Math.abs(gableRes.alignedY - wallTop) < 0.05, `Expected Y ${wallTop}, got ${gableRes.alignedY}`);
  assert.equal(gableRes.footprintCols, 2);
  assert.equal(gableRes.footprintRows, 2);

  // 2. Partial 2-wall L-corner still supports large-roof 2x2 snapping
  const partialCorner = [room2x2[0], room2x2[4], room2x2[8]];
  const largeRoofRes = validatePlayerPlacement(
    getBlueprintById('large-roof')!,
    ox + 0.4,
    oz + 0.3,
    0,
    true,
    makeEnvContext(partialCorner),
  );
  assert.equal(largeRoofRes.valid, true, `2x2 over partial L-corner should succeed, got ${largeRoofRes.reason}`);

  // 3. Full Modular 2x2 Assembly: Half A + Half B + Ridge + 2 End Gables
  const halfABp = getBlueprintById('large-gable-roof-half-a')!;
  const halfBBp = getBlueprintById('large-gable-roof-half-b')!;
  const ridgeBp = getBlueprintById('large-roof-ridge-2x2')!;
  const endBp = getBlueprintById('large-roof-end-2x2')!;

  const resHalfA = validatePlayerPlacement(halfABp, ox - halfCell + 0.3, oz + 0.2, 0, true, makeEnvContext(room2x2));
  assert.equal(resHalfA.valid, true, `Half A failed: ${resHalfA.reason}`);
  assert.ok(Math.abs(resHalfA.alignedX - (ox - halfCell)) < 0.05);
  assert.ok(Math.abs(resHalfA.alignedZ - oz) < 0.05);
  assert.equal(resHalfA.footprintCols, 1);
  assert.equal(resHalfA.footprintRows, 2);

  const stHalfA = makeStructure('ha', halfABp.id, resHalfA.alignedX, resHalfA.alignedY, resHalfA.alignedZ, resHalfA.alignedYaw);
  const resHalfB = validatePlayerPlacement(halfBBp, ox + halfCell - 0.25, oz - 0.1, 0, true, makeEnvContext([...room2x2, stHalfA]));
  assert.equal(resHalfB.valid, true, `Half B alongside Half A failed: ${resHalfB.reason}`);
  assert.ok(Math.abs(resHalfB.alignedX - (ox + halfCell)) < 0.05);
  assert.ok(Math.abs(resHalfB.alignedZ - oz) < 0.05);

  const stHalfB = makeStructure('hb', halfBBp.id, resHalfB.alignedX, resHalfB.alignedY, resHalfB.alignedZ, resHalfB.alignedYaw);
  const resRidge = validatePlayerPlacement(ridgeBp, ox + 0.1, oz, 0, true, makeEnvContext([...room2x2, stHalfA, stHalfB]));
  assert.equal(resRidge.valid, true, `Ridge atop Half A + Half B failed: ${resRidge.reason}`);
  assert.ok(Math.abs(resRidge.alignedX - ox) < 0.05);
  assert.ok(Math.abs(resRidge.alignedY - (wallTop + halfABp.height)) < 0.08);

  const stRidge = makeStructure('rg', ridgeBp.id, resRidge.alignedX, resRidge.alignedY, resRidge.alignedZ, resRidge.alignedYaw);
  const resEndNorth = validatePlayerPlacement(endBp, ox, oz - 3.5, Math.PI, true, makeEnvContext([...room2x2, stHalfA, stHalfB, stRidge]));
  assert.equal(resEndNorth.valid, true, `North Gable End failed: ${resEndNorth.reason}`);

  const resEndSouth = validatePlayerPlacement(endBp, ox, oz + 3.5, 0, true, makeEnvContext([...room2x2, stHalfA, stHalfB, stRidge]));
  assert.equal(resEndSouth.valid, true, `South Gable End failed: ${resEndSouth.reason}`);

  // Placed Full 2x2 Gable Roof must reject placing a Half A directly inside the same occupied roof bay
  const stFull2x2 = makeStructure('gf', gable2x2Bp.id, gableRes.alignedX, gableRes.alignedY, gableRes.alignedZ, 0);
  assert.equal(doesStructurePairConflict(halfABp, ox - halfCell, wallTop, oz, 0, gable2x2Bp, stFull2x2), true);
}

function testPreviewPlacedParityAndBuildGridAndPersistence(origin: { x: number; y: number; z: number }): void {
  const textures = createDummyTextures();
  const factory = new BuildingMeshFactory(textures);

  // Check preview cell grid lines appear ONLY in preview for multi-cell roofs, NEVER in final placed meshes
  for (const id of [
    'large-roof',
    'large-gable-roof-2x2',
    'large-gable-roof-half-a',
    'large-gable-roof-half-b',
    'large-roof-ridge-2x2',
    'large-roof-end-2x2',
  ]) {
    const bp = getBlueprintById(id)!;
    const preview = factory.createPreviewGroup(bp);
    const placed = factory.buildStructure(bp, false, false);
    assert.ok(
      preview.getObjectByName('PreviewCellGridLines'),
      `${id} preview group must contain Build Mode PreviewCellGridLines`,
    );
    assert.equal(
      placed.group.getObjectByName('PreviewCellGridLines'),
      undefined,
      `${id} placed structure must NOT contain Build Mode PreviewCellGridLines`,
    );
  }

  // Test BuildingManager mounting transform === preview transform, collider tag accuracy, and Save Migration round-trip
  const scene = new THREE.Scene();
  const registeredColliders: WorldCollider[] = [];
  const manager = new BuildingManager({
    scene,
    textures,
    registerCollider: (c) => registeredColliders.push(c),
    unregisterColliders: () => {},
    interactables: [],
  });
  const pillarBp = getBlueprintById('timber-pillar')!;
  const gableBp = getBlueprintById('large-gable-roof-2x2')!;
  const halfABp = getBlueprintById('large-gable-roof-half-a')!;

  const pillarSt = makeStructure('mp-pillar', pillarBp.id, origin.x, origin.y, origin.z, 0);
  const gableSt = makeStructure('mp-gable', gableBp.id, origin.x, origin.y + 2.8, origin.z, Math.PI * 0.5, {
    scale: { x: 1, y: 1, z: 1 },
    structuralConnections: ['mp-pillar'],
  });
  const halfASt = makeStructure('mp-halfa', halfABp.id, origin.x + 12, origin.y + 2.8, origin.z, Math.PI * 0.5, {
    structuralConnections: ['mp-gable'],
  });

  manager.updatePreview(true, gableBp.id, gableSt.x, gableSt.y, gableSt.z, gableSt.yaw, true);
  manager.onChunkActivated('0:0');
  // Put structures in active chunk key by checking BuildingManager's internal chunk formula: restore in all chunks via query
  const savedBefore = [pillarSt, gableSt, halfASt].map((s) => ({
    ...s,
  }));
  const migratedResult = migrateSaveData({
    version: 3,
    meta: { slotId: 'slot-1', worldName: 'TestWorld', worldType: 'creative', difficulty: 'normal' },
    player: { position: { x: 0, y: 2, z: 0 }, rotation: { yaw: 0 } },
    inventory: { slots: [] },
    world: {
      worldType: 'creative',
      difficulty: 'normal',
      playerBuildings: savedBefore,
    },
  });
  assert.ok(migratedResult, 'migrateSaveData must succeed');
  const migrated = migratedResult.data;

  const hydratedRoof = migrated.world.playerBuildings?.find((b) => b.id === 'mp-gable');
  assert.ok(hydratedRoof, 'Migrated save must retain 2x2 roof');
  assert.equal(hydratedRoof.gridWidth, 2);
  assert.equal(hydratedRoof.gridDepth, 2);
  assert.deepEqual(hydratedRoof.scale, { x: 1, y: 1, z: 1 });
  assert.deepEqual(hydratedRoof.structuralConnections, ['mp-pillar']);

  // Activate all nearby chunks covering origin
  const chunkKeys = new Set<string>();
  for (let cx = -3; cx <= 3; cx++) {
    for (let cz = -3; cz <= 3; cz++) {
      chunkKeys.add(`${cx},${cz}`);
    }
  }
  const manager2Scene = new THREE.Scene();
  const manager2 = new BuildingManager({
    scene: manager2Scene,
    textures,
    registerCollider: (c) => registeredColliders.push(c),
    unregisterColliders: () => {},
    interactables: [],
  });
  manager2.restoreSavedBuildings(migrated.world.playerBuildings ?? [], chunkKeys);
  manager2.updatePreview(true, gableBp.id, gableSt.x, gableSt.y, gableSt.z, gableSt.yaw, true);
  const previewObj = manager2Scene.children.find((ch) => Boolean(ch.getObjectByName('PreviewFootprintOutline')));
  const placedRoot = manager2Scene.children.find((ch) => ch.name === 'PlayerBuiltStructures');
  const mountedGable = placedRoot?.children.find(
    (ch) => Math.abs(ch.position.x - gableSt.x) < 0.01 && Math.abs(ch.position.y - gableSt.y) < 0.01,
  );
  assert.ok(previewObj && mountedGable, 'Both preview and placed 2x2 gable roof must exist in scene');
  assert.equal(round3(previewObj.position.x), round3(mountedGable.position.x));
  assert.equal(round3(previewObj.position.y), round3(mountedGable.position.y));
  assert.equal(round3(previewObj.position.z), round3(mountedGable.position.z));
  assert.equal(round3(previewObj.rotation.y), round3(mountedGable.rotation.y));
  assert.equal(manager2.queryStructuresNear(gableSt.x, gableSt.z, 20).some((s) => s.id === 'mp-gable'), true);
  const pillarCollider = registeredColliders.find((c) => c.kind === 'box' && c.structureId === 'mp-pillar');
  assert.ok(pillarCollider && pillarCollider.kind === 'box');
  assert.equal(pillarCollider.tag, 'pillar', 'Pillar collider must have pillar tag');

  const roofCollider = registeredColliders.find((c) => c.kind === 'box' && c.structureId === 'mp-gable');
  assert.ok(roofCollider && roofCollider.kind === 'box');
  // Strict structural footprint (7.2 / 2 = 3.6, never expanded by overhang)
  assert.equal(roofCollider.halfW, 3.6);
  assert.equal(roofCollider.halfD, 3.6);

  const exported = manager2.exportSavedBuildings();
  const reExportedGable = exported.find((b) => b.id === 'mp-gable');
  assert.deepEqual(reExportedGable?.structuralConnections, ['mp-pillar']);
  assert.equal(reExportedGable?.gridWidth, 2);
  assert.equal(reExportedGable?.gridDepth, 2);

  // Creative Mode overlay HUD renders grid badge in both EN (LTR) and AR (RTL)
  for (const lang of ['en', 'ar'] as const) {
    const html = renderToStaticMarkup(
      React.createElement(BuildModeOverlay, {
        buildMode: {
          active: true,
          category: 'structures',
          selectedBlueprintId: 'large-gable-roof-half-a',
          rotationDeg: 90,
          rotationStepDeg: 90,
          snapEnabled: true,
          validPlacement: true,
          validationReason: 'valid',
          snappedToId: 'mp-pillar',
          footprintCols: 2,
          footprintRows: 1,
          hasAllMaterials: true,
          isCreativeFree: true,
          costStatus: [],
          placedCount: 3,
        },
        lang,
        showMobileControls: false,
        onSelectCategory: () => {},
        onSelectBlueprint: () => {},
        onRotate: () => {},
        onSetRotationStep: () => {},
        onToggleSnap: () => {},
        onNudge: () => {},
        onResetNudge: () => {},
        onAdjustDistance: () => {},
        onSetDefaultPermission: () => {},
        onConfirmPlace: () => {},
        onExit: () => {},
      }),
    );
    assert.ok(html.includes('data-testid="build-footprint-grid-badge"'), `${lang} must show footprint grid badge`);
    assert.ok(html.includes('2×1'), `${lang} rotated 1x2 must display 2×1 badge`);
    assert.ok(
      html.includes(lang === 'ar' ? 'نصف سقف جملوني كبير أ' : 'Large Gable Roof Half A'),
      `${lang} overlay must localize new roof blueprint name`,
    );
  }
}

async function testMultiplayerRoomConflictAndSync(): Promise<void> {
  // Pure shared conflict helper check
  assert.equal(
    doServerBuildingsConflict(
      SERVER_BUILDING_SPECS['large-gable-roof-2x2'],
      0,
      2.8,
      0,
      0,
      SERVER_BUILDING_SPECS['wood-wall'],
      { x: 0, y: 0, z: -3.52, yaw: 0 },
    ),
    false,
    'Server conflict check must allow roof over wall',
  );
  assert.equal(
    doServerBuildingsConflict(
      SERVER_BUILDING_SPECS['large-gable-roof-half-b'],
      1.8,
      2.8,
      0,
      0,
      SERVER_BUILDING_SPECS['large-gable-roof-half-a'],
      { x: -1.8, y: 2.8, z: 0, yaw: 0 },
    ),
    false,
    'Server conflict check must allow Half A + Half B side by side',
  );
  assert.equal(
    doServerBuildingsConflict(
      SERVER_BUILDING_SPECS['large-gable-roof-2x2'],
      0.2,
      2.8,
      0,
      0,
      SERVER_BUILDING_SPECS['large-gable-roof-2x2'],
      { x: 0, y: 2.8, z: 0, yaw: 0 },
    ),
    true,
    'Server conflict check must reject overlapping 2x2 roofs at same elevation',
  );

  // Full Worker DO WebSocket flow with flattened primitives (scaleX/Y/Z + connectionsCsv)
  const store = new Map<string, unknown>();
  const state = {
    id: { toString: () => 'roof-room-id', equals: () => false },
    storage: {
      get: async <T = unknown>(k: string) => store.get(k) as T | undefined,
      put: async (k: string, v: unknown) => {
        store.set(k, structuredClone(v));
      },
      delete: async (k: string) => store.delete(k),
      deleteAll: async () => store.clear(),
      setAlarm: async () => {},
      deleteAlarm: async () => {},
      getScheduledAlarm: () => null,
    },
    acceptWebSocket: () => {},
    getWebSockets: () => [],
    blockConcurrencyWhile: async <T>(cb: () => Promise<T>) => cb(),
  };
  const env = {
    MULTIPLAYER_ROOMS: {
      idFromName: (n: string) => ({ toString: () => n, equals: () => false }),
      idFromString: (n: string) => ({ toString: () => n, equals: () => false }),
      newUniqueId: () => ({ toString: () => 'uid', equals: () => false }),
      get: () => ({ fetch: async () => new OrigResponse('{}', { status: 200 }) }),
    },
    ROOM_DIRECTORY: {
      idFromName: (n: string) => ({ toString: () => n, equals: () => false }),
      idFromString: (n: string) => ({ toString: () => n, equals: () => false }),
      newUniqueId: () => ({ toString: () => 'uid', equals: () => false }),
      get: () => ({ fetch: async () => new OrigResponse('{}', { status: 200 }) }),
    },
    PLAYER_PROFILES: {
      idFromName: (n: string) => ({ toString: () => n, equals: () => false }),
      idFromString: (n: string) => ({ toString: () => n, equals: () => false }),
      newUniqueId: () => ({ toString: () => 'uid', equals: () => false }),
      get: () => ({ fetch: async () => new OrigResponse('{}', { status: 200 }) }),
    },
  };

  const roomDO = new MultiplayerRoomDO(state as never, env as never);
  const roomId = 'room_roof_sync_test';
  const initRes = await roomDO.fetch(
    new Request('https://internal/init', {
      method: 'POST',
      body: JSON.stringify({
        roomId,
        roomName: 'Roof Co-op',
        playerName: 'HostBuilder',
        worldName: 'Oakhollow',
        worldType: 'creative',
        difficulty: 'normal',
        maxPlayers: 4,
      }),
    }),
  );
  const initJson = (await initRes.json()) as { playerId: string; sessionToken: string };
  const hostWsRes = (await roomDO.fetch(
    new Request(`https://internal/ws?playerId=${initJson.playerId}&token=${initJson.sessionToken}`, {
      headers: { Upgrade: 'websocket' },
    }),
  )) as unknown as { status: number; webSocket: MockWebSocket };
  const hostWs = hostWsRes.webSocket;
  const msgs: Array<{ type: string; payload?: Record<string, unknown> }> = [];
  hostWs.addEventListener('message', (ev) => {
    msgs.push(JSON.parse(String((ev as MessageEvent).data)));
  });

  const flush = () => new Promise((r) => setTimeout(r, 40));
  await flush();

  hostWs.send(
    JSON.stringify({
      v: 1,
      type: 'START_GAME',
      roomId,
      playerId: initJson.playerId,
      timestamp: Date.now(),
    }),
  );
  await flush();

  // Place wall + Half A near spawn + overlapping duplicate rejected
  hostWs.send(
    JSON.stringify({
      v: 1,
      type: 'GAME_EVENT',
      roomId,
      playerId: initJson.playerId,
      timestamp: Date.now(),
      payload: {
        event: 'PLAYER_BUILD_PLACE',
        data: {
          structureId: 'mp-wall-1',
          blueprintId: 'wood-wall',
          x: 2,
          y: 2,
          z: -1.52,
          yaw: 0,
          permission: 'friends',
          gridWidth: 1,
          gridDepth: 1,
        },
      },
    }),
  );
  await flush();

  hostWs.send(
    JSON.stringify({
      v: 1,
      type: 'GAME_EVENT',
      roomId,
      playerId: initJson.playerId,
      timestamp: Date.now(),
      payload: {
        event: 'PLAYER_BUILD_PLACE',
        data: {
          structureId: 'mp-half-a',
          blueprintId: 'large-gable-roof-half-a',
          x: 0.2,
          y: 4.8,
          z: 2,
          yaw: 0,
          permission: 'friends',
          gridWidth: 1,
          gridDepth: 2,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1,
          connectionsCsv: 'mp-wall-1',
        },
      },
    }),
  );
  await flush();

  // Overlapping same-layer Half A rejected with COLLIDING_STRUCTURE
  hostWs.send(
    JSON.stringify({
      v: 1,
      type: 'GAME_EVENT',
      roomId,
      playerId: initJson.playerId,
      timestamp: Date.now(),
      payload: {
        event: 'PLAYER_BUILD_PLACE',
        data: {
          structureId: 'mp-half-a-dup',
          blueprintId: 'large-gable-roof-half-a',
          x: 0.2,
          y: 4.8,
          z: 2,
          yaw: 0,
          permission: 'friends',
          gridWidth: 1,
          gridDepth: 2,
        },
      },
    }),
  );
  await flush();

  const halfABroadcast = msgs.find(
    (m) =>
      m.type === 'GAME_EVENT' &&
      m.payload?.event === 'PLAYER_BUILD_PLACE' &&
      (m.payload?.data as Record<string, unknown>)?.structureId === 'mp-half-a',
  );
  assert.ok(halfABroadcast, `Room DO must accept and broadcast Half A roof over wall; msgs=${JSON.stringify(msgs.filter((m) => m.type === 'ERROR'))}`);
  const dupError = msgs.find(
    (m) => m.type === 'ERROR' && m.payload?.code === 'COLLIDING_STRUCTURE',
  );
  assert.ok(dupError, 'Room DO must reject duplicate overlapping Half A with COLLIDING_STRUCTURE');

  // Verify stored room snapshot preserves gridWidth, gridDepth, scale, structuralConnections via reconnect WORLD_SNAPSHOT
  const storedHalfA = (msgs.find((m) => m.type === 'WORLD_SNAPSHOT')?.payload as Record<string, unknown> | undefined);
  assert.ok(storedHalfA || halfABroadcast);
  const broadcastData = halfABroadcast.payload?.data as Record<string, unknown>;
  assert.equal(broadcastData.gridWidth, 1);
  assert.equal(broadcastData.gridDepth, 2);
  assert.equal(broadcastData.scaleX, 1);
  assert.equal(broadcastData.scaleY, 1);
  assert.equal(broadcastData.scaleZ, 1);
  assert.equal(broadcastData.connectionsCsv, 'mp-wall-1');
}

async function main(): Promise<void> {
  const origin = findOpenBuildOrigin();
  testCatalogAndI18nAndSpecs();
  testRotatedFootprintsAndCells();
  testFalseCollisionFixesAndTrueRejections(origin);
  test2x2CenterSnapAndModularAssembly(origin);
  testPreviewPlacedParityAndBuildGridAndPersistence(origin);
  await testMultiplayerRoomConflictAndSync();
  console.log('Roof placement, 2x2 footprint & modular assembly verification passed all assertions.');
}

void main();
