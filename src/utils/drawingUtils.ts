import {
  DEFAULT_FAVORITE_TOOLS,
  DEFAULT_POSITION_CALC,
  type DrawableType,
  type DrawingItem,
  type DrawingToolType,
  type ToolStylePreset,
  type ToolStylePresetsMap,
} from '../types/drawings';
import { timeToLogical } from '../chart/chartMath';
import {
  TIMEFRAMES,
  type CandleBar,
  type InstrumentId,
  type InstrumentSpec,
  type TimeframeId,
} from '../types/forex';
import type { DrawingPoint } from '../types/drawings';

const FAVORITES_KEY = 'vantagefx:favorite-tools:v1';
const TOOL_PRESETS_KEY = 'vantagefx:tool-style-presets:v1';
const LEGACY_MIGRATED_PREFIX = 'vantagefx:drawings-migrated:v1:';

export function getInstrumentDrawingsKey(instrument: InstrumentId): string {
  return `vantagefx:drawings:${instrument}`;
}

export function loadInstrumentDrawings(instrument: InstrumentId): DrawingItem[] {
  const key = getInstrumentDrawingsKey(instrument);
  const migratedFlag = `${LEGACY_MIGRATED_PREFIX}${instrument}`;
  try {
    const raw = window.localStorage.getItem(key);
    let items: DrawingItem[] = raw ? (JSON.parse(raw) as DrawingItem[]) : [];
    if (!Array.isArray(items)) items = [];

    // Migrate legacy per-timeframe drawings once into symbol-wide storage
    if (!window.localStorage.getItem(migratedFlag)) {
      const seenIds = new Set(items.map((d) => d.id));
      for (const tf of TIMEFRAMES) {
        const legacyRaw = window.localStorage.getItem(`vantagefx:drawings:${instrument}:${tf.id}`);
        if (!legacyRaw) continue;
        try {
          const legacyItems = JSON.parse(legacyRaw) as DrawingItem[];
          if (Array.isArray(legacyItems)) {
            for (const item of legacyItems) {
              if (item && item.id && !seenIds.has(item.id)) {
                seenIds.add(item.id);
                items.push(item);
              }
            }
          }
        } catch {
          // Ignore malformed legacy entry
        }
      }
      window.localStorage.setItem(migratedFlag, '1');
      if (items.length > 0) {
        window.localStorage.setItem(key, JSON.stringify(items));
      }
    }

    return items;
  } catch {
    return [];
  }
}

export function saveInstrumentDrawings(
  instrument: InstrumentId,
  drawings: DrawingItem[]
): void {
  try {
    window.localStorage.setItem(getInstrumentDrawingsKey(instrument), JSON.stringify(drawings));
  } catch {
    // Ignore storage error
  }
}

export function loadFavoriteTools(): DrawingToolType[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DrawingToolType[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage error
  }
  return [...DEFAULT_FAVORITE_TOOLS];
}

export function saveFavoriteTools(tools: DrawingToolType[]): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(tools));
  } catch {
    // Ignore storage error
  }
}

export const DEFAULT_TOOL_STYLE: ToolStylePreset = {
  color: '#E6ECF5',
  lineWidth: 2,
};

const STYLE_KEYS: readonly (keyof ToolStylePreset)[] = [
  'color',
  'lineWidth',
  'lineStyle',
  'opacity',
  'extendLeft',
  'extendRight',
  'showMidline',
  'fillOpacity',
  'fibLevels',
  'fibShowBg',
  'fibShowTrendline',
  'fibReverse',
  'fibShowPrices',
  'fibShowLevels',
  'fibLevelsMode',
  'fibLabelsAlignH',
  'fibLabelsAlignV',
  'fibShowText',
  'fibTextAlignH',
  'fibTextAlignV',
  'fibFontSize',
  'fontSize',
  'showBackground',
  'positionCalc',
  'posLineColor',
  'posLineOpacity',
  'posStopColor',
  'posStopOpacity',
  'posTargetColor',
  'posTargetOpacity',
  'posTextColor',
  'posFontSize',
  'posShowPriceLabels',
  'posStatsVisibility',
  'posCompactStats',
  'posAlwaysShowStats',
];

export function getDefaultToolStyle(type: DrawableType): ToolStylePreset {
  if (type === 'callout') {
    return { color: '#E6ECF5', lineWidth: 2, showBackground: true };
  }
  return { color: '#E6ECF5', lineWidth: 2 };
}

export function cloneToolStyle(style: ToolStylePreset): ToolStylePreset {
  return {
    ...style,
    fibLevels: style.fibLevels ? style.fibLevels.map((l) => ({ ...l })) : undefined,
    positionCalc: style.positionCalc ? { ...style.positionCalc } : undefined,
    posStatsVisibility: style.posStatsVisibility
      ? { ...style.posStatsVisibility }
      : undefined,
  };
}

export function getToolStylePreset(
  map: ToolStylePresetsMap,
  type: DrawableType
): ToolStylePreset {
  const base = getDefaultToolStyle(type);
  const stored = map[type];
  if (!stored) return base;
  return cloneToolStyle({ ...base, ...stored });
}

export function extractStylePatch(
  patch: Partial<DrawingItem>
): Partial<ToolStylePreset> | null {
  let hasAny = false;
  const out: Partial<ToolStylePreset> = {};
  for (const key of STYLE_KEYS) {
    if (key in patch) {
      hasAny = true;
      if (key === 'fibLevels') {
        out.fibLevels = patch.fibLevels?.map((l) => ({ ...l }));
      } else if (key === 'positionCalc') {
        out.positionCalc = patch.positionCalc ? { ...patch.positionCalc } : undefined;
      } else if (key === 'posStatsVisibility') {
        out.posStatsVisibility = patch.posStatsVisibility
          ? { ...patch.posStatsVisibility }
          : undefined;
      } else {
        (out as Record<string, unknown>)[key] = patch[key];
      }
    }
  }
  return hasAny ? out : null;
}

export function extractToolStyleFromItem(item: DrawingItem): ToolStylePreset {
  return cloneToolStyle({
    color: item.color,
    lineWidth: item.lineWidth,
    lineStyle: item.lineStyle,
    opacity: item.opacity,
    extendLeft: item.extendLeft,
    extendRight: item.extendRight,
    showMidline: item.showMidline,
    fillOpacity: item.fillOpacity,
    fibLevels: item.fibLevels,
    fibShowBg: item.fibShowBg,
    fibShowTrendline: item.fibShowTrendline,
    fibReverse: item.fibReverse,
    fibShowPrices: item.fibShowPrices,
    fibShowLevels: item.fibShowLevels,
    fibLevelsMode: item.fibLevelsMode,
    fibLabelsAlignH: item.fibLabelsAlignH,
    fibLabelsAlignV: item.fibLabelsAlignV,
    fibShowText: item.fibShowText,
    fibTextAlignH: item.fibTextAlignH,
    fibTextAlignV: item.fibTextAlignV,
    fibFontSize: item.fibFontSize,
    fontSize: item.fontSize,
    showBackground: item.showBackground,
    positionCalc: item.positionCalc,
    posLineColor: item.posLineColor,
    posLineOpacity: item.posLineOpacity,
    posStopColor: item.posStopColor,
    posStopOpacity: item.posStopOpacity,
    posTargetColor: item.posTargetColor,
    posTargetOpacity: item.posTargetOpacity,
    posTextColor: item.posTextColor,
    posFontSize: item.posFontSize,
    posShowPriceLabels: item.posShowPriceLabels,
    posStatsVisibility: item.posStatsVisibility,
    posCompactStats: item.posCompactStats,
    posAlwaysShowStats: item.posAlwaysShowStats,
  });
}

export function loadToolStylePresets(): ToolStylePresetsMap {
  try {
    const raw = window.localStorage.getItem(TOOL_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ToolStylePresetsMap;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage error
  }
  return {};
}

export function saveToolStylePresets(map: ToolStylePresetsMap): void {
  try {
    window.localStorage.setItem(TOOL_PRESETS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage error
  }
}

export interface PositionMetrics {
  rewardPips: number;
  riskPips: number;
  rrRatio: number | null;
  riskDollars: number;
  rewardDollars: number | null;
  lotSize: number | null;
}

export function computePositionMetrics(
  item: DrawingItem,
  spec: InstrumentSpec
): PositionMetrics | null {
  if ((item.type !== 'long' && item.type !== 'short') || item.points.length < 3) {
    return null;
  }
  const entry = item.points[0].price;
  const tp = item.points[1].price;
  const sl = item.points[2].price;

  const rewardDist = Math.abs(tp - entry);
  const riskDist = Math.abs(entry - sl);
  const rewardPips = rewardDist * spec.pipScale;
  const riskPips = riskDist * spec.pipScale;
  const rrRatio = riskDist > 0 ? rewardDist / riskDist : null;

  const calc = { ...DEFAULT_POSITION_CALC, ...(item.positionCalc ?? {}) };
  const riskDollars =
    calc.riskMode === 'amount'
      ? Math.max(0, calc.riskAmount)
      : Math.max(0, (calc.accountBalance * calc.riskPercent) / 100);

  let pipValuePerStandardLot = 10; // EUR_USD, GBP_USD, XAU_USD (100oz * $0.10 = $10/pip)
  if (spec.id === 'USD_JPY' && entry > 0) {
    pipValuePerStandardLot = 1000 / entry;
  }

  const unitsPerStandardLot = spec.id === 'XAU_USD' ? 100 : 100000;
  let lotSize: number | null = null;
  if (riskPips > 0 && pipValuePerStandardLot > 0 && riskDollars > 0) {
    lotSize = riskDollars / (riskPips * pipValuePerStandardLot);
    const lev = calc.leverage ?? 10000;
    if (lev > 0 && calc.accountBalance > 0 && entry > 0) {
      const unitNotional = spec.id === 'USD_JPY' ? 1 : entry;
      const maxUnits = (calc.accountBalance * lev) / unitNotional;
      lotSize = Math.min(lotSize, maxUnits / unitsPerStandardLot);
    }
  }

  const rewardDollars = rrRatio !== null ? riskDollars * rrRatio : null;

  return {
    rewardPips,
    riskPips,
    rrRatio,
    riskDollars,
    rewardDollars,
    lotSize,
  };
}

export interface PositionSimulationResult {
  triggered: boolean;
  outcome: 'none' | 'open' | 'tp' | 'sl';
  entryHitTime: number | null;
  exitTime: number | null;
  exitPrice: number | null;
  pnlPriceDiff: number;
  qty: number | null;
  qtyFormatted: string;
  stopAmount: number;
  targetAmount: number;
  riskDist: number;
  rewardDist: number;
  riskPct: number;
  rewardPct: number;
  metrics: PositionMetrics;
}

export function simulatePositionTrade(
  item: DrawingItem,
  points: DrawingPoint[],
  candles: CandleBar[],
  tfSeconds: number,
  spec: InstrumentSpec
): PositionSimulationResult | null {
  if ((item.type !== 'long' && item.type !== 'short') || points.length < 3) {
    return null;
  }

  const evalItem = points === item.points ? item : { ...item, points };
  const metrics = computePositionMetrics(evalItem, spec);
  if (!metrics) return null;

  const entryPrice = points[0].price;
  const tpPrice = points[1].price;
  const slPrice = points[2].price;
  const isLong = item.type === 'long';

  const rewardDist = Math.abs(tpPrice - entryPrice);
  const riskDist = Math.abs(entryPrice - slPrice);
  const riskPct = entryPrice > 0 ? (riskDist / entryPrice) * 100 : 0;
  const rewardPct = entryPrice > 0 ? (rewardDist / entryPrice) * 100 : 0;

  const calc = { ...DEFAULT_POSITION_CALC, ...(item.positionCalc ?? {}) };
  const stopAmount = Math.max(0, calc.accountBalance - metrics.riskDollars);
  const targetAmount = calc.accountBalance + (metrics.rewardDollars ?? 0);
  const unitsPerStandardLot = spec.id === 'XAU_USD' ? 100 : 100000;
  const lotMultiplier = Math.max(0.0001, calc.lotSize ?? 1);
  const qty =
    metrics.lotSize !== null
      ? (metrics.lotSize * unitsPerStandardLot) / lotMultiplier
      : null;

  const prec = calc.qtyPrecision ?? 'Default';
  let qtyFormatted = '—';
  if (qty !== null && Number.isFinite(qty)) {
    if (prec === 'Default') {
      qtyFormatted =
        lotMultiplier <= 1
          ? String(Math.round(qty))
          : parseFloat(qty.toFixed(2)).toString();
    } else {
      qtyFormatted = qty.toFixed(Number(prec));
    }
  }

  const latestClose = candles.length > 0 ? candles[candles.length - 1].close : entryPrice;
  let pnlPriceDiff = isLong ? latestClose - entryPrice : entryPrice - latestClose;
  let triggered = false;
  let outcome: 'none' | 'open' | 'tp' | 'sl' = 'none';
  let entryHitTime: number | null = null;
  let exitTime: number | null = null;
  let exitPrice: number | null = null;

  if (candles.length > 0) {
    const startTime = Math.min(points[0].time, points[1].time);
    const endTime = Math.max(points[0].time, points[1].time);
    const startLog = timeToLogical(candles, startTime, tfSeconds);
    const endLog = timeToLogical(candles, endTime, tfSeconds);

    if (
      startLog !== null &&
      endLog !== null &&
      endLog >= -0.49 &&
      startLog <= candles.length - 0.51
    ) {
      const sIdx = Math.max(0, Math.ceil(startLog - 0.49));
      const eIdx = Math.min(candles.length - 1, Math.floor(endLog + 0.49));

      let entryHitIdx = -1;
      for (let k = sIdx; k <= eIdx; k++) {
        const c = candles[k];
        const prevClose = k > sIdx ? candles[k - 1].close : null;
        const touched =
          (c.low <= entryPrice && entryPrice <= c.high) ||
          (prevClose !== null &&
            ((prevClose < entryPrice && c.open >= entryPrice) ||
              (prevClose > entryPrice && c.open <= entryPrice)));
        if (touched) {
          entryHitIdx = k;
          break;
        }
      }

      if (entryHitIdx >= 0) {
        triggered = true;
        entryHitTime = candles[entryHitIdx].time;
        outcome = 'open';
        let exitIdx = eIdx;
        let resolvedExitPrice = candles[eIdx].close;

        for (let m = entryHitIdx + 1; m <= eIdx; m++) {
          const bar = candles[m];
          if (isLong) {
            if (bar.low <= slPrice) {
              outcome = 'sl';
              exitIdx = m;
              resolvedExitPrice = slPrice;
              break;
            }
            if (bar.high >= tpPrice) {
              outcome = 'tp';
              exitIdx = m;
              resolvedExitPrice = tpPrice;
              break;
            }
          } else {
            if (bar.high >= slPrice) {
              outcome = 'sl';
              exitIdx = m;
              resolvedExitPrice = slPrice;
              break;
            }
            if (bar.low <= tpPrice) {
              outcome = 'tp';
              exitIdx = m;
              resolvedExitPrice = tpPrice;
              break;
            }
          }
        }

        exitTime = candles[exitIdx].time;
        exitPrice = resolvedExitPrice;
        pnlPriceDiff = isLong
          ? resolvedExitPrice - entryPrice
          : entryPrice - resolvedExitPrice;
      }
    }
  }

  return {
    triggered,
    outcome,
    entryHitTime,
    exitTime,
    exitPrice,
    pnlPriceDiff,
    qty,
    qtyFormatted,
    stopAmount,
    targetAmount,
    riskDist,
    rewardDist,
    riskPct,
    rewardPct,
    metrics,
  };
}

/** Snap target screen point relative to anchor to nearest 0, 45, or 90 degree multiple */
export function snapScreenPointToAngle(
  anchorX: number,
  anchorY: number,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const dx = targetX - anchorX;
  const dy = targetY - anchorY;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return { x: targetX, y: targetY };

  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45 degrees
  const snappedAngle = Math.round(angle / step) * step;
  return {
    x: anchorX + Math.cos(snappedAngle) * dist,
    y: anchorY + Math.sin(snappedAngle) * dist,
  };
}

export function formatTimeframeBadge(visibleTimeframes?: TimeframeId[]): string {
  if (!visibleTimeframes || visibleTimeframes.length === 0) return 'All TF';
  if (visibleTimeframes.length === TIMEFRAMES.length) return 'All TF';
  return visibleTimeframes.join(', ');
}
