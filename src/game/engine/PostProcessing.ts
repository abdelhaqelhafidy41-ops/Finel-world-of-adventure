import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import type {
  AntiAliasingMode,
  ConcreteQualityTier,
  PostProcessingTier,
} from './GraphicsQualityManager';
import {
  MotionBlurController,
  MotionBlurShader,
  type MotionBlurUpdateInput,
} from './MotionBlur';
import {
  drainWebGLErrors,
  formatWebGLError,
  probeWebGLRenderCapabilities,
  verifyActiveFramebufferComplete,
} from './WebGLCapabilityProber';
import { resetRendererPresentationState } from './RenderViewportSync';

export interface PostProcessingRuntimeStatus {
  active: boolean;
  bypassed: boolean;
  runtimeBypassed: boolean;
  bypassReason: string | null;
  postTier: PostProcessingTier;
  aaMode: AntiAliasingMode;
  fboType: 'HalfFloat' | 'Direct';
  samples: number;
  targetWidth: number;
  targetHeight: number;
}

/**
 * Configurable GPU post-processing pipeline supporting:
 * - Direct bypass (`renderer.render`) when postProcessing === 'off' and antiAliasing !== 'fxaa',
 *   or when the device WebGL driver cannot safely render to HDR HalfFloat / MSAA FBOs.
 * - Half/quarter-res HDR UnrealBloomPass
 * - OutputPass (ACESFilmic tone mapping + SRGB conversion)
 * - Optional FXAA pass or clamped MSAA render target when composer is complete and verified
 */
export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;

  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private motionBlurPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private readonly motionBlur = new MotionBlurController();

  private postTier: PostProcessingTier = 'high';
  private aaMode: AntiAliasingMode = 'fxaa';
  private width: number;
  private height: number;
  private pixelRatio = 1;
  private activeSamples = 0;

  private runtimeBypassed = false;
  private bypassReason: string | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio = 1,
    postTier: PostProcessingTier = 'high',
    aaMode: AntiAliasingMode = 'fxaa',
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;
    this.postTier = postTier;
    this.aaMode = aaMode;

    // Only allocate HDR offscreen FBOs & bloom mip chains if post-processing or FXAA is actually enabled
    // and the device WebGL context passes HalfFloat + FBO completeness probing.
    if (!this.isBypassed()) {
      this.initComposer();
    }
  }

  private resolveSafeSamples(aaMode: AntiAliasingMode): number {
    if (aaMode !== 'msaa') return 0;
    const caps = probeWebGLRenderCapabilities(this.renderer);
    if (!caps.msaaHalfFloatSupported || caps.msaaHalfFloatSamples < 2) {
      return 0;
    }
    return caps.msaaHalfFloatSamples;
  }

  private checkCapabilitiesForComposer(): { ok: boolean; reason: string | null } {
    const caps = probeWebGLRenderCapabilities(this.renderer);
    if (!caps.halfFloatRenderable) {
      return {
        ok: false,
        reason:
          'Half-float render targets unsupported on GPU (missing EXT_color_buffer_float/half_float or incomplete FBO)',
      };
    }
    if (this.postTier !== 'off' && !caps.halfFloatLinearFiltering) {
      return {
        ok: false,
        reason: 'Half-float linear texture filtering unsupported for UnrealBloomPass',
      };
    }
    return { ok: true, reason: null };
  }

  private verifyRenderTargetAttachment(rt: THREE.WebGLRenderTarget): boolean {
    const gl = this.renderer.getContext?.();
    if (!gl) return false;
    const prevTarget = this.renderer.getRenderTarget();
    try {
      drainWebGLErrors(gl);
      this.renderer.setRenderTarget(rt);
      const { complete, status } = verifyActiveFramebufferComplete(gl);
      const errs = drainWebGLErrors(gl);
      if (!complete || errs.length > 0) {
        const errText =
          errs.length > 0
            ? errs.map((e) => formatWebGLError(e)).join(', ')
            : `FBO status 0x${status.toString(16)}`;
        this.bypassReason = `Offscreen render target incomplete (${errText})`;
        return false;
      }
      return true;
    } catch (err) {
      this.bypassReason = err instanceof Error ? err.message : String(err);
      drainWebGLErrors(gl);
      return false;
    } finally {
      this.renderer.setRenderTarget(prevTarget);
    }
  }

  private triggerRuntimeBypass(reason: string): void {
    this.runtimeBypassed = true;
    this.bypassReason = reason;
    this.activeSamples = 0;
    const gl = this.renderer.getContext?.();
    try {
      resetRendererPresentationState(this.renderer, this.width, this.height);
    } catch {
      // ignore
    }
    this.disposeComposer();
    drainWebGLErrors(gl);
    console.warn(`[PostProcessingPipeline] Bypassed safely to direct render: ${reason}`);
  }

  public simulateFramebufferFailure(
    reason = 'Simulated incomplete framebuffer (GL_FRAMEBUFFER_INCOMPLETE_ATTACHMENT)',
  ): void {
    this.triggerRuntimeBypass(reason);
  }

  private initComposer(): void {
    if (this.composer || this.runtimeBypassed) return;

    const capCheck = this.checkCapabilitiesForComposer();
    if (!capCheck.ok) {
      this.triggerRuntimeBypass(capCheck.reason || 'Unsupported FBO configuration');
      return;
    }

    const gl = this.renderer.getContext?.();
    try {
      drainWebGLErrors(gl);
      this.activeSamples = this.resolveSafeSamples(this.aaMode);
      this.renderTarget = this.createRenderTarget(
        this.width,
        this.height,
        this.pixelRatio,
        this.activeSamples,
      );
      this.composer = new EffectComposer(this.renderer, this.renderTarget);
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(this.width, this.height);

      this.renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(this.renderPass);

      const halfW = Math.max(1, Math.floor(this.width * 0.5));
      const halfH = Math.max(1, Math.floor(this.height * 0.5));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(halfW, halfH),
        0.22,
        0.42,
        0.9,
      );
      this.composer.addPass(this.bloomPass);

      this.motionBlurPass = new ShaderPass(MotionBlurShader);
      this.motionBlurPass.enabled = false;
      this.composer.addPass(this.motionBlurPass);

      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);

      this.fxaaPass = new ShaderPass(FXAAShader);
      this.composer.addPass(this.fxaaPass);

      this.syncPassStates();
      this.updateBloomResolution();
      this.updateFxaaResolution();

      // Probe both composer internal buffers right away so broken Android FBOs
      // never reach a black frame in EffectComposer.render().
      const rt1Ok = this.verifyRenderTargetAttachment(this.composer.renderTarget1);
      const rt2Ok =
        rt1Ok &&
        (!this.composer.renderTarget2 ||
          this.verifyRenderTargetAttachment(this.composer.renderTarget2));
      if (!rt1Ok || !rt2Ok) {
        this.triggerRuntimeBypass(
          this.bypassReason || 'EffectComposer renderTarget failed FBO completeness check',
        );
        return;
      }

      const initErrs = drainWebGLErrors(gl);
      if (
        initErrs.some(
          (e) =>
            e === gl.INVALID_FRAMEBUFFER_OPERATION ||
            e === gl.OUT_OF_MEMORY ||
            e === gl.INVALID_OPERATION,
        )
      ) {
        this.triggerRuntimeBypass(
          `WebGL error during composer init: ${initErrs.map(formatWebGLError).join(', ')}`,
        );
      }
    } catch (err) {
      this.triggerRuntimeBypass(err instanceof Error ? err.message : String(err));
    }
  }

  private disposeComposer(): void {
    if (!this.composer && !this.renderTarget) return;
    try {
      this.bloomPass?.dispose();
    } catch {
      // ignore
    }
    try {
      this.motionBlurPass?.dispose();
    } catch {
      // ignore
    }
    try {
      this.outputPass?.dispose();
    } catch {
      // ignore
    }
    try {
      this.fxaaPass?.dispose();
    } catch {
      // ignore
    }
    try {
      this.composer?.dispose();
    } catch {
      // ignore
    }
    try {
      this.renderTarget?.dispose();
    } catch {
      // ignore
    }
    this.composer = null;
    this.renderTarget = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.motionBlurPass = null;
    this.outputPass = null;
    this.fxaaPass = null;
    this.motionBlur.reset();
  }

  private createRenderTarget(
    width: number,
    height: number,
    pixelRatio: number,
    samples: number,
  ): THREE.WebGLRenderTarget {
    const rtW = Math.max(1, Math.floor(width * pixelRatio));
    const rtH = Math.max(1, Math.floor(height * pixelRatio));
    return new THREE.WebGLRenderTarget(rtW, rtH, {
      type: THREE.HalfFloatType,
      samples,
    });
  }

  public isBypassed(): boolean {
    return this.runtimeBypassed || (this.postTier === 'off' && this.aaMode !== 'fxaa');
  }

  public isRuntimeBypassed(): boolean {
    return this.runtimeBypassed;
  }

  public getBypassReason(): string | null {
    return this.bypassReason;
  }

  public hasAllocatedTargets(): boolean {
    return this.composer !== null;
  }

  public getRuntimeStatus(): PostProcessingRuntimeStatus {
    const bypassed = this.isBypassed() || !this.composer;
    const rt = this.composer?.renderTarget1 ?? this.renderTarget;
    return {
      active: !bypassed,
      bypassed,
      runtimeBypassed: this.runtimeBypassed,
      bypassReason: this.bypassReason,
      postTier: this.postTier,
      aaMode: this.aaMode,
      fboType: bypassed ? 'Direct' : 'HalfFloat',
      samples: bypassed ? 0 : this.activeSamples,
      targetWidth: bypassed || !rt ? 0 : rt.width,
      targetHeight: bypassed || !rt ? 0 : rt.height,
    };
  }

  public setMode(postTier: PostProcessingTier, aaMode: AntiAliasingMode): void {
    const nextSamples = this.resolveSafeSamples(aaMode);
    const samplesChanged = this.activeSamples !== nextSamples;
    this.postTier = postTier;
    this.aaMode = aaMode;

    if (this.runtimeBypassed) {
      return;
    }

    if (this.isBypassed()) {
      // Release GPU offscreen render targets immediately to save VRAM on low-end Android
      this.activeSamples = 0;
      this.disposeComposer();
      return;
    }

    if (!this.composer) {
      this.initComposer();
      return;
    }

    if (samplesChanged) {
      try {
        const nextRt = this.createRenderTarget(
          this.width,
          this.height,
          this.pixelRatio,
          nextSamples,
        );
        if (!this.verifyRenderTargetAttachment(nextRt)) {
          nextRt.dispose();
          this.triggerRuntimeBypass(
            this.bypassReason || 'Updated render target failed FBO completeness check',
          );
          return;
        }
        this.activeSamples = nextSamples;
        this.composer.reset(nextRt);
        this.renderTarget?.dispose();
        this.renderTarget = nextRt;
      } catch (err) {
        this.triggerRuntimeBypass(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    this.syncPassStates();
    this.updateBloomResolution();
    this.updateFxaaResolution();
  }

  public setMotionBlurTier(
    effectiveTier: ConcreteQualityTier,
    hardwareAllowsUltra: boolean,
  ): void {
    const cfg = this.motionBlur.setTier(effectiveTier, hardwareAllowsUltra);
    if (this.motionBlurPass && !cfg.enabled) {
      this.motionBlurPass.enabled = false;
    }
  }

  public isMotionBlurActive(): boolean {
    return Boolean(this.motionBlurPass?.enabled && this.motionBlur.isActiveOnLastFrame());
  }

  private syncPassStates(): void {
    if (this.bloomPass) this.bloomPass.enabled = this.postTier !== 'off';
    if (this.motionBlurPass && !this.motionBlur.getConfig().enabled) {
      this.motionBlurPass.enabled = false;
    }
    if (this.fxaaPass) this.fxaaPass.enabled = this.aaMode === 'fxaa';
    if (this.outputPass) this.outputPass.enabled = true;
  }

  private updateBloomResolution(): void {
    if (!this.bloomPass) return;
    const factor = this.postTier === 'low' ? 0.25 : 0.5;
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(this.width * factor)),
      Math.max(1, Math.floor(this.height * factor)),
    );
  }

  private updateFxaaResolution(): void {
    if (!this.fxaaPass) return;
    const invW = 1 / Math.max(1, this.width * this.pixelRatio);
    const invH = 1 / Math.max(1, this.height * this.pixelRatio);
    const resUniform = this.fxaaPass.material?.uniforms?.['resolution'];
    if (resUniform?.value) {
      resUniform.value.set(invW, invH);
    }
  }

  public update(
    nightFactor: number,
    lightningFlash: number,
    motionInput?: MotionBlurUpdateInput,
  ): void {
    if (this.runtimeBypassed) return;
    if (this.bloomPass && this.bloomPass.enabled) {
      const tierScale =
        this.postTier === 'low' ? 0.72 : this.postTier === 'medium' ? 0.88 : 1.0;
      this.bloomPass.strength =
        (0.2 + nightFactor * 0.12 + lightningFlash * 0.24) * tierScale;
      this.bloomPass.threshold = THREE.MathUtils.lerp(0.92, 0.82, nightFactor);
    }
    if (this.motionBlurPass) {
      if (motionInput) {
        this.motionBlurPass.enabled = this.motionBlur.updatePassUniforms(
          this.motionBlurPass.material.uniforms,
          motionInput,
        );
      } else {
        this.motionBlur.reset();
        this.motionBlurPass.enabled = false;
      }
    }
  }

  public render(): void {
    if (this.isBypassed() || !this.composer) {
      resetRendererPresentationState(this.renderer, this.width, this.height);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const expectedRtW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const expectedRtH = Math.max(1, Math.floor(this.height * this.pixelRatio));
    if (
      !this.composer.renderTarget1 ||
      this.composer.renderTarget1.width !== expectedRtW ||
      this.composer.renderTarget1.height !== expectedRtH
    ) {
      this.setSize(this.width, this.height, this.pixelRatio);
      if (this.isBypassed() || !this.composer) {
        resetRendererPresentationState(this.renderer, this.width, this.height);
        this.renderer.render(this.scene, this.camera);
        return;
      }
    }

    const gl = this.renderer.getContext?.();
    drainWebGLErrors(gl);

    try {
      this.renderer.setScissorTest(false);
      this.composer.render();
      this.renderer.setRenderTarget(null);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, this.width, this.height);

      const postErrors = drainWebGLErrors(gl);
      const hasFatalFboError = postErrors.some(
        (e) =>
          e === 0x0506 || // GL_INVALID_FRAMEBUFFER_OPERATION
          e === 0x0505, // GL_OUT_OF_MEMORY
      );
      if (hasFatalFboError) {
        this.triggerRuntimeBypass(
          `Post-processing draw failed (${postErrors.map(formatWebGLError).join(', ')})`,
        );
        resetRendererPresentationState(this.renderer, this.width, this.height);
        this.renderer.render(this.scene, this.camera);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.triggerRuntimeBypass(`Post-processing exception (${msg})`);
      resetRendererPresentationState(this.renderer, this.width, this.height);
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.pixelRatio =
      Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
    if (!this.composer || this.runtimeBypassed) return;
    try {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(this.width, this.height);
      this.updateBloomResolution();
      this.updateFxaaResolution();
      const rt1Ok =
        !this.composer.renderTarget1 ||
        this.verifyRenderTargetAttachment(this.composer.renderTarget1);
      const rt2Ok =
        rt1Ok &&
        (!this.composer.renderTarget2 ||
          this.verifyRenderTargetAttachment(this.composer.renderTarget2));
      if (!rt1Ok || !rt2Ok) {
        this.triggerRuntimeBypass(
          this.bypassReason || 'Resize invalidated composer render target',
        );
      }
    } catch (err) {
      this.triggerRuntimeBypass(err instanceof Error ? err.message : String(err));
    }
  }

  public dispose(): void {
    this.disposeComposer();
  }
}
