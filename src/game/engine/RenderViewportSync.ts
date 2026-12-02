import * as THREE from 'three';

export type RuntimePlatformLabel =
  | 'Android WebView'
  | 'Windows Electron'
  | 'Desktop Electron'
  | 'iOS WebView'
  | 'Web Browser';

export interface MeasuredViewportMetrics {
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio: number;
  source: 'container-rect' | 'container-client' | 'orientation-fallback';
}

export interface CanvasDomInspection {
  connected: boolean;
  visible: boolean;
  rectWidth: number;
  rectHeight: number;
  computedDisplay: string;
  computedVisibility: string;
  computedOpacity: number;
  zIndex: string;
  occludedBy: string | null;
}

export interface ViewportScissorSnapshot {
  viewport: [number, number, number, number];
  scissor: [number, number, number, number];
  scissorTest: boolean;
}

export interface RenderViewportSyncResult {
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio: number;
  effectivePixelRatio: number;
  internalWidth: number;
  internalHeight: number;
  drawingBufferWidth: number;
  drawingBufferHeight: number;
  rendererWidth: number;
  rendererHeight: number;
  cameraAspect: number;
  changed: boolean;
}

const _rendererSizeTmp = new THREE.Vector2();
const _viewportTmp = new THREE.Vector4();
const _scissorTmp = new THREE.Vector4();

export function detectRuntimePlatformLabel(): RuntimePlatformLabel {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'Web Browser';
  }
  const win = window as Window & {
    AndroidNativeBridge?: unknown;
    woaDesktop?: { platform?: string };
    Capacitor?: { getPlatform?: () => string };
  };
  if (win.AndroidNativeBridge || win.Capacitor?.getPlatform?.() === 'android') {
    return 'Android WebView';
  }
  if (win.woaDesktop) {
    return win.woaDesktop.platform === 'win32'
      ? 'Windows Electron'
      : 'Desktop Electron';
  }
  const ua = navigator.userAgent || '';
  if (/Electron/i.test(ua)) {
    return /Windows/i.test(ua) ? 'Windows Electron' : 'Desktop Electron';
  }
  if (/Android/i.test(ua)) {
    return 'Android WebView';
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return 'iOS WebView';
  }
  return 'Web Browser';
}

/**
 * Reads the real container CSS dimensions and raw devicePixelRatio cleanly,
 * never hardcoding device widths or heights.
 */
export function measureContainerViewport(
  container: HTMLElement | null | undefined,
  fallbackWidth = 1280,
  fallbackHeight = 720,
): MeasuredViewportMetrics {
  const rawDpr =
    typeof window !== 'undefined' &&
    Number.isFinite(window.devicePixelRatio) &&
    window.devicePixelRatio > 0
      ? window.devicePixelRatio
      : 1;

  if (container && typeof container.getBoundingClientRect === 'function') {
    const rect = container.getBoundingClientRect();
    if (
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      rect.width >= 1 &&
      rect.height >= 1
    ) {
      return {
        cssWidth: Math.max(1, Math.round(rect.width)),
        cssHeight: Math.max(1, Math.round(rect.height)),
        devicePixelRatio: rawDpr,
        source: 'container-rect',
      };
    }
  }

  if (
    container &&
    Number.isFinite(container.clientWidth) &&
    Number.isFinite(container.clientHeight) &&
    container.clientWidth >= 1 &&
    container.clientHeight >= 1
  ) {
    return {
      cssWidth: Math.max(1, Math.round(container.clientWidth)),
      cssHeight: Math.max(1, Math.round(container.clientHeight)),
      devicePixelRatio: rawDpr,
      source: 'container-client',
    };
  }

  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const winW =
    typeof window !== 'undefined'
      ? vv?.width && vv.width >= 1
        ? Math.min(window.innerWidth || vv.width, vv.width)
        : window.innerWidth
      : fallbackWidth;
  const winH =
    typeof window !== 'undefined'
      ? vv?.height && vv.height >= 1
        ? Math.min(window.innerHeight || vv.height, vv.height)
        : window.innerHeight
      : fallbackHeight;

  return {
    cssWidth: Math.max(1, Math.round(Number.isFinite(winW) && winW > 0 ? winW : fallbackWidth)),
    cssHeight: Math.max(1, Math.round(Number.isFinite(winH) && winH > 0 ? winH : fallbackHeight)),
    devicePixelRatio: rawDpr,
    source: 'orientation-fallback',
  };
}

/**
 * Ensures the main WebGL canvas element has explicit visible full-container styling
 * and proper identification attributes, distinct from minimap/map/2D canvases.
 */
export function ensureMainWebGLCanvasStyle(canvas: HTMLCanvasElement): void {
  canvas.setAttribute('data-woa-main-canvas', 'true');
  canvas.setAttribute('data-testid', 'game-webgl-canvas');
  canvas.style.display = 'block';
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.zIndex = '0';
  canvas.style.opacity = '1';
  canvas.style.visibility = 'visible';
  canvas.style.pointerEvents = 'auto';
  canvas.style.touchAction = 'none';
}

/**
 * Computes effective WebGL pixel ratio from raw devicePixelRatio and renderScale.
 * Dynamically supports any DPR (1, 1.5, 2, 2.625, 3, 4+) without collapsing
 * mobile portrait viewports to sub-pixel micro-buffers.
 */
export function resolveEffectivePixelRatio(params: {
  devicePixelRatio: number;
  renderScale: number;
  maxDpr: number;
  isMobileOrTablet: boolean;
  isSoftwareGl: boolean;
}): number {
  if (params.isSoftwareGl) return 1.0;
  const safeDpr =
    Number.isFinite(params.devicePixelRatio) && params.devicePixelRatio > 0
      ? params.devicePixelRatio
      : 1;
  const safeScale =
    Number.isFinite(params.renderScale) && params.renderScale > 0
      ? Math.max(0.5, Math.min(1.0, params.renderScale))
      : 1.0;
  const safeMaxDpr =
    Number.isFinite(params.maxDpr) && params.maxDpr >= 1 ? params.maxDpr : 2.0;

  const clampedDeviceDpr = Math.min(safeDpr, safeMaxDpr);
  const minEffectiveFloor =
    params.isMobileOrTablet && safeDpr >= 1.5
      ? 1.0
      : Math.min(safeDpr, 0.75);

  const rawEffective = clampedDeviceDpr * safeScale;
  const clamped = Math.max(
    minEffectiveFloor,
    Math.min(safeMaxDpr, Math.min(2.5, rawEffective)),
  );
  return Math.round(clamped * 1000) / 1000;
}

/**
 * Authoritative single-path synchronization of CSS size, effective pixel ratio,
 * internal WebGL drawing buffer size, camera aspect/projection, and viewport/scissor reset.
 */
export function applyAuthoritativeRendererViewport(params: {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio: number;
  effectivePixelRatio: number;
  forceApply?: boolean;
}): RenderViewportSyncResult {
  const { renderer, camera } = params;
  const cssWidth = Math.max(1, Math.round(params.cssWidth));
  const cssHeight = Math.max(1, Math.round(params.cssHeight));
  const effectivePixelRatio =
    Number.isFinite(params.effectivePixelRatio) && params.effectivePixelRatio > 0
      ? params.effectivePixelRatio
      : 1;
  const aspect = cssWidth / cssHeight;
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;

  const gl = renderer.getContext?.();
  const canvas = renderer.domElement;
  ensureMainWebGLCanvasStyle(canvas);

  renderer.getSize(_rendererSizeTmp);
  const currentPr = renderer.getPixelRatio();
  const expectedInternalW = Math.max(1, Math.floor(cssWidth * effectivePixelRatio));
  const expectedInternalH = Math.max(1, Math.floor(cssHeight * effectivePixelRatio));

  const needsResize =
    Boolean(params.forceApply) ||
    Math.round(_rendererSizeTmp.x) !== cssWidth ||
    Math.round(_rendererSizeTmp.y) !== cssHeight ||
    Math.abs(currentPr - effectivePixelRatio) >= 0.001 ||
    canvas.width !== expectedInternalW ||
    canvas.height !== expectedInternalH ||
    !gl ||
    gl.drawingBufferWidth <= 0 ||
    gl.drawingBufferHeight <= 0 ||
    Math.abs((camera.aspect || 0) - safeAspect) >= 0.0005;

  if (needsResize) {
    if (Math.abs(camera.aspect - safeAspect) >= 0.0001) {
      camera.aspect = safeAspect;
      camera.updateProjectionMatrix();
    }
    renderer.setPixelRatio(effectivePixelRatio);
    renderer.setSize(cssWidth, cssHeight, false);
    ensureMainWebGLCanvasStyle(canvas);
  }

  // Always guarantee clean default presentation viewport & scissor bounds
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, cssWidth, cssHeight);

  renderer.getSize(_rendererSizeTmp);
  const dbW = gl ? gl.drawingBufferWidth || 0 : canvas.width;
  const dbH = gl ? gl.drawingBufferHeight || 0 : canvas.height;

  return {
    cssWidth,
    cssHeight,
    devicePixelRatio: params.devicePixelRatio,
    effectivePixelRatio: renderer.getPixelRatio(),
    internalWidth: canvas.width,
    internalHeight: canvas.height,
    drawingBufferWidth: dbW,
    drawingBufferHeight: dbH,
    rendererWidth: Math.round(_rendererSizeTmp.x),
    rendererHeight: Math.round(_rendererSizeTmp.y),
    cameraAspect: camera.aspect,
    changed: needsResize,
  };
}

export function resetRendererPresentationState(
  renderer: THREE.WebGLRenderer,
  cssWidth: number,
  cssHeight: number,
): void {
  const w = Math.max(1, Math.round(cssWidth));
  const h = Math.max(1, Math.round(cssHeight));
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, w, h);
}

export function readViewportScissorSnapshot(
  renderer: THREE.WebGLRenderer | null | undefined,
): ViewportScissorSnapshot {
  if (!renderer) {
    return {
      viewport: [0, 0, 0, 0],
      scissor: [0, 0, 0, 0],
      scissorTest: false,
    };
  }
  renderer.getViewport(_viewportTmp);
  renderer.getScissor(_scissorTmp);
  return {
    viewport: [
      Math.round(_viewportTmp.x),
      Math.round(_viewportTmp.y),
      Math.round(_viewportTmp.z),
      Math.round(_viewportTmp.w),
    ],
    scissor: [
      Math.round(_scissorTmp.x),
      Math.round(_scissorTmp.y),
      Math.round(_scissorTmp.z),
      Math.round(_scissorTmp.w),
    ],
    scissorTest: renderer.getScissorTest(),
  };
}

function parseRgbaAlpha(colorStr: string): number {
  if (!colorStr || colorStr === 'transparent') return 0;
  const rgbaMatch = colorStr.match(/rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
  if (!rgbaMatch) return 1;
  if (rgbaMatch[1] === undefined) return 1;
  const parsed = Number.parseFloat(rgbaMatch[1]);
  return Number.isFinite(parsed) ? parsed : 1;
}

/**
 * Inspects strictly the provided main WebGL canvas element in the DOM
 * (never confusing minimap/map/2D canvases) and checks whether an opaque
 * non-transparent layer is occluding the center of the viewport.
 */
export function inspectMainWebGLCanvasDom(
  canvas: HTMLCanvasElement | null | undefined,
): CanvasDomInspection {
  if (!canvas || typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      connected: Boolean(canvas?.isConnected),
      visible: false,
      rectWidth: 0,
      rectHeight: 0,
      computedDisplay: 'none',
      computedVisibility: 'hidden',
      computedOpacity: 0,
      zIndex: 'auto',
      occludedBy: null,
    };
  }

  const connected = Boolean(canvas.isConnected);
  const rect =
    typeof canvas.getBoundingClientRect === 'function'
      ? canvas.getBoundingClientRect()
      : { left: 0, top: 0, width: canvas.clientWidth || 0, height: canvas.clientHeight || 0 };
  const style =
    typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(canvas)
      : null;

  const computedDisplay = style?.display || canvas.style.display || 'block';
  const computedVisibility = style?.visibility || canvas.style.visibility || 'visible';
  const rawOpacity = style?.opacity ?? canvas.style.opacity ?? '1';
  const computedOpacity = Number.isFinite(Number.parseFloat(rawOpacity))
    ? Number.parseFloat(rawOpacity)
    : 1;
  const zIndex = style?.zIndex || canvas.style.zIndex || 'auto';

  let occludedBy: string | null = null;
  if (
    connected &&
    rect.width >= 4 &&
    rect.height >= 4 &&
    typeof document.elementsFromPoint === 'function'
  ) {
    const cx = Math.max(1, Math.floor(rect.left + rect.width * 0.5));
    const cy = Math.max(1, Math.floor(rect.top + rect.height * 0.5));
    const stack = document.elementsFromPoint(cx, cy);
    for (const el of stack) {
      if (el === canvas) break;
      const htmlEl = el as HTMLElement;
      if (
        !htmlEl ||
        (typeof HTMLElement !== 'undefined' && !(htmlEl instanceof HTMLElement)) ||
        typeof htmlEl.getBoundingClientRect !== 'function'
      ) {
        continue;
      }
      const elStyle = window.getComputedStyle(htmlEl);
      if (elStyle.display === 'none' || elStyle.visibility === 'hidden') continue;
      if (Number.parseFloat(elStyle.opacity || '1') <= 0.05) continue;

      const elRect = htmlEl.getBoundingClientRect();
      const coversMostOfCanvas =
        elRect.width >= rect.width * 0.85 && elRect.height >= rect.height * 0.85;
      if (!coversMostOfCanvas) continue;

      const bgAlpha = parseRgbaAlpha(elStyle.backgroundColor);
      const hasOpaqueFill = bgAlpha >= 0.65 && Number.parseFloat(elStyle.opacity || '1') >= 0.7;
      if (hasOpaqueFill) {
        const testId = typeof htmlEl.getAttribute === 'function' ? htmlEl.getAttribute('data-testid') : null;
        occludedBy = testId
          ? `${htmlEl.tagName.toLowerCase()}[data-testid="${testId}"]`
          : htmlEl.id
            ? `${htmlEl.tagName.toLowerCase()}#${htmlEl.id}`
            : htmlEl.tagName.toLowerCase();
        break;
      }
    }
  }

  const visible =
    connected &&
    rect.width >= 1 &&
    rect.height >= 1 &&
    computedDisplay !== 'none' &&
    computedVisibility !== 'hidden' &&
    computedOpacity > 0.05 &&
    occludedBy === null;

  return {
    connected,
    visible,
    rectWidth: Math.round(rect.width),
    rectHeight: Math.round(rect.height),
    computedDisplay,
    computedVisibility,
    computedOpacity: Math.round(computedOpacity * 100) / 100,
    zIndex,
    occludedBy,
  };
}
