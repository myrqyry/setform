import initWasm, {
  default_scene_json,
  eval_seed_sequence,
  migrate_legacy_json,
  render_config_json,
  shape_text_metrics,
} from './wasm/setform_wasm';
import {
  AspectRatio,
  BackdropPreset,
  DEFAULT_SCENE,
  MigrationReport,
  SceneIr,
  migrateLegacyPayload,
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

function mapBackdrop(raw: unknown): BackdropPreset {
  switch (raw) {
    case 'darkroom':
    case 'darkroom-slate':
      return 'darkroom-slate';
    case 'studio-gray':
    case 'studio-grid':
      return 'studio-grid';
    case 'matte-paper':
    case 'warm-proof':
      return 'warm-proof';
    case 'checker':
    case 'transparent':
      return 'transparent';
    default:
      return 'void-black';
  }
}

function mapAspect(raw: unknown): AspectRatio {
  if (raw === '16:9' || raw === '9:16' || raw === '1:1' || raw === '4:5' || raw === '21:9') {
    return raw;
  }
  return '16:9';
}

function mapRustSceneToUi(rustScene: Record<string, unknown>): SceneIr {
  const t = (rustScene.type as Record<string, unknown> | undefined) ?? {};
  const ep = (rustScene.effectParams as Record<string, unknown> | undefined) ?? {};
  const std = (ep.standard as Record<string, unknown> | undefined) ?? {};
  const cyb = (ep.cyberFluid as Record<string, unknown> | undefined) ?? {};
  const st = (rustScene.stage as Record<string, unknown> | undefined) ?? {};

  return {
    schemaVersion: typeof rustScene.schemaVersion === 'number' ? rustScene.schemaVersion : 1,
    seed: typeof rustScene.seed === 'number' ? rustScene.seed >>> 0 : DEFAULT_SCENE.seed,
    effect: rustScene.effect === 'cyber-fluid-3d' ? 'cyber-fluid-3d' : 'standard-3d',
    type: {
      text: typeof t.text === 'string' && t.text.length > 0 ? t.text : DEFAULT_SCENE.type.text,
      fontSlug: typeof t.fontSlug === 'string' && t.fontSlug.length > 0 ? t.fontSlug : DEFAULT_SCENE.type.fontSlug,
      fontSize: typeof t.size === 'number' ? Math.max(28, Math.min(140, Math.round(t.size * 96))) : DEFAULT_SCENE.type.fontSize,
      lineHeight: typeof t.lineHeight === 'number' ? t.lineHeight : DEFAULT_SCENE.type.lineHeight,
      tracking: typeof t.tracking === 'number' ? t.tracking : DEFAULT_SCENE.type.tracking,
      alignment: DEFAULT_SCENE.type.alignment,
    },
    standard3d: {
      extrusionDepth: typeof std.depth === 'number' ? Math.max(0, Math.min(28, Math.round(std.depth * 36))) : DEFAULT_SCENE.standard3d.extrusionDepth,
      bevelSize: typeof std.bevelSize === 'number' ? std.bevelSize : DEFAULT_SCENE.standard3d.bevelSize,
      bevelSegments: typeof std.bevelSegments === 'number' ? std.bevelSegments : DEFAULT_SCENE.standard3d.bevelSegments,
      metalness: typeof std.metalness === 'number' ? std.metalness : DEFAULT_SCENE.standard3d.metalness,
      roughness: typeof std.roughness === 'number' ? std.roughness : DEFAULT_SCENE.standard3d.roughness,
      color: typeof std.color === 'string' ? std.color : DEFAULT_SCENE.standard3d.color,
    },
    cyberFluid3d: {
      flowSpeed: typeof cyb.flowSpeed === 'number' ? cyb.flowSpeed : DEFAULT_SCENE.cyberFluid3d.flowSpeed,
      turbulence: typeof cyb.distortion === 'number' ? cyb.distortion : DEFAULT_SCENE.cyberFluid3d.turbulence,
      chromaticShift: typeof cyb.chromaticShift === 'number' ? cyb.chromaticShift : DEFAULT_SCENE.cyberFluid3d.chromaticShift,
      viscosity: typeof cyb.viscosity === 'number' ? cyb.viscosity : DEFAULT_SCENE.cyberFluid3d.viscosity,
      ior: DEFAULT_SCENE.cyberFluid3d.ior,
      iridescence: typeof cyb.rimBoost === 'number' ? cyb.rimBoost : DEFAULT_SCENE.cyberFluid3d.iridescence,
    },
    stage: {
      backdrop: mapBackdrop(st.backdrop),
      aspectRatio: mapAspect(st.aspect),
      showCropMarks: typeof st.showCropMarks === 'boolean' ? st.showCropMarks : DEFAULT_SCENE.stage.showCropMarks,
      exposureEv: typeof st.exposureEv === 'number' ? st.exposureEv : DEFAULT_SCENE.stage.exposureEv,
      tiltX: DEFAULT_SCENE.stage.tiltX,
      tiltY: typeof st.softboxAngleDeg === 'number' ? Math.round((st.softboxAngleDeg - 38) * 0.6 + 12) : DEFAULT_SCENE.stage.tiltY,
      durationSec: typeof rustScene.durationS === 'number' ? rustScene.durationS : DEFAULT_SCENE.stage.durationSec,
      fps: typeof rustScene.fps === 'number' ? rustScene.fps : DEFAULT_SCENE.stage.fps,
    },
  };
}

export function getDefaultSceneFromWasm(): SceneIr | null {
  if (!wasmReady) return null;
  try {
    const parsed = JSON.parse(default_scene_json()) as Record<string, unknown>;
    return mapRustSceneToUi(parsed);
  } catch {
    return null;
  }
}

export function migrateJsonWithWasmFallback(rawText: string): MigrationReport & { viaWasm: boolean } {
  if (wasmReady) {
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (parsed.schemaVersion === 1 && parsed.type && parsed.stage && !('effectParams' in parsed)) {
        const local = migrateLegacyPayload(rawText);
        return { ...local, viaWasm: false };
      }

      const rawReport = JSON.parse(migrate_legacy_json(rawText)) as {
        error?: string;
        scene?: Record<string, unknown>;
        repairs?: string[];
        sourceFormat?: string;
      };
      if (rawReport.error || !rawReport.scene) {
        throw new Error(rawReport.error ?? 'Invalid migration payload');
      }
      return {
        scene: mapRustSceneToUi(rawReport.scene),
        sourceFormat: rawReport.sourceFormat === 'setform' ? 'setform' : 'anitxt-legacy',
        repairedFields: rawReport.repairs ?? [],
        warnings: [],
        viaWasm: true,
      };
    } catch {
      // Fall back to pure JS migrator if WASM returns an error on a valid setform schema.
    }
  }
  return { ...migrateLegacyPayload(rawText), viaWasm: false };
}

export function evalSeedPreview(seed: number, count = 4): SeedSequenceResult {
  const normalized = seed >>> 0;
  if (wasmReady) {
    try {
      const parsed = JSON.parse(eval_seed_sequence(BigInt(normalized), count)) as SeedSequenceResult;
      return {
        seedHex: parsed.seedHex,
        values: parsed.values,
      };
    } catch {
      // Fall through to deterministic JS preview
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
      // Fall through to JS approximation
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
      // Fall through to static defaults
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
