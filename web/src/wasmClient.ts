import initWasm, {
  clear_font_bytes,
  create_viewport,
  default_scene_json,
  dispose_viewport,
  eval_seed_sequence,
  export_frame_rgba,
  load_font_bytes,
  max_export_dimension,
  migrate_legacy_json,
  render_config_json,
  render_frame,
  resize_viewport,
  set_camera_lens_pan,
  set_compositor_params,
  set_orbit_camera,
  set_pbr_optics,
  set_region_material,
  set_viewport_mesh,
  set_viewport_params,
  shape_text_metrics,
} from './wasm/setform_wasm';
import {
  BackdropPreset,
  MaterialSlotOverride,
  MigrationReport,
  SceneIr,
  migrateLegacyPayload,
  normalizeSceneIr,
} from './types';

export interface SeedSequenceResult {
  seedHex: string;
  values: number[];
}

export interface ShapedMetricsSummary {
  lineCount: number;
  glyphCount: number;
  totalWidth: number;
  totalHeight: number;
  source: 'wasm' | 'fallback';
}

export interface RenderConfigSummary {
  preferredBackend: string;
  backends: string[];
  computeShadersEnabled: boolean;
  rigName: string;
  lightCount: number;
  toneMapper: string;
  bloomEnabled: boolean;
  source: 'wasm' | 'fallback';
}

let initPromise: Promise<boolean> | null = null;
let wasmReady = false;

export function isWasmReady(): boolean {
  return wasmReady;
}

export async function initSetformWasm(): Promise<boolean> {
  if (wasmReady) return true;
  if (!initPromise) {
    initPromise = initWasm()
      .then(() => {
        wasmReady = true;
        return true;
      })
      .catch((err) => {
        console.warn('Setform WASM unavailable, using JS fallback:', err);
        wasmReady = false;
        return false;
      });
  }
  return initPromise;
}

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.929, 0.922, 0.894];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [0.929, 0.922, 0.894];
  }
  return [r, g, b];
}

function backdropToMode(backdrop: BackdropPreset): number {
  switch (backdrop) {
    case 'transparent':
      return 0;
    case 'warm-proof':
      return 2;
    case 'studio-grid':
      return 3;
    case 'chroma-green':
      return 4;
    case 'void-black':
      return 5;
    case 'darkroom-slate':
    default:
      return 1;
  }
}

export function getDefaultSceneFromWasm(): SceneIr | null {
  if (!wasmReady) return null;
  try {
    const parsed = JSON.parse(default_scene_json()) as Record<string, unknown>;
    return normalizeSceneIr(parsed);
  } catch {
    return null;
  }
}

export function migrateJsonWithWasmFallback(rawText: string): MigrationReport & { viaWasm: boolean } {
  if (wasmReady) {
    try {
      const rawReport = JSON.parse(migrate_legacy_json(rawText)) as {
        error?: string;
        scene?: Record<string, unknown>;
        repairs?: string[];
        warnings?: string[];
        sourceFormat?: string;
      };
      if (rawReport.error || !rawReport.scene) {
        throw new Error(rawReport.error ?? 'Invalid migration payload');
      }
      return {
        scene: normalizeSceneIr(rawReport.scene),
        sourceFormat: rawReport.sourceFormat === 'setform.json' ? 'setform' : 'anitxt-legacy',
        repairedFields: rawReport.repairs ?? [],
        warnings: rawReport.warnings ?? [],
        viaWasm: true,
      };
    } catch {
      // Fall back to pure JS migrator
    }
  }
  return { ...migrateLegacyPayload(rawText), viaWasm: false };
}

export function evalSeedPreview(seed: number, count = 4): SeedSequenceResult {
  const normalized = seed >>> 0;
  if (wasmReady) {
    try {
      const parsed = JSON.parse(eval_seed_sequence(BigInt(normalized), count)) as SeedSequenceResult;
      return { seedHex: parsed.seedHex, values: parsed.values };
    } catch {
      // Fall through
    }
  }
  const values = Array.from({ length: count }, (_, i) => {
    const x = Math.imul(normalized ^ (i + 1) * 0x9e3779b9, 0x85ebca6b) >>> 0;
    return (x & 0xffff) / 0x10000;
  });
  return {
    seedHex: `0x${normalized.toString(16).padStart(8, '0').toUpperCase()}`,
    values,
  };
}

export function computeShapingMetrics(
  text: string,
  fontSize: number,
  lineHeight: number,
  tracking: number,
): ShapedMetricsSummary {
  if (wasmReady) {
    try {
      const parsed = JSON.parse(shape_text_metrics(text, fontSize, lineHeight, tracking)) as {
        lines: Array<{ glyphs: unknown[] }>;
        total_width: number;
        total_height: number;
      };
      const glyphCount = parsed.lines.reduce((sum, l) => sum + l.glyphs.length, 0);
      return {
        lineCount: parsed.lines.length,
        glyphCount,
        totalWidth: parsed.total_width,
        totalHeight: parsed.total_height,
        source: 'wasm',
      };
    } catch {
      // Fall through
    }
  }
  const lines = text.split('\n');
  const glyphCount = lines.reduce((sum, l) => sum + [...l].length, 0);
  const maxLen = lines.reduce((m, l) => Math.max(m, [...l].length), 0);
  return {
    lineCount: lines.length,
    glyphCount,
    totalWidth: maxLen * fontSize * (0.56 + tracking),
    totalHeight: Math.max(0, lines.length - 1) * fontSize * lineHeight + fontSize,
    source: 'fallback',
  };
}

export function loadRenderConfigSummary(): RenderConfigSummary {
  if (wasmReady) {
    try {
      const parsed = JSON.parse(render_config_json()) as {
        backend: { preferred: string; backends: string[]; compute_shaders_enabled: boolean };
        rig: { name: string; lights: unknown[] };
        compositor: { tone_mapper: string; bloom_enabled: boolean };
      };
      return {
        preferredBackend: parsed.backend.preferred,
        backends: parsed.backend.backends,
        computeShadersEnabled: parsed.backend.compute_shaders_enabled,
        rigName: parsed.rig.name,
        lightCount: parsed.rig.lights.length,
        toneMapper: parsed.compositor.tone_mapper,
        bloomEnabled: parsed.compositor.bloom_enabled,
        source: 'wasm',
      };
    } catch {
      // Fall through
    }
  }
  return {
    preferredBackend: 'auto',
    backends: ['BROWSER_WEBGPU', 'GL'],
    computeShadersEnabled: false,
    rigName: 'Darkroom Proof Rig',
    lightCount: 3,
    toneMapper: 'ag-x',
    bloomEnabled: true,
    source: 'fallback',
  };
}

let viewportGen = 0;
let viewportLifecycleChain: Promise<void> = Promise.resolve();

export async function mountWgpuViewport(canvas: HTMLCanvasElement): Promise<string | null> {
  const myGen = ++viewportGen;
  let result: string | null = null;
  const op = viewportLifecycleChain.then(async () => {
    if (myGen !== viewportGen) return;
    const ready = await initSetformWasm();
    if (!ready || myGen !== viewportGen) return;
    try {
      const backend = await create_viewport(canvas);
      if (myGen !== viewportGen) {
        dispose_viewport();
        return;
      }
      result = backend;
    } catch (err) {
      console.warn('wgpu viewport initialization failed:', err);
    }
  });
  viewportLifecycleChain = op.catch(() => {});
  await op;
  return result;
}

export function disposeWgpuViewport(): void {
  viewportGen += 1;
  if (wasmReady) {
    try {
      dispose_viewport();
    } catch {
      // Ignore disposal errors during teardown
    }
  }
}

export function syncViewportMesh(scene: SceneIr): number {
  if (!wasmReady) return 0;
  try {
    return set_viewport_mesh(
      scene.type.text || 'SET\nFORM',
      scene.type.fontSize,
      scene.type.lineHeight,
      scene.type.tracking,
      scene.type.alignment,
      Math.max(0.12, scene.standard3d.extrusionDepth / 20),
      scene.standard3d.bevelSize,
      Math.max(1, Math.min(12, Math.round(scene.standard3d.bevelSegments))),
      scene.standard3d.bevelProfile,
    );
  } catch {
    return 0;
  }
}

function syncSlotOverride(
  region: number,
  slot: MaterialSlotOverride | undefined,
  baseColor: string,
  baseMetalness: number,
  baseRoughness: number,
): void {
  if (!slot) {
    set_region_material(region, false, 0, 0, 0, baseMetalness, baseRoughness, 0);
    return;
  }
  const [r, g, b] = hexToRgbNorm(slot.color ?? baseColor);
  set_region_material(
    region,
    true,
    r,
    g,
    b,
    slot.metalness ?? baseMetalness,
    slot.roughness ?? baseRoughness,
    slot.emissive ?? 0,
  );
}

export function syncViewportParams(scene: SceneIr): void {
  if (!wasmReady) return;
  const [r, g, b] = hexToRgbNorm(scene.standard3d.color);
  const [rr, rg, rb] = hexToRgbNorm(scene.stage.rimColor);
  set_viewport_params(
    scene.effect === 'cyber-fluid-3d' ? 1 : 0,
    r,
    g,
    b,
    scene.standard3d.metalness,
    scene.standard3d.roughness,
    scene.stage.exposureEv,
    BigInt(scene.seed >>> 0),
    scene.cyberFluid3d.flowSpeed,
    scene.cyberFluid3d.chromaticShift,
    backdropToMode(scene.stage.backdrop),
    rr,
    rg,
    rb,
    scene.stage.rimIntensity,
    scene.cyberFluid3d.turbulence,
    scene.cyberFluid3d.viscosity,
    scene.cyberFluid3d.fresnelExp,
    scene.cyberFluid3d.iridescenceShift,
    scene.stage.keyAngleDeg,
    scene.stage.fillRatio,
  );
  syncSlotOverride(
    0,
    scene.standard3d.capOverride,
    scene.standard3d.color,
    scene.standard3d.metalness,
    scene.standard3d.roughness,
  );
  syncSlotOverride(
    1,
    scene.standard3d.bevelOverride,
    scene.standard3d.color,
    scene.standard3d.metalness,
    scene.standard3d.roughness,
  );
  syncSlotOverride(
    2,
    scene.standard3d.sideOverride,
    scene.standard3d.color,
    scene.standard3d.metalness,
    scene.standard3d.roughness,
  );
  set_pbr_optics(
    scene.standard3d.clearcoat,
    scene.standard3d.clearcoatRoughness,
    scene.standard3d.anisotropy,
    scene.standard3d.sheen,
    scene.standard3d.envIntensity,
    scene.cyberFluid3d.ior,
    scene.cyberFluid3d.iridescence,
    0,
    scene.stage.envPreset,
  );
  set_compositor_params(
    scene.stage.bloomEnabled,
    scene.stage.bloomThreshold,
    scene.stage.bloomIntensity,
    scene.stage.halation,
    scene.stage.grainStrength,
    scene.stage.vignette,
    scene.stage.chromaticAberration,
  );
}

export function getMaxExportDimension(): number {
  if (!wasmReady) return 2048;
  try {
    return Math.max(512, max_export_dimension());
  } catch {
    return 2048;
  }
}

export async function exportWgpuPngBlob(
  width: number,
  height: number,
  timeS: number,
  transparentBg: boolean,
): Promise<Blob> {
  if (!wasmReady) {
    throw new Error('WASM viewport is not initialized');
  }
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const rgba = await export_frame_rgba(w, h, timeS, transparentBg);
  if (rgba.length !== w * h * 4) {
    throw new Error(`Unexpected export buffer size: got ${rgba.length}, expected ${w * h * 4}`);
  }
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for PNG encoding');
  }
  const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const imageData = new ImageData(new Uint8ClampedArray(clamped), w, h);
  ctx.putImageData(imageData, 0, 0);
  return await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG encoding failed'));
    }, 'image/png');
  });
}

export function syncOrbitCamera(azimuth: number, elevation: number, distance: number): void {
  if (!wasmReady) return;
  set_orbit_camera(azimuth, elevation, distance);
}

export function syncCameraLensPan(fovDeg: number, targetX: number, targetY: number): void {
  if (!wasmReady) return;
  set_camera_lens_pan(fovDeg, targetX, targetY);
}

export function syncResizeViewport(width: number, height: number): void {
  if (!wasmReady) return;
  resize_viewport(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
}

export function drawViewportFrame(timeS: number): void {
  if (!wasmReady) return;
  try {
    render_frame(timeS);
  } catch {
    // Ignore transient surface loss during resize
  }
}

export type FontMountResult =
  | { ok: true; glyphCount: number }
  | { ok: false; error: string };

export function mountFontBytes(bytes: Uint8Array): FontMountResult {
  if (!wasmReady) {
    return { ok: false, error: 'WASM runtime is not ready' };
  }
  try {
    const glyphCount = load_font_bytes(bytes);
    return { ok: true, glyphCount };
  } catch (err) {
    const error = typeof err === 'string' ? err : err instanceof Error ? err.message : 'Invalid font file';
    return { ok: false, error };
  }
}

export function clearMountedFont(): void {
  if (!wasmReady) return;
  try {
    clear_font_bytes();
  } catch {
    // Ignore
  }
}
