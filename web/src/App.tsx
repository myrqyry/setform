import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Dices,
  Download,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  AspectRatio,
  BackdropPreset,
  BevelProfile,
  CameraConfig,
  DEFAULT_SCENE,
  EnvPreset,
  RIPPLE_PALETTES,
  RipplePaletteKey,
  SceneIr,
  formatSeedHex,
} from './types';
import {
  ApplyLayerMask,
  DEFAULT_APPLY_MASK,
  PresetManifest,
  SHOWCASE_PRESETS,
  applyPreset,
  getForegroundBackdropContrast,
  getPresetById,
} from './presets';
import { CanvasPngExporter, RippleEchoCanvas } from './RippleEchoCanvas';
import { LiquidMeltCanvas } from './LiquidMeltCanvas';
import {
  RenderConfigSummary,
  computeShapingMetrics,
  disposeWgpuViewport,
  drawViewportFrame,
  evalSeedPreview,
  exportWgpuPngBlob,
  getDefaultSceneFromWasm,
  getMaxExportDimension,
  initSetformWasm,
  loadRenderConfigSummary,
  migrateJsonWithWasmFallback,
  mountFontBytes,
  mountWgpuViewport,
  syncCameraLensPan,
  syncOrbitCamera,
  syncResizeViewport,
  syncViewportMesh,
  syncViewportParams,
} from './wasmClient';

type InspectorTab = 'type' | 'look' | 'stage';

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

const BACKDROP_STYLES: Record<BackdropPreset, { label: string; className: string }> = {
  'void-black': { label: 'Void', className: 'bg-[#0B0B0D]' },
  'darkroom-slate': { label: 'Slate', className: 'bg-[#121216]' },
  'warm-proof': { label: 'Warm', className: 'bg-[#F2F0EA]' },
  'studio-grid': { label: 'Grid', className: 'bg-[#0E0E12]' },
  'chroma-green': { label: 'Chroma', className: 'bg-[#00B140]' },
  transparent: { label: 'Alpha', className: 'bg-[#15151A]' },
};

const ENV_PRESET_OPTIONS: readonly { id: EnvPreset; label: string }[] = [
  { id: 'darkroom-stripboxes', label: 'Stripboxes' },
  { id: 'chrome-cyclorama', label: 'Cyclorama' },
  { id: 'warm-editorial', label: 'Editorial' },
  { id: 'neon-grid', label: 'Neon Grid' },
];

const ASPECT_RATIO_STYLE: Record<AspectRatio, string> = {
  '16:9': 'aspect-[16/9] max-w-[780px]',
  '4:5': 'aspect-[4/5] max-h-[500px]',
  '1:1': 'aspect-square max-h-[480px]',
  '9:16': 'aspect-[9/16] max-h-[520px]',
  '21:9': 'aspect-[21/9] max-w-[840px]',
};

const ASPECT_BASE_DIMS: Record<AspectRatio, readonly [number, number]> = {
  '16:9': [1280, 720],
  '4:5': [960, 1200],
  '1:1': [1080, 1080],
  '9:16': [720, 1280],
  '21:9': [1680, 720],
};

function computeExportDims(aspect: AspectRatio, scale: 1 | 2 | 4, maxDim: number): [number, number] {
  const [bw, bh] = ASPECT_BASE_DIMS[aspect];
  const rawW = bw * scale;
  const rawH = bh * scale;
  const peak = Math.max(rawW, rawH);
  if (peak <= maxDim) return [rawW, rawH];
  const ratio = maxDim / peak;
  return [Math.max(1, Math.round(rawW * ratio)), Math.max(1, Math.round(rawH * ratio))];
}

function buildExportFilename(scene: SceneIr, ext: string): string {
  const presetSlug = (scene.presetId ?? scene.effect).replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  const textSlug =
    scene.type.text
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]+/gi, '')
      .toLowerCase()
      .slice(0, 24) || 'specimen';
  const aspectSlug = scene.stage.aspectRatio.replace(':', 'x');
  const seedHex = formatSeedHex(scene.seed).slice(2).toLowerCase();
  return `${presetSlug}-${textSlug}-${aspectSlug}-${seedHex}.${ext}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

interface HistoryTxApi {
  beginDrag: () => void;
  endDrag: () => void;
  coalesceBurst: (key: string) => void;
}

const HistoryTxContext = createContext<HistoryTxApi>({
  beginDrag: () => {},
  endDrag: () => {},
  coalesceBurst: () => {},
});

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (val: number) => void;
}) {
  const tx = useContext(HistoryTxContext);
  const draggingRef = useRef(false);

  const finishDrag = useCallback(() => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    tx.endDrag();
  }, [tx]);

  useEffect(() => {
    return () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        tx.endDrag();
      }
    };
  }, [tx]);

  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted uppercase tracking-[0.08em]">{label}</span>
        <span className="font-mono text-ink tabular-nums">
          {step < 1 ? value.toFixed(2) : Math.round(value)}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        className="setform-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={() => {
          if (!draggingRef.current) {
            draggingRef.current = true;
            tx.beginDrag();
            window.addEventListener('pointerup', finishDrag, { once: true });
            window.addEventListener('pointercancel', finishDrag, { once: true });
          }
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onBlur={finishDrag}
        onKeyDown={(e) => {
          if (
            e.key === 'ArrowLeft' ||
            e.key === 'ArrowRight' ||
            e.key === 'ArrowUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'PageUp' ||
            e.key === 'PageDown'
          ) {
            tx.coalesceBurst(`slider:${label}`);
          }
        }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

export default function App() {
  const [history, setHistory] = useState<{ past: SceneIr[]; present: SceneIr; future: SceneIr[] }>({
    past: [],
    present: DEFAULT_SCENE,
    future: [],
  });
  const [tab, setTab] = useState<InspectorTab>('type');
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [wasmStatus, setWasmStatus] = useState<'loading' | 'wasm' | 'fallback'>('loading');
  const [gpuBackend, setGpuBackend] = useState<string | null>(null);
  const [meshTris, setMeshTris] = useState<number>(0);
  const [fontRev, setFontRev] = useState<number>(0);
  const [meltReset, setMeltReset] = useState<number>(0);
  const [camHudOpen, setCamHudOpen] = useState<boolean>(true);
  const [applyMask, setApplyMask] = useState<ApplyLayerMask>(() => loadSavedApplyMask());
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [exportScale, setExportScale] = useState<1 | 2 | 4>(2);
  const [exportTransparent, setExportTransparent] = useState<boolean>(false);
  const [exportingPng, setExportingPng] = useState<boolean>(false);
  const [renderConfig, setRenderConfig] = useState<RenderConfigSummary>(() => loadRenderConfigSummary());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const rippleExportRef = useRef<CanvasPngExporter | null>(null);
  const meltExportRef = useRef<CanvasPngExporter | null>(null);
  const frameCounterRef = useRef<HTMLSpanElement | null>(null);
  const frameSliderRef = useRef<HTMLInputElement | null>(null);
  const frameRef = useRef<number>(frame);
  const lastUploadedMeshKeyRef = useRef<string>('');
  const dragRef = useRef<{ active: boolean; x: number; y: number; mode: 'orbit' | 'pan' }>({
    active: false,
    x: 0,
    y: 0,
    mode: 'orbit',
  });

  const scene = history.present;
  const orbit = scene.stage.camera;
  const isWgpuEffect = scene.effect === 'standard-3d' || scene.effect === 'cyber-fluid-3d';
  const fpsRef = useRef<number>(scene.stage.fps);
  fpsRef.current = scene.stage.fps;
  if (!playing) {
    frameRef.current = frame;
  }
  const activePreset = useMemo(() => getPresetById(scene.presetId), [scene.presetId]);
  const contrastRatio = useMemo(() => getForegroundBackdropContrast(scene), [scene]);
  const totalFrames = scene.stage.durationSec * scene.stage.fps;
  const maxExportDim = useMemo(
    () => (scene.effect === 'ripple-echo' || scene.effect === 'liquid-melt' ? 4096 : getMaxExportDimension()),
    [scene.effect, gpuBackend, wasmStatus],
  );
  const [exportWidth, exportHeight] = useMemo(
    () => computeExportDims(scene.stage.aspectRatio, exportScale, maxExportDim),
    [scene.stage.aspectRatio, exportScale, maxExportDim],
  );

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(APPLY_MASK_STORAGE_KEY, JSON.stringify(applyMask));
    } catch {
      // Ignore storage quota errors
    }
  }, [applyMask]);

  useEffect(() => {
    let active = true;
    void initSetformWasm().then((ready) => {
      if (!active) return;
      setWasmStatus(ready ? 'wasm' : 'fallback');
      setRenderConfig(loadRenderConfigSummary());
      if (ready) {
        const wasmScene = getDefaultSceneFromWasm();
        if (wasmScene) {
          setHistory((h) => (h.past.length === 0 ? { ...h, present: wasmScene } : h));
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const seedPreview = useMemo(() => evalSeedPreview(scene.seed, 4), [scene.seed, wasmStatus]);
  const shapingMetrics = useMemo(
    () => computeShapingMetrics(scene.type.text, scene.type.fontSize, scene.type.lineHeight, scene.type.tracking),
    [scene.type.text, scene.type.fontSize, scene.type.lineHeight, scene.type.tracking, wasmStatus, fontRev],
  );

  // Mount live wgpu viewport on canvas with React 19 StrictMode-safe disposal (`E-99`)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));

    void mountWgpuViewport(canvas).then((backend) => {
      if (!active || !backend) return;
      lastUploadedMeshKeyRef.current = '';
      setGpuBackend(backend);
      setNotice(`Viewport live (${backend})`);
    });
    return () => {
      active = false;
      lastUploadedMeshKeyRef.current = '';
      disposeWgpuViewport();
    };
  }, []);

  // Resize observer decoupled from playback `frame` (`E-23`) and gated to 3D modes (`E-21`)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !gpuBackend || !isWgpuEffect) return;
    const syncSizeAndDraw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      syncResizeViewport(w, h);
      drawViewportFrame(frameRef.current / fpsRef.current);
    };
    syncSizeAndDraw();
    const observer = new ResizeObserver(syncSizeAndDraw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [gpuBackend, isWgpuEffect]);

  // Rebuild extruded mesh only when a 3D wgpu mode is active (`E-21`) and geometry inputs changed
  useEffect(() => {
    if (!gpuBackend || !isWgpuEffect) return;
    const meshKey = [
      fontRev,
      scene.type.text,
      scene.type.fontSize,
      scene.type.lineHeight,
      scene.type.tracking,
      scene.type.alignment,
      scene.standard3d.extrusionDepth,
      scene.standard3d.bevelSize,
      scene.standard3d.bevelSegments,
      scene.standard3d.bevelProfile,
    ].join('\0');
    if (lastUploadedMeshKeyRef.current === meshKey) return;
    lastUploadedMeshKeyRef.current = meshKey;
    const tris = syncViewportMesh(scene);
    setMeshTris(tris);
    drawViewportFrame(frameRef.current / fpsRef.current);
  }, [
    gpuBackend,
    isWgpuEffect,
    fontRev,
    scene.type.text,
    scene.type.fontSize,
    scene.type.lineHeight,
    scene.type.tracking,
    scene.type.alignment,
    scene.standard3d.extrusionDepth,
    scene.standard3d.bevelSize,
    scene.standard3d.bevelSegments,
    scene.standard3d.bevelProfile,
  ]);

  // Sync shader uniforms, orbit camera, and deterministic frame time (gated to 3D modes, `E-21`)
  useEffect(() => {
    if (!gpuBackend || !isWgpuEffect) return;
    syncViewportParams(scene);
    syncOrbitCamera(orbit.azimuth, orbit.elevation, orbit.distance);
    syncCameraLensPan(orbit.fovDeg, orbit.targetX, orbit.targetY);
    drawViewportFrame(frameRef.current / scene.stage.fps);
  }, [gpuBackend, isWgpuEffect, scene, orbit, frame]);

  // Transactional undo coalescing for slider drags & textarea bursts (`E-12`)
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

  const commitScene = useCallback((updater: (prev: SceneIr) => SceneIr, burstKey?: string) => {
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

  const handleSelectPreset = useCallback(
    (preset: PresetManifest) => {
      commitScene((prev) => applyPreset(prev, preset, applyMask));
      setNotice(`Preset: ${preset.label}`);
    },
    [commitScene, applyMask],
  );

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

  const applyCameraPreset = useCallback(
    (preset: 'front' | 'three-quarter' | 'low' | 'side' | 'reset') => {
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key === ' ' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === '0' && (e.target as HTMLElement)?.tagName !== 'TEXTAREA' && (e.target as HTMLElement)?.tagName !== 'INPUT') {
        e.preventDefault();
        applyCameraPreset('reset');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, applyCameraPreset]);

  // Decoupled playback loop (`E-23`): drive 3D wgpu & melt transport directly via refs
  // so 60fps playback never re-renders the full React tree.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const directLoop = (gpuBackend !== null && isWgpuEffect) || scene.effect === 'liquid-melt';
    const fps = scene.stage.fps;
    const total = Math.max(1, totalFrames);

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (directLoop) {
        const nextFrame = (frameRef.current + dt * fps) % total;
        frameRef.current = nextFrame;
        const whole = Math.floor(nextFrame);
        if (frameCounterRef.current) {
          frameCounterRef.current.textContent = String(whole).padStart(3, '0');
        }
        if (frameSliderRef.current) {
          frameSliderRef.current.value = String(whole);
        }
        if (gpuBackend && isWgpuEffect) {
          drawViewportFrame(nextFrame / fps);
        }
      } else {
        setFrame((f) => {
          const nextFrame = (f + dt * fps) % total;
          frameRef.current = nextFrame;
          return nextFrame;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (directLoop) {
        setFrame(frameRef.current);
      }
    };
  }, [playing, gpuBackend, isWgpuEffect, scene.effect, scene.stage.fps, totalFrames]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    try {
      if (file.name.endsWith('.json')) {
        const text = await file.text();
        const report = migrateJsonWithWasmFallback(text);
        commitScene(() => report.scene);
        const via = report.viaWasm ? 'WASM' : 'JS';
        setNotice(
          report.sourceFormat === 'anitxt-legacy'
            ? `Migrated ${file.name} via ${via} (${report.repairedFields.length} repaired)`
            : `Loaded ${file.name}`,
        );
      } else if (/\.(ttf|otf|woff2?)$/i.test(file.name)) {
        const slug = file.name.replace(/\.(ttf|otf|woff2?)$/i, '');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const mounted = mountFontBytes(bytes);
        if (mounted.ok) {
          commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSlug: slug } }));
          setFontRev((r) => r + 1);
          setNotice(
            `Mounted ${file.name} (${mounted.glyphCount} glyphs · ${(bytes.length / 1024).toFixed(0)} KB)`,
          );
        } else {
          setNotice(`Font rejected (${file.name}): ${mounted.error}`);
        }
      } else {
        setNotice(`Unsupported file: ${file.name}`);
      }
    } catch (err) {
      setNotice(`Import error: ${err instanceof Error ? err.message : 'invalid file'}`);
    }
  };

  const rerollSeed = () => {
    const nextSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    commitScene((prev) => ({ ...prev, seed: nextSeed }));
  };

  const exportSceneJson = () => {
    const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, buildExportFilename(scene, 'setform.json'));
  };

  const exportStillPng = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    const transparent = exportTransparent || scene.stage.backdrop === 'transparent';
    const timeS = frameRef.current / scene.stage.fps;
    try {
      let blob: Blob;
      if (scene.effect === 'ripple-echo') {
        const exporter = rippleExportRef.current;
        if (!exporter) throw new Error('Ripple Echo canvas is not ready');
        blob = await exporter(exportWidth, exportHeight, transparent);
      } else if (scene.effect === 'liquid-melt') {
        const exporter = meltExportRef.current;
        if (!exporter) throw new Error('Liquid Melt canvas is not ready');
        blob = await exporter(exportWidth, exportHeight, transparent);
      } else {
        if (!gpuBackend) throw new Error('WGPU viewport is not active');
        syncViewportParams(scene);
        syncOrbitCamera(orbit.azimuth, orbit.elevation, orbit.distance);
        syncCameraLensPan(orbit.fovDeg, orbit.targetX, orbit.targetY);
        blob = await exportWgpuPngBlob(exportWidth, exportHeight, timeS, transparent);
      }
      const filename = buildExportFilename(scene, 'png');
      triggerBlobDownload(blob, filename);
      setNotice(
        `Exported ${exportWidth}×${exportHeight} PNG${transparent ? ' (alpha)' : ''}`,
      );
      setExportMenuOpen(false);
    } catch (err) {
      setNotice(`PNG export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setExportingPng(false);
    }
  };

  const extrusionShadow = useMemo(() => {
    const depth = Math.round(scene.standard3d.extrusionDepth);
    if (scene.effect === 'cyber-fluid-3d') {
      const shift = Math.max(2, Math.round(scene.cyberFluid3d.chromaticShift * 8));
      return `${-shift}px 0 0 rgba(232,93,42,0.55), ${shift}px 0 0 rgba(92,158,255,0.55), 0 18px 40px rgba(0,0,0,0.65)`;
    }
    const layers: string[] = [];
    for (let i = 1; i <= Math.min(depth, 28); i++) {
      const shade = Math.max(18, 56 - i * 1.4);
      layers.push(`${i * 0.6}px ${i * 0.8}px 0 rgb(${shade}, ${shade}, ${shade + 4})`);
    }
    layers.push('0 22px 44px rgba(0,0,0,0.72)');
    return layers.join(', ');
  }, [scene.effect, scene.standard3d.extrusionDepth, scene.cyberFluid3d.chromaticShift]);

  const animPhase = (frame / totalFrames) * Math.PI * 2;
  const rx = scene.stage.tiltX + (playing ? Math.sin(animPhase) * 4 : 0);
  const ry = scene.stage.tiltY + (playing ? Math.cos(animPhase) * 8 : 0);

  return (
    <HistoryTxContext.Provider value={historyTx}>
    <div
      className="h-screen w-screen flex flex-col bg-void text-ink overflow-hidden select-none"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Top Bar — 40px */}
      <header className="h-[40px] shrink-0 border-b border-hairline bg-surface px-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 bg-accent rounded-[1px]" />
            <span className="text-[13px] font-semibold tracking-[0.06em] uppercase">Setform</span>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-[0.1em] px-1.5 py-0.5 border border-hairline bg-elevated text-muted rounded-[2px]">
            {wasmStatus === 'wasm' ? 'WASM Live' : wasmStatus === 'loading' ? 'WASM…' : 'JS Fallback'}
          </span>
          {notice && <span className="text-[11px] font-mono text-accent">{notice}</span>}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={rerollSeed}
            title="Reroll deterministic ChaCha8 seed"
            className="h-6 px-2 flex items-center gap-1.5 border border-hairline bg-elevated hover:border-muted/60 rounded-[2px] text-[11px] font-mono tabular-nums text-ink"
          >
            <Dices className="w-3 h-3 text-accent" />
            {formatSeedHex(scene.seed)}
          </button>
          <button
            onClick={undo}
            disabled={history.past.length === 0}
            title="Undo (Cmd/Ctrl+Z)"
            className="h-6 w-6 flex items-center justify-center border border-hairline bg-elevated rounded-[2px] disabled:opacity-35 hover:border-muted/60"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            onClick={redo}
            disabled={history.future.length === 0}
            title="Redo (Cmd/Ctrl+Shift+Z)"
            className="h-6 w-6 flex items-center justify-center border border-hairline bg-elevated rounded-[2px] disabled:opacity-35 hover:border-muted/60"
          >
            <Redo2 className="w-3 h-3" />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="h-6 px-2 flex items-center gap-1 border border-hairline bg-elevated hover:border-muted/60 rounded-[2px] text-[11px]"
          >
            <Upload className="w-3 h-3" />
            Import
          </button>
          <div ref={exportMenuRef} className="relative">
            <button
              onClick={() => setExportMenuOpen((o) => !o)}
              title="Export high-resolution PNG still (1×/2×/4×, optional transparent alpha)"
              className={`h-6 px-2 flex items-center gap-1 border rounded-[2px] text-[11px] font-medium transition-colors ${
                exportMenuOpen
                  ? 'border-accent bg-elevated text-ink'
                  : 'border-hairline bg-elevated hover:border-accent text-ink'
              }`}
            >
              <Camera className="w-3 h-3 text-accent" />
              Export PNG
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 top-8 z-30 w-[236px] border border-hairline bg-surface shadow-2xl rounded-[2px] p-2.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Export Still</span>
                  <span className="text-[10px] font-mono tabular-nums text-ink">
                    {exportWidth}×{exportHeight}
                  </span>
                </div>
                <div className="space-y-1">
                  <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-muted">Scale</span>
                  <div className="grid grid-cols-3 gap-1">
                    {([1, 2, 4] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setExportScale(s)}
                        className={`h-6 text-[10px] font-mono border rounded-[2px] ${
                          exportScale === s
                            ? 'border-accent text-ink bg-elevated'
                            : 'border-hairline text-muted hover:text-ink'
                        }`}
                      >
                        {s}×
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between cursor-pointer text-[10px] font-mono">
                  <span className="uppercase tracking-[0.08em] text-muted">Transparent Alpha</span>
                  <input
                    type="checkbox"
                    checked={exportTransparent || scene.stage.backdrop === 'transparent'}
                    disabled={scene.stage.backdrop === 'transparent'}
                    onChange={(e) => setExportTransparent(e.target.checked)}
                    className="accent-accent"
                  />
                </label>
                <div className="text-[9px] font-mono text-muted/80 truncate" title={buildExportFilename(scene, 'png')}>
                  {buildExportFilename(scene, 'png')}
                </div>
                <button
                  onClick={() => void exportStillPng()}
                  disabled={exportingPng}
                  className="w-full h-7 flex items-center justify-center gap-1.5 bg-accent hover:bg-accent/90 disabled:opacity-50 text-void font-medium rounded-[2px] text-[11px]"
                >
                  <Download className="w-3 h-3" />
                  {exportingPng ? 'Rendering…' : 'Save PNG'}
                </button>
              </div>
            )}
          </div>
          <button
            onClick={exportSceneJson}
            className="h-6 px-2 flex items-center gap-1 bg-accent hover:bg-accent/90 text-void font-medium rounded-[2px] text-[11px]"
          >
            <Download className="w-3 h-3" />
            Export IR
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.ttf,.otf,.woff,.woff2"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex">
        {/* Left Presets Rail — 220px */}
        <aside className="w-[220px] shrink-0 border-r border-hairline bg-surface flex flex-col">
          <div className="px-3 py-2 border-b border-hairline flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted">Presets</span>
            <span className="text-[10px] font-mono tabular-nums text-muted">{SHOWCASE_PRESETS.length}</span>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {SHOWCASE_PRESETS.map((preset) => {
              const active = scene.presetId === preset.id;
              const engineTag =
                preset.engine === 'standard-3d'
                  ? '3D'
                  : preset.engine === 'cyber-fluid-3d'
                    ? 'FLUID'
                    : preset.engine === 'ripple-echo'
                      ? 'ECHO'
                      : 'MELT';
              return (
                <button
                  key={preset.id}
                  onClick={() => handleSelectPreset(preset)}
                  className={`w-full text-left border rounded-[2px] p-1.5 transition-colors ${
                    active ? 'border-accent bg-elevated' : 'border-hairline bg-void/40 hover:border-muted/50'
                  }`}
                >
                  <div
                    className="h-9 mb-1.5 rounded-[1px] border border-hairline/70 flex items-center justify-between px-2 overflow-hidden"
                    style={{ backgroundColor: preset.swatchBg }}
                  >
                    <span
                      className="font-bold text-[14px] tracking-wider leading-none"
                      style={{
                        color: preset.swatchPrimary,
                        textShadow:
                          preset.engine === 'liquid-melt'
                            ? `0 2px 6px ${preset.swatchPrimary}cc, 0 -1px 4px ${preset.swatchAccent}99`
                            : preset.engine === 'ripple-echo'
                              ? `0 2px 0 ${preset.swatchAccent}, 0 4px 0 ${preset.swatchAccent}66`
                              : preset.engine === 'cyber-fluid-3d'
                                ? `-2px 0 ${preset.swatchAccent}aa, 2px 0 ${preset.swatchPrimary}88`
                                : `1px 1px 0 ${preset.swatchAccent}bb`,
                      }}
                    >
                      Aa
                    </span>
                    <span className="text-[8px] font-mono uppercase tracking-[0.08em] text-muted bg-void/65 px-1 py-0.5 rounded-[1px]">
                      {preset.category} · {engineTag}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-ink truncate">{preset.label}</span>
                    {active && <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />}
                  </div>
                  <div className="text-[9.5px] text-muted leading-snug mt-0.5 line-clamp-2">{preset.blurb}</div>
                </button>
              );
            })}
          </div>
          {contrastRatio !== null && contrastRatio < 1.6 && activePreset?.patch.backdrop?.backdrop && (
            <div className="px-2.5 py-1.5 border-t border-hairline bg-elevated/80 flex items-center justify-between gap-1.5 text-[9.5px] font-mono">
              <span className="text-accent truncate">Low contrast</span>
              <button
                onClick={() =>
                  commitScene((prev) => ({
                    ...prev,
                    stage: {
                      ...prev.stage,
                      backdrop: activePreset.patch.backdrop?.backdrop ?? prev.stage.backdrop,
                    },
                  }))
                }
                className="px-1.5 py-0.5 border border-accent text-ink hover:bg-accent hover:text-void rounded-[2px] shrink-0"
              >
                Apply BG
              </button>
            </div>
          )}
          <div className="p-2 border-t border-hairline space-y-1.5 bg-surface">
            <div className="flex items-center justify-between">
              <span className="text-[9px] font-mono uppercase tracking-[0.1em] text-muted">Apply Layers</span>
              <span className="text-[9px] font-mono text-muted/70">Text Locked</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {([
                ['material', 'MAT'],
                ['lighting', 'LGT'],
                ['backdrop', 'BG'],
                ['camera', 'CAM'],
                ['format', 'FMT'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setApplyMask((m) => ({ ...m, [key]: !m[key] }))}
                  title={`Include ${key} when selecting presets`}
                  className={`h-5 text-[9px] font-mono uppercase border rounded-[2px] transition-colors ${
                    applyMask[key]
                      ? 'border-accent text-ink bg-elevated'
                      : 'border-hairline text-muted/60 bg-void/50 hover:text-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Central Proof Stage */}
        <main className="flex-1 min-w-0 relative bg-void flex flex-col items-center justify-center p-6 overflow-hidden">
          <div
            className={`relative w-full ${ASPECT_RATIO_STYLE[scene.stage.aspectRatio]} ${
              BACKDROP_STYLES[scene.stage.backdrop].className
            } border border-hairline flex items-center justify-center overflow-hidden ${
              scene.effect === 'cyber-fluid-3d' ? 'cyber-fluid-stage' : ''
            }`}
            style={{
              backgroundImage:
                scene.stage.backdrop === 'studio-grid'
                  ? 'linear-gradient(to right, rgba(237,235,228,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(237,235,228,0.06) 1px, transparent 1px)'
                  : scene.stage.backdrop === 'transparent'
                    ? 'linear-gradient(45deg, #1b1b21 25%, transparent 25%), linear-gradient(-45deg, #1b1b21 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1b21 75%), linear-gradient(-45deg, transparent 75%, #1b1b21 75%)'
                    : undefined,
              backgroundSize:
                scene.stage.backdrop === 'studio-grid'
                  ? '28px 28px'
                  : scene.stage.backdrop === 'transparent'
                    ? '20px 20px'
                    : undefined,
              backgroundPosition: scene.stage.backdrop === 'transparent' ? '0 0, 0 10px, 10px -10px, -10px 0' : undefined,
              perspective: '900px',
            }}
          >
            {/* Crop Marks */}
            {scene.stage.showCropMarks && (
              <>
                <span className="absolute top-3 left-3 w-3 h-3 border-t border-l border-ink/40" />
                <span className="absolute top-3 right-3 w-3 h-3 border-t border-r border-ink/40" />
                <span className="absolute bottom-3 left-3 w-3 h-3 border-b border-l border-ink/40" />
                <span className="absolute bottom-3 right-3 w-3 h-3 border-b border-r border-ink/40" />
              </>
            )}

            <canvas
              ref={canvasRef}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                const isPan = e.shiftKey || e.button === 1 || e.button === 2;
                snapshotHistory();
                dragRef.current = { active: true, x: e.clientX, y: e.clientY, mode: isPan ? 'pan' : 'orbit' };
                (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                const dx = e.clientX - dragRef.current.x;
                const dy = e.clientY - dragRef.current.y;
                const mode = dragRef.current.mode;
                dragRef.current = { active: true, x: e.clientX, y: e.clientY, mode };
                if (mode === 'pan') {
                  updateCameraLive((prev) => {
                    const scale = prev.distance * 0.0022;
                    return {
                      ...prev,
                      targetX: Math.max(-4, Math.min(4, prev.targetX - dx * scale)),
                      targetY: Math.max(-3, Math.min(3, prev.targetY + dy * scale)),
                    };
                  });
                } else {
                  updateCameraLive((prev) => ({
                    ...prev,
                    azimuth: prev.azimuth - dx * 0.008,
                    elevation: Math.max(-1.396, Math.min(1.396, prev.elevation + dy * 0.008)),
                  }));
                }
              }}
              onPointerUp={(e) => {
                dragRef.current.active = false;
                try {
                  (e.target as HTMLCanvasElement).releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore if not captured
                }
              }}
              onWheel={(e) => {
                e.preventDefault();
                updateCameraLive((prev) => ({
                  ...prev,
                  distance: Math.max(1.6, Math.min(18.0, prev.distance + e.deltaY * 0.004)),
                }));
              }}
              className={`absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing ${
                gpuBackend && scene.effect !== 'ripple-echo' && scene.effect !== 'liquid-melt'
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            />

            {scene.effect === 'ripple-echo' && (
              <RippleEchoCanvas
                text={scene.type.text}
                params={scene.rippleEcho}
                backdrop={scene.stage.backdrop}
                timeS={frame / scene.stage.fps}
                fontScale={scene.type.fontSize}
                alignment={scene.type.alignment}
                exportRef={rippleExportRef}
              />
            )}

            {scene.effect === 'liquid-melt' && (
              <LiquidMeltCanvas
                text={scene.type.text}
                params={scene.liquidMelt}
                backdrop={scene.stage.backdrop}
                fontScale={scene.type.fontSize}
                alignment={scene.type.alignment}
                playing={playing}
                resetSignal={meltReset}
                exportRef={meltExportRef}
              />
            )}

            <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 text-[10px] font-mono uppercase tracking-[0.14em] text-muted/90 tabular-nums bg-void/55 px-2 py-0.5 rounded-[2px]">
              {scene.stage.aspectRatio} ·{' '}
              {activePreset
                ? activePreset.label.toUpperCase()
                : scene.effect === 'liquid-melt'
                  ? 'LIQUID MELT'
                  : scene.effect === 'ripple-echo'
                    ? 'RIPPLE ECHO'
                    : scene.effect === 'standard-3d'
                      ? 'STANDARD 3D'
                      : 'CYBERSLOP'}{' '}
              · {formatSeedHex(scene.seed)}
              {gpuBackend && scene.effect !== 'ripple-echo' && scene.effect !== 'liquid-melt'
                ? ` · ${gpuBackend} · ${meshTris}△`
                : ''}
            </div>

            {scene.effect !== 'ripple-echo' && (
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1">
                {camHudOpen ? (
                  <>
                    <div className="flex items-center gap-0.5 px-1.5 py-1 bg-void/70 backdrop-blur-sm border border-hairline/80 rounded-[2px]">
                      {([
                        ['front', 'Front'],
                        ['three-quarter', '3/4'],
                        ['low', 'Low'],
                        ['side', 'Side'],
                        ['reset', 'Reset'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => applyCameraPreset(key)}
                          className="h-5 px-1.5 text-[10px] font-mono uppercase tracking-[0.06em] text-muted hover:text-ink hover:bg-elevated/80 rounded-[2px] transition-colors"
                        >
                          {label}
                        </button>
                      ))}
                      <span className="w-px h-3.5 bg-hairline/80 mx-1" />
                      <button
                        title={scene.effect === 'liquid-melt' ? 'Wider FOV' : 'Zoom in'}
                        onClick={() => {
                          if (scene.effect === 'liquid-melt') {
                            commitScene((prev) => ({
                              ...prev,
                              liquidMelt: { ...prev.liquidMelt, fov: Math.max(22, prev.liquidMelt.fov - 4) },
                            }));
                          } else {
                            commitScene((prev) => ({
                              ...prev,
                              stage: {
                                ...prev.stage,
                                camera: {
                                  ...prev.stage.camera,
                                  distance: Math.max(2, +(prev.stage.camera.distance - 0.5).toFixed(1)),
                                },
                              },
                            }));
                          }
                        }}
                        className="h-5 w-5 flex items-center justify-center text-[11px] font-mono text-muted hover:text-ink hover:bg-elevated/80 rounded-[2px]"
                      >
                        +
                      </button>
                      <button
                        title={scene.effect === 'liquid-melt' ? 'Narrower FOV' : 'Zoom out'}
                        onClick={() => {
                          if (scene.effect === 'liquid-melt') {
                            commitScene((prev) => ({
                              ...prev,
                              liquidMelt: { ...prev.liquidMelt, fov: Math.min(80, prev.liquidMelt.fov + 4) },
                            }));
                          } else {
                            commitScene((prev) => ({
                              ...prev,
                              stage: {
                                ...prev.stage,
                                camera: {
                                  ...prev.stage.camera,
                                  distance: Math.min(16, +(prev.stage.camera.distance + 0.5).toFixed(1)),
                                },
                              },
                            }));
                          }
                        }}
                        className="h-5 w-5 flex items-center justify-center text-[11px] font-mono text-muted hover:text-ink hover:bg-elevated/80 rounded-[2px]"
                      >
                        −
                      </button>
                      <span className="w-px h-3.5 bg-hairline/80 mx-1" />
                      <button
                        title="Hide camera bar"
                        onClick={() => setCamHudOpen(false)}
                        className="h-5 px-1 text-[10px] font-mono text-muted/80 hover:text-ink"
                      >
                        ×
                      </button>
                    </div>
                    <div className="pointer-events-none text-[9px] font-mono text-muted/75 bg-void/45 px-1.5 py-0.5 rounded-[2px] tracking-[0.04em]">
                      {scene.effect === 'liquid-melt'
                        ? `FOV ${Math.round(scene.liquidMelt.fov)}° · X ${scene.liquidMelt.rotX.toFixed(2)} · Y ${scene.liquidMelt.rotY.toFixed(2)} · 0 reset`
                        : 'Drag orbit · Shift+drag pan · Scroll zoom · 0 reset'}
                    </div>
                  </>
                ) : (
                  <button
                    onClick={() => setCamHudOpen(true)}
                    className="h-5 px-2 bg-void/65 backdrop-blur-sm border border-hairline/80 rounded-[2px] text-[9px] font-mono uppercase tracking-[0.08em] text-muted hover:text-ink"
                  >
                    Cam
                  </button>
                )}
              </div>
            )}

            {!gpuBackend && scene.effect !== 'ripple-echo' && scene.effect !== 'liquid-melt' && (
              <div
                className="whitespace-pre-wrap font-bold px-8 transition-transform duration-150"
                style={{
                  fontSize: `${Math.min(scene.type.fontSize, 136)}px`,
                  lineHeight: scene.type.lineHeight,
                  letterSpacing: `${scene.type.tracking}em`,
                  textAlign: scene.type.alignment,
                  color: scene.effect === 'cyber-fluid-3d' ? '#F3F1EA' : scene.standard3d.color,
                  textShadow: extrusionShadow,
                  transform: `rotateX(${rx}deg) rotateY(${ry}deg)`,
                  filter: `brightness(${Math.pow(2, scene.stage.exposureEv * 0.35).toFixed(2)})`,
                }}
              >
                {scene.type.text || 'SET\nFORM'}
              </div>
            )}
          </div>

          {dragActive && (
            <div className="absolute inset-4 border-2 border-dashed border-accent bg-void/80 flex items-center justify-center z-20">
              <div className="text-center space-y-1">
                <p className="text-sm font-medium text-ink">Drop proof or font to load</p>
                <p className="text-[11px] font-mono text-muted">.anitxt.json · .setform.json · .ttf · .otf · .woff2</p>
              </div>
            </div>
          )}
        </main>

        {/* Right 3-Tab Inspector — 272px */}
        <aside className="w-[272px] shrink-0 border-l border-hairline bg-surface flex flex-col">
          <div className="h-[36px] shrink-0 grid grid-cols-3 border-b border-hairline">
            {(['type', 'look', 'stage'] as InspectorTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`text-[11px] font-mono uppercase tracking-[0.1em] border-b-2 transition-colors ${
                  tab === t ? 'border-accent text-ink bg-elevated/60' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {tab === 'type' && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Text Specimen</span>
                  <textarea
                    rows={3}
                    value={scene.type.text}
                    onChange={(e) =>
                      commitScene(
                        (prev) => ({
                          ...prev,
                          type: { ...prev.type, text: e.target.value },
                        }),
                        'type.text',
                      )
                    }
                    className="w-full bg-void border border-hairline focus:border-accent outline-none rounded-[2px] p-2 text-[13px] font-sans text-ink resize-none"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Font Slug</span>
                  <div className="px-2 py-1.5 bg-void border border-hairline rounded-[2px] text-[12px] font-mono text-ink truncate">
                    {scene.type.fontSlug}
                  </div>
                </div>

                <SliderRow
                  label="Size"
                  value={scene.type.fontSize}
                  min={28}
                  max={140}
                  step={1}
                  suffix="px"
                  onChange={(fontSize) => commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize } }))}
                />
                <SliderRow
                  label="Leading"
                  value={scene.type.lineHeight}
                  min={0.75}
                  max={1.6}
                  step={0.01}
                  onChange={(lineHeight) => commitScene((prev) => ({ ...prev, type: { ...prev.type, lineHeight } }))}
                />
                <SliderRow
                  label="Tracking"
                  value={scene.type.tracking}
                  min={-0.08}
                  max={0.3}
                  step={0.01}
                  suffix="em"
                  onChange={(tracking) => commitScene((prev) => ({ ...prev, type: { ...prev.type, tracking } }))}
                />

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Alignment</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['left', 'center', 'right'] as const).map((alignment) => (
                      <button
                        key={alignment}
                        onClick={() => commitScene((prev) => ({ ...prev, type: { ...prev.type, alignment } }))}
                        className={`h-7 text-[11px] font-mono uppercase border rounded-[2px] ${
                          scene.type.alignment === alignment
                            ? 'border-accent text-ink bg-elevated'
                            : 'border-hairline text-muted hover:text-ink'
                        }`}
                      >
                        {alignment}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2 border border-hairline bg-void/70 rounded-[2px] space-y-1 text-[10px] font-mono">
                  <div className="flex items-center justify-between text-muted">
                    <span className="uppercase tracking-[0.08em]">Shaping ({shapingMetrics.source})</span>
                    <span className="text-ink tabular-nums">
                      {shapingMetrics.lineCount}L · {shapingMetrics.glyphCount}G
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted">
                    <span>Bounds</span>
                    <span className="text-ink tabular-nums">
                      {Math.round(shapingMetrics.totalWidth)} × {Math.round(shapingMetrics.totalHeight)} px
                    </span>
                  </div>
                </div>
              </>
            )}

            {tab === 'look' && (
              <>
                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Engine Mode</span>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      ['standard-3d', 'Std 3D'],
                      ['cyber-fluid-3d', 'Cyberslop'],
                      ['ripple-echo', 'Echo'],
                      ['liquid-melt', 'Melt'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => commitScene((prev) => ({ ...prev, effect: key }))}
                        className={`h-8 text-[11px] font-medium border rounded-[2px] ${
                          scene.effect === key
                            ? 'border-accent text-ink bg-elevated'
                            : 'border-hairline text-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {scene.effect === 'liquid-melt' ? (
                  <>
                    <div className="space-y-2.5 pt-1 border-t border-hairline/70">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Simulation</span>
                        <button
                          onClick={() => setMeltReset((n) => n + 1)}
                          className="h-5 px-1.5 text-[10px] font-mono uppercase border border-hairline bg-elevated hover:border-accent rounded-[2px] text-ink"
                        >
                          Reset Drip
                        </button>
                      </div>
                      <SliderRow
                        label="Flow Substeps"
                        value={scene.liquidMelt.flowSubsteps}
                        min={1}
                        max={6}
                        step={1}
                        onChange={(flowSubsteps) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, flowSubsteps } }))
                        }
                      />
                      <SliderRow
                        label="Pre-warm"
                        value={scene.liquidMelt.prewarmSteps}
                        min={0}
                        max={240}
                        step={5}
                        suffix="f"
                        onChange={(prewarmSteps) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, prewarmSteps } }))
                        }
                      />
                      <SliderRow
                        label="Drop Reach"
                        value={scene.liquidMelt.dropReach}
                        min={1}
                        max={10}
                        step={0.1}
                        onChange={(dropReach) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, dropReach } }))
                        }
                      />
                      <SliderRow
                        label="Surface Tension"
                        value={scene.liquidMelt.surfaceTension}
                        min={0}
                        max={0.4}
                        step={0.01}
                        onChange={(surfaceTension) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, surfaceTension } }))
                        }
                      />
                      <SliderRow
                        label="Neck Break"
                        value={scene.liquidMelt.neckBreak}
                        min={0}
                        max={0.08}
                        step={0.002}
                        onChange={(neckBreak) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, neckBreak } }))
                        }
                      />
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                      <span className="block text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Compositor</span>
                      <SliderRow
                        label="Dissolve"
                        value={scene.liquidMelt.dissolve}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(dissolve) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, dissolve } }))
                        }
                      />
                      <SliderRow
                        label="Glow"
                        value={scene.liquidMelt.glow}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(glow) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, glow } }))
                        }
                      />
                      <SliderRow
                        label="Fatness"
                        value={scene.liquidMelt.fatness}
                        min={0}
                        max={0.8}
                        step={0.01}
                        onChange={(fatness) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, fatness } }))
                        }
                      />
                      <SliderRow
                        label="Film Grain"
                        value={scene.liquidMelt.filmGrain}
                        min={0}
                        max={0.25}
                        step={0.01}
                        onChange={(filmGrain) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, filmGrain } }))
                        }
                      />
                      <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                        {([
                          ['baseColor', 'Base'],
                          ['midColor', 'Mid Glow'],
                          ['hotColor', 'Core Hot'],
                        ] as const).map(([field, label]) => (
                          <label key={field} className="flex flex-col gap-1">
                            <span className="text-[9px] font-mono uppercase tracking-[0.06em] text-muted truncate">
                              {label}
                            </span>
                            <input
                              type="color"
                              value={scene.liquidMelt[field]}
                              onChange={(e) =>
                                commitScene((prev) => ({
                                  ...prev,
                                  liquidMelt: { ...prev.liquidMelt, [field]: e.target.value },
                                }))
                              }
                              className="w-full h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                      <span className="block text-[10px] font-mono uppercase tracking-[0.1em] text-muted">3D Rig</span>
                      <SliderRow
                        label="Tilt X"
                        value={scene.liquidMelt.rotX}
                        min={-1.5}
                        max={0.6}
                        step={0.01}
                        onChange={(rotX) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, rotX } }))
                        }
                      />
                      <SliderRow
                        label="Yaw Y"
                        value={scene.liquidMelt.rotY}
                        min={-1.2}
                        max={1.2}
                        step={0.01}
                        onChange={(rotY) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, rotY } }))
                        }
                      />
                      <SliderRow
                        label="Roll Z"
                        value={scene.liquidMelt.rotZ}
                        min={-1.2}
                        max={1.2}
                        step={0.01}
                        onChange={(rotZ) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, rotZ } }))
                        }
                      />
                      <SliderRow
                        label="Lens FOV"
                        value={scene.liquidMelt.fov}
                        min={22}
                        max={80}
                        step={1}
                        suffix="°"
                        onChange={(fov) =>
                          commitScene((prev) => ({ ...prev, liquidMelt: { ...prev.liquidMelt, fov } }))
                        }
                      />
                    </div>
                  </>
                ) : scene.effect === 'ripple-echo' ? (
                  <>
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Palette</span>
                      <div className="grid grid-cols-2 gap-1">
                        {(Object.keys(RIPPLE_PALETTES) as RipplePaletteKey[]).map((key) => (
                          <button
                            key={key}
                            onClick={() =>
                              commitScene((prev) => ({
                                ...prev,
                                rippleEcho: {
                                  ...prev.rippleEcho,
                                  palette: key,
                                  colors: [...RIPPLE_PALETTES[key]] as [string, string, string, string],
                                },
                              }))
                            }
                            className={`h-7 px-1.5 flex items-center justify-between border rounded-[2px] text-[10px] font-mono uppercase ${
                              scene.rippleEcho.palette === key
                                ? 'border-accent text-ink bg-elevated'
                                : 'border-hairline text-muted hover:text-ink'
                            }`}
                          >
                            <span>{key}</span>
                            <span className="flex gap-[1px]">
                              {RIPPLE_PALETTES[key].map((c) => (
                                <span key={c} className="w-1.5 h-2.5" style={{ backgroundColor: c }} />
                              ))}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Vanish Shape</span>
                      <div className="grid grid-cols-2 gap-1">
                        {(['line', 'point'] as const).map((shape) => (
                          <button
                            key={shape}
                            onClick={() =>
                              commitScene((prev) => ({
                                ...prev,
                                rippleEcho: { ...prev.rippleEcho, vanishShape: shape },
                              }))
                            }
                            className={`h-7 text-[10px] font-mono uppercase border rounded-[2px] ${
                              scene.rippleEcho.vanishShape === shape
                                ? 'border-accent text-ink bg-elevated'
                                : 'border-hairline text-muted hover:text-ink'
                            }`}
                          >
                            {shape}
                          </button>
                        ))}
                      </div>
                    </div>

                    <SliderRow
                      label="Speed"
                      value={scene.rippleEcho.speed}
                      min={0}
                      max={200}
                      step={1}
                      onChange={(speed) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, speed } }))
                      }
                    />
                    <SliderRow
                      label="Density"
                      value={scene.rippleEcho.density}
                      min={20}
                      max={140}
                      step={1}
                      onChange={(density) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, density } }))
                      }
                    />
                    <SliderRow
                      label="Wave"
                      value={scene.rippleEcho.wave}
                      min={0}
                      max={60}
                      step={1}
                      onChange={(wave) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, wave } }))
                      }
                    />
                    <SliderRow
                      label="Line Width"
                      value={scene.rippleEcho.lineWidth}
                      min={5}
                      max={70}
                      step={1}
                      suffix="%"
                      onChange={(lineWidth) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, lineWidth } }))
                      }
                    />
                    <SliderRow
                      label="Anchor Y"
                      value={scene.rippleEcho.anchorY}
                      min={0.1}
                      max={0.65}
                      step={0.01}
                      onChange={(anchorY) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, anchorY } }))
                      }
                    />
                    <SliderRow
                      label="Vanish Y"
                      value={scene.rippleEcho.vanishY}
                      min={0.35}
                      max={0.98}
                      step={0.01}
                      onChange={(vanishY) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, vanishY } }))
                      }
                    />
                    <SliderRow
                      label="Convergence"
                      value={scene.rippleEcho.convergence}
                      min={0.6}
                      max={3.0}
                      step={0.05}
                      onChange={(convergence) =>
                        commitScene((prev) => ({ ...prev, rippleEcho: { ...prev.rippleEcho, convergence } }))
                      }
                    />
                    <div className="space-y-1 pt-0.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Band Colors</span>
                      <div className="grid grid-cols-4 gap-1">
                        {scene.rippleEcho.colors.map((hex, idx) => (
                          <input
                            key={idx}
                            type="color"
                            aria-label={`Band color ${idx + 1}`}
                            value={hex}
                            onChange={(e) => {
                              const nextColors = [...scene.rippleEcho.colors] as [string, string, string, string];
                              nextColors[idx] = e.target.value;
                              commitScene((prev) => ({
                                ...prev,
                                rippleEcho: { ...prev.rippleEcho, colors: nextColors },
                              }));
                            }}
                            className="w-full h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                          />
                        ))}
                      </div>
                    </div>
                    <label className="flex items-center justify-between pt-1">
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Cap Color</span>
                      <input
                        type="color"
                        value={scene.rippleEcho.capColor}
                        onChange={(e) =>
                          commitScene((prev) => ({
                            ...prev,
                            rippleEcho: { ...prev.rippleEcho, capColor: e.target.value },
                          }))
                        }
                        className="w-8 h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                      />
                    </label>
                  </>
                ) : scene.effect === 'standard-3d' ? (
                  <>
                    <SliderRow
                      label="Extrusion"
                      value={scene.standard3d.extrusionDepth}
                      min={0}
                      max={28}
                      step={1}
                      onChange={(extrusionDepth) =>
                        commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, extrusionDepth } }))
                      }
                    />
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Bevel Profile</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['sharp', 'chamfer', 'round', 'stepped', 'cove', 'pillow'] as BevelProfile[]).map(
                          (bevelProfile) => (
                            <button
                              key={bevelProfile}
                              onClick={() =>
                                commitScene((prev) => ({
                                  ...prev,
                                  standard3d: { ...prev.standard3d, bevelProfile },
                                }))
                              }
                              className={`h-6 text-[9.5px] font-mono uppercase border rounded-[2px] ${
                                scene.standard3d.bevelProfile === bevelProfile
                                  ? 'border-accent text-ink bg-elevated'
                                  : 'border-hairline text-muted hover:text-ink'
                              }`}
                            >
                              {bevelProfile}
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                    <SliderRow
                      label="Bevel Size"
                      value={scene.standard3d.bevelSize}
                      min={0}
                      max={0.2}
                      step={0.005}
                      onChange={(bevelSize) =>
                        commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, bevelSize } }))
                      }
                    />
                    <SliderRow
                      label="Bevel Segments"
                      value={scene.standard3d.bevelSegments}
                      min={1}
                      max={12}
                      step={1}
                      onChange={(bevelSegments) =>
                        commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, bevelSegments } }))
                      }
                    />
                    <SliderRow
                      label="Metalness"
                      value={scene.standard3d.metalness}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(metalness) =>
                        commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, metalness } }))
                      }
                    />
                    <SliderRow
                      label="Roughness"
                      value={scene.standard3d.roughness}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(roughness) =>
                        commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, roughness } }))
                      }
                    />
                    <label className="flex items-center justify-between pt-1">
                      <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Base Color</span>
                      <input
                        type="color"
                        value={scene.standard3d.color}
                        onChange={(e) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, color: e.target.value } }))
                        }
                        className="w-8 h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                      />
                    </label>
                    <div className="space-y-1.5 pt-2 border-t border-hairline/70">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">
                          Region Finishes
                        </span>
                        {(scene.standard3d.capOverride ||
                          scene.standard3d.bevelOverride ||
                          scene.standard3d.sideOverride) && (
                          <button
                            onClick={() =>
                              commitScene((prev) => ({
                                ...prev,
                                standard3d: {
                                  ...prev.standard3d,
                                  capOverride: undefined,
                                  bevelOverride: undefined,
                                  sideOverride: undefined,
                                },
                              }))
                            }
                            className="text-[9px] font-mono uppercase text-muted hover:text-accent"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            ['capOverride', 'Cap'],
                            ['bevelOverride', 'Bevel'],
                            ['sideOverride', 'Side'],
                          ] as const
                        ).map(([slotKey, slotLabel]) => {
                          const slot = scene.standard3d[slotKey];
                          const active = Boolean(slot);
                          return (
                            <div key={slotKey} className="space-y-1">
                              <div className="flex items-center justify-between text-[9px] font-mono uppercase">
                                <span className={active ? 'text-ink' : 'text-muted'}>{slotLabel}</span>
                                {active && (
                                  <button
                                    onClick={() =>
                                      commitScene((prev) => ({
                                        ...prev,
                                        standard3d: { ...prev.standard3d, [slotKey]: undefined },
                                      }))
                                    }
                                    className="text-muted hover:text-accent"
                                    title={`Clear ${slotLabel} override`}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                              <input
                                type="color"
                                value={slot?.color ?? scene.standard3d.color}
                                onChange={(e) =>
                                  commitScene((prev) => ({
                                    ...prev,
                                    standard3d: {
                                      ...prev.standard3d,
                                      [slotKey]: {
                                        ...prev.standard3d[slotKey],
                                        color: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className={`w-full h-6 bg-transparent border rounded-[2px] cursor-pointer ${
                                  active ? 'border-accent' : 'border-hairline opacity-70'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                      <span className="block text-[10px] font-mono uppercase tracking-[0.1em] text-muted">
                        Surface Optics
                      </span>
                      <SliderRow
                        label="Clearcoat"
                        value={scene.standard3d.clearcoat}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(clearcoat) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, clearcoat } }))
                        }
                      />
                      <SliderRow
                        label="Coat Rough"
                        value={scene.standard3d.clearcoatRoughness}
                        min={0.03}
                        max={0.6}
                        step={0.01}
                        onChange={(clearcoatRoughness) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, clearcoatRoughness } }))
                        }
                      />
                      <SliderRow
                        label="Anisotropy"
                        value={scene.standard3d.anisotropy}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(anisotropy) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, anisotropy } }))
                        }
                      />
                      <SliderRow
                        label="Sheen"
                        value={scene.standard3d.sheen}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(sheen) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, sheen } }))
                        }
                      />
                      <SliderRow
                        label="IBL Intensity"
                        value={scene.standard3d.envIntensity}
                        min={0}
                        max={3}
                        step={0.05}
                        suffix="×"
                        onChange={(envIntensity) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, envIntensity } }))
                        }
                      />
                    </div>
                    <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                      <span className="block text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Studio Rig</span>
                      <div className="space-y-1">
                        <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-muted">Studio IBL</span>
                        <div className="grid grid-cols-2 gap-1">
                          {ENV_PRESET_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              onClick={() =>
                                commitScene((prev) => ({ ...prev, stage: { ...prev.stage, envPreset: opt.id } }))
                              }
                              className={`h-6 text-[9.5px] font-mono uppercase border rounded-[2px] ${
                                scene.stage.envPreset === opt.id
                                  ? 'border-accent text-ink bg-elevated'
                                  : 'border-hairline text-muted hover:text-ink'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <SliderRow
                        label="Key Angle"
                        value={scene.stage.keyAngleDeg}
                        min={-120}
                        max={120}
                        step={1}
                        suffix="°"
                        onChange={(keyAngleDeg) =>
                          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, keyAngleDeg } }))
                        }
                      />
                      <SliderRow
                        label="Fill Ratio"
                        value={scene.stage.fillRatio}
                        min={0}
                        max={1.5}
                        step={0.05}
                        onChange={(fillRatio) =>
                          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, fillRatio } }))
                        }
                      />
                      <SliderRow
                        label="Rim Intensity"
                        value={scene.stage.rimIntensity}
                        min={0}
                        max={4}
                        step={0.05}
                        onChange={(rimIntensity) =>
                          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, rimIntensity } }))
                        }
                      />
                      <label className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Rim Color</span>
                        <input
                          type="color"
                          value={scene.stage.rimColor}
                          onChange={(e) =>
                            commitScene((prev) => ({ ...prev, stage: { ...prev.stage, rimColor: e.target.value } }))
                          }
                          className="w-8 h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    <SliderRow
                      label="Flow Speed"
                      value={scene.cyberFluid3d.flowSpeed}
                      min={0}
                      max={3}
                      step={0.05}
                      suffix="×"
                      onChange={(flowSpeed) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, flowSpeed } }))
                      }
                    />
                    <SliderRow
                      label="Turbulence"
                      value={scene.cyberFluid3d.turbulence}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(turbulence) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, turbulence } }))
                      }
                    />
                    <SliderRow
                      label="Chromatic"
                      value={scene.cyberFluid3d.chromaticShift}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(chromaticShift) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, chromaticShift } }))
                      }
                    />
                    <SliderRow
                      label="Viscosity"
                      value={scene.cyberFluid3d.viscosity}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(viscosity) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, viscosity } }))
                      }
                    />
                    <SliderRow
                      label="IOR"
                      value={scene.cyberFluid3d.ior}
                      min={1.0}
                      max={2.4}
                      step={0.02}
                      onChange={(ior) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, ior } }))
                      }
                    />
                    <SliderRow
                      label="Iridescence"
                      value={scene.cyberFluid3d.iridescence}
                      min={0}
                      max={2}
                      step={0.02}
                      onChange={(iridescence) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, iridescence } }))
                      }
                    />
                    <SliderRow
                      label="Fresnel Exp"
                      value={scene.cyberFluid3d.fresnelExp}
                      min={0.6}
                      max={8}
                      step={0.1}
                      onChange={(fresnelExp) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, fresnelExp } }))
                      }
                    />
                    <SliderRow
                      label="Film Shift"
                      value={scene.cyberFluid3d.iridescenceShift}
                      min={0}
                      max={10}
                      step={0.1}
                      onChange={(iridescenceShift) =>
                        commitScene((prev) => ({ ...prev, cyberFluid3d: { ...prev.cyberFluid3d, iridescenceShift } }))
                      }
                    />
                    <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                      <span className="block text-[10px] font-mono uppercase tracking-[0.1em] text-muted">
                        Geometry &amp; Base
                      </span>
                      <SliderRow
                        label="Extrusion"
                        value={scene.standard3d.extrusionDepth}
                        min={0}
                        max={28}
                        step={1}
                        onChange={(extrusionDepth) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, extrusionDepth } }))
                        }
                      />
                      <div className="grid grid-cols-3 gap-1">
                        {(['sharp', 'chamfer', 'round', 'stepped', 'cove', 'pillow'] as BevelProfile[]).map(
                          (bevelProfile) => (
                            <button
                              key={bevelProfile}
                              onClick={() =>
                                commitScene((prev) => ({
                                  ...prev,
                                  standard3d: { ...prev.standard3d, bevelProfile },
                                }))
                              }
                              className={`h-6 text-[9.5px] font-mono uppercase border rounded-[2px] ${
                                scene.standard3d.bevelProfile === bevelProfile
                                  ? 'border-accent text-ink bg-elevated'
                                  : 'border-hairline text-muted hover:text-ink'
                              }`}
                            >
                              {bevelProfile}
                            </button>
                          ),
                        )}
                      </div>
                      <SliderRow
                        label="Bevel Size"
                        value={scene.standard3d.bevelSize}
                        min={0}
                        max={0.2}
                        step={0.005}
                        onChange={(bevelSize) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, bevelSize } }))
                        }
                      />
                      <SliderRow
                        label="Metalness"
                        value={scene.standard3d.metalness}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(metalness) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, metalness } }))
                        }
                      />
                      <SliderRow
                        label="Roughness"
                        value={scene.standard3d.roughness}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(roughness) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, roughness } }))
                        }
                      />
                      <SliderRow
                        label="Clearcoat"
                        value={scene.standard3d.clearcoat}
                        min={0}
                        max={1}
                        step={0.01}
                        onChange={(clearcoat) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, clearcoat } }))
                        }
                      />
                      <label className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Base Color</span>
                        <input
                          type="color"
                          value={scene.standard3d.color}
                          onChange={(e) =>
                            commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, color: e.target.value } }))
                          }
                          className="w-8 h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                      <span className="block text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Studio Rig</span>
                      <div className="grid grid-cols-2 gap-1">
                        {ENV_PRESET_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            onClick={() =>
                              commitScene((prev) => ({ ...prev, stage: { ...prev.stage, envPreset: opt.id } }))
                            }
                            className={`h-6 text-[9.5px] font-mono uppercase border rounded-[2px] ${
                              scene.stage.envPreset === opt.id
                                ? 'border-accent text-ink bg-elevated'
                                : 'border-hairline text-muted hover:text-ink'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <SliderRow
                        label="IBL Intensity"
                        value={scene.standard3d.envIntensity}
                        min={0}
                        max={3}
                        step={0.05}
                        suffix="×"
                        onChange={(envIntensity) =>
                          commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, envIntensity } }))
                        }
                      />
                      <SliderRow
                        label="Key Angle"
                        value={scene.stage.keyAngleDeg}
                        min={-120}
                        max={120}
                        step={1}
                        suffix="°"
                        onChange={(keyAngleDeg) =>
                          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, keyAngleDeg } }))
                        }
                      />
                      <SliderRow
                        label="Rim Intensity"
                        value={scene.stage.rimIntensity}
                        min={0}
                        max={4}
                        step={0.05}
                        onChange={(rimIntensity) =>
                          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, rimIntensity } }))
                        }
                      />
                      <label className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Rim Color</span>
                        <input
                          type="color"
                          value={scene.stage.rimColor}
                          onChange={(e) =>
                            commitScene((prev) => ({ ...prev, stage: { ...prev.stage, rimColor: e.target.value } }))
                          }
                          className="w-8 h-6 bg-transparent border border-hairline rounded-[2px] cursor-pointer"
                        />
                      </label>
                    </div>
                  </>
                )}
              </>
            )}

            {tab === 'stage' && (
              <>
                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Backdrop</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(Object.keys(BACKDROP_STYLES) as BackdropPreset[]).map((backdrop) => (
                      <button
                        key={backdrop}
                        onClick={() => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, backdrop } }))}
                        className={`h-7 text-[10px] font-mono uppercase border rounded-[2px] ${
                          scene.stage.backdrop === backdrop
                            ? 'border-accent text-ink bg-elevated'
                            : 'border-hairline text-muted hover:text-ink'
                        }`}
                      >
                        {BACKDROP_STYLES[backdrop].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Aspect Ratio</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['16:9', '4:5', '1:1', '9:16', '21:9'] as AspectRatio[]).map((aspectRatio) => (
                      <button
                        key={aspectRatio}
                        onClick={() => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, aspectRatio } }))}
                        className={`h-7 text-[10px] font-mono tabular-nums border rounded-[2px] ${
                          scene.stage.aspectRatio === aspectRatio
                            ? 'border-accent text-ink bg-elevated'
                            : 'border-hairline text-muted hover:text-ink'
                        }`}
                      >
                        {aspectRatio}
                      </button>
                    ))}
                  </div>
                </div>

                <SliderRow
                  label="Exposure"
                  value={scene.stage.exposureEv}
                  min={-2}
                  max={2}
                  step={0.05}
                  suffix=" EV"
                  onChange={(exposureEv) => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, exposureEv } }))}
                />
                <SliderRow
                  label="Tilt X"
                  value={scene.stage.tiltX}
                  min={-30}
                  max={30}
                  step={1}
                  suffix="°"
                  onChange={(tiltX) => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, tiltX } }))}
                />
                <SliderRow
                  label="Tilt Y"
                  value={scene.stage.tiltY}
                  min={-40}
                  max={40}
                  step={1}
                  suffix="°"
                  onChange={(tiltY) => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, tiltY } }))}
                />

                <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Camera</span>
                    <div className="flex gap-1">
                      {([
                        ['front', 'Front'],
                        ['three-quarter', '3/4'],
                        ['low', 'Low'],
                        ['side', 'Side'],
                        ['reset', 'Reset'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => applyCameraPreset(key)}
                          className="h-5 px-1 text-[9px] font-mono uppercase border border-hairline bg-void hover:border-accent rounded-[2px] text-muted hover:text-ink"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <SliderRow
                    label="Azimuth"
                    value={Math.round((orbit.azimuth * 180) / Math.PI)}
                    min={-180}
                    max={180}
                    step={1}
                    suffix="°"
                    onChange={(deg) =>
                      commitScene((prev) => ({
                        ...prev,
                        stage: { ...prev.stage, camera: { ...prev.stage.camera, azimuth: (deg * Math.PI) / 180 } },
                      }))
                    }
                  />
                  <SliderRow
                    label="Elevation"
                    value={Math.round((orbit.elevation * 180) / Math.PI)}
                    min={-80}
                    max={80}
                    step={1}
                    suffix="°"
                    onChange={(deg) =>
                      commitScene((prev) => ({
                        ...prev,
                        stage: { ...prev.stage, camera: { ...prev.stage.camera, elevation: (deg * Math.PI) / 180 } },
                      }))
                    }
                  />
                  <SliderRow
                    label="Distance"
                    value={orbit.distance}
                    min={2}
                    max={16}
                    step={0.1}
                    onChange={(distance) =>
                      commitScene((prev) => ({
                        ...prev,
                        stage: { ...prev.stage, camera: { ...prev.stage.camera, distance } },
                      }))
                    }
                  />
                  <SliderRow
                    label="Lens FOV"
                    value={orbit.fovDeg}
                    min={20}
                    max={90}
                    step={1}
                    suffix="°"
                    onChange={(fovDeg) =>
                      commitScene((prev) => ({
                        ...prev,
                        stage: { ...prev.stage, camera: { ...prev.stage.camera, fovDeg } },
                      }))
                    }
                  />
                  <SliderRow
                    label="Pan X"
                    value={orbit.targetX}
                    min={-4}
                    max={4}
                    step={0.05}
                    onChange={(targetX) =>
                      commitScene((prev) => ({
                        ...prev,
                        stage: { ...prev.stage, camera: { ...prev.stage.camera, targetX } },
                      }))
                    }
                  />
                  <SliderRow
                    label="Pan Y"
                    value={orbit.targetY}
                    min={-3}
                    max={3}
                    step={0.05}
                    onChange={(targetY) =>
                      commitScene((prev) => ({
                        ...prev,
                        stage: { ...prev.stage, camera: { ...prev.stage.camera, targetY } },
                      }))
                    }
                  />
                </div>

                <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Darkroom Post</span>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono uppercase text-ink">
                      <span>Bloom</span>
                      <input
                        type="checkbox"
                        checked={scene.stage.bloomEnabled}
                        onChange={(e) =>
                          commitScene((prev) => ({
                            ...prev,
                            stage: { ...prev.stage, bloomEnabled: e.target.checked },
                          }))
                        }
                        className="accent-accent"
                      />
                    </label>
                  </div>
                  <SliderRow
                    label="Threshold"
                    value={scene.stage.bloomThreshold}
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    onChange={(bloomThreshold) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, bloomThreshold } }))
                    }
                  />
                  <SliderRow
                    label="Bloom Gain"
                    value={scene.stage.bloomIntensity}
                    min={0}
                    max={1.5}
                    step={0.02}
                    onChange={(bloomIntensity) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, bloomIntensity } }))
                    }
                  />
                  <SliderRow
                    label="Halation"
                    value={scene.stage.halation}
                    min={0}
                    max={1.0}
                    step={0.02}
                    onChange={(halation) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, halation } }))
                    }
                  />
                  <SliderRow
                    label="Film Grain"
                    value={scene.stage.grainStrength}
                    min={0}
                    max={0.25}
                    step={0.005}
                    onChange={(grainStrength) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, grainStrength } }))
                    }
                  />
                  <SliderRow
                    label="Vignette"
                    value={scene.stage.vignette}
                    min={0}
                    max={1.0}
                    step={0.02}
                    onChange={(vignette) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, vignette } }))
                    }
                  />
                  <SliderRow
                    label="Chroma Fringe"
                    value={scene.stage.chromaticAberration}
                    min={0}
                    max={1.0}
                    step={0.02}
                    onChange={(chromaticAberration) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, chromaticAberration } }))
                    }
                  />
                </div>

                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Crop Marks</span>
                  <input
                    type="checkbox"
                    checked={scene.stage.showCropMarks}
                    onChange={(e) =>
                      commitScene((prev) => ({ ...prev, stage: { ...prev.stage, showCropMarks: e.target.checked } }))
                    }
                    className="accent-accent"
                  />
                </label>

                <div className="p-2 border border-hairline bg-void/70 rounded-[2px] space-y-1.5 text-[10px] font-mono">
                  <div className="flex items-center justify-between text-muted">
                    <span className="uppercase tracking-[0.08em]">Render Rig</span>
                    <span className="text-ink">{renderConfig.lightCount} softboxes</span>
                  </div>
                  <div className="text-ink/90 truncate">{renderConfig.rigName}</div>
                  <div className="flex items-center justify-between text-muted">
                    <span>Backend</span>
                    <span className="text-ink uppercase">{renderConfig.preferredBackend}</span>
                  </div>
                  <div className="flex items-center justify-between text-muted">
                    <span>Tone Map</span>
                    <span className="text-ink uppercase">
                      {renderConfig.toneMapper} · {scene.stage.bloomEnabled ? 'bloom' : 'flat'}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-hairline/70 flex items-center justify-between text-muted">
                    <span>ChaCha8</span>
                    <span className="text-ink tabular-nums">
                      {seedPreview.values.slice(0, 3).map((v) => v.toFixed(2)).join(' ')}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Transport Dock — 76px */}
      <footer className="h-[76px] shrink-0 border-t border-hairline bg-surface px-4 flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="h-8 w-8 flex items-center justify-center rounded-[2px] bg-elevated border border-hairline hover:border-accent"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>
          <button
            onClick={() => {
              setPlaying(false);
              frameRef.current = 0;
              setFrame(0);
            }}
            className="h-8 w-8 flex items-center justify-center rounded-[2px] bg-elevated border border-hairline hover:border-muted/60"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="w-[100px] text-[12px] font-mono tabular-nums text-ink">
          <span ref={frameCounterRef}>{String(Math.floor(frame)).padStart(3, '0')}</span>{' '}
          <span className="text-muted">/ {totalFrames}f</span>
        </div>

        <div className="flex-1 flex flex-col gap-1.5">
          <input
            ref={frameSliderRef}
            type="range"
            className="setform-slider"
            min={0}
            max={totalFrames}
            step={1}
            value={Math.floor(frame)}
            onChange={(e) => {
              const next = parseInt(e.target.value, 10);
              setPlaying(false);
              frameRef.current = next;
              setFrame(next);
            }}
          />
          <div className="flex justify-between text-[9px] font-mono text-muted tabular-nums">
            <span>0.00s</span>
            <span>{(scene.stage.durationSec * 0.5).toFixed(2)}s</span>
            <span>{scene.stage.durationSec.toFixed(2)}s · {scene.stage.fps}fps</span>
          </div>
        </div>

        <div className="text-[10px] font-mono text-muted uppercase tracking-[0.08em] text-right leading-tight">
          <div>WebGPU + GL</div>
          <div className="text-ink/80 tabular-nums">AgX · {history.past.length} undo</div>
        </div>
      </footer>
    </div>
    </HistoryTxContext.Provider>
  );
}
