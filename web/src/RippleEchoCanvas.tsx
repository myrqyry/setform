import { MutableRefObject, useEffect, useRef } from 'react';
import { BackdropPreset, RIPPLE_PALETTES, RippleEchoParams, TextAlignment } from './types';

export type CanvasPngExporter = (
  width: number,
  height: number,
  transparent: boolean,
) => Promise<Blob>;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const easeConverge = (t: number, exp: number) => Math.pow(t, Math.max(0.6, Math.min(3.0, exp)));

function backdropFill(backdrop: BackdropPreset): string {
  switch (backdrop) {
    case 'warm-proof':
      return '#F2F0EA';
    case 'chroma-green':
      return '#00B140';
    case 'studio-grid':
      return '#0E0E12';
    case 'void-black':
      return '#0B0B0D';
    case 'darkroom-slate':
      return '#121216';
    default:
      return '#0B0B0D';
  }
}

function renderRippleEchoFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  text: string,
  params: RippleEchoParams,
  backdrop: BackdropPreset,
  timeS: number,
  fontScale: number,
  alignment: TextAlignment,
  transparentExport: boolean,
) {
  // Background
  ctx.clearRect(0, 0, W, H);
  if (!transparentExport) {
    if (backdrop === 'transparent') {
      const tile = 16;
      for (let y = 0; y < H; y += tile) {
        for (let x = 0; x < W; x += tile) {
          ctx.fillStyle = ((x / tile + y / tile) & 1) === 0 ? '#24242b' : '#18181d';
          ctx.fillRect(x, y, tile, tile);
        }
      }
    } else {
      ctx.fillStyle = backdropFill(backdrop);
      ctx.fillRect(0, 0, W, H);
      if (backdrop === 'studio-grid') {
        ctx.strokeStyle = 'rgba(237, 235, 228, 0.07)';
        ctx.lineWidth = Math.max(1, W / 780);
        const step = Math.max(16, (W / 780) * 28);
        ctx.beginPath();
        for (let x = 0; x < W; x += step) {
          ctx.moveTo(x + 0.5, 0);
          ctx.lineTo(x + 0.5, H);
        }
        for (let y = 0; y < H; y += step) {
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(W, y + 0.5);
        }
        ctx.stroke();
      }
    }
  }

  const lines = (text.trim() || 'SET\nFORM').split('\n');
  const colors = params.colors?.length === 4 ? params.colors : RIPPLE_PALETTES[params.palette];
  const cx = W / 2;
  const sizePct = Math.max(8, Math.min(22, (fontScale / 96) * 18));
  const fontSize = Math.min(W * (sizePct / 100), H * (sizePct / 100));
  const lineHeight = fontSize * 0.9;
  const phaseOffset = timeS * (params.speed / 12);
  const layers = Math.max(20, Math.min(140, Math.round(params.density)));

  // Single centered anchor block receding downward toward a horizon vanishing line/point.
  const anchorY = H * params.anchorY;
  const vanishY = H * params.vanishY;

  ctx.textBaseline = 'middle';
  ctx.font = `900 ${fontSize}px 'IBM Plex Sans', Impact, system-ui, sans-serif`;

  // Propagate horizontal line alignment within the centered block (`E-70`).
  const maxLineWidth = lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0);
  const anchorX = alignment === 'left' ? -maxLineWidth * 0.5 : alignment === 'right' ? maxLineWidth * 0.5 : 0;
  ctx.textAlign = alignment;

  const drawLines = () => {
    lines.forEach((line, idx) => {
      const ly = (idx - (lines.length - 1) / 2) * lineHeight;
      ctx.fillText(line, anchorX, ly);
    });
  };

  const bands: Array<{ ease: number; color: string }> = [];
  for (let k = 0; k < layers; k++) {
    const depth = mod(k + phaseOffset, layers) / layers;
    bands.push({
      ease: easeConverge(depth, params.convergence),
      color: colors[k % colors.length],
    });
  }
  // Draw farthest first so nearer bands occlude farther ones.
  bands.sort((a, b) => b.ease - a.ease);

  const sway = params.wave * 0.35 * (W / 780) * Math.sin(phaseOffset * 0.12);

  for (const band of bands) {
    const y = lerp(anchorY, vanishY, band.ease);
    const scaleY = lerp(1, 0.02, band.ease);
    const scaleX =
      params.vanishShape === 'line'
        ? lerp(1, params.lineWidth / 100, band.ease)
        : lerp(1, 0.02, band.ease);
    const x = cx + sway * band.ease;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scaleX, scaleY);
    ctx.fillStyle = band.color;
    drawLines();
    ctx.restore();
  }

  // Solid foreground anchor cap drawn on top.
  ctx.save();
  ctx.translate(cx, anchorY);
  ctx.fillStyle = params.capColor || '#d4ab55';
  drawLines();
  ctx.restore();
}

export function RippleEchoCanvas({
  text,
  params,
  backdrop,
  timeS,
  fontScale,
  alignment = 'center',
  exportRef,
}: {
  text: string;
  params: RippleEchoParams;
  backdrop: BackdropPreset;
  timeS: number;
  fontScale: number;
  alignment?: TextAlignment;
  exportRef?: MutableRefObject<CanvasPngExporter | null>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestRef = useRef({ text, params, backdrop, timeS, fontScale, alignment });
  latestRef.current = { text, params, backdrop, timeS, fontScale, alignment };

  useEffect(() => {
    if (!exportRef) return;
    exportRef.current = async (width: number, height: number, transparent: boolean) => {
      const w = Math.max(1, Math.floor(width));
      const h = Math.max(1, Math.floor(height));
      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('Failed to create 2D export context');
      const s = latestRef.current;
      renderRippleEchoFrame(
        ctx,
        w,
        h,
        s.text,
        s.params,
        s.backdrop,
        s.timeS,
        s.fontScale,
        s.alignment,
        transparent,
      );
      return await new Promise<Blob>((resolve, reject) => {
        offscreen.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('RippleEcho PNG encoding failed'));
        }, 'image/png');
      });
    };
    return () => {
      exportRef.current = null;
    };
  }, [exportRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(1, rect.width);
    const H = Math.max(1, rect.height);
    if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) {
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderRippleEchoFrame(ctx, W, H, text, params, backdrop, timeS, fontScale, alignment, false);
  }, [text, params, backdrop, timeS, fontScale, alignment]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}
