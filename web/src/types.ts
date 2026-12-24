export type EffectKind = 'standard-3d' | 'cyber-fluid-3d';

export type BackdropPreset = 'void-black' | 'darkroom-slate' | 'warm-proof' | 'studio-grid' | 'transparent';

export type AspectRatio = '16:9' | '4:5' | '1:1' | '9:16' | '21:9';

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
  stage: StageConfig;
}

export interface MigrationReport {
  scene: SceneIr;
  sourceFormat: 'anitxt-legacy' | 'setform';
  repairedFields: string[];
  warnings: string[];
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
    extrusionDepth: 14,
    bevelSize: 0.04,
    bevelSegments: 4,
    metalness: 0.72,
    roughness: 0.24,
    color: '#EDEBE4',
  },
  cyberFluid3d: {
    flowSpeed: 1.0,
    turbulence: 0.55,
    chromaticShift: 0.35,
    viscosity: 0.6,
    ior: 1.45,
    iridescence: 0.8,
  },
  stage: {
    backdrop: 'darkroom-slate',
    aspectRatio: '16:9',
    showCropMarks: true,
    exposureEv: 0.0,
    tiltX: -8,
    tiltY: 12,
    durationSec: 4,
    fps: 60,
  },
};

export const PROOF_PRESETS: Array<{ id: string; label: string; tag: string; patch: Partial<SceneIr> }> = [
  {
    id: 'chrome-specimen',
    label: 'Liquid Chrome',
    tag: '01 · CYBER',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x9c4a120b,
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'void-black', aspectRatio: '16:9' },
      cyberFluid3d: { flowSpeed: 1.25, turbulence: 0.68, chromaticShift: 0.62, viscosity: 0.42, ior: 1.62, iridescence: 0.95 },
    },
  },
  {
    id: 'proof-plate',
    label: 'Proof Plate',
    tag: '02 · STD 3D',
    patch: {
      effect: 'standard-3d',
      seed: 0x5e7f0f1a,
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'darkroom-slate', aspectRatio: '16:9' },
      standard3d: { extrusionDepth: 14, bevelSize: 0.04, bevelSegments: 4, metalness: 0.72, roughness: 0.24, color: '#EDEBE4' },
    },
  },
  {
    id: 'signal-amber',
    label: 'Signal Amber',
    tag: '03 · STD 3D',
    patch: {
      effect: 'standard-3d',
      seed: 0x2b88d31e,
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'warm-proof', aspectRatio: '4:5' },
      standard3d: { extrusionDepth: 22, bevelSize: 0.06, bevelSegments: 6, metalness: 0.48, roughness: 0.34, color: '#E85D2A' },
    },
  },
  {
    id: 'grid-study',
    label: 'Grid Study',
    tag: '04 · CYBER',
    patch: {
      effect: 'cyber-fluid-3d',
      seed: 0x7710cafe,
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'studio-grid', aspectRatio: '1:1' },
      cyberFluid3d: { flowSpeed: 0.65, turbulence: 0.38, chromaticShift: 0.28, viscosity: 0.78, ior: 1.38, iridescence: 0.6 },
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
