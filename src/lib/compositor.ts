import { bgSegmenter } from './bgSegmenter';
import type {
  EffectPresetId,
  MediaAsset,
  TimelineClip,
  TimelineTrack,
  TransitionId,
} from '../types/editor';

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Unified GPU fragment shader: Chroma key + despill + AI mask + blur/color/LUT + effects + transitions
const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform sampler2D u_mask;
uniform vec2 u_resolution;
uniform vec2 u_texSize;
uniform float u_time;

// Transform (normalized around center)
uniform vec2 u_offset;
uniform float u_scale;
uniform float u_rotation;
uniform float u_flipX;
uniform float u_flipY;
uniform float u_opacity;
uniform int u_maskShape; // 0 none, 1 circle, 2 rounded, 3 diamond, 4 heart

// Background removal
uniform float u_bgEnabled;
uniform int u_bgMode; // 0 = chroma, 1 = smart mask
uniform int u_hasMask;
uniform vec3 u_keyColor;
uniform float u_similarity;
uniform float u_smoothness;
uniform float u_spill;
uniform int u_fillOnly;
uniform vec3 u_fillColor;

// Color adjustments
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_vignette;
uniform float u_blur;
uniform float u_sharpness;

// Effect preset
uniform int u_effect;
uniform float u_effectIntensity;

// Transitions
uniform int u_transIn;
uniform float u_transInP; // 0 -> 1
uniform int u_transOut;
uniform float u_transOutP; // 0 -> 1 (1 = fully out)

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 rgb2yuv(vec3 c) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float u = dot(c, vec3(-0.14713, -0.28886, 0.436));
  float v = dot(c, vec3(0.615, -0.51499, -0.10001));
  return vec3(y, u, v);
}

float computeChromaAlpha(vec3 col, vec3 keyCol, float sim, float smoothVal) {
  vec3 cYuv = rgb2yuv(col);
  vec3 kYuv = rgb2yuv(keyCol);
  float dist = distance(cYuv.yz, kYuv.yz);
  float lumaDiff = abs(cYuv.x - kYuv.x) * 0.18;
  float d = dist + lumaDiff;
  return smoothstep(sim, sim + max(0.01, smoothVal), d);
}

vec3 applyDespill(vec3 col, vec3 keyCol, float strength) {
  if (keyCol.g > keyCol.r && keyCol.g > keyCol.b) {
    float avg = (col.r + col.b) * 0.5;
    float excess = max(0.0, col.g - avg * 1.12);
    col.g -= excess * strength;
  } else if (keyCol.b > keyCol.r && keyCol.b > keyCol.g) {
    float avg = (col.r + col.g) * 0.5;
    float excess = max(0.0, col.b - avg * 1.12);
    col.b -= excess * strength;
  }
  return clamp(col, 0.0, 1.0);
}

vec3 applyColorGrade(vec3 c) {
  // Exposure
  c *= pow(2.0, u_exposure);
  // Contrast
  float cf = 1.0 + u_contrast * 0.85;
  c = (c - 0.5) * cf + 0.5;
  // Temperature
  c.r += u_temperature * 0.12;
  c.b -= u_temperature * 0.12;
  // Saturation
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, 1.0 + u_saturation);
  return clamp(c, 0.0, 1.0);
}

vec3 applyEffectPreset(vec3 c, vec2 uv) {
  float k = u_effectIntensity;
  if (u_effect == 0 || k <= 0.001) return c;

  vec3 e = c;
  if (u_effect == 1) { // cinematic
    e = (c - 0.5) * 1.18 + 0.5;
    e = mix(e, e * vec3(1.03, 1.01, 0.96) + vec3(0.0, 0.01, 0.025), 0.75);
  } else if (u_effect == 2) { // teal_orange
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    vec3 shadow = vec3(0.04, 0.28, 0.34);
    vec3 highlight = vec3(1.08, 0.74, 0.45);
    e = mix(c * mix(shadow * 2.2, highlight, smoothstep(0.2, 0.85, l)), c, 0.38);
    e = (e - 0.5) * 1.12 + 0.5;
  } else if (u_effect == 3) { // vintage
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    vec3 sep = vec3(l * 1.08, l * 0.96, l * 0.78);
    e = mix(c, sep, 0.65);
    e = e * 0.9 + 0.05;
  } else if (u_effect == 4) { // noir
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    l = smoothstep(0.05, 0.95, (l - 0.5) * 1.35 + 0.5);
    e = vec3(l);
  } else if (u_effect == 5) { // warm_gold
    e = c * vec3(1.12, 1.03, 0.86) + vec3(0.03, 0.015, 0.0);
  } else if (u_effect == 6) { // nordic_cold
    e = c * vec3(0.88, 0.97, 1.12);
    float l = dot(e, vec3(0.299, 0.587, 0.114));
    e = mix(vec3(l), e, 0.8);
  } else if (u_effect == 7) { // vapor
    e = vec3(c.r * 1.05 + 0.08, c.g * 0.88, c.b * 1.2 + 0.08);
    e = (e - 0.5) * 1.16 + 0.5;
  } else if (u_effect == 8) { // glitch RGB split
    float jitter = (hash(vec2(floor(uv.y * 28.0), floor(u_time * 16.0))) - 0.5) * 0.035 * k;
    float r = texture(u_tex, clamp(uv + vec2(0.012 * k + jitter, 0.0), 0.0, 1.0)).r;
    float g = texture(u_tex, clamp(uv + vec2(jitter * 0.5, 0.0), 0.0, 1.0)).g;
    float b = texture(u_tex, clamp(uv - vec2(0.012 * k - jitter, 0.0), 0.0, 1.0)).b;
    e = vec3(r, g, b);
    e -= sin(uv.y * 420.0) * 0.04 * k;
  } else if (u_effect == 9) { // chromatic aberration
    vec2 dir = (uv - 0.5) * 0.025 * k;
    float r = texture(u_tex, clamp(uv + dir, 0.0, 1.0)).r;
    float b = texture(u_tex, clamp(uv - dir, 0.0, 1.0)).b;
    e = vec3(r, c.g, b);
  } else if (u_effect == 10) { // film_grain
    float g = (hash(uv * u_resolution + fract(u_time * 37.0)) - 0.5) * 0.16 * k;
    e = c + g;
  }

  return clamp(mix(c, e, k), 0.0, 1.0);
}

void main() {
  if (u_fillOnly == 1) {
    outColor = vec4(u_fillColor, 1.0);
    return;
  }

  // Base canvas UV (0..1 top-left flipped for textures)
  vec2 canvasUv = vec2(v_uv.x, 1.0 - v_uv.y);

  // Transition masking / spatial distortion
  float transAlpha = 1.0;
  vec3 transTint = vec3(0.0);
  float transTintAmt = 0.0;
  vec2 tUv = canvasUv;

  // Transition IN (0 -> 1)
  if (u_transIn != 0 && u_transInP < 1.0) {
    float p = clamp(u_transInP, 0.0, 1.0);
    if (u_transIn == 1) transAlpha *= p; // dissolve
    else if (u_transIn == 2) { transTint = vec3(0.0); transTintAmt = max(transTintAmt, 1.0 - p); } // fade_black
    else if (u_transIn == 3) { transTint = vec3(1.0); transTintAmt = max(transTintAmt, 1.0 - p); } // fade_white
    else if (u_transIn == 4) transAlpha *= smoothstep(1.0 - p - 0.04, 1.0 - p + 0.04, canvasUv.x); // wipe_left
    else if (u_transIn == 5) transAlpha *= smoothstep(1.0 - p - 0.04, 1.0 - p + 0.04, 1.0 - canvasUv.x); // wipe_right
    else if (u_transIn == 6) transAlpha *= smoothstep(1.0 - p - 0.04, 1.0 - p + 0.04, 1.0 - canvasUv.y); // wipe_up
    else if (u_transIn == 7) { tUv.x += (1.0 - p) * 0.45; transAlpha *= smoothstep(0.0, 0.25, p); } // slide_left
    else if (u_transIn == 8) { float z = mix(1.45, 1.0, p); tUv = (tUv - 0.5) / z + 0.5; transAlpha *= smoothstep(0.0, 0.4, p); } // zoom_in
    else if (u_transIn == 9) { float d = length((canvasUv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0)); transAlpha *= 1.0 - smoothstep(p * 1.15 - 0.04, p * 1.15 + 0.04, d); } // iris
    else if (u_transIn == 10) { transTint = vec3(1.0); transTintAmt = max(transTintAmt, pow(1.0 - p, 2.2)); } // flash
  }

  // Transition OUT (0 -> 1 where 1 = invisible)
  if (u_transOut != 0 && u_transOutP > 0.0) {
    float p = 1.0 - clamp(u_transOutP, 0.0, 1.0);
    if (u_transOut == 1) transAlpha *= p;
    else if (u_transOut == 2) { transTint = vec3(0.0); transTintAmt = max(transTintAmt, 1.0 - p); }
    else if (u_transOut == 3) { transTint = vec3(1.0); transTintAmt = max(transTintAmt, 1.0 - p); }
    else if (u_transOut == 4) transAlpha *= smoothstep(1.0 - p - 0.04, 1.0 - p + 0.04, 1.0 - canvasUv.x);
    else if (u_transOut == 5) transAlpha *= smoothstep(1.0 - p - 0.04, 1.0 - p + 0.04, canvasUv.x);
    else if (u_transOut == 6) transAlpha *= smoothstep(1.0 - p - 0.04, 1.0 - p + 0.04, canvasUv.y);
    else if (u_transOut == 7) { tUv.x -= (1.0 - p) * 0.45; transAlpha *= smoothstep(0.0, 0.25, p); }
    else if (u_transOut == 8) { float z = mix(1.45, 1.0, p); tUv = (tUv - 0.5) / z + 0.5; transAlpha *= smoothstep(0.0, 0.4, p); }
    else if (u_transOut == 9) { float d = length((canvasUv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0)); transAlpha *= 1.0 - smoothstep(p * 1.15 - 0.04, p * 1.15 + 0.04, d); }
    else if (u_transOut == 10) { transTint = vec3(1.0); transTintAmt = max(transTintAmt, pow(1.0 - p, 2.2)); }
  }

  // Transform relative to canvas aspect
  float canvasAspect = u_resolution.x / max(1.0, u_resolution.y);
  float texAspect = u_texSize.x / max(1.0, u_texSize.y);

  vec2 centered = tUv - 0.5 - vec2(u_offset.x * 0.5, u_offset.y * 0.5);
  // Apply zoom pulse effect
  float dynScale = u_scale;
  if (u_effect == 13) {
    dynScale *= 1.0 + sin(u_time * 3.8) * 0.06 * u_effectIntensity;
  }
  centered /= max(0.05, dynScale);

  // Rotate in aspect-corrected space
  vec2 aspectPt = vec2(centered.x * canvasAspect, centered.y);
  float ca = cos(-u_rotation);
  float sa = sin(-u_rotation);
  aspectPt = vec2(aspectPt.x * ca - aspectPt.y * sa, aspectPt.x * sa + aspectPt.y * ca);
  centered = vec2(aspectPt.x / canvasAspect, aspectPt.y);

  if (u_flipX > 0.5) centered.x = -centered.x;
  if (u_flipY > 0.5) centered.y = -centered.y;

  // Cover-fit texture mapping
  vec2 texUv = centered;
  if (texAspect > canvasAspect) {
    texUv.x *= canvasAspect / texAspect;
  } else {
    texUv.y *= texAspect / canvasAspect;
  }
  texUv += 0.5;

  if (texUv.x < 0.0 || texUv.x > 1.0 || texUv.y < 0.0 || texUv.y > 1.0) {
    outColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }

  // Pixelate effect
  if (u_effect == 12 && u_effectIntensity > 0.01) {
    float blocks = mix(360.0, 42.0, u_effectIntensity);
    vec2 grid = vec2(blocks, blocks / canvasAspect);
    texUv = (floor(texUv * grid) + 0.5) / grid;
  }

  // Soft blur or explicit blur adjustment
  float totalBlur = u_blur + (u_effect == 11 ? 0.65 * u_effectIntensity : 0.0);
  vec4 sampled = texture(u_tex, texUv);
  if (totalBlur > 0.01) {
    vec2 px = (1.0 / max(vec2(1.0), u_texSize)) * (totalBlur * 12.0);
    vec4 sum = sampled * 0.22;
    sum += texture(u_tex, clamp(texUv + vec2(px.x, 0.0), 0.0, 1.0)) * 0.13;
    sum += texture(u_tex, clamp(texUv - vec2(px.x, 0.0), 0.0, 1.0)) * 0.13;
    sum += texture(u_tex, clamp(texUv + vec2(0.0, px.y), 0.0, 1.0)) * 0.13;
    sum += texture(u_tex, clamp(texUv - vec2(0.0, px.y), 0.0, 1.0)) * 0.13;
    sum += texture(u_tex, clamp(texUv + px * 0.7, 0.0, 1.0)) * 0.065;
    sum += texture(u_tex, clamp(texUv - px * 0.7, 0.0, 1.0)) * 0.065;
    sum += texture(u_tex, clamp(texUv + vec2(px.x, -px.y) * 0.7, 0.0, 1.0)) * 0.065;
    sum += texture(u_tex, clamp(texUv + vec2(-px.x, px.y) * 0.7, 0.0, 1.0)) * 0.065;
    sampled = sum;
  }

  vec3 col = sampled.rgb;
  float alpha = sampled.a;

  // Sharpness
  if (u_sharpness > 0.01) {
    vec2 px = 1.0 / max(vec2(1.0), u_texSize);
    vec3 blurN = (
      texture(u_tex, clamp(texUv + vec2(px.x, 0.0), 0.0, 1.0)).rgb +
      texture(u_tex, clamp(texUv - vec2(px.x, 0.0), 0.0, 1.0)).rgb +
      texture(u_tex, clamp(texUv + vec2(0.0, px.y), 0.0, 1.0)).rgb +
      texture(u_tex, clamp(texUv - vec2(0.0, px.y), 0.0, 1.0)).rgb
    ) * 0.25;
    col = clamp(col + (col - blurN) * u_sharpness * 1.6, 0.0, 1.0);
  }

  // Background removal (Chroma key or Smart AI mask)
  if (u_bgEnabled > 0.5) {
    if (u_bgMode == 0) {
      float ck = computeChromaAlpha(col, u_keyColor, u_similarity, u_smoothness);
      alpha *= ck;
      col = applyDespill(col, u_keyColor, u_spill * (1.0 - smoothstep(0.65, 1.0, ck)));
    } else if (u_bgMode == 1 && u_hasMask == 1) {
      float m = texture(u_mask, texUv).r;
      alpha *= smoothstep(0.32, 0.68, m);
    } else {
      // Fallback edge luminance soft matte if WASM model unavailable
      vec3 bgSample = texture(u_tex, vec2(0.02, 0.02)).rgb;
      float ck = computeChromaAlpha(col, bgSample, u_similarity, u_smoothness);
      alpha *= ck;
    }
  }

  // Color grading & preset effect
  col = applyColorGrade(col);
  col = applyEffectPreset(col, texUv);

  // Vignette
  if (u_vignette > 0.01) {
    float d = length((canvasUv - 0.5) * vec2(1.25, 1.0));
    float vig = 1.0 - smoothstep(0.32, 0.9, d) * u_vignette * 0.85;
    col *= vig;
  }

  // Mix transition fade tint
  col = mix(col, transTint, transTintAmt);

  // GPU geometric mask shapes (great for Picture-in-Picture & overlays)
  float shapeMask = 1.0;
  if (u_maskShape != 0) {
    vec2 m = (texUv - 0.5) * 2.0;
    if (u_maskShape == 1) { // circle
      shapeMask = 1.0 - smoothstep(0.92, 0.96, length(m));
    } else if (u_maskShape == 2) { // rounded box
      vec2 q = abs(m) - vec2(0.76);
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.18;
      shapeMask = 1.0 - smoothstep(-0.02, 0.03, d);
    } else if (u_maskShape == 3) { // diamond
      float d = abs(m.x) + abs(m.y);
      shapeMask = 1.0 - smoothstep(0.93, 0.97, d);
    } else if (u_maskShape == 4) { // heart
      vec2 p = vec2(m.x, -m.y * 1.1 + 0.18);
      float hx = abs(p.x);
      float base = hx * hx + p.y * p.y - 0.62;
      float py3 = p.y * p.y * p.y;
      float d = (base * base * base) - hx * hx * py3 * 1.8;
      shapeMask = 1.0 - smoothstep(-0.04, 0.04, d);
    }
  }

  float finalAlpha = clamp(alpha * u_opacity * transAlpha * shapeMask, 0.0, 1.0);
  outColor = vec4(col, finalAlpha);
}
`;

const EFFECT_INDEX: Record<EffectPresetId, number> = {
  none: 0,
  cinematic: 1,
  teal_orange: 2,
  vintage: 3,
  noir: 4,
  warm_gold: 5,
  nordic_cold: 6,
  vapor: 7,
  glitch: 8,
  chromatic: 9,
  film_grain: 10,
  blur_soft: 11,
  pixelate: 12,
  zoom_pulse: 13,
};

const TRANSITION_INDEX: Record<TransitionId, number> = {
  none: 0,
  dissolve: 1,
  fade_black: 2,
  fade_white: 3,
  wipe_left: 4,
  wipe_right: 5,
  wipe_up: 6,
  slide_left: 7,
  zoom_in: 8,
  iris: 9,
  flash: 10,
};

function hexToVec3(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return [0, 0.8, 0.27];
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`GLSL compile error: ${info}`);
  }
  return sh;
}

export class WebGLVideoCompositor {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private tex: WebGLTexture | null = null;
  private maskTex: WebGLTexture | null = null;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private glReady = false;

  // Separate 2D overlay canvas for razor-sharp captions & text animations
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D | null;

  constructor(outputCanvas: HTMLCanvasElement) {
    this.canvas = outputCanvas;
    this.overlayCanvas = document.createElement('canvas');
    this.overlayCtx = this.overlayCanvas.getContext('2d');
    this.initWebGL();
  }

  private initWebGL() {
    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      if (!gl) return;

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
      }
      gl.useProgram(prog);

      const verts = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const createTex = () => {
        const t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return t;
      };

      this.tex = createTex();
      this.maskTex = createTex();

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const uniformNames = [
        'u_tex', 'u_mask', 'u_resolution', 'u_texSize', 'u_time',
        'u_offset', 'u_scale', 'u_rotation', 'u_flipX', 'u_flipY', 'u_opacity', 'u_maskShape',
        'u_bgEnabled', 'u_bgMode', 'u_hasMask', 'u_keyColor', 'u_similarity', 'u_smoothness', 'u_spill',
        'u_fillOnly', 'u_fillColor',
        'u_exposure', 'u_contrast', 'u_saturation', 'u_temperature', 'u_vignette', 'u_blur', 'u_sharpness',
        'u_effect', 'u_effectIntensity',
        'u_transIn', 'u_transInP', 'u_transOut', 'u_transOutP',
      ];
      for (const name of uniformNames) {
        this.uniforms.set(name, gl.getUniformLocation(prog, name));
      }

      this.gl = gl;
      this.program = prog;
      this.glReady = true;
    } catch (err) {
      console.warn('WebGL2 unavailable, falling back to 2D:', err);
      this.glReady = false;
    }
  }

  public isWebGLActive() {
    return this.glReady;
  }

  public renderFrame(params: {
    width: number;
    height: number;
    time: number;
    tracks: TimelineTrack[];
    clips: TimelineClip[];
    assets: Record<string, MediaAsset>;
    mediaElements: Map<string, HTMLVideoElement | HTMLImageElement>;
    selectedClipId?: string | null;
    transparentBg?: boolean;
  }): HTMLCanvasElement {
    const { width, height, time, tracks, clips, assets, mediaElements, selectedClipId, transparentBg } = params;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (this.overlayCanvas.width !== width || this.overlayCanvas.height !== height) {
      this.overlayCanvas.width = width;
      this.overlayCanvas.height = height;
    }

    // Order tracks bottom-to-top: video -> overlay -> text
    const visibleVideoTracks = [...tracks]
      .filter((t) => !t.hidden && (t.type === 'video' || t.type === 'overlay'))
      .reverse();

    const activeVisualClips: TimelineClip[] = [];
    for (const track of visibleVideoTracks) {
      const trackClips = clips
        .filter((c) => c.trackId === track.id && (c.kind === 'video' || c.kind === 'image'))
        .filter((c) => time >= c.start && time <= c.start + c.duration)
        .sort((a, b) => a.start - b.start);
      activeVisualClips.push(...trackClips);
    }

    const activeTextClips = [...tracks]
      .filter((t) => !t.hidden && t.type === 'text')
      .reverse()
      .flatMap((track) =>
        clips
          .filter((c) => c.trackId === track.id && c.kind === 'text')
          .filter((c) => time >= c.start && time <= c.start + c.duration)
      );

    if (this.glReady && this.gl && this.program && this.tex && this.maskTex) {
      const gl = this.gl;
      gl.viewport(0, 0, width, height);
      if (transparentBg) {
        gl.clearColor(0, 0, 0, 0);
      } else {
        gl.clearColor(0.03, 0.035, 0.045, 1);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.program);

      gl.uniform2f(this.uniforms.get('u_resolution')!, width, height);
      gl.uniform1f(this.uniforms.get('u_time')!, time);

      for (const clip of activeVisualClips) {
        const asset = clip.assetId ? assets[clip.assetId] : undefined;
        const el = clip.assetId ? mediaElements.get(clip.assetId) : undefined;
        if (!asset || !el) continue;

        const ready =
          el instanceof HTMLVideoElement
            ? el.readyState >= 2 && el.videoWidth > 0
            : el.complete && el.naturalWidth > 0;
        if (!ready) continue;

        const srcW = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
        const srcH = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;

        const localTime = Math.max(0, time - clip.start);
        const progress = clip.duration > 0 ? localTime / clip.duration : 0;

        // If background replacement is color or blur or image and bg removal enabled, draw background first
        if (clip.bgRemoval.enabled && clip.bgRemoval.replaceMode !== 'transparent') {
          if (clip.bgRemoval.replaceMode === 'color') {
            const [fr, fg, fb] = hexToVec3(clip.bgRemoval.replaceColor || '#111827');
            gl.uniform1i(this.uniforms.get('u_fillOnly')!, 1);
            gl.uniform3f(this.uniforms.get('u_fillColor')!, fr, fg, fb);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            gl.uniform1i(this.uniforms.get('u_fillOnly')!, 0);
          } else if (clip.bgRemoval.replaceMode === 'blur') {
            this.drawLayerGL(gl, el, srcW, srcH, clip, localTime, progress, {
              overrideBgEnabled: 0,
              extraBlur: 0.9,
              scaleMul: 1.08,
            });
          } else if (clip.bgRemoval.replaceMode === 'image' && clip.bgRemoval.replaceImageSrc) {
            const bgEl = mediaElements.get(clip.bgRemoval.replaceImageSrc);
            if (bgEl) {
              const bw = bgEl instanceof HTMLVideoElement ? bgEl.videoWidth : bgEl.naturalWidth;
              const bh = bgEl instanceof HTMLVideoElement ? bgEl.videoHeight : bgEl.naturalHeight;
              if (bw > 0 && bh > 0) {
                this.drawLayerGL(gl, bgEl, bw, bh, clip, localTime, progress, {
                  overrideBgEnabled: 0,
                });
              }
            }
          }
        }

        // Handle smart AI mask if selected
        let maskCanvas: HTMLCanvasElement | null = null;
        if (clip.bgRemoval.enabled && clip.bgRemoval.mode === 'smart') {
          if (bgSegmenter.getState() === 'idle') {
            void bgSegmenter.ensureLoaded();
          }
          maskCanvas = bgSegmenter.getMaskCanvas(
            el,
            `${clip.id}:${Math.floor(localTime * 20)}`
          );
        }

        this.drawLayerGL(gl, el, srcW, srcH, clip, localTime, progress, { maskCanvas });
      }

      // Only render and upload text overlay when active text clips actually exist (huge 4K perf boost)
      if (activeTextClips.length > 0) {
        this.renderTextOverlay(width, height, time, activeTextClips);
        gl.uniform1i(this.uniforms.get('u_fillOnly')!, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.overlayCanvas);
        gl.uniform1i(this.uniforms.get('u_tex')!, 0);
        gl.uniform2f(this.uniforms.get('u_texSize')!, width, height);
        gl.uniform2f(this.uniforms.get('u_offset')!, 0, 0);
        gl.uniform1f(this.uniforms.get('u_scale')!, 1);
        gl.uniform1f(this.uniforms.get('u_rotation')!, 0);
        gl.uniform1f(this.uniforms.get('u_flipX')!, 0);
        gl.uniform1f(this.uniforms.get('u_flipY')!, 0);
        gl.uniform1i(this.uniforms.get('u_maskShape')!, 0);
        gl.uniform1f(this.uniforms.get('u_opacity')!, 1);
        gl.uniform1f(this.uniforms.get('u_bgEnabled')!, 0);
        gl.uniform1i(this.uniforms.get('u_hasMask')!, 0);
        gl.uniform1f(this.uniforms.get('u_exposure')!, 0);
        gl.uniform1f(this.uniforms.get('u_contrast')!, 0);
        gl.uniform1f(this.uniforms.get('u_saturation')!, 0);
        gl.uniform1f(this.uniforms.get('u_temperature')!, 0);
        gl.uniform1f(this.uniforms.get('u_vignette')!, 0);
        gl.uniform1f(this.uniforms.get('u_blur')!, 0);
        gl.uniform1f(this.uniforms.get('u_sharpness')!, 0);
        gl.uniform1i(this.uniforms.get('u_effect')!, 0);
        gl.uniform1f(this.uniforms.get('u_effectIntensity')!, 0);
        gl.uniform1i(this.uniforms.get('u_transIn')!, 0);
        gl.uniform1f(this.uniforms.get('u_transInP')!, 1);
        gl.uniform1i(this.uniforms.get('u_transOut')!, 0);
        gl.uniform1f(this.uniforms.get('u_transOutP')!, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      return this.canvas;
    }

    // Fallback 2D canvas rendering
    const ctx = this.canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, width, height);
      if (!transparentBg) {
        ctx.fillStyle = '#07090D';
        ctx.fillRect(0, 0, width, height);
      }
      for (const clip of activeVisualClips) {
        const el = clip.assetId ? mediaElements.get(clip.assetId) : undefined;
        if (!el) continue;
        const srcW = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
        const srcH = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
        if (!srcW || !srcH) continue;
        ctx.save();
        ctx.globalAlpha = clip.transform.opacity;
        const scale = Math.max(width / srcW, height / srcH) * clip.transform.scale;
        const dw = srcW * scale;
        const dh = srcH * scale;
        ctx.drawImage(
          el,
          (width - dw) / 2 + clip.transform.x * (width / 2),
          (height - dh) / 2 + clip.transform.y * (height / 2),
          dw,
          dh
        );
        ctx.restore();
      }
      this.renderTextOverlay(width, height, time, activeTextClips);
      ctx.drawImage(this.overlayCanvas, 0, 0);
    }

    return this.canvas;
  }

  private drawLayerGL(
    gl: WebGL2RenderingContext,
    el: HTMLVideoElement | HTMLImageElement,
    srcW: number,
    srcH: number,
    clip: TimelineClip,
    localTime: number,
    progress: number,
    opts?: {
      overrideBgEnabled?: number;
      extraBlur?: number;
      scaleMul?: number;
      maskCanvas?: HTMLCanvasElement | null;
    }
  ) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    } catch {
      return;
    }
    gl.uniform1i(this.uniforms.get('u_tex')!, 0);

    const hasMask = Boolean(opts?.maskCanvas);
    if (hasMask && opts?.maskCanvas) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, opts.maskCanvas);
      gl.uniform1i(this.uniforms.get('u_mask')!, 1);
    }

    // Subtle cinematic Ken Burns motion for static images so timeline playback feels alive
    const kbScale = clip.kind === 'image' && clip.kenBurns ? 1 + progress * 0.08 : 1;
    const kbX = clip.kind === 'image' && clip.kenBurns ? (progress - 0.5) * 0.04 : 0;

    gl.uniform2f(this.uniforms.get('u_texSize')!, srcW, srcH);
    gl.uniform2f(this.uniforms.get('u_offset')!, clip.transform.x + kbX, clip.transform.y);
    gl.uniform1f(
      this.uniforms.get('u_scale')!,
      clip.transform.scale * kbScale * (opts?.scaleMul ?? 1)
    );
    gl.uniform1f(this.uniforms.get('u_rotation')!, (clip.transform.rotation * Math.PI) / 180);
    gl.uniform1f(this.uniforms.get('u_flipX')!, clip.transform.flipX ? 1 : 0);
    gl.uniform1f(this.uniforms.get('u_flipY')!, clip.transform.flipY ? 1 : 0);
    const maskMap = { none: 0, circle: 1, rounded: 2, diamond: 3, heart: 4 };
    gl.uniform1i(this.uniforms.get('u_maskShape')!, maskMap[clip.mask || 'none'] ?? 0);
    gl.uniform1f(this.uniforms.get('u_opacity')!, clip.transform.opacity);

    const bgOn =
      opts?.overrideBgEnabled !== undefined
        ? opts.overrideBgEnabled
        : clip.bgRemoval.enabled
          ? 1
          : 0;
    gl.uniform1i(this.uniforms.get('u_fillOnly')!, 0);
    gl.uniform1f(this.uniforms.get('u_bgEnabled')!, bgOn);
    gl.uniform1i(this.uniforms.get('u_bgMode')!, clip.bgRemoval.mode === 'smart' ? 1 : 0);
    gl.uniform1i(this.uniforms.get('u_hasMask')!, hasMask ? 1 : 0);
    const [kr, kg, kb] = hexToVec3(clip.bgRemoval.keyColor);
    gl.uniform3f(this.uniforms.get('u_keyColor')!, kr, kg, kb);
    gl.uniform1f(this.uniforms.get('u_similarity')!, clip.bgRemoval.similarity);
    gl.uniform1f(this.uniforms.get('u_smoothness')!, clip.bgRemoval.smoothness);
    gl.uniform1f(this.uniforms.get('u_spill')!, clip.bgRemoval.spill);

    gl.uniform1f(this.uniforms.get('u_exposure')!, clip.color.exposure);
    gl.uniform1f(this.uniforms.get('u_contrast')!, clip.color.contrast);
    gl.uniform1f(this.uniforms.get('u_saturation')!, clip.color.saturation);
    gl.uniform1f(this.uniforms.get('u_temperature')!, clip.color.temperature);
    gl.uniform1f(this.uniforms.get('u_vignette')!, clip.color.vignette);
    gl.uniform1f(this.uniforms.get('u_blur')!, Math.max(clip.color.blur, opts?.extraBlur ?? 0));
    gl.uniform1f(this.uniforms.get('u_sharpness')!, clip.color.sharpness);

    gl.uniform1i(this.uniforms.get('u_effect')!, EFFECT_INDEX[clip.effect] ?? 0);
    gl.uniform1f(this.uniforms.get('u_effectIntensity')!, clip.effectIntensity);

    const tinDur = Math.max(0.05, Math.min(clip.duration * 0.5, clip.transitionIn.duration));
    const toutDur = Math.max(0.05, Math.min(clip.duration * 0.5, clip.transitionOut.duration));
    const tinP = clip.transitionIn.type !== 'none' ? Math.min(1, localTime / tinDur) : 1;
    const toutP =
      clip.transitionOut.type !== 'none'
        ? Math.max(0, Math.min(1, (localTime - (clip.duration - toutDur)) / toutDur))
        : 0;

    gl.uniform1i(this.uniforms.get('u_transIn')!, TRANSITION_INDEX[clip.transitionIn.type] ?? 0);
    gl.uniform1f(this.uniforms.get('u_transInP')!, tinP);
    gl.uniform1i(this.uniforms.get('u_transOut')!, TRANSITION_INDEX[clip.transitionOut.type] ?? 0);
    gl.uniform1f(this.uniforms.get('u_transOutP')!, toutP);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private renderTextOverlay(
    width: number,
    height: number,
    time: number,
    textClips: TimelineClip[]
  ) {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    const scaleFactor = height / 1080;

    for (const clip of textClips) {
      const style = clip.textStyle;
      if (!style || !style.text.trim()) continue;

      const localTime = Math.max(0, time - clip.start);
      const remaining = Math.max(0, clip.duration - localTime);

      let alpha = clip.transform.opacity;
      let animScale = 1;
      let offsetY = 0;
      let displayText = style.text;

      if (style.animation === 'fade') {
        alpha *= Math.min(1, localTime / 0.3);
      } else if (style.animation === 'pop') {
        const p = Math.min(1, localTime / 0.22);
        const overshoot = 1 - Math.pow(1 - p, 3);
        animScale = 0.72 + overshoot * 0.28 + (p < 1 ? Math.sin(p * Math.PI) * 0.08 : 0);
        alpha *= Math.min(1, localTime / 0.1);
      } else if (style.animation === 'slide_up') {
        const p = 1 - Math.pow(1 - Math.min(1, localTime / 0.32), 3);
        offsetY = (1 - p) * 56 * scaleFactor;
        alpha *= p;
      } else if (style.animation === 'typewriter') {
        const ratio = Math.min(1, localTime / Math.max(0.4, clip.duration * 0.55));
        const chars = Math.max(1, Math.floor(style.text.length * ratio));
        displayText = style.text.slice(0, chars);
      }

      const outAnim = style.animationOut ?? 'fade';
      if (outAnim === 'fade') {
        alpha *= Math.min(1, remaining / 0.25);
      } else if (outAnim === 'pop' && remaining < 0.22) {
        const p = Math.max(0, remaining / 0.22);
        animScale *= 0.72 + p * 0.28;
        alpha *= p;
      } else if (outAnim === 'slide_up' && remaining < 0.28) {
        const p = Math.max(0, remaining / 0.28);
        offsetY -= (1 - p) * 48 * scaleFactor;
        alpha *= p;
      }

      const fontSize = Math.max(14, style.fontSize * scaleFactor * clip.transform.scale);
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const cx = width * 0.5 + clip.transform.x * (width * 0.5);
      const cy = height * 0.5 + clip.transform.y * (height * 0.5) + offsetY;
      ctx.translate(cx, cy);
      ctx.rotate((clip.transform.rotation * Math.PI) / 180);
      ctx.scale(animScale, animScale);

      ctx.font = `${style.italic ? 'italic ' : ''}${style.bold ? '700' : '500'} ${fontSize}px "${style.fontFamily}", "Plus Jakarta Sans", sans-serif`;
      if ('letterSpacing' in ctx && typeof style.letterSpacing === 'number') {
        (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${style.letterSpacing}px`;
      }
      ctx.textAlign = style.align;
      ctx.textBaseline = 'middle';

      const maxLineWidth = width * 0.86;
      const lines = wrapCanvasText(ctx, displayText, maxLineWidth);
      const lineHeight = fontSize * 1.24;
      const totalHeight = lines.length * lineHeight;
      const startY = -totalHeight / 2 + lineHeight / 2;

      // Measure max line width for background pill/box
      let widest = 0;
      for (const ln of lines) {
        widest = Math.max(widest, ctx.measureText(ln).width);
      }

      if (style.bgOpacity > 0.01) {
        const padX = fontSize * 0.45;
        const padY = fontSize * 0.22;
        const boxW = widest + padX * 2;
        const boxH = totalHeight + padY * 2;
        let boxX = -boxW / 2;
        if (style.align === 'left') boxX = -padX;
        else if (style.align === 'right') boxX = -widest - padX;
        ctx.save();
        ctx.globalAlpha = alpha * style.bgOpacity;
        ctx.fillStyle = style.bgColor;
        roundRect(ctx, boxX, -boxH / 2, boxW, boxH, Math.min(18 * scaleFactor, boxH * 0.22));
        ctx.fill();
        ctx.restore();
      }

      if (style.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.72)';
        ctx.shadowBlur = 14 * scaleFactor;
        ctx.shadowOffsetY = 4 * scaleFactor;
      }

      lines.forEach((line, i) => {
        const ly = startY + i * lineHeight;
        if (style.outlineWidth > 0) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = style.outlineWidth * scaleFactor * 1.8;
          ctx.strokeStyle = style.outlineColor;
          ctx.strokeText(line, 0, ly);
        }
        ctx.fillStyle = style.color;
        ctx.fillText(line, 0, ly);
      });

      ctx.restore();
    }
  }

  public dispose() {
    if (this.gl) {
      if (this.tex) this.gl.deleteTexture(this.tex);
      if (this.maskTex) this.gl.deleteTexture(this.maskTex);
      if (this.program) this.gl.deleteProgram(this.program);
    }
  }
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const out: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (ctx.measureText(candidate).width > maxWidth && line) {
        out.push(line);
        line = w;
      } else {
        line = candidate;
      }
    }
    out.push(line);
  }
  return out;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
