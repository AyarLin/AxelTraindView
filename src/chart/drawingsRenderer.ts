import {
  DEFAULT_FIB_LEVELS,
  type DrawingItem,
  type DrawingLineStyle,
  type DrawingPoint,
} from '../types/drawings';
import type { CandleBar, InstrumentSpec } from '../types/forex';
import { computePositionMetrics } from '../utils/drawingUtils';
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

      const leftX = Math.min(s1.x, s2.x);
      const rightX = Math.max(s1.x, s2.x);
      const boxW = Math.max(40, rightX - leftX);
      const metrics = computePositionMetrics(rawItem, spec);
      const rr = metrics?.rrRatio !== null && metrics?.rrRatio !== undefined
        ? metrics.rrRatio.toFixed(2)
        : '—';
      const tpPips = metrics ? metrics.rewardPips.toFixed(1) : '0.0';
      const slPips = metrics ? metrics.riskPips.toFixed(1) : '0.0';

      ctx.setLineDash([]);

      const tpY = Math.min(s1.y, s2.y);
      const tpH = Math.abs(s2.y - s1.y);
      ctx.fillStyle = '#089981';
      ctx.globalAlpha = 0.18 * baseAlpha;
      ctx.fillRect(leftX, tpY, boxW, tpH);
      ctx.globalAlpha = baseAlpha;
      ctx.strokeStyle = '#089981';
      ctx.lineWidth = 1;
      ctx.strokeRect(leftX, tpY, boxW, tpH);

      const slY = Math.min(s1.y, s3.y);
      const slH = Math.abs(s3.y - s1.y);
      ctx.fillStyle = '#F23645';
      ctx.globalAlpha = 0.18 * baseAlpha;
      ctx.fillRect(leftX, slY, boxW, slH);
      ctx.globalAlpha = baseAlpha;
      ctx.strokeStyle = '#F23645';
      ctx.lineWidth = 1;
      ctx.strokeRect(leftX, slY, boxW, slH);

      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(leftX, s1.y);
      ctx.lineTo(leftX + boxW, s1.y);
      ctx.stroke();

      const lotText =
        metrics?.lotSize !== null && metrics?.lotSize !== undefined
          ? ` · ${metrics.lotSize.toFixed(2)}L`
          : '';
      const badgeLabel = `${rawItem.type === 'long' ? 'L' : 'S'} R:R ${rr} (${tpPips}/${slPips}p)${lotText}`;

      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      const badgeW = Math.max(118, ctx.measureText(badgeLabel).width + 14);

      ctx.fillStyle = 'rgba(17, 22, 32, 0.92)';
      ctx.strokeStyle = '#2B3548';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(leftX + 6, s1.y - 10, badgeW, 19, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E6ECF5';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(badgeLabel, leftX + 12, s1.y + 3);

      if (showHandles) {
        const handleRightX = Math.max(s2.x, leftX + boxW);
        drawAnchorHandle(ctx, s1.x, s1.y, '#E6ECF5', rawItem.locked);
        drawAnchorHandle(ctx, handleRightX, s2.y, '#089981', rawItem.locked);
        drawAnchorHandle(ctx, handleRightX, s3.y, '#F23645', rawItem.locked);
      }
      ctx.restore();
      continue;
    }

    ctx.restore();
  }
}
