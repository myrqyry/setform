import { MutableRefObject, RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SceneIr } from '../types';
import {
  RenderConfigSummary,
  SeedSequenceResult,
  ShapedMetricsSummary,
  computeShapingMetrics,
  disposeWgpuViewport,
  drawViewportFrame,
  evalSeedPreview,
  getDefaultSceneFromWasm,
  getMaxExportDimension,
  initSetformWasm,
  loadRenderConfigSummary,
  mountWgpuViewport,
  syncCameraLensPan,
  syncOrbitCamera,
  syncResizeViewport,
  syncViewportMesh,
  syncViewportParams,
} from '../wasmClient';

export interface ViewportBridge {
  wasmStatus: 'loading' | 'wasm' | 'fallback';
  gpuBackend: string | null;
  meshTris: number;
  renderConfig: RenderConfigSummary;
  seedPreview: SeedSequenceResult;
  shapingMetrics: ShapedMetricsSummary;
  playing: boolean;
  frame: number;
  totalFrames: number;
  maxExportDim: number;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  frameCounterRef: RefObject<HTMLSpanElement | null>;
  frameSliderRef: RefObject<HTMLInputElement | null>;
  frameRef: MutableRefObject<number>;
  togglePlaying: () => void;
  resetFrame: () => void;
  scrubFrame: (nextFrame: number) => void;
  syncWgpuForExport: () => void;
}

/**
 * Owns WASM initialization, StrictMode-safe `wgpu` viewport lifecycle (`E-99`),
 * 3D-mode-gated resize/mesh/uniform sync (`E-21`), and ref-decoupled 60fps playback (`E-23`).
 */
export function useViewportBridge({
  scene,
  fontRev,
  onWasmDefaultScene,
  onNotice,
}: {
  scene: SceneIr;
  fontRev: number;
  onWasmDefaultScene: (wasmScene: SceneIr) => void;
  onNotice: (msg: string) => void;
}): ViewportBridge {
  const [wasmStatus, setWasmStatus] = useState<'loading' | 'wasm' | 'fallback'>('loading');
  const [gpuBackend, setGpuBackend] = useState<string | null>(null);
  const [meshTris, setMeshTris] = useState<number>(0);
  const [renderConfig, setRenderConfig] = useState<RenderConfigSummary>(() => loadRenderConfigSummary());
  const [playing, setPlaying] = useState<boolean>(false);
  const [frame, setFrame] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameCounterRef = useRef<HTMLSpanElement | null>(null);
  const frameSliderRef = useRef<HTMLInputElement | null>(null);
  const frameRef = useRef<number>(frame);
  const lastUploadedMeshKeyRef = useRef<string>('');

  const orbit = scene.stage.camera;
  const isWgpuEffect = scene.effect === 'standard-3d' || scene.effect === 'cyber-fluid-3d';
  const totalFrames = scene.stage.durationSec * scene.stage.fps;

  const fpsRef = useRef<number>(scene.stage.fps);
  fpsRef.current = scene.stage.fps;
  if (!playing) {
    frameRef.current = frame;
  }

  // Initialize WASM module and hydrate canonical default SceneIr
  // (embedded InterDisplay-Black.otf is compiled directly into setform-type for frame-0 3D text)
  useEffect(() => {
    let active = true;
    void initSetformWasm().then((ready) => {
      if (!active) return;
      setWasmStatus(ready ? 'wasm' : 'fallback');
      setRenderConfig(loadRenderConfigSummary());
      if (ready) {
        const wasmScene = getDefaultSceneFromWasm();
        if (wasmScene) {
          onWasmDefaultScene(wasmScene);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [onWasmDefaultScene]);

  const seedPreview = useMemo(() => evalSeedPreview(scene.seed, 4), [scene.seed, wasmStatus]);
  const shapingMetrics = useMemo(
    () => computeShapingMetrics(scene.type.text, scene.type.fontSize, scene.type.lineHeight, scene.type.tracking),
    [scene.type.text, scene.type.fontSize, scene.type.lineHeight, scene.type.tracking, wasmStatus, fontRev],
  );
  const maxExportDim = useMemo(
    () => (scene.effect === 'ripple-echo' || scene.effect === 'liquid-melt' ? 4096 : getMaxExportDimension()),
    [scene.effect, gpuBackend, wasmStatus],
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
      onNotice(`Viewport live (${backend})`);
    });
    return () => {
      active = false;
      lastUploadedMeshKeyRef.current = '';
      disposeWgpuViewport();
    };
  }, [onNotice]);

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

  // Decoupled playback loop (`E-23`): drive 3D wgpu & melt transport directly via refs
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

  const togglePlaying = useCallback(() => {
    setPlaying((p) => !p);
  }, []);

  const resetFrame = useCallback(() => {
    setPlaying(false);
    frameRef.current = 0;
    setFrame(0);
  }, []);

  const scrubFrame = useCallback((nextFrame: number) => {
    setPlaying(false);
    frameRef.current = nextFrame;
    setFrame(nextFrame);
  }, []);

  const syncWgpuForExport = useCallback(() => {
    syncViewportParams(scene);
    syncOrbitCamera(orbit.azimuth, orbit.elevation, orbit.distance);
    syncCameraLensPan(orbit.fovDeg, orbit.targetX, orbit.targetY);
  }, [scene, orbit]);

  return {
    wasmStatus,
    gpuBackend,
    meshTris,
    renderConfig,
    seedPreview,
    shapingMetrics,
    playing,
    frame,
    totalFrames,
    maxExportDim,
    canvasRef,
    frameCounterRef,
    frameSliderRef,
    frameRef,
    togglePlaying,
    resetFrame,
    scrubFrame,
    syncWgpuForExport,
  };
}
