import { MutableRefObject, RefObject, useMemo, useRef } from 'react';
import { CameraConfig, SceneIr, formatSeedHex } from '../types';
import type { PresetManifest } from '../presets';
import { CanvasPngExporter, RippleEchoCanvas } from '../RippleEchoCanvas';
import { LiquidMeltCanvas } from '../LiquidMeltCanvas';
import {
  ASPECT_RATIO_VALUES,
  BACKDROP_STYLES,
  CAMERA_PRESETS,
  CameraPresetKey,
  CommitSceneFn,
} from './stageConstants';

export function ProofStage({
  scene,
  activePreset,
  gpuBackend,
  meshTris,
  frame,
  totalFrames,
  playing,
  meltReset,
  camHudOpen,
  dragActive,
  canvasRef,
  rippleExportRef,
  meltExportRef,
  onSetCamHudOpen,
  onApplyCameraPreset,
  onSnapshotHistory,
  onUpdateCameraLive,
  commitScene,
}: {
  scene: SceneIr;
  activePreset?: PresetManifest;
  gpuBackend: string | null;
  meshTris: number;
  frame: number;
  totalFrames: number;
  playing: boolean;
  meltReset: number;
  camHudOpen: boolean;
  dragActive: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  rippleExportRef: MutableRefObject<CanvasPngExporter | null>;
  meltExportRef: MutableRefObject<CanvasPngExporter | null>;
  onSetCamHudOpen: (open: boolean) => void;
  onApplyCameraPreset: (preset: CameraPresetKey) => void;
  onSnapshotHistory: () => void;
  onUpdateCameraLive: (updater: (prev: CameraConfig) => CameraConfig) => void;
  commitScene: CommitSceneFn;
}) {
  const dragRef = useRef<{ active: boolean; x: number; y: number; mode: 'orbit' | 'pan' }>({
    active: false,
    x: 0,
    y: 0,
    mode: 'orbit',
  });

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
  const [arW, arH] = ASPECT_RATIO_VALUES[scene.stage.aspectRatio];

  return (
    <main
      className="flex-1 min-w-0 relative bg-void flex items-center justify-center p-0 overflow-hidden"
      style={{ containerType: 'size' }}
    >
      <div
        className={`relative ${
          BACKDROP_STYLES[scene.stage.backdrop].className
        } border border-hairline flex items-center justify-center overflow-hidden ${
          scene.effect === 'cyber-fluid-3d' ? 'cyber-fluid-stage' : ''
        }`}
        style={{
          width: `min(100cqw, calc(100cqh * ${arW} / ${arH}))`,
          height: `min(100cqh, calc(100cqw * ${arH} / ${arW}))`,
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
          backgroundPosition:
            scene.stage.backdrop === 'transparent' ? '0 0, 0 10px, 10px -10px, -10px 0' : undefined,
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
            onSnapshotHistory();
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
              onUpdateCameraLive((prev) => {
                const scale = prev.distance * 0.0022;
                return {
                  ...prev,
                  targetX: Math.max(-4, Math.min(4, prev.targetX - dx * scale)),
                  targetY: Math.max(-3, Math.min(3, prev.targetY + dy * scale)),
                };
              });
            } else {
              onUpdateCameraLive((prev) => ({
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
            onUpdateCameraLive((prev) => ({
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
                  {CAMERA_PRESETS.map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => onApplyCameraPreset(key)}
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
                    title="Hide camera bar (H)"
                    onClick={() => onSetCamHudOpen(false)}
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
                onClick={() => onSetCamHudOpen(true)}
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
  );
}
