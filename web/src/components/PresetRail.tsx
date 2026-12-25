import { useMemo } from 'react';
import { Search, X } from 'lucide-react';
import type { BackdropPreset } from '../types';
import type { ApplyLayerMask, PresetCategory, PresetManifest } from '../presets';

const CATEGORY_CHIPS: readonly (PresetCategory | 'All')[] = [
  'All',
  'Metallic',
  'Signature',
  'Glass',
  'Thermal',
  'Editorial',
  'Kinetic',
  'Gloss',
  'Matte',
  'Print',
];

export function PresetRail({
  presets,
  totalPresetCount,
  activePresetId,
  activePreset,
  searchQuery,
  onSearchQueryChange,
  selectedCategory,
  onSelectCategory,
  onSelectPreset,
  contrastRatio,
  onApplyPresetBackdrop,
  applyMask,
  onToggleApplyLayer,
}: {
  presets: readonly PresetManifest[];
  totalPresetCount: number;
  activePresetId?: string;
  activePreset?: PresetManifest;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  selectedCategory: PresetCategory | 'All';
  onSelectCategory: (cat: PresetCategory | 'All') => void;
  onSelectPreset: (preset: PresetManifest) => void;
  contrastRatio: number | null;
  onApplyPresetBackdrop: (backdrop: BackdropPreset) => void;
  applyMask: ApplyLayerMask;
  onToggleApplyLayer: (layer: keyof ApplyLayerMask) => void;
}) {
  const isFiltered = searchQuery.trim().length > 0 || selectedCategory !== 'All';
  const countLabel = useMemo(
    () => (isFiltered ? `${presets.length}/${totalPresetCount}` : String(totalPresetCount)),
    [isFiltered, presets.length, totalPresetCount],
  );

  return (
    <aside className="w-[220px] shrink-0 border-r border-hairline bg-surface flex flex-col">
      <div className="px-3 py-2 border-b border-hairline flex items-center justify-between">
        <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-muted">Presets</span>
        <span className="text-[10px] font-mono tabular-nums text-muted" title="Cycle with [ and ]">
          {countLabel}
        </span>
      </div>

      {/* Fuzzy Search & Category Tag Chips (`E-15`) */}
      <div className="px-2 py-2 border-b border-hairline space-y-1.5 bg-void/30">
        <div className="relative flex items-center">
          <Search className="w-3 h-3 text-muted/70 absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (searchQuery) {
                  e.preventDefault();
                  onSearchQueryChange('');
                } else {
                  e.currentTarget.blur();
                }
              }
            }}
            placeholder="Filter presets…"
            aria-label="Filter presets"
            className="w-full h-6 pl-6 pr-6 bg-void border border-hairline focus:border-accent outline-none rounded-[2px] text-[10.5px] font-mono text-ink placeholder:text-muted/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              aria-label="Clear preset search"
              className="absolute right-1.5 text-muted hover:text-ink"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORY_CHIPS.map((cat) => {
            const selected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(selected && cat !== 'All' ? 'All' : cat)}
                className={`h-[18px] px-1.5 text-[8.5px] font-mono uppercase tracking-[0.06em] border rounded-[2px] transition-colors ${
                  selected
                    ? 'border-accent bg-elevated text-ink'
                    : 'border-hairline/80 bg-void/40 text-muted hover:text-ink hover:border-muted/50'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {presets.length === 0 ? (
          <div className="py-6 px-2 text-center space-y-2">
            <p className="text-[10.5px] font-mono text-muted">No presets match filter</p>
            <button
              type="button"
              onClick={() => {
                onSearchQueryChange('');
                onSelectCategory('All');
              }}
              className="h-6 px-2 text-[10px] font-mono uppercase border border-hairline bg-elevated hover:border-accent text-ink rounded-[2px]"
            >
              Clear filters
            </button>
          </div>
        ) : (
          presets.map((preset) => {
            const active = activePresetId === preset.id;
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
                type="button"
                onClick={() => onSelectPreset(preset)}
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
          })
        )}
      </div>

      {contrastRatio !== null && contrastRatio < 1.6 && activePreset?.patch.backdrop?.backdrop && (
        <div className="px-2.5 py-1.5 border-t border-hairline bg-elevated/80 flex items-center justify-between gap-1.5 text-[9.5px] font-mono">
          <span className="text-accent truncate">Low contrast</span>
          <button
            type="button"
            onClick={() => onApplyPresetBackdrop(activePreset.patch.backdrop!.backdrop!)}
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
              type="button"
              onClick={() => onToggleApplyLayer(key)}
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
  );
}
