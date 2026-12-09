import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TickMarkType,
  createChart,
  createTextWatermark,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ITextWatermarkPluginApi,
  type LineData,
  type Logical,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import type { DrawingItem, DrawingPoint, DrawingToolType } from '../types/drawings';
import {
  INSTRUMENTS,
  TIMEFRAMES,
  type CandleBar,
  type InstrumentId,
  type InstrumentQuote,
  type TimeframeId,
} from '../types/forex';
import {
  DEFAULT_CHART_SETTINGS,
  resolveChartBackground,
  resolveCtrlMagnetMode,
  type ChartSettings,
  type ChartType,
  type CrosshairLineStyle,
  type MagnetMode,
} from '../types/settings';
import { DrawingsPrimitive } from './DrawingsPrimitive';
import {
  PRICE_AXIS_WIDTH,
  TIME_AXIS_HEIGHT,
  clamp,
  exactLogicalToCoordinate,
  findNearestCandleIndex,
  formatCrosshairTimeLabel,
  logicalToTime,
  logicalToTimeExact,
  timeToLogical,
} from './chartMath';
import { hitTestAnchorHandles, hitTestDrawings, hitTestDrawingsInRect } from './drawingHitTest';
import { snapScreenPointToAngle } from '../utils/drawingUtils';

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return hex;
}

function mapCrosshairStyle(style: CrosshairLineStyle): LineStyle {
  if (style === 'solid') return LineStyle.Solid;
  if (style === 'dotted') return LineStyle.Dotted;
  return LineStyle.LargeDashed;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatTickMark(
  time: Time,
  tickMarkType: TickMarkType,
  timezone: 'UTC' | 'local'
): string | null {
  if (typeof time !== 'number') return null;
  const d = new Date(time * 1000);
  const useLocal = timezone === 'local';
  const year = useLocal ? d.getFullYear() : d.getUTCFullYear();
  const mon = MONTHS[useLocal ? d.getMonth() : d.getUTCMonth()];
  const day = useLocal ? d.getDate() : d.getUTCDate();
  const hh = String(useLocal ? d.getHours() : d.getUTCHours()).padStart(2, '0');
  const mm = String(useLocal ? d.getMinutes() : d.getUTCMinutes()).padStart(2, '0');

  if (tickMarkType === TickMarkType.Year) {
    return `${year}`;
  }
  if (tickMarkType === TickMarkType.Month) {
    return `${mon}`;
  }
  if (tickMarkType === TickMarkType.DayOfMonth) {
    return `${day} ${mon}`;
  }
  if (tickMarkType === TickMarkType.TimeWithSeconds) {
    const ss = String(useLocal ? d.getSeconds() : d.getUTCSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }
  return `${hh}:${mm}`;
}

export interface ChartCoordinateApi {
  timeToCoordinate: (time: number) => number | null;
  coordinateToTime: (x: number) => number | null;
  priceToCoordinate: (price: number) => number | null;
  coordinateToPrice: (y: number) => number | null;
  subscribeViewportChange: (cb: () => void) => () => void;
  resetZoom: () => void;
  setVisibleTimeRange: (fromTime: number, toTime: number) => void;
  updateCrosshair: (clientX: number, clientY: number, active: boolean) => void;
  zoomAtClientPos: (clientX: number, clientY: number, deltaX: number, deltaY: number) => void;
  hitTestDrawingAtClient: (clientX: number, clientY: number) => DrawingItem | null;
  takeScreenshot: () => HTMLCanvasElement | null;
}

export interface HoveredCandleInfo {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  time: number;
}

interface CustomChartCanvasProps {
  ref?: React.Ref<ChartCoordinateApi>;
  instrument: InstrumentId;
  timeframe: TimeframeId;
  candles: CandleBar[];
  quote: InstrumentQuote | null;
  theme: 'dark' | 'light';
  showVolume: boolean;
  showBidAsk: boolean;
  magnetEnabled: boolean;
  magnetMode?: MagnetMode;
  baseMagnetMode?: MagnetMode;
  settings?: ChartSettings;
  drawings?: DrawingItem[];
  selectedDrawingId?: string | null;
  selectedDrawingIds?: string[];
  activeTool?: DrawingToolType;
  drawingsHidden?: boolean;
  drawingsLocked?: boolean;
  replayPicking?: boolean;
  onPlotClick?: () => void;
  onSelectDrawing?: (id: string | null) => void;
  onSelectDrawings?: (ids: string[]) => void;
  onUpdateDrawing?: (id: string, points: DrawingPoint[]) => void;
  onUpdateDrawings?: (updates: Array<{ id: string; points: DrawingPoint[] }>) => void;
  onCommitClonedDrawing?: (item: DrawingItem) => void;
  onDoubleClickDrawing?: (id: string) => void;
  onAnchorDragChange?: (dragging: boolean) => void;
  onHoverBar: (bar: HoveredCandleInfo | null) => void;
  onNeedMoreHistory?: () => void;
}

type DrawingDragMode =
  | {
      kind: 'handle';
      id: string;
      type: DrawingItem['type'];
      pointIndex: number;
      origPoints: DrawingPoint[];
      currentPoints: DrawingPoint[];
    }
  | {
      kind: 'move';
      id: string;
      fromAnchorHandle?: boolean;
      startLogical: number;
      startPrice: number;
      origLogicals: number[];
      origPoints: DrawingPoint[];
      currentPoints: DrawingPoint[];
      cloneTemplate?: DrawingItem;
      multiItems?: Array<{
        id: string;
        origLogicals: number[];
        origPoints: DrawingPoint[];
        currentPoints: DrawingPoint[];
      }>;
    };

interface MarqueeDragState {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  moved: boolean;
  additive: boolean;
  baseSelectedIds: string[];
  matchedIds: string[];
}

const EMPTY_DRAWINGS: DrawingItem[] = [];
const EMPTY_IDS: string[] = [];

function applyHandlePointDrag(
  type: DrawingItem['type'],
  origPoints: DrawingPoint[],
  pointIndex: number,
  pt: DrawingPoint
): DrawingPoint[] {
  if (type === 'rectangle' && origPoints.length >= 2) {
    const p0 = origPoints[0];
    const p1 = origPoints[1];
    switch (pointIndex) {
      case 0:
        return [pt, p1];
      case 1:
        return [p0, pt];
      case 2:
        return [
          { time: p0.time, price: pt.price },
          { time: pt.time, price: p1.price },
        ];
      case 3:
        return [
          { time: pt.time, price: p0.price },
          { time: p1.time, price: pt.price },
        ];
      case 4:
        return [{ time: p0.time, price: pt.price }, p1];
      case 5:
        return [p0, { time: pt.time, price: p1.price }];
      case 6:
        return [p0, { time: p1.time, price: pt.price }];
      case 7:
        return [{ time: pt.time, price: p0.price }, p1];
      default:
        return origPoints;
    }
  }
  if ((type === 'long' || type === 'short') && origPoints.length >= 3) {
    const p0 = origPoints[0];
    const p1 = origPoints[1];
    const p2 = origPoints[2];
    const isLong = type === 'long';
    switch (pointIndex) {
      case 0: {
        const clampedTime = Math.min(pt.time, p1.time);
        const nextTpPrice = isLong
          ? Math.max(pt.price, p1.price)
          : Math.min(pt.price, p1.price);
        const nextSlPrice = isLong
          ? Math.min(pt.price, p2.price)
          : Math.max(pt.price, p2.price);
        return [
          { time: clampedTime, price: pt.price },
          { time: p1.time, price: nextTpPrice },
          { time: p2.time, price: nextSlPrice },
        ];
      }
      case 1: {
        const tpPrice = isLong
          ? Math.max(p0.price, pt.price)
          : Math.min(p0.price, pt.price);
        return [p0, { time: p1.time, price: tpPrice }, p2];
      }
      case 2: {
        const slPrice = isLong
          ? Math.min(p0.price, pt.price)
          : Math.max(p0.price, pt.price);
        return [p0, p1, { time: p2.time, price: slPrice }];
      }
      case 3: {
        const rightTime = Math.max(p0.time, pt.time);
        return [
          p0,
          { time: rightTime, price: p1.price },
          { time: rightTime, price: p2.price },
        ];
      }
      default:
        return origPoints;
    }
  }
  return origPoints.map((p, idx) => (idx === pointIndex ? pt : p));
}

export function CustomChartCanvas({
  ref,
  instrument,
  timeframe,
  candles,
  quote,
  theme,
  showVolume,
  showBidAsk,
  magnetEnabled,
  magnetMode,
  baseMagnetMode,
  settings = DEFAULT_CHART_SETTINGS,
  drawings = EMPTY_DRAWINGS,
  selectedDrawingId = null,
  selectedDrawingIds = EMPTY_IDS,
  activeTool = 'cursor',
  drawingsHidden = false,
  drawingsLocked = false,
  replayPicking = false,
  onPlotClick,
  onSelectDrawing,
  onSelectDrawings,
  onUpdateDrawing,
  onUpdateDrawings,
  onCommitClonedDrawing,
  onDoubleClickDrawing,
  onAnchorDragChange,
  onHoverBar,
  onNeedMoreHistory,
}: CustomChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const lineSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const watermarkRef = useRef<ITextWatermarkPluginApi<Time> | null>(null);
  const primitiveRef = useRef<DrawingsPrimitive | null>(null);
  const primitiveSeriesRef = useRef<ISeriesApi<'Candlestick' | 'Line'> | null>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const bidLineRef = useRef<IPriceLine | null>(null);
  const askLineRef = useRef<IPriceLine | null>(null);
  const priceLineSeriesRef = useRef<ISeriesApi<'Candlestick' | 'Line'> | null>(null);
  const prevChartTypeRef = useRef<ChartType>(settings.chartType);

  const spec = INSTRUMENTS[instrument];
  const tfSeconds = useMemo(
    () => TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 3600,
    [timeframe]
  );

  const orderedCandles = useMemo(() => {
    let isSortedUnique = true;
    let prevTime = -Infinity;
    for (let i = 0; i < candles.length; i++) {
      const t = candles[i].time;
      if (!Number.isFinite(t) || t <= prevTime) {
        isSortedUnique = false;
        break;
      }
      prevTime = t;
    }
    if (isSortedUnique) return candles;

    const map = new Map<number, CandleBar>();
    for (const c of candles) {
      if (Number.isFinite(c.time)) map.set(c.time, c);
    }
    return Array.from(map.values()).sort((a, b) => a.time - b.time);
  }, [candles]);

  const candlesRef = useRef<CandleBar[]>(orderedCandles);
  candlesRef.current = orderedCandles;

  const effectiveMagnetMode: MagnetMode =
    magnetMode ?? (magnetEnabled ? 'weak' : 'off');
  const effectiveBaseMagnetMode: MagnetMode =
    baseMagnetMode ?? effectiveMagnetMode;

  const propsRef = useRef({
    instrument,
    timeframe,
    theme,
    showVolume,
    showBidAsk,
    magnetEnabled,
    magnetMode: effectiveMagnetMode,
    baseMagnetMode: effectiveBaseMagnetMode,
    settings,
    drawings,
    selectedDrawingId,
    selectedDrawingIds,
    activeTool,
    drawingsHidden,
    drawingsLocked,
    replayPicking,
    spec,
    tfSeconds,
    onPlotClick,
    onSelectDrawing,
    onSelectDrawings,
    onUpdateDrawing,
    onUpdateDrawings,
    onCommitClonedDrawing,
    onDoubleClickDrawing,
    onAnchorDragChange,
    onHoverBar,
    onNeedMoreHistory,
  });
  propsRef.current = {
    instrument,
    timeframe,
    theme,
    showVolume,
    showBidAsk,
    magnetEnabled,
    magnetMode: effectiveMagnetMode,
    baseMagnetMode: effectiveBaseMagnetMode,
    settings,
    drawings,
    selectedDrawingId,
    selectedDrawingIds,
    activeTool,
    drawingsHidden,
    drawingsLocked,
    replayPicking,
    spec,
    tfSeconds,
    onPlotClick,
    onSelectDrawing,
    onSelectDrawings,
    onUpdateDrawing,
    onUpdateDrawings,
    onCommitClonedDrawing,
    onDoubleClickDrawing,
    onAnchorDragChange,
    onHoverBar,
    onNeedMoreHistory,
  };

  const listenersRef = useRef<Set<() => void>>(new Set());
  const viewportNotifyRafRef = useRef<number | null>(null);
  const drawingDragRef = useRef<DrawingDragMode | null>(null);
  const marqueeDragRef = useRef<MarqueeDragState | null>(null);
  const lastDragPointerRef = useRef<{ x: number; y: number; shiftKey: boolean } | null>(null);
  const lastCursorRef = useRef<string>('crosshair');
  const lastHoverTimeRef = useRef<number | null>(null);
  const paneTopCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const crosshairEnteredRef = useRef<boolean>(false);

  const lastSeriesKeyRef = useRef<{ instrument: InstrumentId; timeframe: TimeframeId }>({
    instrument,
    timeframe,
  });
  const prevCandlesObjRef = useRef<CandleBar[] | null>(null);
  const prevBarsMetaRef = useRef<{ firstTime: number; lastTime: number; length: number } | null>(
    null
  );
  const needsInitialResetRef = useRef<boolean>(true);
  const renderedTfSecondsRef = useRef<number>(tfSeconds);
  const pendingTimeframeRestoreRef = useRef<{
    scrollPos: number;
    barSpacing: number;
    anchorTime: number | null;
    visibleBars: number | null;
  } | null>(null);
  const prevRightMarginRef = useRef<number>(settings.rightMarginBars);

  const setCursor = useCallback((cursor: string) => {
    const el = containerRef.current;
    if (!el || lastCursorRef.current === cursor) return;
    lastCursorRef.current = cursor;
    el.style.cursor = cursor;
    if (cursor === 'crosshair') {
      delete el.dataset.drawingCursor;
    } else {
      el.dataset.drawingCursor = cursor;
    }
  }, []);

  const notifyViewportListeners = useCallback(() => {
    if (listenersRef.current.size === 0 || viewportNotifyRafRef.current !== null) return;
    viewportNotifyRafRef.current = window.requestAnimationFrame(() => {
      viewportNotifyRafRef.current = null;
      for (const cb of listenersRef.current) {
        cb();
      }
    });
  }, []);

  const getPlotSize = useCallback(() => {
    const chart = chartRef.current;
    if (chart) {
      try {
        const size = chart.paneSize(0);
        if (size.width > 0 && size.height > 0) {
          return { width: size.width, height: size.height };
        }
      } catch {
        // Fallback below
      }
    }
    const el = containerRef.current;
    const w = el ? el.clientWidth : 800;
    const h = el ? el.clientHeight : 500;
    return {
      width: Math.max(50, w - PRICE_AXIS_WIDTH),
      height: Math.max(50, h - TIME_AXIS_HEIGHT),
    };
  }, []);

  const getMainSeries = useCallback((): ISeriesApi<'Candlestick' | 'Line'> | null => {
    return propsRef.current.settings.chartType === 'line'
      ? lineSeriesRef.current
      : candleSeriesRef.current;
  }, []);

  const getPaneTopCanvas = useCallback((): HTMLCanvasElement | null => {
    if (paneTopCanvasRef.current && paneTopCanvasRef.current.isConnected) {
      return paneTopCanvasRef.current;
    }
    const el = containerRef.current;
    if (!el) return null;
    const paneCell = el.querySelector('table tr:first-child td:nth-child(2)');
    const canvases = paneCell?.querySelectorAll('canvas');
    const topCanvas =
      canvases && canvases.length > 0
        ? (canvases[canvases.length - 1] as HTMLCanvasElement)
        : null;
    paneTopCanvasRef.current = topCanvas;
    return topCanvas;
  }, []);

  const projectPoint = useCallback(
    (pt: DrawingPoint): { x: number; y: number } | null => {
      const chart = chartRef.current;
      const series = getMainSeries();
      const list = candlesRef.current;
      if (!chart || !series || list.length === 0) return null;
      const logical = timeToLogical(list, pt.time, renderedTfSecondsRef.current);
      if (logical === null) return null;
      const x = exactLogicalToCoordinate(chart.timeScale(), logical);
      const y = series.priceToCoordinate(pt.price);
      if (x === null || y === null) return null;
      return { x, y };
    },
    [getMainSeries]
  );

  const coordinateToExactLogical = useCallback((x: number): number | null => {
    const chart = chartRef.current;
    if (!chart) return null;
    const ts = chart.timeScale();
    const x0 = ts.logicalToCoordinate(0 as Logical);
    const x1 = ts.logicalToCoordinate(1 as Logical);
    if (x0 !== null && x1 !== null && Math.abs(x1 - x0) > 1e-6) {
      return (x - x0) / (x1 - x0);
    }
    const fallback = ts.coordinateToLogical(x);
    return fallback === null ? null : Number(fallback);
  }, []);

  const plotXYToChartPoint = useCallback(
    (x: number, y: number, mode: MagnetMode): DrawingPoint | null => {
      const chart = chartRef.current;
      const series = getMainSeries();
      const list = candlesRef.current;
      if (!chart || !series || list.length === 0) return null;

      const timeScale = chart.timeScale();
      const logical = coordinateToExactLogical(x);
      if (logical === null) return null;
      const time = logicalToTime(list, logical, renderedTfSecondsRef.current);
      if (time === null) return null;

      const rawPrice = series.coordinateToPrice(y);
      if (rawPrice === null) return null;
      let finalTime = time;
      let price = Number(rawPrice);

      if (mode !== 'off') {
        const idx = findNearestCandleIndex(list, time);
        const bar = list[idx];
        const barLogical = timeToLogical(list, bar.time, renderedTfSecondsRef.current);
        if (barLogical !== null) {
          const barX = exactLogicalToCoordinate(timeScale, barLogical);
          const isStrong = mode === 'strong';
          if (isStrong || (barX !== null && Math.abs(barX - x) < 28)) {
            const candidates =
              propsRef.current.settings.chartType === 'line'
                ? [bar.close]
                : [bar.open, bar.high, bar.low, bar.close];
            let bestPrice = price;
            let bestDist = isStrong ? Number.POSITIVE_INFINITY : 24;
            let snapped = false;
            for (const cand of candidates) {
              const cy = series.priceToCoordinate(cand);
              if (cy !== null) {
                const dist = Math.abs(cy - y);
                if (dist < bestDist) {
                  bestDist = dist;
                  bestPrice = cand;
                  snapped = true;
                }
              }
            }
            if (snapped) {
              price = bestPrice;
              finalTime = bar.time;
            }
          }
        }
      }

      return { time: finalTime, price };
    },
    [coordinateToExactLogical, getMainSeries]
  );

  // Initialize TradingView Lightweight Charts instance once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const init = propsRef.current;
    const initBg = resolveChartBackground(init.settings, init.theme);
    const isDark = initBg.isDarkSurface;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background:
          initBg.mode === 'gradient'
            ? {
                type: ColorType.VerticalGradient,
                topColor: initBg.primaryColor,
                bottomColor: initBg.bottomColor,
              }
            : { type: ColorType.Solid, color: initBg.primaryColor },
        textColor: isDark ? '#8693A6' : '#475569',
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      rightPriceScale: {
        visible: true,
        borderColor: isDark ? '#1E2634' : '#CBD5E1',
        minimumWidth: PRICE_AXIS_WIDTH,
        scaleMargins: {
          top: clamp(init.settings.topMarginPercent, 0, 40) / 100,
          bottom: clamp(init.settings.bottomMarginPercent, 0, 40) / 100,
        },
      },
      timeScale: {
        visible: true,
        borderColor: isDark ? '#1E2634' : '#CBD5E1',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: init.settings.rightMarginBars,
        barSpacing: 7,
        minBarSpacing: 1.5,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatTickMark(time, tickMarkType, propsRef.current.settings.timezone),
      },
      grid: {
        vertLines: {
          visible: init.settings.gridMode === 'both' || init.settings.gridMode === 'vertical',
          color: isDark ? 'rgba(134, 147, 166, 0.08)' : 'rgba(15, 23, 42, 0.06)',
        },
        horzLines: {
          visible: init.settings.gridMode === 'both' || init.settings.gridMode === 'horizontal',
          color: isDark ? 'rgba(134, 147, 166, 0.08)' : 'rgba(15, 23, 42, 0.06)',
        },
      },
      crosshair: {
        mode:
          init.magnetMode === 'strong' ? CrosshairMode.MagnetOHLC : CrosshairMode.Normal,
        vertLine: {
          color: hexToRgba(init.settings.crosshairColor, isDark ? 0.65 : 0.72),
          width: 1,
          style: mapCrosshairStyle(init.settings.crosshairStyle),
          labelBackgroundColor: isDark ? '#1E2634' : '#334155',
        },
        horzLine: {
          color: hexToRgba(init.settings.crosshairColor, isDark ? 0.65 : 0.72),
          width: 1,
          style: mapCrosshairStyle(init.settings.crosshairStyle),
          labelBackgroundColor: isDark ? '#1E2634' : '#334155',
        },
      },
      kineticScroll: {
        mouse: true,
        touch: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
      },
      localization: {
        priceFormatter: (price: number) => price.toFixed(propsRef.current.spec.decimals),
        timeFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          return formatCrosshairTimeLabel(
            time,
            renderedTfSecondsRef.current,
            propsRef.current.settings.timezone
          );
        },
      },
    });

    const isLineInit = init.settings.chartType === 'line';

    const candleSeries = chart.addSeries(CandlestickSeries, {
      visible: !isLineInit,
      upColor: init.settings.bullBodyColor,
      downColor: init.settings.bearBodyColor,
      wickUpColor: init.settings.bullWickColor,
      wickDownColor: init.settings.bearWickColor,
      borderVisible: init.settings.showCandleBorders,
      borderUpColor: init.settings.bullBorderColor,
      borderDownColor: init.settings.bearBorderColor,
      priceLineVisible: !isLineInit && init.settings.showLastPriceLine,
      lastValueVisible: !isLineInit && init.settings.showLastPriceLabel,
      priceFormat: {
        type: 'price',
        precision: init.spec.decimals,
        minMove: init.spec.minMove,
      },
    });

    const lineSeries = chart.addSeries(LineSeries, {
      visible: isLineInit,
      color: init.settings.lineChartColor,
      lineWidth: init.settings.lineChartWidth,
      crosshairMarkerVisible: false,
      priceLineVisible: isLineInit && init.settings.showLastPriceLine,
      lastValueVisible: isLineInit && init.settings.showLastPriceLabel,
      priceFormat: {
        type: 'price',
        precision: init.spec.decimals,
        minMove: init.spec.minMove,
      },
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: false,
      priceLineVisible: false,
      visible: init.showVolume,
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const watermark = createTextWatermark(chart.panes()[0], {
      visible: init.settings.showWatermark,
      horzAlign: 'center',
      vertAlign: 'center',
      lines: [
        {
          text: `${init.spec.symbol} · ${init.timeframe}`,
          color: isDark ? 'rgba(230, 236, 245, 0.05)' : 'rgba(15, 23, 42, 0.05)',
          fontSize: 42,
          fontStyle: 'bold',
          fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
        },
      ],
    });

    const primitive = new DrawingsPrimitive({
      drawings: init.drawings,
      overridePoints: null,
      overridePointsMap: null,
      extraDrawing: null,
      selectedId: init.selectedDrawingId,
      selectedIds: init.selectedDrawingIds,
      previewSelectedIds: null,
      hoveredId: null,
      marqueeRect: null,
      activeToolIsCursor: init.activeTool === 'cursor',
      drawingsHidden: init.drawingsHidden,
      theme: isDark ? 'dark' : 'light',
      timezone: init.settings.timezone,
      crosshairOutsideLogical: null,
      candles: candlesRef.current,
      tfSeconds: init.tfSeconds,
      spec: init.spec,
      showHighLowLines: init.settings.showHighLowLines,
      showCountdown: init.settings.showCountdown,
      showLastPriceLabel: init.settings.showLastPriceLabel,
      chartType: init.settings.chartType,
      lineChartColor: init.settings.lineChartColor,
      chartBgColor: initBg.primaryColor,
    });
    const initialMainSeries = isLineInit ? lineSeries : candleSeries;
    initialMainSeries.attachPrimitive(primitive);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    lineSeriesRef.current = lineSeries;
    volumeSeriesRef.current = volumeSeries;
    watermarkRef.current = watermark;
    primitiveRef.current = primitive;
    primitiveSeriesRef.current = initialMainSeries;
    prevChartTypeRef.current = init.settings.chartType;

    const handleLogicalRangeChange = (range: { from: number; to: number } | null) => {
      if (range && range.from < 30 && candlesRef.current.length > 0) {
        propsRef.current.onNeedMoreHistory?.();
      }
      notifyViewportListeners();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleLogicalRangeChange);

    const handleCrosshairMove = (param: {
      time?: Time;
      logical?: Logical;
      point?: { x: number; y: number };
    }) => {
      const list = candlesRef.current;
      if (!param.point || param.logical === undefined || list.length === 0) {
        primitiveRef.current?.setCrosshairOutsideLogical(null);
        if (lastHoverTimeRef.current !== null) {
          lastHoverTimeRef.current = null;
          propsRef.current.onHoverBar(null);
        }
        return;
      }

      const idx = Math.round(param.logical);
      if (idx < 0 || idx >= list.length) {
        primitiveRef.current?.setCrosshairOutsideLogical(idx);
      } else {
        primitiveRef.current?.setCrosshairOutsideLogical(null);
      }

      if (idx >= 0 && idx < list.length) {
        const bar = list[idx];
        if (lastHoverTimeRef.current !== bar.time) {
          lastHoverTimeRef.current = bar.time;
          propsRef.current.onHoverBar({
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            volume: bar.volume,
            time: bar.time,
          });
        }
      } else if (lastHoverTimeRef.current !== null) {
        lastHoverTimeRef.current = null;
        propsRef.current.onHoverBar(null);
      }
    };
    chart.subscribeCrosshairMove(handleCrosshairMove);

    return () => {
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleLogicalRangeChange);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      if (viewportNotifyRafRef.current !== null) {
        window.cancelAnimationFrame(viewportNotifyRafRef.current);
      }
      primitiveSeriesRef.current?.detachPrimitive(primitive);
      watermark.detach();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      lineSeriesRef.current = null;
      volumeSeriesRef.current = null;
      watermarkRef.current = null;
      primitiveRef.current = null;
      primitiveSeriesRef.current = null;
      bidLineRef.current = null;
      askLineRef.current = null;
      priceLineSeriesRef.current = null;
      paneTopCanvasRef.current = null;
      crosshairEnteredRef.current = false;
    };
  }, [notifyViewportListeners]);

  // Sync Chart, Series, Watermark, Margins, Crosshair, and Timezone options when props/settings change
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const lineSeries = lineSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const watermark = watermarkRef.current;
    if (!chart || !candleSeries || !lineSeries || !volumeSeries) return;

    const bg = resolveChartBackground(settings, theme);
    const isDark = bg.isDarkSurface;
    const borderColor = isDark ? '#1E2634' : '#CBD5E1';
    const gridColor = isDark ? 'rgba(134, 147, 166, 0.08)' : 'rgba(15, 23, 42, 0.06)';

    chart.applyOptions({
      layout: {
        background:
          bg.mode === 'gradient'
            ? {
                type: ColorType.VerticalGradient,
                topColor: bg.primaryColor,
                bottomColor: bg.bottomColor,
              }
            : { type: ColorType.Solid, color: bg.primaryColor },
        textColor: isDark ? '#8693A6' : '#475569',
      },
      rightPriceScale: {
        borderColor,
        scaleMargins: {
          top: clamp(settings.topMarginPercent, 0, 40) / 100,
          bottom: clamp(settings.bottomMarginPercent, 0, 40) / 100,
        },
      },
      timeScale: {
        borderColor,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) =>
          formatTickMark(time, tickMarkType, settings.timezone),
      },
      grid: {
        vertLines: {
          visible: settings.gridMode === 'both' || settings.gridMode === 'vertical',
          color: gridColor,
        },
        horzLines: {
          visible: settings.gridMode === 'both' || settings.gridMode === 'horizontal',
          color: gridColor,
        },
      },
      crosshair: {
        vertLine: {
          color: hexToRgba(settings.crosshairColor, isDark ? 0.65 : 0.72),
          style: mapCrosshairStyle(settings.crosshairStyle),
          labelBackgroundColor: isDark ? '#1E2634' : '#334155',
        },
        horzLine: {
          color: hexToRgba(settings.crosshairColor, isDark ? 0.65 : 0.72),
          style: mapCrosshairStyle(settings.crosshairStyle),
          labelBackgroundColor: isDark ? '#1E2634' : '#334155',
        },
      },
      localization: {
        priceFormatter: (price: number) => price.toFixed(spec.decimals),
        timeFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          return formatCrosshairTimeLabel(time, tfSeconds, settings.timezone);
        },
      },
    });

    if (prevRightMarginRef.current !== settings.rightMarginBars) {
      prevRightMarginRef.current = settings.rightMarginBars;
      chart.applyOptions({
        timeScale: {
          rightOffset: settings.rightMarginBars,
        },
      });
      chart.timeScale().scrollToPosition(settings.rightMarginBars, false);
    }

    const isLine = settings.chartType === 'line';

    candleSeries.applyOptions({
      visible: !isLine,
      upColor: settings.bullBodyColor,
      downColor: settings.bearBodyColor,
      wickUpColor: settings.bullWickColor,
      wickDownColor: settings.bearWickColor,
      borderVisible: settings.showCandleBorders,
      borderUpColor: settings.bullBorderColor,
      borderDownColor: settings.bearBorderColor,
      priceLineVisible: !isLine && settings.showLastPriceLine,
      lastValueVisible: !isLine && settings.showLastPriceLabel,
      priceFormat: {
        type: 'price',
        precision: spec.decimals,
        minMove: spec.minMove,
      },
    });

    lineSeries.applyOptions({
      visible: isLine,
      color: settings.lineChartColor,
      lineWidth: settings.lineChartWidth,
      crosshairMarkerVisible: false,
      priceLineVisible: isLine && settings.showLastPriceLine,
      lastValueVisible: isLine && settings.showLastPriceLabel,
      priceFormat: {
        type: 'price',
        precision: spec.decimals,
        minMove: spec.minMove,
      },
    });

    if (prevChartTypeRef.current !== settings.chartType) {
      prevChartTypeRef.current = settings.chartType;
      const primitive = primitiveRef.current;
      const targetSeries = isLine ? lineSeries : candleSeries;
      if (primitive && primitiveSeriesRef.current !== targetSeries) {
        primitiveSeriesRef.current?.detachPrimitive(primitive);
        targetSeries.attachPrimitive(primitive);
        primitiveSeriesRef.current = targetSeries;
        primitive.requestUpdate();
      }
    }

    volumeSeries.applyOptions({
      visible: showVolume,
    });

    watermark?.applyOptions({
      visible: settings.showWatermark,
      lines: [
        {
          text: `${spec.symbol} · ${timeframe}`,
          color: isDark ? 'rgba(230, 236, 245, 0.05)' : 'rgba(15, 23, 42, 0.05)',
          fontSize: 42,
          fontStyle: 'bold',
          fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
        },
      ],
    });
  }, [theme, showVolume, settings, spec, timeframe, tfSeconds]);

  // Sync Magnet crosshair mode independently without touching timeScale scroll position,
  // and immediately re-snap if currently holding an anchor handle
  useEffect(() => {
    chartRef.current?.applyOptions({
      crosshair: {
        mode:
          effectiveMagnetMode === 'strong'
            ? CrosshairMode.MagnetOHLC
            : CrosshairMode.Normal,
      },
    });
    const drag = drawingDragRef.current;
    const pointer = lastDragPointerRef.current;
    if (
      drag &&
      pointer &&
      (drag.kind === 'handle' || drag.fromAnchorHandle) &&
      !pointer.shiftKey
    ) {
      const pt = plotXYToChartPoint(pointer.x, pointer.y, effectiveMagnetMode);
      if (pt) {
        if (drag.kind === 'handle') {
          drag.currentPoints = applyHandlePointDrag(
            drag.type,
            drag.origPoints,
            drag.pointIndex,
            pt
          );
        } else {
          const list = candlesRef.current;
          const tf = renderedTfSecondsRef.current;
          const ptLogical = timeToLogical(list, pt.time, tf);
          const dLogical =
            ptLogical !== null
              ? ptLogical - drag.startLogical
              : (coordinateToExactLogical(pointer.x) ?? drag.startLogical) - drag.startLogical;
          const dp = pt.price - drag.startPrice;
          drag.currentPoints = drag.origPoints.map((p, idx) => ({
            time: logicalToTimeExact(list, drag.origLogicals[idx] + dLogical, tf) ?? p.time,
            price: p.price + dp,
          }));
        }
        primitiveRef.current?.setState({
          overridePoints: { id: drag.id, points: drag.currentPoints },
        });
      }
    }
  }, [coordinateToExactLogical, effectiveMagnetMode, plotXYToChartPoint]);

  // Re-color volume bars smoothly if user customizes volume colors in Settings
  useEffect(() => {
    const volumeSeries = volumeSeriesRef.current;
    const list = candlesRef.current;
    if (!volumeSeries || list.length === 0) return;

    const bullVol = hexToRgba(settings.bullVolumeColor, 0.34);
    const bearVol = hexToRgba(settings.bearVolumeColor, 0.34);
    const vData: HistogramData<Time>[] = list.map((c) => ({
      time: c.time as UTCTimestamp,
      value: c.volume,
      color: c.close >= c.open ? bullVol : bearVol,
    }));
    volumeSeries.setData(vData);
  }, [settings.bullVolumeColor, settings.bearVolumeColor]);

  // Sync Bid / Ask horizontal price lines on the active visible series (Candles or Line)
  useEffect(() => {
    const targetSeries =
      settings.chartType === 'line' ? lineSeriesRef.current : candleSeriesRef.current;
    if (!targetSeries) return;

    if (priceLineSeriesRef.current && priceLineSeriesRef.current !== targetSeries) {
      if (bidLineRef.current) {
        priceLineSeriesRef.current.removePriceLine(bidLineRef.current);
        bidLineRef.current = null;
      }
      if (askLineRef.current) {
        priceLineSeriesRef.current.removePriceLine(askLineRef.current);
        askLineRef.current = null;
      }
    }
    priceLineSeriesRef.current = targetSeries;

    const shouldShow =
      showBidAsk && quote !== null && quote.instrument === instrument && quote.bid > 0;

    if (!shouldShow || !quote) {
      if (bidLineRef.current) {
        targetSeries.removePriceLine(bidLineRef.current);
        bidLineRef.current = null;
      }
      if (askLineRef.current) {
        targetSeries.removePriceLine(askLineRef.current);
        askLineRef.current = null;
      }
      return;
    }

    if (!bidLineRef.current) {
      bidLineRef.current = targetSeries.createPriceLine({
        price: quote.bid,
        color: settings.bidLineColor,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Bid',
      });
    } else {
      bidLineRef.current.applyOptions({
        price: quote.bid,
        color: settings.bidLineColor,
      });
    }

    if (!askLineRef.current) {
      askLineRef.current = targetSeries.createPriceLine({
        price: quote.ask,
        color: settings.askLineColor,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Ask',
      });
    } else {
      askLineRef.current.applyOptions({
        price: quote.ask,
        color: settings.askLineColor,
      });
    }
  }, [
    quote,
    instrument,
    showBidAsk,
    settings.chartType,
    settings.bidLineColor,
    settings.askLineColor,
  ]);

  // Sync DrawingsPrimitive state + 1s countdown ticker
  useEffect(() => {
    const canHover = activeTool === 'cursor' && !drawingsHidden;
    if (activeTool === 'cursor') {
      crosshairEnteredRef.current = false;
    }
    if (!canHover) {
      hoveredIdRef.current = null;
    }
    const effectiveIds =
      selectedDrawingIds.length > 0
        ? selectedDrawingIds
        : selectedDrawingId
        ? [selectedDrawingId]
        : EMPTY_IDS;
    const matchedTfSeconds =
      prevCandlesObjRef.current && orderedCandles === prevCandlesObjRef.current
        ? renderedTfSecondsRef.current
        : tfSeconds;
    const bg = resolveChartBackground(settings, theme);
    primitiveRef.current?.setState({
      drawings,
      selectedId: effectiveIds[0] ?? null,
      selectedIds: effectiveIds,
      hoveredId: canHover ? hoveredIdRef.current : null,
      activeToolIsCursor: activeTool === 'cursor',
      drawingsHidden,
      theme: bg.isDarkSurface ? 'dark' : 'light',
      timezone: settings.timezone,
      candles: orderedCandles,
      tfSeconds: matchedTfSeconds,
      spec,
      showHighLowLines: settings.showHighLowLines,
      showCountdown: settings.showCountdown,
      showLastPriceLabel: settings.showLastPriceLabel,
      chartType: settings.chartType,
      lineChartColor: settings.lineChartColor,
      chartBgColor: bg.primaryColor,
    });
  }, [
    drawings,
    selectedDrawingId,
    selectedDrawingIds,
    activeTool,
    drawingsHidden,
    theme,
    settings.backgroundMode,
    settings.backgroundColor,
    settings.backgroundColorBottom,
    settings.timezone,
    orderedCandles,
    tfSeconds,
    spec,
    settings.showHighLowLines,
    settings.showCountdown,
    settings.showLastPriceLabel,
    settings.chartType,
    settings.lineChartColor,
  ]);

  useEffect(() => {
    if (!settings.showCountdown) return;
    const id = window.setInterval(() => {
      primitiveRef.current?.requestUpdate();
    }, 1000);
    return () => window.clearInterval(id);
  }, [settings.showCountdown]);

  // Sync Candles, Line & Volume data efficiently (O(1) update on live ticks, preserve scroll position across timeframe switches)
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleSeriesRef.current;
    const lineSeries = lineSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    if (!chart || !candleSeries || !lineSeries || !volumeSeries) return;

    const prevKey = lastSeriesKeyRef.current;
    const instrumentChanged = prevKey.instrument !== instrument;
    const timeframeChanged = prevKey.timeframe !== timeframe;

    if (instrumentChanged) {
      lastSeriesKeyRef.current = { instrument, timeframe };
      pendingTimeframeRestoreRef.current = null;
      needsInitialResetRef.current = true;
      prevBarsMetaRef.current = null;
      prevCandlesObjRef.current = orderedCandles;
      renderedTfSecondsRef.current = tfSeconds;

      if (orderedCandles.length === 0) {
        candleSeries.setData([]);
        lineSeries.setData([]);
        volumeSeries.setData([]);
        notifyViewportListeners();
        return;
      }
    } else if (timeframeChanged) {
      if (!pendingTimeframeRestoreRef.current && prevBarsMetaRef.current !== null) {
        const scrollPos = chart.timeScale().scrollPosition();
        const barSpacing = chart.timeScale().options().barSpacing;
        let anchorTime: number | null = null;
        let visibleBars: number | null = null;
        if (scrollPos < -1 && prevCandlesObjRef.current && prevCandlesObjRef.current.length > 0) {
          const visRange = chart.timeScale().getVisibleLogicalRange();
          if (visRange && visRange.to > visRange.from) {
            const midLogical = (visRange.from + visRange.to) / 2;
            anchorTime = logicalToTime(
              prevCandlesObjRef.current,
              midLogical,
              renderedTfSecondsRef.current
            );
            visibleBars = visRange.to - visRange.from;
          }
        }
        pendingTimeframeRestoreRef.current = {
          scrollPos,
          barSpacing,
          anchorTime,
          visibleBars,
        };
      }
      lastSeriesKeyRef.current = { instrument, timeframe };
      // While the new timeframe candles are still loading, keep old chart & axes visible until new data arrives
      if (orderedCandles === prevCandlesObjRef.current) {
        return;
      }
    }

    if (orderedCandles === prevCandlesObjRef.current && prevBarsMetaRef.current !== null) {
      return;
    }

    if (orderedCandles.length === 0) {
      prevCandlesObjRef.current = orderedCandles;
      prevBarsMetaRef.current = null;
      candleSeries.setData([]);
      lineSeries.setData([]);
      volumeSeries.setData([]);
      notifyViewportListeners();
      return;
    }

    const bullVol = hexToRgba(propsRef.current.settings.bullVolumeColor, 0.34);
    const bearVol = hexToRgba(propsRef.current.settings.bearVolumeColor, 0.34);

    const firstTime = orderedCandles[0].time;
    const lastTime = orderedCandles[orderedCandles.length - 1].time;
    const len = orderedCandles.length;
    const prevMeta = prevBarsMetaRef.current;
    const prevRendered = prevCandlesObjRef.current;

    const prevPenultimateIdx = prevMeta ? prevMeta.length - 2 : -1;
    const penultimateUnchanged =
      prevMeta !== null &&
      prevRendered !== null &&
      (prevPenultimateIdx < 0 ||
        (len > prevPenultimateIdx &&
          orderedCandles[prevPenultimateIdx] === prevRendered[prevPenultimateIdx]));

    const isIncrementalLiveUpdate =
      !instrumentChanged &&
      !timeframeChanged &&
      pendingTimeframeRestoreRef.current === null &&
      prevMeta !== null &&
      penultimateUnchanged &&
      firstTime === prevMeta.firstTime &&
      len >= prevMeta.length &&
      len <= prevMeta.length + 2 &&
      orderedCandles[prevMeta.length - 1].time >= prevMeta.lastTime;

    if (isIncrementalLiveUpdate && prevMeta) {
      let currentLastSeriesTime = prevMeta.lastTime;
      const startUpdateIdx = prevMeta.length - 1;
      for (let i = startUpdateIdx; i < len; i++) {
        const c = orderedCandles[i];
        if (c.time < currentLastSeriesTime) continue;
        currentLastSeriesTime = c.time;
        candleSeries.update({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        });
        lineSeries.update({
          time: c.time as UTCTimestamp,
          value: c.close,
        });
        volumeSeries.update({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? bullVol : bearVol,
        });
      }
      prevCandlesObjRef.current = orderedCandles;
      prevBarsMetaRef.current = { firstTime, lastTime, length: len };
      notifyViewportListeners();
      return;
    }

    prevCandlesObjRef.current = orderedCandles;

    const isHistoryPrepend =
      !instrumentChanged &&
      !timeframeChanged &&
      pendingTimeframeRestoreRef.current === null &&
      prevMeta !== null &&
      firstTime < prevMeta.firstTime;

    const shouldPreserveRangeOnReset =
      !instrumentChanged &&
      !timeframeChanged &&
      !pendingTimeframeRestoreRef.current &&
      !needsInitialResetRef.current &&
      !isHistoryPrepend &&
      prevMeta !== null;

    let savedHistoryRange: { from: number; to: number } | null = null;
    let prependedCount = 0;
    if (isHistoryPrepend && prevMeta) {
      savedHistoryRange = chart.timeScale().getVisibleLogicalRange();
      for (let i = 0; i < len; i++) {
        if (orderedCandles[i].time < prevMeta.firstTime) {
          prependedCount++;
        } else {
          break;
        }
      }
    } else if (shouldPreserveRangeOnReset) {
      savedHistoryRange = chart.timeScale().getVisibleLogicalRange();
    }

    const cData: CandlestickData<Time>[] = new Array(len);
    const lData: LineData<Time>[] = new Array(len);
    const vData: HistogramData<Time>[] = new Array(len);
    for (let i = 0; i < len; i++) {
      const c = orderedCandles[i];
      cData[i] = {
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      };
      lData[i] = {
        time: c.time as UTCTimestamp,
        value: c.close,
      };
      vData[i] = {
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? bullVol : bearVol,
      };
    }

    candleSeries.setData(cData);
    lineSeries.setData(lData);
    volumeSeries.setData(vData);
    prevBarsMetaRef.current = { firstTime, lastTime, length: len };
    renderedTfSecondsRef.current = tfSeconds;
    primitiveRef.current?.setState({ candles: orderedCandles, tfSeconds });

    if (pendingTimeframeRestoreRef.current) {
      const restore = pendingTimeframeRestoreRef.current;
      pendingTimeframeRestoreRef.current = null;
      chart.timeScale().applyOptions({ barSpacing: restore.barSpacing });
      const centerLogical =
        restore.scrollPos < -1 && restore.anchorTime !== null && restore.visibleBars
          ? timeToLogical(orderedCandles, restore.anchorTime, tfSeconds)
          : null;
      if (
        centerLogical !== null &&
        Number.isFinite(centerLogical) &&
        restore.visibleBars &&
        restore.visibleBars > 0
      ) {
        const half = restore.visibleBars / 2;
        const maxRight = orderedCandles.length - 1 + propsRef.current.settings.rightMarginBars;
        const clampedTo = Math.min(maxRight, centerLogical + half);
        const from = Math.max(-10, clampedTo - restore.visibleBars);
        chart.timeScale().setVisibleLogicalRange({ from, to: from + restore.visibleBars });
      } else {
        chart.timeScale().scrollToPosition(restore.scrollPos, false);
      }
      chart.priceScale('right').setAutoScale(true);
    } else if (needsInitialResetRef.current) {
      needsInitialResetRef.current = false;
      const rightMargin = propsRef.current.settings.rightMarginBars;
      chart.timeScale().applyOptions({ barSpacing: 7, rightOffset: rightMargin });
      chart.timeScale().scrollToPosition(rightMargin, false);
      chart.priceScale('right').setAutoScale(true);
    } else if (isHistoryPrepend && savedHistoryRange && prependedCount > 0) {
      chart.timeScale().setVisibleLogicalRange({
        from: savedHistoryRange.from + prependedCount,
        to: savedHistoryRange.to + prependedCount,
      });
    } else if (shouldPreserveRangeOnReset && savedHistoryRange) {
      if (savedHistoryRange.from >= len - 2 || savedHistoryRange.to <= 2) {
        const span = Math.max(20, savedHistoryRange.to - savedHistoryRange.from);
        const rightMargin = propsRef.current.settings.rightMarginBars;
        const to = len - 1 + rightMargin;
        chart.timeScale().setVisibleLogicalRange({
          from: Math.max(-10, to - span),
          to,
        });
      } else {
        chart.timeScale().setVisibleLogicalRange(savedHistoryRange);
      }
    }

    notifyViewportListeners();
  }, [instrument, timeframe, orderedCandles, notifyViewportListeners]);

  // Expose unified coordinate API for DrawingCanvas & parent
  useImperativeHandle(
    ref,
    () => ({
      timeToCoordinate: (time: number) => {
        const chart = chartRef.current;
        const list = candlesRef.current;
        if (!chart || list.length === 0) return null;
        const logical = timeToLogical(list, time, renderedTfSecondsRef.current);
        if (logical === null) return null;
        return exactLogicalToCoordinate(chart.timeScale(), logical);
      },
      coordinateToTime: (x: number) => {
        const chart = chartRef.current;
        const list = candlesRef.current;
        if (!chart || list.length === 0) return null;
        const logical = coordinateToExactLogical(x);
        if (logical === null) return null;
        return logicalToTime(list, logical, renderedTfSecondsRef.current);
      },
      priceToCoordinate: (price: number) => {
        const series = getMainSeries();
        if (!series) return null;
        return series.priceToCoordinate(price);
      },
      coordinateToPrice: (y: number) => {
        const series = getMainSeries();
        if (!series) return null;
        const p = series.coordinateToPrice(y);
        return p === null ? null : Number(p);
      },
      subscribeViewportChange: (cb: () => void) => {
        listenersRef.current.add(cb);
        return () => {
          listenersRef.current.delete(cb);
        };
      },
      resetZoom: () => {
        const chart = chartRef.current;
        if (!chart) return;
        const rightMargin = propsRef.current.settings.rightMarginBars;
        chart.timeScale().applyOptions({ barSpacing: 7, rightOffset: rightMargin });
        chart.timeScale().scrollToPosition(rightMargin, false);
        chart.priceScale('right').setAutoScale(true);
        notifyViewportListeners();
      },
      setVisibleTimeRange: (fromTime: number, toTime: number) => {
        const chart = chartRef.current;
        const list = candlesRef.current;
        if (!chart || list.length === 0) return;
        const idxFrom = findNearestCandleIndex(list, fromTime);
        const idxTo = findNearestCandleIndex(list, toTime);
        chart.timeScale().setVisibleLogicalRange({
          from: idxFrom,
          to: idxTo + propsRef.current.settings.rightMarginBars,
        });
        chart.priceScale('right').setAutoScale(true);
        notifyViewportListeners();
      },
      takeScreenshot: () => {
        const chart = chartRef.current;
        if (!chart) return null;
        return chart.takeScreenshot(true, false);
      },
      updateCrosshair: (clientX: number, clientY: number, active: boolean) => {
        const chart = chartRef.current;
        const series = getMainSeries();
        const el = containerRef.current;
        if (!chart || !series || !el) return;
        const topCanvas = getPaneTopCanvas();
        if (!active) {
          if (crosshairEnteredRef.current) {
            crosshairEnteredRef.current = false;
            topCanvas?.dispatchEvent(
              new MouseEvent('mouseleave', { bubbles: false, cancelable: false })
            );
          }
          chart.clearCrosshairPosition();
          return;
        }
        if (topCanvas) {
          if (!crosshairEnteredRef.current) {
            crosshairEnteredRef.current = true;
            topCanvas.dispatchEvent(
              new MouseEvent('mouseenter', {
                clientX,
                clientY,
                bubbles: false,
                cancelable: false,
              })
            );
          }
          topCanvas.dispatchEvent(
            new MouseEvent('mousemove', {
              clientX,
              clientY,
              bubbles: false,
              cancelable: false,
            })
          );
          return;
        }
        const rect = el.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        const list = candlesRef.current;
        if (list.length === 0) return;
        const logical = chart.timeScale().coordinateToLogical(x);
        const price = series.coordinateToPrice(y);
        if (logical === null || price === null) return;
        const clampedIdx = clamp(Math.round(logical), 0, list.length - 1);
        chart.setCrosshairPosition(
          Number(price),
          list[clampedIdx].time as UTCTimestamp,
          series
        );
      },
      zoomAtClientPos: (clientX: number, _clientY: number, deltaX: number, deltaY: number) => {
        const chart = chartRef.current;
        const el = containerRef.current;
        if (!chart || !el) return;
        const timeScale = chart.timeScale();
        const range = timeScale.getVisibleLogicalRange();
        if (!range) return;

        if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 2) {
          const barSpacing = timeScale.options().barSpacing || 7;
          const shift = deltaX / barSpacing;
          timeScale.setVisibleLogicalRange({
            from: range.from + shift,
            to: range.to + shift,
          });
        } else {
          const rect = el.getBoundingClientRect();
          const x = clientX - rect.left;
          const paneW = getPlotSize().width;
          const ratio = clamp(x / Math.max(1, paneW), 0, 1);
          const span = range.to - range.from;
          const zoomFactor = Math.exp(deltaY * 0.0014);
          const nextSpan = clamp(span * zoomFactor, 12, 3500);
          const anchor = range.from + span * ratio;
          timeScale.setVisibleLogicalRange({
            from: anchor - nextSpan * ratio,
            to: anchor + nextSpan * (1 - ratio),
          });
        }
        notifyViewportListeners();
      },
      hitTestDrawingAtClient: (clientX: number, clientY: number) => {
        const el = containerRef.current;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;
        const pane = getPlotSize();
        if (x < 0 || x > pane.width || y < 0 || y > pane.height) return null;
        const hit = hitTestDrawings(x, y, {
          drawings: propsRef.current.drawings,
          selectedId: propsRef.current.selectedDrawingId,
          drawingsHidden: propsRef.current.drawingsHidden,
          drawingsLocked: propsRef.current.drawingsLocked,
          candles: candlesRef.current,
          tfSeconds: renderedTfSecondsRef.current,
          plotWidth: pane.width,
          plotHeight: pane.height,
          barSpacing: 7,
          rightOffset: 10,
          priceMin: 0,
          priceMax: 1,
          projectPoint,
        });
        return hit ? hit.item : null;
      },
    }),
    [
      coordinateToExactLogical,
      getMainSeries,
      getPaneTopCanvas,
      getPlotSize,
      notifyViewportListeners,
      projectPoint,
    ]
  );

  // Zero-lag drawing selection, Ctrl+drag marquee box, anchor resize, body move, and empty-plot click-to-unselect
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const getSelectedIds = (): string[] => {
      if (propsRef.current.selectedDrawingIds.length > 0) {
        return propsRef.current.selectedDrawingIds;
      }
      return propsRef.current.selectedDrawingId ? [propsRef.current.selectedDrawingId] : [];
    };

    const restoreChartScroll = (chart: IChartApi | null) => {
      chart?.applyOptions({
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true,
        },
      });
    };

    const updateHoveredId = (nextId: string | null) => {
      if (hoveredIdRef.current !== nextId) {
        hoveredIdRef.current = nextId;
        primitiveRef.current?.setState({ hoveredId: nextId });
      }
    };

    const onPointerDownCapture = (e: PointerEvent) => {
      if (
        e.button !== 0 ||
        propsRef.current.activeTool !== 'cursor' ||
        propsRef.current.replayPicking
      ) {
        return;
      }
      const chart = chartRef.current;
      if (!chart) return;

      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const pane = getPlotSize();
      if (x < 0 || x > pane.width || y < 0 || y > pane.height) return;

      const currentSelectedIds = getSelectedIds();
      const hitCtx = {
        drawings: propsRef.current.drawings,
        selectedId: currentSelectedIds[0] ?? null,
        selectedIds: currentSelectedIds,
        hoveredId: hoveredIdRef.current,
        drawingsHidden: propsRef.current.drawingsHidden,
        drawingsLocked: propsRef.current.drawingsLocked,
        candles: candlesRef.current,
        tfSeconds: renderedTfSecondsRef.current,
        plotWidth: pane.width,
        plotHeight: pane.height,
        barSpacing: 7,
        rightOffset: 10,
        priceMin: 0,
        priceMax: 1,
        projectPoint,
      };

      // 1. Anchor handle press takes priority (even when holding Ctrl for Magnet)
      if (!propsRef.current.drawingsHidden && propsRef.current.drawings.length > 0) {
        const anchorHit = hitTestAnchorHandles(x, y, hitCtx);
        if (anchorHit) {
          const item = propsRef.current.drawings.find((d) => d.id === anchorHit.id);
          if (item && !item.locked) {
            e.stopPropagation();
            if (!currentSelectedIds.includes(item.id)) {
              if (propsRef.current.onSelectDrawings) {
                propsRef.current.onSelectDrawings([item.id]);
              } else {
                propsRef.current.onSelectDrawing?.(item.id);
              }
            }
            const startLogical = coordinateToExactLogical(x);
            const startPriceRaw = getMainSeries()?.coordinateToPrice(y);
            lastDragPointerRef.current = { x, y, shiftKey: e.shiftKey };
            if (
              (item.type === 'text' || item.type === 'horizontal' || item.type === 'vertical') &&
              startLogical !== null &&
              startPriceRaw !== null
            ) {
              const list = candlesRef.current;
              const tf = renderedTfSecondsRef.current;
              drawingDragRef.current = {
                kind: 'move',
                id: item.id,
                fromAnchorHandle: true,
                startLogical,
                startPrice: Number(startPriceRaw),
                origLogicals: item.points.map((p) => timeToLogical(list, p.time, tf) ?? startLogical),
                origPoints: item.points,
                currentPoints: item.points,
              };
            } else {
              drawingDragRef.current = {
                kind: 'handle',
                id: item.id,
                type: item.type,
                pointIndex: anchorHit.pointIndex,
                origPoints: item.points,
                currentPoints: item.points,
              };
            }
            propsRef.current.onAnchorDragChange?.(true);
            chart.applyOptions({ handleScroll: false });
            setCursor(anchorHit.cursor);
            return;
          }
        }
      }

      // 2. Ctrl/Cmd + Left-Click-Drag (when no drawing tool is active & not pressing an anchor handle) -> Marquee Selection Area Box
      if (e.ctrlKey || e.metaKey) {
        e.stopPropagation();
        e.preventDefault();
        marqueeDragRef.current = {
          startX: x,
          startY: y,
          currentX: x,
          currentY: y,
          moved: false,
          additive: e.shiftKey,
          baseSelectedIds: currentSelectedIds,
          matchedIds: currentSelectedIds,
        };
        chart.applyOptions({ handleScroll: false });
        setCursor('crosshair');
        return;
      }

      // 3. Normal click/drag on a drawing object
      if (!propsRef.current.drawingsHidden && propsRef.current.drawings.length > 0) {
        const itemHit = hitTestDrawings(x, y, hitCtx);
        if (itemHit) {
          e.stopPropagation();
          const alreadyInGroup = currentSelectedIds.includes(itemHit.item.id);
          const groupMoveIds =
            alreadyInGroup && currentSelectedIds.length > 1 && !e.altKey
              ? currentSelectedIds
              : [itemHit.item.id];

          if (!alreadyInGroup || e.altKey) {
            if (propsRef.current.onSelectDrawings) {
              propsRef.current.onSelectDrawings([itemHit.item.id]);
            } else {
              propsRef.current.onSelectDrawing?.(itemHit.item.id);
            }
          }

          if (!propsRef.current.drawingsLocked && !itemHit.item.locked) {
            const startLogical = coordinateToExactLogical(x);
            const startPriceRaw = getMainSeries()?.coordinateToPrice(y);
            if (startLogical !== null && startPriceRaw !== null) {
              const startPrice = Number(startPriceRaw);
              const list = candlesRef.current;
              const tf = renderedTfSecondsRef.current;
              const toLogicals = (pts: DrawingPoint[]) =>
                pts.map((p) => timeToLogical(list, p.time, tf) ?? startLogical);

              if (e.altKey) {
                const clonedItem: DrawingItem = {
                  ...itemHit.item,
                  id: `drawing_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  points: itemHit.item.points.map((p) => ({ ...p })),
                };
                drawingDragRef.current = {
                  kind: 'move',
                  id: clonedItem.id,
                  startLogical,
                  startPrice,
                  origLogicals: toLogicals(itemHit.item.points),
                  origPoints: itemHit.item.points,
                  currentPoints: clonedItem.points,
                  cloneTemplate: clonedItem,
                };
                primitiveRef.current?.setState({ extraDrawing: clonedItem });
              } else if (groupMoveIds.length > 1) {
                const movableItems = propsRef.current.drawings
                  .filter((d) => groupMoveIds.includes(d.id) && !d.locked && !d.hidden)
                  .map((d) => ({
                    id: d.id,
                    origLogicals: toLogicals(d.points),
                    origPoints: d.points,
                    currentPoints: d.points,
                  }));
                drawingDragRef.current = {
                  kind: 'move',
                  id: itemHit.item.id,
                  startLogical,
                  startPrice,
                  origLogicals: toLogicals(itemHit.item.points),
                  origPoints: itemHit.item.points,
                  currentPoints: itemHit.item.points,
                  multiItems: movableItems.length > 1 ? movableItems : undefined,
                };
              } else {
                drawingDragRef.current = {
                  kind: 'move',
                  id: itemHit.item.id,
                  startLogical,
                  startPrice,
                  origLogicals: toLogicals(itemHit.item.points),
                  origPoints: itemHit.item.points,
                  currentPoints: itemHit.item.points,
                };
              }
              chart.applyOptions({ handleScroll: false });
              setCursor('grabbing');
            }
          }
          return;
        }
      }

      // 4. Clicked empty chart area -> unselect any active drawings, allow Lightweight Charts to pan
      propsRef.current.onPlotClick?.();
    };

    const onMouseDownCapture = (e: MouseEvent) => {
      if (e.button === 0 && (marqueeDragRef.current || drawingDragRef.current)) {
        e.stopPropagation();
      }
    };

    const onDoubleClickCapture = (e: MouseEvent) => {
      if (propsRef.current.activeTool !== 'cursor') return;
      if (propsRef.current.drawingsHidden || propsRef.current.drawings.length === 0) return;

      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const pane = getPlotSize();
      if (x < 0 || x > pane.width || y < 0 || y > pane.height) return;

      const currentSelectedIds = getSelectedIds();
      const hit = hitTestDrawings(x, y, {
        drawings: propsRef.current.drawings,
        selectedId: currentSelectedIds[0] ?? null,
        selectedIds: currentSelectedIds,
        drawingsHidden: propsRef.current.drawingsHidden,
        drawingsLocked: propsRef.current.drawingsLocked,
        candles: candlesRef.current,
        tfSeconds: renderedTfSecondsRef.current,
        plotWidth: pane.width,
        plotHeight: pane.height,
        barSpacing: 7,
        rightOffset: 10,
        priceMin: 0,
        priceMax: 1,
        projectPoint,
      });

      if (hit) {
        e.stopPropagation();
        if (propsRef.current.onSelectDrawings) {
          propsRef.current.onSelectDrawings([hit.item.id]);
        } else {
          propsRef.current.onSelectDrawing?.(hit.item.id);
        }
        propsRef.current.onDoubleClickDrawing?.(hit.item.id);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const marquee = marqueeDragRef.current;
      if (marquee) {
        const rect = el.getBoundingClientRect();
        const pane = getPlotSize();
        const x = clamp(e.clientX - rect.left, 0, pane.width);
        const y = clamp(e.clientY - rect.top, 0, pane.height);
        marquee.currentX = x;
        marquee.currentY = y;

        if (!marquee.moved && Math.hypot(x - marquee.startX, y - marquee.startY) >= 3) {
          marquee.moved = true;
        }

        if (marquee.moved) {
          updateHoveredId(null);
          const hits = hitTestDrawingsInRect(
            { x1: marquee.startX, y1: marquee.startY, x2: x, y2: y },
            {
              drawings: propsRef.current.drawings,
              selectedId: null,
              selectedIds: marquee.baseSelectedIds,
              drawingsHidden: propsRef.current.drawingsHidden,
              drawingsLocked: propsRef.current.drawingsLocked,
              candles: candlesRef.current,
              tfSeconds: renderedTfSecondsRef.current,
              plotWidth: pane.width,
              plotHeight: pane.height,
              barSpacing: 7,
              rightOffset: 10,
              priceMin: 0,
              priceMax: 1,
              projectPoint,
            }
          );
          const hitIds = hits.map((d) => d.id);
          marquee.matchedIds = marquee.additive
            ? Array.from(new Set([...marquee.baseSelectedIds, ...hitIds]))
            : hitIds;

          primitiveRef.current?.setState({
            hoveredId: null,
            marqueeRect: { x1: marquee.startX, y1: marquee.startY, x2: x, y2: y },
            previewSelectedIds: marquee.matchedIds,
          });
          setCursor('crosshair');
        }
        return;
      }

      const drag = drawingDragRef.current;
      if (drag) {
        const rect = el.getBoundingClientRect();
        let x = e.clientX - rect.left;
        let y = e.clientY - rect.top;

        if (
          drag.kind === 'handle' &&
          e.shiftKey &&
          (drag.type === 'trendline' ||
            drag.type === 'arrow' ||
            drag.type === 'ray' ||
            drag.type === 'info_line' ||
            drag.type === 'trend_angle' ||
            drag.type === 'extended' ||
            drag.type === 'path') &&
          drag.origPoints.length >= 2
        ) {
          const refIdx = drag.pointIndex > 0 ? drag.pointIndex - 1 : 1;
          const refScreen = projectPoint(drag.origPoints[refIdx]);
          if (refScreen) {
            const snapped = snapScreenPointToAngle(refScreen.x, refScreen.y, x, y);
            x = snapped.x;
            y = snapped.y;
          }
        }

        lastDragPointerRef.current = { x, y, shiftKey: e.shiftKey };

        const dragMagnetMode: MagnetMode = e.shiftKey
          ? 'off'
          : resolveCtrlMagnetMode(propsRef.current.baseMagnetMode, e.ctrlKey || e.metaKey);

        if (drag.kind === 'handle') {
          const pt = plotXYToChartPoint(x, y, dragMagnetMode);
          if (!pt) return;
          drag.currentPoints = applyHandlePointDrag(
            drag.type,
            drag.origPoints,
            drag.pointIndex,
            pt
          );
        } else {
          const list = candlesRef.current;
          const tf = renderedTfSecondsRef.current;
          const applyMoveMagnetMode: MagnetMode =
            drag.fromAnchorHandle ? dragMagnetMode : 'off';

          let currLogical = coordinateToExactLogical(x);
          const rawPrice = getMainSeries()?.coordinateToPrice(y);
          if (currLogical === null || rawPrice === null || rawPrice === undefined) return;
          let currPrice = Number(rawPrice);

          if (applyMoveMagnetMode !== 'off') {
            const snappedPt = plotXYToChartPoint(x, y, applyMoveMagnetMode);
            if (snappedPt) {
              const snappedLog = timeToLogical(list, snappedPt.time, tf);
              if (snappedLog !== null) currLogical = snappedLog;
              currPrice = snappedPt.price;
            }
          }

          const dLogical = currLogical - drag.startLogical;
          const dp = currPrice - drag.startPrice;

          if (drag.multiItems) {
            const overridePointsMap: Record<string, DrawingPoint[]> = {};
            for (const itemState of drag.multiItems) {
              itemState.currentPoints = itemState.origPoints.map((p, idx) => ({
                time:
                  logicalToTimeExact(list, itemState.origLogicals[idx] + dLogical, tf) ?? p.time,
                price: p.price + dp,
              }));
              overridePointsMap[itemState.id] = itemState.currentPoints;
            }
            primitiveRef.current?.setState({ overridePointsMap });
            return;
          }

          drag.currentPoints = drag.origPoints.map((p, idx) => ({
            time: logicalToTimeExact(list, drag.origLogicals[idx] + dLogical, tf) ?? p.time,
            price: p.price + dp,
          }));
        }

        if (drag.kind === 'move' && drag.cloneTemplate) {
          primitiveRef.current?.setState({
            extraDrawing: { ...drag.cloneTemplate, points: drag.currentPoints },
          });
        } else {
          primitiveRef.current?.setState({
            overridePoints: { id: drag.id, points: drag.currentPoints },
          });
        }
        return;
      }

      if (
        propsRef.current.replayPicking ||
        propsRef.current.activeTool !== 'cursor' ||
        propsRef.current.drawingsHidden ||
        propsRef.current.drawings.length === 0
      ) {
        updateHoveredId(null);
        setCursor('crosshair');
        return;
      }

      if (e.target instanceof Node && !el.contains(e.target)) {
        updateHoveredId(null);
        setCursor('crosshair');
        return;
      }

      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const pane = getPlotSize();
      if (x < 0 || x > pane.width || y < 0 || y > pane.height) {
        updateHoveredId(null);
        setCursor('crosshair');
        return;
      }

      const currentSelectedIds = getSelectedIds();
      const hitCtx = {
        drawings: propsRef.current.drawings,
        selectedId: currentSelectedIds[0] ?? null,
        selectedIds: currentSelectedIds,
        hoveredId: hoveredIdRef.current,
        drawingsHidden: propsRef.current.drawingsHidden,
        drawingsLocked: propsRef.current.drawingsLocked,
        candles: candlesRef.current,
        tfSeconds: renderedTfSecondsRef.current,
        plotWidth: pane.width,
        plotHeight: pane.height,
        barSpacing: 7,
        rightOffset: 10,
        priceMin: 0,
        priceMax: 1,
        projectPoint,
      };
      const anchorHit = hitTestAnchorHandles(x, y, hitCtx);
      const itemHit = anchorHit ? null : hitTestDrawings(x, y, hitCtx);
      const nextHoveredId = anchorHit ? anchorHit.id : itemHit ? itemHit.item.id : null;
      updateHoveredId(nextHoveredId);
      setCursor(anchorHit ? anchorHit.cursor : itemHit ? itemHit.cursor : 'crosshair');
    };

    const onPointerLeave = () => {
      if (!drawingDragRef.current && !marqueeDragRef.current) {
        updateHoveredId(null);
        setCursor('crosshair');
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const marquee = marqueeDragRef.current;
      if (marquee) {
        marqueeDragRef.current = null;
        primitiveRef.current?.setState({ marqueeRect: null, previewSelectedIds: null });
        restoreChartScroll(chartRef.current);

        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const pane = getPlotSize();
        const hitCtx = {
          drawings: propsRef.current.drawings,
          selectedId: marquee.baseSelectedIds[0] ?? null,
          selectedIds: marquee.baseSelectedIds,
          hoveredId: hoveredIdRef.current,
          drawingsHidden: propsRef.current.drawingsHidden,
          drawingsLocked: propsRef.current.drawingsLocked,
          candles: candlesRef.current,
          tfSeconds: renderedTfSecondsRef.current,
          plotWidth: pane.width,
          plotHeight: pane.height,
          barSpacing: 7,
          rightOffset: 10,
          priceMin: 0,
          priceMax: 1,
          projectPoint,
        };

        let finalIds: string[];
        if (marquee.moved) {
          finalIds = marquee.matchedIds;
        } else {
          const itemHit =
            x >= 0 && x <= pane.width && y >= 0 && y <= pane.height
              ? hitTestDrawings(x, y, hitCtx)
              : null;
          if (itemHit) {
            finalIds = marquee.baseSelectedIds.includes(itemHit.item.id)
              ? marquee.baseSelectedIds.filter((id) => id !== itemHit.item.id)
              : [...marquee.baseSelectedIds, itemHit.item.id];
          } else {
            finalIds = [];
          }
        }

        if (propsRef.current.onSelectDrawings) {
          propsRef.current.onSelectDrawings(finalIds);
        } else {
          propsRef.current.onSelectDrawing?.(finalIds[0] ?? null);
        }

        if (
          propsRef.current.activeTool === 'cursor' &&
          !propsRef.current.drawingsHidden &&
          x >= 0 &&
          x <= pane.width &&
          y >= 0 &&
          y <= pane.height
        ) {
          const postHitCtx = { ...hitCtx, selectedId: finalIds[0] ?? null, selectedIds: finalIds };
          const anchorHit = hitTestAnchorHandles(x, y, postHitCtx);
          const itemHit = anchorHit ? null : hitTestDrawings(x, y, postHitCtx);
          updateHoveredId(anchorHit ? anchorHit.id : itemHit ? itemHit.item.id : null);
          setCursor(anchorHit ? anchorHit.cursor : itemHit ? itemHit.cursor : 'crosshair');
        } else {
          setCursor('crosshair');
        }
        return;
      }

      const drag = drawingDragRef.current;
      if (!drag) return;
      const wasAnchorDrag = drag.kind === 'handle' || Boolean(drag.fromAnchorHandle);
      drawingDragRef.current = null;
      lastDragPointerRef.current = null;
      if (wasAnchorDrag) {
        propsRef.current.onAnchorDragChange?.(false);
      }
      primitiveRef.current?.setState({
        overridePoints: null,
        overridePointsMap: null,
        extraDrawing: null,
      });

      let committedDrawings: DrawingItem[];
      if (drag.kind === 'move' && drag.multiItems) {
        const updatesMap = new Map(drag.multiItems.map((m) => [m.id, m.currentPoints]));
        committedDrawings = propsRef.current.drawings.map((d) => {
          const nextPts = updatesMap.get(d.id);
          return nextPts ? { ...d, points: nextPts } : d;
        });
        if (propsRef.current.onUpdateDrawings) {
          propsRef.current.onUpdateDrawings(
            drag.multiItems.map((m) => ({ id: m.id, points: m.currentPoints }))
          );
        } else {
          for (const m of drag.multiItems) {
            propsRef.current.onUpdateDrawing?.(m.id, m.currentPoints);
          }
        }
      } else if (drag.kind === 'move' && drag.cloneTemplate) {
        const cloned = { ...drag.cloneTemplate, points: drag.currentPoints };
        committedDrawings = [...propsRef.current.drawings, cloned];
        propsRef.current.onCommitClonedDrawing?.(cloned);
      } else {
        committedDrawings = propsRef.current.drawings.map((d) =>
          d.id === drag.id ? { ...d, points: drag.currentPoints } : d
        );
        propsRef.current.onUpdateDrawing?.(drag.id, drag.currentPoints);
      }

      restoreChartScroll(chartRef.current);

      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const pane = getPlotSize();
      if (
        propsRef.current.activeTool === 'cursor' &&
        !propsRef.current.drawingsHidden &&
        x >= 0 &&
        x <= pane.width &&
        y >= 0 &&
        y <= pane.height
      ) {
        const nextSelectedIds =
          drag.kind === 'move' && drag.multiItems
            ? drag.multiItems.map((m) => m.id)
            : [drag.id];
        const hitCtx = {
          drawings: committedDrawings,
          selectedId: nextSelectedIds[0] ?? null,
          selectedIds: nextSelectedIds,
          hoveredId: hoveredIdRef.current,
          drawingsHidden: propsRef.current.drawingsHidden,
          drawingsLocked: propsRef.current.drawingsLocked,
          candles: candlesRef.current,
          tfSeconds: renderedTfSecondsRef.current,
          plotWidth: pane.width,
          plotHeight: pane.height,
          barSpacing: 7,
          rightOffset: 10,
          priceMin: 0,
          priceMax: 1,
          projectPoint,
        };
        const anchorHit = hitTestAnchorHandles(x, y, hitCtx);
        const itemHit = anchorHit ? null : hitTestDrawings(x, y, hitCtx);
        updateHoveredId(anchorHit ? anchorHit.id : itemHit ? itemHit.item.id : null);
        setCursor(anchorHit ? anchorHit.cursor : itemHit ? itemHit.cursor : 'crosshair');
      } else {
        setCursor('crosshair');
      }
    };

    el.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    el.addEventListener('mousedown', onMouseDownCapture, { capture: true });
    el.addEventListener('dblclick', onDoubleClickCapture, { capture: true });
    el.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      propsRef.current.onAnchorDragChange?.(false);
      marqueeDragRef.current = null;
      el.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      el.removeEventListener('mousedown', onMouseDownCapture, { capture: true });
      el.removeEventListener('dblclick', onDoubleClickCapture, { capture: true });
      el.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [coordinateToExactLogical, getMainSeries, getPlotSize, plotXYToChartPoint, projectPoint, setCursor]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full relative select-none touch-none cursor-crosshair"
    />
  );
}
