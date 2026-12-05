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
  selectedIds?: string[];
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

export interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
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

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-9) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function rectsOverlap(
  ax1: number,
  ay1: number,
  ax2: number,
  ay2: number,
  bx1: number,
  by1: number,
  bx2: number,
  by2: number
): boolean {
  return !(ax2 < bx1 || ax1 > bx2 || ay2 < by1 || ay1 > by2);
}

export function hitTestAnchorHandles(
  x: number,
  y: number,
  ctx: HitTestContext
): AnchorHitResult | null {
  if (ctx.drawingsHidden || ctx.drawingsLocked || ctx.candles.length === 0) {
    return null;
  }

  const candidateSet = new Set<string>();
  if (ctx.selectedId) candidateSet.add(ctx.selectedId);
  if (ctx.selectedIds) {
    for (const id of ctx.selectedIds) candidateSet.add(id);
  }
  if (ctx.hoveredId) candidateSet.add(ctx.hoveredId);
  if (candidateSet.size === 0) return null;
  const candidateIds = Array.from(candidateSet);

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

    if (item.type === 'rectangle') {
      if (item.points.length < 2) continue;
      const s1 = project(item.points[0]);
      const s2 = project(item.points[1]);
      if (!s1 || !s2) continue;
      const spanW = Math.abs(s2.x - s1.x);
      const spanH = Math.abs(s2.y - s1.y);
      const midX = (s1.x + s2.x) * 0.5;
      const midY = (s1.y + s2.y) * 0.5;
      const handles = [
        { x: s1.x, y: s1.y, pointIndex: 0 },
        { x: s2.x, y: s2.y, pointIndex: 1 },
        { x: s2.x, y: s1.y, pointIndex: 2 },
        { x: s1.x, y: s2.y, pointIndex: 3 },
      ];
      if (spanW >= 18) {
        handles.push({ x: midX, y: s1.y, pointIndex: 4 });
        handles.push({ x: midX, y: s2.y, pointIndex: 6 });
      }
      if (spanH >= 18) {
        handles.push({ x: s2.x, y: midY, pointIndex: 5 });
        handles.push({ x: s1.x, y: midY, pointIndex: 7 });
      }
      for (const h of handles) {
        if (Math.hypot(x - h.x, y - h.y) <= hitRadius) {
          return { id: item.id, pointIndex: h.pointIndex, cursor: 'default' };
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
      const s1 = project(item.points[0]);
      const s2 = project(item.points[1]);
      const s3 = project(item.points[2]);
      if (s1 && s2 && s3) {
        const leftX = Math.min(s1.x, s2.x);
        const rightX = Math.max(s1.x, s2.x);
        const boxW = Math.max(6, rightX - leftX);
        const boxRightX = leftX + boxW;

        if (Math.hypot(x - leftX, y - s2.y) <= hitRadius) {
          return { id: item.id, pointIndex: 1, cursor: 'ns-resize' };
        }
        if (Math.hypot(x - leftX, y - s3.y) <= hitRadius) {
          return { id: item.id, pointIndex: 2, cursor: 'ns-resize' };
        }
        const d0 = Math.hypot(x - leftX, y - s1.y);
        const d3 = Math.hypot(x - boxRightX, y - s1.y);
        if (d0 <= hitRadius || d3 <= hitRadius) {
          if (d3 < d0) {
            return { id: item.id, pointIndex: 3, cursor: 'ew-resize' };
          }
          return { id: item.id, pointIndex: 0, cursor: 'default' };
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
      if (len > 1e-6) {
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
      if (
        item.fibShowTrendline !== false &&
        distToSegment(x, y, s1.x, s1.y, s2.x, s2.y) <= lineTol
      ) {
        return { item, cursor: 'pointer' };
      }
      const x1 = item.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const x2 = item.extendRight ? ctx.plotWidth : Math.max(s1.x, s2.x, x1 + 36);
      const zeroY = item.fibReverse ? s1.y : s2.y;
      const oneY = item.fibReverse ? s2.y : s1.y;
      const dy = oneY - zeroY;
      const levels = (item.fibLevels ?? DEFAULT_FIB_LEVELS).filter((l) => l.enabled);
      for (const cfg of levels) {
        const ly = zeroY + dy * cfg.level;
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
      const boxW = Math.max(6, rightX - leftX);
      const topY = Math.min(s1.y, s2.y, s3.y);
      const botY = Math.max(s1.y, s2.y, s3.y);
      if (x >= leftX - 4 && x <= leftX + boxW + 4 && y >= topY - 4 && y <= botY + 4) {
        return { item, cursor: 'pointer' };
      }
    }
  }

  return null;
}

export function hitTestDrawingsInRect(
  rect: MarqueeRect,
  ctx: HitTestContext
): DrawingItem[] {
  if (ctx.drawingsHidden || ctx.drawings.length === 0 || ctx.candles.length === 0) {
    return [];
  }

  const minX = Math.min(rect.x1, rect.x2);
  const maxX = Math.max(rect.x1, rect.x2);
  const minY = Math.min(rect.y1, rect.y2);
  const maxY = Math.max(rect.y1, rect.y2);

  if (maxX - minX < 2 && maxY - minY < 2) {
    return [];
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

  const hits: DrawingItem[] = [];

  for (const item of ctx.drawings) {
    if (item.hidden || item.points.length === 0) continue;
    const s1 = project(item.points[0]);
    if (!s1) continue;

    if (item.type === 'horizontal') {
      if (s1.y >= minY && s1.y <= maxY) hits.push(item);
      continue;
    }

    if (item.type === 'horizontal_ray') {
      if (s1.y >= minY && s1.y <= maxY && maxX >= s1.x) hits.push(item);
      continue;
    }

    if (item.type === 'vertical') {
      if (s1.x >= minX && s1.x <= maxX) hits.push(item);
      continue;
    }

    if (item.type === 'crossline') {
      if ((s1.x >= minX && s1.x <= maxX) || (s1.y >= minY && s1.y <= maxY)) {
        hits.push(item);
      }
      continue;
    }

    if (item.type === 'text') {
      const fontSize = item.fontSize ?? 13;
      const textLen = (item.text ?? item.name ?? 'Note').length;
      const estW = Math.max(42, textLen * (fontSize * 0.62));
      if (rectsOverlap(s1.x - 14, s1.y - fontSize - 6, s1.x + estW + 10, s1.y + 8, minX, minY, maxX, maxY)) {
        hits.push(item);
      }
      continue;
    }

    if (item.type === 'brush' || item.type === 'path') {
      let prev: { x: number; y: number } | null = null;
      let matched = false;
      for (const p of item.points) {
        const sp = project(p);
        if (!sp) continue;
        if (sp.x >= minX && sp.x <= maxX && sp.y >= minY && sp.y <= maxY) {
          matched = true;
          break;
        }
        if (prev && segmentIntersectsRect(prev.x, prev.y, sp.x, sp.y, minX, minY, maxX, maxY)) {
          matched = true;
          break;
        }
        prev = sp;
      }
      if (matched) hits.push(item);
      continue;
    }

    if (item.points.length < 2) continue;
    const s2 = project(item.points[1]);
    if (!s2) continue;

    if (item.type === 'callout') {
      const fontSize = item.fontSize ?? 12;
      const boxW = Math.max(52, (item.text?.length ?? 6) * (fontSize * 0.62) + 20);
      const boxH = fontSize + 14;
      if (
        segmentIntersectsRect(s1.x, s1.y, s2.x, s2.y, minX, minY, maxX, maxY) ||
        rectsOverlap(
          s2.x - boxW / 2,
          s2.y - boxH / 2,
          s2.x + boxW / 2,
          s2.y + boxH / 2,
          minX,
          minY,
          maxX,
          maxY
        )
      ) {
        hits.push(item);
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
      if (len > 1e-6) {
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
      if (segmentIntersectsRect(startX, startY, endX, endY, minX, minY, maxX, maxY)) {
        hits.push(item);
      }
      continue;
    }

    if (item.type === 'rectangle') {
      const rx1 = item.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const rx2 = item.extendRight ? ctx.plotWidth : Math.max(s1.x, s2.x);
      const ry1 = Math.min(s1.y, s2.y);
      const ry2 = Math.max(s1.y, s2.y);
      if (rectsOverlap(rx1, ry1, rx2, ry2, minX, minY, maxX, maxY)) {
        hits.push(item);
      }
      continue;
    }

    if (item.type === 'fib') {
      if (
        item.fibShowTrendline !== false &&
        segmentIntersectsRect(s1.x, s1.y, s2.x, s2.y, minX, minY, maxX, maxY)
      ) {
        hits.push(item);
        continue;
      }
      const x1 = item.extendLeft ? 0 : Math.min(s1.x, s2.x);
      const x2 = item.extendRight ? ctx.plotWidth : Math.max(s1.x, s2.x, x1 + 36);
      const zeroY = item.fibReverse ? s1.y : s2.y;
      const oneY = item.fibReverse ? s2.y : s1.y;
      const dy = oneY - zeroY;
      const levels = (item.fibLevels ?? DEFAULT_FIB_LEVELS).filter((l) => l.enabled);
      for (const cfg of levels) {
        const ly = zeroY + dy * cfg.level;
        if (segmentIntersectsRect(x1, ly, x2, ly, minX, minY, maxX, maxY)) {
          hits.push(item);
          break;
        }
      }
      continue;
    }

    if ((item.type === 'long' || item.type === 'short') && item.points.length >= 3) {
      const s3 = project(item.points[2]);
      if (!s3) continue;
      const leftX = Math.min(s1.x, s2.x);
      const rightX = Math.max(s1.x, s2.x);
      const boxW = Math.max(6, rightX - leftX);
      const topY = Math.min(s1.y, s2.y, s3.y);
      const botY = Math.max(s1.y, s2.y, s3.y);
      if (rectsOverlap(leftX, topY, leftX + boxW, botY, minX, minY, maxX, maxY)) {
        hits.push(item);
      }
    }
  }

  return hits;
}
