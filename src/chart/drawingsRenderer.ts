import {
  DEFAULT_FIB_LEVELS,
  DEFAULT_POSITION_STATS,
  type DrawingItem,
  type DrawingLineStyle,
  type DrawingPoint,
} from '../types/drawings';
import type { CandleBar, InstrumentSpec } from '../types/forex';
import { simulatePositionTrade } from '../utils/drawingUtils';
import { logicalToX, priceToY, timeToLogical } from './chartMath';

export interface DrawingsRenderParams {
  ctx: CanvasRenderingContext2D;
  drawings: DrawingItem[];
  overridePoints?: { id: string; points: DrawingPoint[] } | null;
  overridePointsMap?: Record<string, DrawingPoint[]> | null;
  selectedId: string | null;
  selectedIds?: string[];
  hoveredId?: string | null;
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

function applyLineDash(ctx: CanvasRenderingContext2D, style?: DrawingLineStyle): void {
  if (style === 'dashed') {
    ctx.setLineDash([6, 4]);
  } else if (style === 'dotted') {
    ctx.setLineDash([2, 3]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawAnchorHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strokeColor: string,
  locked?: boolean
) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fillStyle = locked ? '#334155' : '#0B0E14';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = locked ? '#94A3B8' : strokeColor;
  ctx.stroke();
  ctx.restore();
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
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2 - len * Math.cos(a1), y2 - len * Math.sin(a1));
  ctx.lineTo(x2, y2);
  ctx.lineTo(x2 - len * Math.cos(a2), y2 - len * Math.sin(a2));
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawPositionHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shape: 'circle' | 'square',
  strokeColor: string,
  lineWidth: number,
  locked?: boolean
) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = locked ? '#334155' : '#0B0E14';
  ctx.strokeStyle = locked ? '#94A3B8' : strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(x, y, 5, 0, Math.PI * 2);
  } else {
    const size = 9;
    ctx.roundRect(x - size * 0.5, y - size * 0.5, size, size, 2.5);
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawDashedTradeArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeColor: string
) {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 2) return;

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  if (dist >= 10) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 7;
    const a1 = angle - Math.PI / 6;
    const a2 = angle + Math.PI / 6;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2 - headLen * Math.cos(a1), y2 - headLen * Math.sin(a1));
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(a2), y2 - headLen * Math.sin(a2));
    ctx.stroke();
  }
  ctx.restore();
}

function measurePositionPill(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  fontSize = 11.5
): { width: number; height: number; lineHeight: number; padY: number } {
  ctx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  const maxTextW = Math.max(0, ...lines.map((line) => ctx.measureText(line).width));
  const padX = 9;
  const padY = lines.length > 1 ? 5 : 4;
  const lineHeight = Math.round(fontSize * 1.22);
  return {
    width: Math.ceil(maxTextW + padX * 2),
    height: lines.length * lineHeight + padY * 2 - (lines.length > 1 ? 1 : 0),
    lineHeight,
    padY,
  };
}

function drawPositionPill(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  lines: string[],
  bgColor: string,
  textColor: string,
  borderColor: string | null,
  plotWidth: number,
  fontSize = 11.5
) {
  if (lines.length === 0) return;
  ctx.save();
  ctx.setLineDash([]);
  const { width, height, lineHeight, padY } = measurePositionPill(ctx, lines, fontSize);
  const clampedCenterX =
    plotWidth > width + 8
      ? Math.max(width * 0.5 + 4, Math.min(plotWidth - width * 0.5 - 4, centerX))
      : centerX;
  const pillX = clampedCenterX - width * 0.5;

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(pillX, y, width, height, 4);
  ctx.fill();

  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  for (let i = 0; i < lines.length; i++) {
    const ty = y + padY + lineHeight * (i + 0.5) - (lines.length > 1 ? 0.5 : 0);
    ctx.fillText(lines[i], clampedCenterX, ty);
  }
  ctx.restore();
}

export function drawDrawingsOnCanvas({
  ctx,
  drawings,
  overridePoints = null,
  overridePointsMap = null,
  selectedId,
  selectedIds = [],
  hoveredId = null,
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

  const isDark = theme === 'dark';
  const selectedSet = new Set<string>(selectedIds);
  if (selectedId) selectedSet.add(selectedId);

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
    if (rawItem.hidden) continue;

    const points =
      overridePointsMap?.[rawItem.id] ??
      (overridePoints && overridePoints.id === rawItem.id ? overridePoints.points : rawItem.points);
    if (points.length === 0) continue;

    const color = resolveColor(rawItem.color, theme);
    const isSelected = selectedSet.has(rawItem.id) && activeToolIsCursor;
    const isHovered = rawItem.id === hoveredId && activeToolIsCursor;
    const showHandles = isSelected || isHovered;
    const baseAlpha = Math.max(0.1, Math.min(1, rawItem.opacity ?? 1));

    const s1 = project(points[0].time, points[0].price);
    if (!s1) continue;

    ctx.save();
    ctx.globalAlpha = baseAlpha;
    applyLineDash(ctx, rawItem.lineStyle);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';

    if (rawItem.type === 'horizontal') {
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.beginPath();
      ctx.moveTo(0, s1.y);
      ctx.lineTo(plotWidth, s1.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const label = rawItem.name
        ? `${rawItem.name} · ${points[0].price.toFixed(spec.decimals)}`
        : points[0].price.toFixed(spec.decimals);
      ctx.fillText(label, 14, s1.y - 5);

      if (showHandles) {
        drawAnchorHandle(ctx, Math.min(plotWidth - 30, 180), s1.y, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'horizontal_ray') {
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(plotWidth, s1.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(points[0].price.toFixed(spec.decimals), Math.max(8, s1.x + 8), s1.y - 5);

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x, s1.y, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'vertical') {
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.beginPath();
      ctx.moveTo(s1.x, 0);
      ctx.lineTo(s1.x, plotHeight);
      ctx.stroke();

      if (rawItem.name) {
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.font = '10px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(rawItem.name, s1.x + 6, 8);
      }

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x, plotHeight * 0.5, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'crossline') {
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.beginPath();
      ctx.moveTo(0, s1.y);
      ctx.lineTo(plotWidth, s1.y);
      ctx.moveTo(s1.x, 0);
      ctx.lineTo(s1.x, plotHeight);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(points[0].price.toFixed(spec.decimals), 14, s1.y - 5);

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x, s1.y, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'text') {
      const fontSize = rawItem.fontSize ?? 13;
      const textStr = rawItem.text || rawItem.name || 'Note';
      ctx.setLineDash([]);
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

      if (rawItem.showBackground) {
        const metrics = ctx.measureText(textStr);
        const padX = 8;
        const boxH = fontSize + 10;
        const boxW = metrics.width + padX * 2;
        const bx = s1.x - padX;
        const by = s1.y - fontSize - 3;

        ctx.save();
        ctx.fillStyle = isDark ? 'rgba(17, 22, 32, 0.9)' : 'rgba(255, 255, 255, 0.92)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(textStr, s1.x, s1.y);

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x - 10, s1.y - 4, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'brush' || rawItem.type === 'path') {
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

        if (rawItem.type === 'path') {
          const last = pts[pts.length - 1];
          const prev = pts[pts.length - 2];
          drawArrowHead(ctx, prev.x, prev.y, last.x, last.y, color, rawItem.lineWidth);
        }
      }
      if (showHandles && rawItem.type === 'path') {
        for (const sp of pts) {
          drawAnchorHandle(ctx, sp.x, sp.y, color, rawItem.locked);
        }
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

    if (rawItem.type === 'callout') {
      const fontSize = rawItem.fontSize ?? 12;
      const textStr = rawItem.text || rawItem.name || 'Callout';
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.25, rawItem.lineWidth);
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();

      // Anchor point dot
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(s1.x, s1.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      // Text card at s2
      ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const metrics = ctx.measureText(textStr);
      const padX = 10;
      const boxH = fontSize + 12;
      const boxW = Math.max(48, metrics.width + padX * 2);
      const bx = s2.x - boxW / 2;
      const by = s2.y - boxH / 2;

      ctx.fillStyle = isDark ? 'rgba(17, 22, 32, 0.95)' : 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? '#E6ECF5' : '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(textStr, s2.x, s2.y + 0.5);

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x, s1.y, color, rawItem.locked);
        drawAnchorHandle(ctx, s2.x, s2.y, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (
      rawItem.type === 'trendline' ||
      rawItem.type === 'arrow' ||
      rawItem.type === 'ray' ||
      rawItem.type === 'extended' ||
      rawItem.type === 'info_line' ||
      rawItem.type === 'trend_angle'
    ) {
      let startX = s1.x;
      let startY = s1.y;
      let endX = s2.x;
      let endY = s2.y;

      const dx = s2.x - s1.x;
      const dy = s2.y - s1.y;
      const len = Math.hypot(dx, dy);

      if (len > 1e-6) {
        const ux = dx / len;
        const uy = dy / len;
        if (rawItem.extendLeft || rawItem.type === 'extended') {
          startX = s1.x - ux * 3200;
          startY = s1.y - uy * 3200;
        }
        if (rawItem.extendRight || rawItem.type === 'ray' || rawItem.type === 'extended') {
          endX = s1.x + ux * 3200;
          endY = s1.y + uy * 3200;
        }
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      if (rawItem.type === 'arrow') {
        drawArrowHead(ctx, s1.x, s1.y, s2.x, s2.y, color, rawItem.lineWidth);
      }

      if (rawItem.type === 'trend_angle' && len > 6) {
        const refLen = Math.max(36, Math.min(72, len * 0.45));
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.globalAlpha = 0.75 * baseAlpha;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s1.x + refLen, s1.y);
        ctx.stroke();

        const canvasAngle = Math.atan2(dy, dx);
        const displayDeg = ((-canvasAngle * 180) / Math.PI).toFixed(1);
        const arcR = Math.min(28, len * 0.4);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(s1.x, s1.y, arcR, 0, canvasAngle, canvasAngle < 0);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const labelAngle = canvasAngle * 0.5;
        ctx.fillText(
          `${Number(displayDeg) > 0 ? '+' : ''}${displayDeg}°`,
          s1.x + Math.cos(labelAngle) * (arcR + 8),
          s1.y + Math.sin(labelAngle) * (arcR + 8)
        );
        ctx.restore();
      }

      if (rawItem.type === 'info_line') {
        const diff = points[1].price - points[0].price;
        const pips = (diff * spec.pipScale).toFixed(1);
        const pct = points[0].price > 0 ? ((diff / points[0].price) * 100).toFixed(2) : '0.00';
        const bars = Math.abs(Math.round((points[1].time - points[0].time) / tfSeconds));
        const deg = ((-Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1);
        const line1 = `${diff >= 0 ? '+' : ''}${pips}p (${diff >= 0 ? '+' : ''}${pct}%)`;
        const line2 = `${bars} bars · ${deg}°`;

        ctx.save();
        ctx.setLineDash([]);
        ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
        const w = Math.max(ctx.measureText(line1).width, ctx.measureText(line2).width) + 14;
        const h = 32;
        const bx = Math.min(plotWidth - w - 8, Math.max(8, (s1.x + s2.x) * 0.5 - w / 2));
        const by = Math.min(plotHeight - h - 8, Math.max(8, (s1.y + s2.y) * 0.5 + 10));

        ctx.fillStyle = isDark ? 'rgba(17, 22, 32, 0.94)' : 'rgba(255, 255, 255, 0.96)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, w, h, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isDark ? '#E6ECF5' : '#0F172A';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(line1, bx + 7, by + 5);
        ctx.fillStyle = isDark ? '#8693A6' : '#64748B';
        ctx.fillText(line2, bx + 7, by + 17);
        ctx.restore();
      }

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x, s1.y, color, rawItem.locked);
        drawAnchorHandle(ctx, s2.x, s2.y, color, rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'rectangle') {
      const rx = rawItem.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const rightEdge = rawItem.extendRight ? plotWidth : Math.max(s1.x, s2.x);
      const ry = Math.min(s1.y, s2.y);
      const rw = Math.max(2, rightEdge - rx);
      const rh = Math.abs(s2.y - s1.y);
      const fillAlpha = (rawItem.fillOpacity ?? 0.14) * baseAlpha;

      ctx.fillStyle = color;
      ctx.globalAlpha = fillAlpha;
      ctx.fillRect(rx, ry, rw, rh);

      ctx.globalAlpha = baseAlpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = rawItem.lineWidth;
      ctx.strokeRect(rx, ry, rw, rh);

      if (rawItem.showMidline) {
        const midY = ry + rh / 2;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = Math.max(1, rawItem.lineWidth * 0.75);
        ctx.beginPath();
        ctx.moveTo(rx, midY);
        ctx.lineTo(rx + rw, midY);
        ctx.stroke();
        ctx.restore();
      }

      if (showHandles) {
        const spanW = Math.abs(s2.x - s1.x);
        const spanH = Math.abs(s2.y - s1.y);
        const midX = (s1.x + s2.x) * 0.5;
        const midY = (s1.y + s2.y) * 0.5;
        drawAnchorHandle(ctx, s1.x, s1.y, color, rawItem.locked);
        drawAnchorHandle(ctx, s2.x, s1.y, color, rawItem.locked);
        drawAnchorHandle(ctx, s2.x, s2.y, color, rawItem.locked);
        drawAnchorHandle(ctx, s1.x, s2.y, color, rawItem.locked);
        if (spanW >= 18) {
          drawAnchorHandle(ctx, midX, s1.y, color, rawItem.locked);
          drawAnchorHandle(ctx, midX, s2.y, color, rawItem.locked);
        }
        if (spanH >= 18) {
          drawAnchorHandle(ctx, s2.x, midY, color, rawItem.locked);
          drawAnchorHandle(ctx, s1.x, midY, color, rawItem.locked);
        }
      }
      ctx.restore();
      continue;
    }

    if (rawItem.type === 'fib') {
      const x1 = rawItem.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const x2 = rawItem.extendRight ? plotWidth : Math.max(s1.x, s2.x, x1 + 36);
      const fibReverse = Boolean(rawItem.fibReverse);
      const zeroY = fibReverse ? s1.y : s2.y;
      const oneY = fibReverse ? s2.y : s1.y;
      const dy = oneY - zeroY;
      const zeroPrice = fibReverse ? points[0].price : points[1].price;
      const onePrice = fibReverse ? points[1].price : points[0].price;
      const dp = onePrice - zeroPrice;
      const levels = (rawItem.fibLevels ?? DEFAULT_FIB_LEVELS).filter((l) => l.enabled);

      const showPrices = rawItem.fibShowPrices !== false;
      const showLevels = rawItem.fibShowLevels !== false;
      const levelsMode = rawItem.fibLevelsMode ?? 'values';
      const labelsAlignH = rawItem.fibLabelsAlignH ?? 'left';
      const labelsAlignV = rawItem.fibLabelsAlignV ?? 'top';
      const showText = rawItem.fibShowText !== false;
      const textAlignH = rawItem.fibTextAlignH ?? 'center';
      const textAlignV = rawItem.fibTextAlignV ?? 'middle';
      const fibFontSize = Math.max(9, Math.min(28, rawItem.fibFontSize ?? 12));

      if (rawItem.fibShowTrendline !== false) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.globalAlpha = 0.6 * baseAlpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
        ctx.restore();
      }

      if (rawItem.fibShowBg !== false && levels.length >= 2) {
        for (let i = 0; i < levels.length - 1; i++) {
          const yA = zeroY + dy * levels[i].level;
          const yB = zeroY + dy * levels[i + 1].level;
          const bandColor = levels[i].color ? resolveColor(levels[i].color!, theme) : color;
          ctx.save();
          ctx.fillStyle = bandColor;
          ctx.globalAlpha = (i % 2 === 0 ? 0.06 : 0.03) * baseAlpha;
          ctx.fillRect(x1, Math.min(yA, yB), Math.max(0, x2 - x1), Math.abs(yB - yA));
          ctx.restore();
        }
      }

      const visX1 = Math.max(0, x1);
      const visX2 = Math.min(plotWidth, x2);
      const getAnchorX = (
        alignH: 'left' | 'center' | 'right'
      ): { x: number; textAlign: CanvasTextAlign } => {
        if (alignH === 'center') {
          return { x: (visX1 + visX2) * 0.5, textAlign: 'center' };
        }
        if (alignH === 'right') {
          return { x: visX2 - 4, textAlign: 'right' };
        }
        return { x: visX1 + 4, textAlign: 'left' };
      };
      const getAnchorY = (
        ly: number,
        alignV: 'top' | 'middle' | 'bottom'
      ): { y: number; baseline: CanvasTextBaseline } => {
        if (alignV === 'middle') {
          return { y: ly, baseline: 'middle' };
        }
        if (alignV === 'bottom') {
          return { y: ly + 3, baseline: 'top' };
        }
        return { y: ly - 3, baseline: 'bottom' };
      };

      const drawFibText = (
        text: string,
        tx: number,
        ty: number,
        align: CanvasTextAlign,
        baseline: CanvasTextBaseline,
        lvlColor: string,
        paintBackdrop: boolean
      ) => {
        ctx.font = `${fibFontSize}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = align;
        ctx.textBaseline = baseline;
        if (paintBackdrop) {
          const w = ctx.measureText(text).width + 6;
          const h = fibFontSize + 2;
          const rx =
            align === 'center' ? tx - w * 0.5 : align === 'right' ? tx - w + 3 : tx - 3;
          const ry = ty - h * 0.5;
          ctx.save();
          ctx.fillStyle = isDark ? 'rgba(11, 14, 20, 0.85)' : 'rgba(248, 250, 252, 0.88)';
          ctx.fillRect(rx, ry, w, h);
          ctx.restore();
        }
        ctx.fillStyle = lvlColor;
        ctx.fillText(text, tx, ty);
      };

      for (const cfg of levels) {
        const lvlColor = cfg.color ? resolveColor(cfg.color, theme) : color;
        const ly = zeroY + dy * cfg.level;
        const levelPrice = zeroPrice + dp * cfg.level;
        ctx.strokeStyle = lvlColor;
        ctx.lineWidth = rawItem.lineWidth >= 2 ? 1.25 : 1;
        ctx.beginPath();
        ctx.moveTo(x1, ly);
        ctx.lineTo(x2, ly);
        ctx.stroke();

        const levelStr = showLevels
          ? levelsMode === 'percent'
            ? `${Number((cfg.level * 100).toFixed(2))}%`
            : String(cfg.level)
          : '';
        const priceStr = showPrices ? levelPrice.toFixed(spec.decimals) : '';
        const combinedLabel =
          levelStr && priceStr ? `${levelStr} (${priceStr})` : levelStr || priceStr;
        const customText = showText && cfg.text ? cfg.text.trim() : '';

        if (visX2 > visX1 + 8) {
          let labelPosX = 0;
          if (combinedLabel) {
            const hx = getAnchorX(labelsAlignH);
            const vy = getAnchorY(ly, labelsAlignV);
            labelPosX = hx.x;
            drawFibText(
              combinedLabel,
              hx.x,
              vy.y,
              hx.textAlign,
              vy.baseline,
              lvlColor,
              labelsAlignV === 'middle'
            );
          }

          if (customText) {
            const hx = getAnchorX(textAlignH);
            const vy = getAnchorY(ly, textAlignV);
            let finalX = hx.x;
            let finalY = vy.y;
            let finalBaseline = vy.baseline;

            if (combinedLabel && labelsAlignH === textAlignH && labelsAlignV === textAlignV) {
              ctx.font = `${fibFontSize}px "JetBrains Mono", ui-monospace, monospace`;
              const lblW = ctx.measureText(combinedLabel).width;
              if (textAlignH === 'left') {
                finalX = labelPosX + lblW + 8;
              } else if (textAlignH === 'right') {
                finalX = labelPosX - lblW - 8;
              } else if (textAlignV === 'top') {
                finalY = vy.y - (fibFontSize + 3);
              } else {
                finalY = vy.y + (fibFontSize + 3);
                if (textAlignV === 'middle') {
                  finalBaseline = 'top';
                }
              }
            }

            drawFibText(
              customText,
              finalX,
              finalY,
              hx.textAlign,
              finalBaseline,
              lvlColor,
              finalBaseline === 'middle'
            );
          }
        }
      }

      if (showHandles) {
        drawAnchorHandle(ctx, s1.x, s1.y, color, rawItem.locked);
        drawAnchorHandle(ctx, s2.x, s2.y, color, rawItem.locked);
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

      const sim = simulatePositionTrade(rawItem, points, candles, tfSeconds, spec);
      if (!sim) {
        ctx.restore();
        continue;
      }

      const leftX = Math.min(s1.x, s2.x);
      const rightX = Math.max(s1.x, s2.x);
      const boxW = Math.max(6, rightX - leftX);
      const boxRightX = leftX + boxW;

      const stopFillColor = rawItem.posStopColor ?? '#DF2938';
      const stopFillOpacity = rawItem.posStopOpacity ?? 0.22;
      const targetFillColor = rawItem.posTargetColor ?? '#089981';
      const targetFillOpacity = rawItem.posTargetOpacity ?? 0.16;
      const entryLineColor = rawItem.posLineColor ?? (isDark ? '#94A3B8' : '#64748B');
      const entryLineOpacity = rawItem.posLineOpacity ?? 0.85;
      const posTextColor = rawItem.posTextColor ?? '#0B0E14';
      const posFontSize = rawItem.posFontSize ?? 12;
      const statsCfg = { ...DEFAULT_POSITION_STATS, ...(rawItem.posStatsVisibility ?? {}) };
      const compactStats = Boolean(rawItem.posCompactStats);
      const showStats = showHandles || Boolean(rawItem.posAlwaysShowStats);

      ctx.setLineDash([]);

      // 1. SL & TP translucent zones
      const slTopY = Math.min(s1.y, s3.y);
      const slH = Math.abs(s3.y - s1.y);
      if (slH > 0.5 && stopFillOpacity > 0) {
        ctx.fillStyle = stopFillColor;
        ctx.globalAlpha = stopFillOpacity * baseAlpha;
        ctx.fillRect(leftX, slTopY, boxW, slH);
      }

      const tpTopY = Math.min(s1.y, s2.y);
      const tpH = Math.abs(s2.y - s1.y);
      if (tpH > 0.5 && targetFillOpacity > 0) {
        ctx.fillStyle = targetFillColor;
        ctx.globalAlpha = targetFillOpacity * baseAlpha;
        ctx.fillRect(leftX, tpTopY, boxW, tpH);
      }

      // 2. When candle touches entry level: highlight active segment (2x base zone opacity, e.g. 15% -> 30%) & draw MT4/MT5 dashed arrow using Lines color & opacity
      if (sim.triggered && sim.entryHitTime !== null && sim.exitTime !== null && sim.exitPrice !== null) {
        const hitPt = project(sim.entryHitTime, points[0].price);
        const exitPt = project(sim.exitTime, sim.exitPrice);
        if (hitPt && exitPt) {
          const hitX = Math.max(leftX, Math.min(boxRightX, hitPt.x));
          const exitX = Math.max(hitX, Math.min(boxRightX, exitPt.x));
          const isWinning = sim.outcome === 'tp' || (sim.outcome === 'open' && sim.pnlPriceDiff >= 0);

          const baseZoneOpacity = isWinning ? targetFillOpacity : stopFillOpacity;
          const desiredActiveOpacity = Math.min(1, baseZoneOpacity * 2);
          const activeOverlayOpacity = Math.max(
            0,
            (desiredActiveOpacity - baseZoneOpacity) / Math.max(0.01, 1 - baseZoneOpacity)
          );

          const activeTopY = Math.min(s1.y, exitPt.y);
          const activeH = Math.abs(exitPt.y - s1.y);
          if (exitX > hitX && activeH > 0.5 && activeOverlayOpacity > 0) {
            ctx.fillStyle = isWinning ? targetFillColor : stopFillColor;
            ctx.globalAlpha = activeOverlayOpacity * baseAlpha;
            ctx.fillRect(hitX, activeTopY, exitX - hitX, activeH);
          }

          if (entryLineOpacity > 0) {
            ctx.globalAlpha = entryLineOpacity * baseAlpha;
            drawDashedTradeArrow(ctx, hitX, s1.y, exitX, exitPt.y, entryLineColor);
          }
        }
      }

      // 3. Thin SL outer edge line & crisp Entry middle line
      ctx.globalAlpha = baseAlpha;
      const slEdgeY = Math.round(s3.y) + 0.5;
      ctx.strokeStyle = stopFillColor;
      ctx.globalAlpha = 0.65 * baseAlpha;
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(leftX, slEdgeY);
      ctx.lineTo(boxRightX, slEdgeY);
      ctx.stroke();

      ctx.globalAlpha = entryLineOpacity * baseAlpha;
      const entryEdgeY = Math.round(s1.y) + 0.5;
      ctx.strokeStyle = entryLineColor;
      ctx.lineWidth = Math.max(1, rawItem.lineWidth || 1.15);
      applyLineDash(ctx, rawItem.lineStyle);
      ctx.beginPath();
      ctx.moveTo(leftX, entryEdgeY);
      ctx.lineTo(boxRightX, entryEdgeY);
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. Handles on hover/select
      if (showHandles) {
        const handleLineWidth = isSelected ? 2 : 1.5;
        const handleColor = '#2962FF';

        drawPositionHandle(ctx, leftX, s1.y, 'circle', handleColor, handleLineWidth, rawItem.locked);
        drawPositionHandle(ctx, leftX, s2.y, 'square', handleColor, handleLineWidth, rawItem.locked);
        drawPositionHandle(ctx, leftX, s3.y, 'square', handleColor, handleLineWidth, rawItem.locked);
        drawPositionHandle(ctx, boxRightX, s1.y, 'square', handleColor, handleLineWidth, rawItem.locked);
      }

      // 5. Stats pills (on hover/select OR Always show stats)
      if (showStats) {
        const fmtAmt = (val: number) => parseFloat(val.toFixed(2)).toString();
        const fmtPips = (val: number) => parseFloat(val.toFixed(1)).toString();
        const rrStr =
          sim.metrics.rrRatio !== null ? sim.metrics.rrRatio.toFixed(2) : '—';
        const pnlPrefix =
          sim.triggered && (sim.outcome === 'tp' || sim.outcome === 'sl')
            ? 'Closed PnL'
            : 'Open PnL';

        // Stop pill segments
        const slOffsets: string[] = [];
        if (statsCfg.slPriceOffset) slOffsets.push(sim.riskDist.toFixed(spec.decimals));
        if (statsCfg.slPercentOffset) slOffsets.push(`(${sim.riskPct.toFixed(3)}%)`);
        if (statsCfg.slTickOffset) slOffsets.push(fmtPips(sim.metrics.riskPips));
        const slParts: string[] = [];
        if (slOffsets.length > 0) {
          slParts.push(`${compactStats ? 'SL: ' : 'Stop: '}${slOffsets.join(' ')}`);
        }
        if (statsCfg.slAmount) {
          slParts.push(`${compactStats ? 'Amt' : 'Amount'}: ${fmtAmt(sim.stopAmount)}`);
        }
        if (statsCfg.slPl) {
          slParts.push(`${compactStats ? 'PL' : 'SL PL'}: -${fmtAmt(sim.metrics.riskDollars)}`);
        }
        const stopLines = slParts.length > 0 ? [slParts.join(', ')] : [];

        // Target pill segments
        const tpOffsets: string[] = [];
        if (statsCfg.tpPriceOffset) tpOffsets.push(sim.rewardDist.toFixed(spec.decimals));
        if (statsCfg.tpPercentOffset) tpOffsets.push(`(${sim.rewardPct.toFixed(3)}%)`);
        if (statsCfg.tpTickOffset) tpOffsets.push(fmtPips(sim.metrics.rewardPips));
        const tpParts: string[] = [];
        if (tpOffsets.length > 0) {
          tpParts.push(`${compactStats ? 'TP: ' : 'Target: '}${tpOffsets.join(' ')}`);
        }
        if (statsCfg.tpAmount) {
          tpParts.push(`${compactStats ? 'Amt' : 'Amount'}: ${fmtAmt(sim.targetAmount)}`);
        }
        if (statsCfg.tpPl) {
          tpParts.push(
            `${compactStats ? 'PL' : 'TP PL'}: +${fmtAmt(sim.metrics.rewardDollars ?? 0)}`
          );
        }
        const targetLines = tpParts.length > 0 ? [tpParts.join(', ')] : [];

        // Center pill segments
        const centerLine1Parts: string[] = [];
        if (statsCfg.openClosedPl) {
          centerLine1Parts.push(
            `${compactStats ? 'PnL' : pnlPrefix}: ${sim.pnlPriceDiff.toFixed(spec.decimals)}`
          );
        }
        if (statsCfg.qty) {
          centerLine1Parts.push(`Qty: ${sim.qtyFormatted}`);
        }
        const centerLines: string[] = [];
        if (compactStats) {
          const allCompact = [...centerLine1Parts];
          if (statsCfg.riskRewardRatio) allCompact.push(`R/R: ${rrStr}`);
          if (allCompact.length > 0) centerLines.push(allCompact.join(', '));
        } else {
          if (centerLine1Parts.length > 0) centerLines.push(centerLine1Parts.join(', '));
          if (statsCfg.riskRewardRatio) centerLines.push(`Risk/reward ratio: ${rrStr}`);
        }

        const pillFontSize = compactStats ? Math.max(10, posFontSize - 1) : posFontSize;
        const stopMetrics =
          stopLines.length > 0 ? measurePositionPill(ctx, stopLines, pillFontSize) : null;
        const targetMetrics =
          targetLines.length > 0 ? measurePositionPill(ctx, targetLines, pillFontSize) : null;
        const centerMetrics =
          centerLines.length > 0 ? measurePositionPill(ctx, centerLines, pillFontSize) : null;

        const centerX = leftX + boxW * 0.5;
        const tpOnBottom = s2.y >= s1.y;
        const slOnTop = s3.y < s1.y;

        if (stopMetrics) {
          const stopPillY = slOnTop ? s3.y - stopMetrics.height - 10 : s3.y + 10;
          drawPositionPill(
            ctx,
            centerX,
            stopPillY,
            stopLines,
            stopFillColor,
            posTextColor,
            null,
            plotWidth,
            pillFontSize
          );
        }

        const centerPillY = centerMetrics
          ? tpOnBottom
            ? s1.y + 10
            : s1.y - centerMetrics.height - 10
          : s1.y;

        if (centerMetrics) {
          const isCenterLoss =
            sim.triggered && (sim.outcome === 'sl' || sim.pnlPriceDiff < 0);
          drawPositionPill(
            ctx,
            centerX,
            centerPillY,
            centerLines,
            isCenterLoss ? stopFillColor : targetFillColor,
            posTextColor,
            'rgba(255, 255, 255, 0.85)',
            plotWidth,
            pillFontSize
          );
        }

        if (targetMetrics) {
          const targetPillY = tpOnBottom
            ? Math.max(
                s2.y + 10,
                centerMetrics ? centerPillY + centerMetrics.height + 6 : s2.y + 10
              )
            : Math.min(
                s2.y - targetMetrics.height - 10,
                centerMetrics ? centerPillY - targetMetrics.height - 6 : s2.y - targetMetrics.height - 10
              );
          drawPositionPill(
            ctx,
            centerX,
            targetPillY,
            targetLines,
            targetFillColor,
            posTextColor,
            null,
            plotWidth,
            pillFontSize
          );
        }
      }

      ctx.restore();
      continue;
    }

    ctx.restore();
  }
}
