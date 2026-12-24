import { useEffect, useRef } from 'react';
import { BackdropPreset, RIPPLE_PALETTES, RippleEchoParams } from './types';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const easeConverge = (t: number) => Math.pow(t, 1.7);

function splitTopBottom(text: string): { top: string[]; bottom: string[] } {
  const cleaned = text.trim();
  if (!cleaned) {
    return { top: ['WHO CARES'], bottom: ['TRY AGAIN'] };
  }
  if (cleaned.includes('/')) {
    const [a, ...rest] = cleaned.split('/');
    return {
      top: (a.trim() || 'WHO CARES').split('\n'),
      bottom: (rest.join('/').trim() || 'TRY AGAIN').split('\n'),
    };
  }
  const lines = cleaned.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 1) {
    return { top: [lines[0]], bottom: [lines[0]] };
  }
  const mid = Math.ceil(lines.length / 2);
  return {
    top: lines.slice(0, mid),
    bottom: lines.slice(mid),
  };
}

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

    const { top, bottom } = splitTopBottom(text);
    const colors = RIPPLE_PALETTES[params.palette];
    const cx = W / 2;
    const sizePct = Math.max(8, Math.min(22, (fontScale / 96) * 17));
    const fontSize = Math.min(W * (sizePct / 100), H * (sizePct / 100));
    const lineHeight = fontSize * 0.86;
    const phaseOffset = timeS * (params.speed / 12);
    const layers = Math.max(20, Math.min(140, Math.round(params.density)));

    const drawLines = (lines: string[]) => {
      lines.forEach((line, idx) => {
        const ly = (idx - (lines.length - 1) / 2) * lineHeight;
        ctx.fillText(line, 0, ly);
      });
    };

    const drawBlock = (lines: string[], anchorY: number, vanishY: number) => {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${fontSize}px 'IBM Plex Sans', Impact, system-ui, sans-serif`;

      const bands: Array<{ ease: number; color: string }> = [];
      for (let k = 0; k < layers; k++) {
        const depth = mod(k + phaseOffset, layers) / layers;
        bands.push({
          ease: easeConverge(depth),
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
        drawLines(lines);
        ctx.restore();
      }

      // Solid foreground anchor cap drawn on top.
      ctx.save();
      ctx.translate(cx, anchorY);
      ctx.fillStyle = params.capColor || '#d4ab55';
      drawLines(lines);
      ctx.restore();
    };

    drawBlock(top, H * 0.2, H * 0.44);
    drawBlock(bottom, H * 0.82, H * 0.56);
  }, [text, params, backdrop, timeS, fontScale]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}
