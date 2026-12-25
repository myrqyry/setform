import { MutableRefObject, useEffect, useRef } from 'react';
import { BackdropPreset, LiquidMeltParams, TextAlignment } from './types';
import type { CanvasPngExporter } from './RippleEchoCanvas';

const SIM_W = 512;
const SIM_H = 256;
const MASK_W = 1024;
const MASK_H = 512;
const FIXED_DT = 1 / 60;

const QUAD_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Ping-pong thermal melt / neck-pinching / droplet simulation (4 substeps/frame)
const SIM_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uPrev;
uniform sampler2D uMask;
uniform vec2 uTexel;
uniform float uTime;
uniform float uDissolve;
uniform float uDropReach;
uniform float uTension;
uniform float uNeckBreak;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec4 cur = texture(uPrev, vUv);
  float mask = texture(uMask, vUv).r;
  float maskUp = texture(uMask, clamp(vUv + vec2(0.0, uTexel.y * 2.0), 0.0, 1.0)).r;

  // Column-dependent viscosity & wobble so drips detach organically
  float colId = floor(vUv.x * 160.0);
  float colSeed = hash21(vec2(colId, 17.3));
  float wobble = sin(uTime * (1.2 + colSeed * 1.4) + colSeed * 6.2831) * uTexel.x * 0.45;

  float dropReach = uDropReach * 0.001 + uDissolve * 0.004 + colSeed * 0.0025;
  float retention = 0.96 - uTension * 0.45 - uDissolve * 0.03;
  float spreadMix = mix(0.35, 0.85, clamp(uTension / 0.4, 0.0, 1.0));
  float neckKeep = 1.0 - clamp(uNeckBreak * 1.8, 0.0, 0.25);
  float neckFade = uNeckBreak * 0.42;

  // Pull fluid downward from above with slight wobble
  vec2 srcUv = clamp(vUv + vec2(wobble, dropReach), 0.0, 1.0);
  vec2 srcUvFast = clamp(vUv + vec2(-wobble * 0.6, dropReach * 2.1), 0.0, 1.0);

  vec4 above = texture(uPrev, srcUv);
  vec4 aboveFast = texture(uPrev, srcUvFast);
  vec4 left = texture(uPrev, clamp(vUv - vec2(uTexel.x, 0.0), 0.0, 1.0));
  vec4 right = texture(uPrev, clamp(vUv + vec2(uTexel.x, 0.0), 0.0, 1.0));

  // Lateral surface tension + downward advection
  float spread = (left.r + right.r) * 0.5;
  float flow = mix(above.r, aboveFast.r, 0.35 * (0.4 + colSeed * 0.6));
  float mass = max(mask, mix(cur.r * retention, max(flow, spread * (0.85 + uTension * 0.55)), spreadMix));

  // Pinching neck between solid glyph and falling droplet
  float inDropZone = (1.0 - mask) * step(0.08, mass);
  float neckNoise = hash21(vec2(colId, floor(uTime * 1.5)));
  float pinch = inDropZone * smoothstep(0.18, 0.52, mass) * (0.45 + neckNoise * 0.55);
  mass = mass * mix(1.0, neckKeep, pinch) - neckFade * inDropZone * (0.25 + uDissolve * 0.85);

  // Subtle trailing heat channel (g) and droplet pulse channel (b)
  float heat = max(mask * 0.92, mix(cur.g * 0.975, above.g * 0.985, 0.55));
  float drop = max(maskUp * (1.0 - mask) * 0.65, cur.b * 0.94 + max(0.0, flow - cur.r) * 0.6);

  fragColor = vec4(clamp(mass, 0.0, 1.0), clamp(heat, 0.0, 1.0), clamp(drop, 0.0, 1.0), 1.0);
}
`;

// 3D-projected plane composite with thermal ramp, glow, grain, intro settle & true transparent alpha export
const COMP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSim;
uniform sampler2D uMask;
uniform vec2 uRes;
uniform float uTime;
uniform float uIntro;
uniform float uDissolve;
uniform float uGlow;
uniform float uFatness;
uniform float uGrain;
uniform vec3 uBaseColor;
uniform vec3 uMidColor;
uniform vec3 uHotColor;
uniform vec3 uRot;        // x = rotX, y = rotY, z = rotZ
uniform float uFovDeg;
uniform int uBackdrop;    // 0=checker, 1=slate, 2=warm, 3=grid, 4=chroma, 5=void
uniform int uTransparent; // 1 = emit true alpha = 0 outside fluid/glow for PNG export

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

mat3 rotMatrix(vec3 r) {
  float cx = cos(r.x), sx = sin(r.x);
  float cy = cos(r.y), sy = sin(r.y);
  float cz = cos(r.z), sz = sin(r.z);
  mat3 rx = mat3(1.0, 0.0, 0.0,  0.0, cx, -sx,  0.0, sx, cx);
  mat3 ry = mat3(cy, 0.0, sy,    0.0, 1.0, 0.0, -sy, 0.0, cy);
  mat3 rz = mat3(cz, -sz, 0.0,   sz, cz, 0.0,   0.0, 0.0, 1.0);
  return rz * ry * rx;
}

vec3 thermalRamp(float t) {
  vec3 whiteHot = mix(vec3(0.98, 0.98, 0.95), uHotColor, 0.18);
  vec3 orange   = mix(uHotColor, vec3(1.0, 0.72, 0.18), 0.45);
  vec3 textDeep = uHotColor * 0.82;

  if (t < 0.25) return mix(uBaseColor, uMidColor, t / 0.25);
  if (t < 0.50) return mix(uMidColor, whiteHot, (t - 0.25) / 0.25);
  if (t < 0.72) return mix(whiteHot, uHotColor, (t - 0.50) / 0.22);
  if (t < 0.86) return mix(uHotColor, orange, (t - 0.72) / 0.14);
  return mix(orange, textDeep, (t - 0.86) / 0.14);
}

vec3 backgroundColor(vec2 fragCoord) {
  if (uBackdrop == 2) return vec3(0.949, 0.941, 0.918); // #F2F0EA
  if (uBackdrop == 4) return vec3(0.0, 0.694, 0.251);   // #00B140
  if (uBackdrop == 3) {
    float gx = fract(fragCoord.x / 40.0);
    float gy = fract(fragCoord.y / 40.0);
    float line = (gx < 0.025 || gy < 0.025) ? 1.0 : 0.0;
    return mix(vec3(0.055, 0.055, 0.070), vec3(0.145, 0.145, 0.165), line * 0.65);
  }
  if (uBackdrop == 5) return vec3(0.043, 0.043, 0.051); // #0B0B0D
  if (uBackdrop == 0) {
    float cx = floor(fragCoord.x / 16.0);
    float cy = floor(fragCoord.y / 16.0);
    float even = mod(cx + cy, 2.0);
    return mix(vec3(0.10, 0.10, 0.12), vec3(0.16, 0.16, 0.19), even);
  }
  return vec3(0.071, 0.071, 0.086); // Darkroom slate
}

void main() {
  vec3 bg = backgroundColor(gl_FragCoord.xy);
  vec2 aspect = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 ndc = (vUv * 2.0 - 1.0) * aspect;

  // Perspective ray against a 3D rotated typography plane
  float f = 1.0 / tan(radians(clamp(uFovDeg, 22.0, 80.0)) * 0.5);
  float settle = 0.86 + 0.14 * (1.0 - pow(1.0 - uIntro, 3.0));
  vec3 ro = vec3(0.0, 0.0, 2.35 / settle);
  vec3 rd = normalize(vec3(ndc, -f));

  mat3 R = rotMatrix(uRot);
  mat3 Rinv = transpose(R);
  vec3 roL = Rinv * ro;
  vec3 rdL = Rinv * rd;

  if (abs(rdL.z) < 1e-4) {
    fragColor = uTransparent == 1 ? vec4(0.0) : vec4(bg, 1.0);
    return;
  }

  float hitT = -roL.z / rdL.z;
  if (hitT <= 0.0) {
    fragColor = uTransparent == 1 ? vec4(0.0) : vec4(bg, 1.0);
    return;
  }

  vec3 hit = roL + rdL * hitT;
  vec2 puv = vec2(hit.x * 0.52 + 0.5, hit.y * 0.96 + 0.5);
  if (puv.x < 0.0 || puv.x > 1.0 || puv.y < 0.0 || puv.y > 1.0) {
    fragColor = uTransparent == 1 ? vec4(0.0) : vec4(bg, 1.0);
    return;
  }

  // Flip Y so canvas text renders right-side up
  vec2 tuv = vec2(puv.x, 1.0 - puv.y);
  vec4 sim = texture(uSim, tuv);
  float mask = texture(uMask, tuv).r;

  // Vertical stream noise + FAT_R / FAT_CAP liquid edge swell
  float streamNoise = sin(tuv.x * 95.0 + uTime * 2.2) * 0.03 + sin(tuv.x * 210.0 - uTime * 1.4) * 0.015;
  float field = sim.r + streamNoise * (1.0 - mask) * sim.r;
  float edgeLo = 0.06 + uDissolve * 0.16;
  float edgeHi = mix(0.92, 0.28, clamp(uFatness / 0.8, 0.0, 1.0));
  float fatR = smoothstep(edgeLo, max(edgeLo + 0.06, edgeHi), field);
  float fatCap = max(mask, fatR);

  // Thermal color ramp from simulated fluid mass, heat, and droplet pulse
  float heatIdx = clamp(sim.g * 0.62 + sim.b * 0.35 + mask * 0.28 + streamNoise, 0.0, 1.0);
  vec3 thermal = thermalRamp(heatIdx);

  // Core crisp highlight + soft bloom glow halo
  float introFade = smoothstep(0.0, 0.4, uIntro);
  float glow = smoothstep(0.02, 0.45, sim.r) * (1.0 - mask) * (uGlow * 1.55);
  vec3 ink = mix(thermal, vec3(0.98, 0.96, 0.92), mask * 0.38);
  float grain = (hash21(gl_FragCoord.xy + fract(uTime) * 31.7) - 0.5) * (uGrain * 0.45);

  if (uTransparent == 1) {
    float alpha = clamp(max(fatCap * introFade, glow * 0.85), 0.0, 1.0);
    if (alpha <= 0.002) {
      fragColor = vec4(0.0);
      return;
    }
    vec3 fg = mix(thermal * (1.0 + uGlow * 0.35), ink, clamp(fatCap, 0.0, 1.0));
    fragColor = vec4(clamp(fg + grain * alpha, 0.0, 1.0), alpha);
    return;
  }

  vec3 col = mix(bg, bg + thermal * (uGlow * 1.35), glow);
  col = mix(col, ink, fatCap * introFade);
  fragColor = vec4(clamp(col + grain, 0.0, 1.0), 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('Shader alloc failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'Shader compile error';
    gl.deleteShader(sh);
    throw new Error(info);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Program alloc failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

function renderTextMask(
  canvas: HTMLCanvasElement,
  text: string,
  fontScale: number,
  alignment: TextAlignment,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const lines = (text.trim() || 'SET\nFORM').split('\n');
  const px = Math.round(Math.max(92, Math.min(220, (fontScale / 96) * 168)));
  const lineH = px * 0.96;

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${px}px 'IBM Plex Sans', Impact, system-ui, sans-serif`;

  // Propagate horizontal line alignment inside the centered text block (`E-70`).
  const maxW = lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0);
  const clampedMaxW = Math.min(maxW, canvas.width * 0.9);
  const anchorX =
    alignment === 'left'
      ? canvas.width * 0.5 - clampedMaxW * 0.5
      : alignment === 'right'
        ? canvas.width * 0.5 + clampedMaxW * 0.5
        : canvas.width * 0.5;
  ctx.textAlign = alignment;

  const cy = canvas.height * 0.5;
  lines.forEach((line, i) => {
    const y = cy + (i - (lines.length - 1) / 2) * lineH;
    ctx.fillText(line, anchorX, y);
  });
}

function hexToRgb3(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return fallback;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return fallback;
  return [r, g, b];
}

function backdropToInt(backdrop: BackdropPreset): number {
  switch (backdrop) {
    case 'transparent':
      return 0;
    case 'darkroom-slate':
      return 1;
    case 'warm-proof':
      return 2;
    case 'studio-grid':
      return 3;
    case 'chroma-green':
      return 4;
    case 'void-black':
      return 5;
  }
}

export function LiquidMeltCanvas({
  text,
  params,
  backdrop,
  fontScale,
  alignment = 'center',
  playing,
  resetSignal,
  exportRef,
}: {
  text: string;
  params: LiquidMeltParams;
  backdrop: BackdropPreset;
  fontScale: number;
  alignment?: TextAlignment;
  playing: boolean;
  resetSignal: number;
  exportRef?: MutableRefObject<CanvasPngExporter | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paramsRef = useRef(params);
  const backdropRef = useRef(backdrop);
  const textRef = useRef(text);
  const fontScaleRef = useRef(fontScale);
  const alignmentRef = useRef(alignment);
  const playingRef = useRef(playing);
  const resetAndPrewarmFnRef = useRef<(() => void) | null>(null);
  const redrawCompositeFnRef = useRef<(() => void) | null>(null);
  const syncLoopFnRef = useRef<(() => void) | null>(null);

  paramsRef.current = params;
  backdropRef.current = backdrop;
  textRef.current = text;
  fontScaleRef.current = fontScale;
  alignmentRef.current = alignment;
  playingRef.current = playing;

  // Re-bake mask + deterministic pre-warm when specimen text, scale, alignment, or prewarmSteps change (`E-65`, `E-70`).
  useEffect(() => {
    resetAndPrewarmFnRef.current?.();
  }, [text, fontScale, alignment, params.prewarmSteps, resetSignal]);

  // Re-composite immediately on look/camera/backdrop edits even while simulation is paused (`E-24`).
  useEffect(() => {
    redrawCompositeFnRef.current?.();
  }, [params, backdrop]);

  // Start or stop the rAF loop strictly according to `playing` and tab visibility (`E-24`).
  useEffect(() => {
    syncLoopFnRef.current?.();
  }, [playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

    const floatExt = gl.getExtension('EXT_color_buffer_float');
    const internalFormat = floatExt ? gl.RGBA16F : gl.RGBA8;
    const texType = floatExt ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

    let simProg: WebGLProgram;
    let compProg: WebGLProgram;
    try {
      simProg = linkProgram(gl, QUAD_VS, SIM_FS);
      compProg = linkProgram(gl, QUAD_VS, COMP_FS);
    } catch (err) {
      console.error('LiquidMelt shader error:', err);
      return;
    }

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const makeTex = (w: number, h: number, intFmt: number, type: number) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, w, h, 0, gl.RGBA, type, null);
      return tex;
    };

    const makeFbo = (tex: WebGLTexture) => {
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return fbo;
    };

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = MASK_W;
    maskCanvas.height = MASK_H;

    const maskTex = makeTex(MASK_W, MASK_H, gl.RGBA8, gl.UNSIGNED_BYTE);
    const texA = makeTex(SIM_W, SIM_H, internalFormat, texType);
    const texB = makeTex(SIM_W, SIM_H, internalFormat, texType);
    const fboA = makeFbo(texA);
    const fboB = makeFbo(texB);

    const simPosLoc = gl.getAttribLocation(simProg, 'aPos');
    const simPrevLoc = gl.getUniformLocation(simProg, 'uPrev');
    const simMaskLoc = gl.getUniformLocation(simProg, 'uMask');
    const simTexelLoc = gl.getUniformLocation(simProg, 'uTexel');
    const simTimeLoc = gl.getUniformLocation(simProg, 'uTime');
    const simDissolveLoc = gl.getUniformLocation(simProg, 'uDissolve');
    const simDropReachLoc = gl.getUniformLocation(simProg, 'uDropReach');
    const simTensionLoc = gl.getUniformLocation(simProg, 'uTension');
    const simNeckBreakLoc = gl.getUniformLocation(simProg, 'uNeckBreak');

    const compPosLoc = gl.getAttribLocation(compProg, 'aPos');
    const compSimLoc = gl.getUniformLocation(compProg, 'uSim');
    const compMaskLoc = gl.getUniformLocation(compProg, 'uMask');
    const compResLoc = gl.getUniformLocation(compProg, 'uRes');
    const compTimeLoc = gl.getUniformLocation(compProg, 'uTime');
    const compIntroLoc = gl.getUniformLocation(compProg, 'uIntro');
    const compDissolveLoc = gl.getUniformLocation(compProg, 'uDissolve');
    const compGlowLoc = gl.getUniformLocation(compProg, 'uGlow');
    const compFatnessLoc = gl.getUniformLocation(compProg, 'uFatness');
    const compGrainLoc = gl.getUniformLocation(compProg, 'uGrain');
    const compBaseColorLoc = gl.getUniformLocation(compProg, 'uBaseColor');
    const compMidColorLoc = gl.getUniformLocation(compProg, 'uMidColor');
    const compHotColorLoc = gl.getUniformLocation(compProg, 'uHotColor');
    const compRotLoc = gl.getUniformLocation(compProg, 'uRot');
    const compFovLoc = gl.getUniformLocation(compProg, 'uFovDeg');
    const compBgLoc = gl.getUniformLocation(compProg, 'uBackdrop');
    const compTransLoc = gl.getUniformLocation(compProg, 'uTransparent');

    let ping = true;
    let simTime = 0;
    let rafId = 0;
    let lastRafMs = 0;
    let accumulator = 0;

    const syncCanvasSize = (): [number, number] => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(1, Math.floor(rect.width * dpr));
      const ch = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      return [cw, ch];
    };

    const uploadMask = () => {
      renderTextMask(maskCanvas, textRef.current, fontScaleRef.current, alignmentRef.current);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, maskCanvas);
    };

    const stepSimulationFrames = (frameCount: number) => {
      if (frameCount <= 0) return;
      const p = paramsRef.current;
      const substeps = Math.max(1, Math.min(6, Math.round(p.flowSubsteps)));

      gl.useProgram(simProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(simPosLoc);
      gl.vertexAttribPointer(simPosLoc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(simTexelLoc, 1 / SIM_W, 1 / SIM_H);
      gl.uniform1f(simDissolveLoc, p.dissolve);
      gl.uniform1f(simDropReachLoc, p.dropReach);
      gl.uniform1f(simTensionLoc, p.surfaceTension);
      gl.uniform1f(simNeckBreakLoc, p.neckBreak);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.uniform1i(simMaskLoc, 1);
      gl.viewport(0, 0, SIM_W, SIM_H);

      for (let f = 0; f < frameCount; f++) {
        simTime += FIXED_DT;
        gl.uniform1f(simTimeLoc, simTime);
        for (let i = 0; i < substeps; i++) {
          const readTex = ping ? texA : texB;
          const writeFbo = ping ? fboB : fboA;
          gl.bindFramebuffer(gl.FRAMEBUFFER, writeFbo);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, readTex);
          gl.uniform1i(simPrevLoc, 0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          ping = !ping;
        }
      }
    };

    const drawComposite = (cw: number, ch: number, elapsed: number, intro: number, transparent: boolean) => {
      const p = paramsRef.current;
      const simOut = ping ? texA : texB;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(compProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(compPosLoc);
      gl.vertexAttribPointer(compPosLoc, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, simOut);
      gl.uniform1i(compSimLoc, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.uniform1i(compMaskLoc, 1);

      const [br, bg_, bb] = hexToRgb3(p.baseColor, [0.05, 0.09, 0.28]);
      const [mr, mg, mb] = hexToRgb3(p.midColor, [0.05, 0.72, 0.92]);
      const [hr, hg, hb] = hexToRgb3(p.hotColor, [0.96, 0.20, 0.14]);

      gl.uniform2f(compResLoc, cw, ch);
      gl.uniform1f(compTimeLoc, elapsed);
      gl.uniform1f(compIntroLoc, intro);
      gl.uniform1f(compDissolveLoc, p.dissolve);
      gl.uniform1f(compGlowLoc, p.glow);
      gl.uniform1f(compFatnessLoc, p.fatness);
      gl.uniform1f(compGrainLoc, p.filmGrain);
      gl.uniform3f(compBaseColorLoc, br, bg_, bb);
      gl.uniform3f(compMidColorLoc, mr, mg, mb);
      gl.uniform3f(compHotColorLoc, hr, hg, hb);
      gl.uniform3f(compRotLoc, p.rotX, p.rotY, p.rotZ);
      gl.uniform1f(compFovLoc, p.fov);
      gl.uniform1i(compBgLoc, backdropToInt(backdropRef.current));
      gl.uniform1i(compTransLoc, transparent ? 1 : 0);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const redrawCurrentComposite = () => {
      const [cw, ch] = syncCanvasSize();
      const intro = simTime > 0 ? Math.min(1, simTime / 1.15) : 1.0;
      drawComposite(cw, ch, simTime, intro, false);
    };

    // Deterministic clear + pre-warm (`E-65`) so frame 0 renders settled hanging drips immediately.
    const resetAndPrewarm = () => {
      uploadMask();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
      gl.viewport(0, 0, SIM_W, SIM_H);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
      gl.clear(gl.COLOR_BUFFER_BIT);
      ping = true;
      simTime = 0;
      accumulator = 0;

      const prewarm = Math.max(0, Math.min(240, Math.round(paramsRef.current.prewarmSteps ?? 90)));
      if (prewarm > 0) {
        stepSimulationFrames(prewarm);
      }
      redrawCurrentComposite();
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastRafMs = 0;
      accumulator = 0;
    };

    const tick = (now: number) => {
      if (!playingRef.current || document.hidden) {
        stopLoop();
        return;
      }
      if (lastRafMs === 0) lastRafMs = now;
      const dt = Math.min(0.1, Math.max(0, (now - lastRafMs) / 1000));
      lastRafMs = now;
      accumulator += dt;

      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 4) {
        accumulator -= FIXED_DT;
        steps += 1;
      }
      if (steps > 0) {
        stepSimulationFrames(steps);
      }
      redrawCurrentComposite();
      rafId = requestAnimationFrame(tick);
    };

    const syncLoop = () => {
      if (playingRef.current && !document.hidden) {
        if (rafId === 0) {
          lastRafMs = 0;
          accumulator = 0;
          rafId = requestAnimationFrame(tick);
        }
      } else {
        stopLoop();
      }
    };

    resetAndPrewarmFnRef.current = resetAndPrewarm;
    redrawCompositeFnRef.current = redrawCurrentComposite;
    syncLoopFnRef.current = syncLoop;

    if (exportRef) {
      exportRef.current = async (width: number, height: number, transparent: boolean) => {
        const w = Math.max(1, Math.floor(width));
        const h = Math.max(1, Math.floor(height));
        const prevW = canvas.width;
        const prevH = canvas.height;
        const intro = simTime > 0 ? Math.min(1, simTime / 1.15) : 1.0;

        canvas.width = w;
        canvas.height = h;
        drawComposite(w, h, simTime, intro, transparent);
        gl.finish();

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => {
            if (b) resolve(b);
            else reject(new Error('LiquidMelt PNG encoding failed'));
          }, 'image/png');
        });

        canvas.width = prevW;
        canvas.height = prevH;
        drawComposite(prevW, prevH, simTime, intro, false);
        return blob;
      };
    }

    const onVisibilityChange = () => {
      syncLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const resizeObserver = new ResizeObserver(() => {
      redrawCurrentComposite();
    });
    resizeObserver.observe(canvas);

    resetAndPrewarm();
    syncLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      resetAndPrewarmFnRef.current = null;
      redrawCompositeFnRef.current = null;
      syncLoopFnRef.current = null;
      if (exportRef) exportRef.current = null;
      gl.deleteTexture(maskTex);
      gl.deleteTexture(texA);
      gl.deleteTexture(texB);
      gl.deleteFramebuffer(fboA);
      gl.deleteFramebuffer(fboB);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(simProg);
      gl.deleteProgram(compProg);
    };
  }, [exportRef]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}
