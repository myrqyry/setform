import type { RefObject } from 'react';
import { Camera, Command, Dices, Download, Redo2, Undo2, Upload } from 'lucide-react';
import { BackdropPreset, formatSeedHex } from '../types';

export function HeaderBar({
  wasmStatus,
  notice,
  seed,
  backdrop,
  canUndo,
  canRedo,
  exportMenuOpen,
  exportMenuRef,
  exportScale,
  exportTransparent,
  exportWidth,
  exportHeight,
  exportFilename,
  exportingPng,
  fileInputRef,
  onOpenPalette,
  onRerollSeed,
  onUndo,
  onRedo,
  onToggleExportMenu,
  onSelectExportScale,
  onToggleExportTransparent,
  onExportPng,
  onExportIr,
  onImportFiles,
}: {
  wasmStatus: 'loading' | 'wasm' | 'fallback';
  notice: string | null;
  seed: number;
  backdrop: BackdropPreset;
  canUndo: boolean;
  canRedo: boolean;
  exportMenuOpen: boolean;
  exportMenuRef: RefObject<HTMLDivElement | null>;
  exportScale: 1 | 2 | 4;
  exportTransparent: boolean;
  exportWidth: number;
  exportHeight: number;
  exportFilename: string;
  exportingPng: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onOpenPalette: () => void;
  onRerollSeed: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleExportMenu: () => void;
  onSelectExportScale: (scale: 1 | 2 | 4) => void;
  onToggleExportTransparent: (transparent: boolean) => void;
  onExportPng: () => void;
  onExportIr: () => void;
  onImportFiles: (files: FileList | null) => void;
}) {
  return (
    <header className="h-[40px] shrink-0 border-b border-hairline bg-surface px-3 flex items-center justify-between">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-block w-2 h-2 bg-accent rounded-[1px]" />
          <span className="text-[13px] font-semibold tracking-[0.06em] uppercase">Setform</span>
        </div>
        <span className="text-[10px] font-mono uppercase tracking-[0.1em] px-1.5 py-0.5 border border-hairline bg-elevated text-muted rounded-[2px] shrink-0">
          {wasmStatus === 'wasm' ? 'WASM Live' : wasmStatus === 'loading' ? 'WASM…' : 'JS Fallback'}
        </span>
        {notice && <span className="text-[11px] font-mono text-accent truncate">{notice}</span>}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onOpenPalette}
          title="Command Palette (Cmd/Ctrl+K) · [ / ] presets · R seed · H HUD"
          className="h-6 px-2 flex items-center gap-1 border border-hairline bg-elevated hover:border-accent rounded-[2px] text-[10px] font-mono text-muted hover:text-ink"
        >
          <Command className="w-3 h-3 text-accent" />
          <span>K</span>
        </button>
        <button
          onClick={onRerollSeed}
          title="Reroll deterministic ChaCha8 seed (R)"
          className="h-6 px-2 flex items-center gap-1.5 border border-hairline bg-elevated hover:border-muted/60 rounded-[2px] text-[11px] font-mono tabular-nums text-ink"
        >
          <Dices className="w-3 h-3 text-accent" />
          {formatSeedHex(seed)}
        </button>
        <button
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Cmd/Ctrl+Z)"
          className="h-6 w-6 flex items-center justify-center border border-hairline bg-elevated rounded-[2px] disabled:opacity-35 hover:border-muted/60"
        >
          <Undo2 className="w-3 h-3" />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Cmd/Ctrl+Shift+Z)"
          className="h-6 w-6 flex items-center justify-center border border-hairline bg-elevated rounded-[2px] disabled:opacity-35 hover:border-muted/60"
        >
          <Redo2 className="w-3 h-3" />
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="h-6 px-2 flex items-center gap-1 border border-hairline bg-elevated hover:border-muted/60 rounded-[2px] text-[11px]"
        >
          <Upload className="w-3 h-3" />
          Import
        </button>
        <div ref={exportMenuRef} className="relative">
          <button
            onClick={onToggleExportMenu}
            title="Export high-resolution PNG still (1×/2×/4×, optional transparent alpha)"
            className={`h-6 px-2 flex items-center gap-1 border rounded-[2px] text-[11px] font-medium transition-colors ${
              exportMenuOpen
                ? 'border-accent bg-elevated text-ink'
                : 'border-hairline bg-elevated hover:border-accent text-ink'
            }`}
          >
            <Camera className="w-3 h-3 text-accent" />
            Export PNG
          </button>
          {exportMenuOpen && (
            <div className="absolute right-0 top-8 z-30 w-[236px] border border-hairline bg-surface shadow-2xl rounded-[2px] p-2.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.1em] text-muted">Export Still</span>
                <span className="text-[10px] font-mono tabular-nums text-ink">
                  {exportWidth}×{exportHeight}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-[9.5px] font-mono uppercase tracking-[0.08em] text-muted">Scale</span>
                <div className="grid grid-cols-3 gap-1">
                  {([1, 2, 4] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => onSelectExportScale(s)}
                      className={`h-6 text-[10px] font-mono border rounded-[2px] ${
                        exportScale === s
                          ? 'border-accent text-ink bg-elevated'
                          : 'border-hairline text-muted hover:text-ink'
                      }`}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between cursor-pointer text-[10px] font-mono">
                <span className="uppercase tracking-[0.08em] text-muted">Transparent Alpha</span>
                <input
                  type="checkbox"
                  checked={exportTransparent || backdrop === 'transparent'}
                  disabled={backdrop === 'transparent'}
                  onChange={(e) => onToggleExportTransparent(e.target.checked)}
                  className="accent-accent"
                />
              </label>
              <div className="text-[9px] font-mono text-muted/80 truncate" title={exportFilename}>
                {exportFilename}
              </div>
              <button
                onClick={onExportPng}
                disabled={exportingPng}
                className="w-full h-7 flex items-center justify-center gap-1.5 bg-accent hover:bg-accent/90 disabled:opacity-50 text-void font-medium rounded-[2px] text-[11px]"
              >
                <Download className="w-3 h-3" />
                {exportingPng ? 'Rendering…' : 'Save PNG'}
              </button>
            </div>
          )}
        </div>
        <button
          onClick={onExportIr}
          className="h-6 px-2 flex items-center gap-1 bg-accent hover:bg-accent/90 text-void font-medium rounded-[2px] text-[11px]"
        >
          <Download className="w-3 h-3" />
          Export IR
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.ttf,.otf,.woff,.woff2"
          className="hidden"
          onChange={(e) => onImportFiles(e.target.files)}
        />
      </div>
    </header>
  );
}
