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
import {
  clamp,
  exactLogicalToCoordinate,
  formatAxisTimeLabel,
  formatCrosshairTimeLabel,
  logicalToTime,
  timeToLogical,
} from './chartMath';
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
  timezone: 'UTC' | 'local';
  crosshairOutsideLogical: number | null;
  candles: CandleBar[];
  tfSeconds: number;
  spec: InstrumentSpec;
  showHighLowLines: boolean;
  showCountdown: boolean;
  showLastPriceLabel: boolean;
  chartType: ChartType;
  lineChartColor: string;
  chartBgColor?: string;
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
              ctx.strokeStyle = state.chartBgColor ?? (isDark ? '#0B0E14' : '#F8FAFC');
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

class PositionPriceLabelsRenderer implements IPrimitivePaneRenderer {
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
    if (!series || state.drawingsHidden || !state.activeToolIsCursor) return;

    const activeIds = new Set<string>(state.selectedIds);
    if (state.selectedId) activeIds.add(state.selectedId);
    if (state.hoveredId) activeIds.add(state.hoveredId);
    if (activeIds.size === 0) return;

    const activePositions = state.drawings.filter(
      (d) =>
        (d.type === 'long' || d.type === 'short') &&
        !d.hidden &&
        d.posShowPriceLabels !== false &&
        activeIds.has(d.id)
    );
    if (activePositions.length === 0) return;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const axisWidth = mediaSize.width;
      const axisHeight = mediaSize.height;
      const boxH = 18;

      ctx.save();
      ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      for (const item of activePositions) {
        const pts =
          state.overridePointsMap?.[item.id] ??
          (state.overridePoints && state.overridePoints.id === item.id
            ? state.overridePoints.points
            : item.points);
        if (pts.length < 3) continue;

        const tags = [
          { price: pts[2].price, bg: item.posStopColor ?? '#DF2938', fg: '#FFFFFF' },
          { price: pts[0].price, bg: '#475569', fg: '#FFFFFF' },
          { price: pts[1].price, bg: item.posTargetColor ?? '#089981', fg: '#FFFFFF' },
        ];

        for (const tag of tags) {
          const yCoord = series.priceToCoordinate(tag.price);
          if (yCoord === null || yCoord < -boxH || yCoord > axisHeight + boxH) continue;
          const yTop = clamp(Math.round(yCoord - boxH * 0.5), 1, axisHeight - boxH - 1);
          ctx.fillStyle = tag.bg;
          ctx.fillRect(1, yTop, Math.max(0, axisWidth - 2), boxH);
          ctx.fillStyle = tag.fg;
          ctx.fillText(tag.price.toFixed(state.spec.decimals), 6, yTop + boxH * 0.5 + 0.5);
        }
      }

      ctx.restore();
    });
  }
}

class PositionPriceLabelsView implements IPrimitivePaneView {
  private readonly rendererInstance: PositionPriceLabelsRenderer;

  constructor(rendererInstance: PositionPriceLabelsRenderer) {
    this.rendererInstance = rendererInstance;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'top';
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

const CLEAN_BAR_STEPS = [
  1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 16, 20, 24, 30, 40, 48, 60, 80, 96, 120, 160, 200, 240, 320,
  400, 500, 1000,
];

function getCalendarDayKey(epochSeconds: number, timezone: 'UTC' | 'local'): string {
  const d = new Date(epochSeconds * 1000);
  if (timezone === 'local') {
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

class FutureTimelineTicksRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApiBase<Time> | null;
  private readonly getState: () => DrawingsPrimitiveState;

  constructor(
    getChart: () => IChartApiBase<Time> | null,
    getState: () => DrawingsPrimitiveState
  ) {
    this.getChart = getChart;
    this.getState = getState;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const chart = this.getChart();
    const state = this.getState();
    if (!chart || state.candles.length === 0) return;

    const timeScale = chart.timeScale();
    const visRange = timeScale.getVisibleLogicalRange();
    if (!visRange) return;

    const lastIdx = state.candles.length - 1;
    if (visRange.to <= lastIdx + 1) return;

    const xLast = exactLogicalToCoordinate(timeScale, lastIdx);
    const xNext = exactLogicalToCoordinate(timeScale, lastIdx + 1);
    const barSpacing = xLast !== null && xNext !== null ? xNext - xLast : 0;
    if (!Number.isFinite(barSpacing) || barSpacing <= 0.1) return;

    const safeTf = Math.max(1, state.tfSeconds);
    const lastTime = state.candles[lastIdx].time;
    const minGapPx = 82;
    const stepBars =
      CLEAN_BAR_STEPS.find((s) => s * barSpacing >= minGapPx) ?? Math.ceil(minGapPx / barSpacing);

    const tzOffsetSec =
      state.timezone === 'local' ? -new Date(lastTime * 1000).getTimezoneOffset() * 60 : 0;
    const periodSec = stepBars * safeTf;
    const localLast = lastTime + tzOffsetSec;
    const firstFutureTime = Math.ceil((localLast + safeTf) / periodSec) * periodSec - tzOffsetSec;
    const firstDelta = Math.max(1, Math.round((firstFutureTime - lastTime) / safeTf));

    let startIdx = lastIdx + firstDelta;
    while ((startIdx - lastIdx) * barSpacing < 52) {
      startIdx += stepBars;
    }

    if (visRange.from > startIdx) {
      const skipSteps = Math.floor((visRange.from - startIdx) / stepBars);
      startIdx += skipSteps * stepBars;
    }

    const maxIdx = Math.ceil(visRange.to) + stepBars;

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const axisWidth = mediaSize.width;
      const isDark = state.theme === 'dark';
      const yText = 14.25;
      const prevTime = Math.max(lastTime, lastTime + (startIdx - stepBars - lastIdx) * safeTf);
      let prevDayKey = getCalendarDayKey(prevTime, state.timezone);

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isDark ? '#8693A6' : '#475569';

      let count = 0;
      for (let idx = startIdx; idx <= maxIdx && count < 40; idx += stepBars, count++) {
        const x = exactLogicalToCoordinate(timeScale, idx);
        if (x === null || x > axisWidth - 14) break;
        if (x < 14) continue;

        const t = lastTime + (idx - lastIdx) * safeTf;
        const dayKey = getCalendarDayKey(t, state.timezone);
        const isDayTransition = dayKey !== prevDayKey;
        prevDayKey = dayKey;

        const label = formatAxisTimeLabel(t, safeTf, isDayTransition, state.timezone);
        ctx.font =
          isDayTransition || safeTf >= 86400
            ? 'bold 11px "JetBrains Mono", ui-monospace, monospace'
            : '11px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(label, x, yText);
      }

      ctx.restore();
    });
  }
}

class FutureTimelineTicksView implements IPrimitivePaneView {
  private readonly rendererInstance: FutureTimelineTicksRenderer;

  constructor(rendererInstance: FutureTimelineTicksRenderer) {
    this.rendererInstance = rendererInstance;
  }

  zOrder(): PrimitivePaneViewZOrder {
    return 'normal';
  }

  renderer(): IPrimitivePaneRenderer {
    return this.rendererInstance;
  }
}

class FutureCrosshairTimeLabelRenderer implements IPrimitivePaneRenderer {
  private readonly getChart: () => IChartApiBase<Time> | null;
  private readonly getState: () => DrawingsPrimitiveState;

  constructor(
    getChart: () => IChartApiBase<Time> | null,
    getState: () => DrawingsPrimitiveState
  ) {
    this.getChart = getChart;
    this.getState = getState;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const chart = this.getChart();
    const state = this.getState();
    const logical = state.crosshairOutsideLogical;
    if (!chart || logical === null || state.candles.length === 0) return;
    if (logical >= 0 && logical < state.candles.length) return;

    const timeScale = chart.timeScale();
    const rawCoord = exactLogicalToCoordinate(timeScale, logical);
    const time = logicalToTime(state.candles, logical, state.tfSeconds);
    if (rawCoord === null || time === null) return;

    const text = formatCrosshairTimeLabel(time, state.tfSeconds, state.timezone);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const axisWidth = mediaSize.width;
      if (rawCoord < 0 || rawCoord > axisWidth) return;

      const isDark = state.theme === 'dark';
      const font = '11px "JetBrains Mono", ui-monospace, monospace';
      const horzMargin = 8.25;

      ctx.save();
      ctx.font = font;
      const textWidth = Math.ceil(ctx.measureText(text).width);
      const labelWidth = textWidth + 2 * horzMargin;
      const labelWidthHalf = labelWidth / 2;

      let coordinate = rawCoord;
      let x1 = Math.floor(coordinate - labelWidthHalf) + 0.5;
      if (x1 < 0) {
        coordinate = coordinate + Math.abs(0 - x1);
        x1 = Math.floor(coordinate - labelWidthHalf) + 0.5;
      } else if (x1 + labelWidth > axisWidth) {
        coordinate = coordinate - Math.abs(axisWidth - (x1 + labelWidth));
        x1 = Math.floor(coordinate - labelWidthHalf) + 0.5;
      }

      const x2 = x1 + labelWidth;
      const y1 = 0;
      const y2 = 23;
      const radius = 2;

      ctx.fillStyle = isDark ? '#1E2634' : '#334155';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1, y2 - radius);
      ctx.arcTo(x1, y2, x1 + radius, y2, radius);
      ctx.lineTo(x2 - radius, y2);
      ctx.arcTo(x2, y2, x2, y2 - radius, radius);
      ctx.lineTo(x2, y1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x1 + horzMargin, 14.25);
      ctx.restore();
    });
  }
}

class FutureCrosshairTimeLabelView implements IPrimitivePaneView {
  private readonly rendererInstance: FutureCrosshairTimeLabelRenderer;

  constructor(rendererInstance: FutureCrosshairTimeLabelRenderer) {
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
  private readonly positionPriceLabelsView: PositionPriceLabelsView;
  private readonly timeAxisViewsList: readonly IPrimitivePaneView[];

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
    this.positionPriceLabelsView = new PositionPriceLabelsView(
      new PositionPriceLabelsRenderer(
        () => this.series,
        () => this.state
      )
    );
    this.timeAxisViewsList = [
      new FutureTimelineTicksView(
        new FutureTimelineTicksRenderer(
          () => this.chart,
          () => this.state
        )
      ),
      new FutureCrosshairTimeLabelView(
        new FutureCrosshairTimeLabelRenderer(
          () => this.chart,
          () => this.state
        )
      ),
    ];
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

  setCrosshairOutsideLogical(logical: number | null): void {
    if (this.state.crosshairOutsideLogical === logical) return;
    this.state = { ...this.state, crosshairOutsideLogical: logical };
    this.requestUpdateCb?.();
  }

  requestUpdate(): void {
    this.requestUpdateCb?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.mainView];
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    const views: IPrimitivePaneView[] = [this.positionPriceLabelsView];
    if (this.state.showCountdown) views.push(this.countdownView);
    return views;
  }

  timeAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this.timeAxisViewsList;
  }
}
