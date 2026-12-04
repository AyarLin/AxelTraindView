import {
  DEFAULT_FAVORITE_TOOLS,
  DEFAULT_POSITION_CALC,
  type DrawableType,
  type DrawingItem,
  type DrawingToolType,
  type ToolStylePreset,
  type ToolStylePresetsMap,
} from '../types/drawings';
import {
  TIMEFRAMES,
  type InstrumentId,
  type InstrumentSpec,
  type TimeframeId,
} from '../types/forex';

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

  const calc = item.positionCalc ?? DEFAULT_POSITION_CALC;
  const riskDollars =
    calc.riskMode === 'amount'
      ? Math.max(0, calc.riskAmount)
      : Math.max(0, (calc.accountBalance * calc.riskPercent) / 100);

  let pipValuePerStandardLot = 10; // EUR_USD, GBP_USD, XAU_USD (100oz * $0.10 = $10/pip)
  if (spec.id === 'USD_JPY' && entry > 0) {
    pipValuePerStandardLot = 1000 / entry;
  }

  let lotSize: number | null = null;
  if (riskPips > 0 && pipValuePerStandardLot > 0 && riskDollars > 0) {
    lotSize = riskDollars / (riskPips * pipValuePerStandardLot);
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
