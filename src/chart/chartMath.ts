import type { CandleBar } from '../types/forex';

export const PRICE_AXIS_WIDTH = 74;
export const TIME_AXIS_HEIGHT = 26;

export interface ChartViewportState {
  barSpacing: number;
  rightOffset: number;
  autoScale: boolean;
  manualPriceMin: number;
  manualPriceMax: number;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function findNearestCandleIndex(candles: CandleBar[], time: number): number {
  if (candles.length === 0) return -1;
  let lo = 0;
  let hi = candles.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time === time) return mid;
    if (candles[mid].time < time) lo = mid + 1;
    else hi = mid - 1;
  }
  if (lo >= candles.length) return candles.length - 1;
  if (lo <= 0) return 0;
  return Math.abs(candles[lo].time - time) < Math.abs(candles[lo - 1].time - time) ? lo : lo - 1;
}

export function timeToLogical(
  candles: CandleBar[],
  time: number,
  tfSeconds: number
): number | null {
  if (candles.length === 0) return null;
  const first = candles[0];
  const last = candles[candles.length - 1];
  const lastIdx = candles.length - 1;

  if (time <= first.time) {
    return (time - first.time) / tfSeconds;
  }
  if (time >= last.time) {
    return lastIdx + (time - last.time) / tfSeconds;
  }

  let lo = 0;
  let hi = lastIdx;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time === time) return mid;
    if (candles[mid].time < time) lo = mid + 1;
    else hi = mid - 1;
  }
  const leftIdx = Math.max(0, lo - 1);
  const rightIdx = Math.min(lastIdx, lo);
  const t1 = candles[leftIdx].time;
  const t2 = candles[rightIdx].time;
  if (t2 === t1) return leftIdx;
  return leftIdx + (time - t1) / (t2 - t1);
}

export function logicalToTime(
  candles: CandleBar[],
  logical: number,
  tfSeconds: number
): number | null {
  if (candles.length === 0) return null;
  const lastIdx = candles.length - 1;
  if (logical < 0) {
    return Math.round(candles[0].time + logical * tfSeconds);
  }
  if (logical > lastIdx) {
    return Math.round(candles[lastIdx].time + (logical - lastIdx) * tfSeconds);
  }
  const idx = Math.max(0, Math.min(lastIdx, Math.round(logical)));
  return candles[idx].time;
}

export function logicalToX(
  logical: number,
  candleCount: number,
  plotWidth: number,
  barSpacing: number,
  rightOffset: number
): number {
  const lastIdx = Math.max(0, candleCount - 1);
  const lastCandleX = plotWidth - rightOffset * barSpacing;
  return lastCandleX - (lastIdx - logical) * barSpacing;
}

export function xToLogical(
  x: number,
  candleCount: number,
  plotWidth: number,
  barSpacing: number,
  rightOffset: number
): number {
  const lastIdx = Math.max(0, candleCount - 1);
  const lastCandleX = plotWidth - rightOffset * barSpacing;
  return lastIdx - (lastCandleX - x) / barSpacing;
}

export function priceToY(
  price: number,
  priceMin: number,
  priceMax: number,
  plotHeight: number
): number {
  const span = priceMax - priceMin;
  if (span <= 0) return plotHeight / 2;
  return plotHeight * (1 - (price - priceMin) / span);
}

export function yToPrice(
  y: number,
  priceMin: number,
  priceMax: number,
  plotHeight: number
): number {
  if (plotHeight <= 0) return priceMin;
  return priceMin + (1 - y / plotHeight) * (priceMax - priceMin);
}

export function computeVisiblePriceRange(
  candles: CandleBar[],
  firstVisibleIdx: number,
  lastVisibleIdx: number,
  minMove: number,
  topMarginPercent = 10,
  bottomMarginPercent = 20
): { priceMin: number; priceMax: number } {
  if (candles.length === 0) {
    return { priceMin: 0, priceMax: 1 };
  }
  const start = Math.max(0, Math.floor(firstVisibleIdx));
  const end = Math.min(candles.length - 1, Math.ceil(lastVisibleIdx));
  let low = Infinity;
  let high = -Infinity;
  for (let i = start; i <= end; i++) {
    if (candles[i].low < low) low = candles[i].low;
    if (candles[i].high > high) high = candles[i].high;
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    const fallback = candles[candles.length - 1];
    low = fallback.low;
    high = fallback.high;
  }
  let span = high - low;
  if (span < minMove * 20) {
    span = minMove * 20;
    const mid = (high + low) / 2;
    low = mid - span / 2;
    high = mid + span / 2;
  }
  const topFrac = clamp(topMarginPercent, 0, 40) / 100;
  const bottomFrac = clamp(bottomMarginPercent, 0, 40) / 100;
  const availFrac = Math.max(0.15, 1 - topFrac - bottomFrac);
  const totalSpan = span / availFrac;
  const priceMax = high + totalSpan * topFrac;
  const priceMin = low - totalSpan * bottomFrac;
  return { priceMin, priceMax };
}

export function computeNicePriceTicks(
  priceMin: number,
  priceMax: number,
  plotHeight: number,
  minMove: number
): number[] {
  const span = priceMax - priceMin;
  if (span <= 0 || plotHeight <= 0) return [];
  const targetTickCount = Math.max(3, Math.floor(plotHeight / 52));
  const rawStep = span / targetTickCount;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceFactor = 1;
  if (normalized > 5) niceFactor = 10;
  else if (normalized > 2.5) niceFactor = 5;
  else if (normalized > 2) niceFactor = 2.5;
  else if (normalized > 1) niceFactor = 2;

  const step = Math.max(minMove, niceFactor * magnitude);
  const firstTick = Math.ceil(priceMin / step) * step;
  const ticks: number[] = [];
  for (let p = firstTick; p <= priceMax; p += step) {
    ticks.push(Number(p.toFixed(10)));
    if (ticks.length > 40) break;
  }
  return ticks;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatAxisTimeLabel(
  epochSeconds: number,
  tfSeconds: number,
  showDate: boolean,
  timezone: 'UTC' | 'local' = 'UTC'
): string {
  const d = new Date(epochSeconds * 1000);
  const useLocal = timezone === 'local';
  const hh = String(useLocal ? d.getHours() : d.getUTCHours()).padStart(2, '0');
  const mm = String(useLocal ? d.getMinutes() : d.getUTCMinutes()).padStart(2, '0');
  const day = useLocal ? d.getDate() : d.getUTCDate();
  const monIdx = useLocal ? d.getMonth() : d.getUTCMonth();
  const year = useLocal ? d.getFullYear() : d.getUTCFullYear();
  const mon = MONTHS[monIdx];

  if (tfSeconds >= 86400) {
    if (monIdx === 0 && day <= 7) {
      return `${year}`;
    }
    return `${day} ${mon}`;
  }

  if (showDate) {
    return `${day} ${mon}`;
  }
  return `${hh}:${mm}`;
}

export function formatCrosshairTimeLabel(
  epochSeconds: number,
  tfSeconds: number,
  timezone: 'UTC' | 'local' = 'UTC'
): string {
  const d = new Date(epochSeconds * 1000);
  const useLocal = timezone === 'local';
  const day = String(useLocal ? d.getDate() : d.getUTCDate()).padStart(2, '0');
  const mon = MONTHS[useLocal ? d.getMonth() : d.getUTCMonth()];
  const yr = String(useLocal ? d.getFullYear() : d.getUTCFullYear()).slice(-2);
  if (tfSeconds >= 86400) {
    return `${day} ${mon} '${yr}`;
  }
  const hh = String(useLocal ? d.getHours() : d.getUTCHours()).padStart(2, '0');
  const mm = String(useLocal ? d.getMinutes() : d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon} ${hh}:${mm}`;
}
