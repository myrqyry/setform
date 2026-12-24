import { useEffect, useRef } from 'react';
import { BackdropPreset, RIPPLE_PALETTES, RippleEchoParams } from './types';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const easeConverge = (t: number, exp: number) => Math.pow(t, Math.max(0.6, Math.min(3.0, exp)));

function backdropFill(backdrop: BackdropPreset): string {
  switch (backdrop) {
    case 'warm-proof':
      return '#F2F0EA';
    case 'studio-grid':
      return '#00B140';
    case 'void-black':
      return '#0B0B0D';
    case 'darkroom-slate':
      return '#161A22';
    default:
      return '#7F93B3';
  }
}

export function RippleEchoCanvas({
  text,
  params,
  backdrop,
  timeS,
  fontScale,
}: {
  text: string;
  params: RippleEchoParams;
  backdrop: BackdropPreset;
  timeS: number;
  fontScale: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

    // Background
    ctx.clearRect(0, 0, W, H);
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

    const drawLines = () => {
      lines.forEach((line, idx) => {
        const ly = (idx - (lines.length - 1) / 2) * lineHeight;
        ctx.fillText(line, 0, ly);
      });
    };

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${fontSize}px 'IBM Plex Sans', Impact, system-ui, sans-serif`;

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

    const sway = params.wave * 0.35 * Math.sin(phaseOffset * 0.12);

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
  }, [text, params, backdrop, timeS, fontScale]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}
