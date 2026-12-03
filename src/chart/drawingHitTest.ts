import {
  DEFAULT_FIB_LEVELS,
  type DrawingItem,
  type DrawingPoint,
} from '../types/drawings';
import type { CandleBar } from '../types/forex';
import { logicalToX, priceToY, timeToLogical } from './chartMath';

export interface HitTestContext {
  drawings: DrawingItem[];
  selectedId: string | null;
  hoveredId?: string | null;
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
  if (ctx.drawingsHidden || ctx.drawingsLocked || ctx.candles.length === 0) {
    return null;
  }

  const candidateIds: string[] = [];
  if (ctx.selectedId) candidateIds.push(ctx.selectedId);
  if (ctx.hoveredId && ctx.hoveredId !== ctx.selectedId) {
    candidateIds.push(ctx.hoveredId);
  }
  if (candidateIds.length === 0) return null;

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

  for (const candidateId of candidateIds) {
    const item = ctx.drawings.find((d) => d.id === candidateId);
    if (!item || item.hidden || item.locked || item.points.length === 0) continue;

    if (item.type === 'horizontal') {
      const sp = project(item.points[0]);
      const hx = Math.min(ctx.plotWidth - 30, 180);
      if (sp && Math.hypot(x - hx, y - sp.y) <= hitRadius) {
        return { id: item.id, pointIndex: 0, cursor: 'default' };
      }
      continue;
    }

    if (item.type === 'vertical') {
      const sp = project(item.points[0]);
      const hy = ctx.plotHeight * 0.5;
      if (sp && Math.hypot(x - sp.x, y - hy) <= hitRadius) {
        return { id: item.id, pointIndex: 0, cursor: 'default' };
      }
      continue;
    }

    if (item.type === 'crossline' || item.type === 'horizontal_ray') {
      const sp = project(item.points[0]);
      if (sp && Math.hypot(x - sp.x, y - sp.y) <= hitRadius) {
        return { id: item.id, pointIndex: 0, cursor: 'default' };
      }
      continue;
    }

    if (item.type === 'text') {
      const sp = project(item.points[0]);
      if (sp && Math.hypot(x - (sp.x - 10), y - (sp.y - 4)) <= hitRadius) {
        return { id: item.id, pointIndex: 0, cursor: 'default' };
      }
      continue;
    }

    if (item.type === 'path') {
      for (let i = 0; i < item.points.length; i++) {
        const sp = project(item.points[i]);
        if (sp && Math.hypot(x - sp.x, y - sp.y) <= hitRadius) {
          return { id: item.id, pointIndex: i, cursor: 'default' };
        }
      }
      continue;
    }

    if (
      item.type === 'trendline' ||
      item.type === 'arrow' ||
      item.type === 'ray' ||
      item.type === 'info_line' ||
      item.type === 'trend_angle' ||
      item.type === 'extended' ||
      item.type === 'rectangle' ||
      item.type === 'fib' ||
      item.type === 'callout'
    ) {
      if (item.points.length < 2) continue;
      for (let i = 0; i < 2; i++) {
        const sp = project(item.points[i]);
        if (sp && Math.hypot(x - sp.x, y - sp.y) <= hitRadius) {
          return { id: item.id, pointIndex: i, cursor: 'default' };
        }
      }
    } else if ((item.type === 'long' || item.type === 'short') && item.points.length >= 3) {
      for (let i = 0; i < 3; i++) {
        const sp = project(item.points[i]);
        if (sp && Math.hypot(x - sp.x, y - sp.y) <= hitRadius) {
          return { id: item.id, pointIndex: i, cursor: 'default' };
        }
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

  for (let i = ctx.drawings.length - 1; i >= 0; i--) {
    const item = ctx.drawings[i];
    if (item.hidden || item.points.length === 0) continue;

    const s1 = project(item.points[0]);
    if (!s1) continue;

    if (item.type === 'horizontal') {
      if (Math.abs(y - s1.y) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'horizontal_ray') {
      if (x >= s1.x - 6 && Math.abs(y - s1.y) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'vertical') {
      if (Math.abs(x - s1.x) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'crossline') {
      if (Math.abs(x - s1.x) <= lineTol || Math.abs(y - s1.y) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'text') {
      const fontSize = item.fontSize ?? 13;
      const textLen = (item.text ?? item.name ?? 'Note').length;
      const estW = Math.max(42, textLen * (fontSize * 0.62));
      if (x >= s1.x - 14 && x <= s1.x + estW + 10 && y >= s1.y - fontSize - 6 && y <= s1.y + 8) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'brush' || item.type === 'path') {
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

    if (item.type === 'callout') {
      if (distToSegment(x, y, s1.x, s1.y, s2.x, s2.y) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      const fontSize = item.fontSize ?? 12;
      const boxW = Math.max(52, (item.text?.length ?? 6) * (fontSize * 0.62) + 20);
      const boxH = fontSize + 14;
      if (
        x >= s2.x - boxW / 2 - 4 &&
        x <= s2.x + boxW / 2 + 4 &&
        y >= s2.y - boxH / 2 - 4 &&
        y <= s2.y + boxH / 2 + 4
      ) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (
      item.type === 'trendline' ||
      item.type === 'arrow' ||
      item.type === 'ray' ||
      item.type === 'info_line' ||
      item.type === 'trend_angle' ||
      item.type === 'extended'
    ) {
      let startX = s1.x;
      let startY = s1.y;
      let endX = s2.x;
      let endY = s2.y;
      const dx = s2.x - s1.x;
      const dy = s2.y - s1.y;
      const len = Math.hypot(dx, dy);
      if (len > 0.5) {
        const ux = dx / len;
        const uy = dy / len;
        if (item.extendLeft || item.type === 'extended') {
          startX = s1.x - ux * 3200;
          startY = s1.y - uy * 3200;
        }
        if (item.extendRight || item.type === 'ray' || item.type === 'extended') {
          endX = s1.x + ux * 3200;
          endY = s1.y + uy * 3200;
        }
      }
      if (distToSegment(x, y, startX, startY, endX, endY) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'rectangle') {
      const rx = item.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const rightEdge = item.extendRight ? ctx.plotWidth : Math.max(s1.x, s2.x);
      const ry = Math.min(s1.y, s2.y);
      const rw = Math.max(4, rightEdge - rx);
      const rh = Math.max(4, Math.abs(s2.y - s1.y));
      if (x >= rx - 5 && x <= rx + rw + 5 && y >= ry - 5 && y <= ry + rh + 5) {
        return { item, cursor: 'pointer' };
      }
      continue;
    }

    if (item.type === 'fib') {
      if (distToSegment(x, y, s1.x, s1.y, s2.x, s2.y) <= lineTol) {
        return { item, cursor: 'pointer' };
      }
      const x1 = item.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const x2 = item.extendRight ? ctx.plotWidth : Math.max(s1.x, s2.x);
      const dy = s2.y - s1.y;
      const levels = (item.fibLevels ?? DEFAULT_FIB_LEVELS).filter((l) => l.enabled);
      for (const cfg of levels) {
        const ly = s1.y + dy * cfg.level;
        if (distToSegment(x, y, x1, ly, x2, ly) <= lineTol) {
          return { item, cursor: 'pointer' };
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
        return { item, cursor: 'pointer' };
      }
    }
  }

  return null;
}
