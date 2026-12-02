import type { DrawingItem, DrawingPoint } from '../types/drawings';
import type { CandleBar } from '../types/forex';
import { logicalToX, priceToY, timeToLogical } from './chartMath';

export interface HitTestContext {
  drawings: DrawingItem[];
  selectedId: string | null;
  drawingsHidden: boolean;
  drawingsLocked: boolean;
  candles: CandleBar[];
  tfSeconds: number;
  plotWidth: number;
  plotHeight: number;
  barSpacing: number;
  rightOffset: number;
  priceMin: number;
  priceMax: number;
  projectPoint?: (pt: DrawingPoint) => { x: number; y: number } | null;
}

export interface AnchorHitResult {
  id: string;
  pointIndex: number;
  cursor: string;
}

export interface DrawingHitResult {
  item: DrawingItem;
  cursor: string;
}

function projectPoint(
  pt: DrawingPoint,
  candles: CandleBar[],
  tfSeconds: number,
  plotWidth: number,
  plotHeight: number,
  barSpacing: number,
  rightOffset: number,
  priceMin: number,
  priceMax: number
): { x: number; y: number } | null {
  const logical = timeToLogical(candles, pt.time, tfSeconds);
  if (logical === null) return null;
  const x = logicalToX(logical, candles.length, plotWidth, barSpacing, rightOffset);
  const y = priceToY(pt.price, priceMin, priceMax, plotHeight);
  return { x, y };
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function hitTestAnchorHandles(
  x: number,
  y: number,
  ctx: HitTestContext
): AnchorHitResult | null {
  if (ctx.drawingsHidden || ctx.drawingsLocked || !ctx.selectedId || ctx.candles.length === 0) {
    return null;
  }
  const item = ctx.drawings.find((d) => d.id === ctx.selectedId);
  if (!item || item.points.length === 0) return null;

  const project =
    ctx.projectPoint ??
    ((pt: DrawingPoint) =>
      projectPoint(
        pt,
        ctx.candles,
        ctx.tfSeconds,
        ctx.plotWidth,
        ctx.plotHeight,
        ctx.barSpacing,
        ctx.rightOffset,
        ctx.priceMin,
        ctx.priceMax
      ));

  const hitRadius = 8;

  if (
    item.type === 'trendline' ||
    item.type === 'arrow' ||
    item.type === 'ray' ||
    item.type === 'rectangle' ||
    item.type === 'fib'
  ) {
    if (item.points.length < 2) return null;
    const cursor = item.type === 'rectangle' ? 'nwse-resize' : 'grab';
    for (let i = 0; i < 2; i++) {
      const sp = project(item.points[i]);
      if (sp && Math.hypot(x - sp.x, y - sp.y) <= hitRadius) {
        return { id: item.id, pointIndex: i, cursor };
      }
    }
  } else if ((item.type === 'long' || item.type === 'short') && item.points.length >= 3) {
    for (let i = 0; i < 3; i++) {
      const sp = project(item.points[i]);
      if (sp && Math.hypot(x - sp.x, y - sp.y) <= hitRadius) {
        return { id: item.id, pointIndex: i, cursor: 'grab' };
      }
    }
  }

  return null;
}

export function hitTestDrawings(
  x: number,
  y: number,
  ctx: HitTestContext
): DrawingHitResult | null {
  if (ctx.drawingsHidden || ctx.drawings.length === 0 || ctx.candles.length === 0) {
    return null;
  }

  const project =
    ctx.projectPoint ??
    ((pt: DrawingPoint) =>
      projectPoint(
        pt,
        ctx.candles,
        ctx.tfSeconds,
        ctx.plotWidth,
        ctx.plotHeight,
        ctx.barSpacing,
        ctx.rightOffset,
        ctx.priceMin,
        ctx.priceMax
      ));

  const lineTol = 7;

  // Iterate top-most drawings first
  for (let i = ctx.drawings.length - 1; i >= 0; i--) {
    const item = ctx.drawings[i];
    if (item.points.length === 0) continue;

    const s1 = project(item.points[0]);
    if (!s1) continue;

    if (item.type === 'horizontal') {
      if (Math.abs(y - s1.y) <= lineTol) {
        return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'ns-resize' };
      }
      continue;
    }

    if (item.type === 'text') {
      const estW = Math.max(36, (item.text?.length ?? 4) * 8);
      if (x >= s1.x - 10 && x <= s1.x + estW + 6 && y >= s1.y - 16 && y <= s1.y + 6) {
        return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'move' };
      }
      continue;
    }

    if (item.type === 'brush') {
      let prev: { x: number; y: number } | null = null;
      for (const p of item.points) {
        const sp = project(p);
        if (!sp) continue;
        if (prev && distToSegment(x, y, prev.x, prev.y, sp.x, sp.y) <= lineTol) {
          return { item, cursor: 'pointer' };
        }
        prev = sp;
      }
      continue;
    }

    if (item.points.length < 2) continue;
    const s2 = project(item.points[1]);
    if (!s2) continue;

    if (item.type === 'trendline' || item.type === 'arrow' || item.type === 'ray') {
      let endX = s2.x;
      let endY = s2.y;
      if (item.type === 'ray') {
        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.5) {
          endX = s1.x + (dx / len) * 3000;
          endY = s1.y + (dy / len) * 3000;
        }
      }
      if (distToSegment(x, y, s1.x, s1.y, endX, endY) <= lineTol) {
        return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'move' };
      }
      continue;
    }

    if (item.type === 'rectangle') {
      const rx = Math.min(s1.x, s2.x);
      const ry = Math.min(s1.y, s2.y);
      const rw = Math.max(4, Math.abs(s2.x - s1.x));
      const rh = Math.max(4, Math.abs(s2.y - s1.y));
      if (x >= rx - 5 && x <= rx + rw + 5 && y >= ry - 5 && y <= ry + rh + 5) {
        return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'move' };
      }
      continue;
    }

    if (item.type === 'fib') {
      if (distToSegment(x, y, s1.x, s1.y, s2.x, s2.y) <= lineTol) {
        return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'move' };
      }
      const x1 = Math.min(s1.x, s2.x);
      const x2 = Math.max(s1.x, s2.x);
      const dy = s2.y - s1.y;
      const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      for (const lvl of levels) {
        const ly = s1.y + dy * lvl;
        if (distToSegment(x, y, x1, ly, x2, ly) <= lineTol) {
          return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'move' };
        }
      }
      continue;
    }

    if ((item.type === 'long' || item.type === 'short') && item.points.length >= 3) {
      const s3 = project(item.points[2]);
      if (!s3) continue;
      const leftX = Math.min(s1.x, s2.x);
      const rightX = Math.max(s1.x, s2.x);
      const boxW = Math.max(40, rightX - leftX);
      const topY = Math.min(s1.y, s2.y, s3.y);
      const botY = Math.max(s1.y, s2.y, s3.y);
      if (x >= leftX - 4 && x <= leftX + boxW + 4 && y >= topY - 4 && y <= botY + 4) {
        return { item, cursor: ctx.drawingsLocked ? 'pointer' : 'move' };
      }
    }
  }

  return null;
}
