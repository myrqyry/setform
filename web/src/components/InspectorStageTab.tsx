import { BackdropPreset, SceneIr } from '../types';
import type { RenderConfigSummary, SeedSequenceResult } from '../wasmClient';
import { SliderRow } from './SliderRow';
import {
  ASPECT_RATIOS,
  BACKDROP_STYLES,
  CAMERA_PRESETS,
  CameraPresetKey,
  CommitSceneFn,
} from './stageConstants';

export function InspectorStageTab({
  scene,
  baselineScene,
  renderConfig,
  seedPreview,
  commitScene,
  onApplyCameraPreset,
}: {
  scene: SceneIr;
  baselineScene: SceneIr;
  renderConfig: RenderConfigSummary;
  seedPreview: SeedSequenceResult;
  commitScene: CommitSceneFn;
  onApplyCameraPreset: (preset: CameraPresetKey) => void;
}) {
  const orbit = scene.stage.camera;

  return (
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
          {ASPECT_RATIOS.map((aspectRatio) => (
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
        baselineValue={baselineScene.stage.exposureEv}
        min={-2}
        max={2}
        step={0.05}
        suffix=" EV"
        onChange={(exposureEv) => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, exposureEv } }))}
      />
      <SliderRow
        label="Tilt X"
        value={scene.stage.tiltX}
        baselineValue={baselineScene.stage.tiltX}
        min={-30}
        max={30}
        step={1}
        suffix="°"
        onChange={(tiltX) => commitScene((prev) => ({ ...prev, stage: { ...prev.stage, tiltX } }))}
      />
      <SliderRow
        label="Tilt Y"
        value={scene.stage.tiltY}
        baselineValue={baselineScene.stage.tiltY}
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
            {CAMERA_PRESETS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => onApplyCameraPreset(key)}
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
          baselineValue={Math.round((baselineScene.stage.camera.azimuth * 180) / Math.PI)}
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
          baselineValue={Math.round((baselineScene.stage.camera.elevation * 180) / Math.PI)}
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
          baselineValue={baselineScene.stage.camera.distance}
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
          baselineValue={baselineScene.stage.camera.fovDeg}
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
          baselineValue={baselineScene.stage.camera.targetX}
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
          baselineValue={baselineScene.stage.camera.targetY}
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
          baselineValue={baselineScene.stage.bloomThreshold}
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
          baselineValue={baselineScene.stage.bloomIntensity}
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
          baselineValue={baselineScene.stage.halation}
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
          baselineValue={baselineScene.stage.grainStrength}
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
          baselineValue={baselineScene.stage.vignette}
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
          baselineValue={baselineScene.stage.chromaticAberration}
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
  );
}
