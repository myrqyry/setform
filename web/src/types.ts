export const SCHEMA_VERSION = 2;
export const DEFAULT_SEED = 0x5e7f0f1a;

export type EffectKind = 'standard-3d' | 'cyber-fluid-3d' | 'ripple-echo' | 'liquid-melt';

export type BackdropPreset =
  | 'void-black'
  | 'darkroom-slate'
  | 'warm-proof'
  | 'studio-grid'
  | 'chroma-green'
  | 'transparent';

export type AspectRatio = '16:9' | '4:5' | '1:1' | '9:16' | '21:9';

export type TextAlignment = 'left' | 'center' | 'right';

export type BevelProfile = 'sharp' | 'chamfer' | 'round' | 'stepped' | 'cove' | 'pillow';

export type EnvPreset = 'darkroom-stripboxes' | 'chrome-cyclorama' | 'warm-editorial' | 'neon-grid';

export type RipplePaletteKey = 'retro' | 'sunset' | 'mono' | 'acid' | 'candy' | 'ocean' | 'neon' | 'earth';

export const RIPPLE_PALETTES: Record<RipplePaletteKey, readonly [string, string, string, string]> = {
  retro: ['#5b83c4', '#ee93b5', '#2f9585', '#e8863f'],
  sunset: ['#e85f6b', '#f2a65a', '#f7d366', '#8e6fc4'],
  mono: ['#caa14e', '#8f7434', '#e3c078', '#6f5928'],
  acid: ['#9fd45b', '#2fb8a6', '#f2e15a', '#4f7fc0'],
  candy: ['#ff8fb3', '#8fd9ff', '#ffe08f', '#c48fff'],
  ocean: ['#1f6f8b', '#3fb6a8', '#a8dadc', '#0b4f6c'],
  neon: ['#ff2e88', '#00e5ff', '#ffe600', '#7a3cff'],
  earth: ['#a9744f', '#7c9473', '#d9a441', '#5b4636'],
};

export interface MaterialSlotOverride {
  color?: string;
  metalness?: number;
  roughness?: number;
  emissive?: number;
}

export interface CameraConfig {
  azimuth: number;
  elevation: number;
  distance: number;
  fovDeg: number;
  targetX: number;
  targetY: number;
}

export type EchoRenderStyle = 'stack' | 'wire' | 'tunnel' | 'blueprint';

export interface RippleEchoParams {
  palette: RipplePaletteKey;
  colors: [string, string, string, string];
  speed: number;
  density: number;
  wave: number;
  lineWidth: number;
  vanishShape: 'line' | 'point';
  renderStyle: EchoRenderStyle;
  capColor: string;
  anchorY: number;
  vanishY: number;
  convergence: number;
}

export interface LiquidMeltParams {
  flowSubsteps: number;
  prewarmSteps: number;
  dropReach: number;
  surfaceTension: number;
  neckBreak: number;
  dissolve: number;
  glow: number;
  fatness: number;
  filmGrain: number;
  baseColor: string;
  midColor: string;
  hotColor: string;
  rotX: number;
  rotY: number;
  rotZ: number;
  fov: number;
}

export interface TypeConfig {
  text: string;
  fontSlug: string;
  fontSize: number;
  lineHeight: number;
  tracking: number;
  alignment: TextAlignment;
}

export interface Standard3dParams {
  extrusionDepth: number;
  bevelSize: number;
  bevelSegments: number;
  bevelProfile: BevelProfile;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  anisotropy: number;
  sheen: number;
  envIntensity: number;
  color: string;
  capOverride?: MaterialSlotOverride;
  bevelOverride?: MaterialSlotOverride;
  sideOverride?: MaterialSlotOverride;
}

export interface CyberFluid3dParams {
  flowSpeed: number;
  turbulence: number;
  chromaticShift: number;
  viscosity: number;
  ior: number;
  iridescence: number;
  fresnelExp: number;
  iridescenceShift: number;
  rimBoost: number;
  bloomStrength: number;
  accentColor: string;
}

export interface StageConfig {
  backdrop: BackdropPreset;
  aspectRatio: AspectRatio;
  showCropMarks: boolean;
  exposureEv: number;
  rimColor: string;
  rimIntensity: number;
  keyAngleDeg: number;
  fillRatio: number;
  envPreset: EnvPreset;
  bloomEnabled: boolean;
  bloomThreshold: number;
  bloomIntensity: number;
  halation: number;
  grainStrength: number;
  vignette: number;
  chromaticAberration: number;
  tiltX: number;
  tiltY: number;
  durationSec: number;
  fps: number;
  camera: CameraConfig;
}

export interface SceneIr {
  schemaVersion: number;
  seed: number;
  effect: EffectKind;
  presetId?: string;
  type: TypeConfig;
  standard3d: Standard3dParams;
  cyberFluid3d: CyberFluid3dParams;
  rippleEcho: RippleEchoParams;
  liquidMelt: LiquidMeltParams;
  stage: StageConfig;
}

export interface MigrationReport {
  scene: SceneIr;
  sourceFormat: 'anitxt-legacy' | 'setform';
  repairedFields: string[];
  warnings: string[];
}

export interface EffectEntry {
  id: EffectKind;
  label: string;
  tag: string;
  description: string;
  swatchBg: string;
  primary: string;
  accent: string;
}

export const EFFECT_ENTRIES: EffectEntry[] = [
  {
    id: 'standard-3d',
    label: 'Standard 3D',
    tag: 'WGPU · 3D',
    description: 'Extruded type with 3-softbox studio rig & AgX tone mapping.',
    swatchBg: '#121216',
    primary: '#EDEBE4',
    accent: '#E85D2A',
  },
  {
    id: 'cyber-fluid-3d',
    label: 'Cyberslop',
    tag: 'WGPU · FLUID',
    description: 'Deterministic iridescent displacement & Fresnel shader.',
    swatchBg: '#0E1016',
    primary: '#DCE2EC',
    accent: '#4CE0D2',
  },
  {
    id: 'ripple-echo',
    label: 'Ripple Echo',
    tag: 'CANVAS · 2D',
    description: 'Single-block converging echo bands toward a vanishing line or point.',
    swatchBg: '#161A22',
    primary: '#D4AB55',
    accent: '#00E5FF',
  },
  {
    id: 'liquid-melt',
    label: 'Liquid Melt',
    tag: 'WEBGL2 · SIM',
    description: 'Ping-pong thermal drip simulation on a 3D-tilted plane.',
    swatchBg: '#0B0B0D',
    primary: '#FF7A1A',
    accent: '#0AD7FF',
  },
];

export const DEFAULT_CAMERA: CameraConfig = {
  azimuth: 0.44,
  elevation: 0.22,
  distance: 4.1,
  fovDeg: 38,
  targetX: 0,
  targetY: 0,
};

export const DEFAULT_SCENE: SceneIr = {
  schemaVersion: SCHEMA_VERSION,
  seed: DEFAULT_SEED,
  effect: 'standard-3d',
  presetId: 'mercury-proof',
  type: {
    text: 'SET\nFORM',
    fontSlug: 'inter-display-black',
    fontSize: 96,
    lineHeight: 0.94,
    tracking: 0.04,
    alignment: 'center',
  },
  standard3d: {
    extrusionDepth: 20,
    bevelSize: 0.08,
    bevelSegments: 6,
    bevelProfile: 'round',
    metalness: 1.0,
    roughness: 0.06,
    clearcoat: 0.3,
    clearcoatRoughness: 0.04,
    anisotropy: 0.0,
    sheen: 0.15,
    envIntensity: 1.25,
    color: '#ECEEF2',
  },
  cyberFluid3d: {
    flowSpeed: 1.0,
    turbulence: 0.55,
    chromaticShift: 0.35,
    viscosity: 0.6,
    ior: 1.45,
    iridescence: 0.8,
    fresnelExp: 2.8,
    iridescenceShift: 3.8,
    rimBoost: 0.74,
    bloomStrength: 0.28,
    accentColor: '#E85D2A',
  },
  rippleEcho: {
    palette: 'neon',
    colors: [...RIPPLE_PALETTES.neon] as [string, string, string, string],
    speed: 70,
    density: 28,
    wave: 8,
    lineWidth: 14,
    vanishShape: 'line',
    renderStyle: 'stack',
    capColor: '#d4ab55',
    anchorY: 0.34,
    vanishY: 0.78,
    convergence: 1.7,
  },
  liquidMelt: {
    flowSubsteps: 4,
    prewarmSteps: 90,
    dropReach: 5.2,
    surfaceTension: 0.16,
    neckBreak: 0.035,
    dissolve: 0.23,
    glow: 0.35,
    fatness: 0.42,
    filmGrain: 0.1,
    baseColor: '#0D1747',
    midColor: '#0DB8EB',
    hotColor: '#F53324',
    rotX: -1.29,
    rotY: 0.04,
    rotZ: 0.92,
    fov: 50,
  },
  stage: {
    backdrop: 'void-black',
    aspectRatio: '16:9',
    showCropMarks: true,
    exposureEv: 0.15,
    rimColor: '#B8D4FF',
    rimIntensity: 2.2,
    keyAngleDeg: 32,
    fillRatio: 0.35,
    envPreset: 'chrome-cyclorama',
    bloomEnabled: true,
    bloomThreshold: 0.95,
    bloomIntensity: 0.34,
    halation: 0.08,
    grainStrength: 0.025,
    vignette: 0.24,
    chromaticAberration: 0.06,
    tiltX: -8,
    tiltY: 12,
    durationSec: 4,
    fps: 60,
    camera: { ...DEFAULT_CAMERA },
  },
};

export function formatSeedHex(seed: number): string {
  return `0x${(seed >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
}

function normalizeBackdrop(raw: unknown): BackdropPreset {
  switch (raw) {
    case 'void-black':
    case 'void':
      return 'void-black';
    case 'darkroom':
    case 'darkroom-slate':
    case 'slate':
      return 'darkroom-slate';
    case 'matte-paper':
    case 'warm-proof':
    case 'warm':
      return 'warm-proof';
    case 'studio-gray':
    case 'studio-grid':
    case 'grid':
      return 'studio-grid';
    case 'chroma-green':
    case 'chroma':
      return 'chroma-green';
    case 'checker':
    case 'transparent':
    case 'alpha':
      return 'transparent';
    default:
      return DEFAULT_SCENE.stage.backdrop;
  }
}

export function normalizeSceneIr(raw: Record<string, unknown>): SceneIr {
  const t = (raw.type as Partial<TypeConfig> | undefined) ?? {};
  const std = (raw.standard3d as Partial<Standard3dParams> | undefined) ?? {};
  const cyb = (raw.cyberFluid3d as Partial<CyberFluid3dParams> | undefined) ?? {};
  const rip = (raw.rippleEcho as Partial<RippleEchoParams> | undefined) ?? {};
  const melt = (raw.liquidMelt as Partial<LiquidMeltParams> | undefined) ?? {};
  const st = (raw.stage as Partial<StageConfig> | undefined) ?? {};
  const cam = (st.camera as Partial<CameraConfig> | undefined) ?? {};

  const effect: EffectKind =
    raw.effect === 'cyber-fluid-3d' ||
    raw.effect === 'ripple-echo' ||
    raw.effect === 'liquid-melt' ||
    raw.effect === 'standard-3d'
      ? raw.effect
      : DEFAULT_SCENE.effect;

  return {
    schemaVersion: SCHEMA_VERSION,
    seed: typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? raw.seed >>> 0 : DEFAULT_SCENE.seed,
    effect,
    presetId: typeof raw.presetId === 'string' && raw.presetId.length > 0 ? raw.presetId : undefined,
    type: {
      ...DEFAULT_SCENE.type,
      ...t,
      text: typeof t.text === 'string' && t.text.trim().length > 0 ? t.text : DEFAULT_SCENE.type.text,
    },
    standard3d: {
      ...DEFAULT_SCENE.standard3d,
      ...std,
    },
    cyberFluid3d: {
      ...DEFAULT_SCENE.cyberFluid3d,
      ...cyb,
    },
    rippleEcho: {
      ...DEFAULT_SCENE.rippleEcho,
      ...rip,
      colors:
        Array.isArray(rip.colors) && rip.colors.length === 4
          ? ([rip.colors[0], rip.colors[1], rip.colors[2], rip.colors[3]] as [string, string, string, string])
          : ([...DEFAULT_SCENE.rippleEcho.colors] as [string, string, string, string]),
    },
    liquidMelt: {
      ...DEFAULT_SCENE.liquidMelt,
      ...melt,
    },
    stage: {
      ...DEFAULT_SCENE.stage,
      ...st,
      backdrop: st.backdrop ? normalizeBackdrop(st.backdrop) : DEFAULT_SCENE.stage.backdrop,
      camera: {
        ...DEFAULT_CAMERA,
        ...cam,
      },
    },
  };
}

export function migrateLegacyPayload(rawText: string): MigrationReport {
  const parsed: Record<string, unknown> = JSON.parse(rawText);
  const repairedFields: string[] = [];
  const warnings: string[] = [];

  if ((parsed.schemaVersion === 1 || parsed.schemaVersion === 2) && parsed.type && parsed.stage) {
    if (parsed.schemaVersion === 1) {
      repairedFields.push('schemaVersion (1 -> 2)');
    }
    return {
      scene: normalizeSceneIr(parsed),
      sourceFormat: 'setform',
      repairedFields,
      warnings,
    };
  }

  const next: SceneIr = structuredClone(DEFAULT_SCENE);
  next.presetId = undefined;

  if (typeof parsed.text === 'string' && parsed.text.length > 0) {
    next.type.text = parsed.text;
  } else {
    repairedFields.push('type.text');
  }

  const rawFont =
    typeof parsed.font === 'string' ? parsed.font : typeof parsed.fontSlug === 'string' ? parsed.fontSlug : '';
  if (rawFont === 'droid' || rawFont === 'droid_sans') {
    next.type.fontSlug = 'droid-sans';
    repairedFields.push(`type.fontSlug (${rawFont} -> droid-sans)`);
  } else if (rawFont) {
    next.type.fontSlug = rawFont;
  } else {
    repairedFields.push('type.fontSlug');
  }

  const rawEffect = String(parsed.effect ?? parsed.preset ?? '');
  if (rawEffect === 'liquid-metal-chrome' || rawEffect === 'chrome') {
    next.effect = 'standard-3d';
    next.standard3d.metalness = 1.0;
    next.standard3d.roughness = 0.08;
    warnings.push('Mapped legacy preset "liquid-metal-chrome" to standard-3d with chrome defaults');
  } else if (rawEffect === 'cyber-fluid-3d') {
    next.effect = 'cyber-fluid-3d';
  } else if (rawEffect === 'liquid-melt') {
    next.effect = 'liquid-melt';
  } else if (rawEffect === 'ripple-echo') {
    next.effect = 'ripple-echo';
  } else if (rawEffect === 'standard-3d') {
    next.effect = 'standard-3d';
  } else if (rawEffect) {
    warnings.push(`Unknown effect "${rawEffect}", defaulted to standard-3d`);
    repairedFields.push('effect');
  } else {
    repairedFields.push('effect');
  }

  const ep = (parsed.effectParams as Record<string, unknown> | undefined) ?? {};
  if (typeof ep.flowSpeed === 'number') next.cyberFluid3d.flowSpeed = ep.flowSpeed;
  if (typeof ep.turbulence === 'number') next.cyberFluid3d.turbulence = ep.turbulence;
  if (typeof ep.distortion === 'number') next.cyberFluid3d.turbulence = ep.distortion;
  if (typeof ep.chromaticShift === 'number') next.cyberFluid3d.chromaticShift = ep.chromaticShift;
  if (typeof ep.viscosity === 'number') next.cyberFluid3d.viscosity = ep.viscosity;
  if (typeof ep.extrusionDepth === 'number') next.standard3d.extrusionDepth = ep.extrusionDepth;
  else if (typeof ep.depth === 'number') {
    next.standard3d.extrusionDepth = ep.depth <= 2.5 ? ep.depth * 36 : ep.depth;
  }
  if (typeof ep.bevelSize === 'number') next.standard3d.bevelSize = ep.bevelSize;
  if (typeof ep.metalness === 'number') next.standard3d.metalness = ep.metalness;
  if (typeof ep.roughness === 'number') next.standard3d.roughness = ep.roughness;
  if (typeof ep.color === 'string') next.standard3d.color = ep.color;

  if (typeof parsed.seed === 'number') {
    next.seed = parsed.seed >>> 0;
  } else {
    repairedFields.push('seed');
  }

  return { scene: next, sourceFormat: 'anitxt-legacy', repairedFields, warnings };
}
