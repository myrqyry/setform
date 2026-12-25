import type { SceneIr } from '../types';
import type { ShapedMetricsSummary } from '../wasmClient';
import { SliderRow } from './SliderRow';
import type { CommitSceneFn } from './stageConstants';

export function InspectorTypeTab({
  scene,
  baselineScene,
  shapingMetrics,
  commitScene,
}: {
  scene: SceneIr;
  baselineScene: SceneIr;
  shapingMetrics: ShapedMetricsSummary;
  commitScene: CommitSceneFn;
}) {
  return (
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
        baselineValue={baselineScene.type.fontSize}
        min={28}
        max={140}
        step={1}
        suffix="px"
        onChange={(fontSize) => commitScene((prev) => ({ ...prev, type: { ...prev.type, fontSize } }))}
      />
      <SliderRow
        label="Leading"
        value={scene.type.lineHeight}
        baselineValue={baselineScene.type.lineHeight}
        min={0.75}
        max={1.6}
        step={0.01}
        onChange={(lineHeight) => commitScene((prev) => ({ ...prev, type: { ...prev.type, lineHeight } }))}
      />
      <SliderRow
        label="Tracking"
        value={scene.type.tracking}
        baselineValue={baselineScene.type.tracking}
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
  );
}
