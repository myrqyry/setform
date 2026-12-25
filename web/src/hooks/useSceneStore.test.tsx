import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SCENE, SceneIr } from '../types';
import { SHOWCASE_PRESETS, getPresetById } from '../presets';
import { useSceneStore } from './useSceneStore';

const APPLY_MASK_KEY = 'setform.applyMask.v2';

describe('useSceneStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('initializes with DEFAULT_SCENE and hydrates WASM defaults only before any user edit', () => {
    const onNotice = vi.fn();
    const { result } = renderHook(() => useSceneStore({ onNotice }));

    expect(result.current.scene).toEqual(DEFAULT_SCENE);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);

    const hydrated: SceneIr = { ...DEFAULT_SCENE, seed: 0x12345678 };
    act(() => {
      result.current.hydrateDefaultScene(hydrated);
    });
    expect(result.current.scene.seed).toBe(0x12345678);
    expect(result.current.undoCount).toBe(0);

    // Once user commits an edit, late hydration must not clobber state
    act(() => {
      result.current.commitScene((prev) => ({
        ...prev,
        type: { ...prev.type, fontSize: 112 },
      }));
    });
    act(() => {
      result.current.hydrateDefaultScene({ ...DEFAULT_SCENE, seed: 0x99999999 });
    });
    expect(result.current.scene.seed).toBe(0x12345678);
    expect(result.current.scene.type.fontSize).toBe(112);
  });

  it('supports discrete commitScene, undo/redo, future truncation, and 64-entry ring cap', () => {
    const onNotice = vi.fn();
    const { result } = renderHook(() => useSceneStore({ onNotice }));

    act(() => {
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize: 100 } }));
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize: 110 } }));
    });
    expect(result.current.undoCount).toBe(2);
    expect(result.current.scene.type.fontSize).toBe(110);

    act(() => {
      result.current.undo();
    });
    expect(result.current.scene.type.fontSize).toBe(100);
    expect(result.current.canRedo).toBe(true);

    // New commit after undo clears redo branch
    act(() => {
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize: 125 } }));
    });
    expect(result.current.canRedo).toBe(false);
    expect(result.current.scene.type.fontSize).toBe(125);

    // Ring buffer caps past at 64 entries
    act(() => {
      for (let i = 0; i < 80; i++) {
        result.current.commitScene((prev) => ({ ...prev, seed: i }));
      }
    });
    expect(result.current.undoCount).toBe(64);
  });

  it('coalesces continuous slider drags into a single undo entry even under React.StrictMode (E-12)', () => {
    const onNotice = vi.fn();
    const { result } = renderHook(() => useSceneStore({ onNotice }), {
      wrapper: StrictMode,
    });

    const initialMetalness = result.current.scene.standard3d.metalness;

    act(() => {
      result.current.historyTx.beginDrag();
      for (const metalness of [0.2, 0.4, 0.6, 0.8, 0.95]) {
        result.current.commitScene((prev) => ({
          ...prev,
          standard3d: { ...prev.standard3d, metalness },
        }));
      }
      result.current.historyTx.endDrag();
    });

    expect(result.current.scene.standard3d.metalness).toBe(0.95);
    expect(result.current.undoCount).toBe(1);

    // Single undo restores the pre-drag baseline
    act(() => {
      result.current.undo();
    });
    expect(result.current.scene.standard3d.metalness).toBe(initialMetalness);
    expect(result.current.undoCount).toBe(0);

    // Redo jumps straight to the final dragged value
    act(() => {
      result.current.redo();
    });
    expect(result.current.scene.standard3d.metalness).toBe(0.95);

    // Subsequent edit after endDrag creates a second distinct entry
    act(() => {
      result.current.commitScene((prev) => ({
        ...prev,
        standard3d: { ...prev.standard3d, roughness: 0.5 },
      }));
    });
    expect(result.current.undoCount).toBe(2);
  });

  it('coalesces rapid textarea & keyboard slider bursts within 700ms and splits after idle or key switch (E-12)', () => {
    let fakeNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);

    const onNotice = vi.fn();
    const { result } = renderHook(() => useSceneStore({ onNotice }), {
      wrapper: StrictMode,
    });

    // Rapid typing burst within 700ms -> 1 undo step
    act(() => {
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, text: 'A' } }), 'type.text');
      fakeNow += 200;
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, text: 'AB' } }), 'type.text');
      fakeNow += 200;
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, text: 'ABC' } }), 'type.text');
    });
    expect(result.current.scene.type.text).toBe('ABC');
    expect(result.current.undoCount).toBe(1);

    // Idle gap > 700ms starts a new undo step
    fakeNow += 800;
    act(() => {
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, text: 'ABCD' } }), 'type.text');
    });
    expect(result.current.undoCount).toBe(2);

    // Keyboard slider burst via historyTx.coalesceBurst coalesces repeated arrow steps
    fakeNow += 100;
    act(() => {
      result.current.historyTx.coalesceBurst('slider:Size');
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize: 97 } }));
      fakeNow += 150;
      result.current.historyTx.coalesceBurst('slider:Size');
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize: 98 } }));
    });
    expect(result.current.scene.type.fontSize).toBe(98);
    expect(result.current.undoCount).toBe(3);

    // Switching to another slider key opens a fresh undo entry immediately
    fakeNow += 50;
    act(() => {
      result.current.historyTx.coalesceBurst('slider:Leading');
      result.current.commitScene((prev) => ({ ...prev, type: { ...prev.type, lineHeight: 1.05 } }));
    });
    expect(result.current.undoCount).toBe(4);
  });

  it('supports snapshotHistory + updateCameraLive orbit drags and engine-aware applyCameraPreset', () => {
    const onNotice = vi.fn();
    const { result } = renderHook(() => useSceneStore({ onNotice }));

    act(() => {
      result.current.snapshotHistory();
      result.current.updateCameraLive((cam) => ({ ...cam, azimuth: 0.5 }));
      result.current.updateCameraLive((cam) => ({ ...cam, azimuth: 0.9 }));
    });
    expect(result.current.undoCount).toBe(1);
    expect(result.current.scene.stage.camera.azimuth).toBe(0.9);

    act(() => {
      result.current.applyCameraPreset('front');
    });
    expect(result.current.scene.stage.camera.azimuth).toBe(0);
    expect(result.current.scene.stage.camera.elevation).toBe(0);

    // Switch to liquid-melt and verify applyCameraPreset targets meltCamera
    act(() => {
      result.current.commitScene((prev) => ({ ...prev, effect: 'liquid-melt' }));
    });
    act(() => {
      result.current.applyCameraPreset('front');
    });
    expect(result.current.scene.liquidMelt.rotX).toBe(0);
    expect(result.current.scene.liquidMelt.fov).toBe(45);
  });

  it('filters presets, cycles with wraparound, persists applyMask, and rerolls seed', () => {
    const onNotice = vi.fn();
    const { result } = renderHook(() => useSceneStore({ onNotice }));

    // Toggle camera apply layer (defaults to true) and verify localStorage persistence
    expect(result.current.applyMask.camera).toBe(true);
    act(() => {
      result.current.toggleApplyLayer('camera');
    });
    expect(result.current.applyMask.camera).toBe(false);
    expect(JSON.parse(localStorage.getItem(APPLY_MASK_KEY) ?? '{}').camera).toBe(false);

    // Filter to Thermal category and cycle forward & backward
    act(() => {
      result.current.setPresetCategory('Thermal');
    });
    const thermalIds = SHOWCASE_PRESETS.filter((p) => p.category === 'Thermal').map((p) => p.id);
    expect(result.current.filteredPresets.map((p) => p.id)).toEqual(thermalIds);

    act(() => {
      result.current.cyclePreset(1);
    });
    expect(result.current.scene.presetId).toBe(thermalIds[0]);

    act(() => {
      result.current.cyclePreset(-1);
    });
    expect(result.current.scene.presetId).toBe(thermalIds[thermalIds.length - 1]);

    // Select a specific preset and verify baselineScene tracks it
    const mercury = getPresetById('mercury-proof')!;
    act(() => {
      result.current.selectPreset(mercury);
    });
    expect(result.current.activePreset?.id).toBe('mercury-proof');
    expect(result.current.baselineScene.presetId).toBe('mercury-proof');
    expect(onNotice).toHaveBeenCalledWith('Preset: Mercury Proof');

    // Reroll seed emits formatted hex notice
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    act(() => {
      result.current.rerollSeed();
    });
    expect(onNotice).toHaveBeenLastCalledWith(expect.stringMatching(/^Seed 0x[0-9A-F]{8}$/));
  });
});
