import * as THREE from 'three';

export interface WebGLRenderCapabilities {
  isWebGL2: boolean;
  hasExtColorBufferFloat: boolean;
  hasExtColorBufferHalfFloat: boolean;
  halfFloatRenderable: boolean;
  halfFloatLinearFiltering: boolean;
  halfFloatMipmapSupported: boolean;
  unsignedByteFboSupported: boolean;
  maxSamples: number;
  msaaHalfFloatSupported: boolean;
  msaaHalfFloatSamples: number;
  msaaUnsignedByteSupported: boolean;
  msaaUnsignedByteSamples: number;
}

const capabilityCache = new WeakMap<
  WebGLRenderingContext | WebGL2RenderingContext,
  WebGLRenderCapabilities
>();

export function drainWebGLErrors(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined,
  maxIterations = 16,
): number[] {
  if (!gl || typeof gl.getError !== 'function') return [];
  const errors: number[] = [];
  for (let i = 0; i < maxIterations; i++) {
    const err = gl.getError();
    if (!err || err === gl.NO_ERROR) break;
    errors.push(err);
  }
  return errors;
}

export function formatWebGLError(code: number): string {
  switch (code) {
    case 0x0500:
      return 'GL_INVALID_ENUM (0x500)';
    case 0x0501:
      return 'GL_INVALID_VALUE (0x501)';
    case 0x0502:
      return 'GL_INVALID_OPERATION (0x502)';
    case 0x0505:
      return 'GL_OUT_OF_MEMORY (0x505)';
    case 0x0506:
      return 'GL_INVALID_FRAMEBUFFER_OPERATION (0x506)';
    case 0x9242:
      return 'GL_CONTEXT_LOST_WEBGL (0x9242)';
    default:
      return `GL_ERROR (0x${code.toString(16)})`;
  }
}

export function verifyActiveFramebufferComplete(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined,
): { complete: boolean; status: number } {
  if (!gl || typeof gl.checkFramebufferStatus !== 'function') {
    return { complete: true, status: 0x8cd5 };
  }
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  return {
    complete: status === gl.FRAMEBUFFER_COMPLETE,
    status,
  };
}

function isWebGL2Context(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
): gl is WebGL2RenderingContext {
  return typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
}

function probeTextureFbo(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  internalFormat: number,
  format: number,
  type: number,
  testMipmap: boolean,
): { fboComplete: boolean; mipmapOk: boolean } {
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const prevTex = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;

  const fb = gl.createFramebuffer();
  const tex = gl.createTexture();
  if (!fb || !tex) {
    if (fb) gl.deleteFramebuffer(fb);
    if (tex) gl.deleteTexture(tex);
    return { fboComplete: false, mipmapOk: false };
  }

  let fboComplete = false;
  let mipmapOk = false;

  try {
    drainWebGLErrors(gl);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

    const allocErrs = drainWebGLErrors(gl);
    if (allocErrs.length === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      const fboErrs = drainWebGLErrors(gl);
      fboComplete = status === gl.FRAMEBUFFER_COMPLETE && fboErrs.length === 0;

      if (fboComplete && testMipmap) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        const mipErrs = drainWebGLErrors(gl);
        mipmapOk = mipErrs.length === 0;
      }
    }
  } catch {
    fboComplete = false;
    mipmapOk = false;
    drainWebGLErrors(gl);
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    gl.bindTexture(gl.TEXTURE_2D, prevTex);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
  }

  return { fboComplete, mipmapOk };
}

function probeMultisampleRenderbufferFbo(
  gl: WebGL2RenderingContext,
  internalFormat: number,
  samples: number,
): boolean {
  if (samples <= 0) return false;
  const prevFb = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const prevRb = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null;

  const fb = gl.createFramebuffer();
  const rb = gl.createRenderbuffer();
  if (!fb || !rb) {
    if (fb) gl.deleteFramebuffer(fb);
    if (rb) gl.deleteRenderbuffer(rb);
    return false;
  }

  let complete = false;
  try {
    drainWebGLErrors(gl);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internalFormat, 4, 4);
    const rbErrs = drainWebGLErrors(gl);
    if (rbErrs.length === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.RENDERBUFFER,
        rb,
      );
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      const fbErrs = drainWebGLErrors(gl);
      complete = status === gl.FRAMEBUFFER_COMPLETE && fbErrs.length === 0;
    }
  } catch {
    complete = false;
    drainWebGLErrors(gl);
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, prevRb);
    gl.deleteFramebuffer(fb);
    gl.deleteRenderbuffer(rb);
  }

  return complete;
}

export function probeWebGLRenderCapabilities(
  renderer: THREE.WebGLRenderer,
): WebGLRenderCapabilities {
  const gl = renderer.getContext?.();
  if (!gl) {
    return {
      isWebGL2: false,
      hasExtColorBufferFloat: false,
      hasExtColorBufferHalfFloat: false,
      halfFloatRenderable: false,
      halfFloatLinearFiltering: false,
      halfFloatMipmapSupported: false,
      unsignedByteFboSupported: false,
      maxSamples: 0,
      msaaHalfFloatSupported: false,
      msaaHalfFloatSamples: 0,
      msaaUnsignedByteSupported: false,
      msaaUnsignedByteSamples: 0,
    };
  }

  const cached = capabilityCache.get(gl);
  if (cached) {
    return cached;
  }

  const isWebGL2 = isWebGL2Context(gl);
  const hasExtColorBufferFloat = Boolean(
    renderer.extensions.get('EXT_color_buffer_float'),
  );
  const hasExtColorBufferHalfFloat = Boolean(
    renderer.extensions.get('EXT_color_buffer_half_float'),
  );
  const halfFloatLinearFiltering = isWebGL2
    ? true
    : Boolean(renderer.extensions.get('OES_texture_half_float_linear'));

  const rgba8Probe = probeTextureFbo(gl, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, false);
  const unsignedByteFboSupported = rgba8Probe.fboComplete;

  let halfFloatRenderable = false;
  let halfFloatMipmapSupported = false;
  let maxSamples = 0;
  let msaaHalfFloatSupported = false;
  let msaaHalfFloatSamples = 0;
  let msaaUnsignedByteSupported = false;
  let msaaUnsignedByteSamples = 0;

  if (isWebGL2) {
    maxSamples = Math.max(0, Number(gl.getParameter(gl.MAX_SAMPLES)) || 0);

    // WebGL2 requires EXT_color_buffer_float or EXT_color_buffer_half_float to render to RGBA16F.
    // We also execute a real 4x4 FBO & glGenerateMipmap probe because some Android drivers
    // report extensions inconsistently or disallow mipmap generation on RGBA16F.
    if (hasExtColorBufferFloat || hasExtColorBufferHalfFloat) {
      const hfProbe = probeTextureFbo(gl, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true);
      halfFloatRenderable = hfProbe.fboComplete;
      halfFloatMipmapSupported = hfProbe.fboComplete && hfProbe.mipmapOk;
    }

    const desiredSamples = Math.min(4, maxSamples);
    if (desiredSamples >= 2) {
      if (halfFloatRenderable) {
        if (probeMultisampleRenderbufferFbo(gl, gl.RGBA16F, desiredSamples)) {
          msaaHalfFloatSupported = true;
          msaaHalfFloatSamples = desiredSamples;
        } else if (probeMultisampleRenderbufferFbo(gl, gl.RGBA16F, 2)) {
          msaaHalfFloatSupported = true;
          msaaHalfFloatSamples = 2;
        }
      }
      if (unsignedByteFboSupported) {
        if (probeMultisampleRenderbufferFbo(gl, gl.RGBA8, desiredSamples)) {
          msaaUnsignedByteSupported = true;
          msaaUnsignedByteSamples = desiredSamples;
        } else if (probeMultisampleRenderbufferFbo(gl, gl.RGBA8, 2)) {
          msaaUnsignedByteSupported = true;
          msaaUnsignedByteSamples = 2;
        }
      }
    }
  } else {
    const oesHalfFloat = gl.getExtension('OES_texture_half_float');
    if (oesHalfFloat && hasExtColorBufferHalfFloat) {
      const hfProbe = probeTextureFbo(
        gl,
        gl.RGBA,
        gl.RGBA,
        oesHalfFloat.HALF_FLOAT_OES,
        true,
      );
      halfFloatRenderable = hfProbe.fboComplete;
      halfFloatMipmapSupported = hfProbe.fboComplete && hfProbe.mipmapOk;
    }
  }

  const caps: WebGLRenderCapabilities = {
    isWebGL2,
    hasExtColorBufferFloat,
    hasExtColorBufferHalfFloat,
    halfFloatRenderable,
    halfFloatLinearFiltering,
    halfFloatMipmapSupported,
    unsignedByteFboSupported,
    maxSamples,
    msaaHalfFloatSupported,
    msaaHalfFloatSamples,
    msaaUnsignedByteSupported,
    msaaUnsignedByteSamples,
  };
  capabilityCache.set(gl, caps);
  return caps;
}
