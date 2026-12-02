import * as THREE from 'three';
import type { CharacterGender } from '../../../shared/characters';
import type { CharacterFacialFeature } from './characterVisualSpecs';

function createCanvas2D(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return { canvas, ctx };
  } catch {
    return null;
  }
}

function hexToRgb(hex: number): { r: number; g: number; b: number } {
  return {
    r: (hex >> 16) & 0xff,
    g: (hex >> 8) & 0xff,
    b: hex & 0xff,
  };
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a < 1 ? `rgba(${cr},${cg},${cb},${a})` : `rgb(${cr},${cg},${cb})`;
}

function adjustColor(hex: number, dr: number, dg: number, db: number, a = 1): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbStr(r + dr, g + dg, b + db, a);
}

/**
 * Computes the matching front-weighted UV coordinate on the sculpted head
 * so CharacterGeometrySculptor and CharacterTextures stay 100% aligned.
 */
export function computeHeadU(theta: number): number {
  const halfPi = Math.PI * 0.5;
  if (theta < -halfPi) {
    return 0.12 * ((theta + Math.PI) / halfPi);
  }
  if (theta > halfPi) {
    return 0.88 + 0.12 * ((theta - halfPi) / halfPi);
  }
  return 0.5 + (theta / halfPi) * 0.38;
}

export interface FaceTextureParams {
  skinColor: number;
  eyeColor: number;
  hairColor: number;
  gender: CharacterGender;
  facialFeature: CharacterFacialFeature;
}

/**
 * Generates a stylized hand-painted 256x256 albedo map for the sculpted head mesh.
 * Returns null in headless Node environments without a 2D canvas context.
 */
export function createStylizedFaceTexture(
  params: FaceTextureParams,
): THREE.CanvasTexture | null {
  const res = createCanvas2D(256, 256);
  if (!res) return null;
  const { canvas, ctx } = res;
  const { skinColor, eyeColor, hairColor, gender, facialFeature } = params;

  // Base warm skin fill (matches skinMat exactly at cheeks/back)
  ctx.fillStyle = adjustColor(skinColor, 0, 0, 0);
  ctx.fillRect(0, 0, 256, 256);

  // Subtle ambient occlusion under jaw / chin & side temple shading
  const jawAo = ctx.createLinearGradient(0, 175, 0, 256);
  jawAo.addColorStop(0, adjustColor(skinColor, 0, 0, 0, 0));
  jawAo.addColorStop(0.55, adjustColor(skinColor, -24, -26, -24, 0.32));
  jawAo.addColorStop(1, adjustColor(skinColor, -38, -38, -32, 0.55));
  ctx.fillStyle = jawAo;
  ctx.fillRect(0, 175, 256, 81);

  // Forehead soft highlight
  const browGlow = ctx.createRadialGradient(128, 92, 6, 128, 92, 54);
  browGlow.addColorStop(0, adjustColor(skinColor, 16, 12, 10, 0.34));
  browGlow.addColorStop(1, adjustColor(skinColor, 0, 0, 0, 0));
  ctx.fillStyle = browGlow;
  ctx.fillRect(60, 40, 136, 95);

  // Eye socket subtle warm shadow (gives stylized depth around eyes & bridge)
  for (const dir of [-1, 1]) {
    const ex = 128 + dir * 24;
    const ey = 122;
    const socket = ctx.createRadialGradient(ex, ey, 3, ex, ey, 20);
    socket.addColorStop(0, adjustColor(skinColor, -28, -28, -24, 0.4));
    socket.addColorStop(1, adjustColor(skinColor, 0, 0, 0, 0));
    ctx.fillStyle = socket;
    ctx.beginPath();
    ctx.arc(ex, ey, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm stylized cheek blush / subsurface warmth
  for (const dir of [-1, 1]) {
    const cx = 128 + dir * 32;
    const cy = 148;
    const blush = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
    const blushAlpha = gender === 'female' ? 0.34 : 0.18;
    blush.addColorStop(0, `rgba(218, 98, 86, ${blushAlpha})`);
    blush.addColorStop(1, 'rgba(218, 98, 86, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 20, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose bridge highlight & nostril shadow
  const noseBridge = ctx.createLinearGradient(128, 114, 128, 152);
  noseBridge.addColorStop(0, adjustColor(skinColor, 18, 14, 10, 0.35));
  noseBridge.addColorStop(0.8, adjustColor(skinColor, 20, 14, 10, 0.42));
  noseBridge.addColorStop(1, adjustColor(skinColor, -22, -24, -22, 0.36));
  ctx.fillStyle = noseBridge;
  ctx.beginPath();
  ctx.ellipse(128, 134, 4.5, 19, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = adjustColor(skinColor, -42, -44, -40, 0.45);
  ctx.beginPath();
  ctx.ellipse(123.5, 151, 2.5, 1.7, 0, 0, Math.PI * 2);
  ctx.ellipse(132.5, 151, 2.5, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stylized Eyes (left & right centered at u = 0.5 ± 0.094 -> x = 104 & 152, v = 0.52 -> y = 123)
  const eyeW = gender === 'female' ? 12.2 : 11.0;
  const eyeH = gender === 'female' ? 8.2 : 7.0;
  for (const dir of [-1, 1]) {
    const ex = 128 + dir * 24;
    const ey = 123;

    // Sclera (warm off-white, never stark #fff)
    ctx.fillStyle = '#f3eee8';
    ctx.beginPath();
    ctx.ellipse(ex, ey, eyeW, eyeH, dir * -0.06, 0, Math.PI * 2);
    ctx.fill();

    // Subtle upper sclera shadow
    ctx.fillStyle = 'rgba(130, 120, 135, 0.25)';
    ctx.beginPath();
    ctx.ellipse(ex, ey - eyeH * 0.32, eyeW * 0.96, eyeH * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Iris (clipped inside eye ellipse)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey, eyeW, eyeH, dir * -0.06, 0, Math.PI * 2);
    ctx.clip();

    const irisR = gender === 'female' ? 6.6 : 6.1;
    const irisCenterX = ex - dir * 0.6;
    const irisGrad = ctx.createRadialGradient(
      irisCenterX,
      ey + 1.5,
      1,
      irisCenterX,
      ey,
      irisR,
    );
    irisGrad.addColorStop(0, adjustColor(eyeColor, 48, 52, 58));
    irisGrad.addColorStop(0.65, adjustColor(eyeColor, 8, 8, 8));
    irisGrad.addColorStop(1, adjustColor(eyeColor, -34, -34, -34));
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(irisCenterX, ey, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#12151a';
    ctx.beginPath();
    ctx.arc(irisCenterX, ey - 0.3, irisR * 0.46, 0, Math.PI * 2);
    ctx.fill();

    // Crisp stylized catchlights
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(irisCenterX - 2.1, ey - 2.3, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(irisCenterX + 1.9, ey + 2.0, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Upper eyelid / lash line
    ctx.strokeStyle = adjustColor(hairColor, -40, -40, -40);
    ctx.lineWidth = gender === 'female' ? 2.7 : 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(ex, ey - 0.4, eyeW + 0.8, eyeH, dir * -0.06, Math.PI * 1.06, Math.PI * 1.95);
    ctx.stroke();

    if (gender === 'female') {
      // Subtle outer lash flick
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(ex + dir * (eyeW + 0.5), ey - 1.5);
      ctx.lineTo(ex + dir * (eyeW + 4.2), ey - 4.4);
      ctx.stroke();
    }

    // Subtle lower lid hint
    ctx.strokeStyle = adjustColor(skinColor, -45, -45, -42, 0.55);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.4, eyeW * 0.85, eyeH * 0.92, dir * -0.06, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // Expressive Eyebrows
  ctx.strokeStyle = adjustColor(hairColor, -14, -14, -14);
  ctx.lineWidth = gender === 'female' ? 2.8 : 4.1;
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    const bx = 128 + dir * 24;
    const by = gender === 'female' ? 105 : 107;
    ctx.beginPath();
    ctx.moveTo(bx - dir * 11, by + (gender === 'female' ? 2.2 : 1.0));
    ctx.quadraticCurveTo(bx, by - 3.6, bx + dir * 12, by + (gender === 'female' ? 1.5 : 2.8));
    ctx.stroke();
  }

  // Stylized Mouth / Lips (v = 0.28 -> y ≈ 180)
  const mouthY = 179;
  if (gender === 'female') {
    // Upper lip cupid bow
    ctx.fillStyle = adjustColor(skinColor, -14, -52, -46, 0.86);
    ctx.beginPath();
    ctx.moveTo(116, mouthY);
    ctx.quadraticCurveTo(123, mouthY - 4.2, 128, mouthY - 2.2);
    ctx.quadraticCurveTo(133, mouthY - 4.2, 140, mouthY);
    ctx.quadraticCurveTo(128, mouthY + 2.2, 116, mouthY);
    ctx.fill();

    // Lower lip fullness + subtle gloss highlight
    ctx.fillStyle = adjustColor(skinColor, 2, -40, -34, 0.78);
    ctx.beginPath();
    ctx.moveTo(117, mouthY + 0.5);
    ctx.quadraticCurveTo(128, mouthY + 7.2, 139, mouthY + 0.5);
    ctx.quadraticCurveTo(128, mouthY + 2.0, 117, mouthY + 0.5);
    ctx.fill();
  } else {
    // Confident adventurer subtle smile & lower lip shadow
    ctx.strokeStyle = adjustColor(skinColor, -52, -58, -52, 0.9);
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(116, mouthY);
    ctx.quadraticCurveTo(128, mouthY + 2.8, 140, mouthY - 0.5);
    ctx.stroke();

    ctx.fillStyle = adjustColor(skinColor, -26, -34, -30, 0.45);
    ctx.beginPath();
    ctx.ellipse(128, mouthY + 5.2, 7.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Feature overlays baked cleanly onto face texture
  if (facialFeature === 'freckles') {
    ctx.fillStyle = adjustColor(skinColor, -48, -56, -62, 0.58);
    const pts = [
      [101, 142], [106, 146], [96, 146], [103, 151], [112, 144],
      [155, 142], [150, 146], [160, 146], [153, 151], [144, 144],
      [124, 140], [131, 141],
    ];
    for (const [fx, fy] of pts) {
      ctx.beginPath();
      ctx.arc(fx, fy, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (facialFeature === 'scar') {
    ctx.strokeStyle = adjustColor(skinColor, 26, -24, -22, 0.85);
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(148, 102);
    ctx.lineTo(157, 146);
    ctx.stroke();
    ctx.strokeStyle = adjustColor(skinColor, -34, -46, -42, 0.65);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(149, 102);
    ctx.lineTo(158, 146);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates shared procedural grayscale micro-detail bump/roughness textures
 * so fabric, leather, hair, and armor read with tactile materiality instead of plastic.
 */
export function createSharedSurfaceBumpTexture(
  kind: 'cloth' | 'leather' | 'hair' | 'metal',
): THREE.CanvasTexture | null {
  const res = createCanvas2D(128, 128);
  if (!res) return null;
  const { canvas, ctx } = res;

  if (kind === 'cloth') {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 2) {
      for (let x = 0; x < 128; x += 2) {
        const checker = ((x >> 1) + (y >> 1)) & 1;
        const v = checker ? 148 : 108;
        ctx.fillStyle = rgbStr(v, v, v);
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else if (kind === 'leather') {
    ctx.fillStyle = '#7c7c7c';
    ctx.fillRect(0, 0, 128, 128);
    // Pebble grain cells
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 220; i++) {
      const cx = rand() * 128;
      const cy = rand() * 128;
      const r = 2.5 + rand() * 3.5;
      const shade = Math.round(108 + rand() * 56);
      ctx.fillStyle = rgbStr(shade, shade, shade);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'hair') {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 2) {
      const v = 95 + Math.round(58 * Math.sin(x * 0.45) * 0.5 + 30);
      ctx.fillStyle = rgbStr(v, v, v);
      ctx.fillRect(x, 0, 2, 128);
    }
  } else {
    // Brushed steel / armor
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y++) {
      const v = 114 + Math.round(Math.sin(y * 1.7) * 14 + Math.cos(y * 0.63) * 10);
      ctx.fillStyle = rgbStr(v, v, v);
      ctx.fillRect(0, y, 128, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'hair' ? 3 : 2, kind === 'hair' ? 1 : 2);
  tex.needsUpdate = true;
  return tex;
}
