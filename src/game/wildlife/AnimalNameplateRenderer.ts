import * as THREE from 'three';
import {
  DEFAULT_ANIMAL_NAME_FADE_START_DISTANCE,
  DEFAULT_ANIMAL_NAME_VISIBILITY_DISTANCE,
  containsArabicScript,
} from '../../../shared/animalNaming';
import type { Animal } from './Animal';
import { getAnimalNameAnchorOffsetY } from './AnimalDefinitions';

interface NameplateSpriteEntry {
  animalId: string | null;
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cacheKey: string;
  aspect: number;
  lastTouchedFrame: number;
}

export interface AnimalNameplateRenderOptions {
  language?: 'en' | 'ar';
  showOwnerSubtext?: boolean;
  resolveOwnerLabel?: (ownerPlayerId: string) => string | null;
}

const MAX_ACTIVE_NAMEPLATES = 28;
const CANVAS_MAX_WIDTH = 420;
const CANVAS_HEIGHT = 84;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renders lightweight floating camera-facing nameplates above named tamed animals.
 * - Lazy-allocates & pools THREE.Sprite billboards only while named animals are within range.
 * - Avoids redrawing canvas textures unless display text changes.
 * - Headless-safe when `document` is unavailable.
 */
export class AnimalNameplateRenderer {
  private readonly group = new THREE.Group();
  private readonly activeByAnimal = new Map<string, NameplateSpriteEntry>();
  private readonly pool: NameplateSpriteEntry[] = [];
  private readonly candidates: Array<{ animal: Animal; distSq: number }> = [];
  private enabled = true;
  private visibilityDistance = DEFAULT_ANIMAL_NAME_VISIBILITY_DISTANCE;
  private fadeStartDistance = DEFAULT_ANIMAL_NAME_FADE_START_DISTANCE;
  private frameCounter = 0;

  constructor(parent: THREE.Object3D) {
    this.group.name = 'AnimalNameplateGroup';
    parent.add(this.group);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
    if (!enabled) {
      this.hideAllActive();
    }
  }

  public setVisibilityDistance(maxDist: number, fadeStartDist?: number): void {
    this.visibilityDistance = Math.max(6, maxDist);
    this.fadeStartDistance = Math.max(
      2,
      Math.min(this.visibilityDistance - 1, fadeStartDist ?? this.visibilityDistance * 0.6),
    );
  }

  public releaseForAnimal(animalId: string): void {
    const entry = this.activeByAnimal.get(animalId);
    if (!entry) return;
    entry.sprite.visible = false;
    entry.animalId = null;
    this.activeByAnimal.delete(animalId);
    this.pool.push(entry);
  }

  private hideAllActive(): void {
    this.activeByAnimal.forEach((entry) => {
      entry.sprite.visible = false;
      entry.animalId = null;
      this.pool.push(entry);
    });
    this.activeByAnimal.clear();
  }

  private acquireEntry(animalId: string): NameplateSpriteEntry | null {
    const existing = this.activeByAnimal.get(animalId);
    if (existing) return existing;
    if (typeof document === 'undefined') return null;

    let entry = this.pool.pop();
    if (!entry) {
      const canvas = document.createElement('canvas');
      canvas.width = CANVAS_MAX_WIDTH;
      canvas.height = CANVAS_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;

      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        opacity: 1,
      });
      const sprite = new THREE.Sprite(material);
      sprite.renderOrder = 24;
      sprite.frustumCulled = false;
      this.group.add(sprite);

      entry = {
        animalId: null,
        sprite,
        material,
        texture,
        canvas,
        ctx,
        cacheKey: '',
        aspect: 3.5,
        lastTouchedFrame: 0,
      };
    }

    entry.animalId = animalId;
    this.activeByAnimal.set(animalId, entry);
    return entry;
  }

  private paintNameplateTexture(
    entry: NameplateSpriteEntry,
    name: string,
    ownerSubtext: string | null,
  ): void {
    const { ctx, canvas } = entry;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const hasArabicName = containsArabicScript(name);
    const hasSubtext = Boolean(ownerSubtext && ownerSubtext.trim().length > 0);
    const titleFont = hasArabicName
      ? '700 30px "Cairo", "Noto Sans Arabic", "Segoe UI", system-ui, sans-serif'
      : '700 28px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    const subFont = '600 16px "Plus Jakarta Sans", "Cairo", system-ui, sans-serif';

    ctx.font = titleFont;
    const measuredTitle = ctx.measureText(name).width;
    let measuredSub = 0;
    if (hasSubtext && ownerSubtext) {
      ctx.font = subFont;
      measuredSub = ctx.measureText(ownerSubtext).width;
    }

    const innerWidth = Math.max(measuredTitle, measuredSub, 72);
    const badgeW = Math.min(w - 16, Math.ceil(innerWidth + 46));
    const badgeH = hasSubtext ? 68 : 48;
    const bx = Math.round((w - badgeW) * 0.5);
    const by = Math.round((h - badgeH) * 0.5);

    // Subtle drop shadow + dark emerald frosted plaque with warm brass hairline border
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
    drawRoundedRect(ctx, bx, by, badgeW, badgeH, 12);
    ctx.fillStyle = 'rgba(11, 22, 16, 0.84)';
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, bx + 0.5, by + 0.5, badgeW - 1, badgeH - 1, 12);
    ctx.strokeStyle = 'rgba(229, 169, 60, 0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Primary animal name
    ctx.save();
    ctx.font = titleFont;
    ctx.fillStyle = '#f5f8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if ('direction' in ctx) {
      (ctx as CanvasRenderingContext2D & { direction: string }).direction = hasArabicName
        ? 'rtl'
        : 'ltr';
    }
    const titleY = hasSubtext ? by + badgeH * 0.39 : by + badgeH * 0.52;
    ctx.fillText(name, w * 0.5, titleY, badgeW - 26);

    if (hasSubtext && ownerSubtext) {
      const subArabic = containsArabicScript(ownerSubtext);
      if ('direction' in ctx) {
        (ctx as CanvasRenderingContext2D & { direction: string }).direction = subArabic
          ? 'rtl'
          : 'ltr';
      }
      ctx.font = subFont;
      ctx.fillStyle = 'rgba(218, 229, 214, 0.78)';
      ctx.fillText(ownerSubtext, w * 0.5, by + badgeH * 0.74, badgeW - 28);
    }
    ctx.restore();

    entry.aspect = w / h;
    entry.texture.needsUpdate = true;
  }

  public sync(
    animals: readonly Animal[],
    viewerPos: THREE.Vector3,
    options?: AnimalNameplateRenderOptions,
  ): void {
    if (!this.enabled || typeof document === 'undefined') {
      return;
    }

    this.frameCounter++;
    const maxDist = this.visibilityDistance;
    const maxDistSq = maxDist * maxDist;
    this.candidates.length = 0;

    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (a.isDead) continue;
      if (a.ownershipState === 'wild') continue;
      const customName = a.customName?.trim();
      if (!customName) continue;

      const dx = a.position.x - viewerPos.x;
      const dy = a.position.y - viewerPos.y;
      const dz = a.position.z - viewerPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > maxDistSq) continue;
      this.candidates.push({ animal: a, distSq });
    }

    if (this.candidates.length > MAX_ACTIVE_NAMEPLATES) {
      this.candidates.sort((a, b) => a.distSq - b.distSq);
      this.candidates.length = MAX_ACTIVE_NAMEPLATES;
    }

    const fadeStart = this.fadeStartDistance;
    const fadeSpan = Math.max(1, maxDist - fadeStart);
    const lang = options?.language ?? 'en';

    for (let i = 0; i < this.candidates.length; i++) {
      const { animal, distSq } = this.candidates[i];
      const name = animal.customName!.trim();
      const entry = this.acquireEntry(animal.id);
      if (!entry) continue;

      let ownerSubtext: string | null = null;
      if (options?.showOwnerSubtext && animal.ownerPlayerId) {
        const ownerName = options.resolveOwnerLabel?.(animal.ownerPlayerId);
        if (ownerName) {
          ownerSubtext = ownerName;
        }
      }

      const nextKey = `${name}|${ownerSubtext ?? ''}|${lang}`;
      if (entry.cacheKey !== nextKey) {
        this.paintNameplateTexture(entry, name, ownerSubtext);
        entry.cacheKey = nextKey;
      }

      const dist = Math.sqrt(distSq);
      const fadeT = dist <= fadeStart ? 1 : Math.max(0, 1 - (dist - fadeStart) / fadeSpan);
      const opacity = Math.max(0.05, Math.min(1, fadeT));

      const isMounted = animal.getOccupiedSeatCount() > 0 || animal.riderPlayerId !== null;
      const offsetY = getAnimalNameAnchorOffsetY(animal.species, animal.scale, isMounted);

      // Gentle distance scale compensation so tags stay compact close up and readable mid-range
      const worldHeight = THREE.MathUtils.clamp(0.32 + dist * 0.011, 0.34, 0.56);
      const worldWidth = worldHeight * entry.aspect;

      entry.sprite.position.set(
        animal.position.x,
        animal.position.y + animal.altitude + offsetY,
        animal.position.z,
      );
      entry.sprite.scale.set(worldWidth, worldHeight, 1);
      entry.material.opacity = opacity;
      entry.sprite.visible = true;
      entry.lastTouchedFrame = this.frameCounter;
    }

    // Release any sprites whose animals became wild, unnamed, dead, or out of range
    for (const [id, entry] of this.activeByAnimal) {
      if (entry.lastTouchedFrame !== this.frameCounter) {
        entry.sprite.visible = false;
        entry.animalId = null;
        this.activeByAnimal.delete(id);
        this.pool.push(entry);
      }
    }
  }

  public dispose(): void {
    const seen = new Set<NameplateSpriteEntry>();
    this.activeByAnimal.forEach((entry) => seen.add(entry));
    this.pool.forEach((entry) => seen.add(entry));
    seen.forEach((entry) => {
      entry.sprite.removeFromParent();
      entry.material.dispose();
      entry.texture.dispose();
    });
    this.activeByAnimal.clear();
    this.pool.length = 0;
    this.group.removeFromParent();
  }
}
