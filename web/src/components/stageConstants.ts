import type { AspectRatio, BackdropPreset, EnvPreset, SceneIr } from '../types';

export type InspectorTab = 'type' | 'look' | 'stage';

export type CameraPresetKey = 'front' | 'three-quarter' | 'low' | 'side' | 'reset';
export type CameraPresetId = CameraPresetKey;

export type CommitSceneFn = (updater: (prev: SceneIr) => SceneIr, burstKey?: string) => void;

export const BACKDROP_STYLES: Record<BackdropPreset, { label: string; className: string }> = {
  'void-black': { label: 'Void', className: 'bg-[#0B0B0D]' },
  'darkroom-slate': { label: 'Slate', className: 'bg-[#121216]' },
  'warm-proof': { label: 'Warm', className: 'bg-[#F2F0EA]' },
  'studio-grid': { label: 'Grid', className: 'bg-[#0E0E12]' },
  'chroma-green': { label: 'Chroma', className: 'bg-[#00B140]' },
  transparent: { label: 'Alpha', className: 'bg-[#15151A]' },
};

export const ENV_PRESET_OPTIONS: readonly { id: EnvPreset; label: string }[] = [
  { id: 'darkroom-stripboxes', label: 'Stripboxes' },
  { id: 'chrome-cyclorama', label: 'Cyclorama' },
  { id: 'warm-editorial', label: 'Editorial' },
  { id: 'neon-grid', label: 'Neon Grid' },
];

export const ASPECT_RATIOS: readonly AspectRatio[] = ['16:9', '4:5', '1:1', '9:16', '21:9'];

export const ASPECT_RATIO_VALUES: Record<AspectRatio, readonly [number, number]> = {
  '16:9': [16, 9],
  '4:5': [4, 5],
  '1:1': [1, 1],
  '9:16': [9, 16],
  '21:9': [21, 9],
};

export const ASPECT_RATIO_STYLE: Record<AspectRatio, string> = {
  '16:9': 'aspect-[16/9]',
  '4:5': 'aspect-[4/5]',
  '1:1': 'aspect-square',
  '9:16': 'aspect-[9/16]',
  '21:9': 'aspect-[21/9]',
};

export const CAMERA_PRESETS: readonly (readonly [CameraPresetKey, string])[] = [
  ['front', 'Front'],
  ['three-quarter', '3/4'],
  ['low', 'Low'],
  ['side', 'Side'],
  ['reset', 'Reset'],
];

export const CAMERA_PRESET_OPTIONS = CAMERA_PRESETS;
