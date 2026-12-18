'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const dgram = require('node:dgram');
const os = require('node:os');

const fs = require('node:fs');
const path = require('node:path');

const UNTAGGED_DEV_GAME_VERSION = '0.0.0-dev';

function normalizeLanBuildVersion(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^v/i, '');
  if (!cleaned) return null;
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function getCurrentGameVersion() {
  const fromEnv = normalizeLanBuildVersion(process.env.GAME_VERSION);
  if (fromEnv) return fromEnv;

  const jsonCandidates = [
    path.resolve(__dirname, '..', 'dist', 'build-version.json'),
    path.resolve(__dirname, '..', 'shared', 'buildVersion.json'),
  ];
  for (const filePath of jsonCandidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const norm = normalizeLanBuildVersion(parsed && parsed.gameVersion);
        if (norm) return norm;
      }
    } catch {
      // Try next build version metadata path
    }
  }

  try {
    const pkg = require('../package.json');
    const norm = normalizeLanBuildVersion(pkg && pkg.version);
    if (norm) return norm;
  } catch {
    // Package metadata unavailable
  }

  return UNTAGGED_DEV_GAME_VERSION;
}

const PACKAGE_GAME_VERSION = getCurrentGameVersion();
const MINIMUM_SUPPORTED_GAME_VERSION = '1.1.24';
const WS_CLOSE_VERSION_MISMATCH = 4009;
const MAX_LAN_PLAYERS = 4;

function isExactLanGameVersionMatch(playerVersion, roomVersion) {
  const normalizedPlayer = normalizeLanBuildVersion(playerVersion);
  const normalizedRoom = normalizeLanBuildVersion(roomVersion);
  if (!normalizedPlayer || !normalizedRoom) return false;
  return normalizedPlayer === normalizedRoom;
}

function buildLanVersionMismatchPayload(clientVersionRaw, hostVersion) {
  const normalizedClient = normalizeLanBuildVersion(clientVersionRaw);
  const trimmedRaw = typeof clientVersionRaw === 'string' && clientVersionRaw.trim() ? clientVersionRaw.trim() : null;
  const displayClient = normalizedClient || trimmedRaw;
  return {
    ok: false,
    accepted: false,
    error: 'VERSION_MISMATCH',
    reason: 'VERSION_MISMATCH',
    hostVersion: hostVersion || null,
    clientVersion: displayClient,
    message: hostVersion
      ? `Version mismatch: host is running ${hostVersion}, player is running ${displayClient || 'unknown'}.`
      : 'Game version mismatch.',
  };
}
const DEFAULT_LAN_PORT = 41234;
const DISCOVERY_PORT = 41235;
const DISCOVERY_MAGIC = 'WOA_LAN_V1';
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_HTTP_BODY_BYTES = 32_768;
const MAX_WS_PAYLOAD_BYTES = 65_536;
const MAX_ANIMAL_NAME_LENGTH = 24;
const ANIMAL_NAME_CONTROL_OR_INVISIBLE_RE =
  /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;
const ANIMAL_NAME_FORBIDDEN_SYNTAX_RE = /[<>{}[\]`"'\\]/;

function sanitizeAndValidateAnimalNameLan(rawName, maxLength = MAX_ANIMAL_NAME_LENGTH) {
  if (typeof rawName !== 'string') {
    return { ok: false, reason: 'empty' };
  }
  if (ANIMAL_NAME_CONTROL_OR_INVISIBLE_RE.test(rawName)) {
    return { ok: false, reason: 'invalid_chars' };
  }
  const normalized = rawName.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { ok: false, reason: 'empty' };
  }
  if (ANIMAL_NAME_FORBIDDEN_SYNTAX_RE.test(normalized)) {
    return { ok: false, reason: 'invalid_chars' };
  }
  const codePointLen = Array.from(normalized).length;
  if (codePointLen > maxLength) {
    return { ok: false, reason: 'too_long' };
  }
  return { ok: true, name: normalized };
}

function sanitizePersistedAnimalNameLan(rawName) {
  if (typeof rawName !== 'string') return undefined;
  const res = sanitizeAndValidateAnimalNameLan(rawName, MAX_ANIMAL_NAME_LENGTH);
  return res.ok ? res.name : undefined;
}

const AVATAR_COLORS = ['#6ab06e', '#e5a93c', '#58b4d1', '#d96b6b'];
const PARTY_MARKER_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899'];
const TIME_PRESET_HOURS = {
  sunrise: 6.0,
  noon: 12.0,
  sunset: 18.0,
  midnight: 0.0,
};
const VALID_WEATHER_STATES = new Set(['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog']);
const VALID_MOVEMENT_STATES = new Set(['idle', 'walking', 'running', 'jumping', 'falling']);
const DEFAULT_CHARACTER_ID = 'male_adventurer_01';
const ALLOWED_CHARACTER_IDS = new Set([
  'male_adventurer_01',
  'male_knight_02',
  'male_nomad_03',
  'male_blacksmith_04',
  'male_scholar_05',
  'male_seafarer_06',
  'male_warden_07',
  'male_alchemist_08',
  'male_highlander_09',
  'male_noble_10',
  'male_shadow_11',
  'female_ranger_01',
  'female_valkyrie_02',
  'female_mirage_03',
  'female_mage_04',
  'female_captain_05',
  'female_herbalist_06',
  'female_huntress_07',
  'female_artisan_08',
  'female_duchess_09',
  'female_frost_10',
  'female_nomad_11',
]);

function sanitizeCharacterId(raw, fallback = DEFAULT_CHARACTER_ID) {
  if (typeof raw === 'string' && ALLOWED_CHARACTER_IDS.has(raw)) {
    return raw;
  }
  return ALLOWED_CHARACTER_IDS.has(fallback) ? fallback : DEFAULT_CHARACTER_ID;
}

const TIME_SYNC_INTERVAL_MS = 5000;
const MAX_PLAYER_COINS = 99999;
const MAX_PLAYER_LEVEL = 50;

const LAN_WEAPON_SPECS = {
  unarmed: { id: 'unarmed', baseDamage: 9, range: 2.1, cooldownMs: 300, isRanged: false, critMult: 1.0, critChance: 0 },
  'ranger-sword': { id: 'ranger-sword', baseDamage: 26, range: 2.85, cooldownMs: 340, isRanged: false, critMult: 1.5, critChance: 0.18 },
  'wooden-sword': { id: 'wooden-sword', baseDamage: 16, range: 2.6, cooldownMs: 320, isRanged: false, critMult: 1.5, critChance: 0.12 },
  'iron-sword': { id: 'iron-sword', baseDamage: 34, range: 2.95, cooldownMs: 360, isRanged: false, critMult: 1.5, critChance: 0.2 },
  'steel-sword': { id: 'steel-sword', baseDamage: 44, range: 3.05, cooldownMs: 320, isRanged: false, critMult: 1.5, critChance: 0.26 },
  'woodland-axe': { id: 'woodland-axe', baseDamage: 42, range: 2.95, cooldownMs: 580, isRanged: false, critMult: 1.75, critChance: 0.15 },
  'battle-axe': { id: 'battle-axe', baseDamage: 52, range: 3.1, cooldownMs: 620, isRanged: false, critMult: 1.75, critChance: 0.18 },
  'hunter-knife': { id: 'hunter-knife', baseDamage: 22, range: 2.25, cooldownMs: 210, isRanged: false, critMult: 1.75, critChance: 0.34 },
  spear: { id: 'spear', baseDamage: 36, range: 3.85, cooldownMs: 440, isRanged: false, critMult: 1.6, critChance: 0.22 },
  'stone-club': { id: 'stone-club', baseDamage: 22, range: 2.65, cooldownMs: 620, isRanged: false, critMult: 1.5, critChance: 0.12 },
  'copper-sword': { id: 'copper-sword', baseDamage: 24, range: 2.8, cooldownMs: 410, isRanged: false, critMult: 1.5, critChance: 0.17 },
  'bronze-spear': { id: 'bronze-spear', baseDamage: 30, range: 3.7, cooldownMs: 520, isRanged: false, critMult: 1.6, critChance: 0.2 },
  'silver-sword': { id: 'silver-sword', baseDamage: 40, range: 3.0, cooldownMs: 390, isRanged: false, critMult: 1.5, critChance: 0.24 },
  'hunter-bow': {
    id: 'hunter-bow',
    baseDamage: 32,
    minDamage: 10,
    maxDamage: 50,
    range: 52,
    cooldownMs: 360,
    isRanged: true,
    critMult: 1.65,
    critChance: 0.24,
    headshotMult: 2.0,
    minSpeed: 15,
    maxSpeed: 45,
    gravity: 9.8,
  },
  crossbow: {
    id: 'crossbow',
    baseDamage: 46,
    minDamage: 16,
    maxDamage: 66,
    range: 58,
    cooldownMs: 560,
    isRanged: true,
    critMult: 1.65,
    critChance: 0.28,
    headshotMult: 2.0,
    minSpeed: 22,
    maxSpeed: 56,
    gravity: 6.2,
  },
};

function resolveLanWeaponSpec(weaponId) {
  if (typeof weaponId !== 'string' || !weaponId) return null;
  if (Object.prototype.hasOwnProperty.call(LAN_WEAPON_SPECS, weaponId)) {
    return LAN_WEAPON_SPECS[weaponId];
  }
  return null;
}

const LAN_ENEMY_MAX_HP = {
  bandit_scout: 65,
  thorn_stalker: 50,
  stone_sentinel: 120,
  ancient_monster: 95,
  ancient_guardian: 420,
};

const LAN_ANIMAL_MAX_HP = {
  deer: 55,
  rabbit: 22,
  wolf: 68,
  dog: 72,
  bear: 135,
  bird: 14,
  cow: 80,
  sheep: 45,
  chicken: 16,
};

const LAN_ANIMAL_SEAT_CAPACITIES = {
  horse: 2,
  pony: 2,
  donkey: 2,
  mule: 2,
  camel: 2,
  dromedary: 2,
  elephant: 2,
  ox: 1,
  musk_ox: 1,
  bull: 1,
  water_buffalo: 1,
  reindeer: 1,
  elk: 1,
  moose: 1,
  goat: 1,
  ibex: 1,
  zebra: 1,
  giraffe: 1,
};

function getLanAnimalSeatCapacity(species) {
  if (typeof species !== 'string') return 0;
  const clean = species.trim().toLowerCase();
  const cap = LAN_ANIMAL_SEAT_CAPACITIES[clean];
  return typeof cap === 'number' && cap > 0 ? cap : 0;
}

const LAN_CART_SPECS = {
  small: { sizeClass: 'small', seatCapacity: 4, minPullers: 1, maxPullers: 1, requiredAnimalCount: 1 },
  medium: { sizeClass: 'medium', seatCapacity: 4, minPullers: 1, maxPullers: 2, requiredAnimalCount: 1 },
  large: { sizeClass: 'large', seatCapacity: 4, minPullers: 2, maxPullers: 4, requiredAnimalCount: 2 },
};

function getLanCartSpec(sizeClass) {
  if (sizeClass === 'large') return LAN_CART_SPECS.large;
  if (sizeClass === 'medium') return LAN_CART_SPECS.medium;
  return LAN_CART_SPECS.small;
}

const LAN_PLAYABLE_RADIUS = 3350;

const LAN_SOLID_BUILDING_FOOTPRINTS = {
  'wood-wall': { width: 3.6, depth: 0.34, height: 3.0, hasDoor: false },
  'stone-wall': { width: 3.6, depth: 0.42, height: 3.0, hasDoor: false },
  'reinforced-wall': { width: 3.6, depth: 0.46, height: 3.0, hasDoor: false },
  'wood-half-wall': { width: 3.6, depth: 0.3, height: 1.5, hasDoor: false },
  'timber-pillar': { width: 0.45, depth: 0.45, height: 3.0, hasDoor: false },
  'stair-railing': { width: 0.25, depth: 3.6, height: 1.15, hasDoor: false },
  'defensive-wall': { width: 4.4, depth: 1.1, height: 3.6, hasDoor: false },
  watchtower: { width: 4.2, depth: 4.2, height: 7.4, hasDoor: false },
  'wooden-door': { width: 3.6, depth: 0.36, height: 3.0, hasDoor: true },
  'reinforced-door': { width: 3.6, depth: 0.44, height: 3.0, hasDoor: true },
  'framed-window': { width: 3.6, depth: 0.36, height: 3.0, hasDoor: false },
  'timber-gate': { width: 4.2, depth: 0.5, height: 2.9, hasDoor: true },
  'wooden-chest': { width: 1.35, depth: 0.85, height: 0.85, hasDoor: false },
  'reinforced-storage-box': { width: 1.45, depth: 0.9, height: 0.92, hasDoor: false },
  'build-workbench': { width: 2.0, depth: 1.0, height: 1.05, hasDoor: false },
  'build-crafting-table': { width: 1.7, depth: 0.95, height: 1.05, hasDoor: false },
  'build-forge': { width: 2.4, depth: 1.7, height: 2.0, hasDoor: false },
  'build-furnace': { width: 1.8, depth: 1.8, height: 2.4, hasDoor: false },
  'farm-water-trough': { width: 2.0, depth: 1.3, height: 1.25, hasDoor: false },
  'wooden-fence': { width: 3.4, depth: 0.34, height: 1.18, hasDoor: false },
  'oak-bed': { width: 1.3, depth: 2.1, height: 0.9, hasDoor: false },
  'dining-table': { width: 1.9, depth: 1.05, height: 0.85, hasDoor: false },
  'wooden-chair': { width: 0.65, depth: 0.65, height: 1.0, hasDoor: false },
  'lantern-post': { width: 0.65, depth: 0.65, height: 2.9, hasDoor: false },
  'storage-shelf': { width: 1.6, depth: 0.6, height: 2.05, hasDoor: false },
  'stone-fireplace': { width: 2.1, depth: 1.15, height: 2.9, hasDoor: false },
};

function pushLanCircleOutOfObb2D(pos, rad, bx, bz, halfW, halfD, yaw) {
  const dx = pos.x - bx;
  const dz = pos.z - bz;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  if (Math.abs(lx) >= halfW + rad || Math.abs(lz) >= halfD + rad) {
    return false;
  }
  const cx = Math.max(-halfW, Math.min(halfW, lx));
  const cz = Math.max(-halfD, Math.min(halfD, lz));
  const ox = lx - cx;
  const oz = lz - cz;
  const dSq = ox * ox + oz * oz;
  if (dSq >= rad * rad) return false;

  let plx = 0;
  let plz = 0;
  if (dSq > 1e-8) {
    const d = Math.sqrt(dSq);
    const push = rad - d + 0.02;
    plx = (ox / d) * push;
    plz = (oz / d) * push;
  } else {
    const gapX = halfW - Math.abs(lx);
    const gapZ = halfD - Math.abs(lz);
    if (gapX < gapZ) {
      plx = (lx >= 0 ? 1 : -1) * (gapX + rad + 0.02);
    } else {
      plz = (lz >= 0 ? 1 : -1) * (gapZ + rad + 0.02);
    }
  }
  pos.x += plx * cos + plz * sin;
  pos.z += -plx * sin + plz * cos;
  return true;
}

function pushLanCircleOutOfCircle2D(pos, rad, cx, cz, cRad) {
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const minSep = rad + cRad;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minSep * minSep) return false;
  let nx = 0;
  let nz = 1;
  let d = 0;
  if (dSq > 1e-8) {
    d = Math.sqrt(dSq);
    nx = dx / d;
    nz = dz / d;
  }
  const push = minSep - d + 0.02;
  pos.x += nx * push;
  pos.z += nz * push;
  return true;
}

function validateLanTransportSync(room, opts) {
  const pos = { x: opts.nextX, z: opts.nextZ };
  let y = Math.max(-40, Math.min(260, opts.nextY));
  let corrected = y !== opts.nextY;

  const maxR = LAN_PLAYABLE_RADIUS - 2;
  const distOrig = Math.hypot(pos.x, pos.z);
  if (distOrig > maxR) {
    const sc = maxR / distOrig;
    pos.x *= sc;
    pos.z *= sc;
    corrected = true;
  }

  if (opts.prevSyncAtMs > 0) {
    const dtSec = Math.max(0.05, Math.min(2.5, (opts.nowMs - opts.prevSyncAtMs) / 1000));
    const maxSpeed = opts.targetKind === 'cart' ? 16.5 : 19.5;
    const maxStep = Math.max(4.5, maxSpeed * dtSec + 3.0);
    const stepDist = Math.hypot(pos.x - opts.prevX, pos.z - opts.prevZ);
    if (stepDist > maxStep) {
      const ratio = maxStep / stepDist;
      pos.x = opts.prevX + (pos.x - opts.prevX) * ratio;
      pos.z = opts.prevZ + (pos.z - opts.prevZ) * ratio;
      y = opts.prevY + (y - opts.prevY) * ratio;
      corrected = true;
    }
  }

  const rad =
    opts.targetKind === 'cart'
      ? opts.sizeClass === 'large'
        ? 0.95
        : opts.sizeClass === 'medium'
          ? 0.8
          : 0.64
      : 0.54;
  const entityHeight = 1.65;

  for (let pass = 0; pass < 2; pass++) {
    let hitAny = false;
    if (room.playerBuildings) {
      for (const b of room.playerBuildings.values()) {
        if (!b) continue;
        const spec = LAN_SOLID_BUILDING_FOOTPRINTS[b.blueprintId];
        if (!spec) continue;
        if (spec.hasDoor && (b.doorOpen || room.doors?.get(`pdoor_${b.id}`))) continue;
        const sx = b.scale?.x ?? 1;
        const sy = b.scale?.y ?? 1;
        const sz = b.scale?.z ?? 1;
        const bMaxY = b.y + spec.height * sy;
        if (y >= bMaxY - 0.1 || y + entityHeight <= b.y + 0.05) continue;
        if (pushLanCircleOutOfObb2D(pos, rad, b.x, b.z, spec.width * 0.5 * sx, spec.depth * 0.5 * sz, b.yaw || 0)) {
          hitAny = true;
          corrected = true;
        }
      }
    }
    if (room.tetherPosts) {
      for (const tp of room.tetherPosts.values()) {
        if (!tp) continue;
        if (y >= tp.y + 1.6 || y + entityHeight <= tp.y - 0.2) continue;
        if (pushLanCircleOutOfCircle2D(pos, rad, tp.x, tp.z, 0.36)) {
          hitAny = true;
          corrected = true;
        }
      }
    }
    if (room.placedBeds) {
      for (const bed of room.placedBeds.values()) {
        if (!bed) continue;
        if (y >= bed.y + 0.95 || y + entityHeight <= bed.y - 0.1) continue;
        if (pushLanCircleOutOfCircle2D(pos, rad, bed.x, bed.z, 0.85)) {
          hitAny = true;
          corrected = true;
        }
      }
    }
    if (room.carts) {
      for (const oc of room.carts.values()) {
        if (!oc || oc.id === opts.targetId) continue;
        if (
          opts.targetKind === 'animal' &&
          Array.isArray(oc.hitchedAnimalIds) &&
          oc.hitchedAnimalIds.includes(opts.targetId)
        ) {
          continue;
        }
        if (y >= oc.y + 1.55 || y + entityHeight <= oc.y - 0.15) continue;
        const hw = oc.sizeClass === 'large' ? 0.95 : oc.sizeClass === 'medium' ? 0.8 : 0.64;
        const hd = oc.sizeClass === 'large' ? 1.58 : oc.sizeClass === 'medium' ? 1.13 : 0.78;
        if (pushLanCircleOutOfObb2D(pos, rad, oc.x, oc.z, hw, hd, oc.yaw || 0)) {
          hitAny = true;
          corrected = true;
        }
      }
    }
    if (!hitAny) break;
  }

  return {
    x: Math.round(pos.x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    z: Math.round(pos.z * 1000) / 1000,
    corrected,
  };
}

function validateLanExitPosition(room, pos) {
  if (!room || !pos) return false;
  const res = validateLanTransportSync(room, {
    targetKind: 'animal',
    targetId: '__exit_player__',
    prevX: pos.x,
    prevY: pos.y,
    prevZ: pos.z,
    prevSyncAtMs: 0,
    nextX: pos.x,
    nextY: pos.y,
    nextZ: pos.z,
    nowMs: Date.now(),
  });
  if (res.corrected) {
    pos.x = res.x;
    pos.y = res.y;
    pos.z = res.z;
  }
  return res.corrected;
}

function normalizeLanSeatArray(capacity, existingAssignments, fallbackDriverId, fallbackPassengers) {
  const safeCap = Math.max(0, Math.floor(capacity));
  const seats = new Array(safeCap).fill(null);
  if (safeCap <= 0) return seats;
  const seen = new Set();
  if (Array.isArray(existingAssignments)) {
    for (const entry of existingAssignments) {
      if (!entry || typeof entry !== 'object') continue;
      const idx = typeof entry.seatIndex === 'number' ? Math.floor(entry.seatIndex) : -1;
      const pid = typeof entry.playerId === 'string' && entry.playerId ? entry.playerId : null;
      if (!pid || idx < 0 || idx >= safeCap || seats[idx] !== null || seen.has(pid)) continue;
      seats[idx] = pid;
      seen.add(pid);
    }
  }
  if (typeof fallbackDriverId === 'string' && fallbackDriverId && !seen.has(fallbackDriverId)) {
    if (seats[0] === null) {
      seats[0] = fallbackDriverId;
      seen.add(fallbackDriverId);
    }
  }
  if (Array.isArray(fallbackPassengers)) {
    for (const pid of fallbackPassengers) {
      if (typeof pid !== 'string' || !pid || seen.has(pid)) continue;
      const nextIdx = seats.findIndex((s, i) => i > 0 && s === null);
      if (nextIdx === -1) break;
      seats[nextIdx] = pid;
      seen.add(pid);
    }
  }
  return seats;
}

const LAN_NPC_MAX_HP = {
  guard: 140,
  default: 100,
};

const LAN_ENEMY_ATTACK_MAX_DAMAGE = {
  bandit_scout: 18,
  thorn_stalker: 16,
  stone_sentinel: 32,
  ancient_monster: 30,
  ancient_guardian: 58,
  wolf: 15,
  bear: 28,
  default: 30,
};

const LAN_ENEMY_REWARDS = {
  bandit_scout: { xp: 28, coins: 14 },
  thorn_stalker: { xp: 24, coins: 10 },
  stone_sentinel: { xp: 48, coins: 28 },
  ancient_monster: { xp: 42, coins: 22 },
  ancient_guardian: { xp: 180, coins: 95 },
};

const LAN_ENEMY_LOOT_TABLES = {
  bandit_scout: {
    archetype: 'bandit_scout',
    isBoss: false,
    personal: { xp: 28, coins: 14, items: [{ itemId: 'arrow', count: 3, chance: 0.7 }] },
    shared: null,
    worldDrops: [{ itemId: 'hearth-loaf', count: 1, label: 'Sunstone Hearth Loaf', chance: 0.45 }],
  },
  thorn_stalker: {
    archetype: 'thorn_stalker',
    isBoss: false,
    personal: { xp: 24, coins: 10, items: [{ itemId: 'meadow-herb', count: 1, chance: 0.65 }] },
    shared: null,
    worldDrops: [{ itemId: 'mushroom', count: 1, label: 'Forest Mushroom', chance: 0.5 }],
  },
  stone_sentinel: {
    archetype: 'stone_sentinel',
    isBoss: false,
    personal: { xp: 48, coins: 28, items: [{ itemId: 'iron-ore', count: 2, chance: 0.85 }] },
    shared: { xpPool: 24, coinsPool: 16, items: [{ itemId: 'coal', count: 2 }] },
    worldDrops: [{ itemId: 'rare-mineral', count: 1, label: 'Sunstone Crystal', chance: 0.65 }],
  },
  ancient_monster: {
    archetype: 'ancient_monster',
    isBoss: false,
    personal: { xp: 42, coins: 22, items: [{ itemId: 'iron-ore', count: 1, chance: 0.75 }] },
    shared: { xpPool: 20, coinsPool: 14, items: [] },
    worldDrops: [{ itemId: 'apothecary-tonic', count: 1, label: 'Apothecary Vitality Tonic', chance: 0.4 }],
  },
  ancient_guardian: {
    archetype: 'ancient_guardian',
    isBoss: true,
    personal: { xp: 180, coins: 95, items: [{ itemId: 'apothecary-tonic', count: 1, chance: 1 }] },
    shared: { xpPool: 120, coinsPool: 80, items: [{ itemId: 'rare-mineral', count: 2 }] },
    worldDrops: [
      { itemId: 'gold-ore', count: 3, label: 'Gold Ore Cache', chance: 1 },
      { itemId: 'steel-sword', count: 1, label: 'Tempered Steel Blade', chance: 0.5 },
    ],
  },
};

function resolveEntityMaxHp(kind, archetype) {
  if (kind === 'enemy') {
    return LAN_ENEMY_MAX_HP[archetype] || 80;
  }
  if (kind === 'animal') {
    return LAN_ANIMAL_MAX_HP[archetype] || 50;
  }
  return LAN_NPC_MAX_HP[archetype] || LAN_NPC_MAX_HP.default;
}

function isBossArchetypeOrFlag(kind, archetype, isBossFlag) {
  return Boolean(isBossFlag || (kind === 'enemy' && archetype === 'ancient_guardian'));
}

function deterministicLootRoll(seedKey) {
  const digest = crypto.createHash('sha256').update(String(seedKey)).digest();
  const val = digest.readUInt32BE(0);
  return val / 4294967296;
}

function getLocalIpv4Addresses() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!Array.isArray(list)) continue;
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      // Prefer private RFC1918 Wi-Fi/Ethernet LAN addresses
      const isPrivate =
        info.address.startsWith('192.168.') ||
        info.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(info.address);
      candidates.push({ name, address: info.address, isPrivate });
    }
  }
  candidates.sort((a, b) => Number(b.isPrivate) - Number(a.isPrivate));
  return candidates.map((c) => c.address);
}

function getPrimaryLanIp() {
  const ips = getLocalIpv4Addresses();
  return ips[0] || '127.0.0.1';
}

function randomId(prefix, bytes = 8) {
  return `${prefix}_${crypto.randomBytes(bytes).toString('base64url')}`;
}

function generateLanCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = crypto.randomBytes(4);
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[buf[i] % chars.length];
  }
  return out;
}

function sanitizeText(raw, maxLen, fallback = '') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function encodeWsFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeWsCloseFrame(code = 1000, reason = '') {
  const reasonBuf = Buffer.from(String(reason).slice(0, 100), 'utf8');
  const payload = Buffer.alloc(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  const header = Buffer.alloc(2);
  header[0] = 0x88;
  header[1] = payload.length;
  return Buffer.concat([header, payload]);
}

function createWsSocketWrapper(rawSocket) {
  let recvBuffer = Buffer.alloc(0);
  let closed = false;
  const listeners = { message: [], close: [] };

  function emitClose(code, reason) {
    if (closed) return;
    closed = true;
    for (const fn of listeners.close) {
      try {
        fn(code, reason);
      } catch {
        // Ignore handler errors
      }
    }
  }

  rawSocket.on('data', (chunk) => {
    if (closed) return;
    recvBuffer = Buffer.concat([recvBuffer, chunk]);
    while (recvBuffer.length >= 2) {
      const b0 = recvBuffer[0];
      const b1 = recvBuffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (recvBuffer.length < 4) return;
        payloadLen = recvBuffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (recvBuffer.length < 10) return;
        const bigLen = recvBuffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_WS_PAYLOAD_BYTES)) {
          wrapper.close(1009, 'Message too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_WS_PAYLOAD_BYTES) {
        wrapper.close(1009, 'Message too large');
        return;
      }

      const maskLen = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (recvBuffer.length < totalLen) return;

      let payload = recvBuffer.subarray(offset + maskLen, totalLen);
      if (masked) {
        const maskKey = recvBuffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ maskKey[i & 3];
        }
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      recvBuffer = recvBuffer.subarray(totalLen);

      if (opcode === 0x8) {
        // Close frame
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
        const reason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
        try {
          rawSocket.write(encodeWsCloseFrame(1000, ''));
        } catch {
          // Ignore
        }
        rawSocket.end();
        emitClose(code, reason);
        return;
      } else if (opcode === 0x9) {
        // Ping -> Pong
        try {
          rawSocket.write(encodeWsFrame(payload.toString('utf8'), 0x0a));
        } catch {
          // Ignore
        }
      } else if (opcode === 0x1) {
        const text = payload.toString('utf8');
        for (const fn of listeners.message) {
          try {
            fn(text);
          } catch {
            // Ignore handler errors
          }
        }
      }
    }
  });

  rawSocket.on('close', () => emitClose(1006, 'Socket closed'));
  rawSocket.on('error', () => emitClose(1006, 'Socket error'));

  const wrapper = {
    isOpen: () => !closed && !rawSocket.destroyed && rawSocket.writable,
    send(obj) {
      if (!wrapper.isOpen()) return false;
      try {
        const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
        rawSocket.write(encodeWsFrame(text, 0x1));
        return true;
      } catch {
        return false;
      }
    },
    close(code = 1000, reason = '') {
      if (closed) return;
      try {
        rawSocket.write(encodeWsCloseFrame(code, reason));
      } catch {
        // Ignore
      }
      try {
        rawSocket.end();
      } catch {
        // Ignore
      }
      emitClose(code, reason);
    },
    onMessage(fn) {
      listeners.message.push(fn);
    },
    onClose(fn) {
      listeners.close.push(fn);
    },
  };

  return wrapper;
}

class OfflineLanServer {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.hostGameVersionOverride = normalizeLanBuildVersion(opts.gameVersion);
    this.httpServer = null;
    this.discoverySocket = null;
    this.timeSyncTimer = null;
    this.port = DEFAULT_LAN_PORT;
    this.room = null;
    this.sessions = new Map(); // playerId -> { token, ws, player }
    this.chatHistory = [];
    this.seqCounter = 0;
  }

  getHostGameVersion() {
    return this.hostGameVersionOverride || getCurrentGameVersion();
  }

  materializeWorldTime(now = Date.now()) {
    if (!this.room || !this.room.worldTime) {
      return {
        worldHours: 8.5,
        dayCount: 1,
        timeScale: 1,
        paused: false,
        fullDayDurationSeconds: 360,
        anchorServerMs: now,
      };
    }
    const wt = this.room.worldTime;
    const fullDaySec =
      typeof wt.fullDayDurationSeconds === 'number' && Number.isFinite(wt.fullDayDurationSeconds)
        ? Math.max(30, Math.min(1800, wt.fullDayDurationSeconds))
        : 360;
    const timeScale =
      typeof wt.timeScale === 'number' && Number.isFinite(wt.timeScale)
        ? Math.max(0, Math.min(10, wt.timeScale))
        : 1;
    let worldHours =
      typeof wt.worldHours === 'number' && Number.isFinite(wt.worldHours)
        ? ((wt.worldHours % 24) + 24) % 24
        : 8.5;
    let dayCount =
      typeof wt.dayCount === 'number' && Number.isFinite(wt.dayCount)
        ? Math.max(1, Math.floor(wt.dayCount))
        : 1;
    const anchorMs =
      typeof wt.anchorServerMs === 'number' && Number.isFinite(wt.anchorServerMs)
        ? wt.anchorServerMs
        : now;

    if (!wt.paused && timeScale > 0 && fullDaySec > 0 && now > anchorMs) {
      const elapsedSec = Math.max(0, (now - anchorMs) / 1000);
      const total = worldHours + elapsedSec * (24 / fullDaySec) * timeScale;
      if (total >= 24) {
        dayCount += Math.floor(total / 24);
      }
      worldHours = ((total % 24) + 24) % 24;
    }

    wt.worldHours = Math.round(worldHours * 1000) / 1000;
    wt.dayCount = dayCount;
    wt.timeScale = timeScale;
    wt.paused = Boolean(wt.paused);
    wt.fullDayDurationSeconds = fullDaySec;
    wt.anchorServerMs = now;
    return { ...wt };
  }

  startTimeSyncLoop() {
    this.stopTimeSyncLoop();
    this.timeSyncTimer = setInterval(() => {
      if (!this.room || this.room.status !== 'in-game') return;
      let hasOpenSocket = false;
      for (const sess of this.sessions.values()) {
        if (sess.ws && sess.ws.isOpen()) {
          hasOpenSocket = true;
          break;
        }
      }
      if (!hasOpenSocket) return;
      const now = Date.now();
      const worldTime = this.materializeWorldTime(now);
      this.broadcast('WORLD_TIME_CHANGED', 'server', {
        worldTime,
        serverTimestamp: now,
        updatedBy: this.room.hostId,
      });
    }, TIME_SYNC_INTERVAL_MS);
    if (typeof this.timeSyncTimer.unref === 'function') {
      this.timeSyncTimer.unref();
    }
  }

  stopTimeSyncLoop() {
    if (this.timeSyncTimer) {
      clearInterval(this.timeSyncTimer);
      this.timeSyncTimer = null;
    }
  }

  buildPartySnapshotForPlayer(playerId) {
    if (!this.room) {
      return { party: null, pendingInvites: [], outgoingInvites: [] };
    }
    const player = this.room.players.get(playerId);
    const party = player && player.partyId ? this.room.parties.get(player.partyId) || null : null;
    const pendingInvites = [];
    const outgoingInvites = [];
    for (const inv of this.room.partyInvites.values()) {
      if (inv.status !== 'pending') continue;
      if (inv.toPlayerId === playerId) pendingInvites.push({ ...inv });
      if (inv.fromPlayerId === playerId) outgoingInvites.push({ ...inv });
    }
    return {
      party: party ? this.serializeParty(party) : null,
      pendingInvites,
      outgoingInvites,
    };
  }

  serializeParty(party) {
    return {
      partyId: party.partyId,
      roomId: party.roomId,
      leaderPlayerId: party.leaderPlayerId,
      maxMembers: MAX_LAN_PLAYERS,
      createdAt: party.createdAt,
      activeObjective: party.activeObjective ? { ...party.activeObjective } : null,
      members: party.memberIds
        .map((pid, idx) => {
          const p = this.room ? this.room.players.get(pid) : null;
          if (!p) return null;
          return {
            playerId: p.playerId,
            displayName: p.displayName,
            avatarColor: p.avatarColor,
            level: p.level ?? 1,
            health: p.health ?? 100,
            maxHealth: p.maxHealth ?? 100,
            isDead: Boolean(p.isDead),
            online: true,
            isReady: Boolean(p.partyReady),
            joinedAt: p.partyJoinedAt ?? p.joinedAt,
            markerIndex: idx,
            markerColor: PARTY_MARKER_COLORS[idx % PARTY_MARKER_COLORS.length],
          };
        })
        .filter(Boolean),
    };
  }

  broadcastAllPartyStates() {
    if (!this.room) return;
    for (const pid of this.room.players.keys()) {
      this.sendTo(pid, 'PARTY_STATE', this.buildPartySnapshotForPlayer(pid));
    }
  }

  removePlayerFromParty(playerId) {
    if (!this.room) return;
    const player = this.room.players.get(playerId);
    // Clean up any pending invites involving this player
    for (const [invId, inv] of this.room.partyInvites.entries()) {
      if (inv.fromPlayerId === playerId || inv.toPlayerId === playerId) {
        this.room.partyInvites.delete(invId);
      }
    }
    if (!player || !player.partyId) return;
    const party = this.room.parties.get(player.partyId);
    player.partyId = null;
    player.partyReady = false;
    if (!party) return;
    party.memberIds = party.memberIds.filter((id) => id !== playerId);
    if (party.memberIds.length === 0) {
      this.room.parties.delete(party.partyId);
    } else if (party.leaderPlayerId === playerId) {
      party.leaderPlayerId = party.memberIds[0];
    }
  }

  buildWorldSnapshotForPlayer(playerId, now = Date.now()) {
    if (!this.room) return null;
    const worldTime = this.materializeWorldTime(now);
    const player = this.room.players.get(playerId);
    const deadEntities = [];
    const entityStates = [];
    for (const ent of this.room.entities.values()) {
      if (ent.isDead) {
        deadEntities.push({ id: ent.id, kind: ent.kind });
      }
      entityStates.push({
        id: ent.id,
        kind: ent.kind,
        archetype: ent.archetype,
        x: ent.x,
        y: ent.y,
        z: ent.z,
        yaw: ent.yaw,
        state: ent.state,
        hp: ent.hp,
        maxHp: ent.maxHp,
        isDead: ent.isDead,
        alive: !ent.isDead,
        ...(ent.targetPlayerId ? { targetPlayerId: ent.targetPlayerId } : {}),
        ...(ent.isBoss ? { isBoss: true, bossPhase: ent.bossPhase ?? 1 } : {}),
        ...(ent.attackState ? { attackState: ent.attackState } : {}),
      });
    }
    const bossEncounters = Array.from(this.room.bossEncounters.values()).map((b) => ({
      ...b,
      damageByPlayer: { ...(b.damageByPlayer || {}) },
    }));
    const droppedItems = Array.from(this.room.droppedItems.values()).map((d) => ({ ...d }));

    return {
      openedChests: Array.from(this.room.openedChests || []),
      collectedPickups: Array.from(this.room.collectedPickups || []),
      depletedResources: Array.from((this.room.depletedResources || new Map()).values()).map((r) => ({ ...r })),
      doors: Array.from((this.room.doors || new Map()).entries()).map(([id, isOpen]) => ({
        id,
        isOpen: Boolean(isOpen),
      })),
      placedBeds: Array.from((this.room.placedBeds || new Map()).values()).map((b) => ({ ...b })),
      placedStations: Array.from((this.room.placedStations || new Map()).values()).map((s) => ({ ...s })),
      playerBuildings: Array.from((this.room.playerBuildings || new Map()).values()).map((b) => ({ ...b })),
      villagesDev: Array.from((this.room.villagesDev || new Map()).values()).map((v) => ({
        ...v,
        completedRepairIds: Array.isArray(v.completedRepairIds) ? [...v.completedRepairIds] : [],
        completedProjectIds: Array.isArray(v.completedProjectIds) ? [...v.completedProjectIds] : [],
      })),
      tamedAnimals: Array.from((this.room.tamedAnimals || new Map()).values()).map((a) => {
        this.ensureLanAnimalSeats(a);
        return {
          ...a,
          seatAssignments: Array.isArray(a.seatAssignments) ? a.seatAssignments.map((s) => ({ ...s })) : [],
          passengerPlayerIds: Array.isArray(a.passengerPlayerIds) ? [...a.passengerPlayerIds] : [],
          packInventory: Array.isArray(a.packInventory) ? a.packInventory.map((s) => (s ? { ...s } : null)) : [],
        };
      }),
      carts: Array.from((this.room.carts || new Map()).values()).map((c) => {
        this.ensureLanCartSeats(c);
        return {
          ...c,
          seatAssignments: Array.isArray(c.seatAssignments) ? c.seatAssignments.map((s) => ({ ...s })) : [],
          passengerPlayerIds: Array.isArray(c.passengerPlayerIds) ? [...c.passengerPlayerIds] : [],
          hitchedAnimalIds: Array.isArray(c.hitchedAnimalIds) ? [...c.hitchedAnimalIds] : [],
          inventory: Array.isArray(c.inventory) ? c.inventory.map((s) => (s ? { ...s } : null)) : [],
        };
      }),
      tetherPosts: Array.from((this.room.tetherPosts || new Map()).values()).map((p) => ({ ...p })),
      activeLeashes: Array.from((this.room.activeLeashes || new Map()).values()).map((l) => ({
        ...l,
        attachmentPoint: l.attachmentPoint ? { ...l.attachmentPoint } : { x: 0, y: 0, z: 0 },
      })),
      droppedItems,
      quests: [],
      discoveredLandmarks:
        this.room.discoveredLandmarks && this.room.discoveredLandmarks.size > 0
          ? Array.from(this.room.discoveredLandmarks)
          : ['spawn-glade'],
      deadEntities,
      entityStates,
      worldSettingsPermission: this.room.worldSettingsPermission || 'HOST_ONLY',
      worldSettings: {
        worldType: this.room.worldType,
        difficulty: this.room.difficulty,
        pvpEnabled: false,
        friendlyFire: Boolean(this.room.friendlyFire),
        staminaUnlimited: this.room.worldType === 'creative',
        spawnX: 0,
        spawnY: 0,
        spawnZ: 4,
      },
      worldTime,
      worldWeather: { ...this.room.worldWeather },
      serverTimestamp: now,
      partyState: this.buildPartySnapshotForPlayer(playerId),
      coopQuests: [],
      bossEncounters,
      ...(player
        ? {
            coins: player.coins ?? 0,
            xp: player.xp ?? 0,
            level: player.level ?? 1,
            playerPosition: { ...(player.position || { x: 0, y: 0, z: 4, yaw: 0 }) },
            playerVitals: {
              playerId: player.playerId,
              networkEntityId: player.networkEntityId,
              health: player.health ?? 100,
              maxHealth: player.maxHealth ?? 100,
              isDead: Boolean(player.isDead),
              reviveAtMs: player.reviveAtMs ?? null,
            },
          }
        : {}),
    };
  }

  recordWorldStateGameEvent(eventName, data, playerId, now) {
    if (!this.room || !data || typeof data !== 'object') return;
    switch (eventName) {
      case 'CHEST_OPENED': {
        if (typeof data.chestId === 'string' && data.chestId) {
          this.room.openedChests.add(data.chestId);
        }
        break;
      }
      case 'PLAYER_COLLECTED_RESOURCE': {
        if (typeof data.nodeId === 'string' && data.nodeId) {
          this.room.depletedResources.set(data.nodeId, {
            id: data.nodeId,
            usesRemaining: typeof data.usesRemaining === 'number' ? data.usesRemaining : 0,
            regenAtMs: now + 90_000,
          });
        }
        break;
      }
      case 'ITEM_DROPPED': {
        if (typeof data.dropId === 'string' && typeof data.itemId === 'string') {
          this.room.droppedItems.set(data.dropId, {
            id: data.dropId,
            itemId: data.itemId,
            count: typeof data.count === 'number' ? Math.max(1, Math.round(data.count)) : 1,
            label: typeof data.label === 'string' ? data.label : data.itemId,
            x: Number(data.x) || 0,
            y: Number(data.y) || 0,
            z: Number(data.z) || 0,
            droppedBy: playerId,
          });
        }
        break;
      }
      case 'ITEM_PICKED_UP': {
        const pickupId = typeof data.pickupId === 'string' ? data.pickupId : '';
        if (pickupId) {
          if (data.isPlayerDrop) {
            this.room.droppedItems.delete(pickupId);
          } else if (data.perPlayer) {
            if (!this.room.perPlayerPickups) {
              this.room.perPlayerPickups = new Map();
            }
            let set = this.room.perPlayerPickups.get(pickupId);
            if (!set) {
              set = new Set();
              this.room.perPlayerPickups.set(pickupId, set);
            }
            set.add(playerId);
          } else {
            this.room.collectedPickups.add(pickupId);
          }
        }
        break;
      }
      case 'DOOR_OPENED':
      case 'DOOR_CLOSED': {
        if (typeof data.doorId === 'string' && data.doorId) {
          this.room.doors.set(data.doorId, eventName === 'DOOR_OPENED');
        }
        break;
      }
      case 'BED_PLACED': {
        if (typeof data.bedId === 'string' && data.bedId) {
          this.room.placedBeds.set(data.bedId, {
            id: data.bedId,
            x: Number(data.x) || 0,
            y: Number(data.y) || 0,
            z: Number(data.z) || 0,
            yaw: Number(data.yaw) || 0,
            ownerId: typeof data.ownerId === 'string' ? data.ownerId : playerId,
          });
        }
        break;
      }
      case 'STATION_PLACED': {
        if (typeof data.stationId === 'string' && data.stationId) {
          this.room.placedStations.set(data.stationId, {
            id: data.stationId,
            stationType: data.stationType === 'furnace' ? 'furnace' : 'crafting_table',
            x: Number(data.x) || 0,
            y: Number(data.y) || 0,
            z: Number(data.z) || 0,
            yaw: Number(data.yaw) || 0,
            ownerId: typeof data.ownerId === 'string' ? data.ownerId : playerId,
          });
        }
        break;
      }
      case 'WORLD_EVENT': {
        if (data.kind === 'landmark_discovered' && typeof data.landmarkId === 'string') {
          this.room.discoveredLandmarks.add(data.landmarkId);
        }
        break;
      }
      case 'PLAYER_BUILD_PLACE': {
        if (typeof data.structureId === 'string' && typeof data.blueprintId === 'string' && !this.room.playerBuildings.has(data.structureId)) {
          const entry = {
            id: data.structureId,
            blueprintId: data.blueprintId,
            x: Number(data.x) || 0,
            y: Number(data.y) || 0,
            z: Number(data.z) || 0,
            yaw: Number(data.yaw) || 0,
            structureHp: typeof data.structureHp === 'number' ? data.structureHp : 100,
            maxStructureHp: typeof data.maxStructureHp === 'number' ? data.maxStructureHp : 100,
            ownerId: typeof data.ownerId === 'string' ? data.ownerId : playerId,
            ownerName: typeof data.ownerName === 'string' ? data.ownerName : 'Explorer',
            permissionScope: typeof data.permissionScope === 'string' ? data.permissionScope : 'owner',
            createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : now,
          };
          if (data.scale && typeof data.scale === 'object' && typeof data.scale.x === 'number' && typeof data.scale.y === 'number' && typeof data.scale.z === 'number') {
            entry.scale = { x: data.scale.x, y: data.scale.y, z: data.scale.z };
          } else if (typeof data.scaleX === 'number' && typeof data.scaleY === 'number' && typeof data.scaleZ === 'number') {
            entry.scale = { x: data.scaleX, y: data.scaleY, z: data.scaleZ };
          }
          if (typeof data.gridWidth === 'number' && Number.isFinite(data.gridWidth) && data.gridWidth >= 1) {
            entry.gridWidth = Math.round(data.gridWidth);
          }
          if (typeof data.gridDepth === 'number' && Number.isFinite(data.gridDepth) && data.gridDepth >= 1) {
            entry.gridDepth = Math.round(data.gridDepth);
          }
          if (Array.isArray(data.structuralConnections)) {
            entry.structuralConnections = data.structuralConnections.filter((id) => typeof id === 'string').slice(0, 16);
          } else if (typeof data.connectionsCsv === 'string' && data.connectionsCsv.length > 0) {
            entry.structuralConnections = data.connectionsCsv.split(',').filter((id) => id.length > 0).slice(0, 16);
          }
          this.room.playerBuildings.set(data.structureId, entry);
        }
        break;
      }
      case 'PLAYER_BUILD_REPAIR': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st && typeof data.structureHp === 'number') {
          st.structureHp = data.structureHp;
        }
        break;
      }
      case 'PLAYER_BUILD_UPGRADE': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st && typeof data.blueprintId === 'string') {
          st.blueprintId = data.blueprintId;
        }
        break;
      }
      case 'PLAYER_BUILD_PERMS': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st && typeof data.permissionScope === 'string') {
          st.permissionScope = data.permissionScope;
        }
        break;
      }
      case 'PLAYER_BUILD_DEMOLISH': {
        if (typeof data.structureId === 'string') {
          this.room.playerBuildings.delete(data.structureId);
        }
        break;
      }
      case 'PLAYER_FARM_TILL': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st) {
          st.farmSoilPrepared = true;
          st.farmStage = 1;
        }
        break;
      }
      case 'PLAYER_FARM_PLANT': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st && typeof data.cropId === 'string') {
          st.farmCropId = data.cropId;
          st.farmStage = 2;
        }
        break;
      }
      case 'PLAYER_FARM_WATER': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st) {
          st.farmWaterLevel = 1;
        }
        break;
      }
      case 'PLAYER_FARM_HARVEST': {
        const st = typeof data.structureId === 'string' ? this.room.playerBuildings.get(data.structureId) : null;
        if (st) {
          st.farmStage = 1;
          st.farmProgress = 0;
          st.farmCropId = null;
        }
        break;
      }
      case 'VILLAGE_REPAIR':
      case 'VILLAGE_PROJECT':
      case 'VILLAGE_DEFENSE_WON':
      case 'MERCHANT_BUY':
      case 'MERCHANT_SELL': {
        const villageId = typeof data.villageId === 'string' ? data.villageId : '';
        if (!villageId) break;
        let rec = this.room.villagesDev.get(villageId);
        if (!rec) {
          rec = {
            villageId,
            level: 1,
            progressXp: 0,
            reputationPoints: 0,
            completedRepairIds: [],
            completedProjectIds: [],
            cropsHarvestedCount: 0,
            tradesCompletedCount: 0,
            defensesWonCount: 0,
          };
          this.room.villagesDev.set(villageId, rec);
        }
        if (typeof data.villageXp === 'number') rec.progressXp = Math.max(rec.progressXp, data.villageXp);
        if (typeof data.villageRep === 'number') rec.reputationPoints = Math.max(rec.reputationPoints, data.villageRep);
        if (eventName === 'VILLAGE_REPAIR' && typeof data.repairId === 'string' && !rec.completedRepairIds.includes(data.repairId)) {
          rec.completedRepairIds.push(data.repairId);
        }
        if (eventName === 'VILLAGE_PROJECT' && typeof data.projectId === 'string' && !rec.completedProjectIds.includes(data.projectId)) {
          rec.completedProjectIds.push(data.projectId);
        }
        if (eventName === 'VILLAGE_DEFENSE_WON' && typeof data.defensesWonCount === 'number') {
          rec.defensesWonCount = Math.max(rec.defensesWonCount, data.defensesWonCount);
        }
        break;
      }
      case 'ANIMAL_CLAIM':
      case 'ANIMAL_FEED': {
        if (typeof data.animalId === 'string' && data.animalId) {
          this.upsertLanTamedAnimal(data.animalId, data, playerId);
        }
        break;
      }
      case 'ANIMAL_MOUNT_LOCK': {
        if (typeof data.animalId === 'string' && data.animalId) {
          const rec = this.upsertLanTamedAnimal(data.animalId, data, playerId);
          if (rec) {
            rec.riderPlayerId = data.locked ? playerId : null;
          }
        }
        break;
      }
      case 'ANIMAL_LEASH_LOCK': {
        if (typeof data.animalId === 'string' && data.animalId) {
          if (!this.room.activeLeashes) this.room.activeLeashes = new Map();
          const rec = this.upsertLanTamedAnimal(data.animalId, data, playerId);
          const locked = Boolean(data.locked);
          if (rec) {
            rec.leaderPlayerId = locked ? playerId : null;
            if (locked) rec.hasHalter = true;
          }
          if (locked) {
            const leashId =
              typeof data.leashId === 'string' && data.leashId.trim()
                ? data.leashId.trim().slice(0, 64)
                : `leash_${now}_${data.animalId}`;
            this.room.activeLeashes.set(data.animalId, {
              leashId,
              animalId: data.animalId,
              sourceType: 'PLAYER',
              sourceEntityId: playerId,
              attachmentPoint: { x: 0, y: 0, z: 0 },
              ropeLength: 6.5,
              ownerPlayerId: playerId,
              createdAt: now,
              anchorLabel: 'Player Hand',
              anchorLabelAr: 'يد اللاعب',
            });
          } else {
            this.room.activeLeashes.delete(data.animalId);
          }
        }
        break;
      }
      case 'ANIMAL_TETHER_ANCHOR': {
        const animalId = typeof data.animalId === 'string' ? data.animalId.trim().slice(0, 64) : '';
        const anchorId = typeof data.sourceEntityId === 'string' ? data.sourceEntityId.trim().slice(0, 80) : '';
        if (!animalId || !anchorId) break;
        if (!this.room.activeLeashes) this.room.activeLeashes = new Map();
        const rawType = typeof data.sourceType === 'string' ? data.sourceType : 'TREE';
        const sourceType =
          rawType === 'POST' || rawType === 'FENCE' || rawType === 'OTHER_VALID_WORLD_ANCHOR'
            ? rawType
            : 'TREE';
        const rec = this.upsertLanTamedAnimal(animalId, data, playerId);
        if (rec) {
          rec.leaderPlayerId = null;
          rec.hasHalter = true;
        }
        const leashId =
          typeof data.leashId === 'string' && data.leashId.trim()
            ? data.leashId.trim().slice(0, 64)
            : `tether_${now}_${animalId}`;
        this.room.activeLeashes.set(animalId, {
          leashId,
          animalId,
          sourceType,
          sourceEntityId: anchorId,
          attachmentPoint: {
            x: typeof data.attachX === 'number' && Number.isFinite(data.attachX) ? data.attachX : 0,
            y: typeof data.attachY === 'number' && Number.isFinite(data.attachY) ? data.attachY : 0,
            z: typeof data.attachZ === 'number' && Number.isFinite(data.attachZ) ? data.attachZ : 0,
            normalX: typeof data.normalX === 'number' && Number.isFinite(data.normalX) ? data.normalX : 0,
            normalZ: typeof data.normalZ === 'number' && Number.isFinite(data.normalZ) ? data.normalZ : 0,
          },
          ropeLength:
            typeof data.ropeLength === 'number' && Number.isFinite(data.ropeLength) ? data.ropeLength : 6.5,
          ownerPlayerId: playerId,
          createdAt: now,
          anchorRadius: typeof data.anchorRadius === 'number' ? data.anchorRadius : 0.25,
          anchorLabel: typeof data.anchorLabel === 'string' ? data.anchorLabel : 'Anchor',
          anchorLabelAr: typeof data.anchorLabelAr === 'string' ? data.anchorLabelAr : 'مرساة',
        });
        break;
      }
      case 'ANIMAL_UNLEASH_ONE': {
        const animalId = typeof data.animalId === 'string' ? data.animalId.trim().slice(0, 64) : '';
        if (!animalId) break;
        if (this.room.activeLeashes?.has(animalId)) {
          const existing = this.room.activeLeashes.get(animalId);
          if (existing && existing.sourceType === 'PLAYER' && existing.sourceEntityId !== playerId) {
            break;
          }
          this.room.activeLeashes.delete(animalId);
        }
        const rec = this.room.tamedAnimals?.get(animalId);
        if (rec && (!rec.leaderPlayerId || rec.leaderPlayerId === playerId)) {
          rec.leaderPlayerId = null;
        }
        break;
      }
      case 'ANIMAL_RELEASE_ALL': {
        if (this.room.activeLeashes) {
          for (const [aid, leash] of this.room.activeLeashes.entries()) {
            if (leash.sourceType === 'PLAYER' && leash.sourceEntityId === playerId) {
              this.room.activeLeashes.delete(aid);
              const rec = this.room.tamedAnimals?.get(aid);
              if (rec && rec.leaderPlayerId === playerId) {
                rec.leaderPlayerId = null;
              }
            }
          }
        }
        break;
      }
      case 'TETHER_POST_PLACE': {
        const postId = typeof data.postId === 'string' ? data.postId.trim().slice(0, 64) : '';
        if (!postId) break;
        if (!this.room.tetherPosts) this.room.tetherPosts = new Map();
        const maxAnimals =
          typeof data.maxAnimals === 'number' && Number.isFinite(data.maxAnimals)
            ? Math.max(1, Math.min(8, Math.floor(data.maxAnimals)))
            : 4;
        this.room.tetherPosts.set(postId, {
          postId,
          x: typeof data.x === 'number' && Number.isFinite(data.x) ? data.x : 0,
          y: typeof data.y === 'number' && Number.isFinite(data.y) ? data.y : 0,
          z: typeof data.z === 'number' && Number.isFinite(data.z) ? data.z : 0,
          yaw: typeof data.yaw === 'number' && Number.isFinite(data.yaw) ? data.yaw : 0,
          ownerPlayerId: playerId,
          maxAnimals,
          createdAt: now,
        });
        break;
      }
      case 'TETHER_POST_REMOVE': {
        const postId = typeof data.postId === 'string' ? data.postId.trim().slice(0, 64) : '';
        if (!postId) break;
        if (this.room.tetherPosts?.has(postId)) {
          this.room.tetherPosts.delete(postId);
          if (this.room.activeLeashes) {
            for (const [aid, leash] of this.room.activeLeashes.entries()) {
              if (leash.sourceType === 'POST' && leash.sourceEntityId === postId) {
                this.room.activeLeashes.delete(aid);
              }
            }
          }
        }
        break;
      }
      case 'ANIMAL_EQUIP_GEAR': {
        if (typeof data.animalId === 'string' && data.animalId) {
          const rec = this.upsertLanTamedAnimal(data.animalId, data, playerId);
          if (rec) {
            if (data.gearType === 'saddle' || data.hasSaddle === true) rec.hasSaddle = true;
            if (data.gearType === 'saddlebags' || data.hasSaddlebags === true) {
              rec.hasSaddlebags = true;
              if (!Array.isArray(rec.packInventory) || rec.packInventory.length === 0) {
                rec.packInventory = new Array(8).fill(null);
              }
            }
          }
        }
        break;
      }
      case 'CART_DEPLOY': {
        const cartId = typeof data.cartId === 'string' ? data.cartId : '';
        if (cartId) {
          const sizeClass = data.sizeClass === 'medium' || data.sizeClass === 'large' ? data.sizeClass : 'small';
          const spec = getLanCartSpec(sizeClass);
          const slotCount = sizeClass === 'large' ? 24 : sizeClass === 'medium' ? 16 : 8;
          this.room.carts.set(cartId, {
            id: cartId,
            sizeClass,
            x: Number(data.x) || 0,
            y: Number(data.y) || 0,
            z: Number(data.z) || 0,
            yaw: Number(data.yaw) || 0,
            ownerPlayerId: playerId,
            driverPlayerId: null,
            capacity: spec.seatCapacity,
            passengerPlayerIds: [],
            seatAssignments: [],
            hitchedAnimalIds: [],
            inventory: new Array(slotCount).fill(null),
          });
        }
        break;
      }
      case 'CART_PACK': {
        const cartId = typeof data.cartId === 'string' ? data.cartId : '';
        if (cartId) {
          for (const animal of this.room.tamedAnimals.values()) {
            if (animal.cartId === cartId) {
              animal.cartId = null;
              animal.hasHarness = false;
            }
          }
          this.room.carts.delete(cartId);
        }
        break;
      }
      case 'CART_HITCH': {
        const cartId = typeof data.cartId === 'string' ? data.cartId : '';
        const animalId = typeof data.animalId === 'string' ? data.animalId : '';
        const cart = cartId ? this.room.carts.get(cartId) : null;
        if (cart && animalId) {
          if (data.hitched) {
            const animal = this.upsertLanTamedAnimal(animalId, data, playerId);
            if (!cart.hitchedAnimalIds.includes(animalId)) {
              cart.hitchedAnimalIds.push(animalId);
            }
            if (animal) {
              animal.cartId = cartId;
              animal.hasHarness = true;
              animal.leaderPlayerId = null;
            }
            if (this.room.activeLeashes?.has(animalId)) {
              this.room.activeLeashes.delete(animalId);
            }
          } else {
            cart.hitchedAnimalIds = cart.hitchedAnimalIds.filter((id) => id !== animalId);
            const animal = this.room.tamedAnimals.get(animalId);
            if (animal) {
              animal.cartId = null;
              animal.hasHarness = false;
            }
          }
          if (typeof data.x === 'number') cart.x = data.x;
          if (typeof data.y === 'number') cart.y = data.y;
          if (typeof data.z === 'number') cart.z = data.z;
          if (typeof data.yaw === 'number') cart.yaw = data.yaw;
        }
        break;
      }
      case 'CART_DRIVER_LOCK':
        break;
      case 'TRANSPORT_CARGO_TRANSFER': {
        const kind = data.kind === 'cart' ? 'cart' : 'pack_animal';
        const targetId = typeof data.targetId === 'string' ? data.targetId : '';
        const direction = data.direction === 'withdraw' ? 'withdraw' : 'deposit';
        const itemId = typeof data.itemId === 'string' ? data.itemId : '';
        const count = typeof data.count === 'number' && Number.isFinite(data.count)
          ? Math.max(1, Math.min(200, Math.floor(data.count)))
          : 1;
        if (!targetId || !itemId) break;
        let slots = null;
        if (kind === 'cart') {
          const cart = this.room.carts.get(targetId);
          if (cart) slots = cart.inventory;
        } else {
          const animal = this.room.tamedAnimals.get(targetId);
          if (animal) {
            if (!Array.isArray(animal.packInventory) || animal.packInventory.length === 0) {
              animal.packInventory = new Array(8).fill(null);
            }
            slots = animal.packInventory;
          }
        }
        if (!slots) break;
        if (direction === 'deposit') {
          const existingIdx = slots.findIndex((s) => s && s.itemId === itemId && s.quantity < 99);
          if (existingIdx !== -1 && slots[existingIdx]) {
            slots[existingIdx].quantity = Math.min(99, slots[existingIdx].quantity + count);
          } else {
            const emptyIdx = slots.findIndex((s) => s === null);
            if (emptyIdx !== -1) {
              slots[emptyIdx] = { itemId, quantity: count };
            } else if (slots.length < 32) {
              slots.push({ itemId, quantity: count });
            }
          }
        } else {
          let rem = count;
          for (let i = 0; i < slots.length && rem > 0; i++) {
            const slot = slots[i];
            if (!slot || slot.itemId !== itemId) continue;
            const take = Math.min(slot.quantity, rem);
            slot.quantity -= take;
            if (slot.quantity <= 0) slots[i] = null;
            rem -= take;
          }
        }
        break;
      }
      default:
        break;
    }
  }

  writeLanAnimalSeats(rec, seats) {
    const cap = seats.length;
    const list = [];
    const passengers = [];
    for (let i = 0; i < cap; i++) {
      const pid = seats[i];
      if (!pid) continue;
      const seatRole = i === 0 ? 'driver' : 'passenger';
      list.push({ seatIndex: i, playerId: pid, role: seatRole });
      if (i > 0) passengers.push(pid);
    }
    rec.capacity = cap;
    rec.driverPlayerId = seats[0] ?? null;
    rec.riderPlayerId = seats[0] ?? null;
    rec.passengerPlayerIds = passengers;
    rec.seatAssignments = list;
  }

  ensureLanAnimalSeats(rec) {
    const cap = getLanAnimalSeatCapacity(rec.species);
    const seats = normalizeLanSeatArray(
      cap,
      rec.seatAssignments,
      rec.driverPlayerId ?? rec.riderPlayerId,
      rec.passengerPlayerIds,
    );
    this.writeLanAnimalSeats(rec, seats);
    return seats;
  }

  writeLanCartSeats(cart, seats) {
    const cap = seats.length;
    const list = [];
    const passengers = [];
    for (let i = 0; i < cap; i++) {
      const pid = seats[i];
      if (!pid) continue;
      const seatRole = i === 0 ? 'driver' : 'passenger';
      list.push({ seatIndex: i, playerId: pid, role: seatRole });
      if (i > 0) passengers.push(pid);
    }
    cart.capacity = cap;
    cart.driverPlayerId = seats[0] ?? null;
    cart.passengerPlayerIds = passengers;
    cart.seatAssignments = list;
  }

  ensureLanCartSeats(cart) {
    const spec = getLanCartSpec(cart.sizeClass);
    const seats = normalizeLanSeatArray(
      spec.seatCapacity,
      cart.seatAssignments,
      cart.driverPlayerId,
      cart.passengerPlayerIds,
    );
    this.writeLanCartSeats(cart, seats);
    return seats;
  }

  resolveLanPlayerTransportSeat(playerId) {
    if (!this.room || !playerId) return null;
    if (this.room.tamedAnimals) {
      for (const animal of this.room.tamedAnimals.values()) {
        const seats = this.ensureLanAnimalSeats(animal);
        const idx = seats.indexOf(playerId);
        if (idx !== -1) {
          return {
            kind: 'animal',
            targetId: animal.id,
            seatIndex: idx,
            role: idx === 0 ? 'driver' : 'passenger',
          };
        }
      }
    }
    if (this.room.carts) {
      for (const cart of this.room.carts.values()) {
        const seats = this.ensureLanCartSeats(cart);
        const idx = seats.indexOf(playerId);
        if (idx !== -1) {
          return {
            kind: 'cart',
            targetId: cart.id,
            seatIndex: idx,
            role: idx === 0 ? 'driver' : 'passenger',
          };
        }
      }
    }
    return null;
  }

  sendLanMountRejected(playerId, targetKind, targetId, reason, capacity = 0, occupiedCount = 0) {
    this.sendTo(playerId, 'GAME_EVENT', {
      event: 'MOUNT_REJECTED',
      data: {
        targetKind,
        targetId,
        reason,
        capacity,
        occupiedCount,
      },
      actorId: 'server',
      serverTimestamp: Date.now(),
    });
  }

  releasePlayerTransportLocks(playerId, broadcastEvents = true) {
    if (!this.room || !playerId) return false;
    const now = Date.now();
    let changed = false;
    if (this.room.tamedAnimals) {
      for (const animal of this.room.tamedAnimals.values()) {
        const seats = this.ensureLanAnimalSeats(animal);
        const prevIdx = seats.indexOf(playerId);
        if (prevIdx !== -1) {
          seats[prevIdx] = null;
          let promotedDriverId = null;
          if (prevIdx === 0) {
            for (let i = 1; i < seats.length; i++) {
              if (seats[i]) {
                promotedDriverId = seats[i];
                seats[0] = promotedDriverId;
                seats[i] = null;
                break;
              }
            }
          }
          this.writeLanAnimalSeats(animal, seats);
          changed = true;
          if (broadcastEvents && this.sessions.size > 0) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'PASSENGER_LEFT',
              data: {
                targetKind: 'animal',
                animalId: animal.id,
                playerId,
                seatIndex: prevIdx,
                capacity: animal.capacity ?? seats.length,
                driverPlayerId: animal.driverPlayerId ?? null,
                seatAssignmentsJson: JSON.stringify(animal.seatAssignments ?? []),
                x: animal.x,
                y: animal.y,
                z: animal.z,
                yaw: animal.yaw,
              },
              actorId: playerId,
              serverTimestamp: now,
            }, null);
            if (promotedDriverId) {
              this.broadcast('GAME_EVENT', playerId, {
                event: 'DRIVER_CHANGED',
                data: {
                  targetKind: 'animal',
                  animalId: animal.id,
                  previousDriverId: playerId,
                  newDriverPlayerId: promotedDriverId,
                  seatIndex: 0,
                  capacity: animal.capacity ?? seats.length,
                  seatAssignmentsJson: JSON.stringify(animal.seatAssignments ?? []),
                },
                actorId: playerId,
                serverTimestamp: now,
              }, null);
            }
          }
        }
        if (animal.leaderPlayerId === playerId) {
          animal.leaderPlayerId = null;
          changed = true;
        }
      }
    }
    if (this.room.activeLeashes) {
      let releasedLeashes = false;
      for (const [aid, leash] of this.room.activeLeashes.entries()) {
        if (leash.sourceType === 'PLAYER' && leash.sourceEntityId === playerId) {
          this.room.activeLeashes.delete(aid);
          releasedLeashes = true;
          changed = true;
        }
      }
      if (releasedLeashes && broadcastEvents && this.sessions.size > 0) {
        this.broadcast('GAME_EVENT', playerId, {
          event: 'ANIMAL_RELEASE_ALL',
          data: {},
          actorId: playerId,
          serverTimestamp: now,
        }, null);
      }
    }
    if (this.room.carts) {
      for (const cart of this.room.carts.values()) {
        const seats = this.ensureLanCartSeats(cart);
        const prevIdx = seats.indexOf(playerId);
        if (prevIdx !== -1) {
          seats[prevIdx] = null;
          let promotedDriverId = null;
          if (prevIdx === 0) {
            for (let i = 1; i < seats.length; i++) {
              if (seats[i]) {
                promotedDriverId = seats[i];
                seats[0] = promotedDriverId;
                seats[i] = null;
                break;
              }
            }
          }
          this.writeLanCartSeats(cart, seats);
          changed = true;
          if (broadcastEvents && this.sessions.size > 0) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'CART_EXITED',
              data: {
                targetKind: 'cart',
                cartId: cart.id,
                playerId,
                seatIndex: prevIdx,
                capacity: cart.capacity ?? seats.length,
                driverPlayerId: cart.driverPlayerId ?? null,
                seatAssignmentsJson: JSON.stringify(cart.seatAssignments ?? []),
                x: cart.x,
                y: cart.y,
                z: cart.z,
                yaw: cart.yaw,
              },
              actorId: playerId,
              serverTimestamp: now,
            }, null);
            if (promotedDriverId) {
              this.broadcast('GAME_EVENT', playerId, {
                event: 'CART_DRIVER_CHANGED',
                data: {
                  targetKind: 'cart',
                  cartId: cart.id,
                  previousDriverId: playerId,
                  newDriverPlayerId: promotedDriverId,
                  seatIndex: 0,
                  capacity: cart.capacity ?? seats.length,
                  seatAssignmentsJson: JSON.stringify(cart.seatAssignments ?? []),
                },
                actorId: playerId,
                serverTimestamp: now,
              }, null);
            }
          }
        }
      }
    }
    return changed;
  }

  upsertLanTamedAnimal(animalId, data, defaultOwnerId) {
    if (!this.room || !animalId) return null;
    if (!this.room.tamedAnimals) this.room.tamedAnimals = new Map();
    const existing = this.room.tamedAnimals.get(animalId);
    const species = typeof data.species === 'string' && data.species.trim() ? data.species.trim().slice(0, 48) : existing?.species;
    if (!species) return null;
    const cap = getLanAnimalSeatCapacity(species);
    const rec = existing || {
      id: animalId,
      species,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      variant: typeof data.variant === 'number' ? data.variant : 0,
      hp: typeof data.hp === 'number' ? data.hp : 60,
      ownershipState: typeof data.ownershipState === 'string' ? data.ownershipState : 'tamed',
      ownerPlayerId: data.ownerPlayerId === null ? null : typeof data.ownerPlayerId === 'string' ? data.ownerPlayerId : defaultOwnerId,
      capacity: cap,
      driverPlayerId: null,
      riderPlayerId: null,
      passengerPlayerIds: [],
      seatAssignments: [],
      leaderPlayerId: null,
      cartId: null,
      ageStage: data.ageStage === 'young' ? 'young' : 'adult',
      gender: data.gender === 'female' ? 'female' : 'male',
      maturityProgressHours: typeof data.maturityProgressHours === 'number' ? data.maturityProgressHours : 0,
      tameProgress: typeof data.tameProgress === 'number' ? data.tameProgress : 0,
      hasSaddle: Boolean(data.hasSaddle),
      hasSaddlebags: Boolean(data.hasSaddlebags),
      hasHalter: Boolean(data.hasHalter),
      hasHarness: Boolean(data.hasHarness),
      packInventory: [],
    };
    if (typeof data.x === 'number' && Number.isFinite(data.x)) rec.x = data.x;
    if (typeof data.y === 'number' && Number.isFinite(data.y)) rec.y = data.y;
    if (typeof data.z === 'number' && Number.isFinite(data.z)) rec.z = data.z;
    if (typeof data.yaw === 'number' && Number.isFinite(data.yaw)) rec.yaw = data.yaw;
    if (typeof data.hp === 'number' && Number.isFinite(data.hp)) rec.hp = Math.max(1, Math.round(data.hp));
    if (typeof data.tameProgress === 'number' && Number.isFinite(data.tameProgress)) rec.tameProgress = data.tameProgress;
    if (typeof data.ownershipState === 'string' && data.ownershipState) rec.ownershipState = data.ownershipState;
    if (data.ownerPlayerId === null || typeof data.ownerPlayerId === 'string') rec.ownerPlayerId = data.ownerPlayerId;
    if (typeof data.hasSaddle === 'boolean') rec.hasSaddle = data.hasSaddle;
    if (typeof data.hasSaddlebags === 'boolean') rec.hasSaddlebags = data.hasSaddlebags;
    if (typeof data.hasHalter === 'boolean') rec.hasHalter = data.hasHalter;
    if (typeof data.hasHarness === 'boolean') rec.hasHarness = data.hasHarness;
    if (data.customName === null) {
      delete rec.customName;
    } else if (typeof data.customName === 'string') {
      const sanitized = sanitizePersistedAnimalNameLan(data.customName);
      if (sanitized) {
        rec.customName = sanitized;
      } else {
        delete rec.customName;
      }
    }
    if (typeof data.companionCommand === 'string' && data.companionCommand) {
      rec.companionCommand = data.companionCommand.slice(0, 24);
    }
    if (typeof data.priorCompanionCommand === 'string' && data.priorCompanionCommand) {
      rec.priorCompanionCommand = data.priorCompanionCommand.slice(0, 24);
    }
    if (data.guardTargetAnimalId === null || typeof data.guardTargetAnimalId === 'string') {
      rec.guardTargetAnimalId =
        data.guardTargetAnimalId === null ? null : data.guardTargetAnimalId.slice(0, 64);
    }
    this.ensureLanAnimalSeats(rec);
    this.room.tamedAnimals.set(animalId, rec);
    return rec;
  }

  getStatus() {
    const ip = getPrimaryLanIp();
    return {
      running: Boolean(this.httpServer && this.httpServer.listening),
      ip,
      allIps: getLocalIpv4Addresses(),
      port: this.port,
      address: `${ip}:${this.port}`,
      baseUrl: `http://${ip}:${this.port}`,
      room: this.room ? this.buildRoomSnapshot() : null,
    };
  }

  buildRoomSnapshot() {
    if (!this.room) return null;
    const now = Date.now();
    const worldTime = this.materializeWorldTime(now);
    return {
      roomId: this.room.roomId,
      roomCode: this.room.roomCode,
      roomName: this.room.roomName,
      gameVersion: this.room.gameVersion,
      hostId: this.room.hostId,
      hostName: this.room.hostName,
      maxPlayers: MAX_LAN_PLAYERS,
      status: this.room.status,
      createdAt: this.room.createdAt,
      lastActivityAt: now,
      serverTimestamp: now,
      worldTime,
      worldWeather: { ...this.room.worldWeather },
      players: Array.from(this.room.players.values()).map((p) => ({
        playerId: p.playerId,
        networkEntityId: p.networkEntityId,
        displayName: p.displayName,
        isHost: p.playerId === this.room.hostId,
        isReady: p.isReady,
        joinedAt: p.joinedAt,
        avatarColor: p.avatarColor,
        characterId: sanitizeCharacterId(p.characterId),
        pingMs: p.pingMs ?? 2,
        connectionQuality: 'excellent',
        level: p.level ?? 1,
        partyId: p.partyId ?? null,
        health: p.health ?? 100,
        maxHealth: p.maxHealth ?? 100,
        isDead: Boolean(p.isDead),
        state: p.state,
      })),
      gameState: {
        worldName: this.room.worldName,
        worldType: this.room.worldType,
        difficulty: this.room.difficulty,
        seed: this.room.seed,
        privacy: 'public',
        isPrivate: false,
        allowFriends: true,
        requireAllReady: false,
        worldSettingsPermission: this.room.worldSettingsPermission || 'HOST_ONLY',
        worldSettings: {
          worldType: this.room.worldType,
          difficulty: this.room.difficulty,
          pvpEnabled: false,
          friendlyFire: Boolean(this.room.friendlyFire),
          staminaUnlimited: this.room.worldType === 'creative',
          spawnX: 0,
          spawnY: 0,
          spawnZ: 4,
        },
        locked: false,
        hasPassword: false,
      },
    };
  }

  createEnvelope(type, playerId, payload) {
    return {
      type,
      roomId: this.room ? this.room.roomId : '',
      playerId,
      seq: ++this.seqCounter,
      timestamp: Date.now(),
      payload,
    };
  }

  broadcast(type, senderId, payload, excludePlayerId = null) {
    const env = this.createEnvelope(type, senderId, payload);
    const json = JSON.stringify(env);
    for (const [pid, sess] of this.sessions.entries()) {
      if (excludePlayerId && pid === excludePlayerId) continue;
      if (sess.ws && sess.ws.isOpen()) {
        sess.ws.send(json);
      }
    }
  }

  sendTo(playerId, type, payload) {
    const sess = this.sessions.get(playerId);
    if (!sess || !sess.ws || !sess.ws.isOpen()) return;
    sess.ws.send(this.createEnvelope(type, 'server', payload));
  }

  initRoom(options = {}) {
    const hostName = sanitizeText(options.playerName, 24, 'Host');
    const roomName = sanitizeText(options.roomName, 36, 'World of Adventure LAN');
    const worldName = sanitizeText(options.worldName, 36, roomName);
    const allowedWorldTypes = ['normal', 'survival', 'adventure', 'creative'];
    const worldType = allowedWorldTypes.includes(options.worldType)
      ? options.worldType
      : 'normal';
    const difficulty =
      options.difficulty === 'easy' || options.difficulty === 'hard'
        ? options.difficulty
        : 'normal';
    const seed =
      typeof options.seed === 'number' && Number.isFinite(options.seed) && options.seed > 0
        ? Math.floor(Math.abs(options.seed))
        : Math.floor(100000 + Math.random() * 899999);

    const roomId = randomId('lan', 9);
    const roomCode = generateLanCode();
    const hostId = randomId('pl', 8);
    const hostToken = randomId('tok', 16);
    const now = Date.now();

    const optTime = options.worldTime && typeof options.worldTime === 'object' ? options.worldTime : null;
    let initHours = optTime && typeof optTime.worldHours === 'number' && Number.isFinite(optTime.worldHours)
      ? optTime.worldHours
      : 8.5;
    initHours = ((initHours % 24) + 24) % 24;
    const initDayCount =
      optTime && typeof optTime.dayCount === 'number' && Number.isFinite(optTime.dayCount)
        ? Math.max(1, Math.round(optTime.dayCount))
        : 1;
    const initFullDaySec =
      optTime && typeof optTime.fullDayDurationSeconds === 'number' && Number.isFinite(optTime.fullDayDurationSeconds) && optTime.fullDayDurationSeconds > 0
        ? optTime.fullDayDurationSeconds
        : 360;
    const initTimeScale =
      optTime && typeof optTime.timeScale === 'number' && Number.isFinite(optTime.timeScale)
        ? Math.max(0, Math.min(10, optTime.timeScale))
        : 1;
    const initPaused = Boolean(optTime && optTime.paused);

    const optWeather = options.worldWeather && typeof options.worldWeather === 'object' ? options.worldWeather : null;
    const validWeathers = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'fog'];
    const initCurrentWeather =
      optWeather && validWeathers.includes(optWeather.currentState)
        ? optWeather.currentState
        : 'clear';
    const initTargetWeather =
      optWeather && validWeathers.includes(optWeather.targetState)
        ? optWeather.targetState
        : initCurrentWeather;

    const initialCoins = worldType === 'creative' ? 500 : 0;
    const hostCharacterId = sanitizeCharacterId(options.characterId);
    const hostPlayer = {
      playerId: hostId,
      networkEntityId: `net_${hostId}`,
      displayName: hostName,
      isHost: true,
      isReady: true,
      joinedAt: now,
      avatarColor: AVATAR_COLORS[0],
      characterId: hostCharacterId,
      pingMs: 1,
      level: 1,
      xp: 0,
      coins: initialCoins,
      partyId: null,
      partyReady: false,
      partyJoinedAt: now,
      health: 100,
      maxHealth: 100,
      isDead: false,
      reviveAtMs: null,
      lastDamageAtMs: 0,
      lastAttackAtMs: 0,
      lastSwingId: null,
      lastSwingWeaponId: null,
      lastSwingAtMs: 0,
      lastSwingTargetIds: [],
      lastEnemyAttackAtBySource: new Map(),
      claimedRewardIds: [],
      position: { x: 0, y: 0, z: 4, yaw: 0 },
      state: {
        x: 0,
        y: 0,
        z: 4,
        yaw: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        movementState: 'idle',
        crouching: false,
        grounded: true,
        characterId: hostCharacterId,
        networkEntityId: `net_${hostId}`,
        health: 100,
        maxHealth: 100,
        isDead: false,
        serverTime: now,
      },
    };

    const openedChests = new Set();
    const collectedPickups = new Set();
    const depletedResources = new Map();
    const doors = new Map();
    const placedBeds = new Map();
    const placedStations = new Map();
    const playerBuildings = new Map();
    const villagesDev = new Map();
    const discoveredLandmarks = new Set(['spawn-glade']);
    const droppedItems = new Map();
    const entities = new Map();
    const tamedAnimals = new Map();
    const carts = new Map();
    const tetherPosts = new Map();
    const activeLeashes = new Map();

    const savedState =
      options.savedWorldState && typeof options.savedWorldState === 'object'
        ? options.savedWorldState
        : null;
    if (savedState) {
      if (Array.isArray(savedState.openedChests)) {
        for (const id of savedState.openedChests) {
          if (typeof id === 'string' && id) openedChests.add(id);
        }
      }
      if (Array.isArray(savedState.collectedPickups)) {
        for (const id of savedState.collectedPickups) {
          if (typeof id === 'string' && id) collectedPickups.add(id);
        }
      }
      if (Array.isArray(savedState.depletedResources)) {
        for (const r of savedState.depletedResources) {
          if (r && typeof r.id === 'string' && r.id) {
            depletedResources.set(r.id, { ...r });
          }
        }
      }
      if (Array.isArray(savedState.doors)) {
        for (const d of savedState.doors) {
          if (d && typeof d.id === 'string' && d.id) {
            doors.set(d.id, Boolean(d.isOpen));
          }
        }
      }
      if (Array.isArray(savedState.placedBeds)) {
        for (const b of savedState.placedBeds) {
          if (b && typeof b.id === 'string' && b.id) {
            placedBeds.set(b.id, { ...b });
          }
        }
      }
      if (Array.isArray(savedState.placedStations)) {
        for (const s of savedState.placedStations) {
          if (s && typeof s.id === 'string' && s.id) {
            placedStations.set(s.id, { ...s });
          }
        }
      }
      if (Array.isArray(savedState.playerBuildings)) {
        for (const pb of savedState.playerBuildings) {
          if (pb && typeof pb.id === 'string' && pb.id) {
            playerBuildings.set(pb.id, { ...pb });
          }
        }
      }
      if (Array.isArray(savedState.villagesDev)) {
        for (const vd of savedState.villagesDev) {
          if (vd && typeof vd.villageId === 'string' && vd.villageId) {
            villagesDev.set(vd.villageId, {
              ...vd,
              completedRepairIds: Array.isArray(vd.completedRepairIds) ? [...vd.completedRepairIds] : [],
              completedProjectIds: Array.isArray(vd.completedProjectIds) ? [...vd.completedProjectIds] : [],
            });
          }
        }
      }
      if (Array.isArray(savedState.discoveredLandmarks)) {
        for (const lm of savedState.discoveredLandmarks) {
          if (typeof lm === 'string' && lm) discoveredLandmarks.add(lm);
        }
      }
      if (Array.isArray(savedState.droppedItems)) {
        for (const di of savedState.droppedItems) {
          if (di && typeof di.id === 'string' && di.id) {
            droppedItems.set(di.id, { ...di });
          }
        }
      }
      if (Array.isArray(savedState.tamedAnimals)) {
        for (const ta of savedState.tamedAnimals) {
          if (ta && typeof ta.id === 'string' && ta.id) {
            const cleanedCustomName = sanitizePersistedAnimalNameLan(ta.customName);
            tamedAnimals.set(ta.id, {
              ...ta,
              ...(cleanedCustomName ? { customName: cleanedCustomName } : {}),
              capacity: getLanAnimalSeatCapacity(ta.species || ''),
              driverPlayerId: null,
              riderPlayerId: null,
              passengerPlayerIds: [],
              seatAssignments: [],
              leaderPlayerId: null,
              cartId: null,
              packInventory: Array.isArray(ta.packInventory) ? ta.packInventory.map((s) => (s ? { ...s } : null)) : [],
            });
          }
        }
      }
      if (Array.isArray(savedState.carts)) {
        for (const c of savedState.carts) {
          if (c && typeof c.id === 'string' && c.id) {
            const hitchedIds = Array.isArray(c.hitchedAnimalIds) ? [...c.hitchedAnimalIds] : [];
            for (const aid of hitchedIds) {
              const ta = tamedAnimals.get(aid);
              if (ta) {
                ta.cartId = c.id;
                ta.hasHarness = true;
              }
            }
            const spec = getLanCartSpec(c.sizeClass);
            carts.set(c.id, {
              ...c,
              driverPlayerId: null,
              capacity: spec.seatCapacity,
              passengerPlayerIds: [],
              seatAssignments: [],
              hitchedAnimalIds: hitchedIds,
              inventory: Array.isArray(c.inventory) ? c.inventory.map((s) => (s ? { ...s } : null)) : [],
            });
          }
        }
      }
      if (Array.isArray(savedState.tetherPosts)) {
        for (const tp of savedState.tetherPosts) {
          if (tp && typeof tp.postId === 'string' && tp.postId) {
            tetherPosts.set(tp.postId, { ...tp });
          }
        }
      }
      if (Array.isArray(savedState.activeLeashes)) {
        for (const al of savedState.activeLeashes) {
          if (al && typeof al.animalId === 'string' && al.animalId && al.sourceType !== 'PLAYER' && al.sourceEntityId) {
            activeLeashes.set(al.animalId, {
              ...al,
              attachmentPoint: al.attachmentPoint ? { ...al.attachmentPoint } : { x: 0, y: 0, z: 0 },
            });
          }
        }
      }
      if (Array.isArray(savedState.deadEntities)) {
        for (const de of savedState.deadEntities) {
          if (de && typeof de.id === 'string' && de.id) {
            entities.set(de.id, {
              id: de.id,
              kind: de.kind === 'animal' ? 'animal' : 'enemy',
              archetype: 'default',
              maxHp: 100,
              hp: 0,
              isDead: true,
              diedAtMs: now,
              x: 0,
              y: 0,
              z: 0,
              yaw: 0,
              state: 'dead',
              lastUpdatedAtMs: now,
            });
          }
        }
      }
    }

    const hostGameVersion = this.getHostGameVersion();

    this.room = {
      roomId,
      roomCode,
      roomName,
      gameVersion: hostGameVersion,
      worldName,
      worldType,
      difficulty,
      seed,
      hostId,
      hostName,
      status: 'waiting',
      createdAt: now,
      worldSettingsPermission: 'HOST_ONLY',
      friendlyFire: false,
      players: new Map([[hostId, hostPlayer]]),
      parties: new Map(),
      partyInvites: new Map(),
      entities,
      activeArrows: new Map(),
      bossEncounters: new Map(),
      droppedItems,
      openedChests,
      collectedPickups,
      depletedResources,
      doors,
      placedBeds,
      placedStations,
      playerBuildings,
      villagesDev,
      tamedAnimals,
      carts,
      tetherPosts,
      activeLeashes,
      discoveredLandmarks,
      perPlayerPickups: new Map(),
      transportSyncAt: new Map(),
      worldTime: {
        worldHours: initHours,
        dayCount: initDayCount,
        fullDayDurationSeconds: initFullDaySec,
        timeScale: initTimeScale,
        paused: initPaused,
        anchorServerMs: now,
      },
      worldWeather: {
        currentState: initCurrentWeather,
        targetState: initTargetWeather,
        intensity:
          optWeather && typeof optWeather.intensity === 'number' && Number.isFinite(optWeather.intensity)
            ? Math.max(0, Math.min(1, optWeather.intensity))
            : 0,
        dynamicEnabled: optWeather ? optWeather.dynamicEnabled !== false : true,
        transitionDurationSeconds:
          optWeather && typeof optWeather.transitionDurationSeconds === 'number' && Number.isFinite(optWeather.transitionDurationSeconds)
            ? Math.max(2, Math.min(120, optWeather.transitionDurationSeconds))
            : 14,
        startMs: now,
        durationMs: 240_000,
        endMs: now + 240_000,
      },
    };

    this.sessions.clear();
    this.sessions.set(hostId, { token: hostToken, ws: null, player: hostPlayer });
    this.chatHistory = [];
    this.startTimeSyncLoop();

    return {
      ok: true,
      room: this.buildRoomSnapshot(),
      playerId: hostId,
      sessionToken: hostToken,
      wsPath: `/api/multiplayer/ws?roomId=${encodeURIComponent(roomId)}&playerId=${encodeURIComponent(hostId)}&token=${encodeURIComponent(hostToken)}&gameVersion=${encodeURIComponent(hostGameVersion)}`,
    };
  }

  joinPlayer(options = {}) {
    if (!this.room) {
      return { status: 404, body: { ok: false, error: 'ROOM_NOT_FOUND', message: 'LAN game not found.' } };
    }
    const codeOrId = String(options.roomCodeOrId || '').trim();
    if (
      codeOrId &&
      codeOrId.toUpperCase() !== this.room.roomCode.toUpperCase() &&
      codeOrId !== this.room.roomId
    ) {
      return { status: 404, body: { ok: false, error: 'ROOM_NOT_FOUND', message: 'Invalid LAN code.' } };
    }
    if (this.room.players.size >= MAX_LAN_PLAYERS) {
      return {
        status: 409,
        body: { ok: false, error: 'ROOM_FULL', message: 'LAN GAME FULL (4 / 4 players).' },
      };
    }
    if (!isExactLanGameVersionMatch(options.gameVersion, this.room.gameVersion)) {
      return {
        status: 409,
        body: buildLanVersionMismatchPayload(options.gameVersion, this.room.gameVersion),
      };
    }

    const displayName = sanitizeText(options.playerName, 24, `Player ${this.room.players.size + 1}`);
    const playerId = randomId('pl', 8);
    if (this.room.players.has(playerId)) {
      return { status: 409, body: { ok: false, error: 'DUPLICATE_PLAYER_ID', message: 'Duplicate player ID.' } };
    }
    const token = randomId('tok', 16);
    const now = Date.now();
    const colorIdx = this.room.players.size % AVATAR_COLORS.length;
    const spawnOffset = (this.room.players.size - 1) * 2.2;

    const initialCoins = this.room.worldType === 'creative' ? 500 : 0;
    const playerCharacterId = sanitizeCharacterId(options.characterId);
    const player = {
      playerId,
      networkEntityId: `net_${playerId}`,
      displayName,
      isHost: false,
      isReady: false,
      joinedAt: now,
      avatarColor: AVATAR_COLORS[colorIdx],
      characterId: playerCharacterId,
      pingMs: 4,
      level: 1,
      xp: 0,
      coins: initialCoins,
      partyId: null,
      partyReady: false,
      partyJoinedAt: now,
      health: 100,
      maxHealth: 100,
      isDead: false,
      reviveAtMs: null,
      lastDamageAtMs: 0,
      lastAttackAtMs: 0,
      lastSwingId: null,
      lastSwingWeaponId: null,
      lastSwingAtMs: 0,
      lastSwingTargetIds: [],
      lastEnemyAttackAtBySource: new Map(),
      claimedRewardIds: [],
      position: { x: spawnOffset, y: 0, z: 4, yaw: 0 },
      state: {
        x: spawnOffset,
        y: 0,
        z: 4,
        yaw: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        movementState: 'idle',
        crouching: false,
        grounded: true,
        characterId: playerCharacterId,
        networkEntityId: `net_${playerId}`,
        health: 100,
        maxHealth: 100,
        isDead: false,
        serverTime: now,
      },
    };

    this.room.players.set(playerId, player);
    this.sessions.set(playerId, { token, ws: null, player });

    const snap = this.buildRoomSnapshot();
    this.broadcast('PLAYER_JOIN', playerId, {
      player: snap.players.find((p) => p.playerId === playerId),
      room: snap,
    }, playerId);
    this.broadcast('ROOM_STATE', 'server', snap);

    return {
      status: 200,
      body: {
        ok: true,
        room: snap,
        playerId,
        sessionToken: token,
        wsPath: `/api/multiplayer/ws?roomId=${encodeURIComponent(this.room.roomId)}&playerId=${encodeURIComponent(playerId)}&token=${encodeURIComponent(token)}&gameVersion=${encodeURIComponent(this.room.gameVersion)}`,
      },
    };
  }

  removePlayer(playerId, reason = 'disconnected') {
    if (!this.room || !this.room.players.has(playerId)) return;
    const isHost = playerId === this.room.hostId;
    this.releasePlayerTransportLocks(playerId);
    this.removePlayerFromParty(playerId);
    const sess = this.sessions.get(playerId);
    if (sess && sess.ws && sess.ws.isOpen()) {
      sess.ws.close(1000, reason);
    }
    this.sessions.delete(playerId);
    this.room.players.delete(playerId);

    if (isHost) {
      this.stopTimeSyncLoop();
      // Gracefully close LAN session when host leaves so no client crashes or corrupts saves
      this.broadcast('ROOM_CLOSED', 'server', {
        reason: 'LAN host ended the session.',
      });
      for (const [, other] of this.sessions.entries()) {
        if (other.ws && other.ws.isOpen()) {
          other.ws.close(4000, 'LAN host ended the session.');
        }
      }
      this.sessions.clear();
      this.room = null;
      return;
    }

    const snap = this.buildRoomSnapshot();
    this.broadcast('PLAYER_LEAVE', playerId, { playerId, reason, room: snap });
    this.broadcast('ROOM_STATE', 'server', snap);
    this.broadcastAllPartyStates();
  }

  grantProgression(playerId, deltaXp, deltaCoins, reason) {
    if (!this.room) return null;
    const player = this.room.players.get(playerId);
    if (!player) return null;
    if (deltaCoins !== 0) {
      player.coins = Math.max(0, Math.min(MAX_PLAYER_COINS, Math.round((player.coins || 0) + deltaCoins)));
    }
    if (deltaXp > 0 && (player.level || 1) < MAX_PLAYER_LEVEL) {
      player.xp = (player.xp || 0) + Math.round(deltaXp);
      while (player.level < MAX_PLAYER_LEVEL && player.xp >= player.level * 100) {
        player.xp -= player.level * 100;
        player.level += 1;
      }
      if (player.level >= MAX_PLAYER_LEVEL) {
        player.level = MAX_PLAYER_LEVEL;
        player.xp = 0;
      }
    }
    const payload = {
      playerId,
      coins: player.coins,
      xp: player.xp,
      level: player.level,
      xpToNextLevel: player.level * 100,
      reason,
    };
    this.sendTo(playerId, 'PROGRESSION_UPDATED', payload);
    return payload;
  }

  grantIdempotentReward(playerId, grantId, opts) {
    if (!this.room) return false;
    const player = this.room.players.get(playerId);
    if (!player) return false;
    if (!Array.isArray(player.claimedRewardIds)) {
      player.claimedRewardIds = [];
    }
    if (player.claimedRewardIds.includes(grantId)) {
      return false;
    }
    player.claimedRewardIds.push(grantId);
    if (player.claimedRewardIds.length > 256) {
      player.claimedRewardIds = player.claimedRewardIds.slice(-256);
    }

    const grantedItems = [];
    for (const item of opts.items || []) {
      if (!item || !item.itemId || !(item.count > 0)) continue;
      grantedItems.push({ itemId: item.itemId, count: Math.round(item.count) });
    }
    const xpAmt = Math.max(0, Math.round(opts.xp || 0));
    const coinsAmt = Math.max(0, Math.round(opts.coins || 0));
    this.grantProgression(playerId, xpAmt, coinsAmt, opts.reason || 'reward');

    this.sendTo(playerId, 'LOOT_GRANTED', {
      grantId,
      playerId,
      mode: opts.mode || 'personal',
      sourceKind: opts.sourceKind || 'enemy',
      sourceId: opts.sourceId || '',
      ...(opts.archetype ? { archetype: opts.archetype } : {}),
      xp: xpAmt,
      coins: coinsAmt,
      items: grantedItems,
      reason: opts.reason || 'reward',
      timestamp: opts.now || Date.now(),
    });
    return true;
  }

  syncBossEncounterFromEntity(entity, fallbackTargetId, broadcastIfChanged, now) {
    if (!this.room || !isBossArchetypeOrFlag(entity.kind, entity.archetype, entity.isBoss)) {
      return null;
    }
    entity.isBoss = true;
    const phase = entity.hp <= Math.floor(entity.maxHp * 0.5) ? 2 : 1;
    entity.bossPhase = phase;
    const prev = this.room.bossEncounters.get(entity.id) || null;
    const nextAttackState = entity.attackState || (prev && prev.attackState) || 'idle';
    const nextTargetId =
      entity.targetPlayerId !== undefined
        ? entity.targetPlayerId
        : (prev && prev.targetPlayerId !== undefined ? prev.targetPlayerId : fallbackTargetId);

    const next = {
      bossId: entity.id,
      archetype: entity.archetype,
      hp: entity.hp,
      maxHp: entity.maxHp,
      isDead: entity.isDead,
      state: entity.state,
      attackState: nextAttackState,
      phase,
      targetPlayerId: entity.isDead ? null : nextTargetId,
      damageByPlayer: { ...(entity.damageByPlayer || (prev && prev.damageByPlayer) || {}) },
      x: entity.x,
      y: entity.y,
      z: entity.z,
      yaw: entity.yaw,
      killSeq: entity.killSeq || (prev && prev.killSeq) || 0,
      updatedAtMs: now,
    };

    const significantChange =
      !prev ||
      prev.hp !== next.hp ||
      prev.maxHp !== next.maxHp ||
      prev.isDead !== next.isDead ||
      prev.phase !== next.phase ||
      prev.attackState !== next.attackState ||
      prev.targetPlayerId !== next.targetPlayerId ||
      prev.state !== next.state;

    this.room.bossEncounters.set(entity.id, next);
    if (broadcastIfChanged && significantChange) {
      this.broadcast('BOSS_STATE_UPDATED', this.room.hostId || 'server', {
        ...next,
        damageByPlayer: { ...next.damageByPlayer },
      });
    }
    return next;
  }

  resolveEnemyOrBossLoot(entity, killerId, now) {
    if (!this.room) return;
    entity.killSeq = (entity.killSeq || 0) + 1;
    const killSeq = entity.killSeq;
    const table = LAN_ENEMY_LOOT_TABLES[entity.archetype] || LAN_ENEMY_LOOT_TABLES.bandit_scout;
    const isBoss = isBossArchetypeOrFlag(entity.kind, entity.archetype, entity.isBoss || table.isBoss);

    const killerPersonalItems = [];
    for (const drop of table.personal.items || []) {
      const chance = drop.chance !== undefined ? drop.chance : 1;
      const roll = deterministicLootRoll(`${entity.id}:k${killSeq}:${drop.itemId}:personal`);
      if (roll <= chance) {
        killerPersonalItems.push({ itemId: drop.itemId, count: drop.count });
      }
    }

    this.grantIdempotentReward(killerId, `loot:${entity.id}:k${killSeq}:${killerId}:personal`, {
      mode: 'personal',
      sourceKind: isBoss ? 'boss' : 'enemy',
      sourceId: entity.id,
      archetype: entity.archetype,
      xp: table.personal.xp,
      coins: table.personal.coins,
      items: killerPersonalItems,
      reason: isBoss ? `boss_killed:${entity.archetype}` : 'enemy_killed',
      now,
    });

    const dmgMap = entity.damageByPlayer || {};
    const contributors = Object.keys(dmgMap).filter(
      (pid) => dmgMap[pid] > 0 && this.room.players.has(pid),
    );
    if (!contributors.includes(killerId)) {
      contributors.push(killerId);
    }

    if (isBoss) {
      for (const pid of contributors) {
        if (pid === killerId) continue;
        this.grantIdempotentReward(pid, `loot:${entity.id}:k${killSeq}:${pid}:personal`, {
          mode: 'personal',
          sourceKind: 'boss',
          sourceId: entity.id,
          archetype: entity.archetype,
          xp: Math.max(10, Math.round(table.personal.xp * 0.5)),
          coins: Math.max(5, Math.round(table.personal.coins * 0.5)),
          items: killerPersonalItems,
          reason: `boss_assist:${entity.archetype}`,
          now,
        });
      }
    }

    if (table.shared && contributors.length > 0) {
      const killer = this.room.players.get(killerId);
      const killerParty = killer && killer.partyId ? this.room.parties.get(killer.partyId) : null;
      const partyRecipients = killerParty
        ? killerParty.memberIds.filter((pid) => this.room.players.has(pid))
        : [];
      const sharedRecipients = Array.from(new Set([...contributors, ...partyRecipients]));
      const divisor = Math.max(1, sharedRecipients.length);
      const sharedXpEach = Math.max(5, Math.round(table.shared.xpPool / divisor));
      const sharedCoinsEach = Math.max(3, Math.round(table.shared.coinsPool / divisor));
      const sharedItems = (table.shared.items || []).map((it) => ({
        itemId: it.itemId,
        count: it.count,
      }));

      for (const pid of sharedRecipients) {
        this.grantIdempotentReward(pid, `loot:${entity.id}:k${killSeq}:${pid}:shared`, {
          mode: 'shared',
          sourceKind: isBoss ? 'boss' : 'enemy',
          sourceId: entity.id,
          archetype: entity.archetype,
          xp: sharedXpEach,
          coins: sharedCoinsEach,
          items: sharedItems,
          reason: `shared_loot:${entity.archetype}`,
          now,
        });
      }
    }

    if (table.worldDrops && table.worldDrops.length > 0) {
      for (let i = 0; i < table.worldDrops.length; i++) {
        const wd = table.worldDrops[i];
        const chance = wd.chance !== undefined ? wd.chance : 1;
        const roll = deterministicLootRoll(`${entity.id}:k${killSeq}:${wd.itemId}:world:${i}`);
        if (roll > chance) continue;
        const dropId = `drop_loot_${entity.id}_k${killSeq}_${i}`.slice(0, 64);
        if (this.room.droppedItems.has(dropId)) continue;
        const offsetX = (i - (table.worldDrops.length - 1) * 0.5) * 0.65;
        const dropRecord = {
          id: dropId,
          itemId: wd.itemId,
          count: wd.count,
          label: wd.label || wd.itemId,
          x: Math.round((entity.x + offsetX) * 100) / 100,
          y: Math.round(entity.y * 100) / 100,
          z: Math.round((entity.z + 0.35) * 100) / 100,
          droppedBy: entity.id,
        };
        this.room.droppedItems.set(dropId, dropRecord);
        if (this.room.droppedItems.size > 200) {
          const oldestKey = this.room.droppedItems.keys().next().value;
          if (oldestKey) this.room.droppedItems.delete(oldestKey);
        }
        this.broadcast('GAME_EVENT', killerId, {
          event: 'ITEM_DROPPED',
          data: {
            dropId,
            itemId: wd.itemId,
            count: wd.count,
            label: dropRecord.label,
            x: dropRecord.x,
            y: dropRecord.y,
            z: dropRecord.z,
            droppedBy: entity.id,
            mode: 'world_drop',
          },
          actorId: killerId,
          serverTimestamp: now,
        });
      }
    }
  }

  applyAuthoritativeDamage(
    attackerId,
    targetKind,
    targetId,
    archetype,
    damage,
    isCritOrHeadshot,
    hitX,
    hitY,
    hitZ,
    now,
  ) {
    if (!this.room) return false;
    const attacker = this.room.players.get(attackerId);
    if (!attacker) return false;

    if (targetKind === 'player') {
      if (targetId === attackerId) return false;
      const targetPlayer = this.room.players.get(targetId);
      if (!targetPlayer || targetPlayer.isDead) return false;
      const sameParty = Boolean(
        attacker.partyId && targetPlayer.partyId && attacker.partyId === targetPlayer.partyId,
      );
      if (sameParty) {
        if (!this.room.friendlyFire) {
          this.sendTo(attackerId, 'ERROR', {
            code: 'FRIENDLY_FIRE_DISABLED',
            message: 'Friendly fire is disabled for party members.',
          });
          return false;
        }
      } else {
        return false;
      }
      const targetPos = targetPlayer.position || { x: 0, y: 0, z: 4, yaw: 0 };
      if (Math.hypot(hitX - targetPos.x, hitZ - targetPos.z) > 6.5 || Math.abs(hitY - targetPos.y) > 5.5) {
        this.sendTo(attackerId, 'ERROR', {
          code: 'TARGET_POSITION_MISMATCH',
          message: 'Hit rejected: target player is not at that location.',
        });
        return false;
      }
      targetPlayer.health = Math.max(0, (targetPlayer.health ?? 100) - damage);
      targetPlayer.lastDamageAtMs = now;
      if (targetPlayer.health <= 0) {
        targetPlayer.isDead = true;
        targetPlayer.reviveAtMs = now + 2000;
      }
      if (targetPlayer.state) {
        targetPlayer.state.health = targetPlayer.health;
        targetPlayer.state.isDead = targetPlayer.isDead;
      }
      this.broadcast('PLAYER_VITALS', targetId, {
        playerId: targetId,
        networkEntityId: targetPlayer.networkEntityId,
        health: targetPlayer.health,
        maxHealth: targetPlayer.maxHealth ?? 100,
        isDead: targetPlayer.isDead,
        reviveAtMs: targetPlayer.reviveAtMs,
      });
      if (targetPlayer.isDead) {
        this.releasePlayerTransportLocks(targetId);
        this.broadcast('GAME_EVENT', attackerId, {
          event: 'PLAYER_DIED',
          data: {
            playerId: targetId,
            killerId: attackerId,
            displayName: targetPlayer.displayName,
            x: hitX,
            y: hitY,
            z: hitZ,
          },
          actorId: attackerId,
          serverTimestamp: now,
        });
      }
      return true;
    }

    if (targetKind !== 'npc' && targetKind !== 'animal' && targetKind !== 'enemy') {
      return false;
    }

    let entity = this.room.entities.get(targetId);
    if (!entity) {
      // Auto-seed entity if host hasn't synced this chunk/entity yet (e.g. distant guest or early hit)
      const resolvedArch = sanitizeText(archetype, 48, 'default');
      const maxHp = resolveEntityMaxHp(targetKind, resolvedArch);
      const isBoss = isBossArchetypeOrFlag(targetKind, resolvedArch, false);
      entity = {
        id: targetId,
        kind: targetKind,
        archetype: resolvedArch,
        maxHp,
        hp: maxHp,
        isDead: false,
        diedAtMs: 0,
        x: hitX,
        y: hitY,
        z: hitZ,
        yaw: 0,
        state: 'idle',
        lastUpdatedAtMs: now,
        killSeq: 0,
        damageByPlayer: {},
        targetPlayerId: attackerId,
        isBoss,
        bossPhase: 1,
        attackState: 'idle',
      };
      this.room.entities.set(targetId, entity);
    }

    if (entity.kind !== targetKind) {
      return false;
    }

    const syncStale = now - (entity.lastUpdatedAtMs || 0) > 1500;
    const horizDelta = Math.hypot(hitX - entity.x, hitZ - entity.z);
    const vertDelta = Math.abs(hitY - entity.y);
    if (syncStale && horizDelta <= 24.0 && vertDelta <= 10.0) {
      entity.x = hitX;
      entity.y = hitY;
      entity.z = hitZ;
      entity.lastUpdatedAtMs = now;
    } else if (horizDelta > 6.5 || vertDelta > 5.5) {
      return false;
    }

    if (entity.isDead) {
      return false;
    }

    const actualDamage = Math.min(entity.hp, Math.max(1, damage));
    entity.hp = Math.max(0, entity.hp - damage);
    if (!entity.damageByPlayer) {
      entity.damageByPlayer = {};
    }
    entity.damageByPlayer[attackerId] = (entity.damageByPlayer[attackerId] || 0) + actualDamage;
    entity.targetPlayerId = attackerId;

    const killed = entity.hp <= 0;
    if (killed) {
      entity.isDead = true;
      entity.diedAtMs = now;
    }

    const bossEncounter = this.syncBossEncounterFromEntity(entity, attackerId, true, now);

    const damagedEvent =
      targetKind === 'npc'
        ? 'NPC_DAMAGED'
        : targetKind === 'animal'
          ? 'ANIMAL_DAMAGED'
          : 'ENEMY_DAMAGED';
    const diedEvent =
      targetKind === 'npc'
        ? 'NPC_DIED'
        : targetKind === 'animal'
          ? 'ANIMAL_DIED'
          : 'ENEMY_DIED';

    this.broadcast('GAME_EVENT', attackerId, {
      event: damagedEvent,
      data: {
        targetId,
        archetype: entity.archetype,
        attackerId,
        damage,
        hp: entity.hp,
        maxHp: entity.maxHp,
        isCrit: isCritOrHeadshot,
        isBoss: Boolean(bossEncounter),
        ...(bossEncounter ? { bossPhase: bossEncounter.phase } : {}),
        x: hitX,
        y: hitY,
        z: hitZ,
      },
      actorId: attackerId,
      serverTimestamp: now,
    });

    if (killed) {
      if (targetKind === 'enemy') {
        this.resolveEnemyOrBossLoot(entity, attackerId, now);
        this.broadcast('GAME_EVENT', attackerId, {
          event: diedEvent,
          data: {
            targetId,
            archetype: entity.archetype,
            killerId: attackerId,
            isBoss: Boolean(bossEncounter),
            x: entity.x,
            y: entity.y,
            z: entity.z,
          },
          actorId: attackerId,
          serverTimestamp: now,
        });
      } else {
        if (targetKind === 'animal') {
          this.grantProgression(attackerId, 12, 0, 'animal_hunted');
        }
        this.broadcast('GAME_EVENT', attackerId, {
          event: diedEvent,
          data: {
            targetId,
            archetype: entity.archetype,
            killerId: attackerId,
            x: entity.x,
            y: entity.y,
            z: entity.z,
          },
          actorId: attackerId,
          serverTimestamp: now,
        });
      }
    }

    return true;
  }

  handleWsMessage(playerId, rawText) {
    if (!this.room || !this.room.players.has(playerId)) return;
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    const player = this.room.players.get(playerId);
    const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {};

    switch (msg.type) {
      case 'CONNECT': {
        if (!isExactLanGameVersionMatch(payload.gameVersion, this.room.gameVersion)) {
          const mismatch = buildLanVersionMismatchPayload(payload.gameVersion, this.room.gameVersion);
          this.sendTo(playerId, 'ERROR', {
            code: 'VERSION_MISMATCH',
            hostVersion: mismatch.hostVersion,
            clientVersion: mismatch.clientVersion,
            message: mismatch.message,
          });
          const sess = this.sessions.get(playerId);
          if (sess && sess.ws && sess.ws.isOpen()) {
            sess.ws.close(WS_CLOSE_VERSION_MISMATCH, 'VERSION_MISMATCH');
          }
          this.removePlayer(playerId, 'version_mismatch');
          return;
        }
        if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
          player.displayName = sanitizeText(payload.displayName, 24, player.displayName);
        }
        if (typeof payload.characterId === 'string' && ALLOWED_CHARACTER_IDS.has(payload.characterId)) {
          player.characterId = payload.characterId;
          if (player.state) {
            player.state.characterId = payload.characterId;
          }
        }
        const now = Date.now();
        const snap = this.buildRoomSnapshot();
        this.sendTo(playerId, 'CONNECT', {
          playerId,
          room: snap,
        });
        this.broadcast('ROOM_STATE', 'server', snap);
        this.sendTo(playerId, 'PLAYER_VITALS', {
          playerId,
          networkEntityId: player.networkEntityId,
          health: player.health ?? 100,
          maxHealth: player.maxHealth ?? 100,
          isDead: Boolean(player.isDead),
          reviveAtMs: player.reviveAtMs ?? null,
        });
        this.sendTo(playerId, 'PROGRESSION_UPDATED', {
          playerId,
          coins: player.coins ?? 0,
          xp: player.xp ?? 0,
          level: player.level ?? 1,
          xpToNextLevel: (player.level ?? 1) * 100,
          reason: 'reconnect',
        });
        const worldSnap = this.buildWorldSnapshotForPlayer(playerId, now);
        if (worldSnap) {
          this.sendTo(playerId, 'WORLD_SNAPSHOT', worldSnap);
        }
        this.sendTo(playerId, 'CHAT_HISTORY', {
          messages: this.chatHistory.slice(),
        });
        this.sendTo(playerId, 'PARTY_STATE', this.buildPartySnapshotForPlayer(playerId));
        if (this.room.status === 'in-game') {
          this.sendTo(playerId, 'START_GAME', {
            roomId: this.room.roomId,
            roomCode: this.room.roomCode,
            roomName: this.room.roomName,
            seed: this.room.seed,
            worldName: this.room.worldName,
            worldType: this.room.worldType,
            difficulty: this.room.difficulty,
            hostId: this.room.hostId,
            worldSettingsPermission: this.room.worldSettingsPermission || 'HOST_ONLY',
            worldSettings: snap.gameState.worldSettings,
            worldTime: snap.worldTime,
            worldWeather: snap.worldWeather,
            requireAllReady: false,
            room: snap,
          });
        }
        break;
      }

      case 'PING': {
        this.sendTo(playerId, 'PONG', {
          clientSentAt: typeof payload.clientSentAt === 'number' ? payload.clientSentAt : Date.now(),
          serverTimestamp: Date.now(),
        });
        break;
      }

      case 'READY': {
        player.isReady = Boolean(payload.ready);
        this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
        break;
      }

      case 'START_GAME': {
        if (playerId !== this.room.hostId) return;
        const now = Date.now();
        this.room.status = 'in-game';
        // Anchor world time cleanly at game start
        this.materializeWorldTime(now);
        const snap = this.buildRoomSnapshot();
        this.broadcast('ROOM_STATE', 'server', snap);
        for (const [pid, pl] of this.room.players.entries()) {
          this.sendTo(pid, 'PLAYER_VITALS', {
            playerId: pid,
            networkEntityId: pl.networkEntityId,
            health: pl.health ?? 100,
            maxHealth: pl.maxHealth ?? 100,
            isDead: Boolean(pl.isDead),
            reviveAtMs: pl.reviveAtMs ?? null,
          });
          this.sendTo(pid, 'PROGRESSION_UPDATED', {
            playerId: pid,
            coins: pl.coins ?? 0,
            xp: pl.xp ?? 0,
            level: pl.level ?? 1,
            xpToNextLevel: (pl.level ?? 1) * 100,
            reason: 'start_game',
          });
          const wsSnap = this.buildWorldSnapshotForPlayer(pid, now);
          if (wsSnap) this.sendTo(pid, 'WORLD_SNAPSHOT', wsSnap);
        }
        this.broadcast('START_GAME', playerId, {
          roomId: this.room.roomId,
          roomCode: this.room.roomCode,
          roomName: this.room.roomName,
          seed: this.room.seed,
          worldName: this.room.worldName,
          worldType: this.room.worldType,
          difficulty: this.room.difficulty,
          hostId: this.room.hostId,
          worldSettingsPermission: this.room.worldSettingsPermission || 'HOST_ONLY',
          worldSettings: snap.gameState.worldSettings,
          worldTime: snap.worldTime,
          worldWeather: snap.worldWeather,
          requireAllReady: false,
          room: snap,
        });
        break;
      }

      case 'PLAYER_STATE': {
        const x = Number(payload.x);
        const y = Number(payload.y);
        const z = Number(payload.z);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
        const now = Date.now();
        const roundedX = Math.round(x * 1000) / 1000;
        const roundedY = Math.round(y * 1000) / 1000;
        const roundedZ = Math.round(z * 1000) / 1000;
        const roundedYaw = Number.isFinite(Number(payload.yaw)) ? Math.round(Number(payload.yaw) * 1000) / 1000 : 0;
        player.position = { x: roundedX, y: roundedY, z: roundedZ, yaw: roundedYaw };
        const flatState = {
          x: roundedX,
          y: roundedY,
          z: roundedZ,
          yaw: roundedYaw,
          vx: Number.isFinite(Number(payload.vx)) ? Math.round(Number(payload.vx) * 100) / 100 : 0,
          vy: Number.isFinite(Number(payload.vy)) ? Math.round(Number(payload.vy) * 100) / 100 : 0,
          vz: Number.isFinite(Number(payload.vz)) ? Math.round(Number(payload.vz) * 100) / 100 : 0,
          movementState: VALID_MOVEMENT_STATES.has(payload.movementState) ? payload.movementState : 'idle',
          sprinting: Boolean(payload.sprinting),
          jumping: Boolean(payload.jumping),
          crouching: Boolean(payload.crouching),
          grounded: payload.grounded !== false,
          networkEntityId: player.networkEntityId,
          health: player.health ?? 100,
          maxHealth: player.maxHealth ?? 100,
          isDead: Boolean(player.isDead),
          serverTime: now,
        };
        if (Number.isFinite(Number(payload.aimYaw))) {
          flatState.aimYaw = Math.round(Number(payload.aimYaw) * 1000) / 1000;
        }
        if (Number.isFinite(Number(payload.pitch))) {
          flatState.pitch = Math.round(Number(payload.pitch) * 1000) / 1000;
        }
        if (typeof payload.animState === 'string' && payload.animState.length > 0) {
          flatState.animState = payload.animState.slice(0, 32);
        }
        if (payload.weaponId === null) {
          flatState.weaponId = null;
        } else if (typeof payload.weaponId === 'string' && payload.weaponId.length > 0) {
          flatState.weaponId = payload.weaponId.slice(0, 96);
        }
        if (typeof payload.bowCharging === 'boolean') {
          flatState.bowCharging = payload.bowCharging;
        }
        if (Number.isFinite(Number(payload.bowCharge))) {
          flatState.bowCharge = Math.max(0, Math.min(1, Math.round(Number(payload.bowCharge) * 100) / 100));
        }
        if (typeof payload.shooting === 'boolean') {
          flatState.shooting = payload.shooting;
        }
        if (typeof payload.reloading === 'boolean') {
          flatState.reloading = payload.reloading;
        }
        if (typeof payload.characterId === 'string' && ALLOWED_CHARACTER_IDS.has(payload.characterId)) {
          player.characterId = payload.characterId;
        }
        flatState.characterId = sanitizeCharacterId(player.characterId);
        if (typeof payload.seq === 'number' && Number.isInteger(payload.seq) && payload.seq >= 0) {
          flatState.seq = payload.seq;
        }
        const authSeat = this.resolveLanPlayerTransportSeat(playerId);
        if (authSeat) {
          flatState.mountPose = authSeat.kind === 'animal' ? 'riding' : 'cart';
          flatState.mountedAnimalId = authSeat.kind === 'animal' ? authSeat.targetId : null;
          flatState.drivenCartId = authSeat.kind === 'cart' ? authSeat.targetId : null;
          flatState.mountSeatIndex = authSeat.seatIndex;
          flatState.mountRole = authSeat.role;
        } else {
          flatState.mountPose = null;
          flatState.mountedAnimalId = null;
          flatState.drivenCartId = null;
          flatState.mountSeatIndex = null;
          flatState.mountRole = null;
        }
        player.state = flatState;
        // Relay flat PlayerNetworkState directly so parseRelayedPlayerStatePayload accepts it
        this.broadcast('PLAYER_STATE', playerId, flatState, playerId);
        break;
      }

      case 'ENTITY_SYNC': {
        // Only authoritative LAN host broadcasts shared NPC/enemy/animal states
        if (playerId !== this.room.hostId) return;
        if (this.room.status !== 'in-game') return;
        if (!Array.isArray(payload.entities)) return;
        const now = Date.now();
        const relayedEntities = [];

        for (const delta of payload.entities) {
          if (!delta || typeof delta.id !== 'string' || !delta.id) continue;
          const kind = delta.kind;
          if (kind !== 'enemy' && kind !== 'animal' && kind !== 'npc') continue;
          const tamedMount = this.room.tamedAnimals?.get(delta.id);
          if (tamedMount) {
            this.ensureLanAnimalSeats(tamedMount);
            if (tamedMount.driverPlayerId && tamedMount.driverPlayerId !== playerId) {
              continue;
            }
            tamedMount.x = Number(delta.x) || tamedMount.x;
            tamedMount.y = Number(delta.y) || tamedMount.y;
            tamedMount.z = Number(delta.z) || tamedMount.z;
            tamedMount.yaw = Number(delta.yaw) || tamedMount.yaw;
            if (typeof delta.hp === 'number' && Number.isFinite(delta.hp)) {
              tamedMount.hp = Math.max(0, Math.round(delta.hp));
            }
            if (delta.companionCommand !== undefined) tamedMount.companionCommand = delta.companionCommand;
            if (delta.priorCompanionCommand !== undefined) tamedMount.priorCompanionCommand = delta.priorCompanionCommand;
            if (delta.guardAnchor !== undefined) tamedMount.guardAnchor = delta.guardAnchor;
            if (delta.guardTargetAnimalId !== undefined) tamedMount.guardTargetAnimalId = delta.guardTargetAnimalId;
          }
          const archetype = sanitizeText(delta.archetype, 48, 'default');
          const capMaxHp = resolveEntityMaxHp(kind, archetype);
          const isBoss = isBossArchetypeOrFlag(kind, archetype, delta.isBoss);
          const dx = Number.isFinite(Number(delta.x)) ? Number(delta.x) : 0;
          const dy = Number.isFinite(Number(delta.y)) ? Number(delta.y) : 0;
          const dz = Number.isFinite(Number(delta.z)) ? Number(delta.z) : 0;
          const dyaw = Number.isFinite(Number(delta.yaw)) ? Number(delta.yaw) : 0;
          const dstate = typeof delta.state === 'string' && delta.state ? delta.state.slice(0, 32) : 'idle';

          let tracked = this.room.entities.get(delta.id);
          if (!tracked) {
            const initMaxHp =
              typeof delta.maxHp === 'number' && Number.isFinite(delta.maxHp)
                ? Math.max(1, Math.min(capMaxHp, delta.maxHp))
                : capMaxHp;
            const initHp =
              typeof delta.hp === 'number' && Number.isFinite(delta.hp)
                ? Math.max(0, Math.min(initMaxHp, delta.hp))
                : initMaxHp;
            const deadInit = Boolean(delta.isDead || initHp <= 0);
            tracked = {
              id: delta.id,
              kind,
              archetype,
              maxHp: initMaxHp,
              hp: deadInit ? 0 : initHp,
              isDead: deadInit,
              diedAtMs: deadInit ? now : 0,
              x: dx,
              y: dy,
              z: dz,
              yaw: dyaw,
              state: dstate,
              lastUpdatedAtMs: now,
              killSeq: 0,
              damageByPlayer: {},
              ...(delta.targetPlayerId !== undefined ? { targetPlayerId: delta.targetPlayerId } : {}),
              ...(isBoss ? { isBoss: true, bossPhase: delta.bossPhase ?? 1 } : {}),
              ...(delta.attackState !== undefined ? { attackState: delta.attackState } : {}),
              ...(delta.dialogueState !== undefined ? { dialogueState: delta.dialogueState } : {}),
              ...(delta.dialoguePlayerId !== undefined ? { dialoguePlayerId: delta.dialoguePlayerId } : {}),
              ...(delta.questState !== undefined ? { questState: delta.questState } : {}),
              ...(delta.schedulePeriod !== undefined ? { schedulePeriod: delta.schedulePeriod } : {}),
              ...(delta.worldId !== undefined ? { worldId: delta.worldId } : {}),
              ...(delta.chunkId !== undefined ? { chunkId: delta.chunkId } : {}),
              alive: !deadInit,
              ...(delta.loaded !== undefined ? { loaded: delta.loaded } : {}),
              ...(delta.questTarget !== undefined ? { questTarget: delta.questTarget } : {}),
            };
            this.room.entities.set(delta.id, tracked);
          } else {
            tracked.x = dx;
            tracked.y = dy;
            tracked.z = dz;
            tracked.yaw = dyaw;
            tracked.state = dstate;
            tracked.lastUpdatedAtMs = now;
            if (delta.worldId !== undefined) tracked.worldId = delta.worldId;
            if (delta.chunkId !== undefined) tracked.chunkId = delta.chunkId;
            if (delta.loaded !== undefined) tracked.loaded = delta.loaded;
            if (delta.questTarget !== undefined) {
              tracked.questTarget = tracked.isDead
                ? { ...delta.questTarget, lifecycle: 'DEFEATED' }
                : delta.questTarget;
            }
            if (delta.targetPlayerId !== undefined) {
              tracked.targetPlayerId = delta.targetPlayerId;
            } else if (kind === 'enemy' && dstate === 'patrol') {
              tracked.targetPlayerId = null;
            }
            if (isBoss) {
              tracked.isBoss = true;
              if (delta.attackState !== undefined) tracked.attackState = delta.attackState;
            }
            if (kind === 'npc') {
              if (delta.dialogueState !== undefined) tracked.dialogueState = delta.dialogueState;
              if (delta.dialoguePlayerId !== undefined) tracked.dialoguePlayerId = delta.dialoguePlayerId;
              if (delta.questState !== undefined) tracked.questState = delta.questState;
              if (delta.schedulePeriod !== undefined) tracked.schedulePeriod = delta.schedulePeriod;
            }
            if (
              tracked.isDead &&
              delta.isDead === false &&
              (typeof delta.hp !== 'number' || delta.hp > 0) &&
              now - (tracked.diedAtMs || 0) >= 15_000
            ) {
              tracked.isDead = false;
              tracked.hp = tracked.maxHp;
              tracked.diedAtMs = 0;
              tracked.damageByPlayer = {};
            }
          }

          tracked.alive = !tracked.isDead;
          if (tracked.isDead && tracked.questTarget) {
            tracked.questTarget = { ...tracked.questTarget, lifecycle: 'DEFEATED' };
          }
          if (isBoss) {
            this.syncBossEncounterFromEntity(tracked, tracked.targetPlayerId ?? null, true, now);
          }

          relayedEntities.push({
            ...delta,
            hp: tracked.hp,
            maxHp: tracked.maxHp,
            isDead: tracked.isDead,
            alive: !tracked.isDead,
            loaded: tracked.loaded ?? true,
            ...(tracked.worldId ? { worldId: tracked.worldId } : {}),
            ...(tracked.chunkId ? { chunkId: tracked.chunkId } : {}),
            ...(tracked.questTarget ? { questTarget: tracked.questTarget } : {}),
            ...(tracked.isBoss ? { isBoss: true, bossPhase: tracked.bossPhase ?? 1 } : {}),
            ...(tracked.targetPlayerId ? { targetPlayerId: tracked.targetPlayerId } : {}),
            ...(tracked.attackState ? { attackState: tracked.attackState } : {}),
            ...(tracked.dialogueState ? { dialogueState: tracked.dialogueState } : {}),
            ...(tracked.dialoguePlayerId ? { dialoguePlayerId: tracked.dialoguePlayerId } : {}),
            ...(tracked.questState ? { questState: tracked.questState } : {}),
            ...(tracked.schedulePeriod ? { schedulePeriod: tracked.schedulePeriod } : {}),
          });
        }

        const worldTime = this.materializeWorldTime(now);
        this.broadcast(
          'ENTITY_SYNC',
          playerId,
          {
            entities: relayedEntities,
            worldHours: worldTime.worldHours,
            weather: this.room.worldWeather.currentState,
          },
          playerId,
        );
        break;
      }

      case 'WORLD_SETTINGS_UPDATE': {
        const isHost = playerId === this.room.hostId;
        if (payload.worldSettingsPermission !== undefined && isHost) {
          if (payload.worldSettingsPermission === 'HOST_ONLY' || payload.worldSettingsPermission === 'ALL_PLAYERS') {
            this.room.worldSettingsPermission = payload.worldSettingsPermission;
          }
        }
        if (typeof payload.friendlyFire === 'boolean' && isHost) {
          this.room.friendlyFire = payload.friendlyFire;
        }
        if (!isHost && this.room.worldSettingsPermission !== 'ALL_PLAYERS') {
          this.sendTo(playerId, 'ERROR', {
            code: 'FORBIDDEN_WORLD_SETTINGS',
            message: 'Host currently restricts world time and weather controls.',
          });
          return;
        }
        const now = Date.now();
        this.materializeWorldTime(now);
        const wt = this.room.worldTime;
        let timeChanged = false;

        if (typeof payload.preset === 'string' && Object.prototype.hasOwnProperty.call(TIME_PRESET_HOURS, payload.preset)) {
          wt.worldHours = TIME_PRESET_HOURS[payload.preset];
          wt.anchorServerMs = now;
          timeChanged = true;
        }
        if (typeof payload.worldHours === 'number' && Number.isFinite(payload.worldHours)) {
          wt.worldHours = Math.round((((payload.worldHours % 24) + 24) % 24) * 1000) / 1000;
          wt.anchorServerMs = now;
          timeChanged = true;
        }
        if (typeof payload.dayCount === 'number' && Number.isFinite(payload.dayCount)) {
          wt.dayCount = Math.max(1, Math.floor(payload.dayCount));
          wt.anchorServerMs = now;
          timeChanged = true;
        }
        if (typeof payload.timeScale === 'number' && Number.isFinite(payload.timeScale)) {
          wt.timeScale = Math.max(0, Math.min(10, payload.timeScale));
          wt.anchorServerMs = now;
          timeChanged = true;
        }
        if (typeof payload.paused === 'boolean') {
          wt.paused = payload.paused;
          wt.anchorServerMs = now;
          timeChanged = true;
        }
        if (typeof payload.fullDayDurationSeconds === 'number' && Number.isFinite(payload.fullDayDurationSeconds)) {
          wt.fullDayDurationSeconds = Math.max(30, Math.min(1800, payload.fullDayDurationSeconds));
          wt.anchorServerMs = now;
          timeChanged = true;
        }
        if (payload.worldTime && typeof payload.worldTime === 'object') {
          if (typeof payload.worldTime.worldHours === 'number' && Number.isFinite(payload.worldTime.worldHours)) {
            wt.worldHours = Math.round((((payload.worldTime.worldHours % 24) + 24) % 24) * 1000) / 1000;
            wt.anchorServerMs = now;
            timeChanged = true;
          }
        }

        const ww = this.room.worldWeather;
        if (typeof payload.weatherState === 'string' && VALID_WEATHER_STATES.has(payload.weatherState)) {
          ww.currentState = payload.weatherState;
          ww.targetState = payload.weatherState;
          ww.startMs = now;
          const dur =
            typeof payload.durationMs === 'number' && Number.isFinite(payload.durationMs)
              ? Math.max(30_000, Math.min(900_000, payload.durationMs))
              : ww.durationMs || 240_000;
          ww.durationMs = dur;
          ww.endMs = now + dur;
        }
        if (typeof payload.targetWeatherState === 'string' && VALID_WEATHER_STATES.has(payload.targetWeatherState)) {
          ww.targetState = payload.targetWeatherState;
          ww.startMs = now;
          const dur =
            typeof payload.durationMs === 'number' && Number.isFinite(payload.durationMs)
              ? Math.max(30_000, Math.min(900_000, payload.durationMs))
              : ww.durationMs || 240_000;
          ww.durationMs = dur;
          ww.endMs = now + dur;
        }
        if (typeof payload.weatherIntensity === 'number' && Number.isFinite(payload.weatherIntensity)) {
          ww.intensity = Math.max(0, Math.min(1, payload.weatherIntensity));
        }
        if (typeof payload.dynamicEnabled === 'boolean') {
          ww.dynamicEnabled = payload.dynamicEnabled;
        }
        if (typeof payload.transitionDurationSeconds === 'number' && Number.isFinite(payload.transitionDurationSeconds)) {
          ww.transitionDurationSeconds = Math.max(2, Math.min(120, payload.transitionDurationSeconds));
        }

        const worldTimeOut = { ...wt };
        const worldWeatherOut = { ...ww };
        this.broadcast('WORLD_SETTINGS_UPDATED', playerId, {
          worldSettingsPermission: this.room.worldSettingsPermission || 'HOST_ONLY',
          friendlyFire: Boolean(this.room.friendlyFire),
          worldTime: worldTimeOut,
          worldWeather: worldWeatherOut,
          triggerLightning: Boolean(payload.triggerLightning),
          serverTimestamp: now,
          updatedBy: playerId,
        });
        if (timeChanged) {
          this.broadcast('WORLD_TIME_CHANGED', playerId, {
            worldTime: worldTimeOut,
            serverTimestamp: now,
            updatedBy: playerId,
          });
        }
        break;
      }

      case 'ENEMY_ATTACK_PLAYER': {
        if (this.room.status !== 'in-game') return;
        if (playerId !== this.room.hostId) {
          this.sendTo(playerId, 'ERROR', {
            code: 'FORBIDDEN_HOST_ONLY',
            message: 'Only the room host can submit NPC/enemy attacks.',
          });
          return;
        }
        if (this.room.worldType === 'creative') return;
        const targetPlayerId = typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
        const sourceId = typeof payload.sourceId === 'string' ? payload.sourceId : '';
        const rawDamage = Number(payload.damage);
        if (!targetPlayerId || !sourceId || !Number.isFinite(rawDamage)) return;
        const targetPlayer = this.room.players.get(targetPlayerId);
        if (!targetPlayer || targetPlayer.isDead) return;

        const now = Date.now();
        const lastSrcHit = targetPlayer.lastEnemyAttackAtBySource.get(sourceId) || 0;
        if (now - lastSrcHit < 650) return;

        const sourceEntity = this.room.entities.get(sourceId);
        if (sourceEntity && sourceEntity.isDead) return;

        const resolvedArchetype =
          (sourceEntity && sourceEntity.archetype) ||
          (typeof payload.archetype === 'string' ? payload.archetype : 'default');
        const maxArchetypeDamage =
          LAN_ENEMY_ATTACK_MAX_DAMAGE[resolvedArchetype] || LAN_ENEMY_ATTACK_MAX_DAMAGE.default;
        const damage = Math.max(1, Math.min(maxArchetypeDamage, Math.round(rawDamage)));

        const ax = Number(payload.x);
        const az = Number(payload.z);
        if (Number.isFinite(ax) && Number.isFinite(az)) {
          const isBossSource = Boolean(
            (sourceEntity && sourceEntity.isBoss) || resolvedArchetype === 'ancient_guardian',
          );
          const maxReach = isBossSource ? 13.5 : 9.5;
          const tPos = targetPlayer.position || { x: 0, y: 0, z: 4, yaw: 0 };
          if (Math.hypot(ax - tPos.x, az - tPos.z) > maxReach) return;
          if (sourceEntity) {
            sourceEntity.targetPlayerId = targetPlayerId;
            if (isBossSource) {
              this.syncBossEncounterFromEntity(sourceEntity, targetPlayerId, true, now);
            }
          }
        }

        targetPlayer.lastEnemyAttackAtBySource.set(sourceId, now);
        targetPlayer.health = Math.max(0, (targetPlayer.health ?? 100) - damage);
        targetPlayer.lastDamageAtMs = now;
        if (targetPlayer.health <= 0) {
          targetPlayer.isDead = true;
          targetPlayer.reviveAtMs = now + 2000;
        }
        if (targetPlayer.state) {
          targetPlayer.state.health = targetPlayer.health;
          targetPlayer.state.isDead = targetPlayer.isDead;
        }
        this.broadcast('PLAYER_VITALS', targetPlayerId, {
          playerId: targetPlayerId,
          networkEntityId: targetPlayer.networkEntityId,
          health: targetPlayer.health,
          maxHealth: targetPlayer.maxHealth ?? 100,
          isDead: targetPlayer.isDead,
          reviveAtMs: targetPlayer.reviveAtMs,
        });
        if (targetPlayer.isDead) {
          this.releasePlayerTransportLocks(targetPlayerId);
          const tPos = targetPlayer.position || { x: 0, y: 0, z: 4, yaw: 0 };
          this.broadcast('GAME_EVENT', playerId, {
            event: 'PLAYER_DIED',
            data: {
              playerId: targetPlayerId,
              killerId: sourceId,
              displayName: targetPlayer.displayName,
              x: tPos.x,
              y: tPos.y,
              z: tPos.z,
            },
            actorId: playerId,
            serverTimestamp: now,
          });
        }
        break;
      }

      case 'REPAIR_WEAPONS': {
        if (this.room.status !== 'in-game') return;
        const rawCost = Number(payload.costCoins);
        if (!Number.isFinite(rawCost) || rawCost <= 0) return;
        const cost = this.room.worldType === 'creative' ? 0 : Math.max(1, Math.min(500, Math.round(rawCost)));
        if ((player.coins || 0) < cost) {
          this.sendTo(playerId, 'ERROR', {
            code: 'INSUFFICIENT_COINS',
            message: 'Not enough coins to repair weapons.',
          });
          return;
        }
        this.grantProgression(playerId, 0, -cost, 'weapons_repaired');
        break;
      }

      case 'GAME_EVENT': {
        if (typeof payload.event !== 'string') return;
        const now = Date.now();
        const eventName = payload.event.slice(0, 64);
        const eventData = payload.data && typeof payload.data === 'object' ? payload.data : {};

        if (eventName === 'player:character') {
          if (typeof eventData.characterId !== 'string' || !ALLOWED_CHARACTER_IDS.has(eventData.characterId)) {
            return;
          }
          player.characterId = eventData.characterId;
          if (player.state) {
            player.state.characterId = eventData.characterId;
          }
          this.broadcast('GAME_EVENT', playerId, {
            event: 'player:character',
            data: { characterId: eventData.characterId },
            actorId: playerId,
            serverTimestamp: now,
          }, playerId);
          this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
          break;
        }

        if (this.room.status !== 'in-game') return;

        if (eventName === 'player:damage-taken') {
          if (this.room.worldType === 'creative' || player.isDead) return;
          if (now - (player.lastDamageAtMs || 0) < 240) return;
          const rawAmount =
            typeof eventData.amount === 'number' && Number.isFinite(eventData.amount)
              ? eventData.amount
              : 0;
          const clampedDamage = Math.max(1, Math.min(55, Math.round(rawAmount)));
          player.health = Math.max(0, (player.health ?? 100) - clampedDamage);
          player.lastDamageAtMs = now;
          if (player.health <= 0) {
            player.isDead = true;
            player.reviveAtMs = now + 2000;
          }
          if (player.state) {
            player.state.health = player.health;
            player.state.isDead = player.isDead;
          }
          this.broadcast('PLAYER_VITALS', playerId, {
            playerId,
            networkEntityId: player.networkEntityId,
            health: player.health,
            maxHealth: player.maxHealth ?? 100,
            isDead: player.isDead,
            reviveAtMs: player.reviveAtMs,
          });
          if (player.isDead) {
            this.releasePlayerTransportLocks(playerId);
            const pPos = player.position || { x: 0, y: 0, z: 4 };
            this.broadcast('GAME_EVENT', playerId, {
              event: 'PLAYER_DIED',
              data: {
                playerId,
                displayName: player.displayName,
                x: pPos.x,
                y: pPos.y,
                z: pPos.z,
              },
              actorId: playerId,
              serverTimestamp: now,
            });
          }
          break;
        }

        if (eventName === 'player:respawn') {
          const spawnX = 0;
          const spawnY = 0;
          const spawnZ = 4;
          player.health = player.maxHealth ?? 100;
          player.isDead = false;
          player.reviveAtMs = null;
          player.position = { x: spawnX, y: spawnY, z: spawnZ, yaw: (player.position && player.position.yaw) || 0 };
          if (player.state) {
            player.state.x = spawnX;
            player.state.y = spawnY;
            player.state.z = spawnZ;
            player.state.health = player.health;
            player.state.isDead = false;
          }
          this.broadcast('PLAYER_VITALS', playerId, {
            playerId,
            networkEntityId: player.networkEntityId,
            health: player.health,
            maxHealth: player.maxHealth ?? 100,
            isDead: false,
            reviveAtMs: null,
          });
          this.sendTo(playerId, 'POSITION_CORRECTION', {
            x: spawnX,
            y: spawnY,
            z: spawnZ,
            yaw: player.position.yaw || 0,
            reason: 'RESPAWN',
          });
          break;
        }

        if (eventName === 'ARROW_FIRED') {
          if (player.isDead) return;
          const weaponId =
            typeof eventData.weaponId === 'string' && eventData.weaponId.length > 0
              ? eventData.weaponId
              : 'hunter-bow';
          const spec = resolveLanWeaponSpec(weaponId);
          if (!spec || !spec.isRanged) {
            this.sendTo(playerId, 'ERROR', {
              code: 'INVALID_WEAPON',
              message: 'Weapon is not a ranged projectile weapon.',
            });
            return;
          }
          if (now - (player.lastAttackAtMs || 0) < spec.cooldownMs * 0.65) {
            this.sendTo(playerId, 'ERROR', {
              code: 'WEAPON_COOLDOWN',
              message: 'Bow fire rate exceeds weapon cooldown.',
            });
            return;
          }
          const pPos = player.position || { x: 0, y: 0, z: 4 };
          const originX =
            typeof eventData.originX === 'number' && Number.isFinite(eventData.originX)
              ? eventData.originX
              : pPos.x;
          const originY =
            typeof eventData.originY === 'number' && Number.isFinite(eventData.originY)
              ? eventData.originY
              : pPos.y + 1.45;
          const originZ =
            typeof eventData.originZ === 'number' && Number.isFinite(eventData.originZ)
              ? eventData.originZ
              : pPos.z;
          if (
            Math.hypot(originX - pPos.x, originZ - pPos.z) > 4.2 ||
            Math.abs(originY - (pPos.y + 1.45)) > 3.5
          ) {
            this.sendTo(playerId, 'ERROR', {
              code: 'INVALID_ORIGIN',
              message: 'Arrow launch origin too far from player position.',
            });
            return;
          }
          const rawDirX = typeof eventData.dirX === 'number' ? eventData.dirX : 0;
          const rawDirY = typeof eventData.dirY === 'number' ? eventData.dirY : 0;
          const rawDirZ = typeof eventData.dirZ === 'number' ? eventData.dirZ : 1;
          const dirLen = Math.hypot(rawDirX, rawDirY, rawDirZ);
          if (
            !Number.isFinite(rawDirX) ||
            !Number.isFinite(rawDirY) ||
            !Number.isFinite(rawDirZ) ||
            dirLen < 0.5 ||
            dirLen > 1.5
          ) {
            this.sendTo(playerId, 'ERROR', {
              code: 'INVALID_DIRECTION',
              message: 'Projectile launch direction vector is invalid.',
            });
            return;
          }
          const dirX = Math.round((rawDirX / dirLen) * 1000) / 1000;
          const dirY = Math.round((rawDirY / dirLen) * 1000) / 1000;
          const dirZ = Math.round((rawDirZ / dirLen) * 1000) / 1000;
          const arrowId =
            typeof eventData.arrowId === 'string' && eventData.arrowId.length > 0
              ? eventData.arrowId.slice(0, 48)
              : `arr_${playerId}_${now}`;
          if (this.room.activeArrows.has(arrowId)) {
            this.sendTo(playerId, 'ERROR', {
              code: 'DUPLICATE_ARROW_ID',
              message: 'Arrow network ID already exists.',
            });
            return;
          }
          const charge =
            typeof eventData.bowCharge === 'number' && Number.isFinite(eventData.bowCharge)
              ? Math.max(0, Math.min(1, eventData.bowCharge))
              : 1;
          const speed = (spec.minSpeed || 15) + charge * ((spec.maxSpeed || 45) - (spec.minSpeed || 15));
          const gravity = spec.gravity || 9.8;
          player.lastAttackAtMs = now;

          if (this.room.activeArrows.size > 160) {
            for (const [k, v] of this.room.activeArrows.entries()) {
              if (now - v.createdAtMs > 6000 || v.consumed) {
                this.room.activeArrows.delete(k);
              }
            }
          }

          this.room.activeArrows.set(arrowId, {
            arrowId,
            shooterId: playerId,
            weaponId,
            charge,
            originX,
            originY,
            originZ,
            dirX,
            dirY,
            dirZ,
            speed,
            gravity,
            createdAtMs: now,
            consumed: false,
          });

          this.broadcast('GAME_EVENT', playerId, {
            event: 'ARROW_FIRED',
            data: {
              arrowId,
              shooterId: playerId,
              weaponId,
              originX,
              originY,
              originZ,
              dirX,
              dirY,
              dirZ,
              speed,
              gravity,
              bowCharge: charge,
            },
            actorId: playerId,
            serverTimestamp: now,
          });
          break;
        }

        if (eventName === 'PROJECTILE_HIT') {
          if (player.isDead) return;
          const arrowId = typeof eventData.arrowId === 'string' ? eventData.arrowId : '';
          const arrow = this.room.activeArrows.get(arrowId);
          if (!arrow || arrow.consumed || arrow.shooterId !== playerId) {
            this.sendTo(playerId, 'ERROR', {
              code: 'INVALID_PROJECTILE',
              message: 'Arrow does not exist or already resolved.',
            });
            return;
          }
          if (now - arrow.createdAtMs > 6500) {
            this.room.activeArrows.delete(arrowId);
            return;
          }
          const spec = resolveLanWeaponSpec(arrow.weaponId);
          if (!spec) {
            this.room.activeArrows.delete(arrowId);
            return;
          }
          const hitX = typeof eventData.x === 'number' && Number.isFinite(eventData.x) ? eventData.x : arrow.originX;
          const hitY = typeof eventData.y === 'number' && Number.isFinite(eventData.y) ? eventData.y : arrow.originY;
          const hitZ = typeof eventData.z === 'number' && Number.isFinite(eventData.z) ? eventData.z : arrow.originZ;
          const flightDist = Math.hypot(hitX - arrow.originX, hitY - arrow.originY, hitZ - arrow.originZ);
          if (flightDist > spec.range + 10) {
            this.sendTo(playerId, 'ERROR', {
              code: 'OUT_OF_RANGE',
              message: 'Projectile hit exceeds maximum weapon range.',
            });
            return;
          }
          if (flightDist > 2.0) {
            const tEst = flightDist / Math.max(8, arrow.speed);
            const dx = hitX - arrow.originX;
            const dy = hitY - arrow.originY + 0.5 * arrow.gravity * tEst * tEst;
            const dz = hitZ - arrow.originZ;
            const compLen = Math.hypot(dx, dy, dz) || 1;
            const dot = (dx / compLen) * arrow.dirX + (dy / compLen) * arrow.dirY + (dz / compLen) * arrow.dirZ;
            if (dot < 0.15) {
              arrow.consumed = true;
              this.room.activeArrows.delete(arrowId);
              this.sendTo(playerId, 'ERROR', {
                code: 'INVALID_PROJECTILE_TRAJECTORY',
                message: 'Projectile impact point contradicts launch direction.',
              });
              return;
            }
          }

          arrow.consumed = true;
          this.room.activeArrows.delete(arrowId);

          const targetKind = typeof eventData.targetKind === 'string' ? eventData.targetKind : 'world';
          const targetId = typeof eventData.targetId === 'string' ? eventData.targetId : '';
          if (targetKind === 'world' || !targetId) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'PROJECTILE_HIT',
              data: {
                arrowId,
                shooterId: playerId,
                targetKind: 'world',
                targetId: '',
                x: hitX,
                y: hitY,
                z: hitZ,
                isHeadshot: false,
              },
              actorId: playerId,
              serverTimestamp: now,
            });
            break;
          }

          let isHeadshot = false;
          if (eventData.isHeadshot) {
            let targetBaseY = 0;
            if (targetKind === 'player') {
              const tp = this.room.players.get(targetId);
              targetBaseY = (tp && tp.position && tp.position.y) || 0;
            } else {
              const tracked = this.room.entities.get(targetId);
              targetBaseY = (tracked && tracked.y) || 0;
            }
            isHeadshot = hitY >= targetBaseY + 0.9;
          }

          const minD = spec.minDamage ?? spec.baseDamage;
          const maxD = spec.maxDamage ?? spec.baseDamage;
          const baseDmg = minD + arrow.charge * (maxD - minD);
          const damage = Math.max(1, Math.round(baseDmg * (isHeadshot ? (spec.headshotMult || 2.0) : 1)));

          const applied = this.applyAuthoritativeDamage(
            playerId,
            targetKind,
            targetId,
            typeof eventData.archetype === 'string' ? eventData.archetype : 'default',
            damage,
            isHeadshot,
            hitX,
            hitY,
            hitZ,
            now,
          );
          if (applied) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'PROJECTILE_HIT',
              data: {
                arrowId,
                shooterId: playerId,
                targetKind,
                targetId,
                x: hitX,
                y: hitY,
                z: hitZ,
                isHeadshot,
              },
              actorId: playerId,
              serverTimestamp: now,
            });
          }
          break;
        }

        if (eventName === 'COMBAT_HIT') {
          if (player.isDead) {
            this.sendTo(playerId, 'ERROR', {
              code: 'PLAYER_DEAD',
              message: 'Downed players cannot attack.',
            });
            return;
          }
          const weaponId =
            typeof eventData.weaponId === 'string' && eventData.weaponId.length > 0
              ? eventData.weaponId
              : 'unarmed';
          const spec = resolveLanWeaponSpec(weaponId);
          if (!spec || spec.isRanged) {
            this.sendTo(playerId, 'ERROR', {
              code: 'INVALID_WEAPON',
              message: 'Invalid melee weapon for COMBAT_HIT.',
            });
            return;
          }
          const targetKind = typeof eventData.targetKind === 'string' ? eventData.targetKind : '';
          const targetId = typeof eventData.targetId === 'string' ? eventData.targetId : '';
          if (
            (targetKind !== 'enemy' && targetKind !== 'animal' && targetKind !== 'npc' && targetKind !== 'player') ||
            !targetId
          ) {
            return;
          }
          const attackId =
            typeof eventData.attackId === 'string' && eventData.attackId.length > 0
              ? eventData.attackId.slice(0, 64)
              : null;
          const isSameSwingCleave = Boolean(
            attackId &&
              player.lastSwingId === attackId &&
              player.lastSwingWeaponId === weaponId &&
              now - (player.lastSwingAtMs || 0) <= 320 &&
              Array.isArray(player.lastSwingTargetIds) &&
              !player.lastSwingTargetIds.includes(targetId) &&
              player.lastSwingTargetIds.length < 4,
          );
          if (!isSameSwingCleave && now - (player.lastAttackAtMs || 0) < spec.cooldownMs * 0.65) {
            this.sendTo(playerId, 'ERROR', {
              code: 'WEAPON_COOLDOWN',
              message: 'Attack speed exceeds weapon cooldown.',
            });
            return;
          }
          const pPos = player.position || { x: 0, y: 0, z: 4 };
          const hitX = typeof eventData.x === 'number' && Number.isFinite(eventData.x) ? eventData.x : pPos.x;
          const hitY = typeof eventData.y === 'number' && Number.isFinite(eventData.y) ? eventData.y : pPos.y;
          const hitZ = typeof eventData.z === 'number' && Number.isFinite(eventData.z) ? eventData.z : pPos.z;
          const distToTarget = Math.hypot(hitX - pPos.x, hitZ - pPos.z);
          if (distToTarget > spec.range + 3.4) {
            this.sendTo(playerId, 'ERROR', {
              code: 'OUT_OF_RANGE',
              message: 'Target is out of melee reach.',
            });
            return;
          }

          if (isSameSwingCleave) {
            player.lastSwingTargetIds.push(targetId);
          } else {
            player.lastAttackAtMs = now;
            player.lastSwingId = attackId;
            player.lastSwingWeaponId = weaponId;
            player.lastSwingAtMs = now;
            player.lastSwingTargetIds = [targetId];
          }

          const isCrit = Math.random() < (spec.critChance ?? 0.1);
          const damage = Math.max(1, Math.round(spec.baseDamage * (isCrit ? spec.critMult : 1)));

          this.applyAuthoritativeDamage(
            playerId,
            targetKind,
            targetId,
            typeof eventData.archetype === 'string' ? eventData.archetype : 'default',
            damage,
            isCrit,
            hitX,
            hitY,
            hitZ,
            now,
          );
          break;
        }

        if (
          eventName === 'MOUNT_REQUEST' ||
          eventName === 'DISMOUNT_REQUEST' ||
          eventName === 'ANIMAL_MOUNT_LOCK'
        ) {
          const isUnlock =
            eventName === 'DISMOUNT_REQUEST' ||
            (eventName === 'ANIMAL_MOUNT_LOCK' && !eventData.locked);
          const aid = typeof eventData.animalId === 'string' ? eventData.animalId.trim().slice(0, 64) : '';
          if (isUnlock) {
            const released = this.releasePlayerTransportLocks(playerId, true);
            if (released && player.position && validateLanExitPosition(this.room, player.position)) {
              this.sendTo(playerId, 'POSITION_CORRECTION', {
                x: player.position.x,
                y: player.position.y,
                z: player.position.z,
                yaw: player.position.yaw || 0,
                reason: 'EXIT_CLEARANCE',
              });
            }
            break;
          }
          if (player.isDead) {
            this.sendLanMountRejected(playerId, 'animal', aid, 'PLAYER_DEAD');
            return;
          }
          if (!aid) return;

          const existingSeat = this.resolveLanPlayerTransportSeat(playerId);
          if (existingSeat && (existingSeat.kind !== 'animal' || existingSeat.targetId !== aid)) {
            this.sendLanMountRejected(playerId, 'animal', aid, 'ALREADY_MOUNTED');
            return;
          }

          const existingAnimal = this.room.tamedAnimals?.get(aid);
          const rec = existingAnimal || this.upsertLanTamedAnimal(aid, eventData, playerId);
          if (!rec) {
            this.sendLanMountRejected(playerId, 'animal', aid, 'ANIMAL_NOT_FOUND');
            return;
          }
          const cap = getLanAnimalSeatCapacity(rec.species);
          if (cap <= 0) {
            this.sendLanMountRejected(playerId, 'animal', aid, 'NOT_RIDEABLE', 0, 0);
            return;
          }
          if (rec.ageStage === 'young') {
            this.sendLanMountRejected(playerId, 'animal', aid, 'ANIMAL_TOO_YOUNG', cap, 0);
            return;
          }
          if (rec.cartId) {
            this.sendLanMountRejected(playerId, 'animal', aid, 'ANIMAL_HITCHED_TO_CART', cap, 0);
            return;
          }
          const pPos = player.position || { x: 0, y: 0, z: 4 };
          if (existingAnimal && Math.hypot(rec.x - pPos.x, rec.z - pPos.z) > 14) {
            this.sendLanMountRejected(playerId, 'animal', aid, 'TOO_FAR', cap, 0);
            return;
          }

          const seats = this.ensureLanAnimalSeats(rec);
          let seatIdx = seats.indexOf(playerId);
          const alreadySeatedHere = seatIdx !== -1;
          if (!alreadySeatedHere) {
            seatIdx = seats.findIndex((s) => s === null);
            if (seatIdx === -1) {
              const occupiedCount = seats.filter(Boolean).length;
              this.sendLanMountRejected(playerId, 'animal', aid, 'ANIMAL_FULL', cap, occupiedCount);
              return;
            }
            seats[seatIdx] = playerId;
            if (seatIdx === 0 && rec.leaderPlayerId === playerId) {
              rec.leaderPlayerId = null;
            }
            if (this.room.activeLeashes?.has(aid)) {
              this.room.activeLeashes.delete(aid);
              this.broadcast('GAME_EVENT', playerId, {
                event: 'ANIMAL_UNLEASH_ONE',
                data: { animalId: aid },
                actorId: playerId,
                serverTimestamp: now,
              }, null);
            }
            this.writeLanAnimalSeats(rec, seats);
          }

          const seatRole = seatIdx === 0 ? 'driver' : 'passenger';
          const acceptPayload = {
            targetKind: 'animal',
            animalId: rec.id,
            species: rec.species,
            playerId,
            seatIndex: seatIdx,
            seatRole,
            capacity: rec.capacity ?? cap,
            driverPlayerId: rec.driverPlayerId ?? null,
            seatAssignmentsJson: JSON.stringify(rec.seatAssignments ?? []),
            x: rec.x,
            y: rec.y,
            z: rec.z,
            yaw: rec.yaw,
          };
          this.broadcast('GAME_EVENT', playerId, {
            event: 'MOUNT_ACCEPTED',
            data: acceptPayload,
            actorId: playerId,
            serverTimestamp: now,
          }, null);
          if (!alreadySeatedHere && seatIdx > 0) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'PASSENGER_JOINED',
              data: acceptPayload,
              actorId: playerId,
              serverTimestamp: now,
            }, null);
          }
          break;
        }

        if (eventName === 'ANIMAL_LEASH_LOCK' && eventData.locked) {
          if (player.isDead) return;
          const aid = typeof eventData.animalId === 'string' ? eventData.animalId.trim().slice(0, 64) : '';
          const rec = aid ? this.room.tamedAnimals?.get(aid) : null;
          if (rec) {
            const seats = this.ensureLanAnimalSeats(rec);
            if (seats.some(Boolean)) {
              this.sendTo(playerId, 'ERROR', {
                code: 'TRANSPORT_LOCKED',
                message: 'Another explorer is already riding this animal.',
              });
              return;
            }
          }
          const existingLeash = aid ? this.room.activeLeashes?.get(aid) : null;
          if (
            (existingLeash && existingLeash.sourceType === 'PLAYER' && existingLeash.sourceEntityId !== playerId) ||
            (rec && rec.leaderPlayerId && rec.leaderPlayerId !== playerId)
          ) {
            this.sendTo(playerId, 'ERROR', {
              code: 'TRANSPORT_LOCKED',
              message: 'Another explorer is already leading this animal.',
            });
            return;
          }
          if (aid) {
            let heldCount = 0;
            for (const l of (this.room.activeLeashes?.values() ?? [])) {
              if (l.sourceType === 'PLAYER' && l.sourceEntityId === playerId && l.animalId !== aid) {
                heldCount++;
              }
            }
            if (heldCount >= 4) {
              this.sendTo(playerId, 'ERROR', {
                code: 'TRANSPORT_LOCKED',
                message: 'Maximum number of simultaneously led animals reached.',
              });
              return;
            }
          }
        } else if (eventName === 'ANIMAL_TETHER_ANCHOR') {
          if (player.isDead) return;
          const aid = typeof eventData.animalId === 'string' ? eventData.animalId.trim().slice(0, 64) : '';
          const anchorId = typeof eventData.sourceEntityId === 'string' ? eventData.sourceEntityId.trim().slice(0, 80) : '';
          if (!aid || !anchorId) return;
          const rawType = typeof eventData.sourceType === 'string' ? eventData.sourceType : 'TREE';
          const sourceType =
            rawType === 'POST' || rawType === 'FENCE' || rawType === 'OTHER_VALID_WORLD_ANCHOR'
              ? rawType
              : 'TREE';
          const existingLeash = this.room.activeLeashes?.get(aid);
          if (existingLeash && existingLeash.sourceType === 'PLAYER' && existingLeash.sourceEntityId !== playerId) {
            this.sendTo(playerId, 'ERROR', {
              code: 'TRANSPORT_LOCKED',
              message: 'Another explorer is currently leading this animal.',
            });
            return;
          }
          let maxCap =
            typeof eventData.maxAnimals === 'number' && Number.isFinite(eventData.maxAnimals)
              ? Math.max(1, Math.min(8, Math.floor(eventData.maxAnimals)))
              : 6;
          if (sourceType === 'POST') {
            const post = this.room.tetherPosts?.get(anchorId);
            if (!post) return;
            maxCap = post.maxAnimals;
          }
          let currentOnAnchor = 0;
          for (const l of (this.room.activeLeashes?.values() ?? [])) {
            if (l.sourceType !== 'PLAYER' && l.sourceEntityId === anchorId && l.animalId !== aid) {
              currentOnAnchor++;
            }
          }
          if (currentOnAnchor >= maxCap) {
            this.sendTo(playerId, 'ERROR', {
              code: 'TRANSPORT_LOCKED',
              message: 'Tether anchor capacity reached.',
            });
            return;
          }
        } else if (eventName === 'ANIMAL_UNLEASH_ONE') {
          const aid = typeof eventData.animalId === 'string' ? eventData.animalId.trim().slice(0, 64) : '';
          if (!aid) return;
          const existingLeash = this.room.activeLeashes?.get(aid);
          if (existingLeash && existingLeash.sourceType === 'PLAYER' && existingLeash.sourceEntityId !== playerId) {
            return;
          }
        } else if (eventName === 'TETHER_POST_PLACE' || eventName === 'TETHER_POST_REMOVE') {
          if (player.isDead) return;
        } else if (
          eventName === 'CART_ENTER_REQUEST' ||
          eventName === 'CART_EXIT_REQUEST' ||
          eventName === 'CART_DRIVER_LOCK'
        ) {
          const isExit =
            eventName === 'CART_EXIT_REQUEST' ||
            (eventName === 'CART_DRIVER_LOCK' && !eventData.locked);
          const cid = typeof eventData.cartId === 'string' ? eventData.cartId.trim().slice(0, 64) : '';
          if (isExit) {
            const released = this.releasePlayerTransportLocks(playerId, true);
            if (released && player.position && validateLanExitPosition(this.room, player.position)) {
              this.sendTo(playerId, 'POSITION_CORRECTION', {
                x: player.position.x,
                y: player.position.y,
                z: player.position.z,
                yaw: player.position.yaw || 0,
                reason: 'EXIT_CLEARANCE',
              });
            }
            break;
          }
          if (player.isDead) {
            this.sendLanMountRejected(playerId, 'cart', cid, 'PLAYER_DEAD');
            return;
          }
          if (!cid) return;

          const existingSeat = this.resolveLanPlayerTransportSeat(playerId);
          if (existingSeat && (existingSeat.kind !== 'cart' || existingSeat.targetId !== cid)) {
            this.sendLanMountRejected(playerId, 'cart', cid, 'ALREADY_MOUNTED');
            return;
          }

          const cart = this.room.carts?.get(cid);
          if (!cart) {
            this.sendLanMountRejected(playerId, 'cart', cid, 'CART_NOT_FOUND');
            return;
          }
          const cartSpec = getLanCartSpec(cart.sizeClass);
          if (!Array.isArray(cart.hitchedAnimalIds) || cart.hitchedAnimalIds.length === 0) {
            this.sendLanMountRejected(playerId, 'cart', cid, 'NO_PULLERS', cartSpec.seatCapacity, 0);
            return;
          }
          const pPos = player.position || { x: 0, y: 0, z: 4 };
          if (Math.hypot(cart.x - pPos.x, cart.z - pPos.z) > 14) {
            this.sendLanMountRejected(playerId, 'cart', cid, 'TOO_FAR', cartSpec.seatCapacity, 0);
            return;
          }

          const seats = this.ensureLanCartSeats(cart);
          let seatIdx = seats.indexOf(playerId);
          const alreadySeatedHere = seatIdx !== -1;
          if (!alreadySeatedHere) {
            seatIdx = seats.findIndex((s) => s === null);
            if (seatIdx === -1) {
              const occupiedCount = seats.filter(Boolean).length;
              this.sendLanMountRejected(playerId, 'cart', cid, 'CART_FULL', cartSpec.seatCapacity, occupiedCount);
              return;
            }
            seats[seatIdx] = playerId;
            this.writeLanCartSeats(cart, seats);
          }

          const seatRole = seatIdx === 0 ? 'driver' : 'passenger';
          const enterPayload = {
            targetKind: 'cart',
            cartId: cart.id,
            sizeClass: cart.sizeClass,
            playerId,
            seatIndex: seatIdx,
            seatRole,
            capacity: cart.capacity ?? cartSpec.seatCapacity,
            driverPlayerId: cart.driverPlayerId ?? null,
            seatAssignmentsJson: JSON.stringify(cart.seatAssignments ?? []),
            hitchedAnimalIdsJson: JSON.stringify(cart.hitchedAnimalIds ?? []),
            x: cart.x,
            y: cart.y,
            z: cart.z,
            yaw: cart.yaw,
          };
          this.broadcast('GAME_EVENT', playerId, {
            event: 'CART_ENTERED',
            data: enterPayload,
            actorId: playerId,
            serverTimestamp: now,
          }, null);
          if (!alreadySeatedHere && seatIdx > 0) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'PASSENGER_JOINED',
              data: enterPayload,
              actorId: playerId,
              serverTimestamp: now,
            }, null);
          }
          break;
        } else if (eventName === 'TRANSPORT_VEHICLE_SYNC') {
          if (player.isDead) return;
          const targetKind = eventData.targetKind === 'cart' ? 'cart' : 'animal';
          const targetId = typeof eventData.targetId === 'string' ? eventData.targetId.trim().slice(0, 64) : '';
          const vx = Number(eventData.x);
          const vy = Number(eventData.y);
          const vz = Number(eventData.z);
          const vyaw = Number(eventData.yaw);
          if (!targetId || !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz) || !Number.isFinite(vyaw)) {
            return;
          }
          const syncKey = `${targetKind}:${targetId}`;
          const prevSyncAtMs = this.room.transportSyncAt?.get(syncKey) || 0;
          let validatedX = vx;
          let validatedY = vy;
          let validatedZ = vz;
          let corrected = false;

          if (targetKind === 'animal') {
            const animal = this.room.tamedAnimals?.get(targetId);
            if (!animal) return;
            this.ensureLanAnimalSeats(animal);
            if (animal.driverPlayerId !== playerId) return;
            const validated = validateLanTransportSync(this.room, {
              targetKind: 'animal',
              targetId,
              prevX: Number(animal.x) || vx,
              prevY: Number(animal.y) || vy,
              prevZ: Number(animal.z) || vz,
              prevSyncAtMs,
              nextX: vx,
              nextY: vy,
              nextZ: vz,
              nowMs: now,
            });
            validatedX = validated.x;
            validatedY = validated.y;
            validatedZ = validated.z;
            corrected = validated.corrected;

            animal.x = validatedX;
            animal.y = validatedY;
            animal.z = validatedZ;
            animal.yaw = vyaw;
            const tracked = this.room.entities.get(targetId);
            if (tracked) {
              tracked.x = validatedX;
              tracked.y = validatedY;
              tracked.z = validatedZ;
              tracked.yaw = vyaw;
              tracked.lastUpdatedAtMs = now;
            }
          } else {
            const cart = this.room.carts?.get(targetId);
            if (!cart) return;
            this.ensureLanCartSeats(cart);
            if (cart.driverPlayerId !== playerId) return;
            const validated = validateLanTransportSync(this.room, {
              targetKind: 'cart',
              targetId,
              sizeClass: cart.sizeClass,
              prevX: Number(cart.x) || vx,
              prevY: Number(cart.y) || vy,
              prevZ: Number(cart.z) || vz,
              prevSyncAtMs,
              nextX: vx,
              nextY: vy,
              nextZ: vz,
              nowMs: now,
            });
            validatedX = validated.x;
            validatedY = validated.y;
            validatedZ = validated.z;
            corrected = validated.corrected;

            cart.x = validatedX;
            cart.y = validatedY;
            cart.z = validatedZ;
            cart.yaw = vyaw;
          }

          if (this.room.transportSyncAt) {
            this.room.transportSyncAt.set(syncKey, now);
          }
          const sanitizedData = {
            ...eventData,
            x: validatedX,
            y: validatedY,
            z: validatedZ,
            yaw: vyaw,
          };
          this.broadcast('GAME_EVENT', playerId, {
            event: eventName,
            data: sanitizedData,
            actorId: playerId,
            serverTimestamp: now,
          }, playerId);
          if (corrected && Math.hypot(validatedX - vx, validatedZ - vz) > 0.15) {
            this.sendTo(playerId, 'GAME_EVENT', {
              event: eventName,
              data: {
                ...sanitizedData,
                authoritativeCorrection: true,
              },
              actorId: 'server',
              serverTimestamp: now,
            });
          }
          break;
        } else if (eventName === 'CART_PACK') {
          const cid = typeof eventData.cartId === 'string' ? eventData.cartId.trim().slice(0, 64) : '';
          const cart = cid ? this.room.carts?.get(cid) : null;
          if (cart) {
            const seats = this.ensureLanCartSeats(cart);
            if (seats.some(Boolean)) {
              this.sendTo(playerId, 'ERROR', {
                code: 'TRANSPORT_LOCKED',
                message: 'Another explorer is currently seated in this cart.',
              });
              return;
            }
            if (Array.isArray(cart.inventory) && cart.inventory.some((s) => s && s.quantity > 0)) {
              this.sendTo(playerId, 'ERROR', {
                code: 'CART_NOT_EMPTY',
                message: 'Empty the cart cargo before packing it up.',
              });
              return;
            }
          }
        } else if (eventName === 'CART_HITCH') {
          const cid = typeof eventData.cartId === 'string' ? eventData.cartId.trim().slice(0, 64) : '';
          const aid = typeof eventData.animalId === 'string' ? eventData.animalId.trim().slice(0, 64) : '';
          const cart = cid ? this.room.carts?.get(cid) : null;
          if (cart && aid) {
            const cartSpec = getLanCartSpec(cart.sizeClass);
            if (eventData.hitched) {
              const existingAnimal = this.room.tamedAnimals?.get(aid);
              if (existingAnimal) {
                const animalSeats = this.ensureLanAnimalSeats(existingAnimal);
                if (animalSeats.some(Boolean)) {
                  this.sendTo(playerId, 'ERROR', {
                    code: 'TRANSPORT_LOCKED',
                    message: 'Cannot hitch an animal that currently has a rider.',
                  });
                  return;
                }
              }
              if (!cart.hitchedAnimalIds.includes(aid) && cart.hitchedAnimalIds.length >= cartSpec.maxPullers) {
                this.sendTo(playerId, 'ERROR', {
                  code: 'CART_FULL',
                  message: 'Cart harness slots are already full.',
                });
                return;
              }
            }
            this.recordWorldStateGameEvent(eventName, eventData, playerId, now);
            this.broadcast('GAME_EVENT', playerId, {
              event: eventName,
              data: eventData,
              actorId: playerId,
              serverTimestamp: now,
            }, playerId);
            this.broadcast('GAME_EVENT', playerId, {
              event: 'CART_ATTACHMENT_CHANGED',
              data: {
                cartId: cid,
                animalId: aid,
                hitched: Boolean(eventData.hitched),
                hitchedAnimalIdsJson: JSON.stringify(cart.hitchedAnimalIds ?? []),
                requiredAnimalCount: cartSpec.requiredAnimalCount,
                maxPullers: cartSpec.maxPullers,
              },
              actorId: playerId,
              serverTimestamp: now,
            }, null);
            break;
          }
        } else if (eventName === 'ANIMAL_RENAME') {
          const aid = typeof eventData.animalId === 'string' ? eventData.animalId.trim().slice(0, 64) : '';
          const existingAnimal = aid ? this.room.tamedAnimals?.get(aid) : null;
          const sendRenameRejected = (reason) => {
            this.sendTo(playerId, 'GAME_EVENT', {
              event: 'ANIMAL_RENAME_REJECTED',
              data: {
                animalId: aid,
                reason,
                restoredName: existingAnimal?.customName ?? null,
              },
              actorId: playerId,
              serverTimestamp: now,
            });
          };

          if (player.isDead || !aid) {
            sendRenameRejected(player.isDead ? 'PLAYER_DEAD' : 'INVALID_ANIMAL');
            return;
          }
          if (existingAnimal) {
            if (!existingAnimal.ownershipState || existingAnimal.ownershipState === 'wild') {
              sendRenameRejected('wild');
              return;
            }
            if (existingAnimal.ownerPlayerId !== playerId) {
              sendRenameRejected('not_owner');
              return;
            }
            const pPos = player.position || { x: 0, y: 0, z: 4 };
            if (Math.hypot((existingAnimal.x ?? 0) - pPos.x, (existingAnimal.z ?? 0) - pPos.z) > 14) {
              sendRenameRejected('too_far');
              return;
            }
          } else {
            const incomingOwnership =
              typeof eventData.ownershipState === 'string' ? eventData.ownershipState : 'wild';
            const incomingOwner =
              typeof eventData.ownerPlayerId === 'string' ? eventData.ownerPlayerId : null;
            if (incomingOwnership === 'wild' || incomingOwner !== playerId) {
              sendRenameRejected(incomingOwnership === 'wild' ? 'wild' : 'not_owner');
              return;
            }
          }

          const isClear = eventData.clear === true || eventData.customName === null;
          let validatedName;
          if (!isClear) {
            const validation = sanitizeAndValidateAnimalNameLan(
              eventData.customName,
              MAX_ANIMAL_NAME_LENGTH,
            );
            if (!validation.ok) {
              sendRenameRejected(validation.reason);
              return;
            }
            validatedName = validation.name;
          }

          const rec = existingAnimal || this.upsertLanTamedAnimal(aid, eventData, playerId);
          if (!rec) {
            sendRenameRejected('INVALID_ANIMAL');
            return;
          }
          if (isClear) {
            delete rec.customName;
          } else {
            rec.customName = validatedName;
          }
          this.broadcast('GAME_EVENT', playerId, {
            event: 'ANIMAL_RENAME',
            data: {
              animalId: rec.id,
              species: rec.species,
              customName: rec.customName ?? null,
              clear: isClear,
            },
            actorId: playerId,
            serverTimestamp: now,
          }, playerId);
          break;
        } else if (eventName === 'DOG_COMMAND') {
          if (player.isDead) return;
          const rawCmd = typeof eventData.command === 'string' ? eventData.command.trim() : '';
          const applyToAll = eventData.applyToAll === true;
          const validBatch = rawCmd === 'follow' || rawCmd === 'sit' || rawCmd === 'stay';
          const validSingle =
            validBatch ||
            rawCmd === 'guard_location' ||
            rawCmd === 'guard_animals' ||
            rawCmd === 'attack_target' ||
            rawCmd === 'stop_attacking' ||
            rawCmd === 'return_to_owner';
          if (applyToAll) {
            if (!validBatch) return;
            for (const rec of (this.room.tamedAnimals || new Map()).values()) {
              if (rec.species === 'dog' && rec.ownerPlayerId === playerId) {
                rec.companionCommand = rawCmd;
                rec.priorCompanionCommand = rawCmd;
              }
            }
            this.broadcast('GAME_EVENT', playerId, {
              event: 'DOG_COMMAND',
              data: {
                dogId: '*',
                command: rawCmd,
                applyToAll: true,
                ownerPlayerId: playerId,
              },
              actorId: playerId,
              serverTimestamp: now,
            }, playerId);
            break;
          }
          if (!validSingle) return;
          const dogId = typeof eventData.dogId === 'string' ? eventData.dogId.trim().slice(0, 64) : '';
          const rec = dogId ? this.room.tamedAnimals?.get(dogId) : null;
          if (!rec || rec.species !== 'dog' || rec.ownershipState === 'wild' || rec.ownerPlayerId !== playerId) {
            this.sendTo(playerId, 'ERROR', {
              code: 'FORBIDDEN_NOT_OWNER',
              message: 'Only the owner can command this companion dog.',
            });
            return;
          }
          if (validBatch || rawCmd === 'guard_location' || rawCmd === 'guard_animals') {
            rec.companionCommand = rawCmd;
            rec.priorCompanionCommand = rawCmd;
            if (typeof eventData.guardX === 'number' && typeof eventData.guardZ === 'number') {
              rec.guardAnchor = {
                x: eventData.guardX,
                y: typeof eventData.guardY === 'number' ? eventData.guardY : 0,
                z: eventData.guardZ,
                radius: typeof eventData.guardRadius === 'number' ? eventData.guardRadius : 12,
              };
            }
            rec.guardTargetAnimalId =
              rawCmd === 'guard_animals' && typeof eventData.guardTargetAnimalId === 'string'
                ? eventData.guardTargetAnimalId.slice(0, 64)
                : null;
          } else if (rawCmd === 'attack_target') {
            if (rec.companionCommand && rec.companionCommand !== 'attack_target' && rec.companionCommand !== 'none') {
              rec.priorCompanionCommand = rec.companionCommand;
            }
            rec.companionCommand = 'attack_target';
          } else if (rawCmd === 'stop_attacking') {
            rec.companionCommand = rec.priorCompanionCommand || 'follow';
          } else if (rawCmd === 'return_to_owner') {
            rec.companionCommand = 'follow';
            rec.priorCompanionCommand = 'follow';
            rec.guardAnchor = null;
            rec.guardTargetAnimalId = null;
          }
          this.broadcast('GAME_EVENT', playerId, {
            event: 'DOG_COMMAND',
            data: {
              ...eventData,
              dogId: rec.id,
              command: rawCmd,
              applyToAll: false,
              ownerPlayerId: playerId,
            },
            actorId: playerId,
            serverTimestamp: now,
          }, playerId);
          break;
        } else if (eventName === 'COMPANION_COMBAT_HIT') {
          if (playerId !== this.room.hostId) return;
          const dogId = typeof eventData.dogId === 'string' ? eventData.dogId.trim().slice(0, 64) : '';
          const targetKind =
            eventData.targetKind === 'enemy' || eventData.targetKind === 'animal'
              ? eventData.targetKind
              : '';
          const targetId = typeof eventData.targetId === 'string' ? eventData.targetId.trim().slice(0, 64) : '';
          if (!dogId || !targetKind || !targetId) return;
          const dogRec = this.room.tamedAnimals?.get(dogId);
          if (!dogRec || dogRec.species !== 'dog' || dogRec.ownershipState === 'wild') return;
          if (targetKind === 'animal' && this.room.tamedAnimals?.has(targetId)) {
            return;
          }
          const hitX = typeof eventData.x === 'number' ? eventData.x : dogRec.x;
          const hitY = typeof eventData.y === 'number' ? eventData.y : dogRec.y;
          const hitZ = typeof eventData.z === 'number' ? eventData.z : dogRec.z;
          const dogEnt = this.room.entities.get(dogId);
          const refX = dogEnt ? dogEnt.x : dogRec.x;
          const refZ = dogEnt ? dogEnt.z : dogRec.z;
          if (Math.hypot(hitX - refX, hitZ - refZ) > 9.5) return;
          const creditPlayerId =
            dogRec.ownerPlayerId && this.room.players.has(dogRec.ownerPlayerId)
              ? dogRec.ownerPlayerId
              : playerId;
          this.applyAuthoritativeDamage(
            creditPlayerId,
            targetKind,
            targetId,
            typeof eventData.archetype === 'string' ? eventData.archetype : 'default',
            14,
            false,
            hitX,
            hitY,
            hitZ,
            now,
          );
          break;
        } else if (eventName === 'COMPANION_DAMAGED') {
          if (playerId !== this.room.hostId) return;
          const dogId = typeof eventData.dogId === 'string' ? eventData.dogId.trim().slice(0, 64) : '';
          if (!dogId) return;
          const dogRec = this.room.tamedAnimals?.get(dogId);
          if (!dogRec || dogRec.species !== 'dog') return;
          const maxHp = typeof eventData.maxHp === 'number' ? Math.max(1, Math.round(eventData.maxHp)) : 72;
          const hp = typeof eventData.hp === 'number' ? Math.max(0, Math.min(maxHp, Math.round(eventData.hp))) : dogRec.hp;
          const killed = Boolean(eventData.killed) || hp <= 0;
          const rawDelta =
            typeof eventData.hitDelta === 'number'
              ? eventData.hitDelta
              : typeof eventData.damage === 'number'
                ? eventData.damage
                : Math.max(1, (dogRec.hp ?? maxHp) - hp);
          const damage = Math.max(1, Math.min(maxHp, Math.round(rawDelta)));
          const hitX = typeof eventData.x === 'number' ? eventData.x : dogRec.x;
          const hitY = typeof eventData.y === 'number' ? eventData.y : dogRec.y;
          const hitZ = typeof eventData.z === 'number' ? eventData.z : dogRec.z;
          dogRec.hp = hp;
          const tracked = this.room.entities.get(dogId);
          if (tracked) {
            tracked.hp = hp;
            tracked.isDead = killed;
            tracked.alive = !killed;
            if (killed) tracked.diedAtMs = now;
          }
          if (killed) {
            this.room.tamedAnimals?.delete(dogId);
          }
          this.broadcast('GAME_EVENT', playerId, {
            event: 'ANIMAL_DAMAGED',
            data: {
              targetId: dogId,
              archetype: 'dog',
              attackerId: '',
              damage,
              hp,
              maxHp,
              isCrit: false,
              x: hitX,
              y: hitY,
              z: hitZ,
            },
            actorId: playerId,
            serverTimestamp: now,
          });
          if (killed) {
            this.broadcast('GAME_EVENT', playerId, {
              event: 'ANIMAL_DIED',
              data: {
                targetId: dogId,
                archetype: 'dog',
                killerId: '',
                x: hitX,
                y: hitY,
                z: hitZ,
              },
              actorId: playerId,
              serverTimestamp: now,
            });
          }
          break;
        }

        this.recordWorldStateGameEvent(eventName, eventData, playerId, now);
        // Relay non-combat gameplay events (doors, chests, beds, drops, gathering, buildings, farming, etc.)
        this.broadcast('GAME_EVENT', playerId, {
          event: eventName,
          data: eventData,
          actorId: playerId,
          serverTimestamp: now,
        }, playerId);
        break;
      }

      case 'ROOM_CHAT': {
        const text = sanitizeText(payload.message, 240, '');
        if (!text) return;
        const chatMsg = {
          id: randomId('chat', 6),
          playerId,
          playerName: player.displayName,
          message: text,
          timestamp: Date.now(),
        };
        this.chatHistory.push(chatMsg);
        if (this.chatHistory.length > 40) {
          this.chatHistory.shift();
        }
        this.broadcast('ROOM_CHAT', playerId, chatMsg);
        break;
      }

      case 'PARTY_CREATE': {
        if (player.partyId && this.room.parties.has(player.partyId)) {
          this.sendTo(playerId, 'PARTY_STATE', this.buildPartySnapshotForPlayer(playerId));
          break;
        }
        const now = Date.now();
        const partyId = randomId('party', 6);
        const party = {
          partyId,
          roomId: this.room.roomId,
          leaderPlayerId: playerId,
          memberIds: [playerId],
          createdAt: now,
          activeObjective: null,
        };
        this.room.parties.set(partyId, party);
        player.partyId = partyId;
        player.partyReady = true;
        player.partyJoinedAt = now;
        this.broadcastAllPartyStates();
        this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
        break;
      }

      case 'PARTY_INVITE': {
        let targetPlayer = null;
        if (typeof payload.targetPlayerId === 'string' && payload.targetPlayerId) {
          targetPlayer = this.room.players.get(payload.targetPlayerId) || null;
        } else if (typeof payload.targetPlayerName === 'string' && payload.targetPlayerName.trim()) {
          const needle = payload.targetPlayerName.trim().toLowerCase();
          for (const p of this.room.players.values()) {
            if (p.displayName.toLowerCase() === needle) {
              targetPlayer = p;
              break;
            }
          }
        }
        if (!targetPlayer || targetPlayer.playerId === playerId) return;

        // Auto-create party for inviter if not already in one
        let party = player.partyId ? this.room.parties.get(player.partyId) : null;
        const now = Date.now();
        if (!party) {
          const partyId = randomId('party', 6);
          party = {
            partyId,
            roomId: this.room.roomId,
            leaderPlayerId: playerId,
            memberIds: [playerId],
            createdAt: now,
            activeObjective: null,
          };
          this.room.parties.set(partyId, party);
          player.partyId = partyId;
          player.partyReady = true;
          player.partyJoinedAt = now;
        }
        if (party.leaderPlayerId !== playerId) {
          this.sendTo(playerId, 'ERROR', {
            code: 'FORBIDDEN_PARTY_LEADER',
            message: 'Only the party leader can invite players.',
          });
          return;
        }
        if (party.memberIds.length >= MAX_LAN_PLAYERS) {
          this.sendTo(playerId, 'ERROR', {
            code: 'PARTY_FULL',
            message: 'Party is full.',
          });
          return;
        }
        if (party.memberIds.includes(targetPlayer.playerId)) return;

        // Avoid duplicate pending invite
        for (const existing of this.room.partyInvites.values()) {
          if (
            existing.status === 'pending' &&
            existing.partyId === party.partyId &&
            existing.toPlayerId === targetPlayer.playerId
          ) {
            this.sendTo(playerId, 'ERROR', {
              code: 'DUPLICATE_PARTY_INVITE',
              message: 'Invite already sent to this player.',
            });
            return;
          }
        }

        const invite = {
          inviteId: randomId('pinv', 6),
          partyId: party.partyId,
          roomId: this.room.roomId,
          fromPlayerId: playerId,
          fromPlayerName: player.displayName,
          toPlayerId: targetPlayer.playerId,
          toPlayerName: targetPlayer.displayName,
          createdAt: now,
          status: 'pending',
        };
        this.room.partyInvites.set(invite.inviteId, invite);
        this.sendTo(targetPlayer.playerId, 'PARTY_INVITE_RECEIVED', invite);
        this.broadcastAllPartyStates();
        this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
        break;
      }

      case 'PARTY_ACCEPT_INVITE': {
        const inviteId = typeof payload.inviteId === 'string' ? payload.inviteId : '';
        const invite = this.room.partyInvites.get(inviteId);
        if (!invite || invite.status !== 'pending' || invite.toPlayerId !== playerId) return;
        const party = this.room.parties.get(invite.partyId);
        if (!party) {
          this.room.partyInvites.delete(inviteId);
          this.broadcastAllPartyStates();
          return;
        }
        if (party.memberIds.length >= MAX_LAN_PLAYERS) {
          this.sendTo(playerId, 'ERROR', { code: 'PARTY_FULL', message: 'Party is full.' });
          return;
        }
        if (player.partyId && player.partyId !== party.partyId) {
          this.removePlayerFromParty(playerId);
        }
        invite.status = 'accepted';
        this.room.partyInvites.delete(inviteId);
        if (!party.memberIds.includes(playerId)) {
          party.memberIds.push(playerId);
        }
        player.partyId = party.partyId;
        player.partyReady = false;
        player.partyJoinedAt = Date.now();
        this.broadcastAllPartyStates();
        this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
        break;
      }

      case 'PARTY_DECLINE_INVITE': {
        const inviteId = typeof payload.inviteId === 'string' ? payload.inviteId : '';
        const invite = this.room.partyInvites.get(inviteId);
        if (!invite || invite.toPlayerId !== playerId) return;
        this.room.partyInvites.delete(inviteId);
        this.broadcastAllPartyStates();
        break;
      }

      case 'PARTY_LEAVE': {
        this.removePlayerFromParty(playerId);
        this.broadcastAllPartyStates();
        this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
        break;
      }

      case 'PARTY_KICK': {
        const targetId = typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
        if (!targetId || targetId === playerId || !player.partyId) return;
        const party = this.room.parties.get(player.partyId);
        if (!party || party.leaderPlayerId !== playerId) return;
        if (!party.memberIds.includes(targetId)) return;
        this.removePlayerFromParty(targetId);
        this.broadcastAllPartyStates();
        this.broadcast('ROOM_STATE', 'server', this.buildRoomSnapshot());
        break;
      }

      case 'PARTY_TRANSFER_LEADER': {
        const targetId = typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
        if (!targetId || !player.partyId) return;
        const party = this.room.parties.get(player.partyId);
        if (!party || party.leaderPlayerId !== playerId || !party.memberIds.includes(targetId)) return;
        party.leaderPlayerId = targetId;
        this.broadcastAllPartyStates();
        break;
      }

      case 'PARTY_SET_READY': {
        if (!player.partyId) return;
        player.partyReady = Boolean(payload.ready);
        this.broadcastAllPartyStates();
        break;
      }

      case 'PARTY_START_OBJECTIVE': {
        if (!player.partyId) return;
        const party = this.room.parties.get(player.partyId);
        if (!party || party.leaderPlayerId !== playerId) return;
        const now = Date.now();
        const obj = {
          objectiveId: randomId('pobj', 6),
          partyId: party.partyId,
          type: typeof payload.type === 'string' ? payload.type : 'explore',
          title: sanitizeText(payload.title, 64, 'Team Objective'),
          targetId: typeof payload.targetId === 'string' ? payload.targetId : undefined,
          targetX: Number.isFinite(Number(payload.targetX)) ? Number(payload.targetX) : undefined,
          targetZ: Number.isFinite(Number(payload.targetZ)) ? Number(payload.targetZ) : undefined,
          targetCount: Number.isFinite(Number(payload.targetCount)) ? Math.max(1, Math.floor(Number(payload.targetCount))) : 1,
          currentCount: 0,
          status: 'active',
          startedAt: now,
          contributions: {},
          rewardsByPlayer: {},
        };
        party.activeObjective = obj;
        for (const memberId of party.memberIds) {
          this.sendTo(memberId, 'PARTY_OBJECTIVE_UPDATED', obj);
        }
        this.broadcastAllPartyStates();
        break;
      }

      case 'PARTY_CANCEL_OBJECTIVE': {
        if (!player.partyId) return;
        const party = this.room.parties.get(player.partyId);
        if (!party || party.leaderPlayerId !== playerId) return;
        party.activeObjective = null;
        this.broadcastAllPartyStates();
        break;
      }

      case 'COOP_OBJECTIVE_PROGRESS': {
        if (!player.partyId) return;
        const party = this.room.parties.get(player.partyId);
        if (!party || !party.activeObjective || party.activeObjective.status !== 'active') return;
        const obj = party.activeObjective;
        if (typeof payload.objectiveId === 'string' && payload.objectiveId && payload.objectiveId !== obj.objectiveId) return;
        const inc = Number.isFinite(Number(payload.amount)) ? Math.max(1, Math.floor(Number(payload.amount))) : 1;
        obj.currentCount = Math.min(obj.targetCount, obj.currentCount + inc);
        const completed = obj.currentCount >= obj.targetCount;
        if (completed) {
          obj.status = 'completed';
          obj.completedAt = Date.now();
        }
        const evType = completed ? 'PARTY_OBJECTIVE_COMPLETED' : 'PARTY_OBJECTIVE_UPDATED';
        for (const memberId of party.memberIds) {
          this.sendTo(memberId, evType, obj);
        }
        this.broadcastAllPartyStates();
        break;
      }

      case 'LEAVE_ROOM':
      case 'DISCONNECT': {
        this.removePlayer(playerId, 'left');
        break;
      }

      case 'KICK_PLAYER': {
        if (playerId !== this.room.hostId) return;
        const targetId = typeof payload.targetPlayerId === 'string' ? payload.targetPlayerId : '';
        if (!targetId || targetId === this.room.hostId || !this.room.players.has(targetId)) return;
        this.sendTo(targetId, 'PLAYER_KICKED', {
          targetPlayerId: targetId,
          reason: 'Removed by LAN host.',
        });
        this.removePlayer(targetId, 'kicked');
        break;
      }

      case 'CLOSE_ROOM': {
        if (playerId === this.room.hostId) {
          this.removePlayer(playerId, 'closed');
        }
        break;
      }

      default:
        break;
    }
  }

  readJsonBody(req) {
    return new Promise((resolve) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_HTTP_BODY_BYTES) {
          resolve({ ok: false, status: 413, error: 'PAYLOAD_TOO_LARGE' });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) {
          resolve({ ok: true, data: {} });
          return;
        }
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            resolve({ ok: false, status: 400, error: 'INVALID_JSON_BODY' });
            return;
          }
          resolve({ ok: true, data: parsed });
        } catch {
          resolve({ ok: false, status: 400, error: 'INVALID_JSON_BODY' });
        }
      });
      req.on('error', () => resolve({ ok: false, status: 400, error: 'READ_ERROR' }));
    });
  }

  sendJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  }

  async start(preferredPort = DEFAULT_LAN_PORT, roomOptions = null) {
    if (this.httpServer && this.httpServer.listening) {
      const hostInfo = roomOptions ? this.initRoom(roomOptions) : null;
      return { ok: true, ...this.getStatus(), hostSession: hostInfo };
    }

    this.port = Number(preferredPort) > 1024 && Number(preferredPort) < 65535
      ? Math.floor(Number(preferredPort))
      : DEFAULT_LAN_PORT;

    const server = http.createServer(async (req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        });
        res.end();
        return;
      }

      const url = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);

      if (req.method === 'GET' && url.pathname === '/health') {
        this.sendJson(res, 200, {
          ok: true,
          service: 'world-of-adventure-lan',
          mode: 'offline-lan',
          gameVersion: this.room ? this.room.gameVersion : this.getHostGameVersion(),
          maxPlayers: MAX_LAN_PLAYERS,
          playerCount: this.room ? this.room.players.size : 0,
          roomCode: this.room ? this.room.roomCode : null,
          roomName: this.room ? this.room.roomName : null,
          hostName: this.room ? this.room.hostName : null,
          status: this.room ? this.room.status : 'idle',
        });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/multiplayer/rooms') {
        const snap = this.buildRoomSnapshot();
        this.sendJson(res, 200, { ok: true, rooms: snap ? [snap] : [] });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/multiplayer/rooms/verify') {
        if (!this.room) {
          this.sendJson(res, 404, { ok: false, error: 'ROOM_NOT_FOUND', message: 'LAN game not found.' });
          return;
        }
        const codeOrId = (url.searchParams.get('codeOrId') || '').trim();
        if (
          codeOrId &&
          codeOrId.toUpperCase() !== this.room.roomCode.toUpperCase() &&
          codeOrId !== this.room.roomId
        ) {
          this.sendJson(res, 404, { ok: false, error: 'ROOM_NOT_FOUND', message: 'Invalid LAN code.' });
          return;
        }
        if (this.room.players.size >= MAX_LAN_PLAYERS) {
          this.sendJson(res, 409, {
            ok: false,
            error: 'ROOM_FULL',
            message: 'LAN GAME FULL (4 / 4 players).',
          });
          return;
        }
        if (url.searchParams.has('gameVersion')) {
          const reqVer = url.searchParams.get('gameVersion');
          if (!isExactLanGameVersionMatch(reqVer, this.room.gameVersion)) {
            this.sendJson(res, 409, buildLanVersionMismatchPayload(reqVer, this.room.gameVersion));
            return;
          }
        }
        this.sendJson(res, 200, { ok: true, room: this.buildRoomSnapshot() });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/multiplayer/rooms') {
        const parsed = await this.readJsonBody(req);
        if (!parsed.ok) {
          this.sendJson(res, parsed.status, { ok: false, error: parsed.error });
          return;
        }
        const created = this.initRoom(parsed.data);
        if (!created || !created.ok) {
          this.sendJson(res, (created && created.status) || 400, created);
          return;
        }
        this.sendJson(res, 200, created);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/multiplayer/rooms/join') {
        const parsed = await this.readJsonBody(req);
        if (!parsed.ok) {
          this.sendJson(res, parsed.status, { ok: false, error: parsed.error });
          return;
        }
        const result = this.joinPlayer(parsed.data);
        this.sendJson(res, result.status, result.body);
        return;
      }

      this.sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
    });

    server.on('upgrade', (req, socket) => {
      const url = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
      if (url.pathname !== '/api/multiplayer/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const roomId = url.searchParams.get('roomId') || '';
      const playerId = url.searchParams.get('playerId') || '';
      const token = url.searchParams.get('token') || '';
      const gameVersion = url.searchParams.get('gameVersion') || '';
      const sess = this.sessions.get(playerId);

      if (!this.room || this.room.roomId !== roomId || !sess || sess.token !== token) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      if (!isExactLanGameVersionMatch(gameVersion, this.room.gameVersion)) {
        const mismatchBody = JSON.stringify(buildLanVersionMismatchPayload(gameVersion, this.room.gameVersion));
        socket.write(
          [
            'HTTP/1.1 409 Conflict',
            'Content-Type: application/json; charset=utf-8',
            `Content-Length: ${Buffer.byteLength(mismatchBody, 'utf8')}`,
            'Connection: close',
            '',
            mismatchBody,
          ].join('\r\n'),
        );
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const acceptKey = crypto
        .createHash('sha1')
        .update(key + WS_GUID)
        .digest('base64');

      socket.write(
        [
          'HTTP/1.1 101 Switching Protocols',
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Accept: ${acceptKey}`,
          '\r\n',
        ].join('\r\n'),
      );

      if (sess.ws && sess.ws.isOpen()) {
        sess.ws.close(4002, 'Replaced by newer connection');
      }

      const ws = createWsSocketWrapper(socket);
      sess.ws = ws;
      ws.onMessage((text) => this.handleWsMessage(playerId, text));
      ws.onClose(() => {
        if (sess.ws === ws) {
          this.removePlayer(playerId, 'disconnected');
        }
      });
    });

    await new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off('listening', onListening);
        if (err && err.code === 'EADDRINUSE' && this.port === DEFAULT_LAN_PORT) {
          // Retry on an ephemeral port if 41234 is already occupied
          this.port = 0;
          server.listen(0, '0.0.0.0');
          return;
        }
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        resolve();
      };
      server.on('error', onError);
      server.once('listening', onListening);
      server.listen(this.port, '0.0.0.0');
    });

    this.httpServer = server;
    this.startDiscoveryResponder();

    const hostSession = roomOptions ? this.initRoom(roomOptions) : null;
    return {
      ok: true,
      ...this.getStatus(),
      hostSession,
    };
  }

  startDiscoveryResponder() {
    if (this.discoverySocket) return;
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => {
        // Non-fatal if another instance holds UDP discovery port
      });
      sock.on('message', (msg, rinfo) => {
        if (!this.room) return;
        const text = msg.toString('utf8').trim();
        if (!text.startsWith(`${DISCOVERY_MAGIC}:DISCOVER`)) return;
        const announcement = JSON.stringify({
          magic: DISCOVERY_MAGIC,
          type: 'ANNOUNCE',
          ip: getPrimaryLanIp(),
          port: this.port,
          roomId: this.room.roomId,
          roomCode: this.room.roomCode,
          roomName: this.room.roomName,
          gameVersion: this.room.gameVersion,
          hostName: this.room.hostName,
          worldName: this.room.worldName,
          worldType: this.room.worldType,
          difficulty: this.room.difficulty,
          playerCount: this.room.players.size,
          maxPlayers: MAX_LAN_PLAYERS,
          status: this.room.status,
        });
        const buf = Buffer.from(announcement, 'utf8');
        sock.send(buf, 0, buf.length, rinfo.port, rinfo.address, () => {});
      });
      sock.bind(DISCOVERY_PORT, '0.0.0.0', () => {
        try {
          sock.setBroadcast(true);
        } catch {
          // Ignore
        }
      });
      this.discoverySocket = sock;
    } catch {
      // Non-fatal; manual IP join still works
    }
  }

  async stop() {
    this.stopTimeSyncLoop();
    if (this.room) {
      this.broadcast('ROOM_CLOSED', 'server', { reason: 'LAN server stopped.' });
    }
    for (const [, sess] of this.sessions.entries()) {
      if (sess.ws && sess.ws.isOpen()) {
        sess.ws.close(4000, 'LAN server stopped.');
      }
    }
    this.sessions.clear();
    this.room = null;

    if (this.discoverySocket) {
      try {
        this.discoverySocket.close();
      } catch {
        // Ignore
      }
      this.discoverySocket = null;
    }

    if (this.httpServer) {
      const srv = this.httpServer;
      this.httpServer = null;
      await new Promise((resolve) => {
        srv.close(() => resolve());
      });
    }
    return { ok: true };
  }
}

function discoverLanHosts(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const found = new Map();
    let finished = false;
    let sock;

    const done = () => {
      if (finished) return;
      finished = true;
      if (sock) {
        try {
          sock.close();
        } catch {
          // Ignore
        }
      }
      resolve(Array.from(found.values()));
    };

    try {
      sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => done());
      sock.on('message', (msg, rinfo) => {
        try {
          const data = JSON.parse(msg.toString('utf8'));
          if (data && data.magic === DISCOVERY_MAGIC && data.type === 'ANNOUNCE' && data.roomId) {
            const hostIp = rinfo.address || data.ip;
            const announcedVersion = normalizeLanBuildVersion(data.gameVersion);
            found.set(`${hostIp}:${data.port}`, {
              ip: hostIp,
              port: Number(data.port) || DEFAULT_LAN_PORT,
              address: `${hostIp}:${Number(data.port) || DEFAULT_LAN_PORT}`,
              baseUrl: `http://${hostIp}:${Number(data.port) || DEFAULT_LAN_PORT}`,
              roomId: String(data.roomId),
              roomCode: String(data.roomCode || ''),
              roomName: String(data.roomName || 'World of Adventure'),
              ...(announcedVersion ? { gameVersion: announcedVersion } : {}),
              hostName: String(data.hostName || 'Host'),
              worldName: String(data.worldName || 'World of Adventure'),
              worldType: ['normal', 'survival', 'adventure', 'creative'].includes(data.worldType)
                ? data.worldType
                : 'normal',
              difficulty: String(data.difficulty || 'normal'),
              playerCount: Number(data.playerCount) || 1,
              maxPlayers: MAX_LAN_PLAYERS,
              status: String(data.status || 'waiting'),
            });
          }
        } catch {
          // Ignore malformed UDP datagrams
        }
      });

      sock.bind(0, () => {
        try {
          sock.setBroadcast(true);
        } catch {
          // Ignore
        }
        const probe = Buffer.from(`${DISCOVERY_MAGIC}:DISCOVER`, 'utf8');
        sock.send(probe, 0, probe.length, DISCOVERY_PORT, '255.255.255.255', () => {});
        sock.send(probe, 0, probe.length, DISCOVERY_PORT, '127.0.0.1', () => {});
        // Also probe subnet broadcast addresses for multi-homed Wi-Fi routers
        for (const ip of getLocalIpv4Addresses()) {
          const parts = ip.split('.');
          if (parts.length === 4) {
            const bcast = `${parts[0]}.${parts[1]}.${parts[2]}.255`;
            sock.send(probe, 0, probe.length, DISCOVERY_PORT, bcast, () => {});
          }
        }
      });

      setTimeout(done, Math.max(400, Math.min(4000, timeoutMs)));
    } catch {
      done();
    }
  });
}

module.exports = {
  OfflineLanServer,
  discoverLanHosts,
  getPrimaryLanIp,
  getLocalIpv4Addresses,
  MAX_LAN_PLAYERS,
  DEFAULT_LAN_PORT,
  DISCOVERY_PORT,
  PACKAGE_GAME_VERSION,
  getCurrentGameVersion,
  MINIMUM_SUPPORTED_GAME_VERSION,
  normalizeLanBuildVersion,
  isExactLanGameVersionMatch,
};
