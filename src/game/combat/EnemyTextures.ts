import * as THREE from 'three';

export type EnemyBumpKind =
  | 'stone'
  | 'bark'
  | 'chitin'
  | 'bronze'
  | 'cloth'
  | 'leather'
  | 'metal';

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const wrap = (v: number) => ((v % period) + period) % period;
  const x0 = wrap(ix);
  const x1 = wrap(ix + 1);
  const y0 = wrap(iy);
  const y1 = wrap(iy + 1);

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  return (a + (b - a) * ux) + ((c + (d - c) * ux) - (a + (b - a) * ux)) * uy;
}

/**
 * Generates headless-safe procedural tileable bump textures via DataTexture
 * so stone golems, thorny bark beasts, obsidian fiends, hammered bronze,
 * leather, cloth, and steel all render with crisp micro-surface relief.
 */
export function createEnemyBumpTexture(kind: EnemyBumpKind): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let val = 128;

      if (kind === 'stone') {
        // Chiseled granite grain + crisp fracture seams
        const coarse = valueNoise2D((x / size) * 6, (y / size) * 6, 6, 101);
        const medium = valueNoise2D((x / size) * 16, (y / size) * 16, 16, 203);
        const fine = valueNoise2D((x / size) * 32, (y / size) * 32, 32, 307);
        const crackField = Math.abs(
          valueNoise2D((x / size) * 5, (y / size) * 5, 5, 409) - 0.5,
        );
        const crack = crackField < 0.032 ? (1 - crackField / 0.032) * 78 : 0;
        val = 104 + coarse * 52 + medium * 34 + fine * 22 - crack;
      } else if (kind === 'bark') {
        // Vertical gnarled briar ridges + fibrous striations
        const ridge = Math.sin((x / size) * Math.PI * 16 + valueNoise2D((x / size) * 4, (y / size) * 4, 4, 512) * 3.4);
        const fiber = valueNoise2D((x / size) * 28, (y / size) * 8, 28, 619);
        const knot = valueNoise2D((x / size) * 8, (y / size) * 8, 8, 733);
        val = 122 + ridge * 36 + (fiber - 0.5) * 44 + (knot - 0.5) * 28;
      } else if (kind === 'chitin') {
        // Layered dark obsidian/bone scales & directional ribbing
        const row = (y / size) * 10;
        const offset = Math.floor(row) % 2 === 0 ? 0.5 : 0;
        const col = (x / size) * 10 + offset;
        const fy = row - Math.floor(row);
        const fx = (col - Math.floor(col)) - 0.5;
        const scaleArc = 1 - Math.min(1, Math.hypot(fx * 1.4, (fy - 0.35) * 1.15));
        const noise = valueNoise2D((x / size) * 24, (y / size) * 24, 24, 821);
        val = 96 + scaleArc * 82 + (noise - 0.5) * 26;
      } else if (kind === 'bronze') {
        // Hammered ancient metallic relief + subtle geometric rune pitting
        const hammer = valueNoise2D((x / size) * 14, (y / size) * 14, 14, 911);
        const brush = Math.sin((y / size) * Math.PI * 36) * 10;
        const trimBand =
          y % 32 < 3 || (x + y) % 64 < 2 ? -34 : 0;
        val = 128 + (hammer - 0.5) * 46 + brush + trimBand;
      } else if (kind === 'cloth') {
        const weave = ((x >> 1) + (y >> 1)) & 1 ? 18 : -18;
        const slub = (valueNoise2D((x / size) * 18, (y / size) * 18, 18, 111) - 0.5) * 18;
        val = 128 + weave + slub;
      } else if (kind === 'leather') {
        const pebble = valueNoise2D((x / size) * 22, (y / size) * 22, 22, 222);
        const crease = valueNoise2D((x / size) * 8, (y / size) * 8, 8, 333);
        val = 104 + pebble * 56 + (crease - 0.5) * 26;
      } else {
        // Brushed steel
        const grain = Math.sin((y / size) * Math.PI * 48) * 14;
        const fine = (valueNoise2D((x / size) * 20, (y / size) * 20, 20, 444) - 0.5) * 20;
        val = 128 + grain + fine;
      }

      const b = Math.max(0, Math.min(255, Math.round(val)));
      const idx = (y * size + x) * 4;
      data[idx] = b;
      data[idx + 1] = b;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'bark' ? 2 : 3, kind === 'bark' ? 3 : 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a weathered mineral/granite/sandstone albedo detail texture
 * for Stone Sentinel and heavy monolith armor.
 */
export function createMineralDetailTexture(
  baseHex: number,
  veinHex: number,
  seedOffset = 0,
): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const br = (baseHex >> 16) & 0xff;
  const bg = (baseHex >> 8) & 0xff;
  const bb = baseHex & 0xff;
  const vr = (veinHex >> 16) & 0xff;
  const vg = (veinHex >> 8) & 0xff;
  const vb = veinHex & 0xff;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const m1 = valueNoise2D((x / size) * 8, (y / size) * 8, 8, 1201 + seedOffset);
      const m2 = valueNoise2D((x / size) * 24, (y / size) * 24, 24, 1307 + seedOffset);
      const crackDist = Math.abs(m1 - 0.5);
      const crackT = crackDist < 0.045 ? (1 - crackDist / 0.045) * 0.72 : 0;
      const shade = 0.84 + m1 * 0.22 + (m2 - 0.5) * 0.14;

      const r = br * shade * (1 - crackT) + vr * crackT;
      const g = bg * shade * (1 - crackT) + vg * crackT;
      const b = bb * shade * (1 - crackT) + vb * crackT;

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

export interface BanditFaceTextureParams {
  skinColor: number;
  eyeColor: number;
  hairColor: number;
  hasScar: boolean;
  hasEyePatch: boolean;
  hasStubble: boolean;
  warPaintColor: number | null;
}

function adjustHex(hex: number, dr: number, dg: number, db: number, a = 1): string {
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 0xff) + dr));
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 0xff) + dg));
  const b = Math.max(0, Math.min(255, (hex & 0xff) + db));
  return a < 1 ? `rgba(${r},${g},${b},${a})` : `rgb(${r},${g},${b})`;
}

/**
 * Hand-painted stylized 256x256 face albedo map tailored for outlaws/bandits
 * (fierce furrowed brows, hardened gaze, optional scar, eye-patch, stubble, war-paint)
 * aligned with CharacterGeometrySculptor's buildSculptedHeadGeometry UVs.
 * Returns null cleanly in headless Node environments.
 */
export function createBanditFaceTexture(
  params: BanditFaceTextureParams,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null;
  try {
    canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  const {
    skinColor,
    eyeColor,
    hairColor,
    hasScar,
    hasEyePatch,
    hasStubble,
    warPaintColor,
  } = params;

  ctx.fillStyle = adjustHex(skinColor, 0, 0, 0);
  ctx.fillRect(0, 0, 256, 256);

  // Gritty jaw shadow & weathered cheekbone shading
  const jawShadow = ctx.createLinearGradient(0, 158, 0, 256);
  jawShadow.addColorStop(0, adjustHex(skinColor, 0, 0, 0, 0));
  jawShadow.addColorStop(0.5, adjustHex(skinColor, -26, -28, -24, 0.42));
  jawShadow.addColorStop(1, adjustHex(skinColor, -42, -42, -38, 0.65));
  ctx.fillStyle = jawShadow;
  ctx.fillRect(0, 158, 256, 98);

  if (hasStubble) {
    ctx.fillStyle = adjustHex(hairColor, -20, -20, -20, 0.24);
    ctx.beginPath();
    ctx.ellipse(128, 186, 48, 36, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep eye sockets for menacing glare
  for (const dir of [-1, 1]) {
    const ex = 128 + dir * 24;
    const ey = 122;
    const socket = ctx.createRadialGradient(ex, ey, 3, ex, ey, 22);
    socket.addColorStop(0, adjustHex(skinColor, -38, -40, -34, 0.56));
    socket.addColorStop(1, adjustHex(skinColor, 0, 0, 0, 0));
    ctx.fillStyle = socket;
    ctx.beginPath();
    ctx.arc(ex, ey, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional tribal/raider war-paint streaks across cheekbones & bridge
  if (warPaintColor !== null) {
    ctx.fillStyle = adjustHex(warPaintColor, 0, 0, 0, 0.72);
    ctx.beginPath();
    ctx.moveTo(82, 134);
    ctx.lineTo(114, 138);
    ctx.lineTo(110, 148);
    ctx.lineTo(78, 142);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(174, 134);
    ctx.lineTo(142, 138);
    ctx.lineTo(146, 148);
    ctx.lineTo(178, 142);
    ctx.closePath();
    ctx.fill();
  }

  // Nose bridge highlight + nostrils
  const bridge = ctx.createLinearGradient(128, 114, 128, 153);
  bridge.addColorStop(0, adjustHex(skinColor, 16, 12, 8, 0.36));
  bridge.addColorStop(1, adjustHex(skinColor, -24, -26, -24, 0.35));
  ctx.fillStyle = bridge;
  ctx.beginPath();
  ctx.ellipse(128, 134, 4.5, 19, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = adjustHex(skinColor, -44, -46, -42, 0.52);
  ctx.beginPath();
  ctx.ellipse(123.5, 151, 2.5, 1.7, 0, 0, Math.PI * 2);
  ctx.ellipse(132.5, 151, 2.5, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hardened eyes
  for (const dir of [-1, 1]) {
    const ex = 128 + dir * 24;
    const ey = 123;

    if (hasEyePatch && dir === 1) {
      // Diagonal leather strap & eye patch
      ctx.strokeStyle = '#1d1917';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(126, 98);
      ctx.lineTo(182, 142);
      ctx.stroke();

      ctx.fillStyle = '#241e1b';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 14, 11.5, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#473c35';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = '#ede6dc';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 10.6, 5.8, dir * 0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey, 10.6, 5.8, dir * 0.08, 0, Math.PI * 2);
    ctx.clip();

    const irisGrad = ctx.createRadialGradient(ex, ey, 1, ex, ey, 5.5);
    irisGrad.addColorStop(0, adjustHex(eyeColor, 40, 36, 30));
    irisGrad.addColorStop(0.7, adjustHex(eyeColor, 0, 0, 0));
    irisGrad.addColorStop(1, adjustHex(eyeColor, -35, -35, -35));
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ex, ey, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#111317';
    ctx.beginPath();
    ctx.arc(ex, ey, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(ex - 1.7, ey - 1.6, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = adjustHex(hairColor, -42, -42, -42);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(ex, ey - 0.5, 11.2, 6.0, dir * 0.08, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  }

  // Intense furrowed angled eyebrows
  ctx.strokeStyle = adjustHex(hairColor, -18, -18, -18);
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    const bx = 128 + dir * 24;
    const by = 107;
    ctx.beginPath();
    ctx.moveTo(bx - dir * 11, by + 4.0);
    ctx.quadraticCurveTo(bx + dir * 2, by - 2.2, bx + dir * 12, by - 2.6);
    ctx.stroke();
  }

  // Grim set scowl mouth
  ctx.strokeStyle = adjustHex(skinColor, -58, -62, -56, 0.92);
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(116, 181);
  ctx.quadraticCurveTo(128, 177.5, 140, 181);
  ctx.stroke();

  if (hasScar) {
    ctx.strokeStyle = adjustHex(skinColor, 24, -30, -28, 0.88);
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(99, 98);
    ctx.lineTo(112, 152);
    ctx.stroke();
    ctx.strokeStyle = adjustHex(skinColor, -40, -52, -48, 0.72);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(100, 98);
    ctx.lineTo(113, 152);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
