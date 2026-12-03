export type ChartType = 'candles' | 'line';
export type GridMode = 'none' | 'both' | 'vertical' | 'horizontal';
export type CrosshairLineStyle = 'dashed' | 'solid' | 'dotted';
export type ChartTimezone = 'UTC' | 'local';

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
};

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
