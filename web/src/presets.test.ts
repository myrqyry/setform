import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENE, SceneIr } from './types';
import {
  DEFAULT_APPLY_MASK,
  PRESET_CATEGORIES,
  SHOWCASE_PRESETS,
  applyPreset,
  getForegroundBackdropContrast,
  getPresetBaselineScene,
  getPresetById,
} from './presets';

function requirePreset(id: string) {
  const preset = getPresetById(id);
  if (!preset) throw new Error(`Expected preset "${id}" to exist`);
  return preset;
}

describe('SHOWCASE_PRESETS manifest integrity', () => {
  it('has unique IDs, valid categories, tags, and hex swatches across all presets', () => {
    expect(SHOWCASE_PRESETS.length).toBe(14);
    const ids = new Set(SHOWCASE_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(SHOWCASE_PRESETS.length);

    const validCategories = new Set(PRESET_CATEGORIES);
    const hexRe = /^#[0-9a-fA-F]{6}$/;
    for (const preset of SHOWCASE_PRESETS) {
      expect(validCategories.has(preset.category)).toBe(true);
      expect(preset.tags.length).toBeGreaterThan(0);
      expect(preset.blurb.trim().length).toBeGreaterThan(0);
      expect(preset.swatchBg).toMatch(hexRe);
      expect(preset.swatchPrimary).toMatch(hexRe);
      expect(preset.swatchAccent).toMatch(hexRe);
    }
  });

  it('looks up presets by id via getPresetById', () => {
    expect(getPresetById('mercury-proof')?.label).toBe('Mercury Proof');
    expect(getPresetById(undefined)).toBeUndefined();
    expect(getPresetById('non-existent')).toBeUndefined();
  });
});

describe('getPresetBaselineScene', () => {
  it('returns DEFAULT_SCENE for unknown or missing preset IDs', () => {
    expect(getPresetBaselineScene(undefined)).toEqual(DEFAULT_SCENE);
    expect(getPresetBaselineScene('does-not-exist')).toEqual(DEFAULT_SCENE);
  });

  it('applies all layers onto DEFAULT_SCENE while preserving default typography', () => {
    const thermal = requirePreset('thermal-melt');
    const baseline = getPresetBaselineScene('thermal-melt');

    expect(baseline.presetId).toBe('thermal-melt');
    expect(baseline.effect).toBe('liquid-melt');
    expect(baseline.type).toEqual(DEFAULT_SCENE.type);
    expect(baseline.liquidMelt.prewarmSteps).toBe(thermal.patch.liquidMelt?.prewarmSteps);
    expect(baseline.liquidMelt.rotX).toBe(thermal.patch.meltCamera?.rotX);
    expect(baseline.liquidMelt.fov).toBe(thermal.patch.meltCamera?.fov);
    expect(baseline.stage.backdrop).toBe(thermal.patch.backdrop?.backdrop);
  });
});

describe('applyPreset selective-layer semantics (E-02)', () => {
  const customScene: SceneIr = {
    ...DEFAULT_SCENE,
    seed: 0xdeadbeef,
    type: {
      text: 'CUSTOM\nSPECIMEN',
      fontSlug: 'custom-grotesk',
      fontSize: 120,
      lineHeight: 1.15,
      tracking: 0.12,
      alignment: 'right',
    },
    standard3d: {
      ...DEFAULT_SCENE.standard3d,
      capOverride: { color: '#FF00AA', metalness: 0.2, roughness: 0.5 },
    },
    liquidMelt: {
      ...DEFAULT_SCENE.liquidMelt,
      rotX: -0.33,
      rotY: 0.44,
      rotZ: 0.11,
      fov: 62,
    },
    stage: {
      ...DEFAULT_SCENE.stage,
      aspectRatio: '4:5',
      durationSec: 6,
      fps: 30,
      bloomEnabled: false,
      halation: 0.9,
      camera: {
        azimuth: 1.2,
        elevation: -0.3,
        distance: 7.5,
        fovDeg: 55,
        targetX: 0.8,
        targetY: -0.4,
      },
    },
  };

  it('always preserves user typography even when every layer is enabled', () => {
    const preset = requirePreset('smoked-quartz');
    const applied = applyPreset(customScene, preset, {
      material: true,
      lighting: true,
      backdrop: true,
      camera: true,
      format: true,
    });

    expect(applied.type).toEqual(customScene.type);
    expect(applied.type).not.toBe(customScene.type);
  });

  it('applies material/lighting/backdrop/camera under DEFAULT_APPLY_MASK while preserving format', () => {
    const smokedQuartz = requirePreset('smoked-quartz');
    const applied = applyPreset(customScene, smokedQuartz, DEFAULT_APPLY_MASK);

    expect(applied.effect).toBe(smokedQuartz.engine);
    expect(applied.stage.backdrop).toBe(smokedQuartz.patch.backdrop?.backdrop);
    expect(applied.stage.envPreset).toBe(smokedQuartz.patch.lighting?.envPreset);
    // Explicitly cleared capOverride in smoked-quartz must clear prior override
    expect(applied.standard3d.capOverride).toBeUndefined();
    // Per-preset Darkroom Post fields apply cleanly
    expect(applied.stage.bloomEnabled).toBe(smokedQuartz.patch.lighting?.bloomEnabled);
    expect(applied.stage.halation).toBe(smokedQuartz.patch.lighting?.halation);
    expect(applied.stage.chromaticAberration).toBe(smokedQuartz.patch.lighting?.chromaticAberration);
    // Camera applies by default so each preset delivers its hero 3D framing
    expect(applied.stage.camera.azimuth).toBe(smokedQuartz.patch.camera?.azimuth);
    // Format & seed untouched under DEFAULT_APPLY_MASK
    expect(applied.stage.aspectRatio).toBe('4:5');
    expect(applied.seed).toBe(0xdeadbeef);

    // Explicitly disabling camera layer preserves user orbit camera
    const lockedCam = applyPreset(customScene, smokedQuartz, { ...DEFAULT_APPLY_MASK, camera: false });
    expect(lockedCam.stage.camera).toEqual(customScene.stage.camera);
  });

  it('applies melt camera angles under DEFAULT_APPLY_MASK and preserves them when camera layer is disabled', () => {
    const thermal = requirePreset('thermal-melt');

    const withCam = applyPreset(customScene, thermal, DEFAULT_APPLY_MASK);
    expect(withCam.effect).toBe('liquid-melt');
    expect(withCam.liquidMelt.dropReach).toBe(thermal.patch.liquidMelt?.dropReach);
    expect(withCam.liquidMelt.rotX).toBe(thermal.patch.meltCamera?.rotX);
    expect(withCam.liquidMelt.fov).toBe(thermal.patch.meltCamera?.fov);

    const withoutCam = applyPreset(customScene, thermal, { ...DEFAULT_APPLY_MASK, camera: false });
    expect(withoutCam.liquidMelt.rotX).toBe(customScene.liquidMelt.rotX);
    expect(withoutCam.liquidMelt.rotY).toBe(customScene.liquidMelt.rotY);
    expect(withoutCam.liquidMelt.fov).toBe(customScene.liquidMelt.fov);
  });

  it('assigns distinct structural renderStyle modes across the three Echo presets', () => {
    const editorial = applyPreset(customScene, requirePreset('editorial-echo'), DEFAULT_APPLY_MASK);
    const tunnel = applyPreset(customScene, requirePreset('neon-tunnel'), DEFAULT_APPLY_MASK);
    const blueprint = applyPreset(customScene, requirePreset('blueprint-proof'), DEFAULT_APPLY_MASK);

    expect(editorial.rippleEcho.renderStyle).toBe('wire');
    expect(tunnel.rippleEcho.renderStyle).toBe('tunnel');
    expect(blueprint.rippleEcho.renderStyle).toBe('blueprint');
  });

  it('applies format layer only when mask.format is true', () => {
    const editorial = requirePreset('smoked-quartz');
    const withFormat = applyPreset(customScene, editorial, { ...DEFAULT_APPLY_MASK, format: true });
    expect(withFormat.stage.aspectRatio).toBe(editorial.patch.format?.aspectRatio);
  });

  it('keeps existing engine and material params when mask.material is false', () => {
    const thermal = requirePreset('thermal-melt');
    const applied = applyPreset(customScene, thermal, {
      material: false,
      lighting: true,
      backdrop: true,
      camera: false,
      format: false,
    });

    expect(applied.effect).toBe(customScene.effect);
    expect(applied.standard3d.capOverride).toEqual(customScene.standard3d.capOverride);
    expect(applied.stage.backdrop).toBe(thermal.patch.backdrop?.backdrop);
  });

  it('does not mutate the source SceneIr or nested rippleEcho colors array', () => {
    const echoPreset = SHOWCASE_PRESETS.find((p) => p.engine === 'ripple-echo');
    if (!echoPreset) throw new Error('Expected at least one ripple-echo preset');
    const snapshot = structuredClone(customScene);

    const applied = applyPreset(customScene, echoPreset, DEFAULT_APPLY_MASK);
    applied.rippleEcho.colors[0] = '#000000';

    expect(customScene).toEqual(snapshot);
  });
});

describe('getForegroundBackdropContrast', () => {
  it('returns null for transparent backdrop', () => {
    const scene: SceneIr = {
      ...DEFAULT_SCENE,
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'transparent' },
    };
    expect(getForegroundBackdropContrast(scene)).toBeNull();
  });

  it('computes high contrast for light ink on void-black and low contrast on warm-proof', () => {
    const high = getForegroundBackdropContrast({
      ...DEFAULT_SCENE,
      standard3d: { ...DEFAULT_SCENE.standard3d, color: '#EDEBE4' },
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'void-black' },
    });
    const low = getForegroundBackdropContrast({
      ...DEFAULT_SCENE,
      standard3d: { ...DEFAULT_SCENE.standard3d, color: '#EDEBE4' },
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'warm-proof' },
    });

    expect(high).not.toBeNull();
    expect(low).not.toBeNull();
    expect(high!).toBeGreaterThan(12);
    expect(low!).toBeLessThan(1.2);
  });

  it('uses engine-appropriate foreground colors (capOverride, rippleEcho.capColor, liquidMelt.hotColor)', () => {
    const overrideContrast = getForegroundBackdropContrast({
      ...DEFAULT_SCENE,
      effect: 'standard-3d',
      standard3d: {
        ...DEFAULT_SCENE.standard3d,
        color: '#FFFFFF',
        capOverride: { color: '#0B0B0D' },
      },
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'void-black' },
    });
    expect(overrideContrast).toBeCloseTo(1, 2);

    const rippleContrast = getForegroundBackdropContrast({
      ...DEFAULT_SCENE,
      effect: 'ripple-echo',
      rippleEcho: { ...DEFAULT_SCENE.rippleEcho, capColor: '#0B0B0D' },
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'void-black' },
    });
    expect(rippleContrast).toBeCloseTo(1, 2);

    const meltContrast = getForegroundBackdropContrast({
      ...DEFAULT_SCENE,
      effect: 'liquid-melt',
      liquidMelt: { ...DEFAULT_SCENE.liquidMelt, hotColor: '#FFFFFF' },
      stage: { ...DEFAULT_SCENE.stage, backdrop: 'void-black' },
    });
    expect(meltContrast!).toBeGreaterThan(15);
  });
});
