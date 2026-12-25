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

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  backdrop: BackdropPreset,
  transparentExport: boolean,
  isBlueprint: boolean,
) {
  ctx.clearRect(0, 0, W, H);
  if (transparentExport) return;

  if (backdrop === 'transparent') {
    const tile = 16;
    for (let y = 0; y < H; y += tile) {
      for (let x = 0; x < W; x += tile) {
        ctx.fillStyle = ((x / tile + y / tile) & 1) === 0 ? '#24242b' : '#18181d';
        ctx.fillRect(x, y, tile, tile);
      }
    }
    return;
  }

  if (isBlueprint && backdrop === 'studio-grid') {
    const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.05, W * 0.5, H * 0.5, W * 0.72);
    grad.addColorStop(0, '#10213A');
    grad.addColorStop(1, '#07101E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = backdropFill(backdrop);
    ctx.fillRect(0, 0, W, H);
  }

  if (backdrop === 'studio-grid') {
    const minorStep = Math.max(16, (W / 780) * 24);
    const majorEvery = 4;
    ctx.lineWidth = Math.max(1, W / 780);

    ctx.strokeStyle = isBlueprint ? 'rgba(91, 164, 240, 0.11)' : 'rgba(237, 235, 228, 0.06)';
    ctx.beginPath();
    for (let x = 0, i = 0; x < W; x += minorStep, i++) {
      if (i % majorEvery === 0) continue;
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
    }
    for (let y = 0, i = 0; y < H; y += minorStep, i++) {
      if (i % majorEvery === 0) continue;
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
    }
    ctx.stroke();

    ctx.strokeStyle = isBlueprint ? 'rgba(130, 198, 255, 0.24)' : 'rgba(237, 235, 228, 0.12)';
    ctx.beginPath();
    for (let x = 0; x < W; x += minorStep * majorEvery) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
    }
    for (let y = 0; y < H; y += minorStep * majorEvery) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
    }
    ctx.stroke();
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
  const style = params.renderStyle ?? 'stack';
  drawBackdrop(ctx, W, H, backdrop, transparentExport, style === 'blueprint');

  const lines = (text.trim() || 'SET\nFORM').split('\n');
  const colors = params.colors?.length === 4 ? params.colors : RIPPLE_PALETTES[params.palette];
  const cx = W / 2;
  const cy = H / 2;
  const sizePct = Math.max(8, Math.min(24, (fontScale / 96) * 19));
  const fontSize = Math.min(W * (sizePct / 100), H * (sizePct / 100));
  const lineHeight = fontSize * 0.9;
  const phaseOffset = timeS * (params.speed / 12);
  const layers = Math.max(16, Math.min(140, Math.round(params.density)));

  ctx.textBaseline = 'middle';
  ctx.font = `900 ${fontSize}px 'IBM Plex Sans', Impact, system-ui, sans-serif`;

  const maxLineWidth = lines.reduce((m, line) => Math.max(m, ctx.measureText(line).width), 0);
  const blockHeight = Math.max(fontSize, (lines.length - 1) * lineHeight + fontSize);
  const anchorX = alignment === 'left' ? -maxLineWidth * 0.5 : alignment === 'right' ? maxLineWidth * 0.5 : 0;
  ctx.textAlign = alignment;

  const drawFilledLines = () => {
    lines.forEach((line, idx) => {
      const ly = (idx - (lines.length - 1) / 2) * lineHeight;
      ctx.fillText(line, anchorX, ly);
    });
  };

  const drawStrokedLines = () => {
    lines.forEach((line, idx) => {
      const ly = (idx - (lines.length - 1) / 2) * lineHeight;
      ctx.strokeText(line, anchorX, ly);
    });
  };

  const anchorY = H * params.anchorY;
  const vanishY = H * params.vanishY;

  if (style === 'tunnel') {
    // Radial vortex tunnel: concentric twisting neon frames zooming from a central vanishing focal point
    const focalX = cx + Math.sin(phaseOffset * 0.16) * params.wave * 0.45 * (W / 780);
    const focalY = lerp(cy, vanishY, 0.25) + Math.cos(phaseOffset * 0.13) * params.wave * 0.28 * (H / 440);
    const radialLayers = Math.max(14, Math.min(48, Math.round(layers * 0.45)));

    // Subtle radial vanishing beams
    ctx.save();
    ctx.strokeStyle = `${colors[1]}24`;
    ctx.lineWidth = Math.max(1, W / 900);
    for (let r = 0; r < 12; r++) {
      const ang = (r / 12) * Math.PI * 2 + phaseOffset * 0.04;
      ctx.beginPath();
      ctx.moveTo(focalX, focalY);
      ctx.lineTo(focalX + Math.cos(ang) * W, focalY + Math.sin(ang) * W);
      ctx.stroke();
    }
    ctx.restore();

    const rings: Array<{ depth: number; ease: number; color: string; idx: number }> = [];
    for (let k = 0; k < radialLayers; k++) {
      const depth = mod(k + phaseOffset * 0.7, radialLayers) / radialLayers;
      rings.push({
        depth,
        ease: easeConverge(depth, params.convergence),
        color: colors[k % colors.length],
        idx: k,
      });
    }
    // Draw farthest (smallest) first
    rings.sort((a, b) => b.ease - a.ease);

    for (const ring of rings) {
      const sc = lerp(1.62, 0.08, ring.ease);
      const twist = Math.sin(ring.ease * Math.PI * 1.4 + phaseOffset * 0.18) * (params.wave / 140);
      const x = lerp(cx, focalX, ring.ease);
      const y = lerp(cy, focalY, ring.ease);
      const alpha = Math.max(0.12, 1 - ring.ease * 0.85);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(twist);
      ctx.scale(sc, sc);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(1.4, (fontSize * 0.028) / Math.max(sc, 0.25));
      ctx.lineJoin = 'round';
      ctx.shadowColor = ring.color;
      ctx.shadowBlur = Math.max(4, (1 - ring.ease) * 18 * (W / 780));
      drawStrokedLines();
      ctx.restore();
    }

    // Crisp illuminated front hero glyph with dual chromatic offset
    ctx.save();
    ctx.translate(cx, cy);
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 16 * (W / 780);
    ctx.lineWidth = Math.max(2, fontSize * 0.025);
    ctx.strokeStyle = colors[1];
    drawStrokedLines();
    ctx.fillStyle = params.capColor || '#EDEBE4';
    ctx.shadowBlur = 0;
    drawFilledLines();
    ctx.restore();
    return;
  }

  if (style === 'wire') {
    // Editorial Wire Print: crisp hollow architectural hairline contours cascading to a brass horizon rule
    const wireLayers = Math.max(12, Math.min(36, Math.round(layers * 0.45)));
    const sway = params.wave * 0.28 * (W / 780) * Math.sin(phaseOffset * 0.12);

    // Subtle editorial horizon guide line
    ctx.save();
    ctx.strokeStyle = `${colors[0]}55`;
    ctx.lineWidth = Math.max(1, W / 780);
    ctx.beginPath();
    ctx.moveTo(W * 0.12, vanishY);
    ctx.lineTo(W * 0.88, vanishY);
    ctx.stroke();
    ctx.restore();

    const rings: Array<{ ease: number; color: string }> = [];
    for (let k = 0; k < wireLayers; k++) {
      const depth = mod(k + phaseOffset * 0.45, wireLayers) / wireLayers;
      rings.push({
        ease: easeConverge(depth, params.convergence),
        color: colors[k % colors.length],
      });
    }
    rings.sort((a, b) => b.ease - a.ease);

    for (const ring of rings) {
      const y = lerp(anchorY, vanishY, ring.ease);
      const scaleY = lerp(1, 0.14, ring.ease);
      const scaleX =
        params.vanishShape === 'line'
          ? lerp(1, Math.max(0.35, params.lineWidth / 100), ring.ease)
          : lerp(1, 0.08, ring.ease);
      const x = cx + sway * ring.ease;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scaleX, scaleY);
      ctx.globalAlpha = lerp(0.92, 0.18, ring.ease);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(1.2, (W / 780) * 1.8) / Math.max(scaleY, 0.28);
      ctx.lineJoin = 'miter';
      drawStrokedLines();
      ctx.restore();
    }

    // Solid ivory print cap with crisp brass hairline outline
    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.fillStyle = params.capColor || '#F2F0EA';
    drawFilledLines();
    ctx.strokeStyle = colors[0];
    ctx.lineWidth = Math.max(1.2, W / 650);
    drawStrokedLines();
    ctx.restore();
    return;
  }

  if (style === 'blueprint') {
    // Technical Cyanotype Blueprint: isometric orthographic extrusion rays, bounding box callouts, and hatched wire planes
    const steps = Math.max(8, Math.min(20, Math.round(layers * 0.32)));
    const extDx = W * 0.085;
    const extDy = H * 0.19;
    const frontX = cx - extDx * 0.45;
    const frontY = cy - extDy * 0.35;
    const backX = frontX + extDx;
    const backY = frontY + extDy;
    const halfW = maxLineWidth * 0.54;
    const halfH = blockHeight * 0.54;
    const unit = Math.max(1, W / 780);

    // Dashed projection rays connecting front & back bounding box corners
    ctx.save();
    ctx.strokeStyle = 'rgba(130, 198, 255, 0.38)';
    ctx.lineWidth = unit;
    ctx.setLineDash([4 * unit, 4 * unit]);
    const corners: Array<[number, number]> = [
      [-halfW, -halfH],
      [halfW, -halfH],
      [halfW, halfH],
      [-halfW, halfH],
    ];
    for (const [ox, oy] of corners) {
      ctx.beginPath();
      ctx.moveTo(frontX + ox, frontY + oy);
      ctx.lineTo(backX + ox, backY + oy);
      ctx.stroke();
    }
    ctx.strokeRect(backX - halfW, backY - halfH, halfW * 2, halfH * 2);
    ctx.setLineDash([]);

    // Front dimension brackets & registration crosshairs
    ctx.strokeStyle = 'rgba(237, 235, 228, 0.55)';
    ctx.strokeRect(frontX - halfW, frontY - halfH, halfW * 2, halfH * 2);

    const tick = 8 * unit;
    const drawCross = (px: number, py: number) => {
      ctx.beginPath();
      ctx.moveTo(px - tick, py);
      ctx.lineTo(px + tick, py);
      ctx.moveTo(px, py - tick);
      ctx.lineTo(px, py + tick);
      ctx.stroke();
    };
    drawCross(frontX - halfW, frontY - halfH);
    drawCross(frontX + halfW, frontY + halfH);

    // Technical dimension labels
    ctx.font = `500 ${Math.round(10 * unit)}px 'IBM Plex Mono', monospace`;
    ctx.fillStyle = 'rgba(168, 214, 255, 0.78)';
    ctx.textAlign = 'left';
    ctx.fillText(
      `ISO-PROJ // ${Math.round(maxLineWidth)}×${Math.round(blockHeight)} PX · Δ(${Math.round(extDx)},${Math.round(extDy)})`,
      frontX - halfW,
      frontY - halfH - 12 * unit,
    );
    ctx.textAlign = 'right';
    ctx.fillText(
      `ALIGN:${alignment.toUpperCase()} · PLANES:${steps}`,
      backX + halfW,
      backY + halfH + 16 * unit,
    );
    ctx.restore();

    // Restore specimen font & alignment
    ctx.font = `900 ${fontSize}px 'IBM Plex Sans', Impact, system-ui, sans-serif`;
    ctx.textAlign = alignment;

    // Stepped isometric blueprint wire planes (back to front)
    const drift = Math.sin(phaseOffset * 0.25) * params.wave * 0.25 * unit;
    for (let k = steps; k >= 1; k--) {
      const t = k / steps;
      const x = lerp(frontX, backX, t) + drift * t;
      const y = lerp(frontY, backY, t);
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = k === steps ? colors[0] : colors[1];
      ctx.globalAlpha = k === steps ? 0.65 : lerp(0.55, 0.16, t);
      ctx.lineWidth = (k === steps ? 1.5 : 1.0) * unit;
      drawStrokedLines();
      ctx.restore();
    }

    // Front cyanotype technical cap: translucent fill + crisp double blueprint stroke
    ctx.save();
    ctx.translate(frontX, frontY);
    ctx.fillStyle = 'rgba(91, 164, 240, 0.18)';
    drawFilledLines();
    ctx.strokeStyle = params.capColor || '#F2F0EA';
    ctx.lineWidth = 2.1 * unit;
    ctx.lineJoin = 'miter';
    drawStrokedLines();
    ctx.restore();
    return;
  }

  // Classic solid converging band stack (`stack`)
  const bands: Array<{ ease: number; color: string }> = [];
  for (let k = 0; k < layers; k++) {
    const depth = mod(k + phaseOffset, layers) / layers;
    bands.push({
      ease: easeConverge(depth, params.convergence),
      color: colors[k % colors.length],
    });
  }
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
    drawFilledLines();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx, anchorY);
  ctx.fillStyle = params.capColor || '#d4ab55';
  drawFilledLines();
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

    const redraw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(1, rect.width);
      const H = Math.max(1, rect.height);
      if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) {
        canvas.width = Math.floor(W * dpr);
        canvas.height = Math.floor(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const s = latestRef.current;
      renderRippleEchoFrame(ctx, W, H, s.text, s.params, s.backdrop, s.timeS, s.fontScale, s.alignment, false);
    };

    redraw();
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [text, params, backdrop, timeS, fontScale, alignment]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}
