import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  applyAuthoritativeRendererViewport,
  detectRuntimePlatformLabel,
  inspectMainWebGLCanvasDom,
  measureContainerViewport,
  resetRendererPresentationState,
  resolveEffectivePixelRatio,
} from './src/game/engine/RenderViewportSync';
import {
  DEFAULT_GRAPHICS_SETTINGS,
  GraphicsQualityManager,
  type HardwareCapabilityProfile,
} from './src/game/engine/GraphicsQualityManager';
import { PostProcessingPipeline } from './src/game/engine/PostProcessing';
import { createInitialStartupDiagnostics } from './src/game/engine/StartupDiagnostics';

function makeMockRenderer(initialW = 1280, initialH = 720) {
  let cssW = initialW;
  let cssH = initialH;
  let internalW = initialW;
  let internalH = initialH;
  let dpr = 1;
  let renderTarget: unknown = { label: 'staleTarget' };
  let scissorTest = true;
  const viewport = new THREE.Vector4(0, 0, 0, 0);
  const scissor = new THREE.Vector4(0, 0, 0, 0);
  let renderCalls = 0;
  const domAttributes: Record<string, string> = {};

  const domElement = {
    width: internalW,
    height: internalH,
    clientWidth: cssW,
    clientHeight: cssH,
    isConnected: true,
    style: {
      display: 'block',
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '0',
      opacity: '1',
      visibility: 'visible',
      pointerEvents: 'auto',
      touchAction: 'none',
    } as CSSStyleDeclaration,
    setAttribute(k: string, v: string) {
      domAttributes[k] = v;
    },
    getAttribute(k: string) {
      return domAttributes[k] ?? null;
    },
    getBoundingClientRect() {
      return { width: cssW, height: cssH, left: 0, top: 0 };
    },
  } as unknown as HTMLCanvasElement;

  const gl = {
    get drawingBufferWidth() {
      return internalW;
    },
    get drawingBufferHeight() {
      return internalH;
    },
    RGBA: 6408,
    UNSIGNED_BYTE: 5121,
    TEXTURE_2D: 3553,
    TEXTURE_MIN_FILTER: 10241,
    TEXTURE_MAG_FILTER: 10240,
    LINEAR: 9729,
    COLOR_ATTACHMENT0: 36064,
    FRAMEBUFFER: 36160,
    FRAMEBUFFER_COMPLETE: 36053,
    FRAMEBUFFER_BINDING: 36006,
    TEXTURE_BINDING_2D: 32873,
    isContextLost: () => false,
    getError: () => 0,
    getExtension: () => null,
    getParameter: () => null,
    createTexture: () => ({}),
    bindTexture: () => {},
    texImage2D: () => {},
    texParameteri: () => {},
    deleteTexture: () => {},
    createFramebuffer: () => ({}),
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    deleteFramebuffer: () => {},
    checkFramebufferStatus: () => 36053,
  } as unknown as WebGLRenderingContext;

  const renderer = {
    domElement,
    info: { render: { calls: 42 } },
    capabilities: { isWebGL2: false, maxSamples: 0, maxTextureSize: 4096 },
    extensions: { get: () => false },
    getContext: () => gl,
    setPixelRatio(ratio: number) {
      dpr = ratio;
      internalW = Math.max(1, Math.floor(cssW * dpr));
      internalH = Math.max(1, Math.floor(cssH * dpr));
      (domElement as unknown as { width: number }).width = internalW;
      (domElement as unknown as { height: number }).height = internalH;
    },
    getPixelRatio: () => dpr,
    setSize(w: number, h: number) {
      cssW = w;
      cssH = h;
      (domElement as unknown as { clientWidth: number }).clientWidth = w;
      (domElement as unknown as { clientHeight: number }).clientHeight = h;
      internalW = Math.max(1, Math.floor(w * dpr));
      internalH = Math.max(1, Math.floor(h * dpr));
      (domElement as unknown as { width: number }).width = internalW;
      (domElement as unknown as { height: number }).height = internalH;
      viewport.set(0, 0, cssW, cssH);
      scissor.set(0, 0, cssW, cssH);
    },
    getSize(target: THREE.Vector2) {
      return target.set(cssW, cssH);
    },
    getDrawingBufferSize(target: THREE.Vector2) {
      return target.set(internalW, internalH);
    },
    setViewport(x: number, y: number, w: number, h: number) {
      viewport.set(x, y, w, h);
    },
    getViewport(target: THREE.Vector4) {
      return target.copy(viewport);
    },
    setScissor(x: number, y: number, w: number, h: number) {
      scissor.set(x, y, w, h);
    },
    getScissor(target: THREE.Vector4) {
      return target.copy(scissor);
    },
    setScissorTest(enable: boolean) {
      scissorTest = enable;
    },
    getScissorTest: () => scissorTest,
    setRenderTarget(target: unknown) {
      renderTarget = target;
    },
    getRenderTarget: () => renderTarget,
    getClearColor: (c: THREE.Color) => c,
    setClearColor: () => {},
    clear: () => {},
    render: () => {
      renderCalls += 1;
    },
  } as unknown as THREE.WebGLRenderer;

  return {
    renderer,
    getState: () => ({
      cssW,
      cssH,
      internalW,
      internalH,
      dpr,
      renderTarget,
      scissorTest,
      viewport: [viewport.x, viewport.y, viewport.z, viewport.w],
      scissor: [scissor.x, scissor.y, scissor.z, scissor.w],
      renderCalls,
    }),
  };
}

function testDynamicDprAcrossDevices() {
  const cases = [
    { name: 'Desktop DPR 1 (1280x720)', w: 1280, h: 720, dpr: 1, scale: 1, maxDpr: 2, mobile: false },
    { name: 'Desktop DPR 1.5 (1920x1080)', w: 1920, h: 1080, dpr: 1.5, scale: 1, maxDpr: 2, mobile: false },
    { name: 'Desktop DPR 2 (2560x1440)', w: 2560, h: 1440, dpr: 2, scale: 0.9, maxDpr: 2, mobile: false },
    { name: 'Android Portrait DPR 2.625 (412x915)', w: 412, h: 915, dpr: 2.625, scale: 0.72, maxDpr: 1.5, mobile: true },
    { name: 'Android Landscape DPR 2.625 (915x412)', w: 915, h: 412, dpr: 2.625, scale: 0.72, maxDpr: 1.5, mobile: true },
    { name: 'Mobile DPR 3 (390x844)', w: 390, h: 844, dpr: 3, scale: 0.85, maxDpr: 2, mobile: true },
    { name: 'Mobile DPR 4 (360x800)', w: 360, h: 800, dpr: 4, scale: 0.85, maxDpr: 2, mobile: true },
  ];

  for (const c of cases) {
    const mock = makeMockRenderer(c.w, c.h);
    const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1000);
    const effDpr = resolveEffectivePixelRatio({
      devicePixelRatio: c.dpr,
      renderScale: c.scale,
      maxDpr: c.maxDpr,
      isMobileOrTablet: c.mobile,
      isSoftwareGl: false,
    });
    assert.ok(effDpr >= 1.0, `${c.name}: effectivePixelRatio ${effDpr} must be >= 1.0`);

    const container = {
      clientWidth: c.w,
      clientHeight: c.h,
      getBoundingClientRect: () => ({ width: c.w, height: c.h }),
    } as unknown as HTMLElement;
    const measured = measureContainerViewport(container, c.w, c.h);

    const result = applyAuthoritativeRendererViewport({
      renderer: mock.renderer,
      camera,
      cssWidth: measured.cssWidth,
      cssHeight: measured.cssHeight,
      effectivePixelRatio: effDpr,
      devicePixelRatio: c.dpr,
    });

    assert.equal(result.cssWidth, c.w, `${c.name} cssWidth`);
    assert.equal(result.cssHeight, c.h, `${c.name} cssHeight`);
    assert.ok(
      result.drawingBufferWidth >= c.w,
      `${c.name} drawingBufferWidth (${result.drawingBufferWidth}) must be >= CSS width (${c.w})`,
    );
    assert.ok(
      result.drawingBufferHeight >= c.h,
      `${c.name} drawingBufferHeight (${result.drawingBufferHeight}) must be >= CSS height (${c.h})`,
    );
    assert.ok(
      Math.abs(result.cameraAspect - c.w / c.h) < 0.001,
      `${c.name} cameraAspect mismatch`,
    );
    assert.equal(mock.getState().scissorTest, false, `${c.name} scissorTest must be reset false`);
  }

  // Verify GraphicsQualityManager on simulated Android DPR 2.625 very-low hardware tier never drops below CSS dimensions
  const androidHardware: HardwareCapabilityProfile = {
    deviceClass: 'mobile',
    isMobileOrTablet: true,
    isSoftwareGl: false,
    gpuName: 'Adreno (TM) 610',
    hardwareTier: 0,
    logicalCores: 4,
    deviceMemoryGb: 3,
    maxTextureSize: 4096,
    maxAnisotropy: 4,
    baseDpr: 2.625,
    screenWidth: 412,
    screenHeight: 915,
  };
  const gqm = new GraphicsQualityManager(androidHardware, {
    ...DEFAULT_GRAPHICS_SETTINGS,
    preset: 'very-low',
  });
  gqm.updateViewportMetrics(2.625, 412, 915);
  const profile = gqm.getProfile();
  assert.ok(
    profile.pixelRatio >= 1.0,
    `Mobile very-low pixelRatio=${profile.pixelRatio} must be >= 1.0 (previously 0.40 caused 164x366)`,
  );
  assert.equal(profile.devicePixelRatio, 2.625);
  assert.ok(Math.floor(412 * profile.pixelRatio) >= 412);
  assert.ok(Math.floor(915 * profile.pixelRatio) >= 915);

  // Verify dynamic FPS backoff on Android also preserves >= 1.0 effective pixel ratio
  gqm.updateSettings({ preset: 'auto', graphicsMode: 'performance', renderScale: 'auto' });
  for (let i = 0; i < 6; i++) {
    gqm.evaluateDynamicFps(4.0, (i + 1) * 5, 18, true);
  }
  const steppedProfile = gqm.getProfile();
  assert.ok(
    steppedProfile.pixelRatio >= 1.0,
    `Stepped-down Android pixelRatio=${steppedProfile.pixelRatio} must never drop below 1.0`,
  );

  console.log('[RenderTest A-C] PASS: Dynamic DPR & Android 412x915 @ 2.625 buffer sizing verified', {
    mobileVeryLowEffDpr: profile.pixelRatio,
    steppedDownEffDpr: steppedProfile.pixelRatio,
    internalW: Math.floor(412 * profile.pixelRatio),
    internalH: Math.floor(915 * profile.pixelRatio),
  });
}

function testZeroAndFallbackViewportBounds() {
  const mock = makeMockRenderer(0, 0);
  const container = {
    clientWidth: 0,
    clientHeight: 0,
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
  } as unknown as HTMLElement;
  const metrics = measureContainerViewport(container, 412, 915);
  assert.equal(metrics.cssWidth, 412);
  assert.equal(metrics.cssHeight, 915);
  assert.equal(metrics.source, 'orientation-fallback');

  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1000);
  const res = applyAuthoritativeRendererViewport({
    renderer: mock.renderer,
    camera,
    cssWidth: metrics.cssWidth,
    cssHeight: metrics.cssHeight,
    effectivePixelRatio: 1.5,
    devicePixelRatio: 2.625,
  });
  assert.ok(res.drawingBufferWidth > 0 && res.drawingBufferHeight > 0);
  console.log('[RenderTest D] PASS: Zero container bounds safely fall back to non-zero viewport');
}

function testPostProcessingFallbackAndPresentationReset() {
  const mock = makeMockRenderer(1280, 720);
  mock.renderer.setPixelRatio(1);
  mock.renderer.setSize(1280, 720);

  // Enable WebGL2 half-float FBO support first so composer initializes cleanly,
  // then inject simulated FBO failure and verify automatic direct-render fallback
  (mock.renderer.capabilities as { isWebGL2: boolean; maxSamples: number }).isWebGL2 = true;
  (mock.renderer.extensions as { get: (name: string) => boolean }).get = () => true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 1280 / 720, 0.1, 1000);
  const pipeline = new PostProcessingPipeline(mock.renderer, scene, camera, 1280, 720);
  pipeline.setMode('high', 'fxaa');

  pipeline.simulateFramebufferFailure('Simulated Android incomplete FBO (0x8CD6)');
  pipeline.render();

  const status = pipeline.getRuntimeStatus();
  assert.equal(status.active, false);
  assert.equal(status.bypassed, true);
  assert.equal(status.runtimeBypassed, true);
  assert.ok(status.bypassReason?.includes('0x8CD6'));

  assert.equal(mock.getState().renderTarget, null);
  assert.equal(mock.getState().scissorTest, false);
  assert.deepEqual(mock.getState().viewport, [0, 0, 1280, 720]);
  assert.equal(mock.getState().renderCalls, 1, 'Bypassed pipeline.render() must draw directly once');

  pipeline.dispose();
  console.log('[RenderTest E-F] PASS: PostProcessing FBO failure auto-fallback & screen state reset verified');
}

function testDomVisibilityInspection() {
  const mainCanvas = {
    isConnected: true,
    style: { display: 'block', visibility: 'visible', opacity: '1', zIndex: '0' },
    getBoundingClientRect: () => ({ width: 412, height: 915, left: 0, top: 0 }),
  } as unknown as HTMLCanvasElement;
  const transparentOverlay = {
    tagName: 'DIV',
    id: 'hud-root',
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 412, height: 915, left: 0, top: 0 }),
  };
  const opaqueBlocker = {
    tagName: 'DIV',
    id: 'black-curtain',
    getAttribute: () => null,
    getBoundingClientRect: () => ({ width: 412, height: 915, left: 0, top: 0 }),
  };

  const origDoc = (globalThis as { document?: unknown }).document;
  const origWin = (globalThis as { window?: unknown }).window;

  try {
    (globalThis as { window?: unknown }).window = {
      getComputedStyle: (el: unknown) => {
        if (el === mainCanvas) {
          return { display: 'block', visibility: 'visible', opacity: '1', zIndex: '0' };
        }
        if (el === transparentOverlay) {
          return { display: 'block', visibility: 'visible', opacity: '1', backgroundColor: 'rgba(0, 0, 0, 0)' };
        }
        return { display: 'block', visibility: 'visible', opacity: '1', backgroundColor: 'rgb(0, 0, 0)' };
      },
    };
    (globalThis as { document?: unknown }).document = {
      elementsFromPoint: () => [transparentOverlay, mainCanvas],
    };

    const unoccluded = inspectMainWebGLCanvasDom(mainCanvas);
    assert.equal(unoccluded.connected, true);
    assert.equal(unoccluded.visible, true);
    assert.equal(unoccluded.occludedBy, null);

    (globalThis as { document?: unknown }).document = {
      elementsFromPoint: () => [opaqueBlocker, mainCanvas],
    };
    const occluded = inspectMainWebGLCanvasDom(mainCanvas);
    assert.equal(occluded.connected, true);
    assert.equal(occluded.visible, false);
    assert.equal(occluded.occludedBy, 'div#black-curtain');
  } finally {
    (globalThis as { document?: unknown }).document = origDoc;
    (globalThis as { window?: unknown }).window = origWin;
  }
  console.log('[RenderTest G] PASS: DOM elementsFromPoint main canvas visibility & occlusion check verified');
}

function testSourceArchitectureAndPlatformBridges() {
  const root = process.cwd();
  const gameEngineSrc = fs.readFileSync(path.join(root, 'src/game/engine/GameEngine.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const connBannerSrc = fs.readFileSync(
    path.join(root, 'src/components/multiplayer/ConnectionStatusBanner.tsx'),
    'utf8',
  );
  const mainActivitySrc = fs.readFileSync(
    path.join(root, 'android/app/src/main/java/com/worldofadventure/game/MainActivity.java'),
    'utf8',
  );
  const electronMainSrc = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
  const diagOverlaySrc = fs.readFileSync(
    path.join(root, 'src/components/StartupDiagnosticsOverlay.tsx'),
    'utf8',
  );

  assert.ok(
    !gameEngineSrc.includes('WEBGL_lose_context'),
    'Must not manually trigger throwaway WEBGL_lose_context in GameEngine',
  );
  assert.ok(
    gameEngineSrc.includes('webglContextsCreatedCount += 1'),
    'Must track single WebGL context creation',
  );
  assert.ok(
    gameEngineSrc.includes('alpha: false'),
    'WebGLRenderer must explicitly specify alpha: false for mobile WebView stability',
  );
  assert.ok(
    gameEngineSrc.includes('ResizeObserver'),
    'GameEngine must observe container and canvas resizes via ResizeObserver',
  );
  assert.ok(
    gameEngineSrc.includes('__onAndroidViewportChanged'),
    'GameEngine must listen to native Android viewport updates',
  );
  assert.ok(
    gameEngineSrc.includes('woa-viewport-sync'),
    'GameEngine must listen to Electron/Web woa-viewport-sync events',
  );
  assert.ok(
    gameEngineSrc.includes('isDeveloperToolsEnabled()'),
    'Diagnostic modes A-D must remain strictly gated behind isDeveloperToolsEnabled()',
  );

  const appPlayingIdx = appSrc.indexOf('optional-content-loading-banner');
  const appPlayingSnippet = appSrc.slice(appPlayingIdx - 80, appPlayingIdx + 260);
  assert.ok(!appPlayingSnippet.includes('backdrop-blur'), 'Active playing optional banner must not use backdrop-blur over WebGL');
  const inviteIdx = appSrc.indexOf('mp-invite-notification');
  assert.ok(!appSrc.slice(inviteIdx - 80, inviteIdx + 240).includes('backdrop-blur'), 'Invite toast must not use backdrop-blur over WebGL');
  assert.ok(
    connBannerSrc.includes("variant === 'hud' ? '' : 'backdrop-blur-md '"),
    'ConnectionStatusBanner must disable backdrop-blur when mounted over gameplay HUD',
  );

  assert.ok(mainActivitySrc.includes('View.LAYER_TYPE_HARDWARE'), 'Android MainActivity must force WebView hardware layer');
  assert.ok(mainActivitySrc.includes('notifyWebViewportChanged'), 'Android MainActivity must notify JS on layout/insets/resume/config/focus');
  assert.ok(electronMainSrc.includes('notifyRendererViewportSync'), 'Electron main.cjs must notify renderer on resize/fullscreen/maximize/focus');
  assert.ok(diagOverlaySrc.includes('showDevRenderModeControls'), 'Diagnostics overlay must gate diagnostic render mode buttons');

  const initSnap = createInitialStartupDiagnostics('vanilla', true);
  assert.equal(initSnap.renderDiagMode, 'A');
  assert.equal(initSnap.contextsCreated, 0);
  assert.equal(typeof detectRuntimePlatformLabel(), 'string');

  console.log('[RenderTest H-I] PASS: Single WebGL context, dev-only mode gating, zero gameplay backdrop-blur, and Android/Electron hooks verified');
}

function main() {
  testDynamicDprAcrossDevices();
  testZeroAndFallbackViewportBounds();
  testPostProcessingFallbackAndPresentationReset();
  testDomVisibilityInspection();
  testSourceArchitectureAndPlatformBridges();
  console.log('ALL RENDER PIPELINE VERIFICATIONS PASSED!');
}

main();
