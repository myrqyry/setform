import type { RefObject } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

export function TransportDock({
  playing,
  frame,
  totalFrames,
  durationSec,
  fps,
  undoCount,
  frameCounterRef,
  frameSliderRef,
  onTogglePlaying,
  onResetFrame,
  onScrubFrame,
}: {
  playing: boolean;
  frame: number;
  totalFrames: number;
  durationSec: number;
  fps: number;
  undoCount: number;
  frameCounterRef: RefObject<HTMLSpanElement | null>;
  frameSliderRef: RefObject<HTMLInputElement | null>;
  onTogglePlaying: () => void;
  onResetFrame: () => void;
  onScrubFrame: (nextFrame: number) => void;
}) {
  return (
    <footer className="h-[76px] shrink-0 border-t border-hairline bg-surface px-4 flex items-center gap-4">
      <div className="flex items-center gap-1.5">
        <button
          onClick={onTogglePlaying}
          title="Play / Pause (Space)"
          className="h-8 w-8 flex items-center justify-center rounded-[2px] bg-elevated border border-hairline hover:border-accent"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>
        <button
          onClick={onResetFrame}
          title="Reset to frame 0"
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
          onChange={(e) => onScrubFrame(parseInt(e.target.value, 10))}
        />
        <div className="flex justify-between text-[9px] font-mono text-muted tabular-nums">
          <span>0.00s</span>
          <span>{(durationSec * 0.5).toFixed(2)}s</span>
          <span>
            {durationSec.toFixed(2)}s · {fps}fps
          </span>
        </div>
      </div>

      <div className="text-[10px] font-mono text-muted uppercase tracking-[0.08em] text-right leading-tight">
        <div>WebGPU + GL</div>
        <div className="text-ink/80 tabular-nums">AgX · {undoCount} undo</div>
      </div>
    </footer>
  );
}
