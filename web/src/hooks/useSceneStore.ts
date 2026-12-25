import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraConfig, DEFAULT_SCENE, SceneIr, formatSeedHex } from '../types';
import {
  ApplyLayerMask,
  DEFAULT_APPLY_MASK,
  PresetCategory,
  PresetManifest,
  SHOWCASE_PRESETS,
  applyPreset,
  getForegroundBackdropContrast,
  getPresetById,
} from '../presets';
import type { HistoryTxApi } from '../components/SliderRow';
import { filterPresets } from '../components/fuzzy';
import type { CameraPresetKey, CommitSceneFn } from '../components/stageConstants';

const APPLY_MASK_STORAGE_KEY = 'setform.applyMask.v1';

function loadSavedApplyMask(): ApplyLayerMask {
  try {
    const raw = localStorage.getItem(APPLY_MASK_STORAGE_KEY);
    if (!raw) return DEFAULT_APPLY_MASK;
    const parsed = JSON.parse(raw) as Partial<ApplyLayerMask>;
    return {
      material: typeof parsed.material === 'boolean' ? parsed.material : DEFAULT_APPLY_MASK.material,
      lighting: typeof parsed.lighting === 'boolean' ? parsed.lighting : DEFAULT_APPLY_MASK.lighting,
      backdrop: typeof parsed.backdrop === 'boolean' ? parsed.backdrop : DEFAULT_APPLY_MASK.backdrop,
      camera: typeof parsed.camera === 'boolean' ? parsed.camera : DEFAULT_APPLY_MASK.camera,
      format: typeof parsed.format === 'boolean' ? parsed.format : DEFAULT_APPLY_MASK.format,
    };
  } catch {
    return DEFAULT_APPLY_MASK;
  }
}

export interface SceneStore {
  scene: SceneIr;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  historyTx: HistoryTxApi;
  applyMask: ApplyLayerMask;
  presetSearch: string;
  presetCategory: PresetCategory | 'All';
  activePreset: PresetManifest | undefined;
  baselineScene: SceneIr;
  filteredPresets: PresetManifest[];
  contrastRatio: number | null;
  setPresetSearch: (query: string) => void;
  setPresetCategory: (category: PresetCategory | 'All') => void;
  toggleApplyLayer: (layer: keyof ApplyLayerMask) => void;
  hydrateDefaultScene: (wasmScene: SceneIr) => void;
  commitScene: CommitSceneFn;
  updateCameraLive: (updater: (prev: CameraConfig) => CameraConfig) => void;
  snapshotHistory: () => void;
  selectPreset: (preset: PresetManifest) => void;
  cyclePreset: (delta: 1 | -1) => void;
  applyCameraPreset: (preset: CameraPresetKey) => void;
  rerollSeed: () => void;
  undo: () => void;
  redo: () => void;
}

/**
 * Owns canonical SceneIr state, 64-step undo/redo history with React 19 StrictMode-safe
 * transactional coalescing (`E-12`), selective-layer preset application (`E-02`),
 * and preset rail filtering (`E-15`).
 */
export function useSceneStore({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}): SceneStore {
  const [history, setHistory] = useState<{ past: SceneIr[]; present: SceneIr; future: SceneIr[] }>({
    past: [],
    present: DEFAULT_SCENE,
    future: [],
  });
  const [applyMask, setApplyMask] = useState<ApplyLayerMask>(() => loadSavedApplyMask());
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [presetCategory, setPresetCategory] = useState<PresetCategory | 'All'>('All');

  const scene = history.present;

  useEffect(() => {
    try {
      localStorage.setItem(APPLY_MASK_STORAGE_KEY, JSON.stringify(applyMask));
    } catch {
      // Ignore storage quota errors
    }
  }, [applyMask]);

  const activePreset = useMemo(() => getPresetById(scene.presetId), [scene.presetId]);
  const baselineScene = useMemo<SceneIr>(() => {
    if (!activePreset) return DEFAULT_SCENE;
    return applyPreset(DEFAULT_SCENE, activePreset, {
      material: true,
      lighting: true,
      backdrop: true,
      camera: true,
      format: true,
    });
  }, [activePreset]);
  const filteredPresets = useMemo(
    () => filterPresets(SHOWCASE_PRESETS, presetSearch, presetCategory),
    [presetSearch, presetCategory],
  );
  const contrastRatio = useMemo(() => getForegroundBackdropContrast(scene), [scene]);

  // Transactional undo coalescing for slider drags & textarea bursts (`E-12`, StrictMode-safe)
  const txRef = useRef<{ active: boolean; dirty: boolean }>({ active: false, dirty: false });
  const coalesceRef = useRef<{ activeKey: string | null; pendingKey: string | null; until: number }>({
    activeKey: null,
    pendingKey: null,
    until: 0,
  });

  const historyTx = useMemo<HistoryTxApi>(
    () => ({
      beginDrag: () => {
        txRef.current = { active: true, dirty: false };
        coalesceRef.current = { activeKey: null, pendingKey: null, until: 0 };
      },
      endDrag: () => {
        txRef.current = { active: false, dirty: false };
      },
      coalesceBurst: (key: string) => {
        coalesceRef.current.pendingKey = key;
      },
    }),
    [],
  );

  const hydrateDefaultScene = useCallback((wasmScene: SceneIr) => {
    setHistory((h) => (h.past.length === 0 ? { ...h, present: wasmScene } : h));
  }, []);

  const commitScene = useCallback<CommitSceneFn>((updater, burstKey) => {
    const now = performance.now();
    const key = burstKey ?? coalesceRef.current.pendingKey;
    coalesceRef.current.pendingKey = null;

    let shouldPush = true;
    if (txRef.current.active) {
      coalesceRef.current.activeKey = null;
      coalesceRef.current.until = 0;
      if (!txRef.current.dirty) {
        txRef.current.dirty = true;
        shouldPush = true;
      } else {
        shouldPush = false;
      }
    } else if (key !== null) {
      if (coalesceRef.current.activeKey === key && now < coalesceRef.current.until) {
        coalesceRef.current.until = now + 700;
        shouldPush = false;
      } else {
        coalesceRef.current.activeKey = key;
        coalesceRef.current.until = now + 700;
        shouldPush = true;
      }
    } else {
      coalesceRef.current.activeKey = null;
      coalesceRef.current.until = 0;
      shouldPush = true;
    }

    setHistory((h) => {
      const next = updater(h.present);
      if (shouldPush || h.past.length === 0) {
        return {
          past: [...h.past.slice(-63), h.present],
          present: next,
          future: [],
        };
      }
      return {
        ...h,
        present: next,
        future: [],
      };
    });
  }, []);

  const updateCameraLive = useCallback((updater: (prev: CameraConfig) => CameraConfig) => {
    setHistory((h) => ({
      ...h,
      present: {
        ...h.present,
        stage: {
          ...h.present.stage,
          camera: updater(h.present.stage.camera),
        },
      },
    }));
  }, []);

  const snapshotHistory = useCallback(() => {
    setHistory((h) => ({
      past: [...h.past.slice(-63), h.present],
      present: h.present,
      future: [],
    }));
  }, []);

  const selectPreset = useCallback(
    (preset: PresetManifest) => {
      commitScene((prev) => applyPreset(prev, preset, applyMask));
      onNotice(`Preset: ${preset.label}`);
    },
    [commitScene, applyMask, onNotice],
  );

  const cyclePreset = useCallback(
    (delta: 1 | -1) => {
      const list = filteredPresets.length > 0 ? filteredPresets : SHOWCASE_PRESETS;
      if (list.length === 0) return;
      const curIdx = list.findIndex((p) => p.id === scene.presetId);
      const nextIdx =
        curIdx === -1
          ? delta > 0
            ? 0
            : list.length - 1
          : (curIdx + delta + list.length) % list.length;
      selectPreset(list[nextIdx]);
    },
    [filteredPresets, scene.presetId, selectPreset],
  );

  const applyCameraPreset = useCallback(
    (preset: CameraPresetKey) => {
      if (scene.effect === 'liquid-melt') {
        const meltMap = {
          front: { rotX: 0, rotY: 0, rotZ: 0, fov: 45 },
          'three-quarter': { rotX: -0.55, rotY: 0.35, rotZ: 0.18, fov: 50 },
          low: { rotX: -1.29, rotY: 0.04, rotZ: 0.92, fov: 50 },
          side: { rotX: -0.25, rotY: 0.95, rotZ: 0.1, fov: 42 },
          reset: { rotX: -1.29, rotY: 0.04, rotZ: 0.92, fov: 50 },
        } as const;
        commitScene((prev) => ({
          ...prev,
          liquidMelt: { ...prev.liquidMelt, ...meltMap[preset] },
        }));
        return;
      }
      const wgpuMap = {
        front: { azimuth: 0, elevation: 0, distance: 4.8, fovDeg: 40, targetX: 0, targetY: 0 },
        'three-quarter': { azimuth: 0.45, elevation: 0.24, distance: 4.8, fovDeg: 40, targetX: 0, targetY: 0 },
        low: { azimuth: 0.15, elevation: -0.45, distance: 4.6, fovDeg: 52, targetX: 0, targetY: 0 },
        side: { azimuth: 1.05, elevation: 0.08, distance: 5.0, fovDeg: 38, targetX: 0, targetY: 0 },
        reset: { azimuth: 0.24, elevation: 0.14, distance: 4.8, fovDeg: 40, targetX: 0, targetY: 0 },
      } as const;
      commitScene((prev) => ({
        ...prev,
        stage: { ...prev.stage, camera: { ...wgpuMap[preset] } },
      }));
    },
    [scene.effect, commitScene],
  );

  const rerollSeed = useCallback(() => {
    const nextSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    commitScene((prev) => ({ ...prev, seed: nextSeed }));
    onNotice(`Seed ${formatSeedHex(nextSeed)}`);
  }, [commitScene, onNotice]);

  const undo = useCallback(() => {
    txRef.current = { active: false, dirty: false };
    coalesceRef.current = { activeKey: null, pendingKey: null, until: 0 };
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future.slice(0, 63)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    txRef.current = { active: false, dirty: false };
    coalesceRef.current = { activeKey: null, pendingKey: null, until: 0 };
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past.slice(-63), h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  const toggleApplyLayer = useCallback((layer: keyof ApplyLayerMask) => {
    setApplyMask((m) => ({ ...m, [layer]: !m[layer] }));
  }, []);

  return {
    scene,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undoCount: history.past.length,
    historyTx,
    applyMask,
    presetSearch,
    presetCategory,
    activePreset,
    baselineScene,
    filteredPresets,
    contrastRatio,
    setPresetSearch,
    setPresetCategory,
    toggleApplyLayer,
    hydrateDefaultScene,
    commitScene,
    updateCameraLive,
    snapshotHistory,
    selectPreset,
    cyclePreset,
    applyCameraPreset,
    rerollSeed,
    undo,
    redo,
  };
}
