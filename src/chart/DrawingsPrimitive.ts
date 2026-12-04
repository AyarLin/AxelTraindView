import type { CanvasRenderingTarget2D } from 'fancy-canvas';
import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { DrawingItem, DrawingPoint } from '../types/drawings';
import type { CandleBar, InstrumentSpec } from '../types/forex';
import type { ChartType } from '../types/settings';
import { clamp, exactLogicalToCoordinate, timeToLogical } from './chartMath';
import { drawDrawingsOnCanvas } from './drawingsRenderer';

export interface DrawingsPrimitiveState {
  drawings: DrawingItem[];
  overridePoints: { id: string; points: DrawingPoint[] } | null;
  overridePointsMap: Record<string, DrawingPoint[]> | null;
  extraDrawing: DrawingItem | null;
  selectedId: string | null;
  selectedIds: string[];
  previewSelectedIds: string[] | null;
  hoveredId: string | null;
  marqueeRect: { x1: number; y1: number; x2: number; y2: number } | null;
  activeToolIsCursor: boolean;
  drawingsHidden: boolean;
  theme: 'dark' | 'light';
  candles: CandleBar[];
  tfSeconds: number;
  spec: InstrumentSpec;
  showHighLowLines: boolean;
  showCountdown: boolean;
  showLastPriceLabel: boolean;
  chartType: ChartType;
  lineChartColor: string;
}

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

class MainPaneRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApiBase<Time> | null;
  private readonly getSeries: () => ISeriesApi<SeriesType, Time> | null;
  private readonly getState: () => DrawingsPrimitiveState;

  constructor(
    getChart: () => IChartApiBase<Time> | null,
    getSeries: () => ISeriesApi<SeriesType, Time> | null,
    getState: () => DrawingsPrimitiveState
  ) {
    this.getChart = getChart;
    this.getSeries = getSeries;
    this.getState = getState;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const chart = this.getChart();
    const series = this.getSeries();
    const state = this.getState();
    if (!chart || !series || state.candles.length === 0) return;

    const timeScale = chart.timeScale();

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const plotWidth = mediaSize.width;
      const plotHeight = mediaSize.height;
      const isDark = state.theme === 'dark';

      // 1. Optional Visible High / Low horizontal lines
      if (state.showHighLowLines) {
        const visRange = timeScale.getVisibleLogicalRange();
        if (visRange) {
          const startIdx = Math.max(0, Math.floor(visRange.from));
          const endIdx = Math.min(state.candles.length - 1, Math.ceil(visRange.to));
          if (endIdx >= startIdx) {
            let visHigh = -Infinity;
            let visLow = Infinity;
            for (let i = startIdx; i <= endIdx; i++) {
              if (state.candles[i].high > visHigh) visHigh = state.candles[i].high;
              if (state.candles[i].low < visLow) visLow = state.candles[i].low;
            }
            if (Number.isFinite(visHigh) && Number.isFinite(visLow)) {
              const rawHighY = series.priceToCoordinate(visHigh);
              const rawLowY = series.priceToCoordinate(visLow);
              if (rawHighY !== null && rawLowY !== null) {
                const yVisHigh = Math.floor(rawHighY) + 0.5;
                const yVisLow = Math.floor(rawLowY) + 0.5;
                ctx.save();
                ctx.setLineDash([2, 4]);
                ctx.strokeStyle = isDark
                  ? 'rgba(148, 163, 184, 0.35)'
                  : 'rgba(71, 85, 105, 0.35)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, yVisHigh);
                ctx.lineTo(plotWidth, yVisHigh);
                ctx.moveTo(0, yVisLow);
                ctx.lineTo(plotWidth, yVisLow);
                ctx.stroke();

                ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
                ctx.fillStyle = isDark ? '#8693A6' : '#475569';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`H ${visHigh.toFixed(state.spec.decimals)}`, 8, yVisHigh - 3);
                ctx.textBaseline = 'top';
                ctx.fillText(`L ${visLow.toFixed(state.spec.decimals)}`, 8, yVisLow + 3);
                ctx.restore();
              }
            }
          }
        }
      }

      // 2. Committed Drawings (frame-locked inside Lightweight Charts render pass)
      const renderList = state.extraDrawing
        ? [...state.drawings, state.extraDrawing]
        : state.drawings;

      if (!state.drawingsHidden && renderList.length > 0) {
        const projectPoint = (time: number, price: number): { x: number; y: number } | null => {
          const logical = timeToLogical(state.candles, time, state.tfSeconds);
          if (logical === null) return null;
          const x = exactLogicalToCoordinate(timeScale, logical);
          const y = series.priceToCoordinate(price);
          if (x === null || y === null) return null;
          return { x, y };
        };

        drawDrawingsOnCanvas({
          ctx,
          drawings: renderList,
          overridePoints: state.overridePoints,
          overridePointsMap: state.overridePointsMap,
          selectedId: state.extraDrawing ? state.extraDrawing.id : state.selectedId,
          selectedIds: state.extraDrawing
            ? [state.extraDrawing.id]
            : (state.previewSelectedIds ?? state.selectedIds),
          hoveredId: state.hoveredId,
          activeToolIsCursor: state.activeToolIsCursor,
          drawingsHidden: state.drawingsHidden,
          theme: state.theme,
          candles: state.candles,
          tfSeconds: state.tfSeconds,
          spec: state.spec,
          plotWidth,
          plotHeight,
          barSpacing: 7,
          rightOffset: 10,
          priceMin: 0,
          priceMax: 1,
          projectPoint,
        });
      }

      // 3. Ctrl+Drag Marquee Selection Box
      if (state.marqueeRect) {
        const x = Math.min(state.marqueeRect.x1, state.marqueeRect.x2);
        const y = Math.min(state.marqueeRect.y1, state.marqueeRect.y2);
        const w = Math.abs(state.marqueeRect.x2 - state.marqueeRect.x1);
        const h = Math.abs(state.marqueeRect.y2 - state.marqueeRect.y1);
        if (w > 1 || h > 1) {
          ctx.save();
          ctx.fillStyle = 'rgba(41, 98, 255, 0.12)';
          ctx.fillRect(x, y, w, h);
          ctx.strokeStyle = 'rgba(41, 98, 255, 0.85)';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
          ctx.strokeRect(Math.floor(x) + 0.5, Math.floor(y) + 0.5, Math.round(w), Math.round(h));
          ctx.restore();
        }
      }

      // 4. Live right-tip endpoint marker for Line chart (tracks current bar time & live price)
      if (state.chartType === 'line') {
        const seriesData = series.data();
        const lastIdx = seriesData.length - 1;
        if (lastIdx >= 0) {
          const lastPoint = seriesData[lastIdx] as
            | { value?: number; close?: number }
            | undefined;
          const lastPrice =
            lastPoint?.value ??
            lastPoint?.close ??
            state.candles[state.candles.length - 1]?.close;
          if (lastPrice !== undefined && Number.isFinite(lastPrice)) {
            const tipX = timeScale.logicalToCoordinate(lastIdx as Logical);
            const tipY = series.priceToCoordinate(lastPrice);
            if (tipX !== null && tipY !== null && tipX >= -12 && tipX <= plotWidth + 12) {
              const dotColor = state.lineChartColor || '#2962FF';
              ctx.save();
              ctx.setLineDash([]);

              // Soft outer halo
              ctx.beginPath();
              ctx.arc(tipX, tipY, 7, 0, Math.PI * 2);
              ctx.fillStyle = dotColor;
              ctx.globalAlpha = 0.22;
              ctx.fill();

              // Crisp inner dot with background ring
              ctx.globalAlpha = 1;
              ctx.beginPath();
              ctx.arc(tipX, tipY, 3.75, 0, Math.PI * 2);
              ctx.fillStyle = dotColor;
              ctx.fill();
              ctx.lineWidth = 1.5;
              ctx.strokeStyle = isDark ? '#0B0E14' : '#F8FAFC';
              ctx.stroke();

              ctx.restore();
            }
          }
        }
      }
    });
  }
}

class MainPaneView implements IPrimitivePaneView {
  private readonly rendererInstance: MainPaneRenderer;

  constructor(rendererInstance: MainPaneRenderer) {
    this.rendererInstance = rendererInstance;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

class CountdownAxisRenderer implements IPrimitivePaneRenderer {
  private readonly getSeries: () => ISeriesApi<SeriesType, Time> | null;
  private readonly getState: () => DrawingsPrimitiveState;

  constructor(
    getSeries: () => ISeriesApi<SeriesType, Time> | null,
    getState: () => DrawingsPrimitiveState
  ) {
    this.getSeries = getSeries;
    this.getState = getState;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const series = this.getSeries();
    const state = this.getState();
    if (!series || !state.showCountdown || state.candles.length === 0) return;

    const latestBar = state.candles[state.candles.length - 1];
    const remaining = latestBar.time + state.tfSeconds - Math.floor(Date.now() / 1000);
    if (remaining < 0) return;

    const closeY = series.priceToCoordinate(latestBar.close);
    if (closeY === null) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const axisWidth = mediaSize.width;
      const axisHeight = mediaSize.height;
      const isDark = state.theme === 'dark';

      // Position directly beneath Lightweight Charts' last-value badge
      const offsetBelow = state.showLastPriceLabel ? 11 : -7;
      const boxH = 14;
      const yBase = clamp(Math.round(closeY + offsetBelow), 2, axisHeight - boxH - 2);

      ctx.save();
      ctx.fillStyle = isDark ? '#1A2130' : '#E2E8F0';
      ctx.fillRect(1, yBase, Math.max(0, axisWidth - 2), boxH);

      ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
      ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatCountdown(remaining), 8, yBase + boxH / 2 + 0.5);
      ctx.restore();
    });
  }
}

class CountdownAxisView implements IPrimitivePaneView {
  private readonly rendererInstance: CountdownAxisRenderer;

  constructor(rendererInstance: CountdownAxisRenderer) {
    this.rendererInstance = rendererInstance;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApiBase<Time> | null = null;
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private requestUpdateCb: (() => void) | null = null;
  private state: DrawingsPrimitiveState;

  private readonly mainView: MainPaneView;
  private readonly countdownView: CountdownAxisView;

  constructor(initialState: DrawingsPrimitiveState) {
    this.state = initialState;
    this.mainView = new MainPaneView(
      new MainPaneRenderer(
        () => this.chart,
        () => this.series,
        () => this.state
      )
    );
    this.countdownView = new CountdownAxisView(
      new CountdownAxisRenderer(
        () => this.series,
        () => this.state
      )
    );
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdateCb = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdateCb = null;
  }

  setState(next: Partial<DrawingsPrimitiveState>): void {
    this.state = { ...this.state, ...next };
    this.requestUpdateCb?.();
  }

  requestUpdate(): void {
    this.requestUpdateCb?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.mainView];
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    if (!this.state.showCountdown) return [];
    return [this.countdownView];
  }
}
