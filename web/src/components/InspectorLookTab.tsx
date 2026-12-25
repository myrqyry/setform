import { BevelProfile, RIPPLE_PALETTES, RipplePaletteKey, SceneIr } from '../types';
import { SliderRow } from './SliderRow';
import { CommitSceneFn, ENV_PRESET_OPTIONS } from './stageConstants';

const BEVEL_PROFILES: readonly BevelProfile[] = ['sharp', 'chamfer', 'round', 'stepped', 'cove', 'pillow'];

export function InspectorLookTab({
  scene,
  baselineScene,
  commitScene,
  onResetMeltDrip,
}: {
  scene: SceneIr;
  baselineScene: SceneIr;
  commitScene: CommitSceneFn;
  onResetMeltDrip: () => void;
}) {
  return (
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
                onClick={onResetMeltDrip}
                className="h-5 px-1.5 text-[10px] font-mono uppercase border border-hairline bg-elevated hover:border-accent rounded-[2px] text-ink"
              >
                Reset Drip
              </button>
            </div>
            <SliderRow
              label="Flow Substeps"
              value={scene.liquidMelt.flowSubsteps}
              baselineValue={baselineScene.liquidMelt.flowSubsteps}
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
              baselineValue={baselineScene.liquidMelt.prewarmSteps}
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
              baselineValue={baselineScene.liquidMelt.dropReach}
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
              baselineValue={baselineScene.liquidMelt.surfaceTension}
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
              baselineValue={baselineScene.liquidMelt.neckBreak}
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
              baselineValue={baselineScene.liquidMelt.dissolve}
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
              baselineValue={baselineScene.liquidMelt.glow}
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
              baselineValue={baselineScene.liquidMelt.fatness}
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
              baselineValue={baselineScene.liquidMelt.filmGrain}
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
              baselineValue={baselineScene.liquidMelt.rotX}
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
              baselineValue={baselineScene.liquidMelt.rotY}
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
              baselineValue={baselineScene.liquidMelt.rotZ}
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
              baselineValue={baselineScene.liquidMelt.fov}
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
            <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Render Style</span>
            <div className="grid grid-cols-2 gap-1">
              {([
                ['stack', 'Stack'],
                ['wire', 'Wire'],
                ['tunnel', 'Tunnel'],
                ['blueprint', 'Blueprint'],
              ] as const).map(([styleKey, styleLabel]) => (
                <button
                  key={styleKey}
                  onClick={() =>
                    commitScene((prev) => ({
                      ...prev,
                      rippleEcho: { ...prev.rippleEcho, renderStyle: styleKey },
                    }))
                  }
                  className={`h-7 text-[10px] font-mono uppercase border rounded-[2px] ${
                    (scene.rippleEcho.renderStyle ?? 'stack') === styleKey
                      ? 'border-accent text-ink bg-elevated'
                      : 'border-hairline text-muted hover:text-ink'
                  }`}
                >
                  {styleLabel}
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
            baselineValue={baselineScene.rippleEcho.speed}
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
            baselineValue={baselineScene.rippleEcho.density}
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
            baselineValue={baselineScene.rippleEcho.wave}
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
            baselineValue={baselineScene.rippleEcho.lineWidth}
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
            baselineValue={baselineScene.rippleEcho.anchorY}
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
            baselineValue={baselineScene.rippleEcho.vanishY}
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
            baselineValue={baselineScene.rippleEcho.convergence}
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
            baselineValue={baselineScene.standard3d.extrusionDepth}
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
              {BEVEL_PROFILES.map((bevelProfile) => (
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
              ))}
            </div>
          </div>
          <SliderRow
            label="Bevel Size"
            value={scene.standard3d.bevelSize}
            baselineValue={baselineScene.standard3d.bevelSize}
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
            baselineValue={baselineScene.standard3d.bevelSegments}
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
            baselineValue={baselineScene.standard3d.metalness}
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
            baselineValue={baselineScene.standard3d.roughness}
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
              baselineValue={baselineScene.standard3d.clearcoat}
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
              baselineValue={baselineScene.standard3d.clearcoatRoughness}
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
              baselineValue={baselineScene.standard3d.anisotropy}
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
              baselineValue={baselineScene.standard3d.sheen}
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
              baselineValue={baselineScene.standard3d.envIntensity}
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
              baselineValue={baselineScene.stage.keyAngleDeg}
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
              baselineValue={baselineScene.stage.fillRatio}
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
              baselineValue={baselineScene.stage.rimIntensity}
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
            baselineValue={baselineScene.cyberFluid3d.flowSpeed}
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
            baselineValue={baselineScene.cyberFluid3d.turbulence}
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
            baselineValue={baselineScene.cyberFluid3d.chromaticShift}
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
            baselineValue={baselineScene.cyberFluid3d.viscosity}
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
            baselineValue={baselineScene.cyberFluid3d.ior}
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
            baselineValue={baselineScene.cyberFluid3d.iridescence}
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
            baselineValue={baselineScene.cyberFluid3d.fresnelExp}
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
            baselineValue={baselineScene.cyberFluid3d.iridescenceShift}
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
              baselineValue={baselineScene.standard3d.extrusionDepth}
              min={0}
              max={28}
              step={1}
              onChange={(extrusionDepth) =>
                commitScene((prev) => ({ ...prev, standard3d: { ...prev.standard3d, extrusionDepth } }))
              }
            />
            <div className="grid grid-cols-3 gap-1">
              {BEVEL_PROFILES.map((bevelProfile) => (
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
              ))}
            </div>
            <SliderRow
              label="Bevel Size"
              value={scene.standard3d.bevelSize}
              baselineValue={baselineScene.standard3d.bevelSize}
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
              baselineValue={baselineScene.standard3d.metalness}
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
              baselineValue={baselineScene.standard3d.roughness}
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
              baselineValue={baselineScene.standard3d.clearcoat}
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
              baselineValue={baselineScene.standard3d.envIntensity}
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
              baselineValue={baselineScene.stage.keyAngleDeg}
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
              baselineValue={baselineScene.stage.rimIntensity}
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
  );
}
