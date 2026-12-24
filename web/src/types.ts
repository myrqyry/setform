export type EffectKind = 'standard-3d' | 'cyber-fluid-3d' | 'ripple-echo';

export type BackdropPreset = 'void-black' | 'darkroom-slate' | 'warm-proof' | 'studio-grid' | 'transparent';

export type AspectRatio = '16:9' | '4:5' | '1:1' | '9:16' | '21:9';

export type PresetFamily = 'Studio' | 'Iridescent' | 'Broadcast' | 'Print' | 'Kinetic';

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

export interface RippleEchoParams {
  palette: RipplePaletteKey;
  speed: number;
  density: number;
  wave: number;
  lineWidth: number;
  vanishShape: 'line' | 'point';
  capColor: string;
}

export interface TypeConfig {
  text: string;
  fontSlug: string;
  fontSize: number;
  lineHeight: number;
  tracking: number;
  alignment: 'left' | 'center' | 'right';
}

export interface Standard3dParams {
  extrusionDepth: number;
  bevelSize: number;
  bevelSegments: number;
  metalness: number;
  roughness: number;
  color: string;
}

export interface CyberFluid3dParams {
  flowSpeed: number;
  turbulence: number;
  chromaticShift: number;
  viscosity: number;
  ior: number;
  iridescence: number;
}

export interface StageConfig {
  backdrop: BackdropPreset;
  aspectRatio: AspectRatio;
  showCropMarks: boolean;
  exposureEv: number;
  rimColor: string;
  rimIntensity: number;
  tiltX: number;
  tiltY: number;
  durationSec: number;
  fps: number;
}

export interface SceneIr {
  schemaVersion: number;
  seed: number;
  effect: EffectKind;
  type: TypeConfig;
  standard3d: Standard3dParams;
  cyberFluid3d: CyberFluid3dParams;
  rippleEcho: RippleEchoParams;
  stage: StageConfig;
}

export interface MigrationReport {
  scene: SceneIr;
  sourceFormat: 'anitxt-legacy' | 'setform';
  repairedFields: string[];
  warnings: string[];
}

export interface ProofPreset {
  id: string;
  label: string;
  family: PresetFamily;
  swatchBg: string;
  primary: string;
  accent: string;
  patch: {
    effect: EffectKind;
    seed: number;
    text?: string;
    standard3d: Partial<Standard3dParams>;
    cyberFluid3d: Partial<CyberFluid3dParams>;
    rippleEcho?: Partial<RippleEchoParams>;
    stage: Partial<StageConfig>;
  };
}

export const DEFAULT_SCENE: SceneIr = {
  schemaVersion: 1,
  seed: 0x5e7f0f1a,
  effect: 'standard-3d',
  type: {
    text: 'SET\nFORM',
    fontSlug: 'ibm-plex-sans',
    fontSize: 96,
    lineHeight: 0.94,
    tracking: 0.04,
    alignment: 'center',
  },
  standard3d: {
    extrusionDepth: 16,
    bevelSize: 0.05,
    bevelSegments: 5,
    metalness: 0.88,
    roughness: 0.24,
    color: '#D4B06A',
  },
  cyberFluid3d: {
    flowSpeed: 1.0,
    turbulence: 0.55,
    chromaticShift: 0.35,
    viscosity: 0.6,
    ior: 1.45,
    iridescence: 0.8,
  },
  rippleEcho: {
    palette: 'neon',
    speed: 70,
    density: 28,
    wave: 10,
    lineWidth: 14,
    vanishShape: 'line',
    capColor: '#d4ab55',
  },
  stage: {
    backdrop: 'darkroom-slate',
    aspectRatio: '16:9',
    showCropMarks: true,
    exposureEv: 0.1,
    rimColor: '#F3D792',
    rimIntensity: 1.85,
    tiltX: -8,
    tiltY: 12,
    durationSec: 4,
    fps: 60,
  },
};

export const PRESET_FAMILIES: PresetFamily[] = ['Studio', 'Iridescent', 'Broadcast', 'Print', 'Kinetic'];

export const PROOF_PRESETS: ProofPreset[] = [
  // Studio (standard-3d)
  {
    id: 'satin-brass',
    label: 'Satin Brass',
    family: 'Studio',
    swatchBg: '#121216',
    primary: '#D4B06A',
    accent: '#F5DBA0',
    patch: {
      effect: 'standard-3d',
      seed: 0x5e7f0f1a,
      standard3d: { extrusionDepth: 18, bevelSize: 0.05, metalness: 0.9, roughness: 0.24, color: '#D4B06A' },
      cyberFluid3d: { flowSpeed: 0.6, chromaticShift: 0.2 },
      stage: { backdrop: 'darkroom-slate', exposureEv: 0.15, rimColor: '#F5DBA0', rimIntensity: 1.9 },
    },
  },
  {
    id: 'porcelain-matte',
    label: 'Porcelain Matte',
    family: 'Studio',
    swatchBg: '#14151A',
    primary: '#EFECE6',
    accent: '#C9D6E8',
    patch: {
      effect: 'standard-3d',
      seed: 0x2204a1b8,
      standard3d: { extrusionDepth: 12, bevelSize: 0.06, metalness: 0.08, roughness: 0.72, color: '#EFECE6' },
      cyberFluid3d: { flowSpeed: 0.4, chromaticShift: 0.15 },
      stage: { backdrop: 'void-black', exposureEv: 0.05, rimColor: '#C9D6E8', rimIntensity: 1.3 },
    },
  },
  {
    id: 'obsidian-rim',
    label: 'Obsidian Rim',
    family: 'Studio',
    swatchBg: '#0B0B0D',
    primary: '#2A2C34',
    accent: '#E85D2A',
    patch: {
      effect: 'standard-3d',
      seed: 0x0b51d1a0,
      standard3d: { extrusionDepth: 22, bevelSize: 0.07, metalness: 0.94, roughness: 0.14, color: '#2A2C34' },
      cyberFluid3d: { flowSpeed: 0.5, chromaticShift: 0.25 },
      stage: { backdrop: 'void-black', exposureEv: 0.25, rimColor: '#E85D2A', rimIntensity: 2.9 },
    },
  },
  {
    id: 'cobalt-chrome',
    label: 'Cobalt Chrome',
    family: 'Studio',
    swatchBg: '#0E121B',
    primary: '#8AB4F8',
    accent: '#3B6DFF',
    patch: {
      effect: 'standard-3d',
      seed: 0x0c0b4170,
      standard3d: { extrusionDepth: 16, bevelSize: 0.05, metalness: 0.96, roughness: 0.12, color: '#8AB4F8' },
      cyberFluid3d: { flowSpeed: 0.8, chromaticShift: 0.3 },
      stage: { backdrop: 'darkroom-slate', exposureEv: 0.2, rimColor: '#3B6DFF', rimIntensity: 2.4 },
    },
  },

  // Iridescent (cyber-fluid-3d)
  {
    id: 'liquid-mercury',
    label: 'Liquid Mercury',
    family: 'Iridescent',
    swatchBg: '#101216',
    primary: '#DCE2EC',
    accent: '#7D92B0',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x9c4a120b,
      standard3d: { extrusionDepth: 14, bevelSize: 0.06, metalness: 0.98, roughness: 0.1, color: '#DCE2EC' },
      cyberFluid3d: { flowSpeed: 0.85, turbulence: 0.45, chromaticShift: 0.28, viscosity: 0.65 },
      stage: { backdrop: 'darkroom-slate', exposureEv: 0.18, rimColor: '#98B4D8', rimIntensity: 2.1 },
    },
  },
  {
    id: 'miami-glass',
    label: 'Miami Glass',
    family: 'Iridescent',
    swatchBg: '#14101C',
    primary: '#FF6FAE',
    accent: '#4CE0D2',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x31a31990,
      standard3d: { extrusionDepth: 15, bevelSize: 0.06, metalness: 0.72, roughness: 0.16, color: '#FF6FAE' },
      cyberFluid3d: { flowSpeed: 1.25, turbulence: 0.58, chromaticShift: 0.72, viscosity: 0.44 },
      stage: { backdrop: 'void-black', exposureEv: 0.12, rimColor: '#4CE0D2', rimIntensity: 2.5 },
    },
  },
  {
    id: 'northern-lights',
    label: 'Northern Lights',
    family: 'Iridescent',
    swatchBg: '#0B1416',
    primary: '#5EEAD4',
    accent: '#818CF8',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x60a0817a,
      standard3d: { extrusionDepth: 13, bevelSize: 0.05, metalness: 0.68, roughness: 0.2, color: '#5EEAD4' },
      cyberFluid3d: { flowSpeed: 0.95, turbulence: 0.52, chromaticShift: 0.64, viscosity: 0.55 },
      stage: { backdrop: 'void-black', exposureEv: 0.14, rimColor: '#818CF8', rimIntensity: 2.3 },
    },
  },
  {
    id: 'petrol-oil',
    label: 'Petrol Oil',
    family: 'Iridescent',
    swatchBg: '#0D0E12',
    primary: '#2F4D5A',
    accent: '#C792EA',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x011f11c5,
      standard3d: { extrusionDepth: 20, bevelSize: 0.07, metalness: 0.94, roughness: 0.13, color: '#2F4D5A' },
      cyberFluid3d: { flowSpeed: 0.7, turbulence: 0.65, chromaticShift: 0.85, viscosity: 0.72 },
      stage: { backdrop: 'darkroom-slate', exposureEv: 0.28, rimColor: '#C792EA', rimIntensity: 2.7 },
    },
  },
  {
    id: 'solar-drift',
    label: 'Solar Drift',
    family: 'Iridescent',
    swatchBg: '#160F0C',
    primary: '#F59E0B',
    accent: '#EF4444',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x501a4d1f,
      standard3d: { extrusionDepth: 16, bevelSize: 0.05, metalness: 0.82, roughness: 0.18, color: '#F59E0B' },
      cyberFluid3d: { flowSpeed: 1.4, turbulence: 0.6, chromaticShift: 0.58, viscosity: 0.42 },
      stage: { backdrop: 'void-black', exposureEv: 0.1, rimColor: '#EF4444', rimIntensity: 2.4 },
    },
  },

  // Broadcast
  {
    id: 'chroma-broadcast',
    label: 'Chroma Broadcast',
    family: 'Broadcast',
    swatchBg: '#00B140',
    primary: '#FFFFFF',
    accent: '#D8F5E3',
    patch: {
      effect: 'standard-3d',
      seed: 0x00b14001,
      standard3d: { extrusionDepth: 14, bevelSize: 0.04, metalness: 0.2, roughness: 0.32, color: '#FFFFFF' },
      cyberFluid3d: { flowSpeed: 0.5, chromaticShift: 0.1 },
      stage: { backdrop: 'studio-grid', exposureEv: 0.08, rimColor: '#D8F5E3', rimIntensity: 1.4 },
    },
  },

  // Print
  {
    id: 'lead-press-vermilion',
    label: 'Lead-Press Vermilion',
    family: 'Print',
    swatchBg: '#F2F0EA',
    primary: '#D94322',
    accent: '#8B2610',
    patch: {
      effect: 'standard-3d',
      seed: 0x1ead9e55,
      standard3d: { extrusionDepth: 20, bevelSize: 0.03, metalness: 0.14, roughness: 0.64, color: '#D94322' },
      cyberFluid3d: { flowSpeed: 0.3, chromaticShift: 0.1 },
      stage: { backdrop: 'warm-proof', exposureEv: -0.08, rimColor: '#F7A086', rimIntensity: 1.1 },
    },
  },
  {
    id: 'paper-proof',
    label: 'Paper Proof',
    family: 'Print',
    swatchBg: '#F2F0EA',
    primary: '#1E1E22',
    accent: '#6E6D68',
    patch: {
      effect: 'standard-3d',
      seed: 0x9a9e100f,
      standard3d: { extrusionDepth: 10, bevelSize: 0.025, metalness: 0.06, roughness: 0.78, color: '#1E1E22' },
      cyberFluid3d: { flowSpeed: 0.25, chromaticShift: 0.08 },
      stage: { backdrop: 'warm-proof', exposureEv: 0.0, rimColor: '#9C9A93', rimIntensity: 1.0 },
    },
  },

  // Kinetic (ripple-echo horizon study)
  {
    id: 'ripple-echo',
    label: 'Ripple Echo',
    family: 'Kinetic',
    swatchBg: '#7F93B3',
    primary: '#D4AB55',
    accent: '#00E5FF',
    patch: {
      effect: 'ripple-echo',
      seed: 0x31991ec0,
      text: 'WHO CARES\nTRY AGAIN',
      standard3d: {},
      cyberFluid3d: {},
      rippleEcho: {
        palette: 'neon',
        speed: 70,
        density: 28,
        wave: 8,
        lineWidth: 14,
        vanishShape: 'line',
        capColor: '#d4ab55',
      },
      stage: { backdrop: 'darkroom-slate', exposureEv: 0.0 },
    },
  },
];

export function formatSeedHex(seed: number): string {
  return `0x${(seed >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
}

export function migrateLegacyPayload(rawText: string): MigrationReport {
  const parsed: Record<string, unknown> = JSON.parse(rawText);
  const repairedFields: string[] = [];
  const warnings: string[] = [];

  if (parsed.schemaVersion === 1 && parsed.type && parsed.stage) {
    const merged: SceneIr = {
      ...DEFAULT_SCENE,
      ...(parsed as Partial<SceneIr>),
      type: { ...DEFAULT_SCENE.type, ...((parsed.type as Partial<TypeConfig>) ?? {}) },
      standard3d: { ...DEFAULT_SCENE.standard3d, ...((parsed.standard3d as Partial<Standard3dParams>) ?? {}) },
      cyberFluid3d: { ...DEFAULT_SCENE.cyberFluid3d, ...((parsed.cyberFluid3d as Partial<CyberFluid3dParams>) ?? {}) },
      stage: { ...DEFAULT_SCENE.stage, ...((parsed.stage as Partial<StageConfig>) ?? {}) },
    };
    return { scene: merged, sourceFormat: 'setform', repairedFields, warnings };
  }

  const next: SceneIr = structuredClone(DEFAULT_SCENE);

  if (typeof parsed.text === 'string' && parsed.text.length > 0) {
    next.type.text = parsed.text;
  } else {
    repairedFields.push('type.text');
  }

  const rawFont = typeof parsed.font === 'string' ? parsed.font : typeof parsed.fontSlug === 'string' ? parsed.fontSlug : '';
  if (rawFont === 'droid' || rawFont === 'droid_sans') {
    next.type.fontSlug = 'droid-sans';
    repairedFields.push(`type.fontSlug (${rawFont} -> droid-sans)`);
  } else if (rawFont) {
    next.type.fontSlug = rawFont;
  } else {
    repairedFields.push('type.fontSlug');
  }

  const rawEffect = String(parsed.effect ?? parsed.preset ?? '');
  if (rawEffect === 'cyber-fluid-3d' || rawEffect === 'liquid-metal-chrome') {
    next.effect = 'cyber-fluid-3d';
    if (rawEffect === 'liquid-metal-chrome') {
      warnings.push('Mapped legacy preset "liquid-metal-chrome" to cyber-fluid-3d');
    }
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
  if (typeof ep.chromaticShift === 'number') next.cyberFluid3d.chromaticShift = ep.chromaticShift;
  if (typeof ep.viscosity === 'number') next.cyberFluid3d.viscosity = ep.viscosity;
  if (typeof ep.extrusionDepth === 'number') next.standard3d.extrusionDepth = ep.extrusionDepth;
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
