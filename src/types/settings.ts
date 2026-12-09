export type ChartType = 'candles' | 'line';
export type GridMode = 'none' | 'both' | 'vertical' | 'horizontal';
export type CrosshairLineStyle = 'dashed' | 'solid' | 'dotted';
export type ChartTimezone = 'UTC' | 'local';
export type ChartBackgroundMode = 'auto' | 'solid' | 'gradient';
export type MagnetStrength = 'weak' | 'strong';
export type MagnetMode = 'off' | MagnetStrength;

export function resolveCtrlMagnetMode(
  baseMode: MagnetMode,
  ctrlOrMetaHeld: boolean
): MagnetMode {
  if (!ctrlOrMetaHeld) return baseMode;
  return baseMode === 'off' ? 'strong' : 'off';
}

export interface ChartSettings {
  // Symbol / Chart Type & Candles
  chartType: ChartType;
  lineChartColor: string;
  lineChartWidth: 1 | 2 | 3;
  bullBodyColor: string;
  bearBodyColor: string;
  bullWickColor: string;
  bearWickColor: string;
  bullBorderColor: string;
  bearBorderColor: string;
  showCandleBorders: boolean;
  showVolume: boolean;
  bullVolumeColor: string;
  bearVolumeColor: string;

  // Status line (OHLCV top-left legend)
  showLegendTitle: boolean;
  showLegendOhlcv: boolean;
  showLegendBarChange: boolean;
  showLegendVolume: boolean;
  showLegendBidAsk: boolean;

  // Scales & Lines
  showLastPriceLine: boolean;
  showLastPriceLabel: boolean;
  showCountdown: boolean;
  showHighLowLines: boolean;
  timezone: ChartTimezone;

  // Canvas, Margins & Crosshair
  backgroundMode: ChartBackgroundMode;
  backgroundColor: string;
  backgroundColorBottom: string;
  gridMode: GridMode;
  crosshairStyle: CrosshairLineStyle;
  crosshairColor: string;
  showWatermark: boolean;
  topMarginPercent: number;
  bottomMarginPercent: number;
  rightMarginBars: number;

  // Trading
  showBidAsk: boolean;
  bidLineColor: string;
  askLineColor: string;
  magnetEnabled: boolean;
  magnetStrength: MagnetStrength;
}

export const DEFAULT_CHART_SETTINGS: ChartSettings = {
  chartType: 'candles',
  lineChartColor: '#2962FF',
  lineChartWidth: 2,
  bullBodyColor: '#089981',
  bearBodyColor: '#F23645',
  bullWickColor: '#089981',
  bearWickColor: '#F23645',
  bullBorderColor: '#089981',
  bearBorderColor: '#F23645',
  showCandleBorders: false,
  showVolume: true,
  bullVolumeColor: '#089981',
  bearVolumeColor: '#F23645',

  showLegendTitle: true,
  showLegendOhlcv: true,
  showLegendBarChange: true,
  showLegendVolume: true,
  showLegendBidAsk: true,

  showLastPriceLine: true,
  showLastPriceLabel: true,
  showCountdown: true,
  showHighLowLines: false,
  timezone: 'UTC',

  backgroundMode: 'auto',
  backgroundColor: '#0B0E14',
  backgroundColorBottom: '#131A26',
  gridMode: 'none',
  crosshairStyle: 'dashed',
  crosshairColor: '#8693A6',
  showWatermark: false,
  topMarginPercent: 10,
  bottomMarginPercent: 20,
  rightMarginBars: 10,

  showBidAsk: true,
  bidLineColor: '#F23645',
  askLineColor: '#2962FF',
  magnetEnabled: false,
  magnetStrength: 'weak',
};

function parseHexLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  let r = 11;
  let g = 14;
  let b = 20;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return 20;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function resolveChartBackground(
  settings: Pick<ChartSettings, 'backgroundMode' | 'backgroundColor' | 'backgroundColorBottom'>,
  theme: 'dark' | 'light'
): {
  mode: ChartBackgroundMode;
  primaryColor: string;
  bottomColor: string;
  isDarkSurface: boolean;
} {
  const mode: ChartBackgroundMode = settings.backgroundMode ?? 'auto';
  const themeDefault = theme === 'dark' ? '#0B0E14' : '#F8FAFC';

  if (mode === 'auto') {
    return {
      mode: 'auto',
      primaryColor: themeDefault,
      bottomColor: themeDefault,
      isDarkSurface: theme === 'dark',
    };
  }

  if (mode === 'gradient') {
    const top = settings.backgroundColor || themeDefault;
    const bottom = settings.backgroundColorBottom || (theme === 'dark' ? '#131A26' : '#E2E8F0');
    const avgLum = (parseHexLuminance(top) + parseHexLuminance(bottom)) * 0.5;
    return {
      mode: 'gradient',
      primaryColor: top,
      bottomColor: bottom,
      isDarkSurface: avgLum < 140,
    };
  }

  const solid = settings.backgroundColor || themeDefault;
  return {
    mode: 'solid',
    primaryColor: solid,
    bottomColor: solid,
    isDarkSurface: parseHexLuminance(solid) < 140,
  };
}

const SETTINGS_STORAGE_KEY = 'vantagefx:chart-settings:v1';

export function loadChartSettings(): ChartSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChartSettings>;
      return { ...DEFAULT_CHART_SETTINGS, ...parsed };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_CHART_SETTINGS };
}

export function saveChartSettings(settings: ChartSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}
