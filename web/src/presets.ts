import {
  AspectRatio,
  BackdropPreset,
  CameraConfig,
  CyberFluid3dParams,
  DEFAULT_CAMERA,
  DEFAULT_SCENE,
  EffectKind,
  EnvPreset,
  LiquidMeltParams,
  RIPPLE_PALETTES,
  RippleEchoParams,
  SceneIr,
  Standard3dParams,
} from './types';

export type PresetCategory = 'Metallic' | 'Signature' | 'Editorial' | 'Gloss' | 'Matte' | 'Kinetic' | 'Glass' | 'Thermal' | 'Print';

export const PRESET_CATEGORIES: readonly PresetCategory[] = [
  'Metallic',
  'Signature',
  'Editorial',
  'Gloss',
  'Matte',
  'Kinetic',
  'Glass',
  'Thermal',
  'Print',
];

export interface ApplyLayerMask {
  material: boolean;
  lighting: boolean;
  backdrop: boolean;
  camera: boolean;
  format: boolean;
}

export const DEFAULT_APPLY_MASK: ApplyLayerMask = {
  material: true,
  lighting: true,
  backdrop: true,
  camera: false,
  format: false,
};

export interface PresetLightingPatch {
  keyAngleDeg?: number;
  fillRatio?: number;
  rimColor?: string;
  rimIntensity?: number;
  exposureEv?: number;
  envPreset?: EnvPreset;
  bloomEnabled?: boolean;
  bloomThreshold?: number;
  bloomIntensity?: number;
  halation?: number;
  grainStrength?: number;
  vignette?: number;
  chromaticAberration?: number;
}

export interface PresetBackdropPatch {
  backdrop?: BackdropPreset;
  showCropMarks?: boolean;
}

export interface PresetFormatPatch {
  aspectRatio?: AspectRatio;
  durationSec?: number;
  fps?: number;
  seed?: number;
}

export interface PresetPatch {
  standard3d?: Partial<Standard3dParams>;
  cyberFluid3d?: Partial<CyberFluid3dParams>;
  rippleEcho?: Partial<RippleEchoParams>;
  liquidMelt?: Partial<LiquidMeltParams>;
  lighting?: PresetLightingPatch;
  backdrop?: PresetBackdropPatch;
  camera?: Partial<CameraConfig>;
  meltCamera?: Pick<Partial<LiquidMeltParams>, 'rotX' | 'rotY' | 'rotZ' | 'fov'>;
  format?: PresetFormatPatch;
}

export interface PresetManifest {
  id: string;
  label: string;
  category: PresetCategory;
  engine: EffectKind;
  engineTag: string;
  tags: string[];
  blurb: string;
  recommendedAspect: AspectRatio;
  swatchBg: string;
  swatchPrimary: string;
  swatchAccent: string;
  patch: PresetPatch;
  baselineRevision: number;
}

export const SHOWCASE_PRESETS: PresetManifest[] = [
  {
    id: 'mercury-proof',
    label: 'Mercury Proof',
    category: 'Metallic',
    engine: 'standard-3d',
    engineTag: 'STD 3D',
    tags: ['chrome', 'mirror', 'metallic', 'round'],
    blurb: 'Mirror-polished liquid silver with rounded bevels & cool stripbox rim.',
    recommendedAspect: '16:9',
    swatchBg: '#0B0B0D',
    swatchPrimary: '#ECEEF2',
    swatchAccent: '#B8D4FF',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 18,
        bevelSize: 0.08,
        bevelSegments: 6,
        bevelProfile: 'round',
        metalness: 1.0,
        roughness: 0.06,
        clearcoat: 0.3,
        clearcoatRoughness: 0.04,
        anisotropy: 0.0,
        color: '#ECEEF2',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: undefined,
      },
      lighting: {
        keyAngleDeg: 32,
        fillRatio: 0.35,
        rimColor: '#B8D4FF',
        rimIntensity: 2.2,
        exposureEv: 0.15,
        envPreset: 'chrome-cyclorama',
      },
      backdrop: { backdrop: 'void-black' },
      camera: { azimuth: 0.28, elevation: 0.16, distance: 4.6, fovDeg: 38, targetX: 0, targetY: 0 },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'obsidian-safelight',
    label: 'Obsidian Safelight',
    category: 'Signature',
    engine: 'standard-3d',
    engineTag: 'STD 3D',
    tags: ['signature', 'darkroom', 'orange', 'chamfer', 'dual-finish'],
    blurb: 'Matte obsidian faces framed by glowing anodized safelight bevels.',
    recommendedAspect: '16:9',
    swatchBg: '#121216',
    swatchPrimary: '#24242A',
    swatchAccent: '#E85D2A',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 22,
        bevelSize: 0.05,
        bevelSegments: 2,
        bevelProfile: 'chamfer',
        metalness: 0.18,
        roughness: 0.56,
        clearcoat: 0.2,
        clearcoatRoughness: 0.12,
        anisotropy: 0.0,
        color: '#18181D',
        capOverride: { color: '#141418', metalness: 0.1, roughness: 0.62 },
        bevelOverride: { color: '#E85D2A', metalness: 0.85, roughness: 0.22, emissive: 0.35 },
        sideOverride: { color: '#E85D2A', metalness: 0.82, roughness: 0.28 },
      },
      lighting: {
        keyAngleDeg: 36,
        fillRatio: 0.4,
        rimColor: '#E85D2A',
        rimIntensity: 2.6,
        exposureEv: 0.25,
        envPreset: 'darkroom-stripboxes',
      },
      backdrop: { backdrop: 'darkroom-slate' },
      camera: { azimuth: 0.32, elevation: 0.14, distance: 4.8, fovDeg: 40, targetX: 0, targetY: 0 },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'monolith-brass',
    label: 'Monolith Brass',
    category: 'Metallic',
    engine: 'standard-3d',
    engineTag: 'STD 3D',
    tags: ['brass', 'gold', 'stepped', 'anisotropic', 'metallic'],
    blurb: 'Deep stepped brass extrusion with warm raking key & brushed grain.',
    recommendedAspect: '16:9',
    swatchBg: '#151310',
    swatchPrimary: '#C9A45C',
    swatchAccent: '#F3D79B',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 26,
        bevelSize: 0.06,
        bevelSegments: 3,
        bevelProfile: 'stepped',
        metalness: 0.96,
        roughness: 0.24,
        clearcoat: 0.0,
        anisotropy: 0.72,
        color: '#C9A45C',
        capOverride: undefined,
        bevelOverride: { color: '#E2C37E', metalness: 0.98, roughness: 0.14 },
        sideOverride: { color: '#8F6F36', metalness: 0.94, roughness: 0.32 },
      },
      lighting: {
        keyAngleDeg: -42,
        fillRatio: 0.55,
        rimColor: '#FFE0A3',
        rimIntensity: 1.65,
        exposureEv: 0.1,
        envPreset: 'warm-editorial',
      },
      backdrop: { backdrop: 'darkroom-slate' },
      camera: { azimuth: -0.38, elevation: 0.18, distance: 5.0, fovDeg: 38, targetX: 0, targetY: 0 },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'vellum-emboss',
    label: 'Vellum Emboss',
    category: 'Editorial',
    engine: 'standard-3d',
    engineTag: 'STD 3D',
    tags: ['paper', 'editorial', 'light', 'pillow', 'matte'],
    blurb: 'Low-relief cotton stock emboss on warm proof paper.',
    recommendedAspect: '4:5',
    swatchBg: '#F2F0EA',
    swatchPrimary: '#D8D2C5',
    swatchAccent: '#8C857B',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 6,
        bevelSize: 0.1,
        bevelSegments: 6,
        bevelProfile: 'pillow',
        metalness: 0.0,
        roughness: 0.78,
        clearcoat: 0.0,
        sheen: 0.45,
        color: '#ECE8DE',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: { color: '#DCD6C9', metalness: 0.0, roughness: 0.85 },
      },
      lighting: {
        keyAngleDeg: 48,
        fillRatio: 1.15,
        rimColor: '#FFFFFF',
        rimIntensity: 0.4,
        exposureEv: 0.05,
        envPreset: 'warm-editorial',
      },
      backdrop: { backdrop: 'warm-proof' },
      camera: { azimuth: 0.14, elevation: 0.12, distance: 4.5, fovDeg: 36, targetX: 0, targetY: 0 },
      format: { aspectRatio: '4:5' },
    },
  },
  {
    id: 'cobalt-lacquer',
    label: 'Cobalt Lacquer',
    category: 'Gloss',
    engine: 'standard-3d',
    engineTag: 'STD 3D',
    tags: ['cobalt', 'blue', 'clearcoat', 'gloss', 'enamel'],
    blurb: 'Wet automotive cobalt enamel with crisp clearcoat & cyan edge light.',
    recommendedAspect: '16:9',
    swatchBg: '#0E1220',
    swatchPrimary: '#1D4ED8',
    swatchAccent: '#4CE0D2',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 14,
        bevelSize: 0.09,
        bevelSegments: 8,
        bevelProfile: 'round',
        metalness: 0.15,
        roughness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        color: '#1239B8',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: { color: '#0B2378', metalness: 0.25, roughness: 0.16 },
      },
      lighting: {
        keyAngleDeg: 28,
        fillRatio: 0.5,
        rimColor: '#4CE0D2',
        rimIntensity: 2.1,
        exposureEv: 0.15,
        envPreset: 'darkroom-stripboxes',
      },
      backdrop: { backdrop: 'darkroom-slate' },
      camera: { azimuth: 0.34, elevation: 0.2, distance: 4.7, fovDeg: 40, targetX: 0, targetY: 0 },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'brutalist-cast',
    label: 'Brutalist Cast',
    category: 'Matte',
    engine: 'standard-3d',
    engineTag: 'STD 3D',
    tags: ['concrete', 'matte', 'sharp', 'brutalist', 'poster'],
    blurb: 'Heavy architectural concrete slab carved by a raking 78° side key.',
    recommendedAspect: '4:5',
    swatchBg: '#101114',
    swatchPrimary: '#8B8D90',
    swatchAccent: '#C5C7CB',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 28,
        bevelSize: 0.02,
        bevelSegments: 1,
        bevelProfile: 'sharp',
        metalness: 0.0,
        roughness: 0.88,
        clearcoat: 0.0,
        color: '#8B8D90',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: { color: '#6E7074', metalness: 0.0, roughness: 0.92 },
      },
      lighting: {
        keyAngleDeg: 78,
        fillRatio: 0.18,
        rimColor: '#D4D8DF',
        rimIntensity: 0.6,
        exposureEv: 0.0,
        envPreset: 'darkroom-stripboxes',
      },
      backdrop: { backdrop: 'void-black' },
      camera: { azimuth: 0.42, elevation: -0.22, distance: 5.1, fovDeg: 46, targetX: 0, targetY: 0 },
      format: { aspectRatio: '4:5' },
    },
  },
  {
    id: 'dichroic-oil',
    label: 'Dichroic Oil',
    category: 'Kinetic',
    engine: 'cyber-fluid-3d',
    engineTag: 'FLUID 3D',
    tags: ['iridescent', 'oil', 'violet', 'kinetic', 'fluid'],
    blurb: 'Slow iridescent oil-slick skin with violet grazing spectral shift.',
    recommendedAspect: '16:9',
    swatchBg: '#0B0B0D',
    swatchPrimary: '#94A3B8',
    swatchAccent: '#6C5CE7',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 16,
        bevelSize: 0.07,
        bevelSegments: 6,
        bevelProfile: 'round',
        metalness: 0.92,
        roughness: 0.14,
        color: '#14151C',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: undefined,
      },
      cyberFluid3d: {
        flowSpeed: 0.85,
        turbulence: 0.42,
        viscosity: 0.72,
        chromaticShift: 0.78,
        fresnelExp: 1.8,
        iridescenceShift: 7.4,
        ior: 1.48,
        iridescence: 0.95,
      },
      lighting: {
        keyAngleDeg: 30,
        fillRatio: 0.35,
        rimColor: '#6C5CE7',
        rimIntensity: 2.3,
        exposureEv: 0.2,
        envPreset: 'neon-grid',
      },
      backdrop: { backdrop: 'void-black' },
      camera: { azimuth: 0.26, elevation: 0.16, distance: 4.7, fovDeg: 42, targetX: 0, targetY: 0 },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'acid-foil',
    label: 'Acid Foil',
    category: 'Kinetic',
    engine: 'cyber-fluid-3d',
    engineTag: 'FLUID 3D',
    tags: ['acid', 'lime', 'cyan', 'foil', 'kinetic'],
    blurb: 'High-contrast chartreuse foil warping under cyan rim wash.',
    recommendedAspect: '1:1',
    swatchBg: '#0D1014',
    swatchPrimary: '#D7FF3B',
    swatchAccent: '#00E5FF',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 14,
        bevelSize: 0.06,
        bevelSegments: 4,
        bevelProfile: 'chamfer',
        metalness: 0.95,
        roughness: 0.12,
        color: '#D7FF3B',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: undefined,
      },
      cyberFluid3d: {
        flowSpeed: 1.35,
        turbulence: 0.68,
        viscosity: 0.3,
        chromaticShift: 0.55,
        fresnelExp: 3.4,
        iridescenceShift: 5.2,
        ior: 1.42,
        iridescence: 0.9,
      },
      lighting: {
        keyAngleDeg: -26,
        fillRatio: 0.42,
        rimColor: '#00E5FF',
        rimIntensity: 2.4,
        exposureEv: 0.12,
        envPreset: 'neon-grid',
      },
      backdrop: { backdrop: 'void-black' },
      camera: { azimuth: -0.22, elevation: 0.12, distance: 4.6, fovDeg: 44, targetX: 0, targetY: 0 },
      format: { aspectRatio: '1:1' },
    },
  },
  {
    id: 'smoked-quartz',
    label: 'Smoked Quartz',
    category: 'Glass',
    engine: 'cyber-fluid-3d',
    engineTag: 'FLUID 3D',
    tags: ['glass', 'quartz', 'refractive', 'steel', 'cool'],
    blurb: 'Viscous smoked crystal with crisp Fresnel edges & cool glacier glint.',
    recommendedAspect: '16:9',
    swatchBg: '#12151B',
    swatchPrimary: '#CBD5E1',
    swatchAccent: '#A8DADC',
    baselineRevision: 1,
    patch: {
      standard3d: {
        extrusionDepth: 20,
        bevelSize: 0.09,
        bevelSegments: 8,
        bevelProfile: 'round',
        metalness: 0.35,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        color: '#475569',
        capOverride: undefined,
        bevelOverride: undefined,
        sideOverride: undefined,
      },
      cyberFluid3d: {
        flowSpeed: 0.35,
        turbulence: 0.24,
        viscosity: 0.88,
        chromaticShift: 0.42,
        ior: 1.54,
        fresnelExp: 4.2,
        iridescenceShift: 2.1,
        iridescence: 0.55,
      },
      lighting: {
        keyAngleDeg: 44,
        fillRatio: 0.5,
        rimColor: '#A8DADC',
        rimIntensity: 2.0,
        exposureEv: 0.18,
        envPreset: 'chrome-cyclorama',
      },
      backdrop: { backdrop: 'darkroom-slate' },
      camera: { azimuth: 0.36, elevation: 0.18, distance: 4.8, fovDeg: 38, targetX: 0, targetY: 0 },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'thermal-melt',
    label: 'Thermal Melt',
    category: 'Thermal',
    engine: 'liquid-melt',
    engineTag: 'MELT SIM',
    tags: ['thermal', 'infrared', 'drip', 'simulation'],
    blurb: 'Infrared drip field tilted on a steep camera plane with halo bloom.',
    recommendedAspect: '16:9',
    swatchBg: '#0B0B0D',
    swatchPrimary: '#F53324',
    swatchAccent: '#0DB8EB',
    baselineRevision: 1,
    patch: {
      liquidMelt: {
        flowSubsteps: 4,
        prewarmSteps: 110,
        dropReach: 6.4,
        surfaceTension: 0.14,
        neckBreak: 0.032,
        dissolve: 0.24,
        glow: 0.52,
        fatness: 0.46,
        filmGrain: 0.12,
        baseColor: '#0D1747',
        midColor: '#0DB8EB',
        hotColor: '#F53324',
      },
      meltCamera: { rotX: -1.15, rotY: 0.04, rotZ: 0.75, fov: 48 },
      backdrop: { backdrop: 'void-black' },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'molten-copper',
    label: 'Molten Copper',
    category: 'Thermal',
    engine: 'liquid-melt',
    engineTag: 'MELT SIM',
    tags: ['copper', 'forge', 'amber', 'upright', 'thermal'],
    blurb: 'Viscous upright forge drips glowing from bronze to molten amber.',
    recommendedAspect: '4:5',
    swatchBg: '#120C0A',
    swatchPrimary: '#FFD166',
    swatchAccent: '#C85A24',
    baselineRevision: 1,
    patch: {
      liquidMelt: {
        flowSubsteps: 3,
        prewarmSteps: 85,
        dropReach: 3.8,
        surfaceTension: 0.28,
        neckBreak: 0.018,
        dissolve: 0.12,
        glow: 0.28,
        fatness: 0.54,
        filmGrain: 0.08,
        baseColor: '#2A0E08',
        midColor: '#C85A24',
        hotColor: '#FFD166',
      },
      meltCamera: { rotX: -0.25, rotY: 0.18, rotZ: 0.0, fov: 44 },
      backdrop: { backdrop: 'void-black' },
      format: { aspectRatio: '4:5' },
    },
  },
  {
    id: 'editorial-echo',
    label: 'Editorial Echo',
    category: 'Print',
    engine: 'ripple-echo',
    engineTag: 'ECHO 2D',
    tags: ['gold', 'mono', 'editorial', 'horizon', 'print'],
    blurb: 'Monochrome brass horizon stack receding smoothly behind ivory cap.',
    recommendedAspect: '16:9',
    swatchBg: '#0B0B0D',
    swatchPrimary: '#F2F0EA',
    swatchAccent: '#CAA14E',
    baselineRevision: 1,
    patch: {
      rippleEcho: {
        palette: 'mono',
        colors: ['#CAA14E', '#8F7434', '#E3C078', '#2B2418'],
        capColor: '#F2F0EA',
        vanishShape: 'line',
        lineWidth: 28,
        density: 56,
        wave: 4,
        speed: 32,
        anchorY: 0.3,
        vanishY: 0.8,
        convergence: 1.9,
      },
      backdrop: { backdrop: 'void-black' },
      format: { aspectRatio: '16:9' },
    },
  },
  {
    id: 'neon-tunnel',
    label: 'Neon Tunnel',
    category: 'Kinetic',
    engine: 'ripple-echo',
    engineTag: 'ECHO 2D',
    tags: ['neon', 'tunnel', 'point', 'kinetic', 'magenta'],
    blurb: 'High-density point-vanish vortex pulsing in cyber magenta & cyan.',
    recommendedAspect: '1:1',
    swatchBg: '#0B0B0D',
    swatchPrimary: '#00E5FF',
    swatchAccent: '#FF2E88',
    baselineRevision: 1,
    patch: {
      rippleEcho: {
        palette: 'neon',
        colors: [...RIPPLE_PALETTES.neon] as [string, string, string, string],
        capColor: '#EDEBE4',
        vanishShape: 'point',
        lineWidth: 10,
        density: 88,
        wave: 24,
        speed: 95,
        anchorY: 0.34,
        vanishY: 0.78,
        convergence: 1.65,
      },
      backdrop: { backdrop: 'void-black' },
      format: { aspectRatio: '1:1' },
    },
  },
  {
    id: 'blueprint-proof',
    label: 'Proof Blueprint',
    category: 'Print',
    engine: 'ripple-echo',
    engineTag: 'ECHO 2D',
    tags: ['blueprint', 'cyanotype', 'technical', 'print'],
    blurb: 'Technical cyanotype echo bands aligned to darkroom registration grid.',
    recommendedAspect: '21:9',
    swatchBg: '#0E0E12',
    swatchPrimary: '#EDEBE4',
    swatchAccent: '#5B83C4',
    baselineRevision: 1,
    patch: {
      rippleEcho: {
        palette: 'ocean',
        colors: ['#EDEBE4', '#5B83C4', '#1E293B', '#0F172A'],
        capColor: '#F2F0EA',
        vanishShape: 'line',
        lineWidth: 34,
        density: 42,
        wave: 2,
        speed: 24,
        anchorY: 0.32,
        vanishY: 0.82,
        convergence: 1.5,
      },
      backdrop: { backdrop: 'studio-grid' },
      format: { aspectRatio: '21:9' },
    },
  },
];

export function getPresetById(id: string | undefined): PresetManifest | undefined {
  if (!id) return undefined;
  return SHOWCASE_PRESETS.find((p) => p.id === id);
}

/**
 * Compute the full baseline `SceneIr` for the active preset (or `DEFAULT_SCENE` if none),
 * used by `SliderRow` (`E-13`) for modified-value indicators and double-click resets.
 */
export function getPresetBaselineScene(presetId: string | undefined): SceneIr {
  const preset = getPresetById(presetId);
  if (!preset) return DEFAULT_SCENE;
  return applyPreset(DEFAULT_SCENE, preset, {
    material: true,
    lighting: true,
    backdrop: true,
    camera: true,
    format: true,
  });
}

/**
 * Pure selective-layer preset application (`E-02`).
 * Always preserves user specimen text, fontSlug, fontSize, lineHeight, tracking, and alignment.
 */
export function applyPreset(
  current: SceneIr,
  preset: PresetManifest,
  mask: ApplyLayerMask = DEFAULT_APPLY_MASK,
): SceneIr {
  const next: SceneIr = {
    ...current,
    presetId: preset.id,
    type: { ...current.type },
    standard3d: { ...current.standard3d },
    cyberFluid3d: { ...current.cyberFluid3d },
    rippleEcho: {
      ...current.rippleEcho,
      colors: [...current.rippleEcho.colors] as [string, string, string, string],
    },
    liquidMelt: { ...current.liquidMelt },
    stage: {
      ...current.stage,
      camera: { ...current.stage.camera },
    },
  };

  if (mask.material) {
    next.effect = preset.engine;
    if (preset.patch.standard3d) {
      next.standard3d = {
        ...DEFAULT_SCENE.standard3d,
        ...current.standard3d,
        ...preset.patch.standard3d,
      };
      // Explicitly reset slot overrides if preset clears them
      if ('capOverride' in preset.patch.standard3d) next.standard3d.capOverride = preset.patch.standard3d.capOverride;
      if ('bevelOverride' in preset.patch.standard3d) next.standard3d.bevelOverride = preset.patch.standard3d.bevelOverride;
      if ('sideOverride' in preset.patch.standard3d) next.standard3d.sideOverride = preset.patch.standard3d.sideOverride;
    }
    if (preset.patch.cyberFluid3d) {
      next.cyberFluid3d = {
        ...current.cyberFluid3d,
        ...preset.patch.cyberFluid3d,
      };
    }
    if (preset.patch.rippleEcho) {
      const rp = preset.patch.rippleEcho;
      next.rippleEcho = {
        ...current.rippleEcho,
        ...rp,
        colors: rp.colors
          ? ([...rp.colors] as [string, string, string, string])
          : next.rippleEcho.colors,
      };
    }
    if (preset.patch.liquidMelt) {
      // Preserve current melt camera angles unless camera layer is also enabled
      const { rotX: _rx, rotY: _ry, rotZ: _rz, fov: _fov, ...matMelt } = preset.patch.liquidMelt;
      next.liquidMelt = {
        ...current.liquidMelt,
        ...matMelt,
      };
    }
  }

  if (mask.lighting && preset.patch.lighting) {
    const l = preset.patch.lighting;
    if (l.keyAngleDeg !== undefined) next.stage.keyAngleDeg = l.keyAngleDeg;
    if (l.fillRatio !== undefined) next.stage.fillRatio = l.fillRatio;
    if (l.rimColor !== undefined) next.stage.rimColor = l.rimColor;
    if (l.rimIntensity !== undefined) next.stage.rimIntensity = l.rimIntensity;
    if (l.exposureEv !== undefined) next.stage.exposureEv = l.exposureEv;
    if (l.envPreset !== undefined) next.stage.envPreset = l.envPreset;
    next.stage.bloomEnabled = l.bloomEnabled ?? DEFAULT_SCENE.stage.bloomEnabled;
    next.stage.bloomThreshold = l.bloomThreshold ?? DEFAULT_SCENE.stage.bloomThreshold;
    next.stage.bloomIntensity = l.bloomIntensity ?? DEFAULT_SCENE.stage.bloomIntensity;
    next.stage.halation = l.halation ?? DEFAULT_SCENE.stage.halation;
    next.stage.grainStrength = l.grainStrength ?? DEFAULT_SCENE.stage.grainStrength;
    next.stage.vignette = l.vignette ?? DEFAULT_SCENE.stage.vignette;
    next.stage.chromaticAberration = l.chromaticAberration ?? DEFAULT_SCENE.stage.chromaticAberration;
  }

  if (mask.backdrop && preset.patch.backdrop) {
    const b = preset.patch.backdrop;
    if (b.backdrop !== undefined) next.stage.backdrop = b.backdrop;
    if (b.showCropMarks !== undefined) next.stage.showCropMarks = b.showCropMarks;
  }

  if (mask.camera) {
    if (preset.patch.camera) {
      next.stage.camera = { ...DEFAULT_CAMERA, ...current.stage.camera, ...preset.patch.camera };
    }
    if (preset.patch.meltCamera) {
      next.liquidMelt = { ...next.liquidMelt, ...preset.patch.meltCamera };
    }
  }

  if (mask.format && preset.patch.format) {
    const f = preset.patch.format;
    if (f.aspectRatio !== undefined) next.stage.aspectRatio = f.aspectRatio;
    if (f.durationSec !== undefined) next.stage.durationSec = f.durationSec;
    if (f.fps !== undefined) next.stage.fps = f.fps;
    if (f.seed !== undefined) next.seed = f.seed >>> 0;
  }

  return next;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const r = toLin(parseInt(clean.slice(0, 2), 16) / 255);
  const g = toLin(parseInt(clean.slice(2, 4), 16) / 255);
  const b = toLin(parseInt(clean.slice(4, 6), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function backdropApproxHex(backdrop: BackdropPreset): string | null {
  switch (backdrop) {
    case 'void-black':
      return '#0B0B0D';
    case 'darkroom-slate':
      return '#121216';
    case 'studio-grid':
      return '#0E0E12';
    case 'warm-proof':
      return '#F2F0EA';
    case 'chroma-green':
      return '#00B140';
    case 'transparent':
      return null;
  }
}

export function getForegroundBackdropContrast(scene: SceneIr): number | null {
  const bgHex = backdropApproxHex(scene.stage.backdrop);
  if (!bgHex) return null;
  let fgHex = scene.standard3d.capOverride?.color ?? scene.standard3d.color;
  if (scene.effect === 'ripple-echo') {
    fgHex = scene.rippleEcho.capColor;
  } else if (scene.effect === 'liquid-melt') {
    fgHex = scene.liquidMelt.hotColor;
  }
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
