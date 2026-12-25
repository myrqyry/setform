import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search } from 'lucide-react';
import { fuzzyScoreFields } from './fuzzy';

export interface PaletteCommand {
  id: string;
  label: string;
  group: 'Preset' | 'Backdrop' | 'Aspect' | 'Studio IBL' | 'Engine' | 'Camera' | 'Action';
  keywords?: string;
  detail?: string;
  shortcut?: string;
  active?: boolean;
  swatch?: { bg: string; fg: string; accent: string };
  run: () => void;
}

export function CommandPalette({
  open,
  commands,
  onClose,
}: {
  open: boolean;
  commands: readonly PaletteCommand[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    // Wait one tick so focus reliably lands inside the mounted modal input
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return [...commands];
    const scored: Array<{ cmd: PaletteCommand; score: number }> = [];
    for (const cmd of commands) {
      const score = fuzzyScoreFields(q, [cmd.label, cmd.group, cmd.detail, cmd.keywords, cmd.id]);
      if (score >= 0) {
        scored.push({ cmd, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map((item) => item.cmd);
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-palette-idx="${selectedIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIndex]);

  if (!open) return null;

  const execute = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    onClose();
    cmd.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-void/70 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Setform Command Palette"
        className="w-full max-w-[480px] bg-surface border border-hairline shadow-2xl rounded-[3px] overflow-hidden"
      >
        <div className="h-10 px-3 border-b border-hairline flex items-center gap-2 bg-void/60">
          <Search className="w-3.5 h-3.5 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) =>
                  filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[selectedIndex]);
              }
            }}
            placeholder="Jump to preset, aspect, backdrop, IBL, or action…"
            className="flex-1 bg-transparent text-[12px] font-mono text-ink placeholder:text-muted/65 outline-none"
          />
          <kbd className="text-[9px] font-mono uppercase px-1.5 py-0.5 border border-hairline bg-elevated text-muted rounded-[2px]">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[340px] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[11px] font-mono text-muted">
              No matching commands for &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  data-palette-idx={idx}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => execute(cmd)}
                  className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors ${
                    selected ? 'bg-elevated text-ink' : 'text-ink/85 hover:bg-elevated/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {cmd.swatch ? (
                      <span
                        className="w-4 h-4 rounded-[2px] border border-hairline shrink-0 flex items-center justify-center text-[8px] font-bold"
                        style={{
                          backgroundColor: cmd.swatch.bg,
                          color: cmd.swatch.fg,
                          boxShadow: `inset 0 -2px 0 ${cmd.swatch.accent}`,
                        }}
                      >
                        A
                      </span>
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-[1px] shrink-0 bg-muted/50" />
                    )}
                    <span className="text-[11.5px] font-medium truncate">{cmd.label}</span>
                    {cmd.active && (
                      <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" title="Active" />
                    )}
                    {cmd.detail && (
                      <span className="text-[10px] font-mono text-muted truncate">{cmd.detail}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cmd.shortcut && (
                      <kbd className="text-[9px] font-mono px-1 py-0.5 border border-hairline bg-void text-muted rounded-[2px]">
                        {cmd.shortcut}
                      </kbd>
                    )}
                    <span className="text-[9px] font-mono uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[2px] bg-void/70 border border-hairline/70 text-muted">
                      {cmd.group}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3 py-1.5 border-t border-hairline bg-void/50 flex items-center justify-between text-[9.5px] font-mono text-muted">
          <span className="flex items-center gap-1">
            <Command className="w-2.5 h-2.5 text-accent" />
            ↑↓ navigate · ↵ run · [ ] presets · R seed · H HUD
          </span>
          <span className="tabular-nums">{filtered.length} items</span>
        </div>
      </div>
    </div>
  );
}
