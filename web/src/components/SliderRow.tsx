import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export interface HistoryTxApi {
  beginDrag: () => void;
  endDrag: () => void;
  coalesceBurst: (key: string) => void;
}

export const HistoryTxContext = createContext<HistoryTxApi>({
  beginDrag: () => {},
  endDrag: () => {},
  coalesceBurst: () => {},
});

function decimalsForStep(step: number): number {
  if (step >= 1) return 0;
  const s = step.toString();
  const dot = s.indexOf('.');
  if (dot === -1) return 2;
  return Math.min(4, s.length - dot - 1);
}

function formatSliderValue(value: number, step: number): string {
  const baseDec = decimalsForStep(step);
  if (baseDec === 0) {
    // Preserve 1 decimal if Shift fine-drag or direct entry produced a fractional value
    if (Math.abs(value - Math.round(value)) > 0.04) {
      return value.toFixed(1);
    }
    return String(Math.round(value));
  }
  const snapped = Math.round(value / step) * step;
  if (Math.abs(value - snapped) > step * 0.04) {
    return value.toFixed(Math.min(4, baseDec + 1));
  }
  return value.toFixed(Math.max(2, baseDec));
}

function clampAndQuantize(raw: number, min: number, max: number, quantum: number): number {
  const clamped = Math.max(min, Math.min(max, raw));
  if (quantum <= 0) return clamped;
  const steps = Math.round((clamped - min) / quantum);
  const quantized = min + steps * quantum;
  return Number(Math.max(min, Math.min(max, quantized)).toFixed(6));
}

/**
 * Inspector slider row (`E-13` + `E-12`):
 * - Click numeric readout to type an exact value (`Enter`/blur commits, `Escape` cancels)
 * - Hold `Shift` while dragging (or using Arrow keys) for 0.1× fine control
 * - Double-click label or slider (or click the signal dot) to reset to `baselineValue`
 */
export function SliderRow({
  label,
  value,
  min,
  max,
  step,
  suffix = '',
  baselineValue,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  baselineValue?: number;
  onChange: (val: number) => void;
}) {
  const tx = useContext(HistoryTxContext);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [fineActive, setFineActive] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    fine: boolean;
    lastX: number;
    fineVal: number;
    pointerId: number | null;
  }>({
    active: false,
    fine: false,
    lastX: 0,
    fineVal: value,
    pointerId: null,
  });

  const clampedBaseline =
    baselineValue !== undefined ? Math.max(min, Math.min(max, baselineValue)) : undefined;
  const isModified =
    clampedBaseline !== undefined &&
    Math.abs(value - clampedBaseline) > Math.max(step * 0.05, 1e-4);

  const finishDrag = useCallback(() => {
    const d = dragRef.current;
    if (!d.active) return;
    if (d.pointerId !== null && inputRef.current) {
      try {
        if (inputRef.current.hasPointerCapture(d.pointerId)) {
          inputRef.current.releasePointerCapture(d.pointerId);
        }
      } catch {
        // Ignore if capture was already released
      }
    }
    dragRef.current = { active: false, fine: false, lastX: 0, fineVal: value, pointerId: null };
    setFineActive(false);
    tx.endDrag();
  }, [tx, value]);

  useEffect(() => {
    return () => {
      if (dragRef.current.active) {
        dragRef.current.active = false;
        tx.endDrag();
      }
    };
  }, [tx]);

  useEffect(() => {
    if (editing) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [editing]);

  const handleReset = useCallback(() => {
    if (clampedBaseline === undefined) return;
    if (Math.abs(value - clampedBaseline) <= 1e-5) return;
    finishDrag();
    onChange(clampedBaseline);
  }, [clampedBaseline, value, finishDrag, onChange]);

  const openDirectEntry = () => {
    setDraft(formatSliderValue(value, step));
    setEditing(true);
  };

  const commitDirectEntry = () => {
    const parsed = parseFloat(draft.trim());
    setEditing(false);
    if (!Number.isFinite(parsed)) return;
    const fineStep = step >= 1 ? 0.1 : step * 0.1;
    const next = clampAndQuantize(parsed, min, max, fineStep);
    if (Math.abs(next - value) > 1e-6) {
      onChange(next);
    }
  };

  const cancelDirectEntry = () => {
    setEditing(false);
  };

  const fineStep = step * 0.1;
  const fineAttrStep = Number(fineStep.toFixed(6));

  return (
    <div className="block space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div
          className="flex items-center gap-1.5 min-w-0 cursor-default"
          onDoubleClick={handleReset}
          title={
            clampedBaseline !== undefined
              ? `Double-click to reset to ${formatSliderValue(clampedBaseline, step)}${suffix} · Shift+drag for 0.1× fine control`
              : 'Shift+drag for 0.1× fine control'
          }
        >
          <span className="text-muted uppercase tracking-[0.08em] truncate">{label}</span>
          {isModified && (
            <button
              type="button"
              onClick={handleReset}
              title={`Modified (baseline ${formatSliderValue(clampedBaseline!, step)}${suffix}) — click to reset`}
              aria-label={`Reset ${label} to baseline`}
              className="w-1.5 h-1.5 rounded-full bg-accent hover:scale-125 transition-transform shrink-0"
            />
          )}
          {fineActive && (
            <span className="text-[8.5px] font-mono uppercase text-accent tracking-[0.06em] shrink-0">
              0.1×
            </span>
          )}
        </div>

        {editing ? (
          <input
            ref={editInputRef}
            type="text"
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDirectEntry}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitDirectEntry();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelDirectEntry();
              }
            }}
            className="w-[68px] h-[18px] px-1 bg-void border border-accent rounded-[2px] text-right font-mono text-[11px] text-ink tabular-nums outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={openDirectEntry}
            title="Click to enter value directly"
            className="font-mono text-ink tabular-nums px-1 -mr-1 rounded-[2px] hover:bg-elevated hover:text-accent transition-colors cursor-text"
          >
            {formatSliderValue(value, step)}
            {suffix}
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="range"
        className="setform-slider"
        min={min}
        max={max}
        step={fineActive ? fineAttrStep : step}
        value={value}
        onDoubleClick={handleReset}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          if (!dragRef.current.active) {
            const isFine = e.shiftKey;
            dragRef.current = {
              active: true,
              fine: isFine,
              lastX: e.clientX,
              fineVal: value,
              pointerId: e.pointerId,
            };
            tx.beginDrag();
            if (isFine) {
              // Prevent native absolute jump so Shift-drag adjusts smoothly at 0.1× speed
              e.preventDefault();
              setFineActive(true);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore capture failure
              }
            }
            window.addEventListener('pointerup', finishDrag, { once: true });
            window.addEventListener('pointercancel', finishDrag, { once: true });
          }
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d.active) return;

          // Engage fine mode dynamically if Shift is pressed mid-drag
          if (e.shiftKey && !d.fine) {
            d.fine = true;
            d.lastX = e.clientX;
            d.fineVal = value;
            setFineActive(true);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            return;
          }
          if (!e.shiftKey && d.fine) {
            d.fine = false;
            setFineActive(false);
            return;
          }
          if (!d.fine) return;

          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const dx = e.clientX - d.lastX;
          d.lastX = e.clientX;
          const span = Math.max(max - min, 1e-6);
          const nextRaw = d.fineVal + (dx / Math.max(rect.width, 80)) * span * 0.1;
          d.fineVal = Math.max(min, Math.min(max, nextRaw));
          const quantized = clampAndQuantize(d.fineVal, min, max, fineStep);
          if (Math.abs(quantized - value) > 1e-6) {
            onChange(quantized);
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
            if (e.shiftKey) {
              e.preventDefault();
              const dir = e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'PageDown' ? -1 : 1;
              const mult = e.key === 'PageUp' || e.key === 'PageDown' ? 10 : 1;
              const next = clampAndQuantize(value + dir * fineStep * mult, min, max, fineStep);
              onChange(next);
            }
          }
        }}
        onChange={(e) => {
          if (dragRef.current.fine) return;
          onChange(parseFloat(e.target.value));
        }}
      />
    </div>
  );
}
