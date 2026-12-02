import type { DrawingItem, DrawingPoint } from '../types/drawings';
import type { CandleBar, InstrumentSpec } from '../types/forex';
import { logicalToX, priceToY, timeToLogical } from './chartMath';

export interface DrawingsRenderParams {
  ctx: CanvasRenderingContext2D;
  drawings: DrawingItem[];
  overridePoints?: { id: string; points: DrawingPoint[] } | null;
  selectedId: string | null;
  activeToolIsCursor: boolean;
  drawingsHidden: boolean;
  theme: 'dark' | 'light';
  candles: CandleBar[];
  tfSeconds: number;
  spec: InstrumentSpec;
  plotWidth: number;
  plotHeight: number;
  barSpacing: number;
  rightOffset: number;
  priceMin: number;
  priceMax: number;
  projectPoint?: (time: number, price: number) => { x: number; y: number } | null;
}

function resolveColor(rawColor: string, theme: 'dark' | 'light'): string {
  if (theme === 'light' && rawColor.toUpperCase() === '#E6ECF5') {
    return '#0F172A';
  }
  return rawColor;
}

function drawAnchorHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strokeColor: string
) {
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#0B0E14';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeColor: string,
  width: number
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = 8 + width * 1.5;
  const a1 = angle - Math.PI / 6;
  const a2 = angle + Math.PI / 6;
  ctx.beginPath();
  ctx.moveTo(x2 - len * Math.cos(a1), y2 - len * Math.sin(a1));
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - len * Math.cos(a2), y2 - len * Math.sin(a2));
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function drawDrawingsOnCanvas({
  ctx,
  drawings,
  overridePoints = null,
  selectedId,
  activeToolIsCursor,
  drawingsHidden,
  theme,
  candles,
  tfSeconds,
  spec,
  plotWidth,
  plotHeight,
  barSpacing,
  rightOffset,
  priceMin,
  priceMax,
  projectPoint,
}: DrawingsRenderParams): void {
  if (drawingsHidden || drawings.length === 0 || candles.length === 0) {
    return;
  }

  const project =
    projectPoint ??
    ((time: number, price: number): { x: number; y: number } | null => {
      const logical = timeToLogical(candles, time, tfSeconds);
      if (logical === null) return null;
      const x = logicalToX(logical, candles.length, plotWidth, barSpacing, rightOffset);
      const y = priceToY(price, priceMin, priceMax, plotHeight);
      return { x, y };
    });

  for (const rawItem of drawings) {
    const points =
      overridePoints && overridePoints.id === rawItem.id ? overridePoints.points : rawItem.points;
    if (points.length === 0) continue;
    const color = resolveColor(rawItem.color, theme);
    const isSelected = rawItem.id === selectedId && activeToolIsCursor;
    const s1 = project(points[0].time, points[0].price);
    if (!s1) continue;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';

    if (rawItem.type === 'horizontal') {
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.beginPath();
      ctx.moveTo(0, s1.y);
      ctx.lineTo(plotWidth, s1.y);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(points[0].price.toFixed(spec.decimals), 14, s1.y - 5);

      if (isSelected) {
        drawAnchorHandle(ctx, 180, s1.y, color);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'text') {
      ctx.fillStyle = color;
      ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      if (rawItem.text) {
        ctx.fillText(rawItem.text, s1.x, s1.y);
      }
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(s1.x - 8, s1.y - 4, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#0B0E14';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'brush') {
      const pts: { x: number; y: number }[] = [];
      for (const p of points) {
        const sp = project(p.time, p.price);
        if (sp) pts.push(sp);
      }
      if (pts.length >= 2) {
        ctx.strokeStyle = color;
        ctx.lineWidth = rawItem.lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }

    if (points.length < 2) {
      ctx.restore();
      continue;
    }
    const s2 = project(points[1].time, points[1].price);
    if (!s2) {
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'trendline' || rawItem.type === 'arrow' || rawItem.type === 'ray') {
      let endX = s2.x;
      let endY = s2.y;
      if (rawItem.type === 'ray') {
        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.5) {
          endX = s1.x + (dx / len) * 3000;
          endY = s1.y + (dy / len) * 3000;
        }
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      if (rawItem.type === 'arrow') {
        drawArrowHead(ctx, s1.x, s1.y, s2.x, s2.y, color, rawItem.lineWidth);
      }
      if (isSelected) {
        drawAnchorHandle(ctx, s1.x, s1.y, color);
        drawAnchorHandle(ctx, s2.x, s2.y, color);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'rectangle') {
      const rx = Math.min(s1.x, s2.x);
      const ry = Math.min(s1.y, s2.y);
      const rw = Math.abs(s2.x - s1.x);
      const rh = Math.abs(s2.y - s1.y);

      ctx.fillStyle = color;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(rx, ry, rw, rh);

      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.strokeRect(rx, ry, rw, rh);

      if (isSelected) {
        drawAnchorHandle(ctx, s1.x, s1.y, color);
        drawAnchorHandle(ctx, s2.x, s2.y, color);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'fib') {
      const x1 = Math.min(s1.x, s2.x);
      const x2 = Math.max(s1.x, s2.x);
      const dy = s2.y - s1.y;
      const dp = points[1].price - points[0].price;
      const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.fillStyle = color;
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      for (const lvl of levels) {
        const ly = s1.y + dy * lvl;
        const levelPrice = points[0].price + dp * lvl;
        ctx.beginPath();
        ctx.moveTo(x1, ly);
        ctx.lineTo(x2, ly);
        ctx.stroke();
        ctx.fillText(`${lvl} (${levelPrice.toFixed(spec.decimals)})`, x1 + 4, ly - 3);
      }

      if (isSelected) {
        drawAnchorHandle(ctx, s1.x, s1.y, color);
        drawAnchorHandle(ctx, s2.x, s2.y, color);
      }
      ctx.restore();
      continue;
    }

    if ((rawItem.type === 'long' || rawItem.type === 'short') && points.length >= 3) {
      const s3 = project(points[2].time, points[2].price);
      if (!s3) {
        ctx.restore();
        continue;
      }

      const leftX = Math.min(s1.x, s2.x);
      const rightX = Math.max(s1.x, s2.x);
      const boxW = Math.max(40, rightX - leftX);
      const entryP = points[0].price;
      const tpP = points[1].price;
      const slP = points[2].price;
      const reward = Math.abs(tpP - entryP);
      const risk = Math.abs(entryP - slP);
      const rr = risk > 0 ? (reward / risk).toFixed(2) : '—';
      const tpPips = (reward * spec.pipScale).toFixed(1);
      const slPips = (risk * spec.pipScale).toFixed(1);

      const tpY = Math.min(s1.y, s2.y);
      const tpH = Math.abs(s2.y - s1.y);
      ctx.fillStyle = '#089981';
      ctx.globalAlpha = 0.18;
      ctx.fillRect(leftX, tpY, boxW, tpH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#089981';
      ctx.lineWidth = 1;
      ctx.strokeRect(leftX, tpY, boxW, tpH);

      const slY = Math.min(s1.y, s3.y);
      const slH = Math.abs(s3.y - s1.y);
      ctx.fillStyle = '#F23645';
      ctx.globalAlpha = 0.18;
      ctx.fillRect(leftX, slY, boxW, slH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#F23645';
      ctx.lineWidth = 1;
      ctx.strokeRect(leftX, slY, boxW, slH);

      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(leftX, s1.y);
      ctx.lineTo(leftX + boxW, s1.y);
      ctx.stroke();

      // R:R label badge
      ctx.fillStyle = 'rgba(17, 22, 32, 0.92)';
      ctx.strokeStyle = '#2B3548';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(leftX + 6, s1.y - 10, 118, 19, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E6ECF5';
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(
        `${rawItem.type === 'long' ? 'L' : 'S'} R:R ${rr} (${tpPips}/${slPips}p)`,
        leftX + 12,
        s1.y + 3
      );

      if (isSelected) {
        drawAnchorHandle(ctx, s1.x, s1.y, '#E6ECF5');
        drawAnchorHandle(ctx, s2.x, s2.y, '#089981');
        drawAnchorHandle(ctx, s3.x, s3.y, '#F23645');
      }
      ctx.restore();
      continue;
    }

    ctx.restore();
  }
}
