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
  PRICE_AXIS_WIDTH,
  TIME_AXIS_HEIGHT,
  clamp,
  computeNicePriceTicks,
  computeVisiblePriceRange,
  findNearestCandleIndex,
  formatAxisTimeLabel,
  formatCrosshairTimeLabel,
  logicalToTime,
  logicalToX,
  priceToY,
  timeToLogical,
  xToLogical,
  yToPrice,
  type ChartViewportState,
} from './chartMath';
import { hitTestAnchorHandles, hitTestDrawings } from './drawingHitTest';
import { drawDrawingsOnCanvas } from './drawingsRenderer';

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
  drawings?: DrawingItem[];
  selectedDrawingId?: string | null;
  activeTool?: DrawingToolType;
  drawingsHidden?: boolean;
  drawingsLocked?: boolean;
  onPlotClick?: () => void;
  onSelectDrawing?: (id: string | null) => void;
  onUpdateDrawing?: (id: string, points: DrawingPoint[]) => void;
  onHoverBar: (bar: HoveredCandleInfo | null) => void;
  onNeedMoreHistory?: () => void;
}

type InteractionMode =
  | { kind: 'pan'; startX: number; startY: number; origRightOffset: number; origMin: number; origMax: number }
  | { kind: 'priceScale'; startY: number; origMin: number; origMax: number }
  | { kind: 'timeScale'; startX: number; origBarSpacing: number; anchorLogical: number };

type DrawingDragMode =
  | { kind: 'handle'; id: string; pointIndex: number; origPoints: DrawingPoint[]; currentPoints: DrawingPoint[] }
  | { kind: 'move'; id: string; startPoint: DrawingPoint; origPoints: DrawingPoint[]; currentPoints: DrawingPoint[] };

const EMPTY_DRAWINGS: DrawingItem[] = [];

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
  drawings = EMPTY_DRAWINGS,
  selectedDrawingId = null,
  activeTool = 'cursor',
  drawingsHidden = false,
  drawingsLocked = false,
  onPlotClick,
  onSelectDrawing,
  onUpdateDrawing,
  onHoverBar,
  onNeedMoreHistory,
}: CustomChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

  const quoteRef = useRef<InstrumentQuote | null>(quote);
  quoteRef.current = quote;

  const propsRef = useRef({
    theme,
    showVolume,
    showBidAsk,
    magnetEnabled,
    drawings,
    selectedDrawingId,
    activeTool,
    drawingsHidden,
    drawingsLocked,
    spec,
    tfSeconds,
    onPlotClick,
    onSelectDrawing,
    onUpdateDrawing,
    onHoverBar,
    onNeedMoreHistory,
  });
  propsRef.current = {
    theme,
    showVolume,
    showBidAsk,
    magnetEnabled,
    drawings,
    selectedDrawingId,
    activeTool,
    drawingsHidden,
    drawingsLocked,
    spec,
    tfSeconds,
    onPlotClick,
    onSelectDrawing,
    onUpdateDrawing,
    onHoverBar,
    onNeedMoreHistory,
  };

  const viewportRef = useRef<ChartViewportState>({
    barSpacing: 7,
    rightOffset: 10,
    autoScale: true,
    manualPriceMin: 0,
    manualPriceMax: 1,
  });

  const computedPriceBoundsRef = useRef<{ priceMin: number; priceMax: number }>({
    priceMin: 0,
    priceMax: 1,
  });
  const sizeRef = useRef<{ width: number; height: number }>({ width: 800, height: 500 });
  const rectRef = useRef<{ left: number; top: number }>({ left: 0, top: 0 });
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const overlayCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const crosshairRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const interactionRef = useRef<InteractionMode | null>(null);
  const drawingDragRef = useRef<DrawingDragMode | null>(null);
  const lastCursorRef = useRef<string>('crosshair');
  const lastDatasetKeyRef = useRef<string>('');
  const hadDataRef = useRef<boolean>(false);
  const listenersRef = useRef<Set<() => void>>(new Set());
  const rafPendingRef = useRef<number | null>(null);
  const crosshairRafRef = useRef<number | null>(null);
  const viewportNotifyRafRef = useRef<number | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverBarRef = useRef<HoveredCandleInfo | null | undefined>(undefined);
  const lastHoverTimeRef = useRef<number | null>(null);

  const setCursor = useCallback((cursor: string) => {
    const el = containerRef.current;
    if (!el || lastCursorRef.current === cursor) return;
    lastCursorRef.current = cursor;
    el.style.cursor = cursor;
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

  const getCurrentPriceBounds = useCallback(() => {
    const list = candlesRef.current;
    const vp = viewportRef.current;
    const plotWidth = Math.max(100, sizeRef.current.width - PRICE_AXIS_WIDTH);
    if (!vp.autoScale && vp.manualPriceMax > vp.manualPriceMin) {
      return { priceMin: vp.manualPriceMin, priceMax: vp.manualPriceMax };
    }
    const firstLogical = xToLogical(0, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
    const lastLogical = xToLogical(plotWidth, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
    return computeVisiblePriceRange(list, firstLogical, lastLogical, propsRef.current.spec.minMove);
  }, []);

  const drawCrosshairFrame = useCallback(() => {
    crosshairRafRef.current = null;
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    let ctx = overlayCtxRef.current;
    if (!ctx) {
      ctx = overlay.getContext('2d', { alpha: true });
      overlayCtxRef.current = ctx;
    }
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (overlay.width !== targetW || overlay.height !== targetH) {
      overlay.width = targetW;
      overlay.height = targetH;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);

    const list = candlesRef.current;
    const ch = crosshairRef.current;
    const plotWidth = Math.max(50, width - PRICE_AXIS_WIDTH);
    const plotHeight = Math.max(50, height - TIME_AXIS_HEIGHT);

    if (
      list.length === 0 ||
      !ch.active ||
      ch.x < 0 ||
      ch.x > plotWidth ||
      ch.y < 0 ||
      ch.y > plotHeight
    ) {
      return;
    }

    const {
      theme: curTheme,
      magnetEnabled: magnet,
      spec: curSpec,
      tfSeconds: curTfSec,
    } = propsRef.current;
    const vp = viewportRef.current;
    const { priceMin, priceMax } = computedPriceBoundsRef.current;
    const isDark = curTheme === 'dark';
    const crosshairColor = isDark ? 'rgba(134, 147, 166, 0.45)' : 'rgba(71, 85, 105, 0.45)';
    const tagBgColor = isDark ? '#1E2634' : '#334155';

    ctx.save();
    ctx.scale(dpr, dpr);

    const hoverLogical = xToLogical(ch.x, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
    const snappedLogical = Math.round(hoverLogical);
    const snappedX =
      Math.floor(logicalToX(snappedLogical, list.length, plotWidth, vp.barSpacing, vp.rightOffset)) + 0.5;
    const snappedTime = logicalToTime(list, snappedLogical, curTfSec);

    const nearestBar =
      snappedLogical >= 0 && snappedLogical < list.length ? list[snappedLogical] : null;

    let snappedPrice: number;
    let snappedY: number;

    if (nearestBar && magnet && Math.abs(snappedX - ch.x) < Math.max(18, vp.barSpacing)) {
      const ohlc = [nearestBar.open, nearestBar.high, nearestBar.low, nearestBar.close];
      let bestP = ohlc[3];
      let bestDist = Infinity;
      for (const cand of ohlc) {
        const cy = priceToY(cand, priceMin, priceMax, plotHeight);
        const dist = Math.abs(cy - ch.y);
        if (dist < bestDist) {
          bestDist = dist;
          bestP = cand;
        }
      }
      snappedPrice = bestP;
      snappedY = Math.floor(priceToY(bestP, priceMin, priceMax, plotHeight)) + 0.5;
    } else {
      snappedPrice = yToPrice(ch.y, priceMin, priceMax, plotHeight);
      snappedY = Math.floor(ch.y) + 0.5;
    }

    // Clip dashed lines inside plot area
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotWidth, plotHeight);
    ctx.clip();

    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = crosshairColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(snappedX, 0);
    ctx.lineTo(snappedX, plotHeight);
    ctx.moveTo(0, snappedY);
    ctx.lineTo(plotWidth, snappedY);
    ctx.stroke();
    ctx.restore();

    // Axis crosshair pills
    ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';

    const pillY = priceToY(snappedPrice, priceMin, priceMax, plotHeight);
    if (pillY >= 0 && pillY <= plotHeight) {
      const boxH = 18;
      const boxY = clamp(Math.round(pillY - boxH / 2), 1, plotHeight - boxH - 1);
      ctx.fillStyle = tagBgColor;
      ctx.fillRect(plotWidth + 1, boxY, PRICE_AXIS_WIDTH - 2, boxH);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.fillText(snappedPrice.toFixed(curSpec.decimals), plotWidth + 8, boxY + boxH / 2 + 0.5);
    }

    if (snappedTime !== null) {
      const label = formatCrosshairTimeLabel(snappedTime, curTfSec);
      const pillW = Math.max(76, Math.round(label.length * 6.8 + 14));
      const pillX = clamp(Math.round(snappedX - pillW / 2), 2, plotWidth - pillW - 2);
      ctx.fillStyle = tagBgColor;
      ctx.fillRect(pillX, plotHeight + 2, pillW, TIME_AXIS_HEIGHT - 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(label, pillX + pillW / 2, plotHeight + TIME_AXIS_HEIGHT / 2 + 0.5);
    }

    ctx.restore();
  }, []);

  const scheduleCrosshairDraw = useCallback(() => {
    if (crosshairRafRef.current !== null || rafPendingRef.current !== null) return;
    crosshairRafRef.current = window.requestAnimationFrame(drawCrosshairFrame);
  }, [drawCrosshairFrame]);

  const drawFrame = useCallback(() => {
    rafPendingRef.current = null;
    if (crosshairRafRef.current !== null) {
      window.cancelAnimationFrame(crosshairRafRef.current);
      crosshairRafRef.current = null;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx = ctxRef.current;
    if (!ctx) {
      ctx = canvas.getContext('2d', { alpha: false });
      ctxRef.current = ctx;
    }
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const {
      theme: curTheme,
      showVolume: showVol,
      showBidAsk: showBA,
      spec: curSpec,
      tfSeconds: curTfSec,
    } = propsRef.current;

    const isDark = curTheme === 'dark';
    const bgColor = isDark ? '#0B0E14' : '#F8FAFC';
    const borderColor = isDark ? '#1E2634' : '#CBD5E1';
    const axisTextColor = isDark ? '#8693A6' : '#475569';

    const plotWidth = Math.max(50, width - PRICE_AXIS_WIDTH);
    const plotHeight = Math.max(50, height - TIME_AXIS_HEIGHT);
    const list = candlesRef.current;
    const vp = viewportRef.current;

    // 1. Background
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    if (list.length === 0) {
      // Axis borders only when empty
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotWidth + 0.5, 0);
      ctx.lineTo(plotWidth + 0.5, plotHeight);
      ctx.moveTo(0, plotHeight + 0.5);
      ctx.lineTo(width, plotHeight + 0.5);
      ctx.stroke();
      ctx.restore();
      drawCrosshairFrame();
      return;
    }

    // Check historical scrollback threshold
    const firstVisibleLogical = xToLogical(0, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
    const lastVisibleLogical = xToLogical(plotWidth, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
    if (firstVisibleLogical < 30) {
      propsRef.current.onNeedMoreHistory?.();
    }

    const bounds = getCurrentPriceBounds();
    computedPriceBoundsRef.current = bounds;
    const { priceMin, priceMax } = bounds;

    // 2. Clip to main plot area for grid, volume, candles, price lines
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotWidth, plotHeight);
    ctx.clip();

    // Compute price and time ticks for axes (no background grid lines)
    const priceTicks = computeNicePriceTicks(priceMin, priceMax, plotHeight, curSpec.minMove);

    const minLabelGapPx = 96;
    const stepBars = Math.max(1, Math.ceil(minLabelGapPx / vp.barSpacing));
    const startIdx = Math.max(0, Math.floor(firstVisibleLogical));
    const endIdx = Math.min(list.length - 1, Math.ceil(lastVisibleLogical));
    const firstGridIdx = Math.floor(startIdx / stepBars) * stepBars;

    const timeGridMarks: { idx: number; x: number; time: number; showDate: boolean }[] = [];
    let prevDay = -1;
    for (let i = Math.max(0, firstGridIdx); i <= endIdx; i += stepBars) {
      const x = Math.floor(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset)) + 0.5;
      if (x < 0 || x > plotWidth) continue;
      const day = new Date(list[i].time * 1000).getUTCDate();
      const showDate = prevDay !== -1 && day !== prevDay;
      prevDay = day;
      timeGridMarks.push({ idx: i, x, time: list[i].time, showDate });
    }

    // 3. Volume Histogram (bottom 18% of plotHeight) - batched into 2 fill calls
    if (showVol) {
      let maxVol = 0;
      for (let i = startIdx; i <= endIdx; i++) {
        if (list[i].volume > maxVol) maxVol = list[i].volume;
      }
      if (maxVol > 0) {
        const volMaxH = plotHeight * 0.18;
        const barW = Math.max(1, Math.floor(vp.barSpacing * 0.7));
        const halfW = Math.floor(barW / 2);

        ctx.fillStyle = 'rgba(8, 153, 129, 0.28)';
        ctx.beginPath();
        for (let i = startIdx; i <= endIdx; i++) {
          const c = list[i];
          if (c.close < c.open) continue;
          const cx = Math.round(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset));
          const vh = Math.max(1, (c.volume / maxVol) * volMaxH);
          ctx.rect(cx - halfW, plotHeight - vh, barW, vh);
        }
        ctx.fill();

        ctx.fillStyle = 'rgba(242, 54, 69, 0.28)';
        ctx.beginPath();
        for (let i = startIdx; i <= endIdx; i++) {
          const c = list[i];
          if (c.close >= c.open) continue;
          const cx = Math.round(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset));
          const vh = Math.max(1, (c.volume / maxVol) * volMaxH);
          ctx.rect(cx - halfW, plotHeight - vh, barW, vh);
        }
        ctx.fill();
      }
    }

    // 4. Candlesticks - batched into 4 GPU draw calls (bull wicks, bull bodies, bear wicks, bear bodies)
    const bodyWidth =
      vp.barSpacing >= 4
        ? Math.max(1, Math.floor(vp.barSpacing * 0.72))
        : Math.max(1, Math.floor(vp.barSpacing * 0.65));
    const oddWidth = bodyWidth % 2 === 0 && bodyWidth > 2 ? bodyWidth - 1 : bodyWidth;
    const halfBody = Math.floor(oddWidth / 2);

    ctx.lineWidth = 1;

    // Bullish candles
    ctx.strokeStyle = '#089981';
    ctx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const c = list[i];
      if (c.close < c.open) continue;
      const cx = Math.round(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset));
      const yHigh = Math.round(priceToY(c.high, priceMin, priceMax, plotHeight));
      const yLow = Math.round(priceToY(c.low, priceMin, priceMax, plotHeight));
      ctx.moveTo(cx + 0.5, yHigh);
      ctx.lineTo(cx + 0.5, yLow);
    }
    ctx.stroke();

    ctx.fillStyle = '#089981';
    ctx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const c = list[i];
      if (c.close < c.open) continue;
      const cx = Math.round(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset));
      const yOpen = priceToY(c.open, priceMin, priceMax, plotHeight);
      const yClose = priceToY(c.close, priceMin, priceMax, plotHeight);
      const top = Math.round(Math.min(yOpen, yClose));
      const bot = Math.round(Math.max(yOpen, yClose));
      ctx.rect(cx - halfBody, top, oddWidth, Math.max(1, bot - top));
    }
    ctx.fill();

    // Bearish candles
    ctx.strokeStyle = '#F23645';
    ctx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const c = list[i];
      if (c.close >= c.open) continue;
      const cx = Math.round(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset));
      const yHigh = Math.round(priceToY(c.high, priceMin, priceMax, plotHeight));
      const yLow = Math.round(priceToY(c.low, priceMin, priceMax, plotHeight));
      ctx.moveTo(cx + 0.5, yHigh);
      ctx.lineTo(cx + 0.5, yLow);
    }
    ctx.stroke();

    ctx.fillStyle = '#F23645';
    ctx.beginPath();
    for (let i = startIdx; i <= endIdx; i++) {
      const c = list[i];
      if (c.close >= c.open) continue;
      const cx = Math.round(logicalToX(i, list.length, plotWidth, vp.barSpacing, vp.rightOffset));
      const yOpen = priceToY(c.open, priceMin, priceMax, plotHeight);
      const yClose = priceToY(c.close, priceMin, priceMax, plotHeight);
      const top = Math.round(Math.min(yOpen, yClose));
      const bot = Math.round(Math.max(yOpen, yClose));
      ctx.rect(cx - halfBody, top, oddWidth, Math.max(1, bot - top));
    }
    ctx.fill();

    // 5. Latest Close Line & Bid/Ask Price Lines
    const latestBar = list[list.length - 1];
    const latestY = Math.floor(priceToY(latestBar.close, priceMin, priceMax, plotHeight)) + 0.5;
    const latestColor = latestBar.close >= latestBar.open ? '#089981' : '#F23645';

    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = latestColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, latestY);
    ctx.lineTo(plotWidth, latestY);
    ctx.stroke();

    const curQuote = quoteRef.current;
    if (showBA && curQuote && curQuote.instrument === curSpec.id && curQuote.bid > 0) {
      const bidY = Math.floor(priceToY(curQuote.bid, priceMin, priceMax, plotHeight)) + 0.5;
      const askY = Math.floor(priceToY(curQuote.ask, priceMin, priceMax, plotHeight)) + 0.5;
      ctx.strokeStyle = '#F23645';
      ctx.beginPath();
      ctx.moveTo(0, bidY);
      ctx.lineTo(plotWidth, bidY);
      ctx.stroke();

      ctx.strokeStyle = '#2962FF';
      ctx.beginPath();
      ctx.moveTo(0, askY);
      ctx.lineTo(plotWidth, askY);
      ctx.stroke();
    }
    ctx.restore();

    // 6. Committed Drawings inside plot area (0ms frame-locked with candlesticks)
    const activeDrag = drawingDragRef.current;
    drawDrawingsOnCanvas({
      ctx,
      drawings: propsRef.current.drawings,
      overridePoints: activeDrag ? { id: activeDrag.id, points: activeDrag.currentPoints } : null,
      selectedId: propsRef.current.selectedDrawingId,
      activeToolIsCursor: propsRef.current.activeTool === 'cursor',
      drawingsHidden: propsRef.current.drawingsHidden,
      theme: curTheme,
      candles: list,
      tfSeconds: curTfSec,
      spec: curSpec,
      plotWidth,
      plotHeight,
      barSpacing: vp.barSpacing,
      rightOffset: vp.rightOffset,
      priceMin,
      priceMax,
    });

    ctx.restore(); // End plot area clip

    // 7. Right Price Axis & Bottom Time Axis Backgrounds + Borders
    ctx.fillStyle = bgColor;
    ctx.fillRect(plotWidth, 0, PRICE_AXIS_WIDTH, height);
    ctx.fillRect(0, plotHeight, width, TIME_AXIS_HEIGHT);

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotWidth + 0.5, 0);
    ctx.lineTo(plotWidth + 0.5, plotHeight);
    ctx.moveTo(0, plotHeight + 0.5);
    ctx.lineTo(width, plotHeight + 0.5);
    ctx.stroke();

    // Right Price Axis Labels
    ctx.font = '11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = axisTextColor;

    for (const p of priceTicks) {
      const y = priceToY(p, priceMin, priceMax, plotHeight);
      if (y < 10 || y > plotHeight - 10) continue;
      ctx.fillText(p.toFixed(curSpec.decimals), plotWidth + 8, y);
    }

    // Price Axis Pill Badges (Bid/Ask, Last Close)
    const drawPricePill = (price: number, fill: string, textColor = '#FFFFFF') => {
      const y = priceToY(price, priceMin, priceMax, plotHeight);
      if (y < 0 || y > plotHeight) return;
      const boxH = 18;
      const boxY = clamp(Math.round(y - boxH / 2), 1, plotHeight - boxH - 1);
      ctx.fillStyle = fill;
      ctx.fillRect(plotWidth + 1, boxY, PRICE_AXIS_WIDTH - 2, boxH);
      ctx.fillStyle = textColor;
      ctx.fillText(price.toFixed(curSpec.decimals), plotWidth + 8, boxY + boxH / 2 + 0.5);
    };

    if (showBA && curQuote && curQuote.instrument === curSpec.id && curQuote.bid > 0) {
      drawPricePill(curQuote.bid, '#F23645');
      drawPricePill(curQuote.ask, '#2962FF');
    }
    drawPricePill(latestBar.close, latestColor);

    // Bottom Time Axis Labels
    ctx.fillStyle = axisTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const mark of timeGridMarks) {
      if (mark.x < 28 || mark.x > plotWidth - 28) continue;
      const label = formatAxisTimeLabel(mark.time, curTfSec, mark.showDate);
      ctx.fillText(label, mark.x, plotHeight + TIME_AXIS_HEIGHT / 2 + 0.5);
    }

    ctx.restore();
    drawCrosshairFrame();
  }, [getCurrentPriceBounds, drawCrosshairFrame]);

  const scheduleDraw = useCallback(() => {
    if (rafPendingRef.current !== null) return;
    rafPendingRef.current = window.requestAnimationFrame(drawFrame);
  }, [drawFrame]);

  // Reset initial zoom when dataset key changes or first data arrives
  useEffect(() => {
    const key = `${instrument}:${timeframe}`;
    if (lastDatasetKeyRef.current !== key) {
      lastDatasetKeyRef.current = key;
      hadDataRef.current = false;
      viewportRef.current = {
        barSpacing: 7,
        rightOffset: 10,
        autoScale: true,
        manualPriceMin: 0,
        manualPriceMax: 1,
      };
    }

    if (orderedCandles.length > 0 && !hadDataRef.current) {
      hadDataRef.current = true;
      viewportRef.current.barSpacing = 7;
      viewportRef.current.rightOffset = 10;
      viewportRef.current.autoScale = true;
    }

    scheduleDraw();
    notifyViewportListeners();
  }, [instrument, timeframe, orderedCandles, scheduleDraw, notifyViewportListeners]);

  // Redraw canvas when visual overlays/props update
  useEffect(() => {
    scheduleDraw();
  }, [
    quote,
    theme,
    showVolume,
    showBidAsk,
    magnetEnabled,
    drawings,
    selectedDrawingId,
    activeTool,
    drawingsHidden,
    drawingsLocked,
    scheduleDraw,
  ]);

  // Observe container resize & sync cached rect
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncRect = () => {
      const rect = el.getBoundingClientRect();
      rectRef.current = { left: rect.left, top: rect.top };
      sizeRef.current = { width: Math.floor(rect.width), height: Math.floor(rect.height) };
    };
    syncRect();
    scheduleDraw();

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 0 && h > 0) {
          const rect = el.getBoundingClientRect();
          rectRef.current = { left: rect.left, top: rect.top };
          sizeRef.current = { width: w, height: h };
          scheduleDraw();
          notifyViewportListeners();
        }
      }
    });
    observer.observe(el);
    window.addEventListener('resize', syncRect);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncRect);
      if (rafPendingRef.current !== null) {
        window.cancelAnimationFrame(rafPendingRef.current);
      }
      if (crosshairRafRef.current !== null) {
        window.cancelAnimationFrame(crosshairRafRef.current);
      }
      if (viewportNotifyRafRef.current !== null) {
        window.cancelAnimationFrame(viewportNotifyRafRef.current);
      }
      if (hoverRafRef.current !== null) {
        window.cancelAnimationFrame(hoverRafRef.current);
      }
    };
  }, [scheduleDraw, notifyViewportListeners]);

  const scheduleHoverBar = useCallback((bar: HoveredCandleInfo | null) => {
    pendingHoverBarRef.current = bar;
    if (hoverRafRef.current !== null) return;
    hoverRafRef.current = window.requestAnimationFrame(() => {
      hoverRafRef.current = null;
      const next = pendingHoverBarRef.current;
      if (next !== undefined) {
        propsRef.current.onHoverBar(next);
      }
    });
  }, []);

  const plotXYToChartPoint = useCallback(
    (x: number, y: number, applyMagnet: boolean): DrawingPoint | null => {
      const list = candlesRef.current;
      if (list.length === 0) return null;
      const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
      const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
      const vp = viewportRef.current;
      const logical = xToLogical(x, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
      const time = logicalToTime(list, logical, propsRef.current.tfSeconds);
      if (time === null) return null;
      const { priceMin, priceMax } = computedPriceBoundsRef.current;
      let price = yToPrice(y, priceMin, priceMax, plotHeight);

      if (applyMagnet) {
        const idx = findNearestCandleIndex(list, time);
        const bar = list[idx];
        const barLogical = timeToLogical(list, bar.time, propsRef.current.tfSeconds);
        if (barLogical !== null) {
          const barX = logicalToX(barLogical, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
          if (Math.abs(barX - x) < 28) {
            const candidates = [bar.open, bar.high, bar.low, bar.close];
            let bestPrice = price;
            let bestDist = 24;
            for (const cand of candidates) {
              const cy = priceToY(cand, priceMin, priceMax, plotHeight);
              const dist = Math.abs(cy - y);
              if (dist < bestDist) {
                bestDist = dist;
                bestPrice = cand;
              }
            }
            price = bestPrice;
          }
        }
      }
      return { time, price };
    },
    []
  );

  const updateCrosshairByClient = useCallback(
    (clientX: number, clientY: number, active: boolean) => {
      if (interactionRef.current || drawingDragRef.current) {
        return;
      }
      if (!active || !containerRef.current) {
        if (crosshairRef.current.active) {
          crosshairRef.current.active = false;
          scheduleCrosshairDraw();
        }
        if (lastHoverTimeRef.current !== null) {
          lastHoverTimeRef.current = null;
          scheduleHoverBar(null);
        }
        return;
      }
      const x = clientX - rectRef.current.left;
      const y = clientY - rectRef.current.top;
      const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
      const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);

      if (x > plotWidth && y <= plotHeight) {
        setCursor('ns-resize');
      } else if (y > plotHeight && x <= plotWidth) {
        setCursor('ew-resize');
      } else if (
        x >= 0 &&
        x <= plotWidth &&
        y >= 0 &&
        y <= plotHeight &&
        propsRef.current.activeTool === 'cursor' &&
        !propsRef.current.drawingsHidden &&
        propsRef.current.drawings.length > 0
      ) {
        const { priceMin, priceMax } = computedPriceBoundsRef.current;
        const hitCtx = {
          drawings: propsRef.current.drawings,
          selectedId: propsRef.current.selectedDrawingId,
          drawingsHidden: propsRef.current.drawingsHidden,
          drawingsLocked: propsRef.current.drawingsLocked,
          candles: candlesRef.current,
          tfSeconds: propsRef.current.tfSeconds,
          plotWidth,
          plotHeight,
          barSpacing: viewportRef.current.barSpacing,
          rightOffset: viewportRef.current.rightOffset,
          priceMin,
          priceMax,
        };
        const anchorHit = hitTestAnchorHandles(x, y, hitCtx);
        if (anchorHit) {
          setCursor(anchorHit.cursor);
        } else {
          const itemHit = hitTestDrawings(x, y, hitCtx);
          setCursor(itemHit ? itemHit.cursor : 'crosshair');
        }
      } else {
        setCursor('crosshair');
      }

      if (x >= 0 && x <= plotWidth && y >= 0 && y <= plotHeight) {
        const prev = crosshairRef.current;
        if (!prev.active || prev.x !== x || prev.y !== y) {
          crosshairRef.current = { x, y, active: true };
          scheduleCrosshairDraw();
        }

        const list = candlesRef.current;
        if (list.length > 0) {
          const logical = xToLogical(
            x,
            list.length,
            plotWidth,
            viewportRef.current.barSpacing,
            viewportRef.current.rightOffset
          );
          const idx = Math.round(logical);
          if (idx >= 0 && idx < list.length) {
            const bar = list[idx];
            if (lastHoverTimeRef.current !== bar.time) {
              lastHoverTimeRef.current = bar.time;
              scheduleHoverBar({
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
            scheduleHoverBar(null);
          }
        }
      } else {
        if (crosshairRef.current.active) {
          crosshairRef.current = { x, y, active: false };
          scheduleCrosshairDraw();
        }
        if (lastHoverTimeRef.current !== null) {
          lastHoverTimeRef.current = null;
          scheduleHoverBar(null);
        }
      }
    },
    [scheduleCrosshairDraw, scheduleHoverBar, setCursor]
  );

  const zoomAtClient = useCallback(
    (clientX: number, _clientY: number, deltaX: number, deltaY: number) => {
      if (!containerRef.current) return;
      const x = clientX - rectRef.current.left;
      const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
      const list = candlesRef.current;
      const vp = viewportRef.current;

      if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 2) {
        vp.rightOffset = clamp(
          vp.rightOffset + deltaX / vp.barSpacing,
          -list.length + 5,
          Math.max(20, (plotWidth / vp.barSpacing) * 0.85)
        );
      } else {
        const cursorX = clamp(x, 0, plotWidth);
        const anchorLogical = xToLogical(cursorX, list.length, plotWidth, vp.barSpacing, vp.rightOffset);
        const zoomFactor = Math.exp(-deltaY * 0.0014);
        const nextSpacing = clamp(vp.barSpacing * zoomFactor, 1.5, 48);
        const lastIdx = Math.max(0, list.length - 1);
        const newRightOffset =
          (plotWidth - cursorX) / nextSpacing - (lastIdx - anchorLogical);

        vp.barSpacing = nextSpacing;
        vp.rightOffset = clamp(
          newRightOffset,
          -list.length + 5,
          Math.max(20, (plotWidth / nextSpacing) * 0.85)
        );
      }

      scheduleDraw();
      notifyViewportListeners();
    },
    [scheduleDraw, notifyViewportListeners]
  );

  // Expose unified coordinate API for DrawingCanvas & parent
  useImperativeHandle(
    ref,
    () => ({
      timeToCoordinate: (time: number) => {
        const list = candlesRef.current;
        if (list.length === 0) return null;
        const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
        const logical = timeToLogical(list, time, propsRef.current.tfSeconds);
        if (logical === null) return null;
        return logicalToX(
          logical,
          list.length,
          plotWidth,
          viewportRef.current.barSpacing,
          viewportRef.current.rightOffset
        );
      },
      coordinateToTime: (x: number) => {
        const list = candlesRef.current;
        if (list.length === 0) return null;
        const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
        const logical = xToLogical(
          x,
          list.length,
          plotWidth,
          viewportRef.current.barSpacing,
          viewportRef.current.rightOffset
        );
        return logicalToTime(list, logical, propsRef.current.tfSeconds);
      },
      priceToCoordinate: (price: number) => {
        const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
        const { priceMin, priceMax } = getCurrentPriceBounds();
        return priceToY(price, priceMin, priceMax, plotHeight);
      },
      coordinateToPrice: (y: number) => {
        const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
        const { priceMin, priceMax } = getCurrentPriceBounds();
        return yToPrice(y, priceMin, priceMax, plotHeight);
      },
      subscribeViewportChange: (cb: () => void) => {
        listenersRef.current.add(cb);
        return () => {
          listenersRef.current.delete(cb);
        };
      },
      resetZoom: () => {
        viewportRef.current = {
          barSpacing: 7,
          rightOffset: 10,
          autoScale: true,
          manualPriceMin: 0,
          manualPriceMax: 1,
        };
        scheduleDraw();
        notifyViewportListeners();
      },
      setVisibleTimeRange: (fromTime: number, toTime: number) => {
        const list = candlesRef.current;
        if (list.length === 0) return;
        const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
        const idxFrom = findNearestCandleIndex(list, fromTime);
        const idxTo = findNearestCandleIndex(list, toTime);
        const barsCount = Math.max(8, idxTo - idxFrom + 1);
        const newSpacing = clamp((plotWidth * 0.92) / barsCount, 1.5, 48);
        const lastIdx = list.length - 1;
        const rightBars = Math.max(4, (plotWidth * 0.06) / newSpacing) - (lastIdx - idxTo);
        viewportRef.current.barSpacing = newSpacing;
        viewportRef.current.rightOffset = rightBars;
        viewportRef.current.autoScale = true;
        scheduleDraw();
        notifyViewportListeners();
      },
      updateCrosshair: updateCrosshairByClient,
      zoomAtClientPos: zoomAtClient,
      hitTestDrawingAtClient: (clientX: number, clientY: number) => {
        const x = clientX - rectRef.current.left;
        const y = clientY - rectRef.current.top;
        const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
        const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
        if (x < 0 || x > plotWidth || y < 0 || y > plotHeight) return null;
        const { priceMin, priceMax } = computedPriceBoundsRef.current;
        const hit = hitTestDrawings(x, y, {
          drawings: propsRef.current.drawings,
          selectedId: propsRef.current.selectedDrawingId,
          drawingsHidden: propsRef.current.drawingsHidden,
          drawingsLocked: propsRef.current.drawingsLocked,
          candles: candlesRef.current,
          tfSeconds: propsRef.current.tfSeconds,
          plotWidth,
          plotHeight,
          barSpacing: viewportRef.current.barSpacing,
          rightOffset: viewportRef.current.rightOffset,
          priceMin,
          priceMax,
        });
        return hit ? hit.item : null;
      },
    }),
    [getCurrentPriceBounds, scheduleDraw, notifyViewportListeners, updateCrosshairByClient, zoomAtClient]
  );

  // Pointer Drag Interactions (Drawing Drag/Resize, Plot Pan, Price Axis Drag-Scale, Time Axis Drag-Scale)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = drawingDragRef.current;
      if (drag) {
        const x = e.clientX - rectRef.current.left;
        const y = e.clientY - rectRef.current.top;
        const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
        const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
        const pt = plotXYToChartPoint(
          x,
          y,
          drag.kind === 'handle' && propsRef.current.magnetEnabled
        );
        if (!pt) return;

        if (drag.kind === 'handle') {
          drag.currentPoints = drag.origPoints.map((p, idx) =>
            idx === drag.pointIndex ? pt : p
          );
        } else {
          const dt = pt.time - drag.startPoint.time;
          const dp = pt.price - drag.startPoint.price;
          drag.currentPoints = drag.origPoints.map((p) => ({
            time: p.time + dt,
            price: p.price + dp,
          }));
        }

        if (x >= 0 && x <= plotWidth && y >= 0 && y <= plotHeight) {
          crosshairRef.current = { x, y, active: true };
        }
        scheduleDraw();
        return;
      }

      const mode = interactionRef.current;
      const el = containerRef.current;
      if (!mode || !el) return;

      const list = candlesRef.current;
      const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
      const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
      const vp = viewportRef.current;

      if (mode.kind === 'pan') {
        const dx = e.clientX - mode.startX;
        const dy = e.clientY - mode.startY;
        const nextOffset = mode.origRightOffset - dx / vp.barSpacing;
        const minOffset = -list.length + 5;
        const maxOffset = Math.max(20, (plotWidth / vp.barSpacing) * 0.85);
        vp.rightOffset = clamp(nextOffset, minOffset, maxOffset);

        if (!vp.autoScale) {
          const span = mode.origMax - mode.origMin;
          const dPrice = (dy / plotHeight) * span;
          vp.manualPriceMin = mode.origMin + dPrice;
          vp.manualPriceMax = mode.origMax + dPrice;
        }

        const cx = e.clientX - rectRef.current.left;
        const cy = e.clientY - rectRef.current.top;
        if (cx >= 0 && cx <= plotWidth && cy >= 0 && cy <= plotHeight) {
          crosshairRef.current = { x: cx, y: cy, active: true };
        } else {
          crosshairRef.current.active = false;
        }
      } else if (mode.kind === 'priceScale') {
        const dy = e.clientY - mode.startY;
        const factor = Math.exp(dy * 0.006);
        const mid = (mode.origMax + mode.origMin) / 2;
        const halfSpan = Math.max(
          propsRef.current.spec.minMove * 10,
          ((mode.origMax - mode.origMin) / 2) * factor
        );
        vp.autoScale = false;
        vp.manualPriceMin = mid - halfSpan;
        vp.manualPriceMax = mid + halfSpan;
      } else if (mode.kind === 'timeScale') {
        const dx = e.clientX - mode.startX;
        const nextSpacing = clamp(mode.origBarSpacing * Math.exp(dx * 0.004), 1.5, 48);
        vp.barSpacing = nextSpacing;
      }

      scheduleDraw();
      notifyViewportListeners();
    };

    const onUp = (e: PointerEvent) => {
      const drag = drawingDragRef.current;
      const wasActive = interactionRef.current !== null || drag !== null;
      drawingDragRef.current = null;
      interactionRef.current = null;

      if (drag) {
        propsRef.current.onUpdateDrawing?.(drag.id, drag.currentPoints);
        scheduleDraw();
      }

      const el = containerRef.current;
      if (el) {
        setCursor('crosshair');
        if (el.hasPointerCapture(e.pointerId)) {
          try {
            el.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore capture release errors
          }
        }
      }
      if (wasActive) {
        updateCrosshairByClient(e.clientX, e.clientY, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [plotXYToChartPoint, scheduleDraw, notifyViewportListeners, updateCrosshairByClient, setCursor]);

  // Attach native pointermove + wheel listeners coalesced via requestAnimationFrame for tear-free crosshair
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAtClient(e.clientX, e.clientY, e.deltaX, e.deltaY);
    };

    const onPointerHover = (e: PointerEvent) => {
      updateCrosshairByClient(e.clientX, e.clientY, true);
    };

    const onPointerLeaveNative = () => {
      updateCrosshairByClient(0, 0, false);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointermove', onPointerHover, { passive: true });
    el.addEventListener('pointerleave', onPointerLeaveNative, { passive: true });

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointermove', onPointerHover);
      el.removeEventListener('pointerleave', onPointerLeaveNative);
    };
  }, [zoomAtClient, updateCrosshairByClient]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    rectRef.current = { left: rect.left, top: rect.top };
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
    const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);
    const bounds = getCurrentPriceBounds();

    try {
      containerRef.current.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    if (x > plotWidth && y <= plotHeight) {
      interactionRef.current = {
        kind: 'priceScale',
        startY: e.clientY,
        origMin: bounds.priceMin,
        origMax: bounds.priceMax,
      };
      setCursor('ns-resize');
    } else if (y > plotHeight && x <= plotWidth) {
      const anchorLogical = xToLogical(
        x,
        candlesRef.current.length,
        plotWidth,
        viewportRef.current.barSpacing,
        viewportRef.current.rightOffset
      );
      interactionRef.current = {
        kind: 'timeScale',
        startX: e.clientX,
        origBarSpacing: viewportRef.current.barSpacing,
        anchorLogical,
      };
      setCursor('ew-resize');
    } else if (x <= plotWidth && y <= plotHeight) {
      if (propsRef.current.activeTool === 'cursor' && !propsRef.current.drawingsHidden) {
        const hitCtx = {
          drawings: propsRef.current.drawings,
          selectedId: propsRef.current.selectedDrawingId,
          drawingsHidden: propsRef.current.drawingsHidden,
          drawingsLocked: propsRef.current.drawingsLocked,
          candles: candlesRef.current,
          tfSeconds: propsRef.current.tfSeconds,
          plotWidth,
          plotHeight,
          barSpacing: viewportRef.current.barSpacing,
          rightOffset: viewportRef.current.rightOffset,
          priceMin: bounds.priceMin,
          priceMax: bounds.priceMax,
        };
        const anchorHit = hitTestAnchorHandles(x, y, hitCtx);
        if (anchorHit) {
          const item = propsRef.current.drawings.find((d) => d.id === anchorHit.id);
          if (item) {
            drawingDragRef.current = {
              kind: 'handle',
              id: item.id,
              pointIndex: anchorHit.pointIndex,
              origPoints: item.points,
              currentPoints: item.points,
            };
            setCursor('grabbing');
            return;
          }
        }

        const itemHit = hitTestDrawings(x, y, hitCtx);
        if (itemHit) {
          propsRef.current.onSelectDrawing?.(itemHit.item.id);
          if (!propsRef.current.drawingsLocked) {
            const startPoint = plotXYToChartPoint(x, y, false);
            if (startPoint) {
              drawingDragRef.current = {
                kind: 'move',
                id: itemHit.item.id,
                startPoint,
                origPoints: itemHit.item.points,
                currentPoints: itemHit.item.points,
              };
              setCursor('grabbing');
            }
          }
          return;
        }
      }

      propsRef.current.onPlotClick?.();
      interactionRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origRightOffset: viewportRef.current.rightOffset,
        origMin: bounds.priceMin,
        origMax: bounds.priceMax,
      };
      setCursor('grabbing');
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    rectRef.current = { left: rect.left, top: rect.top };
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const plotWidth = Math.max(50, sizeRef.current.width - PRICE_AXIS_WIDTH);
    const plotHeight = Math.max(50, sizeRef.current.height - TIME_AXIS_HEIGHT);

    if (x > plotWidth && y <= plotHeight) {
      viewportRef.current.autoScale = true;
      scheduleDraw();
      notifyViewportListeners();
    } else if (y > plotHeight && x <= plotWidth) {
      viewportRef.current.barSpacing = 7;
      viewportRef.current.rightOffset = 10;
      viewportRef.current.autoScale = true;
      scheduleDraw();
      notifyViewportListeners();
    }
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onDoubleClick={handleDoubleClick}
      className="w-full h-full relative select-none touch-none cursor-crosshair"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <canvas
        ref={overlayCanvasRef}
        className="absolute inset-0 w-full h-full block pointer-events-none"
      />
    </div>
  );
}
