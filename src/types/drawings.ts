import type { TimeframeId } from './forex';

export type DrawingToolType =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'info_line'
  | 'extended'
  | 'trend_angle'
  | 'horizontal'
  | 'horizontal_ray'
  | 'vertical'
  | 'crossline'
  | 'arrow'
  | 'rectangle'
  | 'fib'
  | 'long'
  | 'short'
  | 'path'
  | 'brush'
  | 'text'
  | 'callout'
  | 'measure'
  | 'eraser';

export type DrawableType = Exclude<DrawingToolType, 'cursor' | 'eraser' | 'measure'>;

export type DrawingLineStyle = 'solid' | 'dashed' | 'dotted';

export interface DrawingPoint {
  time: number;
  price: number;
}

export type FibLevelsMode = 'values' | 'percent';
export type FibAlignH = 'left' | 'center' | 'right';
export type FibAlignV = 'top' | 'middle' | 'bottom';

export interface FibLevelConfig {
  level: number;
  enabled: boolean;
  color?: string;
  text?: string;
}

export const DEFAULT_FIB_LEVELS: FibLevelConfig[] = [
  { level: 0, enabled: true },
  { level: 0.236, enabled: true },
  { level: 0.382, enabled: true },
  { level: 0.5, enabled: true },
  { level: 0.618, enabled: true },
  { level: 0.705, enabled: false },
  { level: 0.786, enabled: true },
  { level: 1, enabled: true },
  { level: 1.272, enabled: false },
  { level: 1.618, enabled: false },
  { level: -0.27, enabled: false },
];

export type PositionCurrency = 'Default' | 'USD' | 'EUR' | 'GBP' | 'JPY';
export type QtyPrecisionOption = 'Default' | '0' | '1' | '2' | '3' | '4';

export interface PositionCalcConfig {
  accountBalance: number;
  accountCurrency?: PositionCurrency;
  lotSize?: number;
  riskMode: 'percent' | 'amount';
  riskPercent: number;
  riskAmount: number;
  leverage?: number;
  qtyPrecision?: QtyPrecisionOption;
}

export const DEFAULT_POSITION_CALC: PositionCalcConfig = {
  accountBalance: 5000,
  accountCurrency: 'Default',
  lotSize: 1,
  riskMode: 'percent',
  riskPercent: 1,
  riskAmount: 50,
  leverage: 10000,
  qtyPrecision: 'Default',
};

export interface PositionStatsVisibility {
  tpPriceOffset: boolean;
  tpPercentOffset: boolean;
  tpTickOffset: boolean;
  tpAmount: boolean;
  tpPl: boolean;
  openClosedPl: boolean;
  qty: boolean;
  riskRewardRatio: boolean;
  slPriceOffset: boolean;
  slPercentOffset: boolean;
  slTickOffset: boolean;
  slAmount: boolean;
  slPl: boolean;
}

export const DEFAULT_POSITION_STATS: PositionStatsVisibility = {
  tpPriceOffset: true,
  tpPercentOffset: true,
  tpTickOffset: true,
  tpAmount: true,
  tpPl: false,
  openClosedPl: true,
  qty: true,
  riskRewardRatio: true,
  slPriceOffset: true,
  slPercentOffset: true,
  slTickOffset: true,
  slAmount: true,
  slPl: false,
};

export interface DrawingItem {
  id: string;
  type: DrawableType;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
  text?: string;

  // Organization & Multi-timeframe visibility
  name?: string;
  locked?: boolean;
  hidden?: boolean;
  visibleTimeframes?: TimeframeId[]; // undefined or empty = visible on all timeframes

  // Visual styling
  lineStyle?: DrawingLineStyle;
  opacity?: number; // 0.1 - 1.0
  extendLeft?: boolean;
  extendRight?: boolean;

  // Rectangle options
  showMidline?: boolean;
  fillOpacity?: number; // 0 - 0.6

  // Fibonacci options
  fibLevels?: FibLevelConfig[];
  fibShowBg?: boolean;
  fibShowTrendline?: boolean;
  fibReverse?: boolean;
  fibShowPrices?: boolean;
  fibShowLevels?: boolean;
  fibLevelsMode?: FibLevelsMode;
  fibLabelsAlignH?: FibAlignH;
  fibLabelsAlignV?: FibAlignV;
  fibShowText?: boolean;
  fibTextAlignH?: FibAlignH;
  fibTextAlignV?: FibAlignV;
  fibFontSize?: number;

  // Text & Callout options
  fontSize?: number;
  showBackground?: boolean;

  // Long/Short Position risk calculator & TradingView display options
  positionCalc?: PositionCalcConfig;
  posLineColor?: string;
  posLineOpacity?: number;
  posStopColor?: string;
  posStopOpacity?: number;
  posTargetColor?: string;
  posTargetOpacity?: number;
  posTextColor?: string;
  posFontSize?: number;
  posShowPriceLabels?: boolean;
  posStatsVisibility?: PositionStatsVisibility;
  posCompactStats?: boolean;
  posAlwaysShowStats?: boolean;
}

export const DRAWING_TOOL_LABELS: Record<DrawableType, string> = {
  trendline: 'Trendline',
  ray: 'Ray',
  info_line: 'Info line',
  extended: 'Extended line',
  trend_angle: 'Trend angle',
  horizontal: 'Horizontal line',
  horizontal_ray: 'Horizontal ray',
  vertical: 'Vertical line',
  crossline: 'Crossline',
  arrow: 'Arrow',
  rectangle: 'Rectangle',
  fib: 'Fib Retracement',
  long: 'Long Position',
  short: 'Short Position',
  path: 'Path',
  brush: 'Brush',
  text: 'Text Note',
  callout: 'Callout',
};

export const FAVORITABLE_TOOLS: { id: DrawingToolType; label: string }[] = [
  { id: 'trendline', label: 'Trendline' },
  { id: 'ray', label: 'Ray' },
  { id: 'info_line', label: 'Info line' },
  { id: 'extended', label: 'Extended line' },
  { id: 'trend_angle', label: 'Trend angle' },
  { id: 'horizontal', label: 'Horizontal line' },
  { id: 'horizontal_ray', label: 'Horizontal ray' },
  { id: 'vertical', label: 'Vertical line' },
  { id: 'crossline', label: 'Crossline' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'fib', label: 'Fib Retracement' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'long', label: 'Long Position' },
  { id: 'short', label: 'Short Position' },
  { id: 'path', label: 'Path' },
  { id: 'brush', label: 'Brush' },
  { id: 'text', label: 'Text' },
  { id: 'callout', label: 'Callout' },
  { id: 'measure', label: 'Measure' },
  { id: 'eraser', label: 'Eraser' },
];

export const DEFAULT_FAVORITE_TOOLS: DrawingToolType[] = [
  'long',
  'short',
  'eraser',
  'trendline',
  'arrow',
  'rectangle',
  'fib',
];

export function isDrawingVisibleOnTimeframe(
  item: DrawingItem,
  timeframe: TimeframeId
): boolean {
  if (item.hidden) return false;
  if (!item.visibleTimeframes || item.visibleTimeframes.length === 0) {
    return true;
  }
  return item.visibleTimeframes.includes(timeframe);
}

export interface ToolStylePreset {
  color: string;
  lineWidth: number;
  lineStyle?: DrawingLineStyle;
  opacity?: number;
  extendLeft?: boolean;
  extendRight?: boolean;
  showMidline?: boolean;
  fillOpacity?: number;
  fibLevels?: FibLevelConfig[];
  fibShowBg?: boolean;
  fibShowTrendline?: boolean;
  fibReverse?: boolean;
  fibShowPrices?: boolean;
  fibShowLevels?: boolean;
  fibLevelsMode?: FibLevelsMode;
  fibLabelsAlignH?: FibAlignH;
  fibLabelsAlignV?: FibAlignV;
  fibShowText?: boolean;
  fibTextAlignH?: FibAlignH;
  fibTextAlignV?: FibAlignV;
  fibFontSize?: number;
  fontSize?: number;
  showBackground?: boolean;
  positionCalc?: PositionCalcConfig;
  posLineColor?: string;
  posLineOpacity?: number;
  posStopColor?: string;
  posStopOpacity?: number;
  posTargetColor?: string;
  posTargetOpacity?: number;
  posTextColor?: string;
  posFontSize?: number;
  posShowPriceLabels?: boolean;
  posStatsVisibility?: PositionStatsVisibility;
  posCompactStats?: boolean;
  posAlwaysShowStats?: boolean;
}

export type ToolStylePresetsMap = Partial<Record<DrawableType, ToolStylePreset>>;

export function isDrawableTool(tool: DrawingToolType): tool is DrawableType {
  return tool !== 'cursor' && tool !== 'eraser' && tool !== 'measure';
}

