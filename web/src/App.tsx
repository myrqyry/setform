import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AspectRatio, BackdropPreset, SceneIr, formatSeedHex } from './types';
import { SHOWCASE_PRESETS } from './presets';
import { HistoryTxContext } from './components/SliderRow';
import { PresetRail } from './components/PresetRail';
import { CommandPalette, PaletteCommand } from './components/CommandPalette';
import { HeaderBar } from './components/HeaderBar';
import { ProofStage } from './components/ProofStage';
import { InspectorTypeTab } from './components/InspectorTypeTab';
import { InspectorLookTab } from './components/InspectorLookTab';
import { InspectorStageTab } from './components/InspectorStageTab';
import { TransportDock } from './components/TransportDock';
import {
  ASPECT_RATIOS,
  BACKDROP_STYLES,
  ENV_PRESET_OPTIONS,
  InspectorTab,
} from './components/stageConstants';
import { useSceneStore } from './hooks/useSceneStore';
import { useViewportBridge } from './hooks/useViewportBridge';
import type { CanvasPngExporter } from './RippleEchoCanvas';
import {
  exportWgpuPngBlob,
  migrateJsonWithWasmFallback,
  mountFontBytes,
} from './wasmClient';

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

export default function App() {
  const [tab, setTab] = useState<InspectorTab>('type');
  const [dragActive, setDragActive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fontRev, setFontRev] = useState<number>(0);
  const [meltReset, setMeltReset] = useState<number>(0);
  const [camHudOpen, setCamHudOpen] = useState<boolean>(true);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [exportScale, setExportScale] = useState<1 | 2 | 4>(2);
  const [exportTransparent, setExportTransparent] = useState<boolean>(false);
  const [exportingPng, setExportingPng] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const rippleExportRef = useRef<CanvasPngExporter | null>(null);
  const meltExportRef = useRef<CanvasPngExporter | null>(null);

  const store = useSceneStore({ onNotice: setNotice });
  const {
    scene,
    canUndo,
    canRedo,
    undoCount,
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
  } = store;

  const viewport = useViewportBridge({
    scene,
    fontRev,
    onWasmDefaultScene: hydrateDefaultScene,
    onNotice: setNotice,
  });
  const {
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
  } = viewport;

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

  const toggleHudAndGuides = useCallback(() => {
    const nextVisible = !(scene.stage.showCropMarks || camHudOpen);
    setCamHudOpen(nextVisible);
    commitScene((prev) => ({
      ...prev,
      stage: { ...prev.stage, showCropMarks: nextVisible },
    }));
    setNotice(nextVisible ? 'HUD & crop marks visible (H)' : 'HUD & crop marks hidden (H)');
  }, [scene.stage.showCropMarks, camHudOpen, commitScene]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'k') {
        e.preventDefault();
        setExportMenuOpen(false);
        setPaletteOpen((open) => !open);
        return;
      }
      if (paletteOpen) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!isEditable && !mod && !e.altKey) {
        if (e.key === ' ') {
          e.preventDefault();
          togglePlaying();
        } else if (e.key === '0') {
          e.preventDefault();
          applyCameraPreset('reset');
        } else if (e.key === '[') {
          e.preventDefault();
          cyclePreset(-1);
        } else if (e.key === ']') {
          e.preventDefault();
          cyclePreset(1);
        } else if (key === 'r') {
          e.preventDefault();
          rerollSeed();
        } else if (key === 'h') {
          e.preventDefault();
          toggleHudAndGuides();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen, undo, redo, togglePlaying, applyCameraPreset, cyclePreset, rerollSeed, toggleHudAndGuides]);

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

  const exportSceneJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, buildExportFilename(scene, 'setform.json'));
  }, [scene]);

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
        syncWgpuForExport();
        blob = await exportWgpuPngBlob(exportWidth, exportHeight, timeS, transparent);
      }
      const filename = buildExportFilename(scene, 'png');
      triggerBlobDownload(blob, filename);
      setNotice(
        `Exported ${exportWidth}×${exportHeight} PNG${transparent ? ' (alpha)' : ''}`,
      );
      setExportMenuOpen(false);
    } catch (err) {
      const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : String(err);
      setNotice(`PNG export failed: ${msg}`);
    } finally {
      setExportingPng(false);
    }
  };

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const cmds: PaletteCommand[] = [];

    for (const preset of SHOWCASE_PRESETS) {
      cmds.push({
        id: `preset:${preset.id}`,
        label: preset.label,
        group: 'Preset',
        detail: `${preset.category} · ${preset.engineTag}`,
        keywords: `${preset.tags.join(' ')} ${preset.blurb} ${preset.engine}`,
        active: scene.presetId === preset.id,
        swatch: {
          bg: preset.swatchBg,
          fg: preset.swatchPrimary,
          accent: preset.swatchAccent,
        },
        run: () => selectPreset(preset),
      });
    }

    for (const aspectRatio of ASPECT_RATIOS) {
      cmds.push({
        id: `aspect:${aspectRatio}`,
        label: `Aspect ${aspectRatio}`,
        group: 'Aspect',
        keywords: `ratio frame format canvas ${aspectRatio}`,
        active: scene.stage.aspectRatio === aspectRatio,
        run: () => {
          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, aspectRatio } }));
          setNotice(`Aspect ${aspectRatio}`);
        },
      });
    }

    for (const backdrop of Object.keys(BACKDROP_STYLES) as BackdropPreset[]) {
      cmds.push({
        id: `backdrop:${backdrop}`,
        label: `Backdrop: ${BACKDROP_STYLES[backdrop].label}`,
        group: 'Backdrop',
        detail: backdrop,
        keywords: `bg background stage ${backdrop}`,
        active: scene.stage.backdrop === backdrop,
        run: () => {
          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, backdrop } }));
          setNotice(`Backdrop: ${BACKDROP_STYLES[backdrop].label}`);
        },
      });
    }

    for (const env of ENV_PRESET_OPTIONS) {
      cmds.push({
        id: `env:${env.id}`,
        label: `Studio IBL: ${env.label}`,
        group: 'Studio IBL',
        detail: env.id,
        keywords: `lighting reflection environment hdri softbox ${env.id}`,
        active: scene.stage.envPreset === env.id,
        run: () => {
          commitScene((prev) => ({ ...prev, stage: { ...prev.stage, envPreset: env.id } }));
          setNotice(`Studio IBL: ${env.label}`);
        },
      });
    }

    for (const [engineId, engineLabel] of [
      ['standard-3d', 'Standard 3D'],
      ['cyber-fluid-3d', 'Cyberslop (Fluid 3D)'],
      ['ripple-echo', 'Ripple Echo (2D)'],
      ['liquid-melt', 'Liquid Melt (Sim)'],
    ] as const) {
      cmds.push({
        id: `engine:${engineId}`,
        label: `Engine: ${engineLabel}`,
        group: 'Engine',
        keywords: `mode renderer ${engineId}`,
        active: scene.effect === engineId,
        run: () => {
          commitScene((prev) => ({ ...prev, effect: engineId }));
          setNotice(`Engine: ${engineLabel}`);
        },
      });
    }

    for (const [camKey, camLabel] of [
      ['front', 'Camera: Front'],
      ['three-quarter', 'Camera: 3/4 Hero'],
      ['low', 'Camera: Low Angle'],
      ['side', 'Camera: Side'],
      ['reset', 'Camera: Reset Orbit'],
    ] as const) {
      cmds.push({
        id: `camera:${camKey}`,
        label: camLabel,
        group: 'Camera',
        shortcut: camKey === 'reset' ? '0' : undefined,
        keywords: `view orbit angle ${camKey}`,
        run: () => applyCameraPreset(camKey),
      });
    }

    cmds.push(
      {
        id: 'action:next-preset',
        label: 'Next Preset',
        group: 'Action',
        shortcut: ']',
        keywords: 'cycle step forward style',
        run: () => cyclePreset(1),
      },
      {
        id: 'action:prev-preset',
        label: 'Previous Preset',
        group: 'Action',
        shortcut: '[',
        keywords: 'cycle step backward style',
        run: () => cyclePreset(-1),
      },
      {
        id: 'action:reroll-seed',
        label: 'Reroll Deterministic Seed',
        group: 'Action',
        shortcut: 'R',
        keywords: 'random chacha8 seed remix',
        run: rerollSeed,
      },
      {
        id: 'action:toggle-hud',
        label: 'Toggle Crop Marks & Camera HUD',
        group: 'Action',
        shortcut: 'H',
        keywords: 'guides overlay chrome clean stage',
        run: toggleHudAndGuides,
      },
      {
        id: 'action:toggle-play',
        label: playing ? 'Pause Transport' : 'Play Transport',
        group: 'Action',
        shortcut: 'Space',
        keywords: 'animation playback loop',
        run: togglePlaying,
      },
      {
        id: 'action:export-png',
        label: 'Open Export PNG Menu',
        group: 'Action',
        keywords: 'still image transparent alpha download save',
        run: () => setExportMenuOpen(true),
      },
      {
        id: 'action:export-ir',
        label: 'Export Scene IR (.setform.json)',
        group: 'Action',
        keywords: 'json download save',
        run: exportSceneJson,
      },
      {
        id: 'action:import',
        label: 'Import Scene JSON or Font (.ttf / .otf)',
        group: 'Action',
        keywords: 'upload load file anitxt',
        run: () => fileInputRef.current?.click(),
      },
      {
        id: 'action:undo',
        label: 'Undo Last Edit',
        group: 'Action',
        shortcut: '⌘Z',
        keywords: 'history revert',
        run: undo,
      },
      {
        id: 'action:redo',
        label: 'Redo Edit',
        group: 'Action',
        shortcut: '⇧⌘Z',
        keywords: 'history reapply',
        run: redo,
      },
    );

    return cmds;
  }, [
    scene.presetId,
    scene.stage.aspectRatio,
    scene.stage.backdrop,
    scene.stage.envPreset,
    scene.effect,
    playing,
    selectPreset,
    commitScene,
    applyCameraPreset,
    cyclePreset,
    rerollSeed,
    toggleHudAndGuides,
    togglePlaying,
    exportSceneJson,
    undo,
    redo,
  ]);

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
        <HeaderBar
          wasmStatus={wasmStatus}
          notice={notice}
          seed={scene.seed}
          canUndo={canUndo}
          canRedo={canRedo}
          backdrop={scene.stage.backdrop}
          exportMenuOpen={exportMenuOpen}
          exportScale={exportScale}
          exportTransparent={exportTransparent}
          exportingPng={exportingPng}
          exportWidth={exportWidth}
          exportHeight={exportHeight}
          exportFilename={buildExportFilename(scene, 'png')}
          exportMenuRef={exportMenuRef}
          fileInputRef={fileInputRef}
          onOpenPalette={() => {
            setExportMenuOpen(false);
            setPaletteOpen(true);
          }}
          onRerollSeed={rerollSeed}
          onUndo={undo}
          onRedo={redo}
          onToggleExportMenu={() => setExportMenuOpen((o) => !o)}
          onSelectExportScale={setExportScale}
          onToggleExportTransparent={setExportTransparent}
          onExportPng={() => void exportStillPng()}
          onExportIr={exportSceneJson}
          onImportFiles={(files) => void handleFiles(files)}
        />

        <div className="flex-1 min-h-0 flex">
          <PresetRail
            presets={filteredPresets}
            totalPresetCount={SHOWCASE_PRESETS.length}
            activePresetId={scene.presetId}
            activePreset={activePreset}
            searchQuery={presetSearch}
            onSearchQueryChange={setPresetSearch}
            selectedCategory={presetCategory}
            onSelectCategory={setPresetCategory}
            onSelectPreset={selectPreset}
            contrastRatio={contrastRatio}
            onApplyPresetBackdrop={(backdrop) =>
              commitScene((prev) => ({
                ...prev,
                stage: { ...prev.stage, backdrop },
              }))
            }
            applyMask={applyMask}
            onToggleApplyLayer={toggleApplyLayer}
          />

          <ProofStage
            scene={scene}
            activePreset={activePreset}
            gpuBackend={gpuBackend}
            meshTris={meshTris}
            frame={frame}
            totalFrames={totalFrames}
            playing={playing}
            meltReset={meltReset}
            camHudOpen={camHudOpen}
            dragActive={dragActive}
            canvasRef={canvasRef}
            rippleExportRef={rippleExportRef}
            meltExportRef={meltExportRef}
            onSetCamHudOpen={setCamHudOpen}
            onApplyCameraPreset={applyCameraPreset}
            onSnapshotHistory={snapshotHistory}
            onUpdateCameraLive={updateCameraLive}
            commitScene={commitScene}
          />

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
                <InspectorTypeTab
                  scene={scene}
                  baselineScene={baselineScene}
                  shapingMetrics={shapingMetrics}
                  commitScene={commitScene}
                />
              )}

              {tab === 'look' && (
                <InspectorLookTab
                  scene={scene}
                  baselineScene={baselineScene}
                  commitScene={commitScene}
                  onResetMeltDrip={() => setMeltReset((n) => n + 1)}
                />
              )}

              {tab === 'stage' && (
                <InspectorStageTab
                  scene={scene}
                  baselineScene={baselineScene}
                  renderConfig={renderConfig}
                  seedPreview={seedPreview}
                  commitScene={commitScene}
                  onApplyCameraPreset={applyCameraPreset}
                />
              )}
            </div>
          </aside>
        </div>

        <TransportDock
          playing={playing}
          frame={frame}
          totalFrames={totalFrames}
          durationSec={scene.stage.durationSec}
          fps={scene.stage.fps}
          undoCount={undoCount}
          frameCounterRef={frameCounterRef}
          frameSliderRef={frameSliderRef}
          onTogglePlaying={togglePlaying}
          onResetFrame={resetFrame}
          onScrubFrame={scrubFrame}
        />

        <CommandPalette
          open={paletteOpen}
          commands={paletteCommands}
          onClose={() => setPaletteOpen(false)}
        />
      </div>
    </HistoryTxContext.Provider>
  );
}
